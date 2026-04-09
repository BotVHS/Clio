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
  politic: string;
  resum: string;
  textComplet: string;
  tags: string[];
  temesPrincipals: string[];
  comissio: string;
  tipusIntervencio: TipusIntervencio;
  tipusSessio: TipusSessio | null;
  valoracio: number;
  data: number;
  _formatted?: {
    politic?: string;
    resum?: string;
    textComplet?: string;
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
