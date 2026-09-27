"use client";

/**
 * Diàlegs de l'agenda de terminis: detall (documents vinculats, dossier,
 * seguidors) i formulari de creació/edició.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CalendarClock, Download, FileText, Loader2, Pencil, Plus, Trash2, Users, X, EyeOff, Search,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { DriveSheet, btn, inputClass } from "@/components/drive/preview/ui";
import { DriveIcon } from "@/components/drive/DriveIcon";
import { DriveFilePicker, type SearchHit } from "@/components/drive/RelatedFilesCard";
import { useComissions } from "@/lib/hooks";
import {
  TERMINI_TIPUS,
  TERMINI_TIPUS_INFO,
  formatTerminiDateTime,
  fromMadridInputValue,
  toMadridInputValue,
  type TerminiTipusKey,
} from "@/lib/terminis-core";
import { apiJson, dossierUrl, readError, type Termini } from "./terminis-client";

export function TipusBadge({ tipus }: { tipus: TerminiTipusKey }) {
  const info = TERMINI_TIPUS_INFO[tipus];
  return (
    <span className={`inline-flex items-center gap-4 shrink-0 text-[10px] font-medium px-6 py-[1px] rounded-pill border ${info.badge}`}>
      <span className="w-[6px] h-[6px] rounded-full" style={{ backgroundColor: info.color }} />
      {info.label}
    </span>
  );
}

// ─── Detall ──────────────────────────────────────────────────────────────────

export function TerminiDetailSheet({
  termini, onClose, onChanged, onEdit, onDeleted,
}: {
  termini: Termini;
  onClose: () => void;
  onChanged: (t: Termini) => void;
  onEdit: () => void;
  onDeleted: (id: string) => void;
}) {
  const { toast } = useToast();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const t = termini;

  async function link(hit: SearchHit) {
    setBusy(hit.id);
    try {
      const updated = await apiJson<Termini>(`/api/terminis/${t.id}/documents`, {
        method: "POST", body: JSON.stringify({ nodeId: hit.id }),
      });
      onChanged(updated);
      setPickerOpen(false);
      toast("Document vinculat", "success");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function unlink(nodeId: string) {
    setBusy(nodeId);
    try {
      const updated = await apiJson<Termini>(
        `/api/terminis/${t.id}/documents?${new URLSearchParams({ nodeId })}`, { method: "DELETE" }
      );
      onChanged(updated);
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm(`Eliminar el termini «${t.titol}»?`)) return;
    setBusy("delete");
    try {
      const res = await fetch(`/api/terminis/${t.id}`, { method: "DELETE" });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut eliminar"), "error"); return; }
      toast("Termini eliminat", "success");
      onDeleted(t.id);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <DriveSheet
        onClose={onClose}
        title={t.titol}
        subtitle={formatTerminiDateTime(new Date(t.data))}
        icon={<CalendarClock size={16} />}
        widthClass="sm:max-w-[560px]"
        footer={
          <div className="flex flex-wrap items-center gap-8">
            <a href={dossierUrl(t.id)} className={btn.primary} download>
              <Download size={14} /> Descarregar dossier
            </a>
            {t.canEdit && (
              <>
                <button type="button" onClick={onEdit} className={btn.secondary}><Pencil size={14} /> Editar</button>
                <button
                  type="button" onClick={remove} disabled={busy === "delete"}
                  className={`${btn.ghost} ml-auto !text-red-600`}
                >
                  {busy === "delete" ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Eliminar
                </button>
              </>
            )}
          </div>
        }
      >
        <div className="p-16 sm:p-20 space-y-16">
          <div className="flex flex-wrap items-center gap-6">
            <TipusBadge tipus={t.tipus} />
            {t.comissio && (
              <span className="text-[11px] font-medium px-6 py-[1px] rounded-pill border border-border" style={{ color: t.comissio.color }}>
                {t.comissio.nom}
              </span>
            )}
            {t.numTram && <span className="text-[11px] text-text-tertiary">Tram. {t.numTram}</span>}
            {t.font === "AUTO" && <span className="text-[11px] text-text-tertiary">Importat automàticament</span>}
          </div>

          {t.descripcio && <p className="text-[13px] text-text-secondary whitespace-pre-wrap leading-relaxed">{t.descripcio}</p>}

          <section>
            <div className="flex items-center gap-6 mb-8">
              <FileText size={12} className="text-text-tertiary" />
              <p className="text-section-label uppercase text-text-tertiary">Documents</p>
              {t.canEdit && (
                <button type="button" onClick={() => setPickerOpen(true)} className={`${btn.ghost} ml-auto !min-h-0 !px-8 !py-2 !text-[12px]`}>
                  <Plus size={12} /> Vincular document
                </button>
              )}
            </div>
            {t.documents.length === 0 ? (
              <p className="text-[12px] text-text-tertiary">Cap document vinculat.</p>
            ) : (
              <ul className="space-y-4">
                {t.documents.map((d) => (
                  <li key={d.id} className="flex items-start gap-8 px-8 py-6 rounded-small border border-border bg-surface">
                    <DriveIcon tipus="FITXER" mimetype={d.mimetype} nom={d.nom} size={18} />
                    <div className="flex-1 min-w-0">
                      <Link href={`/arxius?obrir=${encodeURIComponent(d.id)}`} className="block text-[12px] font-medium text-text-primary hover:text-brand truncate" title={d.nom}>
                        {d.nom}
                      </Link>
                      {d.resumIA && <p className="text-[11px] text-text-tertiary line-clamp-2 mt-2">{d.resumIA}</p>}
                    </div>
                    {t.canEdit && (
                      <button
                        type="button" onClick={() => unlink(d.id)} disabled={busy === d.id}
                        aria-label={`Desvincular ${d.nom}`} title="Desvincular"
                        className="w-[28px] h-[28px] shrink-0 inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
                      >
                        {busy === d.id ? <Loader2 size={12} className="animate-spin" /> : <X size={12} />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {t.documentsOcults > 0 && (
              <p className="text-[11px] text-text-tertiary mt-6 inline-flex items-center gap-4">
                <EyeOff size={11} /> {t.documentsOcults} document{t.documentsOcults === 1 ? "" : "s"} al qual no tens accés
              </p>
            )}
          </section>

          <section>
            <div className="flex items-center gap-6 mb-8">
              <Users size={12} className="text-text-tertiary" />
              <p className="text-section-label uppercase text-text-tertiary">Recordatoris</p>
            </div>
            <p className="text-[12px] text-text-secondary">
              Avís 72 h i 24 h abans i el mateix dia a: {[
                t.creatPer?.name ? `${t.creatPer.name} (creador)` : null,
                ...t.seguidors.map((s) => s.name),
              ].filter(Boolean).join(", ") || "ningú"}, i als propietaris dels documents vinculats.
            </p>
          </section>
        </div>
      </DriveSheet>

      {pickerOpen && (
        <DriveFilePicker
          onClose={() => setPickerOpen(false)}
          onPick={link}
          busyId={busy}
          linkedIds={new Set(t.documents.map((d) => d.id))}
        />
      )}
    </>
  );
}

// ─── Formulari ───────────────────────────────────────────────────────────────

interface UserOpt { id: string; name: string }

export function TerminiFormSheet({
  termini, defaultDate, onClose, onSaved,
}: {
  termini?: Termini | null;
  /** Data suggerida (clau YYYY-MM-DD) en crear des d'un dia del calendari */
  defaultDate?: string | null;
  onClose: () => void;
  onSaved: (t: Termini) => void;
}) {
  const { toast } = useToast();
  const { data: comissions } = useComissions();
  const [tipus, setTipus] = useState<TerminiTipusKey>(termini?.tipus ?? "ESMENES");
  const [titol, setTitol] = useState(termini?.titol ?? "");
  const [descripcio, setDescripcio] = useState(termini?.descripcio ?? "");
  const [data, setData] = useState(
    termini ? toMadridInputValue(new Date(termini.data)) : `${defaultDate ?? toMadridInputValue(new Date()).slice(0, 10)}T10:00`
  );
  const [comissioId, setComissioId] = useState(termini?.comissio?.id ?? "");
  const [numTram, setNumTram] = useState(termini?.numTram ?? "");
  const [seguidors, setSeguidors] = useState<UserOpt[]>(termini?.seguidors ?? []);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const when = fromMadridInputValue(data);
    if (!when) { toast("Data invàlida", "error"); return; }
    if (!titol.trim()) { toast("El títol és obligatori", "error"); return; }
    setSaving(true);
    try {
      const body = {
        tipus, titol, descripcio, data: when.toISOString(),
        comissioId: comissioId || null, numTram, seguidors: seguidors.map((s) => s.id),
      };
      const saved = termini
        ? await apiJson<Termini>(`/api/terminis/${termini.id}`, { method: "PATCH", body: JSON.stringify(body) })
        : await apiJson<Termini>("/api/terminis", { method: "POST", body: JSON.stringify(body) });
      toast(termini ? "Termini actualitzat" : "Termini creat", "success");
      onSaved(saved);
    } catch (err) {
      toast((err as Error).message, "error");
    } finally {
      setSaving(false);
    }
  }

  const label = "block text-[12px] font-medium text-text-secondary mb-4";

  return (
    <DriveSheet
      onClose={onClose}
      title={termini ? "Editar termini" : "Nou termini"}
      icon={<CalendarClock size={16} />}
      widthClass="sm:max-w-[520px]"
      locked={saving}
      footer={
        <div className="flex justify-end gap-8">
          <button type="button" onClick={onClose} className={btn.ghost} disabled={saving}>Cancel·lar</button>
          <button type="submit" form="termini-form" className={btn.primary} disabled={saving}>
            {saving && <Loader2 size={14} className="animate-spin" />} Desar
          </button>
        </div>
      }
    >
      <form id="termini-form" onSubmit={submit} className="p-16 sm:p-20 space-y-12">
        <div>
          <label className={label} htmlFor="termini-titol">Títol</label>
          <input id="termini-titol" data-autofocus className={inputClass} value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={300} required />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <div>
            <label className={label} htmlFor="termini-tipus">Tipus</label>
            <select id="termini-tipus" className={inputClass} value={tipus} onChange={(e) => setTipus(e.target.value as TerminiTipusKey)}>
              {TERMINI_TIPUS.map((k) => <option key={k} value={k}>{TERMINI_TIPUS_INFO[k].label}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="termini-data">Data i hora</label>
            <input id="termini-data" type="datetime-local" className={inputClass} value={data} onChange={(e) => setData(e.target.value)} required />
          </div>
          <div>
            <label className={label} htmlFor="termini-comissio">Comissió</label>
            <select id="termini-comissio" className={inputClass} value={comissioId} onChange={(e) => setComissioId(e.target.value)}>
              <option value="">— Cap —</option>
              {(comissions ?? []).map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label className={label} htmlFor="termini-tram">Núm. de tramitació</label>
            <input id="termini-tram" className={inputClass} value={numTram} onChange={(e) => setNumTram(e.target.value)} maxLength={100} placeholder="p. ex. 250-00123/13" />
          </div>
        </div>
        <div>
          <label className={label} htmlFor="termini-desc">Descripció</label>
          <textarea id="termini-desc" className={`${inputClass} min-h-[80px]`} value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={5000} />
        </div>
        <SeguidorsPicker value={seguidors} onChange={setSeguidors} />
      </form>
    </DriveSheet>
  );
}

function SeguidorsPicker({ value, onChange }: { value: UserOpt[]; onChange: (v: UserOpt[]) => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<UserOpt[]>([]);
  const reqId = useRef(0);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setHits([]); return; }
    const id = ++reqId.current;
    const timer = setTimeout(async () => {
      try {
        const data = await apiJson<{ users: UserOpt[] }>(`/api/terminis/usuaris?${new URLSearchParams({ q: query })}`);
        if (id === reqId.current) setHits(data.users);
      } catch {
        if (id === reqId.current) setHits([]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const selected = new Set(value.map((v) => v.id));

  return (
    <div>
      <p className="block text-[12px] font-medium text-text-secondary mb-4">Seguidors (reben els recordatoris)</p>
      {value.length > 0 && (
        <div className="flex flex-wrap gap-4 mb-6">
          {value.map((u) => (
            <span key={u.id} className="inline-flex items-center gap-4 pl-8 pr-4 py-2 rounded-pill bg-brand-light text-brand text-[12px]">
              {u.name}
              <button type="button" aria-label={`Treure ${u.name}`} onClick={() => onChange(value.filter((v) => v.id !== u.id))} className="hover:text-red-600">
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <Search size={13} className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un usuari…" aria-label="Cerca un usuari" className={`${inputClass} !pl-32`} />
      </div>
      {hits.length > 0 && (
        <ul className="mt-4 border border-border rounded-small bg-surface max-h-[160px] overflow-y-auto">
          {hits.filter((h) => !selected.has(h.id)).map((h) => (
            <li key={h.id}>
              <button
                type="button"
                onClick={() => { onChange([...value, h]); setQ(""); setHits([]); }}
                className="w-full text-left px-10 py-6 text-[12px] hover:bg-background"
              >
                {h.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
