/**
 * Agrupació de propostes de resolució.
 *
 * Un document pot contenir diverses "subpropostes". A partir d'ara cada
 * subproposta és una PropostaResolucio pròpia (una fila, visible al llistat)
 * i totes les que provenen del mateix document comparteixen un `grupId`.
 *
 * Aquest mòdul conté els tipus i els helpers per passar de l'estructura d'un
 * document (amb `subpropostes[]`) a l'estructura per-proposta que es desa a
 * cada fila, i per reconstruir el text (`contingut`) de cada proposta.
 */

export interface SubProposta {
  numero: string | null;
  titol: string;
  exposicioMotius: string[];
  acords: { numero: string; text: string }[];
  destinatari: string | null;
}

/** Estructura d'un document sencer, tal com la retorna la IA. */
export interface DocEstructura {
  referencia: string | null;
  presentador: string | null;
  carrec: string | null;
  comissio: string | null;
  articles: string | null;
  tipusDocument: string;
  tramRelacionat: string | null;
  titolPrincipal: string;
  subpropostes: SubProposta[];
  data: string | null;
  signatari: string | null;
  resum: string;
  temesPrincipals: string[];
  tags: string[];
}

/** Estructura desada a cada fila PropostaResolucio (una sola proposta). */
export interface PropostaEstructura {
  referencia: string | null;
  presentador: string | null;
  carrec: string | null;
  comissio: string | null;
  articles: string | null;
  tipusDocument: string;
  tramRelacionat: string | null;
  /** Títol del document/grup */
  titolPrincipal: string;
  /** Títol d'aquesta proposta concreta */
  titol: string;
  /** Número intern de la subproposta dins del document (si n'hi ha) */
  numeroSub: string | null;
  exposicioMotius: string[];
  acords: { numero: string; text: string }[];
  destinatari: string | null;
  data: string | null;
  signatari: string | null;
  resum: string;
  temesPrincipals: string[];
  tags: string[];
  /** Posició dins del grup (1-based) i total de propostes del grup */
  ordre: number;
  total: number;
}

/** Títol de display per a una proposta d'un document. */
export function propostaTitol(doc: DocEstructura, sub: SubProposta, ordre: number, total: number): string {
  const t = sub.titol?.trim();
  if (t) return t;
  if (total > 1) return `${doc.titolPrincipal} (${ordre}/${total})`;
  return doc.titolPrincipal || "Proposta de resolució";
}

/** Construeix l'estructura per-proposta a partir del document i l'índex de subproposta. */
export function buildPropostaEstructura(doc: DocEstructura, index: number): PropostaEstructura {
  const total = doc.subpropostes.length || 1;
  const ordre = index + 1;
  const sub = doc.subpropostes[index] ?? {
    numero: null,
    titol: doc.titolPrincipal,
    exposicioMotius: [],
    acords: [],
    destinatari: null,
  };
  return {
    referencia: doc.referencia ?? null,
    presentador: doc.presentador ?? null,
    carrec: doc.carrec ?? null,
    comissio: doc.comissio ?? null,
    articles: doc.articles ?? null,
    tipusDocument: doc.tipusDocument ?? "individual",
    tramRelacionat: doc.tramRelacionat ?? null,
    titolPrincipal: doc.titolPrincipal ?? "",
    titol: propostaTitol(doc, sub, ordre, total),
    numeroSub: sub.numero ?? null,
    exposicioMotius: Array.isArray(sub.exposicioMotius) ? sub.exposicioMotius : [],
    acords: Array.isArray(sub.acords) ? sub.acords : [],
    destinatari: sub.destinatari ?? null,
    data: doc.data ?? null,
    signatari: doc.signatari ?? null,
    resum: doc.resum ?? "",
    temesPrincipals: Array.isArray(doc.temesPrincipals) ? doc.temesPrincipals.slice(0, 6) : [],
    tags: Array.isArray(doc.tags) ? doc.tags.slice(0, 8) : [],
    ordre,
    total,
  };
}

/** Reconstrueix el text COMPLET d'un document (totes les subpropostes). */
export function buildContingutDoc(doc: DocEstructura): string {
  const parts: string[] = [];
  if (doc.referencia) parts.push(`Ref.: ${doc.referencia}`);
  parts.push("A LA MESA DEL PARLAMENT");
  if (doc.presentador) {
    const carrec = doc.carrec ? `, ${doc.carrec}` : "";
    const articles = doc.articles ? `d'acord amb els articles ${doc.articles} del Reglament del Parlament` : "";
    parts.push(`${doc.presentador}${carrec}, ${articles}, presenta la següent proposta de resolució.`);
  }
  if (doc.tramRelacionat) parts.push(`Tram relacionat: ${doc.tramRelacionat}`);
  parts.push("");

  for (const sp of doc.subpropostes) {
    if (sp.numero) parts.push(`PROPOSTA DE RESOLUCIÓ ${sp.numero}`);
    if (sp.titol) parts.push(sp.titol);
    parts.push("");
    if (sp.exposicioMotius?.length) {
      parts.push("Exposició de motius");
      parts.push("");
      sp.exposicioMotius.forEach((para) => { parts.push(para); parts.push(""); });
    }
    if (sp.acords?.length) {
      const dest = sp.destinatari || "El Parlament de Catalunya insta el Govern a";
      parts.push(`${dest}:`);
      parts.push("");
      sp.acords.forEach((a) => { parts.push(`${a.numero}. ${a.text}`); parts.push(""); });
    }
    parts.push("");
  }
  if (doc.data && doc.signatari) {
    parts.push(`Palau del Parlament, ${doc.data}`);
    parts.push(doc.signatari);
    if (doc.carrec) parts.push(doc.carrec);
  }
  return parts.join("\n");
}

/** Reconstrueix el text d'una sola proposta (per a cerca full-text i embeddings). */
export function buildContingutProposta(e: PropostaEstructura): string {
  const parts: string[] = [];
  if (e.referencia) parts.push(`Ref.: ${e.referencia}`);
  parts.push("A LA MESA DEL PARLAMENT");
  if (e.presentador) {
    const carrec = e.carrec ? `, ${e.carrec}` : "";
    const articles = e.articles ? `d'acord amb els articles ${e.articles} del Reglament del Parlament` : "";
    parts.push(`${e.presentador}${carrec}, ${articles}, presenta la següent proposta de resolució.`);
  }
  if (e.tramRelacionat) parts.push(`Tram relacionat: ${e.tramRelacionat}`);
  parts.push("");

  if (e.numeroSub) parts.push(`PROPOSTA DE RESOLUCIÓ ${e.numeroSub}`);
  if (e.titol) parts.push(e.titol);
  parts.push("");
  if (e.exposicioMotius.length) {
    parts.push("Exposició de motius");
    parts.push("");
    e.exposicioMotius.forEach((para) => { parts.push(para); parts.push(""); });
  }
  if (e.acords.length) {
    const dest = e.destinatari || "El Parlament de Catalunya insta el Govern a";
    parts.push(`${dest}:`);
    parts.push("");
    e.acords.forEach((a) => { parts.push(`${a.numero}. ${a.text}`); parts.push(""); });
  }

  if (e.data && e.signatari) {
    parts.push("");
    parts.push(`Palau del Parlament, ${e.data}`);
    parts.push(e.signatari);
    if (e.carrec) parts.push(e.carrec);
  }
  return parts.join("\n");
}
