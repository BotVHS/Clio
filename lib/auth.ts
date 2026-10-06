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
import { esEmailMasterBootstrap } from "./roles";
import { sincronitzaImpersonacio, type ImpersonacioToken } from "./impersonacio";
import { resolImpersonacioDb } from "./impersonacio-server";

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
    /**
     * Impersonació activa (només MASTER). Còpia de l'estat autoritatiu de la BD
     * (UserSession.impersonantUserId...), revalidada a cada refresc — vegeu lib/impersonacio.ts.
     */
    imp?: ImpersonacioToken;
    /**
     * Instant (s) del login. A diferència d'`iat`, que Auth.js renova cada cop
     * que torna a codificar la cookie, aquest valor no canvia mai: és el que
     * es compara amb passwordChangedAt per invalidar sessions antigues.
     */
    loginAt?: number;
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
  // X-Real-IP el fixa nginx; el primer element d'X-Forwarded-For el pot falsejar el client
  const realIp = request.headers.get("x-real-ip");
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ipAddress = realIp?.trim() || (forwardedFor ? forwardedFor.split(",")[0].trim() : null);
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

/**
 * Revalidació de sessions: les crides a auth() dels Route Handlers i Server
 * Components no poden reescriure la cookie, de manera que `revalidatedAt` no
 * persisteix i cada petició tornava a consultar la BD (i a auditar el mateix
 * canvi de rol). Es guarda el resultat en memòria del procés durant 60 s.
 */
const REVALIDACIO_MS = 60_000;
type Revalidacio = {
  at: number;
  role: Role;
  twoFactorEnabled: boolean;
  mcpOnly: boolean;
  municipiOnly: boolean;
  /** Impersonació vigent segons la BD (null = cap) */
  imp: ImpersonacioToken | null;
};
const revalidacions = new Map<string, Revalidacio>();
/** Últim canvi de rol auditat per sessió (evita una fila d'auditoria per petició). */
const rolAuditat = new Map<string, Role>();

function recordaRevalidacio(key: string, r: Revalidacio): void {
  if (revalidacions.size > 5000) {
    const limit = Date.now() - REVALIDACIO_MS;
    revalidacions.forEach((v, k) => { if (v.at < limit) revalidacions.delete(k); });
    if (rolAuditat.size > 5000) rolAuditat.clear();
  }
  revalidacions.set(key, r);
}

/** Oblida la revalidació en memòria d'una sessió (p. ex. en iniciar/acabar una impersonació). */
export function oblidaRevalidacio(sid: string | null | undefined): void {
  if (sid) revalidacions.delete(sid);
}

/**
 * Bootstrap opcional de MASTER per variable d'entorn (MASTER_EMAILS, separats per
 * comes): en iniciar sessió, un compte de la llista que encara no és MASTER ho
 * passa a ser (i deixa de ser "només MCP"/"només municipi"). Auditat com a canvi de rol.
 */
async function aplicaBootstrapMaster<U extends { id: string; email: string; role: Role; mcpOnly: boolean; municipiOnly: boolean }>(
  user: U
): Promise<U> {
  if (user.role === "MASTER" || !esEmailMasterBootstrap(user.email, process.env.MASTER_EMAILS)) return user;
  try {
    await prisma.user.update({ where: { id: user.id }, data: { role: "MASTER", mcpOnly: false, municipiOnly: false } });
    await audit({
      userId: user.id, userEmail: user.email, action: "USER_ROLE_CHANGE", resource: "User", resourceId: user.id,
      details: { from: user.role, to: "MASTER", via: "MASTER_EMAILS" }, outcome: "SUCCESS", severity: "CRITICAL",
    }).catch(() => null);
    return { ...user, role: "MASTER" as Role, mcpOnly: false, municipiOnly: false };
  } catch (e) {
    console.error("[auth] No s'ha pogut aplicar MASTER_EMAILS:", e);
    return user;
  }
}

