"use client";

/**
 * Editor d'Altaveu v2 (docs/altaveu/v2-pla.md §10-11): carrega el projecte,
 * crea el reproductor (motor de previsualització), l'edició amb historial i
 * autodesat, i munta la disposició d'escriptori (NLE dens) o de mòbil.
 * Estats: carregant (esquelet), error (amb «Torna-ho a provar»), conflicte,
 * esborrany local, mitjans en preparació.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { aRecursMeta, type ProjecteDetall, type RecursDetall } from "@/lib/altaveu/api";
import type { FormatClip } from "@/lib/altaveu/base";
import type { LimitsDe } from "@/lib/altaveu/accions-edicio";
import type { RecursMeta } from "@/lib/altaveu/escena";
import { useRutaAltaveu } from "../AltaveuApp";
import { Reproductor } from "../motor/Reproductor";
import { BarraSuperior, DialegDreceres } from "./BarraSuperior";
import { AltaveuApiError, triaDades, type FontDades } from "./dades";
import { EditorProvider, useEditor, type EditorCtxValue, type Eina } from "./EditorContext";
import { FranjaBloqueig } from "./colaboracio/FranjaBloqueig";
import { useBloqueig } from "./colaboracio/useBloqueig";
import { Inspector } from "./inspector/Inspector";
import { useOperacions } from "./operacions";
import { DialegComprovacio, DialegExacta, DialegExporta, useExportacions } from "./Sortida";
import { Timeline } from "./timeline/Timeline";
import { useDreceres } from "./useDreceres";
import { useEdicio, type EdicioApi } from "./useEdicio";
import { modeRendiment, qualitatPrevisualitzacio, useEspaiTreball, usePreferencies } from "./flux/preferencies";
import { esDispositiuFeble, infoDispositiu, triaUrlVideo } from "../motor/Qualitat";
import { DIALEGS, PESTANYES_ESQUERRA } from "./registre";
import { SEQUENCIA_PRINCIPAL, normalitzaEdicio, trobaSequencia, vistaSequencia } from "@/lib/altaveu/edicio";
import { desaVistaAmbSequencies } from "@/lib/altaveu/accions/sequencies";
import { BotoText, FOCUS, Pestanyes, Separador } from "./ui";
import { diferit } from "./registre/diferit";

// Rendiment: la disposició de mòbil i la gravació de veu en off es carreguen a demanda
const EditorMobil = diferit(() => import("./mobil/EditorMobil").then((m) => m.EditorMobil));
const VeuEnOff = diferit(() => import("./gravacio/VeuEnOff").then((m) => m.VeuEnOff));
import { Transport } from "./visor/Transport";
import { Visor } from "./visor/Visor";

// ─── Càrrega ──────────────────────────────────────────────────────────────────

type Carrega = { estat: "carregant" } | { estat: "error"; status: number; missatge: string } | { estat: "llest"; p: ProjecteDetall; dades: FontDades };

export function EditorAltaveu({ id, mock: mockProp }: { id: string; mock?: boolean }) {
  const params = useSearchParams();
  const mock = mockProp ?? params?.get("mock") === "1";
  const [c, setC] = useState<Carrega>({ estat: "carregant" });
  const [intent, setIntent] = useState(0);
  useEffect(() => {
    let viu = true;
    setC({ estat: "carregant" });
    (async () => {
      try {
        const dades = await triaDades(mock);
        const p = await dades.carrega(id);
        if (viu) setC({ estat: "llest", p, dades });
      } catch (err) {
        if (!viu) return;
        const status = err instanceof AltaveuApiError ? err.status : 0;
        setC({ estat: "error", status, missatge: err instanceof Error ? err.message : "Error desconegut" });
      }
    })();
    return () => {
      viu = false;
    };
  }, [id, mock, intent]);

  return (
    <div className="fixed inset-0 z-[60] bg-studio-0 text-studio-text font-sans antialiased [color-scheme:dark] text-[12px]">
      {c.estat === "carregant" && <Esquelet />}
      {c.estat === "error" && <ErrorCarrega status={c.status} missatge={c.missatge} onReintenta={() => setIntent((i) => i + 1)} />}
      {c.estat === "llest" && <EditorCarregat key={c.p.id} projecte={c.p} dades={c.dades} />}
    </div>
  );
}

function Esquelet() {
  return (
    <div className="h-full flex flex-col" aria-busy="true" aria-label="Carregant l'editor">
      <div className="h-40 bg-studio-2 border-b border-studio-line flex items-center px-12 gap-8">
        <span className="w-[180px] h-12 rounded-[2px] bg-studio-3 motion-safe:animate-pulse" />
        <span className="flex-1" />
        <span className="w-[72px] h-28 rounded-[4px] bg-studio-3" />
      </div>
      <div className="flex-1 min-h-0 flex">
        <div className="hidden lg:block w-[320px] border-r border-studio-line bg-studio-1" />
        <div className="flex-1 flex items-center justify-center">
          <span className="w-[200px] aspect-[9/16] bg-studio-1 motion-safe:animate-pulse" />
        </div>
        <div className="hidden lg:block w-[320px] border-l border-studio-line bg-studio-1" />
      </div>
      <div className="h-[260px] border-t border-studio-line bg-studio-1 p-12 space-y-8">
        {[0, 1, 2].map((i) => (
          <span key={i} className="block h-24 rounded-[2px] bg-studio-2 motion-safe:animate-pulse" style={{ width: `${70 - i * 15}%` }} />
        ))}
      </div>
    </div>
  );
}

function ErrorCarrega({ status, missatge, onReintenta }: { status: number; missatge: string; onReintenta: () => void }) {
  const ruta = useRutaAltaveu();
  const noTrobat = status === 404 || status === 403;
  return (
    <div className="h-full flex items-center justify-center p-24">
      <div className="max-w-[360px] text-center space-y-8" role="alert">
        <p className="text-[14px] font-medium text-studio-text">{noTrobat ? "No s'ha trobat el projecte" : "No s'ha pogut obrir el projecte"}</p>
        <p className="text-[12px] text-studio-text-2">{noTrobat ? "Pot ser que s'hagi eliminat o que no hi tinguis accés." : missatge}</p>
        <div className="flex justify-center gap-8 pt-4">
          <Link href={ruta("")} className={`h-28 px-12 inline-flex items-center rounded-[4px] text-[12px] text-studio-text-2 hover:text-studio-text hover:bg-studio-4 ${FOCUS}`}>
            Torna a Altaveu
          </Link>
          {!noTrobat && (
            <button type="button" onClick={onReintenta} className={`h-28 px-12 rounded-[4px] bg-accent-fill hover:bg-accent-fill-hover text-white text-[12px] font-medium ${FOCUS}`}>
              Torna-ho a provar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Editor ───────────────────────────────────────────────────────────────────

function useEsMobil(): boolean {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return m;
}

function EditorCarregat({ projecte, dades }: { projecte: ProjecteDetall; dades: FontDades }) {
  const mobil = useEsMobil();
  // v3 (G4, P7): bloqueig suau; si una altra sessió edita, mode lectura
  const bloqueig = useBloqueig(projecte.id, { actiu: dades.mode === "api", potEditar: projecte.permisos.editar });
  const editable = projecte.permisos.editar && !bloqueig.lectura;
  const edBase = useEdicio(projecte, dades, editable);
  // v3 (C10/C4): l'editor treballa sobre la vista de la seqüència activa
  const [sequenciaActiva, setSequenciaActiva] = useState<string>(SEQUENCIA_PRINCIPAL);
  const ed = useLentSequencia(edBase, sequenciaActiva);
  const [extra, setExtra] = useState<Map<string, RecursDetall>>(new Map());
  const blobs = useRef(new Map<string, string>());
  const recursos = useMemo(() => {
    const m = new Map<string, RecursDetall>();
    for (const r of projecte.recursos) m.set(r.id, r);
    extra.forEach((r, k) => m.set(k, r));
    return m;
  }, [projecte.recursos, extra]);
  const recursosRef = useRef(recursos);
  recursosRef.current = recursos;
  const metes = useMemo(() => {
    const m = new Map<string, RecursMeta>();
    recursos.forEach((r, k) => m.set(k, aRecursMeta(r)));
    return m;
  }, [recursos]);
  const limits: LimitsDe = useCallback(
    (id: string) => {
      const r = metes.get(id);
      if (!r) return null;
      if (r.origenInici != null && r.origenFi != null) return { inici: r.origenInici, fi: r.origenFi };
      if (r.durada != null) return { inici: r.fitxerOffset, fi: r.fitxerOffset + r.durada };
      return null;
    },
    [metes],
  );

  const mobilRef = useRef(mobil);
  mobilRef.current = mobil;
  // El reproductor es crea en un efecte (en mode estricte, React munta, desmunta i torna a muntar)
  const [rep, setRep] = useState<Reproductor | null>(null);
  useEffect(() => {
    const r: Reproductor = new Reproductor({
      mobil: window.matchMedia("(max-width: 1023px)").matches,
      // Tria de fitxer per qualitat (docs/altaveu/rendiment.md, «Qualitat»)
      resolUrl: (id, tipus, qualitat): string | null => {
        const b = blobs.current.get(id);
        if (b) return b;
        const rr = recursosRef.current.get(id);
        if (!rr) return null;
        if (tipus === "imatge") return dades.urlMedia(rr, "proxy-imatge") ?? dades.urlMedia(rr, "imatge");
        if (rr.tipus === "AUDIO") return dades.urlMedia(rr, "font") ?? dades.urlMedia(rr, "proxy");
        return triaUrlVideo((t) => dades.urlMedia(rr, t), {
          qualitat: qualitat ?? "reproduccio",
          mode: qualitatPrevisualitzacio(),
          rendiment: modeRendiment(),
          mobil: mobilRef.current,
          // Auto: si l'escalat ha hagut de baixar molt, el proxy de 540p en lloc de la font
          feble: esDispositiuFeble(infoDispositiu()) || r.qualitat.nivell >= 2,
        });
      },
      qualitat: qualitatPrevisualitzacio(),
      // Scrub instantani: la miniatura del sprite mentre es descodifica el fotograma
      sprite: (id) => {
        const rr = recursosRef.current.get(id);
        return rr ? dades.sprite(rr) : null;
      },
    });
    setRep(r);
    return () => r.destrueix();
  }, [dades]);

  const [format, setFormat] = useState<FormatClip>(projecte.edicio.formatPrincipal);
  const [seleccio, setSeleccio] = useState<string[]>([]);
  const [transicioSel, setTransicioSel] = useState<string | null>(null);
  const [eina, setEina] = useState<Eina>("seleccio");
  const [ripple, setRipple] = useState(false);
  const [imantacio, setImantacio] = useState(true);
  const [carrils, setCarrils] = useState<Set<string>>(new Set());
  const [pestanya, setPestanya] = useState<string | null>(null);
  const [avis, setAvis] = useState<{ text: string; tipus: "info" | "error"; n: number } | null>(null);
  const [gravacio, setGravacio] = useState<{ pistaId: string | null } | null>(null);
  const [dialeg, setDialeg] = useState<Dialeg | null>(null);

  // Motor ↔ estat
  useEffect(() => rep?.setEdicio(ed.edicio), [rep, ed.edicio]);
  useEffect(() => rep?.setRecursos(metes), [rep, metes]);
  useEffect(() => rep?.setFormat(format), [rep, format]);
  useEffect(() => rep?.setMarca(projecte.marca?.dades ?? null), [rep, projecte.marca]);
  // Qualitat de la previsualització i mode rendiment (preferències): canvien la tria de fitxer
  const prefsQualitat = usePreferencies();
  const modeQualitat = prefsQualitat.qualitatPrevisualitzacio ?? "auto";
  useEffect(() => rep?.setModeQualitat(modeQualitat), [rep, modeQualitat]);
  const rendimentPref = prefsQualitat.modeRendiment;
  const rendimentAnterior = useRef(rendimentPref);
  useEffect(() => {
    if (rendimentAnterior.current === rendimentPref) return;
    rendimentAnterior.current = rendimentPref;
    rep?.recarregaMitjans();
  }, [rep, rendimentPref]);

  // Neteja la selecció de clips que ja no existeixen
  useEffect(() => {
    const ids = new Set(ed.edicio.pistes.flatMap((p) => p.clips.map((c) => c.id)));
    setSeleccio((s) => (s.every((x) => ids.has(x)) ? s : s.filter((x) => ids.has(x))));
  }, [ed.edicio]);

  // Recursos en preparació: sondeig
  useEffect(() => {
    if (dades.mode !== "api") return;
    const pendents = Array.from(recursos.values()).filter((r) => !r.id.startsWith("local:") && ["PENDENT", "DESCARREGANT", "PREPARANT", "AMPLIANT"].includes(r.estat));
    if (!pendents.length) return;
    const t = window.setTimeout(async () => {
      const nous = await Promise.all(pendents.map((r) => dades.recurs(r.id, projecte.id).catch(() => null)));
      setExtra((m) => {
        const n = new Map(m);
        for (const r of nous) if (r) n.set(r.id, r);
        return n;
      });
    }, 4000);
    return () => window.clearTimeout(t);
  }, [recursos, dades, projecte.id]);

  const timerAvis = useRef<number | null>(null);
  const avisa = useCallback((text: string, tipus: "info" | "error" = "info") => {
    setAvis((a) => ({ text, tipus, n: (a?.n ?? 0) + 1 }));
    if (timerAvis.current) window.clearTimeout(timerAvis.current);
    timerAvis.current = window.setTimeout(() => setAvis(null), tipus === "error" ? 5000 : 2200);
  }, []);

  const valor: EditorCtxValue | null = useMemo(
    () => !rep ? null : ({
      projecte,
      dades,
      ed,
      e: ed.edicio,
      recursos,
      metes,
      limits,
      rep,
      format,
      setFormat,
      seleccio,
      selecciona: (ids, mode = "substitueix") => {
        setTransicioSel(null);
        setSeleccio((s) => {
          if (mode === "afegeix") return Array.from(new Set([...s, ...ids]));
          if (mode === "alterna") return ids.reduce((acc, id) => (acc.includes(id) ? acc.filter((x) => x !== id) : [...acc, id]), s);
          return ids;
        });
      },
      transicioSel,
      seleccionaTransicio: (id) => {
        setTransicioSel(id);
        if (id) setSeleccio([]);
      },
      eina,
      setEina,
      ripple,
      setRipple,
      imantacio,
      setImantacio,
      carrils,
      alternaCarrils: (id) =>
        setCarrils((s) => {
          const n = new Set(s);
          if (n.has(id)) n.delete(id);
          else n.add(id);
          return n;
        }),
      pestanya,
      setPestanya,
      avisa,
      mobil,
      editable,
      afegeixRecurs: (r, blobUrl) => {
        if (blobUrl) blobs.current.set(r.id, blobUrl);
        setExtra((m) => new Map(m).set(r.id, r));
      },
      obreGravacio: (pistaId) => setGravacio({ pistaId: pistaId ?? null }),
      obreExporta: () => setDialeg({ id: "exporta" }),
      dialegs: { obre: (id, props) => setDialeg({ id, props }), tanca: () => setDialeg(null) },
      sequenciaActiva,
      setSequenciaActiva: (id) => {
        setSeleccio([]);
        setTransicioSel(null);
        setSequenciaActiva(id === SEQUENCIA_PRINCIPAL || trobaSequencia(edBase.edicio, id) ? id : SEQUENCIA_PRINCIPAL);
      },
      edicioCompleta: edBase.edicio,
    }),
    [projecte, dades, ed, edBase.edicio, sequenciaActiva, recursos, metes, limits, rep, format, seleccio, transicioSel, eina, ripple, imantacio, carrils, pestanya, avisa, mobil, editable],
  );

  if (!valor) return <Esquelet />;
  return (
    <EditorProvider value={valor}>
      <Disposicio
        mobil={mobil}
        dialeg={dialeg}
        setDialeg={setDialeg}
        gravacio={gravacio}
        tancaGravacio={() => setGravacio(null)}
        avis={avis}
      />
    </EditorProvider>
  );
}

/**
 * v3: lent sobre la seqüència activa. Amb la principal és la mateixa API; amb
 * una altra, `edicio` és `vistaSequencia` i `canvia` escriu el resultat a la
 * seqüència (desaVistaSequencia). L'historial i el desat són els de l'edició sencera.
 */
