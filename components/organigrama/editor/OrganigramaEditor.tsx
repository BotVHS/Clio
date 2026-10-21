"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useViewport,
  ViewportPortal,
  type Connection,
  type FinalConnectionState,
  type NodeChange,
  type NodeMouseHandler,
  type OnNodeDrag,
  type OnSelectionChangeParams,
  type XYPosition,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  ancestors,
  autoLayout,
  buildTree,
  descendants,
  hiddenByCollapse,
  isHierarchy,
  isTreeNode,
  placeNear,
  wouldCreateCycle,
} from "@/lib/organigrama/layout";
import { renderThumbnail } from "@/lib/organigrama/export";
import { mindmapInfo, mindmapLayout, mindmapPlaceNear } from "@/lib/organigrama/mindmap";
import { forceLayout } from "@/lib/organigrama/force";
import {
  getTheme,
  newId,
  normalizeDocument,
  resolveAccent,
  type Ambit,
  type OrgConfig,
  type OrgDocument,
  type OrgEdge,
  type OrgEdgeKind,
  type OrgNode,
  type OrgNodeData,
  type OrgNodeKind,
  type ViewMode,
} from "@/lib/organigrama/types";
import { EditorContext, type EditorContextValue } from "./context";
import { NODE_TYPES } from "./nodes";
import { EDGE_TYPES } from "./OrgEdge";
import { Toolbar } from "./Toolbar";
import { Palette, makeNode, PALETTE_MIME, type PaletteItem } from "./Palette";
import { Inspector } from "./Inspector";
import { ContextMenu, type ContextMenuState } from "./ContextMenu";
import { SearchBar, StatusBar, ShortcutsHelp, Legend, NodeSheet } from "./panels";
import { ExportDialog, ImportDialog } from "./dialogs";
import { VersionsPanel } from "./VersionsPanel";
import { ShareDialog } from "./ShareDialog";
import { FocusBanner, type OrgFilter, matchesFilter } from "./focus";
import { BTN_PRIMARY, BTN_SECONDARY } from "./controls";
import { AtlesVincleFranja } from "./AtlesVincle";
import type { OrganigramaAtlesVincle } from "@/lib/atles-organigrama";

// ─── Tipus compartits amb la resta de components de l'editor ─────────────────

export interface DiagramMeta {
  id: string;
  nom: string;
  descripcio: string | null;
  ambit: Ambit;
  territori: string | null;
  revisio: number;
  permisos: { editar: boolean; eliminar: boolean; compartir?: boolean };
  isAdmin?: boolean;
  restringitTerritori?: boolean;
  /** Només a l'enllaç públic: data de caducitat */
  caduca?: string;
  editatPer?: { name: string } | null;
  updatedAt?: string;
  /** Vincle amb l'Atles (null si és un organigrama lliure) */
  atles?: OrganigramaAtlesVincle | null;
}

export type SaveState = "saved" | "dirty" | "saving" | "error" | "conflict";
export type AlignMode = "left" | "center" | "right" | "top" | "middle" | "bottom" | "distH" | "distV";

export interface EditorActions {
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  addFromPalette: (item: PaletteItem, at?: XYPosition) => void;
  addRelative: (id: string, relation: "child" | "sibling") => void;
  deleteSelection: (withSubtree?: boolean) => void;
  duplicateSelection: (withSubtree?: boolean) => void;
  copySelection: (cut?: boolean) => void;
  paste: (at?: XYPosition) => void;
  selectAll: () => void;
  selectIds: (ids: string[]) => void;
  toggleLock: () => void;
  toggleCollapse: (id: string) => void;
  setCollapsedAll: (collapsed: boolean) => void;
  relayout: (rootId?: string) => void;
  align: (mode: AlignMode) => void;
  updateNodeData: (id: string, patch: Partial<OrgNodeData>) => void;
  updateSelectedData: (patch: Partial<OrgNodeData>) => void;
  updateNode: (id: string, patch: Partial<OrgNode>) => void;
  updateEdgeData: (id: string, patch: Partial<OrgEdge["data"]>) => void;
  changeNodeType: (id: string, type: OrgNodeKind) => void;
  reverseEdge: (id: string) => void;
  deleteEdge: (id: string) => void;
  setConfig: (patch: Partial<OrgConfig>) => void;
  focusNode: (id: string) => void;
  startEdit: (id: string) => void;
  insertDocument: (doc: Pick<OrgDocument, "nodes" | "edges">, mode: "append" | "replace") => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  /** Puja un nivell: passa a dependre del superior del seu superior */
  promote: (id: string) => void;
  setView: (view: ViewMode) => void;
  /** Mode focus: mostra només la branca d'aquest node (null per sortir) */
  setFocus: (id: string | null) => void;
}

const CLIPBOARD_KEY = "clio:organigrama:clipboard";

/** Parts del node que es desen (sense estat d'interfície). */
function cleanNode(n: OrgNode): OrgNode {
  const out: OrgNode = { id: n.id, type: n.type, position: n.position, data: n.data };
  if (n.parentId) out.parentId = n.parentId;
  if (n.width && (n.type === "grup" || n.type === "text" || n.type === "forma")) {
    out.width = n.width;
    out.height = n.height;
  }
  if (n.zIndex) out.zIndex = n.zIndex;
  return out;
}

function cleanEdge(e: OrgEdge): OrgEdge {
  return { id: e.id, source: e.source, target: e.target, type: "org", data: e.data };
}

interface Snapshot {
  nodes: OrgNode[];
  edges: OrgEdge[];
  config: OrgConfig;
}

function serialize(s: Snapshot): string {
  return JSON.stringify([s.nodes.map(cleanNode), s.edges.map(cleanEdge), s.config]);
}

/** Treu un node d'un grup i el passa a coordenades absolutes. */
function detachFromGroup(n: OrgNode, abs: XYPosition): OrgNode {
  const out = { ...n, position: { x: abs.x, y: abs.y } };
  delete out.parentId;
  delete out.extent;
  return out;
}

/** Els grups han d'anar abans que els seus fills a l'array de React Flow. */
function sortGroupsFirst(nodes: OrgNode[]): OrgNode[] {
  const groups = nodes.filter((n) => n.type === "grup");
  if (!groups.length) return nodes;
  return [...groups, ...nodes.filter((n) => n.type !== "grup")];
}

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return desktop;
}

// ─── Carregador ───────────────────────────────────────────────────────────────

export function OrganigramaEditor({ id, publicToken }: { id?: string; publicToken?: string }) {
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; meta: DiagramMeta; doc: OrgDocument; key: number }
  >({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const url = publicToken ? `/api/share/organigrama/${encodeURIComponent(publicToken)}` : `/api/organigrama/${id}`;
      const res = await fetch(url, { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "No s'ha pogut carregar l'organigrama");
      const { dades, ...meta } = body;
      setState({ status: "ready", meta, doc: normalizeDocument(dades), key: Date.now() });
    } catch (e) {
      setState({ status: "error", message: e instanceof Error ? e.message : "Error desconegut" });
    }
  }, [id, publicToken]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div
      className={
        publicToken
          ? "fixed inset-0 bg-background flex flex-col"
          : "fixed left-0 right-0 top-[48px] bottom-[56px] lg:top-[52px] lg:bottom-0 lg:left-[220px] z-30 bg-background flex flex-col"
      }
    >
      {state.status === "loading" && (
        <div className="flex-1 flex items-center justify-center text-text-secondary gap-8 text-[13px]">
          <Loader2 size={16} className="animate-spin" /> Carregant l&apos;organigrama…
        </div>
      )}
      {state.status === "error" && (
        <div className="flex-1 flex flex-col items-center justify-center gap-12 p-24 text-center">
          <AlertTriangle size={28} className="text-amber-600" />
          <p className="text-[15px] font-semibold text-text-primary">{state.message}</p>
          <div className="flex gap-8">
            <button type="button" className={BTN_PRIMARY} onClick={load}>
              Tornar-hi
            </button>
            {!publicToken && (
              <Link href="/organigrama" className={BTN_SECONDARY}>
                Tornar a la llista
              </Link>
            )}
          </div>
        </div>
      )}
      {state.status === "ready" && (
        <ReactFlowProvider key={state.key}>
          <EditorInner initialMeta={state.meta} initialDoc={state.doc} reload={load} publicMode={!!publicToken} />
        </ReactFlowProvider>
      )}
    </div>
  );
}

// ─── Editor ───────────────────────────────────────────────────────────────────

