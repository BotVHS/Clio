/**
 * Eines i recursos MCP dels espais municipals. NOMÉS servidor.
 *
 * - Lectura: municipis de l'usuari, plens complets (composició del consistori el
 *   dia del ple, ordre del dia, transcripció amb torns atribuïts, anàlisi
 *   vigent...), cerca dins dels plens i, amb permís, decrets.
 * - Escriptura (només administradors de Clio): `enviar_analisi` deixa una
 *   anàlisi IA en QUARANTENA (lib/municipi-plens-ia-server.ts) fins que un
 *   administrador del municipi l'accepta.
 *
 * Els permisos són els mateixos que a l'app: cal ser membre de l'espai i tenir
 * el permís de la funcionalitat (plens / decrets).
 */

import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { audit } from "./audit-logger";
import { canEnterMunicipi, canMunicipi, isClioAdmin, listUserEspais, type MunicipiAccess } from "./municipi-access";
import { getMunicipiAccess } from "./mcp-acces";
import { serialitzarGrup, serialitzarRegidor } from "./municipi-grups-db";
import {
  composicioEnData, dataReferenciaPle, GRUP_NO_ADSCRIT, grupEnData, mapaDe, regidorActiuEnData, REGIDOR_ROL_LABEL, tornsEfectius,
  type GrupMunicipal, type Regidor,
} from "./municipi-grups";
import { formatPeriode, formatTemps, nomParlant, periodeEfectiu, type PleTranscripcio } from "./municipi-plens";
import { analisiMultiV2Schema, analisiPleSchema, correccioTranscripcioSchema, normalitzaMulti, seguimentSchema, FASES_ANALISI, type FaseAnalisi } from "./municipi-plens-ia";
import { carregarDadesTransversal, coberturaDe } from "./municipi-plens-multi-server";
import { calcularMulti } from "./municipi-plens-multi-calc";
import { crearProposta, AnalisiError } from "./municipi-plens-ia-server";
import { cercaPlens } from "./municipi-plens-cerca-server";
import { McpToolError } from "./mcp-tools";
import { llegirFitxerDocument } from "./municipi-plens-documents";
import { TIPUS_DOCUMENT_LABEL, type TipusDocument } from "./municipi-plens";
import type { McpAuthUser } from "./mcp-auth";

/** Caràcters de transcripció per pàgina (la IA demana les pàgines següents). */
export const TRANSCRIPCIO_PAGINA = 120_000;

async function usuariMunicipi(user: McpAuthUser) {
  const u = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, municipiOnly: true } });
  return { id: user.id, role: u?.role ?? user.role, municipiOnly: u?.municipiOnly ?? false };
}

async function accesEspai(user: McpAuthUser, slug: string, clau: "plens" | "decrets" = "plens"): Promise<MunicipiAccess> {
  const access = await getMunicipiAccess(await usuariMunicipi(user), slug);
  if (!access || !canEnterMunicipi(access) || !access.membre) {
    await auditDenegacioMcp(user, slug, access, `${clau}:VIEW`, access ? "NOT_MEMBER" : "NOT_FOUND");
    throw new McpToolError("Municipi no trobat o sense accés", "NOT_FOUND");
  }
  if (!canMunicipi(access, clau, "VIEW")) {
    await auditDenegacioMcp(user, slug, access, `${clau}:VIEW`, "PERMISSION");
    throw new McpToolError(`No tens accés a ${clau === "plens" ? "els plens" : "els decrets"} d'aquest municipi`, "FORBIDDEN");
  }
  return access;
}

/** Denegació d'accés a un espai des de l'MCP (mateixa acció que a l'app, amb via: "MCP"). */
export async function auditDenegacioMcp(user: McpAuthUser, slug: string, access: MunicipiAccess | null, checks: string, reason: string) {
  await audit({
    userId: user.id, userEmail: user.email, action: "MUNICIPI_ACCESS_DENIED", resource: "EspaiMunicipal",
    resourceId: access?.espai.id ?? slug,
    details: { via: "MCP", checks, reason, slug, ...(access ? { espaiId: access.espai.id } : {}) },
    outcome: "FAILURE", severity: "WARN",
  }).catch(() => null);
}

async function auditMcp(user: McpAuthUser, apiKeyId: string, tool: string, details: Record<string, unknown>) {
  await audit({
    userId: user.id, userEmail: user.email, action: "MCP_TOOL_CALL", resource: "McpApiKey", resourceId: apiKeyId,
    details: { tool, ...details }, outcome: "SUCCESS", severity: "INFO",
  }).catch(() => null);
}

// ─── Guia d'anàlisi (s'envia amb la informació del municipi) ──────────────────

