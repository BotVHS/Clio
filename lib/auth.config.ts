/**
 * NextAuth v5 config lleuger per al middleware Edge.
 * No importa Prisma ni bcrypt — només defineix JWT i callbacks.
 */
import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";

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
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).id = token.id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).role = token.role;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).sessionId = token.sid;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).twoFactorEnabled = token.twoFactorEnabled;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).mcpOnly = token.mcpOnly ?? false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).municipiOnly = token.municipiOnly ?? false;
      return session;
    },
  },
  providers: [], // buit per al middleware — els providers reals estan a auth.ts
};
