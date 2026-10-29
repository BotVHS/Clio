/**
 * Eines MCP d'ESCRIPTURA sobre els decrets d'alcaldia i la Junta de Govern
 * Local. NOMÉS servidor. Mateixos permisos que a l'app:
 *
 * - Decrets: crear (text o fitxer PDF/DOCX/TXT) i modificar (permís `decrets`
 *   EDIT); desar una anàlisi feta per la IA del client MCP (`decrets.analisi`
 *   EDIT), amb el mateix esquema que la del model propi de Clio.
 * - Juntes: penjar actes (fitxer o text) i modificar la sessió i els acords
 *   (permís `juntes` EDIT); desar-ne l'anàlisi (mateix permís).
 * - Encuar l'anàlisi amb el model propi de Clio (decrets o juntes).
 *
 * Via MCP no s'elimina res: les eliminacions es fan a Clio.
 */

import path from "path";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { canEnterMunicipi, canMunicipi, getMunicipiAccess, type MunicipiAccess } from "./municipi-access";
import { McpToolError } from "./mcp-tools";
import { auditDenegacioMcp } from "./mcp-municipis";
import type { McpAuthUser } from "./mcp-auth";
import { extreureText } from "./municipi-plens-documents";
import { empremtaDecret } from "./municipi-decrets-duplicats";
import { extreuDataDecret, extreuNumeroDecret } from "./municipi-decrets-text";
import { CATEGORIES_DECRET, SYSTEM_ANALISI, repararJson } from "./municipi-decrets-ia";
import {
  desarAnalisiExternaDecret,
  encuarDecrets,
  encuarEmbeddingsDecrets,
  encuarImportats,
  regenerarEmbeddingsDecrets,
} from "./municipi-decrets-ia-server";
import { aplicarAnalisiJunta, encuarJuntes, generarEmbeddingsJunta, importarActa, JUNTA_MAX_BYTES } from "./municipi-juntes-server";
import { analisiJuntaSchema, categoriaPerTitol, CATEGORIES_ACORD, CATEGORIA_ACORD_IDS, SYSTEM_ANALISI_JUNTA, type PersonaJunta } from "./municipi-juntes";

/** Mateixos límits que la importació de decrets de l'app */
const DECRET_MAX_BYTES = 15 * 1024 * 1024;
const DECRET_MAX_TEXT = 300_000;
const MIN_TEXT_DECRET = 50;
const EXTENSIONS_DECRET = [".pdf", ".docx", ".txt"];

async function usuari(user: McpAuthUser) {
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
  return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
}

async function acces(user: McpAuthUser, slug: string, clau: string, min: "VIEW" | "EDIT"): Promise<MunicipiAccess> {
  const a = await getMunicipiAccess(await usuari(user), slug);
  const checks = `${clau}:${min}`;
  if (!a || !canEnterMunicipi(a) || !a.membre) {
    await auditDenegacioMcp(user, slug, a, checks, a ? "NOT_MEMBER" : "NOT_FOUND");
    throw new McpToolError("Municipi no trobat o sense accés", "NOT_FOUND");
  }
  if (!canMunicipi(a, clau, min)) {
    await auditDenegacioMcp(user, slug, a, checks, "PERMISSION");
    throw new McpToolError(`No tens permís d'${min === "EDIT" ? "edició" : "accés"} (${clau}) en aquest municipi`, "FORBIDDEN");
  }
  return a;
}

async function auditMcp(user: McpAuthUser, apiKeyId: string, tool: string, details: Record<string, unknown>) {
  await audit({
    userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
    details: { tool, ...details }, outcome: "SUCCESS", severity: "WARN",
  }).catch(() => null);
}

/** YYYY-MM-DD (o ISO complet) → Date; error si no és vàlida. */
function dataObligatoria(v: string, camp: string): Date {
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00Z` : v);
  if (isNaN(d.getTime())) throw new McpToolError(`\`${camp}\` no és una data vàlida (YYYY-MM-DD)`, "BAD_INPUT");
  return d;
}