export function guiaAnalisi(potEnviar: boolean) {
  return {
    proposit:
      "Clio guarda una anàlisi estructurada de cada ple. Una IA (tu) pot llegir el ple complet, analitzar-lo i retornar el resultat a Clio amb l'eina `enviar_analisi`. Tot el que s'envia queda en QUARANTENA fins que un administrador del municipi ho accepta.",
    potsEnviar: potEnviar,
    ...(potEnviar ? {} : { avis: "El teu usuari no és administrador de Clio: pots llegir i analitzar, però no enviar resultats." }),
    flux: [
      "1. `llistar_municipis` → tria el municipi (slug).",
      "2. `obtenir_municipi` → grups, regidors amb historial, llista de plens, compromisos pendents i aquesta guia.",
      "3. Fase 1 (cada ple per separat): `obtenir_ple` (pàgina 1, 2... fins a `paginesTranscripcio`) → si el ple té l'ACTA adjunta (`documents` / `avisActa`), llegeix-la amb `obtenir_document_ple` → analitza → `enviar_analisi` amb fase \"PLE\", pleId i el JSON de l'esquema `esquemes.PLE`.",
      "4. Fase 2, TRANSVERSAL (quan hi hagi diversos plens amb fase 1 acceptada): `obtenir_analisis` amb `nomesNous: true` → reps la transversal vigent (`transversalVigent`), els plens que encara no hi són (`plensNoInclosos`), els compromisos per verificar (`compromisosPerVerificar`), els indicadors que calcula Clio (`calcul`) i les anàlisis dels plens nous → ACTUALITZA la vigent i envia-la amb `enviar_analisi` (fase \"MULTI\", esquema `esquemes.MULTI`, `versio: 2`). Segueix `transversal` d'aquesta guia.",
      "Correcció de transcripcions (quan detectis errors d'atribució o de reconeixement, p. ex. noms propis): `obtenir_ple` amb `perSegments: true` (cada línia porta el número de segment #N) → `enviar_analisi` amb fase \"TRANSCRIPCIO\", pleId i l'esquema `esquemes.TRANSCRIPCIO`. Tipus: SUBSTITUIR (noms/topònims a tota la transcripció), TEXT (reescriure un segment), ATRIBUCIO (segment sencer a un altre regidor), DIVIDIR (un segment amb paraules de dues persones: textPrimer + textSegon han de reproduir el text original, i el segon tros s'atribueix a regidorIdSegon), PARLANT (veu SPEAKER_xx = regidor). Fes primer les correccions i, un cop acceptades, l'anàlisi del ple.",
      "5. Fase 4 (seguiment): `llistar_compromisos` (estat PENDENT_VERIFICACIO / EN_CURS) → cerca evidències en plens posteriors (`cerca_plens`, `obtenir_ple`) → `enviar_analisi` amb fase \"SEGUIMENT\" i l'esquema `esquemes.SEGUIMENT`. No concloguis sense evidència: si no està clar, deixa'l EN_CURS o PENDENT_VERIFICACIO amb una nota.",
    ],
    regles: [
      "Fes servir SEMPRE els ids de Clio per a grups (grupId), regidors (regidorId), plens (pleId) i compromisos (compromisId). No inventis ids: si no pots identificar algú, omet el camp.",
      "El grup d'un regidor és el que tenia EL DIA DEL PLE (obtenir_ple ja el dona resolt a `composicio` i a cada torn).",
      "Els regidors no adscrits tenen el grupId especial \"__no_adscrit\": fes-lo servir (és vàlid) quan el vot o la posició sigui d'un no adscrit.",
      "Si la transcripció té errors d'atribució o de noms, no els corregeixis només dins de l'anàlisi: proposa'ls com a correcció (fase TRANSCRIPCIO) perquè quedin arreglats a Clio.",
      "Tots els temps (`inici`, `fi`, `respostaInici`, `inici1`...) són SEGONS des de l'inici del vídeo; agafa'ls de les marques [hh:mm:ss] de la transcripció.",
      "Acompanya cada afirmació rellevant (vots, compromisos, contradiccions) amb `cita` literal i `inici` perquè l'administrador ho pugui verificar al vídeo.",
      "Si el ple té l'acta oficial adjunta, és la FONT PRIORITÀRIA per a votacions (resultat i vot de cada grup), acords, assistència i absències: llegeix-la amb `obtenir_document_ple`. Indica a cada votació `font`: \"ACTA\", \"TRANSCRIPCIO\" o \"AMBDUES\" (si coincideixen). Si l'acta i el vídeo es contradiuen, segueix l'acta i explica la diferència a `limitacions`. La `cita` i l'`inici` continuen sortint de la transcripció (l'acta no té temps de vídeo).",
      "No inventis vots: si el sentit d'un grup no s'escolta o no és clar (i no hi ha acta), no el posis i explica-ho a `limitacions`.",
      "Omple també `votacions` i `acords` (a més de `punts`): les estadístiques de Clio les llegeixen directament.",
      "Escriu en català, amb to neutral i descriptiu.",
    ],
    transversal: {
      objectiu:
        "Eina de treball per a assessors i regidors: MENYS TEXT I MÉS DADES. Descripcions curtes (1-3 frases), cada element amb referències `{ pleId, inici, cita }` que enllacen al moment exacte del vídeo.",
      actualitzacioIncremental: [
        "Parteix SEMPRE de `transversalVigent` (si n'hi ha): posa'n l'id a `base.propostaIdAnterior` i a `base.pleIdsNous` només els plens que afegeixes.",
        "`pleIds` és la cobertura COMPLETA (els de la vigent + els nous). No en treguis cap sense explicar-ho a `limitacions`.",
        "Conserva les CLAUS (`clau`) dels `kpis` i dels `indicadors`: Clio en mostra l'evolució entre versions. Amplia les sèries (`serie`) amb els plens nous en lloc de començar-les de nou. Una clau nova només per a un indicador nou.",
        "`novetats`: NOMÉS el que ha canviat des de la versió anterior (temes nous, canvis de vot, aliances que es trenquen, compromisos, falsedats...). La resta d'elements es mantenen o s'actualitzen.",
        "Un ple REANALITZAT (a `plensNoInclosos` amb motiu REANALITZAT) ha canviat d'anàlisi: revisa els elements que en depenien.",
      ],
      compromisos: [
        "Revisa CADA compromís de `compromisosPerVerificar` contra els plens nous (`cerca_plens`, `obtenir_ple`, actes amb `obtenir_document_ple`, decrets amb `llistar_decrets`/`obtenir_decret` si tens permís).",
        "Omple `verificacionsCompromisos` (mateix format que la fase SEGUIMENT) només quan hi hagi EVIDÈNCIA nova: estat, nota breu, pleId, inici i cita. Si no n'hi ha, no l'incloguis.",
        "En acceptar la transversal, aquestes verificacions actualitzen la pestanya Compromisos (les decisions manuals posteriors tenen prioritat).",
        "Marca com a vençuts els que tenen `vencut: true` a `alertes` (tipus COMPROMIS_VENCUT) si són rellevants.",
      ],
      verificacioFets: [
        "`verificacions` = afirmacions fetes al ple (xifres, fets, promeses, atribucions, comparatives) contrastades amb fonts.",
        "Veredicte per defecte INVERIFICABLE. MAI FALS ni ENGANYOS sense una font citada a `fonts` (acta, decret, un altre ple, un compromís o un document) i `evidencia` que expliqui la discrepància; indica `dadaCorrecta` quan la sàpigues.",
        "`confianca` 0…1 honesta. Prioritza afirmacions amb impacte polític. Pots fer servir decrets (`llistar_decrets`, `obtenir_decret`) i documents/actes dels plens.",
      ],
      estrategia: [
        "`oportunitats`, `vulnerabilitats` i `argumentari` són per a NOSALTRES: el grup `grupPropiId` i/o els regidors de `regidorsPropisIds` (p. ex. regidors NO ADSCRITS o independents del nostre espai: aleshores, pensa-les per a aquestes persones concretes, amb els seus recursos limitats —sense grup, menys temps de paraula—, i no per al pseudogrup dels no adscrits sencer). Si tots dos són buits, fes-les neutrals o deixa-les buides.",
        "`contradiccionsTransversals.explotable` només si es pot sostenir públicament amb les referències que dones.",
        "`prediccions`: probabilitat realista basada en el comportament de vot (`basatEn`).",
      ],
      numeros: [
        "NO calculis ni enviïs els números que ja dona Clio a `calcul` (vots per grup, % d'èxit, sintonia amb el govern, cohesió, temps de paraula, preguntes, balanç de compromisos, coincidència de vot...). Fes-los servir per interpretar.",
        "Els teus `kpis` i `indicadors` són VALORACIONS que només tu pots fer (to, coherència, nombre de falsedats, intensitat d'un conflicte...), amb `sentitBo` quan tingui sentit.",
      ],
    },
    esquemes: {
      PLE: z.toJSONSchema(analisiPleSchema),
      MULTI: z.toJSONSchema(analisiMultiV2Schema),
      SEGUIMENT: z.toJSONSchema(seguimentSchema),
      TRANSCRIPCIO: z.toJSONSchema(correccioTranscripcioSchema),
    },
  };
}

