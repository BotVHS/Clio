"use client";

/**
 * Altaveu v3 (F4, F13, biblioteca; P6) — preferències de l'editor per usuari:
 * dreceres personalitzades, espais de treball (mides dels panells), mode
 * rendiment i favorits/recents de la biblioteca. Font de veritat al servidor
 * (/api/altaveu/preferencies → VideoPreferencies); localStorage només de memòria cau.
 * Magatzem de mòdul (useSyncExternalStore): el poden llegir el Reproductor
 * (resolUrl) i els components sense passar props.
 */

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { PreferenciesEditor } from "@/lib/altaveu/api";
import type { PreferenciesBiblioteca } from "@/lib/altaveu/biblioteca/preferencies";

export type Preferencies = PreferenciesEditor & { biblioteca: PreferenciesBiblioteca };
export type EspaiTreball = Preferencies["espais"][number];

const CLAU = "altaveu:v3:preferencies";
export const PREFERENCIES_DEFECTE: Preferencies = { dreceres: {}, espais: [], espaiActiu: null, modeRendiment: false, qualitatPrevisualitzacio: "auto", biblioteca: { favorits: [], recents: [] } };

function llegeixCau(): Preferencies {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(CLAU) : null;
    if (raw) return { ...PREFERENCIES_DEFECTE, ...(JSON.parse(raw) as Partial<Preferencies>) };
  } catch {
    /* sense localStorage */
  }
  return PREFERENCIES_DEFECTE;
}

let estat: Preferencies = PREFERENCIES_DEFECTE;
let iniciat = false;
let carregat: Promise<void> | null = null;
const oients = new Set<() => void>();
let pendent: Partial<Preferencies> = {};
let timer: ReturnType<typeof setTimeout> | null = null;

function emet() {
  try {
    localStorage.setItem(CLAU, JSON.stringify(estat));
  } catch {
    /* quota */
  }
  oients.forEach((f) => f());
}

function inicia() {
  if (iniciat || typeof window === "undefined") return;
  iniciat = true;
  estat = llegeixCau();
}

/** Carrega del servidor (un cop per sessió de pàgina) */
export function carregaPreferencies(): Promise<void> {
  inicia();
  if (!carregat) {
    carregat = fetch("/api/altaveu/preferencies", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { preferencies?: Preferencies } | null) => {
        if (d?.preferencies) {
          estat = { ...PREFERENCIES_DEFECTE, ...d.preferencies, ...pendent };
          emet();
        }
      })
      .catch(() => undefined);
  }
  return carregat;
}

export function preferencies(): Preferencies {
  inicia();
  return estat;
}

/** F13: mode rendiment (proxys de 360p, resolució reduïda, efectes simplificats) */
export function modeRendiment(): boolean {
  return preferencies().modeRendiment;
}

/** Qualitat de la previsualització (Auto / Completa / Mitja / Baixa) */
export function qualitatPrevisualitzacio(): Preferencies["qualitatPrevisualitzacio"] {
  return preferencies().qualitatPrevisualitzacio ?? "auto";
}

/** Desa un canvi parcial (immediat en local; al servidor amb un retard de 600 ms) */
export function desaPreferencies(canvi: Partial<Preferencies>): void {
  inicia();
  estat = { ...estat, ...canvi };
  pendent = { ...pendent, ...canvi };
  emet();
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const cos = pendent;
    pendent = {};
    timer = null;
    fetch("/api/altaveu/preferencies", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cos) }).catch(() => undefined);
  }, 600);
}

function subscriu(f: () => void): () => void {
  oients.add(f);
  return () => oients.delete(f);
}

export function usePreferencies(): Preferencies {
  return useSyncExternalStore(subscriu, preferencies, () => PREFERENCIES_DEFECTE);
}

// ─── Espais de treball (F4) ───────────────────────────────────────────────────

export const PANELLS_DEFECTE = { esq: 328, dreta: 320, timeline: 300 } as const;
export type MidesPanells = { esq: number; dreta: number; timeline: number };

/** Mides dels panells de l'espai actiu (o les per defecte) */
export function midesActives(p: Preferencies = preferencies()): MidesPanells {
  const e = p.espais.find((x) => x.id === p.espaiActiu);
  return { ...PANELLS_DEFECTE, ...((e?.panells ?? {}) as Partial<MidesPanells>) };
}

/** Desa les mides a l'espai actiu (o a «Personalitzat» si no n'hi ha cap) */
export function desaMides(m: MidesPanells): void {
  const p = preferencies();
  const id = p.espaiActiu ?? "personal";
  const ja = p.espais.find((x) => x.id === id);
  const espais = ja ? p.espais.map((x) => (x.id === id ? { ...x, panells: { ...m } } : x)) : [...p.espais, { id, nom: "Personalitzat", panells: { ...m } }];
  desaPreferencies({ espais, espaiActiu: id });
}

/**
 * Enllaça les mides dels panells de l'editor amb l'espai de treball actiu:
 * en canviar d'espai s'apliquen; en arrossegar un separador es desen (amb retard).
 */
export function useEspaiTreball(mides: MidesPanells, posa: { esq: (v: number) => void; dreta: (v: number) => void; timeline: (v: number) => void }): void {
  const p = usePreferencies();
  const actiu = p.espaiActiu ?? null;
  const posaRef = useRef(posa);
  posaRef.current = posa;
  useEffect(() => {
    void carregaPreferencies();
  }, []);
  useEffect(() => {
    const m = midesActives(preferencies());
    posaRef.current.esq(m.esq);
    posaRef.current.dreta(m.dreta);
    posaRef.current.timeline(m.timeline);
  }, [actiu, p.espais.length]);
  useEffect(() => {
    const t = setTimeout(() => {
      const ara = midesActives(preferencies());
      if (ara.esq !== mides.esq || ara.dreta !== mides.dreta || ara.timeline !== mides.timeline) desaMides(mides);
    }, 800);
    return () => clearTimeout(t);
  }, [mides.esq, mides.dreta, mides.timeline]); // eslint-disable-line react-hooks/exhaustive-deps
}
