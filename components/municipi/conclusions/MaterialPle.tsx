"use client";

/**
 * Pestanya «Material del ple»: ple de Clio vinculat, documents del ple celebrat
 * (pujada amb arrossegar i deixar anar o text enganxat), notes de l'equip per a
 * la IA i els dos camins per generar les conclusions.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  ClipboardPaste,
  Download,
  FileText,
  Link2,
  Loader2,
  NotebookPen,
  Trash2,
  Unlink,
  Upload,
  Video,
  X,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, Modal, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import { Confirmacio, Xip, dataCurta, midaFitxer, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import {
  TIPUS_DOCUMENT_CONCLUSIONS,
  TIPUS_DOCUMENT_CONCLUSIONS_LABEL,
  type ConclusionsDetall,
  type DocumentConclusions,
  type TipusDocumentConclusions,
} from "@/lib/municipi-conclusions-api";
import {
  errorText,
  useEnganxaDocumentConclusions,
  useEsborraDocumentConclusions,
  usePatchConclusions,
  usePatchDocumentConclusions,
  usePujaDocumentConclusions,
  urlDocumentConclusions,
} from "./useConclusions";
import { PanellApp, PanellMcp, Passos } from "./Guia";

const EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];
const MAX_BYTES = 25 * 1024 * 1024;

export function MaterialPle({
  d,
  potEditar,
  enCurs,
  onGenera,
  generantPeticio,
  onVeure,
}: {
  d: ConclusionsDetall;
  potEditar: boolean;
  enCurs: boolean;
  onGenera: () => void;
  generantPeticio: boolean;
  onVeure: () => void;
}) {
  const nMaterial = d.documents.length + (d.ple ? 1 : 0) + (d.notes?.trim() ? 1 : 0);
  const mcpPrincipal = !d.model;
  return (
    <div className="space-y-16">
      <Passos d={d} nMaterial={nMaterial} enCurs={enCurs} />

      {d.conclusions && (
        <div className="flex flex-wrap items-center gap-8 rounded-small border border-emerald-200 bg-emerald-50/60 px-12 py-8 text-[12px] text-emerald-900">
          <span className="flex-1 min-w-[200px]">
            Ja hi ha conclusions ({tempsRelatiu(d.conclusions.createdAt)}). Si afegeixes material nou, regenera-les per tenir-lo en compte.
          </span>
          <ActionButton size="sm" variant="secondary" onClick={onVeure}>
            Veure les conclusions <ArrowRight size={12} aria-hidden />
          </ActionButton>
        </div>
      )}

      <div className="grid gap-16 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        <div className="space-y-16 min-w-0">
          <PleClio d={d} potEditar={potEditar} />
          <DocumentsConclusions d={d} potEditar={potEditar} />
          <Notes d={d} potEditar={potEditar} />
        </div>
        <aside aria-label="Generar les conclusions" className="space-y-16 min-w-0 lg:sticky lg:top-[72px]">
          {mcpPrincipal ? (
            <>
              <PanellMcp d={d} principal />
              <PanellApp d={d} nMaterial={nMaterial} potEditar={potEditar} enCurs={enCurs} onGenera={onGenera} generantPeticio={generantPeticio} />
            </>
          ) : (
            <>
              <PanellApp d={d} nMaterial={nMaterial} potEditar={potEditar} enCurs={enCurs} onGenera={onGenera} generantPeticio={generantPeticio} />
              <PanellMcp d={d} />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

// ─── Ple de Clio ─────────────────────────────────────────────────────────────

function durada(s: number | null): string | null {
  if (!s) return null;
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, "0")} min` : `${m} min`;
}

function PleClio({ d, potEditar }: { d: ConclusionsDetall; potEditar: boolean }) {
  const { basePath } = useMunicipi();
  const toast = useToast();
  const patch = usePatchConclusions(d.preparacioId);
  const [sel, setSel] = useState("");

  const vincula = (pleId: string | null) =>
    patch.mutate(
      { pleId },
      {
        onSuccess: () => {
          toast.success(pleId ? "Ple vinculat" : "Ple desvinculat");
          setSel("");
        },
        onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`),
      }
    );

  const p = d.ple;
  return (
    <Seccio
      id="material-ple"
      titol="Vídeo del ple a Clio"
      icon={<Video size={14} />}
      subtitol="Si el ple s'ha transcrit a Clio, la IA en pot citar les intervencions amb el minut exacte."
    >
      {p ? (
        <div className="rounded-small border border-border bg-background/60 px-12 py-10 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-start gap-8">
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-semibold text-text-primary break-words">{p.titol || "Ple sense títol"}</p>
              <p className="text-[11px] text-text-tertiary">{[p.dataPle ? dataCurta(p.dataPle) : null, durada(p.duradaSegons)].filter(Boolean).join(" · ") || "—"}</p>
              <div className="flex flex-wrap gap-4 mt-6">
                <Xip color={p.teTranscripcio ? "emerald" : "amber"} size="xs">
                  {p.teTranscripcio ? "Transcrit" : "Sense transcripció"}
                </Xip>
                {p.teTranscripcio && (
                  <Xip color={p.parlantsAssignats > 0 ? "emerald" : "amber"} size="xs">
                    {p.parlantsAssignats > 0 ? `${p.parlantsAssignats} parlants identificats` : "Parlants sense identificar"}
                  </Xip>
                )}
              </div>
            </div>
            <div className="flex items-center gap-6 shrink-0">
              <Link
                href={`${basePath}/plens/${encodeURIComponent(p.id)}`}
                className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                Obre el ple <ArrowRight size={12} aria-hidden />
              </Link>
              {potEditar && (
                <IconButton label="Desvincula el ple" size={32} onClick={() => vincula(null)} disabled={patch.isPending} className="border border-border bg-surface">
                  <Unlink size={14} />
                </IconButton>
              )}
            </div>
          </div>
          {p.teTranscripcio && p.parlantsAssignats === 0 && (
            <p className="flex gap-6 text-[11px] text-amber-900">
              <AlertCircle size={12} className="shrink-0 mt-1" aria-hidden />
              Assigna els noms als parlants al ple de Clio perquè la IA pugui atribuir les intervencions als regidors.
            </p>
          )}
          {!p.teTranscripcio && (
            <p className="flex gap-6 text-[11px] text-amber-900">
              <AlertCircle size={12} className="shrink-0 mt-1" aria-hidden />
              Fins que no tingui transcripció, la IA no en podrà llegir el contingut. Mentrestant pots adjuntar l&apos;acta o una transcripció.
            </p>
          )}
        </div>
      ) : d.plensSeleccionables.length === 0 ? (
        <p className="text-[12px] text-text-tertiary py-4">
          No hi ha cap ple a Clio per vincular.{" "}
          <Link href={`${basePath}/plens`} className="font-semibold text-brand hover:underline rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            Puja el vídeo a Plens
          </Link>{" "}
          o adjunta l&apos;acta o la transcripció a sota.
        </p>
      ) : potEditar ? (
        <form
          className="flex flex-col sm:flex-row sm:items-end gap-8"
          onSubmit={(e) => {
            e.preventDefault();
            if (sel) vincula(sel);
          }}
        >
          <Field label="Ple de Clio" className="flex-1">
            <select value={sel} onChange={(e) => setSel(e.target.value)} className={controlCls}>
              <option value="">Tria el ple celebrat…</option>
              {d.plensSeleccionables.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.titol || "Ple sense títol"}
                  {x.dataPle ? ` · ${dataCurta(x.dataPle)}` : ""}
                  {x.teTranscripcio ? "" : " · sense transcripció"}
                </option>
              ))}
            </select>
          </Field>
          <ActionButton type="submit" disabled={!sel} loading={patch.isPending} className="h-[38px]">
            <Link2 size={14} aria-hidden /> Vincula
          </ActionButton>
        </form>
      ) : (
        <p className="text-[12px] text-text-tertiary py-4">Encara no s&apos;ha vinculat cap ple de Clio.</p>
      )}
    </Seccio>
  );
}

// ─── Documents ───────────────────────────────────────────────────────────────

interface Pujada {
  clau: string;
  nom: string;
  estat: "cua" | "pujant" | "error";
  error?: string;
}

/** Tipus deduït del nom del fitxer (si no, el triat al selector) */
function tipusPerNom(nom: string, perDefecte: TipusDocumentConclusions): TipusDocumentConclusions {
  const n = nom.toLowerCase();
  if (/\bacta\b/.test(n)) return "ACTA";
  if (/transcrip/.test(n)) return "TRANSCRIPCIO";
  if (/votaci|resultat/.test(n)) return "VOTACIONS";
  if (/premsa|noticia|notícia|article/.test(n)) return "PREMSA";
  return perDefecte;
}

