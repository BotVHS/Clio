"use client";

/**
 * Seccions de l'anàlisi IA profunda d'un decret (lib/municipi-decrets-ia.ts),
 * en ordre de lectura per a qui fiscalitza: veredicte ràpid, alertes,
 * creuament amb els plens, diners, preguntes i accions, terminis, impacte i
 * base legal. Les peces viuen a ./detall/*.
 */

import type { AnalisiDecretIA } from "@/lib/municipi-decrets-ia";
import { VeredicteRapid } from "./detall/Resum";
import { AlertesDecret, CreuamentPlens } from "./detall/Alertes";
import { DinersDecret } from "./detall/Diners";
import { AccionsSuggerides, PreguntesFiscalitzacio } from "./detall/Fiscalitzacio";
import { BaseLegalDecret, ImpacteDecret, TerminisDecret } from "./detall/Context";
import { SECCIONS } from "./detall/comu";

interface DecretBase {
  id: string;
  titol: string;
  numero: string | null;
  data: string | Date;
}

/** Seccions presents (per a l'índex lateral), amb el recompte d'elements. */
export function seccionsIA(a: AnalisiDecretIA): { id: string; label: string; n?: number; to?: "red" }[] {
  const out: { id: string; label: string; n?: number; to?: "red" }[] = [{ id: SECCIONS.veredicte, label: "Veredicte ràpid" }];
  out.push({ id: SECCIONS.alertes, label: "Alertes", n: a.alertes.length, to: a.alertes.some((x) => x.gravetat >= 3) ? "red" : undefined });
  out.push({ id: SECCIONS.plens, label: "Creuament amb els plens", n: a.relacionsPle.length, to: a.relacionsPle.some((r) => r.relacio === "CONTRADIU") ? "red" : undefined });
  if (teDiners(a)) out.push({ id: SECCIONS.diners, label: "Diners i beneficiaris" });
  if (a.preguntesFiscalitzacio.length) out.push({ id: SECCIONS.preguntes, label: "Preguntes de fiscalització", n: a.preguntesFiscalitzacio.length });
  if (a.accionsSuggerides.length) out.push({ id: SECCIONS.accions, label: "Accions suggerides", n: a.accionsSuggerides.length });
  if (a.terminis.length) out.push({ id: SECCIONS.terminis, label: "Terminis", n: a.terminis.length });
  if (teImpacte(a)) out.push({ id: SECCIONS.impacte, label: "Fets i impacte" });
  if (a.baseLegal.length || a.connexions.length) out.push({ id: SECCIONS.legal, label: "Base legal" });
  return out;
}

const teDiners = (a: AnalisiDecretIA) => a.importTotal != null || a.imports.length > 0 || a.beneficiaris.length > 0;
const teImpacte = (a: AnalisiDecretIA) => !!a.impacteCiutada || a.afectats.length > 0 || a.ubicacions.length > 0 || a.fets.length > 0;

export function AnalisiIADecret({ a, decret, despresVeredicte }: { a: AnalisiDecretIA; decret: DecretBase; despresVeredicte?: React.ReactNode }) {
  return (
    <>
      <VeredicteRapid a={a} />
      {despresVeredicte}
      <AlertesDecret a={a} />
      <CreuamentPlens a={a} />
      {teDiners(a) && <DinersDecret a={a} decretId={decret.id} />}
      {a.preguntesFiscalitzacio.length > 0 && <PreguntesFiscalitzacio preguntes={a.preguntesFiscalitzacio} decret={decret} />}
      {a.accionsSuggerides.length > 0 && <AccionsSuggerides accions={a.accionsSuggerides} decret={decret} />}
      {a.terminis.length > 0 && <TerminisDecret terminis={a.terminis} dataDecret={decret.data} />}
      {teImpacte(a) && <ImpacteDecret a={a} />}
      {(a.baseLegal.length > 0 || a.connexions.length > 0) && <BaseLegalDecret baseLegal={a.baseLegal} connexions={a.connexions} />}
    </>
  );
}
