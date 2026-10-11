"use client";

/**
 * Estat de l'edició V2: historial (desfer/refer, amb agrupació dels gestos
 * continus), autodesat amb debounce (PATCH amb `revisio`; 409 → conflicte),
 * esborrany local de seguretat i estat de desat.
 *
 * Els clips provisionals (gravacions encara no pujades: `recursId` «local:…»)
 * no s'envien mai al servidor.
 *
 * Rendiment (docs/altaveu/rendiment.md): cada pas de l'historial comparteix
 * estructura amb l'anterior (`comparteix`), l'esborrany local es desa en temps
 * mort (no a cada moviment del ratolí) i el desat envia un pedaç (`difEdicio`)
 * en lloc de l'edició sencera; si el servidor no el pot aplicar, l'envia sencera.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ErrorAmpliar, ProjecteDetall } from "@/lib/altaveu/api";
import { normalitzaEdicio, type Clip, type Edicio } from "@/lib/altaveu/edicio";
import { comparteix, difEdicio, hashJson } from "@/lib/altaveu/estructura";
import { AltaveuApiError, type FontDades } from "./dades";
import { desaEsborranyLocal, esborraEsborranyLocal, llegeixEsborranyLocal } from "./flux/magatzemLocal";

const HISTORIAL_MAX = 150;
const DEBOUNCE_MS = 900;
/** Esborrany local (localStorage/IndexedDB): com a molt un cop cada… (ms) */
const ESBORRANY_MS = 1500;
/** localStorage és síncron i té ~5 MB: per sobre d'aquesta mida només es fa servir IndexedDB */
const MAX_LOCALSTORAGE = 400_000;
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
  const pedacOk = useRef(true);
  /** la base del pedaç (desatRef) és la que té el servidor (no després de `sobreescriu`) */
  const baseValida = useRef(true);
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
    // Bucle (no un sol await): si dues crides esperaven el mateix desat (autodesat + exportar),
    // la primera que es reprèn n'engega un de nou i la segona l'ha d'esperar; si no, totes dues
    // enviaven la mateixa `revisio` i la segona rebia un 409 (conflicte fals)
    while (enCurs.current) {
      await enCurs.current.catch(() => null);
      if (conflicte.current) throw new Error("Conflicte d'edició");
      if (!pendent()) return revRef.current;
    }
    if (!pendent()) return revRef.current;
    const e = eRef.current;
    const t = titolRef.current;
    const canviaTitol = t !== desatRef.current.titol;
    setEstatDesat("desant");
    const pr = (async () => {
      try {
        const titolInput = canviaTitol ? { titol: t.trim() || "Sense títol" } : {};
        let r;
        if (e === desatRef.current.e) r = await dadesRef.current.desa(p.id, { revisio: revRef.current, ...titolInput });
        else {
          const perDesar = edicioPerDesar(e);
          // Pedaç respecte de l'última edició desada (compartició estructural: només es recorre el que ha canviat)
          const ops = dadesRef.current.mode === "api" && pedacOk.current && baseValida.current ? difEdicio(edicioPerDesar(desatRef.current.e), perDesar, 1500) : null;
          try {
            r = await dadesRef.current.desa(p.id, {
              revisio: revRef.current,
              ...(ops ? { edicioPedac: { ops, hash: hashJson(perDesar) } } : { edicio: perDesar }),
              ...titolInput,
            });
          } catch (err) {
            if (!(ops && err instanceof AltaveuApiError && err.status === 422 && err.code === "PEDAC_INVALID")) throw err;
            // El servidor no reprodueix el document: s'envia sencer (i es deixa d'intentar en aquesta sessió)
            pedacOk.current = false;
            r = await dadesRef.current.desa(p.id, { revisio: revRef.current, edicio: perDesar, ...titolInput });
          }
        }
        revRef.current = r.revisio;
        desatRef.current = { e, titol: t };
        baseValida.current = true;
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

  // Esborrany local en temps mort: serialitzar 1 MB a cada moviment del ratolí bloquejava el fil principal
  const timerEsborrany = useRef<number | null>(null);
  const escriuEsborrany = useCallback(() => {
    if (timerEsborrany.current != null) {
      window.clearTimeout(timerEsborrany.current);
      timerEsborrany.current = null;
    }
    if (!pendent()) return;
    const local: Esborrany = { revisio: revRef.current, edicio: edicioPerDesar(eRef.current), titol: titolRef.current, ts: Date.now() };
    try {
      const txt = JSON.stringify(local);
      if (txt.length <= MAX_LOCALSTORAGE) localStorage.setItem(clauEsborrany(p.id), txt);
      else localStorage.removeItem(clauEsborrany(p.id));
    } catch {
      /* quota */
    }
    desaEsborranyLocal(p.id, local);
  }, [p.id, pendent]);
  const programaEsborrany = useCallback(() => {
    if (timerEsborrany.current != null) window.clearTimeout(timerEsborrany.current);
    timerEsborrany.current = window.setTimeout(() => {
      timerEsborrany.current = null;
      const ric = (window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) ric(() => escriuEsborrany(), { timeout: 2000 });
      else escriuEsborrany();
    }, ESBORRANY_MS);
  }, [escriuEsborrany]);

  const primer = useRef(true);
  useEffect(() => {
    if (primer.current) {
      primer.current = false;
      return;
    }
    if (!editable || !pendent()) return;
    if (!conflicte.current) setEstatDesat((s) => (s === "desant" ? s : "pendent"));
    programaEsborrany();
    if (!conflicte.current) programa();
  }, [st.e, titol, p.id, pendent, programa, editable, programaEsborrany]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== "hidden" || !pendent() || !editable) return;
      escriuEsborrany();
      if (!conflicte.current) desa().catch(() => null);
    };
    const onOnline = () => pendent() && !conflicte.current && editable && programa(0);
    const onBefore = (ev: BeforeUnloadEvent) => {
      if (pendent() && editable) {
        escriuEsborrany();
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
  }, [desa, pendent, programa, editable, escriuEsborrany]);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      if (timerEsborrany.current != null) window.clearTimeout(timerEsborrany.current);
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
        // Compartició estructural: els clips sense canvis conserven la referència (historial lleuger, memo)
        const nou = comparteix(s.e, fn(s.e));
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
      baseValida.current = false;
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
