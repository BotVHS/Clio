/**
 * Programa electoral — renderitzador DOCX (paquet `docx` v9) de la IR de documents.
 *
 * El markdown de l'usuari es recorre amb els tokens de markdown-it per conservar
 * negretes, cursives, enllaços, llistes (amb vinyetes i numerades), cites,
 * taules i blocs de codi.
 */

import { cometes } from "../constants";
import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableOfContents,
  TableRow,
  TextRun,
  WidthType,
  type IBorderOptions,
  type ParagraphChild,
} from "docx";
import MarkdownIt from "markdown-it";
import { plaDeMd, type Cell, type CellV, type CoverBloc, type DocBloc, type DocModel, type Tone } from "./ir";

type Token = ReturnType<MarkdownIt["parse"]>[number];
type BlockChild = Paragraph | Table | TableOfContents;

const md = new MarkdownIt({ html: false, linkify: true, typographer: false });

const BRAND = "0F4C81";
const INK = "0F172A";
const INK2 = "334155";
const MUTED = "64748B";
const LINE = "D5DCE6";
const FONT = "Calibri";
const NUM_REF = "clio-num";

const TONE_COLORS: Record<Tone, { fg: string; bg: string; border: string }> = {
  neutral: { fg: "475569", bg: "F1F5F9", border: "CBD5E1" },
  info: { fg: "075985", bg: "E0F2FE", border: "0284C7" },
  success: { fg: "166534", bg: "DCFCE7", border: "16A34A" },
  warn: { fg: "92400E", bg: "FEF3C7", border: "D97706" },
  danger: { fg: "991B1B", bg: "FEE2E2", border: "DC2626" },
  brand: { fg: BRAND, bg: "E8F0F8", border: BRAND },
};

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3, HeadingLevel.HEADING_4, HeadingLevel.HEADING_5, HeadingLevel.HEADING_6];

const borderLleuger: IBorderOptions = { style: BorderStyle.SINGLE, size: 4, color: LINE };
const senseVora: IBorderOptions = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

interface Ctx {
  /** Comptador d'instàncies de llistes numerades (cada llista reinicia a 1) */
  numInstance: number;
}

// ─── Inline ──────────────────────────────────────────────────────────────────

interface RunStyle {
  bold?: boolean;
  italics?: boolean;
  color?: string;
  size?: number;
  font?: string;
}

function inlineRuns(children: Token[] | null, base: RunStyle = {}): ParagraphChild[] {
  const out: ParagraphChild[] = [];
  let bold = 0;
  let italics = 0;
  let strike = 0;
  let link: { href: string; runs: TextRun[] } | null = null;
  const push = (r: TextRun) => {
    if (link) link.runs.push(r);
    else out.push(r);
  };
  for (const t of children ?? []) {
    switch (t.type) {
      case "text":
        if (t.content)
          push(
            new TextRun({
              text: t.content,
              bold: base.bold || bold > 0,
              italics: base.italics || italics > 0,
              strike: strike > 0,
              color: link ? BRAND : base.color,
              underline: link ? {} : undefined,
              size: base.size,
              font: base.font,
            })
          );
        break;
      case "code_inline":
        push(new TextRun({ text: t.content, font: "Consolas", size: base.size, color: base.color, shading: { type: ShadingType.CLEAR, fill: "F1F5F9", color: "auto" } }));
        break;
      case "strong_open": bold++; break;
      case "strong_close": bold = Math.max(0, bold - 1); break;
      case "em_open": italics++; break;
      case "em_close": italics = Math.max(0, italics - 1); break;
      case "s_open": strike++; break;
      case "s_close": strike = Math.max(0, strike - 1); break;
      case "softbreak":
        push(new TextRun({ text: " ", size: base.size }));
        break;
      case "hardbreak":
        push(new TextRun({ text: "", break: 1, size: base.size }));
        break;
      case "link_open": {
        const href = t.attrGet("href") ?? "";
        link = { href, runs: [] };
        break;
      }
      case "link_close": {
        if (link) {
          const l = link;
          link = null;
          if (/^(https?:|mailto:)/i.test(l.href) && l.runs.length) out.push(new ExternalHyperlink({ link: l.href, children: l.runs }));
          else out.push(...l.runs);
        }
        break;
      }
      case "image":
        push(new TextRun({ text: `[${t.content || "imatge"}]`, italics: true, color: MUTED, size: base.size }));
        break;
      default:
        if (t.content) push(new TextRun({ text: t.content, size: base.size, color: base.color }));
    }
  }
  if (link) out.push(...link.runs);
  return out;
}

