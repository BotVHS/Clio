/**
 * Eines MCP de la Junta de Govern Local, el cercador universal i la preparació
 * del ple. NOMÉS servidor. Mateixos permisos que a l'app (membre de l'espai +
 * permís de la funcionalitat). Les úniques escriptures són `afegir_materials_preparacio`
 * (documents, textos i mocions de la Base de Coneixement, decrets, acords, ordre
 * del dia i instruccions), `enviar_preparacio` i `enviar_conclusions`, que desen
 * una versió nova de l'informe de preparació o de les conclusions del ple
 * celebrat d'un projecte (permís preparacio EDIT). Via MCP no s'elimina res.
 */

import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { canEnterMunicipi, canMunicipi, type MunicipiAccess } from "./municipi-access";
import { getMunicipiAccess } from "./mcp-acces";
import { McpToolError } from "./mcp-tools";
import { auditDenegacioMcp } from "./mcp-municipis";
import type { McpAuthUser } from "./mcp-auth";
import { cercaUniversalMunicipi } from "./municipi-cerca-universal-server";
import { FONT_CERCA_INFO, FONTS_CERCA, type FontCerca } from "./municipi-cerca-universal";
import { llistarJuntes, obtenirJunta } from "./municipi-juntes-server";
import {
  PreparacioError,
  afegirDesDeConeixement,
  afegirDocument,
  construirDossier,
  desarInforme,
  idsDossier,
  llistarPreparacions,
} from "./municipi-preparacio-server";
import { puntsOrdreDia, type DocumentPreparacio, type TipusDocumentPreparacio } from "./municipi-preparacio-api";
import { accesCorpus } from "./municipi-preparacio-corpus";
import { afegirReunionsAPreparacio } from "./municipi-preparacio-reunions";
import { rebrePartText, type PartText } from "./mcp-enviaments";
import { llegirPujada } from "./mcp-pujades";
import { GUIA_PREPARACIO_MCP, normalitzarInforme, validarRefs } from "./municipi-preparacio";
import { GUIA_CONCLUSIONS_MCP, normalitzarConclusions, validarRefsConclusions } from "./municipi-conclusions";
import {
  construirDossierConclusions,
  desarConclusions,
  dossierConclusionsPerModel,
  idsDossierConclusions,
  textDocumentConclusions,
} from "./municipi-conclusions-server";

async function usuari(user: McpAuthUser) {
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
  return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
}

async function acces(user: McpAuthUser, slug: string, claus: string[], min: "VIEW" | "EDIT" = "VIEW"): Promise<MunicipiAccess> {
  const a = await getMunicipiAccess(await usuari(user), slug);
  const checks = claus.map((k) => `${k}:${min}`).join("|");
  if (!a || !canEnterMunicipi(a) || !a.membre) {
    await auditDenegacioMcp(user, slug, a, checks, a ? "NOT_MEMBER" : "NOT_FOUND");
    throw new McpToolError("Municipi no trobat o sense accés", "NOT_FOUND");
  }
  if (!claus.some((k) => canMunicipi(a, k, min))) {
    await auditDenegacioMcp(user, slug, a, checks, "PERMISSION");
    throw new McpToolError("No tens accés a aquesta funcionalitat del municipi", "FORBIDDEN");
  }
  return a;
}

