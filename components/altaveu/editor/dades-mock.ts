/**
 * Adaptador FALS de l'editor (només desenvolupament, `?mock=1`): un projecte
 * construït amb les fixtures de la Fase 0 (__fixtures__/altaveu/*.json), mitjans
 * sintètics (canvas, sense fitxers: GestorMedia «sintetic:») i desat en memòria.
 * Serveix per treballar l'editor mentre l'API d'A, B i D no hi és, i per a les
 * captures de docs/altaveu/captures/v2-editor-*.png.
 *
 * Banc de proves de rendiment (docs/altaveu/rendiment.md): `?mock=1&gran=1` obre
 * el projecte sintètic gran (lib/altaveu/rendiment/fixture.ts: 20 pistes, ~390
 * clips, 2.000 subtítols, 1 h) i `&media=<url>` fa servir aquell fitxer (p. ex.
 * un WebM) com a proxy de tots els vídeos en lloc dels canvas sintètics.
 */

import edicioFixture from "@/__fixtures__/altaveu/projecte-replica.json";
import recursosFixture from "@/__fixtures__/altaveu/recursos.json";
import marcaFixture from "@/__fixtures__/altaveu/marca.json";
import type { ProjecteDetall, RecursDetall } from "@/lib/altaveu/api";
import type { SegmentContext, SpriteMeta } from "@/lib/altaveu/base";
import { normalitzaEdicio, type Edicio, type MarcaV2 } from "@/lib/altaveu/edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { FontSintetica } from "../motor/GestorMedia";
import { AltaveuApiError, type FontDades, type Ona } from "./dades";
import { projecteGran } from "@/lib/altaveu/rendiment/fixture";

/** Paràmetres del banc de proves (només en mode de prova) */
function provaRendiment(): { gran: boolean; media: string | null } {
  if (typeof window === "undefined") return { gran: false, media: null };
  const q = new URLSearchParams(window.location.search);
  return { gran: q.get("gran") === "1", media: q.get("media") };
}

const NOMS: Record<string, { nom: string; etiqueta: string; origen: RecursDetall["origenTipus"] }> = {
  rA: { nom: "Ple de setembre · Maria Puig", etiqueta: "Ple", origen: "PLE_MUNICIPAL" },
  rB: { nom: "Ple de juliol · Joan Serra", etiqueta: "Ple", origen: "PLE_MUNICIPAL" },
  rC: { nom: "Entrevista a la ràdio", etiqueta: "Entrevista", origen: "PUJADA" },
  rD: { nom: "Retall de premsa", etiqueta: "El ple aprova el pressupost", origen: "PUJADA" },
  rE: { nom: "Calma", etiqueta: "Calma", origen: "BIBLIOTECA" },
  rF: { nom: "Veu en off", etiqueta: "Veu", origen: "GRAVACIO" },
  rL: { nom: "Logo", etiqueta: "logo CLIO", origen: "PUJADA" },
};

function specDe(r: RecursMeta): string | null {
  const n = NOMS[r.id] ?? { etiqueta: r.id };
  if (r.tipus === "VIDEO") return `sintetic:video:${r.id}:${r.amplada}x${r.alcada}:${encodeURIComponent(n.etiqueta)}`;
  if (r.tipus === "IMATGE") return `sintetic:imatge:${r.id}:${r.amplada}x${r.alcada}:${encodeURIComponent(n.etiqueta)}`;
  return null;
}

function recursDetall(r: RecursMeta & { parla?: Array<[number, number]> | null }, media: string | null = null): RecursDetall {
  const n = NOMS[r.id] ?? { nom: r.id, origen: "PUJADA" as const };
  const spec = r.tipus === "VIDEO" && media ? media : specDe(r);
  const ara = new Date().toISOString();
  return {
    id: r.id,
    tipus: r.tipus,
    nom: n.nom,
    origenTipus: n.origen,
    origenRef: null,
    estat: "LLEST",
    progres: 100,
    fase: null,
    error: null,
    posicioCua: null,
    durada: r.durada,
    amplada: r.amplada || null,
    alcada: r.alcada || null,
    posterUrl: null,
    spriteUrl: null,
    ambit: null,
    visibilitat: "PRIVAT",
    propietari: { id: "u1", name: "Núria Camps" },
    mida: null,
    usos: 1,
    createdAt: ara,
    updatedAt: ara,
    fps: r.fps,
    teVideo: r.tipus === "VIDEO",
    teAudio: r.tipus !== "IMATGE",
    origenInici: r.origenInici,
    origenFi: r.origenFi,
    fitxerOffset: r.fitxerOffset,
    fitxerRevisio: 1,
    origenMeta: n.origen === "PLE_MUNICIPAL" ? { titol: r.id === "rA" ? "Ple ordinari de setembre 2026" : "Ple ordinari de juliol 2026" } : null,
    pleId: null,
    espaiParlamentId: null,
    urls: spec ? (r.tipus === "VIDEO" ? { proxy: spec, "proxy-360": spec } : { imatge: spec, "proxy-imatge": spec }) : { ona: `mock:${r.id}` },
    spriteMeta: null,
    plans: [],
    parla: r.parla ?? null,
    duradaOrigen: null,
  };
}

