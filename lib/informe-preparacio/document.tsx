/**
 * Informe PDF de la preparació d'un ple — document (@react-pdf/renderer).
 *
 * Plantilla v2 (lib/informe-comu): portada editorial, sumari amb números de
 * pàgina, parts que comencen a pàgina nova amb capçalera corrent que diu en
 * quin punt o secció som, fitxes per punt amb rail de color i requadres de
 * lectura ràpida. Les seccions i parts sense contingut no surten.
 */

import type { ReactElement } from "react";
import { Document, Page } from "@react-pdf/renderer";
import { v2 } from "../informe-comu/estils";
import { CapcaleraPeuV2, CapPart, CapSeccio, Marcador, type Paginacio } from "../informe-comu/peces";
import type { NomIcona } from "../informe-comu/icones";
import { registraFonts } from "../informe-ple/fonts";
import { dataLlarga, retalla, t } from "../informe-ple/util";
import { nomDocumentPreparacio, partsActives, siglesGrup, trobaGrup, type ClauSeccioPdf, type InformePreparacioDades } from "./dades";
import type { Ctx } from "./peces";
import { Portada } from "./portada";
import { Agenda, Dades, Fonts, Material, PostPle } from "./seccions-annex";
import { Compromisos, Contradiccions, Fiscalitzacio, Precs, Preguntes, Promeses, Sollicituds } from "./seccions-control";
import { Context, Llegenda, NUMERALS, Objectius, PaginaSumari, ResumExecutiu, TextLliure } from "./seccions-essencial";
import { Aliances, Argumentari, Comunicacio, MocionsPropostes, Riscos, Transversal } from "./seccions-estrategia";
import { Mocions, Punts } from "./seccions-ordre";
import { Comissio } from "./seccions-comissio";

registraFonts();

const SECCIONS: Record<ClauSeccioPdf, { C: (p: { c: Ctx }) => ReactElement | null; icona: NomIcona }> = {
  resum: { C: ResumExecutiu, icona: "sparkles" },
  comissio: { C: Comissio, icona: "users" },
  objectius: { C: Objectius, icona: "target" },
  textLliure: { C: TextLliure, icona: "fileText" },
  context: { C: Context, icona: "landmark" },
  punts: { C: Punts, icona: "listChecks" },
  mocions: { C: Mocions, icona: "fileText" },
  fiscalitzacio: { C: Fiscalitzacio, icona: "fileSearch" },
  preguntes: { C: Preguntes, icona: "pregunta" },
  precs: { C: Precs, icona: "messagesSquare" },
  sollicituds: { C: Sollicituds, icona: "clipboardList" },
  contradiccions: { C: Contradiccions, icona: "split" },
  compromisos: { C: Compromisos, icona: "handshake" },
  promeses: { C: Promeses, icona: "history" },
  argumentari: { C: Argumentari, icona: "quote" },
  mocionsPropostes: { C: MocionsPropostes, icona: "lightbulb" },
  aliances: { C: Aliances, icona: "users" },
  transversal: { C: Transversal, icona: "layers" },
  comunicacio: { C: Comunicacio, icona: "megaphone" },
  riscos: { C: Riscos, icona: "shieldAlert" },
  agenda: { C: Agenda, icona: "listChecks" },
  postPle: { C: PostPle, icona: "calendarDays" },
  dades: { C: Dades, icona: "chartColumn" },
  material: { C: Material, icona: "bookOpen" },
  fonts: { C: Fonts, icona: "link" },
};

/** Parts amb una sola secció homònima: no cal capçalera de secció */
const SENSE_CAP: ClauSeccioPdf[] = ["punts", "mocions", "fonts", "comissio"];

export function InformePreparacioDocument({ dades, p }: { dades: InformePreparacioDades; p: Paginacio }) {
  const d = dades;
  const c: Ctx = { d, p };
  const parts = partsActives(d);
  const titol = t(d.preparacio.titol);
  const municipi = t(d.municipi.nom);
  const data = d.preparacio.dataPle ? dataLlarga(d.preparacio.dataPle) : "";
  const nomDoc = nomDocumentPreparacio(d);

  return (
    <Document
      title={`${nomDoc.curt} · ${titol} · ${municipi}`}
      author="Clio"
      subject={`Dossier de ${nomDoc.curt.toLowerCase()}${data ? ` del ${data}` : ""}`}
      keywords="ple municipal, comissió informativa, preparació, ordre del dia, dictàmens, mocions, vots"
      creator="Clio"
      producer="Clio"
      language="ca"
    >
      <Portada c={c} />
      {/* Amb només una o dues parts l'índex no aporta res */}
      {parts.length > 2 ? <PaginaSumari c={c} /> : null}
      {parts.map((part, i) => {
        // Marcadors de la part, per ordre, i el text de capçalera de cadascun
        const etiquetes = new Map<string, string>([[`part-${part.clau}`, part.titol]]);
        for (const s of part.seccions) {
          if (s.clau === "punts") d.informe.punts.forEach((x, k) => etiquetes.set(`punt-${k}`, `Punt ${x.numero ?? k + 1} · ${retalla(t(x.titol), 56)}`));
          else if (s.clau === "mocions")
            d.informe.mocions.forEach((x, k) => {
              const g = trobaGrup(d.grups, x.grupId, x.grupNom);
              etiquetes.set(`mocio-${k}`, `Moció${g ? ` ${siglesGrup(g)}` : ""} · ${retalla(t(x.titol), 52)}`);
            });
          else etiquetes.set(`sec-${s.clau}`, s.titol);
        }
        const claus = Array.from(etiquetes.keys());
        return (
          <Page key={part.clau} size="A4" style={v2.pagina} wrap>
            <CapcaleraPeuV2
              document={nomDoc.curt}
              context={(pagina) => etiquetes.get(p.actiu(claus, pagina) ?? "") ?? part.titol}
              peu={[municipi, retalla(titol, 48), data].filter(Boolean).join("  ·  ")}
            />
            <CapPart
              num={NUMERALS[i]}
              titol={part.titol}
              entradeta={part.entradeta}
              id={`part-${part.clau}`}
              marcador={<Marcador clau={`part-${part.clau}`} p={p} />}
            />
            {part.clau === "ordre" ? <Llegenda /> : null}
            {part.seccions.map((s, j) => {
              const def = SECCIONS[s.clau];
              const ambCap = !(part.seccions.length === 1 && SENSE_CAP.includes(s.clau));
              return (
                <SeccioV2 key={s.clau} clau={s.clau} titol={s.titol} icona={def.icona} primera={j === 0} ambCap={ambCap} p={p}>
                  <def.C c={c} />
                </SeccioV2>
              );
            })}
          </Page>
        );
      })}
    </Document>
  );
}

function SeccioV2({
  clau,
  titol,
  icona,
  primera,
  ambCap,
  p,
  children,
}: {
  clau: string;
  titol: string;
  icona: NomIcona;
  primera: boolean;
  ambCap: boolean;
  p: Paginacio;
  children: ReactElement;
}) {
  return (
    <>
      {ambCap ? <CapSeccio titol={titol} icona={icona} id={`sec-${clau}`} primera={primera} marcador={<Marcador clau={`sec-${clau}`} p={p} />} /> : null}
      {children}
    </>
  );
}
