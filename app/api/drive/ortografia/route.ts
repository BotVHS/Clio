// POST /api/drive/ortografia — detector de faltes dels editors ofimàtics
//   { text: string, idioma?: "ca" | "ca-valencia" | "es" | "en-US" | "en-GB", exigent?: boolean }
//   → { faltes: FaltaOrtografia[], motor: "languagetool" | "local", idioma }
// GET → estat del motor ({ motor, extern }) perquè l'editor ho pugui mostrar.
// Idioma per defecte: català. Vegeu lib/office/ortografia.ts
import { NextRequest } from "next/server";
import { checkPermission } from "@/lib/api-permissions";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";
import { revisaText, estatMotor } from "@/lib/office/ortografia";
import { esIdiomaOrtografia, IDIOMA_PER_DEFECTE, MAX_TEXT_ORTOGRAFIA } from "@/lib/office/ortografia-core";

export const dynamic = "force-dynamic";

export async function GET() {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  return Response.json(estatMotor());
}

export async function POST(req: NextRequest) {
  const perm = await checkPermission("drive", "VIEW");
  if (!perm.ok) return perm.response;
  const session = perm.session;

  const rl = checkRateLimit(`ortografia:${session.user.id}`, 240, 60_000);
  if (!rl.allowed) return errorResponse("Massa revisions seguides. Torna-ho a provar d'aquí a un moment.", "RATE_LIMITED", 429);

  let body: unknown;
  try { body = await req.json(); } catch { return errorResponse("Cos invàlid", "BAD_REQUEST", 400); }
  const { text, idioma, exigent } = (body ?? {}) as { text?: unknown; idioma?: unknown; exigent?: unknown };
  if (typeof text !== "string") return errorResponse("Cal el text a revisar", "VALIDATION_ERROR", 400);
  if (text.length > MAX_TEXT_ORTOGRAFIA * 1.05) return errorResponse("Text massa llarg", "PAYLOAD_TOO_LARGE", 413);
  if (idioma !== undefined && idioma !== null && !esIdiomaOrtografia(idioma)) {
    return errorResponse("Idioma no suportat", "VALIDATION_ERROR", 400);
  }

  const resultat = await revisaText(text, esIdiomaOrtografia(idioma) ? idioma : IDIOMA_PER_DEFECTE, { exigent: exigent === true });
  return Response.json(resultat);
}
