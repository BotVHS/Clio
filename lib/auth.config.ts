/**
 * NextAuth v5 config lleuger per al middleware Edge.
 * No importa Prisma ni bcrypt — només defineix JWT i callbacks.
 */
import type { NextAuthConfig } from "next-auth";
import type { Role } from "@prisma/client";
import { isTokenRevoked } from "./token-revocation";

declare module "next-auth" {
  interface Session {
    user: { id: string; email: string; name: string; role: Role };
  }
}

export const authConfig: NextAuthConfig = {
  trustHost: true,
  session: { strategy: "jwt", maxAge: 4 * 60 * 60 },
  pages: { signIn: "/login" },
  callbacks: {
    async jwt({ token, user }) {
      // SEC-HOTFIX-002: Check if token has been revoked (logout or suspicious activity)
      // Now checks both in-memory cache and database for persistence
      if (await isTokenRevoked(token.sub)) {
        // Token has been explicitly revoked, invalidate it
        return null;
      }

      if (user) {
        token.id = user.id as string;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        token.role = (user as any).role;
      }
      return token;
    },
    async session({ session, token }) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).id = token.id;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (session.user as any).role = token.role;
      return session;
    },
  },
  providers: [], // buit per al middleware — els providers reals estan a auth.ts
};
