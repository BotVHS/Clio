"use client";

/**
 * Capçalera del projecte: títol editable, tipus de sessió (ple o comissió
 * informativa), data de la sessió, estat, accions
 * (generar/regenerar l'informe, PDF, xat, dossier JSON, eliminar), selector de
 * versió de l'informe i progrés de la generació en segon pla.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  CalendarDays,
  Check,
  ClipboardCheck,
  FileDown,
  FileJson,
  History,
  MessageSquareText,
  MoreHorizontal,
  PlugZap,
  RotateCcw,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, IconButton, MenuItem, Popover, controlCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { ESTATS_PREPARACIO, ESTAT_PREPARACIO_LABEL, esComissio, nomSessio, type EstatPreparacio, type PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { errorText, useEsborraPreparacio, usePatchPreparacio } from "./usePreparacio";
import { Confirmacio, dataHora, diesFinsPle, tempsRelatiu, textDiesPle, valorDataInput } from "./ui";

export function Capcalera({
  p,
  potEditar,
  versioId,
  onVersio,
  enCurs,
  onGenera,
  generantPeticio,
  onObreXat,
}: {
  p: PreparacioDetall;
  potEditar: boolean;
  versioId: string | null;
  onVersio: (id: string | null) => void;
  enCurs: boolean;
  onGenera: () => void;
  generantPeticio: boolean;
  onObreXat: () => void;
}) {
  const { basePath, apiBase } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const patch = usePatchPreparacio(p.id);
  const esborra = useEsborraPreparacio();
  const [confirmaEsborra, setConfirmaEsborra] = useState(false);
  const dies = diesFinsPle(p.dataPle);
  const teInforme = p.versions.length > 0;

  const desa = (c: Parameters<typeof patch.mutate>[0], ok?: string) =>
    patch.mutate(c, {
      onSuccess: () => ok && toast.success(ok),
      onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`),
    });

  const botoGenera = potEditar ? (
    <ActionButton
      onClick={onGenera}
      loading={generantPeticio}
      disabled={enCurs || !p.model}
      title={!p.model ? "Cal configurar un model d'IA a Configuració → Model d'IA → Preparació del ple" : enCurs ? "L'informe s'està generant" : undefined}
      className="flex-1 sm:flex-none"
    >
      {!generantPeticio && (teInforme ? <RotateCcw size={14} aria-hidden /> : <Sparkles size={14} aria-hidden />)}
      {enCurs ? "Generant…" : teInforme ? "Regenera l'informe" : "Genera l'informe"}
    </ActionButton>
  ) : null;

  return (
    <header className="space-y-12">
      <Link
        href={`${basePath}/preparacio`}
        className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
      >
        <ArrowLeft size={14} aria-hidden /> Tots els projectes de preparació
      </Link>

      <div className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-start gap-12">
          <div className="flex-1 min-w-0 space-y-8">
            {esComissio(p) && (
              <p className="inline-flex flex-wrap items-center gap-6 text-[12px]">
                <span className="inline-flex items-center gap-4 px-8 py-[2px] rounded-pill border border-violet-200 bg-violet-50 font-semibold text-violet-800">
                  <Users size={11} aria-hidden /> Comissió informativa
                </span>
                {p.organNom && <span className="text-text-secondary break-words">{p.organNom}</span>}
              </p>
            )}
            <TitolEditable valor={p.titol} potEditar={potEditar} onDesa={(titol) => desa({ titol })} />
            <div className="flex flex-wrap items-center gap-x-12 gap-y-8">
              {potEditar ? (
                <label className="inline-flex items-center gap-6">
                  <CalendarDays size={14} className="text-text-tertiary" aria-hidden />
                  <span className="sr-only">{esComissio(p) ? "Data de la sessió" : "Data del ple"}</span>
                  <input
                    type="date"
                    defaultValue={valorDataInput(p.dataPle)}
                    key={valorDataInput(p.dataPle)}
                    onChange={(e) => {
                      // Només dates completes (mentre s'escriu l'any arriben valors parcials)
                      const v = e.target.value;
                      if (!v) desa({ dataPle: null });
                      else if (/^(19|20)\d{2}-\d{2}-\d{2}$/.test(v) && v !== valorDataInput(p.dataPle)) desa({ dataPle: v });
                    }}
                    className={`${controlCls} h-[32px] w-auto text-[12px]`}
                  />
                </label>
              ) : (
                <span className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
                  <CalendarDays size={14} className="text-text-tertiary" aria-hidden />
                  {p.dataPle ? new Date(p.dataPle).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" }) : "Sense data"}
                </span>
              )}
              {dies != null && (
                <span className={`text-[12px] ${dies >= 0 && dies <= 7 ? "font-semibold text-amber-800" : "text-text-tertiary"}`}>{textDiesPle(dies)}</span>
              )}
              {potEditar ? (
                <label className="inline-flex items-center gap-6">
                  <span className="text-[12px] text-text-secondary">Estat</span>
                  <select
                    value={p.estat}
                    onChange={(e) => desa({ estat: e.target.value as EstatPreparacio }, "Estat actualitzat")}
                    className={`${controlCls} h-[32px] w-auto text-[12px] pr-28`}
                  >
                    {ESTATS_PREPARACIO.map((e) => (
                      <option key={e} value={e}>
                        {ESTAT_PREPARACIO_LABEL[e]}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="text-[12px] text-text-secondary">Estat: {ESTAT_PREPARACIO_LABEL[p.estat]}</span>
              )}
              <span className="text-[11px] text-text-tertiary">Actualitzat {tempsRelatiu(p.updatedAt)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-8 lg:shrink-0">
            {botoGenera}
            <BotoPdf p={p} versioId={versioId} />
            <BotoConclusions p={p} dies={dies} />
            <ActionButton variant="secondary" onClick={onObreXat} className="hidden lg:inline-flex" title="Obre el xat en un panell lateral">
              <MessageSquareText size={14} aria-hidden /> Xat
            </ActionButton>
            <Popover
              align="right"
              width={250}
              trigger={(open, toggle) => (
                <IconButton label="Més accions" size={34} onClick={toggle} aria-expanded={open} aria-haspopup="menu" className="border border-border bg-surface">
                  <MoreHorizontal size={16} />
                </IconButton>
              )}
            >
              {(close) => (
                <div role="menu">
                  <a
                    role="menuitem"
                    href={`${apiBase}/preparacions/${encodeURIComponent(p.id)}/dossier`}
                    download={`dossier-${p.id}.json`}
                    onClick={close}
                    className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] text-text-primary hover:bg-background"
                  >
                    <FileJson size={14} className="text-text-tertiary" aria-hidden /> Descarrega el dossier (JSON)
                  </a>
                  {potEditar && (
                    <MenuItem
                      role="menuitem"
                      tone="danger"
                      onClick={() => {
                        close();
                        setConfirmaEsborra(true);
                      }}
                    >
                      <Trash2 size={14} aria-hidden /> Elimina el projecte
                    </MenuItem>
                  )}
                </div>
              )}
            </Popover>
          </div>
        </div>

        {!p.model && potEditar && (
          <p className="flex gap-6 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-10 py-6">
            <AlertCircle size={13} className="shrink-0 mt-2" aria-hidden />
            Per generar l&apos;informe a Clio cal que un administrador configuri el model a Configuració → Model d&apos;IA → Preparació del ple. També el pot enviar
            una IA externa per MCP.
          </p>
        )}

        {p.versions.length > 0 && <SelectorVersio p={p} versioId={versioId} onVersio={onVersio} />}
      </div>

      <Confirmacio
        open={confirmaEsborra}
        onClose={() => setConfirmaEsborra(false)}
        titol="Eliminar el projecte?"
        text={
          <>
            S&apos;eliminaran «{p.titol}», els seus documents, totes les versions de l&apos;informe i la conversa amb la IA. <strong>No es pot desfer.</strong>{" "}
            Els decrets i acords no s&apos;esborren de Clio.
          </>
        }
        accio="Elimina el projecte"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(p.id, {
            onSuccess: () => {
              toast.success("Projecte eliminat");
              router.push(`${basePath}/preparacio`);
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </header>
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
      <label className="sr-only" htmlFor="preparacio-titol">
        Títol del projecte
      </label>
      <input
        id="preparacio-titol"
        value={text}
        maxLength={200}
        onChange={(e) => setText(e.target.value)}
        onBlur={confirma}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(valor);
            (e.target as HTMLInputElement).blur();
          }
        }}
        title="Fes clic per canviar el títol"
        className="w-full -mx-6 px-6 py-2 rounded-small bg-transparent text-[20px] font-bold text-text-primary leading-tight border border-transparent hover:border-border focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
      />
    </h2>
  );
}

function SelectorVersio({ p, versioId, onVersio }: { p: PreparacioDetall; versioId: string | null; onVersio: (id: string | null) => void }) {
  const actual = p.informe ? p.versions.find((v) => v.id === p.informe!.id) : p.versions[0];
  const esDarrera = !versioId || versioId === p.versions[0]?.id;
  return (
    <div className="flex flex-wrap items-center gap-8 pt-10 border-t border-border">
      <History size={14} className="text-text-tertiary" aria-hidden />
      <label className="inline-flex items-center gap-6 min-w-0">
        <span className="text-[12px] text-text-secondary whitespace-nowrap">Versió de l&apos;informe</span>
        <select
          value={actual?.id ?? ""}
          onChange={(e) => onVersio(e.target.value === p.versions[0]?.id ? null : e.target.value)}
          className={`${controlCls} h-[32px] w-auto max-w-[260px] text-[12px] pr-28`}
        >
          {p.versions.map((v, i) => (
            <option key={v.id} value={v.id}>
              {dataHora(v.createdAt)} · {v.origen === "MCP" ? "MCP" : "Clio"}
              {i === 0 ? " (darrera)" : ""}
            </option>
          ))}
        </select>
      </label>
      {actual && (
        <span
          className={`inline-flex items-center gap-4 text-[11px] font-semibold px-8 py-[2px] rounded-pill border ${
            actual.origen === "MCP" ? "bg-violet-50 text-violet-700 border-violet-200" : "bg-sky-50 text-sky-700 border-sky-200"
          }`}
        >
          {actual.origen === "MCP" ? <PlugZap size={11} aria-hidden /> : <Bot size={11} aria-hidden />}
          {actual.origen === "MCP" ? "IA externa" : "Clio"}
        </span>
      )}
      {actual?.model && <span className="text-[11px] text-text-tertiary truncate max-w-[200px]">{actual.model.split("/").pop()}</span>}
      {!esDarrera ? (
        <button type="button" onClick={() => onVersio(null)} className="text-[12px] font-semibold text-brand hover:underline min-h-[28px]">
          Torna a la darrera
        </button>
      ) : (
        p.versions.length > 1 && (
          <span className="inline-flex items-center gap-3 text-[11px] text-emerald-700">
            <Check size={11} aria-hidden /> La més recent
          </span>
        )
      )}
    </div>
  );
}

/**
 * Enllaç a la pàgina de conclusions del ple. Discret abans del ple; destacat
 * (to de marca + punt) quan el ple ja s'ha celebrat o fa el dia.
 */