async function auditMcp(user: McpAuthUser, apiKeyId: string, tool: string, details: Record<string, unknown>) {
  await audit({
    userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
    details: { tool, ...details }, outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);
}

function data(v?: string): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

// ─── Junta de Govern ──────────────────────────────────────────────────────────

export async function llistarJuntesMcp(user: McpAuthUser, apiKeyId: string, input: { slug: string; desde?: string; fins?: string }) {
  const a = await acces(user, input.slug, ["juntes"]);
  const items = await llistarJuntes(a.espai.id, { desde: data(input.desde), fins: data(input.fins) });
  await auditMcp(user, apiKeyId, "llistar_juntes", { espaiId: a.espai.id, n: items.length });
  return items.map((j) => ({ id: j.id, numero: j.numero, data: j.data.slice(0, 10), acords: j.numAcords, importTotal: j.importTotal, resum: j.resum, categories: j.categories }));
}

export async function obtenirJuntaMcp(user: McpAuthUser, apiKeyId: string, input: { slug: string; juntaId: string; textComplet?: boolean }) {
  const a = await acces(user, input.slug, ["juntes"]);
  const j = await obtenirJunta(a.espai.id, input.juntaId);
  if (!j) throw new McpToolError("Sessió de la Junta de Govern no trobada", "NOT_FOUND");
  await auditMcp(user, apiKeyId, "obtenir_junta", { espaiId: a.espai.id, juntaId: j.id });
  return {
    ...j,
    acords: j.acords.map((x) => ({ ...x, text: input.textComplet ? x.text : x.text.slice(0, 3000) + (x.text.length > 3000 ? "…[retallat: demana textComplet]" : "") })),
  };
}

// ─── Cercador universal ───────────────────────────────────────────────────────

export async function cercaMunicipalMcp(user: McpAuthUser, apiKeyId: string, input: { slug: string; query: string; fonts?: string[]; desde?: string; fins?: string; limit?: number }) {
  const a = await acces(user, input.slug, ["plens", "decrets", "juntes"]);
  const disponibles = FONTS_CERCA.filter((f) => canMunicipi(a, FONT_CERCA_INFO[f].permis, "VIEW"));
  const demanades = (input.fonts ?? []).filter((f): f is FontCerca => (disponibles as string[]).includes(f));
  const r = await cercaUniversalMunicipi(a.espai.id, input.query, { fonts: new Set(demanades.length ? demanades : disponibles), desde: data(input.desde), fins: data(input.fins), limit: input.limit ?? 30 });
  await auditMcp(user, apiKeyId, "cerca_municipal", { espaiId: a.espai.id, query: input.query, n: r.hits.length });
  return { ...r, fontsDisponibles: disponibles };
}

// ─── Preparació del ple ───────────────────────────────────────────────────────

export async function llistarPreparacionsMcp(user: McpAuthUser, apiKeyId: string, input: { slug: string }) {
  const a = await acces(user, input.slug, ["preparacio"]);
  const items = await llistarPreparacions(a.espai.id);
  const ids = items.map((p) => p.id);
  const [conclusions, estats] = await Promise.all([
    prisma.municipiPreparacioConclusio.groupBy({ by: ["preparacioId"], where: { preparacioId: { in: ids } }, _count: { _all: true }, _max: { createdAt: true } }),
    prisma.municipiPreparacio.findMany({ where: { id: { in: ids } }, select: { id: true, pleId: true, conclusionsEstat: true } }),
  ]);
  const perId = new Map(conclusions.map((c) => [c.preparacioId, c]));
  const estatPerId = new Map(estats.map((e) => [e.id, e]));
  await auditMcp(user, apiKeyId, "llistar_preparacions", { espaiId: a.espai.id, n: items.length });
  return {
    preparacions: items.map((p) => ({
      ...p,
      pleVinculatId: estatPerId.get(p.id)?.pleId ?? null,
      conclusions: { versions: perId.get(p.id)?._count._all ?? 0, darreraAt: perId.get(p.id)?._max.createdAt?.toISOString() ?? null, estat: estatPerId.get(p.id)?.conclusionsEstat ?? null },
    })),
    guia: {
      proposit: GUIA_PREPARACIO_MCP.proposit,
      flux: GUIA_PREPARACIO_MCP.flux,
      conclusions:
        "Un cop CELEBRAT el ple, el mateix projecte té la pàgina «Conclusions»: `obtenir_conclusions` retorna el dossier (previsions de la preparació + acta, transcripció, votacions, notes i el ple de Clio vinculat) i `enviar_conclusions` hi desa l'informe de conclusions (comparació amb les previsions, actuació dels nostres regidors, seguiment).",
    },
  };
}

export async function obtenirPreparacioMcp(user: McpAuthUser, apiKeyId: string, input: { slug: string; preparacioId: string; ambEsquema?: boolean }) {
  const a = await acces(user, input.slug, ["preparacio"]);
  const dossier = await construirDossier(a.espai.id, input.preparacioId, await accesCorpus(await usuari(user)));
  if (!dossier) throw new McpToolError("Projecte de preparació no trobat", "NOT_FOUND");
  const darrer = await prisma.municipiPreparacioInforme.findFirst({
    where: { preparacioId: input.preparacioId },
    orderBy: { createdAt: "desc" },
    select: { id: true, origen: true, model: true, createdAt: true, contingut: true },
  });
  await auditMcp(user, apiKeyId, "obtenir_preparacio", { espaiId: a.espai.id, preparacioId: input.preparacioId });
  return {
    dossier,
    informeVigent: darrer ? { id: darrer.id, origen: darrer.origen, model: darrer.model, createdAt: darrer.createdAt.toISOString(), contingut: darrer.contingut } : null,
    potsEnviar: canMunicipi(a, "preparacio", "EDIT"),
    guia: {
      proposit: GUIA_PREPARACIO_MCP.proposit,
      eines: GUIA_PREPARACIO_MCP.eines,
      flux: GUIA_PREPARACIO_MCP.flux,
      regles: GUIA_PREPARACIO_MCP.regles,
      ...(dossier.sessio.tipus === "COMISSIO_INFORMATIVA" ? { comissions: GUIA_PREPARACIO_MCP.comissions } : {}),
      ...(input.ambEsquema === false ? {} : { esquema: GUIA_PREPARACIO_MCP.esquema }),
      conclusions: "Si el ple ja s'ha celebrat, fes servir `obtenir_conclusions` / `enviar_conclusions` per comparar-lo amb aquest informe (previsions) i analitzar l'actuació dels nostres regidors.",
    },
  };
}

export async function enviarPreparacioMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; preparacioId: string; contingut?: unknown; part?: PartText; pujadaId?: string; model?: string }
) {
  const a = await acces(user, input.slug, ["preparacio"], "EDIT");
  const dossier = await construirDossier(a.espai.id, input.preparacioId, { intervencions: false, coneixement: false });
  if (!dossier) throw new McpToolError("Projecte de preparació no trobat", "NOT_FOUND");
  const fonts = [input.contingut !== undefined, !!input.part, !!input.pujadaId].filter(Boolean).length;
  if (fonts !== 1) throw new McpToolError("Envia l'informe amb `contingut`, `part` (per parts) o `pujadaId`, i només un", "BAD_INPUT");
  // Contingut: directe, per parts (text llarg) o d'una pujada
  let contingut: unknown = input.contingut;
  let finalitza: (() => Promise<void>) | null = null;
  if (input.part) {
    const r = await rebrePartText(user.id, "enviar_preparacio", input.preparacioId, input.part);
    if (!r.complet) {
      return {
        ok: true, complet: false, enviamentId: r.enviamentId, rebudes: r.rebudes, falten: r.falten,
        missatge: `Part rebuda (${r.rebudes.length} de ${r.total}). Envia les que falten amb el mateix enviamentId; l'informe es desarà quan arribi l'última.`,
      };
    }
    contingut = r.text;
    finalitza = r.finalitza;
  } else if (input.pujadaId) {
    const f = await llegirPujada(user.id, input.pujadaId);
    contingut = f.buffer.toString("utf8");
    finalitza = f.finalitza;
  }
  const { informe, errors } = normalitzarInforme(contingut);
  if (!informe) {
    throw new McpToolError(`L'informe no compleix l'esquema. Corregeix-lo i torna'l a enviar:\n- ${errors.slice(0, 40).join("\n- ")}`, "BAD_INPUT");
  }
  // Ids del corpus del partit: la IA externa els obté amb cerca_intervencions / cerca_base_coneixement
  const ids = idsDossier(dossier);
  const corpusIds = await prisma.$transaction([
    prisma.intervencio.findMany({ where: { id: { in: refsDe(informe) } }, select: { id: true } }),
    prisma.propostaResolucio.findMany({ where: { id: { in: refsDe(informe) } }, select: { id: true } }),
    prisma.documentConeixement.findMany({ where: { id: { in: refsDe(informe) } }, select: { id: true } }),
    prisma.municipiDecret.findMany({ where: { espaiId: a.espai.id, id: { in: refsDe(informe) } }, select: { id: true } }),
    prisma.municipiJuntaAcord.findMany({ where: { espaiId: a.espai.id, id: { in: refsDe(informe) } }, select: { id: true } }),
    prisma.municipiPle.findMany({ where: { espaiId: a.espai.id, id: { in: refsDe(informe) } }, select: { id: true } }),
  ]);
  for (const llista of corpusIds) for (const x of llista) ids.add(x.id);
  const avisos = [...errors, ...validarRefs(informe, ids).map((x) => x.missatge)];
  const desat = await desarInforme({ preparacioId: input.preparacioId, informe, origen: "MCP", model: input.model ?? null, autorId: user.id, avisos });
  await finalitza?.();
  await prisma.municipiPreparacio.update({ where: { id: input.preparacioId }, data: { updatedAt: new Date() } });
  await audit({
    userId: user.id, userEmail: user.email, action: "MUNICIPI_PREPARACIO_INFORME", resource: "MunicipiPreparacio", resourceId: input.preparacioId,
    details: { espaiId: a.espai.id, origen: "MCP", informeId: desat.id, avisos: avisos.length, apiKeyId }, outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);
  return {
    ok: true,
    informeId: desat.id,
    avisos,
    missatge: avisos.length
      ? "Informe desat com a versió nova. Revisa els avisos (camps corregits o ids desconeguts) i, si cal, envia'n una versió corregida."
      : "Informe desat com a versió nova del projecte.",
  };
}

export async function afegirMaterialsPreparacioMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: {
    slug: string;
    preparacioId: string;
    documents?: Array<{ nom: string; text: string; tipus?: TipusDocumentPreparacio; grupId?: string | null }>;
    textIds?: string[];
    mocioArxiuIds?: string[];
    reunioIds?: string[];
    reunionsConfidencial?: boolean;
    decretIds?: string[];
    acordIds?: string[];
    ordreDia?: string;
    instruccions?: string;
  }
) {
  const a = await acces(user, input.slug, ["preparacio"], "EDIT");
  const espaiId = a.espai.id;
  const p = await prisma.municipiPreparacio.findFirst({ where: { id: input.preparacioId, espaiId }, select: { id: true, decretIds: true, acordIds: true } });
  if (!p) throw new McpToolError("Projecte de preparació no trobat", "NOT_FOUND");
  const ambConeixement = !!(input.textIds?.length || input.mocioArxiuIds?.length);
  if (ambConeixement && !canMunicipi(a, "coneixement", "VIEW")) {
    await auditDenegacioMcp(user, input.slug, a, "coneixement:VIEW", "PERMISSION");
    throw new McpToolError("No tens accés a la Base de Coneixement del municipi", "FORBIDDEN");
  }
  if (input.reunioIds?.length && !canMunicipi(a, "reunions", "VIEW")) {
    await auditDenegacioMcp(user, input.slug, a, "reunions:VIEW", "PERMISSION");
    throw new McpToolError("No tens accés a les reunions del municipi", "FORBIDDEN");
  }
  if (input.reunionsConfidencial && !canMunicipi(a, "reunions.confidencial", "VIEW")) {
    await auditDenegacioMcp(user, input.slug, a, "reunions.confidencial:VIEW", "PERMISSION");
    throw new McpToolError("No tens permís per veure les contradiccions i els perfils de les reunions", "FORBIDDEN");
  }
  const res = {
    documents: [] as DocumentPreparacio[],
    omesos: [] as Array<{ id: string; motiu: string }>,
    decretsAfegits: 0,
    acordsAfegits: 0,
    ordreDia: null as null | { punts: number },
    instruccions: false,
    avisos: [] as string[],
  };

  // Documents (text): mocions d'altres grups, propostes, informes...
  if (input.documents?.length) {
    const grups = new Set((await prisma.municipiGrup.findMany({ where: { espaiId }, select: { id: true } })).map((g) => g.id));
    for (const d of input.documents) {
      if (d.grupId && !grups.has(d.grupId)) res.avisos.push(`«${d.nom}»: el grup ${d.grupId} no és d'aquest municipi; s'ha desat sense grup.`);
      try {
        res.documents.push(
          await afegirDocument({ espaiId, preparacioId: p.id, autorId: user.id, tipus: d.tipus ?? "ALTRE", grupId: d.grupId && grups.has(d.grupId) ? d.grupId : null, nom: d.nom, text: d.text })
        );
      } catch (e) {
        if (!(e instanceof PreparacioError)) throw e;
        res.avisos.push(`«${d.nom}»: ${e.message}`);
      }
    }
  }

  // Textos i mocions de l'arxiu de la Base de Coneixement del municipi (se'n copia el text)
  if (ambConeixement) {
    const r = await afegirDesDeConeixement({ espaiId, preparacioId: p.id, autorId: user.id, textIds: input.textIds, mocioArxiuIds: input.mocioArxiuIds });
    res.documents.push(...r.documents);
    res.omesos.push(...r.omesos);
  }

  // Reunions del grup: se'n copia un resum (lib/municipi-reunions-exportacio.ts)
  if (input.reunioIds?.length) {
    const r = await afegirReunionsAPreparacio({ access: a, userId: user.id, preparacioId: p.id, reunioIds: input.reunioIds, confidencial: input.reunionsConfidencial });
    res.documents.push(...r.documents);
    res.omesos.push(...r.omesos);
    if (r.documents.length) {
      await audit({
        userId: user.id, userEmail: user.email, action: "MUNICIPI_REUNIO_EXPORT", resource: "MunicipiPreparacio", resourceId: p.id,
        details: { espaiId, preparacioId: p.id, reunions: r.documents.length, confidencials: r.confidencials, origen: "MCP", apiKeyId },
        outcome: "SUCCESS", severity: r.confidencials ? "WARN" : "INFO",
      }).catch(() => null);
    }
  }

  // Decrets, acords de la JGL, ordre del dia i instruccions (només ids d'aquest espai)
  const data: { decretIds?: string[]; acordIds?: string[]; ordreDia?: string | null; notes?: string | null } = {};
  if (input.decretIds?.length) {
    const valids = (await prisma.municipiDecret.findMany({ where: { espaiId, id: { in: input.decretIds } }, select: { id: true } })).map((x) => x.id);
    const nous = valids.filter((x) => !p.decretIds.includes(x));
    if (valids.length < new Set(input.decretIds).size) res.avisos.push(`${new Set(input.decretIds).size - valids.length} decrets no existeixen en aquest municipi (busca'ls amb llistar_decrets / cerca_municipal).`);
    if (nous.length) data.decretIds = [...p.decretIds, ...nous];
    res.decretsAfegits = nous.length;
  }
  if (input.acordIds?.length) {
    const valids = (await prisma.municipiJuntaAcord.findMany({ where: { espaiId, id: { in: input.acordIds } }, select: { id: true } })).map((x) => x.id);
    const nous = valids.filter((x) => !p.acordIds.includes(x));
    if (valids.length < new Set(input.acordIds).size) res.avisos.push(`${new Set(input.acordIds).size - valids.length} acords no existeixen en aquest municipi (busca'ls amb llistar_juntes / obtenir_junta).`);
    if (nous.length) data.acordIds = [...p.acordIds, ...nous];
    res.acordsAfegits = nous.length;
  }
  if (input.ordreDia !== undefined) {
    data.ordreDia = input.ordreDia.trim() ? input.ordreDia : null;
    res.ordreDia = { punts: puntsOrdreDia(data.ordreDia).length };
  }
  if (input.instruccions !== undefined) {
    data.notes = input.instruccions.trim() ? input.instruccions : null;
    res.instruccions = true;
  }
  if (Object.keys(data).length || res.documents.length) {
    await prisma.municipiPreparacio.update({ where: { id: p.id }, data: { ...data, updatedAt: new Date() } });
  }

  await audit({
    userId: user.id, userEmail: user.email, action: "MUNICIPI_PREPARACIO_UPDATE", resource: "MunicipiPreparacio", resourceId: p.id,
    details: {
      espaiId, origen: "MCP", apiKeyId, documents: res.documents.map((d) => d.id), decrets: res.decretsAfegits, acords: res.acordsAfegits,
      camps: Object.keys(data),
    },
    outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);

  return {
    ok: true,
    documentsAfegits: res.documents.map((d) => ({ id: d.id, nom: d.nom, tipus: d.tipus, grupId: d.grupId, caracters: d.caracters })),
    omesos: res.omesos,
    decretsAfegits: res.decretsAfegits,
    acordsAfegits: res.acordsAfegits,
    ordreDia: res.ordreDia,
    instruccionsDesades: res.instruccions,
    avisos: res.avisos,
    seguent: "Llegeix el dossier actualitzat amb `obtenir_preparacio` (ambEsquema: false si ja tens l'esquema).",
  };
}

// ─── Conclusions del ple celebrat ─────────────────────────────────────────────

/** Mida màxima del dossier de conclusions retornat per l'MCP (caràcters de JSON) */
const MAX_DOSSIER_CONCLUSIONS = 400_000;

export async function obtenirConclusionsMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; preparacioId: string; documentId?: string; ambEsquema?: boolean }
) {
  const a = await acces(user, input.slug, ["preparacio"]);
  if (input.documentId) {
    const d = await textDocumentConclusions(a.espai.id, input.preparacioId, input.documentId);
    if (!d) throw new McpToolError("Document no trobat en aquest projecte", "NOT_FOUND");
    await auditMcp(user, apiKeyId, "obtenir_conclusions", { espaiId: a.espai.id, preparacioId: input.preparacioId, documentId: d.id });
    return { document: { id: d.id, fase: d.fase, tipus: d.tipus, nom: d.nom, pagines: d.pagines, text: d.text ?? "" } };
  }
  const dossier = await construirDossierConclusions(a.espai.id, input.preparacioId);
  if (!dossier) throw new McpToolError("Projecte de preparació no trobat", "NOT_FOUND");
  const darrer = await prisma.municipiPreparacioConclusio.findFirst({
    where: { preparacioId: input.preparacioId },
    orderBy: { createdAt: "desc" },
    select: { id: true, origen: true, model: true, createdAt: true, contingut: true, avisos: true },
  });
  const json = dossierConclusionsPerModel(dossier, MAX_DOSSIER_CONCLUSIONS);
  await auditMcp(user, apiKeyId, "obtenir_conclusions", { espaiId: a.espai.id, preparacioId: input.preparacioId });
  let dossierOut: unknown;
  try {
    dossierOut = JSON.parse(json);
  } catch {
    dossierOut = json; // retallat al límit: es retorna com a text
  }
  return {
    dossier: dossierOut,
    conclusionsVigents: darrer
      ? { id: darrer.id, origen: darrer.origen, model: darrer.model, createdAt: darrer.createdAt.toISOString(), contingut: darrer.contingut, avisos: darrer.avisos }
      : null,
    potsEnviar: canMunicipi(a, "preparacio", "EDIT"),
    avisos: [
      ...(dossier.previsions ? [] : ["Aquest projecte no té informe de preparació: no es poden avaluar les previsions."]),
      ...(dossier.materialDisponible.transcripcio ? [] : ["No hi ha transcripció del ple vinculada: no es poden donar minuts ni temps de paraula."]),
      ...(dossier.materialDisponible.documents || dossier.materialDisponible.transcripcio || dossier.materialDisponible.notes
        ? []
        : ["Encara no hi ha material del ple celebrat (acta, transcripció, votacions o notes). Busca'l amb `cerca_plens` / `obtenir_ple`."]),
    ],
    guia: {
      proposit: GUIA_CONCLUSIONS_MCP.proposit,
      eines: GUIA_CONCLUSIONS_MCP.eines,
      flux: GUIA_CONCLUSIONS_MCP.flux,
      regles: GUIA_CONCLUSIONS_MCP.regles,
      ...(input.ambEsquema === false ? {} : { esquema: GUIA_CONCLUSIONS_MCP.esquema }),
    },
  };
}

