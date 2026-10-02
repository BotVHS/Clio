/**
 * Informe PDF de l'anàlisi IA d'un ple — document (@react-pdf/renderer).
 *
 * Llenguatge d'informe d'assessoria: Source Serif 4 + IBM Plex Sans, un sol
 * color corporatiu (#0f4c81) i una graella amb columna de marge per a la
 * numeració i les marques de temps del vídeo. Les seccions sense dades no surten.
 */

import type { ReactElement } from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import type { InformeDades } from "./dades";
import { s } from "./estils";
import { registraFonts } from "./fonts";
import { Portada, type EntradaSumari } from "./portada";
import { Acords, DebatPerPunts, MatriuVots } from "./seccions-debat";
import { Compromisos, Confrontacions, Contradiccions, MomentsClau, NotaMetodologica, ParaulesClau, Preguntes, Propostes, Temes } from "./seccions-detall";
import { Composicio, ResumExecutiu, TempsParaula, type PropsSeccio } from "./seccions-sessio";
import { dataLlarga, filesVot, resolutor, t } from "./util";

registraFonts();

interface DefSeccio {
  titol: string;
  te: (d: InformeDades) => boolean;
  C: (p: PropsSeccio) => ReactElement | null;
  /** Comença a pàgina nova */
  trenca?: boolean;
}

const SECCIONS: DefSeccio[] = [
  { titol: "Resum executiu", te: () => true, C: ResumExecutiu },
  { titol: "Composició del consistori", te: (d) => d.grups.some((g) => g.escons > 0) || d.regidors.length > 0, C: Composicio },
  { titol: "Temps de paraula", te: (d) => !!d.tempsParaula?.totalSegons, C: TempsParaula },
  {
    titol: "Ordre del dia i debat",
    te: (d) => d.analisi.punts.length > 0 || d.analisi.votacions.length > 0,
    C: DebatPerPunts,
    trenca: true,
  },
  { titol: "Matriu de vots", te: (d) => filesVot(d.analisi).some((f) => d.grups.some((g) => f.vots[g.id])), C: MatriuVots, trenca: true },
  { titol: "Acords adoptats", te: (d) => d.analisi.acords.length > 0 || d.analisi.punts.some((p) => p.acord), C: Acords },
  { titol: "Preguntes i respostes", te: (d) => d.analisi.preguntes.length > 0, C: Preguntes },
  { titol: "Propostes i mocions", te: (d) => d.analisi.propostes.length > 0, C: Propostes },
  { titol: "Compromisos i anuncis", te: (d) => d.compromisos.length + d.analisi.compromisos.length + d.analisi.anuncis.length > 0, C: Compromisos },
  { titol: "Temes tractats", te: (d) => d.analisi.temes.length > 0, C: Temes },
  { titol: "Confrontacions i interaccions", te: (d) => d.analisi.confrontacions.length + d.analisi.interaccions.length > 0, C: Confrontacions },
  { titol: "Moments clau", te: (d) => d.analisi.momentsClau.length > 0, C: MomentsClau },
  { titol: "Contradiccions detectades", te: (d) => d.analisi.contradiccions.length > 0, C: Contradiccions },
  { titol: "Paraules clau", te: (d) => d.analisi.paraulesClau.length > 0, C: ParaulesClau },
  { titol: "Nota metodològica", te: () => true, C: NotaMetodologica },
];

export function InformePleDocument({ dades }: { dades: InformeDades }) {
  const d = dades;
  const r = resolutor(d);
  const actives = SECCIONS.filter((x) => x.te(d)).map((x, i) => ({ ...x, num: String(i + 1).padStart(2, "0") }));
  // Cada secció que comença a pàgina nova obre un <Page> propi: la paginació de
  // react-pdf és molt més ràpida amb arbres petits.
  const blocs: (typeof actives)[] = [];
  actives.forEach((x, i) => {
    if (i === 0 || x.trenca) blocs.push([]);
    blocs[blocs.length - 1].push(x);
  });
  const sumari: EntradaSumari[] = actives.map((x) => ({ num: x.num, titol: x.titol === "Ordre del dia i debat" && !d.analisi.punts.length ? "Votacions de la sessió" : x.titol }));
  const titol = t(d.ple.titol);
  const municipi = t(d.municipi.nom);

  return (
    <Document
      title={`${titol} · ${municipi}`}
      author="Clio"
      subject={`Informe de l’anàlisi del ${titol.charAt(0).toLowerCase()}${titol.slice(1)}${d.ple.dataCelebracio ? ` (${dataLlarga(d.ple.dataCelebracio)})` : ""}`}
      keywords="ple municipal, anàlisi, votacions, compromisos"
      creator="Clio"
      producer="Clio"
      language="ca"
    >
      <Portada d={d} sumari={sumari} />
      {blocs.map((bloc, bi) => (
        <Page key={bi} size="A4" style={s.pagina} wrap>
          <View style={s.capcalera} fixed>
            <Text style={s.capText}>
              <Text style={s.capMarca}>CLIO</Text>
              {"   Informe de sessió plenària"}
            </Text>
            <Text style={s.capText}>{d.ple.dataCelebracio ? dataLlarga(d.ple.dataCelebracio) : titol}</Text>
          </View>
          <View style={s.peu} fixed>
            <Text style={s.peuText}>
              {`${municipi}  ·  ${titol}  ·  `}
              <Text style={s.peuConf}>Confidencial</Text>
            </Text>
            <Text style={s.peuNum} render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`} />
          </View>
          {bloc.map((x, i) => (
            <x.C key={x.num} d={d} r={r} num={x.num} primera={i === 0} />
          ))}
        </Page>
      ))}
    </Document>
  );
}
