/**
 * Eines MCP de l'anàlisi IA de les sessions del Parlament. NOMÉS servidor.
 *
 * - Lectura: espais parlamentaris de l'usuari, sessions amb transcripció
 *   pròpia, dossier d'una sessió (transcripció pròpia per intervencions amb
 *   ids S<n>, ordre del dia, acords, grups, persones, compromisos anteriors) +
 *   GUIA amb els esquemes JSON, anàlisis existents, dossier transversal i de
 *   seguiment.
 * - Escriptura: `parlament_enviar_analisi` deixa l'anàlisi en QUARANTENA
 *   (lib/parlament-plens-ia-server.ts). Cal el permís «Analitzar amb IA»
 *   (plens.analitzar / comissions.analitzar sobre l'òrgan).
 *
 * Mateixos permisos que a l'app (membre de l'espai + plens/comissions.veure
 * amb àmbit d'òrgan) i cada crida queda a l'auditoria (MCP_TOOL_CALL;
 * denegacions: PARLAMENT_ACCESS_DENIED amb via MCP).
 */

import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { canEnterParlament, getParlamentAccess, listUserEspaisParlament, potParlament, potSobreOrgan, type ParlamentAccess } from "./parlament-espai-access";
import { McpToolError } from "./mcp-tools";
import type { McpAuthUser } from "./mcp-auth";
import { carregaDossier } from "./parlament-plens-dossier-server";
import { contextDossier, enriqueixAmbDossier, paginaDossier, refsDossier } from "./parlament-plens-dossier";
import { rutaSessioRel } from "./parlament-plens-ia";
import { AnalisiError, COMPROMIS_INCLUDE, PROPOSTA_INCLUDE, crearProposta, multiVigent, serialitzarCompromis, serialitzarProposta } from "./parlament-plens-ia-server";
import { dossierEspai } from "./parlament-plens-ia-worker";
import { potAnalitzarProposta, potAnalitzarSessio, potVeureProposta, potVeureSessio } from "./parlament-plens-ia-access";
import { DOSSIER_PAGINA, EntradaMcpError, accioEnviar, guiaParlament, validaEntradaEnviar } from "./mcp-parlament-core";

async function auditMcp(user: McpAuthUser, apiKeyId: string, tool: string, details: Record<string, unknown>, espaiId?: string) {
  await audit({
    userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
    details: { tool, ...details }, ...(espaiId ? { espaiId } : {}), outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);
}

async function auditDenegacio(user: McpAuthUser, slug: string, access: ParlamentAccess | null, checks: string, reason: string) {
  await audit({
    userId: user.id, userEmail: user.email, action: "PARLAMENT_ACCESS_DENIED", resource: "EspaiParlamentari", resourceId: access?.espai.id ?? slug,
    details: { via: "MCP", checks, reason, slug, ...(access ? { espaiId: access.espai.id } : {}) },
    ...(access ? { espaiId: access.espai.id } : {}), outcome: "FAILURE", severity: "WARN",
  }).catch(() => null);
}

/** Accés a l'espai amb els mateixos permisos que a l'app (plens.veure o comissions.veure). */
async function accesEspai(user: McpAuthUser, slug: string): Promise<ParlamentAccess> {
  const access = await getParlamentAccess(await usuariParlament(user), slug);
  if (!access || !canEnterParlament(access)) {
    await auditDenegacio(user, slug, access, "plens.veure|comissions.veure", !access ? "NOT_FOUND" : "NOT_MEMBER");
    throw new McpToolError("Espai parlamentari no trobat o sense accés", "NOT_FOUND");
  }
  if (!potParlament(access, "plens.veure") && !potParlament(access, "comissions.veure")) {
    await auditDenegacio(user, slug, access, "plens.veure|comissions.veure", "PERMISSION");
    throw new McpToolError("No tens accés a les sessions d'aquest espai", "FORBIDDEN");
  }
  return access;
}

async function sessioVisible(user: McpAuthUser, access: ParlamentAccess, sessioId: string) {
  const s = /^[a-z0-9]{10,40}$/i.test(sessioId)
    ? await prisma.parlamentSessio.findFirst({ where: { id: sessioId, espaiId: access.espai.id }, select: { id: true, organCodi: true, organNom: true, numSessio: true, data: true } })
    : null;
  if (!s) throw new McpToolError("Sessió no trobada en aquest espai", "NOT_FOUND");
  if (!potVeureSessio(access, s.organCodi)) {
    await auditDenegacio(user, access.espai.slug, access, s.organCodi === "46" ? "plens.veure" : "comissions.veure", "AMBIT");
    throw new McpToolError("Aquesta sessió és fora del teu àmbit dins de l'espai", "FORBIDDEN");
  }
  return s;
}

function enllac(slug: string, s: { id: string; organCodi: string }) {
  return `/parlament/${slug}${rutaSessioRel(s)}`;
}

// ─── Eines ────────────────────────────────────────────────────────────────────

async function usuariParlament(user: McpAuthUser) {
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true, mcpOnly: true } });
  return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false, mcpOnly: u?.mcpOnly ?? false };
}

