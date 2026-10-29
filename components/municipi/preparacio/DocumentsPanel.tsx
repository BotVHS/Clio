"use client";

/**
 * Documents del projecte: mocions dels altres grups, propostes, informes...
 * Pujada amb arrossegar i deixar anar (o selector), text enganxat, textos i
 * mocions de la Base de Coneixement i, per a cada document, tipus i grup
 * presentador editables.
 */

import { useRef, useState } from "react";
import { AlertCircle, BookOpen, ClipboardPaste, Download, FileText, Loader2, MessagesSquare, Trash2, Upload, X } from "lucide-react";
import { ActionButton, Field, IconButton, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import {
  TIPUS_DOCUMENT_PREPARACIO,
  TIPUS_DOCUMENT_PREPARACIO_LABEL,
  type DocumentPreparacio,
  type GrupBasic,
  type PreparacioDetall,
  type TipusDocumentPreparacio,
} from "@/lib/municipi-preparacio-api";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { errorText, useEnganxaDocument, useEsborraDocument, usePatchDocument, usePujaDocument, urlDocument } from "./usePreparacio";
import { Confirmacio, dataCurta, midaFitxer } from "./ui";
import { SelectorConeixement } from "./SelectorConeixement";
import { SelectorReunions } from "./SelectorReunions";

const EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];
const MAX_BYTES = 25 * 1024 * 1024;

interface Pujada {
  clau: string;
  nom: string;
  estat: "cua" | "pujant" | "error";
  error?: string;
}

