/**
 * Dades de DEMOSTRACIÓ del Programa electoral (espai municipal) — per a demos
 * comercials, captures i proves manuals. Municipi i persones FICTICIS.
 *
 * Ús (mai contra producció):
 *   DATABASE_URL=... DEMO_EMAIL=demo@clio.local DEMO_PASSWORD=... npx tsx scripts/seed-programa-demo.ts
 *
 * Crea (o reutilitza) l'espai municipal fictici `sant-miquel-de-vilamar` amb
 * els rols per defecte (createEspaiMunicipal) i dos rols del programa
 * («Cap de llista» i «Coordinació»), i hi afegeix com a membres un usuari
 * ASSESSOR amb DEMO_EMAIL (cap de llista) i tres persones més de l'equip.
 * És idempotent: si el programa de demo ja existeix, l'esborra i el torna a crear.
 */

import type { Prisma } from "@prisma/client";
import { hash } from "bcryptjs";
import { prisma } from "../lib/prisma";
import { createEspaiMunicipal } from "../lib/municipi-db";
import { normalizeMunicipiPermisos } from "../lib/municipi-permissions";
import { calculaCompletesa } from "../lib/programa/completesa";
import { EIXOS_PER_DEFECTE } from "../lib/programa/constants";

const ESPAI_SLUG = "sant-miquel-de-vilamar";
const ESPAI_NOM = "Sant Miquel de Vilamar";

/** Rols del programa electoral de l'espai de demo (la resta de claus queden a NONE). */
const ROLS_DEMO: Array<{ nom: string; descripcio: string; permisos: Record<string, string> }> = [
  {
    nom: "Cap de llista",
    descripcio: "Encapçala la candidatura: edita, coordina i aprova el programa electoral",
    permisos: { programa: "EDIT", "programa.aprovar": "EDIT", "programa.gestionar": "EDIT", "programa.ia": "EDIT", plens: "VIEW", decrets: "VIEW", juntes: "VIEW" },
  },
  {
    nom: "Coordinació",
    descripcio: "Coordina l'equip del programa electoral (sense aprovar-lo)",
    permisos: { programa: "EDIT", "programa.gestionar": "EDIT", "programa.ia": "EDIT", plens: "VIEW", decrets: "VIEW", juntes: "VIEW" },
  },
];

async function espaiDemo() {
  const espai = (await prisma.espaiMunicipal.findUnique({ where: { slug: ESPAI_SLUG } })) ?? (await createEspaiMunicipal({ slug: ESPAI_SLUG, nom: ESPAI_NOM, descripcio: "Espai municipal FICTICI per a demostracions del programa electoral" }));
  const rols: Record<string, string> = {};
  for (const r of ROLS_DEMO) {
    const permisos = normalizeMunicipiPermisos(r.permisos) as unknown as Prisma.InputJsonValue;
    const rol = await prisma.municipiRol.upsert({
      where: { espaiId_nom: { espaiId: espai.id, nom: r.nom } },
      create: { espaiId: espai.id, nom: r.nom, descripcio: r.descripcio, sistema: false, permisos },
      update: { descripcio: r.descripcio, permisos },
    });
    rols[r.nom] = rol.id;
  }
  // Rol per defecte "Assessor" (programa EDIT + IA) per a la resta de l'equip
  const assessor = await prisma.municipiRol.findUnique({ where: { espaiId_nom: { espaiId: espai.id, nom: "Assessor" } } });
  if (!assessor) throw new Error("L'espai de demo no té el rol per defecte «Assessor»");
  rols.Assessor = assessor.id;
  return { espai, rols };
}

async function membre(espaiId: string, userId: string, rolId: string) {
  await prisma.municipiMembre.upsert({
    where: { espaiId_userId: { espaiId, userId } },
    create: { espaiId, userId, rolId },
    update: { rolId },
  });
}

const DIA = 86_400_000;
const fa = (dies: number) => new Date(Date.now() - dies * DIA);
const d = (dies: number) => new Date(Date.now() + dies * DIA);

async function usuari(email: string, name: string, password?: string) {
  const ex = await prisma.user.findUnique({ where: { email } });
  if (ex) return ex;
  return prisma.user.create({
    data: { email, name, role: "ASSESSOR", passwordHash: await hash(password ?? Math.random().toString(36) + Date.now(), 12) },
  });
}

