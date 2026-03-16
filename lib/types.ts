import type {
  Intervencio,
  Comissio,
  Sessio,
  PuntOrdre,
  User,
  TipusPunt,
  TipusIntervencio,
  TipusSessio,
  MomentIntervencio,
  Tonalitat,
  Votacio,
} from "@prisma/client";

export type IntervencioWithRelations = Intervencio & {
  comissio: Comissio | null;
  autor: Pick<User, "id" | "name">;
  sessio: Sessio | null;
  puntOrdre: PuntOrdre | null;
};

export type IntervencioWithComissio = Intervencio & {
  comissio: Comissio | null;
};

export type SessioWithRelations = Sessio & {
  comissio: Comissio | null;
  _count?: { intervencions: number; puntsOrdre: number };
};

export type SessioWithIntervencions = Sessio & {
  comissio: Comissio | null;
  puntsOrdre: PuntOrdreWithIntervencions[];
  intervencions: IntervencioWithComissio[];
};

export type PuntOrdreWithIntervencions = PuntOrdre & {
  intervencions: IntervencioWithComissio[];
};

export type ComissioWithCounts = Comissio & {
  _count: { intervencions: number; sessions: number };
};

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export interface SearchResult {
  id: string;
  politic: string;
  grup: string;
  tramit: string;
  resum: string;
  textComplet: string;
  tags: string[];
  temesPrincipals: string[];
  comissio: string;
  tipusIntervencio: TipusIntervencio;
  tipusSessio: TipusSessio | null;
  votacio: Votacio | string;
  tonalitat: Tonalitat | null;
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

export type {
  Intervencio,
  Comissio,
  Sessio,
  PuntOrdre,
  User,
  TipusPunt,
  TipusIntervencio,
  TipusSessio,
  MomentIntervencio,
  Tonalitat,
  Votacio,
};
