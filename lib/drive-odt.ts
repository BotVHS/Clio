/**
 * Conversió ODT (OpenDocument Text) → HTML, sense dependències (regex sobre content.xml / styles.xml).
 * Extret de app/api/drive/preview/[id]/route.ts per poder-lo reutilitzar (preview de versions, share…).
 */

// ─── ODT style types ─────────────────────────────────────────────────────────
interface OdtStyle {
  family?: "text" | "paragraph" | string;
  parentName?: string;
  // Text properties
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  fontSize?: string;
  fontName?: string;
  color?: string;
  // Paragraph properties
  marginLeft?: number;   // em units
  marginRight?: number;
  textIndent?: number;
  textAlign?: string;
  lineHeight?: string;
  spaceBefore?: number;
  spaceAfter?: number;
}

function cmToEm(cm: string): number {
  const val = parseFloat(cm);
  if (isNaN(val)) return 0;
  if (cm.includes("cm")) return val * 0.4;
  if (cm.includes("in")) return val * 1.0;
  if (cm.includes("mm")) return val * 0.04;
  if (cm.includes("pt")) return val / 12;
  return 0;
}

function parseOdtStyles(xmlSection: string): Record<string, OdtStyle> {
  const map: Record<string, OdtStyle> = {};
  const styleRe = /<style:style([^>]+)>([\s\S]*?)<\/style:style>/g;
  let m: RegExpExecArray | null;
  while ((m = styleRe.exec(xmlSection)) !== null) {
    const attrs = m[1];
    const body  = m[2];
    const nameMatch  = /style:name="([^"]+)"/.exec(attrs);
    const familyMatch = /style:family="([^"]+)"/.exec(attrs);
    const parentMatch = /style:parent-style-name="([^"]+)"/.exec(attrs);
    if (!nameMatch) continue;
    const name = nameMatch[1];

    const entry: OdtStyle = {
      family: familyMatch?.[1],
      parentName: parentMatch?.[1],
    };

    // ── Text properties ──────────────────────────────────────
    const textPropMatch = /<style:text-properties([\s\S]*?)\/?>/i.exec(body);
    if (textPropMatch) {
      const tp = textPropMatch[1];
      entry.bold = /fo:font-weight="bold"/i.test(tp) || /fo:font-weight="700"/i.test(tp);
      entry.italic = /fo:font-style="italic"/i.test(tp);
      entry.underline = /fo:text-underline-style="solid"/i.test(tp) ||
                        /fo:text-underline-type="single"/i.test(tp) ||
                        /fo:text-underline/i.test(tp);
      entry.strikethrough = /fo:text-line-through-style="solid"/i.test(tp);
      const fszM = /fo:font-size="([^"]+)"/.exec(tp);
      if (fszM) entry.fontSize = fszM[1];
      const fnM = /fo:font-family="([^"]+)"/.exec(tp) || /style:font-name="([^"]+)"/.exec(tp);
      if (fnM) entry.fontName = fnM[1];
      const colorM = /fo:color="([^"]+)"/.exec(tp);
      if (colorM) entry.color = colorM[1];
    }

    // ── Paragraph properties ─────────────────────────────────
    const paraPropMatch = /<style:paragraph-properties([\s\S]*?)\/?>/i.exec(body);
    if (paraPropMatch) {
      const pp = paraPropMatch[1];
      const mlM  = /fo:margin-left="([^"]+)"/.exec(pp);
      const mrM  = /fo:margin-right="([^"]+)"/.exec(pp);
      const tiM  = /fo:text-indent="([^"]+)"/.exec(pp);
      const taM  = /fo:text-align="([^"]+)"/.exec(pp);
      const lhM  = /fo:line-height="([^"]+)"/.exec(pp);
      const sbM  = /fo:space-before="([^"]+)"/.exec(pp) || /fo:margin-top="([^"]+)"/.exec(pp);
      const saM  = /fo:space-after="([^"]+)"/.exec(pp) || /fo:margin-bottom="([^"]+)"/.exec(pp);
      if (mlM) entry.marginLeft  = cmToEm(mlM[1]);
      if (mrM) entry.marginRight = cmToEm(mrM[1]);
      if (tiM) entry.textIndent  = cmToEm(tiM[1]);
      if (taM) entry.textAlign   = taM[1];
      if (lhM) entry.lineHeight  = lhM[1];
      if (sbM) entry.spaceBefore = cmToEm(sbM[1]);
      if (saM) entry.spaceAfter  = cmToEm(saM[1]);
    }

    map[name] = entry;
  }
  return map;
}

