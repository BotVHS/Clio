import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { estatRastreig } from "@/lib/investigacio/servei";
import { aturaRastreig, iniciaRastreig } from "@/lib/investigacio/rastreig";
import { zParametres } from "@/lib/investigacio/parametres";
import { estatClient } from "@/lib/investigacio/datoscif";

// GET — estat del rastreig (la UI el consulta cada pocs segons)
export const GET = ruta("investigacio", "VIEW", async ({ req }) => ({ ...(await estatRastreig(segment(req, "investigacio"))), client: estatClient() }));

const zInici = z.object({
  /** Entitats des d'on explorar (per defecte, l'origen) */
  arrels: z.array(z.string().min(1)).max(200).optional(),
  /** Nivells; null = il·limitat */
  profunditat: z.number().int().min(1).max(50).nullable().optional(),
  parametres: zParametres.partial().optional(),
});

// POST — inicia, reprèn o amplia el rastreig («expandir des d'aquí»)
export const POST = ruta("investigacio", "EDIT", async ({ req, body, user, auditar }) => {
  const id = segment(req, "investigacio");
  const d = zInici.parse(body ?? {});
  const rastreigId = await iniciaRastreig(id, { ...d, userId: user.id });
  await auditar("RASTREIG", id, { arrels: d.arrels?.length ?? 0, profunditat: d.profunditat ?? null });
  return { rastreigId };
});

// DELETE — atura el rastreig
export const DELETE = ruta("investigacio", "EDIT", async ({ req }) => {
  await aturaRastreig(segment(req, "investigacio"));
  return { ok: true };
});