function DocumentsConclusions({ d, potEditar }: { d: ConclusionsDetall; potEditar: boolean }) {
  const toast = useToast();
  const puja = usePujaDocumentConclusions(d.preparacioId);
  const [tipus, setTipus] = useState<TipusDocumentConclusions>("ACTA");
  const [sobre, setSobre] = useState(false);
  const [pujades, setPujades] = useState<Pujada[]>([]);
  const [enganxa, setEnganxa] = useState(false);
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
        await puja.mutateAsync({ file: x.f, tipus: tipusPerNom(x.f.name, tipus) });
        ok++;
        setPujades((prev) => prev.filter((u) => u.clau !== x.clau));
      } catch (e) {
        setPujades((prev) => prev.map((u) => (u.clau === x.clau ? { ...u, estat: "error", error: errorText(e) } : u)));
      }
    }
    if (ok) toast.success(ok === 1 ? "Document afegit" : `${ok} documents afegits`);
  };

  return (
    <Seccio
      id="material-documents"
      titol="Documents del ple celebrat"
      icon={<FileText size={14} />}
      n={d.documents.length}
      subtitol="Acta, transcripció, resultat de les votacions, notes de l'equip, retalls de premsa…"
      dreta={
        potEditar ? (
          <ActionButton size="sm" variant="secondary" onClick={() => setEnganxa(true)}>
            <ClipboardPaste size={12} aria-hidden /> Enganxa un text
          </ActionButton>
        ) : undefined
      }
    >
      {potEditar && (
        <div className="space-y-10 mb-14">
          <Field label="Tipus dels fitxers que pugis" hint="Si el nom del fitxer conté «acta», «transcripció» o «votacions», el tipus es tria sol.">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusDocumentConclusions)} className={controlCls}>
              {TIPUS_DOCUMENT_CONCLUSIONS.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_DOCUMENT_CONCLUSIONS_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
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
              <span className="hidden sm:inline">Arrossega-hi l&apos;acta o la transcripció o </span>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="font-semibold text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px] min-h-[32px]"
              >
                <span className="sm:hidden">Tria fitxers</span>
                <span className="hidden sm:inline">tria els fitxers</span>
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
                    <IconButton label="Treu l'avís" size={28} onClick={() => setPujades((prev) => prev.filter((x) => x.clau !== u.clau))}>
                      <X size={12} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {d.documents.length === 0 ? (
        <p className="text-[12px] text-text-tertiary py-6">
          Encara no hi ha cap document.{" "}
          {potEditar ? "L'acta o la transcripció són el més útil; el resultat de les votacions permet comparar-les amb les previsions." : ""}
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border -mx-14 sm:-mx-16">
          {d.documents.map((doc) => (
            <FilaDocument key={doc.id} doc={doc} prepId={d.preparacioId} potEditar={potEditar} />
          ))}
        </ul>
      )}

      {potEditar && <EnganxaText open={enganxa} onClose={() => setEnganxa(false)} prepId={d.preparacioId} />}
    </Seccio>
  );
}

