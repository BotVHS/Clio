"use client";

/**
 * Documents adjunts a la fitxa (currículum, notícies, entrevistes...). Tothom
 * qui veu els plens en veu la llista i els pot descarregar; adjuntar-ne i
 * esborrar-ne és només dels administradors (també ho comprova l'API). El seu
 * text alimenta l'anàlisi de personalitat amb IA.
 */

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Download, ExternalLink, FileText, Link2, Paperclip, Trash2, Upload, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, EmptyState, Field, IconButton, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { DOCUMENT_EXTENSIONS, DOCUMENT_MAX_BYTES } from "@/lib/municipi-plens";
import {
  MAX_TEXT_ENGANXAT, TIPUS_DOCUMENT_REGIDOR, TIPUS_DOCUMENT_REGIDOR_LABEL, type DocumentRegidor, type TipusDocumentRegidor,
} from "@/lib/municipi-regidor-perfil";
import { formatMida } from "../ui";
import { Bloc, ErrorCarrega, dataCurta, fitxaKey, fmtNum, useDocumentsRegidor } from "./comu";

const TIPUS_CLS: Record<TipusDocumentRegidor, string> = {
  CURRICULUM: "bg-sky-50 text-sky-800",
  NOTICIA: "bg-indigo-50 text-indigo-700",
  ENTREVISTA: "bg-violet-50 text-violet-700",
  XARXES: "bg-emerald-50 text-emerald-800",
  DECLARACIO: "bg-amber-50 text-amber-800",
  ALTRE: "bg-slate-100 text-slate-700",
};

function urlDocument(apiBase: string, regidorId: string, docId: string, inline = false) {
  return `${apiBase}/plens/regidors/${encodeURIComponent(regidorId)}/documents/${encodeURIComponent(docId)}${inline ? "?inline=1" : ""}`;
}

// ─── Diàleg d'alta ───────────────────────────────────────────────────────────

