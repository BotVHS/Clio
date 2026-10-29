/**
 * Gestió de les claus MCP i dels accessos OAuth de l'usuari: permisos (abast),
 * caducitat i catàleg d'eines per a la UI (/compte/mcp). NOMÉS servidor.
 */

import { prisma } from "./prisma";
import { buildServer } from "./mcp-servidor";
import { capacitatsUsuari, usuariPotEina, type CapacitatsMcp } from "./mcp-capacitats";
import { AMBITS_MCP, INFO_AMBITS, type AmbitMcp } from "./mcp-cataleg";
import {
  PERMISOS_COMPLETS, esComplet, normalitzarPermisos, permisosAScope, permisosDesats, resumPermisos, scopeAPermisos, type NivellAmbit, type PermisosMcp,
} from "./mcp-permisos";
import type { McpAuthUser } from "./mcp-auth";

export class ClauMcpError extends Error {}

// ─── Catàleg per a la UI ──────────────────────────────────────────────────────

export interface EinaCataleg {
  nom: string;
  titol: string;
  descripcio: string;
  acces: "LECTURA" | "ESCRIPTURA";
  destructiva: boolean;
  /** L'usuari la pot fer servir amb els seus permisos de Clio */
  disponible: boolean;
}

export interface AmbitCataleg {
  id: AmbitMcp;
  label: string;
  descripcio: string;
  municipal: boolean;
  /** Nivell màxim que l'usuari pot donar (els seus permisos de Clio) */
  nivellMaxim: NivellAmbit | null;
  eines: EinaCataleg[];
}

export interface CatalegMcpUsuari {
  ambits: AmbitCataleg[];
  municipis: Array<{ slug: string; nom: string }>;
  totalEines: number;
}

export async function catalegUsuari(user: McpAuthUser): Promise<CatalegMcpUsuari> {
  const capacitats = await capacitatsUsuari(user);
  const { estat } = buildServer({
    auth: { user, apiKeyId: "cataleg", permisos: PERMISOS_COMPLETS, tipus: "CLAU" },
    capacitats: null,
    peticio: { origin: "", ipAddress: null, userAgent: null },
  });
  const ambits: AmbitCataleg[] = AMBITS_MCP.map((id) => {
    const eines = estat.eines
      .filter((e) => e.info && e.info.ambit === id && !e.info.pujada)
      .map((e) => ({
        nom: e.nom,
        titol: e.titol,
        descripcio: e.descripcio,
        acces: e.info!.acces,
        destructiva: !!e.info!.destructiva,
        disponible: usuariPotEina(capacitats, e.info!, id),
      }))
      .sort((a, b) => (a.acces === b.acces ? a.titol.localeCompare(b.titol, "ca") : a.acces === "LECTURA" ? -1 : 1));
    const pot = (acces: "LECTURA" | "ESCRIPTURA") => eines.some((e) => e.acces === acces && e.disponible);
    return {
      ...INFO_AMBITS[id],
      nivellMaxim: pot("ESCRIPTURA") ? "ESCRIPTURA" : pot("LECTURA") ? "LECTURA" : null,
      eines,
    };
  });
  const municipis = await prisma.espaiMunicipal.findMany({
    where: { slug: { in: capacitats.espais } },
    select: { slug: true, nom: true },
    orderBy: { nom: "asc" },
  });
  return { ambits, municipis, totalEines: estat.eines.length };
}

/**
 * Valida uns permisos demanats per l'usuari: format, municipis on és membre.
 * No cal retallar-los als seus permisos de Clio (l'abast només restringeix),
 * però sí rebutjar municipis que no són seus.
 */
export async function validarPermisosUsuari(user: McpAuthUser, raw: unknown, capacitats?: CapacitatsMcp): Promise<PermisosMcp> {
  let p: PermisosMcp;
  try {
    p = normalitzarPermisos(raw);
  } catch (e) {
    throw new ClauMcpError(e instanceof Error ? e.message : "Permisos no vàlids");
  }
  if (p.municipis) {
    if (!p.municipis.length) throw new ClauMcpError("Tria com a mínim un municipi, o «tots els municipis»");
    const c = capacitats ?? (await capacitatsUsuari(user));
    const aliens = p.municipis.filter((s) => !c.espais.includes(s));
    if (aliens.length) throw new ClauMcpError(`No ets membre d'aquests municipis: ${aliens.join(", ")}`);
  }
  return p;
}

/** Caducitat: dies des d'ara (1-730) o null (sense caducitat). */
export function caducitatDeDies(v: unknown): Date | null {
  if (v === null || v === undefined || v === "" || v === 0) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 730) throw new ClauMcpError("La caducitat ha de ser entre 1 i 730 dies, o sense caducitat");
  return new Date(Date.now() + n * 86_400_000);
}

// ─── Serialització ────────────────────────────────────────────────────────────

export interface ClauMcpDto {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  caducada: boolean;
  permisos: PermisosMcp;
  complet: boolean;
  /** Clau anterior a l'abast (sense permisos desats): accés complet */
  anterior: boolean;
  resum: string;
  permisosAt: string | null;
}

export function serialitzarClau(k: {
  id: string; name: string; keyPrefix: string; createdAt: Date; lastUsedAt: Date | null; revokedAt: Date | null; expiresAt: Date | null; permisos: unknown; permisosAt: Date | null;
}): ClauMcpDto {
  const permisos = permisosDesats(k.permisos);
  return {
    id: k.id,
    name: k.name,
    keyPrefix: k.keyPrefix,
    createdAt: k.createdAt.toISOString(),
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    revokedAt: k.revokedAt?.toISOString() ?? null,
    expiresAt: k.expiresAt?.toISOString() ?? null,
    caducada: !!k.expiresAt && k.expiresAt.getTime() < Date.now(),
    permisos,
    complet: esComplet(permisos),
    anterior: k.permisos === null || k.permisos === undefined,
    resum: resumPermisos(permisos),
    permisosAt: k.permisosAt?.toISOString() ?? null,
  };
}

export const SEL_CLAU = {
  id: true, name: true, keyPrefix: true, createdAt: true, lastUsedAt: true, revokedAt: true, expiresAt: true, permisos: true, permisosAt: true,
} as const;

export interface AccesOAuthDto {
  id: string;
  createdAt: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string | null;
  client: { id: string; clientName: string | null };
  permisos: PermisosMcp;
  complet: boolean;
  resum: string;
}

export function serialitzarAccesOAuth(g: {
  id: string; createdAt: Date; accessTokenExpiresAt: Date; refreshTokenExpiresAt: Date | null; scope: string | null; client: { id: string; clientName: string | null };
}): AccesOAuthDto {
  const permisos = scopeAPermisos(g.scope);
  return {
    id: g.id,
    createdAt: g.createdAt.toISOString(),
    accessTokenExpiresAt: g.accessTokenExpiresAt.toISOString(),
    refreshTokenExpiresAt: g.refreshTokenExpiresAt?.toISOString() ?? null,
    client: g.client,
    permisos,
    complet: esComplet(permisos),
    resum: resumPermisos(permisos),
  };
}

/** `scope` OAuth a desar per a uns permisos (conserva els scopes no-Clio del client, p. ex. "mcp"). */
export function scopeAmbPermisos(scopeAnterior: string | null | undefined, p: PermisosMcp): string {
  const altres = (scopeAnterior ?? "").split(/\s+/).filter((s) => s && !s.startsWith("clio:"));
  return [...altres, permisosAScope(p)].filter(Boolean).join(" ");
}
