"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { XYPosition } from "@xyflow/react";
import {
  ArrowUpFromLine,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Crosshair,
  Edit3,
  FoldVertical,
  Lock,
  Network,
  Plus,
  Scissors,
  Trash2,
  UnfoldVertical,
  UserPlus,
} from "lucide-react";
import type { Tree } from "@/lib/organigrama/layout";
import { ACCENTS, EDGE_KIND_LABELS, type OrgEdge, type OrgEdgeKind, type OrgNode, type ViewMode } from "@/lib/organigrama/types";
import type { EditorActions } from "./OrganigramaEditor";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "./controls";

export interface ContextMenuState {
  kind: "node" | "edge" | "pane" | "selection";
  id?: string;
  x: number;
  y: number;
}

export function ContextMenu({
  state,
  onClose,
  actions,
  nodes,
  edges,
  tree,
  screenToFlow,
  view,
}: {
  state: ContextMenuState;
  onClose: () => void;
  actions: EditorActions;
  nodes: OrgNode[];
  edges: OrgEdge[];
  tree: Tree;
  screenToFlow: (p: XYPosition) => XYPosition;
  view: ViewMode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: state.x, top: state.y });

  // Manté el menú dins de la finestra
  useLayoutEffect(() => {
    const el = ref.current?.querySelector('[role="menu"]') as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      left: Math.min(state.x, window.innerWidth - r.width - 8),
      top: Math.min(state.y, window.innerHeight - r.height - 8),
    });
  }, [state.x, state.y]);

  const run = (fn: () => void) => () => {
    fn();
    onClose();
  };
  const node = state.id ? nodes.find((n) => n.id === state.id) : undefined;
  const edge = state.kind === "edge" ? edges.find((e) => e.id === state.id) : undefined;
  const isTree = node && (node.type === "persona" || node.type === "organ" || node.type === "secretaria" || node.type === "empresa");
  const hasKids = node ? tree.childrenOf.has(node.id) : false;

  const colorRow = (
    <div className="px-12 py-6 flex gap-4 flex-wrap">
      {ACCENTS.map((a) => (
        <button
          key={a.id}
          type="button"
          title={a.nom}
          aria-label={a.nom}
          onClick={run(() => actions.updateSelectedData({ color: a.id }))}
          className="w-[16px] h-[16px] rounded-full ring-1 ring-inset ring-black/10 hover:scale-125 transition-transform"
          style={{ background: a.base }}
        />
      ))}
    </div>
  );

  return (
    <div ref={ref}>
      <Menu onClose={onClose} className="fixed max-h-[80vh] overflow-y-auto" style={pos}>
        {state.kind === "node" && node && (
          <>
            <MenuItem icon={<Edit3 size={14} />} label="Editar text" shortcut="F2" onClick={run(() => actions.startEdit(node.id))} />
            {isTree && (
              <>
                <MenuSeparator />
                <MenuItem icon={<Plus size={14} />} label="Afegir subordinat" shortcut="Tab" onClick={run(() => actions.addRelative(node.id, "child"))} />
                <MenuItem icon={<UserPlus size={14} />} label="Afegir germà" shortcut="Enter" onClick={run(() => actions.addRelative(node.id, "sibling"))} />
              </>
            )}
            <MenuSeparator />
            <MenuItem icon={<Copy size={14} />} label="Copiar" shortcut="Ctrl+C" onClick={run(() => actions.copySelection())} />
            <MenuItem icon={<Scissors size={14} />} label="Retallar" shortcut="Ctrl+X" onClick={run(() => actions.copySelection(true))} />
            <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar a sota" shortcut="Ctrl+V" onClick={run(() => actions.paste())} />
            <MenuItem icon={<CopyPlus size={14} />} label="Duplicar" shortcut="Ctrl+D" onClick={run(() => actions.duplicateSelection())} />
            {hasKids && <MenuItem label="Duplicar amb la branca" shortcut="Ctrl+Maj+D" onClick={run(() => actions.duplicateSelection(true))} />}
            {hasKids && (
              <>
                <MenuSeparator />
                <MenuItem
                  icon={node.data.collapsed ? <UnfoldVertical size={14} /> : <FoldVertical size={14} />}
                  label={node.data.collapsed ? "Desplegar branca" : "Plegar branca"}
                  shortcut="."
                  onClick={run(() => actions.toggleCollapse(node.id))}
                />
                <MenuItem icon={<Network size={14} />} label="Reorganitzar la branca" onClick={run(() => actions.relayout(node.id))} />
                <MenuItem icon={<Crosshair size={14} />} label="Mode focus en la branca" shortcut="F" onClick={run(() => actions.setFocus(node.id))} />
              </>
            )}
            {isTree && tree.parentOf.has(node.id) && tree.parentOf.has(tree.parentOf.get(node.id)!) && (
              <MenuItem
                icon={<ArrowUpFromLine size={14} />}
                label="Pujar un nivell"
                shortcut="Maj+Tab"
                onClick={run(() => actions.promote(node.id))}
              />
            )}
            <MenuSeparator />
            <MenuLabel>Color</MenuLabel>
            {colorRow}
            <MenuSeparator />
            <MenuItem icon={<Lock size={14} />} label={node.data.locked ? "Desbloquejar" : "Bloquejar"} shortcut="Ctrl+L" onClick={run(actions.toggleLock)} />
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar" shortcut="Supr" danger onClick={run(() => actions.deleteSelection())} />
            {hasKids && <MenuItem label="Eliminar amb la branca" shortcut="Ctrl+Supr" danger onClick={run(() => actions.deleteSelection(true))} />}
          </>
        )}

        {state.kind === "selection" && (
          <>
            <MenuLabel>{nodes.filter((n) => n.selected).length} elements seleccionats</MenuLabel>
            <MenuItem label="Alinear a l'esquerra" onClick={run(() => actions.align("left"))} />
            <MenuItem label="Centrar horitzontalment" onClick={run(() => actions.align("center"))} />
            <MenuItem label="Alinear a dalt" onClick={run(() => actions.align("top"))} />
            <MenuItem label="Distribuir horitzontalment" onClick={run(() => actions.align("distH"))} />
            <MenuItem label="Distribuir verticalment" onClick={run(() => actions.align("distV"))} />
            <MenuSeparator />
            <MenuItem icon={<Copy size={14} />} label="Copiar" shortcut="Ctrl+C" onClick={run(() => actions.copySelection())} />
            <MenuItem icon={<Scissors size={14} />} label="Retallar" shortcut="Ctrl+X" onClick={run(() => actions.copySelection(true))} />
            <MenuItem icon={<CopyPlus size={14} />} label="Duplicar" shortcut="Ctrl+D" onClick={run(() => actions.duplicateSelection())} />
            <MenuSeparator />
            <MenuLabel>Color</MenuLabel>
            {colorRow}
            <MenuSeparator />
            <MenuItem icon={<Lock size={14} />} label="Bloquejar / desbloquejar" shortcut="Ctrl+L" onClick={run(actions.toggleLock)} />
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar" shortcut="Supr" danger onClick={run(() => actions.deleteSelection())} />
          </>
        )}

        {state.kind === "edge" && edge && (
          <>
            <MenuLabel>Tipus de connexió</MenuLabel>
            {(Object.keys(EDGE_KIND_LABELS) as OrgEdgeKind[]).map((k) => (
              <MenuItem key={k} label={EDGE_KIND_LABELS[k]} active={(edge.data?.kind ?? "jerarquia") === k} onClick={run(() => actions.updateEdgeData(edge.id, { kind: k }))} />
            ))}
            <MenuSeparator />
            <MenuLabel>Traçat</MenuLabel>
            {(
              [
                ["smoothstep", "Esglaonat"],
                ["step", "Angles rectes"],
                ["bezier", "Corba"],
                ["straight", "Directe"],
              ] as const
            ).map(([r, label]) => (
              <MenuItem key={r} label={label} active={edge.data?.routing === r} onClick={run(() => actions.updateEdgeData(edge.id, { routing: r }))} />
            ))}
            <MenuSeparator />
            <MenuItem
              label="Afegir etiqueta…"
              onClick={run(() => {
                const label = window.prompt("Etiqueta de la connexió", edge.data?.label ?? "");
                if (label !== null) actions.updateEdgeData(edge.id, { label: label.trim() || undefined });
              })}
            />
            <MenuItem label="Invertir direcció" onClick={run(() => actions.reverseEdge(edge.id))} />
            <MenuSeparator />
            <MenuItem icon={<Trash2 size={14} />} label="Eliminar connexió" shortcut="Supr" danger onClick={run(() => actions.deleteEdge(edge.id))} />
          </>
        )}

        {state.kind === "pane" && (
          <>
            <MenuItem icon={<ClipboardPaste size={14} />} label="Enganxar aquí" shortcut="Ctrl+V" onClick={run(() => actions.paste(screenToFlow({ x: state.x, y: state.y })))} />
            <MenuItem
              icon={<UserPlus size={14} />}
              label="Afegir persona aquí"
              onClick={run(() => actions.addFromPalette({ kind: "persona" }, screenToFlow({ x: state.x, y: state.y })))}
            />
            <MenuItem
              icon={<Edit3 size={14} />}
              label="Afegir text aquí"
              onClick={run(() => actions.addFromPalette({ kind: "text", variant: "cos" }, screenToFlow({ x: state.x, y: state.y })))}
            />
            <MenuSeparator />
            <MenuItem label="Seleccionar-ho tot" shortcut="Ctrl+A" onClick={run(actions.selectAll)} />
            <MenuItem icon={<Network size={14} />} label="Reorganitzar" shortcut="Ctrl+Maj+L" onClick={run(() => actions.relayout())} />
            <MenuItem
              label={view === "mindmap" ? "Veure com a organigrama" : "Veure com a mapa mental"}
              shortcut="M"
              onClick={run(() => actions.setView(view === "mindmap" ? "organigrama" : "mindmap"))}
            />
            <MenuSeparator />
            <MenuItem icon={<FoldVertical size={14} />} label="Plegar totes les branques" onClick={run(() => actions.setCollapsedAll(true))} />
            <MenuItem icon={<UnfoldVertical size={14} />} label="Desplegar-ho tot" onClick={run(() => actions.setCollapsedAll(false))} />
          </>
        )}
      </Menu>
    </div>
  );
}
