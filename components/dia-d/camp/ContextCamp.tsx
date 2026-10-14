"use client";

/**
 * App de camp — estat compartit: dades de `jo` (amb còpia local per treballar sense connexió),
 * cua de sortida, estat de connexió i rellotge corregit amb l'hora del servidor.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DIAD_RUTES, DIAD_SONDEIG, type JoResposta, type MesaCamp, type ValorChecklist } from "@/lib/diad-contracte";
import { api, ErrorApi, transportXhr } from "./api";
import { CuaSortida } from "./CuaSortida";
import { resum as resumCua, type ElementSortida, type NouElement, type ResumCua } from "./cuaCore";
import { desaDada, esborraTotesLesDades, llegeixDada, magatzemSortida } from "./magatzem";
import { normalitzaCodiMesa, type CodiMesa } from "@/lib/diad-core";

const CLAU_JO = "jo";
const CLAU_MESA = "mesa-activa";
const CLAU_TRIADES = "meses-triades";

interface CopiaJo {
  jo: JoResposta;
  desatAt: number;
}

/** Mesa sobre la qual treballa la persona (la de l'assignació, o la que ha triat un apoderat). */
export interface MesaTreball {
  id: string;
  codi: string;
  electors: number | null;
  municipiNom: string | null;
  colegiNom: string | null;
  parts: CodiMesa | null;
  /** És la mesa de l'assignació (no triada) */
  propia: boolean;
}

export type EstatSessio = "DESCONEGUDA" | "OK" | "SENSE";

export interface ValorLocal {
  valor: ValorChecklist;
  nota: string | null;
  at: string;
  /** Encara no confirmat pel servidor */
  pendent: boolean;
}

interface ValorCamp {
  jo: JoResposta | null;
  carregant: boolean;
  error: ErrorApi | null;
  /** Les dades mostrades són la còpia local (no s'han pogut actualitzar) */
  desDeCopia: boolean;
  actualitzatAt: number | null;
  sessio: EstatSessio;
  refresca: () => Promise<void>;
  /** Hora actual corregida amb el rellotge del servidor */
  ara: () => number;
  mesaIdx: number;
  triaMesa: (i: number) => void;
  assignacio: MesaCamp | null;
  /** Respostes de checklist de la mesa activa (servidor + locals pendents) */
  checklist: Record<string, ValorLocal>;
  mesaTreball: MesaTreball | null;
  /** Apoderats: tria la mesa on actuen ara */
  triaMesaTreball: (mesaId: string | null) => void;
  tancaSessio: () => Promise<void>;
}

interface ValorCua {
  items: ElementSortida[];
  resum: ResumCua;
  online: boolean;
  /** Hi ha xarxa però el servidor no respon a temps (connexió feble o servidor saturat) */
  senseResposta: boolean;
  sessioCaducada: boolean;
  encua: (nou: NouElement) => Promise<ElementSortida>;
  espera: (id: string, ms: number) => Promise<ElementSortida | undefined>;
  reintenta: (id?: string) => Promise<void>;
  elimina: (id: string) => Promise<boolean>;
  modifica: (id: string, canvis: Partial<Pick<ElementSortida, "cos" | "url" | "etiqueta">>) => Promise<void>;
}

const CtxCamp = createContext<ValorCamp | null>(null);
const CtxCua = createContext<ValorCua | null>(null);

export function useCamp(): ValorCamp {
  const c = useContext(CtxCamp);
  if (!c) throw new Error("useCamp fora del ProveidorCamp");
  return c;
}

export function useCua(): ValorCua {
  const c = useContext(CtxCua);
  if (!c) throw new Error("useCua fora del ProveidorCamp");
  return c;
}

let cuaGlobal: CuaSortida | null = null;
function cua(): CuaSortida {
  if (!cuaGlobal) cuaGlobal = new CuaSortida({ magatzem: magatzemSortida, transport: transportXhr });
  return cuaGlobal;
}

