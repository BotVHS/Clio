import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { hash } from "bcryptjs";
import { errorResponse } from "@/lib/api-utils";
import { z } from "zod";
import { hasPermission } from "@/lib/permissions";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { validatePassword } from "@/lib/password-policy";

const VALID_ROLES = ["ADMIN", "ASSESSOR", "COLLABORADOR"] as const;

const schema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(1),
  role: z.enum(VALID_ROLES).default("COLLABORADOR"),
  mcpOnly: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);
  if (session.user.role !== "ADMIN" && !(await hasPermission(session.user.id, session.user.role, "admin.usuaris", "EDIT"))) return errorResponse("No autoritzat", "FORBIDDEN", 403);

  const ipAddress = getClientIp(req);
  const userAgent = getUserAgent(req);

  try {
    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);

    const { name, email, password, role, mcpOnly } = parsed.data;

    if (mcpOnly && role === "ADMIN") {
      return errorResponse("Un compte d'administrador no pot ser \"només MCP\"", "VALIDATION_ERROR", 400);
    }

    // Escalada de privilegis: només un ADMIN pot crear comptes ADMIN.
    // Un delegat amb "admin.usuaris" (no admin) mai pot promoure a ADMIN.
    if (role === "ADMIN" && session.user.role !== "ADMIN") {
      await audit({
        userId: session.user.id,
        userEmail: session.user.email,
        action: "PRIVILEGE_ESCALATION_BLOCKED",
        resource: "User",
        details: { attemptedRole: role, reason: "Delegat intentant crear un ADMIN" },
        outcome: "FAILURE",
        severity: "CRITICAL",
        ipAddress,
        userAgent,
      });
      return errorResponse("Només un administrador pot crear comptes d'administrador", "FORBIDDEN", 403);
    }

    // A.5.17 — política de contrasenyes
    const policy = validatePassword(password, { name, email });
    if (!policy.valid) {
      await audit({
        userId: session.user.id,
        userEmail: session.user.email,
        action: "PASSWORD_POLICY_REJECTED",
        resource: "User",
        details: { context: "register", violations: policy.errors },
        outcome: "FAILURE",
        severity: "WARN",
        ipAddress,
        userAgent,
      });
      return errorResponse(`Contrasenya insegura: ${policy.errors.join(". ")}`, "VALIDATION_ERROR", 400);
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return errorResponse("Aquest email ja existeix", "CONFLICT", 409);

    const passwordHash = await hash(password, 12);
    const user = await prisma.user.create({
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: { name, email, passwordHash, role: role as any, mcpOnly },
      select: { id: true, name: true, email: true, role: true, mcpOnly: true },
    });

    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "USER_CREATE",
      resource: "User",
      resourceId: user.id,
      details: { role: user.role, mcpOnly: user.mcpOnly },
      outcome: "SUCCESS",
      severity: "WARN",
      ipAddress,
      userAgent,
    });

    return NextResponse.json(user, { status: 201 });
  } catch {
    await audit({
      userId: session.user.id,
      userEmail: session.user.email,
      action: "USER_CREATE",
      resource: "User",
      outcome: "ERROR",
      severity: "ERROR",
      ipAddress,
      userAgent,
    });
    return errorResponse("Error creant usuari", "CREATE_ERROR", 500);
  }
}
