"use client";

/**
 * Espai de treball d'una investigació: graf de vinculacions (React Flow, estil de
 * xarxa de l'Organigrama), barra d'eines, progrés del rastreig, inspector del node,
 * panells de duplicats, anàlisi i llistes, i menú contextual (clic dret).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Background, BackgroundVariant, Controls, MiniMap, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow, useOnViewportChange,
  type NodeMouseHandler, type OnNodeDrag,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft, BarChart3, Copy, Download, Eye, Filter, Loader2, Maximize, Network, PanelRight, Play, Search, ShieldAlert, Square, Target, Waypoints, X, ListChecks, Settings2,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { BTN_PRIMARY, BTN_SECONDARY, ICON_BTN, Menu, MenuItem, MenuLabel, MenuSeparator, Modal } from "@/components/organigrama/editor/controls";
import type { Graf, NodeGraf } from "@/lib/investigacio/graf";
import { camiMesCurt } from "@/lib/investigacio/graf";
import type { Posicions } from "@/lib/investigacio/disposicio";
import { llegeixParametres, type ParametresInvestigacio } from "@/lib/investigacio/parametres";
import { api, enCurs, type EstatRastreigApi } from "./api";
import { edgeTypes, nodeTypes, radiNode, type ArestaInv, type NodeInv } from "./graf-elements";
import { getEstat, setEstat } from "./estat-graf";
import { Inspector } from "./Inspector";
import { PanellAnalisi, PanellDuplicats, PanellLlistes } from "./Panells";
import { ControlsParametres } from "./NovaInvestigacio";
import { obreAOrganigrama } from "./organigrama";

interface Investigacio {
  id: string;
  nom: string;
  descripcio: string | null;
  origenId: string | null;
  parametres: ParametresInvestigacio;
  vista: { posicions?: Posicions } | null;
}

type GrafApi = Graf & { origenId: string | null };

/** Ocupa tot l'espai sota la capçalera i al costat del menú lateral (com l'editor d'Organigrama) */
const MARC = "fixed left-0 right-0 top-[48px] bottom-[56px] lg:top-[52px] lg:bottom-0 lg:left-[220px] z-30 bg-background flex flex-col";
type Panell = "inspector" | "duplicats" | "analisi" | "llistes" | null;

export function Espai({ id, canEdit }: { id: string; canEdit: boolean }) {
  return (
    <ReactFlowProvider>
      <EspaiInner id={id} canEdit={canEdit} />
    </ReactFlowProvider>
  );
}

// ─── Disposició en un Web Worker ──────────────────────────────────────────────

let worker: Worker | null = null;
let comptador = 0;
function calculaDisposicio(msg: { tipus: "forces" | "radial"; nodes: unknown[]; arestes: unknown[]; origen?: string | null; opts?: unknown }): Promise<Posicions> {
  return new Promise((resol) => {
    try {
      worker ??= new Worker(new URL("./disposicio.worker.ts", import.meta.url));
    } catch {
      worker = null;
    }
    const id = ++comptador;
    if (!worker) {
      import("@/lib/investigacio/disposicio").then((m) =>
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        resol(msg.tipus === "radial" ? m.disposicioRadial(msg.nodes as any, msg.arestes as any, msg.origen) : m.disposicioForces(msg.nodes as any, msg.arestes as any, msg.opts as any))
      );
      return;
    }
    const w = worker;
    const handler = (e: MessageEvent<{ id: number; posicions: Posicions }>) => {
      if (e.data.id !== id) return;
      w.removeEventListener("message", handler);
      resol(e.data.posicions);
    };
    w.addEventListener("message", handler);
    w.postMessage({ id, ...msg });
  });
}

