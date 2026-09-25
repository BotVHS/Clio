"use client";

import { createContext, useContext } from "react";
import type { MindmapInfo } from "@/lib/organigrama/mindmap";
import type { OrgConfig, OrgNodeData, Theme } from "@/lib/organigrama/types";

export interface EditorContextValue {
  readOnly: boolean;
  theme: Theme;
  config: OrgConfig;
  editingId: string | null;
  setEditingId: (id: string | null) => void;
  updateNodeData: (id: string, patch: Partial<OrgNodeData>) => void;
  /** Nombre de descendents jeràrquics de cada node */
  descendantCount: Map<string, number>;
  toggleCollapse: (id: string) => void;
  addRelative: (id: string, relation: "child" | "sibling") => void;
  /** Resultats de cerca (null = sense cerca activa) */
  searchHits: Set<string> | null;
  activeHit: string | null;
  /** Node sobre el qual es deixaria anar l'arrossegament actual (canvi de superior) */
  dropTargetId: string | null;
  /** Profunditat, color i costat de cada node (només a la vista de mapa mental) */
  mindmap: MindmapInfo | null;
  /** Navega a un organigrama enllaçat (null a l'enllaç públic) */
  openDiagram: ((id: string) => void) | null;
}

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditor(): EditorContextValue {
  const ctx = useContext(EditorContext);
  if (!ctx) throw new Error("useEditor fora de l'editor d'organigrama");
  return ctx;
}
