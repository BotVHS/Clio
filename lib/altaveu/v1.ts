/**
 * Altaveu V1 — COMPATIBILITAT TEMPORAL. Tipus i funcions de l'edició V1
 * (`EdicioClipV1`: un sol tros de ple per clip) i tipus de l'API V1
 * (/api/municipi/[slug]/altaveu/**, ja eliminada a la Fase 0 de la v2).
 *
 * Només hi depenen la UI V1 (components/municipi/altaveu/**, PleVisor) i
 * lib/altaveu-ass.ts / lib/altaveu-ffmpeg.ts mentre els paquets A-D de
 * docs/altaveu/v2-pla.md no els substitueixin. NO s'hi ha d'afegir res: el codi
 * nou fa servir ./base, ./edicio i ./api. S'esborrarà a la integració final.
 */

import { z } from "zod";
import {
  ENQUADRE_DEFECTE,
  ESTIL_GANXO,
  FORMATS,
  PLANTILLES_SUBTITOLS,
  arrodoneix,
  canonic,
  canvisDeParlant,
  colorSchema,
  estilTextSchema,
  generarLinies,
  nouId,
  normalitzaTrams,
  paraulesDelRang,
  posicioGanxoDefecte,
  posicioRetolDefecte,
  tallDe,
  type ClipEstat,
  type Enquadre,
  type ExportEstat,
  type FormatClip,
  type Interval,
  type LiniaSubtitol,
  type PlantillaSubtitolsId,
  type RegidorRetol,
  type SegmentContext,
  type SpriteMeta,
} from "./base";
import type { EdicioClipV1, Retol, Subtitols, Tram } from "./edicio";

export type { AudioClip, EdicioClipV1, Retol, Subtitols, TextSuperposat, Tram } from "./edicio";

export type OrigenTipus = "TORN" | "SELECCIO" | "MOMENT_IA" | "CERCA" | "MANUAL";

export type EdicioClip = EdicioClipV1;

export function enquadreDe(e: EdicioClip, f: FormatClip = e.formatActiu): Enquadre {
  return e.enquadres[f] ?? (f === "16:9" ? { ...ENQUADRE_DEFECTE } : { ...ENQUADRE_DEFECTE });
}

export interface OpcionsEdicio {
  inici: number;
  fi: number;
  format?: FormatClip;
  plantilla?: PlantillaSubtitolsId;
  enquadre?: Partial<Enquadre>;
  /** Segments del context (per generar subtítols i rètols) */
  segments?: SegmentContext[];
  /** Regidors coneguts (rètols automàtics) */
  regidors?: RegidorRetol[];
  subtitols?: boolean;
  ganxo?: string;
}

export function subtitolsDePlantilla(id: PlantillaSubtitolsId, format: FormatClip, linies: LiniaSubtitol[] = [], origen: Subtitols["origenTemps"] = "proporcional"): Subtitols {
  const p = PLANTILLES_SUBTITOLS[id];
  return {
    activat: true,
    plantilla: id,
    estil: { ...p.estil, caixa: p.estil.caixa ? { ...p.estil.caixa } : null },
    posicioY: { [format]: p.posicioY },
    maxCaractersLinia: FORMATS[format].caracters,
    maxLinies: p.maxLinies,
    paraulesPerGrup: p.paraulesPerGrup,
    linies,
    origenTemps: origen,
  };
}

/** Regenera les línies de subtítols a partir del context (conserva les manuals si es demana). */
export function regenerarSubtitols(e: EdicioClip, segments: SegmentContext[], conservarManuals = true): Subtitols {
  const { inici, fi } = tallDe(e.trams);
  const { paraules, reals } = paraulesDelRang(segments, inici, fi);
  const noves = generarLinies(paraules, e.trams, {
    maxCaractersLinia: e.subtitols.maxCaractersLinia,
    maxLinies: e.subtitols.maxLinies,
    paraulesPerGrup: e.subtitols.plantilla === "paraula" ? e.subtitols.paraulesPerGrup ?? 2 : undefined,
  });
  let linies = noves;
  if (conservarManuals) {
    const manuals = e.subtitols.linies.filter((l) => l.manual);
    linies = [...noves.filter((n) => !manuals.some((m) => m.inici < n.fi && m.fi > n.inici)), ...manuals].sort((a, b) => a.inici - b.inici);
  }
  return { ...e.subtitols, linies, origenTemps: reals ? "paraules" : "proporcional" };
}

/** Rètols automàtics: un a cada canvi de parlant identificat dins el tall. */
export function retolsAutomatics(segments: SegmentContext[], trams: Interval[], regidors: RegidorRetol[], format: FormatClip): Retol[] {
  return canvisDeParlant(segments, trams, regidors).map((c) => ({
    id: nouId("r"),
    inici: c.inici,
    fi: c.fi,
    regidorId: c.regidor.id,
    nom: c.regidor.nom,
    linia2: c.regidor.linia2,
    color: c.regidor.color,
    plantilla: "barra" as const,
    posicio: { [format]: posicioRetolDefecte(format) },
  }));
}


