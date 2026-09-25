"use client";

/**
 * Renderitzador Markdown mínim i SEGUR (genera elements React, mai HTML cru).
 * Suporta: títols, paràgrafs, negreta/cursiva/ratllat, codi inline i blocs ```,
 * enllaços (només http/https/mailto), llistes (també de tasques), cites,
 * separadors i taules GFM. Pensat per a previsualitzar README, notes, actes…
 */

import { Fragment, useMemo, type ReactNode } from "react";

type Block =
  | { k: "h"; level: number; text: string }
  | { k: "p"; text: string }
  | { k: "code"; lang: string; text: string }
  | { k: "quote"; blocks: Block[] }
  | { k: "list"; ordered: boolean; start: number; items: { text: string; checked: boolean | null; indent: number }[] }
  | { k: "hr" }
  | { k: "table"; header: string[]; align: ("left" | "center" | "right" | null)[]; rows: string[][] };

function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (s[i] === "|") { cells.push(cur.trim()); cur = ""; continue; }
    cur += s[i];
  }
  cells.push(cur.trim());
  return cells;
}

const LIST_RE = /^(\s*)([-*+]|(\d{1,9})[.)])\s+(.*)$/;

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    const fence = /^\s*(```|~~~)\s*([\w+-]*)/.exec(line);
    if (fence) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) { buf.push(lines[i]); i++; }
      i++;
      blocks.push({ k: "code", lang: fence[2] ?? "", text: buf.join("\n") });
      continue;
    }

    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) { blocks.push({ k: "h", level: h[1].length, text: h[2] }); i++; continue; }

    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) { blocks.push({ k: "hr" }); i++; continue; }

    if (/^\s{0,3}>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) { buf.push(lines[i].replace(/^\s{0,3}>\s?/, "")); i++; }
      blocks.push({ k: "quote", blocks: parseMarkdown(buf.join("\n")) });
      continue;
    }

    // Taula GFM: fila de capçalera + fila separadora
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const header = splitRow(line);
      const align = splitRow(lines[i + 1]).map((c) =>
        c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : c.startsWith(":") ? "left" : null
      );
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes("|")) { rows.push(splitRow(lines[i])); i++; }
      blocks.push({ k: "table", header, align, rows });
      continue;
    }

    const lm = LIST_RE.exec(line);
    if (lm) {
      const ordered = !!lm[3];
      const items: { text: string; checked: boolean | null; indent: number }[] = [];
      while (i < lines.length) {
        const m = LIST_RE.exec(lines[i]);
        if (m && !!m[3] === ordered) {
          let text = m[4];
          let checked: boolean | null = null;
          const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
          if (task) { checked = task[1] !== " "; text = task[2]; }
          items.push({ text, checked, indent: Math.min(Math.floor(m[1].replace(/\t/g, "  ").length / 2), 4) });
          i++;
        } else if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && items.length && !LIST_RE.test(lines[i])) {
          items[items.length - 1].text += " " + lines[i].trim();
          i++;
        } else break;
      }
      blocks.push({ k: "list", ordered, start: ordered ? parseInt(lm[3], 10) : 1, items });
      continue;
    }

    // Paràgraf (fins a línia buida o inici d'un altre bloc)
    const buf: string[] = [line];
    i++;
    while (
      i < lines.length && lines[i].trim() &&
      !/^\s{0,3}(#{1,6}\s|>|```|~~~)/.test(lines[i]) && !LIST_RE.test(lines[i]) &&
      !/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(lines[i])
    ) { buf.push(lines[i]); i++; }
    blocks.push({ k: "p", text: buf.join("\n") });
  }
  return blocks;
}

