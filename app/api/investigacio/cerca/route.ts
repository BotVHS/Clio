import { ruta } from "@/lib/investigacio/api";
import { cercaDatoscif, cercaEntitats } from "@/lib/investigacio/servei";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";

// GET /api/investigacio/cerca?q=...&font=datoscif|local&investigacio=<id>
export const GET = ruta("investigacio", "VIEW", async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const q = (sp.get("q") ?? "").trim();
  if (sp.get("font") === "local") return cercaEntitats(q, { investigacioId: sp.get("investigacio"), limit: 50 });
  if (!checkRateLimit(`inv-cerca:${user.id}`, 30, 60_000).allowed) return errorResponse("Massa cerques seguides", "RATE_LIMIT", 429);
  return cercaDatoscif(q);
});
