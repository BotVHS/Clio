/**
 * Filtres de la llista de decrets (GET /decrets) i del tauler — part pura.
 */

import type { Prisma } from "@prisma/client";
import { CATEGORIA_IDS, IA_ESTATS } from "./municipi-decrets-ia";

/** "YYYY-MM-DD" o "YYYY-MM" → Date (inici o final del dia/mes, UTC). null si no és vàlid. */
export function parseDataFiltre(v: string | null | undefined, mode: "inici" | "fi"): Date | null {
  if (!v) return null;
  const m = v.trim().match(/^(\d{4})-(\d{2})(?:-(\d{2}))?$/);
  if (!m) return null;
  const y = +m[1], mo = +m[2] - 1;
  if (mo < 0 || mo > 11) return null;
  if (m[3]) {
    const d = +m[3];
    const dt = mode === "inici" ? new Date(Date.UTC(y, mo, d)) : new Date(Date.UTC(y, mo, d, 23, 59, 59, 999));
    return Number.isNaN(dt.getTime()) || dt.getUTCMonth() !== mo ? null : dt;
  }
  return mode === "inici" ? new Date(Date.UTC(y, mo, 1)) : new Date(Date.UTC(y, mo + 1, 0, 23, 59, 59, 999));
}

export interface FiltresDecrets {
  q: string;
  categories: string[];
  iaEstat: string | null;
  nomesAlertes: boolean;
  rellevanciaMin: number | null;
  desde: Date | null;
  fins: Date | null;
}

export function parseFiltresDecrets(sp: URLSearchParams): FiltresDecrets {
  const cats = (sp.get("categoria") ?? "")
    .split(",")
    .map((c) => c.trim().toUpperCase())
    .filter((c) => (CATEGORIA_IDS as readonly string[]).includes(c) || c === "SENSE");
  const estat = (sp.get("iaEstat") ?? "").toUpperCase();
  const rel = parseInt(sp.get("rellevanciaMin") ?? "", 10);
  return {
    q: (sp.get("q") ?? "").trim().slice(0, 100),
    categories: Array.from(new Set(cats)).slice(0, 23),
    iaEstat: (IA_ESTATS as readonly string[]).includes(estat) || estat === "SENSE" ? estat : null,
    nomesAlertes: sp.get("alerta") === "1" || sp.get("alerta") === "true",
    rellevanciaMin: Number.isFinite(rel) && rel >= 1 && rel <= 5 ? rel : null,
    desde: parseDataFiltre(sp.get("desde"), "inici"),
    fins: parseDataFiltre(sp.get("fins"), "fi"),
  };
}

/** Condició Prisma per als filtres (sense l'espai). */
export function whereFiltresDecrets(f: FiltresDecrets): Prisma.MunicipiDecretWhereInput[] {
  const and: Prisma.MunicipiDecretWhereInput[] = [];
  if (f.q) {
    and.push({
      OR: [
        { titol: { contains: f.q, mode: "insensitive" } },
        { numero: { contains: f.q, mode: "insensitive" } },
        { resum: { contains: f.q, mode: "insensitive" } },
        { tags: { has: f.q } },
        { temesPrincipals: { has: f.q.toLowerCase() } },
      ],
    });
  }
  if (f.categories.length) {
    const reals = f.categories.filter((c) => c !== "SENSE");
    and.push({ OR: [...(reals.length ? [{ categoria: { in: reals } }] : []), ...(f.categories.includes("SENSE") ? [{ categoria: null }] : [])] });
  }
  if (f.iaEstat) and.push({ iaEstat: f.iaEstat === "SENSE" ? null : f.iaEstat });
  if (f.nomesAlertes) and.push({ numAlertes: { gt: 0 } });
  if (f.rellevanciaMin) and.push({ rellevancia: { gte: f.rellevanciaMin } });
  if (f.desde || f.fins) and.push({ data: { ...(f.desde && { gte: f.desde }), ...(f.fins && { lte: f.fins }) } });
  return and;
}

/** Camps d'un decret a les llistes (MunicipiDecretListItem): sense text, vector ni anàlisis. */
export const SEL_DECRET_LLISTA = {
  id: true, titol: true, numero: true, data: true, ajuntament: true, alcalde: true, resum: true,
  tags: true, temesPrincipals: true, fitxerNom: true, processedAt: true, embeddingAt: true,
  analisiAt: true, createdAt: true, iaEstat: true, iaAt: true, categoria: true, importTotal: true,
  rellevancia: true, numAlertes: true,
} satisfies Prisma.MunicipiDecretSelect;
