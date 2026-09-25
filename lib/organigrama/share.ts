/**
 * Enllaços públics d'organigrames: generació de tokens i sanejament del
 * contingut que es mostra sense sessió.
 */

import { randomBytes } from "crypto";

export const SHARE_MAX_DAYS = 90;

export function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}

const CONTACT_FIELDS = ["email", "telefon", "notes"] as const;

/**
 * Prepara el document per a l'enllaç públic: sempre treu els enllaços a altres
 * organigrames (són privats) i, si cal, les dades de contacte i les notes.
 */
export function sanitizeForPublic(dades: unknown, ocultaDades: boolean): unknown {
  if (!dades || typeof dades !== "object") return dades;
  const doc = dades as { nodes?: { data?: Record<string, unknown> }[] };
  return {
    ...doc,
    nodes: (doc.nodes ?? []).map((n) => {
      const data = { ...(n.data ?? {}) };
      delete data.linkedDiagramId;
      if (ocultaDades) for (const f of CONTACT_FIELDS) delete data[f];
      return { ...n, data };
    }),
  };
}
