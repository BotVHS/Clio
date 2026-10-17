"use client";

/**
 * AtlesMapa — mapa SVG dels 947 municipis (i districtes/barris de Barcelona).
 *
 * Rendiment: els 947 <path> es renderitzen UNA vegada (CapaMunicipis, memo) i el canvi
 * de capa, de filtres o d'aïllament només actualitza atributs (fill, opacitat, contorn)
 * directament al DOM. Pan i zoom modifiquen el `transform` d'un <g> (usePanZoom), sense
 * re-render. Hover i tooltip: delegació d'esdeveniments a l'arrel.
 *
 * Accessibilitat: el contenidor és `role="application"` amb instruccions; teclat:
 * + − (zoom), fletxes (desplaçar), 0 (vista general), Retorn (selecciona el municipi del
 * centre, marcat amb una creu), Esc (desselecciona). L'alternativa completa és la taula.
 */

import { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Expand, Home, Minimize, Minus, Plus, X } from "lucide-react";
import type { AtlesMapaFila } from "@/lib/atles-contracte";
import type { Bbox, Transformacio } from "@/lib/atles-geo";
import { COLORS_VEGUERIA, type ClasseCapa, type ContextCapa, type DefCapa } from "../comu/capes";
import type { NivellMapa, VistaBcn } from "../comu/filtres";
import { INE_BARCELONA, nomVegueria, type GeoBarcelona, type GeoCatalunya, type IndexGeo, type Seleccio } from "../comu/geometria";
import { PatronsSvg } from "../comu/PatronsSvg";
import { BotoIcona } from "../comu/ui";
import { EstatImplantacioBadge } from "../comu/insignies";
import { textComptador } from "../comu/capes";
import { usePanZoom } from "./usePanZoom";
import { PREFIX_PATRO, type AgregatGrup, type ModelMapa } from "./model";
import { Etiquetes } from "./Etiquetes";
import { MinimapaVista, type MinimapaHandle } from "./MinimapaVista";

export interface AtlesMapaHandle {
  volaA: (bb: Bbox, maxRel?: number, padBaix?: number) => void;
  reinicia: () => void;
}

export interface VistaAssentada {
  t: Transformacio;
  w: number;
  h: number;
  kRel: number;
  /** Viewport en unitats del mapa */
  vp: Bbox;
}

interface Props {
  geo: GeoCatalunya;
  index: IndexGeo;
  bcn: GeoBarcelona | null;
  mostraBcn: boolean;
  vistaBcn: VistaBcn;
  files: ReadonlyMap<string, AtlesMapaFila>;
  ctx: ContextCapa;
  capa: DefCapa;
  nivell: NivellMapa;
  model: ModelMapa;
  agregats: AgregatGrup[];
  vegueries: boolean;
  sel: Seleccio | null;
  onSelecciona: (ambitId: string | null, opts?: { vola?: boolean }) => void;
  onAssentat?: (v: VistaAssentada) => void;
  /** Superposicions (llegenda, commutador de Barcelona…) dins el contenidor del mapa */
  children?: React.ReactNode;
  /** Text de l'aria-live (el gestiona l'orquestrador) */
  etiqueta: string;
}

const CLASSES_VEGUERIA: ClasseCapa[] = Object.values(COLORS_VEGUERIA);