export async function enviarConclusionsMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; preparacioId: string; contingut: unknown; model?: string }
) {
  const a = await acces(user, input.slug, ["preparacio"], "EDIT");
  const dossier = await construirDossierConclusions(a.espai.id, input.preparacioId);
  if (!dossier) throw new McpToolError("Projecte de preparació no trobat", "NOT_FOUND");
  const { conclusions, errors } = normalitzarConclusions(input.contingut);
  if (!conclusions) {
    throw new McpToolError(`Les conclusions no compleixen l'esquema. Corregeix-les i torna-les a enviar:\n- ${errors.slice(0, 40).join("\n- ")}`, "BAD_INPUT");
  }
  // Ids citats que no són al dossier però existeixen al municipi (plens, decrets, acords) o al corpus
  const ids = idsDossierConclusions(dossier);
  const refs = refsDe(conclusions).filter((x) => !ids.has(x));
  if (refs.length) {
    const existents = await prisma.$transaction([
      prisma.municipiPle.findMany({ where: { espaiId: a.espai.id, id: { in: refs } }, select: { id: true } }),
      prisma.municipiDecret.findMany({ where: { espaiId: a.espai.id, id: { in: refs } }, select: { id: true } }),
      prisma.municipiJuntaAcord.findMany({ where: { espaiId: a.espai.id, id: { in: refs } }, select: { id: true } }),
      prisma.municipiCompromis.findMany({ where: { espaiId: a.espai.id, id: { in: refs } }, select: { id: true } }),
      prisma.intervencio.findMany({ where: { id: { in: refs } }, select: { id: true } }),
      prisma.documentConeixement.findMany({ where: { id: { in: refs } }, select: { id: true } }),
    ]);
    for (const llista of existents) for (const x of llista) ids.add(x.id);
  }
  const avisos = [...errors, ...validarRefsConclusions(conclusions, ids).map((x) => x.missatge)];
  const desat = await desarConclusions({
    preparacioId: input.preparacioId,
    conclusions,
    origen: "MCP",
    model: input.model ?? null,
    autorId: user.id,
    preparacioInformeId: dossier.previsions?.preparacioInformeId ?? null,
    avisos,
  });
  await audit({
    userId: user.id, userEmail: user.email, action: "MUNICIPI_PREPARACIO_CONCLUSIONS", resource: "MunicipiPreparacio", resourceId: input.preparacioId,
    details: { espaiId: a.espai.id, origen: "MCP", conclusioId: desat.id, avisos: avisos.length, apiKeyId }, outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);
  return {
    ok: true,
    conclusioId: desat.id,
    avisos,
    missatge: avisos.length
      ? "Conclusions desades com a versió nova. Revisa els avisos (camps corregits o ids desconeguts) i, si cal, envia'n una versió corregida."
      : "Conclusions desades com a versió nova del projecte.",
  };
}

/** Tots els ids citats (camps id) d'un informe, per comprovar-ne l'existència. */
function refsDe(informe: unknown): string[] {
  const out = new Set<string>();
  const visita = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visita);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === "string" && /id$/i.test(k) && x.length <= 64) out.add(x);
        else visita(x);
      }
    }
  };
  visita(informe);
  return Array.from(out).slice(0, 2000);
}