export async function llistarEspaisParlament(user: McpAuthUser, apiKeyId: string) {
  const espais = await listUserEspaisParlament(user.id);
  const u = await usuariParlament(user);
  const out = [];
  for (const e of espais) {
    const access = await getParlamentAccess(u, e.slug).catch(() => null);
    if (!access || !canEnterParlament(access)) continue;
    out.push({
      slug: e.slug, nom: e.nom, legislatura: e.legislatura, grupPropi: e.grupPropi, rol: e.rolNom,
      permisos: {
        plens: potParlament(access, "plens.veure"), comissions: potParlament(access, "comissions.veure"),
        analitzarPlens: potParlament(access, "plens.analitzar"), analitzarComissions: potParlament(access, "comissions.analitzar"),
      },
    });
  }
  await auditMcp(user, apiKeyId, "parlament_llistar_espais", { n: out.length });
  return out;
}

export async function llistarSessionsTranscrites(user: McpAuthUser, apiKeyId: string, input: { slug: string; ambit?: "PLE" | "COMISSIONS"; desde?: string; fins?: string; nomesSenseAnalisi?: boolean; limit?: number }) {
  const access = await accesEspai(user, input.slug);
  const espaiId = access.espai.id;
  const rows = await prisma.parlamentSessio.findMany({
    where: {
      espaiId,
      videos: { some: { transcripcioIa: { estat: "COMPLETAT" } } },
      ...(input.ambit === "PLE" ? { organCodi: "46" } : input.ambit === "COMISSIONS" ? { organCodi: { not: "46" } } : {}),
      ...(input.desde || input.fins ? { data: { ...(input.desde ? { gte: new Date(`${input.desde}T00:00:00Z`) } : {}), ...(input.fins ? { lte: new Date(`${input.fins}T23:59:59Z`) } : {}) } } : {}),
    },
    orderBy: { data: "desc" },
    take: 500,
    select: {
      id: true, organCodi: true, organNom: true, numSessio: true, data: true,
      videos: { select: { transcripcioIa: { select: { estat: true, revisioVersio: true, revisioEstat: true } } } },
      analisisIa: { where: { fase: "SESSIO", estat: { in: ["PENDENT", "ACCEPTADA"] } }, select: { id: true, estat: true, origen: true, createdAt: true } },
    },
  });
  const items = rows
    .filter((s) => potVeureSessio(access, s.organCodi))
    .map((s) => {
      const ts = s.videos.map((v) => v.transcripcioIa).filter((t): t is NonNullable<typeof t> => !!t);
      const acceptada = s.analisisIa.find((a) => a.estat === "ACCEPTADA");
      const pendents = s.analisisIa.filter((a) => a.estat === "PENDENT");
      return {
        sessioId: s.id, organCodi: s.organCodi, organ: s.organNom, numSessio: s.numSessio, data: s.data.toISOString().slice(0, 10), enllac: enllac(input.slug, s),
        transcripcio: { videos: ts.length, completades: ts.filter((t) => t.estat === "COMPLETAT").length, revisadesQwen: ts.filter((t) => t.revisioVersio > 0).length, revisioEnCurs: ts.some((t) => t.revisioEstat === "PENDENT" || t.revisioEstat === "EN_CURS") },
        analisi: { acceptada: acceptada ? acceptada.id : null, propostesPendents: pendents.map((p) => p.id) },
        potEnviar: potAnalitzarSessio(access, s.organCodi),
      };
    })
    .filter((s) => !input.nomesSenseAnalisi || (!s.analisi.acceptada && !s.analisi.propostesPendents.length))
    .slice(0, Math.min(input.limit ?? 100, 500));
  await auditMcp(user, apiKeyId, "parlament_llistar_sessions_transcrites", { espaiId, n: items.length, ambit: input.ambit ?? null }, espaiId);
  return { espai: access.espai.slug, sessions: items };
}

