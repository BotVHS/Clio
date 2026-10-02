/**
 * Informe PDF de l'anàlisi IA d'un ple — recull de dades. NOMÉS servidor.
 */

import { prisma } from "../prisma";
import { serialitzarGrup, serialitzarRegidor } from "../municipi-grups-db";
import {
  composicioEnData, dataReferenciaPle, GRUP_NO_ADSCRIT, grupEnData, mapaDe, regidorActiuEnData, REGIDOR_ROL_LABEL, tornsEfectius,
  type Regidor,
} from "../municipi-grups";
import { formatPeriode, periodeEfectiu, titolPeriodeText, type PleTranscripcio } from "../municipi-plens";
import { ESTAT_COMPROMIS_LABEL, normalitzaAnalisi, type EstatCompromis } from "../municipi-plens-ia";
import type { InformeDades, InformeGrup, InformeRegidor } from "./dades";
import { fotosRegidors } from "./fotos";

/** Recull tot el que necessita l'informe. null si el ple no existeix o no té anàlisi. */
export async function dadesInforme(espaiId: string, pleId: string, generatPer: string): Promise<InformeDades | null> {
  const ple = await prisma.municipiPle.findFirst({
    where: { id: pleId, espaiId },
    include: { espai: { select: { nom: true } }, documents: { where: { tipus: "ACTA" }, select: { id: true } } },
  });
  if (!ple?.analisi) return null;
  const norm = normalitzaAnalisi(ple.analisi);
  if (!norm) return null;

  const [grupsRaw, regidorsRaw, compromisos, proposta] = await Promise.all([
    prisma.municipiGrup.findMany({ where: { espaiId }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiRegidor.findMany({ where: { espaiId }, include: { adscripcions: true }, orderBy: [{ ordre: "asc" }, { nom: "asc" }] }),
    prisma.municipiCompromis.findMany({ where: { espaiId, pleId }, orderBy: { numero: "asc" } }),
    prisma.municipiAnalisiProposta.findFirst({
      where: { espaiId, pleId, fase: "PLE", estat: "ACCEPTADA" },
      orderBy: { revisatAt: "desc" },
      select: { model: true, revisatAt: true, revisatPer: { select: { name: true } } },
    }),
  ]);

  const dataPle = ple.dataPle?.toISOString() ?? null;
  const periode = periodeEfectiu({ periodeAny: ple.periodeAny, periodeMes: ple.periodeMes, dataPle });
  const ref = dataReferenciaPle({ dataPle, periodeAny: periode?.any, periodeMes: periode?.mes });
  const regidors: Regidor[] = regidorsRaw.map(serialitzarRegidor);
  const regPerId = new Map(regidors.map((r) => [r.id, r]));

  // Grups amb escons el dia del ple (+ els citats a l'anàlisi encara que no en tinguin)
  const escons = composicioEnData(regidors, ref);
  const grups: InformeGrup[] = grupsRaw.map(serialitzarGrup).map((g) => ({
    id: g.id, nom: g.nom, sigles: g.sigles, color: g.color, govern: g.govern, escons: escons[g.id] ?? 0,
  }));
  if (escons[GRUP_NO_ADSCRIT] || JSON.stringify(norm.analisi).includes(GRUP_NO_ADSCRIT)) {
    grups.push({ id: GRUP_NO_ADSCRIT, nom: "No adscrits", sigles: "N/A", color: "#7c8594", govern: false, escons: escons[GRUP_NO_ADSCRIT] ?? 0 });
  }
  const text = JSON.stringify(norm.analisi);
  const grupsInforme = grups
    .filter((g) => g.escons > 0 || text.includes(g.id))
    .sort((a, b) => Number(b.govern) - Number(a.govern) || b.escons - a.escons || a.nom.localeCompare(b.nom, "ca"));

  // Regidors en càrrec el dia del ple + els citats a l'anàlisi o als compromisos
  const citats = new Set(compromisos.map((c) => c.autorRegidorId).filter(Boolean) as string[]);
  const presents = regidors.filter((r) => regidorActiuEnData(r, ref) || citats.has(r.id) || text.includes(r.id));
  const fotos = await fotosRegidors(presents);
  const regidorsInforme: InformeRegidor[] = presents.map((r) => ({
    id: r.id, nom: r.nom, grupId: grupEnData(r, ref), rol: REGIDOR_ROL_LABEL[r.rol], carrec: r.carrec, portaveu: r.portaveu, foto: fotos.get(r.id) ?? null,
  }));

  // Temps de paraula exacte
  let tempsParaula: InformeDades["tempsParaula"] = null;
  const t = ple.transcripcio as unknown as PleTranscripcio | null;
  if (t?.segments?.length) {
    const perGrup = new Map<string | null, number>();
    const perRegidor = new Map<string, number>();
    let total = 0;
    let noId = 0;
    for (const x of tornsEfectius(t.segments, mapaDe(ple.parlantsRegidors), mapaDe(ple.segmentsRegidors))) {
      const d = Math.max(0, x.end - x.start);
      total += d;
      const r = x.regidorId ? regPerId.get(x.regidorId) : undefined;
      if (!r) {
        noId += d;
        continue;
      }
      const g = grupEnData(r, ref);
      perGrup.set(g, (perGrup.get(g) ?? 0) + d);
      perRegidor.set(r.id, (perRegidor.get(r.id) ?? 0) + d);
    }
    tempsParaula = {
      totalSegons: Math.round(total),
      perGrup: Array.from(perGrup, ([grupId, s]) => ({ grupId, segons: Math.round(s) })).sort((a, b) => b.segons - a.segons),
      perRegidor: Array.from(perRegidor, ([regidorId, s]) => ({ regidorId, segons: Math.round(s) })).sort((a, b) => b.segons - a.segons),
      noIdentificatSegons: Math.round(noId),
    };
  }

  return {
    municipi: { nom: ple.espai.nom },
    ple: {
      titol: periode ? titolPeriodeText(periode) : ple.titol || "Ple municipal",
      subtitol: periode ? ple.titol : null,
      periode: periode ? formatPeriode(periode) : null,
      dataCelebracio: dataPle?.slice(0, 10) ?? null,
      duradaSegons: ple.duradaSegons,
      youtubeUrl: ple.youtubeUrl,
      descripcio: ple.descripcio,
      ordreDia: ple.ordreDia ? ple.ordreDia.split(/\r?\n/).map((l) => l.replace(/^\s*(?:\d{1,3}\s*[.)\-–:]|[-–•*·])\s*/, "").trim()).filter(Boolean) : [],
      teActa: ple.documents.length > 0,
    },
    analisi: norm.analisi,
    analisiV1: norm.v1,
    origen: { acceptadaAt: (proposta?.revisatAt ?? ple.analisiAt)?.toISOString() ?? null, model: proposta?.model ?? null, revisadaPer: proposta?.revisatPer?.name ?? null },
    grups: grupsInforme,
    regidors: regidorsInforme,
    tempsParaula,
    compromisos: compromisos.map((c) => ({
      numero: c.numero, text: c.text, estat: c.estat, estatLabel: ESTAT_COMPROMIS_LABEL[c.estat as EstatCompromis] ?? c.estat,
      dataPrevista: c.dataPrevista?.toISOString().slice(0, 10) ?? null, autorRegidorId: c.autorRegidorId, grupId: c.grupId,
    })),
    generat: { at: new Date().toISOString(), per: generatPer },
  };
}
