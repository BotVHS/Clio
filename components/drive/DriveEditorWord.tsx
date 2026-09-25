"use client";

import { AlertTriangle } from "lucide-react";
import { DriveRichEditor } from "./DriveRichEditor";

interface DriveEditorWordProps {
  nodeId: string;
  initialHtml: string;
  onSaved?: () => void;
}

export function DriveEditorWord({ nodeId, initialHtml, onSaved }: DriveEditorWordProps) {
  // L'editor (TipTap StarterKit) no té extensions d'imatge ni de taula: si el document
  // en conté, desar-lo les eliminaria. Avisar abans que l'usuari perdi contingut.
  const lost: string[] = [];
  if (/<img[\s>]/i.test(initialHtml)) lost.push("imatges");
  if (/<table[\s>]/i.test(initialHtml)) lost.push("taules");

  return (
    <div className="flex flex-col h-full">
      {lost.length > 0 && (
        <div className="flex items-start gap-8 px-16 py-8 bg-amber-50 border-b border-amber-200 text-[12px] text-amber-800 shrink-0">
          <AlertTriangle size={14} className="shrink-0 mt-1" />
          <span>
            Aquest document conté {lost.join(" i ")} que l&apos;editor no pot conservar. Si el deses aquí, es perdran.
            Per mantenir-les, descarrega&apos;l i edita&apos;l amb Word o LibreOffice.
          </span>
        </div>
      )}
      <div className="flex-1 min-h-0">
        <DriveRichEditor
          nodeId={nodeId}
          initialHtml={initialHtml}
          onSaved={onSaved}
          mimeType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        />
      </div>
    </div>
  );
}
