"use client";

/**
 * Diàleg d'importació de la composició (format v1: JSON o CSV de diputats/grups).
 * Pas 1: fitxers (arrossegar o seleccionar) o text enganxat → previsualització
 * (simulació al servidor, sense escriure res). Pas 2: confirmar la importació.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, ClipboardPaste, FileJson, FileSpreadsheet, FileUp, Info, Loader2, ShieldCheck, Upload, X, XCircle } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { exempleJson, legislaturaRomana, plantillaDiputatsCsv, plantillaGrupsCsv } from "@/lib/parlament-composicio";
import type { ResumImportacio } from "@/lib/parlament-composicio-server";
import { ActionButton, IconButton, Modal, SegmentedControl, Stepper, textareaCls } from "../ui";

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
  const [confirmant, setConfirmant] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setFitxers([]);
      setText("");
      setPreview(null);
      setMarcarBaixes(false);
      setMode("fitxer");
      setConfirmant(false);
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

  // Sense previsualització no es pot confirmar
  useEffect(() => {
    if (!preview) setConfirmant(false);
  }, [preview]);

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
  const pas = confirmant && preview ? 2 : preview ? 1 : 0;
  const nomEntrada = mode === "fitxer" ? fitxers.map((f) => f.name).join(", ") : "Text enganxat";

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Importar la composició"
      subtitle="Grups parlamentaris i diputats en format JSON (v1) o CSV. Abans d'escriure res, en veuràs la previsualització."
      width={760}
    >
      <div className="space-y-18">
        <Stepper steps={["Fitxer", "Previsualització", "Confirmació"]} current={pas} className="pb-14 border-b border-border" />

        {pas < 2 && (
          <>
            {/* Plantilles i mode d'entrada */}
            <div className="flex flex-wrap items-center justify-between gap-10">
              <SegmentedControl
                label="Origen de les dades"
                value={mode}
                onChange={(k) => { setMode(k); setPreview(null); }}
                options={[
                  { value: "fitxer", label: "Fitxers", icon: <FileUp size={13} aria-hidden /> },
                  { value: "text", label: "Enganxar text", icon: <ClipboardPaste size={13} aria-hidden /> },
                ]}
              />
              <div className="flex flex-wrap items-center gap-6 text-[12px]">
                <span className="text-text-secondary">Plantilles:</span>
                <ActionButton size="sm" variant="ghost" onClick={() => descarrega("composicio-exemple.json", exempleJson(legislatura), "application/json")}>
                  <FileJson size={13} /> JSON
                </ActionButton>
                <ActionButton size="sm" variant="ghost" onClick={() => descarrega("diputats.csv", plantillaDiputatsCsv(), "text/csv;charset=utf-8")}>
                  <FileSpreadsheet size={13} /> diputats.csv
                </ActionButton>
                <ActionButton size="sm" variant="ghost" onClick={() => descarrega("grups.csv", plantillaGrupsCsv(), "text/csv;charset=utf-8")}>
                  <FileSpreadsheet size={13} /> grups.csv
                </ActionButton>
              </div>
            </div>

            {mode === "fitxer" ? (
              <div className="space-y-8">
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Triar fitxers per importar"
                  onClick={() => inputRef.current?.click()}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), inputRef.current?.click())}
                  onDragOver={(e) => { e.preventDefault(); setArrossegant(true); }}
                  onDragLeave={() => setArrossegant(false)}
                  onDrop={(e) => { e.preventDefault(); setArrossegant(false); afegeixFitxers(e.dataTransfer.files); }}
                  className={`flex flex-col items-center justify-center gap-6 px-16 ${fitxers.length ? "py-16" : "py-28"} rounded-card border-2 border-dashed cursor-pointer transition-colors motion-reduce:transition-none text-center ${
                    arrossegant ? "border-brand bg-brand-light" : "border-slate-300 bg-background hover:border-brand/50 hover:bg-brand-light/40"
                  }`}
                >
                  <span className={`w-[36px] h-[36px] rounded-full flex items-center justify-center ${arrossegant ? "bg-brand text-white" : "bg-surface border border-border text-text-tertiary"}`} aria-hidden>
                    <Upload size={16} />
                  </span>
                  <p className="text-[13px] font-semibold text-text-primary mt-4">
                    {fitxers.length ? "Afegeix-hi més fitxers" : "Arrossega aquí els fitxers o fes clic per triar-los"}
                  </p>
                  <p className="text-[12px] text-text-secondary max-w-[480px]">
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
                  <ul className="flex flex-wrap gap-6" aria-label="Fitxers seleccionats">
                    {fitxers.map((f) => (
                      <li key={f.name} className="inline-flex items-center gap-6 pl-10 pr-4 h-[32px] rounded-small border border-border bg-surface text-[12px]">
                        {f.name.toLowerCase().endsWith(".json") ? <FileJson size={13} className="text-text-tertiary" aria-hidden /> : <FileSpreadsheet size={13} className="text-text-tertiary" aria-hidden />}
                        <span className="font-medium text-text-primary max-w-[220px] truncate">{f.name}</span>
                        <span className="text-text-tertiary tabular-nums">{Math.max(1, Math.round(f.size / 1024))} kB</span>
                        <IconButton label={`Treure ${f.name}`} size={24} onClick={() => { setFitxers((p) => p.filter((x) => x !== f)); setPreview(null); }}>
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

            <label className="flex items-start gap-10 text-[13px] text-text-primary cursor-pointer select-none rounded-small border border-border px-12 py-10 hover:bg-slate-50 transition-colors">
              <input type="checkbox" checked={marcarBaixes} onChange={(e) => setMarcarBaixes(e.target.checked)} className="mt-[3px] accent-brand w-[15px] h-[15px]" />
              <span>
                <span className="font-medium">Marcar com a baixa els diputats que no surten al fitxer</span>
                <span className="block text-[12px] text-text-secondary mt-2">Útil quan el fitxer és la composició completa i actual. Sense marcar, només s&apos;afegeixen i s&apos;actualitzen diputats.</span>
              </span>
            </label>

            {carregant && !preview && (
              <div className="flex items-center gap-8 text-[12px] text-text-secondary" role="status">
                <Loader2 size={14} className="animate-spin motion-reduce:animate-none text-brand" aria-hidden /> Analitzant el fitxer…
              </div>
            )}
            {preview && <Previsualitzacio preview={preview} carregant={carregant} />}
          </>
        )}

        {pas === 2 && preview && (
          <section className="space-y-14" aria-live="polite">
            <div className="flex items-start gap-12 rounded-card border border-brand/20 bg-brand-light/60 px-16 py-14">
              <ShieldCheck size={18} className="text-brand shrink-0 mt-[1px]" aria-hidden />
              <div className="min-w-0 space-y-4">
                <p className="text-[14px] font-semibold text-text-primary">
                  Es desarà la composició de la {legislaturaRomana(preview.legislatura)} legislatura
                </p>
                <p className="text-[12px] text-text-secondary break-words">Origen: {nomEntrada}</p>
              </div>
            </div>
            <ul className="divide-y divide-border rounded-card border border-border text-[13px]">
              <ResumFila label="Grups" valor={`${preview.grupsCreats} nous · ${preview.grupsActualitzats} actualitzats`} />
              <ResumFila label="Diputats" valor={`${preview.diputatsCreats} nous · ${preview.diputatsActualitzats} actualitzats`} />
              <ResumFila label="Baixes" valor={preview.diputatsDonatsDeBaixa ? `${preview.diputatsDonatsDeBaixa} diputats` : "Cap"} tone={preview.diputatsDonatsDeBaixa ? "warn" : undefined} />
              <ResumFila label="Avisos" valor={preview.avisos.length ? `${preview.avisos.length} (no impedeixen la importació)` : "Cap"} tone={preview.avisos.length ? "warn" : undefined} />
            </ul>
            <p className="text-[12px] text-text-secondary">
              Les marques de grup propi, de govern, els colors i les notes que ja hi hagi es conserven.
            </p>
          </section>
        )}

        <div className="flex flex-wrap items-center justify-end gap-8 pt-14 border-t border-border">
          {pas === 2 ? (
            <>
              <ActionButton variant="ghost" onClick={() => setConfirmant(false)} className="mr-auto">
                <ArrowLeft size={14} /> Tornar
              </ActionButton>
              <ActionButton onClick={importa} disabled={!potImportar} loading={important}>
                <Upload size={14} /> Importar ({preview?.totals.grups ?? 0} grups, {preview?.totals.diputats ?? 0} diputats)
              </ActionButton>
            </>
          ) : (
            <>
              <ActionButton variant="ghost" onClick={onClose}>Cancel·lar</ActionButton>
              <ActionButton onClick={() => setConfirmant(true)} disabled={!potImportar}>
                Continuar <ArrowRight size={14} />
              </ActionButton>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

function ResumFila({ label, valor, tone }: { label: string; valor: string; tone?: "warn" }) {
  return (
    <li className="flex items-center justify-between gap-12 px-14 py-10">
      <span className="text-text-secondary">{label}</span>
      <span className={`font-medium tabular-nums text-right ${tone === "warn" ? "text-amber-800" : "text-text-primary"}`}>{valor}</span>
    </li>
  );
}

function Xifra({ label, valor, detall, tone = "default" }: { label: string; valor: number; detall?: string; tone?: "default" | "warn" }) {
  return (
    <div className={`rounded-small border px-12 py-10 ${tone === "warn" && valor > 0 ? "border-amber-200 bg-amber-50" : "border-border bg-surface"}`}>
      <p className="text-[11px] font-medium text-text-secondary">{label}</p>
      <p className={`text-[20px] font-semibold tabular-nums leading-tight mt-2 ${tone === "warn" && valor > 0 ? "text-amber-800" : "text-text-primary"}`}>{valor}</p>
      {detall && <p className="text-[11px] text-text-secondary">{detall}</p>}
    </div>
  );
}

function Previsualitzacio({ preview, carregant }: { preview: Previsualitzacio; carregant: boolean }) {
  const [totsAvisos, setTotsAvisos] = useState(false);
  const avisos = totsAvisos ? preview.avisos : preview.avisos.slice(0, 6);
  return (
    <section className={`space-y-12 rounded-card border border-border bg-background/60 p-14 transition-opacity motion-reduce:transition-none ${carregant ? "opacity-60" : ""}`} aria-live="polite" aria-busy={carregant || undefined}>
      <div className="flex flex-wrap items-center gap-8">
        <h3 className="text-[14px] font-semibold text-text-primary">Previsualització</h3>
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
          <p className="text-[12px] font-medium text-text-secondary">Grups ({preview.totals.grups})</p>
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
          <p className="text-[12px] font-medium text-text-secondary">
            Diputats ({preview.totals.diputats}){preview.totals.diputats > preview.mostra.diputats.length && ` · primers ${preview.mostra.diputats.length}`}
          </p>
          <div className="overflow-x-auto rounded-small border border-border bg-surface">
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
