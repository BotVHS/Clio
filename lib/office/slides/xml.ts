/**
 * Analitzador XML mínim i ràpid per a OOXML/ODF (documents ben formats).
 * Conserva el contingut mixt (nodes de text en ordre) perquè ODF el necessita.
 * Isomòrfic, sense dependències.
 */

export interface XNode {
  /** Nom qualificat (p:sp, a:t…) o "#text" */
  name: string;
  attrs: Record<string, string>;
  children: XNode[];
  /** Només nodes #text */
  value?: string;
}

const ENTITY: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return m;
      try { return String.fromCodePoint(code); } catch { return m; }
    }
    return ENTITY[e] ?? m;
  });
}

export function escapeXml(s: string): string {
  return s
    // Caràcters de control no permesos en XML 1.0
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const ATTR_RE = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

/** Analitza un document XML i retorna l'element arrel (o un node buit si no n'hi ha). */
export function parseXml(xml: string): XNode {
  const root: XNode = { name: "#document", attrs: {}, children: [] };
  const stack: XNode[] = [root];
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      pushText(stack[stack.length - 1], xml.slice(i));
      break;
    }
    if (lt > i) pushText(stack[stack.length - 1], xml.slice(i, lt));
    const c = xml.charCodeAt(lt + 1);
    if (c === 33 /* ! */) {
      if (xml.startsWith("<!--", lt)) {
        const end = xml.indexOf("-->", lt + 4);
        i = end < 0 ? n : end + 3;
        continue;
      }
      if (xml.startsWith("<![CDATA[", lt)) {
        const end = xml.indexOf("]]>", lt + 9);
        const text = xml.slice(lt + 9, end < 0 ? n : end);
        stack[stack.length - 1].children.push({ name: "#text", attrs: {}, children: [], value: text });
        i = end < 0 ? n : end + 3;
        continue;
      }
      // DOCTYPE
      const end = xml.indexOf(">", lt);
      i = end < 0 ? n : end + 1;
      continue;
    }
    if (c === 63 /* ? */) {
      const end = xml.indexOf("?>", lt);
      i = end < 0 ? n : end + 2;
      continue;
    }
    // Final de l'etiqueta (cal saltar valors d'atribut que continguin ">")
    let j = lt + 1;
    let quote = 0;
    while (j < n) {
      const ch = xml.charCodeAt(j);
      if (quote) { if (ch === quote) quote = 0; }
      else if (ch === 34 || ch === 39) quote = ch;
      else if (ch === 62) break;
      j++;
    }
    const tag = xml.slice(lt + 1, j);
    i = j + 1;
    if (tag[0] === "/") {
      const name = tag.slice(1).trim();
      // Tanca fins a l'element corresponent (tolerant)
      for (let k = stack.length - 1; k > 0; k--) {
        if (stack[k].name === name) { stack.length = k; break; }
      }
      continue;
    }
    const selfClose = tag.endsWith("/");
    const body = selfClose ? tag.slice(0, -1) : tag;
    const sp = body.search(/[\s]/);
    const name = sp < 0 ? body : body.slice(0, sp);
    const attrs: Record<string, string> = {};
    if (sp >= 0) {
      ATTR_RE.lastIndex = 0;
      const rest = body.slice(sp);
      let m: RegExpExecArray | null;
      while ((m = ATTR_RE.exec(rest))) attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? "");
    }
    const node: XNode = { name, attrs, children: [] };
    stack[stack.length - 1].children.push(node);
    if (!selfClose) stack.push(node);
  }
  return root.children.find((ch) => ch.name !== "#text") ?? { name: "", attrs: {}, children: [] };
}

function pushText(parent: XNode, raw: string) {
  if (!raw) return;
  parent.children.push({ name: "#text", attrs: {}, children: [], value: decodeEntities(raw) });
}

// ─── Consultes ───────────────────────────────────────────────────────────────

/** Nom local (sense prefix d'espai de noms) */
export function local(name: string): string {
  const i = name.indexOf(":");
  return i < 0 ? name : name.slice(i + 1);
}

/** Primer fill amb aquest nom (qualificat, o local si comença per "*:") */
export function child(n: XNode | undefined | null, name: string): XNode | undefined {
  if (!n) return undefined;
  if (name.startsWith("*:")) {
    const ln = name.slice(2);
    return n.children.find((c) => c.name !== "#text" && local(c.name) === ln);
  }
  return n.children.find((c) => c.name === name);
}

export function children(n: XNode | undefined | null, name?: string): XNode[] {
  if (!n) return [];
  if (!name) return n.children.filter((c) => c.name !== "#text");
  if (name.startsWith("*:")) {
    const ln = name.slice(2);
    return n.children.filter((c) => c.name !== "#text" && local(c.name) === ln);
  }
  return n.children.filter((c) => c.name === name);
}

/** Camí de fills: path(n, "p:cSld", "p:spTree") */
export function path(n: XNode | undefined | null, ...names: string[]): XNode | undefined {
  let cur: XNode | undefined = n ?? undefined;
  for (const nm of names) {
    cur = child(cur, nm);
    if (!cur) return undefined;
  }
  return cur;
}

/** Primer descendent (cerca en profunditat) amb aquest nom */
export function find(n: XNode | undefined | null, name: string): XNode | undefined {
  if (!n) return undefined;
  for (const c of n.children) {
    if (c.name === "#text") continue;
    if (c.name === name) return c;
    const f = find(c, name);
    if (f) return f;
  }
  return undefined;
}

export function findAll(n: XNode | undefined | null, name: string, out: XNode[] = []): XNode[] {
  if (!n) return out;
  for (const c of n.children) {
    if (c.name === "#text") continue;
    if (c.name === name) out.push(c);
    findAll(c, name, out);
  }
  return out;
}

/** Text concatenat de tots els descendents */
export function textContent(n: XNode | undefined | null): string {
  if (!n) return "";
  if (n.name === "#text") return n.value ?? "";
  let s = "";
  for (const c of n.children) s += textContent(c);
  return s;
}

export function attrNum(n: XNode | undefined | null, name: string): number | undefined {
  const v = n?.attrs[name];
  if (v === undefined || v === "") return undefined;
  const x = Number(v);
  return Number.isFinite(x) ? x : undefined;
}

export function attrBool(n: XNode | undefined | null, name: string): boolean | undefined {
  const v = n?.attrs[name];
  if (v === undefined) return undefined;
  return v === "1" || v === "true" || v === "on";
}

/** Serialitza un node (per conservar XML original de gràfics/SmartArt) */
export function serializeXml(n: XNode): string {
  if (n.name === "#text") return escapeXml(n.value ?? "");
  const attrs = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${escapeXml(v)}"`).join("");
  if (!n.children.length) return `<${n.name}${attrs}/>`;
  return `<${n.name}${attrs}>${n.children.map(serializeXml).join("")}</${n.name}>`;
}
