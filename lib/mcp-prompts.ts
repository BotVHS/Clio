/**
 * Prompts MCP (fluxos de treball guiats) de Clio. NOMÉS servidor.
 * Els clients els mostren com a ordres llestes (p. ex. «/clio:analitzar_ple»).
 * L'embolcall comú (lib/mcp-registre.ts) amaga els que l'abast de la clau o els
 * permisos de l'usuari no permeten (àmbit a CATALEG_PROMPTS, lib/mcp-cataleg.ts).
 */

import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

const zSlug = z.string().min(1).describe("Slug del municipi (de llistar_municipis)");

function missatge(text: string) {
  return { messages: [{ role: "user" as const, content: { type: "text" as const, text } }] };
}

export function registrarPrompts(server: McpServer): void {
  server.registerPrompt(
    "analitzar_ple",
    {
      title: "Analitzar un ple municipal",
      description: "Llegeix un ple sencer (transcripció i acta) i en prepara l'anàlisi estructurada per enviar-la a Clio.",
      argsSchema: { slug: zSlug, pleId: z.string().min(1).describe("Id del ple (de obtenir_municipi)") },
    },
    ({ slug, pleId }) =>
      missatge(
        [
          `Analitza el ple ${pleId} del municipi «${slug}» de Clio.`,
          "1. `obtenir_municipi` per a la guia d'anàlisi i els esquemes JSON (fase PLE).",
          "2. `obtenir_ple` pàgina a pàgina fins a `paginesTranscripcio`. Si té acta (`avisActa`), llegeix-la amb `obtenir_document_ple`: és la font prioritària de les votacions.",
          "3. Redacta l'anàlisi seguint exactament l'esquema i envia-la amb `enviar_analisi` (fase PLE). Queda en quarantena fins que un administrador l'accepta.",
          "Cita sempre el segon del vídeo i el regidor de cada afirmació. No inventis votacions: si no consten, explica-ho a `limitacions`.",
        ].join("\n")
      )
  );

  server.registerPrompt(
    "preparar_ple",
    {
      title: "Preparar el proper ple",
      description: "Construeix l'informe de preparació d'un ple o comissió informativa a partir del dossier de Clio.",
      argsSchema: { slug: zSlug, preparacioId: z.string().min(1).describe("Id del projecte (de llistar_preparacions)") },
    },
    ({ slug, preparacioId }) =>
      missatge(
        [
          `Prepara la sessió del projecte ${preparacioId} del municipi «${slug}».`,
          "1. `obtenir_preparacio`: dossier, guia i ESQUEMA JSON de l'informe.",
          "2. Llegeix els documents, decrets (`obtenir_decret`) i acords de la JGL (`obtenir_junta`) seleccionats; si cal, afegeix-ne amb `afegir_materials_preparacio`.",
          "3. Contrasta amb els compromisos, l'anàlisi transversal i el posicionament del partit.",
          "4. Envia l'informe amb `enviar_preparacio` seguint l'esquema (recomanació de vot per punt, preguntes, precs, argumentari, riscos). Cita els ids del dossier.",
        ].join("\n")
      )
  );

  server.registerPrompt(
    "fiscalitzar_decrets",
    {
      title: "Fiscalitzar els decrets d'un període",
      description: "Revisa els decrets d'alcaldia d'un període i n'extreu alertes i preguntes per a l'oposició.",
      argsSchema: { slug: zSlug, desde: z.string().optional().describe("YYYY-MM-DD"), fins: z.string().optional().describe("YYYY-MM-DD") },
    },
    ({ slug, desde, fins }) =>
      missatge(
        [
          `Fiscalitza els decrets d'alcaldia del municipi «${slug}»${desde || fins ? ` (${desde ?? "…"} – ${fins ?? "…"})` : ""}.`,
          "1. `llistar_decrets` (i `cerca_municipal` amb la font DECRET per temes concrets).",
          "2. Per als rellevants, `obtenir_decret`: revisa imports, beneficiaris, procediment i urgència.",
          "3. Detecta possibles fraccionaments (contractes menors al mateix adjudicatari que superen els llindars en 12 mesos), adjudicataris recurrents i manca de motivació.",
          "4. Si un decret no té fitxa o és incorrecta, analitza'l i desa-la amb `enviar_analisi_decret` (guia a `obtenir_decret` amb ambGuia: true).",
          "5. Resum final: alertes per gravetat, preguntes de fiscalització concretes i accions (demanar expedients, preguntes al ple).",
        ].join("\n")
      )
  );

  server.registerPrompt(
    "analitzar_junta",
    {
      title: "Analitzar una Junta de Govern Local",
      description: "Analitza tots els acords d'una sessió de la JGL i desa'n la fitxa a Clio.",
      argsSchema: { slug: zSlug, juntaId: z.string().min(1).describe("Id de la sessió (de llistar_juntes)") },
    },
    ({ slug, juntaId }) =>
      missatge(
        [
          `Analitza la sessió ${juntaId} de la Junta de Govern Local de «${slug}».`,
          "1. `obtenir_junta` amb textComplet: true i ambGuia: true.",
          "2. Per a cada acord (camp `ordre`): resum, categoria, rellevància 1-5, import, beneficiaris (no persones físiques), alertes amb fonament i temes.",
          "3. Desa-ho amb `enviar_analisi_junta`. Si l'acta tenia errors de lectura, corregeix-los abans amb `actualitzar_junta`.",
        ].join("\n")
      )
  );

  server.registerPrompt(
    "redactar_mocio",
    {
      title: "Redactar una moció",
      description: "Redacta una moció per al ple a partir del preparador de mocions i la Base de Coneixement del municipi.",
      argsSchema: { slug: zSlug, mocioId: z.string().min(1).describe("Id de la moció (de llistar_mocions)") },
    },
    ({ slug, mocioId }) =>
      missatge(
        [
          `Redacta la moció ${mocioId} del municipi «${slug}».`,
          "1. `obtenir_mocio`: dossier, context vinculat i guia de redacció.",
          "2. Busca precedents i dades a la Base de Coneixement (`cerca_coneixement_municipi`, `llistar_mocions_arxiu`) i al corpus del partit (`cerca_intervencions`).",
          "3. Desa la redacció amb `desar_redaccio_mocio` (exposició de motius i acords) i, si vols, l'anàlisi amb `desar_analisi_mocio`.",
        ].join("\n")
      )
  );

  server.registerPrompt(
    "preparar_reunio",
    {
      title: "Preparar una reunió",
      description: "Elabora l'anàlisi prèvia d'una reunió del grup (objectius, preguntes, què han dit abans els interlocutors, estratègia i riscos).",
      argsSchema: { slug: zSlug, reunioId: z.string().min(1).describe("Id de la reunió (de llistar_reunions)") },
    },
    ({ slug, reunioId }) =>
      missatge(
        [
          `Prepara l'anàlisi prèvia de la reunió ${reunioId} del municipi «${slug}».`,
          "1. `obtenir_dossier_reunio` amb tipus PREVIA i ambEsquema: true.",
          "2. Llegeix sencers els recursos importants (`obtenir_dossier_reunio` amb recursId). Per a cada interlocutor regidor, cerca què ha dit abans sobre els temes amb `cerca_plens` (regidorId) i els seus compromisos amb `llistar_compromisos`.",
          "3. Redacta l'anàlisi seguint `guia.esquema` (ids exactes, cites literals) i desa-la amb `enviar_analisi_previa`.",
        ].join("\n")
      )
  );

  server.registerPrompt(
    "concloure_reunio",
    {
      title: "Conclusions d'una reunió",
      description: "Elabora les conclusions d'una reunió celebrada: acords, desacords, compromisos de cadascú, to, perfils i contradiccions amb el que havien dit abans.",
      argsSchema: { slug: zSlug, reunioId: z.string().min(1).describe("Id de la reunió (de llistar_reunions)") },
    },
    ({ slug, reunioId }) =>
      missatge(
        [
          `Fes les conclusions de la reunió ${reunioId} del municipi «${slug}».`,
          "1. `obtenir_dossier_reunio` amb tipus CONCLUSIONS i ambEsquema: true; si cal, `obtenir_transcripcio_reunio`.",
          "2. Per a cada afirmació verificable d'un regidor, cerca antecedents: `cerca_plens` (regidorId), `cerca_municipal`, `llistar_compromisos`. Una discrepància SEMPRE porta la font anterior (abansHaDit.font); sense font, no n'hi ha.",
          "3. Desa les conclusions amb `enviar_conclusions_reunio`. Els compromisos i les contradiccions es queden a la reunió: no els registris enlloc més.",
        ].join("\n")
      )
  );
}
