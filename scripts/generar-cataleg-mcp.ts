/**
 * Genera docs/mcp-eines.md: catàleg de totes les eines MCP de Clio per àmbit,
 * amb el tipus d'accés, el permís de Clio que demanen i la descripció, a partir
 * del servidor real (lib/mcp-servidor.ts) i del catàleg (lib/mcp-cataleg.ts).
 *
 *   npm run mcp:cataleg
 *
 * Un test (__tests__/mcp-cataleg-docs.test.ts) comprova que el fitxer està al dia.
 */

import fs from "fs";
import path from "path";
import { buildServer } from "../lib/mcp-servidor";
import { AMBITS_MCP, CATALEG_PROMPTS, INFO_AMBITS } from "../lib/mcp-cataleg";
import { PERMISOS_COMPLETS, SCOPES_SUPORTATS } from "../lib/mcp-permisos";

const PERMIS_AMBIT: Record<string, string> = {
  corpus: "global `cerca-ia` o `coneixement`", drive: "global `drive`", plens: "municipal `plens`", decrets: "municipal `decrets`", juntes: "municipal `juntes`",
  preparacio: "municipal `preparacio`", coneixement: "municipal `coneixement`", mocions: "municipal `preparacio`", programa: "municipal `programa`",
  altaveu: "global o municipal `altaveu`", parlament: "de l'espai parlamentari", investigacio: "global `investigacio`",
};

export function generarCataleg(): string {
  const { estat } = buildServer({
    auth: { user: { id: "doc", email: "doc@clio", name: "doc", role: "MASTER" }, apiKeyId: "doc", permisos: PERMISOS_COMPLETS, tipus: "CLAU" },
    capacitats: null,
    peticio: { origin: "", ipAddress: null, userAgent: null },
  });
  const linies: string[] = [
    "# Eines MCP de Clio",
    "",
    "<!-- Fitxer generat per `npm run mcp:cataleg` (scripts/generar-cataleg-mcp.ts). No l'editis a mà. -->",
    "",
    `${estat.eines.length} eines en ${AMBITS_MCP.length} àmbits. Cada clau MCP o accés OAuth té un abast (àmbits amb nivell LECTURA o ESCRIPTURA i, opcionalment, municipis): la IA només veu i pot fer servir les eines que l'abast i els permisos de l'usuari a Clio permeten. Vegeu \`lib/mcp-permisos.ts\` i la pàgina «El meu compte → MCP».`,
    "",
    "Errors: `[SCOPE]` (l'abast de la clau no ho permet), `[FORBIDDEN]` (l'usuari no té el permís a Clio), `[NOT_FOUND]`, `[BAD_INPUT]`, `[CONFLICT]`, `[RATE_LIMITED]` (60 crides i 30 escriptures per minut i clau) i `[INTERNAL]`, sempre amb una pista.",
    "",
    "Scopes OAuth: `mcp` (l'usuari tria els permisos en autoritzar) i " + SCOPES_SUPORTATS.map((s) => `\`${s}\``).join(", ") + ", més `clio:municipi:<slug>` per limitar a municipis.",
    "",
  ];
  for (const a of AMBITS_MCP) {
    const info = INFO_AMBITS[a];
    const eines = estat.eines.filter((e) => e.info?.ambit === a && !e.info.pujada);
    linies.push(`## ${info.label} (\`${a}\`)`, "", `${info.descripcio}. Permís de Clio: ${PERMIS_AMBIT[a]}${info.municipal ? "; es pot limitar per municipi" : ""}.`, "");
    linies.push("| Eina | Accés | Descripció |", "|---|---|---|");
    for (const e of eines.sort((x, y) => (x.info!.acces === y.info!.acces ? x.nom.localeCompare(y.nom) : x.info!.acces === "LECTURA" ? -1 : 1))) {
      const acces = e.info!.acces === "LECTURA" ? "Lectura" : e.info!.destructiva ? "Escriptura (substitueix)" : "Escriptura";
      const extra = [e.info!.permis ? `permís \`${e.info!.permis}\`` : null, e.info!.nomesAdmin ? "només administradors" : null, e.info!.externa ? "consulta serveis externs" : null].filter(Boolean).join(", ");
      const desc = e.descripcio.replace(/\|/g, "\\|").replace(/\s+/g, " ").slice(0, 400);
      linies.push(`| \`${e.nom}\` | ${acces}${extra ? ` (${extra})` : ""} | **${e.titol}.** ${desc}${e.descripcio.length > 400 ? "…" : ""} |`);
    }
    const prompts = Object.entries(CATALEG_PROMPTS).filter(([, x]) => x === a).map(([n]) => `\`${n}\``);
    if (prompts.length) linies.push("", `Prompts: ${prompts.join(", ")}.`);
    linies.push("");
  }
  const pujades = estat.eines.filter((e) => e.info?.pujada).map((e) => `\`${e.nom}\``);
  linies.push("## Pujada de fitxers per parts", "", `${pujades.join(", ")}: disponibles amb qualsevol àmbit d'escriptura (vegeu \`lib/mcp-pujades.ts\`).`, "");
  return linies.join("\n");
}

if (process.argv[1] && /generar-cataleg-mcp/.test(process.argv[1])) {
  const desti = path.join(__dirname, "..", "docs", "mcp-eines.md");
  fs.writeFileSync(desti, generarCataleg());
  console.log(`Escrit ${path.relative(process.cwd(), desti)}`);
  process.exit(0);
}