function EditorInner({
  initialMeta,
  initialDoc,
  reload,
  publicMode = false,
}: {
  initialMeta: DiagramMeta;
  initialDoc: OrgDocument;
  reload: () => void;
  publicMode?: boolean;
}) {
  const toast = useToast();
  const router = useRouter();
  const rf = useReactFlow<OrgNode, OrgEdge>();
  const isDesktop = useIsDesktop();
  const readOnly = publicMode || !initialMeta.permisos.editar || !isDesktop;

  const [meta, setMeta] = useState(initialMeta);
  const [nodes, setNodes, onNodesChange] = useNodesState<OrgNode>(sortGroupsFirst(initialDoc.nodes));
  const [edges, setEdges, onEdgesChange] = useEdgesState<OrgEdge>(initialDoc.edges);
  const [config, setConfigState] = useState<OrgConfig>(initialDoc.config);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [menu, setMenu] = useState<ContextMenuState | null>(null);
  const [connectKind, setConnectKind] = useState<OrgEdgeKind>("jerarquia");
  const [paletteOpen, setPaletteOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hitIndex, setHitIndex] = useState(0);
  const [dialog, setDialog] = useState<null | "export" | "import" | "shortcuts" | "versions" | "share">(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [filter, setFilter] = useState<OrgFilter | null>(null);
  const [guides, setGuides] = useState<{ v: { x: number; y1: number; y2: number } | null; h: { y: number; x1: number; x2: number } | null }>({ v: null, h: null });
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [conflictBy, setConflictBy] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [sheetNodeId, setSheetNodeId] = useState<string | null>(null);
  const [, forceRender] = useState(0);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const nodesRef = useRef(nodes);
  const edgesRef = useRef(edges);
  const configRef = useRef(config);
  const hiddenRef = useRef<Set<string>>(new Set());
  const editingRef = useRef(editingId);
  const focusRef = useRef<string | null>(null);
  editingRef.current = editingId;
  nodesRef.current = nodes;
  edgesRef.current = edges;
  configRef.current = config;
  const theme = getTheme(config.theme);
  const nodesInitialized = useNodesInitialized();

  // ── Estructura derivada ────────────────────────────────────────────────────
  const tree = useMemo(() => buildTree(nodes, edges), [nodes, edges]);
  const hidden = useMemo(() => {
    const h = hiddenByCollapse(nodes, tree);
    const hiddenLayers = new Set(config.layers.filter((l) => !l.visible).map((l) => l.id));
    if (hiddenLayers.size) {
      nodes.forEach((n) => {
        if (n.data.layerId && hiddenLayers.has(n.data.layerId)) h.add(n.id);
      });
    }
    if (focusId && nodes.some((n) => n.id === focusId)) {
      // Mode focus: només la branca seleccionada (i els fills dels grups que hi són)
      const keep = new Set([focusId, ...descendants(tree, focusId)]);
      nodes.forEach((n) => {
        if (!keep.has(n.id) && !(n.parentId && keep.has(n.parentId))) h.add(n.id);
      });
    }
    return h;
  }, [nodes, tree, focusId, config.layers]);
  hiddenRef.current = hidden;
  focusRef.current = focusId;
  const mindmap = useMemo(() => (config.view === "mindmap" ? mindmapInfo(nodes, edges, tree) : null), [config.view, nodes, edges, tree]);
  const descendantCount = useMemo(() => {
    const m = new Map<string, number>();
    nodes.forEach((n) => {
      if (tree.childrenOf.has(n.id)) m.set(n.id, descendants(tree, n.id).length);
    });
    return m;
  }, [nodes, tree]);

  const selectedNodes = useMemo(() => nodes.filter((n) => n.selected), [nodes]);
  const selectedEdges = useMemo(() => edges.filter((e) => e.selected), [edges]);

  // ── Cerca ─────────────────────────────────────────────────────────────────
  const hits = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "");
    if (!searchOpen || !q) return null;
    const norm = (s?: string) => (s ?? "").toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "");
    return nodes
      .filter((n) => {
        const d = n.data;
        const hay = [d.nom, d.carrec, d.territori, d.email, d.notes, d.text, d.codi, ...(d.etiquetes ?? []), ...(d.membres ?? []).flatMap((m) => [m.nom, m.carrec])]
          .map(norm)
          .join(" ");
        return hay.includes(q);
      })
      .map((n) => n.id);
  }, [nodes, query, searchOpen]);
  const filterSet = useMemo(
    () => (filter ? new Set(nodes.filter((n) => matchesFilter(n, filter)).map((n) => n.id)) : null),
    [nodes, filter],
  );
  const hitSet = useMemo(() => {
    if (!hits && !filterSet) return null;
    if (hits && filterSet) return new Set(hits.filter((id) => filterSet.has(id)));
    return hits ? new Set(hits) : filterSet;
  }, [hits, filterSet]);
  const activeHit = hits && hits.length ? hits[Math.min(hitIndex, hits.length - 1)] : null;

  // ── Nodes i connexions tal com es pinten ──────────────────────────────────
  const renderNodes = useMemo(
    () =>
      nodes.map((n) => {
        const h = hidden.has(n.id);
        const draggable = !readOnly && !n.data.locked;
        if (!!n.hidden === h && n.draggable === draggable) return n;
        return { ...n, hidden: h, draggable };
      }),
    [nodes, hidden, readOnly],
  );

  const renderEdges = useMemo(
    () =>
      edges.map((e) => {
        const kind = e.data?.kind ?? "jerarquia";
        const color = e.selected ? "#0f4c81" : e.data?.color && !theme.mono ? resolveAccent(e.data.color).base : theme.vars.edge;
        const arrow = e.data?.arrow ?? (kind === "dependencia" ? "end" : "none");
        const marker = { type: MarkerType.ArrowClosed, width: 14, height: 14, color };
        return {
          ...e,
          type: "org",
          hidden: hidden.has(e.source) || hidden.has(e.target),
          markerEnd: arrow === "end" || arrow === "both" ? marker : undefined,
          markerStart: arrow === "both" ? marker : undefined,
        };
      }),
    [edges, hidden, theme],
  );

  // ── Historial (desfer / refer) ────────────────────────────────────────────
  const history = useRef<{ past: Snapshot[]; future: Snapshot[] }>({ past: [], future: [] });
  const baseline = useRef<{ key: string; snap: Snapshot } | null>(null);
  const lastSavedKey = useRef<string | null>(null);
  const historyTimer = useRef<ReturnType<typeof setTimeout>>();
  const dragging = nodes.some((n) => n.dragging);

  const currentSnapshot = useCallback(
    (): Snapshot => ({
      nodes: nodesRef.current.map(cleanNode),
      edges: edgesRef.current.map(cleanEdge),
      config: configRef.current,
    }),
    [],
  );

  const commitHistory = useCallback(() => {
    clearTimeout(historyTimer.current);
    const snap = currentSnapshot();
    const key = serialize(snap);
    if (!baseline.current || baseline.current.key === key) return;
    history.current.past.push(baseline.current.snap);
    if (history.current.past.length > 100) history.current.past.shift();
    history.current.future = [];
    baseline.current = { key, snap };
    forceRender((x) => x + 1);
  }, [currentSnapshot]);

  const docKey = useMemo(
    () => (ready && !dragging ? serialize({ nodes, edges, config }) : null),
    [ready, dragging, nodes, edges, config],
  );

  useEffect(() => {
    if (!docKey) return;
    if (!baseline.current) {
      baseline.current = { key: docKey, snap: currentSnapshot() };
      lastSavedKey.current = docKey;
      return;
    }
    if (docKey === baseline.current.key) return;
    clearTimeout(historyTimer.current);
    historyTimer.current = setTimeout(commitHistory, 300);
  }, [docKey, commitHistory, currentSnapshot]);

  const applySnapshot = useCallback(
    (s: Snapshot) => {
      setNodes(sortGroupsFirst(s.nodes));
      setEdges(s.edges);
      setConfigState(s.config);
      baseline.current = { key: serialize(s), snap: s };
      setEditingId(null);
    },
    [setNodes, setEdges],
  );

  const undo = useCallback(() => {
    commitHistory();
    const prev = history.current.past.pop();
    if (!prev || !baseline.current) return;
    history.current.future.push(baseline.current.snap);
    applySnapshot(prev);
    forceRender((x) => x + 1);
  }, [applySnapshot, commitHistory]);

  const redo = useCallback(() => {
    const next = history.current.future.pop();
    if (!next || !baseline.current) return;
    history.current.past.push(baseline.current.snap);
    applySnapshot(next);
    forceRender((x) => x + 1);
  }, [applySnapshot]);

  // ── Desament automàtic ────────────────────────────────────────────────────
  const revisio = useRef(initialMeta.revisio);
  const saving = useRef(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>();
  const retries = useRef(0);
  const lastThumb = useRef(0);
  const conflictRef = useRef(false);

  const buildDoc = useCallback((): OrgDocument => {
    return {
      versio: 1,
      nodes: nodesRef.current.map(cleanNode),
      edges: edgesRef.current.map(cleanEdge),
      config: configRef.current,
      viewport: rf.getViewport(),
    };
  }, [rf]);

  const save = useCallback(
    async (opts: { force?: boolean } = {}) => {
      if (readOnly || saving.current || (conflictRef.current && !opts.force)) return;
      clearTimeout(saveTimer.current);
      const key = serialize(currentSnapshot());
      if (!opts.force && key === lastSavedKey.current) {
        setSaveState("saved");
        return;
      }
      saving.current = true;
      setSaveState("saving");
      const payload: Record<string, unknown> = { dades: buildDoc() };
      if (!opts.force) payload.revisio = revisio.current;
      if (Date.now() - lastThumb.current > 60_000 && wrapperRef.current) {
        const thumb = await renderThumbnail(wrapperRef.current, rf.getNodes(), (ns) => rf.getNodesBounds(ns as OrgNode[]), theme.vars.canvas);
        if (thumb) {
          payload.miniatura = thumb;
          lastThumb.current = Date.now();
        }
      }
      try {
        const res = await fetch(`/api/organigrama/${meta.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body = await res.json().catch(() => ({}));
        if (res.status === 409) {
          conflictRef.current = true;
          setConflictBy(body.error ?? "Una altra persona ha desat canvis");
          setSaveState("conflict");
          return;
        }
        if (!res.ok) throw new Error(body.error || "Error en desar");
        revisio.current = body.revisio;
        lastSavedKey.current = key;
        retries.current = 0;
        conflictRef.current = false;
        setConflictBy(null);
        const nowKey = serialize(currentSnapshot());
        setSaveState(nowKey === key ? "saved" : "dirty");
      } catch (e) {
        setSaveState("error");
        retries.current++;
        if (retries.current <= 3) {
          saveTimer.current = setTimeout(() => save(), [2000, 5000, 15000][retries.current - 1]);
        } else {
          toast.error(e instanceof Error ? e.message : "No s'han pogut desar els canvis", {
            action: { label: "Tornar-hi", onClick: () => { retries.current = 0; save(); } },
          });
        }
      } finally {
        saving.current = false;
      }
    },
    [readOnly, currentSnapshot, buildDoc, rf, theme.vars.canvas, meta.id, toast],
  );

  useEffect(() => {
    if (!docKey || readOnly || lastSavedKey.current === null) return;
    if (docKey === lastSavedKey.current) return;
    if (!conflictRef.current) setSaveState((s) => (s === "saving" ? s : "dirty"));
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => save(), 1500);
  }, [docKey, readOnly, save]);

  // Si hi ha canvis sense desar: avisar abans de sortir i desar en amagar la pestanya
  useEffect(() => {
    const unsaved = saveState === "dirty" || saveState === "saving" || saveState === "error";
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!unsaved) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onHide = () => {
      if (document.visibilityState === "hidden" && unsaved) save();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [saveState, save]);

  const resolveConflict = useCallback(
    async (mode: "theirs" | "mine") => {
      if (mode === "theirs") {
        reload();
        return;
      }
      // Es desa l'estat del servidor com a versió abans de sobreescriure'l
      await fetch(`/api/organigrama/${meta.id}/versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: `Abans de sobreescriure (${new Date().toLocaleString("ca-ES")})` }),
      }).catch(() => null);
      conflictRef.current = false;
      setConflictBy(null);
      await save({ force: true });
    },
    [meta.id, reload, save],
  );

  // ── Layout ─────────────────────────────────────────────────────────────────
  const [layoutRequest, setLayoutRequest] = useState<{ n: number; rootId?: string; fit?: boolean }>({ n: 0 });
  const layoutDone = useRef(0);
  const requestLayout = useCallback((opts: { rootId?: string; fit?: boolean } = {}) => {
    setLayoutRequest((r) => ({ n: r.n + 1, ...opts }));
  }, []);

  /** Calcula la disposició segons la vista activa (organigrama o mapa mental). */
  const computeLayout = useCallback((ns: OrgNode[], rootId?: string): OrgNode[] => {
    const cfg = configRef.current;
    if (cfg.cardStyle === "cercle") {
      return forceLayout(ns, edgesRef.current, { linkDistance: Math.max(80, cfg.spacing.rank), iterations: 220 });
    }
    if (cfg.view === "mindmap") {
      return mindmapLayout(ns, edgesRef.current, {
        levelGap: Math.max(40, cfg.spacing.rank),
        siblingGap: Math.max(10, Math.round(cfg.spacing.node / 2)),
        rootId,
      });
    }
    return autoLayout(ns, edgesRef.current, {
      direction: cfg.direction,
      rankSep: cfg.spacing.rank,
      nodeSep: cfg.spacing.node,
      rootId,
    });
  }, []);

  // Transició animada de posicions (les dades noves s'apliquen de seguida)
  const animFrame = useRef<number>();
  const animateTo = useCallback(
    (target: OrgNode[], onDone?: () => void) => {
      cancelAnimationFrame(animFrame.current!);
      const from = new Map(nodesRef.current.map((n) => [n.id, n.position]));
      const reduced = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const moved = target.some((n) => {
        const f = from.get(n.id);
        return f && (Math.abs(f.x - n.position.x) > 1 || Math.abs(f.y - n.position.y) > 1);
      });
      if (reduced || !moved) {
        setNodes(target);
        onDone?.();
        return;
      }
      const targetPos = new Map(target.map((n) => [n.id, n.position]));
      setNodes(target.map((n) => ({ ...n, position: from.get(n.id) ?? n.position })));
      const start = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, (t - start) / 320);
        const e = 1 - Math.pow(1 - k, 3);
        setNodes((ns) =>
          ns.map((n) => {
            const to = targetPos.get(n.id);
            const fr = from.get(n.id);
            if (!to || !fr) return n;
            return { ...n, position: k >= 1 ? to : { x: fr.x + (to.x - fr.x) * e, y: fr.y + (to.y - fr.y) * e } };
          }),
        );
        if (k < 1) animFrame.current = requestAnimationFrame(step);
        else onDone?.();
      };
      animFrame.current = requestAnimationFrame(step);
    },
    [setNodes],
  );

  useEffect(() => {
    if (!nodesInitialized) return;
    if (!ready) {
      if (config.layoutMode === "auto" && config.view === "organigrama" && !readOnly) {
        setNodes((ns) => computeLayout(ns));
      }
      setReady(true);
      requestAnimationFrame(() => {
        if (initialDoc.viewport && (config.layoutMode !== "auto" || config.view === "mindmap")) rf.setViewport(initialDoc.viewport);
        else rf.fitView({ padding: 0.15, maxZoom: 1 });
      });
      return;
    }
    // Cada petició s'executa un sol cop (no en tornar a mesurar els nodes, p.ex. després de desfer)
    if (layoutRequest.n === 0 || layoutRequest.n === layoutDone.current) return;
    layoutDone.current = layoutRequest.n;
    const fit = layoutRequest.fit;
    animateTo(computeLayout(nodesRef.current, layoutRequest.rootId), () => {
      if (fit) rf.fitView({ padding: 0.15, maxZoom: 1, duration: 300 });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutRequest, nodesInitialized]);

  // El mapa mental és de posicionament lliure: només es reorganitza quan es demana
  const afterStructureChange = useCallback(() => {
    const cfg = configRef.current;
    if (cfg.layoutMode === "auto" && cfg.view === "organigrama") requestLayout();
  }, [requestLayout]);

  // ── Accions ────────────────────────────────────────────────────────────────
  const selectIds = useCallback(
    (ids: string[]) => {
      const set = new Set(ids);
      setNodes((ns) => ns.map((n) => (!!n.selected === set.has(n.id) ? n : { ...n, selected: set.has(n.id) })));
      setEdges((es) => es.map((e) => (e.selected ? { ...e, selected: false } : e)));
    },
    [setNodes, setEdges],
  );

  const focusNode = useCallback(
    (id: string) => {
      // Desplega els avantpassats plegats perquè el node sigui visible
      const anc = ancestors(buildTree(nodesRef.current, edgesRef.current), id);
      if (anc.some((a) => nodesRef.current.find((n) => n.id === a)?.data.collapsed)) {
        setNodes((ns) => ns.map((n) => (anc.includes(n.id) && n.data.collapsed ? { ...n, data: { ...n.data, collapsed: false } } : n)));
        afterStructureChange();
      }
      selectIds([id]);
      requestAnimationFrame(() => {
        const internal = rf.getInternalNode(id);
        if (!internal) return;
        const w = internal.measured.width ?? 200;
        const h = internal.measured.height ?? 80;
        const { x, y } = internal.internals.positionAbsolute;
        rf.setCenter(x + w / 2, y + h / 2, { zoom: Math.max(rf.getZoom(), 0.9), duration: 300 });
      });
    },
    [rf, selectIds, setNodes, afterStructureChange],
  );

  // Ve d'un resultat de la cerca global (?focus=nodeId): l'enfoca un sol cop en carregar
  const focusedFromUrl = useRef(false);
  useEffect(() => {
    if (!ready || focusedFromUrl.current) return;
    const id = new URLSearchParams(window.location.search).get("focus");
    if (id && nodesRef.current.some((n) => n.id === id)) {
      focusedFromUrl.current = true;
      setTimeout(() => focusNode(id), 200);
    }
  }, [ready, focusNode]);

  const updateNodeData = useCallback(
    (id: string, patch: Partial<OrgNodeData>) => {
      setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...patch } } : n)));
    },
    [setNodes],
  );

  const updateSelectedData = useCallback(
    (patch: Partial<OrgNodeData>) => {
      setNodes((ns) => ns.map((n) => (n.selected ? { ...n, data: { ...n.data, ...patch } } : n)));
    },
    [setNodes],
  );

  const updateNode = useCallback(
    (id: string, patch: Partial<OrgNode>) => {
      setNodes((ns) => ns.map((n) => (n.id === id ? ({ ...n, ...patch } as OrgNode) : n)));
    },
    [setNodes],
  );

  const updateEdgeData = useCallback(
    (id: string, patch: Partial<OrgEdge["data"]>) => {
      const kindChange = patch && "kind" in patch;
      setEdges((es) => es.map((e) => (e.id === id ? { ...e, data: { ...(e.data ?? { kind: "jerarquia" }), ...patch } as OrgEdge["data"] } : e)));
      if (kindChange) afterStructureChange();
    },
    [setEdges, afterStructureChange],
  );

  const setConfig = useCallback(
    (patch: Partial<OrgConfig>) => {
      setConfigState((c) => ({ ...c, ...patch }));
      const next = { ...configRef.current, ...patch };
      const layoutKeys = "direction" in patch || "spacing" in patch || patch.layoutMode === "auto";
      if (layoutKeys && ((next.view === "organigrama" && next.layoutMode === "auto") || (next.view === "mindmap" && "spacing" in patch))) {
        // La configuració nova s'ha d'aplicar abans de reorganitzar
        setTimeout(() => requestLayout({ fit: "direction" in patch }), 0);
      }
    },
    [requestLayout],
  );

  const toggleCollapse = useCallback(
    (id: string) => {
      setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, collapsed: !n.data.collapsed } } : n)));
      afterStructureChange();
    },
    [setNodes, afterStructureChange],
  );

  const setCollapsedAll = useCallback(
    (collapsed: boolean) => {
      const t = buildTree(nodesRef.current, edgesRef.current);
      setNodes((ns) =>
        ns.map((n) => {
          const has = t.childrenOf.has(n.id) && !!t.parentOf.get(n.id); // no es pleguen les arrels
          const next = collapsed ? has : false;
          return !!n.data.collapsed === next ? n : { ...n, data: { ...n.data, collapsed: next } };
        }),
      );
      afterStructureChange();
    },
    [setNodes, afterStructureChange],
  );

  const addNodes = useCallback(
    (newNodes: OrgNode[], newEdges: OrgEdge[], opts: { select?: string; edit?: string } = {}) => {
      setNodes((ns) =>
        sortGroupsFirst([
          ...ns.map((n) => (n.selected ? { ...n, selected: false } : n)),
          ...newNodes.map((n) => ({ ...n, selected: opts.select ? n.id === opts.select : true })),
        ]),
      );
      if (newEdges.length) setEdges((es) => [...es, ...newEdges]);
      if (opts.edit) setEditingId(opts.edit);
      if (newEdges.some(isHierarchy)) afterStructureChange();
    },
    [setNodes, setEdges, afterStructureChange],
  );

  const addRelative = useCallback(
    (id: string, relation: "child" | "sibling") => {
      if (readOnly) return;
      const ns = nodesRef.current;
      const ref = ns.find((n) => n.id === id);
      if (!ref || !isTreeNode(ref)) return;
      const t = buildTree(ns, edgesRef.current);
      let parentId: string | undefined = relation === "child" ? id : t.parentOf.get(id);
      let rel = relation;
      if (relation === "sibling" && !parentId) {
        parentId = id; // una arrel no té germans: s'hi afegeix un subordinat
        rel = "child";
      }
      const cfg = configRef.current;
      const position =
        cfg.view === "mindmap"
          ? mindmapPlaceNear(ns, t, ref, rel, Math.max(40, cfg.spacing.rank), Math.max(10, Math.round(cfg.spacing.node / 2)))
          : placeNear(ns, t, ref, rel, cfg.direction, cfg.spacing);
      const node = makeNode({ kind: "persona" }, position);
      if (ref.data.color) node.data.color = ref.data.color;
      if (ref.data.ambit) node.data.ambit = ref.data.ambit;
      if (ref.data.territori) node.data.territori = ref.data.territori;
      if (ref.parentId && rel === "sibling") node.parentId = ref.parentId;
      const edge: OrgEdge = { id: newId("e"), source: parentId!, target: node.id, type: "org", data: { kind: "jerarquia" } };
      // Si el pare està plegat, es desplega per veure el nou node
      const parent = ns.find((n) => n.id === parentId);
      if (parent?.data.collapsed) updateNodeData(parent.id, { collapsed: false });
      addNodes([node], [edge], { select: node.id, edit: node.id });
    },
    [readOnly, addNodes, updateNodeData],
  );

  const addFromPalette = useCallback(
    (item: PaletteItem, at?: XYPosition) => {
      if (readOnly) return;
      let position = at;
      const sel = nodesRef.current.filter((n) => n.selected);
      const treeKind = item.kind === "persona" || item.kind === "organ" || item.kind === "secretaria" || item.kind === "empresa";
      // Clic a la paleta amb un node seleccionat: s'hi afegeix com a subordinat
      if (!position && treeKind && sel.length === 1 && isTreeNode(sel[0])) {
        const t = buildTree(nodesRef.current, edgesRef.current);
        const p =
          configRef.current.view === "mindmap"
            ? mindmapPlaceNear(nodesRef.current, t, sel[0], "child")
            : placeNear(nodesRef.current, t, sel[0], "child", configRef.current.direction, configRef.current.spacing);
        const node = makeNode(item, p);
        addNodes([node], [{ id: newId("e"), source: sel[0].id, target: node.id, type: "org", data: { kind: "jerarquia" } }], {
          select: node.id,
        });
        return;
      }
      if (!position) {
        const rect = wrapperRef.current?.getBoundingClientRect();
        position = rf.screenToFlowPosition({
          x: (rect?.left ?? 0) + (rect?.width ?? 800) / 2,
          y: (rect?.top ?? 0) + (rect?.height ?? 600) / 2,
        });
      }
      const node = makeNode(item, position);
      addNodes([node], [], { select: node.id });
    },
    [readOnly, rf, addNodes],
  );

  const deleteSelection = useCallback(
    (withSubtree = false) => {
      if (readOnly) return;
      const ns = nodesRef.current;
      const es = edgesRef.current;
      const t = buildTree(ns, es);
      const del = new Set(ns.filter((n) => n.selected && !n.data.locked).map((n) => n.id));
      if (withSubtree) Array.from(del).forEach((id) => descendants(t, id).forEach((d) => del.add(d)));
      const delEdges = new Set(es.filter((e) => e.selected).map((e) => e.id));
      if (!del.size && !delEdges.size) return;

      // Els subordinats d'un node eliminat passen a dependre del seu superior
      const reattach: OrgEdge[] = [];
      if (!withSubtree) {
        del.forEach((id) => {
          let parent = t.parentOf.get(id);
          while (parent && del.has(parent)) parent = t.parentOf.get(parent);
          (t.childrenOf.get(id) ?? []).forEach((child) => {
            if (del.has(child) || !parent) return;
            reattach.push({ id: newId("e"), source: parent, target: child, type: "org", data: { kind: "jerarquia" } });
          });
        });
      }
      setNodes(
        ns
          .filter((n) => !del.has(n.id))
          .map((n) => {
            if (n.parentId && del.has(n.parentId)) {
              // Fill d'un grup eliminat: passa a coordenades absolutes
              return detachFromGroup(n, rf.getInternalNode(n.id)?.internals.positionAbsolute ?? n.position);
            }
            return n;
          }),
      );
      setEdges([...es.filter((e) => !delEdges.has(e.id) && !del.has(e.source) && !del.has(e.target)), ...reattach]);
      afterStructureChange();
      const count = del.size + (del.size ? 0 : delEdges.size);
      toast.toast(
        del.size ? `${count} ${count === 1 ? "element eliminat" : "elements eliminats"}` : "Connexió eliminada",
        "info",
        { action: { label: "Desfer", onClick: () => undo() } },
      );
    },
    [readOnly, rf, setNodes, setEdges, afterStructureChange, toast, undo],
  );

  const deleteEdge = useCallback(
    (id: string) => {
      setEdges((es) => es.filter((e) => e.id !== id));
      afterStructureChange();
    },
    [setEdges, afterStructureChange],
  );

  const reverseEdge = useCallback(
    (id: string) => {
      const e = edgesRef.current.find((x) => x.id === id);
      if (!e) return;
      if (isHierarchy(e)) {
        const t = buildTree(nodesRef.current, edgesRef.current.filter((x) => x.id !== id));
        if (wouldCreateCycle(t, e.target, e.source) || t.parentOf.has(e.source)) {
          toast.toast("No es pot invertir: el node ja té un superior o es crearia un cicle", "info");
          return;
        }
      }
      setEdges((es) => es.map((x) => (x.id === id ? { ...x, source: x.target, target: x.source } : x)));
      afterStructureChange();
    },
    [setEdges, afterStructureChange, toast],
  );

  const clipboard = useRef<{ nodes: OrgNode[]; edges: OrgEdge[] } | null>(null);
  const pasteCount = useRef(0);

  const copySelection = useCallback(
    (cut = false) => {
      const ns = nodesRef.current;
      const sel = new Set(ns.filter((n) => n.selected).map((n) => n.id));
      // Inclou els fills dels grups copiats
      ns.forEach((n) => {
        if (n.parentId && sel.has(n.parentId)) sel.add(n.id);
      });
      if (!sel.size) return;
      const data = {
        nodes: ns.filter((n) => sel.has(n.id)).map(cleanNode),
        edges: edgesRef.current.filter((e) => sel.has(e.source) && sel.has(e.target)).map(cleanEdge),
      };
      clipboard.current = data;
      pasteCount.current = 0;
      try {
        localStorage.setItem(CLIPBOARD_KEY, JSON.stringify(data));
      } catch {
        /* sense emmagatzematge: només porta-retalls intern */
      }
      if (cut) deleteSelection();
      else toast.toast(`${sel.size} ${sel.size === 1 ? "element copiat" : "elements copiats"}`, "info");
    },
    [deleteSelection, toast],
  );

  const cloneInto = useCallback(
    (src: { nodes: OrgNode[]; edges: OrgEdge[] }, offset: XYPosition) => {
      const idMap = new Map<string, string>();
      src.nodes.forEach((n) => idMap.set(n.id, newId()));
      const nodesOut = src.nodes.map((n) => {
        const parentId = n.parentId ? idMap.get(n.parentId) : undefined;
        return {
          ...n,
          id: idMap.get(n.id)!,
          parentId,
          position: parentId ? n.position : { x: n.position.x + offset.x, y: n.position.y + offset.y },
          data: { ...n.data, membres: n.data.membres?.map((m) => ({ ...m, id: newId("m") })) },
        } as OrgNode;
      });
      const edgesOut = src.edges
        .filter((e) => idMap.has(e.source) && idMap.has(e.target))
        .map((e) => ({ ...e, id: newId("e"), source: idMap.get(e.source)!, target: idMap.get(e.target)! }));
      return { nodes: nodesOut, edges: edgesOut, idMap };
    },
    [],
  );

  const paste = useCallback(
    (at?: XYPosition) => {
      if (readOnly) return;
      let src = clipboard.current;
      if (!src) {
        try {
          const raw = localStorage.getItem(CLIPBOARD_KEY);
          if (raw) src = JSON.parse(raw);
        } catch {
          /* ignora */
        }
      }
      if (!src?.nodes?.length) return;
      pasteCount.current++;
      let offset = { x: 32 * pasteCount.current, y: 32 * pasteCount.current };
      if (at) {
        const minX = Math.min(...src.nodes.filter((n) => !n.parentId).map((n) => n.position.x));
        const minY = Math.min(...src.nodes.filter((n) => !n.parentId).map((n) => n.position.y));
        offset = { x: at.x - minX, y: at.y - minY };
      }
      const { nodes: nn, edges: ne } = cloneInto(src, offset);
      // Amb un únic node seleccionat, les arrels enganxades en passen a dependre
      const sel = nodesRef.current.filter((n) => n.selected);
      const extra: OrgEdge[] = [];
      if (!at && sel.length === 1 && isTreeNode(sel[0])) {
        const targets = new Set(ne.filter(isHierarchy).map((e) => e.target));
        nn.filter((n) => isTreeNode(n) && !targets.has(n.id) && !n.parentId).forEach((n) =>
          extra.push({ id: newId("e"), source: sel[0].id, target: n.id, type: "org", data: { kind: "jerarquia" } }),
        );
      }
      addNodes(nn, [...ne, ...extra]);
    },
    [readOnly, cloneInto, addNodes],
  );

  const duplicateSelection = useCallback(
    (withSubtree = false) => {
      if (readOnly) return;
      const ns = nodesRef.current;
      const t = buildTree(ns, edgesRef.current);
      const sel = new Set(ns.filter((n) => n.selected).map((n) => n.id));
      if (!sel.size) return;
      if (withSubtree) Array.from(sel).forEach((id) => descendants(t, id).forEach((d) => sel.add(d)));
      ns.forEach((n) => {
        if (n.parentId && sel.has(n.parentId)) sel.add(n.id);
      });
      const src = {
        nodes: ns.filter((n) => sel.has(n.id)).map(cleanNode),
        edges: edgesRef.current.filter((e) => sel.has(e.source) && sel.has(e.target)).map(cleanEdge),
      };
      const { nodes: nn, edges: ne, idMap } = cloneInto(src, { x: 40, y: 40 });
      // La còpia depèn del mateix superior que l'original
      const extra: OrgEdge[] = [];
      src.nodes.forEach((n) => {
        const parent = t.parentOf.get(n.id);
        if (parent && !sel.has(parent)) {
          extra.push({ id: newId("e"), source: parent, target: idMap.get(n.id)!, type: "org", data: { kind: "jerarquia" } });
        }
      });
      addNodes(nn, [...ne, ...extra]);
    },
    [readOnly, cloneInto, addNodes],
  );

  const selectAll = useCallback(() => {
    setNodes((ns) => ns.map((n) => (n.hidden ? n : { ...n, selected: true })));
  }, [setNodes]);

  const toggleLock = useCallback(() => {
    const sel = nodesRef.current.filter((n) => n.selected);
    if (!sel.length) return;
    const lock = !sel.every((n) => n.data.locked);
    updateSelectedData({ locked: lock });
    toast.toast(lock ? "Elements bloquejats" : "Elements desbloquejats", "info");
  }, [updateSelectedData, toast]);

  const relayout = useCallback(
    (rootId?: string) => {
      requestLayout({ rootId, fit: !rootId });
    },
    [requestLayout],
  );

  const align = useCallback(
    (mode: AlignMode) => {
      const sel = nodesRef.current.filter((n) => n.selected && !n.data.locked && !n.parentId);
      if (sel.length < 2) return;
      const box = (n: OrgNode) => {
        const w = n.measured?.width ?? n.width ?? 200;
        const h = n.measured?.height ?? n.height ?? 80;
        return { x: n.position.x, y: n.position.y, w, h };
      };
      const boxes = sel.map((n) => ({ id: n.id, ...box(n) }));
      const minX = Math.min(...boxes.map((b) => b.x));
      const maxX = Math.max(...boxes.map((b) => b.x + b.w));
      const minY = Math.min(...boxes.map((b) => b.y));
      const maxY = Math.max(...boxes.map((b) => b.y + b.h));
      const pos = new Map<string, XYPosition>();
      if (mode === "distH" || mode === "distV") {
        const horiz = mode === "distH";
        const sorted = [...boxes].sort((a, b) => (horiz ? a.x - b.x : a.y - b.y));
        const total = sorted.reduce((s, b) => s + (horiz ? b.w : b.h), 0);
        const gap = ((horiz ? maxX - minX : maxY - minY) - total) / (sorted.length - 1);
        let cur = horiz ? minX : minY;
        sorted.forEach((b) => {
          pos.set(b.id, horiz ? { x: cur, y: b.y } : { x: b.x, y: cur });
          cur += (horiz ? b.w : b.h) + gap;
        });
      } else {
        boxes.forEach((b) => {
          const p = { x: b.x, y: b.y };
          if (mode === "left") p.x = minX;
          if (mode === "right") p.x = maxX - b.w;
          if (mode === "center") p.x = (minX + maxX) / 2 - b.w / 2;
          if (mode === "top") p.y = minY;
          if (mode === "bottom") p.y = maxY - b.h;
          if (mode === "middle") p.y = (minY + maxY) / 2 - b.h / 2;
          pos.set(b.id, p);
        });
      }
      setNodes((ns) => ns.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n)));
      if (configRef.current.layoutMode === "auto") setConfigState((c) => ({ ...c, layoutMode: "manual" }));
    },
    [setNodes],
  );

  const changeNodeType = useCallback(
    (id: string, type: OrgNodeKind) => {
      setNodes((ns) => ns.map((n) => (n.id === id ? ({ ...n, type } as OrgNode) : n)));
      afterStructureChange();
    },
    [setNodes, afterStructureChange],
  );

  const startEdit = useCallback((id: string) => {
    if (!readOnly) setEditingId(id);
  }, [readOnly]);

  const insertDocument = useCallback(
    (doc: Pick<OrgDocument, "nodes" | "edges">, mode: "append" | "replace") => {
      if (mode === "replace") {
        setNodes(sortGroupsFirst(doc.nodes));
        setEdges(doc.edges.map((e) => ({ ...e, type: "org" })));
        setTimeout(() => rf.fitView({ padding: 0.15, maxZoom: 1, duration: 250 }), 50);
        return;
      }
      // Afegeix a la dreta del contingut actual
      const cur = nodesRef.current.filter((n) => !n.parentId);
      const maxX = cur.length ? Math.max(...cur.map((n) => n.position.x + (n.measured?.width ?? 240))) : 0;
      const minY = cur.length ? Math.min(...cur.map((n) => n.position.y)) : 0;
      const srcRoots = doc.nodes.filter((n) => !n.parentId);
      const sMinX = srcRoots.length ? Math.min(...srcRoots.map((n) => n.position.x)) : 0;
      const sMinY = srcRoots.length ? Math.min(...srcRoots.map((n) => n.position.y)) : 0;
      const { nodes: nn, edges: ne } = cloneInto(
        { nodes: doc.nodes, edges: doc.edges },
        { x: maxX + 160 - sMinX, y: minY - sMinY },
      );
      setNodes((ns) => sortGroupsFirst([...ns.map((n) => ({ ...n, selected: false })), ...nn.map((n) => ({ ...n, selected: true }))]));
      setEdges((es) => [...es, ...ne]);
      setTimeout(() => rf.fitView({ padding: 0.15, maxZoom: 1, duration: 250 }), 50);
    },
    [setNodes, setEdges, rf, cloneInto],
  );

  /**
   * Canvia entre organigrama i mapa mental. Cada vista recorda les seves
   * posicions (data.altPos); si és la primera vegada, es calcula la
   * disposició un cop els nodes s'han redibuixat amb el nou estil.
   */
  const setView = useCallback(
    (view: ViewMode) => {
      if (configRef.current.view === view) return;
      const cur = nodesRef.current;
      const movable = (n: OrgNode) => isTreeNode(n) && !n.parentId;
      const haveAll = cur.filter(movable).every((n) => n.data.altPos);
      const swapped = cur.map((n) =>
        movable(n)
          ? { ...n, position: haveAll ? n.data.altPos! : n.position, data: { ...n.data, altPos: { ...n.position } } }
          : n,
      );
      setConfigState((c) => ({ ...c, view }));
      if (haveAll) {
        // Es reenquadra quan els nodes ja s'han mesurat amb l'estil nou
        animateTo(swapped, () => setTimeout(() => rf.fitView({ padding: 0.15, maxZoom: 1, duration: 300 }), 80));
      } else {
        setNodes(swapped);
        // Espera que els nodes es tornin a mesurar amb l'estil de la nova vista
        setTimeout(() => requestLayout({ fit: true }), 120);
      }
    },
    [animateTo, rf, setNodes, requestLayout],
  );

  const setFocus = useCallback(
    (id: string | null) => {
      setFocusId(id);
      setTimeout(() => rf.fitView({ padding: 0.2, maxZoom: 1, duration: 300 }), 60);
    },
    [rf],
  );

  const bringToFront = useCallback(
    (id: string) => {
      const max = Math.max(0, ...nodesRef.current.map((n) => n.zIndex ?? 0));
      updateNode(id, { zIndex: max + 1 });
    },
    [updateNode],
  );
  const sendToBack = useCallback(
    (id: string) => {
      const min = Math.min(0, ...nodesRef.current.map((n) => n.zIndex ?? 0));
      updateNode(id, { zIndex: min - 1 });
    },
    [updateNode],
  );

  const actions: EditorActions = {
    undo, redo,
    canUndo: history.current.past.length > 0 || (!!baseline.current && !!docKey && docKey !== baseline.current.key),
    canRedo: history.current.future.length > 0,
    addFromPalette, addRelative, deleteSelection, duplicateSelection, copySelection, paste, selectAll, selectIds,
    toggleLock, toggleCollapse, setCollapsedAll, relayout, align, updateNodeData, updateSelectedData, updateNode,
    updateEdgeData, changeNodeType, reverseEdge, deleteEdge, setConfig, focusNode, startEdit, insertDocument,
    bringToFront, sendToBack,
    promote: (id: string) => promoteRef.current(id),
    setView,
    setFocus,
  };
  const promoteRef = useRef<(id: string) => void>(() => {});
  const actionsRef = useRef(actions);
  actionsRef.current = actions;

  // ── Connexions ─────────────────────────────────────────────────────────────
  const connectWithKind = useCallback(
    (source: string, target: string, kind: OrgEdgeKind) => {
      if (source === target) return;
      const es = edgesRef.current;
      if (kind === "jerarquia") {
        const t = buildTree(nodesRef.current, es);
        if (wouldCreateCycle(t, source, target)) {
          toast.toast("No pots posar una persona sota el seu propi subordinat", "info");
          return;
        }
        const old = es.find((e) => isHierarchy(e) && e.target === target);
        const edge: OrgEdge = { id: newId("e"), source, target, type: "org", data: { kind } };
        setEdges([...es.filter((e) => e !== old), edge]);
        if (old) toast.toast("S'ha canviat el superior", "info", { action: { label: "Desfer", onClick: () => undo() } });
        afterStructureChange();
      } else {
        if (es.some((e) => e.source === source && e.target === target && e.data?.kind === kind)) return;
        setEdges([...es, { id: newId("e"), source, target, type: "org", data: { kind } }]);
      }
    },
    [setEdges, afterStructureChange, toast, undo],
  );

  promoteRef.current = (id: string) => {
    const t = buildTree(nodesRef.current, edgesRef.current);
    const parent = t.parentOf.get(id);
    const grand = parent ? t.parentOf.get(parent) : undefined;
    if (grand) connectWithKind(grand, id, "jerarquia");
  };

  const altDown = useRef(false);
  const onConnect = useCallback(
    (c: Connection) => {
      connectWithKind(c.source, c.target, altDown.current ? "coordinacio" : connectKind);
    },
    [connectWithKind, connectKind],
  );

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      if (state.isValid || !state.fromNode || readOnly) return;
      const target = event.target as HTMLElement | null;
      if (!target?.classList.contains("react-flow__pane")) return;
      const pt = "changedTouches" in event ? event.changedTouches[0] : event;
      const position = rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      const node = makeNode({ kind: "persona" }, { x: position.x - 120, y: position.y });
      const fromId = state.fromNode.id;
      const from = nodesRef.current.find((n) => n.id === fromId);
      const kind = from && isTreeNode(from) ? connectKind : "coordinacio";
      addNodes([node], [{ id: newId("e"), source: fromId, target: node.id, type: "org", data: { kind } }], {
        select: node.id,
        edit: node.id,
      });
    },
    [readOnly, rf, addNodes, connectKind],
  );

  // ── Arrossegament: guies d'alineació i branques que es mouen juntes ──────
  const handleNodesChange = useCallback(
    (changes: NodeChange<OrgNode>[]) => {
      const cfg = configRef.current;
      const ns = nodesRef.current;
      const byId = new Map(ns.map((n) => [n.id, n]));
      const drags = changes.filter(
        (c): c is Extract<NodeChange<OrgNode>, { type: "position" }> => c.type === "position" && !!c.dragging && !!c.position,
      );
      const extra: NodeChange<OrgNode>[] = [];
      if (drags.length) {
        const freeMove = cfg.view === "mindmap" || cfg.layoutMode === "manual";
        // Guies intel·ligents: només arrossegant un sol node
        if (cfg.smartGuides && freeMove && drags.length === 1) {
          const c = drags[0];
          const n = byId.get(c.id);
          if (n && !n.parentId && c.position) {
            const w = n.measured?.width ?? 200;
            const h = n.measured?.height ?? 60;
            const tol = 6 / Math.max(0.2, rf.getZoom());
            let bestX: { d: number; x: number; o: OrgNode } | null = null;
            let bestY: { d: number; y: number; o: OrgNode } | null = null;
            for (const o of ns) {
              if (o.id === c.id || o.parentId || o.selected || hiddenRef.current.has(o.id)) continue;
              const ow = o.measured?.width ?? 200;
              const oh = o.measured?.height ?? 60;
              const xs = [o.position.x, o.position.x + ow / 2, o.position.x + ow];
              const ys = [o.position.y, o.position.y + oh / 2, o.position.y + oh];
              const mx = [c.position.x, c.position.x + w / 2, c.position.x + w];
              const my = [c.position.y, c.position.y + h / 2, c.position.y + h];
              mx.forEach((m, i) =>
                xs.forEach((x) => {
                  const d = Math.abs(m - x);
                  if (d < tol && (!bestX || d < bestX.d)) bestX = { d, x: x - [0, w / 2, w][i], o };
                }),
              );
              my.forEach((m, i) =>
                ys.forEach((y) => {
                  const d = Math.abs(m - y);
                  if (d < tol && (!bestY || d < bestY.d)) bestY = { d, y: y - [0, h / 2, h][i], o };
                }),
              );
            }
            const bx = bestX as { d: number; x: number; o: OrgNode } | null;
            const by = bestY as { d: number; y: number; o: OrgNode } | null;
            if (bx) c.position = { ...c.position, x: bx.x };
            if (by) c.position = { ...c.position, y: by.y };
            const p = c.position;
            setGuides({
              v: bx
                ? { x: p.x + w / 2, y1: Math.min(p.y, bx.o.position.y) - 12, y2: Math.max(p.y + h, bx.o.position.y + (bx.o.measured?.height ?? 60)) + 12 }
                : null,
              h: by
                ? { y: p.y + h / 2, x1: Math.min(p.x, by.o.position.x) - 12, x2: Math.max(p.x + w, by.o.position.x + (by.o.measured?.width ?? 200)) + 12 }
                : null,
            });
          }
        }
        // Mapa mental: la branca segueix el node que s'arrossega (Alt per moure'l sol)
        if (cfg.view === "mindmap" && !altDown.current) {
          const t = buildTree(ns, edgesRef.current);
          const moving = new Set(drags.map((c) => c.id));
          drags.forEach((c) => {
            const n = byId.get(c.id);
            if (!n || !isTreeNode(n) || !c.position) return;
            const dx = c.position.x - n.position.x;
            const dy = c.position.y - n.position.y;
            if (!dx && !dy) return;
            descendants(t, c.id).forEach((d) => {
              const dn = byId.get(d);
              if (!dn || moving.has(d) || dn.data.locked || dn.parentId || hiddenRef.current.has(d)) return;
              moving.add(d);
              extra.push({ type: "position", id: d, position: { x: dn.position.x + dx, y: dn.position.y + dy } });
            });
          });
        }
      }
      if (changes.some((c) => c.type === "position" && c.dragging === false)) setGuides({ v: null, h: null });
      onNodesChange(extra.length ? [...changes, ...extra] : changes);
    },
    [onNodesChange, rf],
  );

  // ── Arrossegament: canvi de superior i grups ──────────────────────────────
  const findDropTarget = useCallback(
    (dragged: OrgNode): string | null => {
      if (!isTreeNode(dragged) || altDown.current) return null;
      const internal = rf.getInternalNode(dragged.id);
      if (!internal) return null;
      const w = internal.measured.width ?? 200;
      const h = internal.measured.height ?? 80;
      const c = { x: internal.internals.positionAbsolute.x + w / 2, y: internal.internals.positionAbsolute.y + h / 2 };
      const t = buildTree(nodesRef.current, edgesRef.current);
      const desc = new Set(descendants(t, dragged.id));
      const hits = rf
        .getIntersectingNodes({ x: c.x - 4, y: c.y - 4, width: 8, height: 8 }, true)
        .filter((n) => n.id !== dragged.id && !desc.has(n.id) && isTreeNode(n as OrgNode) && !n.selected);
      if (!hits.length) return null;
      const target = hits[hits.length - 1];
      return t.parentOf.get(dragged.id) === target.id ? null : target.id;
    },
    [rf],
  );

  const onNodeDrag: OnNodeDrag<OrgNode> = useCallback(
    (_e, node) => {
      const target = findDropTarget(node);
      setDropTargetId((cur) => (cur === target ? cur : target));
    },
    [findDropTarget],
  );

  const onNodeDragStop: OnNodeDrag<OrgNode> = useCallback(
    (_e, node) => {
      setDropTargetId(null);
      const target = findDropTarget(node);
      if (target) {
        const moving = nodesRef.current.filter((n) => n.selected && isTreeNode(n)).map((n) => n.id);
        const ids = moving.includes(node.id) ? moving : [node.id];
        let es = edgesRef.current;
        ids.forEach((id) => {
          if (id === target || wouldCreateCycle(buildTree(nodesRef.current, es), target, id)) return;
          es = [...es.filter((e) => !(isHierarchy(e) && e.target === id)), { id: newId("e"), source: target, target: id, type: "org", data: { kind: "jerarquia" } }];
        });
        setEdges(es);
        const tn = nodesRef.current.find((n) => n.id === target);
        toast.toast(`Mogut sota ${tn?.data.nom || tn?.data.carrec || "el node"}`, "info", { action: { label: "Desfer", onClick: () => undo() } });
        if (tn?.data.collapsed) updateNodeData(target, { collapsed: false });
        requestLayout(configRef.current.view === "mindmap" ? { rootId: target } : {});
        return;
      }

      // Entrar / sortir d'un grup
      const internal = rf.getInternalNode(node.id);
      if (internal && node.type !== "grup") {
        const w = internal.measured.width ?? 200;
        const h = internal.measured.height ?? 80;
        const abs = internal.internals.positionAbsolute;
        const center = { x: abs.x + w / 2, y: abs.y + h / 2 };
        const group = rf
          .getIntersectingNodes({ x: center.x - 1, y: center.y - 1, width: 2, height: 2 }, true)
          .filter((n) => n.type === "grup" && n.id !== node.id)
          .pop();
        if (group && group.id !== node.parentId) {
          const gAbs = rf.getInternalNode(group.id)?.internals.positionAbsolute ?? group.position;
          setNodes((ns) =>
            sortGroupsFirst(ns.map((n) => (n.id === node.id ? { ...n, parentId: group.id, position: { x: abs.x - gAbs.x, y: abs.y - gAbs.y } } : n))),
          );
          return;
        }
        if (!group && node.parentId) {
          setNodes((ns) =>
            ns.map((n) => (n.id === node.id ? detachFromGroup(n, abs) : n)),
          );
          return;
        }
      }

      // Moure un node de l'arbre a mà en mode automàtic → passa a mode manual
      if (isTreeNode(node) && configRef.current.view === "organigrama" && configRef.current.layoutMode === "auto" && !node.parentId) {
        setConfigState((c) => ({ ...c, layoutMode: "manual" }));
        toast.toast("Posició manual: la disposició automàtica s'ha desactivat", "info", {
          action: { label: "Reorganitzar", onClick: () => actionsRef.current.setConfig({ layoutMode: "auto" }) },
        });
      }
    },
    [findDropTarget, rf, setEdges, setNodes, toast, undo, updateNodeData, requestLayout],
  );

  // ── Paleta: arrossegar i deixar anar ──────────────────────────────────────
  const onDragOver = useCallback((e: React.DragEvent) => {
    if (e.dataTransfer.types.includes(PALETTE_MIME)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  }, []);

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      const raw = e.dataTransfer.getData(PALETTE_MIME);
      if (!raw) return;
      e.preventDefault();
      const item = JSON.parse(raw) as PaletteItem;
      const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
      // Deixar una persona/òrgan sobre un node de l'arbre: s'hi afegeix com a subordinat
      const over = rf
        .getIntersectingNodes({ x: p.x - 1, y: p.y - 1, width: 2, height: 2 }, true)
        .filter((n) => isTreeNode(n as OrgNode))
        .pop();
      const treeKind = item.kind === "persona" || item.kind === "organ" || item.kind === "secretaria" || item.kind === "empresa";
      if (over && treeKind) {
        const t = buildTree(nodesRef.current, edgesRef.current);
        const ref = nodesRef.current.find((n) => n.id === over.id)!;
        const pos =
          configRef.current.view === "mindmap"
            ? mindmapPlaceNear(nodesRef.current, t, ref, "child")
            : placeNear(nodesRef.current, t, ref, "child", configRef.current.direction, configRef.current.spacing);
        const node = makeNode(item, pos);
        addNodes([node], [{ id: newId("e"), source: over.id, target: node.id, type: "org", data: { kind: "jerarquia" } }], { select: node.id });
        return;
      }
      const node = makeNode(item, { x: p.x - 60, y: p.y - 20 });
      addNodes([node], [], { select: node.id });
    },
    [rf, addNodes],
  );

  // ── Menú contextual ────────────────────────────────────────────────────────
  const onNodeContextMenu: NodeMouseHandler<OrgNode> = useCallback(
    (e, node) => {
      e.preventDefault();
      if (!node.selected) selectIds([node.id]);
      const multi = nodesRef.current.filter((n) => n.selected).length > 1 && node.selected;
      setMenu({ kind: multi ? "selection" : "node", id: node.id, x: e.clientX, y: e.clientY });
    },
    [selectIds],
  );

  // ── Teclat ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      altDown.current = e.altKey;
      if (e.type !== "keydown") return;
      const target = e.target as HTMLElement;
      const typing = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable;
      const mod = e.metaKey || e.ctrlKey;
      const a = actionsRef.current;
      const key = e.key;

      if (mod && key.toLowerCase() === "s") {
        e.preventDefault();
        save();
        return;
      }
      // Node acabat de crear però el camp encara no té el focus: es reenvien les
      // tecles al camp perquè no es perdi el que s'escriu de pressa
      if (!typing && !dialog && editingRef.current && !mod) {
        if (key.length === 1 || key === "Backspace" || key === "Enter" || key === "Escape") {
          e.preventDefault();
          window.dispatchEvent(new CustomEvent("organigrama:inline-key", { detail: key }));
        }
        return;
      }
      // Mentre s'edita un text no s'executen dreceres
      if (typing || dialog || editingRef.current) return;
      if (mod && key.toLowerCase() === "f") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (key === "/") {
        e.preventDefault();
        setSearchOpen(true);
        return;
      }
      if (key === "?") {
        setDialog("shortcuts");
        return;
      }
      if (key === "Escape") {
        if (menu) setMenu(null);
        else if (searchOpen) {
          setSearchOpen(false);
          setQuery("");
          setFilter(null);
        } else if (focusRef.current) a.setFocus(null);
        else a.selectIds([]);
        return;
      }
      if (!mod && !e.altKey && key.toLowerCase() === "f") {
        const one = nodesRef.current.filter((n) => n.selected);
        if (one.length === 1 && isTreeNode(one[0])) a.setFocus(one[0].id);
        return;
      }
      if (!mod && !e.altKey && key.toLowerCase() === "m") {
        a.setView(configRef.current.view === "mindmap" ? "organigrama" : "mindmap");
        return;
      }
      if (e.shiftKey && (key === "!" || key === "1" || e.code === "Digit1")) {
        e.preventDefault();
        rf.fitView({ padding: 0.15, duration: 250 });
        return;
      }
      if (e.shiftKey && (e.code === "Digit2")) {
        e.preventDefault();
        const sel = nodesRef.current.filter((n) => n.selected);
        if (sel.length) rf.fitView({ nodes: sel, padding: 0.3, duration: 250, maxZoom: 1.5 });
        return;
      }
      if (mod && key === "0") {
        e.preventDefault();
        rf.zoomTo(1, { duration: 200 });
        return;
      }
      if (!mod && (key === "+" || key === "=")) {
        rf.zoomIn({ duration: 150 });
        return;
      }
      if (!mod && key === "-") {
        rf.zoomOut({ duration: 150 });
        return;
      }
      if (mod && e.shiftKey && key.toLowerCase() === "e") {
        e.preventDefault();
        setDialog("export");
        return;
      }

      const sel = nodesRef.current.filter((n) => n.selected);
      // Navegació amb fletxes (i moure en mode manual o amb Alt)
      if (key.startsWith("Arrow")) {
        const dx = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
        const dy = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
        if (!sel.length) {
          const first = nodesRef.current.find((n) => !n.hidden && isTreeNode(n) && !buildTree(nodesRef.current, edgesRef.current).parentOf.has(n.id));
          if (first) a.focusNode(first.id);
          e.preventDefault();
          return;
        }
        e.preventDefault();
        if (!readOnly && (e.altKey || configRef.current.layoutMode === "manual")) {
          const step = e.shiftKey ? 10 : 1;
          setNodes((ns) => ns.map((n) => (n.selected && !n.data.locked ? { ...n, position: { x: n.position.x + dx * step, y: n.position.y + dy * step } } : n)));
          return;
        }
        const cur = rf.getInternalNode(sel[0].id);
        if (!cur) return;
        const cx = cur.internals.positionAbsolute.x + (cur.measured.width ?? 0) / 2;
        const cy = cur.internals.positionAbsolute.y + (cur.measured.height ?? 0) / 2;
        let best: { id: string; score: number } | null = null;
        for (const n of nodesRef.current) {
          if (n.id === sel[0].id || hidden.has(n.id)) continue;
          const i = rf.getInternalNode(n.id);
          if (!i) continue;
          const nx = i.internals.positionAbsolute.x + (i.measured.width ?? 0) / 2 - cx;
          const ny = i.internals.positionAbsolute.y + (i.measured.height ?? 0) / 2 - cy;
          const along = nx * dx + ny * dy;
          if (along <= 1) continue;
          const across = Math.abs(dx ? ny : nx);
          const score = along + across * 2;
          if (!best || score < best.score) best = { id: n.id, score };
        }
        if (best) a.focusNode(best.id);
        return;
      }

      if (readOnly) {
        if (mod && key.toLowerCase() === "c") a.copySelection();
        return;
      }

      if (mod && key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) a.redo();
        else a.undo();
        return;
      }
      if (mod && key.toLowerCase() === "y") {
        e.preventDefault();
        a.redo();
        return;
      }
      if (mod && key.toLowerCase() === "a") {
        e.preventDefault();
        a.selectAll();
        return;
      }
      if (mod && key.toLowerCase() === "c") {
        a.copySelection();
        return;
      }
      if (mod && key.toLowerCase() === "x") {
        a.copySelection(true);
        return;
      }
      if (mod && key.toLowerCase() === "v") {
        e.preventDefault();
        a.paste();
        return;
      }
      if (mod && key.toLowerCase() === "d") {
        e.preventDefault();
        a.duplicateSelection(e.shiftKey);
        return;
      }
      if (mod && e.shiftKey && key.toLowerCase() === "l") {
        e.preventDefault();
        a.relayout();
        return;
      }
      if (mod && key.toLowerCase() === "l") {
        e.preventDefault();
        a.toggleLock();
        return;
      }
      if (key === "Delete" || key === "Backspace") {
        e.preventDefault();
        a.deleteSelection(mod);
        return;
      }
      if (sel.length === 1) {
        const n = sel[0];
        if (key === "Tab" && !e.shiftKey) {
          e.preventDefault();
          a.addRelative(n.id, "child");
          return;
        }
        if (key === "Tab" && e.shiftKey) {
          // Pujar un nivell: passa a dependre del superior del seu superior
          e.preventDefault();
          a.promote(n.id);
          return;
        }
        if (key === "Enter") {
          e.preventDefault();
          a.addRelative(n.id, "sibling");
          return;
        }
        if (key === "F2") {
          e.preventDefault();
          a.startEdit(n.id);
          return;
        }
        if (key === ".") {
          a.toggleCollapse(n.id);
          return;
        }
      }
      if (key === ">" || (e.shiftKey && key === ".")) {
        a.setCollapsedAll(false);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      altDown.current = e.altKey;
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [dialog, menu, searchOpen, readOnly, rf, save, setNodes, hidden]);

  // Salta al resultat de cerca actiu
  useEffect(() => {
    if (activeHit) actionsRef.current.focusNode(activeHit);
  }, [activeHit]);

  // ── Metadades ──────────────────────────────────────────────────────────────
  const saveMeta = useCallback(
    async (patch: Partial<Pick<DiagramMeta, "nom" | "descripcio" | "ambit" | "territori" | "restringitTerritori">>) => {
      const prev = meta;
      setMeta((m) => ({ ...m, ...patch }));
      try {
        const res = await fetch(`/api/organigrama/${meta.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error || "No s'ha pogut desar");
        // Les metadades no comproven revisió, però en creen una de nova
        revisio.current = body.revisio;
      } catch (e) {
        setMeta(prev);
        toast.error(e instanceof Error ? e.message : "No s'ha pogut desar");
      }
    },
    [meta, toast],
  );

  const openDiagram = useCallback(
    async (target: string) => {
      await save();
      router.push(`/organigrama/${target}`);
    },
    [router, save],
  );

  const onVersionRestored = useCallback(() => {
    toast.success("Versió restaurada");
    reload();
  }, [reload, toast]);

  const ctx: EditorContextValue = useMemo(
    () => ({
      readOnly,
      theme,
      config,
      editingId,
      setEditingId,
      updateNodeData,
      descendantCount,
      toggleCollapse,
      addRelative,
      searchHits: hitSet,
      activeHit,
      dropTargetId,
      mindmap,
      openDiagram: publicMode ? null : openDiagram,
    }),
    [readOnly, theme, config, editingId, updateNodeData, descendantCount, toggleCollapse, addRelative, hitSet, activeHit, dropTargetId, mindmap, publicMode, openDiagram],
  );

  const cssVars = {
    "--org-canvas": theme.vars.canvas,
    "--org-grid": theme.vars.grid,
    "--org-node-bg": theme.vars.nodeBg,
    "--org-node-border": theme.vars.nodeBorder,
    "--org-text": theme.vars.text,
    "--org-text2": theme.vars.text2,
    "--org-edge": theme.vars.edge,
    "--org-radius": theme.vars.radius,
  } as React.CSSProperties;

  const onSelectionChange = useCallback(({ nodes: sn }: OnSelectionChangeParams) => {
    if (!isDesktop && sn.length === 1) setSheetNodeId(sn[0].id);
  }, [isDesktop]);

  const sheetNode = sheetNodeId ? nodes.find((n) => n.id === sheetNodeId) : null;

  return (
    <EditorContext.Provider value={ctx}>
      <Toolbar
        meta={meta}
        readOnly={readOnly}
        saveState={saveState}
        actions={actions}
        config={config}
        connectKind={connectKind}
        setConnectKind={setConnectKind}
        selectionCount={selectedNodes.length}
        onRename={(nom) => saveMeta({ nom })}
        onSaveNow={() => save()}
        onOpen={(d) => setDialog(d)}
        onSearch={() => setSearchOpen(true)}
        paletteOpen={paletteOpen}
        inspectorOpen={inspectorOpen}
        togglePalette={() => setPaletteOpen((o) => !o)}
        toggleInspector={() => setInspectorOpen((o) => !o)}
        isDesktop={isDesktop}
        publicMode={publicMode}
      />

      {meta.atles && !publicMode && (
        <AtlesVincleFranja
          organigramaId={meta.id}
          vincle={meta.atles}
          readOnly={readOnly}
          abansDeSincronitzar={() => save()}
          revisio={() => revisio.current}
          onSincronitzat={reload}
        />
      )}

      {focusId && (
        <FocusBanner
          focusId={focusId}
          nodes={nodes}
          tree={tree}
          onFocus={(id) => setFocus(id)}
          onExit={() => setFocus(null)}
        />
      )}

      {conflictBy && (
        <div className="shrink-0 px-16 py-8 bg-amber-50 border-b border-amber-200 flex items-center gap-12 text-[13px] text-amber-900">
          <AlertTriangle size={15} className="shrink-0" />
          <span className="flex-1">{conflictBy}. Els teus canvis encara no s&apos;han desat.</span>
          <button type="button" className={BTN_SECONDARY} onClick={() => resolveConflict("theirs")}>
            Carregar la seva versió
          </button>
          <button
            type="button"
            className="inline-flex items-center h-[32px] px-12 rounded-small bg-amber-600 text-white text-[13px] font-medium hover:bg-amber-700"
            onClick={() => {
              if (window.confirm("Se sobreescriuran els canvis de l'altra persona (se'n desarà una còpia a l'historial). Continuar?")) {
                resolveConflict("mine");
              }
            }}
          >
            Mantenir la meva
          </button>
        </div>
      )}

      {!isDesktop && (
        <div className="shrink-0 m-8 rounded-small bg-brand-light text-brand text-[12px] px-12 py-8">
          Mode de visualització. Per editar, obre Clio en un ordinador.
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {!readOnly && paletteOpen && <Palette actions={actions} nodes={nodes} onImport={() => setDialog("import")} />}

        <div
          ref={wrapperRef}
          className="flex-1 relative min-w-0 org-canvas"
          style={{ ...cssVars, background: "var(--org-canvas)" }}
          onDoubleClick={(e) => {
            const t = e.target as HTMLElement;
            if (readOnly || !t.classList.contains("react-flow__pane")) return;
            const p = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
            const node = makeNode({ kind: "persona" }, { x: p.x - 120, y: p.y - 38 });
            addNodes([node], [], { select: node.id, edit: node.id });
          }}
          role="application"
          aria-label={`Editor d'organigrama: ${meta.nom}`}
        >
          <ReactFlow<OrgNode, OrgEdge>
            nodes={renderNodes}
            edges={renderEdges}
            onNodesChange={handleNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            nodeTypes={NODE_TYPES}
            edgeTypes={EDGE_TYPES}
            connectionMode={ConnectionMode.Loose}
            connectionLineStyle={{ stroke: "#0f4c81", strokeWidth: 1.5, strokeDasharray: "4 4" }}
            snapToGrid={config.grid.snap}
            snapGrid={[config.grid.size, config.grid.size]}
            selectionOnDrag={!readOnly}
            panOnDrag={readOnly ? true : [1, 2]}
            panActivationKeyCode="Space"
            selectionMode={SelectionMode.Partial}
            multiSelectionKeyCode={["Meta", "Control", "Shift"]}
            deleteKeyCode={null}
            disableKeyboardA11y
            zoomOnDoubleClick={false}
            nodesDraggable={!readOnly}
            nodesConnectable={!readOnly}
            elementsSelectable
            minZoom={0.05}
            maxZoom={3}
            onlyRenderVisibleElements={nodes.length > 400}
            onNodeDoubleClick={(_e, n) => startEdit(n.id)}
            onNodeContextMenu={readOnly ? undefined : onNodeContextMenu}
            onEdgeContextMenu={
              readOnly
                ? undefined
                : (e, edge) => {
                    e.preventDefault();
                    setEdges((es) => es.map((x) => ({ ...x, selected: x.id === edge.id })));
                    setMenu({ kind: "edge", id: edge.id, x: e.clientX, y: e.clientY });
                  }
            }
            onPaneContextMenu={
              readOnly
                ? undefined
                : (e) => {
                    e.preventDefault();
                    setMenu({ kind: "pane", x: e.clientX, y: e.clientY });
                  }
            }
            onSelectionContextMenu={
              readOnly
                ? undefined
                : (e) => {
                    e.preventDefault();
                    setMenu({ kind: "selection", x: e.clientX, y: e.clientY });
                  }
            }
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onDragOver={onDragOver}
            onDrop={onDrop}
            onSelectionChange={onSelectionChange}
            onPaneClick={() => {
              setMenu(null);
              setSheetNodeId(null);
            }}
          >
            {config.grid.show && theme.grid && config.background !== "none" && (
              <Background
                variant={
                  config.background === "lines" ? BackgroundVariant.Lines : config.background === "cross" ? BackgroundVariant.Cross : BackgroundVariant.Dots
                }
                gap={config.background === "dots" ? 16 : 24}
                size={config.background === "cross" ? 6 : 1.2}
                lineWidth={0.6}
                color={theme.vars.grid}
              />
            )}
            {(guides.v || guides.h) && (
              <ViewportPortal>
                {guides.v && (
                  <div
                    className="org-guide absolute pointer-events-none"
                    style={{ left: guides.v.x, top: guides.v.y1, height: guides.v.y2 - guides.v.y1, width: 0, borderLeft: "1px dashed #EC4899" }}
                  />
                )}
                {guides.h && (
                  <div
                    className="org-guide absolute pointer-events-none"
                    style={{ top: guides.h.y, left: guides.h.x1, width: guides.h.x2 - guides.h.x1, height: 0, borderTop: "1px dashed #EC4899" }}
                  />
                )}
              </ViewportPortal>
            )}
            {config.showMinimap && isDesktop && (
              <MiniMap
                pannable
                zoomable
                position="bottom-right"
                className="!w-[200px] !h-[132px] !rounded-card !border !border-border !shadow-card-md overflow-hidden !mb-[64px]"
                maskColor="rgba(13,27,42,0.06)"
                maskStrokeColor="#0f4c81"
                maskStrokeWidth={1.5}
                nodeColor={(n) => {
                  const d = n.data as OrgNodeData;
                  if (n.type === "grup") return "transparent";
                  return theme.mono ? "#999" : resolveAccent(d.color, theme.accent).base + "99";
                }}
                nodeBorderRadius={4}
              />
            )}
            {config.showLegend && (
              <Panel position="top-left">
                <Legend />
              </Panel>
            )}
            <Panel position="bottom-right">
              <ZoomBar />
            </Panel>
            {nodes.length === 0 && !readOnly && (
              <Panel position="top-center" className="!top-1/2 !-translate-y-1/2 pointer-events-none">
                <div className="flex flex-col items-center gap-12 text-center pointer-events-auto bg-surface/90 rounded-card p-24 border border-border shadow-card">
                  <p className="text-[15px] font-semibold text-text-primary">Comença afegint el primer càrrec</p>
                  <p className="text-[12px] text-text-secondary max-w-[280px]">
                    Arrossega un element des de la barra de l&apos;esquerra, fes doble clic al llenç o importa un full de càlcul.
                  </p>
                  <div className="flex gap-8">
                    <button type="button" className={BTN_PRIMARY} onClick={() => {
                      const p = rf.screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
                      const node = makeNode({ kind: "persona" }, p);
                      addNodes([node], [], { select: node.id, edit: node.id });
                    }}>
                      Afegir persona
                    </button>
                    <button type="button" className={BTN_SECONDARY} onClick={() => setDialog("import")}>
                      Importar
                    </button>
                  </div>
                </div>
              </Panel>
            )}
          </ReactFlow>

          {searchOpen && (
            <SearchBar
              query={query}
              setQuery={(q) => {
                setQuery(q);
                setHitIndex(0);
              }}
              total={hits?.length ?? 0}
              index={hits && hits.length ? Math.min(hitIndex, hits.length - 1) : -1}
              onNext={(dir) => {
                if (!hits?.length) return;
                setHitIndex((i) => (i + dir + hits.length) % hits.length);
              }}
              onClose={() => {
                setSearchOpen(false);
                setQuery("");
                setFilter(null);
              }}
              filter={filter}
              setFilter={setFilter}
            />
          )}

          {!isDesktop && sheetNode && <NodeSheet node={sheetNode} onClose={() => setSheetNodeId(null)} />}
        </div>

        {!readOnly && inspectorOpen && (
          <Inspector
            meta={meta}
            onMetaChange={saveMeta}
            nodes={nodes}
            edges={edges}
            selectedNodes={selectedNodes}
            selectedEdges={selectedEdges}
            config={config}
            actions={actions}
          />
        )}
        {dialog === "versions" && (
          <VersionsPanel
            organigramaId={meta.id}
            canEdit={!readOnly}
            onClose={() => setDialog(null)}
            onRestored={onVersionRestored}
            beforeRestore={() => save()}
            getCurrentDoc={buildDoc}
          />
        )}
      </div>

      <StatusBar nodes={nodes} edges={edges} selectionCount={selectedNodes.length} onSelect={(ids) => selectIds(ids)} readOnly={readOnly} />

      {menu && (
        <ContextMenu
          state={menu}
          onClose={() => setMenu(null)}
          actions={actions}
          nodes={nodes}
          edges={edges}
          tree={tree}
          screenToFlow={(p) => rf.screenToFlowPosition(p)}
          view={config.view}
        />
      )}
      {dialog === "export" && (
        <ExportDialog
          onClose={() => setDialog(null)}
          getRoot={() => wrapperRef.current}
          nodes={renderNodes}
          buildDoc={buildDoc}
          nom={meta.nom}
          canvas={theme.vars.canvas}
          hasSelection={selectedNodes.length > 0}
        />
      )}
      {dialog === "import" && (
        <ImportDialog onClose={() => setDialog(null)} config={config} onImport={(doc, mode) => insertDocument(doc, mode)} />
      )}
      {dialog === "shortcuts" && <ShortcutsHelp onClose={() => setDialog(null)} />}
      {dialog === "share" && <ShareDialog organigramaId={meta.id} onClose={() => setDialog(null)} />}
    </EditorContext.Provider>
  );
}

function ZoomBar() {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const btn = "w-[28px] h-[28px] rounded-pill flex items-center justify-center text-text-secondary hover:bg-background hover:text-text-primary";
  return (
    <div className="org-no-export h-[36px] rounded-pill bg-surface border border-border shadow-card-md flex items-center px-4 gap-2">
      <button type="button" className={btn} onClick={() => rf.zoomOut({ duration: 150 })} aria-label="Allunyar" title="Allunyar (-)">
        −
      </button>
      <button
        type="button"
        className="w-[48px] text-center text-[12px] tabular-nums text-text-primary hover:bg-background rounded-pill h-[28px]"
        onClick={() => rf.zoomTo(1, { duration: 200 })}
        title="Zoom 100% (Ctrl+0)"
      >
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className={btn} onClick={() => rf.zoomIn({ duration: 150 })} aria-label="Apropar" title="Apropar (+)">
        +
      </button>
      <span className="w-1 h-[16px] bg-border mx-2" />
      <button type="button" className={`${btn} text-[11px] font-medium w-auto px-8`} onClick={() => rf.fitView({ padding: 0.15, duration: 250 })} title="Ajustar a la pantalla (Maj+1)">
        Ajustar
      </button>
    </div>
  );
}
