import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { TIPUS_MARCA, afegeixMarca, llistaMarques, treuMarca } from "@/lib/investigacio/servei";

export const GET = ruta("investigacio", "VIEW", async ({ req }) => llistaMarques(segment(req, "investigacio")));

const zMarca = z.object({
  entitatIds: z.array(z.string().min(1)).min(1).max(500),
  tipus: z.enum(TIPUS_MARCA),
  nota: z.string().max(4000).nullish(),
  /** Visible a totes les investigacions (p.ex. «càrrec públic») */
  global: z.boolean().optional(),
});

export const POST = ruta("investigacio", "EDIT", async ({ req, body, user, auditar }) => {
  const id = segment(req, "investigacio");
  const d = zMarca.parse(body);
  for (const entitatId of d.entitatIds) await afegeixMarca({ entitatId, investigacioId: d.global ? null : id, tipus: d.tipus, nota: d.nota, userId: user.id });
  await auditar("MARCA", id, { tipus: d.tipus, n: d.entitatIds.length });
  return { ok: true };
});

const zTreu = z.object({ id: z.string().optional(), entitatIds: z.array(z.string()).max(500).optional(), tipus: z.enum(TIPUS_MARCA).optional(), global: z.boolean().optional() });

export const DELETE = ruta("investigacio", "EDIT", async ({ req, body }) => {
  const inv = segment(req, "investigacio");
  const d = zTreu.parse(body ?? {});
  let n = 0;
  if (d.id) n += await treuMarca({ id: d.id });
  for (const entitatId of d.entitatIds ?? []) n += await treuMarca({ entitatId, investigacioId: d.global ? null : inv, tipus: d.tipus });
  return { esborrades: n };
});