/** Decodifica un fitxer en base64 (accepta el prefix `data:...;base64,`). */
function decodificarBase64(b64: string, maxBytes: number): Buffer {
  const net = b64.replace(/^data:[^;,]*;base64,/, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(net)) throw new McpToolError("`fitxerBase64` no és base64 vàlid", "BAD_INPUT");
  const buf = Buffer.from(net, "base64");
  if (!buf.length) throw new McpToolError("El fitxer és buit", "BAD_INPUT");
  if (buf.length > maxBytes) throw new McpToolError(`Fitxer massa gran (màxim ${maxBytes / 1024 / 1024} MB)`, "BAD_INPUT");
  return buf;
}

/** `contingut` d'una anàlisi: objecte JSON o text JSON (es repara si cal). */
function llegirContingut(contingut: unknown): Record<string, unknown> {
  if (contingut && typeof contingut === "object" && !Array.isArray(contingut)) return contingut as Record<string, unknown>;
  if (typeof contingut === "string") {
    const j = repararJson(contingut);
    if (j) return j;
  }
  throw new McpToolError("`contingut` ha de ser un objecte JSON (o un text JSON vàlid)", "BAD_INPUT");
}

function titolDeText(text: string, nom: string | null): string {
  for (const l of text.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 10)) {
    if (l.length >= 10 && l.length <= 200) return l;
  }
  return (nom ?? "Decret").replace(/\.(pdf|docx?|txt)$/i, "").replace(/[_-]+/g, " ").trim().slice(0, 200) || "Decret";
}

// ─── Decrets ──────────────────────────────────────────────────────────────────

export const GUIA_ANALISI_DECRET = {
  proposit:
    "Pots analitzar un decret amb la teva IA i desar-ne la fitxa a Clio amb `enviar_analisi_decret`. La fitxa es normalitza amb el MATEIX esquema que la del model propi de Clio i substitueix l'anàlisi anterior (estadístiques, cercador, alertes i tauler).",
  flux: [
    "1. `obtenir_decret` (amb ambGuia: true la primera vegada) → llegeix el text íntegre (`contingut`).",
    "2. Analitza'l seguint `instruccions` (és el mateix prompt que fa servir el model de Clio).",
    "3. `enviar_analisi_decret` amb el JSON resultant a `contingut`.",
  ],
  notes: [
    "`relacionsPle` s'ignora: Clio només accepta relacions amb el ple que provinguin de la seva preselecció de candidats. Es conserven les de l'anàlisi anterior i, si l'espai té model configurat, s'encua el recreuament automàtic.",
    "Els camps desconeguts s'ignoren i els absents queden buits (null, false o []).",
  ],
  categories: CATEGORIES_DECRET.map((c) => ({ id: c.id, label: c.label, desc: c.desc })),
  instruccions: SYSTEM_ANALISI,
};

