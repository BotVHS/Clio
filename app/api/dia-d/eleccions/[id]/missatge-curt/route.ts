/**
 * POST /api/dia-d/eleccions/[id]/missatge-curt — pla C (sense dades mòbils): interpreta un
 * missatge SMS/WhatsApp de resultats ("M 08-019-01-001-A V:312 N:3 B:4 AC:57 …") i, amb
 * `confirma: true`, el desa com a recompte de la mesa (font INTERVENTOR). diad.actes EDIT.
 */
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { errorResponse, zodErrorResponse } from "@/lib/api-utils";
import { checkPermission } from "@/lib/api-permissions";
import { audit } from "@/lib/audit-logger";
import { missatgeCurtSchema } from "@/lib/diad-schemas";
import { candidaturesDeMesa, carregaEleccio, cosInvalid, desaRecompte, json, llegeixJson, metaReq, noTrobat, resumRecompte } from "@/lib/diad";
import { codiMesa, matchCandidatura, parseMissatgeCurt, validaAritmetica } from "@/lib/diad-core";
import type { MissatgeCurtResposta } from "@/lib/diad-contracte";

export const dynamic = "force-dynamic";
type Params = { params: { id: string } };

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await checkPermission("diad.actes", "EDIT");
  if (!perm.ok) return perm.response;
  const user = perm.session.user;
  const e = await carregaEleccio(params.id);
  if (!e) return noTrobat("Elecció");
  const body = await llegeixJson(req);
  if (body === null) return cosInvalid();
  const parsed = missatgeCurtSchema.safeParse(body);
  if (!parsed.success) return zodErrorResponse(parsed.error);
  const m = parseMissatgeCurt(parsed.data.text);
  const errors = [...m.errors];
  const mesa = parsed.data.mesaId
    ? await prisma.diaDMesa.findFirst({ where: { id: parsed.data.mesaId, eleccioId: e.id } })
    : m.mesa
      ? await prisma.diaDMesa.findFirst({ where: { eleccioId: e.id, municipiIne: m.mesa.municipiIne, districte: m.mesa.districte, seccio: m.mesa.seccio, mesa: m.mesa.mesa } })
      : null;
  if (!mesa) errors.push(m.mesaText ? `Codi curt «${m.mesaText}»: indica la mesa` : "La mesa no és d'aquesta elecció");
  const cands = mesa ? candidaturesDeMesa(await prisma.diaDCandidatura.findMany({ where: { eleccioId: e.id } }), mesa.municipiIne) : [];
  const linies = m.candidatures.map((c) => ({ sigles: c.sigles, candidaturaId: matchCandidatura(c.sigles, cands)?.id ?? null, vots: c.vots }));
  for (const l of linies) if (!l.candidaturaId) errors.push(`Candidatura desconeguda: ${l.sigles}`);
  const validacio =
    mesa && m.votants != null
      ? validaAritmetica(
          { electors: m.electors ?? null, votants: m.votants, nuls: m.nuls ?? null, blanc: m.blanc ?? null, valids: m.valids ?? null, linies: linies.map((l) => ({ candidaturaId: l.candidaturaId, sigles: l.sigles, vots: l.vots })) },
          { tipus: e.tipus, candidatures: cands, electorsOficial: mesa.electors }
        )
      : null;
  let registrat = false;
  if (parsed.data.confirma) {
    if (!mesa || m.votants == null || m.nuls == null || m.blanc == null || linies.some((l) => !l.candidaturaId)) {
      return errorResponse(`No es pot desar: ${errors.join("; ") || "falten nuls o blancs"}`, "MISSATGE_INCOMPLET", 400);
    }
    const valors = { electors: m.electors ?? null, votants: m.votants, nuls: m.nuls, blanc: m.blanc, valids: m.valids ?? null, linies: linies.map((l) => ({ candidaturaId: l.candidaturaId!, vots: l.vots })) };
    const { anterior } = await desaRecompte(mesa.id, "INTERVENTOR", valors, { userId: user.id });
    registrat = true;
    await audit({ userId: user.id, userEmail: user.email, action: "DIAD_MISSATGE_CURT", resource: "DiaDMesa", resourceId: mesa.id, details: { eleccioId: e.id, abans: resumRecompte(anterior), despres: resumRecompte(valors), errorsValidacio: validacio?.errors.length ?? 0 }, ...metaReq(req) });
  }
  return json<MissatgeCurtResposta>({
    interpretat: { mesaCodi: mesa ? codiMesa(mesa) : m.mesa?.codi ?? null, mesaId: mesa?.id ?? null, electors: m.electors, votants: m.votants, nuls: m.nuls, blanc: m.blanc, linies },
    errors,
    validacio,
    registrat,
  });
}
