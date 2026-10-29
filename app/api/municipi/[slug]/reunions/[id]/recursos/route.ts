import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { errorResponse } from "@/lib/api-utils";
import { auditMunicipi } from "@/lib/municipi-audit";
import { NO_STORE, requireReunioApi } from "@/lib/municipi-reunions-access";
import { afegirRecursFitxer, afegirRecursosRef, afegirRecursText, detallReunio, respostaErrorReunio } from "@/lib/municipi-reunions-server";
import { FASES_RECURS, type RecursReunio } from "@/lib/municipi-reunions";

type Params = { params: { slug: string; id: string } };

export async function GET(_req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "VIEW");
  if (!r.ok) return r.response;
  const d = await detallReunio(r.access, r.session.user.id, params.id);
  return NextResponse.json({ items: d?.recursos ?? [] }, { headers: NO_STORE });
}

const textSchema = z.object({
  tipus: z.enum(["TEXT", "ACTA", "NOTES", "ENLLAC"]),
  nom: z.string().trim().min(1).max(200),
  text: z.string().max(2_000_000).nullable().optional(),
  url: z.string().trim().max(600).nullable().optional(),
  fase: z.enum(FASES_RECURS).optional(),
});
const refSchema = z.object({
  tipus: z.enum(["DECRET", "JUNTA_ACORD", "CONEIXEMENT", "PLE", "REUNIO"]),
  refIds: z.array(z.string().max(64)).min(1).max(50),
  rang: z.object({ inici: z.number().min(0).optional(), fi: z.number().min(0).optional(), regidorId: z.string().max(64).optional() }).optional(),
  fase: z.enum(FASES_RECURS).optional(),
});

export async function POST(req: NextRequest, { params }: Params) {
  const r = await requireReunioApi(params.slug, params.id, "EDIT");
  if (!r.ok) return r.response;
  const espaiId = r.access.espai.id;
  const userId = r.session.user.id;
  try {
    let afegits: RecursReunio[] = [];
    let omesos: string[] = [];
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await req.formData().catch(() => null);
      const fitxers = (form?.getAll("fitxer") ?? []).filter((f): f is File => typeof f !== "string");
      if (!fitxers.length) return errorResponse("Cal adjuntar un fitxer", "VALIDATION_ERROR", 400);
      const tipus = form?.get("tipus") === "ACTA" ? "ACTA" : form?.get("tipus") === "NOTES" ? "NOTES" : "FITXER";
      const faseRaw = form?.get("fase");
      const fase = faseRaw === "RESULTAT" || faseRaw === "PREPARACIO" ? faseRaw : undefined;
      for (const f of fitxers.slice(0, 10)) {
        try {
          afegits.push(await afegirRecursFitxer({ espaiId, reunioId: params.id, autorId: userId, nom: f.name, buffer: Buffer.from(await f.arrayBuffer()), tipus, fase }));
        } catch (e) {
          omesos.push(`${f.name}: ${e instanceof Error ? e.message : "error"}`);
        }
      }
    } else {
      const body = await req.json().catch(() => null);
      const t = textSchema.safeParse(body);
      if (t.success) {
        afegits = [await afegirRecursText({ espaiId, reunioId: params.id, autorId: userId, ...t.data })];
      } else {
        const ref = refSchema.safeParse(body);
        if (!ref.success) return errorResponse("Dades no vàlides", "VALIDATION_ERROR", 400);
        const res = ref.data.tipus === "PLE"
          ? await afegirRecursosRef(r.access, userId, params.id, { tipus: "PLE", refIds: ref.data.refIds, rang: ref.data.rang }, ref.data.fase)
          : await afegirRecursosRef(r.access, userId, params.id, { tipus: ref.data.tipus, refIds: ref.data.refIds }, ref.data.fase);
        afegits = res.afegits;
        omesos = res.omesos;
      }
    }
    if (afegits.length) {
      await auditMunicipi(r, req, {
        action: "MUNICIPI_REUNIO_RECURS_ADD", resource: "MunicipiReunio", resourceId: params.id,
        details: { reunioId: params.id, origen: "APP", afegits: afegits.length, tipus: [...new Set(afegits.map((a) => a.tipus))].join(","), omesos: omesos.length },
      });
    }
    if (!afegits.length && omesos.length) return NextResponse.json({ error: omesos.join(" · "), code: "VALIDATION_ERROR", afegits, omesos }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ afegits, omesos }, { status: 201, headers: NO_STORE });
  } catch (e) {
    return respostaErrorReunio(e);
  }
}