// ─── Documents adjunts (actes) ────────────────────────────────────────────────

/** Caràcters de text d'un document per pàgina */
export const DOCUMENT_PAGINA = 100_000;
/** Mida màxima del fitxer original que s'envia per MCP (base64) */
export const DOCUMENT_MAX_MCP_BYTES = 15 * 1024 * 1024;

type DocumentMeta = { id: string; tipus: string; nom: string; mimeType: string; mida: number; caracters: number; pagines: number | null };

/** Llista de documents d'un ple i l'avís perquè la IA sàpiga que hi ha l'acta. */
function documentsPle(docs: DocumentMeta[]) {
  const acta = docs.find((d) => d.tipus === "ACTA");
  return {
    documents: docs.map((d) => ({
      docId: d.id, tipus: d.tipus, descripcio: TIPUS_DOCUMENT_LABEL[d.tipus as TipusDocument] ?? d.tipus, nom: d.nom, mimeType: d.mimeType,
      midaKB: Math.round(d.mida / 1024), pagines: d.pagines, teText: d.caracters > 0,
    })),
    avisActa: acta
      ? `ACTA OFICIAL DISPONIBLE (docId ${acta.id}). L'acta és la font oficial de les votacions (resultat i vot de cada grup), els acords, l'assistència i les absències. Llegeix-la amb \`obtenir_document_ple\` (slug, pleId, docId) abans d'analitzar i prioritza-la sobre la transcripció per als vots.${acta.caracters > 0 ? "" : " No té text extret (PDF escanejat): demana-la amb `fitxer: true` per rebre el PDF original."}`
      : "Aquest ple no té l'acta adjunta: els vots s'han de deduir de la transcripció (indica-ho a `limitacions`).",
  };
}

export async function obtenirDocumentPle(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; pleId: string; docId?: string; pagina?: number; fitxer?: boolean }
) {
  const access = await accesEspai(user, input.slug);
  const espaiId = access.espai.id;
  const docs = await prisma.municipiPleDocument.findMany({
    where: { espaiId, pleId: input.pleId },
    orderBy: { createdAt: "asc" },
    select: { id: true, tipus: true, nom: true, mimeType: true, mida: true, caracters: true, pagines: true, path: true, text: true },
  });
  if (!docs.length) throw new McpToolError("Aquest ple no té cap document adjunt", "NOT_FOUND");
  // Sense docId: l'acta més recent (o el primer document)
  const doc = input.docId ? docs.find((d) => d.id === input.docId) : [...docs].reverse().find((d) => d.tipus === "ACTA") ?? docs[0];
  if (!doc) throw new McpToolError("Document no trobat en aquest ple", "NOT_FOUND");

  const text = doc.text ?? "";
  const pagines = Math.max(1, Math.ceil(text.length / DOCUMENT_PAGINA));
  const pagina = Math.min(Math.max(input.pagina ?? 1, 1), pagines);
  let ini = (pagina - 1) * DOCUMENT_PAGINA;
  if (ini > 0) ini = text.lastIndexOf("\n", ini) + 1;
  let fi = Math.min(text.length, pagina * DOCUMENT_PAGINA);
  if (fi < text.length) fi = Math.max(ini, text.lastIndexOf("\n", fi));

  // El fitxer original s'adjunta si es demana o si no hi ha text (PDF escanejat)
  const volFitxer = input.fitxer === true || !text;
  let fitxer: { base64: string; mimeType: string } | null = null;
  let avisFitxer: string | null = null;
  if (volFitxer) {
    if (doc.mida > DOCUMENT_MAX_MCP_BYTES) avisFitxer = `El fitxer original (${Math.round(doc.mida / 1024 / 1024)} MB) supera el màxim de ${DOCUMENT_MAX_MCP_BYTES / 1024 / 1024} MB per MCP.`;
    else {
      try {
        fitxer = { base64: (await llegirFitxerDocument(doc.path)).toString("base64"), mimeType: doc.mimeType.split(";")[0] };
      } catch {
        avisFitxer = "El fitxer original ja no és disponible al servidor.";
      }
    }
  }

  await auditMcp(user, apiKeyId, "obtenir_document_ple", { espaiId, pleId: input.pleId, docId: doc.id, pagina, fitxer: !!fitxer });
  return {
    dades: {
      docId: doc.id, pleId: input.pleId, tipus: doc.tipus, descripcio: TIPUS_DOCUMENT_LABEL[doc.tipus as TipusDocument] ?? doc.tipus,
      nom: doc.nom, mimeType: doc.mimeType, midaKB: Math.round(doc.mida / 1024), paginesPdf: doc.pagines,
      altresDocuments: docs.filter((d) => d.id !== doc.id).map((d) => ({ docId: d.id, tipus: d.tipus, nom: d.nom })),
      ...(doc.tipus === "ACTA"
        ? { us: "Acta oficial: font prioritària per a votacions, acords i assistència. Marca `font: \"ACTA\"` (o \"AMBDUES\") a les votacions que en surtin." }
        : {}),
      text: text
        ? { pagina, pagines, format: "Text extret del document (les pàgines del PDF van separades per «---»)", contingut: text.slice(ini, fi) }
        : null,
      ...(text ? {} : { avisText: "No s'ha pogut extreure text del document (probablement és un PDF escanejat). S'adjunta el fitxer original perquè el llegeixis directament." }),
      fitxerAdjunt: !!fitxer,
      ...(avisFitxer ? { avisFitxer } : {}),
    },
    fitxer,
    uri: `clio://municipi/${input.slug}/ple/${input.pleId}/document/${doc.id}`,
    nom: doc.nom,
  };
}

