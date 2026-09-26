"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowLeft,
  Check,
  ChevronDown,
  CloudOff,
  Download,
  Eye,
  FileUp,
  History,
  Keyboard,
  Loader2,
  Network,
  PanelLeft,
  PanelRight,
  Palette as PaletteIcon,
  Redo2,
  Search,
  Share2,
  Spline,
  Undo2,
  Waypoints,
  Workflow,
} from "lucide-react";
import {
  AMBIT_BADGE,
  AMBIT_LABELS,
  EDGE_KIND_LABELS,
  THEMES,
  type LayoutDirection,
  type OrgConfig,
  type OrgEdgeKind,
} from "@/lib/organigrama/types";
import type { AlignMode, DiagramMeta, EditorActions, SaveState } from "./OrganigramaEditor";
import { ICON_BTN, Menu, MenuItem, MenuLabel, MenuSeparator } from "./controls";

const SEP = <span className="w-1 h-[20px] bg-border mx-6 shrink-0" />;
const DROPDOWN = "inline-flex items-center gap-6 h-[32px] px-10 rounded-small text-[13px] font-medium text-text-primary hover:bg-background disabled:opacity-40 shrink-0";

function Dropdown({
  label,
  icon,
  children,
  disabled,
  title,
}: {
  label?: string;
  icon: React.ReactNode;
  children: (close: () => void) => React.ReactNode;
  disabled?: boolean;
  title: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const rect = open ? ref.current?.getBoundingClientRect() : null;
  return (
    <>
      <button ref={ref} type="button" className={DROPDOWN} onClick={() => setOpen((o) => !o)} disabled={disabled} title={title} aria-haspopup="menu" aria-expanded={open}>
        {icon}
        {label && <span className="hidden 2xl:inline">{label}</span>}
        <ChevronDown size={13} className="text-text-tertiary" />
      </button>
      {open && rect && (
        <Menu onClose={() => setOpen(false)} className="fixed" style={{ left: rect.left, top: rect.bottom + 4 }}>
          {children(() => setOpen(false))}
        </Menu>
      )}
    </>
  );
}

export function Toolbar({
  meta,
  readOnly,
  saveState,
  actions,
  config,
  connectKind,
  setConnectKind,
  selectionCount,
  onRename,
  onSaveNow,
  onOpen,
  onSearch,
  paletteOpen,
  inspectorOpen,
  togglePalette,
  toggleInspector,
  isDesktop,
  publicMode = false,
}: {
  meta: DiagramMeta;
  readOnly: boolean;
  saveState: SaveState;
  actions: EditorActions;
  config: OrgConfig;
  connectKind: OrgEdgeKind;
  setConnectKind: (k: OrgEdgeKind) => void;
  selectionCount: number;
  onRename: (nom: string) => void;
  onSaveNow: () => void;
  onOpen: (d: "export" | "import" | "shortcuts" | "versions" | "share") => void;
  onSearch: () => void;
  paletteOpen: boolean;
  inspectorOpen: boolean;
  togglePalette: () => void;
  toggleInspector: () => void;
  isDesktop: boolean;
  publicMode?: boolean;
}) {
  const [editingTitle, setEditingTitle] = useState(false);
  const [title, setTitle] = useState(meta.nom);
  useEffect(() => setTitle(meta.nom), [meta.nom]);
  const badge = AMBIT_BADGE[meta.ambit];

  const commitTitle = () => {
    setEditingTitle(false);
    const t = title.trim();
    if (!t) {
      setTitle(meta.nom);
      return;
    }
    if (t !== meta.nom) onRename(t);
  };

  const alignItems: { mode: AlignMode; label: string; icon: React.ReactNode }[] = [
    { mode: "left", label: "Alinear a l'esquerra", icon: <AlignStartVertical size={14} /> },
    { mode: "center", label: "Centrar horitzontalment", icon: <AlignCenterVertical size={14} /> },
    { mode: "right", label: "Alinear a la dreta", icon: <AlignEndVertical size={14} /> },
    { mode: "top", label: "Alinear a dalt", icon: <AlignStartHorizontal size={14} /> },
    { mode: "middle", label: "Centrar verticalment", icon: <AlignCenterHorizontal size={14} /> },
    { mode: "bottom", label: "Alinear a baix", icon: <AlignEndHorizontal size={14} /> },
    { mode: "distH", label: "Distribuir horitzontalment", icon: <AlignHorizontalDistributeCenter size={14} /> },
    { mode: "distV", label: "Distribuir verticalment", icon: <AlignVerticalDistributeCenter size={14} /> },
  ];

  const directions: { value: LayoutDirection; label: string }[] = [
    { value: "TB", label: "Vertical (de dalt a baix)" },
    { value: "LR", label: "Horitzontal (d'esquerra a dreta)" },
    { value: "BT", label: "Vertical invertit" },
    { value: "RL", label: "Horitzontal invertit" },
  ];

  return (
    <header className="h-[52px] shrink-0 flex items-center gap-4 px-12 bg-surface border-b border-border min-w-0">
      {publicMode ? (
        <span className="w-[32px] h-[32px] rounded-small bg-brand text-white flex items-center justify-center shrink-0" aria-hidden>
          <Network size={16} />
        </span>
      ) : (
        <Link href="/organigrama" className={ICON_BTN} aria-label="Tornar als organigrames" title="Tornar als organigrames">
          <ArrowLeft size={16} strokeWidth={1.8} />
        </Link>
      )}
      <div className="min-w-0 flex items-center gap-8">
        {editingTitle && !readOnly ? (
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitTitle();
              if (e.key === "Escape") {
                setTitle(meta.nom);
                setEditingTitle(false);
              }
            }}
            className="text-[14px] font-semibold text-text-primary ring-2 ring-brand/40 rounded-small px-6 h-[30px] outline-none w-[240px]"
            aria-label="Nom de l'organigrama"
          />
        ) : (
          <button
            type="button"
            onClick={() => !readOnly && setEditingTitle(true)}
            className="text-[14px] font-semibold text-text-primary max-w-[260px] min-w-[96px] truncate px-6 h-[30px] rounded-small hover:ring-1 hover:ring-border text-left"
            title={readOnly ? meta.nom : "Canvia el nom"}
          >
            {meta.nom}
          </button>
        )}
        <span className="hidden md:inline-flex items-center h-[20px] px-8 rounded-pill text-[10px] font-semibold uppercase tracking-[0.4px] shrink-0" style={{ background: badge.bg, color: badge.fg }}>
          {AMBIT_LABELS[meta.ambit]}
          {meta.territori ? ` · ${meta.territori}` : ""}
        </span>
        {!readOnly && <SaveIndicator state={saveState} onRetry={onSaveNow} />}
        {readOnly && isDesktop && !publicMode && (
          <span className="inline-flex items-center gap-4 text-[11px] text-text-tertiary shrink-0">
            <Eye size={12} /> Només lectura
          </span>
        )}
      </div>

      {SEP}
      <div className="p-2 rounded-small bg-background flex gap-2 shrink-0" role="radiogroup" aria-label="Vista">
        {(
          [
            ["organigrama", "Organigrama", <Network key="o" size={14} />],
            ["mindmap", "Mapa mental", <Workflow key="m" size={14} />],
          ] as const
        ).map(([v, label, icon]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={config.view === v}
            onClick={() => actions.setView(v)}
            title={`${label} (M)`}
            className={`inline-flex items-center gap-6 h-[28px] px-10 rounded-[6px] text-[12px] font-medium transition-colors ${
              config.view === v ? "bg-surface text-brand shadow-card" : "text-text-secondary hover:text-text-primary"
            }`}
          >
            {icon}
            <span className="hidden 2xl:inline">{label}</span>
          </button>
        ))}
        {!readOnly && (
          <button
            type="button"
            role="radio"
            aria-checked={config.cardStyle === "cercle"}
            onClick={() => {
              const cercle = config.cardStyle === "cercle";
              actions.setConfig({ cardStyle: cercle ? "targeta" : "cercle" });
              if (!cercle) setTimeout(() => actions.relayout(), 0);
            }}
            title="Nodes com a cercles connectats (xarxa de relacions)"
            className={`inline-flex items-center gap-6 h-[28px] px-10 rounded-[6px] text-[12px] font-medium transition-colors ${
              config.cardStyle === "cercle" ? "bg-surface text-brand shadow-card" : "text-text-secondary hover:text-text-primary"
            }`}
          >
            <Waypoints size={14} />
            <span className="hidden 2xl:inline">Xarxa</span>
          </button>
        )}
      </div>

      {!readOnly && (
        <>
          {SEP}
          <button type="button" className={ICON_BTN} onClick={actions.undo} disabled={!actions.canUndo} aria-label="Desfer" title="Desfer (Ctrl+Z)">
            <Undo2 size={16} strokeWidth={1.8} />
          </button>
          <button type="button" className={ICON_BTN} onClick={actions.redo} disabled={!actions.canRedo} aria-label="Refer" title="Refer (Ctrl+Maj+Z)">
            <Redo2 size={16} strokeWidth={1.8} />
          </button>
          {SEP}
          <Dropdown icon={<Spline size={15} />} label={EDGE_KIND_LABELS[connectKind].split(" ")[0]} title="Tipus de les connexions noves (Alt en connectar = coordinació)">
            {(close) => (
              <>
                <MenuLabel>Connexions noves</MenuLabel>
                {(Object.keys(EDGE_KIND_LABELS) as OrgEdgeKind[]).map((k) => (
                  <MenuItem key={k} label={EDGE_KIND_LABELS[k]} active={connectKind === k} onClick={() => { setConnectKind(k); close(); }} />
                ))}
              </>
            )}
          </Dropdown>
          <Dropdown icon={<Network size={15} />} label="Disposició" title="Disposició automàtica">
            {(close) => (
              <>
                <MenuItem label="Reorganitzar ara" shortcut="Ctrl+Maj+L" onClick={() => { actions.relayout(); close(); }} />
                {config.view === "organigrama" && <MenuItem
                  label={config.layoutMode === "auto" ? "Mode automàtic (actiu)" : "Activar mode automàtic"}
                  active={config.layoutMode === "auto"}
                  onClick={() => { actions.setConfig({ layoutMode: config.layoutMode === "auto" ? "manual" : "auto" }); close(); }}
                />}
                {config.view === "organigrama" && (
                  <>
                    <MenuSeparator />
                    <MenuLabel>Direcció</MenuLabel>
                    {directions.map((d) => (
                      <MenuItem key={d.value} label={d.label} active={config.direction === d.value} onClick={() => { actions.setConfig({ direction: d.value }); close(); }} />
                    ))}
                  </>
                )}
                <MenuSeparator />
                <MenuItem label="Plegar totes les branques" onClick={() => { actions.setCollapsedAll(true); close(); }} />
                <MenuItem label="Desplegar-ho tot" shortcut="Maj+." onClick={() => { actions.setCollapsedAll(false); close(); }} />
              </>
            )}
          </Dropdown>
          <Dropdown icon={<AlignCenterVertical size={15} />} disabled={selectionCount < 2} title="Alinear i distribuir (selecciona 2 o més elements)">
            {(close) => (
              <>
                {alignItems.map((a, i) => (
                  <div key={a.mode}>
                    {i === 6 && <MenuSeparator />}
                    <MenuItem icon={a.icon} label={a.label} onClick={() => { actions.align(a.mode); close(); }} />
                  </div>
                ))}
              </>
            )}
          </Dropdown>
          <Dropdown icon={<PaletteIcon size={15} />} label={THEMES.find((t) => t.id === config.theme)?.nom} title="Tema visual">
            {(close) => (
              <div className="p-6 w-[240px] space-y-6">
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => { actions.setConfig({ theme: t.id }); close(); }}
                    className={`w-full h-[52px] rounded-small border p-6 flex items-center gap-8 text-left ${config.theme === t.id ? "border-brand ring-2 ring-brand/20" : "border-border hover:border-brand/40"}`}
                  >
                    <span className="w-[56px] h-full rounded-[4px] flex items-center justify-center gap-2 shrink-0" style={{ background: t.vars.canvas, border: `1px solid ${t.vars.nodeBorder}` }}>
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="w-[12px] h-[16px] rounded-[2px]" style={{ background: t.vars.nodeBg, border: `1px solid ${t.vars.nodeBorder}`, borderTop: `3px solid ${t.mono ? "#000" : ["#0F4C81", "#16A34A", "#D97706"][i]}` }} />
                      ))}
                    </span>
                    <span className="flex-1 text-[12px] font-semibold text-text-primary">{t.nom}</span>
                    {config.theme === t.id && <Check size={14} className="text-brand" />}
                  </button>
                ))}
              </div>
            )}
          </Dropdown>
        </>
      )}

      <div className="ml-auto flex items-center gap-4 shrink-0">
        <button type="button" className={ICON_BTN} onClick={onSearch} aria-label="Cercar" title="Cercar (Ctrl+F)">
          <Search size={16} strokeWidth={1.8} />
        </button>
        {!publicMode && (
          <button type="button" className={ICON_BTN} onClick={() => onOpen("versions")} aria-label="Historial de versions" title="Historial de versions">
            <History size={16} strokeWidth={1.8} />
          </button>
        )}
        {meta.permisos.compartir && !publicMode && (
          <button type="button" className={ICON_BTN} onClick={() => onOpen("share")} aria-label="Compartir amb un enllaç" title="Compartir amb un enllaç">
            <Share2 size={16} strokeWidth={1.8} />
          </button>
        )}
        {!readOnly && (
          <button type="button" className={ICON_BTN} onClick={() => onOpen("import")} aria-label="Importar" title="Importar Excel, CSV o JSON">
            <FileUp size={16} strokeWidth={1.8} />
          </button>
        )}
        {isDesktop && (
          <button type="button" className={`${ICON_BTN} hidden xl:inline-flex`} onClick={() => onOpen("shortcuts")} aria-label="Dreceres de teclat" title="Dreceres de teclat (?)">
            <Keyboard size={16} strokeWidth={1.8} />
          </button>
        )}
        <button
          type="button"
          onClick={() => onOpen("export")}
          className="inline-flex items-center gap-6 h-[32px] px-14 rounded-small bg-brand text-white text-[13px] font-medium hover:bg-brand-hover"
          title="Exportar (Ctrl+Maj+E)"
        >
          <Download size={14} /> <span className="hidden sm:inline">Exportar</span>
        </button>
        {!readOnly && (
          <>
            {SEP}
            <button type="button" className={`${ICON_BTN} ${paletteOpen ? "text-brand" : ""}`} onClick={togglePalette} aria-label="Mostrar/amagar la paleta" aria-pressed={paletteOpen} title="Paleta d'elements">
              <PanelLeft size={16} strokeWidth={1.8} />
            </button>
            <button type="button" className={`${ICON_BTN} ${inspectorOpen ? "text-brand" : ""}`} onClick={toggleInspector} aria-label="Mostrar/amagar les propietats" aria-pressed={inspectorOpen} title="Propietats">
              <PanelRight size={16} strokeWidth={1.8} />
            </button>
          </>
        )}
      </div>
    </header>
  );
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  return (
    <span className="inline-flex items-center gap-4 text-[11px] text-text-tertiary shrink-0" aria-live="polite">
      {state === "saving" && (
        <>
          <Loader2 size={11} className="animate-spin" /> Desant…
        </>
      )}
      {state === "saved" && (
        <>
          <Check size={11} /> Desat
        </>
      )}
      {state === "dirty" && (
        <>
          <span className="w-[6px] h-[6px] rounded-full bg-amber-500" /> Canvis sense desar
        </>
      )}
      {state === "error" && (
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-4 text-red-600 hover:underline">
          <CloudOff size={11} /> Error en desar · Tornar-hi
        </button>
      )}
      {state === "conflict" && <span className="text-amber-700">Conflicte d&apos;edició</span>}
    </span>
  );
}
