/**
 * Eines MCP de l'anàlisi IA de les sessions del Parlament — part pura: guia
 * d'anàlisi amb els esquemes JSON, validació de l'entrada d'`parlament_enviar_analisi`
 * i decisió de permisos. Servidor: lib/mcp-parlament.ts.
 */

import { z } from "zod";
import { analisiMultiSchema, analisiSessioSchema, esFaseAnalisi, seguimentSchema, type FaseAnalisi } from "./parlament-plens-ia";
import { REGLES_ANALISI } from "./parlament-plens-ia-pipeline";

/** Caràcters de transcripció per pàgina del dossier MCP */
export const DOSSIER_PAGINA = 120_000;

export function guiaParlament(potEnviar: boolean) {
  return {
    proposit:
      "Clio guarda una anàlisi estructurada de cada sessió del Parlament (Ple i comissions) feta a partir de la transcripció PRÒPIA (WhisperX, revisada amb Qwen quan n'hi ha; la del Parlament només si no n'hi ha cap de pròpia, i el dossier ho marca a `font`). Tu pots llegir el dossier d'una sessió, analitzar-lo i retornar-ne el resultat amb `parlament_enviar_analisi`. Tot queda en QUARANTENA fins que algú amb permís d'«Analitzar amb IA» ho accepta.",
    potsEnviar: potEnviar,
    ...(potEnviar ? {} : { avis: "No tens el permís «Analitzar amb IA» (plens.analitzar / comissions.analitzar) en aquest espai: pots llegir i analitzar, però no enviar resultats." }),
    flux: [
      "1. `parlament_llistar_espais` → tria l'espai (slug).",
      "2. `parlament_llistar_sessions_transcrites` → sessions amb transcripció pròpia i l'estat de la seva anàlisi.",
      "3. Fase SESSIO: `parlament_obtenir_sessio_analisi` (pàgina 1, 2... fins a `pagines`) → analitza → `parlament_enviar_analisi` amb fase \"SESSIO\", sessioId i el JSON de `esquemes.SESSIO`.",
      "4. Fase MULTI (transversal): `parlament_obtenir_transversal` → anàlisis acceptades, compromisos pendents i indicadors de Clio (`calcul`: no els recalculis) → `parlament_enviar_analisi` amb fase \"MULTI\" i `esquemes.MULTI`.",
      "5. Fase SEGUIMENT: `parlament_obtenir_seguiment` → compromisos del Govern pendents i el que s'ha dit després → `parlament_enviar_analisi` amb fase \"SEGUIMENT\" i `esquemes.SEGUIMENT`. Inclou només els compromisos amb evidència nova.",
      "`parlament_obtenir_analisis` retorna les anàlisis existents (acceptades i propostes pendents) d'una sessió o de l'espai.",
    ],
    regles: [
      ...REGLES_ANALISI.filter((r) => !r.startsWith("Retorna NOMÉS")),
      "Les evidències: `seg` (S<n> de la llista d'intervencions del dossier) o bé `t` (segons) + `font` (id de la font de vídeo). Clio hi enllaça el visor (?t=…&v=…).",
      "Els errors menors (majúscules, accents, sinònims, temps «1:02:03», escales 0-100) es corregeixen sols i es retornen com a avisos; els elements invàlids es descarten amb avís.",
    ],
    esquemes: {
      SESSIO: z.toJSONSchema(analisiSessioSchema),
      MULTI: z.toJSONSchema(analisiMultiSchema),
      SEGUIMENT: z.toJSONSchema(seguimentSchema),
    },
  };
}

export class EntradaMcpError extends Error {}

/** Valida i normalitza l'entrada de `parlament_enviar_analisi` (sense tocar la BD). */
export function validaEntradaEnviar(input: { fase: string; sessioId?: string | null; contingut: unknown }): { fase: FaseAnalisi; sessioId: string | null; contingut: unknown } {
  if (!esFaseAnalisi(input.fase)) throw new EntradaMcpError("Fase no vàlida (SESSIO, MULTI o SEGUIMENT)");
  if (input.fase === "SESSIO" && !input.sessioId) throw new EntradaMcpError("La fase SESSIO requereix sessioId");
  let contingut = input.contingut;
  if (typeof contingut === "string") {
    try {
      contingut = JSON.parse(contingut);
    } catch {
      throw new EntradaMcpError("`contingut` ha de ser un objecte JSON (o un text JSON vàlid)");
    }
  }
  if (!contingut || typeof contingut !== "object" || Array.isArray(contingut)) throw new EntradaMcpError("`contingut` ha de ser un objecte JSON");
  return { fase: input.fase, sessioId: input.fase === "SESSIO" ? input.sessioId ?? null : null, contingut };
}

/**
 * Acció de permís necessària per enviar una anàlisi: SESSIO del Ple →
 * plens.analitzar; d'una comissió → comissions.analitzar (sobre l'òrgan);
 * MULTI i SEGUIMENT → plens.analitzar.
 */
export function accioEnviar(fase: FaseAnalisi, organCodi: string | null): { accio: string; organ: string | null } {
  if (fase === "SESSIO" && organCodi && organCodi !== "46") return { accio: "comissions.analitzar", organ: organCodi };
  return { accio: "plens.analitzar", organ: fase === "SESSIO" ? organCodi : null };
}
