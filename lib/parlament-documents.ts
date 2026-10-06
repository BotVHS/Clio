/**
 * Documents del Parlament d'un espai (BOPC, DSPC, transcripcions): recull els
 * que citen les iniciatives i les sessions sincronitzades, en descarrega el PDF
 * i n'extreu el text per pàgina (ParlamentDocument). NOMÉS servidor.
 *
 * Bon veí: les descàrregues passen pel pool de lib/parlament-siap.ts (concurrent
 * per canal, adaptatiu, reintents) i, si una altra font ja havia descarregat el
 * PDF, es reutilitza la còpia de l'arxiu en brut sense tornar-lo a demanar. Es
 * processen PARLAMENT_CONCURRENCIA_PDF (3) documents alhora. Cada execució
 * incremental en processa com a molt PARLAMENT_DOCS_PER_EXECUCIO (40); en mode
 * BACKFILL (càrrega completa) tots els pendents fins que s'acaba el temps. Els
 * errors es reintenten fins a 3 vegades en execucions posteriors.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { concurrenciaPdf, siapFetch, textResposta } from "./parlament-siap";
import { rawDeUrl, esperaArxiu } from "./parlament-raw";
import { sha256 } from "./parlament-raw-core";
import { extractPdfPageTexts } from "./pdf-extract";
import { actualitzaContingut } from "./parlament-contingut-server";
import { esFitxaTranscripcio, pdfDeFitxaTranscripcio, percentatge } from "./parlament-sessions-historic-core";
import { fusionaRefs, prioritatDocument, referenciesDocuments } from "./parlament-documents-core";
import { afegeixError, registraFallada, resultatBuit, tempsEsgotat, type SalutDades, type ContextSync, type FontSync, type ResultatSync } from "./parlament-sync-tipus";
import { perCadaConcurrent } from "./parlament-pool-core";

const MAX_INTENTS = 3;
const MAX_PAGINES = 600;

function perExecucio(): number {
  const n = parseInt(process.env.PARLAMENT_DOCS_PER_EXECUCIO ?? "", 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 500) : 40;
}

/** Desa (upsert) els documents referenciats per l'espai. Retorna quants n'hi ha de nous. */
export async function registraDocuments(espaiId: string, legislatura: string): Promise<{ nous: number; total: number }> {
  const [iniciatives, sessions] = await Promise.all([
    prisma.parlamentIniciativa.findMany({
      where: { espaiId, legislatura },
      select: { id: true, numTram: true, publicacions: true, tramits: { select: { id: true, publicacio: true, documentUrl: true, data: true } } },
    }),
    prisma.parlamentSessio.findMany({
      where: { espaiId, legislatura },
      select: { id: true, organNom: true, numSessio: true, data: true, dspc: true, transcripcions: true, punts: { select: { id: true, numTrams: true, refs: true } } },
    }),
  ]);
  const docs = referenciesDocuments(iniciatives, sessions);
  const existents = await prisma.parlamentDocument.findMany({ where: { espaiId }, select: { id: true, url: true, refs: true } });
  const perUrl = new Map(existents.map((e) => [e.url, e]));
  let nous = 0;
  const noves: Prisma.ParlamentDocumentCreateManyInput[] = [];
  for (const d of docs) {
    const e = perUrl.get(d.url);
    if (!e) {
      noves.push({
        espaiId, legislatura, url: d.url, tipus: d.tipus, serie: d.serie, numero: d.numero, titol: d.titol?.slice(0, 500) ?? null,
        data: d.data ? new Date(`${d.data.slice(0, 10)}T00:00:00Z`) : null, idDocument: d.idDocument,
        refs: d.refs as unknown as Prisma.InputJsonValue,
      });
      continue;
    }
    const refs = fusionaRefs(e.refs, d.refs);
    if (refs.length !== (Array.isArray(e.refs) ? e.refs.length : 0)) {
      await prisma.parlamentDocument.update({ where: { id: e.id }, data: { refs: refs as unknown as Prisma.InputJsonValue } });
    }
  }
  for (let i = 0; i < noves.length; i += 500) {
    const c = await prisma.parlamentDocument.createMany({ data: noves.slice(i, i + 500), skipDuplicates: true });
    nous += c.count;
  }
  return { nous, total: docs.length };
}

