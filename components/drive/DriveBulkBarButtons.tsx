"use client";

/**
 * Botons "Etiquetar" i "Reanomenar" de la barra de selecció múltiple del Drive,
 * amb els seus modals. Autocontingut: la pàgina només li passa la selecció i
 * rep els canvis aplicats (per actualitzar la llista sense recarregar).
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { Tag, PenLine } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { DriveBulkRenameModal } from "./DriveBulkRenameModal";
import { DriveBulkTagModal } from "./DriveBulkTagModal";
import type { BulkItemResult } from "@/lib/drive-bulk";

export interface BulkBarNode {
  id: string;
  nom: string;
  tipus: "FITXER" | "CARPETA";
  createdAt?: string;
  tags?: string[];
}

interface Props {
  nodes: BulkBarNode[];
  /** Classe dels botons de la barra (BAR_BTN de la pàgina) */
  className: string;
  /** Canvis aplicats: id → camps nous */
  onApplied: (patches: Record<string, { nom?: string; tags?: string[] }>) => void;
}

function summarize(results: BulkItemResult[]) {
  const changed = results.filter((r) => r.ok && !r.senseCanvis);
  const failed = results.filter((r) => !r.ok);
  return { changed, failed };
}

export function DriveBulkBarButtons({ nodes, className, onApplied }: Props) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [open, setOpen] = useState<"tag" | "rename" | null>(null);
  if (!nodes.length) return null;

  const report = (results: BulkItemResult[], verb: string) => {
    const { changed, failed } = summarize(results);
    if (changed.length) toastSuccess(`${changed.length} element${changed.length === 1 ? "" : "s"} ${verb}`);
    else if (!failed.length) toastSuccess("Cap canvi");
    if (failed.length) toastError(`${failed.length} element${failed.length === 1 ? "" : "s"} sense canviar: ${failed[0].error ?? "error"}`);
    return changed;
  };

  return (
    <>
      <button type="button" onClick={() => setOpen("tag")} className={className} title="Etiquetar">
        <Tag size={16} aria-hidden /> <span className="hidden sm:inline">Etiquetar</span><span className="sr-only sm:hidden">Etiquetar</span>
      </button>
      <button type="button" onClick={() => setOpen("rename")} className={className} title="Reanomenar">
        <PenLine size={16} aria-hidden /> <span className="hidden sm:inline">Reanomenar</span><span className="sr-only sm:hidden">Reanomenar</span>
      </button>

      {/* Portal: la barra té transform (framer-motion) i trencaria el position: fixed dels modals */}
      {open === "tag" && createPortal(
        <DriveBulkTagModal
          nodes={nodes}
          onClose={() => setOpen(null)}
          onDone={(op, results) => {
            setOpen(null);
            const changed = report(results, op === "tag" ? "etiquetats" : "actualitzats");
            onApplied(Object.fromEntries(changed.map((r) => [r.id, { tags: r.tags ?? [] }])));
          }}
        />,
        document.body
      )}
      {open === "rename" && createPortal(
        <DriveBulkRenameModal
          nodes={nodes}
          onClose={() => setOpen(null)}
          onDone={(results) => {
            setOpen(null);
            const changed = report(results, "reanomenats");
            onApplied(Object.fromEntries(changed.filter((r) => r.nou).map((r) => [r.id, { nom: r.nou! }])));
          }}
        />,
        document.body
      )}
    </>
  );
}
