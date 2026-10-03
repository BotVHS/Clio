import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireMunicipiApi } from "@/lib/municipi-access";
import { checkRateLimit } from "@/lib/rate-limit";
import { errorResponse } from "@/lib/api-utils";
import { audit } from "@/lib/audit-logger";
import { configuracioIaEspai, encuarDecrets } from "@/lib/municipi-decrets-ia-server";

/**
 * OBSOLET: el processament estructural s'ha substituït per l'anàlisi IA
 * profunda (lib/municipi-decrets-ia-server.ts, POST/GET /decrets/ia), que omple
 * els mateixos camps (títol, resum, temes, etiquetes, estructura, processedAt).
 * Aquesta ruta s'hi delega per compatibilitat: encua els decrets i respon amb
 * el mateix format NDJSON d'abans (start + done), sense esperar l'anàlisi.
 */

type Params = { params: { slug: string } };

const MAX_PER_LOT = 200;

export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "EDIT");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const rl = checkRateLimit(`municipi-process-ai:${perm.session.user.id}:${espaiId}`, 5, 10 * 60 * 1000);
  if (!rl.allowed) return errorResponse("Massa processaments seguits: torna-ho a provar d'aquí a uns minuts", "RATE_LIMITED", 429);

  const conf = await configuracioIaEspai(espaiId);
  if (!conf.configurat) return errorResponse("No hi ha cap model d'IA configurat", "SERVICE_UNAVAILABLE", 503);

  let onlyUnprocessed = true;
  let specificIds: string[] | undefined;
  const body = await req.json().catch(() => ({}));
  if (typeof body?.onlyUnprocessed === "boolean") onlyUnprocessed = body.onlyUnprocessed;
  if (Array.isArray(body?.ids) && body.ids.every((x: unknown) => typeof x === "string" && x.length <= 64)) {
    specificIds = body.ids.slice(0, MAX_PER_LOT);
  }

  const encuats = await encuarDecrets(espaiId, specificIds ?? (onlyUnprocessed ? "pendents" : "tots"), { force: !onlyUnprocessed });

  await audit({
    userId: perm.session.user.id, userEmail: perm.session.user.email,
    action: "MUNICIPI_DECRET_PROCESS_AI", resource: "MunicipiDecret",
    details: { espaiId, encuats, delegat: true, model: conf.model },
    outcome: "SUCCESS", severity: "INFO",
  });

  const linies = [
    { type: "start", total: encuats },
    { type: "done", total: encuats, done: 0, errors: 0, skipped: 0, encuats, delegat: "/decrets/ia" },
  ];
  return new Response(linies.map((l) => JSON.stringify(l)).join("\n") + "\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache" },
  });
}

export async function GET(_req: NextRequest, { params }: Params) {
  const perm = await requireMunicipiApi(params.slug, "decrets", "VIEW");
  if (!perm.ok) return perm.response;
  const espaiId = perm.access.espai.id;

  const [total, processed] = await Promise.all([
    prisma.municipiDecret.count({ where: { espaiId } }),
    prisma.municipiDecret.count({ where: { espaiId, processedAt: { not: null } } }),
  ]);

  return Response.json({ total, processed, pending: total - processed });
}