function FilaDocument({ doc, prepId, potEditar }: { doc: DocumentConclusions; prepId: string; potEditar: boolean }) {
  const { apiBase } = useMunicipi();
  const toast = useToast();
  const patch = usePatchDocumentConclusions(prepId);
  const esborra = useEsborraDocumentConclusions(prepId);
  const [confirma, setConfirma] = useState(false);

  const meta = [
    doc.pagines ? `${doc.pagines} ${doc.pagines === 1 ? "pàgina" : "pàgines"}` : null,
    doc.caracters ? `${doc.caracters.toLocaleString("ca-ES")} caràcters` : null,
    midaFitxer(doc.mida) || null,
    doc.teFitxer ? null : "text enganxat",
    dataCurta(doc.createdAt),
  ].filter(Boolean);

  return (
    <li className="px-14 sm:px-16 py-10 flex flex-col md:flex-row md:items-center gap-8">
      <div className="flex items-start gap-10 flex-1 min-w-0">
        <span className="w-[32px] h-[32px] rounded-small bg-background border border-border flex items-center justify-center shrink-0" aria-hidden>
          <FileText size={14} className="text-text-tertiary" />
        </span>
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-text-primary break-words">{doc.nom}</p>
          <p className="text-[11px] text-text-tertiary">{meta.join(" · ")}</p>
          {doc.caracters === 0 && (
            <p className="mt-2 inline-flex items-center gap-4 text-[11px] text-amber-800">
              <AlertCircle size={11} aria-hidden /> No s&apos;ha pogut extreure text: la IA no el podrà llegir.
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-6 md:shrink-0 pl-[42px] md:pl-0">
        {potEditar ? (
          <select
            aria-label={`Tipus de «${doc.nom}»`}
            value={doc.tipus}
            onChange={(e) =>
              patch.mutate({ docId: doc.id, tipus: e.target.value as TipusDocumentConclusions }, { onError: (err) => toast.error(`No s'ha pogut desar: ${errorText(err)}`) })
            }
            className={`${controlCls} h-[32px] w-auto text-[12px] pr-28`}
          >
            {TIPUS_DOCUMENT_CONCLUSIONS.map((t) => (
              <option key={t} value={t}>
                {TIPUS_DOCUMENT_CONCLUSIONS_LABEL[t]}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-[12px] text-text-secondary px-8 py-[2px] rounded-pill border border-border bg-background">{TIPUS_DOCUMENT_CONCLUSIONS_LABEL[doc.tipus] ?? doc.tipus}</span>
        )}
        {doc.teFitxer && (
          <a
            href={urlDocumentConclusions(apiBase, prepId, doc.id)}
            aria-label={`Descarrega «${doc.nom}»`}
            title="Descarrega"
            className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            <Download size={14} aria-hidden />
          </a>
        )}
        {potEditar && (
          <IconButton label={`Elimina «${doc.nom}»`} tone="danger" size={32} onClick={() => setConfirma(true)}>
            <Trash2 size={14} />
          </IconButton>
        )}
      </div>
      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Eliminar el document?"
        text={<>S&apos;eliminarà «{doc.nom}». La IA deixarà de tenir-lo en compte en les properes conclusions.</>}
        accio="Elimina"
        loading={esborra.isPending}
        onConfirm={() =>
          esborra.mutate(doc.id, {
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

function EnganxaText({ open, onClose, prepId }: { open: boolean; onClose: () => void; prepId: string }) {
  const toast = useToast();
  const envia = useEnganxaDocumentConclusions(prepId);
  const [nom, setNom] = useState("");
  const [tipus, setTipus] = useState<TipusDocumentConclusions>("TRANSCRIPCIO");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const desa = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError("Enganxa-hi el text.");
    setError(null);
    envia.mutate(
      { nom: nom.trim() || TIPUS_DOCUMENT_CONCLUSIONS_LABEL[tipus], tipus, text },
      {
        onSuccess: () => {
          toast.success("Text afegit");
          setNom("");
          setText("");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={() => !envia.isPending && onClose()}
      title="Enganxa un text del ple"
      subtitle="Una transcripció, el resultat de les votacions, una notícia o les notes preses durant el ple."
      width={620}
    >
      <form onSubmit={desa} className="space-y-12" noValidate>
        <div className="grid gap-10 sm:grid-cols-2">
          <Field label="Tipus">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusDocumentConclusions)} className={controlCls}>
              {TIPUS_DOCUMENT_CONCLUSIONS.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_DOCUMENT_CONCLUSIONS_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nom">
            <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} placeholder={TIPUS_DOCUMENT_CONCLUSIONS_LABEL[tipus]} className={controlCls} />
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

// ─── Notes ───────────────────────────────────────────────────────────────────

function Notes({ d, potEditar }: { d: ConclusionsDetall; potEditar: boolean }) {
  const toast = useToast();
  const patch = usePatchConclusions(d.preparacioId);
  const [text, setText] = useState(d.notes ?? "");
  useEffect(() => setText(d.notes ?? ""), [d.notes]);
  const brut = text !== (d.notes ?? "");

  const desa = () =>
    patch.mutate(
      { notes: text.trim() ? text : null },
      {
        onSuccess: () => toast.success("Notes desades"),
        onError: (e) => toast.error(`No s'han pogut desar: ${errorText(e)}`),
      }
    );

  return (
    <Seccio
      id="material-notes"
      titol="Impressions de l'equip"
      icon={<NotebookPen size={14} />}
      subtitol="El que no surt a l'acta: ambient, reaccions, converses de passadís, què ha funcionat i què no. La IA ho tindrà en compte."
    >
      {potEditar ? (
        <div className="space-y-8">
          <label className="sr-only" htmlFor="conclusions-notes">
            Notes i impressions per a la IA
          </label>
          <textarea
            id="conclusions-notes"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={6}
            maxLength={20_000}
            placeholder="P. ex. El govern ha retirat el punt 5 a última hora. La nostra intervenció sobre habitatge ha tingut ressò; ERC ens ha proposat negociar la moció del mes que ve…"
            className={`${textareaCls} resize-y`}
          />
          <div className="flex flex-wrap items-center justify-end gap-8">
            <span className="mr-auto text-[11px] text-text-tertiary tabular-nums" aria-live="polite">
              {brut ? "Canvis sense desar" : text ? `${text.length.toLocaleString("ca-ES")} caràcters` : ""}
            </span>
            {brut && (
              <ActionButton size="sm" variant="ghost" onClick={() => setText(d.notes ?? "")} disabled={patch.isPending}>
                Descarta
              </ActionButton>
            )}
            <ActionButton size="sm" onClick={desa} disabled={!brut} loading={patch.isPending}>
              Desa les notes
            </ActionButton>
          </div>
        </div>
      ) : d.notes?.trim() ? (
        <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap">{d.notes}</p>
      ) : (
        <p className="text-[12px] text-text-tertiary">Sense notes.</p>
      )}
    </Seccio>
  );
}
