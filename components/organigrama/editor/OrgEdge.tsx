"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getBezierPath,
  getSmoothStepPath,
  getStraightPath,
  useInternalNode,
  type EdgeProps,
  type InternalNode,
} from "@xyflow/react";
import { resolveAccent, type OrgEdge } from "@/lib/organigrama/types";
import { useEditor } from "./context";

type Side = { x: number; y: number; pos: Position };

function rect(n: InternalNode) {
  const { x, y } = n.internals.positionAbsolute;
  const w = n.measured.width ?? n.width ?? 0;
  const h = n.measured.height ?? n.height ?? 0;
  return { x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
}

function sidePoint(r: ReturnType<typeof rect>, pos: Position): Side {
  switch (pos) {
    case Position.Top:
      return { x: r.cx, y: r.y, pos };
    case Position.Bottom:
      return { x: r.cx, y: r.y + r.h, pos };
    case Position.Left:
      return { x: r.x, y: r.cy, pos };
    default:
      return { x: r.x + r.w, y: r.cy, pos: Position.Right };
  }
}

/**
 * Connexió "flotant": els extrems es calculen a partir de la geometria dels
 * nodes. Les jeràrquiques surten pel costat que marca la direcció del
 * diagrama; la resta, pel costat més proper.
 */
export const OrgEdgeComponent = memo(function OrgEdgeComponent({
  id,
  source,
  target,
  data,
  selected,
  markerEnd,
  markerStart,
}: EdgeProps<OrgEdge>) {
  const { config, theme, mindmap } = useEditor();
  const s = useInternalNode(source);
  const t = useInternalNode(target);
  if (!s || !t) return null;

  const a = rect(s);
  const b = rect(t);
  const kind = data?.kind ?? "jerarquia";

  // Graf de xarxa (nodes en cercle): línia directa entre les vores dels
  // cercles, sense encaminament ortogonal ni costat fix — com un graf de
  // relacions (Gephi, vis-network...), no com un organigrama institucional.
  if (config.cardStyle === "cercle") {
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const ra = Math.min(a.w, a.h) / 2;
    const rb = Math.min(b.w, b.h) / 2;
    const x1 = a.cx + ux * ra;
    const y1 = a.cy + uy * ra;
    const x2 = b.cx - ux * rb;
    const y2 = b.cy - uy * rb;
    const netColor = data?.color
      ? resolveAccent(data.color).base
      : theme.mono
        ? "#000000"
        : theme.id === "fosc"
          ? "#34D399"
          : "#0D9488";
    const dash = kind === "dependencia" ? "5 4" : kind === "coordinacio" ? "1.5 3" : undefined;
    return (
      <BaseEdge
        id={id}
        path={`M${x1},${y1} L${x2},${y2}`}
        interactionWidth={16}
        style={{
          stroke: selected ? "#0f4c81" : netColor,
          strokeWidth: selected ? 2.5 : kind === "jerarquia" ? 1.75 : 1.25,
          strokeDasharray: dash,
          strokeLinecap: "round",
          opacity: 0.85,
        }}
      />
    );
  }

  // Mapa mental: corbes de color de la branca, més gruixudes a prop de l'arrel
  if (config.view === "mindmap" && kind === "jerarquia") {
    const right = b.cx >= a.cx;
    const sp0 = sidePoint(a, right ? Position.Right : Position.Left);
    const tp0 = sidePoint(b, right ? Position.Left : Position.Right);
    const [p] = getBezierPath({
      sourceX: sp0.x, sourceY: sp0.y, sourcePosition: sp0.pos,
      targetX: tp0.x, targetY: tp0.y, targetPosition: tp0.pos,
      curvature: 0.35,
    });
    const depth = mindmap?.depth.get(target) ?? 2;
    const branch = theme.mono ? "#000000" : resolveAccent(mindmap?.color.get(target) ?? data?.color, theme.accent).base;
    const w = depth <= 1 ? 4 : depth === 2 ? 2.5 : 1.75;
    return (
      <BaseEdge
        id={id}
        path={p}
        interactionWidth={16}
        style={{ stroke: selected ? "#0f4c81" : branch, strokeWidth: selected ? w + 1 : w, strokeLinecap: "round", opacity: 0.9 }}
      />
    );
  }
  let sp: Side;
  let tp: Side;
  if (kind === "jerarquia") {
    const map = {
      TB: [Position.Bottom, Position.Top],
      BT: [Position.Top, Position.Bottom],
      LR: [Position.Right, Position.Left],
      RL: [Position.Left, Position.Right],
    } as const;
    const [ps, pt] = map[config.direction];
    sp = sidePoint(a, ps);
    tp = sidePoint(b, pt);
  } else {
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    if (Math.abs(dx) * 0.8 > Math.abs(dy)) {
      sp = sidePoint(a, dx > 0 ? Position.Right : Position.Left);
      tp = sidePoint(b, dx > 0 ? Position.Left : Position.Right);
    } else {
      sp = sidePoint(a, dy > 0 ? Position.Bottom : Position.Top);
      tp = sidePoint(b, dy > 0 ? Position.Top : Position.Bottom);
    }
  }

  const routing = data?.routing ?? (kind === "coordinacio" ? "straight" : config.defaultEdgeRouting);
  const params = {
    sourceX: sp.x, sourceY: sp.y, sourcePosition: sp.pos,
    targetX: tp.x, targetY: tp.y, targetPosition: tp.pos,
  };
  const [path, labelX, labelY] =
    routing === "bezier"
      ? getBezierPath(params)
      : routing === "straight"
        ? getStraightPath(params)
        : getSmoothStepPath({ ...params, borderRadius: routing === "step" ? 0 : 14, offset: 24 });

  const color = selected ? "#0f4c81" : data?.color && !theme.mono ? resolveAccent(data.color).base : theme.vars.edge;
  const width = (data?.width ?? 1.75) + (selected ? 0.5 : 0);
  const dash = kind === "dependencia" ? "6 4" : kind === "coordinacio" ? "1.5 4" : undefined;

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        markerStart={markerStart}
        interactionWidth={16}
        className={data?.animated ? "org-edge-animated" : undefined}
        style={{ stroke: color, strokeWidth: width, strokeDasharray: dash, strokeLinecap: "round" }}
      />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className="nodrag nopan absolute px-8 h-[20px] leading-[18px] rounded-pill text-[11px] font-medium border whitespace-nowrap"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              background: "var(--org-node-bg)",
              borderColor: selected ? "#0f4c81" : "var(--org-node-border)",
              color: selected ? "#0f4c81" : "var(--org-text2)",
              pointerEvents: "all",
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});

export const EDGE_TYPES = { org: OrgEdgeComponent };