// ─── Lectura ──────────────────────────────────────────────────────────────────

export async function llistarMunicipis(user: McpAuthUser, apiKeyId: string) {
  const espais = await listUserEspais(user.id);
  const out = [];
  for (const e of espais) {
    const access = await getMunicipiAccess(await usuariMunicipi(user), e.slug);
    if (!access || !canEnterMunicipi(access)) continue;
    const [plens, completats] = await Promise.all([
      prisma.municipiPle.count({ where: { espaiId: e.id } }),
      prisma.municipiPle.count({ where: { espaiId: e.id, estat: "COMPLETAT" } }),
    ]);
    out.push({
      slug: e.slug, nom: e.nom, descripcio: e.descripcio, rol: e.rolNom,
      permisos: {
        plens: canMunicipi(access, "plens", "VIEW"),
        decrets: canMunicipi(access, "decrets", "VIEW"),
        juntes: canMunicipi(access, "juntes", "VIEW"),
        preparacio: canMunicipi(access, "preparacio", "VIEW"),
        programa: canMunicipi(access, "programa", "VIEW"),
        programaEdicio: canMunicipi(access, "programa", "EDIT"),
        reunions: canMunicipi(access, "reunions", "VIEW"),
      },
      plens, plensTranscrits: completats, uri: `clio://municipi/${e.slug}`,
    });
  }
  await auditMcp(user, apiKeyId, "llistar_municipis", { n: out.length });
  return out;
}

function nomGrup(grups: Map<string, GrupMunicipal>, clau: string | null): string | null {
  if (!clau) return null;
  if (clau === GRUP_NO_ADSCRIT) return "No adscrit/a";
  const g = grups.get(clau);
  return g ? (g.sigles ? `${g.sigles} — ${g.nom}` : g.nom) : null;
}

export async function obtenirMunicipi(user: McpAuthUser, apiKeyId: string, slug: string) {
  const access = await accesEspai(user, slug);
  const espaiId = access.espai.id;
  const [grups, regidors, plens, compromisos] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiPle.findMany({
      where: { espaiId },
      orderBy: [{ dataPle: "desc" }, { createdAt: "desc" }],
      select: {
        id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, descripcio: true, ordreDia: true, estat: true,
        duradaSegons: true, youtubeUrl: true, analisiAt: true, numParlants: true,
        documents: { select: { tipus: true } },
        _count: { select: { propostesIA: { where: { estat: "PENDENT" } } } },
      },
    }),
    prisma.municipiCompromis.findMany({ where: { espaiId, estat: { in: ["PENDENT_VERIFICACIO", "EN_CURS"] } }, orderBy: { numero: "asc" }, take: 300 }),
  ]);
  const regidorsDto = regidors.map(serialitzarRegidor);
  const grupsDto = grups.map(serialitzarGrup);
  const grupPerId = new Map(grupsDto.map((g) => [g.id, g]));
  await auditMcp(user, apiKeyId, "obtenir_municipi", { espaiId });
  return {
    municipi: { slug: access.espai.slug, nom: access.espai.nom, descripcio: access.espai.descripcio },
    grups: grupsDto.map((g) => ({ id: g.id, nom: g.nom, sigles: g.sigles, govern: g.govern, propi: !!g.propi, actiu: g.actiu, descripcio: g.descripcio })),
    grupPropiId: grupsDto.find((g) => g.propi)?.id ?? null,
    regidorsPropisIds: regidorsDto.filter((r) => r.propi).map((r) => r.id),
    regidors: regidorsDto.map((r) => ({
      id: r.id, nom: r.nom, rol: REGIDOR_ROL_LABEL[r.rol], carrec: r.carrec, grupActual: nomGrup(grupPerId, r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId),
      grupActualId: r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId, portaveu: r.portaveu, propi: !!r.propi, dataAlta: r.dataAlta, dataBaixa: r.dataBaixa, motiuBaixa: r.motiuBaixa,
      substitueixId: r.substitueixId,
      historialGrups: r.adscripcions.map((a) => ({ grupId: a.tipus === "NO_ADSCRIT" ? GRUP_NO_ADSCRIT : a.grupId, tipus: a.tipus, desde: a.desde, fins: a.fins, notes: a.notes })),
    })),
    plens: plens.map((p) => {
      const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle: p.dataPle });
      return {
        id: p.id, titol: p.titol, periode: periode ? formatPeriode(periode) : null, dataCelebracio: p.dataPle?.toISOString().slice(0, 10) ?? null,
        estat: p.estat, duradaMinuts: p.duradaSegons ? Math.round(p.duradaSegons / 60) : null, teOrdreDia: !!p.ordreDia,
        descripcio: p.descripcio, youtube: p.youtubeUrl, analisiAcceptadaAt: p.analisiAt?.toISOString() ?? null,
        analisisPendents: p._count.propostesIA,
        teActa: p.documents.some((d) => d.tipus === "ACTA"),
        documents: p.documents.length,
      };
    }),
    compromisosPendents: compromisos.map((c) => ({
      id: c.id, numero: c.numero, pleId: c.pleId, text: c.text, autorRegidorId: c.autorRegidorId, grupId: c.grupId, tema: c.tema,
      tipus: c.tipus, dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null, estat: c.estat,
    })),
    guiaAnalisi: guiaAnalisi(isClioAdmin(await usuariMunicipi(user))),
  };
}

