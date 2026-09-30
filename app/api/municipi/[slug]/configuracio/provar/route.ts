import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { IA_MODEL_MAP, iaModelDisponible } from "@/lib/ia-models";
import { IaProveidorError, callIaModel } from "@/lib/ia-decrets";

const schema = z.object({ iaModel: z.string().max(64) });

/** POST — fa una crida mínima al model per comprovar que la clau i el model funcionen. */
export async function POST(req: NextRequest, { params }: { params: { slug: string } }) {
  const perm = await requireMunicipiApi(params.slug, "permisos", "EDIT");
  if (!perm.ok) return perm.response;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  const m = parsed.success ? IA_MODEL_MAP[parsed.data.iaModel] : undefined;
  if (!m) return errorResponse("Model desconegut", "VALIDATION_ERROR", 400);
  if (!iaModelDisponible(m, process.env)) {
    return errorResponse(`Falta configurar ${m.envKey} al servidor`, "NOT_CONFIGURED", 400);
  }
  const rl = checkRateLimit(`municipi-ia-provar:${perm.session.user.id}`, 10, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa proves seguides: espera uns minuts", "RATE_LIMITED", 429);

  const t0 = Date.now();
  try {
    const text = await callIaModel(
      m,
      "Respon ÚNICAMENT amb un objecte JSON vàlid, sense cap text més.",
      'Retorna exactament {"ok": true, "idioma": "català"}',
      64,
      30_000
    );
    return NextResponse.json({ ok: true, ms: Date.now() - t0, resposta: text.slice(0, 200) });
  } catch (e) {
    const msg = e instanceof IaProveidorError ? e.message : "No s'ha pogut connectar amb el proveïdor";
    return NextResponse.json({ ok: false, ms: Date.now() - t0, error: msg }, { status: 200 });
  }
}
