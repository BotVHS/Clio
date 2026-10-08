"use client";

/**
 * Capçalera del punt (recepta del detall de Decrets): xips, títol i resum
 * editables, metadades, anell de completesa i flux d'estat al peu.
 */

import { useEffect, useRef, useState } from "react";
import { Calendar, CheckCircle2, Clock, ListChecks, Pencil, Sparkles, User, XCircle, Lock, AlertTriangle } from "lucide-react";
import { CompletesaAnell, EixDot, EstatPuntChip, OrigenBadge, PrioritatChip, esVencuda, fa, formatData } from "../ui";
import { Stepper, TransicionsBar } from "./EstatStepper";
import { usePuntCtx } from "./PuntContext";

const HERO_CHIP = "inline-flex items-center gap-5 text-[11px] font-semibold px-10 py-[4px] rounded-pill bg-white/15 backdrop-blur-sm text-white border border-white/20";

export function MetaRow({ icon: Icon, label, children, alerta = false }: { icon: React.ElementType; label: string; children: React.ReactNode; alerta?: boolean }) {
  return (
    <div className="flex items-start gap-8 min-w-0">
      <Icon size={12} className={`${alerta ? "text-red-300" : "text-white/50"} mt-[3px] flex-shrink-0`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-wider font-semibold text-white/40 mb-1">{label}</p>
        <p className={`text-[12px] leading-snug truncate ${alerta ? "text-red-200 font-semibold" : "text-white/90"}`}>{children}</p>
      </div>
    </div>
  );
}

export function PuntHero({ editarTitolSignal }: { editarTitolSignal: number }) {
  const { punt, potEditar, desarPunt, anarA } = usePuntCtx();
  const editable = potEditar && !punt.bloquejat;
  const [editTitol, setEditTitol] = useState(false);
  const [editResum, setEditResum] = useState(false);
  const [titol, setTitol] = useState(punt.titol);
  const [resum, setResum] = useState(punt.resum ?? "");
  const darrerSenyal = useRef(editarTitolSignal);

  useEffect(() => { if (!editTitol) setTitol(punt.titol); }, [punt.titol, editTitol]);
  useEffect(() => { if (!editResum) setResum(punt.resum ?? ""); }, [punt.resum, editResum]);
  useEffect(() => {
    if (editarTitolSignal === darrerSenyal.current) return;
    darrerSenyal.current = editarTitolSignal;
    if (editable) setEditTitol(true);
  }, [editarTitolSignal, editable]);

  const desaTitol = async () => {
    const t = titol.trim();
    setEditTitol(false);
    if (t.length < 2 || t === punt.titol) { setTitol(punt.titol); return; }
    await desarPunt({ titol: t }, { optimista: { titol: t } });
  };
  const desaResum = async () => {
    const r = resum.trim();
    setEditResum(false);
    if (r === (punt.resum ?? "")) return;
    await desarPunt({ resum: r || null }, { optimista: { resum: r || null } });
  };

  const vencuda = esVencuda(punt.dataLimit) && punt.estat !== "APROVAT" && punt.estat !== "DESCARTAT";

  return (
    <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 shadow-card-md">
      <div className="absolute -top-16 -right-16 w-[180px] h-[180px] rounded-full bg-white/5 pointer-events-none" />
      <div className="absolute -bottom-12 -left-12 w-[120px] h-[120px] rounded-full bg-white/5 pointer-events-none" />

      <div className="relative px-20 sm:px-28 pt-24 pb-20 space-y-14">
        <div className="flex items-start gap-16">
          <div className="flex-1 min-w-0 space-y-12">
            <div className="flex items-center gap-8 flex-wrap">
              {punt.eix && (
                <span className={HERO_CHIP}>
                  <EixDot color={punt.eix.color} />
                  {punt.eix.nom}
                </span>
              )}
              <EstatPuntChip estat={punt.estat} />
              <PrioritatChip prioritat={punt.prioritat} />
              {punt.codi && (
                <span className="text-[11px] text-white/80 font-mono bg-white/10 backdrop-blur-sm px-8 py-[3px] rounded border border-white/15">{punt.codi}</span>
              )}
              {punt.origen !== "MANUAL" && <OrigenBadge origen={punt.origen} />}
              {punt.comptadors.pendentsRevisio > 0 && (
                <span className="flex items-center gap-4 text-[10px] text-white/90 bg-violet-500/30 backdrop-blur-sm border border-violet-200/30 px-8 py-[3px] rounded-pill" title="Elements creats per l'assistent IA o MCP pendents de revisió">
                  <Sparkles size={10} aria-hidden />
                  {punt.comptadors.pendentsRevisio} per revisar
                </span>
              )}
              {punt.bloquejat && (
                <span className="flex items-center gap-4 text-[10px] text-white/80 bg-white/10 border border-white/15 px-8 py-[3px] rounded-pill" title="Els compromisos estan bloquejats fins que es reobri">
                  <Lock size={10} aria-hidden /> Bloquejat
                </span>
              )}
            </div>

            {editTitol ? (
              <input
                autoFocus
                aria-label="Títol del punt"
                value={titol}
                maxLength={200}
                onChange={(e) => setTitol(e.target.value)}
                onBlur={desaTitol}
                onKeyDown={(e) => {
                  if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                  if (e.key === "Escape") { setTitol(punt.titol); setEditTitol(false); }
                }}
                className="w-full text-[22px] font-bold text-white leading-tight bg-white/10 border border-white/30 rounded-small px-10 py-4 outline-none focus:ring-2 focus:ring-white/30"
              />
            ) : editable ? (
              <button type="button" onClick={() => setEditTitol(true)} className="group text-left flex items-start gap-8 rounded-small -mx-4 px-4 hover:bg-white/5" title="Editar el títol (E)">
                <h2 className="text-[22px] font-bold text-white leading-tight">{punt.titol}</h2>
                <Pencil size={13} className="text-white/40 group-hover:text-white/80 mt-[8px] flex-shrink-0" aria-hidden />
              </button>
            ) : (
              <h2 className="text-[22px] font-bold text-white leading-tight">{punt.titol}</h2>
            )}

            {editResum ? (
              <textarea
                autoFocus
                aria-label="Resum del punt"
                value={resum}
                maxLength={500}
                rows={3}
                onChange={(e) => setResum(e.target.value)}
                onBlur={desaResum}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); (e.target as HTMLTextAreaElement).blur(); }
                  if (e.key === "Escape") { setResum(punt.resum ?? ""); setEditResum(false); }
                }}
                className="w-full text-[13px] text-white/90 leading-relaxed bg-white/10 border border-white/30 rounded-small px-10 py-6 outline-none focus:ring-2 focus:ring-white/30 resize-none"
              />
            ) : editable ? (
              <button type="button" onClick={() => setEditResum(true)} className="group text-left w-full rounded-small -mx-4 px-4 py-2 hover:bg-white/5" title="Editar el resum">
                {punt.resum
                  ? <p className="text-[13px] text-white/80 leading-relaxed">{punt.resum}</p>
                  : <p className="text-[13px] text-white/40 italic flex items-center gap-6"><Pencil size={11} aria-hidden />Afegeix un resum d&apos;una o dues frases</p>}
              </button>
            ) : (
              punt.resum && <p className="text-[13px] text-white/80 leading-relaxed">{punt.resum}</p>
            )}
          </div>

          <button type="button" onClick={() => anarA("fitxa")} className="hidden sm:flex flex-col items-center gap-4 flex-shrink-0 rounded-card p-4 hover:bg-white/5" title="Completesa del punt">
            <CompletesaAnell value={punt.completesa} size={64} onDark />
            <span className="text-[10px] uppercase tracking-wider font-semibold text-white/50">Completesa</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-20 gap-y-10">
          <MetaRow icon={User} label="Responsable">{punt.responsable?.name ?? "Sense assignar"}</MetaRow>
          <MetaRow icon={Calendar} label="Data límit" alerta={vencuda}>
            {punt.dataLimit ? `${formatData(punt.dataLimit)}${vencuda ? " · vençuda" : ""}` : "—"}
          </MetaRow>
          <MetaRow icon={ListChecks} label="Mesures acceptades">{punt.comptadors.mesuresAcceptades}/{punt.comptadors.mesures}</MetaRow>
          <MetaRow icon={Clock} label="Actualitzat">{fa(punt.updatedAt)}</MetaRow>
        </div>
      </div>

      {/* Peu: flux d'estat */}
      <div className="relative border-t border-white/10 bg-black/15 px-20 sm:px-28 py-12">
        {punt.estat === "DESCARTAT" ? (
          <div className="flex items-center gap-10 flex-wrap">
            <div className="flex items-center gap-8 flex-1 min-w-0 bg-red-500/20 border border-red-300/30 rounded-small px-12 py-8">
              <XCircle size={14} className="text-red-200 flex-shrink-0" aria-hidden />
              <p className="text-[12px] text-red-50"><strong>Punt descartat.</strong> No formarà part del programa.</p>
            </div>
            <TransicionsBar punt={punt} />
          </div>
        ) : (
          <div className="flex flex-col xl:flex-row xl:items-center gap-12">
            <div className="flex-1 min-w-0"><Stepper estat={punt.estat} /></div>
            <TransicionsBar punt={punt} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Bàners d'estat sota el hero (aprovat / text desactualitzat). */
export function PuntBanners() {
  const { punt, anarA } = usePuntCtx();
  return (
    <>
      {punt.estat === "APROVAT" && (
        <div className="flex items-start gap-12 bg-green-50 border border-green-200 rounded-card p-14">
          <div className="w-[26px] h-[26px] rounded-full bg-green-100 flex items-center justify-center flex-shrink-0">
            <CheckCircle2 size={13} className="text-green-700" aria-hidden />
          </div>
          <p className="text-[12px] text-green-800 leading-relaxed pt-[4px]">
            <strong className="text-[13px]">Aprovat{punt.aprovatPer ? ` per ${punt.aprovatPer}` : " pel cap de llista"} el {formatData(punt.aprovatAt, { day: "numeric", month: "long", year: "numeric" })} · v{punt.versioDefinitiu}.</strong>{" "}
            Els compromisos queden bloquejats; reobre&apos;l per fer canvis.
          </p>
        </div>
      )}
      {punt.textDesactualitzat && (
        <div className="flex items-start gap-12 bg-amber-50 border border-amber-200 rounded-card p-14">
          <div className="w-[26px] h-[26px] rounded-full bg-amber-100 flex items-center justify-center flex-shrink-0">
            <AlertTriangle size={13} className="text-amber-600" aria-hidden />
          </div>
          <div className="flex-1">
            <p className="text-[13px] font-semibold text-amber-800 mb-2">El text definitiu no reflecteix els darrers canvis</p>
            <p className="text-[12px] text-amber-700">
              Hi ha mesures o objectius acceptats modificats després de la v{punt.versioDefinitiu}.{" "}
              <button type="button" onClick={() => anarA("text-definitiu")} className="font-semibold underline hover:no-underline">Revisa el text definitiu</button>
            </p>
          </div>
        </div>
      )}
    </>
  );
}
