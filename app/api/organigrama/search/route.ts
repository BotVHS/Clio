import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkPermission } from "@/lib/api-permissions";
import type { OrgNode } from "@/lib/organigrama/types";
import { creaRedactor } from "@/lib/atles-organigrama-servei";

export interface SearchHit {
  organigramaId: string;
  organigramaNom: string;
  nodeId: string;
  nodeType: string;
  nom: string;
  carrec?: string;
}

const norm = (s: string) => s.toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "");

// ─── GET /api/organigrama/search?q=… ───────────────────────────────────────────
// Cerca una persona, entitat, òrgan o secretaria en TOTS els organigrames
// (no només el que es té obert).
export async function GET(req: NextRequest) {
  const perm = await checkPermission("organigrama", "VIEW");
  if (!perm.ok) return perm.response;

  const q = norm((req.nextUrl.searchParams.get("q") ?? "").trim());
  if (q.length < 2) return NextResponse.json([]);

  const orgs = await prisma.organigrama.findMany({
    where: { arxivat: false },
    select: { id: true, nom: true, dades: true },
    take: 300,
  });

  const hits: SearchHit[] = [];
  const redacta = creaRedactor(perm.session.user.id, perm.session.user.role);
  for (const o of orgs) {
    const nodes = ((await redacta(o.dades)) as { nodes?: OrgNode[] } | null)?.nodes ?? [];
    for (const n of nodes) {
      if (n.type !== "persona" && n.type !== "organ" && n.type !== "secretaria") continue;
      const hay = norm(`${n.data.nom ?? ""} ${n.data.carrec ?? ""} ${n.data.territori ?? ""} ${(n.data.membres ?? []).map((m) => m.nom).join(" ")}`);
      if (!hay.includes(q)) continue;
      hits.push({ organigramaId: o.id, organigramaNom: o.nom, nodeId: n.id, nodeType: n.type, nom: n.data.nom || "", carrec: n.data.carrec });
      if (hits.length >= 100) return NextResponse.json(hits);
    }
  }
  return NextResponse.json(hits);
}
