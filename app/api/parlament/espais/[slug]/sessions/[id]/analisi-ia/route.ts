import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import type { AnalisiSessioResponse } from "@/lib/parlament-plens-ia";
import { MOTIU_AUTO_LABEL } from "@/lib/parlament-plens-ia-pipeline";
import { COMPROMIS_INCLUDE, PROPOSTA_INCLUDE, analisiVigent, serialitzarCompromis, serialitzarProposta } from "@/lib/parlament-plens-ia-server";
import { cancellaFeines, encuaSessioManual, feinaDTO, proveidorAnalisi } from "@/lib/parlament-plens-ia-worker";
import { potAnalitzarSessio, potVeureSessio } from "@/lib/parlament-plens-ia-access";

type Params = { params: { slug: string; id: string } };

/**
 * Anàlisi IA d'una sessió.
 *   GET  → AnalisiSessioResponse: vigent, propostes pendents, feina, compromisos (plens/comissions.veure sobre l'òrgan)
 *   POST { accio: "analitza" | "refes" | "cancella" }  (plens/comissions.analitzar sobre l'òrgan)
 */
async function sessio(espaiId: string, id: string) {
  if (!/^[a-z0-9]{10,40}$/i.test(id)) return null;
  return prisma.parlamentSessio.findFirst({ where: { id, espaiId }, select: { id: true, organCodi: true, legislatura: true } });
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.veure", "comissions.veure"]);
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;
  const s = await sessio(espaiId, params.id);
  if (!s || !potVeureSessio(perm.access, s.organCodi)) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  const [vigent, pendents, feina, compromisos, grups, dips, prov, transcripcions] = await Promise.all([
    analisiVigent(espaiId, s.id),
    prisma.parlamentAnalisiProposta.findMany({ where: { espaiId, sessioId: s.id, fase: "SESSIO", estat: "PENDENT" }, include: PROPOSTA_INCLUDE, orderBy: { createdAt: "desc" } }),
    prisma.parlamentAnalisiFeina.findFirst({ where: { espaiId, sessioId: s.id, fase: "SESSIO" }, orderBy: { createdAt: "desc" } }),
    prisma.parlamentCompromis.findMany({ where: { espaiId, sessioId: s.id }, include: COMPROMIS_INCLUDE, orderBy: { numero: "asc" } }),
    prisma.parlamentGrup.findMany({ where: { espaiId, legislatura: s.legislatura }, select: { codi: true, nom: true, sigles: true, color: true, propi: true } }),
    prisma.parlamentDiputat.findMany({ where: { espaiId, legislatura: s.legislatura }, select: { codi: true, nomComplet: true } }),
    proveidorAnalisi(espaiId),
    prisma.parlamentTranscripcioIa.count({ where: { espaiId, estat: "COMPLETAT", video: { sessioId: s.id } } }),
  ]);
  const persones: Record<string, string> = Object.fromEntries(dips.map((d) => [d.codi, d.nomComplet]));
  const r: AnalisiSessioResponse = {
    vigent,
    pendents: pendents.map(serialitzarProposta),
    feina: feina ? feinaDTO(feina) : null,
    compromisos: compromisos.map(serialitzarCompromis),
    grups,
    persones,
    potAnalitzar: potAnalitzarSessio(perm.access, s.organCodi),
    model: prov.prov?.model ?? null,
    motiu: !prov.prov ? "Cap proveïdor d'IA configurat" : transcripcions ? null : "La sessió encara no té transcripció pròpia: s'analitzarà la del Parlament (si n'hi ha) i quedarà marcat.",
  };
  return NextResponse.json(r, { headers: { "Cache-Control": "private, no-store" } });
}

const postSchema = z.object({ accio: z.enum(["analitza", "refes", "cancella"]) });

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, ["plens.analitzar", "comissions.analitzar"]);
  if (!perm.ok) return perm.response;
  const parsed = postSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse("Dades invàlides", "VALIDATION_ERROR", 400);
  const espaiId = perm.access.espai.id;
  const s = await sessio(espaiId, params.id);
  if (!s) return errorResponse("Sessió no trobada", "NOT_FOUND", 404);
  if (!potAnalitzarSessio(perm.access, s.organCodi)) return errorResponse("No tens permís per analitzar aquesta sessió", "FORBIDDEN", 403);
  if (parsed.data.accio === "cancella") {
    const n = await cancellaFeines(espaiId, { sessioId: s.id, fase: "SESSIO" });
    await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_CANCEL", resource: "ParlamentSessio", resourceId: s.id, details: { cancellades: n } });
    return NextResponse.json({ ok: true, cancellades: n });
  }
  const prov = await proveidorAnalisi(espaiId);
  if (!prov.prov) return errorResponse("Cap proveïdor d'IA configurat (Configuració → Model d'IA)", "VALIDATION_ERROR", 409);
  // A mà sempre es torna a analitzar (encara que aquesta versió ja s'hagués analitzat o rebutjat); mai dues alhora
  const r = await encuaSessioManual(espaiId, s.id, { forca: true, disparadaPer: perm.session.user.id });
  await auditParlament(perm, req, { action: "PARLAMENT_ANALISI_IA_RUN", resource: "ParlamentSessio", resourceId: s.id, details: { accio: parsed.data.accio, encuada: r.encuada, motiu: r.motiu, feinaId: r.feinaId ?? null } });
  if (!r.encuada) return NextResponse.json({ ok: false, motiu: r.motiu, error: MOTIU_AUTO_LABEL[r.motiu] }, { status: 409 });
  return NextResponse.json({ ok: true, feinaId: r.feinaId }, { status: 202 });
}
