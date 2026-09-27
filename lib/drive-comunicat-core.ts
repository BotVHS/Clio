/**
 * Comunicats de premsa: màquina d'estats i validacions (part pura, sense BD).
 * La part amb BD és a lib/drive-comunicat.ts. Testejat a
 * __tests__/drive-comunicat.test.ts.
 *
 *   ESBORRANY ──► APROVAT ──► EMBARGAT ──► PUBLICAT ──► RETIRAT
 *       ▲            │  └──────────────────────▲            │
 *       └────────────┘ (tornar a esborrany)                 │
 *       └───────────────────────────────────────────────────┘ (reobrir)
 *
 *  - APROVAT requereix canManage (propietari) o admin.
 *  - EMBARGAT requereix una data futura (embargoFins): l'enllaç públic es crea
 *    o s'actualitza amb actiuDes = embargoFins. Canviar la data d'un comunicat
 *    ja embargat és una transició EMBARGAT → EMBARGAT.
 *  - PUBLICAT fa accessible l'enllaç públic de seguida (actiuDes = null). El cron
 *    fa EMBARGAT → PUBLICAT quan arriba embargoFins.
 *  - Sortir d'EMBARGAT cap enrere (APROVAT/ESBORRANY) o retirar el comunicat
 *    elimina l'enllaç públic de lectura del node.
 */

export const COMUNICAT_ESTATS = ["ESBORRANY", "APROVAT", "EMBARGAT", "PUBLICAT", "RETIRAT"] as const;
export type ComunicatEstat = (typeof COMUNICAT_ESTATS)[number];

export function isComunicatEstat(v: unknown): v is ComunicatEstat {
  return typeof v === "string" && (COMUNICAT_ESTATS as readonly string[]).includes(v);
}

export const COMUNICAT_LABEL: Record<ComunicatEstat, string> = {
  ESBORRANY: "Esborrany",
  APROVAT: "Aprovat",
  EMBARGAT: "Embargat",
  PUBLICAT: "Publicat",
  RETIRAT: "Retirat",
};

/** Transicions permeses (origen → destins). */
export const TRANSICIONS: Record<ComunicatEstat, readonly ComunicatEstat[]> = {
  ESBORRANY: ["APROVAT", "RETIRAT"],
  APROVAT: ["ESBORRANY", "EMBARGAT", "PUBLICAT", "RETIRAT"],
  EMBARGAT: ["EMBARGAT", "APROVAT", "PUBLICAT", "RETIRAT"],
  PUBLICAT: ["RETIRAT"],
  RETIRAT: ["ESBORRANY"],
};

/** Màxim d'anticipació d'un embargament (1 any). */
export const MAX_EMBARGO_MS = 366 * 24 * 60 * 60 * 1000;

export interface ComunicatActor {
  isAdmin: boolean;
  canEdit: boolean;
  canManage: boolean;
}

export type TransitionPlan =
  | {
      ok: true;
      to: ComunicatEstat;
      embargoFins: Date | null;
      /** Què cal fer amb l'enllaç públic de lectura del node */
      share: "none" | "embargo" | "publish" | "remove";
    }
  | { ok: false; status: 400 | 403 | 409; error: string };

/**
 * Decideix si una transició és vàlida i què implica. `from` = null si el node
 * encara no té comunicat (equival a ESBORRANY).
 */
export function planTransition(
  from: ComunicatEstat | null,
  to: unknown,
  embargoInput: unknown,
  actor: ComunicatActor,
  now: number = Date.now()
): TransitionPlan {
  if (!isComunicatEstat(to)) return { ok: false, status: 400, error: "Estat invàlid" };
  if (!actor.canEdit && !actor.isAdmin) return { ok: false, status: 403, error: "Sense permisos" };
  const origen: ComunicatEstat = from ?? "ESBORRANY";

  // Crear o deixar un comunicat en esborrany: n'hi ha prou amb poder editar
  if (to === "ESBORRANY" && origen === "ESBORRANY") {
    return { ok: true, to, embargoFins: null, share: "none" };
  }
  if (!TRANSICIONS[origen].includes(to)) {
    return { ok: false, status: 409, error: `No es pot passar de ${COMUNICAT_LABEL[origen]} a ${COMUNICAT_LABEL[to]}` };
  }

  // Aprovar, embargar, publicar i retirar toquen l'enllaç públic → propietari o admin
  const needsManage = to !== "ESBORRANY";
  if (needsManage && !actor.canManage && !actor.isAdmin) {
    return { ok: false, status: 403, error: "Només el propietari o un administrador pot aprovar o publicar el comunicat" };
  }

  if (to === "EMBARGAT") {
    const d = parseEmbargo(embargoInput, now);
    if (!d.ok) return { ok: false, status: 400, error: d.error };
    return { ok: true, to, embargoFins: d.value, share: "embargo" };
  }
  if (to === "PUBLICAT") return { ok: true, to, embargoFins: null, share: "publish" };
  if (to === "RETIRAT") return { ok: true, to, embargoFins: null, share: origen === "ESBORRANY" ? "none" : "remove" };
  // APROVAT / ESBORRANY des d'un estat posterior
  return { ok: true, to, embargoFins: null, share: origen === "EMBARGAT" ? "remove" : "none" };
}

export function parseEmbargo(
  input: unknown,
  now: number = Date.now()
): { ok: true; value: Date } | { ok: false; error: string } {
  if (typeof input !== "string" && typeof input !== "number") {
    return { ok: false, error: "Cal indicar la data de fi de l'embargament" };
  }
  const d = new Date(input);
  if (isNaN(d.getTime())) return { ok: false, error: "Data d'embargament invàlida" };
  if (d.getTime() <= now) return { ok: false, error: "La data d'embargament ha de ser futura" };
  if (d.getTime() - now > MAX_EMBARGO_MS) return { ok: false, error: "L'embargament no pot superar un any" };
  return { ok: true, value: d };
}

/** Temps restant fins a una data en text curt ("2 d 3 h", "5 min", "40 s"). */
export function formatRestant(until: Date | string | number, now: number = Date.now()): string {
  let s = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60); s -= m * 60;
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s} s`;
  return `${s} s`;
}

/** true si l'enllaç encara està embargat. */
export function isEmbargoed(actiuDes: Date | string | null | undefined, now: number = Date.now()): boolean {
  if (!actiuDes) return false;
  const t = new Date(actiuDes).getTime();
  return !isNaN(t) && t > now;
}

// ─── Mitjà (kit de premsa) ────────────────────────────────────────────────────

export const MITJA_MAX = 80;

/** Normalitza el nom del mitjà (espais, longitud, caràcters de control). null = invàlid. */
export function normalizeMitja(input: unknown): string | null {
  if (typeof input !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const t = input.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 2) return null;
  return t.slice(0, MITJA_MAX);
}
