/**
 * Anàlisi IA de les sessions — part pura del pipeline automàtic: configuració
 * per espai, màquina d'estats del disparador automàtic (en acabar la
 * transcripció pròpia i, si n'hi ha, la revisió amb Qwen), límit diari,
 * prompts i fusió de les anàlisis parcials d'una sessió llarga.
 * Servidor: lib/parlament-plens-ia-worker.ts.
 */

import type { AnalisiSessio, ConfigAnalisi, FaseAnalisi } from "./parlament-plens-ia";

// ─── Configuració ─────────────────────────────────────────────────────────────

export const MAX_DIA_DEFECTE = 40;

/** Configuració efectiva (per defecte: Ple i comissions automàtics). */
export function llegeixConfigAnalisi(raw: unknown, env: Record<string, string | undefined> = {}): ConfigAnalisi {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const auto = o.auto && typeof o.auto === "object" ? (o.auto as Record<string, unknown>) : {};
  const envMax = parseInt(env.PARLAMENT_ANALISI_MAX_DIA ?? "", 10);
  const maxDia = typeof o.maxDia === "number" && o.maxDia > 0 ? Math.min(1000, Math.floor(o.maxDia)) : Number.isFinite(envMax) && envMax > 0 ? envMax : MAX_DIA_DEFECTE;
  return {
    auto: { ple: auto.ple !== false, comissions: auto.comissions !== false },
    maxDia,
  };
}

// ─── Disparador automàtic ─────────────────────────────────────────────────────

const ESTATS_TRANSCRIPCIO_ACTIUS = new Set(["PENDENT", "EXTRAIENT", "ENVIAT", "TRANSCRIVINT"]);
const ESTATS_REVISIO_ACTIUS = new Set(["PENDENT", "EN_CURS"]);
export const ESTATS_FEINA_ACTIUS = ["PENDENT", "EN_CURS"] as const;

export interface TranscripcioEstat {
  id: string;
  estat: string;
  revisioEstat: string | null;
  revisioVersio: number;
  completatAt: Date | string | null;
}

export type MotiuAuto =
  | "DESACTIVAT"
  | "SENSE_TRANSCRIPCIO"
  | "TRANSCRIPCIO_EN_CURS"
  | "REVISIO_EN_CURS"
  | "JA_EN_CUA"
  | "JA_ANALITZADA"
  | "LLEST";

export const MOTIU_AUTO_LABEL: Record<MotiuAuto, string> = {
  DESACTIVAT: "L'anàlisi automàtica està desactivada per a aquest tipus de sessió",
  SENSE_TRANSCRIPCIO: "La sessió encara no té cap transcripció pròpia completada",
  TRANSCRIPCIO_EN_CURS: "Encara s'està transcrivint algun vídeo de la sessió",
  REVISIO_EN_CURS: "S'espera que acabi la revisió amb Qwen",
  JA_EN_CUA: "Ja hi ha una anàlisi a la cua o en curs",
  JA_ANALITZADA: "Aquesta versió de la transcripció ja s'ha analitzat",
  LLEST: "Llesta per analitzar",
};

/** Versió de les transcripcions d'una sessió: canvia si es torna a transcriure o s'aplica una revisió. */
export function signaturaTranscripcions(ts: TranscripcioEstat[]): string {
  return ts
    .filter((t) => t.estat === "COMPLETAT")
    .map((t) => `${t.id}:${t.completatAt ? new Date(t.completatAt).getTime() : 0}:${t.revisioVersio}`)
    .sort()
    .join("|");
}

/**
 * Màquina d'estats del disparador automàtic d'una sessió:
 *   transcripció en curs (algun vídeo) → espera; revisió Qwen a la cua o en curs
 *   → espera; feina activa → res; la mateixa versió ja analitzada → res;
 *   si no → ENCUA (`manual`: encara que l'automàtica estigui desactivada;
 *   `forca`: també si aquesta versió ja s'ha analitzat).
 */