export async function crearDecretMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: {
    slug: string; text?: string; fitxerBase64?: string; nomFitxer?: string; titol?: string; numero?: string; data?: string;
    ajuntament?: string; alcalde?: string; resum?: string; tags?: string[]; analitzarAmbIaClio?: boolean;
  }
) {
  const a = await acces(user, input.slug, "decrets", "EDIT");
  const espaiId = a.espai.id;
  if (!input.text?.trim() && !input.fitxerBase64) throw new McpToolError("Cal `text` o `fitxerBase64` (amb `nomFitxer`)", "BAD_INPUT");

  let text = input.text?.trim() ?? "";
  let buffer: Buffer = Buffer.from(text, "utf8");
  const nomFitxer = input.nomFitxer ? path.basename(input.nomFitxer).slice(0, 200) : null;
  if (!text && input.fitxerBase64) {
    const ext = path.extname(nomFitxer ?? "").toLowerCase();
    if (!EXTENSIONS_DECRET.includes(ext)) throw new McpToolError("`nomFitxer` ha d'acabar en .pdf, .docx o .txt", "BAD_INPUT");
    buffer = decodificarBase64(input.fitxerBase64, DECRET_MAX_BYTES);
    if (ext === ".pdf" && buffer.subarray(0, 5).toString("latin1") !== "%PDF-") throw new McpToolError("El fitxer no és un PDF vàlid", "BAD_INPUT");
    try {
      text = (await extreureText(ext, buffer)).text;
    } catch {
      throw new McpToolError("No s'ha pogut llegir el fitxer", "BAD_INPUT");
    }
  }
  const contingut = text.slice(0, DECRET_MAX_TEXT);
  if (contingut.trim().length < MIN_TEXT_DECRET) {
    throw new McpToolError("El decret no té prou text (PDF escanejat sense OCR?). Envia'n el text a `text`.", "BAD_INPUT");
  }

  const contingutHash = empremtaDecret(contingut, buffer);
  const existent = await prisma.municipiDecret.findFirst({
    where: { espaiId, contingutHash }, select: { id: true, titol: true, numero: true }, orderBy: { createdAt: "asc" },
  });
  if (existent) return { creat: false, duplicat: existent, missatge: "Aquest decret ja és a Clio (mateix contingut). Fes servir `actualitzar_decret` per modificar-lo." };

  const decret = await prisma.municipiDecret.create({
    data: {
      espaiId,
      autorId: user.id,
      titol: (input.titol?.trim() || titolDeText(contingut, nomFitxer)).slice(0, 300),
      numero: input.numero?.trim() || extreuNumeroDecret(contingut),
      data: input.data ? dataObligatoria(input.data, "data") : extreuDataDecret(contingut) ?? new Date(),
      ajuntament: input.ajuntament?.trim() || null,
      alcalde: input.alcalde?.trim() || null,
      resum: input.resum?.trim() || null,
      contingut,
      contingutHash,
      tags: (input.tags ?? []).map((t) => t.trim()).filter(Boolean).slice(0, 20),
      temesPrincipals: [],
      fitxerNom: nomFitxer,
    },
    select: { id: true, titol: true, numero: true, data: true },
  });

  const encuatIa = input.analitzarAmbIaClio === false ? 0 : await encuarImportats(espaiId, [decret.id]);
  await encuarEmbeddingsDecrets([decret.id]);
  await auditMcp(user, apiKeyId, "crear_decret", { espaiId, decretId: decret.id, fitxer: !!input.fitxerBase64, encuatIa });
  return {
    creat: true,
    decret: { ...decret, data: decret.data.toISOString().slice(0, 10) },
    analisiIaClio: encuatIa ? "ENCUADA" : "NO_ENCUADA",
    seguent: "Pots analitzar-lo tu mateix i desar la fitxa amb `enviar_analisi_decret` (guia a `obtenir_decret` amb ambGuia: true).",
  };
}

