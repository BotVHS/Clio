/**
 * Altaveu v3 (P5, E1/E7/E11) — TEXT RIC: quan un ClipText fa servir camps que
 * l'ASS no pot reproduir fidelment (estils per tram, pes per tram, degradat,
 * contorns i ombres múltiples, animació per lletra/paraula/línia, text en camí,
 * farciment amb vídeo o una font pujada), el pinta el pintor compartit
 * (./pintura/text-ric.ts):
 *   - navegador: CapaGrafics (components/altaveu/motor/registre/capes/text-ric.tsx);
 *   - servidor: render/registre/clips/text-ric.ts (`reclama` el clip i el
 *     treu de l'ASS; pre-render per CPU amb @napi-rs/canvas).
 * Els textos sense camps rics continuen a l'ASS com a la v2.
 *
 * Al render, l'expansor «text-ric» (lib/altaveu/expansors/text-ric.ts)
 * converteix cada ClipText ric en una capa del registre `text-ric` (mateix id,
 * mateixa posició i animacions de bloc) amb el clip original a `props.clip`:
 * així surt de l'ASS i el planificador el tracta com qualsevol altra capa.
 * Pur i sense dependències d'edicio.ts en temps d'execució.
 */

import { z } from "zod";
import { FORMATS, escalaFormat, type EstilText } from "../base";
import type { ClipText } from "../edicio";
import type { TipusCapa } from "./tipus";

/** Clau d'extensió del clip amb la tipografia extra (pes i espaiat per tram) */
export const EXT_TIPOGRAFIA = "p5.tipografia";

export const tipografiaSchema = z.object({
  /** pes de tot el text (100..900; se n'agafa el disponible més proper) */
  pes: z.number().int().min(100).max(900).optional(),
  /** espaiat entre lletres (px de referència) */
  espaiat: z.number().min(-20).max(80).optional(),
  /** pes per tram de caràcters [inici, fi) */
  trams: z.array(z.object({ inici: z.number().int().min(0), fi: z.number().int().min(0), pes: z.number().int().min(100).max(900) })).max(100).optional(),
});
export type Tipografia = z.infer<typeof tipografiaSchema>;

export function tipografiaDe(c: Pick<ClipText, "ext">): Tipografia | null {
  const v = c.ext?.[EXT_TIPOGRAFIA];
  const r = tipografiaSchema.safeParse(v);
  return r.success ? r.data : null;
}

/** El text necessita el pintor de text ric (no es pot fer amb l'ASS) */
export function esTextRic(c: ClipText): boolean {
  const r = c.estilRic;
  const t = tipografiaDe(c);
  return !!(
    c.trams?.length ||
    r?.degradat?.colors?.length ||
    r?.contorns?.length ||
    r?.ombres?.length ||
    c.animLletra ||
    c.cami ||
    c.farcimentRecurs?.recursId ||
    c.estil.fontActiu ||
    c.trams?.some((x) => x.estil.fontActiu) ||
    (t && (t.pes || t.espaiat || t.trams?.length))
  );
}

/** Estil efectiu d'un caràcter (els trams posteriors manen) */
export function estilDeCaracter(c: Pick<ClipText, "estil" | "trams">, i: number): EstilText {
  let e = c.estil;
  for (const t of c.trams ?? []) if (i >= t.inici && i < t.fi) e = { ...e, ...t.estil };
  return e;
}

/** Capa interna (només la crea l'expansor de render): llenç de la mida del quadre amb el text centrat */
export const propsCapaTextRicSchema = z.object({ clip: z.record(z.string(), z.unknown()) });
export type PropsCapaTextRic = { clip: ClipText };

export const capaTextRic: TipusCapa<PropsCapaTextRic> = {
  id: "text-ric",
  nom: "Text ric",
  funcio: "E1",
  props: propsCapaTextRicSchema as unknown as z.ZodType<PropsCapaTextRic>,
  defecte: () => ({ clip: {} as ClipText }),
  duradaDefecte: 3,
  mida: (_p, format) => ({ w: FORMATS[format].w / escalaFormat(format), h: FORMATS[format].h / escalaFormat(format) }),
  recursos: (p) => (p.clip?.farcimentRecurs?.recursId ? [p.clip.farcimentRecurs.recursId] : []),
  pista: "grafics",
  galeria: false,
  fase: "mvp",
};
