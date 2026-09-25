"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { Color } from "@tiptap/extension-color";
import { TextStyle } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import {
  Bold, Italic, Underline as UnderlineIcon, Strikethrough, Highlighter,
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  List, ListOrdered, Indent, Outdent,
  Minus, Code, Undo2, Redo2, Save,
  Heading1, Heading2, Heading3, Type, Palette, Loader2,
} from "lucide-react";
import { useUnsavedChangesWarning, useDriveEditorSave } from "./useUnsavedChangesWarning";
import { SaveStatus, btn } from "./preview/ui";
import { Skeleton } from "@/components/ui/Skeleton";

interface DriveRichEditorProps {
  nodeId: string;
  initialHtml: string;
  onSaved?: () => void;
  mimeType?: string;
  /** Notifica si hi ha canvis sense desar (p.ex. per confirmar abans de sortir) */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Separador vertical entre grups */
function Sep() {
  return <div className="w-px h-[22px] bg-border rounded-full shrink-0 mx-2" aria-hidden="true" />;
}

interface TBtnProps {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}

function TBtn({ onClick, active, disabled, title, children }: TBtnProps) {
  return (
    <button
      type="button"
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}
      disabled={disabled}
      title={title}
      aria-label={title}
      aria-pressed={active}
      className={[
        "flex items-center justify-center w-[36px] h-[36px] shrink-0 rounded-small transition-colors duration-100 select-none",
        active ? "bg-brand-light text-brand" : "text-text-secondary hover:bg-background hover:text-text-primary",
        disabled ? "opacity-30 cursor-not-allowed" : "cursor-pointer",
      ].filter(Boolean).join(" ")}
    >
      {children}
    </button>
  );
}


/**
 * Prepara l'HTML de mammoth/ODT per a TipTap. IMPORTANT: no s'han de descodificar
 * &lt; &gt; &amp; — abans es feia, i un text literal com "a < b" o "<script>" del
 * document es convertia en etiquetes HTML reals (contingut perdut o injectat).
 */
function normalizeHtml(html: string): string {
  if (!html || !html.trim()) return "<p></p>";
  return html
    .replace(/<script[\s\S]*?<\/script\s*>/gi, "")
    .replace(/\s+on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi, "");
}

const RICH_EDITOR_CSS = `
.drive-rich-editor .ProseMirror h1{font-size:1.9em;font-weight:700;line-height:1.25;margin:1em 0 .45em}
.drive-rich-editor .ProseMirror h2{font-size:1.45em;font-weight:700;line-height:1.3;margin:.9em 0 .35em}
.drive-rich-editor .ProseMirror h3{font-size:1.2em;font-weight:600;margin:.8em 0 .3em}
.drive-rich-editor .ProseMirror p{margin:0 0 .6em}
.drive-rich-editor .ProseMirror ul{list-style:disc;padding-left:1.6em;margin:.4em 0}
.drive-rich-editor .ProseMirror ol{list-style:decimal;padding-left:1.6em;margin:.4em 0}
.drive-rich-editor .ProseMirror li>p{margin:.1em 0}
.drive-rich-editor .ProseMirror blockquote{border-left:3px solid #d1d5db;padding-left:1em;color:#555;margin:.8em 0}
.drive-rich-editor .ProseMirror pre{background:#1e1e2e;color:#e5e7eb;padding:12px 16px;border-radius:6px;font-family:ui-monospace,monospace;font-size:.85em;overflow-x:auto}
.drive-rich-editor .ProseMirror code{font-family:ui-monospace,monospace;font-size:.9em;background:#f1f5f9;padding:1px 4px;border-radius:3px}
.drive-rich-editor .ProseMirror pre code{background:none;padding:0}
.drive-rich-editor .ProseMirror hr{border:none;border-top:1px solid #e5e7eb;margin:1.4em 0}
.drive-rich-editor .ProseMirror mark{background:#fef08a;padding:0 2px;border-radius:2px}
.drive-rich-editor .ProseMirror table{border-collapse:collapse;margin:1em 0}
.drive-rich-editor .ProseMirror td,.drive-rich-editor .ProseMirror th{border:1px solid #cbd5e1;padding:4px 8px}
.drive-rich-editor .ProseMirror img{max-width:100%;height:auto}
`;