export function ProveidorCamp({ children }: { children: ReactNode }) {
  const [jo, setJo] = useState<JoResposta | null>(null);
  const [carregant, setCarregant] = useState(true);
  const [error, setError] = useState<ErrorApi | null>(null);
  const [desDeCopia, setDesDeCopia] = useState(false);
  const [actualitzatAt, setActualitzatAt] = useState<number | null>(null);
  const [sessio, setSessio] = useState<EstatSessio>("DESCONEGUDA");
  const [desfas, setDesfas] = useState(0);
  const [mesaIdx, setMesaIdx] = useState(0);
  const [items, setItems] = useState<ElementSortida[]>([]);
  const [online, setOnline] = useState(true);
  const [senseResposta, setSenseResposta] = useState(false);
  const [triades, setTriades] = useState<Record<string, string>>({});
  const enCurs = useRef<Promise<void> | null>(null);

  // ── Cua de sortida ──
  useEffect(() => {
    const c = cua();
    const des = c.subscriu(setItems);
    void c.carrega().then(() => c.processa());
    return des;
  }, []);

  // ── Connexió ──
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      void cua().processa();
    };
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);

  const refresca = useCallback(async () => {
    if (enCurs.current) return enCurs.current;
    const p = (async () => {
      const t0 = Date.now();
      try {
        const r = await api<JoResposta>(DIAD_RUTES.public.jo);
        const t1 = Date.now();
        setDesfas(Date.parse(r.serverTime) - Math.round((t0 + t1) / 2));
        setJo(r);
        setError(null);
        setDesDeCopia(false);
        setSessio("OK");
        setOnline(true);
        setSenseResposta(false);
        setActualitzatAt(t1);
        void desaDada(CLAU_JO, { jo: r, desatAt: t1 } satisfies CopiaJo);
        void cua().processa();
      } catch (e) {
        const err = e instanceof ErrorApi ? e : new ErrorApi("Error", 0, "XARXA");
        setError(err);
        if (err.status === 401) setSessio("SENSE");
        if (err.status === 0) {
          if (navigator.onLine === false) setOnline(false);
          else setSenseResposta(true);
        }
        setDesDeCopia(true);
      } finally {
        setCarregant(false);
        enCurs.current = null;
      }
    })();
    enCurs.current = p;
    return p;
  }, []);

  // Primer: la còpia local (instantani i sense connexió); després el servidor
  useEffect(() => {
    let viu = true;
    void (async () => {
      const [copia, idx, tr] = await Promise.all([llegeixDada<CopiaJo>(CLAU_JO), llegeixDada<number>(CLAU_MESA), llegeixDada<Record<string, string>>(CLAU_TRIADES)]);
      if (tr) setTriades(tr);
      if (!viu) return;
      if (copia?.jo) {
        setJo((actual) => actual ?? copia.jo);
        setActualitzatAt((a) => a ?? copia.desatAt);
        setCarregant(false);
      }
      if (typeof idx === "number") setMesaIdx(idx);
      await refresca();
    })();
    return () => {
      viu = false;
    };
  }, [refresca]);

  // Sondeig cada 30 s amb la pestanya visible; i en tornar-hi
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void refresca();
    }, DIAD_SONDEIG.camp);
    const vis = () => {
      if (document.visibilityState === "visible") {
        void refresca();
        void cua().processa();
      }
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [refresca]);

  // Avís en sortir amb coses pendents d'enviar
  const resum = useMemo(() => resumCua(items), [items]);
  useEffect(() => {
    if (resum.pendents + resum.enviant === 0) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "Tens elements pendents d'enviar. Si surts, es mantindran en aquest dispositiu.";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [resum.pendents, resum.enviant]);

  const meses = jo?.meses ?? [];
  const idxValid = mesaIdx < meses.length ? mesaIdx : 0;
  const assignacio = meses[idxValid] ?? null;

  const triaMesa = useCallback((i: number) => {
    setMesaIdx(i);
    void desaDada(CLAU_MESA, i);
  }, []);

  const mesaTreball = useMemo<MesaTreball | null>(() => {
    if (!assignacio) return null;
    const m = assignacio.mesa;
    if (m) return { id: m.id, codi: m.codi, electors: m.electors, municipiNom: m.municipiNom, colegiNom: m.colegiNom ?? assignacio.colegi?.nom ?? null, parts: normalitzaCodiMesa(m.codi), propia: true };
    const triada = triades[assignacio.assignacioId];
    const acc = assignacio.mesesAccessibles.find((x) => x.id === triada);
    if (!acc) return null;
    return { id: acc.id, codi: acc.codi, electors: null, municipiNom: null, colegiNom: assignacio.colegi?.nom ?? null, parts: normalitzaCodiMesa(acc.codi), propia: false };
  }, [assignacio, triades]);

  const triaMesaTreball = useCallback(
    (mesaId: string | null) => {
      if (!assignacio) return;
      setTriades((t) => {
        const nou = { ...t };
        if (mesaId) nou[assignacio.assignacioId] = mesaId;
        else delete nou[assignacio.assignacioId];
        void desaDada(CLAU_TRIADES, nou);
        return nou;
      });
    },
    [assignacio]
  );

  // Checklist: el que diu el servidor + el que s'ha marcat aquí (encara que no s'hagi enviat)
  const mesaId = mesaTreball?.id ?? null;
  const checklist = useMemo(() => {
    const out: Record<string, ValorLocal> = {};
    if (!assignacio) return out;
    if (mesaTreball?.propia) for (const [k, v] of Object.entries(assignacio.checklist)) out[k] = { ...v, pendent: false };
    const locals = items.filter((e) => e.tipus === "checklist" && e.ref?.mesaId === mesaId).sort((a, b) => a.actualitzatAt - b.actualitzatAt);
    for (const e of locals) {
      const cos = e.cos as { respostes: { itemId: string; valor: ValorChecklist; nota?: string | null; respostaAt?: string }[] };
      for (const r of cos.respostes) {
        const at = r.respostaAt ?? new Date(e.actualitzatAt).toISOString();
        const srv = out[r.itemId];
        if (!srv || Date.parse(at) >= Date.parse(srv.at)) out[r.itemId] = { valor: r.valor, nota: r.nota ?? null, at, pendent: e.estat !== "ENVIAT" };
      }
    }
    return out;
  }, [assignacio, items, mesaId, mesaTreball?.propia]);

  const tancaSessio = useCallback(async () => {
    try {
      await api(DIAD_RUTES.public.sessio, { metode: "DELETE" });
    } catch {
      /* encara que falli, s'esborren les dades locals */
    }
    await cua().buida();
    await esborraTotesLesDades();
    window.location.replace("/interventor");
  }, []);

  const valorCamp = useMemo<ValorCamp>(
    () => ({
      jo,
      carregant,
      error,
      desDeCopia,
      actualitzatAt,
      sessio,
      refresca,
      ara: () => Date.now() + desfas,
      mesaIdx: idxValid,
      triaMesa,
      assignacio,
      checklist,
      mesaTreball,
      triaMesaTreball,
      tancaSessio,
    }),
    [jo, carregant, error, desDeCopia, actualitzatAt, sessio, refresca, desfas, idxValid, triaMesa, assignacio, checklist, mesaTreball, triaMesaTreball, tancaSessio]
  );

  const valorCua = useMemo<ValorCua>(
    () => ({
      items,
      resum,
      online,
      senseResposta: online && senseResposta,
      sessioCaducada: cua().pausadaPerSessio,
      encua: (n) => cua().encua(n),
      espera: (id, ms) => cua().espera(id, ms),
      reintenta: (id) => cua().reintenta(id),
      elimina: (id) => cua().elimina(id),
      modifica: (id, c) => cua().modifica(id, c),
    }),
    [items, resum, online, senseResposta]
  );

  return (
    <CtxCamp.Provider value={valorCamp}>
      <CtxCua.Provider value={valorCua}>{children}</CtxCua.Provider>
    </CtxCamp.Provider>
  );
}