export function edicioPerDefecte(op: OpcionsEdicio): EdicioClip {
  const format = op.format ?? "9:16";
  const trams: Tram[] = [{ id: nouId("t"), inici: arrodoneix(op.inici), fi: arrodoneix(op.fi) }];
  const segs = op.segments ?? [];
  const base: EdicioClip = {
    versio: 1,
    trams,
    formatActiu: format,
    enquadres: { [format]: { ...ENQUADRE_DEFECTE, ...(op.enquadre ?? {}) } },
    subtitols: subtitolsDePlantilla(op.plantilla ?? "ressaltat", format),
    retols: segs.length && op.regidors?.length ? retolsAutomatics(segs, trams, op.regidors, format) : [],
    textos: op.ganxo
      ? [
          {
            id: nouId("x"),
            tipus: "ganxo",
            inici: trams[0].inici,
            fi: trams[0].fi,
            text: op.ganxo,
            estil: { ...ESTIL_GANXO, caixa: ESTIL_GANXO.caixa ? { ...ESTIL_GANXO.caixa } : null },
            posicio: { [format]: posicioGanxoDefecte(format) },
            ampladaMax: 0.86,
            animacio: "fosa",
          },
        ]
      : [],
    barraProgres: { activat: false, posicio: "baix", color: "#FACC15", gruix: 10 },
    audio: { normalitzar: true, volum: 0, fosaEntrada: 0.15, fosaSortida: 0.3 },
  };
  if (segs.length) base.subtitols = regenerarSubtitols(base, segs, false);
  if (op.subtitols === false) base.subtitols.activat = false;
  return base;
}

const color = colorSchema;
const temps = z.number().finite().min(0).max(24 * 3600);
const pos = z.object({ x: z.number().min(-0.5).max(1.5), y: z.number().min(-0.5).max(1.5) });
const perFormat = <T extends z.ZodTypeAny>(t: T) => z.object({ "9:16": t.optional(), "1:1": t.optional(), "4:5": t.optional(), "16:9": t.optional() });
const id = z.string().min(1).max(60);

export const edicioSchema = z.object({
  versio: z.literal(1),
  trams: z.array(z.object({ id, inici: temps, fi: temps })).min(1).max(50),
  formatActiu: z.enum(["9:16", "1:1", "4:5", "16:9"]),
  enquadres: perFormat(
    z.object({ mode: z.enum(["retall", "encaixat", "difuminat"]), cx: z.number().min(0).max(1), cy: z.number().min(0).max(1), zoom: z.number().min(1).max(3), fons: color.optional() }),
  ),
  subtitols: z.object({
    activat: z.boolean(),
    plantilla: z.enum(["classic", "ressaltat", "paraula", "caixa", "editorial"]),
    estil: estilTextSchema,
    posicioY: perFormat(z.number().min(0).max(1)),
    maxCaractersLinia: z.number().int().min(8).max(80),
    maxLinies: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    paraulesPerGrup: z.number().int().min(1).max(5).optional(),
    colorPerParlant: z.record(z.string().max(60), color).optional(),
    linies: z
      .array(
        z.object({
          id,
          inici: temps,
          fi: temps,
          text: z.string().max(500),
          paraules: z.array(z.object({ t: z.string().max(80), inici: temps, fi: temps })).max(200).optional(),
          parlant: z.string().max(60).nullable().optional(),
          manual: z.boolean().optional(),
        }),
      )
      .max(2000),
    origenTemps: z.enum(["paraules", "proporcional"]),
  }),
  retols: z
    .array(
      z.object({
        id,
        inici: temps,
        fi: temps,
        regidorId: z.string().max(60).nullable().optional(),
        nom: z.string().max(120),
        linia2: z.string().max(160).optional(),
        color,
        plantilla: z.enum(["barra", "targeta"]),
        posicio: perFormat(pos),
      }),
    )
    .max(100),
  textos: z
    .array(
      z.object({
        id,
        tipus: z.enum(["ganxo", "titol", "cita", "lliure"]),
        inici: temps,
        fi: temps,
        text: z.string().max(400),
        estil: estilTextSchema,
        posicio: perFormat(pos),
        ampladaMax: z.number().min(0.1).max(1),
        animacio: z.enum(["cap", "fosa", "puja"]),
      }),
    )
    .max(50),
  barraProgres: z.object({ activat: z.boolean(), posicio: z.enum(["dalt", "baix"]), color, gruix: z.number().min(2).max(40) }),
  audio: z.object({ normalitzar: z.boolean(), volum: z.number().min(-20).max(10), fosaEntrada: z.number().min(0).max(5), fosaSortida: z.number().min(0).max(5) }),
  publicacio: z.object({ text: z.string().max(3000), enllacAlMoment: z.boolean() }).optional(),
});

/** Valida i normalitza una edició guardada o rebuda; llança si no és vàlida. */
export function migrarEdicio(raw: unknown): EdicioClip {
  const e = edicioSchema.parse(raw) as EdicioClip;
  return { ...e, trams: normalitzaTrams(e.trams) };
}