function runsInline(src: string, base: RunStyle = {}): ParagraphChild[] {
  const tokens = md.parseInline(src ?? "", {});
  return inlineRuns(tokens[0]?.children ?? null, base);
}

function pillRun(c: Cell, size = 18): TextRun {
  const col = TONE_COLORS[c.tone ?? "neutral"];
  return new TextRun({ text: ` ${c.text} `, bold: true, size, color: col.fg, shading: { type: ShadingType.CLEAR, fill: col.bg, color: "auto" } });
}

function cellRuns(c: CellV, base: RunStyle = {}): ParagraphChild[] {
  if (typeof c === "string") return runsInline(c, base);
  if (c.tone) return [pillRun(c, base.size ?? 18)];
  return runsInline(c.text, { ...base, bold: c.bold || base.bold, color: c.muted ? MUTED : base.color });
}

// ─── Markdown de bloc ────────────────────────────────────────────────────────

function mdBlocs(src: string, ctx: Ctx, opts: { shift?: number; italics?: boolean; color?: string; size?: number } = {}): BlockChild[] {
  const tokens = md.parse(src ?? "", {});
  const out: BlockChild[] = [];
  const listStack: { ordered: boolean; instance: number }[] = [];
  let quote = 0;
  let headingLevel = 0;
  let i = 0;
  const base: RunStyle = { italics: opts.italics, color: opts.color, size: opts.size };

  while (i < tokens.length) {
    const t = tokens[i];
    switch (t.type) {
      case "heading_open":
        headingLevel = Math.min(6, Number(t.tag.slice(1)) + (opts.shift ?? 0));
        break;
      case "heading_close":
        headingLevel = 0;
        break;
      case "bullet_list_open":
        listStack.push({ ordered: false, instance: 0 });
        break;
      case "ordered_list_open":
        listStack.push({ ordered: true, instance: ++ctx.numInstance });
        break;
      case "bullet_list_close":
      case "ordered_list_close":
        listStack.pop();
        break;
      case "blockquote_open": quote++; break;
      case "blockquote_close": quote = Math.max(0, quote - 1); break;
      case "inline": {
        if (headingLevel) {
          out.push(new Paragraph({ heading: HEADINGS[headingLevel - 1], children: inlineRuns(t.children) }));
        } else if (listStack.length) {
          const top = listStack[listStack.length - 1];
          const level = Math.min(listStack.length - 1, 3);
          out.push(
            new Paragraph({
              children: inlineRuns(t.children, base),
              ...(top.ordered ? { numbering: { reference: NUM_REF, level, instance: top.instance } } : { bullet: { level } }),
              spacing: { after: 60 },
            })
          );
        } else {
          out.push(
            new Paragraph({
              children: inlineRuns(t.children, quote ? { ...base, italics: true, color: INK2 } : base),
              indent: quote ? { left: 400 } : undefined,
              border: quote ? { left: { style: BorderStyle.SINGLE, size: 12, color: LINE, space: 8 } } : undefined,
              spacing: { after: 120 },
            })
          );
        }
        break;
      }
      case "fence":
      case "code_block": {
        const lines = t.content.replace(/\n$/, "").split("\n");
        out.push(
          new Paragraph({
            shading: { type: ShadingType.CLEAR, fill: "F8FAFC", color: "auto" },
            children: lines.map((l, k) => new TextRun({ text: l, font: "Consolas", size: 18, break: k ? 1 : undefined })),
            spacing: { after: 120 },
          })
        );
        break;
      }
      case "hr":
        out.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: LINE, space: 4 } }, children: [] }));
        break;
      case "table_open": {
        // Recull files fins a table_close
        const rows: { header: boolean; cells: Token[][] }[] = [];
        let j = i + 1;
        let cur: { header: boolean; cells: Token[][] } | null = null;
        let inHead = false;
        for (; j < tokens.length && tokens[j].type !== "table_close"; j++) {
          const x = tokens[j];
          if (x.type === "thead_open") inHead = true;
          else if (x.type === "thead_close") inHead = false;
          else if (x.type === "tr_open") cur = { header: inHead, cells: [] };
          else if (x.type === "tr_close" && cur) { rows.push(cur); cur = null; }
          else if (x.type === "inline" && cur) cur.cells.push(x.children ?? []);
        }
        i = j;
        if (rows.length) {
          out.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: { top: borderLleuger, bottom: borderLleuger, left: borderLleuger, right: borderLleuger, insideHorizontal: borderLleuger, insideVertical: borderLleuger },
              rows: rows.map(
                (r) =>
                  new TableRow({
                    tableHeader: r.header,
                    children: r.cells.map(
                      (c) =>
                        new TableCell({
                          shading: r.header ? { type: ShadingType.CLEAR, fill: "E8F0F8", color: "auto" } : undefined,
                          margins: { top: 60, bottom: 60, left: 100, right: 100 },
                          children: [new Paragraph({ children: inlineRuns(c, r.header ? { bold: true, color: BRAND, size: 18 } : { size: 19 }) })],
                        })
                    ),
                  })
              ),
            })
          );
          out.push(new Paragraph({ children: [], spacing: { after: 60 } }));
        }
        break;
      }
      default:
        break;
    }
    i++;
  }
  return out;
}

