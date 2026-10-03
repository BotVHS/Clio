"use client";

/**
 * «Veredicte ràpid» (què decideix, quant, a qui, com i amb quins senyals) i la
 * fitxa de fets clau del decret (columna lateral a escriptori).
 */

import { AlertTriangle, Ban, Clock3, FileText, Gavel, Landmark, Siren, Sparkles } from "lucide-react";
import { categoriaInfo, fmtEuros, TIPUS_ACTE_LABEL, type AnalisiDecretIA } from "@/lib/municipi-decrets-ia";
import { formatDia } from "../ui";
import { ETIQUETA_CLS, RellevanciaMeter, SECCIONS } from "./comu";

export const TIPUS_BENEFICIARI_LABEL: Record<string, string> = {
  EMPRESA: "Empresa",
  ENTITAT: "Entitat",
  PERSONA_FISICA: "Persona física",
  ADMINISTRACIO: "Administració",
};

function Flag({ cls, icon, children }: { cls: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-5 text-[11px] font-semibold px-8 py-[3px] rounded-pill border whitespace-nowrap ${cls}`}>
      <span aria-hidden className="inline-flex">{icon}</span>
      {children}
    </span>
  );
}

function Dada({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <dt className={ETIQUETA_CLS}>{label}</dt>
      <dd className="mt-3 text-[13px] text-text-primary leading-snug break-words">{children}</dd>
    </div>
  );
}

export function VeredicteRapid({ a }: { a: AnalisiDecretIA }) {
  const color = categoriaInfo(a.categoria).color;
  const principal = [...a.beneficiaris].sort((x, y) => (y.euros ?? 0) - (x.euros ?? 0))[0];
  const contradiccions = a.relacionsPle.filter((r) => r.relacio === "CONTRADIU").length;
  const alertesAltes = a.alertes.filter((x) => x.gravetat >= 3).length;
  return (
    <section id={SECCIONS.veredicte} aria-labelledby="veredicte-titol" className="scroll-mt-[120px] relative rounded-card border border-border bg-surface shadow-card overflow-hidden break-inside-avoid">
      <span className="absolute inset-y-0 left-0 w-[4px]" style={{ backgroundColor: color }} aria-hidden />
      <div className="pl-18 pr-14 sm:pl-20 sm:pr-16 py-14 space-y-12">
        <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
          <h3 id="veredicte-titol" className={`${ETIQUETA_CLS} flex items-center gap-6`}>
            <Sparkles size={12} aria-hidden /> Veredicte ràpid
          </h3>
          <span className="ml-auto">
            <RellevanciaMeter valor={a.rellevancia} />
          </span>
        </div>
        <p className="text-[15px] text-text-primary leading-relaxed">{a.resum}</p>
        {a.motiuRellevancia && <p className="text-[12px] text-text-secondary leading-relaxed">{a.motiuRellevancia}</p>}

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-14 gap-y-12 pt-12 border-t border-border">
          <Dada label="Import">
            <span className="text-[18px] font-bold tabular-nums leading-tight">{a.importTotal != null ? fmtEuros(a.importTotal, 2) : "—"}</span>
          </Dada>
          <Dada label="Beneficiari principal">
            {principal ? (
              <>
                <span className="font-semibold">{principal.nom}</span>
                <span className="block text-[11px] text-text-tertiary">
                  {TIPUS_BENEFICIARI_LABEL[principal.tipus]}
                  {a.beneficiaris.length > 1 && ` · i ${a.beneficiaris.length - 1} més`}
                </span>
              </>
            ) : (
              <span className="text-text-tertiary">No en consta</span>
            )}
          </Dada>
          <Dada label="Procediment">{a.procediment ? <span className="first-letter:uppercase inline-block">{a.procediment}</span> : <span className="text-text-tertiary">No en consta</span>}</Dada>
          <Dada label="Tipus d'acte">{TIPUS_ACTE_LABEL[a.tipusActe]}</Dada>
        </dl>

        {(a.contracteMenor || a.urgencia || a.alertes.length > 0 || contradiccions > 0) && (
          <ul className="flex flex-wrap gap-6" aria-label="Senyals">
            {contradiccions > 0 && (
              <li>
                <a href={`#${SECCIONS.plens}`} className="rounded-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                  <Flag cls="border-red-300 bg-red-50 text-red-800 hover:bg-red-100" icon={<Ban size={11} />}>
                    Contradiu {contradiccions === 1 ? "un acord o compromís" : `${contradiccions} acords o compromisos`} de ple
                  </Flag>
                </a>
              </li>
            )}
            {a.alertes.length > 0 && (
              <li>
                <a href={`#${SECCIONS.alertes}`} className="rounded-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                  <Flag cls={alertesAltes ? "border-red-200 bg-red-50 text-red-700 hover:bg-red-100" : "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"} icon={<AlertTriangle size={11} />}>
                    {a.alertes.length} {a.alertes.length === 1 ? "alerta" : "alertes"}
                    {alertesAltes > 0 && ` · ${alertesAltes} ${alertesAltes === 1 ? "alta" : "altes"}`}
                  </Flag>
                </a>
              </li>
            )}
            {a.contracteMenor && (
              <li>
                <Flag cls="border-sky-200 bg-sky-50 text-sky-800" icon={<Gavel size={11} />}>Contracte menor</Flag>
              </li>
            )}
            {a.urgencia && (
              <li>
                <Flag cls="border-amber-200 bg-amber-50 text-amber-800" icon={<Siren size={11} />}>Tramitació d&apos;urgència</Flag>
              </li>
            )}
          </ul>
        )}
      </div>
    </section>
  );
}

