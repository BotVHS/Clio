"use client";

import { useEffect, useRef, useState } from "react";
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
  const taRef = useRef<HTMLTextAreaElement>(null);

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

  // Ctrl+S / Cmd+S
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  // Tab inserts 2 spaces instead of moving focus
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab") {
      e.preventDefault();
      const ta = taRef.current!;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = content.substring(0, start) + "  " + content.substring(end);
      setContent(next);
      requestAnimationFrame(() => { ta.selectionStart = ta.selectionEnd = start + 2; });
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between px-16 py-8 border-b border-border bg-surface">
        <p className="text-[12px] text-text-tertiary">Editor de text · <kbd className="bg-gray-100 px-4 py-1 rounded text-[11px] font-mono">Ctrl+S</kbd> per desar</p>
        <button
          onClick={save}
          disabled={saving}
          className="flex items-center gap-6 text-[12px] px-12 py-6 bg-brand text-white rounded-small hover:bg-brand-hover transition-colors disabled:opacity-50"
        >
          <Save size={13} />
          {saving ? "Desant..." : saved ? "✓ Desat" : "Desar"}
        </button>
      </div>
      <textarea
        ref={taRef}
        value={content}
        onChange={(e) => { setContent(e.target.value); setSaved(false); }}
        onKeyDown={handleKeyDown}
        className="flex-1 resize-none px-16 py-12 outline-none text-[13px] font-mono text-text-primary bg-background leading-relaxed"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
    </div>
  );
}
