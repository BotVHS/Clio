/** Analitzador XML mínim (pur) per a document.xml / content.xml, amb utilitats de navegació. */

export interface XEl {
  name: string;
  attrs: Record<string, string>;
  children: XNode[];
}
export type XNode = XEl | string;

function decodeXml(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e: string) => {
    switch (e.toLowerCase()) {
      case "amp": return "&";
      case "lt": return "<";
      case "gt": return ">";
      case "quot": return '"';
      case "apos": return "'";
    }
    const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    try { return String.fromCodePoint(code); } catch { return m; }
  });
}

export function escXml(s: string): string {
  return s
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    // Caràcters de control no permesos a XML 1.0
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "");
}

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[([\s\S]*?)(?:\]\]>|$)|<\?[\s\S]*?(?:\?>|$)|<!DOCTYPE[^>]*(?:>|$)|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTR = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function parseXml(xml: string): XEl {
  const root: XEl = { name: "#document", attrs: {}, children: [] };
  const stack: XEl[] = [root];
  let last = 0;
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(xml)) !== null) {
    if (m.index > last) {
      const t = xml.slice(last, m.index);
      stack[stack.length - 1].children.push(decodeXml(t));
    }
    last = TOKEN.lastIndex;
    if (m[1] !== undefined) {
      stack[stack.length - 1].children.push(m[1]);
    } else if (m[2]) {
      // Tancament: puja fins a l'element corresponent
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].name === m[2]) { stack.length = i; break; }
      }
    } else if (m[3]) {
      const attrs: Record<string, string> = {};
      if (m[4]) {
        ATTR.lastIndex = 0;
        let a: RegExpExecArray | null;
        while ((a = ATTR.exec(m[4])) !== null) attrs[a[1]] = decodeXml(a[2] ?? a[3] ?? "");
      }
      const el: XEl = { name: m[3], attrs, children: [] };
      stack[stack.length - 1].children.push(el);
      if (!m[5]) stack.push(el);
    }
  }
  const docEl = root.children.find((c): c is XEl => typeof c !== "string");
  return docEl ?? root;
}

export function kids(el: XEl | undefined | null, name?: string): XEl[] {
  if (!el) return [];
  const out: XEl[] = [];
  for (const c of el.children) if (typeof c !== "string" && (!name || c.name === name)) out.push(c);
  return out;
}

export function kid(el: XEl | undefined | null, name: string): XEl | undefined {
  if (!el) return undefined;
  for (const c of el.children) if (typeof c !== "string" && c.name === name) return c;
  return undefined;
}

/** Primer descendent amb aquest nom (cerca en profunditat). */
export function find(el: XEl | undefined | null, name: string): XEl | undefined {
  if (!el) return undefined;
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.name === name) return c;
    const r = find(c, name);
    if (r) return r;
  }
  return undefined;
}

export function findAll(el: XEl | undefined | null, name: string, out: XEl[] = []): XEl[] {
  if (!el) return out;
  for (const c of el.children) {
    if (typeof c === "string") continue;
    if (c.name === name) out.push(c);
    findAll(c, name, out);
  }
  return out;
}

export function attr(el: XEl | undefined | null, name: string): string | undefined {
  return el?.attrs[name];
}

export function textOf(el: XEl | undefined | null): string {
  if (!el) return "";
  let s = "";
  for (const c of el.children) s += typeof c === "string" ? c : textOf(c);
  return s;
}
