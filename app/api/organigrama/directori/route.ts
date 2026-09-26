import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import { buildDirectory } from "@/lib/organigrama/directori";
import type { OrgNode } from "@/lib/organigrama/types";

// ─── GET /api/organigrama/directori ────────────────────────────────────────────
// Persones (i entitats) de tots els organigrames, per poder-les reutilitzar en
// més d'un lloc sense haver-les de tornar a escriure.
export async function GET() {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;

  const orgs = await prisma.organigrama.findMany({ where: { arxivat: false }, select: { dades: true }, take: 300 });
  const docs = orgs.map((o) => o.dades as { nodes?: OrgNode[] } | null).filter((d): d is { nodes?: OrgNode[] } => !!d);
  return NextResponse.json(buildDirectory(docs));
}