export function DriveRichEditor({ nodeId, initialHtml, onSaved, onDirtyChange }: DriveRichEditorProps) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useUnsavedChangesWarning(dirty);
  const { save: saveContent, readOnly } = useDriveEditorSave();
  const colorInputRef = useRef<HTMLInputElement>(null);
  /** Revisió del document: si canvia durant el desat, els canvis nous continuen "sense desar" */
  const revRef = useRef(0);
  const savingRef = useRef(false);
  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
      Underline, TextStyle, Color,
      Highlight.configure({ multicolor: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: normalizeHtml(initialHtml),
    editorProps: {
      attributes: { class: "outline-none min-h-[400px] focus:outline-none" },
      handleKeyDown(view, event) {
        if (event.key === "Tab") {
          event.preventDefault();
          const ed = (view as unknown as { editor?: Editor }).editor;
          if (event.shiftKey) return ed?.commands.liftListItem("listItem") ?? false;
          return ed?.commands.sinkListItem("listItem") ?? false;
        }
        return false;
      },
    },
    onUpdate() { revRef.current++; setSaved(false); setDirty(true); },
  });

  // Només lectura (un altre usuari l'està editant): el contenteditable no el cobreix el <fieldset disabled>
  useEffect(() => { if (editor && !editor.isDestroyed) editor.setEditable(!readOnly, false); }, [editor, readOnly]);

  const save = useCallback(async () => {
    // Evita dos PUT simultanis (Ctrl+S repetit)
    if (!editor || savingRef.current) return;
    savingRef.current = true;
    const rev = revRef.current;
    setSaving(true);
    setError(null);
    try {
      await saveContent(nodeId, { type: "docx", content: editor.getHTML() });
      if (revRef.current === rev) { setSaved(true); setDirty(false); }
      onSaved?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desant el document");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [editor, nodeId, onSaved, saveContent]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  const currentColor = editor
    ? ((editor.getAttributes("textStyle").color as string | undefined) ?? "#000000")
    : "#000000";

  return (
    <div className="flex flex-col h-full bg-surface">

      {/* ══════════ TOOLBAR ══════════ */}
      <div className="border-b border-border bg-surface shrink-0" role="toolbar" aria-label="Format del document">
        {editor ? (
          <div className="flex items-center gap-2 px-8 sm:px-12 py-6
                          overflow-x-auto overflow-y-hidden
                          [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">

            {/* Historial */}
            <TBtn title="Desfer (Ctrl+Z)" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}><Undo2 size={17} /></TBtn>
            <TBtn title="Refer (Ctrl+Y)" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}><Redo2 size={17} /></TBtn>

            <Sep />

            {/* Títols */}
            <TBtn title="Text normal" active={editor.isActive("paragraph")} onClick={() => editor.chain().focus().setParagraph().run()}><Type size={17} /></TBtn>
            <TBtn title="Títol 1" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 size={17} /></TBtn>
            <TBtn title="Títol 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={17} /></TBtn>
            <TBtn title="Títol 3" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 size={17} /></TBtn>

            <Sep />

            {/* Format */}
            <TBtn title="Negreta (Ctrl+B)" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={17} /></TBtn>
            <TBtn title="Cursiva (Ctrl+I)" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={17} /></TBtn>
            <TBtn title="Subratllat (Ctrl+U)" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={17} /></TBtn>
            <TBtn title="Ratllat" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={17} /></TBtn>
            <TBtn title="Ressaltat" active={editor.isActive("highlight")} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter size={17} /></TBtn>

            {/* Color */}
            <div
              title="Color del text"
              onMouseDown={(e) => { e.preventDefault(); colorInputRef.current?.click(); }}
              className="relative flex items-center justify-center w-[36px] h-[36px] shrink-0 rounded-small
                         cursor-pointer text-text-secondary hover:bg-background hover:text-text-primary transition-colors duration-100 select-none"
            >
              <div className="flex flex-col items-center gap-0.5">
                <Palette size={17} />
                <div className="w-[16px] h-[3px] rounded-full" style={{ backgroundColor: currentColor }} />
              </div>
              <input ref={colorInputRef} type="color"
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                value={currentColor}
                onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                tabIndex={-1} />
            </div>

            <Sep />

            {/* Alineació */}
            <TBtn title="Esquerra" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft size={17} /></TBtn>
            <TBtn title="Centre" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter size={17} /></TBtn>
            <TBtn title="Dreta" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight size={17} /></TBtn>
            <TBtn title="Justificat" active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()}><AlignJustify size={17} /></TBtn>

            <Sep />

            {/* Llistes */}
            <TBtn title="Llista amb vinyetes" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={17} /></TBtn>
            <TBtn title="Llista numerada" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={17} /></TBtn>
            <TBtn title="Augmentar sagnat" onClick={() => editor.chain().focus().sinkListItem("listItem").run()} disabled={!editor.can().sinkListItem("listItem")}><Indent size={17} /></TBtn>
            <TBtn title="Reduir sagnat" onClick={() => editor.chain().focus().liftListItem("listItem").run()} disabled={!editor.can().liftListItem("listItem")}><Outdent size={17} /></TBtn>

            <Sep />

            {/* Inserir */}
            <TBtn title="Línia horitzontal" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus size={17} /></TBtn>
            <TBtn title="Bloc de codi" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code size={17} /></TBtn>

            {/* Spacer */}
            <div className="flex-1" />
            <span className="pl-8 shrink-0"><SaveStatus saving={saving} saved={saved} dirty={dirty} error={error} /></span>

            {/* Desar */}
            <button
              type="button"
              onClick={save}
              disabled={saving}
              title="Desar (Ctrl+S)"
              className={`${btn.primary} ml-8 shrink-0 whitespace-nowrap`}
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              Desar
            </button>

          </div>
        ) : (
          <div className="flex items-center gap-6 px-12 h-[48px]" aria-label="Carregant editor">
            {Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="w-[30px] h-[30px] shrink-0" />)}
            <div className="flex-1" />
            <Skeleton className="w-[84px] h-[34px] shrink-0" />
          </div>
        )}
      </div>

      {/* ══════════ ÀREA D'EDICIÓ ══════════ */}
      {/* No hi ha @tailwindcss/typography (la classe "prose" no feia res) i el preflight de
          Tailwind treu mides de títols i vinyetes de llistes: estils explícits per al document */}
      <style>{RICH_EDITOR_CSS}</style>
      <div className="flex-1 overflow-auto bg-background">
        <EditorContent
          editor={editor}
          className="drive-rich-editor max-w-[850px] mx-auto my-0 sm:my-24 bg-white sm:shadow-card-md sm:border sm:border-border sm:rounded-small
                     px-16 sm:px-48 md:px-72 py-20 sm:py-48 text-[15px] text-gray-800 leading-relaxed
                     [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[500px]"
        />
      </div>
    </div>
  );
}
