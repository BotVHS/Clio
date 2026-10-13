"use client";

/** Columnes de la taula de l'Atles (configurables; l'ordre i els valors per defecte són aquí). */

import type { AtlesFilaTaula } from "@/lib/atles-contracte";
import { Comptador, EstatCandidaturaBadge, EstatImplantacioBadge, PrioritatBadge, SalutOrganBadge, SeveritatBadge } from "@/components/atles/comu/insignies";
import { nombre, percentatge } from "@/components/atles/comu/format";

export type ColumnaId =
  | "comarca"
  | "poblacio"
  | "estat"
  | "prioritat"
  | "cap"
  | "candidatura"
  | "llista"
  | "organ"
  | "regidors"
  | "joves"
  | "afiliats"
  | "alertes"
  | "activitat"
  | "radar"
  | "vot";

export interface Columna {
  id: ColumnaId;
  nom: string;
  /** Visible per defecte */
  defecte: boolean;
  /** Valor per ordenar (null al final) */
  ordre: (f: AtlesFilaTaula) => number | string | null;
  cel: (f: AtlesFilaTaula) => React.ReactNode;
  /** Alineació numèrica */
  num?: boolean;
}

const PRIO_ORD: Record<string, number> = { ALTA: 3, MITJANA: 2, BAIXA: 1 };
const valorComptador = (c: AtlesFilaTaula["militantsJoves"]) => (c === null ? null : typeof c === "number" ? c : 0.5);

export const COLUMNES: Columna[] = [
  { id: "comarca", nom: "Comarca", defecte: true, ordre: (f) => f.comarcaNom ?? "", cel: (f) => f.comarcaNom ?? "—" },
  { id: "poblacio", nom: "Població", defecte: true, num: true, ordre: (f) => f.poblacio, cel: (f) => nombre(f.poblacio) },
  { id: "estat", nom: "Estat", defecte: true, ordre: (f) => f.estat?.ordre ?? -1, cel: (f) => <EstatImplantacioBadge estat={f.estat} manual={f.estatManual} petita /> },
  { id: "prioritat", nom: "Prioritat", defecte: true, ordre: (f) => (f.prioritat ? PRIO_ORD[f.prioritat] : 0), cel: (f) => (f.prioritat ? <PrioritatBadge prioritat={f.prioritat} petita /> : <span className="text-text-tertiary">—</span>) },
  {
    id: "cap",
    nom: "Cap de llista",
    defecte: true,
    ordre: (f) => (f.capDeLlista ? (f.capConfirmat ? 2 : 1) : 0),
    cel: (f) =>
      f.capDeLlista ? (
        <span className="whitespace-nowrap">
          {f.capDeLlista.nom ?? <span className="text-text-secondary">Designat</span>}
          <span className={`ml-4 text-[11px] ${f.capConfirmat ? "text-emerald-700" : "text-amber-700"}`}>{f.capConfirmat ? "· confirmat" : "· per confirmar"}</span>
        </span>
      ) : (
        <span className="text-text-tertiary">—</span>
      ),
  },
  { id: "candidatura", nom: "Candidatura", defecte: false, ordre: (f) => f.candidatura?.ordre ?? -1, cel: (f) => (f.candidatura ? <EstatCandidaturaBadge estat={f.candidatura} petita /> : <span className="text-text-tertiary">—</span>) },
  { id: "llista", nom: "Llista", defecte: true, num: true, ordre: (f) => f.pctLlista, cel: (f) => (f.ple ? <span className="tabular-nums whitespace-nowrap">{f.titulars}/{f.ple}</span> : "—") },
  {
    id: "organ",
    nom: "Comitè",
    defecte: true,
    ordre: (f) => (f.organ ? f.organ.pctObligatoris + f.organ.salut * 1000 : -1),
    cel: (f) => (f.organ ? <SalutOrganBadge salut={f.organ.salut} petita /> : <span className="text-text-tertiary">—</span>),
  },
  { id: "regidors", nom: "Regidors", defecte: true, num: true, ordre: (f) => f.regidors, cel: (f) => (f.regidors ? `${f.regidors}${f.govern === 2 ? " · alcaldia" : f.govern === 1 ? " · govern" : ""}` : "0") },
  { id: "joves", nom: "Joves", defecte: true, num: true, ordre: (f) => valorComptador(f.militantsJoves), cel: (f) => <Comptador valor={f.militantsJoves} /> },
  { id: "afiliats", nom: "Afiliats", defecte: false, num: true, ordre: (f) => valorComptador(f.afiliats), cel: (f) => <Comptador valor={f.afiliats} /> },
  {
    id: "alertes",
    nom: "Alertes",
    defecte: true,
    num: true,
    ordre: (f) => f.alertes * 10 + f.alertaMax,
    cel: (f) => (f.alertes ? <SeveritatBadge severitat={f.alertaMax === 3 ? "CRITICA" : f.alertaMax === 2 ? "AVIS" : "INFO"} petita>{f.alertes}</SeveritatBadge> : <span className="text-text-tertiary">0</span>),
  },
  { id: "activitat", nom: "Darrera activitat", defecte: false, num: true, ordre: (f) => (f.diesActivitat === null ? null : -f.diesActivitat), cel: (f) => (f.diesActivitat === null ? "Mai" : f.diesActivitat === 0 ? "Avui" : `fa ${f.diesActivitat} d`) },
  { id: "radar", nom: "Radar", defecte: false, num: true, ordre: (f) => f.radar, cel: (f) => `${Math.round(f.radar)}` },
  { id: "vot", nom: "% vot", defecte: false, num: true, ordre: (f) => f.pctVot, cel: (f) => percentatge(f.pctVot, 1) },
];

export const COLUMNES_PER_DEFECTE: ColumnaId[] = COLUMNES.filter((c) => c.defecte).map((c) => c.id);