function BotoConclusions({ p, dies }: { p: PreparacioDetall; dies: number | null }) {
  const { basePath } = useMunicipi();
  const celebrat = dies != null && dies <= 0;
  return (
    <Link
      href={`${basePath}/preparacio/${encodeURIComponent(p.id)}/conclusions`}
      title={
        celebrat
          ? `${esComissio(p) ? "La comissió ja s'ha celebrat" : "El ple ja s'ha celebrat"}: compara-la amb la preparació`
          : `Conclusions ${esComissio(p) ? "de la comissió" : "del ple"} (un cop celebrat${esComissio(p) ? "a" : ""})`
      }
      className={`relative inline-flex items-center justify-center gap-6 h-[34px] px-14 rounded-small text-[13px] font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        celebrat
          ? "bg-brand-light text-brand border border-brand/30 hover:border-brand/50 hover:bg-[#dce8f5]"
          : "bg-surface text-text-primary border border-border shadow-sm hover:border-slate-300 hover:bg-slate-50"
      }`}
    >
      <ClipboardCheck size={14} aria-hidden className={celebrat ? "text-brand" : "text-text-tertiary"} />
      Conclusions
      {celebrat && (
        <>
          <span className="absolute -top-[3px] -right-[3px] w-[9px] h-[9px] rounded-full bg-brand ring-2 ring-surface" aria-hidden />
          <span className="sr-only"> ({nomSessio(p)} ja s&apos;ha celebrat{esComissio(p) ? "a" : ""})</span>
        </>
      )}
    </Link>
  );
}