export async function obtenirPle(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; pleId: string; pagina?: number; nomesAnalisi?: boolean; perSegments?: boolean }
) {
  const access = await accesEspai(user, input.slug);
  const espaiId = access.espai.id;
  const ple = await prisma.municipiPle.findFirst({
    where: { id: input.pleId, espaiId },
    include: { documents: { select: { id: true, tipus: true, nom: true, mimeType: true, mida: true, caracters: true, pagines: true }, orderBy: { createdAt: "asc" } } },
  });
  if (!ple) throw new McpToolError("Ple no trobat", "NOT_FOUND");
  const [grups, regidorsRaw, compromisos] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId } }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true } }),
    prisma.municipiCompromis.findMany({ where: { espaiId, pleId: ple.id }, orderBy: { numero: "asc" } }),
  ]);
  const grupsDto = grups.map(serialitzarGrup);
  const grupPerId = new Map(grupsDto.map((g) => [g.id, g]));
  const regidors: Regidor[] = regidorsRaw.map(serialitzarRegidor);
  const regPerId = new Map(regidors.map((r) => [r.id, r]));
  const dataPle = ple.dataPle?.toISOString() ?? null;
  const periode = periodeEfectiu({ periodeAny: ple.periodeAny, periodeMes: ple.periodeMes, dataPle });
  const ref = dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes });

  const comp = composicioEnData(regidors, ref);
  const composicio = {
    data: ref?.toISOString().slice(0, 10) ?? null,
    escons: Object.entries(comp).map(([clau, n]) => ({ grupId: clau || null, grup: clau ? nomGrup(grupPerId, clau) : "Sense grup", govern: grupPerId.get(clau)?.govern ?? false, escons: n })),
    regidorsEnCarrec: regidors
      .filter((r) => regidorActiuEnData(r, ref))
      .map((r) => ({ id: r.id, nom: r.nom, rol: REGIDOR_ROL_LABEL[r.rol], carrec: r.carrec, grupId: grupEnData(r, ref), grup: nomGrup(grupPerId, grupEnData(r, ref)) })),
  };

  const base = {
    id: ple.id, titol: ple.titol, periode: periode ? formatPeriode(periode) : null, dataCelebracio: dataPle?.slice(0, 10) ?? null,
    descripcio: ple.descripcio, ordreDia: ple.ordreDia ? ple.ordreDia.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [],
    youtube: ple.youtubeUrl, duradaSegons: ple.duradaSegons, estat: ple.estat,
    analisiVigent: ple.analisi ?? null, analisiAcceptadaAt: ple.analisiAt?.toISOString() ?? null,
    compromisos: compromisos.map((c) => ({ id: c.id, numero: c.numero, text: c.text, estat: c.estat, dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null })),
    composicio,
    ...documentsPle(ple.documents),
  };
  if (input.nomesAnalisi) {
    await auditMcp(user, apiKeyId, "obtenir_ple", { espaiId, pleId: ple.id, nomesAnalisi: true });
    return base;
  }

  const t = ple.transcripcio as unknown as PleTranscripcio | null;
  let linies: string[] = [];
  const parlants = mapaDe(ple.parlants);
  const veusSenseIdentificar = new Set<string>();
  const quiEs = (regidorId: string | null, speaker: string | null) => {
    const r = regidorId ? regPerId.get(regidorId) : undefined;
    if (r) {
      const g = nomGrup(grupPerId, grupEnData(r, ref));
      return `${r.nom}${g ? ` (${g})` : ""} {regidorId:${r.id}}`;
    }
    if (speaker) veusSenseIdentificar.add(speaker);
    return `${nomParlant(speaker, parlants)} [no identificat${speaker ? `, veu ${speaker}` : ""}]`;
  };
  if (t?.segments?.length && input.perSegments) {
    // Una línia per segment amb el seu número (per a les correccions de la fase TRANSCRIPCIO)
    const pr = mapaDe(ple.parlantsRegidors);
    const sr = mapaDe(ple.segmentsRegidors);
    linies = t.segments.map((seg, i) => {
      const forcat = sr[String(i)];
      const rid = forcat !== undefined ? forcat || null : seg.speaker ? pr[seg.speaker] || null : null;
      return `#${i} [${formatTemps(seg.start)}–${formatTemps(seg.end)}] ${quiEs(rid, seg.speaker)}${seg.speaker ? ` <${seg.speaker}>` : ""}: ${seg.text.trim()}`;
    });
  } else if (t?.segments?.length) {
    const torns = tornsEfectius(t.segments, mapaDe(ple.parlantsRegidors), mapaDe(ple.segmentsRegidors));
    linies = torns.map((x) => {
      const r = x.regidorId ? regPerId.get(x.regidorId) : undefined;
      let qui: string;
      if (r) {
        const g = nomGrup(grupPerId, grupEnData(r, ref));
        qui = `${r.nom}${g ? ` (${g})` : ""} {regidorId:${r.id}}`;
      } else {
        qui = `${nomParlant(x.speaker, parlants)} [no identificat${x.speaker ? `, veu ${x.speaker}` : ""}]`;
        if (x.speaker) veusSenseIdentificar.add(x.speaker);
      }
      return `[${formatTemps(x.start)}] ${qui}: ${x.text}`;
    });
  }
  const text = linies.join("\n");
  const pagines = Math.max(1, Math.ceil(text.length / TRANSCRIPCIO_PAGINA));
  const pagina = Math.min(Math.max(input.pagina ?? 1, 1), pagines);
  // Talla per línies senceres
  let ini = (pagina - 1) * TRANSCRIPCIO_PAGINA;
  if (ini > 0) ini = text.lastIndexOf("\n", ini) + 1;
  let fi = Math.min(text.length, pagina * TRANSCRIPCIO_PAGINA);
  if (fi < text.length) fi = text.lastIndexOf("\n", fi);

  await auditMcp(user, apiKeyId, "obtenir_ple", { espaiId, pleId: ple.id, pagina });
  return {
    ...base,
    transcripcio: {
      idioma: t?.idioma ?? null,
      format: input.perSegments
        ? "#N [inici–fi] Nom (Grup el dia del ple) {regidorId:...} <veu>: text — una línia per segment; N és el número que cal fer servir a les correccions"
        : "[hh:mm:ss] Nom (Grup el dia del ple) {regidorId:...}: text — una línia per torn de paraula (perSegments: true per veure els segments numerats)",
      veusSenseIdentificar: Array.from(veusSenseIdentificar),
      pagina, paginesTranscripcio: pagines,
      text: text.slice(ini, fi),
    },
  };
}

