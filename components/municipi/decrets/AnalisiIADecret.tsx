"use client";

/**
 * Fitxa de l'anàlisi IA profunda d'un decret (lib/municipi-decrets-ia.ts):
 * resum, categoria, rellevància, alertes, imports, beneficiaris, fets, preguntes
 * de fiscalització, accions, terminis i base legal. Inclou l'estat de l'anàlisi
 * (a la cua, analitzant, error) i el botó per (re)analitzar-lo.
 */

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, BookOpen, Building2, CalendarClock, CircleHelp, Cpu, ListChecks, Loader2, MapPin, RefreshCw, Siren, Sparkles, Users, Wallet,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { fmtEuros, llegirAnalisi, TIPUS_ACTE_LABEL, TIPUS_ALERTA_LABEL, type AnalisiDecretIA } from "@/lib/municipi-decrets-ia";
import { CategoriaBadge, formatDia, GravetatBadge, GRAVETAT_CLS, RellevanciaPips } from "./ui";

interface Props {
  decretId: string;
  ia: unknown;
  iaEstat: string | null;
  iaError: string | null;
  iaModel: string | null;
  iaAt: string | Date | null;
  teText: boolean;
}

const TIPUS_BENEFICIARI_LABEL: Record<string, string> = {
  EMPRESA: "Empresa",
  ENTITAT: "Entitat",
  PERSONA_FISICA: "Persona física",
  ADMINISTRACIO: "Administració",
};

export function AnalisiIADecret({ decretId, ia, iaEstat, iaError, iaModel, iaAt, teText }: Props) {
  const { slug, apiBase, can } = useMunicipi();
  const queryClient = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [enviant, setEnviant] = useState(false);
  const a = llegirAnalisi(ia);
  const enCurs = iaEstat === "PENDENT" || iaEstat === "PROCESSANT";

  // Mentre és a la cua, refresca la fitxa fins que acabi
  useEffect(() => {
    if (!enCurs) return;
    const t = setInterval(() => queryClient.invalidateQueries({ queryKey: ["municipi-decret", slug, decretId] }), 5000);
    return () => clearInterval(t);
  }, [enCurs, queryClient, slug, decretId]);

  async function analitza() {
    setEnviant(true);
    try {
      const res = await fetch(`${apiBase}/decrets/ia`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [decretId], force: true }),
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      toastSuccess("Decret encuat per a l'anàlisi IA");
      queryClient.invalidateQueries({ queryKey: ["municipi-decret", slug, decretId] });
      queryClient.invalidateQueries({ queryKey: ["municipi-decrets-ia", slug] });
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut encuar l'anàlisi");
    } finally {
      setEnviant(false);
    }
  }

  const boto =
    can("decrets", "EDIT") && teText && !enCurs ? (
      <ActionButton size="sm" variant={a ? "ghost" : "primary"} onClick={() => void analitza()} loading={enviant}>
        {a ? <RefreshCw size={12} aria-hidden /> : <Sparkles size={12} aria-hidden />} {a ? "Reanalitza" : "Analitza amb IA"}
      </ActionButton>
    ) : null;

  return (
    <section aria-labelledby="decret-analisi-ia" className="space-y-12">
      <div className="flex items-center gap-10 flex-wrap">
        <span className="w-[26px] h-[26px] rounded-card bg-brand-light text-brand flex items-center justify-center">
          <Sparkles size={12} aria-hidden />
        </span>
        <h2 id="decret-analisi-ia" className="text-[14px] font-bold text-text-primary">Anàlisi IA</h2>
        {a && iaAt && (
          <span className="inline-flex items-center gap-4 text-[11px] text-text-tertiary">
            <Cpu size={10} aria-hidden /> {iaModel?.split("/").pop()} · {formatDia(iaAt)}
          </span>
        )}
        <div className="flex-1 h-[1px] bg-border min-w-[20px]" />
        {boto}
      </div>

      {enCurs && (
        <div className="flex items-center gap-10 rounded-card border border-sky-200 bg-sky-50 px-14 py-10 text-[12px] text-sky-900" aria-live="polite">
          <Loader2 size={14} className="animate-spin shrink-0" aria-hidden />
          {iaEstat === "PROCESSANT" ? "El model està analitzant aquest decret…" : "A la cua per a l'anàlisi IA…"}
        </div>
      )}
      {iaEstat === "ERROR" && (
        <div role="alert" className="flex items-start gap-10 rounded-card border border-red-200 bg-red-50 px-14 py-10 text-[12px] text-red-800">
          <AlertTriangle size={14} className="shrink-0 mt-[1px]" aria-hidden />
          <span>L&apos;anàlisi ha fallat: {iaError ?? "error desconegut"}</span>
        </div>
      )}
      {!a && !enCurs && iaEstat !== "ERROR" && (
        <p className="text-[12px] text-text-tertiary">
          {teText ? "Aquest decret encara no té l'anàlisi IA." : "El decret no té text (cal un PDF amb text o OCR) i no es pot analitzar."}
        </p>
      )}

      {a && <FitxaAnalisi a={a} />}
    </section>
  );
}

