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
  // Anàlisi IA profunda (lib/municipi-decrets-ia.ts)
  | "iaEstat" | "iaAt" | "categoria" | "importTotal" | "rellevancia" | "numAlertes"
>;

export interface PaginatedMunicipiDecretsResponse {
  items: MunicipiDecretListItem[];
  nextCursor: string | null;
  /** Total amb els filtres aplicats (només a la primera pàgina) */
  total?: number | null;
}

/** Decret existent amb què coincideix un fitxer importat */
export interface DecretCoincident {
  id: string;
  titol: string;
  numero: string | null;
}

/** Resultat per fitxer de POST /decrets/import */
export interface ResultatImportDecret {
  filename: string;
  ok: boolean;
  id?: string;
  error?: string;
  /** Mateix contingut ja importat: no s'ha creat */
  duplicat?: DecretCoincident;
}

/** Filtres de la llista de decrets (GET /decrets) */
export interface FiltresDecretsLlista {
  q?: string;
  categories?: string[];
  iaEstat?: string;
  alerta?: boolean;
  rellevanciaMin?: number;
  desde?: string;
  fins?: string;
}

/** Nota: `analisi` i `estructura` són camps JSON a Prisma — es tipen a l'ús amb un cast, com a PropostaResolucio. */
export type MunicipiDecretDetail = MunicipiDecret & {
  autor: { id: string; name: string };
  /** Decrets anterior i següent de l'espai (per data) */
  veins?: { anterior: DecretVei | null; seguent: DecretVei | null };
  /** Altres decrets (fins a 20) amb algun beneficiari en comú (NIF o nom normalitzat) */
  mateixBeneficiari?: DecretBeneficiariComu[];
};

export interface DecretVei {
  id: string;
  numero: string | null;
  titol: string;
  data: Date | string;
}

export interface DecretBeneficiariComu extends DecretVei {
  importTotal: number | null;
  contracteMenor: boolean;
}

export type { MunicipiDecret, AnalisiDecret };

// ─── Xarxes Socials ───────────────────────────────────────────────────────────

import type {
  CompteSocial,
  PostSocial,
  PlataformaSocial,
  SentimentPost,
  AnalisiEstat,
  OrigenPost,
  FlagEditorial,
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

export type {
  CompteSocial,
  PostSocial,
  PlataformaSocial,
  SentimentPost,
  AnalisiEstat,
  OrigenPost,
  FlagEditorial,
};

// ─── Institucions: Diputacions ───────────────────────────────────────────────
// Nota: els camps Decimal de Prisma (import, importAnualBrut...) es
// serialitzen com a string via JSON — es tipen com a `string | null` aquí,
// no com a `Decimal`.

import type { Diputacio, DiputacioSyncLog } from "@prisma/client";

export type DiputacioDetail = Diputacio & { syncLogs: DiputacioSyncLog[] };

export interface DiputacioPressupostItem {
  id: string;
  anyExercici: number;
  classificacioTipus: string;
  classificacioCodi: string | null;
  concepte: string | null;
  import: string;
  fontUrl: string | null;
}

export interface DiputacioPressupostsResponse {
  items: DiputacioPressupostItem[];
  anys: number[];
  anySeleccionat: number | null;
}

export interface DiputacioLicitacioItem {
  id: string;
  expedient: string | null;
  objecte: string;
  adjudicatari: string | null;
  importAdjudicacio: string | null;
  dataPublicacio: string | null;
  dataAdjudicacio: string | null;
  estat: string | null;
  url: string | null;
}

export interface PaginatedLicitacionsResponse {
  items: DiputacioLicitacioItem[];
  nextCursor: string | null;
}

export interface DiputacioRetribucioItem {
  id: string;
  any: number;
  nom: string;
  grupPolitic: string | null;
  carrec: string | null;
  regimDedicacio: string | null;
  importAnualBrut: string | null;
  dietaPerSessio: string | null;
  fontUrl: string | null;
  tipus?: string;
  dedicacioPct?: number | null;
  notes?: string | null;
  /** Import de l'any anterior (mateix nom), per veure'n la variació */
  importAnyAnterior?: number | null;
}

export interface DiputacioRetribucionsResponse {
  items: DiputacioRetribucioItem[];
  anys: number[];
  anySeleccionat: number | null;
}

import type { DiputacioCarrec, DiputacioAgendaEntry, DiputacioIAQuery, DiputacioAnalisi } from "@prisma/client";

export type { DiputacioCarrec, DiputacioAgendaEntry, DiputacioIAQuery, DiputacioAnalisi };

export interface DiputacioActaListItem {
  id: string;
  organ: string;
  titol: string | null;
  data: string;
  pdfUrl: string | null;
  resum: string | null;
  tipusDocument?: string;
  iaAt?: string | null;
  textError?: string | null;
  paginaUrl?: string | null;
}

export interface PaginatedActesResponse {
  items: DiputacioActaListItem[];
  nextCursor: string | null;
}

export interface DiputacioActaDetail {
  id: string;
  diputacioId: string;
  organ: string;
  titol: string | null;
  data: string;
  pdfUrl: string | null;
  textExtret: string | null;
  resum: string | null;
  tipusDocument?: string;
  paginaUrl?: string | null;
  textError?: string | null;
  iaAt?: string | null;
  iaModel?: string | null;
  iaAnalisi?: {
    resum?: string;
    acords?: Array<{ titol: string; descripcio?: string; import?: number | null; votacio?: string | null; beneficiari?: string | null }>;
    temes?: string[];
    alertes?: Array<{ titol: string; descripcio: string; severitat: string; import?: number | null; entitat?: string | null }>;
    error?: string;
  } | null;
  alertes?: Array<{ id: string; titol: string; severitat: string; estat: string }>;
}

// Forma real dels agregats (lib/diputacions/agregats.ts); els imports ja són números.
export type { DiputacioAgregats as DiputacioAgregatsResponse } from "./diputacions/agregats";

export type { Diputacio, DiputacioSyncLog };
