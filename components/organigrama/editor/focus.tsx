"use client";

import { ChevronRight, Crosshair, X } from "lucide-react";
import { ancestors, type Tree } from "@/lib/organigrama/layout";
import type { Ambit, OrgNode } from "@/lib/organigrama/types";

export type OrgFilter =
  | { kind: "vacants" }
  | { kind: "interins" }
  | { kind: "mandats" }
  | { kind: "ambit"; ambit: Ambit };

/** Cert si el node compleix el filtre (els òrgans compten si tenen membres vacants). */
export function matchesFilter(n: OrgNode, f: OrgFilter): boolean {
  const d = n.data;
  switch (f.kind) {
    case "vacants":
      return (n.type === "persona" && d.estat === "VACANT") || (n.type === "organ" && !!d.membres?.some((m) => m.vacant));
    case "interins":
      return n.type === "persona" && (d.estat === "INTERI" || d.estat === "EN_FUNCIONS");
    case "mandats": {
      if (!d.fiMandat) return false;
      const t = Date.parse(d.fiMandat);
      return !Number.isNaN(t) && t - Date.now() <= 90 * 86_400_000;
    }
    case "ambit":
      return d.ambit === f.ambit;
  }
}

const label = (n: OrgNode | undefined) => (n ? n.data.nom || n.data.carrec || "Sense nom" : "…");

/** Barra del mode focus: camí fins a l'arrel (clicable) i botó per sortir. */
export function FocusBanner({
  focusId,
  nodes,
  tree,
  onFocus,
  onExit,
}: {
  focusId: string;
  nodes: OrgNode[];
  tree: Tree;
  onFocus: (id: string) => void;
  onExit: () => void;
}) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const path = ancestors(tree, focusId).reverse();
  return (
    <div className="shrink-0 h-[40px] px-16 bg-brand-light border-b border-brand/20 flex items-center gap-8 text-[12px] text-brand min-w-0">
      <Crosshair size={14} className="shrink-0" />
      <span className="font-semibold shrink-0">Mode focus</span>
      <nav className="flex items-center gap-2 min-w-0 overflow-x-auto" aria-label="Camí de la branca">
        {path.map((id) => (
          <span key={id} className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => onFocus(id)} className="hover:underline truncate max-w-[180px]">
              {label(byId.get(id))}
            </button>
            <ChevronRight size={12} className="opacity-60" />
          </span>
        ))}
        <span className="font-semibold truncate">{label(byId.get(focusId))}</span>
      </nav>
      <button type="button" onClick={onExit} className="ml-auto shrink-0 inline-flex items-center gap-4 h-[26px] px-8 rounded-small hover:bg-brand/10">
        <X size={13} /> Sortir <kbd className="font-sans opacity-60">Esc</kbd>
      </button>
    </div>
  );
}