function useLentSequencia(edBase: EdicioApi, id: string): EdicioApi {
  return useMemo(() => {
    if (id === SEQUENCIA_PRINCIPAL || !trobaSequencia(edBase.edicio, id)) return edBase;
    return {
      ...edBase,
      edicio: vistaSequencia(edBase.edicio, id),
      canvia: (etiqueta, fn, clau) =>
        edBase.canvia(
          etiqueta,
          (full) => {
            const vista = vistaSequencia(full, id);
            const nova = fn(vista);
            // v3 (P3): també conserva les seqüències, seguiments i grups creats des de la vista
            return nova === vista ? full : normalitzaEdicio(desaVistaAmbSequencies(full, id, vista, nova));
          },
          clau,
        ),
    };
  }, [edBase, id]);
}

// ─── Disposició ───────────────────────────────────────────────────────────────

/** Diàleg obert: base ("exporta" | "comprovacio" | "exacta" | "dreceres") o del registre (DIALEGS) */
type Dialeg = { id: string; props?: Record<string, unknown> };

function Disposicio({
  mobil,
  dialeg,
  setDialeg,
  gravacio,
  tancaGravacio,
  avis,
}: {
  mobil: boolean;
  dialeg: Dialeg | null;
  setDialeg: (d: Dialeg | null) => void;
  gravacio: { pistaId: string | null } | null;
  tancaGravacio: () => void;
  avis: { text: string; tipus: "info" | "error"; n: number } | null;
}) {
  const c = useEditor();
  const ops = useOperacions();
  const exportacions = useExportacions();
  // v3 (F4, P6): dreceres personalitzades de l'usuari (VideoPreferencies)
  const prefs = usePreferencies();
  useDreceres(c, ops, prefs.dreceres);
  const pestanyesEsq = PESTANYES_ESQUERRA.filter((p) => !p.disponible || p.disponible(c));
  const [esq, setEsq] = useState<string>(() => (pestanyesEsq.find((p) => p.inicial?.(c)) ?? pestanyesEsq[0]).id);
  const PestanyaEsq = (pestanyesEsq.find((p) => p.id === esq) ?? pestanyesEsq[0]).Component;
  const DialegRegistre = dialeg ? DIALEGS.find((d) => d.id === dialeg.id)?.Component : undefined;
  const [ampleEsq, setAmpleEsq] = useState(328);
  const [ampleDreta, setAmpleDreta] = useState(320);
  const [altTimeline, setAltTimeline] = useState(300);
  // v3 (F4, P6): les mides dels panells són de l'espai de treball actiu
  useEspaiTreball({ esq: ampleEsq, dreta: ampleDreta, timeline: altTimeline }, { esq: setAmpleEsq, dreta: setAmpleDreta, timeline: setAltTimeline });

  const barra = <BarraSuperior exportacions={exportacions.llista} onExporta={() => setDialeg({ id: "exporta" })} onAjuda={() => setDialeg({ id: "dreceres" })} />;
  const avisos = (
    <>
      <FranjaBloqueig />
      <AvisosEditor />
    </>
  );

  return (
    <>
      {mobil ? (
        <EditorMobil
          capcalera={
            <>
              {barra}
              {avisos}
            </>
          }
        />
      ) : (
        <div className="h-full flex flex-col" data-paleta-propia>
          {barra}
          {avisos}
          <div className="flex-1 min-h-0 flex">
            <aside aria-label="Mitjans i galeries" className="shrink-0 flex flex-col bg-studio-1 min-h-0" style={{ width: ampleEsq }}>
              <Pestanyes label="Panell esquerre" valor={esq} opcions={pestanyesEsq.map((p) => ({ id: p.id, nom: p.nom }))} onChange={setEsq} className="gap-10" />
              <div role="tabpanel" className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
                <PestanyaEsq />
              </div>
            </aside>
            <Separador orientacio="vertical" label="Amplada del panell esquerre" onArrossega={(d) => setAmpleEsq((w) => Math.min(480, Math.max(240, w + d)))} />
            <div className="flex-1 min-w-0 flex flex-col">
              <Visor />
              <Transport onComprovacio={() => setDialeg({ id: "comprovacio" })} onExacta={() => setDialeg({ id: "exacta" })} />
            </div>
            <Separador orientacio="vertical" label="Amplada de l'inspector" onArrossega={(d) => setAmpleDreta((w) => Math.min(460, Math.max(280, w - d)))} />
            <div className="shrink-0 min-h-0" style={{ width: ampleDreta }}>
              <Inspector />
            </div>
          </div>
          <Separador orientacio="horitzontal" label="Alçada de la línia de temps" onArrossega={(d) => setAltTimeline((h) => Math.min(window.innerHeight - 260, Math.max(180, h - d)))} />
          <Timeline alcada={altTimeline} />
        </div>
      )}
      {dialeg?.id === "exporta" && <DialegExporta exportacions={exportacions} onTanca={() => setDialeg(null)} />}
      {dialeg?.id === "comprovacio" && <DialegComprovacio onTanca={() => setDialeg(null)} />}
      {dialeg?.id === "exacta" && <DialegExacta onTanca={() => setDialeg(null)} />}
      {dialeg?.id === "dreceres" && <DialegDreceres onTanca={() => setDialeg(null)} />}
      {DialegRegistre && <DialegRegistre onTanca={() => setDialeg(null)} props={dialeg?.props} />}
      {gravacio && <VeuEnOff pistaId={gravacio.pistaId} onTanca={tancaGravacio} />}
      <div aria-live="polite" role="status" className="pointer-events-none fixed left-1/2 -translate-x-1/2 bottom-[72px] z-[90]">
        {avis && (
          <span key={avis.n} className={`inline-flex items-center h-28 px-10 rounded-[4px] bg-studio-3 border border-studio-line-strong text-[12px] shadow-[0_6px_20px_rgba(0,0,0,0.45)] ${avis.tipus === "error" ? "text-danger" : "text-studio-text"}`}>
            {avis.text}
          </span>
        )}
      </div>
    </>
  );
}