// ─── Blocs de la IR ──────────────────────────────────────────────────────────

function taulaSimple(headers: string[], rows: CellV[][], widths?: number[]): Table {
  const amplada = (k: number) => (widths?.[k] ? { size: widths[k], type: WidthType.PERCENTAGE } : undefined);
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { top: borderLleuger, bottom: borderLleuger, left: senseVora, right: senseVora, insideHorizontal: borderLleuger, insideVertical: senseVora },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h, k) =>
            new TableCell({
              width: amplada(k),
              shading: { type: ShadingType.CLEAR, fill: "E8F0F8", color: "auto" },
              margins: { top: 70, bottom: 70, left: 100, right: 100 },
              children: [new Paragraph({ children: [new TextRun({ text: h.toUpperCase(), bold: true, color: BRAND, size: 16 })] })],
            })
        ),
      }),
      ...rows.map(
        (r) =>
          new TableRow({
            cantSplit: true,
            children: r.map(
              (c, k) =>
                new TableCell({
                  width: amplada(k),
                  margins: { top: 60, bottom: 60, left: 100, right: 100 },
                  children: [new Paragraph({ children: cellRuns(c, { size: 18 }) })],
                })
            ),
          })
      ),
    ],
  });
}

function caixa(children: BlockChild[], tone: Tone | null): Table {
  const col = tone ? TONE_COLORS[tone] : null;
  const vora: IBorderOptions = { style: BorderStyle.SINGLE, size: 4, color: LINE };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: vora,
      bottom: vora,
      right: vora,
      left: col ? { style: BorderStyle.SINGLE, size: 24, color: col.border } : vora,
      insideHorizontal: senseVora,
      insideVertical: senseVora,
    },
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            shading: col ? { type: ShadingType.CLEAR, fill: col.bg === "F1F5F9" ? "F8FAFC" : col.bg, color: "auto" } : undefined,
            margins: { top: 100, bottom: 100, left: 160, right: 160 },
            children: children.length ? (children as (Paragraph | Table)[]) : [new Paragraph({ children: [] })],
          }),
        ],
      }),
    ],
  });
}

function espai(after = 120): Paragraph {
  return new Paragraph({ children: [], spacing: { after } });
}

