import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "./prisma";
import { checkRateLimit } from "./rate-limit";
import { audit } from "./audit-logger";
import { revokeToken, startTokenRevocationCleanup, isTokenRevoked } from "./token-revocation";
import { isLockedOut, registerFailedAttempt, clearFailedAttempts } from "./account-lockout";
import type { Role } from "@prisma/client";
import { authConfig } from "./auth.config";

declare module "next-auth" {
  interface Session {
    user: { id: string; email: string; name: string; role: Role };
  }
  interface User {
    role: Role;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: Role;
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

// SEC-001: Start token revocation cleanup on module load
if (typeof window === "undefined") {
  // Server-side only
  startTokenRevocationCleanup();
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  callbacks: {
    ...authConfig.callbacks,
    // SEC-HOTFIX-002: Check token revocation (Node.js only — Prisma not available in Edge)
    async jwt({ token, user, trigger, session }) {
      if (await isTokenRevoked(token.sub)) {
        return null;
      }
      if (user) {
        token.id = user.id as string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.role = (user as any).role;
        return token;
      }

      // Permet refrescar el nom a la sessió sense re-login, via
      // useSession().update({ name }) — vegeu app/api/me/profile/route.ts
      if (trigger === "update" && session && typeof session === "object" && "name" in session) {
        const newName = (session as { name?: unknown }).name;
        if (typeof newName === "string" && newName.trim()) token.name = newName.trim();
      }

      // A.5.18 / A.8.5 — revalidació de la sessió contra la BD.
      // Sense això, bloquejar o degradar un usuari no tenia efecte fins que
      // el JWT caducava (fins a 4 h). Es revalida com a molt cada 60 s.
      const now = Date.now();
      const lastCheck = typeof token.revalidatedAt === "number" ? token.revalidatedAt : 0;
      if (token.id && now - lastCheck > 60_000) {
        try {
          const current = await prisma.user.findUnique({
            where: { id: token.id as string },
            select: { active: true, role: true, passwordChangedAt: true },
          });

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
              sessionId: token.sub,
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
              sessionId: token.sub,
              details: { reason: current ? "USER_INACTIVE" : "USER_DELETED" },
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
              sessionId: token.sub,
              details: { from: token.role, to: current.role, applied: "session-refresh" },
              outcome: "SUCCESS",
              severity: "WARN",
            }).catch(() => null);
            token.role = current.role;
          }

          token.revalidatedAt = now;
        } catch {
          // Error de BD: es manté la sessió per no bloquejar l'app en un incident
        }
      }

      return token;
    },
    // SEC-001: Revoke token on logout
    async signOut({ token }) {
      if (token?.sub && typeof token.exp === 'number') {
        // Revoke the token - prevent reuse even if client keeps the cookie
        await revokeToken(token.sub, token.exp * 1000);  // exp is in seconds, convert to ms

        // Audit the logout
        await audit({
          userId: token.sub,
          action: "AUTH_LOGOUT",
          resource: "Session",
          sessionId: token.sub,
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
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          // SEC-003: Audit missing credentials
          await auditFailedLogin("", "MISSING_CREDENTIALS");
          return null;
        }

        const email = (credentials.email as string).toLowerCase().trim();

        // A.8.5 — bloqueig del compte després de N intents fallits consecutius.
        // A diferència del rate limiting, es manté actiu també en desenvolupament.
        const lockout = isLockedOut(email);
        if (lockout.locked) {
          await auditFailedLogin(email, "ACCOUNT_LOCKED");
          return null;
        }

        // Rate limiting: 5 intents per email cada 15 minuts (desactivat en dev)
        if (process.env.NODE_ENV === "production") {
          const rl = checkRateLimit(`login:${email}`, 5, 15 * 60 * 1000);
          if (!rl.allowed) {
            // SEC-008: Audit rate limit hits
            await auditRateLimitHit(email);
            return null;
          }
        }

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user) {
          // SEC-003: Audit user not found
          await auditFailedLogin(email, "USER_NOT_FOUND");
          await registerFailedAttempt(email);
          return null;
        }

        if (!user.active) {
          // SEC-003: Audit inactive user
          await auditFailedLogin(email, "USER_INACTIVE");
          return null;
        }

        const isValid = await compare(credentials.password as string, user.passwordHash);
        if (!isValid) {
          // SEC-003: Audit invalid password
          await auditFailedLogin(email, "INVALID_PASSWORD");
          await registerFailedAttempt(email);
          return null;
        }

        // Inici de sessió correcte: es reinicia el comptador d'intents fallits
        clearFailedAttempts(email);

        // SEC-001: Successful login (audit after verification)
        await audit({
          userId: user.id,
          userEmail: user.email,
          action: "AUTH_LOGIN",
          resource: "User",
          resourceId: user.id,
          outcome: "SUCCESS",
          severity: "INFO",
        }).catch(() => null);

        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
});
