import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { compare } from "bcryptjs";
import { prisma } from "./prisma";
import { checkRateLimit } from "./rate-limit";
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
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contrasenya", type: "password" },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) return null;

        const email = (credentials.email as string).toLowerCase().trim();

        // Rate limiting: 5 intents per email cada 15 minuts (desactivat en dev)
        if (process.env.NODE_ENV === "production") {
          const rl = checkRateLimit(`login:${email}`, 5, 15 * 60 * 1000);
          if (!rl.allowed) return null;
        }

        const user = await prisma.user.findUnique({ where: { email } });
        if (!user || !user.active) return null;

        const isValid = await compare(credentials.password as string, user.passwordHash);
        if (!isValid) return null;

        prisma.auditLog.create({
          data: {
            userId: user.id,
            userEmail: user.email,
            action: "AUTH_LOGIN",
            resource: "User",
            resourceId: user.id,
            outcome: "SUCCESS",
            severity: "INFO",
          },
        }).catch(() => null);

        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
});
