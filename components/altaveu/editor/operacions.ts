"use client";

/**
 * Operacions d'alt nivell de l'editor (les fan servir la barra d'eines, les
 * dreceres, el mòbil i les galeries): apliquen els reducers purs de
 * lib/altaveu/accions-edicio.ts a l'historial i mantenen la selecció.
 */

import { useMemo } from "react";
import {
  afegeixEfecte,
  afegeixMarcador,
  alternaKeyframesAlCapcal,
  aplicaDisposicio,
  clipDeRecurs,
  congelaFotograma,
  divideixAlCapcal,
  duplicaClips,
  eliminaClips,
  insereixClip,
  mouDePista,
  posaTransicio,
  type RecursPerClip,
} from "@/lib/altaveu/accions-edicio";
import { ESTIL_GANXO, FORMATS, posicioRetolDefecte, type FormatClip } from "@/lib/altaveu/base";
import { ANIMACIONS, type DisposicioId, type EfecteId, type TransicioId } from "@/lib/altaveu/cataleg";
import { nouClipText, pistaPrincipal, transformDefecte, trobaClip, type Clip, type ClipAdhesiu, type ClipRetol, type ClipText, type EdicioV2 } from "@/lib/altaveu/edicio";
import { nouId } from "@/lib/altaveu/base";
import { fiClip } from "@/lib/altaveu/temps";
import type { DragRecurs } from "../mitjans/tipus";
import { useEditor } from "./EditorContext";

export const MIME_RECURS = "application/x-altaveu-recurs";
export const MIME_TRANSICIO = "application/x-altaveu-transicio";
export const MIME_EFECTE = "application/x-altaveu-efecte";
export const MIME_GRAFIC = "application/x-altaveu-grafic";

/** Element gràfic arrossegable des de la galeria */
export type DragGrafic =
  | { tipus: "text"; preset: PresetText }
  | { tipus: "adhesiu"; emoji: string }
  | { tipus: "retol"; regidorId?: string | null; nom: string; linia2?: string; color: string };

export type PresetText = "titol" | "ganxo" | "cita" | "lliure" | "capitol";

export const PRESETS_TEXT: Array<{ id: PresetText; nom: string; mostra: string }> = [
  { id: "ganxo", nom: "Títol a dalt", mostra: "Això no és cert" },
  { id: "titol", nom: "Titular", mostra: "El pressupost, aprovat" },
  { id: "cita", nom: "Cita", mostra: "«Una frase»" },
  { id: "capitol", nom: "Capítol", mostra: "Capítol" },
  { id: "lliure", nom: "Text", mostra: "Text" },
];

/** Clip de text d'un preset */
export function clipTextPreset(preset: PresetText, inici: number, format: FormatClip): ClipText {
  const durada = preset === "capitol" ? 2.5 : 3;
  const base = nouClipText(PRESETS_TEXT.find((p) => p.id === preset)?.mostra ?? "Text", inici, durada, format, { funcio: preset });
  if (preset === "cita") {
    base.estil = { ...ESTIL_GANXO, caixa: null, font: "montserrat", mida: 64, contorn: 0, ombra: 3, majuscules: false };
    base.transform = { ...base.transform, y: 0.45 };
    base.animEntrada = { id: "escriu", durada: 1 };
  } else if (preset === "lliure") {
    base.estil = { ...ESTIL_GANXO, caixa: null, font: "inter", mida: 56, contorn: 3, ombra: 0, majuscules: false };
    base.transform = { ...base.transform, y: 0.5 };
  } else if (preset === "capitol") {
    base.transform = { ...base.transform, y: 0.3 };
    base.animEntrada = { id: "puja", durada: 0.4 };
  } else if (preset === "titol") {
    base.estil = { ...ESTIL_GANXO, caixa: ESTIL_GANXO.caixa ? { ...ESTIL_GANXO.caixa } : null, mida: 76 };
    base.transform = { ...base.transform, y: 0.22 };
    base.animEntrada = { id: "llisca-e", durada: 0.45 };
  }
  return base;
}

function pistaGraficsPer(e: EdicioV2): string | null {
  return e.pistes.filter((p) => p.tipus === "grafics" && !p.bloquejada).at(-1)?.id ?? null;
}

