"use client";

/**
 * Estat de l'edició: historial (desfer/refer amb agrupació dels gestos
 * continus), desat automàtic amb debounce (PATCH amb `revisio`; 409 → conflicte),
 * esborrany local de seguretat i estat «Desat / Desant… / Sense connexió».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ClipDetall, EdicioClip } from "@/lib/altaveu";
import { AltaveuApiError, useAltaveuMutacions } from "../useAltaveu";

const HISTORIAL_MAX = 100;
const DEBOUNCE_MS = 800;
/** Canvis amb la mateixa clau dins d'aquest temps es fusionen en un sol pas */
const AGRUPA_MS = 1200;

interface Pas {
  e: EdicioClip;
  etiqueta: string;
}

export type EstatDesat = "desat" | "pendent" | "desant" | "offline" | "error" | "conflicte";

interface Esborrany {
  revisio: number;
  edicio: EdicioClip;
  titol?: string | null;
  ts: number;
}

const clauEsborrany = (id: string) => `altaveu:esborrany:${id}`;

export interface EdicioApi {
  edicio: EdicioClip;
  titol: string;
  /** Aplica un canvi. `clau`: els canvis seguits amb la mateixa clau es fusionen (arrossegar, lliscadors). */
  canvia: (etiqueta: string, fn: (e: EdicioClip) => EdicioClip, clau?: string) => void;
  /** Tanca l'agrupació en curs (en deixar anar un gest) */
  tancaGrup: () => void;
  setTitol: (t: string) => void;
  desfes: () => string | null;
  refes: () => string | null;
  potDesfer: boolean;
  potRefer: boolean;
  etiquetaDesfer: string | null;
  etiquetaRefer: string | null;
  estatDesat: EstatDesat;
  errorDesat: string | null;
  /** Desa ara (abans d'exportar). Retorna la revisió desada. */
  desaAra: () => Promise<number>;
  revisio: () => number;
  /** Substitueix l'edició per la del servidor (conflicte → recarrega) */
  reinicia: (clip: ClipDetall) => void;
  /** Força desar la versió local sobre una revisió nova del servidor */
  sobreescriu: (revisio: number) => void;
  esborrany: Esborrany | null;
  recuperaEsborrany: () => void;
  descartaEsborrany: () => void;
}

