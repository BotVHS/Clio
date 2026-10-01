"use client";

/**
 * Historial d'un regidor: presa de possessió i baixa, relleus (a qui va
 * substituir i qui el va rellevar) i trams de grup. Els editors poden corregir
 * l'historial sencer (PUT adscripcions) i obrir la resta d'accions.
 */

import { useState } from "react";
import { ArrowLeftRight, Check, History, LogOut, Pencil, Plus, Trash2, Wand2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, IconButton, Modal, controlCls, labelCls } from "@/components/municipi/tauler/ui";
import { GRUP_NO_ADSCRIT, REGIDOR_ROL_LABEL, type AdscripcioInput, type Regidor } from "@/lib/municipi-grups";
import { useGrupsMutacions, type GrupsIndex } from "../useGrups";
import { AvatarRegidor } from "../regidors-ui";
import {
  ambArticle, avuiDia, clauTram, diaAnterior, diaDe, diaSeguent, elDia, esDiaValid, formatDia, infoClau, tramsDe, type ClauGrup,
} from "./model";
import { AvisError, GrupSelect, msgError } from "./ui";

export interface HistorialAccions {
  onCanviGrup: (r: Regidor) => void;
  onRelleu: (r: Regidor) => void;
  onReatribuir: (r: Regidor) => void;
  onObre: (r: Regidor) => void;
}

