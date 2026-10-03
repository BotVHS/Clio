/**
 * Fitxa del regidor/a en PDF — recull de dades. NOMÉS servidor.
 *
 * Reutilitza el càlcul de la fitxa (carregarFitxa) i, si qui la demana té
 * permís per veure-la, la darrera anàlisi de personalitat completada. Sense
 * permís no es consulta ni se'n diu res.
 */

import { prisma } from "../prisma";
import { logger } from "../logger";
import { GRUP_NO_ADSCRIT, REGIDOR_ROL_LABEL } from "../municipi-grups";
import { periodeEfectiu, titolPeriodeText, youtubeCanonicalUrl } from "../municipi-plens";
import { carregarFitxa, nomsUsuaris } from "../municipi-regidor-fitxa-server";
import { perfilIASchema, type FontsPerfil, type TipusDocumentRegidor } from "../municipi-regidor-perfil";
import type { InformeGrup, InformeRegidor } from "../informe-ple/dades";
import { fotosRegidors } from "../informe-ple/fotos";
import type { InformePerfil, InformeRegidorDades } from "./dades";

/** Màxim de fotos que es baixen (el regidor i les persones que hi surten més) */
const MAX_FOTOS = 24;

export interface OpcionsInformeRegidor {
  /** El sol·licitant pot veure l'anàlisi de personalitat (potVeurePerfil) */
  potVeurePerfil: boolean;
  generatPer: string;
  /** Origen públic de confiança (https://…) per als enllaços; null = sense enllaços interns */
  origen: string | null;
  /** Prefix de les rutes del municipi («/municipi/slug» o «») */
  basePath: string;
  slug: string;
}

async function darrerPerfil(espaiId: string, regidorId: string): Promise<{ perfil: InformePerfil | null; enCurs: boolean }> {
  const [row, enCurs] = await Promise.all([
    prisma.municipiRegidorPerfil.findFirst({
      where: { espaiId, regidorId, estat: "COMPLETAT" },
      orderBy: [{ completatAt: "desc" }, { createdAt: "desc" }],
      select: { id: true, contingut: true, model: true, fonts: true, autorId: true, createdAt: true, completatAt: true },
    }),
    prisma.municipiRegidorPerfil.count({ where: { espaiId, regidorId, estat: { in: ["PENDENT", "PROCESSANT"] } } }),
  ]);
  if (!row?.contingut) return { perfil: null, enCurs: enCurs > 0 };
  const v = perfilIASchema.safeParse(row.contingut);
  if (!v.success) {
    logger.warn({ perfilId: row.id, issues: v.error.issues.slice(0, 3) }, "[informe-regidor] anàlisi de personalitat amb un format inesperat");
    return { perfil: null, enCurs: enCurs > 0 };
  }
  const autors = await nomsUsuaris([row.autorId]);
  return {
    perfil: {
      contingut: v.data,
      model: row.model,
      completatAt: (row.completatAt ?? row.createdAt).toISOString(),
      autorNom: row.autorId ? autors.get(row.autorId) ?? null : null,
      fonts: (row.fonts as unknown as FontsPerfil | null) ?? null,
    },
    enCurs: enCurs > 0,
  };
}

