import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireParlamentApi } from "@/lib/parlament-espai-access";
import { auditParlament } from "@/lib/parlament-espai-audit";
import { importarComposicio } from "@/lib/parlament-composicio-server";
import {
  MAX_FITXER_BYTES,
  combinaComposicio,
  parseComposicio,
  parseComposicioJson,
  type ResultatComposicio,
} from "@/lib/parlament-composicio";

type Params = { params: { slug: string } };

const MAX_FITXERS = 5;

function siNo(v: unknown): boolean {
  return v === true || v === "1" || v === "true" || v === "on";
}

/**
 * Llegeix l'entrada en qualsevol de les formes admeses:
 *  - multipart/form-data: un o més camps «file» (.json/.csv), o «text»; i «marcarBaixes»
 *  - application/json: { text, nomFitxer?, marcarBaixes? } o directament el JSON v1
 *  - text/csv o text/plain: el contingut tal qual
 */
async function llegeixEntrada(req: NextRequest): Promise<{ parsed: ResultatComposicio; marcarBaixes: boolean; fitxers: number } | Response> {
  const ct = req.headers.get("content-type") ?? "";
  const lenHdr = Number(req.headers.get("content-length") ?? 0);
  if (lenHdr > MAX_FITXER_BYTES * MAX_FITXERS) return errorResponse("La petició és massa gran", "PAYLOAD_TOO_LARGE", 413);

  if (ct.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) return errorResponse("Formulari no vàlid", "VALIDATION_ERROR", 400);
    const fitxers = form.getAll("file").filter((f): f is File => typeof f === "object" && f !== null && "text" in f);
    if (fitxers.length > MAX_FITXERS) return errorResponse(`Com a màxim ${MAX_FITXERS} fitxers`, "VALIDATION_ERROR", 400);
    const resultats: ResultatComposicio[] = [];
    for (const f of fitxers) {
      if (f.size > MAX_FITXER_BYTES) return errorResponse(`«${f.name}» supera els 5 MB`, "PAYLOAD_TOO_LARGE", 413);
      resultats.push(parseComposicio(await f.text(), f.name));
    }
    const text = form.get("text");
    if (typeof text === "string" && text.trim()) resultats.push(parseComposicio(text));
    if (resultats.length === 0) return errorResponse("Cap fitxer ni text per importar", "VALIDATION_ERROR", 400);
    return { parsed: combinaComposicio(resultats), marcarBaixes: siNo(form.get("marcarBaixes")), fitxers: resultats.length };
  }

  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_FITXER_BYTES) return errorResponse("El contingut supera els 5 MB", "PAYLOAD_TOO_LARGE", 413);
  if (!raw.trim()) return errorResponse("Cap contingut per importar", "VALIDATION_ERROR", 400);

  if (ct.includes("application/json")) {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return errorResponse("JSON no vàlid", "VALIDATION_ERROR", 400);
    }
    const b = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
    if (b && typeof b.text === "string") {
      return {
        parsed: parseComposicio(b.text, typeof b.nomFitxer === "string" ? b.nomFitxer : undefined),
        marcarBaixes: siNo(b.marcarBaixes),
        fitxers: 1,
      };
    }
    return { parsed: parseComposicioJson(body), marcarBaixes: siNo(req.nextUrl.searchParams.get("marcarBaixes")), fitxers: 1 };
  }
  return { parsed: parseComposicio(raw), marcarBaixes: siNo(req.nextUrl.searchParams.get("marcarBaixes")), fitxers: 1 };
}

/**
 * POST /api/parlament/espais/[slug]/composicio/importar[?simular=1] — importa
 * grups i diputats (format v1, JSON o CSV). Amb ?simular=1 només en retorna la
 * previsualització (recomptes, primeres files, errors i avisos) sense escriure res.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const perm = await requireParlamentApi(params.slug, "composicio.importar");
  if (!perm.ok) return perm.response;

  const entrada = await llegeixEntrada(req);
  if (entrada instanceof Response) return entrada;
  const simular = siNo(req.nextUrl.searchParams.get("simular"));

  const resum = await importarComposicio(perm.access.espai, entrada.parsed, { marcarBaixes: entrada.marcarBaixes, simular });
  const res = { ...resum, formats: entrada.parsed.formats };

  if (simular) return NextResponse.json(res);

  const res0 = entrada.parsed.grups.length === 0 && entrada.parsed.diputats.length === 0;
  await auditParlament(perm, req, {
    action: "PARLAMENT_COMPOSICIO_IMPORT", resource: "EspaiParlamentari", resourceId: perm.access.espai.id,
    details: {
      legislatura: resum.legislatura || null,
      formats: entrada.parsed.formats.join(","),
      fitxers: entrada.fitxers,
      grupsCreats: resum.grupsCreats,
      grupsActualitzats: resum.grupsActualitzats,
      diputatsCreats: resum.diputatsCreats,
      diputatsActualitzats: resum.diputatsActualitzats,
      diputatsDonatsDeBaixa: resum.diputatsDonatsDeBaixa,
      errors: resum.errors.length,
      avisos: resum.avisos.length,
    },
    ...(res0 || !resum.legislatura ? { outcome: "FAILURE" as const } : {}),
    severity: "WARN",
  });
  if (res0 || !resum.legislatura) return NextResponse.json(res, { status: 422 });
  return NextResponse.json(res);
}
