import { z } from "zod";
import { ruta, segment } from "@/lib/investigacio/api";
import { llistaSuggeriments } from "@/lib/investigacio/servei";
import { recalculaDuplicatsInvestigacio } from "@/lib/investigacio/rastreig";
import { fusiona, rebutjaSuggeriment, separa } from "@/lib/investigacio/identitats";

export const GET = ruta("investigacio", "VIEW", async ({ req }) => llistaSuggeriments(segment(req, "investigacio")));

const zAccio = z.discriminatedUnion("accio", [
  z.object({ accio: z.literal("recalcula") }),
  z.object({ accio: z.literal("fusiona"), entitatIds: z.array(z.string().min(1)).min(2).max(50) }),
  z.object({ accio: z.literal("separa"), entitatId: z.string().min(1) }),
  z.object({ accio: z.literal("rebutja"), suggerimentId: z.string().min(1) }),
]);

export const POST = ruta("investigacio", "EDIT", async ({ req, body, user, auditar }) => {
  const id = segment(req, "investigacio");
  const d = zAccio.parse(body);
  if (d.accio === "recalcula") return recalculaDuplicatsInvestigacio(id);
  if (d.accio === "fusiona") {
    const identitatId = await fusiona(d.entitatIds, { metode: "MANUAL", confianca: 1, userId: user.id });
    await auditar("FUSIO", id, { entitatIds: d.entitatIds, identitatId });
    return { identitatId };
  }
  if (d.accio === "separa") {
    await separa(d.entitatId, user.id);
    await auditar("SEPARACIO", id, { entitatId: d.entitatId });
    return { ok: true };
  }
  await rebutjaSuggeriment(d.suggerimentId, user.id);
  return { ok: true };
});
