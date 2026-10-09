/**
 * Base de Coneixement i preparador de mocions — utilitats de les rutes de l'API. NOMÉS servidor.
 */

import type { Session } from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { canMunicipi, type MunicipiAccess } from "./municipi-access";
import { accesCorpusSessio } from "./municipi-preparacio-access";
import { FONT_CERCA_INFO, FONTS_CERCA } from "./municipi-cerca-universal";
import type { AccesMocio } from "./municipi-mocions-server";
import type { AccesCorpus } from "./municipi-preparacio-corpus";

/** Fonts municipals i programa electoral que pot veure l'usuari (segons el seu rol a l'espai). */
export function accesMocioEspai(access: MunicipiAccess, corpus: AccesCorpus): AccesMocio {
  return {
    corpus,
    fonts: FONTS_CERCA.filter((f) => canMunicipi(access, FONT_CERCA_INFO[f].permis, "VIEW")),
    programa: canMunicipi(access, "programa", "VIEW"),
    coneixement: canMunicipi(access, "coneixement", "VIEW"),
  };
}

export async function accesMocioSessio(session: Session, access: MunicipiAccess): Promise<AccesMocio> {
  return accesMocioEspai(access, await accesCorpusSessio(session));
}

/** Resposta de descàrrega d'un fitxer (l'auditoria la fa la ruta). */
export function respostaFitxer(req: NextRequest, f: { nom: string; mimeType: string; buffer: Buffer }): NextResponse {
  const ascii = f.nom.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "_") || "document";
  const inline = req.nextUrl.searchParams.get("inline") === "1" && f.mimeType === "application/pdf";
  return new NextResponse(new Uint8Array(f.buffer), {
    headers: {
      "Content-Type": f.mimeType,
      "Content-Length": String(f.buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.nom)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

export const NO_STORE = { "Cache-Control": "private, no-store" } as const;