export async function obtenirSessioAnalisi(user: McpAuthUser, apiKeyId: string, input: { slug: string; sessioId: string; pagina?: number; ambEsquema?: boolean }) {
  const access = await accesEspai(user, input.slug);
  const s = await sessioVisible(user, access, input.sessioId);
  const d = await carregaDossier(access.espai, s.id);
  if (!d) throw new McpToolError("Sessió no trobada", "NOT_FOUND");
  const p = paginaDossier(d, input.pagina ?? 1, DOSSIER_PAGINA);
  await auditMcp(user, apiKeyId, "parlament_obtenir_sessio_analisi", { espaiId: access.espai.id, sessioId: s.id, pagina: p.pagina, font: d.font.principal }, access.espai.id);
  const potEnviar = potAnalitzarSessio(access, s.organCodi);
  return {
    pagina: p.pagina,
    pagines: p.pagines,
    ...(p.pagina < p.pagines ? { seguent: `Demana la pàgina ${p.pagina + 1} per continuar la transcripció.` } : {}),
    enllac: enllac(input.slug, s),
    dossier: p.dossier,
    ...(p.pagina === 1 ? { guia: input.ambEsquema === false ? { ...guiaParlament(potEnviar), esquemes: undefined } : guiaParlament(potEnviar) } : {}),
  };
}

export async function obtenirAnalisisParlament(user: McpAuthUser, apiKeyId: string, input: { slug: string; sessioId?: string; estat?: string; fase?: string; limit?: number }) {
  const access = await accesEspai(user, input.slug);
  if (input.sessioId) await sessioVisible(user, access, input.sessioId);
  const rows = await prisma.parlamentAnalisiProposta.findMany({
    where: {
      espaiId: access.espai.id,
      ...(input.sessioId ? { sessioId: input.sessioId } : {}),
      ...(input.estat ? { estat: input.estat } : { estat: { in: ["PENDENT", "ACCEPTADA"] } }),
      ...(input.fase ? { fase: input.fase } : {}),
    },
    include: PROPOSTA_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: Math.min(input.limit ?? 20, 100),
  });
  const items = rows
    .filter((p) => potVeureProposta(access, p.fase, p.sessio?.organCodi ?? null))
    .map((p) => ({ ...serialitzarProposta(p), contingut: p.contingut, calculat: p.calculat }));
  await auditMcp(user, apiKeyId, "parlament_obtenir_analisis", { espaiId: access.espai.id, sessioId: input.sessioId ?? null, n: items.length }, access.espai.id);
  return { analisis: items };
}

export async function obtenirTransversal(user: McpAuthUser, apiKeyId: string, input: { slug: string; ambEsquema?: boolean }) {
  const access = await accesEspai(user, input.slug);
  if (!potParlament(access, "plens.veure")) throw new McpToolError("Cal el permís de veure els plens", "FORBIDDEN");
  const [d, m] = await Promise.all([dossierEspai(access.espai.id, "MULTI"), multiVigent(access.espai.id)]);
  await auditMcp(user, apiKeyId, "parlament_obtenir_transversal", { espaiId: access.espai.id, sessions: d.sessioIds.length }, access.espai.id);
  const guia = guiaParlament(potParlament(access, "plens.analitzar"));
  return {
    sessioIds: d.sessioIds,
    notes: d.notes,
    transversalVigent: m.vigent,
    calcul: m.calcul,
    dossier: d.text,
    guia: input.ambEsquema === false ? { ...guia, esquemes: undefined } : { ...guia, esquemes: { MULTI: guia.esquemes.MULTI } },
  };
}

