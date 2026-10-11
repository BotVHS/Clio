/**
 * Tipus mínims de Lottie (Bodymovin JSON) que entén el reproductor lleuger
 * d'Altaveu (./reproductor.ts). Subconjunt: capes de forma (ty 4), nul·les
 * (ty 3) i sòlides (ty 1) amb pares; transformacions animades amb Bézier;
 * formes rc, el, sh, sr; estils fl, st; grups (gr + tr) i retall de traç (tm).
 */

export type Vec = number[];

export interface KeyframeLottie {
  t: number;
  s?: Vec | number | VertexsLottie[];
  e?: Vec | number | VertexsLottie[];
  i?: { x: number | number[]; y: number | number[] };
  o?: { x: number | number[]; y: number | number[] };
  h?: 0 | 1;
}

export interface PropLottie<T = Vec | number> {
  a?: 0 | 1;
  k: T | KeyframeLottie[];
}

export interface VertexsLottie {
  i: Vec[];
  o: Vec[];
  v: Vec[];
  c: boolean;
}

export interface TransformLottie {
  a?: PropLottie;
  p?: PropLottie;
  s?: PropLottie;
  r?: PropLottie;
  o?: PropLottie;
}

export interface FormaLottie {
  ty: string;
  nm?: string;
  hd?: boolean;
  it?: FormaLottie[];
  // rc / el / sr
  p?: PropLottie;
  s?: PropLottie;
  r?: PropLottie;
  // sh
  ks?: PropLottie<VertexsLottie | VertexsLottie[]> | TransformLottie;
  // sr
  sy?: 1 | 2;
  pt?: PropLottie;
  or?: PropLottie;
  ir?: PropLottie;
  // fl / st
  c?: PropLottie;
  o?: PropLottie;
  w?: PropLottie;
  lc?: number;
  lj?: number;
  // tm
  e?: PropLottie;
  // tr
  a?: PropLottie;
}

export interface CapaLottie {
  ty: number;
  ind?: number;
  parent?: number;
  nm?: string;
  ip: number;
  op: number;
  st?: number;
  ks: TransformLottie;
  shapes?: FormaLottie[];
  /** sòlida */
  sc?: string;
  sw?: number;
  sh?: number;
  hd?: boolean;
}

export interface AnimacioLottie {
  v?: string;
  nm?: string;
  fr: number;
  ip: number;
  op: number;
  w: number;
  h: number;
  layers: CapaLottie[];
}
