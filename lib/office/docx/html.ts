/**
 * Analitzador HTML lleuger i tolerant (pur, client + servidor), suficient per a
 * l'HTML que genera TipTap i els lectors DOCX/ODT. També serialitza i sanititza.
 */

export interface HEl {
  type: "el";
  tag: string;
  attrs: Record<string, string>;
  children: HNode[];
}
export interface HText {
  type: "text";
  text: string;
}
export type HNode = HEl | HText;

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "param"]);
const RAW = new Set(["script", "style", "textarea", "title", "xmp"]);
const BLOCKS_CLOSING_P = new Set([
  "p", "div", "ul", "ol", "table", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "pre", "hr", "section", "article",
  "header", "footer", "nav", "aside", "figure", "dl", "address", "fieldset", "form", "main",
]);

const ENT: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", copy: "©", reg: "®", trade: "™",
  hellip: "…", mdash: "—", ndash: "–", laquo: "«", raquo: "»", middot: "·", euro: "€", pound: "£", yen: "¥",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", deg: "°", plusmn: "±", times: "×", divide: "÷",
  iexcl: "¡", iquest: "¿", sect: "§", para: "¶", shy: "­", ordf: "ª", ordm: "º", frac12: "½", frac14: "¼",
  frac34: "¾", larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔", ne: "≠", le: "≤", ge: "≥", infin: "∞",
  zwj: "‍", zwnj: "‌", ensp: " ", emsp: " ", thinsp: " ", cent: "¢", micro: "µ",
  agrave: "à", aacute: "á", egrave: "è", eacute: "é", iacute: "í", igrave: "ì", ograve: "ò", oacute: "ó",
  uacute: "ú", ugrave: "ù", iuml: "ï", uuml: "ü", ccedil: "ç", ntilde: "ñ", Agrave: "À", Aacute: "Á",
  Egrave: "È", Eacute: "É", Iacute: "Í", Ograve: "Ò", Oacute: "Ó", Uacute: "Ú", Iuml: "Ï", Uuml: "Ü",
  Ccedil: "Ç", Ntilde: "Ñ",
};

export function decodeEntities(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);?/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m;
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    return ENT[e] ?? ENT[e.toLowerCase()] ?? m;
  });
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const TOKEN = /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|<![^>]*(?:>|$)|<\?[^>]*(?:>|$)|<\/\s*([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

function parseAttrs(src: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!src) return out;
  ATTR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR.exec(src)) !== null) {
    const k = m[1].toLowerCase();
    if (k in out) continue;
    out[k] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

/** Analitza un fragment HTML i en retorna l'arrel (`tag: "#root"`). */
export function parseHtml(html: string): HEl {
  const root: HEl = { type: "el", tag: "#root", attrs: {}, children: [] };
  const stack: HEl[] = [root];
  const cur = () => stack[stack.length - 1];
  const closeTo = (tag: string): boolean => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === tag) { stack.length = i; return true; }
    }
    return false;
  };
  const inScope = (tag: string, stopAt: string[]) => {
    for (let i = stack.length - 1; i > 0; i--) {
      if (stack[i].tag === tag) return true;
      if (stopAt.includes(stack[i].tag)) return false;
    }
    return false;
  };
  let last = 0;
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  const pushText = (t: string) => {
    if (!t) return;
    const c = cur();
    const prev = c.children[c.children.length - 1];
    const text = decodeEntities(t);
    if (prev && prev.type === "text") prev.text += text;
    else c.children.push({ type: "text", text });
  };
  while ((m = TOKEN.exec(html)) !== null) {
    pushText(html.slice(last, m.index));
    last = TOKEN.lastIndex;
    const tok = m[0];
    if (tok.startsWith("<!") || tok.startsWith("<?")) continue;
    if (m[1]) {
      const tag = m[1].toLowerCase();
      if (VOID.has(tag)) continue;
      closeTo(tag);
      continue;
    }
    const tag = m[2].toLowerCase();
    const attrs = parseAttrs(m[3]);
    // Tancaments implícits habituals
    if (BLOCKS_CLOSING_P.has(tag) && inScope("p", ["div", "li", "td", "th", "blockquote", "table"])) closeTo("p");
    if (tag === "li" && inScope("li", ["ul", "ol"])) closeTo("li");
    if ((tag === "td" || tag === "th") && (inScope("td", ["tr", "table"]) || inScope("th", ["tr", "table"]))) {
      if (!closeTo("td")) closeTo("th");
    }
    if (tag === "tr" && inScope("tr", ["table"])) closeTo("tr");
    if (tag === "option" && inScope("option", ["select"])) closeTo("option");
    const el: HEl = { type: "el", tag, attrs, children: [] };
    if (RAW.has(tag)) {
      const end = new RegExp(`</${tag}\\s*>`, "ig");
      end.lastIndex = last;
      const e = end.exec(html);
      const content = html.slice(last, e ? e.index : html.length);
      if (tag === "textarea" || tag === "title") el.children.push({ type: "text", text: decodeEntities(content) });
      cur().children.push(el);
      last = e ? end.lastIndex : html.length;
      TOKEN.lastIndex = last;
      continue;
    }
    cur().children.push(el);
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
  pushText(html.slice(last));
  return root;
}

