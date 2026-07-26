import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { hash } from "bcryptjs";
import { errorResponse } from "@/lib/api-utils";
import { z } from "zod";
import { hasPermission } from "@/lib/permissions";

const VALID_ROLES = ["ADMIN", "ASSESSOR", "COLLABORADOR"] as const;
type ValidRole = (typeof VALID_ROLES)[number];

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6),
  role: z.enum(VALID_ROLES).default("COLLABORADOR"),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.usuaris", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

    const { name, email, password, role } = parsed.data;

    // Escalada de privilegis: només un ADMIN pot crear comptes ADMIN.
    // Un delegat amb "admin.usuaris" (no admin) mai pot promoure a ADMIN.
    if (role === "ADMIN" && session.user.role !== "ADMIN") {
      return errorResponse("Només un administrador pot crear comptes d'administrador", "FORBIDDEN", 403);
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return errorResponse("Aquest email ja existeix", "CONFLICT", 409);

    const passwordHash = await hash(password, 10);
    const user = await prisma.user.create({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: { name, email, passwordHash, role: role as any },
      select: { id: true, name: true, email: true, role: true },
    });

    return NextResponse.json(user, { status: 201 });
  } catch {
    return errorResponse("Error creant usuari", "CREATE_ERROR", 500);
  }
}
