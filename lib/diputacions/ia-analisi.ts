/**
 * Anàlisi amb IA d'Institucions (actes, alertes, resum per institució), amb
 * el mateix selector de proveïdor que la resta de Clio (lib/runpod-llm.ts:
 * RunPod/Qwen, Anthropic, DeepSeek, Ollama — preferència a
 * InstitucionsConfig.iaProveidor) i límit diari de crides
 * (InstitucionsConfig.limitIaDiari, comptat a InstitucionsUsDiari).
 *
 * To: informe de transparència per a un grup d'oposició — rigorós, sense
 * afirmar il·legalitats; tot el que s'assenyala és «per revisar».
 */

import { prisma } from "@/lib/prisma";
import type { Diputacio, Prisma } from "@prisma/client";
import { decretsLLM, pressupostCaracters, resolProveidor } from "@/lib/runpod-llm";
import { safeParseJson } from "@/lib/llm";
import { clauAlerta, type Severitat } from "./alertes-core";
import { getConfig, quotaRestant, sumaUs } from "./config";

export class QuotaEsgotadaError extends Error {
  constructor() {
    super("S'ha arribat al límit diari de crides d'IA d'Institucions (es pot ampliar a la Configuració)");
  }
}

async function crida(system: string, user: string, opts: { json: boolean; maxTokens: number; us?: "DECRETS" | "PREPARACIO" }): Promise<{ text: string; model: string }> {
  const config = await getConfig();
  if ((await quotaRestant("IA", config)) <= 0) throw new QuotaEsgotadaError();
  const r = await decretsLLM(system, user, { json: opts.json, maxTokens: opts.maxTokens, preferit: config.iaProveidor, us: opts.us ?? "DECRETS", temperature: 0.2 });
  await sumaUs("IA", 1);
  return { text: r.text, model: r.model };
}

async function pressupostEntrada(maxSortida: number): Promise<number> {
  const config = await getConfig();
  const p = resolProveidor(config.iaProveidor, "DECRETS");
  const brut = p ? pressupostCaracters(p.id, maxSortida) : 40_000;
  return Math.min(brut, Number(process.env.INSTITUCIONS_IA_MAX_CHARS || 120_000));
}

// ─── Actes ───────────────────────────────────────────────────────────────────

const SYSTEM_ACTA = `Ets un analista de l'equip d'un grup polític de l'oposició que revisa actes i ordres del dia d'institucions supramunicipals catalanes (diputacions, consells comarcals, AMB).
Llegeix el document i retorna NOMÉS un JSON vàlid amb aquesta forma:
{
  "resum": "4-6 frases en català: què es va tractar i què és rellevant políticament",
  "acords": [{"titol": "acord breu", "descripcio": "1-2 frases", "import": número o null, "votacio": "unanimitat | majoria (qui vota en contra/abstenció) | null", "beneficiari": "entitat o empresa o null"}],
  "temes": ["fins a 8 temes curts"],
  "alertes": [{"titol": "...", "descripcio": "per què cal revisar-ho, amb dades del text", "severitat": "ALTA|MITJANA|BAIXA", "import": número o null, "entitat": "empresa/entitat/persona o null"}]
}
Criteris d'alerta (només si el text ho sustenta): reconeixements extrajudicials de crèdit, convalidacions de despesa sense contracte, encàrrecs o subvencions directes/nominatives a entitats, contractes d'emergència, modificacions de pressupost o de contractes importants, increments de retribucions o de personal eventual, despesa en propaganda o en entitats de caràcter polític, mocions o declaracions institucionals de caràcter ideològic, informes desfavorables d'intervenció o secretaria, votacions dividides.
Mai inventis xifres ni noms. No afirmis il·legalitats: descriu fets i per què convé revisar-los. Si no hi ha res a destacar, "alertes": [].`;

export interface AnalisiActa {
  resum: string;
  acords: Array<{ titol: string; descripcio?: string; import?: number | null; votacio?: string | null; beneficiari?: string | null }>;
  temes: string[];
  alertes: Array<{ titol: string; descripcio: string; severitat: Severitat; import?: number | null; entitat?: string | null }>;
}

export function normalitzaAnalisiActa(data: unknown): AnalisiActa | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() && Number.isFinite(Number(v)) ? Number(v) : null);
  const resum = str(d.resum, 3000);
  if (!resum) return null;
  return {
    resum,
    acords: arr(d.acords)
      .map((a) => a as Record<string, unknown>)
      .filter((a) => str(a.titol))
      .slice(0, 60)
      .map((a) => ({ titol: str(a.titol, 300), descripcio: str(a.descripcio, 800) || undefined, import: numOrNull(a.import), votacio: str(a.votacio, 200) || null, beneficiari: str(a.beneficiari, 200) || null })),
    temes: arr(d.temes).map((t) => str(t, 60)).filter(Boolean).slice(0, 8),
    alertes: arr(d.alertes)
      .map((a) => a as Record<string, unknown>)
      .filter((a) => str(a.titol) && str(a.descripcio))
      .slice(0, 12)
      .map((a) => ({
        titol: str(a.titol, 250),
        descripcio: str(a.descripcio, 1200),
        severitat: (["ALTA", "MITJANA", "BAIXA"].includes(String(a.severitat)) ? a.severitat : "BAIXA") as Severitat,
        import: numOrNull(a.import),
        entitat: str(a.entitat, 200) || null,
      })),
  };
}