export function DialegAdjunta({ regidorId, nom, open, onClose }: { regidorId: string; nom: string; open: boolean; onClose: () => void }) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<"FITXERS" | "ENLLAC">("FITXERS");
  const [tipus, setTipus] = useState<TipusDocumentRegidor>("CURRICULUM");
  const [data, setData] = useState("");
  const [notes, setNotes] = useState("");
  const [fitxers, setFitxers] = useState<File[]>([]);
  const [url, setUrl] = useState("");
  const [titol, setTitol] = useState("");
  const [text, setText] = useState("");
  const [desant, setDesant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [arrossegant, setArrossegant] = useState(false);

  const reinicia = () => {
    setFitxers([]);
    setUrl("");
    setTitol("");
    setText("");
    setNotes("");
    setData("");
    setError(null);
  };
  const tanca = () => {
    if (desant) return;
    reinicia();
    onClose();
  };

  const afegeix = (llista: FileList | File[]) => {
    const nous: File[] = [];
    const errors: string[] = [];
    for (const f of Array.from(llista)) {
      const ext = f.name.toLowerCase().slice(f.name.lastIndexOf("."));
      if (!(DOCUMENT_EXTENSIONS as readonly string[]).includes(ext)) errors.push(`${f.name}: format no suportat`);
      else if (f.size > DOCUMENT_MAX_BYTES) errors.push(`${f.name}: supera ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB`);
      else nous.push(f);
    }
    setFitxers((prev) => [...prev, ...nous].slice(0, 10));
    setError(errors.length ? errors.join(" · ") : null);
  };

  async function desa() {
    setError(null);
    setDesant(true);
    try {
      let res: Response;
      if (mode === "FITXERS") {
        if (!fitxers.length) throw new Error("Tria almenys un fitxer");
        const form = new FormData();
        fitxers.forEach((f) => form.append("fitxers", f));
        form.append("tipus", tipus);
        if (data) form.append("data", data);
        if (notes.trim()) form.append("notes", notes.trim());
        res = await fetch(`${apiBase}/plens/regidors/${encodeURIComponent(regidorId)}/documents`, { method: "POST", body: form });
      } else {
        if (!url.trim() && !text.trim()) throw new Error("Cal un enllaç o el text de la notícia");
        res = await fetch(`${apiBase}/plens/regidors/${encodeURIComponent(regidorId)}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipus, url: url.trim() || undefined, nom: titol.trim() || undefined, text: text.trim() || undefined, data: data || null, notes: notes.trim() || null }),
        });
      }
      const body = (await res.json().catch(() => ({}))) as { documents?: DocumentRegidor[]; error?: string };
      qc.invalidateQueries({ queryKey: fitxaKey(slug, regidorId, "documents") });
      if (!res.ok) throw new Error(body.error || `Error ${res.status}`);
      const docs = body.documents ?? [];
      const senseText = docs.filter((d) => d.teFitxer && d.caracters === 0).length;
      if (body.error) toast.error(`Alguns documents no s'han pogut desar: ${body.error}`);
      else if (senseText) toast.error(`${senseText} document${senseText === 1 ? "" : "s"} sense text llegible (PDF escanejat?). La IA no el podrà llegir.`);
      else toast.success(docs.length === 1 ? "Document adjuntat" : `${docs.length} documents adjuntats`);
      reinicia();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut desar");
    } finally {
      setDesant(false);
    }
  }

  return (
    <Modal open={open} onClose={tanca} title="Adjunta documents" subtitle={`Fonts sobre ${nom} per a la fitxa i l'anàlisi amb IA`} width={560}>
      <div className="space-y-14">
        <div role="tablist" aria-label="Tipus d'entrada" className="grid grid-cols-2 p-2 gap-2 rounded-small bg-background border border-border">
          {(
            [
              ["FITXERS", "Fitxers", Paperclip],
              ["ENLLAC", "Enllaç o text", Link2],
            ] as const
          ).map(([k, t, Icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={mode === k}
              onClick={() => setMode(k)}
              className={`inline-flex items-center justify-center gap-6 h-[32px] rounded-[6px] text-[12px] font-semibold ${mode === k ? "bg-surface shadow-card text-text-primary" : "text-text-secondary hover:text-text-primary"}`}
            >
              <Icon size={13} aria-hidden /> {t}
            </button>
          ))}
        </div>

        <div className="grid gap-12 sm:grid-cols-2">
          <Field label="Tipus">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusDocumentRegidor)} className={controlCls}>
              {TIPUS_DOCUMENT_REGIDOR.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_DOCUMENT_REGIDOR_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Data" hint="De la notícia o del document (opcional)">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={controlCls} />
          </Field>
        </div>

        {mode === "FITXERS" ? (
          <div>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setArrossegant(true);
              }}
              onDragLeave={() => setArrossegant(false)}
              onDrop={(e) => {
                e.preventDefault();
                setArrossegant(false);
                afegeix(e.dataTransfer.files);
              }}
              className={`flex flex-col items-center justify-center gap-6 rounded-card border-2 border-dashed px-16 py-20 text-center transition-colors ${arrossegant ? "border-brand bg-brand-light/50" : "border-border bg-background"}`}
            >
              <Upload size={20} className="text-text-tertiary" aria-hidden />
              <p className="text-[13px] text-text-primary">Arrossega-hi els fitxers o</p>
              <ActionButton variant="secondary" size="sm" onClick={() => input.current?.click()}>
                Tria fitxers
              </ActionButton>
              <p className="text-[11px] text-text-tertiary">
                PDF, DOCX, TXT o MD · fins a {DOCUMENT_MAX_BYTES / 1024 / 1024} MB cadascun · màxim 10
              </p>
              <input ref={input} type="file" multiple accept={DOCUMENT_EXTENSIONS.join(",")} className="sr-only" onChange={(e) => e.target.files && afegeix(e.target.files)} tabIndex={-1} aria-hidden />
            </div>
            {fitxers.length > 0 && (
              <ul className="mt-8 divide-y divide-border border border-border rounded-small">
                {fitxers.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center gap-8 px-10 py-6">
                    <FileText size={14} className="text-text-tertiary shrink-0" aria-hidden />
                    <span className="flex-1 min-w-0 text-[12px] text-text-primary truncate">{f.name}</span>
                    <span className="text-[11px] tabular-nums text-text-tertiary">{formatMida(f.size)}</span>
                    <IconButton label={`Treu ${f.name}`} onClick={() => setFitxers((prev) => prev.filter((_, k) => k !== i))} size={28}>
                      <X size={13} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-12">
            <Field label="Enllaç" hint="Només es desa l'adreça: per a la IA, enganxa'n també el text.">
              <input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." className={controlCls} />
            </Field>
            <Field label="Títol (opcional)">
              <input value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={200} className={controlCls} />
            </Field>
            <Field label="Text" hint={`${fmtNum(text.length)} / ${fmtNum(MAX_TEXT_ENGANXAT)} caràcters`}>
              <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, MAX_TEXT_ENGANXAT))} rows={7} className={textareaCls} placeholder="Enganxa aquí el text de la notícia, l'entrevista o la publicació" />
            </Field>
          </div>
        )}

        <Field label="Notes (opcional)">
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} className={textareaCls} placeholder="Context, font, fiabilitat..." />
        </Field>

        {error && (
          <p role="alert" className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-small px-10 py-6">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-8">
          <ActionButton variant="secondary" onClick={tanca} disabled={desant}>
            Cancel·la
          </ActionButton>
          <ActionButton onClick={desa} loading={desant} disabled={mode === "FITXERS" ? !fitxers.length : !url.trim() && !text.trim()}>
            {!desant && <Upload size={14} aria-hidden />}
            {mode === "FITXERS" && fitxers.length > 1 ? `Adjunta ${fitxers.length} documents` : "Adjunta"}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}

// ─── Llista ──────────────────────────────────────────────────────────────────

export function SeccioDocuments({ regidorId, onAfegir }: { regidorId: string; onAfegir: () => void }) {
  const { slug, apiBase } = useMunicipi();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useDocumentsRegidor(regidorId);
  const [esborrant, setEsborrant] = useState<DocumentRegidor | null>(null);
  const [ocupat, setOcupat] = useState(false);

  async function esborra() {
    if (!esborrant) return;
    setOcupat(true);
    try {
      const res = await fetch(urlDocument(apiBase, regidorId, esborrant.id), { method: "DELETE" });
      if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || `Error ${res.status}`);
      qc.invalidateQueries({ queryKey: fitxaKey(slug, regidorId, "documents") });
      toast.success("Document esborrat");
      setEsborrant(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No s'ha pogut esborrar");
    } finally {
      setOcupat(false);
    }
  }

  if (q.isLoading) {
    return <div className="h-[160px] bg-surface border border-border rounded-card animate-pulse motion-reduce:animate-none" aria-busy="true" aria-label="Carregant els documents" />;
  }
  if (q.isError || !q.data) return <ErrorCarrega error={q.error} onRetry={() => q.refetch()} loading={q.isFetching} />;
  const { documents, admin } = q.data;

  return (
    <>
      <Bloc
        titol={`Documents adjunts (${documents.length})`}
        subtitol="Currículum, notícies, entrevistes... El seu text també el llegeix l'anàlisi de personalitat."
        accions={
          admin ? (
            <ActionButton size="bar" onClick={onAfegir}>
              <Paperclip size={14} aria-hidden /> Adjunta documents
            </ActionButton>
          ) : undefined
        }
      >
        {!documents.length ? (
          <EmptyState
            compact
            icon={<FileText size={18} />}
            title="Encara no hi ha documents"
            text={admin ? "Adjunta el currículum, notícies o entrevistes per completar la fitxa." : "Els administradors del municipi hi poden adjuntar el currículum, notícies o entrevistes."}
          />
        ) : (
          <ul className="divide-y divide-border">
            {documents.map((d) => (
              <li key={d.id} className="py-10 flex items-start gap-10">
                <span className="w-[32px] h-[32px] rounded-small bg-background border border-border flex items-center justify-center text-text-tertiary shrink-0" aria-hidden>
                  {d.teFitxer ? <FileText size={15} /> : <Link2 size={15} />}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-6">
                    <span className={`inline-flex h-[20px] items-center px-6 rounded-pill text-[10px] font-semibold ${TIPUS_CLS[d.tipus]}`}>{TIPUS_DOCUMENT_REGIDOR_LABEL[d.tipus]}</span>
                    <span className="text-[13px] font-semibold text-text-primary break-words">{d.nom}</span>
                  </div>
                  <p className="mt-2 text-[11px] text-text-tertiary">
                    {[
                      d.data ? dataCurta(d.data) : null,
                      d.mida ? formatMida(d.mida) : null,
                      d.caracters ? `${fmtNum(d.caracters)} caràcters de text` : d.teFitxer ? "sense text llegible" : d.url ? "només enllaç" : null,
                      `afegit ${dataCurta(d.createdAt)}${d.autorNom ? ` per ${d.autorNom}` : ""}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {d.notes && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{d.notes}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {d.url && (
                    <a href={d.url} target="_blank" rel="noopener noreferrer nofollow" aria-label={`Obre l'enllaç de ${d.nom}`} title="Obre l'enllaç" className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background">
                      <ExternalLink size={15} />
                    </a>
                  )}
                  {d.teFitxer && (
                    <a href={urlDocument(apiBase, regidorId, d.id, d.mimeType === "application/pdf")} target={d.mimeType === "application/pdf" ? "_blank" : undefined} rel="noopener" aria-label={`Descarrega ${d.nom}`} title="Descarrega" className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background">
                      <Download size={15} />
                    </a>
                  )}
                  {admin && (
                    <IconButton label={`Esborra ${d.nom}`} tone="danger" size={32} onClick={() => setEsborrant(d)}>
                      <Trash2 size={15} />
                    </IconButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Bloc>

      <Modal open={!!esborrant} onClose={() => !ocupat && setEsborrant(null)} title="Esborrar el document?" subtitle={esborrant?.nom} width={420}>
        <p className="text-[13px] text-text-secondary leading-relaxed">S&apos;esborrarà el document i el seu fitxer. Les anàlisis de personalitat ja fetes no canvien.</p>
        <div className="mt-16 flex justify-end gap-8">
          <ActionButton variant="secondary" onClick={() => setEsborrant(null)} disabled={ocupat}>
            Cancel·la
          </ActionButton>
          <ActionButton variant="danger" onClick={esborra} loading={ocupat}>
            Esborra
          </ActionButton>
        </div>
      </Modal>
    </>
  );
}
