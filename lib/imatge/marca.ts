/**
 * Altaveu Imatge — KIT DE MARCA per a imatges (docs/imatge/contracte.md §6.3).
 *
 * Es reaprofita `VideoMarca` (mateixos permisos `altaveu.marca`, mateix àmbit i
 * visibilitat): `VideoMarca.dades` és la `MarcaV2` del vídeo (logo, 4 colors,
 * fonts) i la columna nova `VideoMarca.imatge` (Json?) n'amplia el kit per a
 * imatge (variants de logo, paleta amb rols, tipografies, normes i plantilles
 * bloquejades). `marcaImatgeDe(dades, imatge)` combina les dues amb valors per
 * defecte: una marca creada des del vídeo ja serveix per a imatge.
 * F4.11 (kit de marca d'Aliança) n'és propietari funcional; el tipus és contracte.
 */

import { z } from "zod";
import type { MarcaV2 } from "@/lib/altaveu/edicio";
import { IdSchema } from "./model/base";
import { FontRefSchema } from "./model/document";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const VARIANTS_LOGO = ["principal", "blanc", "negre", "horitzontal", "vertical", "simbol"] as const;
export const ROLS_COLOR = ["primari", "secundari", "accent", "text", "fons", "alerta", "altres"] as const;

export const MarcaImatgeExtraSchema = z.object({
  logos: z.array(z.object({ id: IdSchema, nom: z.string().max(120), variant: z.enum(VARIANTS_LOGO), recursId: IdSchema, fonsRecomanat: z.enum(["clar", "fosc", "qualsevol"]).default("qualsevol") })).max(30).default([]),
  colors: z.array(z.object({ id: IdSchema, nom: z.string().max(80), hex, rol: z.enum(ROLS_COLOR) })).max(40).default([]),
  tipografies: z
    .object({ titols: FontRefSchema.optional(), text: FontRefSchema.optional(), destacat: FontRefSchema.optional() })
    .default({}),
  normes: z
    .object({
      /** marge mínim al voltant del logo (fracció de l'alçada del logo) */
      margeLogo: z.number().min(0).max(2).default(0.25),
      /** mida mínima del logo (px al costat curt del llenç × fracció) */
      midaMinimaLogo: z.number().min(0).max(1).default(0.08),
      /** zona segura (fracció de cada costat) per a xarxes */
      zonaSegura: z.number().min(0).max(0.4).default(0.05),
      /** contrast mínim text/fons (WCAG; 4,5 = AA) */
      contrastMinim: z.number().min(1).max(21).default(4.5),
      /** només es poden fer servir colors de la paleta als textos i formes */
      nomesPaleta: z.boolean().default(false),
      /** mida mínima del text (px per cada 1080 px d'amplada) */
      midaMinimaText: z.number().min(0).max(200).default(28),
    })
    .default({ margeLogo: 0.25, midaMinimaLogo: 0.08, zonaSegura: 0.05, contrastMinim: 4.5, nomesPaleta: false, midaMinimaText: 28 }),
  /** plantilles (ids del sistema o d'ImatgePlantilla) que tenen les capes de marca bloquejades */
  plantillesBloquejades: z.array(z.string().max(80)).max(200).default([]),
  /** text legal/peu obligatori (p. ex. «Publicitat electoral …») */
  peuLegal: z.string().max(500).optional(),
});
export type MarcaImatgeExtra = z.infer<typeof MarcaImatgeExtraSchema>;

/** Kit resolt que reben les plantilles, els avisos de comunicació i l'editor */
export interface MarcaImatge extends MarcaImatgeExtra {
  id: string | null;
  nom: string;
  /** colors bàsics del vídeo (sempre presents) */
  basics: MarcaV2["colors"];
  logoRecursId: string | null;
  fontTitols: string;
  fontText: string;
}

export function marcaImatgeDe(m: { id?: string | null; nom: string; dades: Pick<MarcaV2, "colors" | "fontTitols" | "fontText" | "logoRecursId">; imatge?: unknown }): MarcaImatge {
  const r = MarcaImatgeExtraSchema.safeParse(m.imatge ?? {});
  const extra = r.success ? r.data : MarcaImatgeExtraSchema.parse({});
  return {
    ...extra,
    id: m.id ?? null,
    nom: m.nom,
    basics: m.dades.colors,
    logoRecursId: m.dades.logoRecursId ?? null,
    fontTitols: m.dades.fontTitols,
    fontText: m.dades.fontText,
  };
}

/** Color d'un rol: el de la paleta ampliada o el bàsic equivalent */
export function colorMarca(m: MarcaImatge | null, rol: (typeof ROLS_COLOR)[number]): string {
  const p = m?.colors.find((c) => c.rol === rol)?.hex;
  if (p) return p;
  const b = m?.basics;
  if (!b) return rol === "fons" ? "#ffffff" : rol === "text" ? "#111111" : rol === "primari" ? "#1f2937" : "#6b7280";
  if (rol === "primari" || rol === "accent") return b.primari;
  if (rol === "secundari") return b.secundari;
  if (rol === "text") return b.text;
  if (rol === "fons") return b.fons;
  return b.primari;
}
