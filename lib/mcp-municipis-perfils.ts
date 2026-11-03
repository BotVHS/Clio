/**
 * Eines MCP de l'ANÀLISI DE PERSONALITAT dels regidors (fitxa del regidor →
 * Personalitat). NOMÉS servidor. Mateixes regles que l'app
 * (app/api/municipi/[slug]/plens/regidors/[id]/perfil/route.ts):
 *
 * - Consultar l'historial: permís `plens.personalitat` (VIEW) o administrador
 *   de l'espai.
 * - Llançar una anàlisi nova: només administradors de l'espai (gestionen rols i
 *   permisos), amb model d'IA configurat per a PERFILS, una sola anàlisi en
 *   curs per regidor i el mateix límit per hora que a l'app (compartit).
 *
 * L'anàlisi es fa en segon pla amb el model propi de Clio; se'n consulta
 * l'estat amb `obtenir_perfils_regidor`.
 */

import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { checkRateLimit } from "./rate-limit";
import { canEnterMunicipi, canMunicipi, type MunicipiAccess } from "./municipi-access";
import { getMunicipiAccess } from "./mcp-acces";
import { McpToolError } from "./mcp-tools";
import { auditDenegacioMcp } from "./mcp-municipis";
import type { McpAuthUser } from "./mcp-auth";
import { potAnalitzarPerfil, potVeurePerfil } from "./municipi-regidor-fitxa-server";
import { preferenciaIaEspai } from "./municipi-ia-config";
import { llancarPerfil, llistarPerfils, perfilDisponible, perfilEnCurs } from "./municipi-regidor-perfil-server";
import type { PerfilDto } from "./municipi-regidor-perfil";

/** Mateix límit (i mateixa clau) que l'app: anàlisis llançades per usuari i hora */
const MAX_PER_HORA = 6;

async function usuari(user: McpAuthUser) {
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
  return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
}

async function accesPlens(user: McpAuthUser, slug: string, checks: string): Promise<MunicipiAccess> {
  const a = await getMunicipiAccess(await usuari(user), slug);
  if (!a || !canEnterMunicipi(a) || !a.membre) {
    await auditDenegacioMcp(user, slug, a, checks, a ? "NOT_MEMBER" : "NOT_FOUND");
    throw new McpToolError("Municipi no trobat o sense accés", "NOT_FOUND");
  }
  if (!canMunicipi(a, "plens", "VIEW")) {
    await auditDenegacioMcp(user, slug, a, checks, "PERMISSION");
    throw new McpToolError("No tens accés als plens d'aquest municipi", "FORBIDDEN");
  }
  return a;
}

async function auditPerfil(
  user: McpAuthUser,
  apiKeyId: string,
  action: "MUNICIPI_REGIDOR_PERFIL_VIEW" | "MUNICIPI_REGIDOR_PERFIL_IA",
  resource: string,
  resourceId: string,
  details: Record<string, unknown>,
  outcome: "SUCCESS" | "FAILURE" = "SUCCESS"
) {
  await audit({
    userId: user.id, userEmail: user.email, action, resource, resourceId,
    details: { via: "MCP", apiKeyId, ...details }, outcome, severity: outcome === "SUCCESS" ? "INFO" : "WARN",
  }).catch(() => null);
}

async function regidorDe(espaiId: string, regidorId: string) {
  const r = await prisma.municipiRegidor.findFirst({ where: { id: regidorId, espaiId }, select: { id: true, nom: true } });
  if (!r) throw new McpToolError("Regidor no trobat en aquest municipi (fes servir els ids d'`obtenir_municipi`)", "NOT_FOUND");
  return r;
}

/** Resum d'un perfil sense el contingut (per a l'historial). */
function resum(p: PerfilDto) {
  return { id: p.id, estat: p.estat, model: p.model, autorNom: p.autorNom, createdAt: p.createdAt, completatAt: p.completatAt, error: p.error };
}

export async function obtenirPerfilsRegidorMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; regidorId: string; perfilId?: string }
) {
  const a = await accesPlens(user, input.slug, "plens.personalitat:VIEW");
  if (!potVeurePerfil(a)) {
    await auditPerfil(user, apiKeyId, "MUNICIPI_REGIDOR_PERFIL_VIEW", "MunicipiRegidor", input.regidorId, { espaiId: a.espai.id, reason: "PERMISSION" }, "FAILURE");
    throw new McpToolError("El teu rol no permet veure l'anàlisi de personalitat (cal el permís «plens.personalitat»)", "FORBIDDEN");
  }
  const espaiId = a.espai.id;
  const regidor = await regidorDe(espaiId, input.regidorId);
  const [perfils, pref] = await Promise.all([llistarPerfils(espaiId, regidor.id), preferenciaIaEspai(espaiId, "PERFILS")]);
  const { disponible, model } = perfilDisponible(pref);

  let detall: PerfilDto | null;
  if (input.perfilId) {
    detall = perfils.find((p) => p.id === input.perfilId) ?? null;
    if (!detall) throw new McpToolError("Anàlisi no trobada per a aquest regidor", "NOT_FOUND");
  } else {
    detall = perfils.find((p) => p.estat === "COMPLETAT") ?? null;
  }

  await auditPerfil(user, apiKeyId, "MUNICIPI_REGIDOR_PERFIL_VIEW", "MunicipiRegidor", regidor.id, { espaiId, perfils: perfils.length, perfilId: detall?.id ?? null });
  return {
    regidor,
    potAnalitzar: potAnalitzarPerfil(a),
    disponible,
    model,
    enCurs: perfils.some((p) => p.estat === "PENDENT" || p.estat === "PROCESSANT"),
    /** Anàlisi demanada (o la darrera completada), amb el contingut sencer */
    perfil: detall,
    /** Historial (més recent primer, màx. 20), sense contingut */
    historial: perfils.map(resum),
    nota: "Perfil polític PÚBLIC elaborat per IA a partir de les intervencions als plens i els documents adjunts a la fitxa. És orientatiu: verifica'n les afirmacions amb les fonts citades.",
  };
}

export async function llancarPerfilRegidorMcp(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; regidorId: string }
) {
  const a = await accesPlens(user, input.slug, "permisos:EDIT");
  if (!potAnalitzarPerfil(a)) {
    await auditPerfil(user, apiKeyId, "MUNICIPI_REGIDOR_PERFIL_IA", "MunicipiRegidor", input.regidorId, { espaiId: a.espai.id, reason: "PERMISSION" }, "FAILURE");
    throw new McpToolError("Només els administradors del municipi poden llançar l'anàlisi de personalitat", "FORBIDDEN");
  }
  const espaiId = a.espai.id;
  const regidor = await regidorDe(espaiId, input.regidorId);
  if (!perfilDisponible(await preferenciaIaEspai(espaiId, "PERFILS")).disponible) {
    throw new McpToolError("Aquest municipi no té cap model d'IA configurat per a les anàlisis de personalitat", "BAD_INPUT");
  }
  if (await perfilEnCurs(regidor.id)) {
    throw new McpToolError("Ja hi ha una anàlisi en curs per a aquest regidor: consulta'n l'estat amb `obtenir_perfils_regidor`", "CONFLICT");
  }
  const rl = checkRateLimit(`regidor-perfil:${user.id}`, MAX_PER_HORA, 60 * 60_000);
  if (!rl.allowed) {
    const min = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 60_000));
    throw new McpToolError(`Has arribat al límit d'anàlisis de personalitat per hora. Torna-ho a provar d'aquí a ${min} min.`, "RATE_LIMITED");
  }
  const row = await llancarPerfil({ espaiId, regidorId: regidor.id, autorId: user.id });
  await auditPerfil(user, apiKeyId, "MUNICIPI_REGIDOR_PERFIL_IA", "MunicipiRegidorPerfil", row.id, { espaiId, regidorId: regidor.id, nom: regidor.nom });
  return {
    perfilId: row.id,
    regidor,
    estat: row.estat,
    model: row.model,
    missatge: "Anàlisi encuada. Es fa en segon pla (pot trigar uns minuts): consulta'n l'estat amb `obtenir_perfils_regidor` (PENDENT → PROCESSANT → COMPLETAT o ERROR).",
  };
}
