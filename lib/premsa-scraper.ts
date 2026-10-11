/**
 * Servei de scraping de premsa: llegeix feeds RSS dels periòdics actius,
 * desa les notícies noves a la BD i genera embeddings via Ollama.
 *
 * Variables d'entorn usades:
 *  - OLLAMA_HOST / OLLAMA_EMBED_MODEL (via lib/embeddings.ts)
 */

import RSSParser from "rss-parser";
import { prisma } from "./prisma";
import { generateEmbedding, getEmbeddingProvider } from "./embeddings";
import { logger } from "./logger";
import type { Periodic } from "@prisma/client";

const PARSER_OPTS: NonNullable<ConstructorParameters<typeof RSSParser>[0]> = {
  timeout: 15_000,
  headers: {
    "User-Agent":
      "Mozilla/5.0 (compatible; ClioBot/1.0; +https://clio.cat/premsa)",
    Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
  },
  customFields: {
    item: [
      ["media:content", "mediaContent", { keepArray: false }],
      ["enclosure", "enclosure", { keepArray: false }],
      ["media:thumbnail", "mediaThumbnail", { keepArray: false }],
    ],
  },
};
const parser = new RSSParser(PARSER_OPTS);

/**
 * Sanititza XML per tolerar feeds mal formats:
 * - Escapa `&` que no formen entitats vàlides (causa "Invalid character in entity name")
 * - Elimina atributs sense valor com `<tag attr>` → `<tag attr="">`
 */
function sanitizeXML(xml: string): string {
  return xml
    // Escapa & que no siguin part d'una entitat XML/HTML vàlida
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/g, "&amp;")
    // Atributs sense valor: <tag foo bar> → <tag foo="" bar="">
    .replace(/(<\w[^>]*)\s+(\w[\w-]*)(?=[\s/>])/g, (m, pre, attr) =>
      /=/.test(m.slice(pre.length)) ? m : `${pre} ${attr}=""`
    );
}

const MAX_CONTENT_CHARS = 20_000;
const MAX_EMBED_CHARS = 4_000;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractImageUrl(item: any): string | null {
  // 1. media:content
  const mc = item.mediaContent as { $?: { url?: string } } | undefined;
  if (mc?.$?.url) return mc.$.url;

  // 2. enclosure
  const enc = item.enclosure as { url?: string; type?: string } | undefined;
  if (enc?.url && enc.type?.startsWith("image/")) return enc.url;

  // 3. media:thumbnail
  const mt = item.mediaThumbnail as { $?: { url?: string } } | undefined;
  if (mt?.$?.url) return mt.$.url;

  // 4. First <img> in content/description
  const html = (item.content || item.contentSnippet || item.summary || "") as string;
  const imgMatch = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch) return imgMatch[1];

  return null;
}

function buildEmbeddingText(titol: string, resum: string | null, contingut: string | null): string {
  const parts: string[] = [`Títol: ${titol}`];
  if (resum) parts.push(`Resum: ${resum}`);
  if (contingut) parts.push(`Contingut: ${contingut}`);
  return parts.join("\n").slice(0, MAX_EMBED_CHARS);
}

// ─── Scraping d'un periòdic ───────────────────────────────────────────────────

export interface ScrapingResult {
  periodicId: string;
  periodicNom: string;
  inserted: number;
  skipped: number;
  error: string | null;
}

