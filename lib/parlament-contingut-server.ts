/**
 * Contingut de les iniciatives (què es pregunta / proposa, resposta del Govern)
 * a partir del text dels BOPC ja extret (ParlamentDocument.textPagines). NOMÉS servidor.
 *
 *  - textosIniciativa(): els textos (pàgina citada + la següent) de cada
 *    publicació BOPC dels tràmits, amb el tipus segons la descripció del tràmit.
 *  - actualitzaContingut(): calcula i DESA l'extracte d'una línia, el cos i si
 *    té resposta (ParlamentIniciativa.extracte/cos/teResposta) perquè llistes,
 *    sessions i el visor no hagin d'analitzar PDF a cada petició. La crida la
 *    font «documents» després d'extreure text nou.
 *
 * L'anàlisi pura és a lib/parlament-contingut-core.ts (compartida amb la UI).
 */

import { prisma } from "./prisma";
import { normalitzaUrlDocument, paginaDe } from "./parlament-documents-core";
import { contingutDeTextos, esTramitResposta, textDePagines, tipusTextDeTramit, type TipusTextIniciativa } from "./parlament-contingut-core";

export interface TextIniciativaDTO {
  tipus: TipusTextIniciativa;
  text: string;
  publicacio: string;
  url: string;
  pagina: number;
  data: string;
}

type IniMin = {
  id: string;
  numTram: string;
  tipologia: string;
  titol: string;
  tramits: Array<{ descripcio: string; publicacio: string | null; documentUrl: string | null; data: Date | null }>;
};

const MAX_TEXTOS = 6;

/** Textos del BOPC d'una iniciativa (de les publicacions dels tràmits amb document ja extret). */
export async function textosIniciativa(espaiId: string, ini: IniMin): Promise<TextIniciativaDTO[]> {
  const cites = ini.tramits
    .filter((t) => t.documentUrl && /^BOPC/i.test(t.publicacio ?? ""))
    .map((t) => ({ t, url: normalitzaUrlDocument(t.documentUrl), pagina: paginaDe(t.documentUrl, t.publicacio) }))
    .filter((c): c is typeof c & { url: string; pagina: number } => !!c.url && !!c.pagina);
  if (!cites.length) return [];
  const docs = await prisma.parlamentDocument.findMany({
    where: { espaiId, url: { in: Array.from(new Set(cites.map((c) => c.url))) }, estat: "OK" },
    select: { url: true, textPagines: true, data: true },
  });
  const perUrl = new Map(docs.map((d) => [d.url, d]));
  const out: TextIniciativaDTO[] = [];
  const vistos = new Set<string>();
  for (const c of cites) {
    const d = perUrl.get(c.url);
    const text = d ? textDePagines(d.textPagines, c.pagina) : null;
    const k = `${c.url}#${c.pagina}`;
    if (!text || vistos.has(k)) continue;
    vistos.add(k);
    out.push({
      tipus: tipusTextDeTramit(c.t.descripcio),
      text,
      publicacio: (c.t.publicacio ?? "BOPC").replace(/\s+/g, " ").trim(),
      url: c.url,
      pagina: c.pagina,
      data: (c.t.data ?? d?.data)?.toISOString() ?? "",
    });
    if (out.length >= MAX_TEXTOS) break;
  }
  return out;
}

/**
 * Recalcula i desa el contingut (extracte, cos, teResposta) de les iniciatives
 * indicades o, sense ids, de les que no en tenen o tenen documents extrets
 * després del darrer càlcul. Retorna quantes n'ha actualitzat.
 */
export async function actualitzaContingut(espaiId: string, opts: { ids?: string[]; limit?: number } = {}): Promise<{ revisades: number; ambExtracte: number }> {
  const limit = Math.min(opts.limit ?? 3000, 10_000);
  let ids = opts.ids;
  if (!ids) {
    // Iniciatives citades per documents BOPC extrets després del darrer càlcul
    const docs = await prisma.parlamentDocument.findMany({
      where: { espaiId, tipus: "BOPC", estat: "OK" },
      select: { refs: true, extretAt: true },
    });
    // Data d'extracció més recent per iniciativa (directa o via tràmit)
    const perTramit = new Map<string, number>();
    const perIni = new Map<string, number>();
    const max = (m: Map<string, number>, k: string, t: number) => m.set(k, Math.max(m.get(k) ?? 0, t));
    for (const d of docs) {
      const t = d.extretAt?.getTime() ?? 0;
      for (const r of Array.isArray(d.refs) ? (d.refs as Array<{ tipus?: string; id?: string }>) : []) {
        if (r.tipus === "tramit" && r.id) max(perTramit, r.id, t);
        if (r.tipus === "iniciativa" && r.id) max(perIni, r.id, t);
      }
    }
    const tIds = Array.from(perTramit.keys());
    for (let i = 0; i < tIds.length; i += 5000) {
      const ts = await prisma.parlamentTramit.findMany({ where: { id: { in: tIds.slice(i, i + 5000) } }, select: { id: true, iniciativaId: true } });
      for (const t of ts) max(perIni, t.iniciativaId, perTramit.get(t.id) ?? 0);
    }
    const candidates = await prisma.parlamentIniciativa.findMany({
      where: { espaiId, id: { in: Array.from(perIni.keys()) } },
      select: { id: true, contingutAt: true },
    });
    const pendents = candidates.filter((c) => !c.contingutAt || c.contingutAt.getTime() < (perIni.get(c.id) ?? 0)).slice(0, limit);
    ids = pendents.map((p) => p.id);
  }
  let ambExtracte = 0;
  const ara = new Date();
  for (let i = 0; i < ids.length; i += 200) {
    const lot = await prisma.parlamentIniciativa.findMany({
      where: { espaiId, id: { in: ids.slice(i, i + 200) } },
      select: {
        id: true, numTram: true, tipologia: true, titol: true, extracte: true, cos: true, teResposta: true,
        tramits: { orderBy: { ordre: "asc" }, select: { descripcio: true, publicacio: true, documentUrl: true, data: true } },
      },
    });
    for (const ini of lot) {
      const textos = await textosIniciativa(espaiId, ini);
      const c = contingutDeTextos({ numTram: ini.numTram, tipologia: ini.tipologia, titol: ini.titol, textos });
      const teResposta = ini.tramits.some((t) => esTramitResposta(t.descripcio));
      if (c) ambExtracte++;
      await prisma.parlamentIniciativa.update({
        where: { id: ini.id },
        data: { extracte: c?.extracte ?? ini.extracte, cos: c?.cos ?? ini.cos, teResposta, contingutAt: ara },
      });
    }
  }
  return { revisades: ids.length, ambExtracte };
}

/** Extractes desats per número de tramitació (sessions i visor). */
export async function extractesPerTram(espaiId: string, numTrams: string[]): Promise<Map<string, { extracte: string | null; cos: string | null }>> {
  const uniq = Array.from(new Set(numTrams.filter(Boolean)));
  if (!uniq.length) return new Map();
  const rows = await prisma.parlamentIniciativa.findMany({
    where: { espaiId, numTram: { in: uniq }, OR: [{ extracte: { not: null } }, { cos: { not: null } }] },
    select: { numTram: true, extracte: true, cos: true },
  });
  return new Map(rows.map((r) => [r.numTram, { extracte: r.extracte, cos: r.cos }]));
}