export async function actualitzarDecretMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: {
    slug: string; decretId: string; titol?: string; numero?: string | null; data?: string; ajuntament?: string | null; alcalde?: string | null;
    resum?: string | null; contingut?: string; tags?: string[]; temesPrincipals?: string[]; reanalitzarAmbIaClio?: boolean;
  }
) {
  const a = await acces(user, input.slug, "decrets", "EDIT");
  const d = await prisma.municipiDecret.findFirst({ where: { id: input.decretId, espaiId: a.espai.id }, select: { id: true } });
  if (!d) throw new McpToolError("Decret no trobat", "NOT_FOUND");

  const net = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
  const data: Prisma.MunicipiDecretUpdateInput = {};
  if (input.titol !== undefined) {
    if (!input.titol.trim()) throw new McpToolError("El títol no pot ser buit", "BAD_INPUT");
    data.titol = input.titol.trim().slice(0, 300);
  }
  if (input.numero !== undefined) data.numero = net(input.numero);
  if (input.data !== undefined) data.data = dataObligatoria(input.data, "data");
  if (input.ajuntament !== undefined) data.ajuntament = net(input.ajuntament);
  if (input.alcalde !== undefined) data.alcalde = net(input.alcalde);
  if (input.resum !== undefined) data.resum = net(input.resum);
  if (input.tags !== undefined) data.tags = input.tags.map((t) => t.trim()).filter(Boolean).slice(0, 20);
  if (input.temesPrincipals !== undefined) data.temesPrincipals = input.temesPrincipals.map((t) => t.trim()).filter(Boolean).slice(0, 10);
  if (input.contingut !== undefined) {
    const contingut = input.contingut.slice(0, DECRET_MAX_TEXT);
    if (contingut.trim().length < MIN_TEXT_DECRET) throw new McpToolError("El text del decret és massa curt", "BAD_INPUT");
    data.contingut = contingut;
    data.contingutHash = empremtaDecret(contingut, Buffer.from(contingut, "utf8"));
  }
  const camps = Object.keys(data);
  if (!camps.length && !input.reanalitzarAmbIaClio) throw new McpToolError("No has indicat cap camp a modificar", "BAD_INPUT");

  if (camps.length) await prisma.municipiDecret.update({ where: { id: d.id }, data });
  const encuatIa = input.reanalitzarAmbIaClio ? await encuarDecrets(a.espai.id, [d.id], { force: true }) : 0;
  // L'anàlisi IA ja regenera l'embedding en acabar
  if (camps.length && !encuatIa) void regenerarEmbeddingsDecrets([d.id]);
  await auditMcp(user, apiKeyId, "actualitzar_decret", { espaiId: a.espai.id, decretId: d.id, camps, encuatIa });
  return { decretId: d.id, campsModificats: camps, analisiIaClio: encuatIa ? "ENCUADA" : "NO_ENCUADA" };
}

export async function enviarAnalisiDecretMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; decretId: string; contingut: unknown; model?: string }
) {
  const a = await acces(user, input.slug, "decrets.analisi", "EDIT");
  const d = await prisma.municipiDecret.findFirst({ where: { id: input.decretId, espaiId: a.espai.id }, select: { id: true, iaEstat: true } });
  if (!d) throw new McpToolError("Decret no trobat", "NOT_FOUND");
  if (d.iaEstat === "PROCESSANT") throw new McpToolError("El model de Clio està analitzant aquest decret ara mateix. Torna-ho a provar quan acabi.", "BAD_INPUT");
  const raw = llegirContingut(input.contingut);
  const model = `MCP${input.model?.trim() ? `: ${input.model.trim().slice(0, 80)}` : ""}`;
  const r = await desarAnalisiExternaDecret(d.id, raw, model);
  await auditMcp(user, apiKeyId, "enviar_analisi_decret", { espaiId: a.espai.id, decretId: d.id, model });
  const x = r.analisi;
  return {
    decretId: d.id,
    estat: "COMPLETAT",
    desat: {
      titol: x.titol, numero: x.numero, data: x.data, categoria: x.categoria, rellevancia: x.rellevancia, importTotal: x.importTotal,
      beneficiaris: x.beneficiaris.length, alertes: x.alertes.length, preguntesFiscalitzacio: x.preguntesFiscalitzacio.length,
    },
    recreuamentAmbElPle: r.creuamentEncuat ? "ENCUAT" : "NO",
  };
}

// ─── Junta de Govern Local ────────────────────────────────────────────────────