function cover(b: CoverBloc): BlockChild[] {
  const out: BlockChild[] = [];
  out.push(
    new Paragraph({
      border: { top: { style: BorderStyle.SINGLE, size: 48, color: BRAND, space: 12 } },
      children: [
        new TextRun({ text: b.partit.toUpperCase(), bold: true, color: BRAND, size: 26, characterSpacing: 40 }),
        ...(b.kicker ? [new TextRun({ text: `   ${b.kicker.toUpperCase()}`, color: MUTED, size: 18, bold: true })] : []),
      ],
      spacing: { after: 1800 },
    })
  );
  out.push(new Paragraph({ children: [new TextRun({ text: b.titol, bold: true, size: 60, color: INK })], spacing: { after: 240 } }));
  if (b.subtitol) out.push(new Paragraph({ children: [new TextRun({ text: b.subtitol, size: 32, color: INK2 })], spacing: { after: 200 } }));
  if (b.lema) out.push(new Paragraph({ children: [new TextRun({ text: `${cometes(b.lema)}`, italics: true, size: 30, color: BRAND })], spacing: { after: 200 } }));
  if (b.banner) {
    const col = TONE_COLORS[b.banner.tone];
    out.push(
      new Paragraph({
        spacing: { before: 300, after: 300 },
        border: { left: { style: BorderStyle.SINGLE, size: 24, color: col.border, space: 8 } },
        shading: { type: ShadingType.CLEAR, fill: col.bg, color: "auto" },
        children: [new TextRun({ text: b.banner.text.toUpperCase(), bold: true, color: col.fg, size: 20 })],
      })
    );
  }
  out.push(espai(1200));
  if (b.meta.length) {
    const files: TableRow[] = [];
    for (let k = 0; k < b.meta.length; k += 2) {
      const parell = b.meta.slice(k, k + 2);
      files.push(
        new TableRow({
          children: [0, 1].map(
            (n) =>
              new TableCell({
                width: { size: 50, type: WidthType.PERCENTAGE },
                margins: { top: 80, bottom: 80, left: 0, right: 200 },
                children: parell[n]
                  ? [
                      new Paragraph({ children: [new TextRun({ text: parell[n].k.toUpperCase(), size: 15, bold: true, color: MUTED })] }),
                      new Paragraph({ children: runsInline(parell[n].v, { size: 21, color: INK }) }),
                    ]
                  : [new Paragraph({ children: [] })],
              })
          ),
        })
      );
    }
    out.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { top: borderLleuger, bottom: senseVora, left: senseVora, right: senseVora, insideHorizontal: senseVora, insideVertical: senseVora },
        rows: files,
      })
    );
  }
  out.push(new Paragraph({ children: [new TextRun({ text: `Generat per Clio · ${b.generat}`, size: 16, color: MUTED })], spacing: { before: 300 } }));
  out.push(new Paragraph({ pageBreakBefore: true, children: [] }));
  return out;
}