export function serializeNodes(nodes: HNode[]): string {
  let out = "";
  for (const n of nodes) out += serializeNode(n);
  return out;
}

export function serializeNode(n: HNode): string {
  if (n.type === "text") return escapeHtml(n.text);
  if (n.tag === "#root") return serializeNodes(n.children);
  let a = "";
  for (const [k, v] of Object.entries(n.attrs)) a += v === "" && (k === "checked" || k === "disabled") ? ` ${k}` : ` ${k}="${escapeAttr(v)}"`;
  if (VOID.has(n.tag)) return `<${n.tag}${a}>`;
  return `<${n.tag}${a}>${serializeNodes(n.children)}</${n.tag}>`;
}

export function textContent(n: HNode): string {
  if (n.type === "text") return n.text;
  if (n.tag === "br") return "\n";
  return n.children.map(textContent).join("");
}

export function elChildren(n: HEl): HEl[] {
  return n.children.filter((c): c is HEl => c.type === "el");
}

// ─── Sanitització ────────────────────────────────────────────────────────────

const DROP = new Set(["script", "style", "iframe", "object", "embed", "form", "base", "meta", "link", "frame", "frameset", "applet", "noscript", "template", "svg", "math", "button", "select", "textarea", "title", "head"]);
const UNWRAP = new Set(["html", "body", "font", "center", "o:p", "xml"]);

function safeUrl(v: string, allowDataImage: boolean): boolean {
  const s = v.replace(/[\u0000- \u007f]+/g, "").toLowerCase();
  if (/^(javascript|vbscript|livescript|mocha):/.test(s)) return false;
  if (s.startsWith("data:")) return allowDataImage && /^data:image\/(png|jpe?g|gif|bmp|webp|svg\+xml);/.test(s) && !s.startsWith("data:image/svg+xml") ;
  return true;
}

function safeStyle(v: string): string {
  return v
    .replace(/expression\s*\(/gi, "")
    .replace(/url\s*\(\s*(['"]?)\s*(?!data:image\/(png|jpe?g|gif))[^)]*\)/gi, "")
    .replace(/behavior\s*:[^;]*/gi, "")
    .replace(/-moz-binding\s*:[^;]*/gi, "")
    .replace(/[<>]/g, "");
}

function sanitizeEl(el: HEl): HNode[] {
  const tag = el.tag;
  if (DROP.has(tag) || tag.includes(":") && tag !== "o:p") {
    return [];
  }
  const kids = el.children.flatMap((c) => (c.type === "text" ? [c] : sanitizeEl(c)));
  if (UNWRAP.has(tag)) return kids;
  if (tag === "input") {
    if ((el.attrs.type ?? "").toLowerCase() !== "checkbox") return [];
  }
  const attrs: Record<string, string> = {};
  for (const [k, v] of Object.entries(el.attrs)) {
    if (k.startsWith("on") || k === "srcdoc" || k === "formaction" || k === "xmlns" || k.includes(":")) continue;
    if (k === "href" || k === "src" || k === "xlink:href" || k === "action" || k === "poster" || k === "background") {
      if (!safeUrl(v, k === "src" && tag === "img")) continue;
    }
    if (k === "style") {
      const s = safeStyle(v);
      if (s.trim()) attrs.style = s;
      continue;
    }
    attrs[k] = v;
  }
  if (tag === "a" && attrs.href && !attrs.href.startsWith("#")) {
    attrs.target = "_blank";
    attrs.rel = "noopener noreferrer nofollow";
  }
  return [{ type: "el", tag, attrs, children: kids }];
}

/** Elimina scripts, gestors d'esdeveniments, URLs perilloses i etiquetes no desitjades. */
export function sanitizeHtml(html: string): string {
  if (!html) return "";
  const root = parseHtml(html);
  return serializeNodes(root.children.flatMap((c) => (c.type === "text" ? [c] : sanitizeEl(c))));
}
