/** Atles — vista d'una elecció (contracte). */
import type { Prisma } from "@prisma/client";
import { reglaParitat } from "./atles-candidatura";
import type { AtlesEleccio } from "./atles-contracte";

export function vistaEleccio(e: { id: string; tipus: AtlesEleccio["tipus"]; nom: string; data: Date; dataConvocatoria: Date | null; activa: boolean; reglaParitat: Prisma.JsonValue; calendari: Prisma.JsonValue; diadEleccioId: string | null; notes: string | null; _count?: { candidatures: number } }): AtlesEleccio {
  return {
    id: e.id,
    tipus: e.tipus,
    nom: e.nom,
    data: e.data.toISOString().slice(0, 10),
    dataConvocatoria: e.dataConvocatoria ? e.dataConvocatoria.toISOString().slice(0, 10) : null,
    activa: e.activa,
    reglaParitat: reglaParitat(e.reglaParitat),
    calendari: e.calendari && typeof e.calendari === "object" && !Array.isArray(e.calendari) ? (e.calendari as Record<string, unknown>) : null,
    diadEleccioId: e.diadEleccioId,
    notes: e.notes,
    candidatures: e._count?.candidatures ?? 0,
  };
}