function bloc(b: DocBloc, ctx: Ctx, doc: DocModel): BlockChild[] {
  switch (b.t) {
    case "cover":
      return cover(b);
    case "heading": {
      const children: ParagraphChild[] = [];
      if (b.kicker) children.push(new TextRun({ text: `${b.kicker}  `, color: b.color && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color.slice(1) : MUTED, size: 18, bold: true }));
      children.push(new TextRun({ text: b.text }));
      if (b.badge) children.push(new TextRun({ text: "  " }), pillRun(b.badge, 16));
      return [new Paragraph({ heading: HEADINGS[b.level - 1], pageBreakBefore: !!b.breakBefore, children, keepNext: true })];
    }
    case "paragraph": {
      if (!b.md.trim()) return [];
      const style =
        b.style === "lead" ? { italics: true, color: INK2, size: 24 } :
        b.style === "quote" ? { italics: true, color: INK2 } :
        b.style === "muted" || b.style === "small" ? { color: MUTED, size: 18 } : {};
      return mdBlocs(b.md, ctx, { shift: b.shift ?? 0, ...style });
    }
    case "list": {
      if (!b.items.length) return [];
      const instance = b.ordered ? ++ctx.numInstance : 0;
      return [
        ...b.items.map(
          (it) =>
            new Paragraph({
              children: runsInline(it),
              ...(b.ordered ? { numbering: { reference: NUM_REF, level: 0, instance } } : { bullet: { level: 0 } }),
              spacing: { after: 60 },
            })
        ),
        espai(60),
      ];
    }
    case "table":
      if (!b.rows.length) return [];
      return [taulaSimple(b.headers, b.rows, b.widths), espai()];
    case "callout": {
      const col = TONE_COLORS[b.tone];
      const children: BlockChild[] = [];
      if (b.title) children.push(new Paragraph({ children: [new TextRun({ text: b.title, bold: true, color: col.fg })], spacing: { after: 60 } }));
      children.push(...mdBlocs(b.md, ctx, { size: 20 }));
      return [caixa(children, b.tone), espai()];
    }
    case "kv": {
      if (!b.items.length) return [];
      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: senseVora, bottom: senseVora, left: senseVora, right: senseVora, insideHorizontal: { style: BorderStyle.DOTTED, size: 4, color: LINE }, insideVertical: senseVora },
          rows: b.items.map(
            (it) =>
              new TableRow({
                cantSplit: true,
                children: [
                  new TableCell({
                    width: { size: 32, type: WidthType.PERCENTAGE },
                    margins: { top: 50, bottom: 50, left: 0, right: 100 },
                    children: [new Paragraph({ children: [new TextRun({ text: it.k, bold: true, color: MUTED, size: 17 })] })],
                  }),
                  new TableCell({
                    width: { size: 68, type: WidthType.PERCENTAGE },
                    margins: { top: 50, bottom: 50, left: 100, right: 0 },
                    children: [new Paragraph({ children: cellRuns(it.v, { size: 19 }) })],
                  }),
                ],
              })
          ),
        }),
        espai(),
      ];
    }
    case "stats": {
      if (!b.items.length) return [];
      const files: TableRow[] = [];
      for (let k = 0; k < b.items.length; k += 4) {
        const grup = b.items.slice(k, k + 4);
        files.push(
          new TableRow({
            cantSplit: true,
            children: grup.map(
              (s) =>
                new TableCell({
                  width: { size: 25, type: WidthType.PERCENTAGE },
                  shading: { type: ShadingType.CLEAR, fill: "F8FAFC", color: "auto" },
                  margins: { top: 100, bottom: 100, left: 120, right: 120 },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: s.value, bold: true, size: 32, color: BRAND })] }),
                    new Paragraph({ children: [new TextRun({ text: s.label, size: 17, color: INK2 })] }),
                    ...(s.hint ? [new Paragraph({ children: [new TextRun({ text: s.hint, size: 15, color: MUTED })] })] : []),
                  ],
                })
            ),
          })
        );
      }
      return [
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: { top: borderLleuger, bottom: borderLleuger, left: borderLleuger, right: borderLleuger, insideHorizontal: borderLleuger, insideVertical: borderLleuger },
          rows: files,
        }),
        espai(),
      ];
    }
    case "card": {
      const titol: ParagraphChild[] = [];
      if (b.kicker) titol.push(new TextRun({ text: `${b.kicker}  `, bold: true, color: BRAND, size: 20 }));
      titol.push(new TextRun({ text: b.title, bold: true, size: 22, color: INK }));
      if (b.badge) titol.push(new TextRun({ text: "  " }), pillRun(b.badge, 16));
      const inner: BlockChild[] = [new Paragraph({ children: titol, spacing: { after: 80 } })];
      for (const x of b.blocs) inner.push(...bloc(x, ctx, doc));
      return [caixa(inner, null), espai()];
    }
    case "pageBreak":
      return [new Paragraph({ pageBreakBefore: true, children: [] })];
    case "toc": {
      if (!b.entries.length) return [];
      if (doc.ambToc) {
        return [
          new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(b.titol)] }),
          new TableOfContents(b.titol, { hyperlink: true, headingStyleRange: "1-2" }),
          new Paragraph({ children: [new TextRun({ text: "Si l'índex apareix buit, actualitza'l des de Word (clic dret → Actualitza el camp).", italics: true, color: MUTED, size: 16 })] }),
        ];
      }
      return [
        new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(b.titol)] }),
        ...b.entries.map(
          (e) =>
            new Paragraph({
              indent: { left: e.level === 2 ? 400 : 0 },
              children: [new TextRun({ text: plaDeMd(e.text), bold: e.level === 1, color: e.level === 1 ? BRAND : INK })],
              spacing: { after: 40 },
            })
        ),
        espai(),
      ];
    }
  }
}

