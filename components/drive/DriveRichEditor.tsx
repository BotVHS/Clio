"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import { Color } from "@tiptap/extension-color";
import TextStyle from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Highlighter,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Indent,
  Outdent,
  Minus,
  Code,
  Undo2,
  Redo2,
  Save,
  Heading1,
  Heading2,
  Heading3,
  Type,
} from "lucide-react";

interface DriveRichEditorProps {
  nodeId: string;
  initialHtml: string;
  onSaved?: () => void;
  mimeType?: string;
}

function Separator() {
  return <div className="w-px h-4 bg-gray-300 mx-1 shrink-0" />;
}

interface ToolbarButtonProps {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}

function ToolbarButton({ onClick, active, disabled, title, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      onMouseDown={(e) => {
        e.preventDefault();
        onClick();
      }}
      disabled={disabled}
      title={title}
      className={[
        "flex items-center justify-center w-6 h-6 shrink-0 transition-colors",
        active
          ? "bg-gray-200 text-gray-900 rounded"
          : "text-gray-600 hover:bg-gray-100 hover:text-gray-900 rounded",
        disabled ? "opacity-40 cursor-not-allowed" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </button>
  );
}

/** Normalitza HTML de mammoth/ODT: converteix entitats &nbsp; → U+00A0, etc. */
function normalizeHtml(html: string): string {
  if (!html) return "<p></p>";
  return html
    .replace(/&nbsp;/gi, "\u00A0")   // non-breaking space real
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

export function DriveRichEditor({
  nodeId,
  initialHtml,
  onSaved,
  mimeType,
}: DriveRichEditorProps) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const colorInputRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: false }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
    ],
    content: normalizeHtml(initialHtml),
    editorProps: {
      attributes: {
        class:
          "outline-none min-h-[400px] focus:outline-none",
      },
      handleKeyDown(view, event) {
        // Indent / Outdent via Tab key inside lists
        if (event.key === "Tab") {
          event.preventDefault();
          if (event.shiftKey) {
            view.state.selection.$from.node().type.name; // noop — handled below
            return (view as any).editor?.commands.liftListItem("listItem") ?? false;
          }
          return (view as any).editor?.commands.sinkListItem("listItem") ?? false;
        }
        return false;
      },
    },
    onUpdate() {
      setSaved(false);
    },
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
    } finally {
      setSaving(false);
    }
  }, [editor, nodeId, onSaved]);

  // Ctrl+S shortcut
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        save();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [save]);

  if (!editor) return null;

  const currentColor =
    (editor.getAttributes("textStyle").color as string | undefined) ?? "#000000";

  return (
    <div className="flex flex-col h-full">
      {/* ── Toolbar ── */}
      <div className="border-b border-gray-200 bg-gray-50 px-8 py-4 flex items-center gap-1 flex-wrap">

        {/* Undo / Redo */}
        <ToolbarButton
          title="Desfer (Ctrl+Z)"
          onClick={() => editor.chain().focus().undo().run()}
          disabled={!editor.can().undo()}
        >
          <Undo2 size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Refer (Ctrl+Y)"
          onClick={() => editor.chain().focus().redo().run()}
          disabled={!editor.can().redo()}
        >
          <Redo2 size={16} />
        </ToolbarButton>

        <Separator />

        {/* Paragraph / Headings */}
        <ToolbarButton
          title="Paràgraf"
          active={editor.isActive("paragraph")}
          onClick={() => editor.chain().focus().setParagraph().run()}
        >
          <Type size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Títol 1"
          active={editor.isActive("heading", { level: 1 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        >
          <Heading1 size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Títol 2"
          active={editor.isActive("heading", { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          <Heading2 size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Títol 3"
          active={editor.isActive("heading", { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          <Heading3 size={16} />
        </ToolbarButton>

        <Separator />

        {/* Inline formatting */}
        <ToolbarButton
          title="Negreta (Ctrl+B)"
          active={editor.isActive("bold")}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <Bold size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Cursiva (Ctrl+I)"
          active={editor.isActive("italic")}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <Italic size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Subratllat (Ctrl+U)"
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <UnderlineIcon size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Ratllat"
          active={editor.isActive("strike")}
          onClick={() => editor.chain().focus().toggleStrike().run()}
        >
          <Strikethrough size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Ressaltat"
          active={editor.isActive("highlight")}
          onClick={() => editor.chain().focus().toggleHighlight().run()}
        >
          <Highlighter size={16} />
        </ToolbarButton>

        <Separator />

        {/* Text color */}
        <div
          className="relative flex items-center justify-center w-6 h-6 shrink-0 rounded hover:bg-gray-100 cursor-pointer"
          title="Color del text"
          onMouseDown={(e) => {
            e.preventDefault();
            colorInputRef.current?.click();
          }}
        >
          <Type size={16} className="text-gray-600" style={{ color: currentColor }} />
          <input
            ref={colorInputRef}
            type="color"
            className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
            value={currentColor}
            onChange={(e) =>
              editor.chain().focus().setColor(e.target.value).run()
            }
            tabIndex={-1}
          />
        </div>

        <Separator />

        {/* Text alignment */}
        <ToolbarButton
          title="Alinear a l'esquerra"
          active={editor.isActive({ textAlign: "left" })}
          onClick={() => editor.chain().focus().setTextAlign("left").run()}
        >
          <AlignLeft size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Centrar"
          active={editor.isActive({ textAlign: "center" })}
          onClick={() => editor.chain().focus().setTextAlign("center").run()}
        >
          <AlignCenter size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Alinear a la dreta"
          active={editor.isActive({ textAlign: "right" })}
          onClick={() => editor.chain().focus().setTextAlign("right").run()}
        >
          <AlignRight size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Justificar"
          active={editor.isActive({ textAlign: "justify" })}
          onClick={() => editor.chain().focus().setTextAlign("justify").run()}
        >
          <AlignJustify size={16} />
        </ToolbarButton>

        <Separator />

        {/* Lists */}
        <ToolbarButton
          title="Llista amb vinyetes"
          active={editor.isActive("bulletList")}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <List size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Llista numerada"
          active={editor.isActive("orderedList")}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <ListOrdered size={16} />
        </ToolbarButton>

        <Separator />

        {/* Indent / Outdent */}
        <ToolbarButton
          title="Augmentar sagnat (Tab)"
          onClick={() => editor.chain().focus().sinkListItem("listItem").run()}
          disabled={!editor.can().sinkListItem("listItem")}
        >
          <Indent size={16} />
        </ToolbarButton>
        <ToolbarButton
          title="Reduir sagnat (Shift+Tab)"
          onClick={() => editor.chain().focus().liftListItem("listItem").run()}
          disabled={!editor.can().liftListItem("listItem")}
        >
          <Outdent size={16} />
        </ToolbarButton>

        <Separator />

        {/* Horizontal rule */}
        <ToolbarButton
          title="Línia horitzontal"
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
        >
          <Minus size={16} />
        </ToolbarButton>

        {/* Code block */}
        <ToolbarButton
          title="Bloc de codi"
          active={editor.isActive("codeBlock")}
          onClick={() => editor.chain().focus().toggleCodeBlock().run()}
        >
          <Code size={16} />
        </ToolbarButton>

        {/* Spacer + Save button */}
        <div className="flex-1" />
        <button
          type="button"
          onClick={save}
          disabled={saving}
          title="Desar (Ctrl+S)"
          className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 bg-brand text-white rounded hover:bg-brand-hover transition-colors disabled:opacity-50 shrink-0"
        >
          <Save size={13} />
          {saving ? "Desant..." : saved ? "Desat" : "Desar"}
        </button>
      </div>

      {/* ── Editor area ── */}
      <EditorContent
        editor={editor}
        className="flex-1 overflow-auto px-32 py-24 outline-none text-[14px] text-gray-800 leading-relaxed prose prose-sm max-w-none focus:outline-none [&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[400px]"
      />
    </div>
  );
}
