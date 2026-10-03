/**
 * Fitxa del regidor/a en PDF — document (@react-pdf/renderer).
 *
 * Mateix llenguatge visual que l'informe del ple (lib/informe-ple): Source
 * Serif 4 + IBM Plex Sans, el blau corporatiu i la graella amb columna de
 * marge per a les dates i les marques de temps. Ordre: portada, perfil de
 * personalitat IA (només si el sol·licitant la pot veure) i, després, les
 * pestanyes de la fitxa (Resum, Activitat, Vots, Debat, Compromisos i fets,
 * Documents) i l'annex amb els plens analitzats.
 */

import type { ReactElement } from "react";
import { Document, Page } from "@react-pdf/renderer";
import { s } from "../informe-ple/estils";
import { registraFonts } from "../informe-ple/fonts";
import { CapcaleraPeu } from "../informe-ple/peces";
import { resolutorDe, t } from "../informe-ple/util";
import { seccionsInforme, teDebat, teFets, teVots, type ClauSeccio, type InformeRegidorDades } from "./dades";
import { crearCtx, type PropsSeccio } from "./peces";
import { PortadaRegidor } from "./portada";
import { SeccioPersonalitat } from "./seccio-personalitat";
import { SeccioActivitat, SeccioResum } from "./seccions-activitat";
import { SeccioDebat, SeccioVots } from "./seccions-debat";
import { SeccioAnnex, SeccioDocuments, SeccioFets } from "./seccions-fets";

registraFonts();

interface DefSeccio {
  titol: string;
  C: (p: PropsSeccio) => ReactElement | null;
  /** Comença a pàgina nova (només si té dades: una nota d'una línia no val una pàgina) */
  trenca?: (d: InformeRegidorDades) => boolean;
}

const SEMPRE = () => true;

const SECCIONS: Record<ClauSeccio, DefSeccio> = {
  personalitat: { titol: "Perfil polític i de personalitat (IA)", C: SeccioPersonalitat, trenca: SEMPRE },
  resum: { titol: "Resum", C: SeccioResum, trenca: SEMPRE },
  activitat: { titol: "Activitat", C: SeccioActivitat },
  vots: { titol: "Vots", C: SeccioVots, trenca: (d) => teVots(d.fitxa) },
  debat: { titol: "Debat", C: SeccioDebat, trenca: (d) => teDebat(d.fitxa) },
  fets: { titol: "Compromisos i fets", C: SeccioFets, trenca: (d) => teFets(d.fitxa) },
  documents: { titol: "Documents", C: SeccioDocuments },
  annex: { titol: "Annex: plens analitzats", C: SeccioAnnex, trenca: (d) => d.plens.length > 0 },
};

export function InformeRegidorDocument({ dades }: { dades: InformeRegidorDades }) {
  const d = dades;
  const r = resolutorDe(d.grups, d.regidors);
  const c = crearCtx(d, r);
  const actives = seccionsInforme(d).map((k, i) => ({ k, ...SECCIONS[k], num: String(i + 1).padStart(2, "0") }));
  // Cada secció que comença a pàgina nova obre un <Page> propi (paginació més ràpida)
  const blocs: (typeof actives)[] = [];
  actives.forEach((x, i) => {
    if (i === 0 || x.trenca?.(d)) blocs.push([]);
    blocs[blocs.length - 1].push(x);
  });
  const nom = t(d.regidor.nom);
  const municipi = t(d.municipi.nom);
  const grup = r.grup(d.fitxa.grupActual);

  return (
    <Document
      title={`Fitxa de ${nom} · ${municipi}`}
      author="Clio"
      subject={`Fitxa del regidor/a ${nom}${grup ? ` (${r.sigles(grup.id)})` : ""}: activitat als plens, vots, debat i compromisos`}
      keywords="regidor, fitxa, ple municipal, vots, compromisos"
      creator="Clio"
      producer="Clio"
      language="ca"
    >
      <PortadaRegidor d={d} r={r} sumari={actives.map((x) => ({ num: x.num, titol: x.titol }))} />
      {blocs.map((bloc, bi) => (
        <Page key={bi} size="A4" style={s.pagina} wrap>
          <CapcaleraPeu document="Fitxa del regidor/a" dreta={`${nom}${grup ? ` · ${r.sigles(grup.id)}` : ""}`} peu={`${municipi}  ·  ${nom}`} />
          {bloc.map((x, i) => (
            <x.C key={x.num} c={c} num={x.num} primera={i === 0} />
          ))}
        </Page>
      ))}
    </Document>
  );
}
