"use client";

import { DriveRichEditor } from "./DriveRichEditor";

interface DriveEditorWordProps {
  nodeId: string;
  initialHtml: string;
  onSaved?: () => void;
}

export function DriveEditorWord({ nodeId, initialHtml, onSaved }: DriveEditorWordProps) {
  return (
    <DriveRichEditor
      nodeId={nodeId}
      initialHtml={initialHtml}
      onSaved={onSaved}
      mimeType="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    />
  );
}
