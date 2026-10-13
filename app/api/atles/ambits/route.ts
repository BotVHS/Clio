import { randomUUID } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { arbreAtles, invalidaArbre } from "@/lib/atles-access";
import { ambitNode, auditAtles, cos, guarda, potVeureAmbit } from "@/lib/atles-api";
import { invalidaAtles } from "@/lib/atles-dades";
import { ambitId as ambitIdSchema } from "@/lib/atles-schemas";
import { normalitza } from "@/lib/atles-noms";
import type { AtlesAmbitLlista, AtlesAmbitResum, AtlesAmbitTipus } from "@/lib/atles-contracte";

export const dynamic = "force-dynamic";

const TIPUS = new Set(["CATALUNYA", "VEGUERIA", "DEMARCACIO", "MUNICIPI", "DISTRICTE", "BARRI", "ALTRE"]);

/**
 * GET /api/atles/ambits?q=&tipus=MUNICIPI,BARRI&pare=&limit= — cerca d'àmbits (cercador,
 * selector d'abast, combobox). Inclou els de fora d'abast marcats `fora` (el nom d'un
 * municipi és públic), però la resta de rutes no en donen dades.
 */
export async function GET(req: NextRequest) {
  const g = await guarda(req, "atles", "VIEW");
  if (!g.ok) return g.response;
  const sp = req.nextUrl.searchParams;
  const q = normalitza(sp.get("q") ?? "");
  const tipus = (sp.get("tipus") ?? "").split(",").filter((t) => TIPUS.has(t)) as AtlesAmbitTipus[];
  const pare = sp.get("pare");
  const limit = Math.min(2000, Math.max(1, Number(sp.get("limit")) || 50));
  const { ambits } = await arbreAtles();
  const puntua = (nom: string): number => {
    if (!q) return 5;
    const n = normalitza(nom);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (n.split(" ").some((p) => p.startsWith(q))) return 2;
    if (n.includes(q)) return 3;
    return 9;
  };
  const out = ambits
    .filter((a) => a.actiu !== false && (!tipus.length || tipus.includes(a.tipus)) && (!pare || a.parentId === pare))
    .map((a) => ({ a, p: /^\d{5}$/.test(sp.get("q") ?? "") ? (a.municipiIne === sp.get("q") ? 0 : 9) : puntua(a.nom) }))
    .filter((x) => x.p < 9)
    .sort((x, y) => x.p - y.p || (y.a.poblacio ?? 0) - (x.a.poblacio ?? 0) || x.a.nom.localeCompare(y.a.nom, "ca"))
    .slice(0, limit)
    .map(({ a }) => ({
      id: a.id,
      tipus: a.tipus,
      codi: a.codi,
      nom: a.nom,
      parentId: a.parentId,
      municipiIne: a.municipiIne ?? null,
      comarcaCodi: a.comarcaCodi ?? null,
      vegueriaCodi: a.vegueriaCodi ?? null,
      poblacio: a.poblacio ?? null,
      fora: !potVeureAmbit(g.ctx, a.id),
    }));
  const resposta: AtlesAmbitLlista = { ambits: out };
  return NextResponse.json(resposta);
}

const ambitCrea = z.object({
  nom: z.string().trim().min(1).max(160),
  parentId: ambitIdSchema,
});

/**
 * POST /api/atles/ambits — àmbit personalitzat (tipus ALTRE): comarca no oficial creada pel
 * Comitè de Govern (estatuts art. 26.5) o agrupació exterior (art. 13). Penja d'un àmbit
 * existent (p. ex. una vegueria o Catalunya). Requereix atles.configuracio.
 */
export async function POST(req: NextRequest) {
  const g = await guarda(req, "atles.configuracio", "EDIT");
  if (!g.ok) return g.response;
  const b = await cos(req, ambitCrea);
  if (!b.ok) return b.response;
  const pare = await ambitNode(b.data.parentId);
  if (!pare) return errorResponse("Àmbit pare desconegut", "VALIDATION_ERROR", 400);
  const id = `X${randomUUID().replace(/-/g, "").slice(0, 20)}`;
  const a = await prisma.atlesAmbit.create({
    data: { id, tipus: "ALTRE", codi: id.slice(1), nom: b.data.nom, parentId: pare.id, vegueriaCodi: pare.vegueriaCodi ?? null, comarcaCodi: pare.comarcaCodi ?? null, oficial: false },
  });
  await auditAtles(g.ctx, "ATLES_CATALEG_CREATE", "AtlesAmbit", a.id, { nom: a.nom, parentId: pare.id });
  invalidaArbre();
  invalidaAtles();
  const resposta: AtlesAmbitResum = { id: a.id, tipus: "ALTRE", codi: a.codi, nom: a.nom, parentId: a.parentId, municipiIne: null, comarcaCodi: a.comarcaCodi, vegueriaCodi: a.vegueriaCodi, poblacio: null, fora: false };
  return NextResponse.json(resposta, { status: 201 });
}
