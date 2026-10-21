import { ruta } from "@/lib/investigacio/api";
import { estatClient } from "@/lib/investigacio/datoscif";
import { estatPont } from "@/lib/investigacio/pont";

// GET /api/investigacio/estat — estat de la connexió amb datoscif i del pont local
export const GET = ruta("investigacio", "VIEW", async () => ({ client: estatClient(), pont: estatPont() }));