function EspaiInner({ id, canEdit }: { id: string; canEdit: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const rf = useReactFlow<NodeInv, ArestaInv>();
  const [inv, setInv] = useState<Investigacio | null>(null);
  const [graf, setGraf] = useState<GrafApi | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [estat, setEstatRastreig] = useState<EstatRastreigApi | null>(null);
  const [posicions, setPosicions] = useState<Posicions>({});
  const [calculant, setCalculant] = useState(false);
  const [seleccionat, setSeleccionat] = useState<string | null>(null);
  const [panell, setPanell] = useState<Panell>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; node: NodeGraf | null } | null>(null);
  const [mode, setMode] = useState<{ tipus: "cami" | "fusio"; desde: NodeGraf } | null>(null);
  const [cerca, setCerca] = useState<string | null>(null);
  const [filtres, setFiltres] = useState({ empreses: true, persones: true, nomesVigents: false, ambOcults: false, nivellMax: null as number | null });
  const [menuFiltres, setMenuFiltres] = useState(false);
  const [menuExport, setMenuExport] = useState(false);
  const [parametres, setParametres] = useState<ParametresInvestigacio | null>(null);
  const [nNodes, setNNodes, onNodesChange] = useNodesState<NodeInv>([]);
  const ultimNodes = useRef(0);
  const posicionsRef = useRef(posicions);
  posicionsRef.current = posicions;
  const primerAjust = useRef(false);

  // ── Càrrega ──────────────────────────────────────────────────────────────────
  // Una sola càrrega alhora: si se'n demana una altra mentre n'hi ha una en curs, es reutilitza
  const enCurso = useRef<Promise<GrafApi> | null>(null);
  const carregaGraf = useCallback(async () => {
    if (enCurso.current) return enCurso.current;
    enCurso.current = api<GrafApi>(`/${id}/graf`)
      .then((g) => {
        setGraf(g);
        ultimNodes.current = g.nodes.length;
        return g;
      })
      .finally(() => {
        enCurso.current = null;
      });
    return enCurso.current;
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        const i = await api<Investigacio & { parametres: unknown }>(`/${id}`);
        setInv({ ...i, parametres: llegeixParametres(i.parametres) });
        setPosicions(i.vista?.posicions ?? {});
        await carregaGraf();
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [id, carregaGraf]);

  // Estat del rastreig: cada 2,5 s mentre explora, cada 20 s si no
  const actiu = enCurs(estat);
  useEffect(() => {
    let viu = true;
    const consulta = async () => {
      try {
        const e = await api<EstatRastreigApi>(`/${id}/rastreig`);
        if (!viu) return;
        setEstatRastreig(e);
        if (e.nodes !== ultimNodes.current && ultimNodes.current > 0) carregaGraf();
      } catch { /* es reintenta */ }
    };
    consulta();
    const t = setInterval(consulta, actiu ? 2500 : 20000);
    return () => { viu = false; clearInterval(t); };
  }, [id, actiu, carregaGraf]);
  // En acabar un rastreig, recarrega (duplicats fusionats, fitxes...)
  const estatAnterior = useRef<string | undefined>();
  useEffect(() => {
    const e = estat?.rastreig?.estat;
    if (estatAnterior.current && ["EN_CURS", "PENDENT"].includes(estatAnterior.current) && e && !["EN_CURS", "PENDENT"].includes(e)) carregaGraf();
    estatAnterior.current = e;
  }, [estat, carregaGraf]);

  // ── Disposició ───────────────────────────────────────────────────────────────
  const desaVista = useRef<ReturnType<typeof setTimeout>>();
  const programaDesat = useCallback((p: Posicions) => {
    if (!canEdit) return;
    clearTimeout(desaVista.current);
    desaVista.current = setTimeout(() => {
      api(`/${id}`, { method: "PATCH", body: { vista: { posicions: p } } }).catch(() => null);
    }, 1500);
  }, [id, canEdit]);

  const disposa = useCallback(async (tipus: "forces" | "radial", tot: boolean) => {
    if (!graf) return;
    setCalculant(true);
    const p = posicionsRef.current;
    const nodes = graf.nodes.map((n) => ({ id: n.id, nivell: n.nivell, r: radiNode(n), ...(!tot && p[n.id] ? { x: p[n.id].x, y: p[n.id].y } : {}), fix: !tot && n.marques.includes("FIXAT") && !!p[n.id] }));
    const r = await calculaDisposicio({ tipus, nodes, arestes: graf.arestes.map((a) => ({ source: a.source, target: a.target })), origen: graf.nodes.find((n) => n.origen)?.id, opts: { respectaPosicions: !tot } });
    const nou = tot ? r : { ...p, ...r };
    setPosicions(nou);
    programaDesat(nou);
    setCalculant(false);
    if (tot) setTimeout(() => rf.fitView({ duration: 400, padding: 0.1 }), 50);
  }, [graf, programaDesat, rf]);

  // Nodes nous sense posició → disposició incremental
  useEffect(() => {
    if (!graf || calculant) return;
    const falten = graf.nodes.filter((n) => !posicionsRef.current[n.id]).length;
    if (falten) disposa("forces", Object.keys(posicionsRef.current).length === 0);
  }, [graf, calculant, disposa]);

  // ── Nodes i vincles visibles ─────────────────────────────────────────────────
  const visibles = useMemo(() => {
    if (!graf) return { nodes: [] as NodeGraf[], ids: new Set<string>() };
    const nodes = graf.nodes.filter((n) => (filtres.ambOcults || !n.ocult) && (filtres.nivellMax === null || n.nivell <= filtres.nivellMax));
    return { nodes, ids: new Set(nodes.map((n) => n.id)) };
  }, [graf, filtres.ambOcults, filtres.nivellMax]);

  const importants = useMemo(() => {
    if (!graf) return new Set<string>();
    const ordenats = [...graf.nodes].sort((a, b) => b.grau - a.grau);
    return new Set([...ordenats.slice(0, Math.max(5, Math.ceil(graf.nodes.length * 0.04))).map((n) => n.id), ...graf.nodes.filter((n) => n.origen || n.marques.length).map((n) => n.id)]);
  }, [graf]);

  useEffect(() => {
    setNNodes((prev) => {
      const perId = new Map(prev.map((n) => [n.id, n]));
      return visibles.nodes.filter((n) => posicions[n.id]).map((n) => {
        const r = radiNode(n);
        const p = posicions[n.id];
        const anterior = perId.get(n.id);
        const position = { x: p.x - r, y: p.y - r };
        if (anterior && anterior.data.n === n && anterior.position.x === position.x && anterior.position.y === position.y) return anterior;
        return { id: n.id, type: "entitat" as const, position, data: { n, r, important: importants.has(n.id) }, width: r * 2, height: r * 2, draggable: canEdit, selectable: true };
      });
    });
  }, [visibles, posicions, importants, canEdit, setNNodes]);

  const arestes = useMemo<ArestaInv[]>(() => {
    if (!graf) return [];
    return graf.arestes
      .filter((a) => visibles.ids.has(a.source) && visibles.ids.has(a.target) && (!filtres.nomesVigents || a.actiu))
      .map((a) => ({ id: a.id, source: a.source, target: a.target, type: "vincle" as const, data: { a }, selectable: false, focusable: false }));
  }, [graf, visibles, filtres.nomesVigents]);

  // Veïns per al ressaltat
  const veins = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const a of arestes) {
      (m.get(a.source) ?? m.set(a.source, new Set()).get(a.source)!).add(a.target);
      (m.get(a.target) ?? m.set(a.target, new Set()).get(a.target)!).add(a.source);
    }
    return m;
  }, [arestes]);

  // Filtres de tipus → atenuats; cerca → destacats
  useEffect(() => {
    if (!graf) return;
    const atenuats = new Set(graf.nodes.filter((n) => (!filtres.empreses && n.tipus === "EMPRESA") || (!filtres.persones && n.tipus === "PERSONA")).map((n) => n.id));
    setEstat({ atenuats });
  }, [graf, filtres.empreses, filtres.persones]);
  const coincidencies = useMemo(() => {
    if (!graf || !cerca || cerca.trim().length < 2) return [];
    const q = cerca.trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
    return graf.nodes.filter((n) => [n.nom, ...n.variants, n.cif ?? "", n.municipi ?? ""].some((t) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)));
  }, [graf, cerca]);
  useEffect(() => setEstat({ destacats: new Set(coincidencies.map((n) => n.id)) }), [coincidencies]);
  // La selecció ressalta el node i els seus veïns (passa per davant de la cerca)
  useEffect(() => setEstat({ seleccionat, focus: seleccionat, veinsFocus: seleccionat ? veins.get(seleccionat) ?? new Set() : new Set() }), [seleccionat, veins]);
  useOnViewportChange({ onChange: (v) => { if (Math.abs(v.zoom - getEstat().zoom) > 0.02) setEstat({ zoom: v.zoom }); } });

  const enfoca = useCallback((nodeId: string, seleccionar = true) => {
    const p = posicionsRef.current[nodeId];
    if (p) rf.setCenter(p.x, p.y, { zoom: Math.max(rf.getZoom(), 1), duration: 400 });
    if (seleccionar) {
      setSeleccionat(nodeId);
      setPanell("inspector");
    }
  }, [rf]);

  // Primer ajust de vista
  useEffect(() => {
    if (!primerAjust.current && nNodes.length) {
      primerAjust.current = true;
      setTimeout(() => rf.fitView({ padding: 0.1 }), 60);
    }
  }, [nNodes.length, rf]);

  // ── Accions ──────────────────────────────────────────────────────────────────
  const perId = useMemo(() => new Map((graf?.nodes ?? []).map((n) => [n.id, n])), [graf]);

  const expandeix = useCallback(async (n: NodeGraf, profunditat: number | null) => {
    try {
      await api(`/${id}/rastreig`, { body: { arrels: n.entitatIds, profunditat } });
      toast.success(`Explorant des de ${n.nom}${profunditat === null ? " (sense límit)" : ` (${profunditat} ${profunditat === 1 ? "nivell" : "nivells"})`}`);
      setEstatRastreig((e) => (e?.rastreig ? { ...e, rastreig: { ...e.rastreig, estat: "EN_CURS" } } : e));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [id, toast]);

  const marca = useCallback(async (n: NodeGraf, tipus: string, treure = false) => {
    try {
      await api(`/${id}/marques`, { method: treure ? "DELETE" : "POST", body: { entitatIds: n.entitatIds, tipus } });
      await carregaGraf();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }, [id, carregaGraf, toast]);

  const amaga = useCallback(async (ids: string[], ocult: boolean) => {
    const entitatIds = ids.flatMap((x) => perId.get(x)?.entitatIds ?? []);
    await api(`/${id}/entitats`, { method: "PATCH", body: { entitatIds, ocult } });
    await carregaGraf();
    toast.success(ocult ? `${ids.length} ${ids.length === 1 ? "node amagat" : "nodes amagats"}` : "Nodes visibles", ocult ? { action: { label: "Desfés", onClick: () => amaga(ids, false) } } : undefined);
  }, [id, perId, carregaGraf, toast]);

  const iniciaCami = useCallback((a: NodeGraf, b: NodeGraf) => {
    if (!graf) return;
    const c = camiMesCurt(graf, a.id, b.id, { nomesActius: filtres.nomesVigents });
    if (!c) {
      toast.error(`No hi ha cap camí entre ${a.nom} i ${b.nom}`);
      return;
    }
    setEstat({ camiNodes: new Set(c.nodes), camiArestes: new Set(c.arestes) });
    rf.fitView({ nodes: c.nodes.map((x) => ({ id: x })), duration: 500, padding: 0.3 });
    toast.success(`Camí de ${c.arestes.length} salts: ${c.nodes.map((x) => perId.get(x)?.nom).join(" → ")}`);
  }, [graf, filtres.nomesVigents, rf, toast, perId]);

  const fusiona = useCallback(async (a: NodeGraf, b: NodeGraf) => {
    if (a.tipus !== b.tipus) {
      toast.error("Només es poden fusionar entitats del mateix tipus");
      return;
    }
    if (!confirm(`Confirmes que «${a.nom}» i «${b.nom}» són la mateixa ${a.tipus === "PERSONA" ? "persona" : "empresa"}?`)) return;
    await api(`/${id}/duplicats`, { body: { accio: "fusiona", entitatIds: [...a.entitatIds, ...b.entitatIds] } });
    toast.success("Entitats fusionades");
    await carregaGraf();
  }, [id, carregaGraf, toast]);

  const onNodeClick: NodeMouseHandler<NodeInv> = useCallback((_, node) => {
    const n = node.data.n;
    if (mode) {
      if (n.id !== mode.desde.id) {
        if (mode.tipus === "cami") iniciaCami(mode.desde, n);
        else fusiona(mode.desde, n);
      }
      setMode(null);
      return;
    }
    setSeleccionat(n.id);
    setPanell("inspector");
  }, [mode, iniciaCami, fusiona]);

  const onNodeDragStop: OnNodeDrag<NodeInv> = useCallback((_, __, nodes) => {
    const p = { ...posicionsRef.current };
    for (const n of nodes) p[n.id] = { x: Math.round(n.position.x + n.data.r), y: Math.round(n.position.y + n.data.r) };
    setPosicions(p);
    programaDesat(p);
  }, [programaDesat]);

  // Tecles: Esc neteja, / cerca
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]")) return;
      if (e.key === "Escape") {
        setMode(null);
        setMenu(null);
        setEstat({ camiNodes: new Set(), camiArestes: new Set(), focus: null, veinsFocus: new Set() });
        setCerca(null);
      }
      if (e.key === "/") {
        e.preventDefault();
        setCerca((c) => c ?? "");
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  if (error) {
    return (
      <div className={`${MARC} items-center justify-center p-16`}>
        <div className="bg-red-50 text-red-700 rounded-card p-16 space-y-10 max-w-[420px]">
          <p className="font-medium">No s&apos;ha pogut carregar la investigació</p>
          <p className="text-[13px]">{error}</p>
          <Link href="/investigacio" className={BTN_SECONDARY}>Torna a les investigacions</Link>
        </div>
      </div>
    );
  }

  const r = estat?.rastreig;
  const bloquejat = r?.estat === "BLOQUEJAT";
  const sel = seleccionat ? perId.get(seleccionat) ?? null : null;
  const total = estat?.nodes ?? graf?.nodes.length ?? 0;
  const maxNodes = r?.parametres?.maxNodes ?? inv?.parametres.maxNodes ?? 1500;
  const pendents = estat?.pendents ?? 0;
  const progres = actiu ? Math.min(100, Math.round(((estat?.fets ?? 0) + (estat?.fulles ?? 0)) / Math.max(1, total) * 100)) : 100;
  const ocults = graf?.nodes.filter((n) => n.ocult).length ?? 0;

  return (
    <div className={MARC}>
      {/* Barra d'eines */}
      <div className="h-[52px] shrink-0 bg-surface border-b border-border px-8 flex items-center gap-4">
        <Link href="/investigacio" className={ICON_BTN} aria-label="Torna a les investigacions"><ArrowLeft size={16} /></Link>
        <Waypoints size={16} className="text-text-tertiary hidden sm:block" />
        <h1 className="text-[14px] font-semibold text-text-primary truncate max-w-[30vw]" title={inv?.nom}>{inv?.nom ?? "…"}</h1>
        <div className="w-px h-[20px] bg-border mx-6" />
        <button type="button" className={ICON_BTN} aria-label="Cerca al graf (/)" title="Cerca al graf (/)" onClick={() => setCerca((c) => (c === null ? "" : null))}><Search size={16} /></button>
        <div className="relative">
          <button type="button" className={`${ICON_BTN} ${menuFiltres ? "bg-background" : ""}`} aria-label="Filtres" title="Filtres" onClick={() => setMenuFiltres((m) => !m)}><Filter size={16} /></button>
          {menuFiltres && (
            <Menu onClose={() => setMenuFiltres(false)} className="absolute left-0 top-36 z-40 w-[240px]">
              <MenuLabel>Mostra</MenuLabel>
              <MenuItem label="Empreses" active={filtres.empreses} onClick={() => setFiltres((f) => ({ ...f, empreses: !f.empreses }))} />
              <MenuItem label="Persones" active={filtres.persones} onClick={() => setFiltres((f) => ({ ...f, persones: !f.persones }))} />
              <MenuItem label="Només càrrecs vigents" active={filtres.nomesVigents} onClick={() => setFiltres((f) => ({ ...f, nomesVigents: !f.nomesVigents }))} />
              <MenuItem label={`Nodes amagats (${ocults})`} active={filtres.ambOcults} onClick={() => setFiltres((f) => ({ ...f, ambOcults: !f.ambOcults }))} />
              <MenuSeparator />
              <MenuLabel>Nivells des de l&apos;origen</MenuLabel>
              {[null, 1, 2, 3, 4].map((nv) => (
                <MenuItem key={String(nv)} label={nv === null ? "Tots" : `Fins al nivell ${nv}`} active={filtres.nivellMax === nv} onClick={() => setFiltres((f) => ({ ...f, nivellMax: nv }))} />
              ))}
            </Menu>
          )}
        </div>
        <div className="w-px h-[20px] bg-border mx-6" />
        <button type="button" className={ICON_BTN} title="Disposició de forces" aria-label="Disposició de forces" disabled={calculant} onClick={() => disposa("forces", true)}>
          {calculant ? <Loader2 size={16} className="animate-spin" /> : <Waypoints size={16} />}
        </button>
        <button type="button" className={ICON_BTN} title="Radial des de l'origen" aria-label="Disposició radial" disabled={calculant} onClick={() => disposa("radial", true)}><Target size={16} /></button>
        <button type="button" className={ICON_BTN} title="Ajusta a la pantalla" aria-label="Ajusta a la pantalla" onClick={() => rf.fitView({ duration: 400, padding: 0.1 })}><Maximize size={16} /></button>
        <div className="flex-1" />
        <button type="button" className={`${ICON_BTN} ${panell === "duplicats" ? "bg-brand-light text-brand" : ""}`} title="Possibles duplicats" aria-label="Possibles duplicats" onClick={() => setPanell((p) => (p === "duplicats" ? null : "duplicats"))}><Copy size={16} /></button>
        <button type="button" className={`${ICON_BTN} ${panell === "analisi" ? "bg-brand-light text-brand" : ""}`} title="Anàlisi" aria-label="Anàlisi" onClick={() => setPanell((p) => (p === "analisi" ? null : "analisi"))}><BarChart3 size={16} /></button>
        <button type="button" className={`${ICON_BTN} ${panell === "llistes" ? "bg-brand-light text-brand" : ""}`} title="Encreuament amb llistes" aria-label="Encreuament amb llistes" onClick={() => setPanell((p) => (p === "llistes" ? null : "llistes"))}><ListChecks size={16} /></button>
        <button type="button" className={`${ICON_BTN} ${panell === "inspector" ? "bg-brand-light text-brand" : ""}`} title="Fitxa del node" aria-label="Fitxa del node" onClick={() => setPanell((p) => (p === "inspector" ? null : "inspector"))}><PanelRight size={16} /></button>
        <div className="relative">
          <button type="button" className={ICON_BTN} title="Exporta" aria-label="Exporta" onClick={() => setMenuExport((m) => !m)}><Download size={16} /></button>
          {menuExport && (
            <Menu onClose={() => setMenuExport(false)} className="absolute right-0 top-36 z-40 w-[240px]">
              <MenuItem label="Imatge PNG" onClick={async () => { setMenuExport(false); await exportaPng(inv?.nom ?? "investigacio"); }} />
              <MenuItem label="CSV de nodes" onClick={() => { setMenuExport(false); window.location.href = `/api/investigacio/${id}/graf?format=csv-nodes`; }} />
              <MenuItem label="CSV de vincles" onClick={() => { setMenuExport(false); window.location.href = `/api/investigacio/${id}/graf?format=csv-arestes`; }} />
              <MenuItem label="GEXF (Gephi)" onClick={() => { setMenuExport(false); window.location.href = `/api/investigacio/${id}/graf?format=gexf`; }} />
              <MenuSeparator />
              <MenuItem icon={<Network size={14} />} label="Obre a Organigrama" onClick={async () => {
                setMenuExport(false);
                if (!graf || !inv) return;
                try {
                  const orgId = await obreAOrganigrama(inv.nom, graf, posicionsRef.current, visibles.ids);
                  router.push(`/organigrama/${orgId}`);
                } catch (e) {
                  toast.error((e as Error).message);
                }
              }} />
            </Menu>
          )}
        </div>
        {canEdit && <button type="button" className={ICON_BTN} title="Paràmetres del rastreig" aria-label="Paràmetres del rastreig" onClick={() => setParametres(inv?.parametres ?? null)}><Settings2 size={16} /></button>}
      </div>

      {/* Progrés del rastreig / bloqueig */}
      {bloquejat && (
        <div role="alert" className="shrink-0 bg-amber-50 border-b border-amber-200 text-amber-900 text-[12px] px-12 py-8 flex flex-wrap items-center gap-10">
          <ShieldAlert size={16} className="shrink-0" />
          <span className="flex-1 min-w-[240px]">
            datoscif ha bloquejat l&apos;accés (Acceso restringido). L&apos;exploració s&apos;ha aturat amb {total.toLocaleString("ca-ES")} nodes i {pendents} pendents; el que ja s&apos;ha descarregat es conserva.
            {estat?.client?.pontActiu ? " Hi ha un pont local connectat: torna-ho a provar." : " Pots connectar un pont local des d'un ordinador (vegeu la documentació) o tornar-ho a provar més tard."}
          </span>
          {canEdit && <button type="button" className={BTN_SECONDARY} onClick={() => api(`/${id}/rastreig`, { body: {} }).then(() => setEstatRastreig((e) => e && e.rastreig ? { ...e, rastreig: { ...e.rastreig, estat: "EN_CURS" } } : e)).catch((e) => toast.error(e.message))}>Torna-ho a provar</button>}
        </div>
      )}
      {r && !bloquejat && (actiu || pendents > 0 || r.estat === "ERROR") && (
        <div className="h-[36px] shrink-0 px-12 bg-surface border-b border-border flex items-center gap-12 text-[12px]" aria-live="polite">
          <div className="w-[160px] h-[6px] rounded-pill bg-border overflow-hidden" role="progressbar" aria-valuenow={progres} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full transition-all ${r.estat === "ERROR" ? "bg-red-500" : "bg-sky-500"}`} style={{ width: `${progres}%` }} />
          </div>
          <span className="text-text-secondary tabular-nums">
            {actiu ? (r.estat === "ATURANT" ? "Aturant…" : "Explorant") : r.estat === "ERROR" ? "Error" : "Aturada"}
            {" · "}{total.toLocaleString("ca-ES")} nodes · {pendents} en cua{estat?.errors ? <span className="text-red-700"> · {estat.errors} errors</span> : null}
            {total >= maxNodes && <span className="text-amber-700"> · límit de {maxNodes.toLocaleString("ca-ES")} nodes</span>}
          </span>
          <div className="flex-1" />
          {canEdit && (actiu
            ? <button type="button" className={`${BTN_SECONDARY} h-[26px]`} onClick={() => api(`/${id}/rastreig`, { method: "DELETE" }).catch(() => null)}><Square size={12} /> Atura</button>
            : <button type="button" className={`${BTN_PRIMARY} h-[26px]`} onClick={() => api(`/${id}/rastreig`, { body: {} }).then(() => setEstatRastreig((e) => e && e.rastreig ? { ...e, rastreig: { ...e.rastreig, estat: "EN_CURS" } } : e))}><Play size={12} /> Reprèn</button>)}
        </div>
      )}

      {/* Llenç i panells */}
      <div className="flex-1 min-h-0 flex relative">
        <div className="flex-1 min-w-0 relative inv-canvas">
          {cerca !== null && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 w-[min(420px,calc(100%-24px))] bg-surface rounded-card shadow-card-hover border border-border">
              <div className="flex items-center gap-8 px-10 h-[40px]">
                <Search size={14} className="text-text-tertiary" />
                <input autoFocus value={cerca} onChange={(e) => setCerca(e.target.value)} placeholder="Cerca empreses, persones, CIF, municipi…" className="flex-1 text-[13px] outline-none bg-transparent"
                  onKeyDown={(e) => { if (e.key === "Enter" && coincidencies[0]) enfoca(coincidencies[0].id); if (e.key === "Escape") setCerca(null); }} />
                <span className="text-[11px] text-text-tertiary tabular-nums">{cerca.trim().length >= 2 ? `${coincidencies.length}` : ""}</span>
                <button type="button" className="text-text-tertiary hover:text-text-primary" onClick={() => setCerca(null)} aria-label="Tanca la cerca"><X size={14} /></button>
              </div>
              {coincidencies.length > 0 && (
                <div className="max-h-[240px] overflow-y-auto border-t border-border">
                  {coincidencies.slice(0, 30).map((n) => (
                    <button key={n.id} type="button" onClick={() => enfoca(n.id)} className="w-full flex items-center gap-8 px-12 py-6 text-left hover:bg-background">
                      <span className="w-[8px] h-[8px] rounded-full shrink-0" style={{ background: n.tipus === "EMPRESA" ? "#f59e0b" : "#0f4c81" }} />
                      <span className="text-[12px] text-text-primary truncate flex-1">{n.nom}</span>
                      <span className="text-[11px] text-text-tertiary">{n.grau} vincles</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {mode && (
            <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 px-14 py-8 rounded-pill bg-brand text-white text-[12px] shadow-card-hover flex items-center gap-10">
              {mode.tipus === "cami" ? "Tria el node de destinació del camí" : `Tria l'entitat que és la mateixa que «${mode.desde.nom}»`} · Esc per cancel·lar
              <button type="button" onClick={() => setMode(null)} aria-label="Cancel·la"><X size={14} /></button>
            </div>
          )}
          {!graf && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-10 text-text-tertiary">
              <Loader2 size={20} className="animate-spin" />
              <p className="text-[13px]">Carregant el graf…</p>
            </div>
          )}
          {graf && graf.nodes.length <= 1 && !actiu && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-10 text-center p-16 pointer-events-none">
              <p className="text-[14px] font-medium text-text-primary">No s&apos;han trobat vinculacions amb aquests paràmetres</p>
              {canEdit && <button type="button" className={`${BTN_SECONDARY} pointer-events-auto`} onClick={() => setParametres(inv?.parametres ?? null)}>Amplia els paràmetres</button>}
            </div>
          )}
          <ReactFlow<NodeInv, ArestaInv>
            nodes={nNodes}
            edges={arestes}
            onNodesChange={onNodesChange}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onlyRenderVisibleElements
            minZoom={0.05}
            maxZoom={3}
            nodesConnectable={false}
            elementsSelectable
            onNodeClick={onNodeClick}
            onNodeDragStop={onNodeDragStop}
            onNodeMouseEnter={(_, n) => { if (!getEstat().camiNodes.size) setEstat({ focus: n.id, veinsFocus: veins.get(n.id) ?? new Set() }); }}
            onNodeMouseLeave={() => { const s = getEstat().seleccionat; setEstat({ focus: s, veinsFocus: s ? veins.get(s) ?? new Set() : new Set() }); }}
            onNodeContextMenu={(e, n) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, node: n.data.n }); }}
            onPaneContextMenu={(e) => { e.preventDefault(); setMenu({ x: (e as React.MouseEvent).clientX, y: (e as React.MouseEvent).clientY, node: null }); }}
            onPaneClick={() => { setSeleccionat(null); setMenu(null); setEstat({ focus: null, veinsFocus: new Set(), camiNodes: new Set(), camiArestes: new Set() }); }}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#D5DDE6" />
            <Controls showInteractive={false} position="bottom-left" />
            <MiniMap pannable zoomable position="bottom-right" nodeColor={(n) => { const d = (n as NodeInv).data.n; return d.origen ? "#dc2626" : d.tipus === "EMPRESA" ? "#f59e0b" : "#0f4c81"; }} maskColor="rgba(244,246,248,.7)" style={{ width: 160, height: 110 }} />
          </ReactFlow>
          {/* Llegenda i barra d'estat */}
          <div className="absolute left-56 bottom-10 z-10 hidden md:flex items-center gap-12 px-10 py-4 rounded-pill bg-surface/90 border border-border text-[11px] text-text-secondary">
            <span className="flex items-center gap-4"><span className="w-[9px] h-[9px] rounded-full bg-red-600" />Origen</span>
            <span className="flex items-center gap-4"><span className="w-[9px] h-[9px] rounded-full bg-amber-500" />Empresa</span>
            <span className="flex items-center gap-4"><span className="w-[9px] h-[9px] rounded-full bg-brand" />Persona</span>
            <span className="flex items-center gap-4"><span className="w-[16px] border-t border-dashed border-text-tertiary" />Càrrec finalitzat</span>
            <span className="tabular-nums text-text-tertiary">· {visibles.nodes.length.toLocaleString("ca-ES")} nodes · {arestes.length.toLocaleString("ca-ES")} vincles{ocults ? ` · ${ocults} amagats` : ""}</span>
          </div>
        </div>

        {panell && (
          <aside className="w-[340px] max-w-[90vw] shrink-0 bg-surface border-l border-border overflow-y-auto absolute right-0 top-0 bottom-0 z-30 md:static shadow-card-hover md:shadow-none">
            {panell === "inspector" && (
              <Inspector
                investigacioId={id}
                node={sel}
                canEdit={canEdit}
                graf={graf}
                onTanca={() => setPanell(null)}
                onEnfoca={(entitatId) => { const n = graf?.nodes.find((x) => x.entitatIds.includes(entitatId)); if (n) enfoca(n.id); }}
                onExpandeix={expandeix}
                onCanvi={carregaGraf}
                onAmaga={(n) => amaga([n.id], true)}
                onCami={(n) => setMode({ tipus: "cami", desde: n })}
              />
            )}
            {panell === "duplicats" && graf && <PanellDuplicats investigacioId={id} canEdit={canEdit} graf={graf} onTanca={() => setPanell(null)} onCanvi={carregaGraf} onEnfoca={(eid) => { const n = graf.nodes.find((x) => x.entitatIds.includes(eid)); if (n) enfoca(n.id, false); }} />}
            {panell === "analisi" && graf && <PanellAnalisi graf={graf} onTanca={() => setPanell(null)} onEnfoca={(nid) => enfoca(nid)} onCami={iniciaCami} />}
            {panell === "llistes" && graf && <PanellLlistes investigacioId={id} canEdit={canEdit} onTanca={() => setPanell(null)} onCanvi={carregaGraf} onEnfoca={(eid) => { const n = graf.nodes.find((x) => x.entitatIds.includes(eid)); if (n) enfoca(n.id); }} />}
          </aside>
        )}
      </div>

      {/* Menú contextual */}
      {menu && (
        <Menu onClose={() => setMenu(null)} className="fixed z-50 w-[250px]" style={{ left: Math.min(menu.x, window.innerWidth - 260), top: Math.min(menu.y, window.innerHeight - 420) }}>
          {menu.node ? (
            <>
              <MenuLabel>{menu.node.nom.slice(0, 40)}</MenuLabel>
              {canEdit && (
                <>
                  <MenuItem icon={<Waypoints size={14} />} label="Expandeix 1 nivell" onClick={() => { expandeix(menu.node!, 1); setMenu(null); }} />
                  <MenuItem label="Expandeix 2 nivells" onClick={() => { expandeix(menu.node!, 2); setMenu(null); }} />
                  <MenuItem label="Expandeix 3 nivells" onClick={() => { expandeix(menu.node!, 3); setMenu(null); }} />
                  <MenuItem label="Expandeix sense límit" onClick={() => { expandeix(menu.node!, null); setMenu(null); }} />
                  <MenuSeparator />
                  {(["SOSPITOS", "CONTRINCANT", "CARREC_PUBLIC", "ADJUDICATARI", "FIXAT"] as const).map((t) => {
                    const te = menu.node!.marques.includes(t);
                    const etiq = { SOSPITOS: "sospitós", CONTRINCANT: "contrincant", CARREC_PUBLIC: "càrrec públic", ADJUDICATARI: "adjudicatari", FIXAT: "fixat" }[t];
                    return <MenuItem key={t} label={te ? `Treu «${etiq}»` : `Marca com a ${etiq}`} active={te} onClick={() => { marca(menu.node!, t, te); setMenu(null); }} />;
                  })}
                  <MenuSeparator />
                </>
              )}
              <MenuItem label="Camí més curt fins a…" onClick={() => { setMode({ tipus: "cami", desde: menu.node! }); setMenu(null); }} />
              <MenuItem label="Ressalta els veïns" onClick={() => { setEstat({ focus: menu.node!.id, veinsFocus: veins.get(menu.node!.id) ?? new Set() }); setSeleccionat(menu.node!.id); setMenu(null); }} />
              {canEdit && <MenuItem label="És la mateixa que…" onClick={() => { setMode({ tipus: "fusio", desde: menu.node! }); setMenu(null); }} />}
              <MenuItem label="Obre a datoscif ↗" onClick={() => { window.open(`https://www.datoscif.es/${menu.node!.tipus === "PERSONA" ? "directivo" : "empresa"}/${menu.node!.slugs[0]}`, "_blank", "noopener"); setMenu(null); }} />
              {canEdit && (
                <>
                  <MenuSeparator />
                  <MenuItem icon={<Eye size={14} />} label={menu.node.ocult ? "Mostra" : "Amaga"} danger={!menu.node.ocult} onClick={() => { amaga([menu.node!.id], !menu.node!.ocult); setMenu(null); }} />
                  <MenuItem label="Amaga les fulles veïnes" danger onClick={() => {
                    const fulles = [...(veins.get(menu.node!.id) ?? [])].filter((v) => (veins.get(v)?.size ?? 0) <= 1 && !perId.get(v)?.origen);
                    if (fulles.length) amaga(fulles, true);
                    setMenu(null);
                  }} />
                </>
              )}
            </>
          ) : (
            <>
              <MenuItem icon={<Maximize size={14} />} label="Ajusta a la pantalla" onClick={() => { rf.fitView({ duration: 400, padding: 0.1 }); setMenu(null); }} />
              <MenuItem label="Neteja el ressaltat" onClick={() => { setEstat({ camiNodes: new Set(), camiArestes: new Set(), focus: null, veinsFocus: new Set() }); setMenu(null); }} />
              {ocults > 0 && <MenuItem label={`Mostra els amagats (${ocults})`} onClick={() => { setFiltres((f) => ({ ...f, ambOcults: true })); setMenu(null); }} />}
            </>
          )}
        </Menu>
      )}

      {parametres && inv && (
        <Modal title="Paràmetres del rastreig" onClose={() => setParametres(null)} width={600}
          footer={<>
            <button type="button" className={BTN_SECONDARY} onClick={() => setParametres(null)}>Cancel·la</button>
            <button type="button" className={BTN_SECONDARY} onClick={async () => {
              await api(`/${id}`, { method: "PATCH", body: { parametres } });
              setInv({ ...inv, parametres });
              setParametres(null);
              toast.success("Paràmetres desats");
            }}>Desa</button>
            <button type="button" className={BTN_PRIMARY} onClick={async () => {
              await api(`/${id}`, { method: "PATCH", body: { parametres } });
              await api(`/${id}/rastreig`, { body: { profunditat: parametres.profunditat, parametres } });
              setInv({ ...inv, parametres });
              setParametres(null);
              setEstatRastreig((e) => e && e.rastreig ? { ...e, rastreig: { ...e.rastreig, estat: "EN_CURS" } } : e);
              toast.success("Rastreig en marxa");
            }}>Desa i explora</button>
          </>}
        >
          <ControlsParametres p={parametres} onChange={setParametres} />
        </Modal>
      )}
    </div>
  );
}

async function exportaPng(nom: string) {
  const el = document.querySelector(".inv-canvas .react-flow__viewport") as HTMLElement | null;
  const cont = document.querySelector(".inv-canvas .react-flow") as HTMLElement | null;
  if (!el || !cont) return;
  const { toPng } = await import("html-to-image");
  const url = await toPng(cont, { backgroundColor: "#F4F6F8", pixelRatio: 2, filter: (n) => !(n instanceof HTMLElement && (n.classList?.contains("react-flow__minimap") || n.classList?.contains("react-flow__controls"))) });
  const a = document.createElement("a");
  a.href = url;
  a.download = `${nom.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}.png`;
  a.click();
}