/**
 * Fase 2: les anàlisis de fase 1 acceptades d'un municipi en una sola crida,
 * amb les dades de cada ple i el temps de paraula per grup i per regidor que
 * calcula Clio (no l'ha d'estimar la IA). Paginat per mida.
 *
 * Per actualitzar la transversal (incremental): `nomesNous: true` només torna
 * els plens que la vigent no inclou o que s'han reanalitzat després. La primera
 * pàgina porta també la transversal vigent (retallada), els plens pendents, els
 * compromisos per verificar i els indicadors calculats per Clio (`calcul`).
 */
export async function obtenirAnalisis(user: McpAuthUser, apiKeyId: string, input: { slug: string; pagina?: number; desde?: string; fins?: string; nomesNous?: boolean }) {
  const access = await accesEspai(user, input.slug);
  const espaiId = access.espai.id;
  const [plens, grups, regidorsRaw, vigentRaw, compromisosObert] = await Promise.all([
    prisma.municipiPle.findMany({
      where: { espaiId, estat: "COMPLETAT", analisi: { not: Prisma.DbNull } },
      orderBy: [{ periodeAny: "asc" }, { periodeMes: "asc" }, { dataPle: "asc" }],
      select: { id: true, titol: true, dataPle: true, periodeAny: true, periodeMes: true, ordreDia: true, duradaSegons: true, analisi: true, analisiAt: true, transcripcio: true, parlantsRegidors: true, segmentsRegidors: true, documents: { where: { tipus: "ACTA" }, select: { id: true } } },
    }),
    prisma.municipiGrup.findMany({ where: { espaiId } }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true } }),
    prisma.municipiAnalisiProposta.findFirst({
      where: { espaiId, fase: "MULTI", estat: "ACCEPTADA" },
      orderBy: { revisatAt: "desc" },
      select: { id: true, contingut: true, revisatAt: true },
    }),
    prisma.municipiCompromis.findMany({
      where: { espaiId, estat: { in: ["PENDENT_VERIFICACIO", "EN_CURS"] } },
      orderBy: { numero: "asc" },
      take: 300,
      select: { id: true, numero: true, text: true, pleId: true, grupId: true, autorRegidorId: true, tema: true, estat: true, dataPrevista: true, seguiment: true },
    }),
  ]);
  const grupPerId = new Map(grups.map((g) => [g.id, serialitzarGrup(g)]));
  const regidors = regidorsRaw.map(serialitzarRegidor);
  const regPerId = new Map(regidors.map((r) => [r.id, r]));
  const vigent = vigentRaw ? normalitzaMulti(vigentRaw.contingut) : null;
  const inclosos = new Set(vigent?.analisi.pleIds ?? []);
  const nou = (p: { id: string; analisiAt: Date | null }) =>
    !inclosos.has(p.id) || (!!vigentRaw?.revisatAt && !!p.analisiAt && p.analisiAt > vigentRaw.revisatAt);

  const items = plens
    .filter((p) => !input.nomesNous || nou(p))
    .map((p) => {
      const dataPle = p.dataPle?.toISOString() ?? null;
      const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle });
      const ref = dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes });
      // Temps de paraula exacte (Clio), per grup del dia del ple i per regidor
      const perGrup: Record<string, number> = {};
      const perRegidor: Record<string, number> = {};
      const t = p.transcripcio as unknown as PleTranscripcio | null;
      if (t?.segments?.length) {
        for (const x of tornsEfectius(t.segments, mapaDe(p.parlantsRegidors), mapaDe(p.segmentsRegidors))) {
          const durada = Math.max(0, x.end - x.start);
          const r = x.regidorId ? regPerId.get(x.regidorId) : undefined;
          const g = r ? grupEnData(r, ref) ?? "sense_grup" : "no_identificat";
          perGrup[g] = Math.round((perGrup[g] ?? 0) + durada);
          if (r) perRegidor[r.id] = Math.round((perRegidor[r.id] ?? 0) + durada);
        }
      }
      return {
        pleId: p.id, titol: p.titol, periode: periode ? formatPeriode(periode) : null, clauPeriode: periode ? `${periode.any}-${String(periode.mes).padStart(2, "0")}` : null,
        dataCelebracio: dataPle?.slice(0, 10) ?? null, duradaSegons: p.duradaSegons,
        inclosEnTransversal: inclosos.has(p.id),
        ordreDia: p.ordreDia ? p.ordreDia.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : [],
        actaDocId: p.documents[0]?.id ?? null,
        composicio: composicioEnData(regidors, ref),
        tempsParlaSegons: { perGrup, perRegidor },
        analisi: p.analisi, analisiAcceptadaAt: p.analisiAt?.toISOString() ?? null,
      };
    })
    .filter((x) => (!input.desde || (x.clauPeriode ?? "") >= input.desde) && (!input.fins || (x.clauPeriode ?? "9999") <= input.fins));

  // Paginació per mida (les anàlisis poden ser llargues)
  const pagines: typeof items[] = [];
  let actual: typeof items = [];
  let mida = 0;
  for (const it of items) {
    const m = JSON.stringify(it).length;
    if (actual.length && mida + m > TRANSCRIPCIO_PAGINA) {
      pagines.push(actual);
      actual = [];
      mida = 0;
    }
    actual.push(it);
    mida += m;
  }
  if (actual.length) pagines.push(actual);
  const pagina = Math.min(Math.max(input.pagina ?? 1, 1), Math.max(1, pagines.length));

  // Context de la transversal (només a la primera pàgina)
  let context: Record<string, unknown> = {};
  if (pagina === 1) {
    const dades = await carregarDadesTransversal(espaiId);
    const calcul = calcularMulti(dades.input);
    const avui = new Date().toISOString().slice(0, 10);
    const a = vigent?.analisi;
    context = {
      grupPropiId: dades.grupPropiId,
      regidorsPropisIds: calcul.regidorsPropisIds,
      transversalVigent: a
        ? {
            propostaId: vigentRaw!.id,
            acceptadaAt: vigentRaw!.revisatAt?.toISOString() ?? null,
            versioOriginal: vigent!.v1 ? 1 : 2,
            dataTall: a.dataTall || null,
            pleIds: a.pleIds,
            titular: a.titular,
            resum: a.resum,
            kpis: a.kpis,
            indicadors: a.indicadors,
            verificacions: a.verificacions.map((v) => ({ afirmacio: v.afirmacio, autorRegidorId: v.autorRegidorId, ref: v.ref, veredicte: v.veredicte, tema: v.tema })),
            contradiccionsTransversals: a.contradiccionsTransversals,
            oportunitats: a.oportunitats.map((o) => ({ titol: o.titol, tipus: o.tipus, tema: o.tema, prioritat: o.prioritat })),
            vulnerabilitats: a.vulnerabilitats.map((o) => ({ titol: o.titol, tema: o.tema, origen: o.origen })),
            alertes: a.alertes,
            posicionsTema: a.posicionsTema,
            canvisVot: a.canvisVot,
            propostesRecuperades: a.propostesRecuperades,
            aliances: a.aliances,
            prediccions: a.prediccions,
            argumentari: a.argumentari.map((x) => ({ tema: x.tema, missatges: x.missatges })),
            cronologia: a.cronologia.map((c) => ({ data: c.data, pleId: c.pleId, titol: c.titol })),
            limitacions: a.limitacions,
            avis: vigent!.v1 ? "La vigent és v1 (text): converteix-la a v2 (dades) en aquesta actualització." : undefined,
          }
        : null,
      plensNoInclosos: coberturaDe(dades.plens, a?.pleIds ?? [], vigentRaw?.revisatAt ?? null).pendents,
      compromisosPerVerificar: compromisosObert.map((c) => {
        const hist = Array.isArray(c.seguiment) ? (c.seguiment as Array<{ data?: string; estat?: string; nota?: string; origen?: string }>) : [];
        const darrer = hist[hist.length - 1];
        const dp = c.dataPrevista?.toISOString().slice(0, 10) ?? null;
        return {
          id: c.id, numero: c.numero, text: c.text, pleId: c.pleId, grupId: c.grupId, autorRegidorId: c.autorRegidorId, tema: c.tema, estat: c.estat,
          dataPrevista: dp, vencut: !!dp && dp < avui,
          darrerSeguiment: darrer ? { data: darrer.data, estat: darrer.estat, nota: darrer.nota, origen: darrer.origen } : null,
        };
      }),
      calcul: { ...calcul, evolucioSentiment: undefined, scorecardRegidors: calcul.scorecardRegidors.slice(0, 40) },
      notaCalcul: "`calcul` són indicadors objectius calculats per Clio sobre totes les anàlisis acceptades: fes-los servir, no els recalculis ni els enviïs.",
    };
  }

  await auditMcp(user, apiKeyId, "obtenir_analisis", { espaiId, n: items.length, pagina, nomesNous: !!input.nomesNous });
  return {
    municipi: access.espai.nom,
    grups: Array.from(grupPerId.values()).map((g) => ({ id: g.id, nom: g.nom, sigles: g.sigles, govern: g.govern, propi: !!g.propi })),
    regidors: regidors.map((r) => ({ id: r.id, nom: r.nom, rol: REGIDOR_ROL_LABEL[r.rol], substitueixId: r.substitueixId, dataAlta: r.dataAlta, dataBaixa: r.dataBaixa })),
    plensAmbAnalisi: plens.length,
    plensRetornats: items.length,
    nomesNous: !!input.nomesNous,
    pagina, pagines: Math.max(1, pagines.length),
    ...context,
    analisis: pagines[pagina - 1] ?? [],
  };
}

