"use client";

import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronRight, Lock, Mail, MapPin, Phone, Plus, Star, UserPlus, Users } from "lucide-react";
import {
  AMBIT_BADGE,
  AMBIT_LABELS,
  initials,
  nodeAccent,
  type Accent,
  type OrgNode,
  type OrgNodeData,
} from "@/lib/organigrama/types";
import { useEditor } from "./context";
import { orgIcon } from "./icons";

type P = NodeProps<OrgNode>;

// ─── Peces comunes ────────────────────────────────────────────────────────────

const HANDLES: { id: string; pos: Position }[] = [
  { id: "t", pos: Position.Top },
  { id: "r", pos: Position.Right },
  { id: "b", pos: Position.Bottom },
  { id: "l", pos: Position.Left },
];

function Handles() {
  return (
    <>
      {HANDLES.map((h) => (
        <Handle key={h.id} id={h.id} type="source" position={h.pos} className="org-handle" />
      ))}
    </>
  );
}

/** Text editable amb doble clic (Enter desa, Esc cancel·la). */
function InlineText({
  id,
  field,
  value,
  placeholder,
  className,
  style,
  multiline,
}: {
  id: string;
  field: keyof OrgNodeData;
  value: string | undefined;
  placeholder: string;
  className?: string;
  style?: CSSProperties;
  multiline?: boolean;
}) {
  const { editingId, setEditingId, updateNodeData } = useEditor();
  const editing = editingId === id;
  const [draft, setDraft] = useState(value ?? "");
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!editing) return;
    setDraft(value ?? "");
    // Un node acabat de crear és invisible fins que React Flow el mesura i
    // no pot rebre el focus: es reintenta uns quants cops.
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const tryFocus = () => {
      const el = ref.current;
      if (el) {
        el.focus({ preventScroll: true });
        if (document.activeElement === el) {
          el.select();
          return;
        }
      }
      if (tries++ < 20) timer = setTimeout(tryFocus, 25);
    };
    tryFocus();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  if (!editing) {
    return (
      <div className={className} style={style} title={value || undefined}>
        {value || <span className="italic opacity-60">{placeholder}</span>}
      </div>
    );
  }
  const commit = () => {
    if (draft !== (value ?? "")) updateNodeData(id, { [field]: draft.trim() });
    setEditingId(null);
  };
  const props = {
    ref,
    value: draft,
    placeholder,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setDraft(e.target.value),
    onBlur: commit,
    onKeyDown: (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter" && (!multiline || !e.shiftKey)) {
        e.preventDefault();
        commit();
      } else if (e.key === "Escape") {
        e.preventDefault();
        setEditingId(null);
      }
    },
    className: `nodrag nopan w-full bg-transparent outline-none ring-2 ring-[#0f4c81]/40 rounded-[4px] px-2 ${className ?? ""}`,
    style,
    "aria-label": placeholder,
  };
  return multiline ? <textarea rows={3} {...props} /> : <input {...props} />;
}

