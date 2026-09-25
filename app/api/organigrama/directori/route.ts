import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import type { OrgNode } from "@/lib/organigrama/types";

// ─── GET /api/organigrama/directori ────────────────────────────────────────────
// Persones (i entitats) de tots els organigrames, per poder-les reutilitzar en
// més d'un lloc sense haver-les de tornar a escriure.
export async function GET() {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;

  const orgs = await prisma.organigrama.findMany({
    where: { arxivat: false },
    select: { dades: true },
    take: 300,
  });

  const seen = new Map<string, { nom: string; carrec?: string; email?: string; telefon?: string; fotoUrl?: string; territori?: string; kind: "persona" | "secretaria" }>();
  for (const o of orgs) {
    const nodes = (o.dades as { nodes?: OrgNode[] } | null)?.nodes ?? [];
    for (const n of nodes) {
      if (n.type !== "persona" && n.type !== "secretaria") continue;
      const nom = n.data?.nom?.trim();
      if (!nom || (n.type === "persona" && n.data.estat === "VACANT")) continue;
      const key = `${n.type}:${nom.toLowerCase()}:${(n.data.carrec ?? "").toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.set(key, {
        nom, kind: n.type,
        carrec: n.data.carrec, email: n.data.email, telefon: n.data.telefon,
        fotoUrl: n.data.fotoUrl, territori: n.data.territori,
      });
      if (seen.size >= 500) break;
    }
    if (seen.size >= 500) break;
  }

  return NextResponse.json(Array.from(seen.values()).sort((a, b) => a.nom.localeCompare(b.nom, "ca")));
}
