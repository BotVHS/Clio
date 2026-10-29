/**
 * Què pot fer un usuari a Clio, resumit per àmbit MCP, per decidir quines eines
 * MCP veu (lib/mcp-registre.ts). NOMÉS servidor.
 *
 * És una optimització de context per a la IA, NO el control d'accés: cada eina
 * continua comprovant els permisos exactes (espai, recurs, nivell) quan s'executa.
 * Per això, si el càlcul falla, no s'amaga cap eina.
 *
 * Cache curta en memòria (30 s per usuari): cada petició MCP crea un servidor nou.
 */

import { prisma } from "./prisma";
import { getEffectivePermissions } from "./permissions";
import { rolPermisos } from "./municipi-db";
import { fullMunicipiPermisos, municipiLevelAtLeast } from "./municipi-permissions";
import type { PermLevel } from "./permissions-catalog";
import type { AmbitMcp, InfoEina } from "./mcp-cataleg";
import type { McpAuthUser } from "./mcp-auth";

export interface CapacitatsMcp {
  /** Nivell màxim de cada permís municipal entre els espais actius on és membre */
  municipal: Record<string, PermLevel>;
  /** Slugs dels espais on és membre (o tots, per als MASTER) */
  espais: string[];
  global: Record<string, PermLevel>;
  clioAdmin: boolean;
}

const TTL_MS = 30_000;
const cache = new Map<string, { at: number; c: CapacitatsMcp }>();

function max(a: PermLevel | undefined, b: PermLevel | undefined): PermLevel {
  const ordre: Record<PermLevel, number> = { NONE: 0, VIEW: 1, EDIT: 2 };
  return ordre[a ?? "NONE"] >= ordre[b ?? "NONE"] ? (a ?? "NONE") : (b ?? "NONE");
}

export async function capacitatsUsuari(user: McpAuthUser): Promise<CapacitatsMcp> {
  const c = cache.get(user.id);
  if (c && Date.now() - c.at < TTL_MS) return c.c;

  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
  const role = u?.role ?? user.role;
  const municipiOnly = u?.municipiOnly ?? false;
  const esAdmin = (role === "ADMIN" || role === "MASTER") && !municipiOnly;
  const esMaster = role === "MASTER" && !municipiOnly;

  const [global, membres] = await Promise.all([
    municipiOnly ? Promise.resolve({} as Record<string, PermLevel>) : getEffectivePermissions(user.id, role),
    prisma.municipiMembre.findMany({
      where: { userId: user.id, espai: { actiu: true } },
      select: { espai: { select: { slug: true } }, rol: { select: { sistema: true, permisos: true } } },
    }),
  ]);

  const municipal: Record<string, PermLevel> = {};
  for (const m of membres) for (const [k, v] of Object.entries(rolPermisos(m.rol))) municipal[k] = max(municipal[k], v);
  let espais = membres.map((m) => m.espai.slug);
  if (esMaster) {
    Object.assign(municipal, fullMunicipiPermisos());
    espais = (await prisma.espaiMunicipal.findMany({ where: { actiu: true }, select: { slug: true } })).map((e) => e.slug);
  }

  const r: CapacitatsMcp = { municipal, espais, global, clioAdmin: esAdmin };
  cache.set(user.id, { at: Date.now(), c: r });
  if (cache.size > 2000) cache.delete(cache.keys().next().value as string);
  return r;
}

/** Clau de permís municipal de cada àmbit (null = no és municipal) */
const CLAU_MUNICIPAL: Partial<Record<AmbitMcp, string>> = {
  plens: "plens", decrets: "decrets", juntes: "juntes", preparacio: "preparacio", reunions: "reunions", coneixement: "coneixement", mocions: "preparacio", programa: "programa",
};

/** Cert si l'usuari, pels seus permisos de Clio, pot fer servir l'eina en algun lloc. */
export function usuariPotEina(c: CapacitatsMcp, e: InfoEina, ambit: AmbitMcp = e.ambit): boolean {
  if (e.nomesAdmin && !c.clioAdmin) return false;
  const nivell: PermLevel = e.acces === "ESCRIPTURA" ? "EDIT" : "VIEW";
  const municipal = CLAU_MUNICIPAL[ambit];
  if (municipal) return municipiLevelAtLeast(c.municipal[e.permis ?? municipal], nivell);
  switch (ambit) {
    case "corpus":
      return municipiLevelAtLeast(c.global["cerca-ia"], "VIEW") || municipiLevelAtLeast(c.global["coneixement"], "VIEW");
    case "drive":
      return municipiLevelAtLeast(c.global["drive"], "VIEW");
    case "investigacio":
      return municipiLevelAtLeast(c.global[e.permis ?? "investigacio"], nivell);
    case "altaveu":
      return municipiLevelAtLeast(c.global["altaveu"], nivell) || municipiLevelAtLeast(c.municipal["altaveu"], nivell);
    default:
      // Parlament: permisos per espai parlamentari; ho comprova cada eina
      return true;
  }
}

/** Per als tests */
export function _buidarCacheCapacitats(): void {
  cache.clear();
}
