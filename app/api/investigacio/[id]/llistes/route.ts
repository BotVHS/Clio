import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { encreuaLlistes, marcaCoincidencies } from "@/lib/investigacio/servei";

// GET — coincidències de la investigació amb les llistes de referència (?llistes=id1,id2)
export const GET = ruta("investigacio", "VIEW", async ({ req }) => {
  const l = req.nextUrl.searchParams.get("llistes");
  return encreuaLlistes(segment(req, "investigacio"), l ? l.split(",").filter(Boolean) : undefined);
});

// POST — marca les coincidències segures (adjudicatari / càrrec públic)
export const POST = ruta("investigacio", "EDIT", async ({ req, body, user, auditar }) => {
  const id = segment(req, "investigacio");
  const d = z.object({ llistaIds: z.array(z.string()).optional() }).parse(body ?? {});
  const r = await marcaCoincidencies(id, d.llistaIds, user.id);
  await auditar("ENCREUAMENT", id, r);
  return r;
});