/** Recull tot el que necessita la fitxa en PDF. null si el regidor no existeix. */
export async function dadesInformeRegidor(espaiId: string, espaiNom: string, regidorId: string, o: OpcionsInformeRegidor): Promise<InformeRegidorDades | null> {
  const [dades, docs, personalitat] = await Promise.all([
    carregarFitxa(espaiId, regidorId),
    prisma.municipiRegidorDocument.findMany({
      where: { regidorId, espaiId },
      orderBy: [{ data: "desc" }, { createdAt: "desc" }],
      select: { id: true, tipus: true, nom: true, url: true, mimeType: true, mida: true, path: true, data: true, notes: true },
      take: 200,
    }),
    o.potVeurePerfil ? darrerPerfil(espaiId, regidorId) : Promise.resolve(null),
  ]);
  if (!dades) return null;
  const { fitxa: f, regidor: r } = dades;

  const grups: InformeGrup[] = dades.grups.map((g) => ({ id: g.id, nom: g.nom, sigles: g.sigles, color: g.color, govern: g.govern, escons: 0 }));
  if (JSON.stringify(f).includes(GRUP_NO_ADSCRIT) || r.noAdscrit) {
    grups.push({ id: GRUP_NO_ADSCRIT, nom: "No adscrits", sigles: "N/A", color: "#7c8594", govern: false, escons: 0 });
  }

  // Fotos: el regidor i les persones amb qui més interactua (o que cita l'anàlisi)
  const ambFoto = new Set<string>([r.id]);
  const candidats = [
    ...f.interaccions.objectius.filter((x) => !x.esGrup).map((x) => x.id),
    ...f.interaccions.origens.filter((x) => !x.esGrup).map((x) => x.id),
    ...(personalitat?.perfil?.contingut.relacions.map((x) => x.regidorId).filter((x): x is string => !!x) ?? []),
    ...f.preguntes.fetes.map((x) => x.altreRegidorId).filter((x): x is string => !!x),
    ...f.preguntes.rebudes.map((x) => x.altreRegidorId).filter((x): x is string => !!x),
  ];
  for (const id of candidats) {
    if (ambFoto.size >= MAX_FOTOS) break;
    ambFoto.add(id);
  }
  const fotos = await fotosRegidors(dades.regidors.filter((x) => ambFoto.has(x.id)));
  const regidors: InformeRegidor[] = dades.regidors.map((x) => ({
    id: x.id,
    nom: x.nom,
    grupId: x.id === r.id ? f.grupActual : x.noAdscrit ? GRUP_NO_ADSCRIT : x.grupId,
    rol: REGIDOR_ROL_LABEL[x.rol],
    carrec: x.carrec,
    portaveu: x.portaveu,
    foto: fotos.get(x.id) ?? null,
  }));

  const urlDoc = (id: string) =>
    o.origen ? `${o.origen}/api/municipi/${encodeURIComponent(o.slug)}/plens/regidors/${encodeURIComponent(regidorId)}/documents/${encodeURIComponent(id)}` : null;

  return {
    municipi: { nom: espaiNom },
    regidor: {
      id: r.id,
      nom: r.nom,
      rol: REGIDOR_ROL_LABEL[r.rol],
      carrec: r.carrec,
      portaveu: r.portaveu,
      delegacions: r.delegacions,
      dataAlta: r.dataAlta,
      dataBaixa: r.dataBaixa,
      motiuBaixa: r.motiuBaixa,
      enCarrec: r.actiu && !r.dataBaixa,
    },
    fitxa: f,
    grups,
    regidors,
    plens: dades.plens.map((p) => {
      const periode = periodeEfectiu({ periodeAny: p.periodeAny, periodeMes: p.periodeMes, dataPle: p.dataPle });
      return { id: p.id, titol: p.titol, data: p.dataPle, titolPeriode: periode ? titolPeriodeText(periode) : null, videoUrl: youtubeCanonicalUrl(p.youtubeId) };
    }),
    personalitat,
    documents: docs.map((d) => ({
      tipus: d.tipus as TipusDocumentRegidor,
      nom: d.nom,
      data: d.data?.toISOString().slice(0, 10) ?? null,
      url: d.url ?? (d.path ? urlDoc(d.id) : null),
      fitxer: !!d.path,
      mimeType: d.mimeType,
      mida: d.mida,
      notes: d.notes,
    })),
    urlFitxa: o.origen ? `${o.origen}${o.basePath}/plens/regidors/${encodeURIComponent(regidorId)}` : null,
    generat: { at: new Date().toISOString(), per: o.generatPer },
  };
}