export function decideixAuto(input: {
  ambit: "PLE" | "COMISSIONS";
  config: ConfigAnalisi;
  transcripcions: TranscripcioEstat[];
  feinaActiva: boolean;
  /** Signatura de la darrera anàlisi completada (o proposta vigent) de la sessió */
  darreraSignatura: string | null;
  /** Llançada a mà o en bloc: no depèn de la configuració automàtica */
  manual?: boolean;
  /** «Refés»: també si aquesta versió ja s'ha analitzat */
  forca?: boolean;
}): { accio: "ENCUA" | "ESPERA" | "RES"; motiu: MotiuAuto; signatura: string } {
  const signatura = signaturaTranscripcions(input.transcripcions);
  const actiu = input.ambit === "PLE" ? input.config.auto.ple : input.config.auto.comissions;
  if (!actiu && !input.forca && !input.manual) return { accio: "RES", motiu: "DESACTIVAT", signatura };
  if (input.transcripcions.some((t) => ESTATS_TRANSCRIPCIO_ACTIUS.has(t.estat))) return { accio: "ESPERA", motiu: "TRANSCRIPCIO_EN_CURS", signatura };
  if (!input.transcripcions.some((t) => t.estat === "COMPLETAT")) return { accio: "RES", motiu: "SENSE_TRANSCRIPCIO", signatura };
  if (input.transcripcions.some((t) => t.estat === "COMPLETAT" && t.revisioEstat && ESTATS_REVISIO_ACTIUS.has(t.revisioEstat))) {
    return { accio: "ESPERA", motiu: "REVISIO_EN_CURS", signatura };
  }
  if (input.feinaActiva) return { accio: "RES", motiu: "JA_EN_CUA", signatura };
  if (!input.forca && input.darreraSignatura && input.darreraSignatura === signatura) return { accio: "RES", motiu: "JA_ANALITZADA", signatura };
  return { accio: "ENCUA", motiu: "LLEST", signatura };
}

/** Queden anàlisis al límit diari? */
export function dinsLimitDiari(fetes24h: number, maxDia: number): boolean {
  return fetes24h < maxDia;
}

// ─── Prompts ──────────────────────────────────────────────────────────────────

/** Regles comunes (també es donen a la guia MCP). */
export const REGLES_ANALISI = [
  "Escriu en català, amb to neutral i descriptiu; precís i breu (cada element 1-3 frases).",
  "Fes servir NOMÉS els identificadors del dossier: grupCodi (grups parlamentaris), personaId (persones), puntId (P1, P2...), seg (S1, S2... = intervenció), compromisId i sessioId. No n'inventis: si no pots identificar algú, omet el camp i posa el nom a `nom`/`deNom`.",
  "Cada afirmació rellevant (posicions, atacs, compromisos, contradiccions, cites) ha de portar evidència: `seg` (la intervenció S<n> on es diu) i `cita` literal curta. Clio en dedueix el minut i l'enllaç al vídeo.",
  "Els resultats de les votacions publicats pel Parlament (ordre del dia i acords del dossier) són la font OFICIAL: fes-los servir i indica `votsFont: \"ACORD\"`; si només els dedueixes de la transcripció, `\"TRANSCRIPCIO\"`; si coincideixen, `\"AMBDUES\"`. No inventis vots de grups que no consten.",
  "`vots` és un objecte grupCodi → FAVOR | CONTRA | ABSTENCIO | NO_VOTA | DIVIDIT.",
  "`compromisos`: compromisos i anuncis concrets del GOVERN (president/a, consellers/es) o d'un grup: què, qui (personaId, `carrec`, `departament`), termini tal com es diu (`termini`) i `dataPrevista` (YYYY-MM-DD) si es pot deduir. No hi posis declaracions genèriques.",
  "`atacs`: atacs, al·lusions, retrets o desqualificacions al NOSTRE grup (grup propi del dossier) o als seus diputats (★), amb `gravetat` 0-1 i una `respostaSuggerida` breu. Els elogis també (tipus ELOGI).",
  "`oportunitats`: accions concretes per al NOSTRE grup (pregunta oral o per escrit, interpel·lació, moció, proposta de resolució, sol·licitud d'informació o de compareixença, esmena, comunicació), amb `destinatari` (conseller/a o departament), `organ` i, si pots, un `textProposat`.",
  "`contradiccions`: discurs vs vot, discurs vs discurs anterior o promesa vs fet, amb dues evidències.",
  "Si la transcripció té errors (noms mal reconeguts, parlants confosos), no ho corregeixis dins de l'anàlisi: explica-ho a `limitacions`.",
  "Retorna NOMÉS l'objecte JSON, sense text abans ni després.",
];