async function main() {
  const email = process.env.DEMO_EMAIL;
  const password = process.env.DEMO_PASSWORD;
  if (!email || !password) throw new Error("Cal DEMO_EMAIL i DEMO_PASSWORD");
  if (/prod/i.test(process.env.DATABASE_URL ?? "") || process.env.NODE_ENV === "production") throw new Error("No s'executa contra producció");

  const cap = await usuari(email, "Marta Vilaró", password);
  const coord = await usuari("coordinacio.demo@clio.local", "Jordi Casals");
  const red1 = await usuari("redaccio.demo@clio.local", "Laia Font");
  const col = await usuari("militancia.demo@clio.local", "Pere Soler");

  const { espai, rols } = await espaiDemo();
  await membre(espai.id, cap.id, rols["Cap de llista"]);
  await membre(espai.id, coord.id, rols["Coordinació"]);
  await membre(espai.id, red1.id, rols.Assessor);
  await membre(espai.id, col.id, rols.Assessor);

  await prisma.programaElectoral.deleteMany({ where: { espaiId: espai.id, eleccioAny: 2027 } });

  const programa = await prisma.programaElectoral.create({
    data: {
      espaiId: espai.id,
      eleccioAny: 2027,
      titol: "Programa electoral Sant Miquel de Vilamar 2027",
      lema: "Recuperem el nostre poble",
      capLlistaNom: "Marta Vilaró",
      dataEleccions: new Date("2027-05-23T00:00:00Z"),
      creatPer: coord.id,
      dadesMunicipi: { poblacio: 28450, alcalde: "Alcalde actual (demo)", partitGovern: "EV", pressupostTotal: 41_200_000, composicioPle: [{ partit: "EV", regidors: 9 }, { partit: "JxP", regidors: 6 }, { partit: "AC", regidors: 3 }, { partit: "Altres", regidors: 3 }] },
      configuracio: { partitsRivals: ["EV", "JxP"], barris: ["Centre", "Can Roca", "El Pla", "La Riera", "Polígon Nord"], transversals: ["Seguretat", "Identitat"], coordinadorPotAprovar: false, document: { incloureCostos: true, incloureCalendari: true, incloureIndicadors: true } },
      textIntroduccio: "Veïns i veïnes de Sant Miquel,\n\nAquest programa és fruit de mesos d'escolta: reunions amb entitats, comerciants i veïns de tots els barris. No és una llista de desitjos: és un compromís concret, amb calendari i amb pressupost.\n\n**Marta Vilaró**, cap de llista",
    },
  });

  const eixos: Awaited<ReturnType<typeof prisma.programaEix.create>>[] = [];
  for (let i = 0; i < EIXOS_PER_DEFECTE.length; i++) {
    const e = EIXOS_PER_DEFECTE[i];
    eixos.push(await prisma.programaEix.create({ data: { programaId: programa.id, nom: e.nom, descripcio: e.descripcio, color: e.color, ordre: i } }));
  }
  const [eSeg, eHab, eEco, eSer, eIde, eBon] = eixos;

  type PuntSeed = { eix: typeof eSeg; titol: string; resum: string; estat: Prisma.ProgramaPuntCreateInput["estat"]; prioritat: "ALTA" | "MITJANA" | "BAIXA"; resp: string; ambits: string[]; dataLimit?: Date };
  const puntsSeed: PuntSeed[] = [
    { eix: eSeg, titol: "Seguretat", resum: "Un poble on tothom pugui caminar tranquil a qualsevol hora i a qualsevol barri.", estat: "EN_REVISIO", prioritat: "ALTA", resp: red1.id, ambits: ["seguretat", "civisme", "via_publica"], dataLimit: d(12) },
    { eix: eSeg, titol: "Civisme i espai públic", resum: "Tolerància zero amb les incivilitats i recuperació de places i parcs.", estat: "EN_DESENVOLUPAMENT", prioritat: "ALTA", resp: red1.id, ambits: ["civisme", "residus"], dataLimit: d(25) },
    { eix: eHab, titol: "Habitatge per als joves del poble", resum: "Que els nostres joves no hagin de marxar per poder-se emancipar.", estat: "EN_DESENVOLUPAMENT", prioritat: "ALTA", resp: coord.id, ambits: ["habitatge", "urbanisme"], dataLimit: d(30) },
    { eix: eHab, titol: "Ocupacions i convivència veïnal", resum: "Resposta ràpida i coordinada davant les ocupacions conflictives.", estat: "APROVAT", prioritat: "ALTA", resp: red1.id, ambits: ["habitatge", "seguretat"] },
    { eix: eEco, titol: "Comerç de proximitat", resum: "Un centre viu: aparcament, neteja i menys burocràcia per obrir botiga.", estat: "EN_DESENVOLUPAMENT", prioritat: "MITJANA", resp: coord.id, ambits: ["comerc", "mobilitat"], dataLimit: d(40) },
    { eix: eEco, titol: "Polígon Nord i ocupació", resum: "Atreure empresa i formar el talent local.", estat: "ESBORRANY", prioritat: "MITJANA", resp: coord.id, ambits: ["promocio_economica"] },
    { eix: eSer, titol: "Gent gran", resum: "Acompanyament, accessibilitat i lluita contra la soledat no volguda.", estat: "ESBORRANY", prioritat: "MITJANA", resp: red1.id, ambits: ["gent_gran", "serveis_socials"] },
    { eix: eSer, titol: "Escola i lleure educatiu", resum: "Entorns escolars segurs i oferta de lleure per a tots els infants.", estat: "EN_DESENVOLUPAMENT", prioritat: "BAIXA", resp: red1.id, ambits: ["educacio", "infancia_joventut"] },
    { eix: eIde, titol: "Català i identitat local", resum: "La llengua i les festes com a eix de cohesió.", estat: "APROVAT", prioritat: "MITJANA", resp: coord.id, ambits: ["llengua_identitat", "cultura"] },
    { eix: eBon, titol: "Rebaixa fiscal i transparència", resum: "Congelació de l'IBI i auditoria externa de la despesa.", estat: "EN_REVISIO", prioritat: "ALTA", resp: coord.id, ambits: ["hisenda", "transparencia"], dataLimit: d(8) },
  ];

  const punts: Awaited<ReturnType<typeof prisma.programaPunt.create>>[] = [];
  for (let i = 0; i < puntsSeed.length; i++) {
    const p = puntsSeed[i];
    const ordre = puntsSeed.slice(0, i).filter((x) => x.eix.id === p.eix.id).length;
    punts.push(
      await prisma.programaPunt.create({
        data: {
          programaId: programa.id, eixId: p.eix.id, titol: p.titol, resum: p.resum, estat: p.estat, prioritat: p.prioritat,
          responsableId: p.resp, ambits: p.ambits, dataLimit: p.dataLimit ?? null, ordre, creatPer: coord.id,
          ...(p.estat === "APROVAT" ? { aprovatAt: fa(6), aprovatPer: "Marta Vilaró" } : {}),
          createdAt: fa(40 - i), updatedAt: fa(i % 5),
        },
      })
    );
  }
  const seg = punts[0];

  // ─── Punt "Seguretat" complet ──────────────────────────────────────────────
  const diagnosi = `Sant Miquel ha vist com la percepció d'inseguretat creix any rere any, especialment al barri de **Can Roca** i a l'entorn de l'estació. Els veïns denuncien robatoris en domicilis i vehicles, i la sensació que la Policia Local no arriba.\n\nLa plantilla de Policia Local està per sota de la ràtio recomanada i bona part dels agents es dediquen a tasques administratives. No hi ha cap unitat de proximitat estable als barris i l'enllumenat de diversos carrers és deficient.\n\n- Les queixes al registre municipal relacionades amb seguretat han augmentat respecte del mandat anterior.\n- Els comerciants del centre reclamen més presència policial en horari de tancament.`;
  await prisma.programaPunt.update({
    where: { id: seg.id },
    data: {
      diagnosi,
      problema: "Manca de presència policial als barris, plantilla insuficient i entorns urbans foscos que generen sensació d'impunitat.",
      missatgeClau: "Policia a peu de carrer a tots els barris, 24 hores.",
      transversals: ["Seguretat"],
      ods: [11, 16],
    },
  });

  const base = { programaId: programa.id, puntId: seg.id };
  const els: Prisma.ProgramaElementCreateManyInput[] = [
    { ...base, tipus: "DADA", titol: "Agents de Policia Local per cada 1.000 habitants", estat: "ACCEPTAT", dades: { valor: "1,1", unitat: "agents/1.000 hab.", any: 2025, font: "Pressupost municipal (demo)", tendencia: "BAIXA", comparativa: "Ràtio recomanada: 1,8" }, autorId: red1.id, ordre: 0 },
    { ...base, tipus: "DADA", titol: "Fets delictius coneguts", estat: "ACCEPTAT", dades: { valor: "1.240", unitat: "fets/any", any: 2025, font: "Balanç de seguretat (demo)", tendencia: "PUJA", comparativa: "+14% vs. 2023" }, autorId: red1.id, ordre: 1 },
    { ...base, tipus: "DADA", titol: "Carrers amb enllumenat deficient", estat: "ACCEPTAT", dades: { valor: "37", unitat: "carrers", any: 2026, font: "Inventari d'enllumenat (demo)", tendencia: "ESTABLE" }, autorId: red1.id, ordre: 2 },
    { ...base, tipus: "OBJECTIU", titol: "Arribar a 1,8 agents per cada 1.000 habitants", contingut: "Ampliar la plantilla de forma progressiva durant el mandat.", estat: "ACCEPTAT", dades: { horitzo: "FINAL_MANDAT" }, ordre: 0 },
    { ...base, tipus: "OBJECTIU", titol: "Presència policial estable a tots els barris", estat: "ACCEPTAT", dades: { horitzo: "ANY_1" }, ordre: 1 },
    { ...base, tipus: "OBJECTIU", titol: "Reduir un 20% els robatoris en domicilis", estat: "ACCEPTAT", dades: { horitzo: "FINAL_MANDAT" }, ordre: 2 },
    { ...base, tipus: "INDICADOR", titol: "Ràtio d'agents per 1.000 habitants", estat: "ACCEPTAT", dades: { liniaBase: "1,1", meta: "1,8", unitat: "agents", periodicitat: "ANUAL", font: "RLT Ajuntament" }, ordre: 0 },
    { ...base, tipus: "INDICADOR", titol: "Temps mitjà de resposta a avisos", estat: "ACCEPTAT", dades: { liniaBase: "19 min", meta: "8 min", unitat: "minuts", periodicitat: "TRIMESTRAL", font: "Central de la Policia Local" }, ordre: 1 },
    { ...base, tipus: "MESURA", titol: "Unitat de Policia de Proximitat a cada barri", contingut: "Creació d'una unitat estable de 12 agents assignats per barris, amb patrulla a peu i en bicicleta.", estat: "ACCEPTAT", prioritat: "ALTA", dades: { justificacio: "La proximitat és el factor que més millora la percepció de seguretat.", cost: { tipus: "DESPESA_CORRENT", importMin: 540000, importMax: 620000, periodicitat: "ANUAL", font: "PRESSUPOST_MUNICIPAL" }, calendari: { anyInici: 1, anyFi: 2, fita: "Primer barri operatiu als 100 dies" }, viabilitat: { competencia: "PROPIA", juridica: "ALTA", tecnica: "MITJANA", economica: "MITJANA", politica: "ALTA" }, responsableExecucio: "Regidoria de Seguretat", destacada: true }, ordre: 0 },
    { ...base, tipus: "MESURA", titol: "Pla de xoc d'enllumenat als 37 carrers foscos", contingut: "Substitució per LED i nous punts de llum als carrers detectats a l'inventari.", estat: "ACCEPTAT", prioritat: "ALTA", dades: { cost: { tipus: "INVERSIO", importMin: 380000, importMax: 450000, periodicitat: "UNIC", font: "DIPUTACIO" }, calendari: { anyInici: 1, anyFi: 1 }, viabilitat: { competencia: "PROPIA", juridica: "ALTA", tecnica: "ALTA", economica: "ALTA", politica: "ALTA" }, destacada: true }, ordre: 1 },
    { ...base, tipus: "MESURA", titol: "Videovigilància als accessos del poble i a l'estació", contingut: "Càmeres de lectura de matrícules als accessos principals, amb protocol de protecció de dades.", estat: "ACCEPTAT", prioritat: "MITJANA", dades: { cost: { tipus: "INVERSIO", importMin: 210000, importMax: 260000, periodicitat: "UNIC", font: "SUBVENCIO" }, calendari: { anyInici: 2, anyFi: 2 }, viabilitat: { competencia: "PROPIA", juridica: "MITJANA", tecnica: "ALTA", economica: "ALTA", politica: "MITJANA" } }, ordre: 2 },
    { ...base, tipus: "MESURA", titol: "Oficina d'atenció a la víctima al centre", estat: "EN_CURS", prioritat: "MITJANA", dades: { cost: { tipus: "DESPESA_CORRENT", importMin: 60000, importMax: 80000, periodicitat: "ANUAL" }, calendari: { anyInici: 2 } }, ordre: 3 },
    { ...base, tipus: "MESURA", titol: "Conveni de coordinació amb Mossos per a la nit", estat: "PENDENT", prioritat: "MITJANA", origen: "IA", origenDetall: "Assistent IA · suggerir_mesures", dades: { cost: { tipus: "SENSE_COST" }, calendari: { anyInici: 1 }, viabilitat: { competencia: "IMPULS" } }, ordre: 4 },
    { ...base, tipus: "MESURA", titol: "Segona activitat per a agents veterans a tasques administratives", estat: "DESCARTAT", dades: { motiuDescart: "Inclosa dins la unitat de proximitat" }, ordre: 5 },
    { ...base, tipus: "DEMANDA", titol: "Més patrulles a Can Roca al vespre", contingut: "Recollida en la reunió amb l'AV Can Roca.", estat: "ACCEPTAT", prioritat: "ALTA", dades: { canal: "ACTA", barri: "Can Roca", recurrencia: 14 } },
    { ...base, tipus: "DEMANDA", titol: "Il·luminar el pas inferior de l'estació", estat: "ACCEPTAT", prioritat: "ALTA", dades: { canal: "PORTA_A_PORTA", barri: "El Pla", recurrencia: 9 } },
    { ...base, tipus: "DEMANDA", titol: "Control de les motos que circulen per les places", estat: "EN_CURS", prioritat: "MITJANA", dades: { canal: "XARXES", barri: "Centre", recurrencia: 6 } },
    { ...base, tipus: "NOTICIA", titol: "Els veïns de Can Roca denuncien una onada de robatoris", estat: "ACCEPTAT", data: fa(20), contingut: "Avala la nostra diagnosi: el problema és real i el govern no hi respon.", dades: { url: "https://example.org/noticia-demo-1", mitja: "Diari local (demo)", rellevancia: "SUPORT", resum: "Diverses famílies expliquen robatoris en domicilis durant el darrer mes." } },
    { ...base, tipus: "NOTICIA", titol: "El govern municipal defensa que la seguretat ha millorat", estat: "ACCEPTAT", data: fa(9), dades: { url: "https://example.org/noticia-demo-2", mitja: "Ràdio comarcal (demo)", rellevancia: "CONTRA" } },
    { ...base, tipus: "POSICIO_RIVAL", titol: "Diu que la seguretat no és un problema i que és «alarmisme»", estat: "ACCEPTAT", dades: { partit: "EV", tipusFont: "DECLARACIO", contraposicio: "Les dades del propi Ajuntament mostren un augment dels fets delictius." } },
    { ...base, tipus: "POSICIO_RIVAL", titol: "Proposa més càmeres però no més agents", estat: "ACCEPTAT", dades: { partit: "JxP", tipusFont: "PROGRAMA", contraposicio: "La tecnologia ajuda, però sense agents a peu de carrer no hi ha proximitat." } },
    { ...base, tipus: "RISC", titol: "Dificultat per cobrir places de policia", contingut: "Les convocatòries queden desertes a molts municipis.", estat: "EN_CURS", dades: { tipusRisc: "EXECUCIO", probabilitat: "ALT", impacte: "ALT", mitigacio: "Convocatòria pròpia anticipada, borsa d'interins i incentius d'habitatge per a agents." } },
    { ...base, tipus: "RISC", titol: "Crítica per cost de la plantilla", estat: "PENDENT", dades: { tipusRisc: "ECONOMIC", probabilitat: "MITJA", impacte: "MITJA", mitigacio: "Finançament amb la reducció de despesa en assessors i publicitat institucional." } },
    { ...base, tipus: "ARGUMENT", titol: "«Això costarà una fortuna i pujareu els impostos»", contingut: "Hem calculat el cost i el finançarem reordenant despesa no essencial: assessors, publicitat institucional i contractes externs duplicats.", estat: "ACCEPTAT", dades: { tipusArgument: "CRITICA", respostaCurta: "No pujarem impostos: ho pagarem retallant despesa supèrflua. La seguretat és una prioritat, no un luxe.", origen: "EV" } },
    { ...base, tipus: "ARGUMENT", titol: "«La seguretat és competència dels Mossos»", estat: "ACCEPTAT", dades: { tipusArgument: "CRITICA", respostaCurta: "La Policia Local és competència municipal i és la que coneix el poble. Coordinarem amb Mossos, però no ens amagarem darrere seu." } },
    { ...base, tipus: "ARGUMENT", titol: "Quan tindrem la unitat de proximitat funcionant?", estat: "PENDENT", dades: { tipusArgument: "PREGUNTA_DEBAT", respostaCurta: "El primer barri, als 100 dies. Tots els barris, abans d'acabar el segon any." } },
    { ...base, tipus: "MISSATGE", titol: "Policia a peu de carrer a tots els barris, 24 hores.", estat: "ACCEPTAT", dades: { tipusMissatge: "MISSATGE_CLAU" } },
    { ...base, tipus: "MISSATGE", titol: "Sant Miquel, poble segur.", estat: "ACCEPTAT", dades: { tipusMissatge: "ESLOGAN" } },
    { ...base, tipus: "MISSATGE", titol: "37 carrers foscos. Els il·luminarem tots el primer any.", estat: "EN_CURS", dades: { tipusMissatge: "XARXES", public: "Veïns de Can Roca i El Pla" } },
    { ...base, tipus: "TASCA", titol: "Validar el cost de la unitat amb l'interventor", estat: "EN_CURS", assignatId: coord.id, dataLimit: d(5), prioritat: "ALTA" },
    { ...base, tipus: "TASCA", titol: "Reunió amb comerciants del centre", estat: "PENDENT", assignatId: red1.id, dataLimit: fa(2), prioritat: "MITJANA" },
    { ...base, tipus: "TASCA", titol: "Redactar el text definitiu", estat: "ACCEPTAT", assignatId: red1.id, dataLimit: fa(4) },
    { ...base, tipus: "NOTA", titol: "Model de policia de barri d'un municipi de referència", estat: "ACCEPTAT", contingut: "Bona pràctica: unitats de 4 agents per barri amb telèfon directe.", dades: { subtipus: "BONA_PRACTICA" } },
  ];
  await prisma.programaElement.createMany({ data: els.map((e, i) => ({ autorId: red1.id, createdAt: fa(30 - (i % 25)), ...e })) });

  const idees = [
    ["Telèfon directe de la policia de barri", 7, "PENDENT"],
    ["Patrulles en bicicleta a les zones verdes", 5, "PENDENT"],
    ["Botó d'alerta per a comerços", 4, "EN_CURS"],
    ["Més llum a l'entorn de l'estació", 9, "ACCEPTAT"],
    ["Regidor de seguretat amb horari d'atenció als barris", 3, "PENDENT"],
    ["App per denunciar incivisme amb foto", 6, "EN_CURS"],
    ["Fer un mapa de punts negres amb els veïns", 2, "PENDENT"],
    ["Contractar seguretat privada", 1, "DESCARTAT"],
  ] as const;
  const votants = [cap.id, coord.id, red1.id, col.id];
  for (let i = 0; i < idees.length; i++) {
    const [titol, vots, estat] = idees[i];
    const fake = Array.from({ length: Math.max(0, vots - 4) }, (_, k) => `demo-${i}-${k}`);
    await prisma.programaElement.create({
      data: { ...base, tipus: "IDEA", titol, estat, autorId: i % 2 ? col.id : red1.id, votants: [...votants.slice(0, Math.min(vots, 4)), ...fake], dades: { canal: i % 3 ? "MILITANCIA" : "REUNIO" }, createdAt: fa(15 - i) },
    });
  }

  // Elements de programa: entitats i actes relacionades
  const ent = (titol: string, dades: Record<string, unknown>, estat: "PENDENT" | "EN_CURS" | "ACCEPTAT") =>
    prisma.programaElement.create({ data: { programaId: programa.id, tipus: "ENTITAT", titol, estat, dades: dades as Prisma.InputJsonValue, puntIds: [seg.id, punts[1].id], autorId: coord.id } });
  const avCanRoca = await ent("Associació de Veïns de Can Roca", { tipusEntitat: "ASSOCIACIO_VEINS", barri: "Can Roca", posicionament: "FAVORABLE", influencia: "ALTA", interessos: "Seguretat, enllumenat, aparcament" }, "ACCEPTAT");
  await ent("Unió de Botiguers del Centre", { tipusEntitat: "COMERC", barri: "Centre", posicionament: "NEUTRAL", influencia: "ALTA" }, "EN_CURS");
  await ent("AFA Escola del Pla", { tipusEntitat: "AMPA", barri: "El Pla", posicionament: "FAVORABLE", influencia: "MITJANA" }, "PENDENT");
  await ent("Plataforma Veïnal per la Convivència", { tipusEntitat: "SOCIAL", posicionament: "CRITIC", influencia: "MITJANA" }, "PENDENT");
  await ent("Club Esportiu Sant Miquel", { tipusEntitat: "ESPORTIVA", posicionament: "ALIAT", influencia: "BAIXA" }, "ACCEPTAT");

  await prisma.programaElement.create({
    data: {
      programaId: programa.id, tipus: "ACTA", titol: "Reunió amb l'AV Can Roca", estat: "EN_CURS", data: fa(18), puntIds: [seg.id, punts[1].id],
      contingut: "Assistim a la reunió de la junta de l'associació. Expliquen que els robatoris s'han concentrat als carrers sense llum i que la policia triga molt a arribar.\n\nAcords: ens comprometem a incloure una unitat de proximitat i un pla d'enllumenat al programa.",
      dades: { tipusReunio: "ENTITAT", lloc: "Local social de Can Roca", entitatIds: [avCanRoca.id], acords: ["Unitat de proximitat al programa", "Pla d'enllumenat", "Tornar a reunir-nos abans de l'estiu"], resumIA: "L'AV demana presència policial al vespre i resoldre l'enllumenat deficient.", processadaIA: fa(17).toISOString() },
      autorId: coord.id,
    },
  });
  await prisma.programaElement.create({
    data: { programaId: programa.id, tipus: "ACTA", titol: "Trobada amb comerciants del centre", estat: "PENDENT", data: fa(7), puntIds: [seg.id, punts[4].id], contingut: "Preocupació pels furts i per la manca d'aparcament de rotació.", dades: { tipusReunio: "SECTORIAL", lloc: "Sala d'actes" }, autorId: coord.id },
  });
  // Safata d'idees sense punt
  for (const t of ["Bus llançadora al polígon", "Wifi gratuït a les places", "Recuperar el mercat del dissabte"]) {
    await prisma.programaElement.create({ data: { programaId: programa.id, tipus: "IDEA", titol: t, estat: "PENDENT", autorId: col.id, votants: [col.id], dades: { canal: "MILITANCIA" } } });
  }
  // Contingut d'altres punts (per al tauler)
  for (let i = 0; i < punts.length; i++) {
    const p = punts[i];
    if (i === 0) continue;
    const n = (i % 4) + 1;
    for (let k = 0; k < n; k++) {
      await prisma.programaElement.create({
        data: {
          programaId: programa.id, puntId: p.id, tipus: "MESURA", titol: `Mesura ${k + 1} de ${p.titol.toLowerCase()}`, estat: p.estat === "APROVAT" || k < n - 1 ? "ACCEPTAT" : "PENDENT",
          dades: { cost: { tipus: k % 2 ? "INVERSIO" : "DESPESA_CORRENT", importMin: 50000 * (k + 1), importMax: 70000 * (k + 1), periodicitat: k % 2 ? "UNIC" : "ANUAL" }, calendari: { anyInici: (k % 4) + 1 } },
          autorId: red1.id,
        },
      });
    }
    if (i % 2 === 0) await prisma.programaElement.create({ data: { programaId: programa.id, puntId: p.id, tipus: "IDEA", titol: `Idea per a ${p.titol.toLowerCase()}`, estat: "PENDENT", autorId: col.id, votants: [col.id, red1.id] } });
    if (p.estat === "APROVAT") {
      const text = `## On som\n\n${p.resum}\n\n## Què farem\n\n1. **Primera mesura del punt.**\n2. Segona mesura del punt.\n`;
      await prisma.programaVersio.create({ data: { puntId: p.id, numero: 1, text, motiu: "Aprovat pel cap de llista", autorId: cap.id, autorNom: "Marta Vilaró" } });
      await prisma.programaPunt.update({ where: { id: p.id }, data: { textDefinitiu: text, textDefinitiuAt: fa(7), versioDefinitiu: 1, missatgeClau: p.resum, diagnosi: `${p.resum} `.repeat(6) } });
    }
  }

  // Text definitiu i versions del punt Seguretat
  const textSeg = `## On som\n\nSant Miquel té **1,1 agents de Policia Local per cada 1.000 habitants**, lluny de la ràtio recomanada d'1,8. Els fets delictius han crescut un 14% en dos anys i 37 carrers tenen un enllumenat deficient.\n\n## Què volem\n\n- Arribar a 1,8 agents per cada 1.000 habitants.\n- Presència policial estable a tots els barris des del primer any.\n- Reduir un 20% els robatoris en domicilis.\n\n## Què farem\n\n1. **Crearem una Unitat de Policia de Proximitat a cada barri**, amb patrulla a peu i en bicicleta. El primer barri, als 100 dies.\n2. **Il·luminarem els 37 carrers foscos** durant el primer any.\n3. Instal·larem videovigilància als accessos del poble i a l'estació, amb plenes garanties de protecció de dades.\n\n## Com ho mesurarem\n\nPublicarem cada trimestre la ràtio d'agents i el temps mitjà de resposta a avisos.`;
  await prisma.programaVersio.createMany({
    data: [
      { puntId: seg.id, numero: 1, text: textSeg.replace("Il·luminarem els 37 carrers foscos", "Millorarem l'enllumenat"), motiu: "Redactat amb l'assistent IA", origen: "IA", autorId: red1.id, autorNom: "Laia Font", createdAt: fa(6) },
      { puntId: seg.id, numero: 2, text: textSeg, motiu: "Ajustos després de la reunió amb l'AV", autorId: red1.id, autorNom: "Laia Font", createdAt: fa(3) },
    ],
  });
  await prisma.programaPunt.update({ where: { id: seg.id }, data: { textDefinitiu: textSeg, textDefinitiuAt: new Date(), versioDefinitiu: 2 } });

  await prisma.programaComentari.createMany({
    data: [
      { puntId: seg.id, autorId: coord.id, text: "He revisat el cost de la unitat: encaixa si retallem la partida de publicitat institucional.", createdAt: fa(4) },
      { puntId: seg.id, autorId: cap.id, text: "Abans d'aprovar, vull veure la resposta a «la seguretat és cosa dels Mossos» més treballada.", esRevisio: true, createdAt: fa(2) },
      { puntId: seg.id, autorId: red1.id, text: "Fet: he afegit l'argument amb resposta curta.", resolt: false, createdAt: fa(1) },
    ],
  });

  const act = (accio: string, detalls: Record<string, unknown>, usuari: { id: string; name: string }, dies: number, via: "MANUAL" | "IA" | "MCP" = "MANUAL", puntId: string | null = seg.id) =>
    prisma.programaActivitat.create({ data: { programaId: programa.id, puntId, accio, detalls: detalls as Prisma.InputJsonValue, usuariId: usuari.id, usuariNom: usuari.name, via, createdAt: fa(dies), ...(via === "MCP" ? { clientNom: "clau 'Portàtil'" } : {}) } });
  await act("PUNT_CREAT", { titol: "Seguretat" }, coord, 40);
  await act("ELEMENT_AFEGIT", { tipus: "ACTA", titol: "Reunió amb l'AV Can Roca" }, coord, 18);
  await act("IA_EXECUTADA", { operacio: "suggerir_mesures" }, red1, 9, "IA");
  await act("ELEMENT_AFEGIT", { tipus: "IDEA", titol: "App per denunciar incivisme amb foto" }, col, 8, "MCP");
  await act("TEXT_DEFINITIU_DESAT", { versio: 2, motiu: "Ajustos després de la reunió amb l'AV" }, red1, 3);
  await act("ESTAT_CANVIAT", { de: "EN_DESENVOLUPAMENT", a: "EN_REVISIO" }, red1, 2);
  await act("COMENTARI_AFEGIT", { extracte: "Abans d'aprovar, vull veure la resposta…" }, cap, 2);

  // Completesa desnormalitzada
  for (const p of punts) {
    const full = await prisma.programaPunt.findUniqueOrThrow({ where: { id: p.id }, include: { elements: { select: { tipus: true, estat: true, dades: true, updatedAt: true } } } });
    const actes = await prisma.programaElement.count({ where: { programaId: programa.id, tipus: "ACTA", puntIds: { has: p.id } } });
    const { completesa } = calculaCompletesa({ ...full, elements: full.elements as never, actesRelacionades: actes });
    await prisma.programaPunt.update({ where: { id: p.id }, data: { completesa } });
  }

  console.log(`Programa de demo creat: /municipi/${ESPAI_SLUG}/programa/${programa.id}`);
  console.log(`Punt Seguretat: /municipi/${ESPAI_SLUG}/programa/${programa.id}/punts/${seg.id}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
