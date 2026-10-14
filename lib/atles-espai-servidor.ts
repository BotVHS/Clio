/**
 * Atles dins d'un espai municipal — accés i context (NOMÉS servidor).
 */

import type { Role } from "@prisma/client";
import { errorResponse } from "./api-utils";
import { requireMunicipiApi, canMunicipi, type MunicipiAccess } from "./municipi-access";
import type { PermLevel } from "./municipi-permissions";
import { arbreAtles } from "./atles-access";
import { abastEspai, permisosAtlesDeEspai } from "./atles-espai";
import type { ContextEspaiAtles } from "./atles-espai-context";
import { idMunicipi } from "./atles-ambits";

type Resultat = { ok: true; ctx: ContextEspaiAtles; access: MunicipiAccess } | { ok: false; response: Response };

/**
 * Comprova l'accés a l'Atles de l'espai `slug` (permís d'espai `atles` ≥ `min`) i
 * construeix el context: permisos de l'espai i abast limitat al municipi vinculat.
 */
export async function contextAtlesEspai(slug: string, min: PermLevel = "VIEW"): Promise<Resultat> {
  const r = await requireMunicipiApi(slug, "atles", min);
  if (!r.ok) return r;
  const { access, session } = r;
  const ine = access.espai.municipiIne;
  if (!ine) return { ok: false, response: errorResponse("Aquest espai encara no està vinculat a cap municipi de l'Atles", "NO_VINCULAT", 409) };
  const { arbre } = await arbreAtles();
  const abast = abastEspai(arbre, ine, canMunicipi(access, "atles", "EDIT"));
  if (!abast) return { ok: false, response: errorResponse("El municipi vinculat no existeix a l'Atles", "NO_VINCULAT", 409) };
  return {
    ok: true,
    access,
    ctx: {
      session,
      userId: session.user.id,
      email: session.user.email ?? null,
      role: session.user.role as Role,
      perm: permisosAtlesDeEspai(access.permisos),
      abast,
      espai: { id: access.espai.id, slug: access.espai.slug, nom: access.espai.nom, municipiIne: ine },
    },
  };
}

export const ambitDeEspai = (ine: string) => idMunicipi(ine);