export function DocumentsPanel({ p, potEditar }: { p: PreparacioDetall; potEditar: boolean }) {
  const toast = useToast();
  const puja = usePujaDocument(p.id);
  const [tipus, setTipus] = useState<TipusDocumentPreparacio>("MOCIO");
  const [grupId, setGrupId] = useState<string>("");
  const [sobre, setSobre] = useState(false);
  const [pujades, setPujades] = useState<Pujada[]>([]);
  const [enganxa, setEnganxa] = useState(false);
  const [coneixement, setConeixement] = useState(false);
  const { can } = useMunicipi();
  const potConeixement = potEditar && can("coneixement");
  const potReunions = potEditar && can("reunions");
  const [reunions, setReunions] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const pujaFitxers = async (files: File[]) => {
    if (!files.length) return;
    const noms = files.map((f, i) => ({ f, clau: `${Date.now()}-${i}` }));
    const valids: typeof noms = [];
    const rebutjats: Pujada[] = [];
    for (const x of noms) {
      const ext = x.f.name.toLowerCase().slice(x.f.name.lastIndexOf("."));
      if (!EXTENSIONS.includes(ext)) rebutjats.push({ clau: x.clau, nom: x.f.name, estat: "error", error: "Format no admès (PDF, DOCX, TXT o MD)" });
      else if (x.f.size > MAX_BYTES) rebutjats.push({ clau: x.clau, nom: x.f.name, estat: "error", error: "Supera 25 MB" });
      else valids.push(x);
    }
    setPujades((prev) => [...prev, ...rebutjats, ...valids.map((x) => ({ clau: x.clau, nom: x.f.name, estat: "cua" as const }))]);
    let ok = 0;
    for (const x of valids) {
      setPujades((prev) => prev.map((u) => (u.clau === x.clau ? { ...u, estat: "pujant" } : u)));
      try {
        await puja.mutateAsync({ file: x.f, tipus, grupId: grupId || null });
        ok++;
        setPujades((prev) => prev.filter((u) => u.clau !== x.clau));
      } catch (e) {
        setPujades((prev) => prev.map((u) => (u.clau === x.clau ? { ...u, estat: "error", error: errorText(e) } : u)));
      }
    }
    if (ok) toast.success(ok === 1 ? "Document afegit" : `${ok} documents afegits`);
  };

  const grupSel = p.grups.find((g) => g.id === grupId) ?? null;

  return (
    <Seccio
      id="materials-documents"
      titol="Documents i mocions"
      icon={<FileText size={14} />}
      n={p.documents.length}
      subtitol="Mocions dels altres grups, propostes de dictamen, informes tècnics... Indica quin grup presenta cada moció."
      dreta={
        potEditar ? (
          <span className="flex flex-wrap justify-end gap-6">
            {potConeixement && (
              <ActionButton size="sm" variant="secondary" onClick={() => setConeixement(true)}>
                <BookOpen size={12} aria-hidden /> Base de Coneixement
              </ActionButton>
            )}
            {potReunions && (
              <ActionButton size="sm" variant="secondary" onClick={() => setReunions(true)}>
                <MessagesSquare size={12} aria-hidden /> Reunions
              </ActionButton>
            )}
            <ActionButton size="sm" variant="secondary" onClick={() => setEnganxa(true)}>
              <ClipboardPaste size={12} aria-hidden /> Enganxa un text
            </ActionButton>
          </span>
        ) : undefined
      }
    >
      {potEditar && (
        <div className="space-y-10 mb-14">
          <div className="grid gap-10 sm:grid-cols-2">
            <Field label="Tipus dels fitxers que pugis">
              <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusDocumentPreparacio)} className={controlCls}>
                {TIPUS_DOCUMENT_PREPARACIO.map((t) => (
                  <option key={t} value={t}>
                    {TIPUS_DOCUMENT_PREPARACIO_LABEL[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Grup que el presenta">
              <span className="relative block">
                <span className="absolute left-10 top-1/2 -translate-y-1/2 w-[10px] h-[10px] rounded-[2px] pointer-events-none" style={{ backgroundColor: grupSel?.color ?? "#cbd5e1" }} aria-hidden />
                <select value={grupId} onChange={(e) => setGrupId(e.target.value)} className={`${controlCls} pl-28`}>
                  <option value="">Cap / no s&apos;aplica</option>
                  {p.grups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {nomGrupOpcio(g)}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
          </div>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setSobre(true);
            }}
            onDragLeave={() => setSobre(false)}
            onDrop={(e) => {
              e.preventDefault();
              setSobre(false);
              void pujaFitxers(Array.from(e.dataTransfer.files));
            }}
            className={`rounded-card border-2 border-dashed px-16 py-20 text-center transition-colors motion-reduce:transition-none ${
              sobre ? "border-brand bg-brand-light" : "border-border bg-background/60"
            }`}
          >
            <Upload size={20} className={`mx-auto ${sobre ? "text-brand" : "text-text-tertiary"}`} aria-hidden />
            <p className="mt-6 text-[13px] text-text-primary">
              <span className="hidden sm:inline">Arrossega-hi els fitxers o </span>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="font-semibold text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
              >
                <span className="sm:hidden">Tria fitxers</span>
                <span className="hidden sm:inline">tria&apos;ls</span>
              </button>
            </p>
            <p className="mt-2 text-[11px] text-text-tertiary">PDF, DOCX, TXT o MD · màxim 25 MB per fitxer</p>
            <input
              ref={inputRef}
              type="file"
              multiple
              accept={EXTENSIONS.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                void pujaFitxers(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </div>
          {pujades.length > 0 && (
            <ul aria-live="polite" className="space-y-4">
              {pujades.map((u) => (
                <li
                  key={u.clau}
                  className={`flex items-center gap-8 rounded-small border px-10 py-6 text-[12px] ${
                    u.estat === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-indigo-200 bg-indigo-50 text-indigo-800"
                  }`}
                >
                  {u.estat === "error" ? (
                    <AlertCircle size={13} className="shrink-0" aria-hidden />
                  ) : (
                    <Loader2 size={13} className={`shrink-0 ${u.estat === "pujant" ? "animate-spin motion-reduce:animate-none" : "opacity-50"}`} aria-hidden />
                  )}
                  <span className="flex-1 min-w-0 truncate font-medium">{u.nom}</span>
                  <span className="shrink-0">{u.estat === "error" ? u.error : u.estat === "pujant" ? "Pujant i extraient el text…" : "A la cua"}</span>
                  {u.estat === "error" && (
                    <IconButton label="Treu l'avís" size={24} onClick={() => setPujades((prev) => prev.filter((x) => x.clau !== u.clau))}>
                      <X size={12} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {p.documents.length === 0 ? (
        <p className="text-[12px] text-text-tertiary py-6">
          Encara no hi ha cap document. {potEditar ? "Afegeix les mocions dels altres grups perquè la IA les analitzi i et digui què votar." : ""}
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border -mx-14 sm:-mx-16">
          {p.documents.map((d) => (
            <FilaDocument key={d.id} d={d} p={p} potEditar={potEditar} />
          ))}
        </ul>
      )}

      {potEditar && <EnganxaText open={enganxa} onClose={() => setEnganxa(false)} p={p} />}
      {potConeixement && <SelectorConeixement open={coneixement} onClose={() => setConeixement(false)} p={p} />}
      {potReunions && <SelectorReunions open={reunions} onClose={() => setReunions(false)} p={p} />}
    </Seccio>
  );
}

function nomGrupOpcio(g: GrupBasic): string {
  return `${g.sigles ? `${g.sigles} — ${g.nom}` : g.nom}${g.propi ? " (nostre)" : g.govern ? " (govern)" : ""}`;
}

function FilaDocument({ d, p, potEditar }: { d: DocumentPreparacio; p: PreparacioDetall; potEditar: boolean }) {
  const { apiBase } = useMunicipi();
  const toast = useToast();
  const patch = usePatchDocument(p.id);
  const esborra = useEsborraDocument(p.id);
  const [confirma, setConfirma] = useState(false);
  const grup = p.grups.find((g) => g.id === d.grupId) ?? null;

  const canvia = (c: { tipus?: TipusDocumentPreparacio; grupId?: string | null }) =>
    patch.mutate({ docId: d.id, ...c }, { onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) });

  const meta = [
    d.pagines ? `${d.pagines} ${d.pagines === 1 ? "pàgina" : "pàgines"}` : null,
    d.caracters ? `${d.caracters.toLocaleString("ca-ES")} caràcters` : null,
    midaFitxer(d.mida) || null,
    d.teFitxer ? null : "text enganxat",
    dataCurta(d.createdAt),
  ].filter(Boolean);

  return (
    <li className="px-14 sm:px-16 py-10 flex flex-col md:flex-row md:items-center gap-8">
      <div className="flex items-start gap-10 flex-1 min-w-0">
        <span className="w-[32px] h-[32px] rounded-small bg-background border border-border flex items-center justify-center shrink-0" aria-hidden>
          <FileText size={14} className="text-text-tertiary" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-text-primary break-words">{d.nom}</p>
          <p className="text-[11px] text-text-tertiary">{meta.join(" · ")}</p>
          {d.caracters === 0 && (
            <p className="mt-2 inline-flex items-center gap-4 text-[11px] text-amber-800">
              <AlertCircle size={11} aria-hidden /> No s&apos;ha pogut extreure text: la IA no el podrà llegir.
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-6 md:shrink-0 pl-[42px] md:pl-0">
        {potEditar ? (
          <>
            <select
              aria-label={`Tipus de «${d.nom}»`}
              value={d.tipus}
              onChange={(e) => canvia({ tipus: e.target.value as TipusDocumentPreparacio })}
              className={`${controlCls} h-[32px] w-auto text-[12px] pr-28`}
            >
              {TIPUS_DOCUMENT_PREPARACIO.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_DOCUMENT_PREPARACIO_LABEL[t]}
                </option>
              ))}
            </select>
            <span className="relative inline-block">
              <span className="absolute left-8 top-1/2 -translate-y-1/2 w-[9px] h-[9px] rounded-[2px] pointer-events-none" style={{ backgroundColor: grup?.color ?? "#cbd5e1" }} aria-hidden />
              <select
                aria-label={`Grup que presenta «${d.nom}»`}
                value={d.grupId ?? ""}
                onChange={(e) => canvia({ grupId: e.target.value || null })}
                className={`${controlCls} h-[32px] w-auto max-w-[180px] text-[12px] pl-24 pr-28`}
              >
                <option value="">Sense grup</option>
                {p.grups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.sigles || g.nom}
                    {g.propi ? " (nostre)" : ""}
                  </option>
                ))}
              </select>
            </span>
          </>
        ) : (
          <span className="flex flex-wrap items-center gap-8 text-[12px] text-text-secondary">
            <span className="px-8 py-[2px] rounded-pill border border-border bg-background">{TIPUS_DOCUMENT_PREPARACIO_LABEL[d.tipus]}</span>
            {grup && (
              <span className="inline-flex items-center gap-4 font-semibold text-text-primary">
                <span className="w-[9px] h-[9px] rounded-[2px]" style={{ backgroundColor: grup.color }} aria-hidden />
                {grup.sigles || grup.nom}
              </span>
            )}
          </span>
        )}
        {d.teFitxer && (
          <a
            href={urlDocument(apiBase, p.id, d.id)}
            aria-label={`Descarrega «${d.nom}»`}
            title="Descarrega"
            className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Download size={14} aria-hidden />
          </a>
        )}
        {potEditar && (
          <IconButton label={`Elimina «${d.nom}»`} tone="danger" size={32} onClick={() => setConfirma(true)}>
            <Trash2 size={14} />
          </IconButton>
        )}
      </div>
      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Eliminar el document?"
        text={<>S&apos;eliminarà «{d.nom}» del projecte. La IA deixarà de tenir-lo en compte en el proper informe.</>}
        accio="Elimina"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(d.id, {
            onSuccess: () => {
              setConfirma(false);
              toast.success("Document eliminat");
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </li>
  );
}

function EnganxaText({ open, onClose, p }: { open: boolean; onClose: () => void; p: PreparacioDetall }) {
  const toast = useToast();
  const envia = useEnganxaDocument(p.id);
  const [nom, setNom] = useState("");
  const [tipus, setTipus] = useState<TipusDocumentPreparacio>("MOCIO");
  const [grupId, setGrupId] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const grupSel = p.grups.find((g) => g.id === grupId) ?? null;

  const desa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError("Enganxa-hi el text del document.");
    const n = nom.trim() || `${TIPUS_DOCUMENT_PREPARACIO_LABEL[tipus]}${grupSel ? ` (${grupSel.sigles || grupSel.nom})` : ""}`;
    setError(null);
    envia.mutate(
      { nom: n, tipus, text, grupId: grupId || null },
      {
        onSuccess: () => {
          toast.success("Text afegit");
          setNom("");
          setText("");
          setGrupId("");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal open={open} onClose={() => !envia.isPending && onClose()} title="Enganxa el text d'un document" subtitle="Útil quan la moció t'arriba per correu o en un missatge." width={620}>
      <form onSubmit={desa} className="space-y-12" noValidate>
        <Field label="Nom">
          <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} placeholder="P. ex. Moció del grup ERC sobre habitatge" className={controlCls} />
        </Field>
        <div className="grid gap-10 sm:grid-cols-2">
          <Field label="Tipus">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusDocumentPreparacio)} className={controlCls}>
              {TIPUS_DOCUMENT_PREPARACIO.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_DOCUMENT_PREPARACIO_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Grup que el presenta">
            <span className="relative block">
              <span className="absolute left-10 top-1/2 -translate-y-1/2 w-[10px] h-[10px] rounded-[2px] pointer-events-none" style={{ backgroundColor: grupSel?.color ?? "#cbd5e1" }} aria-hidden />
              <select value={grupId} onChange={(e) => setGrupId(e.target.value)} className={`${controlCls} pl-28`}>
                <option value="">Cap / no s&apos;aplica</option>
                {p.grups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {nomGrupOpcio(g)}
                  </option>
                ))}
              </select>
            </span>
          </Field>
        </div>
        <Field label="Text" hint={text ? `${text.length.toLocaleString("ca-ES")} caràcters` : undefined}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={12} maxLength={400_000} className={`${textareaCls} resize-y`} placeholder="Enganxa aquí el text complet…" />
        </Field>
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <ActionButton variant="secondary" onClick={onClose} disabled={envia.isPending}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={envia.isPending}>
            Afegeix el text
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