export async function cercaPlensMcp(user: McpAuthUser, apiKeyId: string, input: { slug: string; query: string; pleId?: string; limit?: number }) {
  const access = await accesEspai(user, input.slug);
  const r = await cercaPlens(access.espai.id, input.query, { pleId: input.pleId ?? null, limit: input.limit ?? 20 }, { potDecrets: canMunicipi(access, "decrets", "VIEW") });
  await auditMcp(user, apiKeyId, "cerca_plens", { espaiId: access.espai.id, hits: r.hits.length });
  return r.hits.map((h) => ({
    tipus: h.tipus, pleId: h.pleId, decretId: h.tipus === "decret" ? h.id : undefined, titol: h.titol,
    periode: h.periodeAny && h.periodeMes ? formatPeriode({ any: h.periodeAny, mes: h.periodeMes }) : null,
    moment: h.inici != null ? formatTemps(h.inici) : null, segons: h.inici,
    qui: h.regidor ? `${h.regidor.nom}${h.regidor.grupNom ? ` (${h.regidor.grupNom})` : ""}` : h.parlant,
    regidorId: h.regidor?.id ?? null, text: h.text, score: Math.round(h.score * 100) / 100,
  }));
}

export async function llistarCompromisos(user: McpAuthUser, apiKeyId: string, input: { slug: string; estat?: string }) {
  const access = await accesEspai(user, input.slug);
  const items = await prisma.municipiCompromis.findMany({
    where: { espaiId: access.espai.id, ...(input.estat ? { estat: input.estat } : {}) },
    include: { ple: { select: { titol: true, dataPle: true } } },
    orderBy: { numero: "asc" },
  });
  await auditMcp(user, apiKeyId, "llistar_compromisos", { espaiId: access.espai.id, n: items.length });
  return items.map((c) => ({
    id: c.id, numero: c.numero, pleId: c.pleId, ple: c.ple.titol, dataCompromis: c.ple.dataPle?.toISOString().slice(0, 10) ?? null,
    text: c.text, autorRegidorId: c.autorRegidorId, grupId: c.grupId, tema: c.tema, tipus: c.tipus,
    dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null, segonsVideo: c.inici, cita: c.cita, estat: c.estat,
    seguiment: c.seguiment ?? [],
  }));
}

