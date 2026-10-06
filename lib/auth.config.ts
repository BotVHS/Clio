/**
 * NextAuth v5 config lleuger per al middleware Edge.
 * No importa Prisma ni bcrypt — només defineix JWT i callbacks.
 */
import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";
import { usuariEfectiu } from "./impersonacio";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      email: string;
      name: string;
      role: Role;
      /** Identificador de la UserSession d'aquest login concret (vegeu prisma/schema.prisma) */
      sessionId?: string;
      /** A.8.5 — si l'usuari té TOTP i/o passkey confirmats */
      twoFactorEnabled?: boolean;
      /** Compte restringit a l'accés MCP: sense panell normal, només /compte/* i l'API MCP */
      mcpOnly?: boolean;
      /** Compte exclusiu de municipis: sense Clio, només /municipi/* i /api/municipi/* */
      municipiOnly?: boolean;
      /**
       * Usuari MASTER real (no impersonant). A la sessió un MASTER té `role: "ADMIN"`
       * (superconjunt, vegeu lib/roles.ts); aquest flag el distingeix.
       */
      master?: boolean;
      /**
       * Impersonació activa: session.user és l'usuari EFECTIU (impersonat) i aquí
       * hi ha el MASTER real. Vegeu lib/impersonacio.ts.
       */
      impersonador?: { id: string; name: string; email: string; expiraAt: number } | null;
    };
  }
}

export const authConfig: NextAuthConfig = {
  trustHost: true,
  session: { strategy: "jwt", maxAge: 4 * 60 * 60 },
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, user }) {
      // NOTE: Token revocation check (isTokenRevoked) is intentionally NOT here —
      // this config runs in Edge Runtime (middleware) where Prisma is unavailable.
      // The revocation check runs in auth.ts (Node.js only).
      if (user) {
        token.id = user.id as string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.role = (user as any).role;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.sid = (user as any).sessionRecordId;
      }
      return token;
    },
    async session({ session, token }) {
      // Usuari efectiu: el real (MASTER normalitzat a ADMIN + flag `master`) o,
      // amb una impersonació vigent, l'usuari impersonat — vegeu lib/impersonacio.ts.
      // Aquest callback també corre al middleware (Edge): ha de ser pur.
      const u = usuariEfectiu(token);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const su = session.user as any;
      su.id = u.id;
      su.role = u.role;
      su.name = u.name || su.name;
      su.email = u.email || su.email;
      su.sessionId = token.sid;
      su.twoFactorEnabled = u.twoFactorEnabled;
      su.mcpOnly = u.mcpOnly;
      su.municipiOnly = u.municipiOnly;
      su.master = u.master;
      su.impersonador = u.impersonador;
      return session;
    },
  },
  providers: [], // buit per al middleware — els providers reals estan a auth.ts
};