export interface DadesFitxa {
  numero: string | null;
  data: string | Date;
  ajuntament: string | null;
  alcalde: string | null;
  fitxerNom: string | null;
  createdAt: string | Date;
  autor: string | null;
  /** Processament antic (sense anàlisi IA) */
  estructura: { importEconomic?: string | null; adjudicatari?: string | null; basaLegal?: string | null } | null;
  iaModel: string | null;
  iaAt: string | Date | null;
}

/** Fets clau del decret (dl). */
export function FetsClau({ d, a, className = "" }: { d: DadesFitxa; a: AnalisiDecretIA | null; className?: string }) {
  const files: { label: string; valor: React.ReactNode }[] = [];
  files.push({ label: "Número", valor: d.numero ? <span className="font-mono">{d.numero}</span> : "—" });
  files.push({ label: "Data", valor: new Date(d.data).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" }) });
  if (d.ajuntament || a?.ajuntament) files.push({ label: "Ajuntament", valor: d.ajuntament || a?.ajuntament });
  const signant = a?.signant || d.alcalde;
  if (signant) files.push({ label: "Signa", valor: <>{signant}{a?.carrec && <span className="block text-[11px] text-text-tertiary">{a.carrec}</span>}</> });
  if (a?.regidoriaArea) files.push({ label: "Àrea", valor: a.regidoriaArea });
  if (a?.subcategoria) files.push({ label: "Matèria", valor: <span className="first-letter:uppercase inline-block">{a.subcategoria}</span> });
  if (!a && d.estructura?.importEconomic) files.push({ label: "Import", valor: d.estructura.importEconomic });
  if (!a && d.estructura?.adjudicatari) files.push({ label: "Adjudicatari", valor: d.estructura.adjudicatari });
  if (!a && d.estructura?.basaLegal) files.push({ label: "Base legal", valor: d.estructura.basaLegal });
  if (d.fitxerNom)
    files.push({
      label: "Fitxer",
      valor: (
        <span className="inline-flex items-start gap-4 min-w-0">
          <FileText size={12} className="mt-[3px] shrink-0 text-text-tertiary" aria-hidden />
          <span className="[overflow-wrap:anywhere]">{d.fitxerNom}</span>
        </span>
      ),
    });
  files.push({
    label: "Importat",
    valor: (
      <>
        {formatDia(d.createdAt)}
        {d.autor && <span className="block text-[11px] text-text-tertiary">per {d.autor}</span>}
      </>
    ),
  });
  if (a && d.iaAt)
    files.push({
      label: "Anàlisi IA",
      valor: (
        <span className="inline-flex items-start gap-4">
          <Clock3 size={12} className="mt-[3px] shrink-0 text-text-tertiary" aria-hidden />
          <span>
            {formatDia(d.iaAt)}
            {d.iaModel && <span className="block text-[11px] text-text-tertiary [overflow-wrap:anywhere]">{d.iaModel.split("/").pop()}</span>}
          </span>
        </span>
      ),
    });

  return (
    <section aria-labelledby="fets-clau-titol" className={`rounded-card border border-border bg-surface shadow-card px-14 py-12 ${className}`}>
      <h3 id="fets-clau-titol" className={`${ETIQUETA_CLS} flex items-center gap-6 mb-10`}>
        <Landmark size={12} aria-hidden /> Fitxa del decret
      </h3>
      <dl className="grid grid-cols-2 lg:grid-cols-1 gap-x-14 gap-y-10">
        {files.map((f) => (
          <Dada key={f.label} label={f.label}>
            {f.valor}
          </Dada>
        ))}
      </dl>
    </section>
  );
}