export const GUIA_ANALISI_JUNTA = {
  proposit:
    "Pots analitzar una sessió de la Junta de Govern Local amb la teva IA i desar-ne l'anàlisi a Clio amb `enviar_analisi_junta`: resum de la sessió i una fitxa per acord (identificat pel camp `ordre` de `obtenir_junta`).",
  flux: [
    "1. `obtenir_junta` amb textComplet: true (i ambGuia: true la primera vegada).",
    "2. Analitza els acords seguint `instruccions` (és el mateix prompt que fa servir el model de Clio).",
    "3. `enviar_analisi_junta` amb el JSON { resum, acords: [{ ordre, resum, categoria, rellevancia, importTotal, beneficiaris, alertes, temes }] }.",
  ],
  notes: [
    "Pots enviar només alguns acords: els que no hi siguin conserven la fitxa anterior.",
    "L'import i els beneficiaris extrets del text de l'acta tenen prioritat; els de l'anàlisi només s'apliquen si l'acord no en tenia. Per corregir-los, fes servir `actualitzar_junta`.",
  ],
  categories: CATEGORIES_ACORD.map((c) => ({ id: c.id, label: c.label })),
  instruccions: SYSTEM_ANALISI_JUNTA,
};

export async function penjarJuntaMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; fitxerBase64?: string; nomFitxer?: string; text?: string; analitzarAmbIaClio?: boolean }
) {
  const a = await acces(user, input.slug, "juntes", "EDIT");
  const espaiId = a.espai.id;
  let nom: string;
  let buffer: Buffer;
  if (input.fitxerBase64) {
    if (!input.nomFitxer) throw new McpToolError("Cal `nomFitxer` (amb extensió .pdf, .docx o .txt) amb `fitxerBase64`", "BAD_INPUT");
    nom = path.basename(input.nomFitxer);
    buffer = decodificarBase64(input.fitxerBase64, JUNTA_MAX_BYTES);
  } else if (input.text?.trim()) {
    nom = `${path.basename(input.nomFitxer ?? "acta-jgl").replace(/\.[a-z0-9]+$/i, "")}.txt`;
    buffer = Buffer.from(input.text, "utf8");
  } else {
    throw new McpToolError("Cal `fitxerBase64` (amb `nomFitxer`) o el `text` íntegre de l'acta", "BAD_INPUT");
  }

  const r = await importarActa({ espaiId, autorId: user.id, nom, buffer });
  if (!r.ok || !r.id) {
    await auditMcp(user, apiKeyId, "penjar_junta", { espaiId, ok: false, duplicat: r.duplicat?.id ?? null });
    return { creada: false, error: r.error, duplicat: r.duplicat ?? null };
  }
  let encuatIa = 0;
  if (input.analitzarAmbIaClio === false) void generarEmbeddingsJunta(r.id);
  else encuatIa = await encuarJuntes(espaiId, [r.id]).catch(() => 0);
  await auditMcp(user, apiKeyId, "penjar_junta", { espaiId, juntaId: r.id, acords: r.acords, encuatIa });
  return {
    creada: true,
    juntaId: r.id,
    numero: r.numero ?? null,
    acords: r.acords ?? 0,
    analisiIaClio: encuatIa ? "ENCUADA" : "NO_ENCUADA",
    seguent: "Revisa la sessió amb `obtenir_junta`, corregeix el que calgui amb `actualitzar_junta` i, si vols, analitza-la i desa-ho amb `enviar_analisi_junta`.",
  };
}

type PersonaInput = { nom: string; carrec?: string | null; grup?: string | null };
type AcordCanvis = {
  seccio?: string | null; seccioTitol?: string | null; expedient?: string | null; titol?: string; resultat?: string | null;
  tipusVotacio?: string | null; tipusMajoria?: string | null; vots?: { aFavor?: number; enContra?: number; abstencions?: number; absents?: number } | null;
  text?: string; resolucio?: string | null; importTotal?: number | null; beneficiaris?: string[]; categoria?: string;
  resum?: string | null; rellevancia?: number | null;
};

function persones(v: PersonaInput[]): PersonaJunta[] {
  return v.filter((p) => p.nom?.trim()).slice(0, 100).map((p) => ({ nom: p.nom.trim(), carrec: p.carrec?.trim() || null, grup: p.grup?.trim() || null }) as PersonaJunta);
}