/** Esquelet curt de l'esquema (per a models petits; l'MCP dona el JSON Schema complet). */
export const ESQUELET: Record<FaseAnalisi, string> = {
  SESSIO: `{
  "versio": 1,
  "titular": "una línia",
  "resum": "resum executiu (5-12 frases)",
  "punts": [{ "puntId": "P1", "titol": "...", "tipus": "MOCIO|INTERPELLACIO|PREGUNTA|PROJECTE_LLEI|PROPOSICIO_LLEI|DECRET_LLEI|PROPOSTA_RESOLUCIO|COMPAREIXENCA|DEBAT|INFORME|ELECCIO|ALTRE", "numTrams": ["302-00012/15"], "resum": "què s'hi ha debatut", "decisio": "què s'ha decidit", "resultat": "APROVAT|REBUTJAT|SUBSTANCIAT|RETIRAT|DECAIGUT|POSPOSAT|ALTRE", "vots": { "<grupCodi>": "FAVOR|CONTRA|ABSTENCIO|NO_VOTA|DIVIDIT" }, "votsFont": "ACORD|TRANSCRIPCIO|AMBDUES", "posicions": [{ "grupCodi": "...", "personaId": "...", "postura": "DEFENSA|CRITICA|QUESTIONA|NEUTRAL", "arguments": ["..."], "seg": "S12", "cita": "..." }], "seg": "S10" }],
  "intervencionsClau": [{ "personaId": "...", "grupCodi": "...", "rol": "DIPUTAT|GOVERN|PRESIDENCIA|COMPAREIXENT|ALTRE", "tema": "...", "resum": "...", "rellevancia": 0.8, "seg": "S12", "cita": "frase literal" }],
  "posicionaments": [{ "grupCodi": "...", "resum": "posició del grup a la sessió", "to": "CONSTRUCTIU|CRITIC|BELLIGERANT|CONCILIADOR|NEUTRAL", "temes": ["..."], "seg": "S20" }],
  "atacs": [{ "tipus": "ATAC|ALLUSIO|RETRET|DESQUALIFICACIO|ELOGI", "dePersonaId": "...", "deGrupCodi": "...", "contraPersonaId": "...", "descripcio": "...", "gravetat": 0.6, "respostaSuggerida": "...", "seg": "S31", "cita": "..." }],
  "compromisos": [{ "text": "...", "personaId": "...", "carrec": "consellera de ...", "departament": "...", "tema": "...", "tipus": "TEMPORAL|PRESSUPOSTARI|NORMATIU|INVERSIO|SERVEI|ANUNCI|ALTRE", "termini": "abans de final d'any", "dataPrevista": "2026-12-31", "seg": "S40", "cita": "..." }],
  "contradiccions": [{ "descripcio": "...", "personaId": "...", "grupCodi": "...", "evidencies": [{ "seg": "S5", "cita": "..." }, { "seg": "S50", "cita": "..." }] }],
  "oportunitats": [{ "titol": "...", "tipus": "PREGUNTA_ORAL|PREGUNTA_ESCRITA|INTERPELLACIO|MOCIO|PROPOSTA_RESOLUCIO|SOLLICITUD_INFORMACIO|SOLLICITUD_COMPAREIXENCA|ESMENA|NOTA_PREMSA|XARXES|ALTRE", "descripcio": "...", "prioritat": "ALT|MITJA|BAIX", "destinatari": "...", "organ": "...", "textProposat": "...", "evidencies": [{ "seg": "S40" }] }],
  "alertes": [{ "tipus": "ATAC_GRUP_PROPI|COMPROMIS_GOVERN|CANVI_POSICIO|VOTACIO_AJUSTADA|TEMA_EMERGENT|CONTRADICCIO|ALTRE", "nivell": "ALT|MITJA|BAIX", "text": "...", "evidencies": [{ "seg": "S3" }] }],
  "temes": [{ "titol": "...", "resum": "...", "grupDominant": "<grupCodi>", "seg": "S2" }],
  "momentsClau": [{ "titol": "...", "descripcio": "...", "seg": "S44" }],
  "limitacions": ["..."]
}`,
  MULTI: `{
  "versio": 1,
  "sessioIds": ["<id>", "<id>"],
  "titular": "...",
  "resum": "...",
  "evolucioPosicions": [{ "grupCodi": "...", "tema": "...", "descripcio": "...", "tendencia": "ENDURIMENT|MODERACIO|CANVI|ESTABLE", "refs": [{ "sessioId": "...", "t": 120, "font": "...", "cita": "..." }] }],
  "aliances": [{ "grupCodis": ["...", "..."], "tipus": "ESTABLE|PUNTUAL|EMERGENT|TRENCADA", "forca": 70, "temes": ["..."], "nota": "...", "refs": [] }],
  "compromisosIncomplerts": [{ "compromisId": "...", "descripcio": "...", "refs": [] }],
  "temesRecurrents": [{ "tema": "...", "descripcio": "...", "sessioIds": ["..."], "grupCodis": ["..."] }],
  "contradiccions": [{ "personaId": "...", "grupCodi": "...", "tema": "...", "descripcio": "...", "refs": [] }],
  "oportunitats": [{ "titol": "...", "tipus": "MOCIO|...", "descripcio": "...", "prioritat": "ALT|MITJA|BAIX", "destinatari": "...", "refs": [] }],
  "alertes": [{ "tipus": "...", "nivell": "ALT|MITJA|BAIX", "text": "...", "refs": [] }],
  "verificacionsCompromisos": [{ "compromisId": "...", "estat": "PENDENT_VERIFICACIO|EN_CURS|COMPLERT|PARCIAL|INCOMPLERT|DESCARTAT", "sessioId": "...", "t": 300, "font": "...", "cita": "...", "nota": "..." }],
  "limitacions": ["..."]
}`,
  SEGUIMENT: `{
  "versio": 1,
  "verificacions": [{ "compromisId": "...", "estat": "PENDENT_VERIFICACIO|EN_CURS|COMPLERT|PARCIAL|INCOMPLERT|DESCARTAT", "sessioId": "...", "t": 300, "font": "...", "cita": "...", "nota": "evidència breu" }]
}`,
};

