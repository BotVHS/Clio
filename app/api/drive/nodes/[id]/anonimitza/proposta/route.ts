// GET /api/drive/nodes/[id]/anonimitza/proposta[?llm=1] — elements personals
// detectats al document (per revisar-los abans de crear la còpia anonimitzada).
// Els valors es retornen en clar NOMÉS a qui ja pot veure el document.
// Amb ?llm=1 s'hi afegeixen noms de persones detectats per un Ollama LOCAL.
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { getNodeAccess } from "@/lib/drive-access";
import { AnonError, propostaAnonimitzacio } from "@/lib/drive-anonimitza";
import { logger } from "@/lib/logger";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const perm = await checkPermission("drive", "EDIT");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`drive-anonimitza-proposta:${session.user.id}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa sol·licituds. Torna-ho a provar més tard.", "RATE_LIMITED", 429);

  const { id } = await params;
  const acc = await getNodeAccess(session.user, id);
  if (!acc.canView) return errorResponse("Fitxer no trobat", "NOT_FOUND", 404);

  const llm = req.nextUrl.searchParams.get("llm") === "1";
  try {
    const proposta = await propostaAnonimitzacio(id, { llm });
    return Response.json(proposta, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof AnonError) return errorResponse(err.message, err.code, err.status);
    logger.error({ err, nodeId: id }, "[anonimitza] Error generant la proposta");
    return errorResponse("No s'ha pogut analitzar el document", "INTERNAL_SERVER_ERROR", 500);
  }
}