export async function renderDocx(doc: DocModel): Promise<Buffer> {
  const ctx: Ctx = { numInstance: 0 };
  const children: BlockChild[] = [];
  if (doc.esborrany && !doc.blocs.some((b) => b.t === "cover")) {
    children.push(caixa([new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: doc.esborrany.toUpperCase(), bold: true, color: "991B1B", size: 18 })] })], "danger"), espai());
  }
  for (const b of doc.blocs) children.push(...bloc(b, ctx, doc));
  if (doc.peu) {
    children.push(
      new Paragraph({
        spacing: { before: 400 },
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 6 } },
        children: [new TextRun({ text: doc.peu, bold: true, color: INK2, size: 18 })],
      })
    );
  }

  const teCoberta = doc.blocs[0]?.t === "cover";
  const capcalera = new Header({
    children: [
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        children: [
          ...(doc.esborrany ? [new TextRun({ text: "ESBORRANY · ", bold: true, color: "DC2626", size: 16 })] : []),
          ...(doc.intern ? [new TextRun({ text: "DOCUMENT INTERN · ", bold: true, color: "B45309", size: 16 })] : []),
          new TextRun({ text: doc.titol, color: MUTED, size: 16 }),
        ],
      }),
    ],
  });
  const peu = new Footer({
    children: [
      new Paragraph({
        border: { top: { style: BorderStyle.SINGLE, size: 4, color: LINE, space: 4 } },
        tabStops: [{ type: "right", position: 9000 }],
        children: [
          new TextRun({ text: `Generat per Clio · ${doc.partit}`, color: MUTED, size: 16 }),
          new TextRun({ children: ["\tPàgina ", PageNumber.CURRENT, " de ", PageNumber.TOTAL_PAGES], color: MUTED, size: 16 }),
        ],
      }),
    ],
  });
  const buit = new Paragraph({ children: [] });

  const document = new Document({
    creator: "Clio",
    title: doc.titol,
    description: `Generat per Clio · ${doc.partit}`,
    features: doc.ambToc ? { updateFields: true } : undefined,
    styles: {
      default: {
        document: { run: { font: FONT, size: 21, color: INK }, paragraph: { spacing: { line: 288 } } },
        heading1: { run: { font: FONT, size: 36, bold: true, color: BRAND }, paragraph: { spacing: { before: 360, after: 160 } } },
        heading2: { run: { font: FONT, size: 30, bold: true, color: INK }, paragraph: { spacing: { before: 320, after: 140 }, border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: BRAND, space: 4 } } } },
        heading3: { run: { font: FONT, size: 25, bold: true, color: BRAND }, paragraph: { spacing: { before: 240, after: 100 } } },
        heading4: { run: { font: FONT, size: 22, bold: true, color: INK }, paragraph: { spacing: { before: 200, after: 80 } } },
        heading5: { run: { font: FONT, size: 21, bold: true, color: INK2 } },
        heading6: { run: { font: FONT, size: 21, italics: true, color: INK2 } },
        hyperlink: { run: { color: BRAND, underline: {} } },
      },
    },
    numbering: {
      config: [
        {
          reference: NUM_REF,
          levels: [0, 1, 2, 3].map((level) => ({
            level,
            format: level % 2 ? LevelFormat.LOWER_LETTER : LevelFormat.DECIMAL,
            text: `%${level + 1}.`,
            alignment: AlignmentType.START,
            style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [
      {
        properties: {
          titlePage: teCoberta,
          page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134, header: 567, footer: 567 } },
        },
        headers: { default: capcalera, ...(teCoberta ? { first: new Header({ children: [buit] }) } : {}) },
        footers: { default: peu, ...(teCoberta ? { first: new Footer({ children: [new Paragraph({ children: [] })] }) } : {}) },
        children,
      },
    ],
  });
  return Packer.toBuffer(document);
}
