import { describe, it, expect } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextStyleKit } from "@tiptap/extension-text-style";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TableRow } from "@tiptap/extension-table";
import { TaskList, TaskItem } from "@tiptap/extension-list";
import {
  ParagraphFormat, PageBreak, TabNode, PageNumber, PageCount, Footnote, TableOfContents, WordTable, WordTableCell,
  WordTableHeader, WordImage, WordKeymap, SearchReplace, FormattingMarks, Pagination,
} from "@/components/office/word/extensions";
import { htmlToMarkdown, htmlToPlainText } from "@/components/office/word/export";
import { buildPrintHtml } from "@/lib/office/docx/preview";

describe("esquema de l'editor", () => {
  it("les extensions formen un esquema vàlid amb tots els nodes i atributs", () => {
    const schema = getSchema([
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4, 5, 6] } }), TextStyleKit, Highlight.configure({ multicolor: true }),
      TextAlign.configure({ types: ["heading", "paragraph"] }), Subscript, Superscript,
      WordTable.configure({ resizable: true }), TableRow, WordTableHeader, WordTableCell, WordImage, TaskList, TaskItem.configure({ nested: true }),
      ParagraphFormat, PageBreak, TabNode, PageNumber, PageCount, Footnote, TableOfContents, WordKeymap, SearchReplace, FormattingMarks, Pagination,
    ]);
    for (const n of ["pageBreak", "tab", "pageNumber", "pageCount", "footnote", "tableOfContents", "image", "table", "taskList"]) expect(schema.nodes[n]).toBeTruthy();
    expect(Object.keys(schema.nodes.paragraph.spec.attrs ?? {})).toEqual(expect.arrayContaining(["indentLeft", "spaceAfter", "lineHeight", "styleName", "textAlign"]));
    expect(Object.keys(schema.nodes.heading.spec.attrs ?? {})).toContain("id");
    expect(Object.keys(schema.nodes.tableCell.spec.attrs ?? {})).toEqual(expect.arrayContaining(["backgroundColor", "verticalAlign", "colwidth"]));
    expect(Object.keys(schema.nodes.image.spec.attrs ?? {})).toEqual(expect.arrayContaining(["align", "width", "height"]));
    expect(schema.nodes.image.isInline).toBe(true);
  });

  it("exporta a Markdown, text pla i HTML d'impressió", () => {
    const html = `<h1>Títol</h1><p>Hola <strong>món</strong> <a href="https://x.cat">enllaç</a></p><ul><li><p>u</p></li></ul><ol><li><p>a</p></li></ol><table><tbody><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></tbody></table>`;
    const md = htmlToMarkdown(html);
    expect(md).toContain("# Títol");
    expect(md).toContain("Hola **món** [enllaç](https://x.cat)");
    expect(md).toContain("- u");
    expect(md).toContain("1. a");
    expect(md).toContain("| A | B |");
    expect(htmlToPlainText(html)).toContain("Hola món enllaç");
    const pr = buildPrintHtml({ html, footerHtml: '<p style="text-align: center">Pàgina <span data-type="page-number"></span></p>', watermark: "ESBORRANY" }, "Doc");
    expect(pr).toContain("@page{size:210mm 297mm");
    expect(pr).toContain("counter(page)");
    expect(pr).toContain("ESBORRANY");
  });
});
