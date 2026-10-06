import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { llegeixRaw } from "@/lib/parlament-raw";

type Params = { params: { slug: string; id: string } };

function extensio(ct: string | null, url: string): string {
  const c = (ct ?? "").toLowerCase();
  if (c.includes("pdf")) return "pdf";
  if (c.includes("json")) return "json";
  if (c.includes("csv")) return "csv";
  if (c.includes("xml")) return "xml";
  if (c.includes("html")) return "html";
  if (c.includes("mpegurl")) return "m3u8";
  return url.match(/\.(\w{2,4})(?:\?|$)/)?.[1] ?? "txt";
}

/**
 * GET /api/parlament/espais/[slug]/dades-brutes/[id][?descarregar=1] — contingut
 * d'un element de l'arxiu en brut. Es serveix sempre com a fitxer adjunt (o
 * text pla per a la previsualització), mai com a HTML actiu.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "configuracio.dades_brutes");
  if (!perm.ok) return perm.response;
  const r = await llegeixRaw(params.id.slice(0, 64)).catch(() => null);
  if (!r) return errorResponse("Element no trobat", "NOT_FOUND", 404);
  const descarregar = req.nextUrl.searchParams.get("descarregar") === "1";
  await auditParlament(perm, req, {
    action: "PARLAMENT_DADES_BRUTES_DOWNLOAD", resource: "ParlamentFontRaw", resourceId: r.meta.id,
    details: { font: r.meta.font, mida: r.meta.mida, descarregar },
  });
  const ext = extensio(r.meta.contentType, r.meta.url);
  const binari = ext === "pdf";
  const nom = `parlament-${r.meta.font}-${r.meta.sha256.slice(0, 12)}.${ext}`;
  return new Response(new Uint8Array(r.cos), {
    headers: {
      // Previsualització: text pla (mai HTML actiu); descàrrega: tipus original com a adjunt
      "Content-Type": descarregar || binari ? (r.meta.contentType ?? "application/octet-stream") : "text/plain; charset=utf-8",
      "Content-Disposition": `${descarregar ? "attachment" : "inline"}; filename="${nom}"`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
    },
  });
}