export function useOperacions() {
  const c = useEditor();
  const { ed, rep, format, seleccio, selecciona, avisa, limits } = c;

  return useMemo(() => {
    const t = () => rep.t;
    return {
      divideix() {
        let nous: string[] = [];
        ed.canvia("Divideix", (e) => {
          const r = divideixAlCapcal(e, rep.t, seleccio);
          nous = r.nous;
          return r.e;
        });
        ed.tancaGrup();
        if (!nous.length) avisa("No hi ha cap clip per dividir al capçal");
      },
      elimina(ids = seleccio, ripple = c.ripple) {
        if (!ids.length) return;
        ed.canvia(ids.length > 1 ? `Elimina ${ids.length} clips` : "Elimina el clip", (e) => eliminaClips(e, ids, { ripple }));
        selecciona([]);
      },
      duplica(ids = seleccio) {
        if (!ids.length) return;
        let nous: string[] = [];
        ed.canvia("Duplica", (e) => {
          const r = duplicaClips(e, ids);
          nous = r.nous;
          return r.e;
        });
        if (nous.length) selecciona(nous);
      },
      mouDePista(dir: 1 | -1) {
        const id = seleccio[0];
        if (!id) return;
        ed.canvia(dir === 1 ? "Mou a la pista de sobre" : "Mou a la pista de sota", (e) => mouDePista(e, id, dir));
      },
      marcador() {
        ed.canvia("Afegeix un marcador", (e) => afegeixMarcador(e, t()).e);
      },
      keyframesAlCapcal() {
        const id = seleccio[0];
        if (!id) return;
        ed.canvia("Fotograma clau", (e) => {
          const f = trobaClip(e, id);
          if (!f) return e;
          return alternaKeyframesAlCapcal(e, id, Math.max(0, t() - f.clip.inici));
        });
      },
      congela() {
        const id = seleccio[0] ?? c.e.pistes.find((p) => p.tipus === "video" && p.principal)?.clips.find((x) => t() >= x.inici && t() < fiClip(x))?.id;
        if (!id) return;
        let nou: string | null = null;
        ed.canvia("Congela el fotograma", (e) => {
          const r = congelaFotograma(e, id, t());
          nou = r.nou;
          return r.e;
        });
        if (nou) selecciona([nou]);
        else avisa("Selecciona un clip de vídeo");
      },
      /** Insereix un recurs (arrossegat o des de Mitjans). `pistaId` null: principal o pista nova segons el tipus. */
      insereixRecurs(d: DragRecurs, desti: { pistaId: string | null; t: number } | null, rol: "veu" | "musica" | "efectes" = "musica", superposicio = false) {
        if (!d.recursId) {
          avisa("El mitjà encara s'està preparant");
          return;
        }
        const r = c.recursos.get(d.recursId);
        const rp: RecursPerClip = r
          ? { id: r.id, tipus: r.tipus, durada: r.durada, origenInici: r.origenInici, origenFi: r.origenFi, fitxerOffset: r.fitxerOffset, nom: d.nom ?? r.nom }
          : { id: d.recursId, tipus: d.tipus, durada: d.durada ?? null, origenInici: null, origenFi: null, fitxerOffset: 0, nom: d.nom };
        const principal = pistaPrincipal(c.e);
        const sobre = superposicio && rp.tipus !== "AUDIO" ? (c.e.pistes.find((p) => p.tipus === "video" && !p.principal && !p.bloquejada)?.id ?? null) : undefined;
        const pistaId = sobre !== undefined ? sobre : desti?.pistaId ?? (rp.tipus === "AUDIO" ? (c.e.pistes.find((p) => p.tipus === "audio" && p.rol === rol)?.id ?? null) : (principal?.id ?? null));
        const esPrincipal = !!principal && pistaId === principal.id;
        const clip = clipDeRecurs(rp, { principal: esPrincipal, entrada: d.entrada, sortida: d.sortida, rolAudio: rol });
        const tt = desti?.t ?? (esPrincipal ? Infinity : t());
        // A la principal sense destí: al final (t = ∞ tria l'últim punt de tall)
        ed.canvia("Afegeix un clip", (e) => insereixClip(e, clip, { pistaId, t: tt }));
        selecciona([clip.id]);
      },
      afegeixText(preset: PresetText, desti?: { pistaId: string | null; t: number }) {
        const clip = clipTextPreset(preset, desti?.t ?? t(), format);
        ed.canvia("Afegeix un text", (e) => insereixClip(e, clip, { pistaId: desti?.pistaId ?? pistaGraficsPer(e), t: clip.inici }));
        selecciona([clip.id]);
      },
      afegeixAdhesiu(emoji: string, desti?: { pistaId: string | null; t: number }) {
        const clip: ClipAdhesiu = {
          id: nouId("a"),
          tipus: "adhesiu",
          inici: desti?.t ?? t(),
          durada: 2,
          emoji,
          recursId: null,
          transform: { ...transformDefecte(), x: 0.75, y: 0.3 },
          animEntrada: { id: "pop", durada: 0.35 },
          animSortida: { id: "fosa", durada: 0.25 },
        };
        ed.canvia("Afegeix un adhesiu", (e) => insereixClip(e, clip, { pistaId: desti?.pistaId ?? pistaGraficsPer(e), t: clip.inici }));
        selecciona([clip.id]);
      },
      afegeixRetol(r: { regidorId?: string | null; nom: string; linia2?: string; color: string }, desti?: { pistaId: string | null; t: number }) {
        const clip: ClipRetol = {
          id: nouId("r"),
          tipus: "retol",
          inici: desti?.t ?? t(),
          durada: 4,
          regidorId: r.regidorId ?? null,
          nom: r.nom,
          linia2: r.linia2,
          color: r.color,
          plantilla: "barra",
          posicio: { [format]: posicioRetolDefecte(format) },
        };
        ed.canvia("Afegeix un rètol", (e) => insereixClip(e, clip, { pistaId: desti?.pistaId ?? pistaGraficsPer(e), t: clip.inici }));
        selecciona([clip.id]);
      },
      aplicaEfecte(efecte: EfecteId, clipId = seleccio[0]) {
        if (!clipId) {
          avisa("Selecciona un clip per aplicar-hi l'efecte");
          return;
        }
        let inst: string | null = null;
        ed.canvia("Aplica un efecte", (e) => {
          const r = afegeixEfecte(e, clipId, efecte);
          inst = r.instancia;
          return r.e;
        });
        if (!inst) avisa("Aquest efecte no s'hi pot aplicar");
        else c.setPestanya("efectes");
      },
      /** Transició al tall de la principal més proper al capçal (o entre clipA i el següent) */
      aplicaTransicio(tipus: TransicioId, clipA?: string) {
        const p = pistaPrincipal(c.e);
        if (!p || p.clips.length < 2) {
          avisa("Cal tenir almenys dos clips a la pista principal");
          return;
        }
        let a = clipA;
        if (!a) {
          let millor = Infinity;
          for (let i = 0; i < p.clips.length - 1; i++) {
            const d = Math.abs(fiClip(p.clips[i]) - t());
            if (d < millor) {
              millor = d;
              a = p.clips[i].id;
            }
          }
        }
        let id: string | null = null;
        ed.canvia("Afegeix una transició", (e) => {
          const r = posaTransicio(e, a!, tipus);
          id = r.id;
          return r.e;
        });
        if (id) {
          c.seleccionaTransicio(id);
          c.setPestanya("transicio");
        } else avisa("Els clips són massa curts per a una transició");
      },
      aplicaAnimacio(quina: "entrada" | "sortida", id: keyof typeof ANIMACIONS | null, clipId = seleccio[0]) {
        if (!clipId) return;
        ed.canvia("Animació", (e) => {
          const f = trobaClip(e, clipId);
          if (!f || !("transform" in f.clip) || f.clip.tipus === "fotograma") return e;
          const camp = quina === "entrada" ? "animEntrada" : "animSortida";
          const actual = (f.clip as { animEntrada?: { durada: number } | null; animSortida?: { durada: number } | null })[camp];
          const durada = actual?.durada ?? (id === "escriu" ? 1 : 0.4);
          return {
            ...e,
            pistes: e.pistes.map((p) =>
              p === f.pista ? { ...p, clips: (p.clips as Clip[]).map((x) => (x.id === clipId ? { ...x, [camp]: id ? { id, durada } : null } : x)) } : p,
            ) as EdicioV2["pistes"],
          };
        });
      },
      disposicio(id: DisposicioId, opcio?: string) {
        if (seleccio.length !== 2) {
          avisa("Selecciona dos clips de vídeo");
          return;
        }
        ed.canvia("Disposició", (e) =>
          aplicaDisposicio(e, [seleccio[0], seleccio[1]], id, format, (rid) => {
            const r = rid ? c.metes.get(rid) : null;
            return { w: r?.amplada || FORMATS[format].w, h: r?.alcada || FORMATS[format].h };
          }, opcio),
        );
      },
      limits,
    };
  }, [c, ed, rep, format, seleccio, selecciona, avisa, limits]);
}

export type Operacions = ReturnType<typeof useOperacions>;