function safeHref(url: string): string | null {
  const u = url.trim();
  if (/^(https?:|mailto:)/i.test(u)) return u;
  if (/^#[\w-]*$/.test(u)) return u;
  return null;
}

const INLINE_RE = /(`+)([\s\S]*?[^`])\1(?!`)|!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|~~([\s\S]+?)~~|\*([^*\s][\s\S]*?)\*|(?:^|(?<=[\s(]))_([^_\s][\s\S]*?)_(?=[\s.,;:!?)]|$)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])|( {2,}\n|\\\n)/;

export function renderInline(text: string, keyPrefix = "i"): ReactNode[] {
  const out: ReactNode[] = [];
  let rest = text;
  let n = 0;
  while (rest) {
    const m = INLINE_RE.exec(rest);
    if (!m) { out.push(rest); break; }
    if (m.index > 0) out.push(rest.slice(0, m.index));
    const key = `${keyPrefix}-${n++}`;
    if (m[1]) out.push(<code key={key} className="px-4 py-1 rounded bg-gray-100 text-[0.9em] font-mono text-pink-700">{m[2]}</code>);
    else if (m[4] !== undefined) {
      const href = safeHref(m[4]);
      out.push(href
        ? <a key={key} href={href} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline">[imatge: {m[3] || href}]</a>
        : <span key={key}>[imatge: {m[3]}]</span>);
    } else if (m[5] !== undefined) {
      const href = safeHref(m[6]);
      out.push(href
        ? <a key={key} href={href} target={href.startsWith("#") ? undefined : "_blank"} rel="noopener noreferrer nofollow" className="text-blue-600 underline">{renderInline(m[5], key)}</a>
        : <span key={key}>{renderInline(m[5], key)}</span>);
    } else if (m[7] !== undefined || m[8] !== undefined) out.push(<strong key={key}>{renderInline(m[7] ?? m[8], key)}</strong>);
    else if (m[9] !== undefined) out.push(<s key={key}>{renderInline(m[9], key)}</s>);
    else if (m[10] !== undefined || m[11] !== undefined) out.push(<em key={key}>{renderInline(m[10] ?? m[11], key)}</em>);
    else if (m[12] !== undefined) out.push(<a key={key} href={m[12]} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-600 underline break-all">{m[12]}</a>);
    else if (m[13] !== undefined) out.push(<br key={key} />);
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

const H_CLASS = [
  "",
  "text-[26px] font-bold mt-24 mb-12 pb-6 border-b border-gray-200",
  "text-[21px] font-bold mt-20 mb-10 pb-4 border-b border-gray-100",
  "text-[18px] font-semibold mt-18 mb-8",
  "text-[16px] font-semibold mt-16 mb-6",
  "text-[14px] font-semibold mt-14 mb-6",
  "text-[13px] font-semibold mt-12 mb-4 text-gray-600",
];

function renderBlocks(blocks: Block[], prefix = "b"): ReactNode {
  return blocks.map((b, idx) => {
    const key = `${prefix}-${idx}`;
    switch (b.k) {
      case "h": {
        const Tag = `h${b.level}` as "h1";
        return <Tag key={key} className={H_CLASS[b.level]}>{renderInline(b.text, key)}</Tag>;
      }
      case "p":
        return <p key={key} className="my-10 leading-[1.7]">{renderInline(b.text.replace(/\n(?! )/g, " ").replace(/ {2,}\n/g, "  \n"), key)}</p>;
      case "code":
        return (
          <pre key={key} className="my-12 p-14 rounded-lg bg-[#1e1e2e] text-[#e5e7eb] text-[12.5px] font-mono overflow-x-auto leading-relaxed">
            <code>{b.text}</code>
          </pre>
        );
      case "quote":
        return <blockquote key={key} className="my-12 pl-14 border-l-4 border-gray-300 text-gray-600">{renderBlocks(b.blocks, key)}</blockquote>;
      case "hr":
        return <hr key={key} className="my-20 border-gray-200" />;
      case "list": {
        const ListTag = b.ordered ? "ol" : "ul";
        return (
          <ListTag key={key} start={b.ordered ? b.start : undefined} className={`my-10 pl-24 ${b.ordered ? "list-decimal" : "list-disc"} space-y-4`}>
            {b.items.map((it, j) => (
              <li
                key={j}
                style={it.indent ? { marginLeft: it.indent * 20 } : undefined}
                className={it.checked !== null ? "list-none -ml-20 flex items-start gap-8" : undefined}
              >
                {it.checked !== null && <input type="checkbox" checked={it.checked} readOnly disabled className="mt-4" />}
                <span>{renderInline(it.text, `${key}-${j}`)}</span>
              </li>
            ))}
          </ListTag>
        );
      }
      case "table":
        return (
          <div key={key} className="my-12 overflow-x-auto">
            <table className="border-collapse text-[13px]">
              <thead>
                <tr>
                  {b.header.map((c, j) => (
                    <th key={j} style={{ textAlign: b.align[j] ?? "left" }} className="border border-gray-300 bg-gray-50 px-10 py-6 font-semibold">
                      {renderInline(c, `${key}-h${j}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri} className="even:bg-gray-50/60">
                    {b.header.map((_, j) => (
                      <td key={j} style={{ textAlign: b.align[j] ?? "left" }} className="border border-gray-200 px-10 py-6 align-top">
                        {renderInline(r[j] ?? "", `${key}-${ri}-${j}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return <Fragment key={key} />;
    }
  });
}

export function MarkdownPreview({ content }: { content: string }) {
  const blocks = useMemo(() => parseMarkdown(content), [content]);
  return (
    <div className="h-full overflow-auto bg-white">
      <article className="max-w-[820px] mx-auto px-16 sm:px-40 py-24 sm:py-32 text-[14.5px] text-gray-800 break-words">
        {renderBlocks(blocks)}
      </article>
    </div>
  );
}
