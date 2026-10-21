"use client";

/**
 * Node i vincle del graf d'investigació. Estil de xarxa de l'Organigrama (vista
 * «cercle»): cercle de color amb l'etiqueta a sota i línies rectes entre les vores.
 * Taronja = empresa, blau Clio = persona, vermell = origen; línia discontínua =
 * càrrec finalitzat; fletxa = de qui ocupa el càrrec cap a l'empresa.
 */

import { memo } from "react";
import { Handle, Position, useInternalNode, EdgeLabelRenderer, type EdgeProps, type NodeProps, type Node, type Edge } from "@xyflow/react";
import { AlertTriangle, Building2, EyeOff, Landmark, Pin, Swords, Target, Banknote } from "lucide-react";
import type { ArestaGraf, NodeGraf } from "@/lib/investigacio/graf";
import { useEstatAresta, useEstatNode } from "./estat-graf";

export type NodeInv = Node<{ n: NodeGraf; r: number; important: boolean }, "entitat">;
export type ArestaInv = Edge<{ a: ArestaGraf }, "vincle">;

export const COLORS = {
  origen: "#dc2626",
  empresa: "#f59e0b",
  persona: "#0f4c81",
  robinson: "#94a3b8",
  linia: "#6B7A8D",
  cami: "#0f4c81",
};

export function radiNode(n: NodeGraf): number {
  if (n.origen) return 26;
  return Math.min(30, 9 + 3.2 * Math.sqrt(n.grau));
}

function inicials(nom: string) {
  return nom.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
}

const MARQUES_ICONA: Record<string, { Icon: typeof AlertTriangle; cls: string; label: string }> = {
  SOSPITOS: { Icon: AlertTriangle, cls: "bg-red-50 text-red-700 border-red-200", label: "sospitós" },
  CONTRINCANT: { Icon: Swords, cls: "bg-indigo-50 text-indigo-700 border-indigo-200", label: "contrincant" },
  CARREC_PUBLIC: { Icon: Landmark, cls: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "càrrec públic" },
  ADJUDICATARI: { Icon: Banknote, cls: "bg-amber-50 text-amber-800 border-amber-200", label: "adjudicatari" },
};

export const EntitatNode = memo(function EntitatNode({ id, data }: NodeProps<NodeInv>) {
  const { n, r, important } = data;
  const [mode, destacat, sel, nivellZoom] = useEstatNode(id).split("|");
  const d = r * 2;
  const color = n.robinson ? COLORS.robinson : n.origen ? COLORS.origen : n.tipus === "EMPRESA" ? COLORS.empresa : COLORS.persona;
  const inactiva = n.tipus === "EMPRESA" && !!n.estatEmpresa && !/activ/i.test(n.estatEmpresa);
  const pendent = n.estat === "PENDENT" || n.estat === "FENT";
  const sospitos = n.marques.includes("SOSPITOS");
  const contrincant = n.marques.includes("CONTRINCANT");
  const mostraEtiqueta = mode === "focus" || mode === "vei" || mode === "cami" || sel === "1" || destacat === "1" || nivellZoom === "2" || (nivellZoom === "1" && (important || n.grau >= 3)) || (nivellZoom === "0" && important);
  const marca = n.marques.map((m) => MARQUES_ICONA[m]).find(Boolean);
  const anells = [
    sel === "1" ? `0 0 0 3px #fff, 0 0 0 6px ${COLORS.cami}` : null,
    sospitos ? "0 0 0 2px #fff, 0 0 0 4px #dc2626" : contrincant ? "0 0 0 2px #fff, 0 0 0 4px #4f46e5" : null,
    destacat === "1" ? "0 0 0 3px #fff, 0 0 0 7px rgba(15,76,129,.35)" : null,
    n.origen ? "0 0 0 6px rgba(220,38,38,.18)" : null,
  ].filter(Boolean);

  return (
    <div
      className="inv-node relative"
      style={{ width: d, height: d, opacity: mode === "atenuat" ? 0.14 : 1, transition: "opacity 120ms" }}
      aria-label={`${n.tipus === "EMPRESA" ? "Empresa" : "Persona"} ${n.nom}, ${n.grau} vincles${sospitos ? ", sospitosa" : ""}`}
    >
      <Handle type="target" position={Position.Top} className="inv-handle" isConnectable={false} />
      <Handle type="source" position={Position.Bottom} className="inv-handle" isConnectable={false} />
      <div
        className="w-full h-full rounded-full flex items-center justify-center"
        style={{
          background: inactiva || pendent ? "#fff" : color,
          border: inactiva ? `2px dashed ${color}` : pendent ? `2px dashed ${color}` : n.ocult ? "2px dashed #9AAABB" : "none",
          boxShadow: anells.length ? anells.join(", ") : `0 3px 10px -3px ${color}99`,
        }}
      >
        {n.robinson ? (
          <EyeOff size={r * 0.8} className="text-white" />
        ) : n.origen ? (
          <Target size={r * 0.9} className="text-white" />
        ) : n.tipus === "EMPRESA" ? (
          r >= 14 && <Building2 size={r * 0.85} style={{ color: inactiva || pendent ? color : "#fff" }} />
        ) : (
          r >= 13 && <span className="font-semibold leading-none" style={{ fontSize: r * 0.62, color: pendent ? color : "#fff" }}>{inicials(n.nom)}</span>
        )}
      </div>
      {n.variants.length > 1 && (
        <span
          className="absolute -top-4 -right-6 h-[16px] min-w-[16px] px-3 rounded-pill bg-surface border border-border text-[10px] font-bold text-brand flex items-center justify-center"
          title={`Identitat fusionada:\n${n.variants.join("\n")}`}
        >
          ×{n.variants.length}
        </span>
      )}
      {marca && (
        <span className={`absolute -top-4 -left-6 w-[16px] h-[16px] rounded-full border flex items-center justify-center ${marca.cls}`} title={marca.label}>
          <marca.Icon size={10} />
        </span>
      )}
      {n.marques.includes("FIXAT") && <Pin size={10} className="absolute -bottom-2 -right-2 text-text-tertiary" />}
      {mostraEtiqueta && (
        <div className="inv-etiqueta absolute top-full mt-4 left-1/2 -translate-x-1/2 px-8 py-2 rounded-pill bg-surface/95 border border-border shadow-card max-w-[180px] whitespace-nowrap pointer-events-none">
          <p className={`text-[11px] font-medium truncate ${n.robinson ? "italic text-text-tertiary" : "text-text-primary"}`}>{n.robinson ? "Persona protegida" : n.nom}</p>
        </div>
      )}
    </div>
  );
});

