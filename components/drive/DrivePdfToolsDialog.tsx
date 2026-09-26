"use client";

/**
 * Eines PDF del Drive: fusionar, dividir/extreure, girar, imatges → PDF,
 * comprimir (amb pèrdua) i l'escàner de documents (DriveScanner).
 *
 * Es munta des de app/(app)/arxius/page.tsx amb un sol estat `PdfToolRequest`:
 *   - menú contextual: pdfToolEntries(node) → onPdfTool(mode)
 *   - barra de selecció múltiple: <DrivePdfSelectionButtons />
 *   - FAB mòbil: "Escanejar document" → { mode: "escanejar" }
 * El treball real el fa POST /api/drive/pdf/<op> (lib/drive-pdf-jobs); si el
 * servidor l'encua (202), aquí se'n consulta l'estat fins que acaba.
 */

import { useEffect, useRef, useState } from "react";
import {
  Combine, Scissors, RotateCw, Images, Minimize2, GripVertical, ChevronUp, ChevronDown, X, Loader2, AlertTriangle, FileText,
} from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { DriveScanner } from "./DriveScanner";
import type { DriveNode } from "./DriveCard";

export type PdfToolMode = "fusionar" | "dividir" | "rotar" | "imatges-a-pdf" | "comprimir" | "escanejar";
export interface PdfToolRequest {
  mode: PdfToolMode;
  nodes?: DriveNode[];
}

// ─── Helpers de tipus ────────────────────────────────────────────────────────

export function isPdfNode(n: Pick<DriveNode, "tipus" | "mimetype" | "nom">): boolean {
  return n.tipus === "FITXER" && ((n.mimetype ?? "").toLowerCase() === "application/pdf" || /\.pdf$/i.test(n.nom));
}
export function isImageNode(n: Pick<DriveNode, "tipus" | "mimetype" | "nom">): boolean {
  if (n.tipus !== "FITXER") return false;
  const m = (n.mimetype ?? "").toLowerCase();
  if (m === "image/svg+xml" || /\.svg$/i.test(n.nom)) return false;
  return m.startsWith("image/") || /\.(jpe?g|png|webp|gif|tiff?|bmp|avif)$/i.test(n.nom);
}

const TITLES: Record<PdfToolMode, string> = {
  fusionar: "Fusionar PDF",
  dividir: "Dividir o extreure pàgines",
  rotar: "Girar pàgines",
  "imatges-a-pdf": "Imatges a PDF",
  comprimir: "Comprimir PDF",
  escanejar: "Escanejar document",
};
const ICONS: Record<PdfToolMode, React.ElementType> = {
  fusionar: Combine, dividir: Scissors, rotar: RotateCw, "imatges-a-pdf": Images, comprimir: Minimize2, escanejar: FileText,
};

/** Entrades del menú contextual per a un node (buit si no és PDF ni imatge) */
export function pdfToolEntries(node: DriveNode): { mode: PdfToolMode; label: string; icon: React.ElementType }[] {
  if (isPdfNode(node)) {
    return [
      { mode: "dividir", label: "Dividir / extreure pàgines", icon: Scissors },
      { mode: "rotar", label: "Girar pàgines", icon: RotateCw },
      { mode: "comprimir", label: "Comprimir PDF", icon: Minimize2 },
    ];
  }
  if (isImageNode(node)) return [{ mode: "imatges-a-pdf", label: "Convertir a PDF", icon: Images }];
  return [];
}

/** Botons de la barra de selecció múltiple (només si la selecció ho permet) */
export function DrivePdfSelectionButtons({
  nodes, onOpen, className,
}: { nodes: DriveNode[]; onOpen: (req: PdfToolRequest) => void; className: string }) {
  if (nodes.length < 1) return null;
  const allPdfOrImg = nodes.every((n) => isPdfNode(n) || isImageNode(n));
  const anyPdf = nodes.some(isPdfNode);
  const allImg = nodes.every(isImageNode);
  return (
    <>
      {nodes.length >= 2 && allPdfOrImg && anyPdf && (
        <button type="button" onClick={() => onOpen({ mode: "fusionar", nodes })} className={className} title="Fusionar PDF">
          <Combine size={16} aria-hidden /> <span className="hidden sm:inline">Fusionar PDF</span><span className="sr-only sm:hidden">Fusionar PDF</span>
        </button>
      )}
      {allImg && (
        <button type="button" onClick={() => onOpen({ mode: "imatges-a-pdf", nodes })} className={className} title="Imatges a PDF">
          <Images size={16} aria-hidden /> <span className="hidden sm:inline">Imatges a PDF</span><span className="sr-only sm:hidden">Imatges a PDF</span>
        </button>
      )}
    </>
  );
}

