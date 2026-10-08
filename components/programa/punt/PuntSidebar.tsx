"use client";

/**
 * Barra lateral del punt: detalls editables, completesa (checklist), assistent
 * IA, exportació i zona de perill.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Check, CheckCircle2, Circle, Download, ExternalLink, FileText, FileCheck, MessagesSquare, Settings2, Sparkles, Trash2, X, Plus, Gauge, AlertTriangle,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { useApiPrograma, useEliminarPunt, usePrograma, urlExportPunt, type DocumentPunt } from "@/lib/hooks-programa";
import { useRutesPrograma } from "@/components/programa/programa/shared";
import { AMBITS_MUNICIPALS, AMBIT_LABEL, ODS_LABEL, PRIORITATS, PRIORITAT_LABEL, type PrioritatT } from "@/lib/programa/constants";
import { OPERACIONS_PUNT, type OperacioPunt } from "@/lib/programa/ia-contracte";
import { CardLabel, ProgressBar, formatData, fa } from "../ui";
import { INPUT, LABEL } from "../ElementForm";
import { iconaPerNom } from "./shared";
import { missatgeError, usePuntCtx, type PuntTab } from "./PuntContext";

const SEL = `${INPUT} py-5 text-[12px]`;

function Detalls() {
  const { punt, potEditar, desarPunt, assignables, programaId } = usePuntCtx();
  const { data: programa } = usePrograma(programaId);
  const [obrirAmbits, setObrirAmbits] = useState(false);
  const [nouTransversal, setNouTransversal] = useState("");
  const gestio = potEditar; // camps de gestió: editables encara que estigui aprovat
  const contingut = potEditar && !punt.bloquejat;
  const transversalsSuggerits = (programa?.configuracio?.transversals ?? []).filter((t) => !punt.transversals.includes(t));

  const toggleAmbit = (k: string) => {
    const nous = punt.ambits.includes(k) ? punt.ambits.filter((a) => a !== k) : [...punt.ambits, k];
    desarPunt({ ambits: nous }, { optimista: { ambits: nous } });
  };
  const toggleOds = (n: number) => {
    const nous = punt.ods.includes(n) ? punt.ods.filter((x) => x !== n) : [...punt.ods, n].sort((a, b) => a - b);
    desarPunt({ ods: nous }, { optimista: { ods: nous } });
  };
  const afegeixTransversal = (t: string) => {
    const v = t.trim();
    setNouTransversal("");
    if (!v || punt.transversals.includes(v)) return;
    const nous = [...punt.transversals, v];
    desarPunt({ transversals: nous }, { optimista: { transversals: nous } });
  };
  const treuTransversal = (t: string) => {
    const nous = punt.transversals.filter((x) => x !== t);
    desarPunt({ transversals: nous }, { optimista: { transversals: nous } });
  };

  return (
    <Card className="space-y-12">
      <CardLabel icon={Settings2}>Detalls</CardLabel>
      <div className="grid grid-cols-2 gap-10">
        <div>
          <label htmlFor="d-prioritat" className={LABEL}>Prioritat</label>
          <select id="d-prioritat" className={SEL} disabled={!gestio} value={punt.prioritat}
            onChange={(e) => desarPunt({ prioritat: e.target.value }, { optimista: { prioritat: e.target.value as PrioritatT } })}>
            {PRIORITATS.map((p) => <option key={p} value={p}>{PRIORITAT_LABEL[p]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="d-limit" className={LABEL}>Data límit</label>
          <input id="d-limit" type="date" className={SEL} disabled={!gestio} value={punt.dataLimit?.slice(0, 10) ?? ""}
            onChange={(e) => desarPunt({ dataLimit: e.target.value || null }, { optimista: { dataLimit: e.target.value ? new Date(e.target.value).toISOString() : null } })} />
        </div>
      </div>
      <div>
        <label htmlFor="d-resp" className={LABEL}>Responsable</label>
        <select id="d-resp" className={SEL} disabled={!gestio} value={punt.responsable?.id ?? ""}
          onChange={(e) => {
            const id = e.target.value || null;
            const u = assignables.find((a) => a.id === id);
            desarPunt({ responsableId: id }, { optimista: { responsable: u ? { id: u.id, name: u.name } : null } });
          }}>
          <option value="">Sense assignar</option>
          {assignables.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          {punt.responsable && !assignables.some((a) => a.id === punt.responsable!.id) && <option value={punt.responsable.id}>{punt.responsable.name}</option>}
        </select>
      </div>
      <div>
        <label htmlFor="d-eix" className={LABEL}>Eix</label>
        <select id="d-eix" className={SEL} disabled={!gestio} value={punt.eixId ?? ""}
          onChange={(e) => {
            const id = e.target.value || null;
            const eix = programa?.eixos.find((x) => x.id === id);
            desarPunt({ eixId: id }, { optimista: { eixId: id, eix: eix ? { id: eix.id, nom: eix.nom, color: eix.color } : null } });
          }}>
          <option value="">Sense eix</option>
          {programa?.eixos.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
        </select>
      </div>

      <div>
        <div className="flex items-center justify-between mb-4">
          <span className={LABEL + " mb-0"}>Àmbits competencials</span>
          {contingut && (
            <button type="button" onClick={() => setObrirAmbits((v) => !v)} className="text-[11px] font-medium text-brand hover:underline" aria-expanded={obrirAmbits}>
              {obrirAmbits ? "Fet" : "Editar"}
            </button>
          )}
        </div>
        {!obrirAmbits && (
          <div className="flex flex-wrap gap-4">
            {punt.ambits.length === 0 && <span className="text-[11px] text-text-tertiary italic">Cap àmbit assignat</span>}
            {punt.ambits.map((a) => (
              <span key={a} className="text-[11px] px-8 py-[2px] rounded-pill border border-border bg-background text-text-secondary">{AMBIT_LABEL[a] ?? a}</span>
            ))}
          </div>
        )}
        {obrirAmbits && (
          <div className="max-h-[220px] overflow-y-auto border border-border rounded-small p-6 space-y-1" role="group" aria-label="Àmbits competencials">
            {AMBITS_MUNICIPALS.map((a) => (
              <label key={a.key} className="flex items-center gap-8 text-[12px] px-4 py-3 rounded hover:bg-background cursor-pointer">
                <input type="checkbox" className="accent-[#0f4c81]" checked={punt.ambits.includes(a.key)} onChange={() => toggleAmbit(a.key)} />
                {a.label}
              </label>
            ))}
          </div>
        )}
      </div>

      <div>
        <span className={LABEL}>Transversals</span>
        <div className="flex flex-wrap gap-4">
          {punt.transversals.map((t) => (
            <span key={t} className="inline-flex items-center gap-4 text-[11px] px-8 py-[2px] rounded-pill border border-border bg-background text-text-secondary">
              {t}
              {contingut && <button type="button" onClick={() => treuTransversal(t)} aria-label={`Treure ${t}`} className="text-text-tertiary hover:text-red-500"><X size={10} /></button>}
            </span>
          ))}
          {!punt.transversals.length && !contingut && <span className="text-[11px] text-text-tertiary italic">—</span>}
        </div>
        {contingut && (
          <>
            <input className={`${SEL} mt-6`} value={nouTransversal} placeholder="Afegeix i prem Enter (p.ex. Gènere)" aria-label="Nou transversal"
              onChange={(e) => setNouTransversal(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); afegeixTransversal(nouTransversal); } }} />
            {transversalsSuggerits.length > 0 && (
              <div className="flex flex-wrap gap-4 mt-6">
                {transversalsSuggerits.map((t) => (
                  <button key={t} type="button" onClick={() => afegeixTransversal(t)} className="inline-flex items-center gap-3 text-[10px] px-6 py-[2px] rounded-pill border border-dashed border-border text-text-tertiary hover:text-brand hover:border-brand">
                    <Plus size={9} aria-hidden />{t}
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      <div>
        <span className={LABEL}>ODS</span>
        <div className="grid grid-cols-9 gap-3" role="group" aria-label="Objectius de Desenvolupament Sostenible">
          {Array.from({ length: 17 }, (_, i) => i + 1).map((n) => {
            const on = punt.ods.includes(n);
            return (
              <button
                key={n}
                type="button"
                disabled={!contingut}
                aria-pressed={on}
                aria-label={`ODS ${n}: ${ODS_LABEL[n]}`}
                title={`ODS ${n} · ${ODS_LABEL[n]}`}
                onClick={() => toggleOds(n)}
                className={`h-[24px] rounded text-[10px] font-bold tabular-nums transition-colors disabled:cursor-default ${on ? "bg-brand text-white" : "bg-background border border-border text-text-tertiary hover:border-brand hover:text-brand disabled:hover:border-border disabled:hover:text-text-tertiary"}`}
              >
                {n}
              </button>
            );
          })}
        </div>
        {punt.ods.length > 0 && <p className="text-[10px] text-text-tertiary mt-4 leading-snug">{punt.ods.map((n) => ODS_LABEL[n]).join(" · ")}</p>}
      </div>

      <div className="pt-8 border-t border-border text-[11px] text-text-tertiary space-y-2">
        <p>Creat el {formatData(punt.createdAt)}</p>
        <p>Actualitzat {fa(punt.updatedAt)}</p>
      </div>
    </Card>
  );
}

function Completesa() {
  const { punt, anarA } = usePuntCtx();
  const [obert, setObert] = useState<string | null>(null);
  const fets = punt.checklist.filter((c) => c.ok).length;
  return (
    <Card className="space-y-10">
      <div className="flex items-center justify-between">
        <CardLabel icon={Gauge}>Completesa</CardLabel>
        <span className="text-[13px] font-bold text-text-primary tabular-nums -mt-8">{punt.completesa}%</span>
      </div>
      <ProgressBar value={punt.completesa} color={punt.completesa >= 80 ? "bg-green-500" : punt.completesa >= 50 ? "bg-amber-500" : "bg-slate-500"} />
      <p className="text-[11px] text-text-tertiary">{fets} de {punt.checklist.length} requisits</p>
      <ul className="space-y-1">
        {punt.checklist.map((c) => (
          <li key={c.key}>
            <button
              type="button"
              title={c.ajuda}
              onClick={() => { anarA(c.pestanya as PuntTab); setObert(obert === c.key ? null : c.key); }}
              className="w-full flex items-start gap-8 text-left px-6 py-4 rounded-small hover:bg-background group"
              aria-expanded={obert === c.key}
            >
              {c.ok
                ? <CheckCircle2 size={14} className="text-green-600 mt-[1px] flex-shrink-0" aria-label="Fet" />
                : <Circle size={14} className="text-text-tertiary mt-[1px] flex-shrink-0" aria-label="Pendent" />}
              <span className={`text-[12px] flex-1 ${c.ok ? "text-text-secondary" : "text-text-primary font-medium"}`}>{c.label}</span>
              <span className="text-[10px] text-text-tertiary tabular-nums opacity-0 group-hover:opacity-100">{c.pes}%</span>
            </button>
            {obert === c.key && <p className="text-[11px] text-text-secondary bg-background border border-border rounded-small px-8 py-6 ml-22 mb-4">{c.ajuda}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const OPS_SIDEBAR: OperacioPunt[] = ["detectar_buits", "diagnosi", "objectius", "suggerir_mesures", "agrupar_idees", "argumentari", "missatges", "posicions_rivals", "cercar_material", "redactar_definitiu"];

function AssistentIA() {
  const { potIA, obrirIA } = usePuntCtx();
  if (!potIA) return null;
  return (
    <Card className="space-y-8">
      <CardLabel icon={Sparkles}>Assistent IA</CardLabel>
      <p className="text-[11px] text-text-tertiary -mt-4">La IA proposa; l&apos;equip decideix. Res es desa sense la teva confirmació.</p>
      <div className="space-y-4">
        {OPS_SIDEBAR.map((k) => {
          const op = OPERACIONS_PUNT[k];
          const I = iconaPerNom(op.icona);
          return (
            <button
              key={k}
              type="button"
              onClick={() => obrirIA({ operacio: k, titol: op.label, descripcio: op.descripcio })}
              title={op.descripcio}
              className="w-full flex items-center gap-8 px-10 py-7 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-background hover:border-text-tertiary transition-colors text-left shadow-card"
            >
              <I size={13} className="text-violet-600 flex-shrink-0" aria-hidden />
              <span className="truncate">{op.label}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

const DOCS: { key: DocumentPunt; label: string; icon: React.ElementType; desc: string }[] = [
  { key: "informe_treball", label: "Informe de treball", icon: FileText, desc: "Tot el treball intern del punt" },
  { key: "document_definitiu", label: "Document definitiu", icon: FileCheck, desc: "Text i compromisos acceptats" },
  { key: "fitxa_debat", label: "Fitxa de debat", icon: MessagesSquare, desc: "Missatges, Q&A i dades per al debat" },
];

function Exportar() {
  const { punt, programaId } = usePuntCtx();
  const rutes = useRutesPrograma();
  const api = useApiPrograma();
  if (!punt.capacitats.exportar) return null;
  const doc = (d: DocumentPunt) => rutes.documentPunt(programaId, punt.id, `document=${d}`);
  return (
    <Card className="space-y-8">
      <CardLabel icon={Download}>Exportar</CardLabel>
      <ul className="space-y-6">
        {DOCS.map((d) => {
          const I = d.icon;
          const esborrany = d.key === "document_definitiu" && punt.estat !== "APROVAT";
          return (
            <li key={d.key} className="border border-border rounded-small p-8">
              <Link href={doc(d.key)} target="_blank" className="flex items-start gap-8 group">
                <I size={14} className="text-slate-500 mt-[1px] flex-shrink-0" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-semibold text-text-primary group-hover:text-brand flex items-center gap-4">
                    {d.label}
                    <ExternalLink size={10} className="text-text-tertiary" aria-hidden />
                    {esborrany && <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200 rounded px-4 py-[1px]">Esborrany</span>}
                  </p>
                  <p className="text-[11px] text-text-tertiary">{esborrany ? "El punt no està aprovat: sortirà marcat com a esborrany" : d.desc}</p>
                </div>
              </Link>
              <div className="flex gap-4 mt-6 pl-22">
                <a href={urlExportPunt(api, punt.id, d.key, "docx")} download className="text-[10px] font-semibold text-text-secondary hover:text-brand border border-border rounded px-6 py-[2px]">DOCX</a>
                <a href={urlExportPunt(api, punt.id, d.key, "md")} download className="text-[10px] font-semibold text-text-secondary hover:text-brand border border-border rounded px-6 py-[2px]">Markdown</a>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ZonaPerill() {
  const { punt, programaId } = usePuntCtx();
  const router = useRouter();
  const rutes = useRutesPrograma();
  const eliminar = useEliminarPunt(punt.id, programaId);
  const { success, error } = useToast();
  const [confirm, setConfirm] = useState(false);
  if (!punt.capacitats.eliminar) return null;
  const fes = async () => {
    try {
      await eliminar.mutateAsync();
      success("Punt eliminat");
      router.push(rutes.programa(programaId, "punts"));
    } catch (e) {
      error(missatgeError(e, "No s'ha pogut eliminar el punt"));
    }
  };
  return (
    <Card className="space-y-8 border-red-200">
      <CardLabel icon={AlertTriangle}>Zona de perill</CardLabel>
      <p className="text-[11px] text-text-secondary">Eliminar el punt n&apos;esborra tots els elements, comentaris i versions. No es pot desfer.</p>
      {!confirm ? (
        <button type="button" onClick={() => setConfirm(true)} className="flex items-center gap-6 px-12 py-7 rounded-card border border-red-200 text-red-500 text-[12px] font-medium hover:bg-red-50 transition-colors">
          <Trash2 size={12} aria-hidden /> Eliminar el punt
        </button>
      ) : (
        <div className="flex items-center gap-8 flex-wrap">
          <p className="text-[12px] text-text-secondary">Segur?</p>
          <button type="button" onClick={fes} disabled={eliminar.isPending} className="flex items-center gap-4 px-10 py-6 rounded-card bg-red-500 text-white text-[12px] font-medium hover:bg-red-600 disabled:opacity-50">
            <Check size={12} aria-hidden /> Sí, eliminar
          </button>
          <button type="button" onClick={() => setConfirm(false)} className="px-10 py-6 text-[12px] text-text-secondary hover:text-text-primary">Cancel·lar</button>
        </div>
      )}
    </Card>
  );
}

export function PuntSidebar() {
  return (
    <div className="space-y-12">
      <Detalls />
      <Completesa />
      <AssistentIA />
      <Exportar />
      <ZonaPerill />
    </div>
  );
}
