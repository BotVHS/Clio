/**
 * Reunions — lògica compartida de les rutes de l'anàlisi prèvia i de les
 * conclusions (GET estat + versió, POST generar). NOMÉS servidor.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "./prisma";
import { errorResponse } from "./api-utils";
import { auditMunicipi } from "./municipi-audit";
import { NO_STORE, requireReunioApi } from "./municipi-reunions-access";
import { accesCorpusSessio } from "./municipi-preparacio-access";
import { accesDossierDe } from "./municipi-reunions-dossier";
import { iniciarGeneracio, llegirInforme, proveidorReunions } from "./municipi-reunions-generacio";
import { respostaErrorReunio } from "./municipi-reunions-server";
import { municipiLevelAtLeast } from "./municipi-permissions";

type Params = { params: { slug: string; id: string } };

/** Treu del contingut les seccions confidencials si l'usuari no les pot veure. */
function filtrarConfidencial(contingut: unknown, pot: boolean): unknown {
  if (pot || !contingut || typeof contingut !== "object") return contingut;
  const c = { ...(contingut as Record<string, unknown>) };
  c.discrepancies = [];
  if (Array.isArray(c.participants)) {
    c.participants = (c.participants as Array<Record<string, unknown>>).map((p) => {
      const { estil: _e, trets: _t, respostaPressio: _r, comTractarProperaVegada: _c, puntsFebles: _p, comparatPerfil: _cp, fiabilitat: _f, coherenciaHistorial: _h, ...resta } = p;
      void [_e, _t, _r, _c, _p, _cp, _f, _h];
      return resta;
    });
  }
  return c;
}

export function rutesInforme(tipus: "PREVIA" | "CONCLUSIONS") {
  async function GET(req: NextRequest, { params }: Params) {
    const r = await requireReunioApi(params.slug, params.id, "VIEW");
    if (!r.ok) return r.response;
    const [reunio, inf, prov] = await Promise.all([
      prisma.municipiReunio.findUnique({ where: { id: params.id }, select: { analisiEstat: true, analisiError: true, analisiFase: true, conclusionsEstat: true, conclusionsError: true, conclusionsFase: true, visibilitat: true } }),
      llegirInforme(params.id, tipus, req.nextUrl.searchParams.get("versioId")),
      proveidorReunions(r.access.espai.id),
    ]);
    const potConfidencial = municipiLevelAtLeast(r.access.permisos["reunions.confidencial"], "VIEW");
    const e = tipus === "PREVIA"
      ? { estat: reunio?.analisiEstat ?? null, error: reunio?.analisiError ?? null, fase: reunio?.analisiFase ?? null }
      : { estat: reunio?.conclusionsEstat ?? null, error: reunio?.conclusionsError ?? null, fase: reunio?.conclusionsFase ?? null };
    let versioTranscripcioActual: number | null = null;
    if (tipus === "CONCLUSIONS") {
      versioTranscripcioActual = (await prisma.municipiReunioGravacio.findUnique({ where: { reunioId: params.id }, select: { versio: true } }))?.versio ?? null;
    }
    return NextResponse.json(
      {
        ...e,
        informe: inf ? { ...inf, contingut: tipus === "CONCLUSIONS" ? filtrarConfidencial(inf.contingut, potConfidencial) : inf.contingut, verificacions: potConfidencial ? inf.verificacions : null } : null,
        versioTranscripcioActual,
        proveidor: prov ? { model: prov.model, extern: prov.extern } : null,
        restringida: reunio?.visibilitat === "RESTRINGIDA",
        potConfidencial,
      },
      { headers: NO_STORE }
    );
  }

  async function POST(req: NextRequest, { params }: Params) {
    const r = await requireReunioApi(params.slug, params.id, "EDIT");
    if (!r.ok) return r.response;
    const body = (await req.json().catch(() => ({}))) as { confirmarProveidorExtern?: boolean };
    const prov = await proveidorReunions(r.access.espai.id);
    if (prov?.extern && r.reunio.visibilitat === "RESTRINGIDA" && !body.confirmarProveidorExtern) {
      return errorResponse(`Aquesta reunió és restringida i s'enviaria a un proveïdor extern (${prov.model}). Confirma-ho per continuar.`, "CONFIRMACIO_REQUERIDA", 409);
    }
    try {
      const acces = accesDossierDe(r.access, r.session.user.id, await accesCorpusSessio(r.session));
      const estat = await iniciarGeneracio(r.access.espai.id, params.id, tipus, r.session.user.id, acces);
      await auditMunicipi(r, req, {
        action: tipus === "PREVIA" ? "MUNICIPI_REUNIO_PREVIA" : "MUNICIPI_REUNIO_CONCLUSIONS", resource: "MunicipiReunio", resourceId: params.id,
        details: { reunioId: params.id, origen: "APP", accio: "generar", proveidorExtern: !!prov?.extern },
      });
      return NextResponse.json({ estat }, { status: 202, headers: NO_STORE });
    } catch (e) {
      return respostaErrorReunio(e);
    }
  }

  return { GET, POST };
}
