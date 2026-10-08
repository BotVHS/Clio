import { NextRequest, NextResponse } from "next/server";
import { ambActor, respostaError } from "@/lib/programa/api";
import { ProgramaError, crearElementsLot, type CrearElementInput } from "@/lib/programa/servei";

type Params = { params: { slug: string; programaId: string } };

/**
 * Crea diversos elements alhora. Si `origenIA` és present, els elements provenen
 * d'una operació de l'assistent IA: l'actor actua amb via "IA" (els compromisos
 * queden PENDENTS de revisió) i es desa la procedència a `origenDetall`.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const body = (await req.json().catch(() => null)) as { items?: unknown; origenIA?: unknown } | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) return respostaError(new ProgramaError("Cos de la petició no vàlid", "BAD_INPUT"));
  const origenIA = typeof body.origenIA === "string" && body.origenIA.trim() ? body.origenIA.trim().slice(0, 80) : null;
  return ambActor(
    req,
    params.slug,
    "VIEW",
    async (actor) => {
      if (!Array.isArray(body.items)) throw new ProgramaError("Cal una llista 'items'", "BAD_INPUT");
      const items = (body.items as unknown[]).map((it) => {
        if (!it || typeof it !== "object") throw new ProgramaError("Element no vàlid a la llista", "BAD_INPUT");
        const { fitxer: _f, origenDetall: _o, ...resta } = it as CrearElementInput;
        void _f; void _o;
        return { ...resta, ...(origenIA ? { origenDetall: `Assistent IA · ${origenIA}` } : {}) } as CrearElementInput;
      });
      return NextResponse.json(await crearElementsLot(actor, params.programaId, items), { status: 201 });
    },
    origenIA ? { via: "IA" } : {}
  );
}
