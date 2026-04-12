// GET /api/drive/preview/[id] — previsualització inline (text/HTML/JSON per editors)
import { NextRequest } from "next/server";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile, resolvePhysicalPath } from "@/lib/drive-storage";
import { docxToHtml, xlsxToJson } from "@/lib/drive-ia";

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

function decodeXmlEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)));
}

function odtXmlToHtml(contentXml: string, stylesXml = ""): string {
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

  // ── Process spans (text formatting) — iterate inside-out ──────────────────
  for (let pass = 0; pass < 6; pass++) {
    html = html.replace(
      /<text:span(?:\s[^>]*)?>(?![\s\S]*<text:span)([\s\S]*?)<\/text:span>/g,
      (full, content: string) => {
        const snM = /text:style-name="([^"]+)"/.exec(full);
        if (!snM) return content;
        const s = resolveStyle(snM[1], styleMap);
        let out = content;
        if (s.strikethrough) out = `<s>${out}</s>`;
        if (s.underline) out = `<u>${out}</u>`;
        if (s.italic) out = `<em>${out}</em>`;
        if (s.bold) out = `<strong>${out}</strong>`;
        // Inline font style if significant
        const css: string[] = [];
        if (s.color && s.color !== "#000000" && s.color !== "transparent") css.push(`color:${s.color}`);
        if (s.fontSize && s.fontSize !== "12pt" && s.fontSize !== "11pt") css.push(`font-size:${s.fontSize}`);
        if (css.length) out = `<span style="${css.join(";")}">${out}</span>`;
        return out;
      }
    );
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
  html = html.replace(/<text:list-item>([\s\S]*?)<\/text:list-item>/g, "<li>$1</li>");
  html = html.replace(/<text:list[^>]*style:name="List_20_Number[^"]*"[^>]*>([\s\S]*?)<\/text:list>/g, "<ol>$1</ol>");
  html = html.replace(/<text:list[^>]*>([\s\S]*?)<\/text:list>/g, "<ul>$1</ul>");

  // ── Inline elements ───────────────────────────────────────────────────────
  html = html.replace(/<text:line-break\s*\/?>/g, "<br>");
  html = html.replace(/<text:tab\s*\/?>/g, "&nbsp;&nbsp;&nbsp;&nbsp;");
  html = html.replace(/<text:s text:c="(\d+)"\s*\/?>/g, (_m, c: string) => "&nbsp;".repeat(Math.min(parseInt(c), 20)));
  html = html.replace(/<text:s\s*\/?>/g, " ");

  // ── Tables ────────────────────────────────────────────────────────────────
  html = html.replace(/<table:table[^>]*>([\s\S]*?)<\/table:table>/g, "<table>$1</table>");
  html = html.replace(/<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g, "<tr>$1</tr>");
  html = html.replace(/<table:table-header-rows[^>]*>([\s\S]*?)<\/table:table-header-rows>/g, "<thead>$1</thead>");
  html = html.replace(/<table:table-cell[^>]*>([\s\S]*?)<\/table:table-cell>/g, "<td>$1</td>");

  // ── Strip remaining XML tags ──────────────────────────────────────────────
  html = html.replace(/<[^>]+>/g, "");

  // ── Decode entities ───────────────────────────────────────────────────────
  html = decodeXmlEntities(html);

  // ── Clean up whitespace ───────────────────────────────────────────────────
  html = html.replace(/(<p[^>]*>\s*<\/p>\s*){4,}/g, "<p></p>");
  html = html.replace(/\n{4,}/g, "\n\n");

  return html.trim();
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user) return errorResponse("No autenticat", "UNAUTHORIZED", 401);

  const { id } = await params;
  const node = await prisma.driveNode.findUnique({
    where: { id },
    select: { nom: true, mimetype: true, rutaFisica: true, ownerId: true, esCompartit: true, eliminat: true },
  });

  if (!node || node.eliminat) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);
  if (!node.esCompartit && node.ownerId !== session.user.id && session.user.role !== "ADMIN") {
    // Comprovar share USER
    const share = await prisma.driveShare.findFirst({
      where: { nodeId: id, tipus: "USER", userId: session.user.id },
    });
    if (!share) return errorResponse("Sense permisos", "FORBIDDEN", 403);
  }
  if (!node.rutaFisica) return errorResponse("Fitxer físic no disponible", "NOT_FOUND", 404);

  const mime = node.mimetype?.toLowerCase() ?? "";
  const absPath = resolvePhysicalPath(node.rutaFisica);
  const nomLower = node.nom.toLowerCase();

  // Detectar vídeo/àudio per extensió si el mimetype no ho indica
  const isVideoByExt = nomLower.match(/\.(mp4|webm|mov|avi|mkv|m4v|ogv|flv|wmv|3gp)$/);
  const isAudioByExt = nomLower.match(/\.(mp3|wav|ogg|flac|aac|m4a|wma|opus)$/);

  // ─── Vídeo i àudio: streaming real amb Range requests ────────────────────────
  if (mime.startsWith("video/") || mime.startsWith("audio/") || isVideoByExt || isAudioByExt) {
    const effectiveMime = mime || (isVideoByExt ? "video/mp4" : "audio/mpeg");
    let fileSize: number;
    try {
      const fileStat = await stat(absPath);
      fileSize = fileStat.size;
    } catch {
      return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
    }

    const rangeHeader = req.headers.get("range");

    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=(\d+)-(\d*)/);
      if (match) {
        const start = parseInt(match[1], 10);
        const end = match[2] ? parseInt(match[2], 10) : Math.min(start + 2_097_152, fileSize - 1);
        const safeEnd = Math.min(end, fileSize - 1);
        const chunkSize = safeEnd - start + 1;

        const stream = createReadStream(absPath, { start, end: safeEnd });
        const readable = new ReadableStream({
          start(controller) {
            stream.on("data", (chunk) => controller.enqueue(chunk instanceof Buffer ? chunk : Buffer.from(chunk)));
            stream.on("end", () => controller.close());
            stream.on("error", (err) => controller.error(err));
          },
          cancel() { stream.destroy(); },
        });

        return new Response(readable, {
          status: 206,
          headers: {
            "Content-Type": effectiveMime,
            "Content-Range": `bytes ${start}-${safeEnd}/${fileSize}`,
            "Accept-Ranges": "bytes",
            "Content-Length": chunkSize.toString(),
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    }

    // Sense Range: enviar metadades + primer chunk perquè el player pugui arrancar
    const stream = createReadStream(absPath);
    const readable = new ReadableStream({
      start(controller) {
        stream.on("data", (chunk) => controller.enqueue(chunk instanceof Buffer ? chunk : Buffer.from(chunk)));
        stream.on("end", () => controller.close());
        stream.on("error", (err) => controller.error(err));
      },
      cancel() { stream.destroy(); },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": effectiveMime,
        "Content-Length": fileSize.toString(),
        "Accept-Ranges": "bytes",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  // ─── ZIP preview ─────────────────────────────────────────────────────────────
  const isZip =
    nomLower.endsWith(".zip") ||
    mime === "application/zip" ||
    mime === "application/x-zip-compressed";

  if (isZip) {
    try {
      const fileStat = await stat(absPath);
      if (fileStat.size > 209_715_200) {
        return new Response(JSON.stringify({ type: "binary" }), {
          headers: { "Content-Type": "application/json" },
        });
      }
    } catch {
      return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
    }

    const JSZip = (await import("jszip")).default;
    const buffer = await readFile(node.rutaFisica);
    const zip = await JSZip.loadAsync(buffer);
    const entries: { name: string; size: number; isDir: boolean; date: Date }[] = [];
    zip.forEach((relativePath, zipEntry) => {
      entries.push({
        name: relativePath,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        size: (zipEntry as any)._data?.uncompressedSize ?? 0,
        isDir: zipEntry.dir,
        date: zipEntry.date,
      });
    });
    entries.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return new Response(JSON.stringify({ type: "zip", entries }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // ─── La resta de tipus: carregar en memòria ───────────────────────────────────
  // Comprovar mida abans de llegir per evitar OOM en fitxers grans desconeguts
  try {
    const fileStat = await stat(absPath);
    if (fileStat.size > 209_715_200) { // > 200 MB
      return new Response(JSON.stringify({ type: "binary" }), {
        headers: { "Content-Type": "application/json" },
      });
    }
  } catch {
    return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
  }

  const buffer = await readFile(node.rutaFisica);

  // Imatges i PDF: inline
  // SVG pot contenir scripts, servir com attachment per evitar XSS
  if (mime.startsWith("image/") || mime === "application/pdf") {
    const isSvg = mime === "image/svg+xml" || nomLower.endsWith(".svg");
    const disposition = isSvg ? "attachment" : "inline";
    const headers: Record<string, string> = {
      "Content-Type": isSvg ? "text/plain" : mime,
      "Content-Disposition": disposition,
      "Content-Length": buffer.length.toString(),
      "X-Content-Type-Options": "nosniff",
    };
    if (mime === "application/pdf") {
      headers["Content-Security-Policy"] = "sandbox";
    }
    return new Response(new Uint8Array(buffer), { headers });
  }

  // DOCX → HTML
  if (
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    mime === "application/msword"
  ) {
    const html = await docxToHtml(buffer);
    return new Response(JSON.stringify({ type: "html", content: html }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // ODT → HTML (via JSZip + XML parsing)
  if (
    mime === "application/vnd.oasis.opendocument.text" ||
    mime === "application/x-vnd.oasis.opendocument.text" ||
    nomLower.endsWith(".odt")
  ) {
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(buffer);
      const contentXml = await zip.file("content.xml")?.async("string");
      if (!contentXml) throw new Error("No content.xml in ODT");
      const stylesXml  = await zip.file("styles.xml")?.async("string") ?? "";
      const html = odtXmlToHtml(contentXml, stylesXml);
      return new Response(JSON.stringify({ type: "html", content: html }), {
        headers: { "Content-Type": "application/json" },
      });
    } catch {
      return new Response(JSON.stringify({ type: "text", content: buffer.toString("utf-8").replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\uFFFF]/g, "") }), {
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  // XLSX → JSON
  if (
    mime === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mime === "application/vnd.ms-excel"
  ) {
    const data = xlsxToJson(buffer);
    return new Response(JSON.stringify({ type: "xlsx", ...data }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Text (incl. CSV, JSON, XML, Markdown…)
  if (
    mime.startsWith("text/") ||
    mime.includes("json") ||
    mime.includes("xml") ||
    mime.includes("csv") ||
    mime.includes("javascript") ||
    mime.includes("typescript")
  ) {
    return new Response(JSON.stringify({ type: "text", content: buffer.toString("utf-8") }), {
      headers: { "Content-Type": "application/json" },
    });
  }

  // Tipus desconegut: intentar llegir com text UTF-8
  try {
    const text = buffer.toString("utf-8");
    const invalidChars = (text.match(/[\x00-\x08\x0E-\x1F\x7F]/g) ?? []).length;
    if (invalidChars / text.length < 0.05) {
      return new Response(JSON.stringify({ type: "text", content: text }), {
        headers: { "Content-Type": "application/json" },
      });
    }
  } catch {
    // Ignorar
  }

  // Binari no previsualitzable
  return new Response(JSON.stringify({ type: "binary" }), {
    headers: { "Content-Type": "application/json" },
  });
}
