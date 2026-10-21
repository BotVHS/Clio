import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { afegeixEntitats, ocultaEntitats } from "@/lib/investigacio/servei";

const zAfegir = z.object({
  entitats: z.array(z.object({ slug: z.string().min(1), nom: z.string().min(1), tipus: z.enum(["EMPRESA", "PERSONA"]) })).min(1).max(100),
  profunditat: z.number().int().min(1).max(50).nullable().optional(),
  explorar: z.boolean().optional(),
});

// POST — afegeix entitats de datoscif a la investigació (i les explora)
export const POST = ruta("investigacio", "EDIT", async ({ req, body, user, auditar }) => {
  const id = segment(req, "investigacio");
  const d = zAfegir.parse(body);
  const r = await afegeixEntitats(id, d.entitats, { ...d, userId: user.id });
  await auditar("AFEGIR", id, { slugs: d.entitats.map((e) => e.slug) });
  return r;
});

const zOcult = z.object({ entitatIds: z.array(z.string().min(1)).min(1).max(5000), ocult: z.boolean() });

// PATCH — amaga o mostra nodes
export const PATCH = ruta("investigacio", "EDIT", async ({ req, body }) => {
  const d = zOcult.parse(body);
  return { canvis: await ocultaEntitats(segment(req, "investigacio"), d.entitatIds, d.ocult) };
});
