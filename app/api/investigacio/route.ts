import { z } from "zod";
import { ruta } from "@/lib/investigacio/api";
import { creaInvestigacio, llistaInvestigacions } from "@/lib/investigacio/servei";
import { zParametres } from "@/lib/investigacio/parametres";

// GET /api/investigacio — investigacions (?arxivades=1)
export const GET = ruta("investigacio", "VIEW", async ({ req }) => llistaInvestigacions({ arxivades: req.nextUrl.searchParams.get("arxivades") === "1" }));

const zNova = z.object({
  nom: z.string().max(200).nullish(),
  descripcio: z.string().max(4000).nullish(),
  origen: z.object({ slug: z.string().min(1).max(300), nom: z.string().min(1).max(300), tipus: z.enum(["EMPRESA", "PERSONA"]) }),
  parametres: zParametres.partial().optional(),
  iniciar: z.boolean().optional(),
});

// POST /api/investigacio — crea una investigació i comença el rastreig
export const POST = ruta("investigacio", "EDIT", async ({ body, user, auditar }) => {
  const d = zNova.parse(body);
  const r = await creaInvestigacio({ ...d, userId: user.id });
  await auditar("CREATE", r.id, { origen: d.origen.slug, parametres: d.parametres ?? null });
  return r;
});