/** Bytes del document: de l'arxiu en brut si ja hi és; si no, es descarrega (i s'arxiva). */
async function bytesDocument(url: string, signal?: AbortSignal): Promise<{ buf: Buffer; contentType: string | null; deArxiu: boolean }> {
  const arxivat = await rawDeUrl(url).catch(() => null);
  if (arxivat) return { buf: arxivat.cos, contentType: arxivat.contentType, deArxiu: true };
  // Fitxa HTML d'una transcripció de comissió: el PDF és l'enllaç de la fitxa
  if (esFitxaTranscripcio(url)) {
    const fitxa = await siapFetch(url, { signal, headers: { Accept: "text/html" } });
    const pdf = pdfDeFitxaTranscripcio(await textResposta(fitxa, "iso-8859-1"));
    if (!pdf) throw new Error("la fitxa de la transcripció no enllaça cap PDF");
    return bytesDocument(pdf, signal);
  }
  const res = await siapFetch(url, { signal, headers: { Accept: "application/pdf,*/*" }, timeout: 120_000 });
  const len = parseInt(res.headers.get("content-length") ?? "0", 10);
  if (len > 80 * 1024 * 1024) {
    await res.body?.cancel().catch(() => null);
    throw new Error(`Document massa gran (${len} bytes)`);
  }
  return { buf: Buffer.from(await res.arrayBuffer()), contentType: res.headers.get("content-type"), deArxiu: false };
}

/** Descarrega i extreu el text d'un document. */
export async function processaDocument(id: string, signal?: AbortSignal): Promise<"OK" | "SENSE_TEXT" | "ERROR"> {
  const doc = await prisma.parlamentDocument.findUniqueOrThrow({ where: { id }, select: { id: true, url: true, intents: true } });
  try {
    const { buf, contentType } = await bytesDocument(doc.url, signal);
    const esPdf = buf.subarray(0, 5).toString("latin1") === "%PDF-" || /pdf/i.test(contentType ?? "");
    let pagines: string[] = [];
    if (esPdf) {
      pagines = await extractPdfPageTexts(buf, { timeoutMs: 120_000, maxPages: MAX_PAGINES });
    } else if (/html|text/i.test(contentType ?? "")) {
      pagines = [buf.toString("utf8").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()];
    }
    const caracters = pagines.reduce((n, p) => n + p.length, 0);
    const estat = caracters > 20 ? "OK" : "SENSE_TEXT";
    await esperaArxiu();
    const raw = await prisma.parlamentFontRaw.findFirst({ where: { sha256: sha256(buf) }, orderBy: { fetchedAt: "desc" }, select: { id: true } });
    await prisma.parlamentDocument.update({
      where: { id },
      data: {
        estat, error: null, intents: { increment: 1 }, extretAt: new Date(),
        sha256: sha256(buf), mida: buf.length, pagines: pagines.length, caracters,
        textPagines: pagines as unknown as Prisma.InputJsonValue,
        rawId: raw?.id ?? null,
      },
    });
    return estat;
  } catch (e) {
    if (signal?.aborted) throw e;
    await prisma.parlamentDocument.update({
      where: { id },
      data: { estat: "ERROR", error: (e instanceof Error ? e.message : String(e)).slice(0, 500), intents: { increment: 1 } },
    });
    return "ERROR";
  }
}