export function promptSistema(fase: FaseAnalisi, grupPropi: string | null): string {
  const qui = grupPropi ? `Treballes per al grup parlamentari «${grupPropi}» (el NOSTRE grup) al Parlament de Catalunya.` : "Treballes per a un grup parlamentari del Parlament de Catalunya.";
  const tasca =
    fase === "SESSIO"
      ? "Analitza la sessió del dossier (Ple o comissió): què s'ha debatut i decidit a cada punt i com ha votat cada grup, les intervencions clau (amb cites), el posicionament de cada grup, els atacs i al·lusions al nostre grup, els compromisos i anuncis del Govern (conseller/a, termini), les contradiccions, les oportunitats per al nostre grup (preguntes, mocions, iniciatives a registrar), les alertes i els temes."
      : fase === "MULTI"
        ? "Fes una anàlisi TRANSVERSAL de les sessions del dossier (anàlisis ja acceptades): evolució de les posicions dels grups, aliances (estables, puntuals, emergents, trencades), compromisos del Govern incomplerts, temes recurrents, contradiccions al llarg del temps, oportunitats i alertes per al nostre grup."
        : "Verifica els compromisos pendents del Govern contra el que s'ha dit a les sessions posteriors del dossier. Per a cada compromís amb evidència nova, indica l'estat (EN_CURS, COMPLERT, PARCIAL, INCOMPLERT o DESCARTAT) amb una nota breu i la referència. Si no hi ha evidència, NO l'incloguis.";
  return [qui, tasca, "", "REGLES:", ...REGLES_ANALISI.map((r) => `- ${r}`), "", "FORMAT DE SORTIDA (JSON):", ESQUELET[fase]].join("\n");
}