export function useEdicio(clip: ClipDetall): EdicioApi {
  const { desar } = useAltaveuMutacions();
  const [st, setSt] = useState<{ e: EdicioClip; past: Pas[]; future: Pas[] }>(() => ({ e: clip.edicio, past: [], future: [] }));
  const [titol, setTitolState] = useState(clip.titol ?? "");
  const [estatDesat, setEstatDesat] = useState<EstatDesat>("desat");
  const [errorDesat, setErrorDesat] = useState<string | null>(null);
  const revRef = useRef(clip.revisio);
  const ultimaClau = useRef<{ clau: string | null; ts: number }>({ clau: null, ts: 0 });
  const eRef = useRef(st.e);
  eRef.current = st.e;
  const titolRef = useRef(titol);
  titolRef.current = titol;
  const desatRef = useRef<{ e: EdicioClip; titol: string }>({ e: clip.edicio, titol: clip.titol ?? "" });
  const enCurs = useRef<Promise<number> | null>(null);
  const timer = useRef<number | null>(null);
  const conflicte = useRef(false);
  const desarRef = useRef(desar);
  desarRef.current = desar;

  // Esborrany d'una sessió anterior (mateixa revisió i diferent del servidor)
  const [esborrany, setEsborrany] = useState<Esborrany | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(clauEsborrany(clip.id));
      if (!raw) return;
      const d = JSON.parse(raw) as Esborrany;
      if (d.revisio === clip.revisio && JSON.stringify(d.edicio) !== JSON.stringify(clip.edicio)) setEsborrany(d);
      else localStorage.removeItem(clauEsborrany(clip.id));
    } catch {
      /* sense localStorage */
    }
    // Només en obrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pendent = useCallback(() => eRef.current !== desatRef.current.e || titolRef.current !== desatRef.current.titol, []);

  const desa = useCallback(async (): Promise<number> => {
    if (conflicte.current) throw new Error("Conflicte d'edició");
    if (enCurs.current) {
      await enCurs.current.catch(() => null);
      if (!pendent()) return revRef.current;
    }
    if (!pendent()) return revRef.current;
    const e = eRef.current;
    const t = titolRef.current;
    const canviaTitol = t !== desatRef.current.titol;
    setEstatDesat("desant");
    const p = (async () => {
      try {
        const r = await desarRef.current.mutateAsync({
          id: clip.id,
          revisio: revRef.current,
          ...(e !== desatRef.current.e ? { edicio: e } : {}),
          ...(canviaTitol ? { titol: t.trim() || null } : {}),
        });
        revRef.current = r.revisio;
        desatRef.current = { e, titol: t };
        setErrorDesat(null);
        if (pendent()) {
          setEstatDesat("pendent");
        } else {
          setEstatDesat("desat");
          try {
            localStorage.removeItem(clauEsborrany(clip.id));
          } catch {
            /* res */
          }
        }
        return r.revisio;
      } catch (err) {
        if (err instanceof AltaveuApiError && err.status === 409) {
          conflicte.current = true;
          setEstatDesat("conflicte");
        } else if (typeof navigator !== "undefined" && !navigator.onLine) {
          setEstatDesat("offline");
        } else {
          setEstatDesat("error");
          setErrorDesat(err instanceof Error ? err.message : "No s'ha pogut desar");
        }
        throw err;
      } finally {
        enCurs.current = null;
      }
    })();
    enCurs.current = p;
    return p;
  }, [clip.id, pendent]);

  const programa = useCallback(
    (ms = DEBOUNCE_MS) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        desa()
          .then(() => {
            if (pendent()) programa();
          })
          .catch(() => {
            // Reintent automàtic en errors transitoris
            if (!conflicte.current) timer.current = window.setTimeout(() => programa(0), 5000);
          });
      }, ms);
    },
    [desa, pendent],
  );

  // Cada canvi: esborrany local + desat programat
  const primer = useRef(true);
  useEffect(() => {
    if (primer.current) {
      primer.current = false;
      return;
    }
    if (!pendent()) return;
    if (!conflicte.current) setEstatDesat((s) => (s === "desant" ? s : "pendent"));
    try {
      localStorage.setItem(clauEsborrany(clip.id), JSON.stringify({ revisio: revRef.current, edicio: st.e, titol, ts: Date.now() } satisfies Esborrany));
    } catch {
      /* quota */
    }
    if (!conflicte.current) programa();
  }, [st.e, titol, clip.id, pendent, programa]);

  // Desa en amagar la pàgina (mòbil) i en recuperar la connexió
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && pendent() && !conflicte.current) desa().catch(() => null);
    };
    const onOnline = () => pendent() && !conflicte.current && programa(0);
    const onBefore = (ev: BeforeUnloadEvent) => {
      if (pendent()) {
        ev.preventDefault();
        ev.returnValue = "";
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onBefore);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onBefore);
    };
  }, [desa, pendent, programa]);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const canvia = useCallback((etiqueta: string, fn: (e: EdicioClip) => EdicioClip, clau?: string) => {
    const ara = Date.now();
    const fusiona = !!clau && ultimaClau.current.clau === clau && ara - ultimaClau.current.ts < AGRUPA_MS;
    ultimaClau.current = { clau: clau ?? null, ts: ara };
    setSt((s) => {
      const nou = fn(s.e);
      if (nou === s.e) return s;
      const past = fusiona && s.past.length ? s.past : [...s.past, { e: s.e, etiqueta }].slice(-HISTORIAL_MAX);
      return { e: nou, past, future: [] };
    });
  }, []);

  const tancaGrup = useCallback(() => {
    ultimaClau.current = { clau: null, ts: 0 };
  }, []);

  const desfes = useCallback(() => {
    const ultim = st.past[st.past.length - 1];
    if (!ultim) return null;
    tancaGrup();
    setSt((s) => {
      const p = s.past[s.past.length - 1];
      if (!p) return s;
      return { e: p.e, past: s.past.slice(0, -1), future: [{ e: s.e, etiqueta: p.etiqueta }, ...s.future] };
    });
    return ultim.etiqueta;
  }, [st.past, tancaGrup]);

  const refes = useCallback(() => {
    const seg = st.future[0];
    if (!seg) return null;
    tancaGrup();
    setSt((s) => {
      const f = s.future[0];
      if (!f) return s;
      return { e: f.e, past: [...s.past, { e: s.e, etiqueta: f.etiqueta }], future: s.future.slice(1) };
    });
    return seg.etiqueta;
  }, [st.future, tancaGrup]);

  const desaAra = useCallback(async () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
    return desa();
  }, [desa]);

  const reinicia = useCallback((c: ClipDetall) => {
    conflicte.current = false;
    revRef.current = c.revisio;
    desatRef.current = { e: c.edicio, titol: c.titol ?? "" };
    eRef.current = c.edicio;
    setSt({ e: c.edicio, past: [], future: [] });
    setTitolState(c.titol ?? "");
    setEstatDesat("desat");
    setErrorDesat(null);
    try {
      localStorage.removeItem(clauEsborrany(c.id));
    } catch {
      /* res */
    }
  }, []);

  const sobreescriu = useCallback(
    (revisio: number) => {
      conflicte.current = false;
      revRef.current = revisio;
      // Força que tot es consideri pendent
      desatRef.current = { e: { ...desatRef.current.e }, titol: `${desatRef.current.titol}\u0000` };
      setEstatDesat("pendent");
      programa(0);
    },
    [programa],
  );

  const recuperaEsborrany = useCallback(() => {
    if (!esborrany) return;
    canvia("Recupera els canvis no desats", () => esborrany.edicio);
    if (esborrany.titol != null) setTitolState(esborrany.titol);
    setEsborrany(null);
  }, [esborrany, canvia]);

  const descartaEsborrany = useCallback(() => {
    setEsborrany(null);
    try {
      localStorage.removeItem(clauEsborrany(clip.id));
    } catch {
      /* res */
    }
  }, [clip.id]);

  return useMemo(
    () => ({
      edicio: st.e,
      titol,
      canvia,
      tancaGrup,
      setTitol: setTitolState,
      desfes,
      refes,
      potDesfer: st.past.length > 0,
      potRefer: st.future.length > 0,
      etiquetaDesfer: st.past[st.past.length - 1]?.etiqueta ?? null,
      etiquetaRefer: st.future[0]?.etiqueta ?? null,
      estatDesat,
      errorDesat,
      desaAra,
      revisio: () => revRef.current,
      reinicia,
      sobreescriu,
      esborrany,
      recuperaEsborrany,
      descartaEsborrany,
    }),
    [st, titol, canvia, tancaGrup, desfes, refes, estatDesat, errorDesat, desaAra, reinicia, sobreescriu, esborrany, recuperaEsborrany, descartaEsborrany],
  );
}
