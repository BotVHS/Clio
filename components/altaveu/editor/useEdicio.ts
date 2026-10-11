"use client";

/**
 * Estat de l'edició V2: historial (desfer/refer, amb agrupació dels gestos
 * continus), autodesat amb debounce (PATCH amb `revisio`; 409 → conflicte),
 * esborrany local de seguretat i estat de desat.
 *
 * Els clips provisionals (gravacions encara no pujades: `recursId` «local:…»)
 * no s'envien mai al servidor.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorAmpliar, ProjecteDetall } from "@/lib/altaveu/api";
import { normalitzaEdicio, type Clip, type Edicio } from "@/lib/altaveu/edicio";
import { AltaveuApiError, type FontDades } from "./dades";
import { desaEsborranyLocal, esborraEsborranyLocal, llegeixEsborranyLocal } from "./flux/magatzemLocal";

const HISTORIAL_MAX = 150;
const DEBOUNCE_MS = 900;
/** Canvis amb la mateixa clau dins d'aquest temps es fusionen en un sol pas */
const AGRUPA_MS = 1200;

interface Pas {
  e: Edicio;
  etiqueta: string;
}

export type EstatDesat = "desat" | "pendent" | "desant" | "offline" | "error" | "conflicte";

interface Esborrany {
  revisio: number;
  edicio: Edicio;
  titol?: string | null;
  ts: number;
}

const clauEsborrany = (id: string) => `altaveu:v2:esborrany:${id}`;

export const PREFIX_LOCAL = "local:";

/** Treu els clips provisionals (recursos locals) abans d'enviar l'edició */
export function edicioPerDesar(e: Edicio): Edicio {
  const local = (c: Clip) => "recursId" in c && typeof c.recursId === "string" && c.recursId.startsWith(PREFIX_LOCAL);
  if (!e.pistes.some((p) => (p.clips as Clip[]).some(local))) return e;
  return normalitzaEdicio({ ...e, pistes: e.pistes.map((p) => ({ ...p, clips: (p.clips as Clip[]).filter((c) => !local(c)) })) as Edicio["pistes"] });
}

export interface EdicioApi {
  edicio: Edicio;
  titol: string;
  /** Aplica un canvi. `clau`: els canvis seguits amb la mateixa clau es fusionen (arrossegar, lliscadors). */
  canvia: (etiqueta: string, fn: (e: Edicio) => Edicio, clau?: string) => void;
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
  /** Error 422 «cal ampliar» del servidor */
  ampliar: ErrorAmpliar | null;
  desaAra: () => Promise<number>;
  revisio: () => number;
  /** Substitueix l'edició per la del servidor (conflicte → recarrega) */
  reinicia: (p: ProjecteDetall) => void;
  /** Força desar la versió local sobre la revisió nova del servidor */
  sobreescriu: (revisio: number) => void;
  esborrany: Esborrany | null;
  recuperaEsborrany: () => void;
  descartaEsborrany: () => void;
}