export async function scrapePeriodicRSS(periodic: Periodic): Promise<ScrapingResult> {
  const result: ScrapingResult = {
    periodicId: periodic.id,
    periodicNom: periodic.nom,
    inserted: 0,
    skipped: 0,
    error: null,
  };

  if (!periodic.rssUrl) {
    result.error = "Sense URL RSS configurada";
    await prisma.periodic.update({
      where: { id: periodic.id },
      data: {
        status: "ERROR",
        lastCheckAt: new Date(),
        errorMsg: result.error,
      },
    });
    return result;
  }

  try {
    // Primer intent: parseURL estàndard
    let feed: Awaited<ReturnType<typeof parser.parseURL>>;
    try {
      feed = await parser.parseURL(periodic.rssUrl);
    } catch (parseErr) {
      const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
      // Fallback: fetch raw + sanitize XML i reparse com a string
      if (
        msg.includes("Invalid character") ||
        msg.includes("Attribute without value") ||
        msg.includes("Unexpected close tag")
      ) {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 15_000);
        const raw = await fetch(periodic.rssUrl, {
          headers: (PARSER_OPTS.headers ?? {}) as HeadersInit,
          signal: ctrl.signal,
        })
          .then((r) => r.text())
          .finally(() => clearTimeout(tid));
        const sanitized = sanitizeXML(raw);
        const sanitizedParser = new RSSParser(PARSER_OPTS);
        feed = await sanitizedParser.parseString(sanitized);
      } else {
        throw parseErr;
      }
    }

    const { model: embedModel } = getEmbeddingProvider();

    for (const item of feed.items.slice(0, 50)) {
      if (!item.link || !item.title) continue;

      const url = item.link.split("?")[0].split("#")[0]; // normalitza URL

      // Deduplicació per URL
      const exists = await prisma.noticia.findUnique({
        where: { url },
        select: { id: true },
      });
      if (exists) {
        result.skipped++;
        continue;
      }

      const titol = item.title.trim();
      const resum = item.contentSnippet
        ? stripHtml(item.contentSnippet).slice(0, 500)
        : item.summary
        ? stripHtml(item.summary).slice(0, 500)
        : null;
      const contingut = item.content
        ? stripHtml(item.content).slice(0, MAX_CONTENT_CHARS)
        : null;
      const publicatAt = item.pubDate
        ? new Date(item.pubDate)
        : item.isoDate
        ? new Date(item.isoDate)
        : new Date();
      const imatgeUrl = extractImageUrl(item as unknown as RSSParser.Item & Record<string, unknown>);
      const autor = item.creator || ((item as unknown as Record<string, unknown>)["dc:creator"] as string | undefined) || null;

      // Embedding
      let embedding: number[] | null = null;
      try {
        embedding = await generateEmbedding(buildEmbeddingText(titol, resum, contingut));
      } catch (embErr) {
        logger.warn(
          { periodicId: periodic.id, url, err: embErr },
          "[premsa-scraper] Error generant embedding"
        );
      }

      await prisma.noticia.create({
        data: {
          periodicId: periodic.id,
          titol,
          resum,
          contingut,
          url,
          autor: typeof autor === "string" ? autor : null,
          publicatAt,
          imatgeUrl,
          embedding: embedding ? (embedding as unknown as import("@prisma/client").Prisma.InputJsonValue) : undefined,
          embeddingModel: embedding ? embedModel : null,
          processatIA: "PENDENT",
        },
      });

      result.inserted++;
    }

    await prisma.periodic.update({
      where: { id: periodic.id },
      data: {
        status: "OK",
        lastCheckAt: new Date(),
        lastOkAt: new Date(),
        errorMsg: null,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    result.error = msg.slice(0, 500);
    logger.warn({ periodicId: periodic.id, rssUrl: periodic.rssUrl, err }, "[premsa-scraper] Error");

    await prisma.periodic.update({
      where: { id: periodic.id },
      data: {
        status: "ERROR",
        lastCheckAt: new Date(),
        errorMsg: result.error,
      },
    });
  }

  return result;
}

// ─── Job principal: tots els periòdics actius amb RSS ────────────────────────

export async function runPremsaScraping(): Promise<ScrapingResult[]> {
  const periodics = await prisma.periodic.findMany({
    where: { actiu: true, rssUrl: { not: null } },
    orderBy: { nom: "asc" },
  });

  if (!periodics.length) {
    logger.info("[premsa-scraper] Cap periòdic actiu amb RSS configurat");
    return [];
  }

  logger.info(
    { total: periodics.length },
    "[premsa-scraper] Iniciant scraping periòdics"
  );

  // Scraping en paral·lel (màx. 5 concurrent per no saturar)
  const results: ScrapingResult[] = [];
  const chunkSize = 5;
  for (let i = 0; i < periodics.length; i += chunkSize) {
    const chunk = periodics.slice(i, i + chunkSize);
    const chunkResults = await Promise.all(chunk.map((p) => scrapePeriodicRSS(p)));
    results.push(...chunkResults);
  }

  const totalInserted = results.reduce((a, r) => a + r.inserted, 0);
  const totalErrors = results.filter((r) => r.error).length;
  logger.info(
    { totalInserted, totalErrors, total: periodics.length },
    "[premsa-scraper] Scraping completat"
  );

  return results;
}
