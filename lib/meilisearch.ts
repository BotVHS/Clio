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
      "grup",
      "tramit",
      "textComplet",
      "textPregunta",
      "textResposta",
      "textExposicio",
      "resum",
      "temesPrincipals",
      "tags",
      "compareixent",
      "entitat",
    ],
    filterableAttributes: [
      "comissio",
      "tipusIntervencio",
      "tipusSessio",
      "votacio",
      "tonalitat",
      "valoracio",
      "grup",
    ],
    sortableAttributes: ["data", "valoracio", "ordre"],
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
  comissio: Comissio;
}

export function toSearchDocument(intervencio: IntervencioWithComissio) {
  return {
    id: intervencio.id,
    politic: intervencio.politic,
    grup: intervencio.grup || "",
    tramit: intervencio.tramit || "",
    textComplet: intervencio.textComplet || "",
    textPregunta: intervencio.textPregunta || "",
    textResposta: intervencio.textResposta || "",
    textExposicio: intervencio.textExposicio || "",
    resum: intervencio.resum || "",
    temesPrincipals: intervencio.temesPrincipals,
    tags: intervencio.tags,
    compareixent: intervencio.compareixent || "",
    entitat: intervencio.entitat || "",
    comissio: intervencio.comissio.nom,
    tipusIntervencio: intervencio.tipusIntervencio,
    tipusSessio: intervencio.tipusSessio || null,
    votacio: intervencio.votacio || "",
    tonalitat: intervencio.tonalitat || null,
    valoracio: intervencio.valoracio || 0,
    data: Math.floor(intervencio.data.getTime() / 1000),
    ordre: intervencio.ordre || 0,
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
  const index = getIndex();
  return index.search(query, {
    filter: options?.filter,
    sort: options?.sort,
    limit: options?.limit || 20,
    offset: options?.offset || 0,
    attributesToHighlight: ["politic", "resum", "textComplet", "temesPrincipals", "tags"],
  });
}

export { client as meilisearchClient };
