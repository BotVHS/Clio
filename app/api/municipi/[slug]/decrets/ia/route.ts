import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { errorResponse } from "@/lib/api-utils";
import { checkRateLimit } from "@/lib/rate-limit";
import { audit, getClientIp, getUserAgent } from "@/lib/audit-logger";
import { configuracioIaEspai, encuarCreuament, encuarDecrets, progresIa } from "@/lib/municipi-decrets-ia-server";

// Anàlisi IA profunda dels decrets (model propi a RunPod): encuar i progrés.
// { recreuar: true } → torna a creuar els decrets ja analitzats amb els acords del
// ple i els compromisos actuals (feina lleugera: només la fitxa del decret).

type Params = { params: { slug: string } };

const schema = z.object({
  ids: z.array(z.string().min(1).max(64)).max(5000).optional(),
  /** Mai analitzats o amb error */
  pendents: z.boolean().optional(),
  /** Torna a analitzar també els ja analitzats */
  force: z.boolean().optional(),
  /** Només el creuament amb els plens dels decrets ja analitzats */
  recreuar: z.boolean().optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const rl = checkRateLimit(`municipi-decrets-ia:${perm.session.user.id}:${espaiId}`, 20, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa peticions seguides: torna-ho a provar d'aquí a uns minuts", "RATE_LIMITED", 429);

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return errorResponse("Petició no vàlida", "VALIDATION_ERROR", 400);
  const { ids, pendents, force, recreuar } = parsed.data;

  const conf = await configuracioIaEspai(espaiId);
  if (!conf.configurat) {
    return errorResponse("No hi ha cap model d'IA configurat (RUNPOD_DECRETS_ENDPOINT_ID o un proveïdor general)", "SERVICE_UNAVAILABLE", 503);
  }

  if (recreuar) {
    const encuats = await encuarCreuament(espaiId);
    await audit({
      userId: perm.session.user.id, userEmail: perm.session.user.email,
      action: "MUNICIPI_DECRET_PROCESS_AI", resource: "MunicipiDecret",
      details: { espaiId, encuats, seleccio: "recreuar", model: conf.model },
      outcome: "SUCCESS", severity: "INFO",
      ipAddress: getClientIp(req), userAgent: getUserAgent(req),
    });
    return NextResponse.json({ encuats, model: conf.model, proveidor: conf.proveidor, mode: "recreuar" });
  }

  const sel = ids?.length ? ids : pendents === false || force ? "tots" : "pendents";
  const encuats = await encuarDecrets(espaiId, sel, { force });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_PROCESS_AI", resource: "MunicipiDecret",
    details: { espaiId, encuats, seleccio: Array.isArray(sel) ? `ids:${sel.length}` : sel, force: !!force, model: conf.model },
    outcome: "SUCCESS", severity: "INFO",
    ipAddress: getClientIp(req), userAgent: getUserAgent(req),
  });

  return NextResponse.json({ encuats, model: conf.model, proveidor: conf.proveidor });
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  return NextResponse.json(await progresIa(perm.access.espai.id), { headers: { "Cache-Control": "no-store" } });
}
