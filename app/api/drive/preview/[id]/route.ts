// GET /api/drive/preview/[id] — previsualització inline (text/HTML/JSON per editors)
import { NextRequest } from "next/server";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { errorResponse } from "@/lib/api-utils";
import { readFile, resolvePhysicalPath } from "@/lib/drive-storage";
import { docxToHtml, xlsxToJson } from "@/lib/drive-ia";

function odtXmlToHtml(xml: string): string {
  // Strip XML tags but preserve basic structure
  let html = xml
    .replace(/<text:h[^>]*text:outline-level="1"[^>]*>([\s\S]*?)<\/text:h>/g, "<h1>$1</h1>")
    .replace(/<text:h[^>]*text:outline-level="2"[^>]*>([\s\S]*?)<\/text:h>/g, "<h2>$1</h2>")
    .replace(/<text:h[^>]*text:outline-level="3"[^>]*>([\s\S]*?)<\/text:h>/g, "<h3>$1</h3>")
    .replace(/<text:h[^>]*>([\s\S]*?)<\/text:h>/g, "<h2>$1</h2>")
    .replace(/<text:p[^>]*>([\s\S]*?)<\/text:p>/g, "<p>$1</p>")
    .replace(/<text:span[^>]*text-style-name="Bold"[^>]*>([\s\S]*?)<\/text:span>/g, "<strong>$1</strong>")
    .replace(/<text:span[^>]*text-style-name="Italic"[^>]*>([\s\S]*?)<\/text:span>/g, "<em>$1</em>")
    .replace(/<text:span[^>]*>([\s\S]*?)<\/text:span>/g, "$1")
    .replace(/<text:list-item>([\s\S]*?)<\/text:list-item>/g, "<li>$1</li>")
    .replace(/<text:list[^>]*>([\s\S]*?)<\/text:list>/g, "<ul>$1</ul>")
    .replace(/<text:line-break\/>/g, "<br/>")
    .replace(/<text:s[^/]*(\/)?>/g, " ")
    .replace(/<text:tab[^/]*(\/)?>/g, "&nbsp;&nbsp;&nbsp;&nbsp;")
    .replace(/<[^>]+>/g, "")  // strip remaining XML tags
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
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
  if (mime.startsWith("image/") || mime === "application/pdf") {
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": "inline",
        "Content-Length": buffer.length.toString(),
      },
    });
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
      const html = odtXmlToHtml(contentXml);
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