/** Franges d'avís: conflicte de desat, esborrany local, material per ampliar */
function AvisosEditor() {
  const { ed, dades, projecte, avisa } = useEditor();
  const recarrega = async (sobreescriu: boolean) => {
    try {
      const p = await dades.carrega(projecte.id);
      if (sobreescriu) ed.sobreescriu(p.revisio);
      else ed.reinicia(p);
    } catch {
      avisa("No s'ha pogut recarregar", "error");
    }
  };
  const franja = (text: string, accions: React.ReactNode) => (
    <div className="h-32 px-12 flex items-center gap-8 bg-studio-2 border-b border-studio-line text-[12px] text-studio-text-2 shrink-0" role="alert">
      <span className="w-6 h-6 rounded-full bg-warn shrink-0" aria-hidden />
      <span className="flex-1 truncate">{text}</span>
      {accions}
    </div>
  );
  if (ed.estatDesat === "conflicte")
    return franja(
      "Algú altre ha desat canvis en aquest projecte.",
      <>
        <BotoText onClick={() => recarrega(false)}>Carrega la seva versió</BotoText>
        <BotoText onClick={() => recarrega(true)}>Desa la meva</BotoText>
      </>,
    );
  if (ed.esborrany)
    return franja(
      "Hi ha canvis no desats d'una sessió anterior.",
      <>
        <BotoText onClick={ed.recuperaEsborrany}>Recupera</BotoText>
        <BotoText onClick={ed.descartaEsborrany}>Descarta</BotoText>
      </>,
    );
  if (ed.ampliar) return franja("Algun clip demana més material del que hi ha descarregat.", <span className="font-mono text-[11px]">{ed.ampliar.recursId}</span>);
  return null;
}

