/**
 * Programa electoral — renderitzador Markdown de la IR de documents.
 */

import { desplacaTitolsMd, escMd, mdLinia, type Cell, type CellV, type DocBloc, type DocModel } from "./ir";

function cell(c: CellV): string {
  if (typeof c === "string") return mdLinia(c) || " ";
  const t = mdLinia(c.text) || " ";
  if (c.tone && c.tone !== "neutral" && !c.bold) return `\`${c.text.replace(/`/g, "'").replace(/\r?\n+/g, " ")}\``;
  return c.bold ? `**${t}**` : t;
}

function valorKv(v: CellV): string {
  if (typeof v === "string") return mdLinia(v);
  return cellPill(v);
}

function cellPill(c: Cell): string {
  return c.tone && c.tone !== "neutral" ? `\`${c.text.replace(/`/g, "'")}\`` : mdLinia(c.text);
}

function taula(headers: string[], rows: CellV[][]): string {
  if (!rows.length) return "";
  const h = `| ${headers.map((x) => escMd(x)).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map(cell).join(" | ")} |`).join("\n");
  return `${h}\n${sep}\n${body}`;
}

function bloc(b: DocBloc, out: string[]): void {
  switch (b.t) {
    case "cover": {
      out.push(`**${escMd(b.partit)}**${b.kicker ? ` · ${escMd(b.kicker)}` : ""}`);
      out.push(`# ${escMd(b.titol)}`);
      if (b.subtitol) out.push(`### ${escMd(b.subtitol)}`);
      if (b.lema) out.push(`*${escMd(b.lema)}*`);
      if (b.banner) out.push(`> **${escMd(b.banner.text)}**`);
      if (b.meta.length) out.push(b.meta.map((m) => `- **${escMd(m.k)}:** ${mdLinia(m.v)}`).join("\n"));
      out.push(`*Generat per Clio el ${escMd(b.generat)}*`);
      out.push("---");
      return;
    }
    case "heading": {
      const kicker = b.kicker ? `${escMd(b.kicker)} · ` : "";
      const badge = b.badge ? ` ${cellPill(b.badge)}` : "";
      out.push(`${"#".repeat(b.level)} ${kicker}${escMd(b.text)}${badge}`);
      return;
    }
    case "paragraph": {
      const md = desplacaTitolsMd(b.md.trim(), b.shift ?? 0);
      if (!md) return;
      if (b.style === "quote" || b.style === "lead") out.push(md.split("\n").map((l) => `> ${l}`).join("\n"));
      else if (b.style === "muted" || b.style === "small") out.push(md.split(/\n{2,}/).map((p) => `*${p.trim()}*`).join("\n\n"));
      else out.push(md);
      return;
    }
    case "list": {
      if (!b.items.length) return;
      out.push(b.items.map((it, i) => `${b.ordered ? `${i + 1}.` : "-"} ${mdLinia(it)}`).join("\n"));
      return;
    }
    case "table": {
      const t = taula(b.headers, b.rows);
      if (t) out.push(t);
      return;
    }
    case "callout": {
      const titol = b.title ? `**${escMd(b.title)}**\n` : "";
      out.push(`${titol}${b.md.trim()}`.split("\n").map((l) => `> ${l}`).join("\n"));
      return;
    }
    case "kv": {
      if (!b.items.length) return;
      out.push(b.items.map((i) => `- **${escMd(i.k)}:** ${valorKv(i.v) || "—"}`).join("\n"));
      return;
    }
    case "stats": {
      if (!b.items.length) return;
      out.push(b.items.map((i) => `- **${escMd(i.value)}** ${escMd(i.label)}${i.hint ? ` _(${escMd(i.hint)})_` : ""}`).join("\n"));
      return;
    }
    case "card": {
      const badge = b.badge ? ` ${cellPill(b.badge)}` : "";
      out.push(`#### ${b.kicker ? `${escMd(b.kicker)} · ` : ""}${escMd(b.title)}${badge}`);
      for (const c of b.blocs) bloc(c, out);
      return;
    }
    case "pageBreak":
      out.push("---");
      return;
    case "toc": {
      if (!b.entries.length) return;
      out.push(`## ${escMd(b.titol)}`);
      out.push(b.entries.map((e) => `${e.level === 2 ? "  " : ""}- ${escMd(e.text)}`).join("\n"));
      return;
    }
  }
}

export function renderMarkdown(doc: DocModel): string {
  const out: string[] = [];
  if (doc.esborrany) out.push(`> ⚠️ **${escMd(doc.esborrany)}**`);
  for (const b of doc.blocs) bloc(b, out);
  out.push("---");
  out.push(`*Generat per Clio · ${escMd(doc.partit)} · ${escMd(doc.generat)}*${doc.peu ? `  \n*${escMd(doc.peu)}*` : ""}`);
  return out.filter((x) => x.trim().length).join("\n\n") + "\n";
}