/** Descarrega el dossier PDF de la versió que es mostra (es genera al servidor). */
function BotoPdf({ p, versioId }: { p: PreparacioDetall; versioId: string | null }) {
  const { apiBase } = useMunicipi();
  const toast = useToast();
  const [generant, setGenerant] = useState(false);
  const teInforme = p.versions.length > 0;

  async function descarrega() {
    setGenerant(true);
    try {
      const qs = versioId ? `?informeId=${encodeURIComponent(versioId)}` : "";
      const res = await fetch(`${apiBase}/preparacions/${encodeURIComponent(p.id)}/pdf${qs}`);
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      const blob = await res.blob();
      const nom = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("content-disposition") ?? "")?.[1];
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = nom ? decodeURIComponent(nom) : "preparacio-ple.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No s'ha pogut generar el PDF");
    } finally {
      setGenerant(false);
    }
  }

  // Un botó desactivat no rep el hover: el títol va a l'embolcall perquè el motiu es vegi
  const motiu = teInforme ? undefined : "Genera primer l'informe per poder-lo descarregar en PDF";
  return (
    <span title={motiu} className="inline-flex">
      <ActionButton
        variant="secondary"
        onClick={descarrega}
        loading={generant}
        disabled={!teInforme}
        aria-label={generant ? "Generant el PDF" : "Descarrega el dossier en PDF"}
        title={teInforme ? "Dossier complet per imprimir o compartir amb l'equip" : undefined}
      >
        {!generant && <FileDown size={14} aria-hidden />}
        <span className="hidden sm:inline">{generant ? "Generant el PDF…" : "Descarrega PDF"}</span>
        <span className="sm:hidden">PDF</span>
      </ActionButton>
    </span>
  );
}
