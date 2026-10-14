"use client";

/**
 * Altaveu Imatge — CARCASSA DE L'EDITOR a pantalla completa (Fase 0.1, esquelet).
 *
 * Carrega el projecte, crea la `SessioEdicio` i l'`ApiEditorImatge`, i pinta les
 * peces dels registres (barra d'eines, panells, capes del visor, diàlegs i
 * dreceres). El visor és un marcador de posició: el motor de composició WebGL2
 * per tessel·les (Fase 0.2) s'hi connecta a `components/imatge/motor/**` i
 * substitueix `VisorProvisional`. F1.1/F1.2 en fan la UI definitiva
 * (panells acoblables, espais de treball, mòbil).
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, Redo2, Undo2 } from "lucide-react";
import { useRutaAltaveu } from "@/components/altaveu/AltaveuApp";
import { BLANC, NEGRE, type ColorDoc, type Punt } from "@/lib/imatge/model/base";
import { MagatzemMemoria } from "@/lib/imatge/model/tesselles";
import { SessioEdicio } from "@/lib/imatge/sessio";
import { CAPES_VISOR, EINES, PANELLS, comboDe, dialeg, eina as einaReg, taulaDreceres } from "../registre";
import type { PunterImatge } from "../registre/tipus";
import { useDesaProjecteImatge, useProjecteImatge } from "../useImatge";
import type { ApiEditorImatge, VistaEditor } from "./api";

function useVersio(s: SessioEdicio | null): number {
  return useSyncExternalStore(
    (f) => (s ? s.subscriu(f) : () => {}),
    () => s?.versio ?? 0,
    () => 0,
  );
}

export function EditorImatge({ id }: { id: string }) {
  const ruta = useRutaAltaveu();
  const { data, isLoading, isError } = useProjecteImatge(id);
  const desa = useDesaProjecteImatge(id);
  const [sessio, setSessio] = useState<SessioEdicio | null>(null);
  const revisio = useRef(0);
  useEffect(() => {
    if (!data) return;
    revisio.current = data.revisio;
    setSessio(new SessioEdicio(data.document, new MagatzemMemoria()));
  }, [data]);
  useVersio(sessio);

  const [einaId, setEinaId] = useState("mou");
  const [colors, setColorsState] = useState<{ primer: ColorDoc; segon: ColorDoc }>({ primer: NEGRE, segon: BLANC });
  const [opcions, setOpcions] = useState<Record<string, Record<string, unknown>>>({});
  const [dialegObert, setDialeg] = useState<{ id: string; props?: Record<string, unknown> } | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  useEffect(() => {
    if (!avis) return;
    const t = setTimeout(() => setAvis(null), 2500);
    return () => clearTimeout(t);
  }, [avis]);
  const visorRef = useRef<HTMLElement>(null);
  const [mida, setMida] = useState({ w: 800, h: 600 });
  const [, repintar] = useState(0);

  useEffect(() => {
    const el = visorRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setMida({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [sessio]);

  const doc = sessio?.document;
  const escala = doc ? Math.min((mida.w - 48) / doc.amplada, (mida.h - 48) / doc.alcada, 1) : 1;
  const dx = doc ? (mida.w - doc.amplada * escala) / 2 : 0;
  const dy = doc ? (mida.h - doc.alcada * escala) / 2 : 0;
  const desplacament: Punt = useMemo(() => ({ x: dx, y: dy }), [dx, dy]);

  const api = useMemo<ApiEditorImatge | null>(() => {
    if (!sessio || !data) return null;
    const vista: VistaEditor = {
      escala,
      desplacament,
      mida,
      aDocument: (p) => ({ x: (p.x - desplacament.x) / escala, y: (p.y - desplacament.y) / escala }),
      aPantalla: (p) => ({ x: p.x * escala + desplacament.x, y: p.y * escala + desplacament.y }),
      setEscala: () => {},
      setDesplacament: () => {},
      encaixa: () => {},
      repinta: () => repintar((n) => n + 1),
    };
    return {
      sessio,
      editable: data.nivell === "EDIT",
      projecte: { id: data.id, titol: data.titol, revisio: revisio.current, espaiMunicipalId: data.ambit?.espaiId ?? null },
      eina: einaId,
      setEina: setEinaId,
      opcionsEina: <T,>(e: string) => ({ ...(einaReg(e)?.opcions?.defecte ?? {}), ...(opcions[e] ?? {}) }) as T,
      setOpcionsEina: (e, o) => setOpcions((x) => ({ ...x, [e]: { ...(x[e] ?? {}), ...o } })),
      colors,
      setColors: (c) => setColorsState((x) => ({ ...x, ...c })),
      vista,
      dialegs: { obre: (d, props) => setDialeg({ id: d, props }), tanca: () => setDialeg(null) },
      avis: (t) => setAvis(t),
      mobil: typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches,
    };
  }, [sessio, data, einaId, opcions, colors, escala, desplacament, mida]);

  const guarda = useCallback(() => {
    if (!sessio || !api?.editable) return;
    desa.mutate(
      { revisio: revisio.current, document: sessio.document },
      {
        onSuccess: (r) => {
          revisio.current = r.revisio;
          setAvis("Desat");
        },
        onError: (e) => setAvis(e instanceof Error ? e.message : "No s'ha pogut desar"),
      },
    );
  }, [sessio, api, desa]);

  // Dreceres: registre d'ordres (+ Ctrl+S) i tecles de l'eina activa
  useEffect(() => {
    if (!api) return;
    const taula = taulaDreceres();
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      const enCamp = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      const combo = comboDe(ev);
      if (combo === "mod+s") {
        ev.preventDefault();
        guarda();
        return;
      }
      if (!enCamp && einaReg(api.eina)?.teclat?.(api, ev)) {
        ev.preventDefault();
        return;
      }
      const o = taula.get(combo);
      if (!o || (enCamp && !o.enCamps) || (o.edita && !api.editable) || (o.disponible && !o.disponible(api))) return;
      ev.preventDefault();
      o.executa(api, ev);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, guarda]);

  if (isLoading || (!isError && !api)) return <div className="fixed inset-0 z-[60] bg-studio-0" aria-busy="true" />;
  if (isError || !api || !doc) {
    return (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-studio-0 text-[13px] text-studio-text-2">
        No s&apos;ha pogut obrir la imatge. <Link href={ruta("/imatge")} className="ml-6 text-accent">Torna a la llista</Link>
      </div>
    );
  }

  const einaActiva = einaReg(api.eina);
  const punter = (ev: React.PointerEvent<HTMLElement>): PunterImatge => {
    const r = ev.currentTarget.getBoundingClientRect();
    const pantalla = { x: ev.clientX - r.left, y: ev.clientY - r.top };
    const d = api.vista.aDocument(pantalla);
    return {
      ...d,
      pantalla,
      pressio: ev.pressure || (ev.buttons ? 0.5 : 0),
      inclinacioX: ev.tiltX,
      inclinacioY: ev.tiltY,
      gir: ev.twist,
      tipus: ev.pointerType === "pen" || ev.pointerType === "touch" ? ev.pointerType : "mouse",
      botons: ev.buttons,
      mod: { mod: ev.ctrlKey || ev.metaKey, alt: ev.altKey, shift: ev.shiftKey },
      t: ev.timeStamp,
    };
  };
  const potEina = !!einaActiva && (einaActiva.edita === false || api.editable);
  const Dialeg = dialegObert ? dialeg(dialegObert.id)?.Component : null;
  const panells = PANELLS.filter((p) => p.inicial && (!p.disponible || p.disponible(api)));
  const cursor = einaActiva?.cursor ? (typeof einaActiva.cursor === "function" ? einaActiva.cursor(api) : einaActiva.cursor) : "default";

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-studio-0 text-studio-text">
      <header className="flex h-[40px] shrink-0 items-center gap-8 border-b border-studio-line bg-studio-1 px-8">
        <Link href={ruta("/imatge")} aria-label="Torna a les imatges" className="inline-flex h-28 w-28 items-center justify-center rounded-[3px] text-studio-text-2 hover:bg-studio-2">
          <ArrowLeft size={16} aria-hidden />
        </Link>
        <h1 className="min-w-0 flex-1 truncate text-[13px] font-medium">{data!.titol}</h1>
        <button type="button" aria-label="Desfés" disabled={!sessio!.potDesfer} onClick={() => sessio!.desfes()} className="inline-flex h-28 w-28 items-center justify-center rounded-[3px] text-studio-text-2 hover:bg-studio-2 disabled:opacity-40">
          <Undo2 size={16} aria-hidden />
        </button>
        <button type="button" aria-label="Refés" disabled={!sessio!.potRefer} onClick={() => sessio!.refes()} className="inline-flex h-28 w-28 items-center justify-center rounded-[3px] text-studio-text-2 hover:bg-studio-2 disabled:opacity-40">
          <Redo2 size={16} aria-hidden />
        </button>
        {api.editable && (
          <button type="button" onClick={guarda} disabled={desa.isPending} className="h-28 rounded-[3px] bg-accent-fill px-10 text-[12px] font-medium text-white hover:bg-accent-fill-hover disabled:opacity-60">
            Desa
          </button>
        )}
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Eines" className="flex w-[40px] shrink-0 flex-col items-center gap-2 border-r border-studio-line bg-studio-1 py-6">
          {EINES.map((e) => (
            <button
              key={e.id}
              type="button"
              title={e.tecla ? `${e.nom} (${e.tecla})` : e.nom}
              aria-label={e.nom}
              aria-pressed={api.eina === e.id}
              onClick={() => api.setEina(e.id)}
              className={`inline-flex h-28 w-28 items-center justify-center rounded-[3px] ${api.eina === e.id ? "bg-studio-3 text-studio-text" : "text-studio-text-2 hover:bg-studio-2"}`}
            >
              <e.icona size={16} aria-hidden />
            </button>
          ))}
        </nav>
        <main
          ref={visorRef}
          className="relative min-w-0 flex-1 touch-none overflow-hidden bg-studio-0"
          style={{ cursor }}
          onPointerDown={(ev) => {
            if (!potEina) return;
            ev.currentTarget.setPointerCapture(ev.pointerId);
            einaActiva?.avall?.(api, punter(ev));
          }}
          onPointerMove={(ev) => potEina && ev.buttons && einaActiva?.mou?.(api, punter(ev))}
          onPointerUp={(ev) => potEina && einaActiva?.amunt?.(api, punter(ev))}
          onPointerCancel={() => potEina && einaActiva?.cancela?.(api)}
        >
          <VisorProvisional api={api} />
          {CAPES_VISOR.filter((c) => c.visible(api)).map((c) => (
            <c.Component key={c.id} api={api} />
          ))}
          {einaActiva?.CapaVisor && <einaActiva.CapaVisor api={api} />}
        </main>
        <aside aria-label="Panells" className="hidden w-[260px] shrink-0 flex-col overflow-y-auto border-l border-studio-line bg-studio-1 md:flex">
          {panells.map((p) => (
            <section key={p.id} aria-label={p.nom} className="border-b border-studio-line">
              <h2 className="flex h-[28px] items-center px-10 text-[12px] font-medium text-studio-text-2">{p.nom}</h2>
              <p.Component api={api} />
            </section>
          ))}
        </aside>
      </div>
      {Dialeg && <Dialeg api={api} props={dialegObert?.props} onTanca={() => setDialeg(null)} />}
      {avis && (
        <div role="status" className="fixed bottom-16 left-1/2 z-[70] -translate-x-1/2 rounded-[4px] bg-studio-3 px-12 py-6 text-[12px]">
          {avis}
          <button type="button" className="ml-10 text-studio-text-3" onClick={() => setAvis(null)} aria-label="Tanca">
            ×
          </button>
        </div>
      )}
    </div>
  );
}

/** Marcador del llenç fins que hi hagi el motor WebGL2 (Fase 0.2): el rectangle del document a escala */
function VisorProvisional({ api }: { api: ApiEditorImatge }) {
  const d = api.sessio.document;
  const { escala, desplacament } = api.vista;
  const fons = d.fons ? `rgba(${Math.round(d.fons.r * 255)},${Math.round(d.fons.g * 255)},${Math.round(d.fons.b * 255)},${d.fons.a})` : "transparent";
  return (
    <div
      aria-label={`Llenç ${d.amplada} × ${d.alcada} px`}
      className="absolute outline outline-1 outline-studio-line-strong"
      style={{ left: desplacament.x, top: desplacament.y, width: d.amplada * escala, height: d.alcada * escala, background: fons }}
    />
  );
}
