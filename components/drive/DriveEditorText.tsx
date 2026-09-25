"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Save, Loader2 } from "lucide-react";
import { useUnsavedChangesWarning, useDriveEditorSave } from "./useUnsavedChangesWarning";
import { Kbd, SaveStatus, btn } from "./preview/ui";

interface DriveEditorTextProps {
  nodeId: string;
  initialContent: string;
  onSaved?: () => void;
  /** Notifica si hi ha canvis sense desar (p.ex. per confirmar abans de sortir) */
  onDirtyChange?: (dirty: boolean) => void;
  /** Codificació i BOM originals (de ?mode=edit) perquè el desat els conservi */
  encoding?: string;
  bom?: boolean;
}

export function DriveEditorText({ nodeId, initialContent, onSaved, onDirtyChange, encoding, bom }: DriveEditorTextProps) {
  const [content, setContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  /** Revisió del contingut: si canvia mentre es desa, els canvis nous continuen "sense desar" */
  const revRef = useRef(0);
  const savingRef = useRef(false);
  const contentRef = useRef(content);
  contentRef.current = content;
  useUnsavedChangesWarning(dirty);
  const { save: saveContent } = useDriveEditorSave();

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  function markEdited() {
    revRef.current++;
    setSaved(false);
    setDirty(true);
  }

  const save = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    const rev = revRef.current;
    setSaving(true);
    setError(null);
    try {
      await saveContent(nodeId, {
        type: "text",
        content: contentRef.current,
        ...(encoding ? { encoding } : {}),
        ...(bom ? { bom: true } : {}),
      });
      if (revRef.current === rev) { setSaved(true); setDirty(false); }
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant el fitxer");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [nodeId, encoding, bom, onSaved, saveContent]);

  // Ctrl+S / Cmd+S
  useEffect(() => {
    function handler(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [save]);

  // Tab inserts 2 spaces instead of moving focus
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      const ta = taRef.current!;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = content.substring(0, start) + "  " + content.substring(end);
      setContent(next);
      markEdited();
      requestAnimationFrame(() => { ta.selectionStart = ta.selectionEnd = start + 2; });
    }
  }

  const lines = content ? content.split("\n").length : 1;

  return (
    <div className="flex flex-col h-full bg-background">
      <div className="flex items-center justify-between gap-12 px-12 sm:px-16 py-8 border-b border-border bg-surface shrink-0">
        <div className="flex items-center gap-10 min-w-0 text-[12px] text-text-secondary">
          <span className="hidden sm:inline-flex items-center gap-6">
            <Kbd>Ctrl</Kbd><Kbd>S</Kbd> per desar
          </span>
          <span className="hidden md:inline text-text-tertiary tabular-nums">
            {lines.toLocaleString("ca-ES")} línies · {content.length.toLocaleString("ca-ES")} caràcters
          </span>
          <SaveStatus saving={saving} saved={saved} dirty={dirty} error={error} />
        </div>
        <button type="button" onClick={save} disabled={saving} className={`${btn.primary} shrink-0`} title="Desar (Ctrl+S)">
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Desar
        </button>
      </div>
      <label htmlFor="drive-text-editor" className="sr-only">Contingut del fitxer</label>
      <textarea
        id="drive-text-editor"
        ref={taRef}
        value={content}
        onChange={(e) => { setContent(e.target.value); markEdited(); }}
        onKeyDown={handleKeyDown}
        className="flex-1 resize-none px-16 sm:px-24 py-16 outline-none text-[13px] font-mono text-text-primary bg-surface leading-relaxed focus-visible:!outline-none"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
    </div>
  );
}
