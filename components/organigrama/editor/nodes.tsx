"use client";

import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Handle, NodeResizer, Position, type NodeProps } from "@xyflow/react";
import { Building2, ChevronDown, ChevronRight, Clock, ExternalLink, Lock, Mail, MapPin, Phone, Plus, Star, UserPlus, Users } from "lucide-react";
import {
  AMBIT_BADGE,
  AMBIT_LABELS,
  getCategoria,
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

/**
 * Punts de connexió. En mode lectura també hi són (invisibles i inactius):
 * React Flow no dibuixa les connexions d'un node que no en té.
 */
function Handles({ readOnly }: { readOnly: boolean }) {
  return (
    <>
      {HANDLES.map((h) => (
        <Handle
          key={h.id}
          id={h.id}
          type="source"
          position={h.pos}
          isConnectable={!readOnly}
          className={readOnly ? "org-handle org-handle-ro" : "org-handle"}
        />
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
          // Si ja s'hi ha escrit alguna cosa, el cursor va al final en lloc de seleccionar-ho
          if (el.value === (value ?? "")) el.select();
          else el.setSelectionRange(el.value.length, el.value.length);
          return;
        }
      }
      if (tries++ < 20) timer = setTimeout(tryFocus, 25);
    };
    tryFocus();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // Tecles premudes abans que el camp tingués el focus (vegeu l'editor)
  useEffect(() => {
    if (!editing) return;
    const onKey = (ev: Event) => {
      const key = (ev as CustomEvent<string>).detail;
      if (key === "Backspace") setDraft((d) => d.slice(0, -1));
      else if (key === "Escape") setEditingId(null);
      else if (key === "Enter") {
        setDraft((d) => {
          queueMicrotask(() => {
            if (d.trim() !== (value ?? "")) updateNodeData(id, { [field]: d.trim() });
            setEditingId(null);
          });
          return d;
        });
      } else setDraft((d) => d + key);
    };
    window.addEventListener("organigrama:inline-key", onKey);
    return () => window.removeEventListener("organigrama:inline-key", onKey);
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

/** Contenidor comú: estats de selecció, cerca, bloqueig, plegat, enllaç i botons +. */
function Shell({
  id,
  data,
  selected,
  children,
  className = "",
  style,
  tree = true,
  ariaLabel,
  radius = "var(--org-radius)",
}: {
  id: string;
  data: OrgNodeData;
  selected: boolean;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  tree?: boolean;
  ariaLabel: string;
  radius?: string;
}) {
  const { readOnly, searchHits, activeHit, dropTargetId, descendantCount, toggleCollapse, addRelative, config, mindmap, openDiagram } =
    useEditor();
  const dimmed = searchHits !== null && !searchHits.has(id);
  const hit = searchHits?.has(id);
  const count = descendantCount.get(id) ?? 0;
  const isMind = config.view === "mindmap" && tree;
  const horizontal = isMind || config.direction === "LR" || config.direction === "RL";
  // Al mapa mental, els controls van cap a l'exterior de la branca
  const flip = isMind && (mindmap?.side.get(id) ?? 1) < 0;

  // Anell de selecció / resultat de cerca / destí de l'arrossegament
  let ring: string | undefined;
  if (dropTargetId === id) ring = "0 0 0 2px #10B981, 0 0 0 7px rgba(16,185,129,0.18)";
  else if (selected) ring = "0 0 0 2px #0f4c81, 0 0 0 6px rgba(15,76,129,0.16)";
  else if (activeHit === id) ring = "0 0 0 3px #F59E0B, 0 0 0 8px rgba(245,158,11,0.2)";
  else if (hit) ring = "0 0 0 2px #FBBF24";

  const sideCls = (near: string, far: string) => (flip ? far : near);

  return (
    <div
      className={`org-node group relative transition-[opacity,box-shadow] duration-150 ${className}`}
      style={{ ...style, boxShadow: ring, borderRadius: radius, opacity: dimmed ? 0.22 : 1 }}
      aria-label={ariaLabel}
      data-selected={selected || undefined}
    >
      <Handles readOnly={readOnly} />
      {children}
      {data.locked && (
        <Lock size={12} className="absolute top-6 right-6 text-[var(--org-text2)] org-no-export" aria-label="Bloquejat" />
      )}
      {!!data.atles && (
        <span
          className="org-no-export pointer-events-none absolute -top-[9px] left-10 h-[16px] px-6 rounded-pill bg-[#0f4c81] text-white text-[9px] font-bold uppercase tracking-[0.5px] leading-[16px] shadow-card"
          title="Ve de l'Atles: el nom, el càrrec i els membres es mantenen a l'Atles i s'actualitzen en sincronitzar"
        >
          Atles
        </span>
      )}
      {data.linkedDiagramId && openDiagram && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openDiagram(data.linkedDiagramId!);
          }}
          className="nodrag org-no-export absolute -top-[10px] -right-[10px] z-10 w-[22px] h-[22px] rounded-full bg-[#0f4c81] text-white flex items-center justify-center shadow-card-md hover:scale-110 transition-transform"
          title="Obrir l'organigrama enllaçat"
          aria-label="Obrir l'organigrama enllaçat"
        >
          <ExternalLink size={11} />
        </button>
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
          } ${
            horizontal
              ? `top-1/2 -translate-y-1/2 ${sideCls("-right-[14px] translate-x-full", "-left-[14px] -translate-x-full")}`
              : "left-1/2 -bottom-[12px] -translate-x-1/2 translate-y-full"
          }`}
          aria-label={data.collapsed ? `Desplegar ${count} elements` : "Plegar branca"}
          title={data.collapsed ? `Desplegar (${count})` : "Plegar branca"}
        >
          {data.collapsed ? (
            <>
              <ChevronRight size={11} className={flip ? "rotate-180" : ""} /> +{count}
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
              horizontal
                ? `top-1/2 -translate-y-1/2 ${sideCls("-right-[40px]", "-left-[40px]")}`
                : "left-1/2 -bottom-[40px] -translate-x-1/2"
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

/** Dies que falten perquè acabi el mandat (null si no n'hi ha o és lluny). */
function mandatDays(fi: string | undefined): number | null {
  if (!fi) return null;
  const t = Date.parse(fi);
  if (Number.isNaN(t)) return null;
  const days = Math.ceil((t - Date.now()) / 86_400_000);
  return days <= 90 ? days : null;
}

function MandatBadge({ fi }: { fi: string | undefined }) {
  const days = mandatDays(fi);
  if (days === null) return null;
  const expired = days < 0;
  return (
    <span
      className={`inline-flex items-center gap-4 h-[18px] px-6 rounded-pill text-[10px] font-semibold ${expired ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-800"}`}
      title={`Fi de mandat: ${fi}`}
    >
      <Clock size={10} /> {expired ? "Mandat caducat" : days === 0 ? "Mandat acaba avui" : `Mandat: ${days} d`}
    </span>
  );
}

// ─── Mapa mental ─────────────────────────────────────────────────────────────

/** Node de l'arbre dibuixat en estil mapa mental (píndola, color de branca). */
function MindNode({ id, data, selected, type }: { id: string; data: OrgNodeData; selected: boolean; type: string }) {
  const { mindmap, theme } = useEditor();
  const depth = mindmap?.depth.get(id) ?? 2;
  const accent = nodeAccent(mindmap?.color.get(id) ?? data.color, theme);
  const vacant = type === "persona" && data.estat === "VACANT";
  const title = type === "persona" ? (vacant ? "Vacant" : data.nom || "Sense nom") : data.nom || "";
  const subtitle = type === "persona" ? data.carrec : type === "organ" ? `${data.membres?.length ?? 0} membres` : data.codi;
  const Icon = type === "organ" ? orgIcon(data.icona, Users) : type === "secretaria" ? orgIcon(data.icona) : null;
  const days = mandatDays(data.fiMandat);

  let box: CSSProperties;
  let cls: string;
  if (depth === 0) {
    box = {
      background: theme.mono ? "#FFFFFF" : `linear-gradient(135deg, ${accent.base}, ${accent.strong})`,
      color: theme.mono ? "#000" : "#FFFFFF",
      border: theme.mono ? "2px solid #000" : "none",
      boxShadow: theme.shadow ? `0 10px 24px -8px ${accent.base}88` : undefined,
    };
    cls = "px-24 py-14 rounded-[20px] min-w-[180px] max-w-[300px]";
  } else if (depth === 1) {
    box = {
      background: vacant ? "var(--org-node-bg)" : accent.tint,
      color: "var(--org-text)",
      border: `2px ${vacant ? "dashed" : "solid"} ${accent.base}`,
      boxShadow: theme.shadow ? "0 2px 8px rgba(13,27,42,0.08)" : undefined,
    };
    cls = "px-16 py-8 rounded-pill min-w-[120px] max-w-[260px]";
  } else {
    box = {
      background: "var(--org-node-bg)",
      color: "var(--org-text)",
      border: `1.5px ${vacant ? "dashed" : "solid"} ${vacant ? "#C9D3DE" : `${accent.base}66`}`,
    };
    cls = "px-12 py-6 rounded-pill min-w-[100px] max-w-[240px]";
  }

  return (
    <Shell id={id} data={data} selected={selected} ariaLabel={`${title}${subtitle ? `, ${subtitle}` : ""}`} radius={depth === 0 ? "20px" : "999px"}>
      <div className={`org-card org-mind flex items-center gap-8 ${cls}`} style={box}>
        {Icon && <Icon size={depth === 0 ? 18 : 14} className="shrink-0 opacity-80" />}
        {type === "persona" && depth > 0 && data.fotoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.fotoUrl} alt="" className="w-[22px] h-[22px] rounded-full object-cover shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <InlineText
            id={id}
            field="nom"
            value={vacant ? "" : data.nom}
            placeholder={type === "persona" ? (vacant ? "Vacant" : "Nom") : "Nom"}
            className={`truncate leading-tight ${depth === 0 ? "text-[17px] font-bold" : depth === 1 ? "text-[14px] font-semibold" : "text-[12.5px] font-medium"} ${vacant ? "italic opacity-60" : ""}`}
          />
          {subtitle && title !== subtitle && (
            <div className={`truncate leading-tight ${depth === 0 ? "text-[12px] opacity-80" : "text-[11px]"}`} style={depth === 0 ? undefined : { color: "var(--org-text2)" }}>
              {subtitle}
            </div>
          )}
        </div>
        {days !== null && <Clock size={12} className={days < 0 ? "text-red-600 shrink-0" : "text-amber-600 shrink-0"} aria-label="Mandat a punt de caducar" />}
      </div>
    </Shell>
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

// ─── Bombolla circular (estil xarxa: cercle de color + etiqueta a sota) ───────

function CircleBubble({
  id,
  data,
  selected,
  kind,
}: {
  id: string;
  data: OrgNodeData;
  selected: boolean;
  kind: "persona" | "secretaria" | "organ" | "empresa";
}) {
  const { theme } = useEditor();
  const cat = kind === "secretaria" ? getCategoria(data.categoria) : null;
  const accent = nodeAccent(data.color ?? cat?.color ?? (kind === "organ" ? "pissarra" : kind === "empresa" ? "ambre" : undefined), theme);
  const vacant = kind === "persona" && data.estat === "VACANT";
  const size = kind === "organ" ? 84 : data.mida === "L" ? 96 : data.mida === "S" ? 44 : 64;
  const Icon = kind === "secretaria" ? orgIcon(data.icona ?? cat?.icona) : kind === "organ" ? orgIcon(data.icona, Users) : kind === "empresa" ? Building2 : null;
  const nom = kind === "persona" ? (vacant ? "Vacant" : data.nom || "Sense nom") : data.nom || "Sense nom";
  const membres = data.membres?.filter((m) => !m.vacant).length ?? 0;
  const subtitle = kind === "persona" ? data.carrec : kind === "organ" ? `${membres} membres` : kind === "empresa" ? data.cif ?? data.territori : cat?.nom;

  // El node "oficial" (mesurat per React Flow, on s'enganxen les connexions) és
  // exactament el cercle: l'etiqueta es dibuixa a fora, en posició absoluta, per
  // no eixamplar la caixa del node i perquè les línies de la xarxa arribin al
  // cercle, no a l'etiqueta (com als grafs de relacions de referència).
  return (
    <Shell id={id} data={data} selected={selected} ariaLabel={`${nom}${subtitle ? `, ${subtitle}` : ""}`} tree={false} radius="9999px" style={{ width: size, height: size }}>
      <div
        className="org-card w-full h-full rounded-full flex items-center justify-center overflow-hidden"
        style={{
          background: vacant || data.inactiu ? "var(--org-node-bg)" : accent.base,
          border: vacant ? "2px dashed #9AAABB" : data.inactiu ? `2px dashed ${accent.base}` : theme.mono ? "2px solid #000" : "none",
          boxShadow: theme.shadow && !vacant ? `0 6px 16px -4px ${accent.base}77` : undefined,
        }}
      >
        {kind === "persona" && data.fotoUrl && !vacant ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.fotoUrl} alt="" className="w-full h-full object-cover" />
        ) : kind === "persona" ? (
          vacant ? <UserPlus size={size * 0.4} className="text-text-tertiary" /> : (
            <span className="text-white font-semibold" style={{ fontSize: size * 0.32 }}>{initials(data.nom)}</span>
          )
        ) : (
          <>
            {Icon && <Icon size={size * (kind === "organ" ? 0.34 : 0.4)} className={data.inactiu ? "" : "text-white"} style={data.inactiu ? { color: accent.base } : undefined} />}
            {kind === "organ" && data.membresPrevistos ? (
              <span className="absolute bottom-2 right-2 text-[9px] font-bold bg-white/25 rounded-pill px-4 leading-[13px] text-white">
                {membres}/{data.membresPrevistos}
              </span>
            ) : null}
          </>
        )}
      </div>
      <div className="absolute top-full mt-6 left-1/2 -translate-x-1/2 z-10 px-10 py-4 rounded-pill bg-[var(--org-node-bg)] border border-[var(--org-node-border)] shadow-card max-w-[160px] whitespace-nowrap">
        <InlineText id={id} field="nom" value={vacant ? "" : data.nom} placeholder={nom} className="text-[12px] font-semibold text-center leading-tight truncate" style={{ color: "var(--org-text)" }} />
        {subtitle && <div className="text-[10px] text-center truncate" style={{ color: "var(--org-text2)" }}>{subtitle}</div>}
      </div>
    </Shell>
  );
}

// ─── Persona ─────────────────────────────────────────────────────────────────

export const PersonaNode = memo(function PersonaNode(props: P) {
  const { config } = useEditor();
  if (config.cardStyle === "cercle") return <CircleBubble id={props.id} data={props.data} selected={!!props.selected} kind="persona" />;
  if (config.view === "mindmap") return <MindNode id={props.id} data={props.data} selected={!!props.selected} type="persona" />;
  return <PersonaCard {...props} />;
});

function PersonaCard({ id, data, selected }: P) {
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
      <div className="org-card relative overflow-hidden" style={style}>
        {data.color && !solid && (
          <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${accent.base}, ${accent.strong})` }} />
        )}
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
            {mandatDays(data.fiMandat) !== null && (
              <div className="mt-6">
                <MandatBadge fi={data.fiMandat} />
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
}

// ─── Òrgan ───────────────────────────────────────────────────────────────────

export const OrganNode = memo(function OrganNode(props: P) {
  const { config } = useEditor();
  if (config.cardStyle === "cercle") return <CircleBubble id={props.id} data={props.data} selected={!!props.selected} kind="organ" />;
  if (config.view === "mindmap") return <MindNode id={props.id} data={props.data} selected={!!props.selected} type="organ" />;
  return <OrganCard {...props} />;
});

function OrganCard({ id, data, selected }: P) {
  const { theme } = useEditor();
  const accent = nodeAccent(data.color, theme);
  const membres = [...(data.membres ?? [])].sort((a, b) => Number(!!b.lider) - Number(!!a.lider));
  const Icon = orgIcon(data.icona, Users);
  const minimal = theme.id === "minimal" || data.fons === "tint";
  const headerBg = theme.mono
    ? "#FFFFFF"
    : minimal
      ? accent.tint
      : ["oliva", "ambre"].includes(accent.id)
        ? `linear-gradient(135deg, ${accent.strong}, ${accent.strong})`
        : `linear-gradient(135deg, ${accent.base}, ${accent.strong})`;
  const headerFg = theme.mono ? "#000000" : minimal ? accent.strong : "#FFFFFF";
  const shown = membres.slice(0, 12);

  return (
    <Shell id={id} data={data} selected={!!selected} ariaLabel={`Òrgan: ${data.nom ?? ""}`} className="w-[280px]">
      <div className="org-card overflow-hidden" style={cardStyle(accent, "blanc", data.vora, theme.shadow)}>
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
}

// ─── Secretaria ──────────────────────────────────────────────────────────────

export const SecretariaNode = memo(function SecretariaNode(props: P) {
  const { config } = useEditor();
  if (config.cardStyle === "cercle") return <CircleBubble id={props.id} data={props.data} selected={!!props.selected} kind="secretaria" />;
  if (config.view === "mindmap") return <MindNode id={props.id} data={props.data} selected={!!props.selected} type="secretaria" />;
  return <SecretariaCard {...props} />;
});

function SecretariaCard({ id, data, selected }: P) {
  const { theme } = useEditor();
  const cat = getCategoria(data.categoria);
  const accent = nodeAccent(data.color ?? cat.color, theme);
  const Icon = orgIcon(data.icona ?? cat.icona);
  return (
    <Shell id={id} data={data} selected={!!selected} ariaLabel={`Secretaria: ${data.nom ?? ""}`} className="w-[260px]">
      <div className="org-card flex overflow-hidden min-h-[64px]" style={cardStyle(accent, data.fons === "solid" ? "blanc" : data.fons, data.vora, theme.shadow)}>
        <div className="w-[6px] shrink-0" style={{ background: `linear-gradient(180deg, ${accent.base}, ${accent.strong})` }} />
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
            <div className="flex items-center gap-6 mt-4 flex-wrap">
              {data.categoria && data.categoria !== "secretaria" && (
                <span className="inline-block text-[10px] font-medium px-6 rounded-pill" style={{ background: accent.tint, color: accent.strong }}>
                  {cat.nom}
                </span>
              )}
              {data.codi && (
                <span className="inline-block text-[10px] font-semibold tracking-[0.6px] px-6 rounded-pill" style={{ background: accent.tint, color: accent.strong }}>
                  {data.codi}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}

// ─── Empresa ─────────────────────────────────────────────────────────────────

export const EmpresaNode = memo(function EmpresaNode(props: P) {
  const { config } = useEditor();
  if (config.cardStyle === "cercle") return <CircleBubble id={props.id} data={props.data} selected={!!props.selected} kind="empresa" />;
  if (config.view === "mindmap") return <MindNode id={props.id} data={props.data} selected={!!props.selected} type="empresa" />;
  return <EmpresaCard {...props} />;
});

function EmpresaCard({ id, data, selected }: P) {
  const { theme } = useEditor();
  const accent = nodeAccent(data.color ?? "ambre", theme);
  const detalls = [data.cif, data.formaJuridica, data.territori].filter(Boolean).join(" · ");
  return (
    <Shell id={id} data={data} selected={!!selected} ariaLabel={`Empresa: ${data.nom ?? ""}`} className="w-[260px]">
      <div className="org-card flex overflow-hidden min-h-[64px]" style={{ ...cardStyle(accent, data.fons === "solid" ? "blanc" : data.fons, data.inactiu ? "dashed" : data.vora, theme.shadow), opacity: data.inactiu ? 0.75 : 1 }}>
        <div className="w-[6px] shrink-0" style={{ background: `linear-gradient(180deg, ${accent.base}, ${accent.strong})` }} />
        <div className="p-12 flex gap-10 items-start min-w-0 flex-1">
          <div className="w-[32px] h-[32px] rounded-small shrink-0 flex items-center justify-center" style={{ background: accent.tint, color: accent.strong }}>
            <Building2 size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <InlineText id={id} field="nom" value={data.nom} placeholder="Nom de l'empresa" className="text-[13px] font-semibold leading-tight" style={{ color: "var(--org-text)" }} />
            {detalls && <div className="text-[11px] mt-2 truncate" style={{ color: "var(--org-text2)" }}>{detalls}</div>}
            {data.inactiu && <span className="inline-block mt-4 text-[10px] font-medium px-6 rounded-pill" style={{ background: accent.tint, color: accent.strong }}>Inactiva</span>}
          </div>
        </div>
      </div>
    </Shell>
  );
}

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
  empresa: EmpresaNode,
  grup: GrupNode,
  text: TextNode,
  forma: FormaNode,
};