function Bloc({ titol, icon, children }: { titol: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-card border border-border bg-surface shadow-card p-14 min-w-0">
      <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
        {icon}
        {titol}
      </p>
      {children}
    </div>
  );
}

function FitxaAnalisi({ a }: { a: AnalisiDecretIA }) {
  const alertes = [...a.alertes].sort((x, y) => y.gravetat - x.gravetat);
  return (
    <div className="space-y-12">
      {/* Resum + classificació */}
      <div className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-10">
        <div className="flex items-center gap-8 flex-wrap">
          <CategoriaBadge categoria={a.categoria} />
          {a.subcategoria && <span className="text-[11px] text-text-secondary">{a.subcategoria}</span>}
          <span className="text-[11px] font-medium px-8 py-[1px] rounded-pill border border-border bg-background text-text-secondary">{TIPUS_ACTE_LABEL[a.tipusActe]}</span>
          {a.contracteMenor && <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill border border-blue-200 bg-blue-50 text-blue-800">Contracte menor</span>}
          {a.urgencia && <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill border border-amber-200 bg-amber-50 text-amber-800">Urgència</span>}
          <span className="ml-auto inline-flex items-center gap-6 text-[11px] text-text-secondary">
            Rellevància <RellevanciaPips valor={a.rellevancia} />
          </span>
        </div>
        <p className="text-[14px] text-text-primary leading-relaxed">{a.resum}</p>
        {a.motiuRellevancia && <p className="text-[12px] text-text-secondary italic">{a.motiuRellevancia}</p>}
        {(a.signant || a.regidoriaArea || a.procediment) && (
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-8 text-[12px] pt-8 border-t border-border">
            {a.signant && (
              <div><dt className="text-[10px] uppercase tracking-wide text-text-tertiary">Signa</dt><dd>{a.signant}{a.carrec ? ` (${a.carrec})` : ""}</dd></div>
            )}
            {a.regidoriaArea && <div><dt className="text-[10px] uppercase tracking-wide text-text-tertiary">Àrea</dt><dd>{a.regidoriaArea}</dd></div>}
            {a.procediment && <div><dt className="text-[10px] uppercase tracking-wide text-text-tertiary">Procediment</dt><dd>{a.procediment}</dd></div>}
          </dl>
        )}
      </div>

      {/* Alertes */}
      {alertes.length > 0 && (
        <div className="space-y-6">
          {alertes.map((al, i) => (
            <div key={i} className={`rounded-card border px-14 py-10 ${GRAVETAT_CLS[al.gravetat] ?? GRAVETAT_CLS[1]}`}>
              <div className="flex items-center gap-8 flex-wrap">
                <GravetatBadge gravetat={al.gravetat} />
                <span className="text-[12px] font-bold">{TIPUS_ALERTA_LABEL[al.tipus]}</span>
              </div>
              <p className="text-[13px] mt-4 leading-relaxed">{al.descripcio}</p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
        {(a.imports.length > 0 || a.importTotal != null) && (
          <Bloc titol="Imports" icon={<Wallet size={11} aria-hidden />}>
            {a.importTotal != null && <p className="text-[22px] font-bold tabular-nums leading-tight">{fmtEuros(a.importTotal, 2)}</p>}
            {a.imports.length > 0 && (
              <ul className="mt-6 space-y-3 text-[12px]">
                {a.imports.map((x, i) => (
                  <li key={i} className="flex gap-8">
                    <span className="flex-1 min-w-0 text-text-secondary">{x.concepte}</span>
                    <span className="tabular-nums font-medium whitespace-nowrap">
                      {fmtEuros(x.euros, 2)}
                      {x.ivaInclos === true ? " (IVA incl.)" : x.ivaInclos === false ? " (sense IVA)" : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Bloc>
        )}

        {a.beneficiaris.length > 0 && (
          <Bloc titol="Beneficiaris" icon={<Building2 size={11} aria-hidden />}>
            <ul className="space-y-6 text-[12px]">
              {a.beneficiaris.map((b, i) => (
                <li key={i} className="flex items-start gap-8">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-text-primary">{b.nom}</p>
                    <p className="text-[10px] text-text-tertiary">
                      {TIPUS_BENEFICIARI_LABEL[b.tipus]}
                      {b.nif && <span className="font-mono"> · {b.nif}</span>}
                    </p>
                  </div>
                  {b.euros != null && <span className="tabular-nums whitespace-nowrap">{fmtEuros(b.euros, 2)}</span>}
                </li>
              ))}
            </ul>
          </Bloc>
        )}
      </div>

      {a.fets.length > 0 && (
        <Bloc titol="Fets descrits" icon={<Siren size={11} aria-hidden />}>
          <ul className="space-y-6 text-[12px]">
            {a.fets.map((f, i) => (
              <li key={i} className="flex flex-col sm:flex-row sm:items-baseline gap-2 sm:gap-8">
                <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill border border-border bg-background w-fit first-letter:uppercase">{f.tipus}</span>
                <span className="flex-1 text-text-secondary">{f.descripcio}</span>
                {(f.ubicacio || f.data) && (
                  <span className="text-[11px] text-text-tertiary whitespace-nowrap">
                    {f.ubicacio}
                    {f.ubicacio && f.data ? " · " : ""}
                    {f.data ? formatDia(f.data) : ""}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Bloc>
      )}

      {a.preguntesFiscalitzacio.length > 0 && (
        <Bloc titol="Preguntes de fiscalització" icon={<CircleHelp size={11} aria-hidden />}>
          <ol className="list-decimal pl-18 space-y-4 text-[13px] text-text-primary leading-relaxed">
            {a.preguntesFiscalitzacio.map((p, i) => <li key={i}>{p}</li>)}
          </ol>
        </Bloc>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
        {a.accionsSuggerides.length > 0 && (
          <Bloc titol="Accions suggerides" icon={<ListChecks size={11} aria-hidden />}>
            <ul className="list-disc pl-16 space-y-3 text-[12px] text-text-secondary">
              {a.accionsSuggerides.map((x, i) => <li key={i}>{x}</li>)}
            </ul>
          </Bloc>
        )}
        {a.terminis.length > 0 && (
          <Bloc titol="Terminis" icon={<CalendarClock size={11} aria-hidden />}>
            <ul className="space-y-3 text-[12px]">
              {a.terminis.map((t, i) => (
                <li key={i} className="flex gap-8">
                  <span className="flex-1 text-text-secondary">{t.descripcio}</span>
                  {t.data && <span className="tabular-nums font-medium whitespace-nowrap">{formatDia(t.data)}</span>}
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {a.baseLegal.length > 0 && (
          <Bloc titol="Base legal" icon={<BookOpen size={11} aria-hidden />}>
            <ul className="list-disc pl-16 space-y-3 text-[12px] text-text-secondary">
              {a.baseLegal.map((x, i) => <li key={i}>{x}</li>)}
            </ul>
          </Bloc>
        )}
        {(a.afectats.length > 0 || a.ubicacions.length > 0 || a.impacteCiutada) && (
          <Bloc titol="Impacte" icon={<Users size={11} aria-hidden />}>
            {a.impacteCiutada && <p className="text-[12px] text-text-primary mb-6">{a.impacteCiutada}</p>}
            {a.afectats.length > 0 && <p className="text-[12px] text-text-secondary">Afectats: {a.afectats.join(", ")}</p>}
            {a.ubicacions.length > 0 && (
              <p className="text-[12px] text-text-secondary mt-4 flex items-start gap-4">
                <MapPin size={11} className="mt-[3px] shrink-0" aria-hidden /> {a.ubicacions.join(" · ")}
              </p>
            )}
          </Bloc>
        )}
        {a.connexions.length > 0 && (
          <Bloc titol="Connexions" icon={<BookOpen size={11} aria-hidden />}>
            <ul className="list-disc pl-16 space-y-3 text-[12px] text-text-secondary">
              {a.connexions.map((x, i) => <li key={i}>{x}</li>)}
            </ul>
          </Bloc>
        )}
      </div>
    </div>
  );
}