export const { handlers, signIn, signOut, auth, unstable_update } = NextAuth({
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
        token.loginAt = Math.floor(Date.now() / 1000);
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
        // La memòria cau de revalidació no ha de tornar a imposar el valor antic
        if (token.sid) revalidacions.delete(token.sid);
      }

      // A.5.18 / A.8.5 — revalidació de la sessió contra la BD.
      // Sense això, bloquejar o degradar un usuari no tenia efecte fins que
      // el JWT caducava (fins a 4 h). Es revalida com a molt cada 60 s.
      if (token.id) {
        // Tot login crea una UserSession: un token sense `sid` no és legítim
        // (p. ex. forjat amb un secret filtrat) i no es pot revocar.
        if (!token.sid) return null;

        const now = Date.now();
        const cache = revalidacions.get(token.sid);
        // Una impersonació caducada força la revalidació (per tancar-la i auditar-la)
        const impCaducada = !!cache?.imp && cache.imp.expiraAt <= now;
        if (cache && now - cache.at < REVALIDACIO_MS && !impCaducada) {
          token.role = cache.role;
          token.twoFactorEnabled = cache.twoFactorEnabled;
          token.mcpOnly = cache.mcpOnly;
          token.municipiOnly = cache.municipiOnly;
          token.imp = sincronitzaImpersonacio(token.imp, cache.imp, trigger === "update") ?? undefined;
          return token;
        }

        try {
          const [current, sessionRecord] = await Promise.all([
            prisma.user.findUnique({
              where: { id: token.id as string },
              select: { active: true, role: true, passwordChangedAt: true, twoFactorEnabled: true, mcpOnly: true, municipiOnly: true },
            }),
            prisma.userSession.findUnique({
              where: { id: token.sid },
              select: { revokedAt: true, impersonantUserId: true, impersonacioIniciAt: true, impersonacioExpiraAt: true },
            }),
          ]);

          // Contrasenya canviada després del login → sessió invalidada. Es compara
          // amb loginAt (fix) i no amb iat, que es renova a cada petició. Els
          // tokens anteriors a loginAt compten com a emesos a l'instant 0.
          const emesAt = typeof token.loginAt === "number" ? token.loginAt * 1000 : 0;
          if (current?.passwordChangedAt && current.passwordChangedAt.getTime() > emesAt) {
            revalidacions.delete(token.sid);
            await audit({
              userId: token.id as string,
              action: "SESSION_REJECTED",
              resource: "Session",
              sessionId: token.sid,
              details: { reason: "PASSWORD_CHANGED" },
              outcome: "FAILURE",
              severity: "WARN",
            }).catch(() => null);
            return null;
          }

          // Compte eliminat o desactivat → sessió invalidada immediatament
          if (!current || !current.active) {
            revalidacions.delete(token.sid);
            await audit({
              userId: token.id as string,
              action: "SESSION_REJECTED",
              resource: "Session",
              sessionId: token.sid,
              details: { reason: current ? "USER_INACTIVE" : "USER_DELETED" },
              outcome: "FAILURE",
              severity: "WARN",
            }).catch(() => null);
            return null;
          }

          // Sessió revocada (logout des d'aquest o un altre dispositiu, o des de
          // /compte/sessions) → invalidada immediatament, sense esperar la caducitat del JWT.
          if (!sessionRecord || sessionRecord.revokedAt) {
            revalidacions.delete(token.sid);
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
          // (s'audita un sol cop per sessió i rol, no a cada petició)
          if (current.role !== token.role && rolAuditat.get(token.sid) !== current.role) {
            rolAuditat.set(token.sid, current.role);
            await audit({
              userId: token.id as string,
              action: "USER_ROLE_CHANGE",
              resource: "Session",
              sessionId: token.sid,
              details: { from: token.role, to: current.role, applied: "session-refresh" },
              outcome: "SUCCESS",
              severity: "WARN",
            }).catch(() => null);
          }

          // Impersonació (MASTER): l'estat de la BD és l'autoritatiu. Només s'aplica
          // si el token ja la portava (o en un refresc explícit, trigger "update",
          // que és el que fa l'endpoint d'inici) — vegeu lib/impersonacio.ts.
          const impDb = await resolImpersonacioDb({
            sid: token.sid,
            realUserId: token.id as string,
            realRole: current.role,
            record: sessionRecord,
            now,
          });

          token.role = current.role;
          token.twoFactorEnabled = current.twoFactorEnabled;
          token.mcpOnly = current.mcpOnly;
          token.municipiOnly = current.municipiOnly;
          token.imp = sincronitzaImpersonacio(token.imp, impDb, trigger === "update") ?? undefined;
          token.revalidatedAt = now;
          recordaRevalidacio(token.sid, {
            at: now,
            role: current.role,
            twoFactorEnabled: current.twoFactorEnabled,
            mcpOnly: current.mcpOnly,
            municipiOnly: current.municipiOnly,
            imp: impDb,
          });

          // best-effort — no bloqueja la resposta si falla
          prisma.userSession
            .update({ where: { id: token.sid }, data: { lastSeenAt: new Date() } })
            .catch(() => null);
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

        if (token.imp) {
          await audit({
            userId: token.id as string,
            action: "MASTER_IMPERSONACIO_FI",
            resource: "User",
            resourceId: token.imp.targetId,
            sessionId: token.sid,
            details: { motiu: "LOGOUT", impersonatorId: token.id as string, targetId: token.imp.targetId },
            outcome: "SUCCESS",
            severity: "WARN",
          }).catch(() => null);
        }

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
          const u2 = await aplicaBootstrapMaster(user);
          await audit({
            userId: user.id, userEmail: user.email, action: "TWO_FACTOR_LOGIN_SUCCESS",
            resource: "User", resourceId: user.id, details: { method: factorMethod },
            outcome: "SUCCESS", severity: "INFO",
          }).catch(() => null);

          return { id: user.id, email: user.email, name: user.name, role: u2.role, sessionRecordId, mcpOnly: u2.mcpOnly, municipiOnly: u2.municipiOnly };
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
        const u2 = await aplicaBootstrapMaster(user);
        await audit({
          userId: user.id, userEmail: user.email, action: "AUTH_LOGIN", resource: "User",
          resourceId: user.id, outcome: "SUCCESS", severity: "INFO",
        }).catch(() => null);

        return { id: user.id, email: user.email, name: user.name, role: u2.role, sessionRecordId, mcpOnly: u2.mcpOnly, municipiOnly: u2.municipiOnly };
      },
    }),
  ],
});