// ─── Diàleg ──────────────────────────────────────────────────────────────────

interface DrivePdfToolsDialogProps {
  request: PdfToolRequest;
  /** Carpeta actual (destí de l'escàner) */
  parentId: string | null;
  esCompartit: boolean;
  onClose: () => void;
  /** Resultat creat (per refrescar la llista i la quota) */
  onDone: (info: { count: number; nom?: string; destiAlternatiu?: boolean }) => void;
  onError?: (msg: string) => void;
}

interface OpResult {
  nodes: { id: string; nom: string; mida: string; parentId: string | null }[];
  destiAlternatiu?: boolean;
  midaOriginal?: string;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function stripExt(nom: string) {
  return nom.replace(/\.[^./\\]{1,8}$/, "");
}

export function DrivePdfToolsDialog({ request, parentId, esCompartit, onClose, onDone, onError }: DrivePdfToolsDialogProps) {
  if (request.mode === "escanejar") {
    return <DriveScanner parentId={parentId} esCompartit={esCompartit} onClose={onClose} onDone={onDone} />;
  }
  return <PdfToolsForm request={request} onClose={onClose} onDone={onDone} onError={onError} />;
}

function PdfToolsForm({
  request, onClose, onDone, onError,
}: Pick<DrivePdfToolsDialogProps, "request" | "onClose" | "onDone" | "onError">) {
  const mode = request.mode;
  const [items, setItems] = useState<DriveNode[]>(() => request.nodes ?? []);
  const first = items[0];
  const [nom, setNom] = useState(() => {
    if (!first) return "";
    const b = stripExt(first.nom);
    return mode === "fusionar" ? `${b} (fusionat)` : mode === "imatges-a-pdf" ? (items.length > 1 ? `${b} (imatges)` : b)
      : mode === "rotar" ? `${b} (girat)` : mode === "comprimir" ? `${b} (comprimit)` : b;
  });
  const [rangs, setRangs] = useState("");
  const [splitMode, setSplitMode] = useState<"separar" | "extreure">("extreure");
  const [angle, setAngle] = useState<90 | 180 | 270>(90);
  const [nivell, setNivell] = useState<"baixa" | "mitjana" | "alta">("mitjana");
  const [greyscale, setGreyscale] = useState(false);
  const [busy, setBusy] = useState<null | "enviant" | "processant">(null);
  const [error, setError] = useState<string | null>(null);
  const dragIdx = useRef<number | null>(null);
  const cancelled = useRef(false);
  useEffect(() => () => { cancelled.current = true; }, []);

  const Icon = ICONS[mode];
  const multi = mode === "fusionar" || mode === "imatges-a-pdf";

  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || from === to) return;
    setItems((prev) => {
      const next = prev.slice();
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      return next;
    });
  }

  function buildBody(): Record<string, unknown> {
    const base = { nom: nom.trim() || undefined };
    switch (mode) {
      case "fusionar": return { ...base, nodeIds: items.map((n) => n.id) };
      case "imatges-a-pdf": return { ...base, nodeIds: items.map((n) => n.id), greyscale };
      case "dividir": return { ...base, nodeId: first.id, rangs, mode: splitMode };
      case "rotar": return { ...base, nodeId: first.id, angle, rangs };
      case "comprimir": return { ...base, nodeId: first.id, nivell, greyscale };
      default: return base;
    }
  }

  async function submit() {
    if (!first || busy) return;
    if (mode === "fusionar" && items.length < 2) { setError("Cal almenys dos fitxers"); return; }
    if (mode === "dividir" && splitMode === "extreure" && !rangs.trim()) { setError("Indica quines pàgines vols extreure"); return; }
    setError(null);
    setBusy("enviant");
    try {
      const res = await fetch(`/api/drive/pdf/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBody()),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error((data && data.error) || "No s'ha pogut completar l'operació");
      let result: OpResult | null = res.status === 201 ? (data as OpResult) : null;
      if (res.status === 202 && data?.jobId) {
        setBusy("processant");
        const started = Date.now();
        while (!cancelled.current && Date.now() - started < 30 * 60 * 1000) {
          await sleep(2000);
          const r = await fetch(`/api/drive/pdf/jobs/${encodeURIComponent(data.jobId)}`, { cache: "no-store" });
          const s = await r.json().catch(() => null);
          if (!r.ok) throw new Error((s && s.error) || "S'ha perdut el seguiment de la feina");
          if (s.estat === "fet") { result = s.result as OpResult; break; }
          if (s.estat === "error") throw new Error(s.error || "Error processant el PDF");
        }
        if (cancelled.current) return;
      }
      if (!result) throw new Error("Temps d'espera esgotat");
      onDone({ count: result.nodes.length, nom: result.nodes[0]?.nom, destiAlternatiu: result.destiAlternatiu });
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error";
      setError(msg);
      onError?.(msg);
    } finally {
      if (!cancelled.current) setBusy(null);
    }
  }

  const footer = (
    <div className="flex flex-col gap-8 sm:flex-row sm:items-center sm:justify-end">
      {busy === "processant" && (
        <p className="text-[12px] text-text-secondary sm:mr-auto" aria-live="polite">
          Processant en segon pla… pots tancar aquesta finestra; el fitxer apareixerà a la carpeta.
        </p>
      )}
      <div className="flex gap-8">
        <button type="button" onClick={onClose} className={`${btn.secondary} flex-1 sm:flex-none`}>
          {busy === "processant" ? "Tancar" : "Cancel·lar"}
        </button>
        <button type="button" onClick={submit} disabled={!!busy || !first} className={`${btn.primary} flex-1 sm:flex-none`}>
          {busy && <Loader2 size={14} className="animate-spin" aria-hidden />}
          {mode === "comprimir" ? "Comprimir" : mode === "dividir" ? (splitMode === "extreure" ? "Extreure" : "Dividir") : mode === "rotar" ? "Girar" : "Crear PDF"}
        </button>
      </div>
    </div>
  );

  return (
    <DriveSheet
      onClose={onClose}
      locked={busy === "enviant"}
      icon={<Icon size={17} />}
      title={TITLES[mode]}
      subtitle={multi ? `${items.length} fitxer${items.length !== 1 ? "s" : ""}` : first?.nom}
      widthClass="sm:max-w-[520px]"
      footer={footer}
    >
      <div className="flex flex-col gap-16 px-16 sm:px-20 py-16">
        {multi ? (
          <div>
            <p className="text-[12px] font-medium text-text-secondary mb-6">Ordre de les pàgines (arrossega o fes servir les fletxes)</p>
            <ol className="flex flex-col gap-6 max-h-[320px] overflow-y-auto" aria-label="Fitxers en ordre">
              {items.map((n, i) => (
                <li
                  key={n.id}
                  draggable
                  onDragStart={(e) => { dragIdx.current = i; e.dataTransfer.effectAllowed = "move"; }}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; }}
                  onDrop={(e) => { e.preventDefault(); if (dragIdx.current !== null) move(dragIdx.current, i); dragIdx.current = null; }}
                  className="flex items-center gap-8 p-6 bg-background border border-border rounded-small"
                >
                  <GripVertical size={16} className="text-text-tertiary cursor-grab shrink-0" aria-hidden />
                  <span className="text-[12px] tabular-nums text-text-tertiary w-[18px] text-right shrink-0">{i + 1}</span>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/drive/thumb/${n.id}?w=160`} alt="" loading="lazy" className="w-[36px] h-[46px] object-cover rounded-[4px] bg-surface border border-border shrink-0" />
                  <span className="flex-1 min-w-0 truncate text-[13px] text-text-primary">{n.nom}</span>
                  <button type="button" className={btn.icon} onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Pujar ${n.nom}`}><ChevronUp size={16} /></button>
                  <button type="button" className={btn.icon} onClick={() => move(i, i + 1)} disabled={i === items.length - 1} aria-label={`Baixar ${n.nom}`}><ChevronDown size={16} /></button>
                  <button type="button" className={btn.icon} onClick={() => setItems((p) => p.filter((x) => x.id !== n.id))} disabled={items.length <= 1} aria-label={`Treure ${n.nom}`}><X size={16} /></button>
                </li>
              ))}
            </ol>
          </div>
        ) : first ? (
          <div className="flex items-center gap-12">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/drive/thumb/${first.id}?w=320`} alt="Primera pàgina" className="w-[88px] h-[114px] object-cover rounded-small bg-background border border-border shrink-0" />
            <p className="text-[13px] text-text-secondary min-w-0 break-words">{first.nom}</p>
          </div>
        ) : null}

        {mode === "dividir" && (
          <fieldset className="flex flex-col gap-8">
            <legend className="text-[12px] font-medium text-text-secondary mb-6">Què vols fer?</legend>
            <label className="flex items-start gap-8 text-[13px]">
              <input type="radio" name="split-mode" checked={splitMode === "extreure"} onChange={() => setSplitMode("extreure")} className="mt-2" />
              <span><b className="font-medium">Extreure</b> les pàgines indicades en un sol PDF</span>
            </label>
            <label className="flex items-start gap-8 text-[13px]">
              <input type="radio" name="split-mode" checked={splitMode === "separar"} onChange={() => setSplitMode("separar")} className="mt-2" />
              <span><b className="font-medium">Dividir</b>: un PDF per cada rang (buit = un PDF per pàgina)</span>
            </label>
          </fieldset>
        )}

        {(mode === "dividir" || mode === "rotar") && (
          <label className="flex flex-col gap-6">
            <span className="text-[12px] font-medium text-text-secondary">
              Pàgines {mode === "rotar" || splitMode === "separar" ? "(opcional)" : ""}
            </span>
            <input
              data-autofocus
              className={inputClass}
              value={rangs}
              onChange={(e) => setRangs(e.target.value)}
              placeholder={mode === "rotar" ? "Totes (o p.ex. 1-3,5)" : "p.ex. 1-3,5,8-"}
              inputMode="numeric"
            />
            <span className="text-[11px] text-text-tertiary">Separa amb comes. «8-» vol dir de la 8 fins al final.</span>
          </label>
        )}

        {mode === "rotar" && (
          <div role="radiogroup" aria-label="Angle" className="grid grid-cols-3 gap-8">
            {([90, 180, 270] as const).map((a) => (
              <button
                key={a}
                type="button"
                role="radio"
                aria-checked={angle === a}
                onClick={() => setAngle(a)}
                className={`min-h-[40px] rounded-small border text-[13px] font-medium ${angle === a ? "border-brand bg-brand-light text-brand" : "border-border text-text-primary"}`}
              >
                {a === 90 ? "90° dreta" : a === 180 ? "180°" : "90° esquerra"}
              </button>
            ))}
          </div>
        )}

        {mode === "comprimir" && (
          <>
            <div className="flex gap-8 p-10 rounded-small bg-amber-50 text-amber-800 text-[12px]">
              <AlertTriangle size={16} className="shrink-0 mt-1" aria-hidden />
              <p>
                <b>Compressió amb pèrdua:</b> cada pàgina es converteix en imatge. El text deixarà de ser
                seleccionable (la cerca continuarà funcionant gràcies a l&apos;OCR). L&apos;original no es modifica.
                {first?.mida ? <> Mida actual: {formatBytes(Number(first.mida))}.</> : null}
              </p>
            </div>
            <label className="flex flex-col gap-6">
              <span className="text-[12px] font-medium text-text-secondary">Nivell</span>
              <select className={inputClass} value={nivell} onChange={(e) => setNivell(e.target.value as typeof nivell)}>
                <option value="baixa">Baixa (millor qualitat)</option>
                <option value="mitjana">Mitjana</option>
                <option value="alta">Alta (fitxer més petit)</option>
              </select>
            </label>
          </>
        )}

        {(mode === "comprimir" || mode === "imatges-a-pdf") && (
          <label className="flex items-center gap-8 text-[13px]">
            <input type="checkbox" checked={greyscale} onChange={(e) => setGreyscale(e.target.checked)} />
            Escala de grisos
          </label>
        )}

        {!(mode === "dividir" && splitMode === "separar") && (
          <label className="flex flex-col gap-6">
            <span className="text-[12px] font-medium text-text-secondary">Nom del fitxer nou</span>
            <div className="flex items-center gap-6">
              <input className={inputClass} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={180} />
              <span className="text-[13px] text-text-tertiary">.pdf</span>
            </div>
          </label>
        )}
        {mode === "dividir" && splitMode === "separar" && (
          <label className="flex flex-col gap-6">
            <span className="text-[12px] font-medium text-text-secondary">Prefix dels fitxers nous</span>
            <input className={inputClass} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={180} />
          </label>
        )}

        <p className="text-[11px] text-text-tertiary">El resultat es desa com a fitxer nou al costat de l&apos;original.</p>

        {error && <p role="alert" className="text-[13px] text-red-600">{error}</p>}
      </div>
    </DriveSheet>
  );
}
