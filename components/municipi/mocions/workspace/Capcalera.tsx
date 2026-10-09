"use client";

/**
 * Capçalera del workspace: títol editable, tipus, ple vinculat, data del ple
 * i data límit amb compte enrere, model d'IA, stepper d'estats i accions
 * (exportar, copiar, duplicar, arxivar, retirar/descartar, dossier, eliminar).
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Bot,
  CalendarDays,
  Check,
  ClipboardList,
  Copy,
  CopyPlus,
  FileDown,
  FileJson,
  FileType2,
  Loader2,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  Undo2,
  XCircle,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, IconButton, MenuItem, Popover, controlCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { copiaText } from "@/components/municipi/plens/ui";
import { Confirmacio, valorDataInput } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import { TIPUS_MOCIO, TIPUS_MOCIO_LABEL, type TipusMocio } from "@/lib/municipi-coneixement-api";
import { ESTAT_MOCIO_LABEL, calculaDataLimit, type EstatMocio } from "@/lib/municipi-mocions-api";
import { descarregaFitxer } from "@/components/municipi/coneixement/ui";
import { useArxivaMocio, useDuplicaMocio, useEsborraMocio, urlExportar } from "../useMocions";
import { EstatMocioXip, StepperEstats, TerminiXip, terminiActiu } from "../ui";
import { useMocioCtx } from "./context";

export function Capcalera({ onDossier }: { onDossier: () => void }) {
  const { m, config, potEditar, desa } = useMocioCtx();
  const { basePath, apiBase } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const duplica = useDuplicaMocio();
  const esborra = useEsborraMocio();
  const arxiva = useArxivaMocio(m.id);
  const [confirma, setConfirma] = useState<null | "eliminar" | "arxivar">(null);
  const [exportant, setExportant] = useState<null | "docx" | "md">(null);
  const [copiat, setCopiat] = useState(false);

  const fora = m.estat === "RETIRADA" || m.estat === "DESCARTADA";
  const potArxivar = !m.mocioArxiuId && (m.estat === "DEBATUDA" || (m.resultat != null && m.resultat !== "PENDENT"));
  const limitCalculat = calculaDataLimit(m.dataPle, null, config.diesPresentacio);

  const canviaEstat = (estat: EstatMocio) => void desa({ estat }, `Estat: ${ESTAT_MOCIO_LABEL[estat].toLowerCase()}`);

  const exporta = async (format: "docx" | "md") => {
    setExportant(format);
    try {
      await descarregaFitxer(urlExportar(apiBase, m.id, format), `mocio.${format}`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setExportant(null);
    }
  };

  return (
    <header className="space-y-12">
      <Link
        href={`${basePath}/preparacio/mocions`}
        className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
      >
        <ArrowLeft size={14} aria-hidden /> Totes les mocions
      </Link>

      <div className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-start gap-12">
          <div className="flex-1 min-w-0 space-y-8">
            <div className="flex flex-wrap items-center gap-6">
              <EstatMocioXip estat={m.estat} />
              {potEditar ? (
                <label>
                  <span className="sr-only">Tipus de moció</span>
                  <select value={m.tipus} onChange={(e) => void desa({ tipus: e.target.value as TipusMocio })} className={`${controlCls} h-[28px] w-auto text-[11px] pr-28`}>
                    {TIPUS_MOCIO.map((t) => (
                      <option key={t} value={t}>
                        {TIPUS_MOCIO_LABEL[t]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="text-[11px] font-semibold text-text-secondary px-8 py-[2px] rounded-pill border border-border bg-background">{TIPUS_MOCIO_LABEL[m.tipus]}</span>
              )}
              {m.preparacioId && (
                <Link
                  href={`${basePath}/preparacio/${encodeURIComponent(m.preparacioId)}`}
                  className="inline-flex items-center gap-4 min-h-[28px] px-8 rounded-pill border border-border bg-background text-[11px] font-medium text-brand hover:border-brand/40 max-w-[260px]"
                  title="Obre la preparació del ple"
                >
                  <ClipboardList size={11} aria-hidden /> <span className="truncate">{m.preparacioTitol ?? "Ple vinculat"}</span>
                </Link>
              )}
              <span
                className={`inline-flex items-center gap-4 px-8 py-[2px] rounded-pill border text-[11px] font-medium ${m.model ? "bg-sky-50 text-sky-700 border-sky-200" : "bg-slate-50 text-slate-600 border-slate-200"}`}
                title={m.model ? `Model d'IA: ${m.model}` : "Sense model d'IA configurat"}
              >
                <Bot size={11} aria-hidden /> {m.model ? m.model.split("/").pop() : "Sense IA"}
              </span>
            </div>
            <TitolEditable valor={m.titol} potEditar={potEditar} onDesa={(titol) => void desa({ titol, notaVersio: "Canvi de títol" })} />
            <div className="flex flex-wrap items-center gap-x-12 gap-y-8">
              {potEditar ? (
                <label className="inline-flex items-center gap-6">
                  <CalendarDays size={14} className="text-text-tertiary" aria-hidden />
                  <span className="text-[12px] text-text-secondary">Ple</span>
                  <input
                    type="date"
                    key={`ple-${valorDataInput(m.dataPle)}`}
                    defaultValue={valorDataInput(m.dataPle)}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) void desa({ dataPle: null });
                      else if (/^(19|20)\d{2}-\d{2}-\d{2}$/.test(v) && v !== valorDataInput(m.dataPle)) void desa({ dataPle: v });
                    }}
                    className={`${controlCls} h-[32px] w-auto text-[12px]`}
                  />
                </label>
              ) : (
                <span className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
                  <CalendarDays size={14} className="text-text-tertiary" aria-hidden />
                  {m.dataPle ? `Ple del ${new Date(m.dataPle).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" })}` : "Sense data del ple"}
                </span>
              )}
              {potEditar && terminiActiu(m.estat) && (
                <label className="inline-flex items-center gap-6" title={`Si no la fixes, es calcula: ${config.diesPresentacio} dies abans del ple`}>
                  <span className="text-[12px] text-text-secondary">Límit de registre</span>
                  <input
                    type="date"
                    key={`limit-${valorDataInput(m.dataLimit)}`}
                    defaultValue={valorDataInput(m.dataLimit)}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) void desa({ dataLimit: null });
                      else if (/^(19|20)\d{2}-\d{2}-\d{2}$/.test(v) && v !== valorDataInput(m.dataLimit)) void desa({ dataLimit: v });
                    }}
                    className={`${controlCls} h-[32px] w-auto text-[12px]`}
                  />
                  {m.dataLimit && limitCalculat && valorDataInput(m.dataLimit) !== valorDataInput(limitCalculat) && (
                    <button type="button" onClick={() => void desa({ dataLimit: null })} className="text-[11px] text-brand hover:underline min-h-[28px]">
                      Calcula-la
                    </button>
                  )}
                </label>
              )}
              <TerminiXip dataLimit={m.dataLimit} actiu={terminiActiu(m.estat)} />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-8 lg:shrink-0">
            <Popover
              align="right"
              width={230}
              trigger={(open, toggle) => (
                <ActionButton variant="secondary" onClick={toggle} aria-expanded={open} aria-haspopup="menu" loading={!!exportant}>
                  {!exportant && <FileDown size={14} aria-hidden />} Exporta
                </ActionButton>
              )}
            >
              {(close) => (
                <div role="menu">
                  <MenuItem
                    role="menuitem"
                    onClick={() => {
                      close();
                      void exporta("docx");
                    }}
                  >
                    <FileType2 size={14} className="text-text-tertiary" aria-hidden /> Document Word (DOCX)
                  </MenuItem>
                  <MenuItem
                    role="menuitem"
                    onClick={() => {
                      close();
                      void exporta("md");
                    }}
                  >
                    <FileDown size={14} className="text-text-tertiary" aria-hidden /> Markdown (.md)
                  </MenuItem>
                </div>
              )}
            </Popover>
            <ActionButton
              variant="secondary"
              onClick={async () => {
                if (await copiaText(m.textComplet)) {
                  setCopiat(true);
                  window.setTimeout(() => setCopiat(false), 1600);
                } else toast.error("No s'ha pogut copiar");
              }}
              aria-live="polite"
            >
              {copiat ? <Check size={14} className="text-emerald-600" aria-hidden /> : <Copy size={14} aria-hidden />}
              {copiat ? "Copiat" : "Copia el text"}
            </ActionButton>
            <Popover
              align="right"
              width={260}
              trigger={(open, toggle) => (
                <IconButton label="Més accions" size={34} onClick={toggle} aria-expanded={open} aria-haspopup="menu" className="border border-border bg-surface">
                  <MoreHorizontal size={16} />
                </IconButton>
              )}
            >
              {(close) => (
                <div role="menu">
                  <MenuItem
                    role="menuitem"
                    onClick={() => {
                      close();
                      onDossier();
                    }}
                  >
                    <FileJson size={14} className="text-text-tertiary" aria-hidden /> Veure el dossier que rep la IA
                  </MenuItem>
                  {potEditar && (
                    <>
                      <MenuItem
                        role="menuitem"
                        disabled={duplica.isPending}
                        onClick={() => {
                          close();
                          duplica.mutate(m.id, {
                            onSuccess: (n) => {
                              toast.success("Moció duplicada");
                              router.push(`${basePath}/preparacio/mocions/${encodeURIComponent(n.id)}`);
                            },
                            onError: (e) => toast.error(errorText(e)),
                          });
                        }}
                      >
                        {duplica.isPending ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <CopyPlus size={14} className="text-text-tertiary" aria-hidden />} Duplica
                      </MenuItem>
                      {m.mocioArxiuId ? (
                        <Link
                          role="menuitem"
                          href={`${basePath}/coneixement/mocions/${encodeURIComponent(m.mocioArxiuId)}`}
                          className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] text-text-primary hover:bg-background"
                        >
                          <Archive size={14} className="text-text-tertiary" aria-hidden /> Veure-la a l&apos;arxiu
                        </Link>
                      ) : (
                        <MenuItem
                          role="menuitem"
                          disabled={!potArxivar}
                          title={potArxivar ? undefined : "Disponible quan la moció s'hagi debatut o tingui resultat"}
                          onClick={() => {
                            close();
                            setConfirma("arxivar");
                          }}
                        >
                          <Archive size={14} className="text-text-tertiary" aria-hidden /> Arxiva a la Base de Coneixement
                        </MenuItem>
                      )}
                      {fora ? (
                        <MenuItem
                          role="menuitem"
                          onClick={() => {
                            close();
                            canviaEstat("ESBORRANY");
                          }}
                        >
                          <RotateCcw size={14} className="text-text-tertiary" aria-hidden /> Recupera-la (torna a esborrany)
                        </MenuItem>
                      ) : (
                        <>
                          {(m.estat === "PRESENTADA" || m.estat === "LLESTA") && (
                            <MenuItem
                              role="menuitem"
                              onClick={() => {
                                close();
                                canviaEstat("RETIRADA");
                              }}
                            >
                              <Undo2 size={14} className="text-text-tertiary" aria-hidden /> Marca-la com a retirada
                            </MenuItem>
                          )}
                          <MenuItem
                            role="menuitem"
                            onClick={() => {
                              close();
                              canviaEstat("DESCARTADA");
                            }}
                          >
                            <XCircle size={14} className="text-text-tertiary" aria-hidden /> Descarta-la
                          </MenuItem>
                        </>
                      )}
                      <MenuItem
                        role="menuitem"
                        tone="danger"
                        onClick={() => {
                          close();
                          setConfirma("eliminar");
                        }}
                      >
                        <Trash2 size={14} aria-hidden /> Elimina la moció
                      </MenuItem>
                    </>
                  )}
                </div>
              )}
            </Popover>
          </div>
        </div>

        <div className="pt-10 border-t border-border">
          {fora ? (
            <p className="text-[12px] text-text-secondary">
              Aquesta moció està <strong>{m.estat === "RETIRADA" ? "retirada" : "descartada"}</strong>.{" "}
              {potEditar && (
                <button type="button" onClick={() => canviaEstat("ESBORRANY")} className="font-semibold text-brand hover:underline min-h-[28px]">
                  Recupera-la
                </button>
              )}
            </p>
          ) : (
            <StepperEstats estat={m.estat} onCanvia={potEditar ? canviaEstat : undefined} />
          )}
        </div>

        {!m.model && potEditar && (
          <p className="flex gap-6 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-6">
            <AlertCircle size={13} className="shrink-0 mt-2" aria-hidden />
            Per redactar i analitzar amb IA cal que un administrador configuri un model a Configuració → Model d&apos;IA. Mentrestant, pots treballar el text a mà.
          </p>
        )}
      </div>

      <Confirmacio
        open={confirma === "eliminar"}
        onClose={() => setConfirma(null)}
        titol="Eliminar la moció?"
        text={
          <>
            S&apos;eliminaran «{m.titol}», totes les versions, els adjunts i els resultats de la IA. <strong>No es pot desfer.</strong>
            {m.mocioArxiuId ? " La còpia arxivada a la Base de Coneixement es conserva." : ""}
          </>
        }
        accio="Elimina la moció"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(m.id, {
            onSuccess: () => {
              toast.success("Moció eliminada");
              router.push(`${basePath}/preparacio/mocions`);
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
      <ConfirmaArxivar
        open={confirma === "arxivar"}
        onClose={() => setConfirma(null)}
        loading={arxiva.isPending}
        onConfirm={() =>
          arxiva.mutate(undefined, {
            onSuccess: (r) => {
              setConfirma(null);
              toast.success("Moció arxivada a la Base de Coneixement", {
                action: { label: "Obre-la", onClick: () => router.push(`${basePath}/coneixement/mocions/${encodeURIComponent(r.mocioArxiuId)}`) },
              });
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </header>
  );
}

function ConfirmaArxivar({ open, onClose, onConfirm, loading }: { open: boolean; onClose: () => void; onConfirm: () => void; loading: boolean }) {
  // Confirmació no destructiva: reaprofitem el diàleg amb un text explicatiu
  return (
    <Confirmacio
      open={open}
      onClose={onClose}
      titol="Arxivar a la Base de Coneixement?"
      text="Se'n desarà una còpia a l'arxiu de mocions amb el text final, el resultat, la votació i les esmenes, perquè la pugueu consultar i reaprofitar. La moció continuarà aquí."
      accio="Arxiva"
      variant="primary"
      loading={loading}
      onConfirm={onConfirm}
    />
  );
}

function TitolEditable({ valor, potEditar, onDesa }: { valor: string; potEditar: boolean; onDesa: (v: string) => void }) {
  const [text, setText] = useState(valor);
  useEffect(() => setText(valor), [valor]);
  if (!potEditar) return <h2 className="text-[20px] font-bold text-text-primary leading-tight break-words">{valor}</h2>;
  const confirma = () => {
    const t = text.trim();
    if (!t) setText(valor);
    else if (t !== valor) onDesa(t);
  };
  return (
    <h2 className="m-0">
      <label className="sr-only" htmlFor="mocio-titol">
        Títol de la moció
      </label>
      <textarea
        id="mocio-titol"
        value={text}
        rows={1}
        maxLength={300}
        onChange={(e) => setText(e.target.value.replace(/\n/g, " "))}
        onBlur={confirma}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLTextAreaElement).blur();
          }
          if (e.key === "Escape") {
            setText(valor);
            (e.target as HTMLTextAreaElement).blur();
          }
        }}
        title="Fes clic per canviar el títol"
        className="w-full -mx-6 px-6 py-2 rounded-small bg-transparent text-[20px] font-bold text-text-primary leading-tight border border-transparent hover:border-border focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none resize-none [field-sizing:content]"
      />
    </h2>
  );
}