export const AtlesMapa = forwardRef<AtlesMapaHandle, Props>(function AtlesMapa(p, ref) {
  const { geo, index, bcn, mostraBcn, vistaBcn, files, ctx, capa, nivell, model, agregats, vegueries, sel, onSelecciona, onAssentat } = p;
  const wrap = useRef<HTMLDivElement>(null);
  const grup = useRef<SVGGElement>(null);
  const tooltip = useRef<HTMLDivElement>(null);
  const minimapa = useRef<MinimapaHandle>(null);
  const paths = useRef(new Map<string, SVGPathElement>());
  const [vista, setVista] = useState<VistaAssentada | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [desamb, setDesamb] = useState<{ x: number; y: number; ines: string[] } | null>(null);
  const [pantallaCompleta, setPantallaCompleta] = useState(false);
  const [potPantallaCompleta, setPotPantallaCompleta] = useState(false);
  const contingut = useMemo<Bbox>(() => [geo.viewBox[0], geo.viewBox[1], geo.viewBox[2], geo.viewBox[3]], [geo]);
  const onSelRef = useRef(onSelecciona);
  onSelRef.current = onSelecciona;
  const nivellRef = useRef(nivell);
  nivellRef.current = nivell;
  const modelRef = useRef(model);
  modelRef.current = model;

  const onClic = useCallback(
    (target: Element | null, px: number, py: number) => {
      setDesamb(null);
      const el = target?.closest?.("[data-id]");
      const id = el?.getAttribute("data-id") ?? null;
      if (!id) return onSelRef.current(null);
      if (el?.getAttribute("data-fora") === "1") return;
      // Desambiguació en zones denses (àrea metropolitana): si el municipi tocat és
      // diminut a pantalla i n'hi ha d'altres a tocar, es demana quin
      if (nivellRef.current === "municipi" && /^M\d{5}$/.test(id)) {
        const t = pz.t.current;
        const m = index.municipi.get(id.slice(1));
        if (m && (m.bb[2] - m.bb[0]) * t.k < 18) {
          const radi = 26;
          const ines = geo.municipis
            .filter((x) => {
              const sx = x.c[0] * t.k + t.x;
              const sy = x.c[1] * t.k + t.y;
              return Math.hypot(sx - px, sy - py) < radi && (x.bb[2] - x.bb[0]) * t.k < 40 && !modelRef.current.estils.get(x.ine)?.fora;
            })
            .sort((a, b) => (b.pob ?? 0) - (a.pob ?? 0))
            .map((x) => x.ine);
          if (ines.length >= 3) {
            setDesamb({ x: px, y: py, ines: ines.slice(0, 8) });
            return;
          }
        }
      }
      onSelRef.current(id);
    },
    // pz és estable (refs i callbacks memoitzats)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [geo, index]
  );

  const pz = usePanZoom(wrap, grup, {
    contingut,
    onClic,
    onCanvi: (t, w, h) => {
      minimapa.current?.actualitza(t, w, h);
      if (tooltip.current) tooltip.current.style.visibility = "hidden";
    },
    onAssentat: (t, w, h) => {
      const v: VistaAssentada = { t: { ...t }, w, h, kRel: t.k / pz.kInicial.current, vp: [-t.x / t.k, -t.y / t.k, (w - t.x) / t.k, (h - t.y) / t.k] };
      setVista(v);
      onAssentat?.(v);
    },
  });

  useImperativeHandle(ref, () => ({ volaA: (bb, maxRel, padBaix) => pz.animaA(bb, { maxRel, padBaix }), reinicia: pz.reinicia }), [pz]);

  // Estils dels municipis directament al DOM (sense re-render dels 947 paths)
  useLayoutEffect(() => {
    for (const [clau, el] of paths.current) {
      const e = model.estils.get(clau);
      if (!e) continue;
      el.setAttribute("fill", e.fill);
      el.setAttribute("fill-opacity", e.visible ? "1" : "0.22");
      if (e.contorn && e.visible) {
        el.setAttribute("stroke", "#B91C1C");
        el.setAttribute("stroke-width", "1.6");
      } else {
        el.removeAttribute("stroke");
        el.removeAttribute("stroke-width");
      }
      if (e.fora) el.setAttribute("data-fora", "1");
      else el.removeAttribute("data-fora");
    }
  }, [model]);

  // Pantalla completa
  useEffect(() => {
    setPotPantallaCompleta(!!document.fullscreenEnabled);
    const f = () => setPantallaCompleta(document.fullscreenElement === wrap.current);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  const commutaPantallaCompleta = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => null);
    else wrap.current?.requestFullscreen().catch(() => null);
  };

  // Hover i tooltip (delegació; no hi ha hover amb el dit)
  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    if (wrap.current?.hasAttribute("data-movent")) return;
    const el = (e.target as Element).closest?.("[data-id]");
    const id = el && el.getAttribute("data-fora") !== "1" ? el.getAttribute("data-id") : null;
    if (id !== hover) setHover(id);
    const tt = tooltip.current;
    if (tt && wrap.current) {
      if (!id) {
        tt.style.visibility = "hidden";
        return;
      }
      const r = wrap.current.getBoundingClientRect();
      const x = e.clientX - r.left;
      const y = e.clientY - r.top;
      const tw = tt.offsetWidth || 220;
      const th = tt.offsetHeight || 80;
      const left = x + 14 + tw > r.width ? x - tw - 14 : x + 14;
      const top = y + 14 + th > r.height ? Math.max(4, y - th - 10) : y + 14;
      tt.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      tt.style.visibility = "visible";
    }
  };

  // Teclat
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target !== wrap.current) return;
    const pas = 80;
    switch (e.key) {
      case "+":
      case "=":
        pz.zoom(1.6);
        break;
      case "-":
      case "_":
        pz.zoom(1 / 1.6);
        break;
      case "0":
        pz.reinicia();
        break;
      case "ArrowLeft":
        pz.desplaca(pas, 0);
        break;
      case "ArrowRight":
        pz.desplaca(-pas, 0);
        break;
      case "ArrowUp":
        pz.desplaca(0, pas);
        break;
      case "ArrowDown":
        pz.desplaca(0, -pas);
        break;
      case "Escape":
        if (desamb) setDesamb(null);
        else onSelecciona(null);
        break;
      case "Enter":
      case " ": {
        const r = wrap.current!.getBoundingClientRect();
        const el = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((x) => x.closest?.("[data-id]"));
        const id = el?.closest("[data-id]")?.getAttribute("data-id");
        if (id) onSelecciona(id);
        break;
      }
      default:
        return;
    }
    e.preventDefault();
  };

  const kRel = vista?.kRel ?? 1;
  const unitatsBcn = bcn && mostraBcn ? (vistaBcn === "districtes" ? bcn.districtes.map((d) => ({ id: `M${INE_BARCELONA}-D${d.codi}`, clau: `${INE_BARCELONA}-D${d.codi}`, nom: d.nom, d: d.d })) : bcn.barris.map((b) => ({ id: `M${INE_BARCELONA}-B${b.codi}`, clau: `${INE_BARCELONA}-B${b.codi}`, nom: b.nom, d: b.d }))) : [];

  // Subvista de Barcelona a escala de barri: els contorns de nivell superior (comarques,
  // vegueries, costa) i el del municipi són geometria simplificada per a tot Catalunya i,
  // tan a prop, es veuen com a línies rectes llargues. S'amaguen i Barcelona es ressalta
  // amb el seu contorn d'alta resolució.
  const subvistaBcn = !!bcn && unitatsBcn.length > 0 && nivell === "municipi";
  const detallBcn = subvistaBcn && kRel >= 6;

  // Contorn de la selecció
  const dSel = (() => {
    if (!sel) return null;
    if (sel.tipus === "municipi" && sel.codi === INE_BARCELONA && subvistaBcn) return { d: bcn!.malles.contorn, bcn: true };
    if (sel.tipus === "municipi") return { d: index.municipi.get(sel.codi)?.d, bcn: false };
    if (sel.tipus === "comarca") return { d: index.comarca.get(sel.codi)?.d, bcn: false };
    if (sel.tipus === "vegueria") return { d: index.vegueria.get(sel.codi)?.d, bcn: false };
    if (bcn) {
      const codi = sel.codi.slice(-2);
      const u = sel.tipus === "districte" ? bcn.districtes.find((d) => d.codi === codi) : bcn.barris.find((b) => b.codi === codi);
      return { d: u?.d, bcn: true };
    }
    return null;
  })();
  const dHover = (() => {
    if (!hover || hover === sel?.ambitId) return null;
    let m = hover.match(/^M(\d{5})$/);
    if (m) return { d: index.municipi.get(m[1])?.d, bcn: false };
    m = hover.match(/^D(\d{2})$/);
    if (m) return { d: index.comarca.get(m[1])?.d, bcn: false };
    m = hover.match(/^V(\d{2})$/);
    if (m) return { d: index.vegueria.get(m[1])?.d, bcn: false };
    m = hover.match(/^M\d{5}-([DB])(\d{2})$/);
    if (m && bcn) return { d: (m[1] === "D" ? bcn.districtes.find((d) => d.codi === m![2]) : bcn.barris.find((b) => b.codi === m![2]))?.d, bcn: true };
    return null;
  })();

  const patrons = useMemo(() => [...model.classes, ...(vegueries ? CLASSES_VEGUERIA : [])], [model, vegueries]);

  return (
    <div
      ref={wrap}
      role="application"
      aria-roledescription="mapa"
      aria-label={`${p.etiqueta}. Fes servir + i − per fer zoom, les fletxes per desplaçar-te, 0 per a la vista general i Retorn per seleccionar el municipi del centre. Esc desselecciona.`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerMove={onPointerMove}
      onPointerLeave={() => {
        setHover(null);
        if (tooltip.current) tooltip.current.style.visibility = "hidden";
      }}
      className={`group relative w-full h-full overflow-hidden bg-[#FBFCFD] touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset [&[data-movent]_.atles-mun]:[shape-rendering:optimizeSpeed] cursor-grab active:cursor-grabbing`}
    >
      <svg className="absolute inset-0 w-full h-full" aria-hidden="true">
        <PatronsSvg prefix={PREFIX_PATRO} classes={patrons} mida={6} />
        <g ref={grup}>
          <g className="atles-mun" style={{ display: nivell === "municipi" ? undefined : "none" }}>
            <CapaMunicipis geo={geo} paths={paths} />
          </g>
          {nivell !== "municipi" && (
            <g>
              {agregats.map((g) => {
                const d = nivell === "comarca" ? index.comarca.get(g.codi)?.d : index.vegueria.get(g.codi)?.d;
                const id = nivell === "comarca" ? `D${g.codi}` : `V${g.codi}`;
                return <path key={id} d={d} data-id={id} fill={g.fill} fillOpacity={g.visibles > 0 ? 1 : 0.22} fillRule="evenodd" className="cursor-pointer" />;
              })}
            </g>
          )}
          {/* Límits: municipals (blanc fi), comarcals i de vegueria discrets */}
          {nivell === "municipi" && <path d={geo.malles.municipis} fill="none" stroke="#FFFFFF" strokeWidth={kRel > 3 ? 0.9 : 0.5} strokeOpacity={0.9} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
          {!detallBcn && (
            <>
              <path d={geo.malles.comarques} fill="none" stroke="#6B7A8D" strokeWidth={nivell === "comarca" ? 1.1 : 0.8} strokeOpacity={nivell === "vegueria" ? 0.25 : 0.55} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              <path d={geo.malles.vegueries} fill="none" stroke="#0D1B2A" strokeWidth={vegueries || nivell === "vegueria" ? 1.6 : 1} strokeOpacity={vegueries || nivell === "vegueria" ? 0.75 : 0.3} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              <path d={geo.malles.contorn} fill="none" stroke="#0D1B2A" strokeWidth={1.1} strokeOpacity={0.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />
            </>
          )}

          {/* Subvista de Barcelona: districtes o barris, a escala 1/factor */}
          {subvistaBcn && bcn && (
            <g transform={`scale(${1 / bcn.factor})`}>
              {unitatsBcn.map((u) => {
                const e = model.estils.get(u.clau);
                return <path key={u.id} d={u.d} data-id={u.id} data-fora={e?.fora ? "1" : undefined} fill={e?.fill ?? "#D5DEE8"} fillOpacity={e && !e.visible ? 0.22 : 1} fillRule="evenodd" className="cursor-pointer" />;
              })}
              <path d={vistaBcn === "districtes" ? bcn.malles.districtes : bcn.malles.barris} fill="none" stroke="#FFFFFF" strokeWidth={0.9} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              {vistaBcn === "barris" && <path d={bcn.malles.districtes} fill="none" stroke="#0D1B2A" strokeOpacity={0.55} strokeWidth={1.2} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
              <path d={bcn.malles.contorn} fill="none" stroke="#0D1B2A" strokeWidth={1.4} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              {dHover?.bcn && dHover.d && <path d={dHover.d} fill="none" stroke="#0D1B2A" strokeWidth={1.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
              {dSel?.bcn && dSel.d && <ContornSeleccio d={dSel.d} />}
            </g>
          )}

          {dHover && !dHover.bcn && dHover.d && <path d={dHover.d} fill="none" stroke="#0D1B2A" strokeWidth={1.6} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
          {dSel && !dSel.bcn && dSel.d && <ContornSeleccio d={dSel.d} />}

          {vista && <Etiquetes geo={geo} bcn={bcn && unitatsBcn.length > 0 && nivell === "municipi" ? bcn : null} vistaBcn={vistaBcn} vista={vista} nivell={nivell} vegueries={vegueries} model={model} />}
        </g>
      </svg>

      {/* Creu del centre (selecció amb el teclat) */}
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 hidden group-focus-visible:block">
        <div className="w-24 h-24 relative">
          <span className="absolute left-1/2 top-0 bottom-0 w-[2px] -translate-x-1/2 bg-brand" />
          <span className="absolute top-1/2 left-0 right-0 h-[2px] -translate-y-1/2 bg-brand" />
        </div>
      </div>

      {/* Tooltip */}
      <div ref={tooltip} className="pointer-events-none absolute left-0 top-0 z-20 max-w-[260px] rounded-small bg-surface shadow-card-md border border-border px-10 py-8 text-[12px]" style={{ visibility: "hidden" }}>
        {hover && <ContingutTooltip id={hover} index={index} bcn={bcn} files={files} ctx={ctx} capa={capa} agregats={agregats} />}
      </div>

      {/* Desambiguació */}
      {desamb && (
        <div
          data-mapa-control
          role="dialog"
          aria-label="Tria un municipi"
          className="absolute z-30 w-[240px] rounded-card bg-surface shadow-card-hover border border-border"
          style={{ left: Math.min(Math.max(8, desamb.x - 120), (vista?.w ?? 400) - 248), top: Math.min(desamb.y + 12, (vista?.h ?? 400) - 260) }}
          onKeyDown={(e) => e.key === "Escape" && setDesamb(null)}
        >
          <div className="flex items-start gap-8 px-12 pt-10 pb-6">
            <p className="flex-1 text-[12px] text-text-secondary">
              Hi ha {desamb.ines.length} municipis en aquesta zona. Tria&apos;n un.
            </p>
            <button type="button" aria-label="Tanca" onClick={() => setDesamb(null)} className="w-28 h-28 -mr-4 -mt-2 flex items-center justify-center rounded-small text-text-tertiary hover:bg-background">
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <ul className="max-h-[200px] overflow-y-auto pb-6">
            {desamb.ines.map((ine, i) => (
              <li key={ine}>
                <button
                  type="button"
                  autoFocus={i === 0}
                  onClick={() => {
                    setDesamb(null);
                    onSelecciona(`M${ine}`);
                  }}
                  className="w-full text-left px-12 py-6 min-h-[32px] text-[13px] text-text-primary hover:bg-brand-light focus-visible:bg-brand-light outline-none"
                >
                  {index.municipi.get(ine)?.nom}
                </button>
              </li>
            ))}
          </ul>
          <div className="border-t border-border px-12 py-6">
            <button
              type="button"
              onClick={() => {
                pz.zoom(4, desamb.x, desamb.y);
                setDesamb(null);
              }}
              className="text-[12px] font-semibold text-brand hover:underline min-h-[28px]"
            >
              Apropa-t&apos;hi
            </button>
          </div>
        </div>
      )}

      {/* Controls de zoom */}
      <div data-mapa-control className="absolute right-10 top-10 z-10 flex flex-col gap-6">
        <BotoIcona icona={Plus} etiqueta="Fes zoom" onClick={() => pz.zoom(1.8)} className="shadow-card" />
        <BotoIcona icona={Minus} etiqueta="Allunya" onClick={() => pz.zoom(1 / 1.8)} className="shadow-card" />
        <BotoIcona icona={Home} etiqueta="Vista general" onClick={() => pz.reinicia()} className="shadow-card" />
        {potPantallaCompleta && (
          <BotoIcona icona={pantallaCompleta ? Minimize : Expand} etiqueta={pantallaCompleta ? "Surt de la pantalla completa" : "Pantalla completa"} onClick={commutaPantallaCompleta} className="shadow-card" />
        )}
      </div>

      {/* Minimapa (només quan hi ha zoom) */}
      <div data-mapa-control className={`absolute right-10 bottom-10 z-10 hidden sm:block transition-opacity duration-150 motion-reduce:transition-none ${kRel > 1.4 ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
        <MinimapaVista ref={minimapa} geo={geo} onCentra={(mx, my) => pz.centraA(mx, my)} />
      </div>

      {p.children}
    </div>
  );
});

function ContornSeleccio({ d }: { d: string }) {
  return (
    <g pointerEvents="none">
      <path d={d} fill="none" stroke="#FFFFFF" strokeWidth={4.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <path d={d} fill="none" stroke="#0D1B2A" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </g>
  );
}

/** Els 947 municipis: es renderitzen una sola vegada per geometria. */
const CapaMunicipis = memo(function CapaMunicipis({ geo, paths }: { geo: GeoCatalunya; paths: React.MutableRefObject<Map<string, SVGPathElement>> }) {
  return (
    <>
      {geo.municipis.map((m) => (
        <path
          key={m.ine}
          d={m.d}
          data-id={`M${m.ine}`}
          fill="#D5DEE8"
          fillRule="evenodd"
          vectorEffect="non-scaling-stroke"
          ref={(el) => {
            if (el) paths.current.set(m.ine, el);
            else paths.current.delete(m.ine);
          }}
        />
      ))}
    </>
  );
});

function ContingutTooltip({
  id,
  index,
  bcn,
  files,
  ctx,
  capa,
  agregats,
}: {
  id: string;
  index: IndexGeo;
  bcn: GeoBarcelona | null;
  files: ReadonlyMap<string, AtlesMapaFila>;
  ctx: ContextCapa;
  capa: DefCapa;
  agregats: AgregatGrup[];
}) {
  let m = id.match(/^([DV])(\d{2})$/);
  if (m) {
    const g = agregats.find((a) => a.codi === m![2]);
    const nom = m[1] === "D" ? index.comarca.get(m[2])?.nom : nomVegueria(index.vegueria.get(m[2])?.nom ?? "");
    return (
      <>
        <p className="font-semibold text-text-primary">{nom}</p>
        <p className="text-text-secondary">{g ? `${g.unitats} municipis` : ""}</p>
        {capa.agregat && g && (
          <p className="mt-2 text-text-primary">
            {capa.agregat.nom}: <strong>{g.text}</strong>
          </p>
        )}
        <p className="mt-4 text-[11px] text-text-tertiary">Fes-hi clic per veure&apos;n el resum</p>
      </>
    );
  }
  let nom = "";
  let sub = "";
  m = id.match(/^M(\d{5})$/);
  if (m) {
    const mu = index.municipi.get(m[1]);
    nom = mu?.nom ?? "";
    sub = mu ? `${index.comarca.get(mu.comarca)?.nom ?? ""}${mu.pob ? ` · ${mu.pob.toLocaleString("ca-ES")} hab.` : ""}` : "";
  } else if ((m = id.match(/^M\d{5}-([DB])(\d{2})$/)) && bcn) {
    if (m[1] === "D") {
      nom = bcn.districtes.find((d) => d.codi === m![2])?.nom ?? "";
      sub = "Districte de Barcelona";
    } else {
      const b = bcn.barris.find((x) => x.codi === m![2]);
      nom = b?.nom ?? "";
      sub = `Barri · ${bcn.districtes.find((d) => d.codi === b?.districte)?.nom ?? "Barcelona"}`;
    }
  }
  const f = files.get(id.slice(1));
  const estat = f && f[1] >= 0 ? ctx.estats[f[1]] : null;
  return (
    <>
      <p className="font-semibold text-text-primary leading-tight">{nom}</p>
      {sub && <p className="text-text-secondary text-[11px]">{sub}</p>}
      {f?.[20] === 1 ? (
        <p className="mt-4 text-text-tertiary">Fora del teu abast territorial</p>
      ) : f ? (
        <div className="mt-6 flex flex-col gap-4">
          <EstatImplantacioBadge estat={estat} manual={f[2] === 1} petita />
          {capa.id !== "base" && capa.id !== "estat" && <p className="text-text-primary font-medium">{capa.valor(f, ctx)}</p>}
          <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-[1px] text-[11px] text-text-secondary">
            <dt>Cap de llista</dt>
            <dd className="text-text-primary">{["No", "Designat", "Confirmat"][f[4]]}</dd>
            <dt>Comitè</dt>
            <dd className="text-text-primary">{f[8] === 0 ? "No" : f[9] >= 0 ? `${f[9]} % càrrecs` : "Sí"}</dd>
            <dt>Regidors</dt>
            <dd className="text-text-primary">{f[10]}</dd>
            {f[12] !== -1 && (
              <>
                <dt>Joves</dt>
                <dd className="text-text-primary">{textComptador(f[12])}</dd>
              </>
            )}
            {f[14] > 0 && (
              <>
                <dt>Alertes</dt>
                <dd className="text-text-primary">{f[14]}</dd>
              </>
            )}
          </dl>
        </div>
      ) : (
        <p className="mt-4 text-text-tertiary text-[11px]">Sense dades d&apos;implantació</p>
      )}
    </>
  );
}