/** Transcripció sintètica a partir de les línies de subtítol de la fixture (temps del recurs) */
function transcripcions(e: Edicio): ProjecteDetall["transcripcions"] {
  const perRecurs: Record<string, { segments: SegmentContext[]; paraulesReals: boolean }> = {};
  const clips = new Map<string, string>();
  for (const p of e.pistes) for (const c of p.clips) if ("recursId" in c && c.recursId) clips.set(c.id, c.recursId);
  let idx = 0;
  for (const l of e.subtitols.linies) {
    const rid = l.clipId ? clips.get(l.clipId) : null;
    if (!rid) continue;
    const t = (perRecurs[rid] ??= { segments: [], paraulesReals: true });
    t.segments.push({
      idx: idx++,
      start: l.inici,
      end: l.fi,
      text: l.text.replace(/\n/g, " "),
      speaker: l.parlant === "reg1" ? "Maria Puig" : l.parlant === "reg2" ? "Joan Serra" : null,
      regidorId: l.parlant ?? null,
      paraules: l.paraules?.map((w) => [w.inici, w.fi, w.t] as [number, number, string]) ?? null,
    });
  }
  return perRecurs;
}

let memoria: { e: Edicio; revisio: number; titol: string } | null = null;

export function dadesMock(): FontDades {
  const prova = provaRendiment();
  const gran = prova.gran ? projecteGran() : null;
  const metes = gran ? Array.from(gran.recursos.values()) : (recursosFixture as unknown as Array<RecursMeta & { parla?: Array<[number, number]> | null }>);
  const recursos = metes.map((m) => recursDetall(m, prova.media));
  const ones = new Map<string, Ona | null>();
  const sprites = new Map<string, { url: string; meta: SpriteMeta } | null>();
  const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const projecte = (): ProjecteDetall => {
    const e = memoria?.e ?? gran?.e ?? normalitzaEdicio(edicioFixture as unknown as Edicio);
    const ara = new Date().toISOString();
    return {
      id: "mock",
      titol: memoria?.titol ?? "Rèplica sobre el pressupost",
      descripcio: null,
      estat: "ESBORRANY",
      visibilitat: "ESPAI",
      origenTipus: "SELECCIO",
      formatPrincipal: e.formatPrincipal,
      duradaSegons: 20.5,
      posterUrl: null,
      ambit: { espaiId: "esp1", slug: "vilanova", nom: "Vilanova" },
      propietari: { id: "u1", name: "Núria Camps" },
      rol: "PROPIETARI",
      ple: null,
      regidorId: null,
      preparacio: { total: recursos.length, llestos: recursos.length, errors: 0, actius: 0 },
      darreraExportacio: null,
      editatAt: ara,
      createdAt: ara,
      updatedAt: ara,
      edicio: e,
      revisio: memoria?.revisio ?? 1,
      recursos,
      marca: { id: "m1", nom: "Marca del grup", global: false, ambit: null, dades: marcaFixture as unknown as MarcaV2, editable: true, updatedAt: ara },
      permisos: { editar: true, eliminar: true, compartir: true },
      context: {
        regidors: [
          { id: "reg1", nom: "Maria Puig", carrec: "Portaveu", grup: { id: "g1", nom: "PSC", sigles: "PSC", color: "#E11D48" } },
          { id: "reg2", nom: "Joan Serra", carrec: null, grup: { id: "g2", nom: "Junts", sigles: "Junts", color: "#0EA5E9" } },
        ],
        diputats: [],
      },
      transcripcions: transcripcions(e),
      membres: [],
      exportarEnLlest: [],
    };
  };

  const fontDades: FontDades = {
    mode: "mock",
    carrega: async () => {
      await espera(250);
      // Banc de proves: els sprites sintètics (canvas → JPEG) es generen abans d'obrir
      // l'editor, perquè el seu cost (exclusiu del mode de prova) no contamini les mesures
      if (gran) for (const r of recursos) if (r.tipus === "VIDEO") fontDades.sprite(r);
      return projecte();
    },
    desa: async (_id, input) => {
      await espera(180);
      const actual = memoria?.revisio ?? 1;
      if (input.revisio !== actual) throw new AltaveuApiError("Conflicte", 409, "CONFLICTE", { codi: "CONFLICTE", revisio: actual });
      memoria = { e: input.edicio ?? memoria?.e ?? projecte().edicio, revisio: actual + 1, titol: input.titol ?? memoria?.titol ?? projecte().titol };
      return { revisio: actual + 1, duradaSegons: 0, exportsDesactualitzats: [] };
    },
    exporta: async () => {
      await espera(300);
      throw new AltaveuApiError("L'exportació no està disponible en mode de prova.", 501);
    },
    exportacions: async () => ({ exportacions: [] }),
    previsualitzacio: async () => {
      throw new AltaveuApiError("La previsualització exacta no està disponible en mode de prova.", 501);
    },
    fotograma: async () => {
      throw new AltaveuApiError("El fotograma de comprovació no està disponible en mode de prova.", 501);
    },
    recurs: async (id) => {
      const r = recursos.find((x) => x.id === id);
      if (!r) throw new AltaveuApiError("No trobat", 404);
      return r;
    },
    creaRecurs: async () => {
      throw new AltaveuApiError("No disponible en mode de prova.", 501);
    },
    pujaGravacio: async (blob, op, onProgres) => {
      for (let i = 1; i <= 5; i++) {
        await espera(120);
        onProgres?.(i / 5);
      }
      const r = recursDetall({ id: `rG${Date.now().toString(36)}`, tipus: "AUDIO", amplada: 0, alcada: 0, fps: null, fitxerOffset: 0, origenInici: null, origenFi: null, durada: null });
      return { ...r, nom: op.nom, origenTipus: "GRAVACIO", mida: blob.size };
    },
    urlMedia: (r, tipus) => r.urls[tipus] ?? null,
    ona: async (r): Promise<Ona | null> => {
      if (r.tipus === "IMATGE") return null;
      if (ones.has(r.id)) return ones.get(r.id)!;
      const hz = 20;
      const durada = r.durada ?? 10;
      const n = Math.ceil(durada * hz);
      let llavor = 0;
      for (const ch of r.id) llavor = (llavor * 31 + ch.charCodeAt(0)) >>> 0;
      const aleat = () => {
        llavor = (llavor * 1664525 + 1013904223) >>> 0;
        return llavor / 4294967296;
      };
      const pics: number[] = [];
      const musica = r.origenTipus === "BIBLIOTECA";
      for (let i = 0; i < n; i++) {
        const tRec = r.fitxerOffset + i / hz;
        const parla = !r.parla || r.parla.some(([a, b]) => tRec >= a && tRec <= b);
        let v: number;
        if (musica) v = 46 + 22 * Math.abs(Math.sin(i / 3.1)) + aleat() * 18;
        else v = parla ? 30 + aleat() * 80 * (0.5 + 0.5 * Math.abs(Math.sin(i / 4.3))) : aleat() * 10;
        pics.push(Math.min(127, Math.round(v)));
      }
      ones.set(r.id, { hz, pics });
      return { hz, pics };
    },
    sprite: (r) => {
      if (r.tipus !== "VIDEO" || !r.urls.proxy) return null;
      if (sprites.has(r.id)) return sprites.get(r.id)!;
      if (typeof document === "undefined") return null;
      const durada = r.durada ?? 10;
      const interval = Math.max(1, durada / 24);
      const nFot = Math.ceil(durada / interval);
      const cw = 96;
      const ch = Math.round((cw * (r.alcada ?? 9)) / (r.amplada ?? 16));
      const columnes = 8;
      const files = Math.ceil(nFot / columnes);
      const cv = document.createElement("canvas");
      cv.width = cw * columnes;
      cv.height = ch * files;
      const ctx = cv.getContext("2d");
      const font = new FontSintetica(r.urls.proxy.startsWith("sintetic:") ? r.urls.proxy : (specDe(r as unknown as RecursMeta) ?? "sintetic:video:x:1280x720"));
      for (let i = 0; i < nFot && ctx; i++) {
        font.seek(i * interval);
        ctx.drawImage(font.pintable as CanvasImageSource, (i % columnes) * cw, Math.floor(i / columnes) * ch, cw, ch);
      }
      const out = { url: cv.toDataURL("image/jpeg", 0.8), meta: { columnes, files, interval, cw, ch, n: nFot } };
      sprites.set(r.id, out);
      return out;
    },
  };
  return fontDades;
}
