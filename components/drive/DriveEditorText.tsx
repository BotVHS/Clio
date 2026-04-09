"use client";

import { useState } from "react";
import { Save } from "lucide-react";

interface DriveEditorTextProps {
  nodeId: string;
  initialContent: string;
  onSaved?: () => void;
}

export function DriveEditorText({ nodeId, initialContent, onSaved }: DriveEditorTextProps) {
  const [content, setContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await fetch(`/api/drive/nodes/${nodeId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "text", content }),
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
        <p className="text-[12px] text-text-tertiary">Editor de text</p>
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-6 text-[12px] px-12 py-6 bg-brand text-white rounded-small hover:bg-brand-hover transition-colors disabled:opacity-50"
        >
          <Save size={13} />
          {saving ? "Desant..." : saved ? "Desat" : "Desar"}
        </button>
      </div>
      <textarea
        value={content}
        onChange={(e) => { setContent(e.target.value); setSaved(false); }}
        className="flex-1 resize-none px-16 py-12 outline-none text-[13px] font-mono text-text-primary bg-background"
        spellCheck={false}
      />
    </div>
  );
}