export const FONT_DOCUMENTS: FontSync = {
  clau: "documents",
  titol: "Documents (BOPC, DSPC, transcripcions)",
  descripcio: "Descarrega els documents citats per les iniciatives i les sessions i n'extreu el text per pàgina (per a la cerca, el cos de les iniciatives i les transcripcions).",
  cadencia: "DIARIA",
  tempsMaxim: 60 * 60_000,
  salut: (espaiId) => salutDocuments(espaiId),
  async executa(ctx: ContextSync): Promise<ResultatSync> {
    const r = resultatBuit();
    const reg = await registraDocuments(ctx.espaiId, ctx.legislatura);
    r.creats += reg.nous;
    ctx.log(`Documents referenciats: ${reg.total} (${reg.nous} nous)`);
    const pendents = await prisma.parlamentDocument.findMany({
      where: { espaiId: ctx.espaiId, OR: [{ estat: "PENDENT" }, { estat: "ERROR", intents: { lt: MAX_INTENTS } }] },
      select: { id: true, tipus: true, data: true, url: true },
      orderBy: [{ data: "desc" }],
      take: 2000,
    });
    pendents.sort((a, b) => prioritatDocument(a.tipus) - prioritatDocument(b.tipus) || (b.data?.getTime() ?? 0) - (a.data?.getTime() ?? 0));
    const lot = ctx.mode === "BACKFILL" || ctx.mode === "HISTORIC" ? pendents : pendents.slice(0, perExecucio());
    const comptes = { OK: 0, SENSE_TEXT: 0, ERROR: 0 };
    const fets = await perCadaConcurrent(lot, concurrenciaPdf(), async (d) => {
      if (ctx.signal?.aborted) throw ctx.signal.reason instanceof Error ? ctx.signal.reason : new Error("Cancel·lada");
      const estat = await processaDocument(d.id, ctx.signal);
      comptes[estat]++;
      if (estat === "ERROR") {
        const e = await prisma.parlamentDocument.findUnique({ where: { id: d.id }, select: { error: true } });
        registraFallada(r, `Document ${d.tipus} ${d.url.slice(-60)}`, e?.error ?? "error desconegut", d.tipus);
      }
      else r.actualitzats++;
    }, () => tempsEsgotat(ctx));
    const processats = comptes.OK + comptes.SENSE_TEXT + comptes.ERROR;
    ctx.log(`Processats ${processats} de ${fets} començats: ${comptes.OK} amb text, ${comptes.SENSE_TEXT} sense text, ${comptes.ERROR} errors; pendents ${Math.max(0, pendents.length - processats)}`);
    // Contingut de les iniciatives (extracte i cos) a partir dels BOPC extrets
    let contingut = { revisades: 0, ambExtracte: 0 };
    try {
      contingut = await actualitzaContingut(ctx.espaiId);
      if (contingut.revisades) ctx.log(`Contingut d'iniciatives: ${contingut.revisades} revisades, ${contingut.ambExtracte} amb extracte`);
    } catch (e) {
      afegeixError(r, `Contingut d'iniciatives: ${e instanceof Error ? e.message : String(e)}`);
    }
    r.pendents = Math.max(0, pendents.length - processats);
    r.detalls = { referenciats: reg.total, processats, ...comptes, pendents: r.pendents, contingut };
    return r;
  },
};

async function salutDocuments(espaiId: string): Promise<SalutDades> {
  const [resum, pendents, esgotats] = await Promise.all([
    resumDocuments(espaiId),
    prisma.parlamentDocument.count({ where: { espaiId, OR: [{ estat: "PENDENT" }, { estat: "ERROR", intents: { lt: MAX_INTENTS } }] } }),
    prisma.parlamentDocument.count({ where: { espaiId, estat: "ERROR", intents: { gte: MAX_INTENTS } } }),
  ]);
  const ok = resum.perEstat.OK ?? 0;
  const tipus = await prisma.parlamentDocument.groupBy({ by: ["tipus", "estat"], where: { espaiId }, _count: { _all: true } });
  const cob = (t: string, etiqueta: string) => {
    const tot = tipus.filter((x) => x.tipus === t).reduce((n, x) => n + x._count._all, 0);
    const n = tipus.filter((x) => x.tipus === t && x.estat === "OK").reduce((m, x) => m + x._count._all, 0);
    return { clau: `text${t}`, etiqueta, n, total: tot, percent: percentatge(n, tot) };
  };
  return {
    historic: false,
    historicComplet: pendents === 0,
    pendents,
    cursors: [],
    cobertura: [
      { clau: "ambText", etiqueta: "Documents amb text extret", n: ok, total: resum.total, percent: percentatge(ok, resum.total) },
      cob("DSPC", "DSPC amb text"),
      cob("TRANSCRIPCIO", "Transcripcions amb text"),
      cob("BOPC", "BOPC amb text"),
    ],
    avisos: esgotats ? [`${esgotats} documents no s'han pogut llegir després de ${MAX_INTENTS} intents`] : [],
  };
}

export interface ResumDocuments {
  total: number;
  perEstat: Record<string, number>;
  perTipus: Record<string, number>;
}

export async function resumDocuments(espaiId: string): Promise<ResumDocuments> {
  const [e, t] = await Promise.all([
    prisma.parlamentDocument.groupBy({ by: ["estat"], where: { espaiId }, _count: { _all: true } }),
    prisma.parlamentDocument.groupBy({ by: ["tipus"], where: { espaiId }, _count: { _all: true } }),
  ]);
  return {
    total: e.reduce((n, x) => n + x._count._all, 0),
    perEstat: Object.fromEntries(e.map((x) => [x.estat, x._count._all])),
    perTipus: Object.fromEntries(t.map((x) => [x.tipus, x._count._all])),
  };
}
