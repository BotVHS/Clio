/**
 * Atles dins d'un espai municipal — context de la petició (NOMÉS servidor).
 *
 * Les rutes /api/municipi/[slug]/atles/** reutilitzen els gestors de /api/atles/**
 * executant-los dins d'aquest context: `guarda()` (lib/atles-api.ts) hi troba els
 * permisos i l'abast de l'espai (limitat al municipi vinculat) en lloc dels globals.
 * Només el codi del servidor pot establir el context; cap capçalera ni paràmetre del
 * client no hi influeix.
 */

import { AsyncLocalStorage } from "node:async_hooks";
import type { Session } from "next-auth";
import type { Role } from "@prisma/client";
import type { AbastAtles } from "./atles-ambits";
import type { PermisosAtlesEfectius } from "./atles-privacitat";

export interface ContextEspaiAtles {
  session: Session;
  userId: string;
  email: string | null;
  role: Role;
  perm: PermisosAtlesEfectius;
  abast: AbastAtles;
  espai: { id: string; slug: string; nom: string; municipiIne: string };
}

const CLAU = Symbol.for("clio.atles.espai.als");
const g = globalThis as unknown as Record<symbol, AsyncLocalStorage<ContextEspaiAtles> | undefined>;
const als: AsyncLocalStorage<ContextEspaiAtles> = g[CLAU] ?? (g[CLAU] = new AsyncLocalStorage<ContextEspaiAtles>());

export function executaAmbEspai<T>(ctx: ContextEspaiAtles, fn: () => Promise<T>): Promise<T> {
  return als.run(ctx, fn);
}

export function contextEspaiActiu(): ContextEspaiAtles | undefined {
  return als.getStore();
}
