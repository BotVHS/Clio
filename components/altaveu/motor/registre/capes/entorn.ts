/**
 * Entorn de pintura del NAVEGADOR (vegeu lib/altaveu/capes/pintura/tipus.ts)
 * per als pintors de les capes P5 i del text ric: famílies CSS de les fonts
 * incloses i de les pujades (E11, `@font-face` dinàmic amb FontFace), imatges
 * dels recursos (E8) i animacions Lottie pujades (E3), carregades de manera
 * asíncrona. Quan alguna cosa acaba de carregar, `versioActius()` canvia i
 * s'avisa els oients (el Compositor i el text ric es repinten).
 */

import { FONTS, type FontId } from "@/lib/altaveu/base";
import { PESOS_FONTS } from "@/lib/altaveu/capes/pintura/comu";
import type { EntornPintura, ImatgePintable } from "@/lib/altaveu/capes/pintura/tipus";
import { analitzaLottie } from "@/lib/altaveu/capes/lottie/reproductor";
import type { AnimacioLottie } from "@/lib/altaveu/capes/lottie/tipus";
import { familiaCss, fontActiuInfo, registraFontActiu, type MetadadesFont } from "@/lib/altaveu/grafics/fonts";

let versio = 0;
const oients = new Set<() => void>();

function avisa(): void {
  versio++;
  oients.forEach((f) => {
    try {
      f();
    } catch {
      /* un oient trencat no atura els altres */
    }
  });
}

/** Canvia cada cop que carrega una imatge, una font o un Lottie */
export function versioActius(): number {
  return versio;
}

export function escoltaActius(f: () => void): () => void {
  oients.add(f);
  return () => {
    oients.delete(f);
  };
}

// ─── Recursos (imatges) ───────────────────────────────────────────────────────

type ResolUrl = (recursId: string, tipus: "imatge" | "video") => string | null;
let resolUrl: ResolUrl = () => null;

/** L'editor hi posa com es resol l'URL d'un recurs (proxy o original) */
export function configuraUrlsRecursos(f: ResolUrl): void {
  resolUrl = f;
  // Els recursos que encara no tenien URL (o fallaven) es tornen a provar
  for (const [id, e] of Array.from(imatges.entries())) if (e === "error") imatges.delete(id);
  avisa();
}

export function urlRecurs(recursId: string, tipus: "imatge" | "video"): string | null {
  return resolUrl(recursId, tipus);
}

const imatges = new Map<string, HTMLImageElement | "error">();

function imatge(recursId: string): ImatgePintable | null {
  const e = imatges.get(recursId);
  if (e === "error") return null;
  if (e) return e.complete && e.naturalWidth > 0 ? e : null;
  if (typeof Image === "undefined") return null;
  const url = resolUrl(recursId, "imatge");
  if (!url) return null;
  const im = new Image();
  im.decoding = "async";
  im.onload = () => avisa();
  im.onerror = () => {
    imatges.set(recursId, "error");
    // Potser encara s'està preparant: es torna a provar més tard
    setTimeout(() => {
      if (imatges.get(recursId) === "error") imatges.delete(recursId);
    }, 10_000);
  };
  im.src = url;
  imatges.set(recursId, im);
  return null;
}

// ─── Lottie pujats ────────────────────────────────────────────────────────────

const lotties = new Map<string, AnimacioLottie | "carregant" | "error">();

function lottie(actiuId: string): AnimacioLottie | null {
  const e = lotties.get(actiuId);
  if (e && e !== "carregant" && e !== "error") return e;
  if (!e && typeof fetch !== "undefined" && /^[A-Za-z0-9_-]{1,64}$/.test(actiuId)) {
    lotties.set(actiuId, "carregant");
    fetch(`/api/altaveu/actius/${actiuId}/fitxer`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => {
        lotties.set(actiuId, analitzaLottie(j).anim);
        avisa();
      })
      .catch(() => lotties.set(actiuId, "error"));
  }
  return null;
}

// ─── Fonts pujades (E11) ──────────────────────────────────────────────────────

const fonts = new Map<string, "carregant" | "llesta" | "error">();

/** Carrega (un cop) una font pujada amb FontFace i la registra */
export function carregaFontActiu(id: string, meta?: Partial<MetadadesFont> | null): void {
  if (fonts.has(id) || typeof document === "undefined" || typeof FontFace === "undefined" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return;
  fonts.set(id, "carregant");
  const url = `/api/altaveu/actius/${id}/fitxer`;
  (async () => {
    let m = meta;
    if (!m?.pes) {
      const r = await fetch(`/api/altaveu/actius/${id}`).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      m = (r?.actiu?.dades ?? null) as Partial<MetadadesFont> | null;
    }
    const pes = m?.pes ?? 400;
    const ff = new FontFace(familiaCss(id), `url(${url})`, { weight: String(pes), display: "swap" });
    await ff.load();
    (document.fonts as unknown as { add: (f: FontFace) => void }).add(ff);
    registraFontActiu({ id, url, format: m?.format ?? "ttf", familia: m?.familia ?? familiaCss(id), subfamilia: m?.subfamilia ?? "", pes, factorAss: m?.factorAss ?? 1.2 });
    fonts.set(id, "llesta");
    avisa();
  })().catch(() => fonts.set(id, "error"));
}

export function fontActiuLlesta(id: string | null | undefined): boolean {
  if (!id) return false;
  if (fonts.get(id) === "llesta") return true;
  carregaFontActiu(id);
  return false;
}

function familia(font: FontId, actiu?: string | null): string {
  const f = FONTS[font] ?? FONTS.inter;
  const base = `"${f.familia}", ${f.reserva}`;
  return actiu && fontActiuLlesta(actiu) ? `"${familiaCss(actiu)}", ${base}` : base;
}

function pesos(font: FontId, actiu?: string | null): number[] {
  const info = actiu && fonts.get(actiu) === "llesta" ? fontActiuInfo(actiu) : undefined;
  return info ? [info.pes] : (PESOS_FONTS[font] ?? [400]);
}

/** Família CSS per a un estil (els textos DOM i els subtítols de CapaGrafics) */
export function familiaEstil(font: FontId, actiu?: string | null): string {
  return familia(font, actiu);
}

export const ENTORN_NAVEGADOR: EntornPintura = { familia, pesos, imatge, lottie };

// Quan les fonts del document acaben de carregar (fonts.css), cal repintar els llenços
if (typeof document !== "undefined" && document.fonts && "addEventListener" in document.fonts) {
  document.fonts.addEventListener("loadingdone", () => avisa());
}