function dadesAcord(c: AcordCanvis): Prisma.MunicipiJuntaAcordUncheckedUpdateInput {
  const net = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
  const out: Prisma.MunicipiJuntaAcordUncheckedUpdateInput = {};
  if (c.seccio !== undefined) out.seccio = net(c.seccio);
  if (c.seccioTitol !== undefined) out.seccioTitol = net(c.seccioTitol);
  if (c.expedient !== undefined) out.expedient = net(c.expedient);
  if (c.titol !== undefined) {
    if (!c.titol.trim()) throw new McpToolError("El títol d'un acord no pot ser buit", "BAD_INPUT");
    out.titol = c.titol.trim().slice(0, 1000);
  }
  if (c.resultat !== undefined) out.resultat = net(c.resultat);
  if (c.tipusVotacio !== undefined) out.tipusVotacio = net(c.tipusVotacio);
  if (c.tipusMajoria !== undefined) out.tipusMajoria = net(c.tipusMajoria);
  if (c.vots !== undefined) out.vots = c.vots ? (c.vots as Prisma.InputJsonValue) : Prisma.DbNull;
  if (c.text !== undefined) {
    if (!c.text.trim()) throw new McpToolError("El text d'un acord no pot ser buit", "BAD_INPUT");
    out.text = c.text;
  }
  if (c.resolucio !== undefined) out.resolucio = net(c.resolucio);
  if (c.importTotal !== undefined) out.importTotal = c.importTotal;
  if (c.beneficiaris !== undefined) out.beneficiaris = c.beneficiaris.map((b) => b.trim()).filter(Boolean).slice(0, 20);
  if (c.categoria !== undefined) {
    if (!(CATEGORIA_ACORD_IDS as readonly string[]).includes(c.categoria)) {
      throw new McpToolError(`Categoria d'acord no vàlida: ${c.categoria} (${CATEGORIA_ACORD_IDS.join(", ")})`, "BAD_INPUT");
    }
    out.categoria = c.categoria;
  }
  if (c.resum !== undefined) out.resum = net(c.resum);
  if (c.rellevancia !== undefined) out.rellevancia = c.rellevancia;
  return out;
}