/** Contenidor comú: estats de selecció, cerca, bloqueig, plegat i botons +. */
function Shell({
  id,
  data,
  selected,
  children,
  className = "",
  style,
  tree = true,
  ariaLabel,
}: {
  id: string;
  data: OrgNodeData;
  selected: boolean;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  tree?: boolean;
  ariaLabel: string;
}) {
  const { readOnly, searchHits, activeHit, dropTargetId, descendantCount, toggleCollapse, addRelative, config } = useEditor();
  const dimmed = searchHits !== null && !searchHits.has(id);
  const hit = searchHits?.has(id);
  const count = descendantCount.get(id) ?? 0;
  const horizontal = config.direction === "LR" || config.direction === "RL";

  const outline: CSSProperties = {};
  if (dropTargetId === id) {
    outline.outline = "2px solid #10B981";
    outline.outlineOffset = "3px";
  } else if (selected) {
    outline.outline = "2px solid #0f4c81";
    outline.outlineOffset = "2px";
  } else if (activeHit === id) {
    outline.outline = "3px solid #F59E0B";
    outline.outlineOffset = "2px";
  } else if (hit) {
    outline.outline = "2px solid #FBBF24";
    outline.outlineOffset = "2px";
  }

  return (
    <div
      className={`org-node group relative transition-opacity duration-150 ${className}`}
      style={{ ...style, ...outline, opacity: dimmed ? 0.25 : 1 }}
      aria-label={ariaLabel}
      data-selected={selected || undefined}
    >
      {!readOnly && <Handles />}
      {children}
      {data.locked && (
        <Lock size={12} className="absolute top-6 right-6 text-[var(--org-text2)] org-no-export" aria-label="Bloquejat" />
      )}
      {tree && count > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggleCollapse(id);
          }}
          className={`nodrag absolute z-10 flex items-center gap-2 h-[20px] px-6 rounded-pill border text-[10px] font-semibold tabular-nums shadow-card transition-colors ${
            data.collapsed
              ? "bg-[#0f4c81] text-white border-[#0f4c81]"
              : "bg-[var(--org-node-bg)] text-[var(--org-text2)] border-[var(--org-node-border)] opacity-0 group-hover:opacity-100 org-no-export"
          } ${horizontal ? "top-1/2 -right-[14px] translate-x-full -translate-y-1/2" : "left-1/2 -bottom-[12px] -translate-x-1/2 translate-y-full"}`}
          aria-label={data.collapsed ? `Desplegar ${count} elements` : "Plegar branca"}
          title={data.collapsed ? `Desplegar (${count})` : "Plegar branca"}
        >
          {data.collapsed ? (
            <>
              <ChevronRight size={11} /> +{count}
            </>
          ) : (
            <ChevronDown size={11} />
          )}
        </button>
      )}
      {tree && selected && !readOnly && !data.locked && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              addRelative(id, "child");
            }}
            className={`nodrag org-no-export absolute z-10 w-[22px] h-[22px] rounded-full bg-[#0f4c81] text-white flex items-center justify-center shadow-card-md hover:scale-110 transition-transform ${
              horizontal ? "top-1/2 -right-[40px] -translate-y-1/2" : "left-1/2 -bottom-[40px] -translate-x-1/2"
            }`}
            title="Afegir subordinat (Tab)"
            aria-label="Afegir subordinat"
          >
            <Plus size={13} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              addRelative(id, "sibling");
            }}
            className={`nodrag org-no-export absolute z-10 w-[22px] h-[22px] rounded-full bg-white border border-[#0f4c81] text-[#0f4c81] flex items-center justify-center shadow-card-md hover:scale-110 transition-transform ${
              horizontal ? "left-1/2 -bottom-[36px] -translate-x-1/2" : "top-1/2 -right-[36px] -translate-y-1/2"
            }`}
            title="Afegir germà (Enter)"
            aria-label="Afegir germà"
          >
            <Plus size={13} />
          </button>
        </>
      )}
    </div>
  );
}

function cardStyle(accent: Accent, fons: OrgNodeData["fons"], vora: OrgNodeData["vora"], shadow: boolean): CSSProperties {
  const s: CSSProperties = {
    background: fons === "tint" ? accent.tint : fons === "solid" ? accent.base : "var(--org-node-bg)",
    borderColor: "var(--org-node-border)",
    borderStyle: vora === "none" ? "none" : vora ?? "solid",
    borderWidth: 1,
    borderRadius: "var(--org-radius)",
    boxShadow: shadow ? "0 1px 3px 0 rgba(13,27,42,0.07), 0 1px 2px -1px rgba(13,27,42,0.04)" : "none",
  };
  return s;
}

function AmbitBadge({ data }: { data: OrgNodeData }) {
  if (!data.territori && !data.ambit) return null;
  const b = AMBIT_BADGE[data.ambit ?? "ALTRE"];
  return (
    <span
      className="inline-flex items-center gap-4 h-[18px] px-6 rounded-pill text-[10px] font-semibold uppercase tracking-[0.4px] max-w-full"
      style={{ background: b.bg, color: b.fg }}
    >
      <MapPin size={10} className="shrink-0" />
      <span className="truncate">{data.territori || AMBIT_LABELS[data.ambit ?? "ALTRE"]}</span>
    </span>
  );
}