export const VincleEdge = memo(function VincleEdge({ id, source, target, data }: EdgeProps<ArestaInv>) {
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  const [mode, etiquetes] = useEstatAresta(id, source, target).split("|");
  if (!s || !t || !data) return null;
  const ra = (s.measured.width ?? 20) / 2;
  const rb = (t.measured.width ?? 20) / 2;
  const ax = s.internals.positionAbsolute.x + ra;
  const ay = s.internals.positionAbsolute.y + ra;
  const bx = t.internals.positionAbsolute.x + rb;
  const by = t.internals.positionAbsolute.y + rb;
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const x1 = ax + ux * ra;
  const y1 = ay + uy * ra;
  const x2 = bx - ux * (rb + 2);
  const y2 = by - uy * (rb + 2);
  const a = data.a;
  const cami = mode === "cami";
  const color = cami ? COLORS.cami : mode === "focus" ? "#334155" : COLORS.linia;
  const opacitat = mode === "atenuat" ? 0.06 : cami || mode === "focus" ? 1 : a.actiu ? 0.55 : 0.32;
  const gruix = cami ? 3 : mode === "focus" ? 1.8 : 0.6 + a.pes * 0.35;
  // Fletxa
  const fa = 7;
  const px = -uy;
  const py = ux;
  const fletxa = `M${x2},${y2} L${x2 - ux * fa + px * fa * 0.45},${y2 - uy * fa + py * fa * 0.45} L${x2 - ux * fa - px * fa * 0.45},${y2 - uy * fa - py * fa * 0.45} Z`;
  const etiqueta = a.carrecs.slice(0, 2).map((c) => c.carrec).join(" · ") + (a.carrecs.length > 2 ? ` +${a.carrecs.length - 2}` : "");
  return (
    <>
      <g style={{ opacity: opacitat, transition: "opacity 120ms" }}>
        <path d={`M${x1},${y1} L${x2},${y2}`} stroke={color} strokeWidth={gruix} fill="none" strokeDasharray={a.actiu ? undefined : "5 4"} className={cami ? "org-edge-animated" : undefined} />
        <path d={fletxa} fill={color} />
        {/* Zona ampla invisible per facilitar passar-hi el ratolí */}
        <path d={`M${x1},${y1} L${x2},${y2}`} stroke="transparent" strokeWidth={10} fill="none">
          <title>{a.carrecs.map((c) => `${c.carrec}${c.actiu ? " (vigent)" : ` (fins ${c.fins ?? "?"})`}${c.desde ? ` · des de ${c.desde}` : ""}`).join("\n")}</title>
        </path>
      </g>
      {etiquetes === "1" && mode !== "atenuat" && (
        <EdgeLabelRenderer>
          <div
            className="absolute pointer-events-none px-6 py-1 rounded-pill bg-surface/95 border border-border text-[10px] text-text-secondary whitespace-nowrap"
            style={{ transform: `translate(-50%, -50%) translate(${(x1 + x2) / 2}px, ${(y1 + y2) / 2}px)` }}
          >
            {etiqueta}
            {!a.actiu && " (fi)"}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const nodeTypes = { entitat: EntitatNode };
export const edgeTypes = { vincle: VincleEdge };
