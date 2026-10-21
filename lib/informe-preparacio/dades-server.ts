/**
 * Informe PDF de la preparació d'un ple — recull de dades. NOMÉS servidor.
 *
 * Reutilitza el detall del projecte (obtenirPreparacio): la versió demanada de
 * l'informe (o la darrera), el material seleccionat, grups i regidors. Hi afegeix
 * les fotos del nostre equip, els compromisos vinculats al projecte i els
 * enllaços a Clio.
 */

import { prisma } from "../prisma";
import { REGIDOR_ROL_LABEL, type RegidorRol } from "../municipi-grups";
import { normalitzarInforme } from "../municipi-preparacio";
import { obtenirPreparacio } from "../municipi-preparacio-server";
import { puntsOrdreDia } from "../municipi-preparacio-api";
import { fotosRegidors } from "../informe-ple/fotos";
import { compromisosDelMaterial, type InformePreparacioDades, type PrepRegidor } from "./dades";

export interface OpcionsInformePreparacio {
  /** Versió concreta de l'informe; null = la darrera */
  informeId: string | null;
  generatPer: string;
  /** Origen públic de confiança (https://…) per als enllaços; null = sense enllaços */
  origen: string | null;
  /** Prefix de les rutes del municipi («/municipi/slug» o «») */
  basePath: string;
  potCorpus: boolean;
}

export type ResultatDades =
  | { ok: true; dades: InformePreparacioDades }
  | {
      ok: false;
      motiu: "NO_TROBAT" | "SENSE_INFORME" | "VERSIO_NO_TROBADA" | "INFORME_INVALID";
    };

export async function dadesInformePreparacio(espaiId: string, municipi: string, id: string, o: OpcionsInformePreparacio): Promise<ResultatDades> {
  const p = await obtenirPreparacio(espaiId, id, {
    potCorpus: o.potCorpus,
    informeId: o.informeId,
  });
  if (!p) return { ok: false, motiu: "NO_TROBAT" };
  if (!p.informe)
    return {
      ok: false,
      motiu: p.versions.length ? "VERSIO_NO_TROBADA" : "SENSE_INFORME",
    };
  if (o.informeId && p.informe.id !== o.informeId) return { ok: false, motiu: "VERSIO_NO_TROBADA" };
  const norm = normalitzarInforme(p.informe.contingut);
  if (!norm.informe) return { ok: false, motiu: "INFORME_INVALID" };
  const informe = norm.informe;

  const [extra, fotosRaw] = await Promise.all([
    prisma.municipiPreparacio.findUnique({
      where: { id },
      select: { compromisIds: true },
    }),
    prisma.municipiRegidor.findMany({
      where: {
        espaiId,
        OR: [{ propi: true }, { grupId: { in: p.grups.filter((g) => g.propi).map((g) => g.id) } }],
      },
      select: { id: true, foto: true },
    }),
  ]);
  const fotos = await fotosRegidors(fotosRaw.slice(0, 24));

  const regidors: PrepRegidor[] = p.regidors.map((r) => ({
    id: r.id,
    nom: r.nom,
    grupId: r.grupId,
    rol: REGIDOR_ROL_LABEL[r.rol as RegidorRol] ?? r.rol,
    carrec: r.carrec,
    propi: r.propi,
    actiu: r.actiu,
    foto: fotos.get(r.id) ?? null,
  }));
  const versioIdx = p.versions.findIndex((v) => v.id === p.informe!.id);

  return {
    ok: true,
    dades: {
      municipi: { nom: municipi },
      preparacio: {
        id: p.id,
        titol: p.titol,
        dataPle: p.dataPle?.slice(0, 10) ?? informe.metadades?.dataPle?.slice(0, 10) ?? null,
        estat: p.estat,
        ordreDia: puntsOrdreDia(p.ordreDia),
        notes: p.notes,
        actualitzat: p.updatedAt,
        tipusSessio: p.tipusSessio,
        organNom: p.organNom,
      },
      informe,
      versio: {
        id: p.informe.id,
        origen: p.informe.origen,
        model: p.informe.model,
        createdAt: p.informe.createdAt,
        numero: versioIdx >= 0 ? p.versions.length - versioIdx : 1,
        total: p.versions.length,
        avisos: [...p.informe.avisos, ...norm.errors],
      },
      grups: p.grups.map((g) => ({
        id: g.id,
        nom: g.nom,
        sigles: g.sigles,
        color: g.color,
        govern: g.govern,
        propi: g.propi,
      })),
      regidors,
      documents: p.documents.map((d) => ({
        id: d.id,
        tipus: d.tipus,
        nom: d.nom,
        grupId: d.grupId,
        pagines: d.pagines,
      })),
      decrets: p.decrets,
      acords: p.acords,
      compromisos: compromisosDelMaterial(p.compromisos, informe, extra?.compromisIds ?? []),
      enllacos: o.origen ? { origen: o.origen, basePath: o.basePath } : null,
      generat: { at: new Date().toISOString(), per: o.generatPer },
    },
  };
}