function Avatar({ data, accent, size }: { data: OrgNodeData; accent: Accent; size: number }) {
  const vacant = data.estat === "VACANT";
  if (vacant) {
    return (
      <div
        className="shrink-0 rounded-full border-[1.5px] border-dashed border-[#C9D3DE] flex items-center justify-center text-[#9AAABB]"
        style={{ width: size, height: size }}
      >
        <UserPlus size={size * 0.38} />
      </div>
    );
  }
  if (data.fotoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={data.fotoUrl} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <div
      className="shrink-0 rounded-full flex items-center justify-center font-semibold"
      style={{ width: size, height: size, background: accent.tint, color: accent.strong, fontSize: size * 0.34 }}
    >
      {initials(data.nom) || <Users size={size * 0.4} />}
    </div>
  );
}

// ─── Persona ─────────────────────────────────────────────────────────────────

export const PersonaNode = memo(function PersonaNode({ id, data, selected }: P) {
  const { theme, config } = useEditor();
  const accent = nodeAccent(data.color, theme);
  const f = config.cardFields;
  const vacant = data.estat === "VACANT";
  const interi = data.estat === "INTERI" || data.estat === "EN_FUNCIONS";
  const mida = data.mida ?? "M";
  const vertical = mida === "L";
  const avatar = mida === "S" ? 32 : mida === "L" ? 64 : 48;
  const solid = data.fons === "solid" && !vacant;
  const text1 = solid ? "#FFFFFF" : "var(--org-text)";
  const text2 = solid ? "rgba(255,255,255,0.8)" : "var(--org-text2)";

  const style = cardStyle(accent, data.fons, data.vora, theme.shadow);
  if (vacant) {
    style.borderStyle = "dashed";
    style.borderWidth = 1.5;
    style.borderColor = "#9AAABB";
    style.background = theme.id === "fosc" ? "var(--org-node-bg)" : "#FAFBFC";
    style.boxShadow = "none";
  }

  return (
    <Shell
      id={id}
      data={data}
      selected={!!selected}
      ariaLabel={`Persona: ${data.nom || "Vacant"}, ${data.carrec ?? ""}`}
      className={vertical ? "w-[200px]" : mida === "S" ? "w-[200px]" : "w-[240px]"}
    >
      <div className="relative overflow-hidden" style={style}>
        {data.color && !solid && <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: accent.base }} />}
        <div className={`flex ${vertical ? "flex-col items-center text-center gap-8 p-14" : "items-center gap-10"} ${mida === "S" ? "p-8" : "p-12"}`}>
          {f.foto && <Avatar data={data} accent={accent} size={avatar} />}
          <div className="min-w-0 flex-1 w-full">
            <InlineText
              id={id}
              field="nom"
              value={vacant ? "" : data.nom}
              placeholder={vacant ? "Vacant" : "Nom i cognoms"}
              className={`font-semibold leading-tight truncate ${mida === "S" ? "text-[12px]" : "text-[14px]"}`}
              style={{ color: vacant ? "#9AAABB" : text1 }}
            />
            {f.carrec && data.carrec && (
              <div className={`leading-snug line-clamp-2 mt-2 ${mida === "S" ? "text-[11px]" : "text-[12px]"}`} style={{ color: text2 }}>
                {data.carrec}
                {interi && <span className="text-amber-700"> (en funcions)</span>}
              </div>
            )}
            {f.territori && (data.territori || data.ambit) && mida !== "S" && (
              <div className="mt-6">
                <AmbitBadge data={data} />
              </div>
            )}
            {f.email && data.email && (
              <div className="flex items-center gap-4 mt-4 text-[11px] truncate" style={{ color: text2 }}>
                <Mail size={11} className="shrink-0" /> <span className="truncate">{data.email}</span>
              </div>
            )}
            {f.telefon && data.telefon && (
              <div className="flex items-center gap-4 mt-2 text-[11px]" style={{ color: text2 }}>
                <Phone size={11} className="shrink-0" /> {data.telefon}
              </div>
            )}
            {f.mandat && (data.iniciMandat || data.fiMandat) && (
              <div className="mt-4 text-[10px] tabular-nums" style={{ color: text2 }}>
                Mandat: {data.iniciMandat || "…"} – {data.fiMandat || "…"}
              </div>
            )}
            {f.etiquetes && data.etiquetes && data.etiquetes.length > 0 && (
              <div className={`flex flex-wrap gap-4 mt-6 ${vertical ? "justify-center" : ""}`}>
                {data.etiquetes.slice(0, 4).map((t) => (
                  <span key={t} className="px-6 h-[16px] leading-[16px] rounded-pill text-[10px]" style={{ background: accent.tint, color: accent.strong }}>
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
        {vacant && (
          <span className="absolute top-6 right-6 bg-amber-50 text-amber-700 border border-amber-200 rounded-pill text-[10px] px-6 leading-[16px]">
            Vacant
          </span>
        )}
      </div>
    </Shell>
  );
});

// ─── Òrgan ───────────────────────────────────────────────────────────────────

export const OrganNode = memo(function OrganNode({ id, data, selected }: P) {
  const { theme } = useEditor();
  const accent = nodeAccent(data.color, theme);
  const membres = [...(data.membres ?? [])].sort((a, b) => Number(!!b.lider) - Number(!!a.lider));
  const Icon = orgIcon(data.icona, Users);
  const minimal = theme.id === "minimal" || data.fons === "tint";
  const headerBg = theme.mono ? "#FFFFFF" : minimal ? accent.tint : ["oliva", "ambre"].includes(accent.id) ? accent.strong : accent.base;
  const headerFg = theme.mono ? "#000000" : minimal ? accent.strong : "#FFFFFF";
  const shown = membres.slice(0, 12);

  return (
    <Shell id={id} data={data} selected={!!selected} ariaLabel={`Òrgan: ${data.nom ?? ""}`} className="w-[280px]">
      <div className="overflow-hidden" style={cardStyle(accent, "blanc", data.vora, theme.shadow)}>
        <div
          className="px-12 py-10 flex items-center gap-8"
          style={{ background: headerBg, color: headerFg, borderBottom: theme.mono ? "1.5px solid #000" : undefined }}
        >
          <Icon size={18} className="shrink-0 opacity-90" />
          <div className="min-w-0 flex-1">
            <InlineText id={id} field="nom" value={data.nom} placeholder="Nom de l'òrgan" className="text-[13px] font-semibold leading-tight" />
            {(data.territori || data.ambit) && (
              <div className="text-[11px] opacity-75 truncate">
                {[data.ambit ? AMBIT_LABELS[data.ambit] : null, data.territori].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
          {(membres.length > 0 || data.membresPrevistos) && (
            <span
              className="shrink-0 text-[11px] px-6 rounded-pill tabular-nums"
              style={{ background: minimal || theme.mono ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.2)" }}
              title="Membres / previstos"
            >
              {membres.filter((m) => !m.vacant).length}
              {data.membresPrevistos ? `/${data.membresPrevistos}` : ""}
            </span>
          )}
        </div>
        {!data.collapsed && shown.length > 0 && (
          <div>
            {shown.map((m, i) => (
              <div
                key={m.id}
                className="h-[34px] px-12 flex items-center gap-8"
                style={{ borderTop: i ? "1px solid var(--org-node-border)" : undefined }}
              >
                {m.vacant ? (
                  <div className="w-[22px] h-[22px] rounded-full border border-dashed border-[#C9D3DE] shrink-0" />
                ) : (
                  <div
                    className="w-[22px] h-[22px] rounded-full shrink-0 flex items-center justify-center text-[9px] font-semibold"
                    style={{ background: accent.tint, color: accent.strong }}
                  >
                    {initials(m.nom)}
                  </div>
                )}
                <span
                  className={`text-[12px] truncate ${m.lider ? "font-semibold" : "font-medium"} ${m.vacant ? "italic" : ""}`}
                  style={{ color: m.vacant ? "#9AAABB" : "var(--org-text)" }}
                >
                  {m.lider && <Star size={10} className="inline mr-4 -mt-2" style={{ color: accent.base }} fill="currentColor" />}
                  {m.vacant ? "Vacant" : m.nom}
                </span>
                <span className="ml-auto text-[11px] truncate max-w-[48%]" style={{ color: "var(--org-text2)" }}>
                  {m.carrec}
                </span>
              </div>
            ))}
            {membres.length > shown.length && (
              <div className="h-[28px] px-12 flex items-center text-[11px]" style={{ color: "var(--org-text2)", borderTop: "1px solid var(--org-node-border)" }}>
                +{membres.length - shown.length} més
              </div>
            )}
          </div>
        )}
      </div>
    </Shell>
  );
});

// ─── Secretaria ──────────────────────────────────────────────────────────────

export const SecretariaNode = memo(function SecretariaNode({ id, data, selected }: P) {
  const { theme } = useEditor();
  const accent = nodeAccent(data.color, theme);
  const Icon = orgIcon(data.icona);
  return (
    <Shell id={id} data={data} selected={!!selected} ariaLabel={`Secretaria: ${data.nom ?? ""}`} className="w-[260px]">
      <div className="flex overflow-hidden min-h-[64px]" style={cardStyle(accent, data.fons === "solid" ? "blanc" : data.fons, data.vora, theme.shadow)}>
        <div className="w-[6px] shrink-0" style={{ background: accent.base }} />
        <div className="p-12 flex gap-10 items-start min-w-0 flex-1">
          <div className="w-[32px] h-[32px] rounded-small shrink-0 flex items-center justify-center" style={{ background: accent.tint, color: accent.strong }}>
            <Icon size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <InlineText id={id} field="nom" value={data.nom} placeholder="Nom de la secretaria" className="text-[13px] font-semibold leading-tight" style={{ color: "var(--org-text)" }} />
            {data.responsable && (
              <div className="text-[12px] mt-2 truncate" style={{ color: "var(--org-text2)" }}>
                {data.responsable}
              </div>
            )}
            {data.codi && (
              <span className="inline-block mt-4 text-[10px] font-semibold tracking-[0.6px] px-6 rounded-pill" style={{ background: accent.tint, color: accent.strong }}>
                {data.codi}
              </span>
            )}
          </div>
        </div>
      </div>
    </Shell>
  );
});

// ─── Grup (contenidor) ───────────────────────────────────────────────────────

export const GrupNode = memo(function GrupNode({ id, data, selected }: P) {
  const { theme, readOnly } = useEditor();
  const accent = theme.mono ? { base: "#000000", tint: "#FFFFFF" } : nodeAccent(data.color ?? "pissarra", theme);
  return (
    <>
      {!readOnly && <NodeResizer isVisible={!!selected} minWidth={200} minHeight={120} color="#0f4c81" />}
      <Shell id={id} data={data} selected={!!selected} tree={false} ariaLabel={`Grup: ${data.nom ?? ""}`} className="w-full h-full">
        <div
          className="w-full h-full rounded-[16px]"
          style={{
            background: `${accent.base}0F`,
            border: data.vora === "none" ? "none" : `1.5px ${data.vora ?? "dashed"} ${accent.base}59`,
          }}
        >
          <div
            className="absolute left-12 -top-[1px] h-[26px] px-10 rounded-b-small text-white text-[11px] font-semibold uppercase tracking-[0.6px] flex items-center max-w-[80%]"
            style={{ background: accent.base }}
          >
            <InlineText id={id} field="nom" value={data.nom} placeholder="Grup" className="truncate" />
          </div>
        </div>
      </Shell>
    </>
  );
});

// ─── Text ────────────────────────────────────────────────────────────────────

const TEXT_PRESETS = {
  titol: "text-[24px] font-bold tracking-[-0.4px]",
  subtitol: "text-[16px] font-semibold",
  cos: "text-[13px]",
  nota: "text-[11px] italic",
} as const;

export const TextNode = memo(function TextNode({ id, data, selected }: P) {
  const { theme, readOnly } = useEditor();
  const accent = data.color ? nodeAccent(data.color, theme) : null;
  return (
    <>
      {!readOnly && <NodeResizer isVisible={!!selected} minWidth={60} minHeight={24} color="#0f4c81" />}
      <Shell id={id} data={data} selected={!!selected} tree={false} ariaLabel={`Text: ${data.text ?? ""}`} className="w-full h-full min-w-[60px]">
        <div
          className={`px-8 py-4 w-full h-full whitespace-pre-wrap ${TEXT_PRESETS[data.preset ?? "cos"]} ${data.fons === "tint" ? "rounded-small" : ""}`}
          style={{
            textAlign: data.align ?? "left",
            color: accent ? accent.strong : data.preset === "nota" ? "var(--org-text2)" : "var(--org-text)",
            background: data.fons === "tint" && accent ? accent.tint : undefined,
          }}
        >
          <InlineText id={id} field="text" value={data.text} placeholder="Text" multiline />
        </div>
      </Shell>
    </>
  );
});

// ─── Forma ───────────────────────────────────────────────────────────────────

function ShapeSvg({ shape, fill, stroke, dash }: { shape: OrgNodeData["shape"]; fill: string; stroke: string; dash?: string }) {
  const common = { fill, stroke, strokeWidth: 1.5, vectorEffect: "non-scaling-stroke" as const, strokeDasharray: dash };
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible">
      {shape === "ellipse" && <ellipse cx="50" cy="50" rx="49" ry="49" {...common} />}
      {shape === "diamond" && <polygon points="50,1 99,50 50,99 1,50" {...common} />}
      {shape === "hexagon" && <polygon points="25,1 75,1 99,50 75,99 25,99 1,50" {...common} />}
      {(shape === "rect" || !shape) && <rect x="1" y="1" width="98" height="98" rx="2" {...common} />}
      {shape === "rounded" && <rect x="1" y="1" width="98" height="98" rx="12" {...common} />}
      {shape === "pill" && <rect x="1" y="1" width="98" height="98" rx="50" {...common} />}
    </svg>
  );
}

export const FormaNode = memo(function FormaNode({ id, data, selected }: P) {
  const { theme, readOnly } = useEditor();
  const accent = nodeAccent(data.color, theme);
  const dash = data.vora === "dashed" ? "6 4" : data.vora === "dotted" ? "1.5 4" : undefined;
  const fill = data.fons === "solid" ? accent.base : data.fons === "blanc" ? "var(--org-node-bg)" : accent.tint;
  return (
    <>
      {!readOnly && <NodeResizer isVisible={!!selected} minWidth={40} minHeight={30} color="#0f4c81" />}
      <Shell id={id} data={data} selected={!!selected} tree={false} ariaLabel={`Forma: ${data.nom ?? ""}`} className="w-full h-full">
        <div className="relative w-full h-full min-h-[40px]">
          <ShapeSvg shape={data.shape} fill={fill} stroke={data.vora === "none" ? "none" : accent.base} dash={dash} />
          <div
            className="absolute inset-0 flex items-center justify-center text-center px-10 text-[13px] font-medium"
            style={{ color: data.fons === "solid" ? "#FFFFFF" : accent.strong }}
          >
            <InlineText id={id} field="nom" value={data.nom} placeholder="" />
          </div>
        </div>
      </Shell>
    </>
  );
});

export const NODE_TYPES = {
  persona: PersonaNode,
  organ: OrganNode,
  secretaria: SecretariaNode,
  grup: GrupNode,
  text: TextNode,
  forma: FormaNode,
};
