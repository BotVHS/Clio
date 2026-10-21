import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { actualitzaInvestigacio, eliminaInvestigacio, obtenirInvestigacio } from "@/lib/investigacio/servei";
import { aturaRastreig } from "@/lib/investigacio/rastreig";
import { zParametres } from "@/lib/investigacio/parametres";

const id = (req: Parameters<typeof segment>[0]) => segment(req, "investigacio");

export const GET = ruta("investigacio", "VIEW", async ({ req }) => obtenirInvestigacio(id(req)));

const zCanvis = z.object({
  nom: z.string().max(200).optional(),
  descripcio: z.string().max(4000).nullable().optional(),
  parametres: zParametres.partial().optional(),
  vista: z.unknown().optional(),
  arxivada: z.boolean().optional(),
});

export const PATCH = ruta("investigacio", "EDIT", async ({ req, body, auditar }) => {
  const d = zCanvis.parse(body);
  const r = await actualitzaInvestigacio(id(req), d);
  if (d.nom !== undefined || d.parametres || d.arxivada !== undefined) await auditar("UPDATE", r.id, { camps: Object.keys(d).filter((k) => k !== "vista") });
  return r;
});

export const DELETE = ruta("investigacio.eliminar", "EDIT", async ({ req, auditar }) => {
  await aturaRastreig(id(req));
  await eliminaInvestigacio(id(req));
  await auditar("DELETE", id(req));
  return { ok: true };
});
