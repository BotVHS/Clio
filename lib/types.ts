import type {
  Intervencio,
  Comissio,
  User,
  TipusIntervencio,
  TipusSessio,
} from "@prisma/client";

export type IntervencioWithRelations = Intervencio & {
  comissio: Comissio | null;
  autor: Pick<User, "id" | "name">;
};

export type IntervencioWithComissio = Intervencio & {
  comissio: Comissio | null;
};

export type ComissioWithCounts = Comissio & {
  _count: { intervencions: number };
};

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SearchResult {
  id: string;
  docType: "intervencio" | "proposta_resolucio";
  politic: string | null;
  titol: string | null;
  resum: string;
  textComplet: string | null;
  contingut: string | null;
  tags: string[];
  temesPrincipals: string[];
  comissio: string | null;
  tipusIntervencio: TipusIntervencio | null;
  tipusSessio: TipusSessio | null;
  valoracio: number;
  data: number;
  estat: string | null;
  numero: string | null;
  _formatted?: {
    politic?: string;
    titol?: string;
    resum?: string;
    textComplet?: string;
    contingut?: string;
    tags?: string[];
    temesPrincipals?: string[];
  };
}

export interface SearchResponse {
  hits: SearchResult[];
  total: number;
  processingTimeMs: number;
}

export type { Intervencio, Comissio, User, TipusIntervencio, TipusSessio };

// ─── Propostes de Resolució ────────────────────────────────────────────────────

import type { PropostaResolucio, PropostaEstat } from "@prisma/client";

export type PropostaResolucioListItem = Pick<
  PropostaResolucio,
  "id" | "titol" | "numero" | "data" | "legislatura" | "resum" | "tags" | "temesPrincipals" | "estat" | "fitxerNom" | "embeddingAt" | "createdAt" | "grupId" | "grupTitol" | "grupOrdre"
> & {
  autor: { id: string; name: string };
};

/** Un membre del grup de propostes (per mostrar l'agrupació al detall). */
export interface PropostaGrupMembre {
  id: string;
  titol: string;
  grupOrdre: number | null;
  estat: string;
}

export interface PropostaGrup {
  titol: string | null;
  total: number;
  membres: PropostaGrupMembre[];
}

export interface PaginatedPropostesResponse {
  items: PropostaResolucioListItem[];
  nextCursor: string | null;
}

export type PropostaResolucioDetail = PropostaResolucio & {
  autor: { id: string; name: string };
  grup: PropostaGrup | null;
};

export type { PropostaResolucio, PropostaEstat };

// ─── Municipi: Decrets d'Alcaldia ────────────────────────────────────────────

import type { MunicipiDecret } from "@prisma/client";
import type { AnalisiDecret } from "./municipi-analista";

export type MunicipiDecretListItem = Pick<
  MunicipiDecret,
  | "id" | "titol" | "numero" | "data" | "ajuntament" | "alcalde" | "resum"
  | "tags" | "temesPrincipals" | "fitxerNom" | "processedAt" | "embeddingAt"
  | "analisiAt" | "createdAt"
>;

export interface PaginatedMunicipiDecretsResponse {
  items: MunicipiDecretListItem[];
  nextCursor: string | null;
}

/** Nota: `analisi` i `estructura` són camps JSON a Prisma — es tipen a l'ús amb un cast, com a PropostaResolucio. */
export type MunicipiDecretDetail = MunicipiDecret & {
  autor: { id: string; name: string };
};

export type { MunicipiDecret, AnalisiDecret };

// ─── Xarxes Socials ───────────────────────────────────────────────────────────

import type {
  CompteSocial,
  PostSocial,
  PlataformaSocial,
  SentimentPost,
  AnalisiEstat,
} from "@prisma/client";

export type CompteSocialWithCounts = CompteSocial & {
  _count: { posts: number };
};

export type PostSocialWithCompte = PostSocial & {
  compte: Pick<CompteSocial, "id" | "nom" | "plataforma" | "handle">;
};

export interface PaginatedPostsResponse {
  items: PostSocialWithCompte[];
  nextCursor: string | null;
  total: number;
}

export type { CompteSocial, PostSocial, PlataformaSocial, SentimentPost, AnalisiEstat };