export async function llistarDecrets(user: McpAuthUser, apiKeyId: string, input: { slug: string; query?: string; limit?: number }) {
  const access = await accesEspai(user, input.slug, "decrets");
  const q = input.query?.trim();
  const items = await prisma.municipiDecret.findMany({
    where: {
      espaiId: access.espai.id,
      ...(q ? { OR: [{ titol: { contains: q, mode: "insensitive" as const } }, { numero: { contains: q, mode: "insensitive" as const } }, { resum: { contains: q, mode: "insensitive" as const } }] } : {}),
    },
    orderBy: { data: "desc" },
    take: Math.min(input.limit ?? 50, 200),
    select: { id: true, numero: true, titol: true, data: true, resum: true, temesPrincipals: true },
  });
  await auditMcp(user, apiKeyId, "llistar_decrets", { espaiId: access.espai.id, n: items.length });
  return items.map((d) => ({ id: d.id, numero: d.numero, titol: d.titol, data: d.data.toISOString().slice(0, 10), resum: d.resum, temes: d.temesPrincipals }));
}

export async function obtenirDecret(user: McpAuthUser, apiKeyId: string, input: { slug: string; decretId: string }) {
  const access = await accesEspai(user, input.slug, "decrets");
  const d = await prisma.municipiDecret.findFirst({
    where: { id: input.decretId, espaiId: access.espai.id },
    select: {
      id: true, numero: true, titol: true, data: true, ajuntament: true, alcalde: true, resum: true, contingut: true, temesPrincipals: true, tags: true,
      fitxerNom: true, ia: true, iaEstat: true, iaError: true, iaModel: true, iaAt: true, categoria: true, importTotal: true, rellevancia: true, numAlertes: true,
    },
  });
  if (!d) throw new McpToolError("Decret no trobat", "NOT_FOUND");
  await auditMcp(user, apiKeyId, "obtenir_decret", { espaiId: access.espai.id, decretId: d.id });
  return {
    ...d, data: d.data.toISOString().slice(0, 10), iaAt: d.iaAt?.toISOString() ?? null,
    permisos: { editar: canMunicipi(access, "decrets", "EDIT"), enviarAnalisi: canMunicipi(access, "decrets.analisi", "EDIT") },
  };
}

// ─── Escriptura (quarantena) ──────────────────────────────────────────────────

export async function enviarAnalisi(
  user: McpAuthUser,
  apiKeyId: string,
  input: { slug: string; fase: FaseAnalisi; pleId?: string; contingut: unknown; model?: string; notes?: string }
) {
  const u = await usuariMunicipi(user);
  if (!isClioAdmin(u)) throw new McpToolError("Només els administradors de Clio poden enviar anàlisis.", "FORBIDDEN");
  if (!(FASES_ANALISI as readonly string[]).includes(input.fase)) throw new McpToolError("Fase no vàlida (PLE, MULTI, SEGUIMENT o TRANSCRIPCIO)", "BAD_INPUT");
  const access = await accesEspai(user, input.slug);
  let contingut = input.contingut;
  if (typeof contingut === "string") {
    try {
      contingut = JSON.parse(contingut);
    } catch {
      throw new McpToolError("`contingut` ha de ser un objecte JSON (o un text JSON vàlid)", "BAD_INPUT");
    }
  }
  try {
    const r = await crearProposta({
      espaiId: access.espai.id, autorId: user.id, fase: input.fase, pleId: input.pleId ?? null,
      contingut, model: input.model ?? null, notes: input.notes ?? null, origen: "MCP",
    });
    await auditMcp(user, apiKeyId, "enviar_analisi", { espaiId: access.espai.id, fase: input.fase, pleId: input.pleId ?? null, propostaId: r.id, avisos: r.avisos.length });
    return {
      propostaId: r.id,
      estat: "PENDENT",
      missatge: "Anàlisi rebuda i desada en QUARANTENA. Un administrador del municipi l'ha de revisar i acceptar a Plens → Anàlisi IA abans que s'apliqui.",
      avisos: r.avisos,
    };
  } catch (e) {
    if (e instanceof AnalisiError) throw new McpToolError(e.message, e.status === 404 ? "NOT_FOUND" : "BAD_INPUT");
    throw e;
  }
}