export function promptUsuariSessio(text: string, part: number, total: number): string {
  return total > 1
    ? `${text}\n\nAquesta és la PART ${part} DE ${total} de la sessió. Analitza NOMÉS el que hi ha en aquesta part (els punts, intervencions i compromisos que hi surten); el resum ha de ser el d'aquesta part. Retorna el JSON.`
    : `${text}\n\nRetorna el JSON de l'anàlisi de la sessió.`;
}

/** Missatge de correcció quan la resposta no és vàlida. */
export function promptCorreccio(errors: string): string {
  return `La resposta anterior no compleix l'esquema:\n${errors}\n\nTorna a enviar l'objecte JSON complet i corregit (només el JSON).`;
}

/** Fusiona les anàlisis parcials d'una sessió llarga en una de sola. */
export function fusionaParcials(parts: AnalisiSessio[]): AnalisiSessio {
  if (parts.length === 1) return parts[0];
  const concat = <K extends keyof AnalisiSessio>(k: K) => parts.flatMap((p) => (p[k] as unknown[]) ?? []) as AnalisiSessio[K];
  // Punts: un mateix punt pot sortir a dues parts → es fusionen per puntId (o títol)
  const punts = new Map<string, AnalisiSessio["punts"][number]>();
  for (const p of parts.flatMap((x) => x.punts)) {
    const k = p.puntId ?? p.titol.toLowerCase();
    const a = punts.get(k);
    if (!a) {
      punts.set(k, { ...p });
      continue;
    }
    punts.set(k, {
      ...a,
      resum: [a.resum, p.resum].filter(Boolean).join(" ") || undefined,
      decisio: p.decisio ?? a.decisio,
      resultat: p.resultat ?? a.resultat,
      vots: { ...a.vots, ...p.vots },
      votsFont: p.votsFont ?? a.votsFont,
      votsTotals: p.votsTotals ?? a.votsTotals,
      posicions: [...a.posicions, ...p.posicions].slice(0, 40),
    });
  }
  const posicionaments = new Map<string, AnalisiSessio["posicionaments"][number]>();
  for (const p of parts.flatMap((x) => x.posicionaments)) {
    const a = posicionaments.get(p.grupCodi);
    posicionaments.set(p.grupCodi, a ? { ...a, resum: `${a.resum} ${p.resum}`.slice(0, 1500), temes: Array.from(new Set([...a.temes, ...p.temes])).slice(0, 10) } : p);
  }
  const titular = parts.find((p) => p.titular)?.titular;
  return {
    versio: 1,
    titular,
    resum: parts.map((p) => p.resum).join("\n\n").slice(0, 8000),
    punts: Array.from(punts.values()).slice(0, 120),
    intervencionsClau: concat("intervencionsClau").slice(0, 150),
    posicionaments: Array.from(posicionaments.values()).slice(0, 30),
    atacs: concat("atacs").slice(0, 80),
    compromisos: concat("compromisos").slice(0, 100),
    contradiccions: concat("contradiccions").slice(0, 60),
    oportunitats: concat("oportunitats").slice(0, 60),
    alertes: concat("alertes").slice(0, 40),
    temes: concat("temes").slice(0, 60),
    momentsClau: concat("momentsClau").slice(0, 40),
    limitacions: Array.from(new Set(concat("limitacions"))).slice(0, 30),
  };
}
