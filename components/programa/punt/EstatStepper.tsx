"use client";

/**
 * Flux d'estat del punt (al peu del hero): stepper + botons de transició
 * amb les confirmacions que pertoquen (comentari obligatori, checklist
 * incompleta en enviar a revisió, resum del que es congela en aprovar).
 */

import { useState } from "react";
import {
  ArrowRight, Check, CheckCircle2, Circle, ClipboardCheck, Lock, RotateCcw, Send, Undo2, XCircle, AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useCanviarEstatPunt } from "@/lib/hooks-programa";
import { PUNT_ESTAT_LABEL, type PuntEstatT } from "@/lib/programa/constants";
import type { PuntDetall, TransicioDTO } from "@/lib/programa/types";
import { Modal, formatData } from "../ui";
import { INPUT, LABEL } from "../ElementForm";
import { missatgeError } from "./PuntContext";

const PASSOS: PuntEstatT[] = ["ESBORRANY", "EN_DESENVOLUPAMENT", "EN_REVISIO", "APROVAT"];

function iconaTransicio(t: TransicioDTO, de: PuntEstatT) {
  if (t.a === "APROVAT") return Check;
  if (t.a === "EN_REVISIO") return Send;
  if (t.a === "DESCARTAT") return XCircle;
  if (t.a === "ESBORRANY") return de === "DESCARTAT" ? RotateCcw : Undo2;
  if (t.a === "EN_DESENVOLUPAMENT" && de === "ESBORRANY") return ArrowRight;
  return Undo2;
}

function esEndavant(de: PuntEstatT, a: PuntEstatT) {
  return PASSOS.indexOf(a) > PASSOS.indexOf(de) && a !== "DESCARTAT";
}

