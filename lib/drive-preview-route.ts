/**
 * Lògica comuna de les rutes de previsualització del Drive (un cop validats permisos):
 *   /api/drive/preview/[id]
 *   /api/drive/versions/[versionId]/preview
 *   /api/share/[id]/preview
 *
 * Paràmetres de query suportats:
 *   ?thumb=1[&w=320]   miniatura JPEG (imatges i PDF) — 404 si no se'n pot generar
 *   ?raw=1             bytes crus (amb Range), sigui quin sigui el tipus — qui crida ha de
 *                      exigir permís d'exportació (són els bytes complets del fitxer)
 *   ?mode=edit         JSON complet per als editors (sense truncar) — només si allowEdit
 *   (res)              imatge/PDF/vídeo/àudio → bytes inline amb Range;
 *                      la resta → JSON estructurat (vegeu PreviewJson)
 */

import { stat } from "fs/promises";
import { errorResponse } from "@/lib/api-utils";
import {
  getPreviewCategory, isInlineMediaCategory, isBrowserRenderableImage, trustedMimeType, canGenerateThumbnail,
} from "@/lib/drive-file-types";
import {
  FileNotFoundError, jsonWithEtag, makeEtag, getOrCreateThumbnail, imageResponse, thumbBucket,
  type EncryptionMeta,
} from "@/lib/drive-preview";
import { buildPreviewJson, PreviewTooLargeError, PreviewBusyError } from "@/lib/drive-preview-content";
import { serveMaybeWatermarked, type WatermarkDelivery } from "@/lib/drive-watermark-server";

export interface PreviewTarget {
  absPath: string;
  nom: string;
  mimetype: string | null | undefined;
  encryption?: EncryptionMeta | null;
  /** Clau estable per a ETag / cache de miniatures (id del node o de la versió) */
  cacheKey: string;
  /** Si la ruta permet ?mode=edit (contingut complet per a l'editor) */
  allowEdit?: boolean;
  /** Cache-Control dels bytes inline (per defecte revalidació per ETag) */
  cacheControl?: string;
  /** Només ?mode=edit: camps extra per a l'editor (updatedAt, bloqueig d'edició) */
  editMeta?: () => Promise<Record<string, unknown>>;
  /** Si cal marca d'aigua: bytes inline marcats (còpia traçable) i miniatures petites */
  watermark?: WatermarkDelivery | null;
}

export async function handlePreview(req: Request, target: PreviewTarget): Promise<Response> {
  const url = new URL(req.url);
  // Mimetype segons l'extensió si no coincideix amb el desat (el desat ve del client)
  const mime = trustedMimeType(target.mimetype, target.nom);
  const cat = getPreviewCategory(mime, target.nom);

  try {
    // ── Miniatura ──────────────────────────────────────────────────────────
    if (url.searchParams.get("thumb") === "1") {
      if (!canGenerateThumbnail(mime, target.nom)) {
        return errorResponse("Sense miniatura per a aquest tipus", "NOT_FOUND", 404);
      }
      const thumb = await getOrCreateThumbnail({
        absPath: target.absPath,
        mime,
        cacheKey: target.cacheKey,
        // Amb marca d'aigua, miniatures petites (una de 1280 px seria una còpia llegible sense marca)
        width: Math.min(thumbBucket(Number(url.searchParams.get("w")) || 320), target.watermark ? 320 : Infinity),
        encryption: target.encryption,
        label: target.nom,
      });
      if (!thumb) return errorResponse("No s'ha pogut generar la miniatura", "NOT_FOUND", 404);
      return imageResponse(req, thumb.buffer, thumb.etag);
    }

    // ── Bytes inline (mitjans o ?raw=1) ─────────────────────────────────────
    const raw = url.searchParams.get("raw") === "1";
    if (raw || isInlineMediaCategory(cat)) {
      // Imatges que el navegador no pinta (HEIC, TIFF…) → JPEG convertit al vol
      if (!raw && cat === "image" && !isBrowserRenderableImage(mime) && !target.watermark) {
        const converted = await getOrCreateThumbnail({
          absPath: target.absPath, mime, cacheKey: target.cacheKey, width: 1280,
          encryption: target.encryption, label: target.nom,
        });
        if (converted) return imageResponse(req, converted.buffer, converted.etag, "private, max-age=0, must-revalidate");
        return errorResponse("Format d'imatge no suportat pel navegador", "UNSUPPORTED_MEDIA_TYPE", 415);
      }
      return await serveMaybeWatermarked(req, {
        absPath: target.absPath,
        filename: target.nom,
        mime,
        disposition: "inline",
        encryption: target.encryption,
        cacheControl: target.cacheControl,
        etagSeed: target.cacheKey,
      }, target.watermark ?? null);
    }

    // ── JSON estructurat ──────────────────────────────────────────────────
    const mode = target.allowEdit && url.searchParams.get("mode") === "edit" ? "edit" : "preview";
    // Fitxers amb marca d'aigua obligatòria: la previsualització estructurada dels documents
    // ofimàtics (HTML, full sencer, diapositives amb imatges) és una còpia sense marca.
    // Amb DRIVE_WATERMARK_STRICT=1 es bloqueja igual que la descàrrega (serveMaybeWatermarked);
    // si no, es marca la resposta com a «no suportada», com els bytes sense marca.
    const officeCat = cat === "docx" || cat === "xlsx" || cat === "pptx";
    if (target.watermark && officeCat && mode === "preview" && process.env.DRIVE_WATERMARK_STRICT === "1") {
      return Response.json(
        { type: "binary", reason: "Aquest document requereix marca d'aigua i no es pot previsualitzar" },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }
    const wmHeaders: Record<string, string> = target.watermark && officeCat ? { "X-Clio-Marca-Aigua": "no-suportada" } : {};
    const fileStat = await stat(target.absPath).catch(() => null);
    if (!fileStat) throw new FileNotFoundError("Fitxer físic no trobat");
    const extra = mode === "edit" && target.editMeta ? await target.editMeta() : null;
    const etag = makeEtag(["json-v4", target.cacheKey, fileStat.size, fileStat.mtimeMs, mode, extra ? JSON.stringify(extra) : ""]);
    // Revalidació barata abans de fer conversions cares (DOCX/XLSX)
    const inm = req.headers.get("if-none-match");
    if (inm && inm.split(",").map((s) => s.trim()).includes(etag)) {
      return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": "private, max-age=0, must-revalidate" } });
    }
    const body = await buildPreviewJson({
      absPath: target.absPath,
      nom: target.nom,
      mime,
      encryption: target.encryption,
      mode,
    });
    return jsonWithEtag(req, extra ? { ...body, ...extra } : body, etag, { ...(target.cacheControl ? { "Cache-Control": target.cacheControl } : {}), ...wmHeaders });
  } catch (err) {
    if (err instanceof FileNotFoundError) return errorResponse("Fitxer físic no trobat", "NOT_FOUND", 404);
    if (err instanceof PreviewTooLargeError) return errorResponse(err.message, "PAYLOAD_TOO_LARGE", 413);
    if (err instanceof PreviewBusyError) return errorResponse("El servidor està ocupat convertint documents. Torna-ho a provar d'aquí a un moment.", "SERVICE_UNAVAILABLE", 503);
    console.error("[drive-preview] Error generant la previsualització:", err);
    return errorResponse("Error generant la previsualització", "INTERNAL_SERVER_ERROR", 500);
  }
}
