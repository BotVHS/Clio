/**
 * GET /api/dia-d/eleccions/[id]/persones/[pid]/dades — DNI, telèfon i correu desxifrats.
 * Permís diad.persones.dni VIEW. Cada consulta queda auditada (DIAD_PERSONA_DADES_VIEW).
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { desxifra, json, metaReq, noTrobat } from "@/lib/diad";
import type { PersonaDades } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string; pid: string } };

export async function GET(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.persones.dni", "VIEW");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const p = await prisma.diaDPersona.findFirst({ where: { id: params.pid, eleccioId: params.id } });
  if (!p) return noTrobat("Persona");
  await audit({
    userId: user.id,
    userEmail: user.email,
    action: "DIAD_PERSONA_DADES_VIEW",
    resource: "DiaDPersona",
    resourceId: p.id,
    details: { eleccioId: params.id, camps: ["dni", "telefon", "email"] },
    severity: "WARN",
    ...metaReq(req),
  });
  return json<PersonaDades>({
    id: p.id,
    nom: p.nom,
    dni: desxifra(p.dniXifrat, "diad.dni"),
    telefon: desxifra(p.telefonXifrat, "diad.telefon"),
    email: desxifra(p.emailXifrat, "diad.email"),
    notes: p.notes,
  });
}