function resolveStyle(
  name: string,
  map: Record<string, OdtStyle>,
  depth = 0
): OdtStyle {
  if (depth > 8) return {};
  const style = map[name];
  if (!style) return {};
  if (!style.parentName) return style;
  const parent = resolveStyle(style.parentName, map, depth + 1);
  // Child overrides parent
  return {
    family:       style.family      ?? parent.family,
    bold:         style.bold        !== undefined ? style.bold        : parent.bold,
    italic:       style.italic      !== undefined ? style.italic      : parent.italic,
    underline:    style.underline   !== undefined ? style.underline   : parent.underline,
    strikethrough:style.strikethrough !== undefined ? style.strikethrough : parent.strikethrough,
    fontSize:     style.fontSize    ?? parent.fontSize,
    fontName:     style.fontName    ?? parent.fontName,
    color:        style.color       ?? parent.color,
    marginLeft:   style.marginLeft  !== undefined ? style.marginLeft  : parent.marginLeft,
    marginRight:  style.marginRight !== undefined ? style.marginRight : parent.marginRight,
    textIndent:   style.textIndent  !== undefined ? style.textIndent  : parent.textIndent,
    textAlign:    style.textAlign   ?? parent.textAlign,
    lineHeight:   style.lineHeight  ?? parent.lineHeight,
    spaceBefore:  style.spaceBefore !== undefined ? style.spaceBefore : parent.spaceBefore,
    spaceAfter:   style.spaceAfter  !== undefined ? style.spaceAfter  : parent.spaceAfter,
  };
}

function buildParaStyle(s: OdtStyle): string {
  const parts: string[] = [];
  if (s.marginLeft  && s.marginLeft > 0.05)  parts.push(`margin-left:${s.marginLeft.toFixed(2)}em`);
  if (s.marginRight && s.marginRight > 0.05) parts.push(`margin-right:${s.marginRight.toFixed(2)}em`);
  if (s.textIndent  !== undefined && Math.abs(s.textIndent) > 0.05) parts.push(`text-indent:${s.textIndent.toFixed(2)}em`);
  if (s.textAlign && s.textAlign !== "start") parts.push(`text-align:${s.textAlign === "justify" ? "justify" : s.textAlign}`);
  if (s.lineHeight) parts.push(`line-height:${s.lineHeight}`);
  return parts.length ? ` style="${parts.join(";")}"` : "";
}


