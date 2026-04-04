import { MeiliSearch } from "meilisearch";
import type { Intervencio, Comissio } from "@prisma/client";

const client = new MeiliSearch({
  host: process.env.MEILISEARCH_HOST || "http://localhost:7700",
  apiKey: process.env.MEILISEARCH_API_KEY,
});

const INTERVENCIONS_INDEX = "intervencions";

export function getIndex() {
  return client.index(INTERVENCIONS_INDEX);
}

export async function configureIndex() {
  const index = client.index(INTERVENCIONS_INDEX);

  await index.updateSettings({
    searchableAttributes: [
      "politic",
      "textComplet",
      "resum",
      "temesPrincipals",
      "tags",
    ],
    filterableAttributes: [
      "comissio",
      "tipusIntervencio",
      "tipusSessio",
      "valoracio",
    ],
    sortableAttributes: ["data", "valoracio"],
    rankingRules: [
      "words",
      "typo",
      "proximity",
      "attribute",
      "sort",
      "exactness",
    ],
    typoTolerance: {
      enabled: true,
      minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
    },
  });

  return index;
}

interface IntervencioWithComissio extends Intervencio {
  comissio: Comissio | null;
}

/** Removes PDF line-break hyphens so words like "le-\nhendakari" → "lehendakari". */
function dehyphenate(text: string): string {
  return text.replace(/(\w)-\s*[\r\n]+\s*(\w)/g, "$1$2");
}

export function toSearchDocument(intervencio: IntervencioWithComissio) {
  return {
    id: intervencio.id,
    politic: intervencio.politic,
    textComplet: dehyphenate(intervencio.textComplet || ""),
    resum: intervencio.resum || "",
    temesPrincipals: intervencio.temesPrincipals,
    tags: intervencio.tags,
    comissio: intervencio.comissio?.nom ?? "",
    tipusIntervencio: intervencio.tipusIntervencio,
    tipusSessio: intervencio.tipusSessio || null,
    valoracio: intervencio.valoracio || 0,
    data: Math.floor(intervencio.data.getTime() / 1000),
  };
}

export async function indexIntervencio(intervencio: IntervencioWithComissio) {
  const index = getIndex();
  await index.addDocuments([toSearchDocument(intervencio)]);
}

export async function removeIntervencio(id: string) {
  const index = getIndex();
  await index.deleteDocument(id);
}

export async function searchIntervencions(
  query: string,
  options?: {
    filter?: string[];
    sort?: string[];
    limit?: number;
    offset?: number;
  }
) {
  // Auto-create index if missing
  try {
    await client.getIndex(INTERVENCIONS_INDEX);
  } catch {
    await configureIndex();
  }
  const index = getIndex();
  return index.search(query, {
    filter: options?.filter,
    sort: options?.sort,
    limit: options?.limit || 20,
    offset: options?.offset || 0,
    attributesToRetrieve: [
      "id", "politic", "resum", "temesPrincipals", "tags",
      "comissio", "tipusIntervencio", "tipusSessio",
      "valoracio", "data",
    ],
    attributesToHighlight: ["politic", "resum", "temesPrincipals", "tags"],
  });
}

export { client as meilisearchClient };
