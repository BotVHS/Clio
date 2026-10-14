import { NextRequest } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { resolRutaEspai } from "@/lib/atles-espai";
import { contextAtlesEspai } from "@/lib/atles-espai-servidor";
import { executaAmbEspai } from "@/lib/atles-espai-context";
import * as mapa from "@/app/api/atles/mapa/route";
import * as ambits from "@/app/api/atles/ambits/route";
import * as ambit from "@/app/api/atles/ambits/[id]/route";
import * as implantacio from "@/app/api/atles/ambits/[id]/implantacio/route";
import * as historial from "@/app/api/atles/ambits/[id]/historial/route";
import * as fills from "@/app/api/atles/ambits/[id]/fills/route";
import * as organs from "@/app/api/atles/organs/route";
import * as organ from "@/app/api/atles/organs/[id]/route";
import * as organCarrecs from "@/app/api/atles/organs/[id]/carrecs/route";
import * as organOrganigrama from "@/app/api/atles/organs/[id]/organigrama/route";
import * as carrecs from "@/app/api/atles/carrecs/route";
import * as carrec from "@/app/api/atles/carrecs/[id]/route";
import * as persones from "@/app/api/atles/persones/route";
import * as persona from "@/app/api/atles/persones/[id]/route";
import * as personaContacte from "@/app/api/atles/persones/[id]/contacte/route";
import * as eleccions from "@/app/api/atles/eleccions/route";
import * as calendari from "@/app/api/atles/calendari/route";
import * as configuracio from "@/app/api/atles/configuracio/route";
import * as candidatures from "@/app/api/atles/candidatures/route";
import * as candidatura from "@/app/api/atles/candidatures/[id]/route";
import * as candidats from "@/app/api/atles/candidatures/[id]/candidats/route";
import * as simulador from "@/app/api/atles/simulador/route";
import * as necessitats from "@/app/api/atles/necessitats/route";
import * as regidors from "@/app/api/atles/regidors/route";
import * as regidor from "@/app/api/atles/regidors/[id]/route";
import * as regidorsSincronitza from "@/app/api/atles/regidors/sincronitza/route";
import * as objectius from "@/app/api/atles/objectius/route";
import * as objectiu from "@/app/api/atles/objectius/[id]/route";
import * as activitats from "@/app/api/atles/activitats/route";
import * as activitat from "@/app/api/atles/activitats/[id]/route";
import * as recomptes from "@/app/api/atles/recomptes/route";
import * as alertes from "@/app/api/atles/alertes/route";
import * as alertesGestio from "@/app/api/atles/alertes/gestio/route";

export const dynamic = "force-dynamic";

type Gestor = (req: NextRequest, ctx: { params: Record<string, string> }) => Promise<Response> | Response;

/** Mòduls de /api/atles/** per patró de lib/atles-espai.ts (RUTES_ESPAI). */
const MODULS: Record<string, Partial<Record<string, unknown>>> = {
  mapa, ambits, "ambits/:id": ambit, "ambits/:id/implantacio": implantacio, "ambits/:id/historial": historial, "ambits/:id/fills": fills,
  organs, "organs/:id": organ, "organs/:id/carrecs": organCarrecs, "organs/:id/organigrama": organOrganigrama,
  carrecs, "carrecs/:id": carrec,
  persones, "persones/:id": persona, "persones/:id/contacte": personaContacte,
  eleccions, calendari, configuracio,
  candidatures, "candidatures/:id": candidatura, "candidatures/:id/candidats": candidats, simulador, necessitats,
  regidors, "regidors/:id": regidor, "regidors/sincronitza": regidorsSincronitza,
  objectius, "objectius/:id": objectiu,
  activitats, "activitats/:id": activitat,
  recomptes, alertes, "alertes/gestio": alertesGestio,
};

/**
 * /api/municipi/[slug]/atles/** — l'API de l'Atles amb l'abast de l'espai municipal:
 * mateixos gestors i validacions que /api/atles/**, però amb els permisos de l'espai
 * (`atles`, `atles.contactes`) i l'abast limitat al municipi vinculat (i, a Barcelona,
 * als seus districtes i barris). Les accions queden auditades igual que a l'Atles.
 */
async function despatxa(req: NextRequest, { params }: { params: { slug: string; ruta: string[] } }): Promise<Response> {
  const metode = req.method.toUpperCase();
  const ruta = resolRutaEspai(params.ruta ?? [], metode);
  if (ruta === null) return errorResponse("Ruta no trobada", "NOT_FOUND", 404);
  if (ruta === "METODE") return errorResponse("Mètode no permès", "METHOD_NOT_ALLOWED", 405);
  const gestor = MODULS[ruta.patro]?.[metode] as Gestor | undefined;
  if (!gestor) return errorResponse("Ruta no trobada", "NOT_FOUND", 404);

  const c = await contextAtlesEspai(params.slug, "VIEW");
  if (!c.ok) return c.response;

  // Mateixa petició, amb l'URL de l'Atles (els gestors llegeixen req.nextUrl.searchParams)
  const url = new URL(req.url);
  url.pathname = `/api/atles/${params.ruta.map(encodeURIComponent).join("/")}`;
  const init: RequestInit & { duplex?: "half" } = { method: req.method, headers: req.headers };
  if (metode !== "GET" && metode !== "HEAD") {
    init.body = req.body;
    init.duplex = "half";
  }
  const peticio = new NextRequest(url, init as ConstructorParameters<typeof NextRequest>[1]);
  return executaAmbEspai(c.ctx, () => Promise.resolve(gestor(peticio, { params: ruta.params })));
}

export const GET = despatxa;
export const POST = despatxa;
export const PATCH = despatxa;
export const PUT = despatxa;
export const DELETE = despatxa;