export function Stepper({ estat }: { estat: PuntEstatT }) {
  const cur = PASSOS.indexOf(estat);
  return (
    <ol className="flex items-center gap-0 w-full min-w-0" aria-label="Flux d'estat del punt">
      {PASSOS.map((p, i) => {
        const done = i < cur;
        const current = i === cur;
        return (
          <li key={p} className="flex items-center flex-1 last:flex-none" aria-current={current ? "step" : undefined}>
            <div className="flex items-center gap-6 flex-shrink-0">
              <span
                className={`w-[22px] h-[22px] rounded-full flex items-center justify-center flex-shrink-0 text-[10px] font-bold border transition-colors ${
                  done ? "bg-white text-slate-800 border-white" : current ? "bg-white/20 text-white border-white ring-4 ring-white/10" : "bg-transparent text-white/50 border-white/25"
                }`}
              >
                {done ? <Check size={12} aria-hidden /> : i + 1}
              </span>
              <span className={`text-[11px] whitespace-nowrap ${current ? "font-bold text-white" : done ? "text-white/80" : "text-white/45"} ${current ? "" : "hidden md:inline"}`}>
                {PUNT_ESTAT_LABEL[p]}
                <span className="sr-only">{done ? " (completat)" : current ? " (actual)" : " (pendent)"}</span>
              </span>
            </div>
            {i < PASSOS.length - 1 && <span className={`flex-1 h-[2px] mx-8 rounded-full min-w-[12px] ${i < cur ? "bg-white/80" : "bg-white/15"}`} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

type Confirmacio = { t: TransicioDTO; mode: "comentari" | "revisio" | "aprovar" | "descartar" };

export function TransicionsBar({ punt }: { punt: PuntDetall }) {
  const canviar = useCanviarEstatPunt(punt.id, punt.programaId);
  const { success, error } = useToast();
  const [conf, setConf] = useState<Confirmacio | null>(null);
  const [comentari, setComentari] = useState("");
  const pendents = punt.checklist.filter((c) => !c.ok);

  const executa = async (t: TransicioDTO, com?: string) => {
    try {
      await canviar.mutateAsync({ estat: t.a, comentari: com?.trim() || null });
      success(t.a === "APROVAT" ? "Punt aprovat com a definitiu" : `Estat canviat: ${PUNT_ESTAT_LABEL[t.a]}`);
      setConf(null);
      setComentari("");
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut canviar l'estat"));
    }
  };

  const clic = (t: TransicioDTO) => {
    if (!t.permesa) return;
    setComentari("");
    if (t.requereixComentari) return setConf({ t, mode: "comentari" });
    if (t.a === "EN_REVISIO" && pendents.length) return setConf({ t, mode: "revisio" });
    if (t.a === "APROVAT") return setConf({ t, mode: "aprovar" });
    if (t.a === "DESCARTAT") return setConf({ t, mode: "descartar" });
    executa(t);
  };

  if (!punt.transicions.length) return null;

  const c = punt.comptadorsPerTipus;
  const mesuresAcc = c.MESURA?.ACCEPTAT ?? 0;
  const objectiusAcc = c.OBJECTIU?.ACCEPTAT ?? 0;
  const indicadorsAcc = c.INDICADOR?.ACCEPTAT ?? 0;
  const dadesAcc = c.DADA?.ACCEPTAT ?? 0;
  const pendentsCompromis = (c.MESURA?.PENDENT ?? 0) + (c.MESURA?.EN_CURS ?? 0);

  return (
    <>
      <div className="flex items-center gap-6 flex-wrap">
        {punt.transicions.map((t) => {
          const I = iconaTransicio(t, punt.estat);
          const endavant = esEndavant(punt.estat, t.a);
          const cls = !t.permesa
            ? "bg-white/5 border border-white/10 text-white/40 cursor-not-allowed"
            : t.a === "DESCARTAT"
              ? "text-red-200 hover:text-white hover:bg-red-500/30 border border-transparent"
              : endavant
                ? "bg-white text-slate-900 hover:bg-white/90 shadow-sm"
                : "bg-white/10 border border-white/20 text-white hover:bg-white/20";
          return (
            <span key={t.a} title={t.permesa ? undefined : t.motiu} className="inline-flex">
              <button
                type="button"
                onClick={() => clic(t)}
                disabled={!t.permesa || canviar.isPending}
                aria-disabled={!t.permesa}
                className={`inline-flex items-center gap-6 px-12 py-6 rounded-small text-[12px] font-semibold transition-all active:scale-[0.97] disabled:active:scale-100 ${cls}`}
              >
                {!t.permesa ? <Lock size={11} aria-hidden /> : <I size={12} aria-hidden />}
                {t.label}
              </button>
              {!t.permesa && t.motiu && <span className="sr-only">({t.motiu})</span>}
            </span>
          );
        })}
      </div>

      {/* Comentari obligatori (retorn de revisió / reobrir) */}
      <Modal
        open={conf?.mode === "comentari"}
        onClose={() => setConf(null)}
        title={conf?.t.label ?? ""}
        subtitle="Cal un comentari: quedarà al fil del punt com a retorn de revisió."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConf(null)}>Cancel·lar</Button>
            <Button size="sm" disabled={comentari.trim().length < 3} loading={canviar.isPending} onClick={() => conf && executa(conf.t, comentari)}>{conf?.t.label}</Button>
          </>
        }
      >
        <div>
          <label htmlFor="comentari-transicio" className={LABEL}>Comentari *</label>
          <textarea
            id="comentari-transicio"
            data-autofocus
            className={`${INPUT} min-h-[110px] resize-y`}
            value={comentari}
            onChange={(e) => setComentari(e.target.value)}
            placeholder={punt.estat === "APROVAT" ? "Per què cal reobrir el punt?" : "Què cal revisar o millorar abans d'aprovar-lo?"}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && conf && comentari.trim().length >= 3) executa(conf.t, comentari); }}
          />
        </div>
      </Modal>

      {/* Enviar a revisió amb checklist incompleta */}
      <Modal
        open={conf?.mode === "revisio"}
        onClose={() => setConf(null)}
        title="Enviar a revisió amb elements pendents?"
        subtitle="La checklist de completesa encara té punts oberts. Pots enviar-lo igualment."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConf(null)}>Continuar treballant</Button>
            <Button size="sm" loading={canviar.isPending} onClick={() => conf && executa(conf.t)}><Send size={12} aria-hidden />Enviar igualment</Button>
          </>
        }
      >
        <ul className="space-y-6">
          {pendents.map((p) => (
            <li key={p.key} className="flex items-start gap-8 text-[12px]">
              <Circle size={13} className="text-amber-500 mt-[2px] flex-shrink-0" aria-hidden />
              <div>
                <p className="font-semibold text-text-primary">{p.label}</p>
                <p className="text-text-secondary">{p.ajuda}</p>
              </div>
            </li>
          ))}
        </ul>
      </Modal>

      {/* Aprovar com a definitiu */}
      <Modal
        open={conf?.mode === "aprovar"}
        onClose={() => setConf(null)}
        title="Aprovar el punt com a definitiu"
        subtitle="Es crearà una fotografia dels compromisos i quedaran bloquejats fins que es reobri."
        width={560}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConf(null)}>Cancel·lar</Button>
            <Button size="sm" loading={canviar.isPending} onClick={() => conf && executa(conf.t)}><CheckCircle2 size={12} aria-hidden />Aprovar com a definitiu</Button>
          </>
        }
      >
        <div className="space-y-12">
          <p className="text-[13px] text-text-primary">Quedarà congelat:</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8">
            {[
              ["Mesures acceptades", mesuresAcc],
              ["Objectius", objectiusAcc],
              ["Indicadors", indicadorsAcc],
              ["Dades clau", dadesAcc],
            ].map(([l, n]) => (
              <div key={l as string} className="border border-border rounded-card p-10 text-center bg-background">
                <p className="text-[20px] font-bold text-text-primary tabular-nums">{n}</p>
                <p className="text-[10px] text-text-secondary uppercase tracking-wider font-semibold">{l}</p>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-8 text-[12px] text-text-secondary border border-border rounded-card px-12 py-10">
            <ClipboardCheck size={14} className="text-slate-500" aria-hidden />
            Text definitiu <strong className="text-text-primary">v{punt.versioDefinitiu}</strong>
            {punt.textDefinitiuAt && <span>· desat el {formatData(punt.textDefinitiuAt)}</span>}
            <span>→ es registrarà com a <strong className="text-text-primary">v{punt.versioDefinitiu + 1}</strong> (aprovada)</span>
          </div>
          {punt.textDesactualitzat && (
            <p className="flex items-start gap-8 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-card px-12 py-10">
              <AlertTriangle size={13} className="mt-[1px] flex-shrink-0" aria-hidden />
              Hi ha mesures o objectius modificats després del darrer text definitiu. Revisa&apos;l abans d&apos;aprovar.
            </p>
          )}
          {pendentsCompromis > 0 && (
            <p className="text-[12px] text-text-secondary">{pendentsCompromis} mesures proposades o en estudi no s&apos;inclouran al document definitiu.</p>
          )}
        </div>
      </Modal>

      {/* Descartar */}
      <Modal
        open={conf?.mode === "descartar"}
        onClose={() => setConf(null)}
        title="Descartar el punt"
        subtitle="El punt no formarà part del programa. Es podrà recuperar més endavant."
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setConf(null)}>Cancel·lar</Button>
            <Button variant="danger" size="sm" loading={canviar.isPending} onClick={() => conf && executa(conf.t, comentari)}><XCircle size={12} aria-hidden />Descartar</Button>
          </>
        }
      >
        <div>
          <label htmlFor="comentari-descart" className={LABEL}>Motiu (opcional)</label>
          <textarea id="comentari-descart" data-autofocus className={`${INPUT} min-h-[80px] resize-y`} value={comentari} onChange={(e) => setComentari(e.target.value)} placeholder="Per què el descartem?" />
        </div>
      </Modal>
    </>
  );
}
