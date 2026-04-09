"use client";

import { useRef, useState } from "react";
import { Save } from "lucide-react";

interface DriveEditorWordProps {
  nodeId: string;
  initialHtml: string;
  onSaved?: () => void;
}

export function DriveEditorWord({ nodeId, initialHtml, onSaved }: DriveEditorWordProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaving(true);
    const content = editorRef.current?.innerHTML ?? "";
    try {
      await fetch(`/api/drive/nodes/${nodeId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "docx", content }),
      });
      setSaved(true);
      onSaved?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-16 py-8 border-b border-border bg-surface">
        <p className="text-[12px] text-text-tertiary">Editor de document</p>
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-6 text-[12px] px-12 py-6 bg-brand text-white rounded-small hover:bg-brand-hover transition-colors disabled:opacity-50"
        >
          <Save size={13} />
          {saving ? "Desant..." : saved ? "Desat" : "Desar"}
        </button>
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={() => setSaved(false)}
        dangerouslySetInnerHTML={{ __html: initialHtml }}
        className="flex-1 overflow-auto px-32 py-24 outline-none text-[14px] text-text-primary leading-relaxed prose max-w-none"
      />
    </div>
  );
}