/** Analitza una acta (resum, acords, temes, alertes) i desa el resultat + alertes ACTA_IA. */
export async function analitzaActa(actaId: string): Promise<AnalisiActa | null> {
  const acta = await prisma.diputacioActa.findUnique({ where: { id: actaId }, include: { diputacio: { select: { nom: true } } } });
  if (!acta?.textExtret) return null;
  const max = await pressupostEntrada(3000);
  const text = acta.textExtret.length > max ? `${acta.textExtret.slice(0, Math.floor(max * 0.8))}\n[…]\n${acta.textExtret.slice(-Math.floor(max * 0.2))}` : acta.textExtret;
  const { text: sortida, model } = await crida(SYSTEM_ACTA, `Institució: ${acta.diputacio.nom}\nDocument: ${acta.titol ?? "Acta"} (${acta.organ}, ${acta.data.toISOString().slice(0, 10)})\n\n${text}`, { json: true, maxTokens: 3000 });
  const analisi = normalitzaAnalisiActa(safeParseJson(sortida));
  if (!analisi) {
    await prisma.diputacioActa.update({ where: { id: actaId }, data: { iaAt: new Date(), iaModel: model, iaAnalisi: { error: "Resposta de la IA no vàlida" } } });
    return null;
  }
  await prisma.diputacioActa.update({
    where: { id: actaId },
    data: { resum: analisi.resum, iaAnalisi: analisi as unknown as Prisma.InputJsonValue, iaModel: model, iaAt: new Date(), indexatAt: null },
  });
  for (const a of analisi.alertes) {
    const clau = clauAlerta(acta.diputacioId, "ACTA_IA", acta.id, a.titol.toLowerCase());
    const data = {
      regla: "ACTA_IA", severitat: a.severitat, titol: a.titol, descripcio: a.descripcio, import: a.import ?? null, data: acta.data,
      entitat: a.entitat ?? null, refs: [{ tipus: "acta", id: acta.id }] as unknown as Prisma.InputJsonValue, dades: { acta: acta.titol, model } as Prisma.InputJsonValue,
    };
    await prisma.institucioAlerta.upsert({ where: { clau }, create: { diputacioId: acta.diputacioId, clau, ...data }, update: data });
  }
  return analisi;
}

// ─── Redacció d'alertes ──────────────────────────────────────────────────────

const SYSTEM_ALERTA = `Ets analista d'un grup polític de l'oposició. Se't dona una alerta detectada AUTOMÀTICAMENT per regles sobre dades públiques (contractació, subvencions, retribucions, pressupost) d'una institució catalana.
Escriu en català, en 3-5 frases: (1) què indiquen exactament les dades, (2) per què pot ser rellevant per a la fiscalització, (3) quines comprovacions concretes caldria fer (expedients, actes, preguntes al Ple o sol·licituds d'accés a la informació).
No afirmis il·legalitats ni facis acusacions personals; hi pot haver explicacions legítimes. Text pla, sense markdown.`;

export async function redactaAlerta(alertaId: string): Promise<string | null> {
  const a = await prisma.institucioAlerta.findUnique({ where: { id: alertaId }, include: { diputacio: { select: { nom: true } } } });
  if (!a) return null;
  const { text } = await crida(
    SYSTEM_ALERTA,
    JSON.stringify({ institucio: a.diputacio.nom, regla: a.regla, severitat: a.severitat, titol: a.titol, descripcio: a.descripcio, import: a.import ? Number(a.import) : null, entitat: a.entitat, dades: a.dades }),
    { json: false, maxTokens: 700 }
  );
  const net = text.trim().slice(0, 3000);
  if (!net) return null;
  await prisma.institucioAlerta.update({ where: { id: alertaId }, data: { redaccioIa: net, iaAt: new Date() } });
  return net;
}

// ─── Resum per institució ────────────────────────────────────────────────────

const SYSTEM_RESUM = `Ets analista d'un grup polític de l'oposició. A partir de xifres agregades i de les alertes detectades sobre una institució catalana, escriu un informe executiu en català (8-12 frases, text pla): principals magnituds, on es concentra la despesa, patrons que convé fiscalitzar (amb xifres), i 3 propostes concretes d'acció (preguntes, sol·licituds d'informació, mocions). Fes servir només les dades donades i recorda que són indicis per revisar.`;

export async function resumInstitucio(dip: Diputacio): Promise<string> {
  const { diputacioAgregats } = await import("./agregats");
  const [agregats, alertes] = await Promise.all([
    diputacioAgregats(dip.id),
    prisma.institucioAlerta.findMany({ where: { diputacioId: dip.id, estat: { not: "DESCARTADA" }, severitat: { in: ["ALTA", "MITJANA"] } }, orderBy: [{ import: { sort: "desc", nulls: "last" } }], take: 60, select: { regla: true, severitat: true, titol: true, descripcio: true } }),
  ]);
  alertes.sort((a, b) => (a.severitat === b.severitat ? 0 : a.severitat === "ALTA" ? -1 : 1));
  const { text } = await crida(SYSTEM_RESUM, JSON.stringify({ institucio: dip.nom, agregats, alertes }), { json: false, maxTokens: 1500, us: "PREPARACIO" });
  return text.trim();
}
