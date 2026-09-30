import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "./prisma";
import { checkRateLimit } from "./rate-limit";
import { audit } from "./audit-logger";
import { isLockedOut, registerFailedAttempt, clearFailedAttempts } from "./account-lockout";
import { verifyAndConsumeLoginTicket } from "./two-factor-ticket";
import { decryptTotpSecret, verifyTotpCode, consumeBackupCode } from "./two-factor";
import { getCookieFromHeader, verifyTrustedDevice, REMEMBER_DEVICE_COOKIE } from "./trusted-device";
import type { Role } from "@prisma/client";
import { authConfig } from "./auth.config";

// La forma de `Session.user` (incl. sessionId/twoFactorEnabled) ja es declara a
// auth.config.ts — no es pot redeclarar aquí amb un tipus diferent (TS2717).
declare module "next-auth" {
  interface User {
    role: Role;
    /** id de la UserSession creada per aquest login — vegeu prisma/schema.prisma */
    sessionRecordId?: string;
    mcpOnly?: boolean;
    municipiOnly?: boolean;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: Role;
    /** id de la UserSession d'aquest login (no confondre amb `sub`, que és l'id de l'usuari) */
    sid?: string;
    twoFactorEnabled?: boolean;
    mcpOnly?: boolean;
    municipiOnly?: boolean;
    /** Timestamp (ms) de l'última revalidació del token contra la BD */
    revalidatedAt?: number;
  }
}

// SEC-003: Audit failed login attempts
async function auditFailedLogin(email: string, reason: string): Promise<void> {
  try {
    await audit({
      userEmail: email,
      action: "AUTH_LOGIN_FAILED",
      resource: "User",
      details: { reason },
      outcome: "FAILURE",
      severity: "WARN",
    });
  } catch (e) {
    console.error("Failed to audit login attempt:", e);
    // Never break auth flow due to audit failure
  }
}

// SEC-008: Audit rate limit hits
async function auditRateLimitHit(email: string): Promise<void> {
  try {
    await audit({
      userEmail: email,
      action: "AUTH_LOGIN_RATE_LIMITED",
      resource: "User",
      outcome: "FAILURE",
      severity: "WARN",
    });
  } catch (e) {
    console.error("Failed to audit rate limit:", e);
  }
}

/** Extreu IP/User-Agent del Request original (disponible a authorize()). */
function getClientMeta(request: Request): { ipAddress: string | null; userAgent: string | null } {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ipAddress = forwardedFor ? forwardedFor.split(",")[0].trim() : (request.headers.get("x-real-ip") ?? null);
  const userAgent = request.headers.get("user-agent");
  return { ipAddress, userAgent };
}