export function useEdicio(p: ProjecteDetall, dades: FontDades, editable: boolean): EdicioApi {
  const [st, setSt] = useState<{ e: Edicio; past: Pas[]; future: Pas[] }>(() => ({ e: p.edicio, past: [], future: [] }));
  const [titol, setTitolState] = useState(p.titol ?? "");
  const [estatDesat, setEstatDesat] = useState<EstatDesat>("desat");
  const [errorDesat, setErrorDesat] = useState<string | null>(null);
  const [ampliar, setAmpliar] = useState<ErrorAmpliar | null>(null);
  const revRef = useRef(p.revisio);
  const ultimaClau = useRef<{ clau: string | null; ts: number }>({ clau: null, ts: 0 });
  const eRef = useRef(st.e);
  eRef.current = st.e;
  const titolRef = useRef(titol);
  titolRef.current = titol;
  const desatRef = useRef<{ e: Edicio; titol: string }>({ e: p.edicio, titol: p.titol ?? "" });
  const enCurs = useRef<Promise<number> | null>(null);
  const timer = useRef<number | null>(null);
  const conflicte = useRef(false);
  const dadesRef = useRef(dades);
  dadesRef.current = dades;

  const [esborrany, setEsborrany] = useState<Esborrany | null>(null);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(clauEsborrany(p.id));
      if (raw) {
        const d = JSON.parse(raw) as Esborrany;
        if (d.revisio === p.revisio && JSON.stringify(d.edicio) !== JSON.stringify(p.edicio)) setEsborrany(d);
        else localStorage.removeItem(clauEsborrany(p.id));
        return;
      }
    } catch {
      /* sense localStorage */
    }
    // v3 (F8, P6): còpia a IndexedDB (edicions grans, sense connexió, navegador tancat)
    void llegeixEsborranyLocal(p.id).then((d) => {
      if (d && d.revisio === p.revisio && JSON.stringify(d.edicio) !== JSON.stringify(p.edicio)) setEsborrany(d);
      else if (d) esborraEsborranyLocal(p.id);
    });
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
    const pr = (async () => {
      try {
        const r = await dadesRef.current.desa(p.id, {
          revisio: revRef.current,
          ...(e !== desatRef.current.e ? { edicio: edicioPerDesar(e) } : {}),
          ...(canviaTitol ? { titol: t.trim() || "Sense títol" } : {}),
        });
        revRef.current = r.revisio;
        desatRef.current = { e, titol: t };
        setErrorDesat(null);
        setAmpliar(null);
        if (pendent()) setEstatDesat("pendent");
        else {
          setEstatDesat("desat");
          try {
            localStorage.removeItem(clauEsborrany(p.id));
          } catch {
            /* res */
          }
          esborraEsborranyLocal(p.id);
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
          const cos = err instanceof AltaveuApiError ? err.body : undefined;
          if (cos && cos.cal === "ampliar") {
            setAmpliar(cos as unknown as ErrorAmpliar);
            setErrorDesat("Cal ampliar el material d'un mitjà");
          } else if (cos && cos.codi === "AMBIT_INCOMPATIBLE") setErrorDesat("No es poden barrejar mitjans de dos municipis");
          else setErrorDesat(err instanceof Error ? err.message : "No s'ha pogut desar");
        }
        throw err;
      } finally {
        enCurs.current = null;
      }
    })();
    enCurs.current = pr;
    return pr;
  }, [p.id, pendent]);

  const programa = useCallback(
    (ms = DEBOUNCE_MS) => {
      if (timer.current) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        desa()
          .then(() => {
            if (pendent()) programa();
          })
          .catch((err) => {
            // Reintent automàtic en errors transitoris (no en 4xx de validació)
            const validacio = err instanceof AltaveuApiError && err.status >= 400 && err.status < 500;
            if (!conflicte.current && !validacio) timer.current = window.setTimeout(() => programa(0), 5000);
          });
      }, ms);
    },
    [desa, pendent],
  );

  const primer = useRef(true);
  useEffect(() => {
    if (primer.current) {
      primer.current = false;
      return;
    }
    if (!editable || !pendent()) return;
    if (!conflicte.current) setEstatDesat((s) => (s === "desant" ? s : "pendent"));
    const local: Esborrany = { revisio: revRef.current, edicio: edicioPerDesar(st.e), titol, ts: Date.now() };
    try {
      localStorage.setItem(clauEsborrany(p.id), JSON.stringify(local));
    } catch {
      /* quota */
    }
    desaEsborranyLocal(p.id, local);
    if (!conflicte.current) programa();
  }, [st.e, titol, p.id, pendent, programa, editable]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden" && pendent() && !conflicte.current && editable) desa().catch(() => null);
    };
    const onOnline = () => pendent() && !conflicte.current && editable && programa(0);
    const onBefore = (ev: BeforeUnloadEvent) => {
      if (pendent() && editable) {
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
  }, [desa, pendent, programa, editable]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );

  const canvia = useCallback(
    (etiqueta: string, fn: (e: Edicio) => Edicio, clau?: string) => {
      if (!editable) return;
      const ara = Date.now();
      const fusiona = !!clau && ultimaClau.current.clau === clau && ara - ultimaClau.current.ts < AGRUPA_MS;
      ultimaClau.current = { clau: clau ?? null, ts: ara };
      setSt((s) => {
        const nou = fn(s.e);
        if (nou === s.e) return s;
        const past = fusiona && s.past.length ? s.past : [...s.past, { e: s.e, etiqueta }].slice(-HISTORIAL_MAX);
        return { e: nou, past, future: [] };
      });
    },
    [editable],
  );

  const tancaGrup = useCallback(() => {
    ultimaClau.current = { clau: null, ts: 0 };
  }, []);

  const desfes = useCallback(() => {
    const ultim = st.past[st.past.length - 1];
    if (!ultim) return null;
    tancaGrup();
    setSt((s) => {
      const pp = s.past[s.past.length - 1];
      if (!pp) return s;
      return { e: pp.e, past: s.past.slice(0, -1), future: [{ e: s.e, etiqueta: pp.etiqueta }, ...s.future] };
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

  const reinicia = useCallback((pd: ProjecteDetall) => {
    conflicte.current = false;
    revRef.current = pd.revisio;
    desatRef.current = { e: pd.edicio, titol: pd.titol ?? "" };
    eRef.current = pd.edicio;
    setSt({ e: pd.edicio, past: [], future: [] });
    setTitolState(pd.titol ?? "");
    setEstatDesat("desat");
    setErrorDesat(null);
    try {
      localStorage.removeItem(clauEsborrany(pd.id));
    } catch {
      /* res */
    }
    esborraEsborranyLocal(pd.id);
  }, []);

  const sobreescriu = useCallback(
    (revisio: number) => {
      conflicte.current = false;
      revRef.current = revisio;
      desatRef.current = { e: { ...desatRef.current.e }, titol: `${desatRef.current.titol}\u0000` };
      setEstatDesat("pendent");
      programa(0);
    },
    [programa],
  );

  const recuperaEsborrany = useCallback(() => {
    if (!esborrany) return;
    canvia("Recupera els canvis no desats", () => normalitzaEdicio(esborrany.edicio));
    if (esborrany.titol != null) setTitolState(esborrany.titol);
    setEsborrany(null);
  }, [esborrany, canvia]);

  const descartaEsborrany = useCallback(() => {
    setEsborrany(null);
    try {
      localStorage.removeItem(clauEsborrany(p.id));
    } catch {
      /* res */
    }
    esborraEsborranyLocal(p.id);
  }, [p.id]);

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
      ampliar,
      desaAra,
      revisio: () => revRef.current,
      reinicia,
      sobreescriu,
      esborrany,
      recuperaEsborrany,
      descartaEsborrany,
    }),
    [st, titol, canvia, tancaGrup, desfes, refes, estatDesat, errorDesat, ampliar, desaAra, reinicia, sobreescriu, esborrany, recuperaEsborrany, descartaEsborrany],
  );
}
