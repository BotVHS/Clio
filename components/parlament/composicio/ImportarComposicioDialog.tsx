"use client";

/**
 * Diàleg d'importació de la composició (format v1: JSON o CSV de diputats/grups).
 * Pas 1: fitxers (arrossegar o seleccionar) o text enganxat → previsualització
 * (simulació al servidor, sense escriure res). Pas 2: confirmar la importació.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardPaste, Download, FileJson, FileSpreadsheet, FileUp, Info, Upload, X, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { exempleJson, legislaturaRomana, plantillaDiputatsCsv, plantillaGrupsCsv } from "@/lib/parlament-composicio";
import type { ResumImportacio } from "@/lib/parlament-composicio-server";
import { ActionButton, IconButton, Modal, textareaCls } from "../tauler/ui";

type Previsualitzacio = ResumImportacio & { formats: string[] };

const FORMAT_LABELS: Record<string, string> = {
  json: "JSON v1",
  "csv-diputats": "CSV de diputats",
  "csv-grups": "CSV de grups",
};

function descarrega(nom: string, contingut: string, tipus: string) {
  const blob = new Blob([tipus.includes("csv") ? "﻿" + contingut : contingut], { type: tipus });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ImportarComposicioDialog({
  open,
  onClose,
  apiBase,
  legislatura,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  apiBase: string;
  legislatura: string | null;
  onImported: () => void;
}) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [mode, setMode] = useState<"fitxer" | "text">("fitxer");
  const [fitxers, setFitxers] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [marcarBaixes, setMarcarBaixes] = useState(false);
  const [preview, setPreview] = useState<Previsualitzacio | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [important, setImportant] = useState(false);
  const [arrossegant, setArrossegant] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setFitxers([]);
      setText("");
      setPreview(null);
      setMarcarBaixes(false);
      setMode("fitxer");
    }
  }, [open]);

  const cos = useCallback(() => {
    const fd = new FormData();
    if (mode === "fitxer") fitxers.forEach((f) => fd.append("file", f, f.name));
    else fd.append("text", text);
    if (marcarBaixes) fd.append("marcarBaixes", "1");
    return fd;
  }, [mode, fitxers, text, marcarBaixes]);

  const teEntrada = mode === "fitxer" ? fitxers.length > 0 : text.trim().length > 0;

  const previsualitza = useCallback(async () => {
    if (!teEntrada) return;
    setCarregant(true);
    try {
      const res = await fetch(`${apiBase}/composicio/importar?simular=1`, { method: "POST", body: cos() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((data as { error?: string }).error || "No s'ha pogut analitzar el fitxer");
      setPreview(data as Previsualitzacio);
    } catch (e) {
      setPreview(null);
      toastError(e instanceof Error ? e.message : "No s'ha pogut analitzar el fitxer");
    } finally {
      setCarregant(false);
    }
  }, [apiBase, cos, teEntrada, toastError]);

  // Fitxers: previsualització automàtica en seleccionar-los o canviar l'opció de baixes
  useEffect(() => {
    if (open && mode === "fitxer" && fitxers.length > 0) previsualitza();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitxers, marcarBaixes, mode, open]);

  // Text: la previsualització queda obsoleta en editar-lo
  useEffect(() => {
    if (mode === "text") setPreview(null);
  }, [text, mode]);

  async function importa() {
    setImportant(true);
    try {
      const res = await fetch(`${apiBase}/composicio/importar`, { method: "POST", body: cos() });
      const data = (await res.json().catch(() => ({}))) as Partial<Previsualitzacio> & { error?: string };
      if (!res.ok) throw new Error(data.error || data.errors?.[0] || "La importació ha fallat");
      const parts = [
        `${(data.grupsCreats ?? 0) + (data.grupsActualitzats ?? 0)} grups`,
        `${(data.diputatsCreats ?? 0) + (data.diputatsActualitzats ?? 0)} diputats`,
        data.diputatsDonatsDeBaixa ? `${data.diputatsDonatsDeBaixa} baixes` : null,
      ].filter(Boolean);
      toastSuccess(`Composició importada: ${parts.join(", ")}`);
      onImported();
      onClose();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "La importació ha fallat");
    } finally {
      setImportant(false);
    }
  }

  function afegeixFitxers(llista: FileList | File[] | null) {
    if (!llista) return;
    const valids = Array.from(llista).filter((f) => /\.(json|csv|txt|tsv)$/i.test(f.name) || /json|csv|text/.test(f.type));
    if (valids.length === 0) {
      toastError("Només s'admeten fitxers .json o .csv");
      return;
    }
    setFitxers((prev) => {
      const noms = new Set(valids.map((f) => f.name));
      return [...prev.filter((f) => !noms.has(f.name)), ...valids].slice(0, 5);
    });
  }

  const potImportar = !!preview && !carregant && (preview.totals.grups > 0 || preview.totals.diputats > 0) && !!preview.legislatura;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar la composició"
      subtitle="Grups parlamentaris i diputats en format JSON (v1) o CSV. Abans d'escriure res, en veuràs la previsualització."
      width={760}
    >
      <div className="space-y-16">
        {/* Plantilles */}
        <div className="flex flex-wrap items-center gap-8 text-[12px]">
          <span className="text-text-secondary font-medium">Plantilles:</span>
          <ActionButton size="sm" variant="secondary" onClick={() => descarrega("composicio-exemple.json", exempleJson(legislatura), "application/json")}>
            <FileJson size={13} /> Exemple JSON
          </ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => descarrega("diputats.csv", plantillaDiputatsCsv(), "text/csv;charset=utf-8")}>
            <FileSpreadsheet size={13} /> diputats.csv
          </ActionButton>
          <ActionButton size="sm" variant="secondary" onClick={() => descarrega("grups.csv", plantillaGrupsCsv(), "text/csv;charset=utf-8")}>
            <FileSpreadsheet size={13} /> grups.csv
          </ActionButton>
        </div>

        {/* Mode */}
        <div className="inline-flex p-[3px] rounded-small bg-background border border-border" role="tablist">
          {([["fitxer", "Fitxers", FileUp], ["text", "Enganxar text", ClipboardPaste]] as const).map(([k, label, Icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => { setMode(k); setPreview(null); }}
              className={`inline-flex items-center gap-6 h-[28px] px-12 rounded-[6px] text-[12px] font-semibold transition-colors ${
                mode === k ? "bg-surface text-text-primary shadow-sm" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </div>

        {mode === "fitxer" ? (
          <div className="space-y-8">
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setArrossegant(true); }}
              onDragLeave={() => setArrossegant(false)}
              onDrop={(e) => { e.preventDefault(); setArrossegant(false); afegeixFitxers(e.dataTransfer.files); }}
              className={`flex flex-col items-center justify-center gap-8 px-16 py-24 rounded-card border-2 border-dashed cursor-pointer transition-colors text-center ${
                arrossegant ? "border-brand bg-brand-light" : "border-border bg-background hover:border-slate-300"
              }`}
            >
              <Upload size={22} className={arrossegant ? "text-brand" : "text-text-tertiary"} />
              <p className="text-[13px] font-semibold text-text-primary">Arrossega aquí els fitxers o fes clic per triar-los</p>
              <p className="text-[11px] text-text-secondary">
                .json (format v1) o .csv (diputats i/o grups, separats per «;» o «,»). Pots pujar grups.csv i diputats.csv alhora.
              </p>
              <input
                ref={inputRef}
                type="file"
                accept=".json,.csv,.txt,application/json,text/csv"
                multiple
                className="hidden"
                onChange={(e) => { afegeixFitxers(e.target.files); e.target.value = ""; }}
              />
            </div>
            {fitxers.length > 0 && (
              <ul className="flex flex-wrap gap-6">
                {fitxers.map((f) => (
                  <li key={f.name} className="inline-flex items-center gap-6 pl-10 pr-4 h-[28px] rounded-pill border border-border bg-surface text-[12px]">
                    {f.name.toLowerCase().endsWith(".json") ? <FileJson size={13} className="text-text-tertiary" /> : <FileSpreadsheet size={13} className="text-text-tertiary" />}
                    <span className="font-medium text-text-primary max-w-[220px] truncate">{f.name}</span>
                    <span className="text-text-tertiary tabular-nums">{Math.max(1, Math.round(f.size / 1024))} kB</span>
                    <IconButton label={`Treure ${f.name}`} size={22} onClick={() => { setFitxers((p) => p.filter((x) => x !== f)); setPreview(null); }}>
                      <X size={12} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              spellCheck={false}
              placeholder={'{ "versio": 1, "legislatura": 15, "grups": [...], "diputats": [...] }\n\no bé un CSV amb capçaleres (codi;nom_complet;grup_codi;...)'}
              className={`${textareaCls} font-mono text-[12px]`}
              aria-label="Contingut JSON o CSV"
            />
            <div className="flex justify-end">
              <ActionButton size="sm" variant="secondary" onClick={previsualitza} disabled={!teEntrada} loading={carregant}>
                Previsualitzar
              </ActionButton>
            </div>
          </div>
        )}

        <label className="flex items-start gap-8 text-[12px] text-text-primary cursor-pointer select-none">
          <input type="checkbox" checked={marcarBaixes} onChange={(e) => setMarcarBaixes(e.target.checked)} className="mt-[2px] accent-brand" />
          <span>
            <span className="font-semibold">Marcar com a baixa els diputats que no surten al fitxer</span>
            <span className="block text-text-secondary">Útil quan el fitxer és la composició completa i actual. Sense marcar, només s&apos;afegeixen i s&apos;actualitzen diputats.</span>
          </span>
        </label>

        {carregant && !preview && <p className="text-[12px] text-text-secondary">Analitzant…</p>}
        {preview && <Previsualitzacio preview={preview} carregant={carregant} />}

        <div className="flex flex-wrap items-center justify-end gap-8 pt-4 border-t border-border">
          <ActionButton variant="ghost" onClick={onClose}>Cancel·lar</ActionButton>
          <ActionButton onClick={importa} disabled={!potImportar} loading={important}>
            <Upload size={14} /> Importar{preview ? ` ${preview.totals.grups + preview.totals.diputats > 0 ? `(${preview.totals.grups} grups, ${preview.totals.diputats} diputats)` : ""}` : ""}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}

function Xifra({ label, valor, detall, tone = "default" }: { label: string; valor: number; detall?: string; tone?: "default" | "warn" }) {
  return (
    <div className={`rounded-small border px-12 py-8 ${tone === "warn" && valor > 0 ? "border-amber-200 bg-amber-50" : "border-border bg-background"}`}>
      <p className="text-[10px] font-bold uppercase tracking-[0.6px] text-text-tertiary">{label}</p>
      <p className="text-[18px] font-bold text-text-primary tabular-nums leading-tight">{valor}</p>
      {detall && <p className="text-[11px] text-text-secondary">{detall}</p>}
    </div>
  );
}

function Previsualitzacio({ preview, carregant }: { preview: Previsualitzacio; carregant: boolean }) {
  const [totsAvisos, setTotsAvisos] = useState(false);
  const avisos = totsAvisos ? preview.avisos : preview.avisos.slice(0, 6);
  return (
    <section className={`space-y-12 rounded-card border border-border p-14 ${carregant ? "opacity-60" : ""}`} aria-live="polite">
      <div className="flex flex-wrap items-center gap-8">
        <h3 className="text-[13px] font-bold text-text-primary">Previsualització</h3>
        {preview.formats.map((f, i) => (
          <span key={`${f}-${i}`} className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-border bg-background text-text-secondary">{FORMAT_LABELS[f] ?? f}</span>
        ))}
        {preview.legislatura && (
          <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-brand/20 bg-brand-light text-brand">
            {legislaturaRomana(preview.legislatura)} legislatura
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-8">
        <Xifra label="Grups nous" valor={preview.grupsCreats} detall={`${preview.grupsActualitzats} a actualitzar`} />
        <Xifra label="Diputats nous" valor={preview.diputatsCreats} detall={`${preview.diputatsActualitzats} a actualitzar`} />
        <Xifra label="Baixes" valor={preview.diputatsDonatsDeBaixa} tone="warn" detall="No surten al fitxer" />
        <Xifra label="Errors" valor={preview.errors.length} tone="warn" detall={`${preview.avisos.length} avisos`} />
      </div>

      {preview.errors.length > 0 && (
        <ul className="space-y-3 rounded-small border border-rose-200 bg-rose-50 px-12 py-8 max-h-[140px] overflow-y-auto">
          {preview.errors.map((e, i) => (
            <li key={i} className="flex items-start gap-6 text-[12px] text-rose-800"><XCircle size={13} className="shrink-0 mt-[2px]" /> {e}</li>
          ))}
        </ul>
      )}
      {preview.avisos.length > 0 && (
        <div className="rounded-small border border-amber-200 bg-amber-50 px-12 py-8">
          <ul className="space-y-3 max-h-[160px] overflow-y-auto">
            {avisos.map((a, i) => (
              <li key={i} className="flex items-start gap-6 text-[12px] text-amber-900"><AlertTriangle size={13} className="shrink-0 mt-[2px]" /> {a}</li>
            ))}
          </ul>
          {preview.avisos.length > 6 && (
            <button type="button" onClick={() => setTotsAvisos((v) => !v)} className="mt-4 text-[11px] font-semibold text-amber-900 underline">
              {totsAvisos ? "Mostrar-ne menys" : `Veure els ${preview.avisos.length} avisos`}
            </button>
          )}
        </div>
      )}
      {preview.baixes.length > 0 && (
        <p className="flex items-start gap-6 text-[12px] text-text-secondary">
          <Info size={13} className="shrink-0 mt-[2px]" />
          Es donaran de baixa: {preview.baixes.join(", ")}{preview.diputatsDonatsDeBaixa > preview.baixes.length ? "…" : ""}
        </p>
      )}

      {preview.mostra.grups.length > 0 && (
        <div className="space-y-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">Grups ({preview.totals.grups})</p>
          <div className="flex flex-wrap gap-6">
            {preview.mostra.grups.map((g) => (
              <span key={g.codi} className="inline-flex items-center gap-6 px-8 h-[26px] rounded-pill border border-border bg-surface text-[12px]">
                <span className="w-[9px] h-[9px] rounded-full" style={{ background: g.color ?? "#94a3b8" }} />
                <span className="font-medium text-text-primary">{g.sigles || g.nom}</span>
                <span className="text-text-tertiary">{g.codi}</span>
                {g.nou && <span className="text-[9px] font-bold uppercase text-emerald-700">nou</span>}
                {g.propi && <span className="text-[9px] font-bold uppercase text-brand">propi</span>}
              </span>
            ))}
          </div>
        </div>
      )}

      {preview.mostra.diputats.length > 0 && (
        <div className="space-y-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">
            Diputats ({preview.totals.diputats}){preview.totals.diputats > preview.mostra.diputats.length && ` · primers ${preview.mostra.diputats.length}`}
          </p>
          <div className="overflow-x-auto rounded-small border border-border">
            <table className="w-full text-[12px]">
              <thead className="bg-background text-text-secondary">
                <tr>
                  <th className="text-left font-semibold px-10 py-6">Codi</th>
                  <th className="text-left font-semibold px-10 py-6">Nom</th>
                  <th className="text-left font-semibold px-10 py-6">Grup</th>
                  <th className="text-left font-semibold px-10 py-6">Circumscripció</th>
                  <th className="text-left font-semibold px-10 py-6">Estat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {preview.mostra.diputats.map((d) => (
                  <tr key={d.codi}>
                    <td className="px-10 py-6 text-text-tertiary tabular-nums">{d.codi}</td>
                    <td className="px-10 py-6 font-medium text-text-primary">
                      {d.nomComplet}
                      {d.nou && <span className="ml-6 text-[9px] font-bold uppercase text-emerald-700">nou</span>}
                    </td>
                    <td className="px-10 py-6 text-text-secondary">{d.grup ?? (d.grupCodi ? <span className="text-amber-700">{d.grupCodi}?</span> : "—")}</td>
                    <td className="px-10 py-6 text-text-secondary">{d.circumscripcio ?? "—"}</td>
                    <td className="px-10 py-6">{d.actiu ? <CheckCircle2 size={13} className="text-emerald-600" aria-label="Actiu" /> : <span className="text-text-tertiary">Baixa</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