export function HistorialDialog({
  open,
  onClose,
  regidor,
  index,
  potEditar,
  accions,
}: {
  open: boolean;
  onClose: () => void;
  regidor: Regidor | null;
  index: GrupsIndex;
  potEditar: boolean;
  accions: HistorialAccions;
}) {
  const [editant, setEditant] = useState(false);
  const [perId, setPerId] = useState<string | null>(null);
  // En canviar de persona (enllaços de relleu), surt del mode edició
  if (regidor && regidor.id !== perId) {
    setPerId(regidor.id);
    setEditant(false);
  }
  if (!regidor) return null;

  const r = regidor;
  const substituit = r.substitueixId ? index.regidorPerId.get(r.substitueixId) : undefined;
  const successor = index.regidors.find((x) => x.substitueixId === r.id);
  const alta = diaDe(r.dataAlta);
  const baixa = diaDe(r.dataBaixa);
  const enCarrecAvui = !baixa || baixa > avuiDia();
  const trams = tramsDe(r);
  const grupActual = infoClau(r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId ?? "", index.grupPerId);

  return (
    <Modal open={open} onClose={onClose} title={`Historial de ${r.nom}`} subtitle="Pas pel consistori i grups als quals ha pertangut. Les estadístiques de cada ple fan servir el grup d'aquell dia." width={600}>
      <div className="space-y-18">
        <header className="flex items-start gap-12">
          <AvatarRegidor regidor={r} grup={grupActual.grup} size={44} />
          <div className="min-w-0 flex-1 space-y-3">
            <p className="text-[15px] font-semibold text-text-primary break-words">{r.nom}</p>
            <p className="text-[12px] text-text-secondary">
              {r.carrec || REGIDOR_ROL_LABEL[r.rol]}
              {" · "}
              {alta ? `Regidor/a des ${ambArticle("de", alta, false)}` : "Des de l'inici del mandat"}
              {baixa ? ` fins ${ambArticle("a", diaAnterior(baixa), false)}` : ""}
            </p>
            {baixa && (
              <p className="inline-flex items-center gap-6 text-[11px] font-semibold px-8 py-[2px] rounded-pill bg-slate-100 text-slate-700 border border-slate-200">
                <LogOut size={11} aria-hidden /> Va deixar l&apos;acta {elDia(baixa)}
                {r.motiuBaixa ? ` · ${r.motiuBaixa}` : ""}
              </p>
            )}
          </div>
        </header>

        {(substituit || successor) && (
          <ul className="space-y-6" aria-label="Relleus">
            {substituit && (
              <li className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-text-secondary">
                <ArrowLeftRight size={13} aria-hidden className="text-text-tertiary" />
                Va substituir a
                <EnllacRegidor r={substituit} onObre={accions.onObre} />
                {alta && <span>{elDia(alta)}</span>}
              </li>
            )}
            {successor && (
              <li className="flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-text-secondary">
                <ArrowLeftRight size={13} aria-hidden className="text-text-tertiary" />
                Rellevat/da per
                <EnllacRegidor r={successor} onObre={accions.onObre} />
                {(diaDe(successor.dataAlta) || baixa) && <span>{elDia(diaDe(successor.dataAlta) || baixa)}</span>}
              </li>
            )}
          </ul>
        )}

        {editant ? (
          <EditorTrams regidor={r} index={index} onFet={() => setEditant(false)} />
        ) : (
          <section aria-labelledby="historial-trams" className="space-y-10">
            <div className="flex items-center gap-8">
              <h3 id="historial-trams" className="flex-1 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
                Grups
              </h3>
              {potEditar && (
                <ActionButton variant="ghost" size="sm" onClick={() => setEditant(true)} className="h-[32px]">
                  <Pencil size={12} aria-hidden /> Edita l&apos;historial
                </ActionButton>
              )}
            </div>
            <ol className="relative">
              {trams.map((t, i) => {
                const info = infoClau(clauTram(t), index.grupPerId);
                const actual = !t.fins && enCarrecAvui;
                return (
                  <li key={t.id} className="relative flex gap-12 pb-14 last:pb-0">
                    {i < trams.length - 1 && <span className="absolute left-[5px] top-[16px] bottom-0 w-[2px] bg-border" aria-hidden />}
                    <span className="relative mt-[3px] w-[12px] h-[12px] rounded-full shrink-0 ring-2 ring-surface" style={{ backgroundColor: info.color }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-8 gap-y-2">
                        <span className="text-[13px] font-semibold text-text-primary">{info.grup ? (info.grup.sigles ? `${info.grup.sigles} · ${info.grup.nom}` : info.grup.nom) : info.nom}</span>
                        {actual && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-brand-light text-brand border border-brand/20">Actual</span>}
                      </p>
                      <p className="text-[12px] text-text-secondary tabular-nums">
                        {t.desde ? formatDia(t.desde) : alta ? formatDia(alta) : "Des de l'inici"} – {t.fins ? formatDia(diaAnterior(diaDe(t.fins))) : baixa ? formatDia(diaAnterior(baixa)) : "avui"}
                      </p>
                      {t.notes && <p className="text-[12px] text-text-tertiary mt-2 break-words">{t.notes}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {r.adscripcions.length === 0 && (
              <p className="text-[11px] text-text-tertiary">Encara no hi ha cap canvi registrat: es mostra la situació actual.</p>
            )}
          </section>
        )}

        {potEditar && !editant && (
          <div className="flex flex-wrap gap-8 pt-14 border-t border-border">
            {enCarrecAvui && (
              <>
                <ActionButton variant="secondary" size="bar" onClick={() => accions.onCanviGrup(r)}>
                  <History size={13} aria-hidden /> Canvia de grup
                </ActionButton>
                <ActionButton variant="secondary" size="bar" onClick={() => accions.onRelleu(r)}>
                  <LogOut size={13} aria-hidden /> Deixa l&apos;acta
                </ActionButton>
              </>
            )}
            <ActionButton variant="ghost" size="bar" onClick={() => accions.onReatribuir(r)}>
              <Wand2 size={13} aria-hidden /> Corregeix atribucions
            </ActionButton>
          </div>
        )}
      </div>
    </Modal>
  );
}

function EnllacRegidor({ r, onObre }: { r: Regidor; onObre: (r: Regidor) => void }) {
  return (
    <button type="button" onClick={() => onObre(r)} className="font-semibold text-brand hover:underline underline-offset-2 min-h-[28px] rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
      {r.nom}
    </button>
  );
}

// ─── Editor de l'historial ───────────────────────────────────────────────────

interface Fila {
  key: string;
  clau: ClauGrup;
  /** "" = des de l'inici */
  desde: string;
  /** Últim dia (inclòs); "" = obert */
  ultim: string;
  notes: string;
}

let seq = 0;
const novaClau = () => `f${++seq}`;

function filesDe(r: Regidor): Fila[] {
  return tramsDe(r).map((t) => ({
    key: novaClau(),
    clau: clauTram(t),
    desde: diaDe(t.desde),
    ultim: t.fins ? diaAnterior(diaDe(t.fins)) : "",
    notes: t.notes ?? "",
  }));
}

/** Errors per fila (índex de la fila original) amb les mateixes regles que l'API. */
function valida(files: Fila[]): Map<string, string> {
  const errs = new Map<string, string>();
  for (const f of files) {
    if (f.desde && !esDiaValid(f.desde)) errs.set(f.key, "Data d'inici no vàlida.");
    else if (f.ultim && !esDiaValid(f.ultim)) errs.set(f.key, "Últim dia no vàlid.");
    else if (f.desde && f.ultim && f.ultim < f.desde) errs.set(f.key, "Acaba abans de començar.");
  }
  const ord = [...files].sort((a, b) => (a.desde || "").localeCompare(b.desde || ""));
  for (let i = 0; i < ord.length - 1; i++) {
    const t = ord[i];
    const seg = ord[i + 1];
    if (errs.has(t.key)) continue;
    if (!t.ultim) errs.set(t.key, "Hi ha un tram posterior: indica l'últim dia d'aquest.");
    else if (!seg.desde || seg.desde <= t.ultim) errs.set(seg.key, `Se solapa amb el tram anterior, que acaba ${elDia(t.ultim)}.`);
  }
  return errs;
}

function EditorTrams({ regidor, index, onFet }: { regidor: Regidor; index: GrupsIndex; onFet: () => void }) {
  const { success: toastOk } = useToast();
  const { desaAdscripcions } = useGrupsMutacions();
  const [files, setFiles] = useState<Fila[]>(() => filesDe(regidor));
  const [error, setError] = useState<string | null>(null);
  const errs = valida(files);

  const canvia = (key: string, patch: Partial<Fila>) => setFiles((fs) => fs.map((f) => (f.key === key ? { ...f, ...patch } : f)));

  function afegeix() {
    setFiles((fs) => {
      const ultima = fs[fs.length - 1];
      const desde = ultima?.ultim ? diaSeguent(ultima.ultim) : avuiDia();
      const prev = ultima && !ultima.ultim && (!ultima.desde || ultima.desde < desde) ? fs.map((f) => (f === ultima ? { ...f, ultim: diaAnterior(desde) } : f)) : fs;
      return [...prev, { key: novaClau(), clau: "", desde, ultim: "", notes: "" }];
    });
  }

  async function desa() {
    if (errs.size) return;
    setError(null);
    const adscripcions: AdscripcioInput[] = [...files]
      .sort((a, b) => (a.desde || "").localeCompare(b.desde || ""))
      .map((f) => ({
        tipus: f.clau === GRUP_NO_ADSCRIT ? "NO_ADSCRIT" : f.clau ? "GRUP" : "SENSE_GRUP",
        grupId: f.clau && f.clau !== GRUP_NO_ADSCRIT ? f.clau : null,
        desde: f.desde || null,
        fins: f.ultim ? diaSeguent(f.ultim) : null,
        notes: f.notes.trim() || null,
      }));
    try {
      await desaAdscripcions.mutateAsync({ id: regidor.id, adscripcions });
      toastOk("Historial desat");
      onFet();
    } catch (err) {
      setError(msgError(err, "No s'ha pogut desar l'historial"));
    }
  }

  return (
    <section aria-labelledby="editor-trams" className="space-y-10">
      <div>
        <h3 id="editor-trams" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
          Edita l&apos;historial de grups
        </h3>
        <p className="text-[12px] text-text-secondary mt-2">Cada tram va del primer dia a l&apos;últim (tots dos inclosos). Deixa l&apos;inici buit si és des de l&apos;inici i l&apos;últim dia buit si continua.</p>
      </div>

      <ol className="space-y-8">
        {files.map((f, i) => {
          const e = errs.get(f.key);
          const color = infoClau(f.clau, index.grupPerId).color;
          return (
            <li key={f.key} className={`rounded-small border px-10 pt-8 pb-10 ${e ? "border-red-300 bg-red-50/40" : "border-border"}`} style={{ borderLeftColor: color, borderLeftWidth: 4 }}>
              <div className="flex items-end gap-8">
                <label className="flex-1 min-w-0">
                  <span className={labelCls}>Tram {i + 1}</span>
                  <GrupSelect value={f.clau} onChange={(v) => canvia(f.key, { clau: v })} index={index} />
                </label>
                <IconButton label={`Treu el tram ${i + 1}`} tone="danger" size={38} onClick={() => setFiles((fs) => fs.filter((x) => x.key !== f.key))}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
              <div className="grid grid-cols-2 gap-8 mt-8">
                <label className="min-w-0">
                  <span className={labelCls}>Des del</span>
                  <input type="date" value={f.desde} onChange={(ev) => canvia(f.key, { desde: ev.target.value })} className={controlCls} aria-invalid={!!e} />
                </label>
                <label className="min-w-0">
                  <span className={labelCls}>Últim dia</span>
                  <input type="date" value={f.ultim} onChange={(ev) => canvia(f.key, { ultim: ev.target.value })} className={controlCls} aria-invalid={!!e} />
                </label>
              </div>
              <label className="block mt-8">
                <span className="sr-only">Notes del tram {i + 1}</span>
                <input maxLength={500} value={f.notes} onChange={(ev) => canvia(f.key, { notes: ev.target.value })} className={`${controlCls} h-[34px]`} placeholder="Notes (opcional)" />
              </label>
              {e && <p className="mt-6 text-[12px] text-red-700">{e}</p>}
            </li>
          );
        })}
      </ol>

      {files.length === 0 && <p className="text-[12px] text-amber-800 rounded-small border border-amber-200 bg-amber-50 px-10 py-8">Sense trams, es farà servir el grup actual per a tots els plens.</p>}

      <ActionButton variant="ghost" size="sm" onClick={afegeix} className="h-[32px]" disabled={files.length >= 50}>
        <Plus size={13} aria-hidden /> Afegeix un tram
      </ActionButton>

      <AvisError>{error}</AvisError>

      <div className="flex flex-wrap justify-end gap-8 pt-12 border-t border-border">
        <ActionButton variant="ghost" size="bar" onClick={onFet}>
          Cancel·la
        </ActionButton>
        <ActionButton size="bar" onClick={desa} loading={desaAdscripcions.isPending} disabled={errs.size > 0}>
          <Check size={14} aria-hidden /> Desa l&apos;historial
        </ActionButton>
      </div>
    </section>
  );
}
