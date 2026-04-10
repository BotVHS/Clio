"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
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
  Heading1, Heading2, Heading3, Type, Palette,
} from "lucide-react";

interface DriveRichEditorProps {
  nodeId: string;
  initialHtml: string;
  onSaved?: () => void;
  mimeType?: string;
}

/** Separador vertical entre grups */
function Sep() {
  return <div className="w-px h-9 bg-gray-200 rounded-full shrink-0" />;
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
      className={[
        "flex items-center justify-center w-12 h-12 shrink-0 rounded-xl transition-all duration-100 select-none",
        active ? "bg-blue-600 text-white shadow-sm" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900",
        disabled ? "opacity-30 cursor-not-allowed" : "cursor-pointer",
      ].filter(Boolean).join(" ")}
    >
      {children}
    </button>
  );
}

const ToolbarButton = TBtn;

function normalizeHtml(html: string): string {
  if (!html) return "<p></p>";
  return html
    .replace(/&nbsp;/gi, "\u00A0")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

export function DriveRichEditor({ nodeId, initialHtml, onSaved, mimeType }: DriveRichEditorProps) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const colorInputRef = useRef<HTMLInputElement>(null);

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
          if (event.shiftKey) return (view as any).editor?.commands.liftListItem("listItem") ?? false;
          return (view as any).editor?.commands.sinkListItem("listItem") ?? false;
        }
        return false;
      },
    },
    onUpdate() { setSaved(false); },
  });

  const save = useCallback(async () => {
    if (!editor) return;
    setSaving(true);
    try {
      await fetch(`/api/drive/nodes/${nodeId}/content`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "docx", content: editor.getHTML() }),
      });
      setSaved(true);
      onSaved?.();
    } finally { setSaving(false); }
  }, [editor, nodeId, onSaved]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") { e.preventDefault(); save(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  const currentColor = editor
    ? ((editor.getAttributes("textStyle").color as string | undefined) ?? "#000000")
    : "#000000";

  return (
    <div className="flex flex-col h-full bg-white">

      {/* ══════════ TOOLBAR ══════════ */}
      <div className="border-b border-gray-200 bg-white shrink-0">
        {editor ? (
          <div className="flex items-center gap-1 px-4 py-3
                          overflow-x-auto overflow-y-hidden
                          [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
               style={{ gap: "15px" }}>

            {/* Historial */}
            <TBtn title="Desfer (Ctrl+Z)" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}><Undo2 size={22} /></TBtn>
            <TBtn title="Refer (Ctrl+Y)" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}><Redo2 size={22} /></TBtn>

            <Sep />

            {/* Títols */}
            <TBtn title="Text normal" active={editor.isActive("paragraph")} onClick={() => editor.chain().focus().setParagraph().run()}><Type size={22} /></TBtn>
            <TBtn title="Títol 1" active={editor.isActive("heading", { level: 1 })} onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}><Heading1 size={22} /></TBtn>
            <TBtn title="Títol 2" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}><Heading2 size={22} /></TBtn>
            <TBtn title="Títol 3" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}><Heading3 size={22} /></TBtn>

            <Sep />

            {/* Format */}
            <TBtn title="Negreta (Ctrl+B)" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()}><Bold size={22} /></TBtn>
            <TBtn title="Cursiva (Ctrl+I)" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}><Italic size={22} /></TBtn>
            <TBtn title="Subratllat (Ctrl+U)" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}><UnderlineIcon size={22} /></TBtn>
            <TBtn title="Ratllat" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}><Strikethrough size={22} /></TBtn>
            <TBtn title="Ressaltat" active={editor.isActive("highlight")} onClick={() => editor.chain().focus().toggleHighlight().run()}><Highlighter size={22} /></TBtn>

            {/* Color */}
            <div
              title="Color del text"
              onMouseDown={(e) => { e.preventDefault(); colorInputRef.current?.click(); }}
              className="relative flex items-center justify-center w-12 h-12 shrink-0 rounded-xl
                         cursor-pointer text-gray-600 hover:bg-gray-100 transition-all duration-100 select-none"
            >
              <div className="flex flex-col items-center gap-0.5">
                <Palette size={22} />
                <div className="w-5 h-1.5 rounded-full" style={{ backgroundColor: currentColor }} />
              </div>
              <input ref={colorInputRef} type="color"
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
                value={currentColor}
                onChange={(e) => editor.chain().focus().setColor(e.target.value).run()}
                tabIndex={-1} />
            </div>

            <Sep />

            {/* Alineació */}
            <TBtn title="Esquerra" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}><AlignLeft size={22} /></TBtn>
            <TBtn title="Centre" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}><AlignCenter size={22} /></TBtn>
            <TBtn title="Dreta" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}><AlignRight size={22} /></TBtn>
            <TBtn title="Justificat" active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()}><AlignJustify size={22} /></TBtn>

            <Sep />

            {/* Llistes */}
            <TBtn title="Llista amb vinyetes" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}><List size={22} /></TBtn>
            <TBtn title="Llista numerada" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}><ListOrdered size={22} /></TBtn>
            <TBtn title="Augmentar sagnat" onClick={() => editor.chain().focus().sinkListItem("listItem").run()} disabled={!editor.can().sinkListItem("listItem")}><Indent size={22} /></TBtn>
            <TBtn title="Reduir sagnat" onClick={() => editor.chain().focus().liftListItem("listItem").run()} disabled={!editor.can().liftListItem("listItem")}><Outdent size={22} /></TBtn>

            <Sep />

            {/* Inserir */}
            <TBtn title="Línia horitzontal" onClick={() => editor.chain().focus().setHorizontalRule().run()}><Minus size={22} /></TBtn>
            <TBtn title="Bloc de codi" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()}><Code size={22} /></TBtn>

            {/* Spacer */}
            <div className="flex-1" />

            {/* Desar */}
            <button
              type="button"
              onClick={save}
              disabled={saving}
              title="Desar (Ctrl+S)"
              className={[
                "flex items-center gap-2 px-5 py-3 rounded-xl font-semibold text-[15px] ml-2",
                "transition-all duration-150 whitespace-nowrap shrink-0",
                saved ? "bg-green-500 text-white" : "bg-blue-600 text-white hover:bg-blue-700 active:scale-95",
                saving ? "opacity-60 cursor-wait" : "",
              ].join(" ")}
            >
              <Save size={20} />
              {saving ? "Desant…" : saved ? "✓ Desat" : "Desar"}
            </button>

          </div>
        ) : (
          <div className="flex items-center px-4 h-14">
            <span className="text-sm text-gray-400 animate-pulse">Carregant editor…</span>
          </div>
        )}
      </div>

      {/* ══════════ ÀREA D'EDICIÓ ══════════ */}
      <EditorContent
        editor={editor}
        className="flex-1 overflow-auto px-8 md:px-32 py-12 md:py-16 outline-none
                   text-[15px] text-gray-800 leading-relaxed
                   prose prose-base max-w-none focus:outline-none
                   [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[500px]"
      />
    </div>
  );
}
