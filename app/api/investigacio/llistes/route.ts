import { z } from "zod";
import { ruta } from "@/lib/investigacio/api";
import { eliminaLlista, importaLlista, llistaLlistes } from "@/lib/investigacio/servei";

export const GET = ruta("investigacio", "VIEW", async () => llistaLlistes());

const zLlista = z.object({
  nom: z.string().min(1).max(200),
  tipus: z.enum(["POLITICS", "ADJUDICATARIS", "ALTRES"]),
  font: z.string().max(500).nullish(),
  elements: z.array(z.object({
    nom: z.string().min(1).max(300),
    cif: z.string().max(20).nullish(),
    detall: z.string().max(1000).nullish(),
    organisme: z.string().max(300).nullish(),
    importEur: z.number().finite().nullish(),
    desde: z.string().max(20).nullish(),
    fins: z.string().max(20).nullish(),
  })).min(1).max(20000),
});

export const POST = ruta("investigacio.llistes", "EDIT", async ({ body, user, auditar }) => {
  const d = zLlista.parse(body);
  const r = await importaLlista({ ...d, userId: user.id });
  await auditar("LLISTA_IMPORT", r.id, { tipus: d.tipus, elements: r.elements });
  return r;
});

export const DELETE = ruta("investigacio.llistes", "EDIT", async ({ req, auditar }) => {
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return { ok: false };
  await eliminaLlista(id);
  await auditar("LLISTA_DELETE", id);
  return { ok: true };
});
