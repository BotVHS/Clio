"use client";

/**
 * Pestanya «Resultat»: registre (número i data de presentació), resultat al
 * ple, votació per grup, esmenes rebudes i notes del debat. Arxivar a la Base
 * de Coneixement quan ja s'ha debatut.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ClipboardCheck, FileCheck2, Save, Undo2, Vote } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import { Confirmacio, valorDataInput } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import { RESULTATS_MOCIO, RESULTAT_MOCIO_LABEL, type EsmenaMocio, type ResultatMocio, type VotGrup } from "@/lib/municipi-coneixement-api";
import { EsmenesEditor, VotacioEditor, omplVotacio } from "@/components/municipi/coneixement/editors";
import { ResultatXip, TaulaVotacio } from "@/components/municipi/coneixement/ui";
import { useArxivaMocio } from "../useMocions";
import { useMocioCtx } from "./context";

interface Form {
  numeroRegistre: string;
  dataPresentacio: string;
  resultat: ResultatMocio | "";
  votacio: VotGrup[];
  esmenesRebudes: EsmenaMocio[];
  notesDebat: string;
}

const VOTADA: ResultatMocio[] = ["APROVADA", "APROVADA_ESMENADA", "REBUTJADA"];

export function TabResultat() {
  const { m, potEditar, desa, desant } = useMocioCtx();
  const { basePath } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const arxiva = useArxivaMocio(m.id);
  const [confirmaArxiu, setConfirmaArxiu] = useState(false);

  const inicial = useMemo<Form>(
    () => ({
      numeroRegistre: m.numeroRegistre ?? "",
      dataPresentacio: valorDataInput(m.dataPresentacio),
      resultat: m.resultat ?? "",
      votacio: m.votacio,
      esmenesRebudes: m.esmenesRebudes,
      notesDebat: m.notesDebat ?? "",
    }),
    [m.numeroRegistre, m.dataPresentacio, m.resultat, m.votacio, m.esmenesRebudes, m.notesDebat]
  );
  const [f, setF] = useState<Form>(inicial);
  const [brut, setBrut] = useState(false);
  useEffect(() => {
    if (!brut) setF(inicial);
  }, [inicial, brut]);
  const canvia = (c: Partial<Form>) => {
    setF((x) => ({ ...x, ...c }));
    setBrut(true);
  };

  const debatuda = m.estat === "DEBATUDA";
  const presentada = m.estat === "PRESENTADA" || debatuda;
  const potArxivar = !m.mocioArxiuId && (debatuda || (m.resultat != null && m.resultat !== "PENDENT"));

  const desaForm = async () => {
    const resultat = f.resultat || null;
    // Si s'informa un resultat definitiu, la moció passa a «Debatuda»
    const passaADebatuda = resultat && resultat !== "PENDENT" && m.estat !== "DEBATUDA" && m.estat !== "RETIRADA";
    const passaAPresentada = !passaADebatuda && f.numeroRegistre.trim() && !presentada && m.estat !== "RETIRADA" && m.estat !== "DESCARTADA";
    const ok = await desa(
      {
        numeroRegistre: f.numeroRegistre.trim() || null,
        dataPresentacio: f.dataPresentacio || null,
        resultat,
        votacio: f.votacio.filter((v) => v.grup.trim()),
        esmenesRebudes: f.esmenesRebudes.filter((e) => e.text.trim() || e.grup.trim()),
        notesDebat: f.notesDebat.trim() || null,
        ...(passaADebatuda ? { estat: "DEBATUDA" as const } : passaAPresentada ? { estat: "PRESENTADA" as const } : {}),
      },
      passaADebatuda ? "Resultat desat: la moció queda com a debatuda" : passaAPresentada ? "Registre desat: la moció queda com a presentada" : "Desat"
    );
    if (ok) setBrut(false);
  };

  return (
    <div className="space-y-16">
      {!presentada && (
        <p className="rounded-card border border-border bg-surface shadow-card px-14 py-10 text-[12px] text-text-secondary">
          Quan registris la moció, anota-hi el número de registre: passarà a «Presentada». Després del ple, hi podràs posar el resultat i la votació.
        </p>
      )}

      <div className="grid gap-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <div className="space-y-16 min-w-0">
          <Seccio id="resultat-registre" titol="Registre" icon={<FileCheck2 size={14} />}>
            <div className="grid gap-10 sm:grid-cols-2">
              <Field label="Número de registre">
                <input value={f.numeroRegistre} disabled={!potEditar} onChange={(e) => canvia({ numeroRegistre: e.target.value })} maxLength={80} className={controlCls} placeholder="P. ex. E/2026/012345" />
              </Field>
              <Field label="Data de presentació">
                <input type="date" value={f.dataPresentacio} disabled={!potEditar} onChange={(e) => canvia({ dataPresentacio: e.target.value })} className={controlCls} />
              </Field>
            </div>
          </Seccio>

          <Seccio id="resultat-ple" titol="Resultat al ple" icon={<Vote size={14} />} dreta={m.resultat ? <ResultatXip resultat={m.resultat} /> : undefined}>
            <div className="space-y-14">
              <Field label="Resultat">
                <select
                  value={f.resultat}
                  disabled={!potEditar}
                  onChange={(e) => {
                    const resultat = e.target.value as ResultatMocio | "";
                    const prefarcit = resultat && VOTADA.includes(resultat) && f.votacio.length === 0 ? omplVotacio(m.grups, resultat === "REBUTJADA" ? "CONTRA" : "FAVOR") : null;
                    canvia(prefarcit ? { resultat, votacio: prefarcit } : { resultat });
                  }}
                  className={controlCls}
                >
                  <option value="">Encara no se sap</option>
                  {RESULTATS_MOCIO.map((r) => (
                    <option key={r} value={r}>
                      {RESULTAT_MOCIO_LABEL[r]}
                    </option>
                  ))}
                </select>
              </Field>
              {potEditar ? (
                <VotacioEditor valor={f.votacio} onChange={(votacio) => canvia({ votacio })} grups={m.grups} />
              ) : (
                <TaulaVotacio votacio={m.votacio} grups={m.grups} />
              )}
              <EsmenesEditor label="Esmenes rebudes" valor={f.esmenesRebudes} onChange={(esmenesRebudes) => canvia({ esmenesRebudes })} grups={m.grups} disabled={!potEditar} />
              <Field label="Notes del debat">
                <textarea value={f.notesDebat} disabled={!potEditar} onChange={(e) => canvia({ notesDebat: e.target.value })} rows={5} maxLength={10_000} className={`${textareaCls} resize-y`} placeholder="Què va dir cada grup, compromisos del govern, incidències…" />
              </Field>
            </div>
          </Seccio>

          {potEditar && (
            <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] lg:bottom-0 z-[30] rounded-card border border-border bg-surface/95 backdrop-blur-sm shadow-card-md px-12 py-10 flex flex-wrap items-center gap-8">
              <p className="flex-1 min-w-[160px] text-[12px] text-text-tertiary" aria-live="polite">
                {brut ? "Hi ha canvis sense desar" : "Tot desat"}
              </p>
              {brut && (
                <ActionButton
                  variant="ghost"
                  onClick={() => {
                    setF(inicial);
                    setBrut(false);
                  }}
                  disabled={desant}
                >
                  <Undo2 size={14} aria-hidden /> Descarta
                </ActionButton>
              )}
              <ActionButton onClick={desaForm} disabled={!brut} loading={desant && brut}>
                {!(desant && brut) && <Save size={14} aria-hidden />} Desa
              </ActionButton>
            </div>
          )}
        </div>

        <aside className="space-y-16 min-w-0 lg:sticky lg:top-16">
          <section aria-labelledby="resultat-arxiu" className="rounded-card border border-border bg-surface shadow-card p-14 space-y-8">
            <h3 id="resultat-arxiu" className="flex items-center gap-8 text-[14px] font-semibold text-text-primary">
              <Archive size={14} className="text-text-tertiary" aria-hidden /> Base de Coneixement
            </h3>
            {m.mocioArxiuId ? (
              <>
                <p className="text-[12px] text-text-secondary">Aquesta moció ja és a l&apos;arxiu amb el resultat i la votació.</p>
                <Link href={`${basePath}/coneixement/mocions/${encodeURIComponent(m.mocioArxiuId)}`} className="inline-flex items-center gap-6 min-h-[32px] text-[13px] font-semibold text-brand hover:underline">
                  <ClipboardCheck size={14} aria-hidden /> Obre-la a l&apos;arxiu
                </Link>
              </>
            ) : (
              <>
                <p className="text-[12px] text-text-secondary leading-relaxed">
                  Un cop debatuda, arxiva-la: quedarà a l&apos;arxiu de mocions amb el text final, el resultat i la votació, per consultar-la i reaprofitar-la.
                </p>
                {potEditar && (
                  <span title={potArxivar ? undefined : "Disponible quan la moció s'hagi debatut o tingui un resultat desat"} className="inline-flex">
                    <ActionButton variant="secondary" disabled={!potArxivar || brut} onClick={() => setConfirmaArxiu(true)}>
                      <Archive size={14} aria-hidden /> Arxiva-la
                    </ActionButton>
                  </span>
                )}
                {brut && potArxivar && <p className="text-[11px] text-amber-800">Desa primer els canvis.</p>}
              </>
            )}
          </section>
        </aside>
      </div>

      <Confirmacio
        open={confirmaArxiu}
        onClose={() => setConfirmaArxiu(false)}
        titol="Arxivar a la Base de Coneixement?"
        text="Se'n desarà una còpia a l'arxiu de mocions amb el text final, el resultat, la votació i les esmenes. La moció continuarà aquí."
        accio="Arxiva"
        variant="primary"
        loading={arxiva.isPending}
        onConfirm={() =>
          arxiva.mutate(undefined, {
            onSuccess: (r) => {
              setConfirmaArxiu(false);
              toast.success("Moció arxivada", { action: { label: "Obre-la", onClick: () => router.push(`${basePath}/coneixement/mocions/${encodeURIComponent(r.mocioArxiuId)}`) } });
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </div>
  );
}