export async function actualitzarJuntaMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: {
    slug: string; juntaId: string; numero?: string | null; data?: string; tipusConvocatoria?: string | null; durada?: string | null;
    lloc?: string | null; resum?: string | null; assistents?: PersonaInput[]; excusats?: PersonaInput[];
    acords?: Array<AcordCanvis & { acordId: string }>;
    nousAcords?: Array<AcordCanvis & { titol: string; text: string }>;
  }
) {
  const a = await acces(user, input.slug, "juntes", "EDIT");
  const espaiId = a.espai.id;
  const j = await prisma.municipiJunta.findFirst({
    where: { id: input.juntaId, espaiId },
    select: { id: true, iaEstat: true, acords: { select: { id: true, ordre: true } } },
  });
  if (!j) throw new McpToolError("Sessió de la Junta de Govern no trobada", "NOT_FOUND");
  if (j.iaEstat === "PROCESSANT" && (input.acords?.length || input.nousAcords?.length)) {
    throw new McpToolError("El model de Clio està analitzant aquesta sessió ara mateix. Torna-ho a provar quan acabi.", "BAD_INPUT");
  }

  const net = (v: string | null | undefined) => (v === undefined ? undefined : v?.trim() || null);
  const sessio: Prisma.MunicipiJuntaUpdateInput = {};
  if (input.numero !== undefined) {
    const numero = net(input.numero);
    if (numero) {
      const mateix = await prisma.municipiJunta.findFirst({ where: { espaiId, numero, NOT: { id: j.id } }, select: { id: true } });
      if (mateix) throw new McpToolError(`Ja hi ha una altra sessió amb el número ${numero} (${mateix.id})`, "BAD_INPUT");
    }
    sessio.numero = numero;
  }
  if (input.data !== undefined) sessio.data = dataObligatoria(input.data, "data");
  if (input.tipusConvocatoria !== undefined) sessio.tipusConvocatoria = net(input.tipusConvocatoria);
  if (input.durada !== undefined) sessio.durada = net(input.durada);
  if (input.lloc !== undefined) sessio.lloc = net(input.lloc);
  if (input.resum !== undefined) sessio.resum = net(input.resum);
  if (input.assistents !== undefined) sessio.assistents = persones(input.assistents) as unknown as Prisma.InputJsonValue;
  if (input.excusats !== undefined) sessio.excusats = persones(input.excusats) as unknown as Prisma.InputJsonValue;

  const perId = new Set(j.acords.map((x) => x.id));
  const desconeguts = (input.acords ?? []).filter((x) => !perId.has(x.acordId)).map((x) => x.acordId);
  if (desconeguts.length) throw new McpToolError(`Acords que no són d'aquesta sessió: ${desconeguts.join(", ")}`, "BAD_INPUT");
  const canvisAcords = (input.acords ?? []).map((x) => ({ id: x.acordId, data: dadesAcord(x) })).filter((x) => Object.keys(x.data).length);
  // Sense categoria, la mateixa heurística per títol que en importar l'acta
  const nous = (input.nousAcords ?? []).map((x) => ({ categoria: categoriaPerTitol(x.titol), ...dadesAcord(x) }));

  if (!Object.keys(sessio).length && !canvisAcords.length && !nous.length) throw new McpToolError("No has indicat cap canvi", "BAD_INPUT");

  let ordre = j.acords.reduce((m, x) => Math.max(m, x.ordre), 0);
  const creats = await prisma.$transaction(async (tx) => {
    for (const c of canvisAcords) await tx.municipiJuntaAcord.update({ where: { id: c.id }, data: c.data });
    const ids: string[] = [];
    for (const n of nous) {
      const r = await tx.municipiJuntaAcord.create({
        data: { ...(n as Prisma.MunicipiJuntaAcordUncheckedCreateInput), juntaId: j.id, espaiId, ordre: ++ordre },
        select: { id: true },
      });
      ids.push(r.id);
    }
    const tots = await tx.municipiJuntaAcord.findMany({ where: { juntaId: j.id }, select: { importTotal: true } });
    const importTotal = tots.reduce((s, x) => s + (x.importTotal ?? 0), 0);
    await tx.municipiJunta.update({ where: { id: j.id }, data: { ...sessio, numAcords: tots.length, importTotal: importTotal || null } });
    return ids;
  });

  // El text dels acords alimenta el cercador semàntic
  if (canvisAcords.length || creats.length) void generarEmbeddingsJunta(j.id);
  await auditMcp(user, apiKeyId, "actualitzar_junta", {
    espaiId, juntaId: j.id, campsSessio: Object.keys(sessio), acordsModificats: canvisAcords.length, acordsCreats: creats.length,
  });
  return { juntaId: j.id, campsSessio: Object.keys(sessio), acordsModificats: canvisAcords.map((c) => c.id), acordsCreats: creats };
}

export async function enviarAnalisiJuntaMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; juntaId: string; contingut: unknown; model?: string }
) {
  const a = await acces(user, input.slug, "juntes", "EDIT");
  const j = await prisma.municipiJunta.findFirst({
    where: { id: input.juntaId, espaiId: a.espai.id },
    select: { id: true, iaEstat: true, acords: { orderBy: { ordre: "asc" }, select: { id: true, ordre: true, importTotal: true, beneficiaris: true } } },
  });
  if (!j) throw new McpToolError("Sessió de la Junta de Govern no trobada", "NOT_FOUND");
  if (j.iaEstat === "PROCESSANT") throw new McpToolError("El model de Clio està analitzant aquesta sessió ara mateix. Torna-ho a provar quan acabi.", "BAD_INPUT");
  const parsed = analisiJuntaSchema.safeParse(llegirContingut(input.contingut));
  if (!parsed.success) {
    throw new McpToolError(`L'anàlisi no segueix l'esquema: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, "BAD_INPUT");
  }
  if (!parsed.data.acords.length && !parsed.data.resum.trim()) throw new McpToolError("L'anàlisi és buida (cal `resum` o `acords`)", "BAD_INPUT");
  const avisos = parsed.data.acords
    .filter((x) => !(CATEGORIA_ACORD_IDS as readonly string[]).includes(x.categoria))
    .map((x) => `Acord ${x.ordre}: categoria «${x.categoria}» desconeguda; es conserva l'anterior`);
  const model = `MCP${input.model?.trim() ? `: ${input.model.trim().slice(0, 80)}` : ""}`;
  // Sense resum nou, es conserva el de la sessió
  const resumActual = parsed.data.resum.trim() ? parsed.data.resum : (await prisma.municipiJunta.findUnique({ where: { id: j.id }, select: { resum: true } }))?.resum ?? "";
  const r = await aplicarAnalisiJunta(j.id, j.acords, { ...parsed.data, resum: resumActual }, model);
  void generarEmbeddingsJunta(j.id);
  await auditMcp(user, apiKeyId, "enviar_analisi_junta", { espaiId: a.espai.id, juntaId: j.id, aplicats: r.aplicats, model });
  return {
    juntaId: j.id,
    estat: "COMPLETAT",
    acordsAplicats: r.aplicats,
    acordsSenseAnalisi: j.acords.length - r.aplicats,
    avisos: [...avisos, ...r.ordresDesconeguts.map((o) => `L'ordre ${o} no correspon a cap acord de la sessió: s'ha ignorat`)],
  };
}

// ─── Anàlisi amb el model propi de Clio ───────────────────────────────────────

export async function analitzarIaClioMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; tipus: "DECRET" | "JUNTA"; ids: string[] }
) {
  const ids = Array.from(new Set(input.ids)).slice(0, 500);
  if (!ids.length) throw new McpToolError("Cal almenys un id", "BAD_INPUT");
  if (input.tipus === "DECRET") {
    const a = await acces(user, input.slug, "decrets", "EDIT");
    const encuats = await encuarDecrets(a.espai.id, ids, { force: true });
    await auditMcp(user, apiKeyId, "analitzar_ia_clio", { espaiId: a.espai.id, tipus: input.tipus, n: ids.length, encuats });
    return {
      encuats,
      missatge: encuats
        ? "Encuats. Consulta l'estat amb `obtenir_decret` (iaEstat: PENDENT → PROCESSANT → COMPLETAT o ERROR)."
        : "No s'ha encuat cap decret (no existeixen, no tenen text o ja són a la cua). Si l'espai no té model configurat, analitza'ls tu i fes servir `enviar_analisi_decret`.",
    };
  }
  const a = await acces(user, input.slug, "juntes", "EDIT");
  const existents = await prisma.municipiJunta.findMany({ where: { espaiId: a.espai.id, id: { in: ids } }, select: { id: true } });
  const encuats = await encuarJuntes(a.espai.id, existents.map((x) => x.id));
  await auditMcp(user, apiKeyId, "analitzar_ia_clio", { espaiId: a.espai.id, tipus: input.tipus, n: ids.length, encuats });
  return {
    encuats,
    missatge: encuats
      ? "Encuades. Consulta l'estat amb `obtenir_junta` (iaEstat)."
      : existents.length
        ? "Aquest municipi no té cap model d'IA configurat: analitza-les tu i fes servir `enviar_analisi_junta`."
        : "Cap de les sessions indicades existeix en aquest municipi.",
  };
}