export async function obtenirSeguiment(user: McpAuthUser, apiKeyId: string, input: { slug: string; ambEsquema?: boolean }) {
  const access = await accesEspai(user, input.slug);
  const [d, compromisos] = await Promise.all([
    dossierEspai(access.espai.id, "SEGUIMENT"),
    prisma.parlamentCompromis.findMany({ where: { espaiId: access.espai.id, estat: { in: ["PENDENT_VERIFICACIO", "EN_CURS"] } }, include: COMPROMIS_INCLUDE, orderBy: { numero: "asc" } }),
  ]);
  const visibles = compromisos.filter((c) => potVeureSessio(access, c.sessio.organCodi)).map(serialitzarCompromis);
  await auditMcp(user, apiKeyId, "parlament_obtenir_seguiment", { espaiId: access.espai.id, compromisos: visibles.length }, access.espai.id);
  const guia = guiaParlament(potParlament(access, "plens.analitzar"));
  return {
    compromisos: visibles,
    dossier: d.text,
    notes: d.notes,
    guia: input.ambEsquema === false ? { ...guia, esquemes: undefined } : { ...guia, esquemes: { SEGUIMENT: guia.esquemes.SEGUIMENT } },
  };
}

export async function enviarAnalisiParlament(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; fase: string; sessioId?: string; contingut: unknown; model?: string; notes?: string }
) {
  let e: ReturnType<typeof validaEntradaEnviar>;
  try {
    e = validaEntradaEnviar(input);
  } catch (err) {
    if (err instanceof EntradaMcpError) throw new McpToolError(err.message, "BAD_INPUT");
    throw err;
  }
  const access = await accesEspai(user, input.slug);
  const s = e.sessioId ? await sessioVisible(user, access, e.sessioId) : null;
  const req = accioEnviar(e.fase, s?.organCodi ?? null);
  const pot = req.organ ? potSobreOrgan(access, [req.accio], [req.organ]) : potParlament(access, req.accio);
  if (!pot || !potAnalitzarProposta(access, e.fase, s?.organCodi ?? null)) {
    await auditDenegacio(user, input.slug, access, req.accio, "PERMISSION");
    throw new McpToolError(`Cal el permís «Analitzar amb IA» (${req.accio}) per enviar anàlisis en aquest espai`, "FORBIDDEN");
  }
  let ctx = {};
  let refs = {};
  let font: string | null = null;
  let calculat: unknown = undefined;
  let contingut = e.contingut;
  if (e.fase === "SESSIO" && s) {
    const d = await carregaDossier(access.espai, s.id);
    if (d) {
      ctx = contextDossier(d);
      refs = refsDossier(d);
      font = d.font.principal;
      calculat = d.metriques;
      contingut = enriqueixAmbDossier(contingut, d);
    }
  }
  try {
    const r = await crearProposta({
      espaiId: access.espai.id, fase: e.fase, sessioId: e.sessioId, contingut, origen: "MCP", autorId: user.id,
      model: input.model ?? null, notes: input.notes ?? null, font, calculat, ctx, refs,
    });
    await auditMcp(user, apiKeyId, "parlament_enviar_analisi", { espaiId: access.espai.id, fase: e.fase, sessioId: e.sessioId, propostaId: r.id, avisos: r.avisos.length }, access.espai.id);
    return {
      propostaId: r.id,
      estat: "PENDENT",
      missatge: "Anàlisi rebuda i desada en QUARANTENA. Algú amb el permís «Analitzar amb IA» l'ha de revisar i acceptar (a la sessió → Anàlisi IA, o a Anàlisi IA → Propostes) abans que s'apliqui.",
      avisos: r.avisos,
    };
  } catch (err) {
    if (err instanceof AnalisiError) throw new McpToolError(err.message, err.status === 404 ? "NOT_FOUND" : "BAD_INPUT");
    throw err;
  }
}