/** Crea el registre de UserSession per a un login nou i en retorna l'id. */
async function createUserSession(userId: string, request: Request): Promise<string> {
  const { ipAddress, userAgent } = getClientMeta(request);
  const session = await prisma.userSession.create({
    data: { userId, ipAddress, userAgent },
    select: { id: true },
  });
  return session.id;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id as string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.role = (user as any).role;
        token.sid = user.sessionRecordId;
        token.mcpOnly = (user as any).mcpOnly ?? false;
        token.municipiOnly = user.municipiOnly ?? false;
        return token;
      }

      // Permet refrescar el nom a la sessió sense re-login, via
      // useSession().update({ name }) — vegeu app/api/me/profile/route.ts
      if (trigger === "update" && session && typeof session === "object") {
        const s = session as { name?: unknown; twoFactorEnabled?: unknown };
        if (typeof s.name === "string" && s.name.trim()) token.name = s.name.trim();
        // Permet fer desaparèixer el gate de 2FA a l'instant just després de confirmar-lo,
        // sense esperar la propera revalidació de 60s.
        if (typeof s.twoFactorEnabled === "boolean") token.twoFactorEnabled = s.twoFactorEnabled;
      }

      // A.5.18 / A.8.5 — revalidació de la sessió contra la BD.
      // Sense això, bloquejar o degradar un usuari no tenia efecte fins que
      // el JWT caducava (fins a 4 h). Es revalida com a molt cada 60 s.
      const now = Date.now();
      const lastCheck = typeof token.revalidatedAt === "number" ? token.revalidatedAt : 0;
      if (token.id && now - lastCheck > 60_000) {
        try {
          const [current, sessionRecord] = await Promise.all([
            prisma.user.findUnique({
              where: { id: token.id as string },
              select: { active: true, role: true, passwordChangedAt: true, twoFactorEnabled: true, mcpOnly: true, municipiOnly: true },
            }),
            token.sid
              ? prisma.userSession.findUnique({ where: { id: token.sid }, select: { revokedAt: true } })
              : Promise.resolve(null),
          ]);

          // Contrasenya canviada després d'emetre el token → sessió invalidada
          if (
            current?.passwordChangedAt &&
            typeof token.iat === "number" &&
            current.passwordChangedAt.getTime() > token.iat * 1000
          ) {
            await audit({
              userId: token.id as string,
              action: "SESSION_REJECTED",
              resource: "Session",
              sessionId: token.sid ?? token.sub,
              details: { reason: "PASSWORD_CHANGED" },
              outcome: "FAILURE",
              severity: "WARN",
            }).catch(() => null);
            return null;
          }

          // Compte eliminat o desactivat → sessió invalidada immediatament
          if (!current || !current.active) {
            await audit({
              userId: token.id as string,
              action: "SESSION_REJECTED",
              resource: "Session",
              sessionId: token.sid ?? token.sub,
              details: { reason: current ? "USER_INACTIVE" : "USER_DELETED" },
              outcome: "FAILURE",
              severity: "WARN",
            }).catch(() => null);
            return null;
          }

          // Sessió revocada (logout des d'aquest o un altre dispositiu, o des de
          // /compte/sessions) → invalidada immediatament, sense esperar la caducitat del JWT.
          if (token.sid && (!sessionRecord || sessionRecord.revokedAt)) {
            await audit({
              userId: token.id as string,
              action: "SESSION_REJECTED",
              resource: "Session",
              sessionId: token.sid,
              details: { reason: "SESSION_REVOKED" },
              outcome: "FAILURE",
              severity: "WARN",
            }).catch(() => null);
            return null;
          }

          // El rol s'ha canviat des de l'admin → s'aplica sense esperar el re-login
          if (current.role !== token.role) {
            await audit({
              userId: token.id as string,
              action: "USER_ROLE_CHANGE",
              resource: "Session",
              sessionId: token.sid ?? token.sub,
              details: { from: token.role, to: current.role, applied: "session-refresh" },
              outcome: "SUCCESS",
              severity: "WARN",
            }).catch(() => null);
            token.role = current.role;
          }

          token.twoFactorEnabled = current.twoFactorEnabled;
          token.mcpOnly = current.mcpOnly;
          token.municipiOnly = current.municipiOnly;
          token.revalidatedAt = now;

          // best-effort — no bloqueja la resposta si falla
          if (token.sid) {
            prisma.userSession
              .update({ where: { id: token.sid }, data: { lastSeenAt: new Date() } })
              .catch(() => null);
          }
        } catch {
          // Error de BD: es manté la sessió per no bloquejar l'app en un incident
        }
      }

      return token;
    },
    // Revoca la UserSession concreta d'aquest login (no afecta altres sessions actives).
    async signOut({ token }) {
      if (token?.sid) {
        await prisma.userSession
          .update({ where: { id: token.sid }, data: { revokedAt: new Date(), revokedReason: "LOGOUT" } })
          .catch(() => null);

        await audit({
          userId: token.id as string,
          action: "AUTH_LOGOUT",
          resource: "Session",
          sessionId: token.sid,
          outcome: "SUCCESS",
          severity: "INFO",
        }).catch(() => null);
      }
      return true;
    },
  },
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contrasenya", type: "password" },
        // Segon pas del flux 2FA — substitueix `password` (vegeu lib/two-factor-ticket.ts)
        ticket: { label: "Ticket", type: "text" },
        totp: { label: "Codi de verificació", type: "text" },
        webauthnResponse: { label: "Passkey", type: "text" },
      },
      async authorize(credentials, request) {
        if (!credentials?.email) {
          await auditFailedLogin("", "MISSING_CREDENTIALS");
          return null;
        }
        const email = (credentials.email as string).toLowerCase().trim();

        // A.8.5 — bloqueig del compte després de N intents fallits consecutius.
        const lockout = isLockedOut(email);
        if (lockout.locked) {
          await auditFailedLogin(email, "ACCOUNT_LOCKED");
          return null;
        }

        // ─── Pas 2 del flux 2FA: arriba un ticket en lloc de la contrasenya ──────
        if (credentials.ticket) {
          const verification = verifyAndConsumeLoginTicket(credentials.ticket as string);
          if (!verification.valid || !verification.userId) {
            await auditFailedLogin(email, `TICKET_${verification.reason ?? "INVALID"}`);
            return null;
          }

          const user = await prisma.user.findUnique({ where: { id: verification.userId } });
          if (!user || user.email !== email || !user.active) {
            await auditFailedLogin(email, "TICKET_USER_MISMATCH");
            return null;
          }

          let factorOk = false;
          let factorMethod = "";

          if (credentials.totp) {
            const code = (credentials.totp as string).trim();
            const totpCred = await prisma.twoFactorCredential.findFirst({
              where: { userId: user.id, type: "TOTP", confirmed: true },
            });
            if (totpCred?.secretEnc && (await verifyTotpCode(decryptTotpSecret(totpCred.secretEnc), code))) {
              factorOk = true;
              factorMethod = "TOTP";
              await prisma.twoFactorCredential.update({ where: { id: totpCred.id }, data: { lastUsedAt: new Date() } }).catch(() => null);
            } else if (await consumeBackupCode(user.id, code)) {
              factorOk = true;
              factorMethod = "BACKUP_CODE";
              await audit({
                userId: user.id, userEmail: user.email, action: "TWO_FACTOR_BACKUP_CODE_USED",
                resource: "User", resourceId: user.id, outcome: "SUCCESS", severity: "WARN",
              }).catch(() => null);
            }
          } else if (credentials.webauthnResponse) {
            const { verifyAuthentication } = await import("./webauthn");
            let parsed: unknown;
            try {
              parsed = JSON.parse(credentials.webauthnResponse as string);
            } catch {
              parsed = null;
            }
            if (parsed && typeof parsed === "object" && "id" in parsed) {
              const responseId = (parsed as { id: string }).id;
              const cred = await prisma.twoFactorCredential.findFirst({
                where: { userId: user.id, type: "WEBAUTHN", credentialId: responseId },
              });
              if (cred?.credentialId && cred.publicKey) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const result = await verifyAuthentication(request, user.id, parsed as any, {
                  credentialId: cred.credentialId,
                  publicKey: cred.publicKey,
                  counter: cred.counter ?? 0,
                  transports: cred.transports,
                });
                if (result.verified) {
                  factorOk = true;
                  factorMethod = "WEBAUTHN";
                  await prisma.twoFactorCredential
                    .update({ where: { id: cred.id }, data: { counter: result.newCounter, lastUsedAt: new Date() } })
                    .catch(() => null);
                }
              }
            }
          }

          if (!factorOk) {
            await audit({
              userEmail: email, action: "TWO_FACTOR_LOGIN_FAILED", resource: "User",
              resourceId: user.id, outcome: "FAILURE", severity: "WARN",
            }).catch(() => null);
            await registerFailedAttempt(email);
            return null;
          }

          clearFailedAttempts(email);
          const sessionRecordId = await createUserSession(user.id, request);
          await audit({
            userId: user.id, userEmail: user.email, action: "TWO_FACTOR_LOGIN_SUCCESS",
            resource: "User", resourceId: user.id, details: { method: factorMethod },
            outcome: "SUCCESS", severity: "INFO",
          }).catch(() => null);

          return { id: user.id, email: user.email, name: user.name, role: user.role, sessionRecordId, mcpOnly: user.mcpOnly, municipiOnly: user.municipiOnly };
        }

        // ─── Pas 1 (o login sense 2FA): email + contrasenya ──────────────────────
        if (!credentials?.password) {
          await auditFailedLogin(email, "MISSING_CREDENTIALS");
          return null;
        }

        if (process.env.NODE_ENV === "production") {
          const rl = checkRateLimit(`login:${email}`, 5, 15 * 60 * 1000);
          if (!rl.allowed) {
            await auditRateLimitHit(email);
            return null;
          }
        }

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
          await auditFailedLogin(email, "USER_NOT_FOUND");
          await registerFailedAttempt(email);
          return null;
        }

        if (!user.active) {
          await auditFailedLogin(email, "USER_INACTIVE");
          return null;
        }

        const isValid = await compare(credentials.password as string, user.passwordHash);
        if (!isValid) {
          await auditFailedLogin(email, "INVALID_PASSWORD");
          await registerFailedAttempt(email);
          return null;
        }

        // Contrasenya correcta però l'usuari té 2FA activat: cal passar pel flux
        // de ticket (POST /api/auth/2fa/precheck primer) — llevat que aquest
        // dispositiu concret s'hagi marcat com a "de confiança" (cookie de 30 dies).
        // No es compta com a intent fallit — la contrasenya era correcta.
        if (user.twoFactorEnabled) {
          const trusted = await verifyTrustedDevice(
            getCookieFromHeader(request, REMEMBER_DEVICE_COOKIE),
            user.id
          );
          if (!trusted) {
            await auditFailedLogin(email, "TWO_FACTOR_REQUIRED");
            return null;
          }
          await audit({
            userId: user.id, userEmail: user.email, action: "TWO_FACTOR_SKIPPED_TRUSTED_DEVICE",
            resource: "User", resourceId: user.id, outcome: "SUCCESS", severity: "INFO",
          }).catch(() => null);
        }

        clearFailedAttempts(email);
        const sessionRecordId = await createUserSession(user.id, request);
        await audit({
          userId: user.id, userEmail: user.email, action: "AUTH_LOGIN", resource: "User",
          resourceId: user.id, outcome: "SUCCESS", severity: "INFO",
        }).catch(() => null);

        return { id: user.id, email: user.email, name: user.name, role: user.role, sessionRecordId, mcpOnly: user.mcpOnly, municipiOnly: user.municipiOnly };
      },
    }),
  ],
});