export function odtXmlToHtml(contentXml: string, stylesXml = ""): string {
  // Build comprehensive style map from both content automatic-styles AND styles.xml
  const combinedStylesXml = stylesXml + "\n" + contentXml;
  const styleMap: Record<string, OdtStyle> = {};

  // Parse from styles.xml first (lower priority), then content.xml overrides
  for (const section of ["<office:styles", "<office:automatic-styles"]) {
    const sectionRe = new RegExp(`${section}[^>]*>([\\s\\S]*?)<\\/office:${section.includes("automatic") ? "automatic-styles" : "styles"}>`, "g");
    let match: RegExpExecArray | null;
    while ((match = sectionRe.exec(combinedStylesXml)) !== null) {
      const parsed = parseOdtStyles(match[1]);
      Object.assign(styleMap, parsed);
    }
  }

  // Extract body
  const bodyMatch = contentXml.match(/<office:body>([\s\S]*?)<\/office:body>/);
  if (!bodyMatch) return "<p>No s&#39;ha pogut llegir el document.</p>";

  let html = bodyMatch[1];

  // ── Process spans (text formatting) — de dins cap a fora ─────────────────
  // Només spans "fulla" (sense cap <text:span> niat a dins): evita el lookahead
  // O(n²) anterior, que bloquejava el servidor amb documents grans.
  const leafSpan = /<text:span(\s[^>]*)?>((?:[^<]|<(?!\/?text:span[\s>]))*?)<\/text:span>/g;
  for (let pass = 0; pass < 10; pass++) {
    const before = html;
    html = html.replace(leafSpan, (_full, attrs: string | undefined, content: string) => {
      const snM = /text:style-name="([^"]+)"/.exec(attrs ?? "");
      if (!snM) return content;
      const s = resolveStyle(snM[1], styleMap);
      let out = content;
      if (s.strikethrough) out = `<s>${out}</s>`;
      if (s.underline) out = `<u>${out}</u>`;
      if (s.italic) out = `<em>${out}</em>`;
      if (s.bold) out = `<strong>${out}</strong>`;
      const css: string[] = [];
      if (s.color && /^#[0-9a-f]{3,8}$/i.test(s.color) && s.color !== "#000000") css.push(`color:${s.color}`);
      if (s.fontSize && /^[\d.]+(pt|px|em|%)$/.test(s.fontSize) && s.fontSize !== "12pt" && s.fontSize !== "11pt") css.push(`font-size:${s.fontSize}`);
      if (css.length) out = `<span style="${css.join(";")}">${out}</span>`;
      return out;
    });
    if (html === before) break;
  }
  html = html.replace(/<text:span[^>]*>/g, "").replace(/<\/text:span>/g, "");

  // ── Headings ──────────────────────────────────────────────────────────────
  html = html.replace(
    /<text:h([^>]*)>([\s\S]*?)<\/text:h>/g,
    (_full, attrs: string, cnt: string) => {
      const lvlM = /text:outline-level="(\d)"/.exec(attrs);
      const lvl  = lvlM ? Math.min(parseInt(lvlM[1]), 6) : 2;
      const snM  = /text:style-name="([^"]+)"/.exec(attrs);
      const s    = snM ? resolveStyle(snM[1], styleMap) : {};
      const styleAttr = buildParaStyle(s);
      return `<h${lvl}${styleAttr}>${cnt}</h${lvl}>`;
    }
  );

  // ── Paragraphs ────────────────────────────────────────────────────────────
  html = html.replace(
    /<text:p([^>]*)>([\s\S]*?)<\/text:p>/g,
    (_full, attrs: string, cnt: string) => {
      const snM = /text:style-name="([^"]+)"/.exec(attrs);
      const s   = snM ? resolveStyle(snM[1], styleMap) : {};
      const styleAttr = buildParaStyle(s);
      return `<p${styleAttr}>${cnt}</p>`;
    }
  );

  // ── Lists ─────────────────────────────────────────────────────────────────
  html = html.replace(/<text:list-item(?:\s[^>]*)?>([\s\S]*?)<\/text:list-item>/g, "<li>$1</li>");
  html = html.replace(/<text:list(?=[\s>])[^>]*style-name="[^"]*Numbering[^"]*"[^>]*>([\s\S]*?)<\/text:list>/g, "<ol>$1</ol>");
  html = html.replace(/<text:list(?=[\s>])[^>]*>([\s\S]*?)<\/text:list>/g, "<ul>$1</ul>");

  // ── Inline elements ───────────────────────────────────────────────────────
  html = html.replace(/<text:line-break\s*\/?>/g, "<br>");
  html = html.replace(/<text:tab\s*\/?>/g, "&nbsp;&nbsp;&nbsp;&nbsp;");
  html = html.replace(/<text:s text:c="(\d+)"\s*\/?>/g, (_m, c: string) => "&nbsp;".repeat(Math.min(parseInt(c), 20)));
  html = html.replace(/<text:s\s*\/?>/g, " ");

  // ── Tables ────────────────────────────────────────────────────────────────
  html = html.replace(/<table:table(?=[\s>])[^>]*>([\s\S]*?)<\/table:table>/g, "<table>$1</table>");
  html = html.replace(/<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g, "<tr>$1</tr>");
  html = html.replace(/<table:table-header-rows[^>]*>([\s\S]*?)<\/table:table-header-rows>/g, "<thead>$1</thead>");
  html = html.replace(/<table:table-cell[^>]*>([\s\S]*?)<\/table:table-cell>/g, "<td>$1</td>");

  // ── Treure només les etiquetes XML amb namespace que queden (text:, draw:, office:…) ──
  // (abans s'eliminaven TOTES les etiquetes, incloses les <p>/<h1>/<strong> generades,
  //  i el document es mostrava com un bloc de text pla)
  html = html.replace(/<\/?[a-zA-Z][\w-]*:[^>]*>/g, "");

  // Les entitats XML (&amp; &lt; &gt; &quot; &apos; &#…;) són HTML vàlid: NO es
  // descodifiquen, perquè convertir &lt;script&gt; en <script> seria una injecció.

  // ── Clean up whitespace ───────────────────────────────────────────────────
  html = html.replace(/(<p[^>]*>\s*<\/p>\s*){4,}/g, "<p></p>");
  html = html.replace(/\n{4,}/g, "\n\n");

  return html.trim();
}