/**
 * Part de l'edició que afecta el render d'un format, serialitzada de forma
 * canònica (claus ordenades). El servidor en fa el hash (sha1) per saber si
 * una exportació ha quedat desactualitzada.
 */
export function clauRender(e: EdicioClip, format: FormatClip, fontInici: number | null): string {
  const part = {
    trams: e.trams.map((t) => [t.inici, t.fi]),
    enquadre: enquadreDe(e, format),
    subtitols: e.subtitols,
    retols: e.retols,
    textos: e.textos,
    barraProgres: e.barraProgres,
    audio: e.audio,
    fontInici,
    format,
  };
  return canonic(part);
}

export interface ExportResum {
  id: string;
  format: FormatClip;
  estat: ExportEstat;
  progres: number;
  fase: string | null;
  error: string | null;
  mida: number | null;
  durada: number | null;
  amplada: number | null;
  alcada: number | null;
  /** L'edició ha canviat des d'aquest render */
  desactualitzada: boolean;
  /** Reproducció inline (Range) */
  url: string | null;
  /** Descàrrega amb nom de fitxer */
  descarregaUrl: string | null;
  srtUrl: string | null;
  posterUrl: string | null;
  nomFitxer: string;
  createdAt: string;
  completatAt: string | null;
}

export interface ClipResum {
  id: string;
  titol: string | null;
  estat: ClipEstat;
  progres: number;
  fase: string | null;
  error: string | null;
  /** Posició a la cua (1 = la següent) si és PENDENT */
  posicioCua: number | null;
  origenTipus: OrigenTipus;
  origenInici: number;
  origenFi: number;
  ple: { id: string; titol: string | null; dataPle: string | null; youtubeId: string };
  regidor: { id: string; nom: string; grup: { nom: string; sigles: string | null; color: string } | null } | null;
  tallInici: number;
  tallFi: number;
  duradaSegons: number;
  formatActiu: FormatClip;
  posterUrl: string | null;
  autor: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  exportacions: ExportResum[];
}

export interface ClipFont {
  inici: number;
  fi: number;
  amplada: number;
  alcada: number;
  fps: number | null;
  proxyUrl: string;
  fontUrl: string;
  spriteUrl: string | null;
  spriteMeta: SpriteMeta | null;
  /** JSON { hz: 50, pics: number[] (0-127) } */
  onaUrl: string | null;
}

export interface ClipRegidor {
  id: string;
  nom: string;
  carrec: string | null;
  grup: { id: string; nom: string; sigles: string | null; color: string } | null;
}

export interface ClipDetall extends ClipResum {
  edicio: EdicioClip;
  revisio: number;
  /** null mentre la font no està descarregada */
  font: ClipFont | null;
  /** Canvis de pla detectats (segons del ple) */
  plans: number[];
  /** Transcripció al voltant del clip (font ± marge, o tall ± marge) */
  context: { inici: number; fi: number; segments: SegmentContext[]; paraulesReals: boolean };
  /** Durada del ple (límit per ampliar) */
  duradaPle: number | null;
  regidors: ClipRegidor[];
  exportarEnLlest: FormatClip[];
  permisos: { editar: boolean; eliminar: boolean };
}

export interface ClipsLlistaResponse {
  clips: ClipResum[];
  seguent: string | null;
  /** Feines actives (clips + exportacions): per al sondeig */
  actius: number;
}

export interface AltaveuEstatResponse {
  actius: number;
  perEstat: Record<string, number>;
}

export interface CrearClipInput {
  pleId: string;
  origen: { tipus: OrigenTipus; inici: number; fi: number; ref?: string };
  inici: number;
  fi: number;
  titol?: string;
  regidorId?: string | null;
  plantilla?: PlantillaSubtitolsId;
  format?: FormatClip;
  enquadre?: Partial<Enquadre>;
  subtitols?: boolean;
  ganxo?: string;
  /** Formats a renderitzar automàticament quan la font estigui llesta */
  exportar?: FormatClip[];
}

export interface CrearClipsLotInput {
  pleId: string;
  torns: Array<{ inici: number; fi: number; regidorId?: string | null; ref?: string }>;
  mode: "un-per-torn" | "un-sol-clip";
  plantilla?: PlantillaSubtitolsId;
  format?: FormatClip;
  exportar?: FormatClip[];
}

export interface DesarEdicioInput {
  revisio: number;
  titol?: string | null;
  edicio?: EdicioClip;
}

export interface DesarEdicioResponse {
  revisio: number;
  tallInici: number;
  tallFi: number;
  duradaSegons: number;
  /** Formats amb exportacions que han quedat desactualitzades */
  exportsDesactualitzats: FormatClip[];
}

export type ClipAccio =
  | { accio: "cancellar" }
  | { accio: "reintentar" }
  | { accio: "ampliar"; inici: number; fi: number }
  | { accio: "restaurar" }
  | { accio: "duplicar"; titol?: string }
  | { accio: "regenerar-subtitols"; conservarManuals: boolean };

export interface ExportarInput {
  formats: FormatClip[];
  revisio: number;
}
