"use client";

/**
 * Editor Markdown amb desat automàtic (debounce + en perdre el focus) i
 * indicador d'estat: "Desant… / Desat fa X / No s'ha pogut desar · Reintentar".
 */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Check, Eye, Loader2, PenLine } from "lucide-react";
import { MarkdownView, Segmented, fa } from "../ui";
import { INPUT } from "../ElementForm";

type Estat = { k: "idle" } | { k: "desant" } | { k: "desat"; at: string } | { k: "error" };

export function useRellotge(ms = 30_000) {
  const [, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function EstatDesat({ estat, onRetry }: { estat: Estat; onRetry: () => void }) {
  useRellotge();
  if (estat.k === "desant") return <span className="inline-flex items-center gap-4 text-[11px] text-text-tertiary" aria-live="polite"><Loader2 size={11} className="animate-spin" aria-hidden />Desant…</span>;
  if (estat.k === "desat") return <span className="inline-flex items-center gap-4 text-[11px] text-text-tertiary" aria-live="polite"><Check size={11} className="text-green-600" aria-hidden />Desat {fa(estat.at)}</span>;
  if (estat.k === "error") {
    return (
      <span className="inline-flex items-center gap-4 text-[11px] text-red-600" role="alert">
        <AlertCircle size={11} aria-hidden />No s&apos;ha pogut desar ·
        <button type="button" onClick={onRetry} className="font-semibold underline hover:no-underline">Reintentar</button>
      </span>
    );
  }
  return null;
}

export function MarkdownAutosave({
  id, valor, onDesar, editable, placeholder, minHeight = 180, maxLength, accions, buit = "Encara no s'ha redactat.",
}: {
  id: string;
  valor: string | null;
  onDesar: (text: string) => Promise<boolean>;
  editable: boolean;
  placeholder?: string;
  minHeight?: number;
  maxLength?: number;
  accions?: ReactNode;
  buit?: string;
}) {
  const [mode, setMode] = useState<"escriure" | "previsualitzar">(editable ? "escriure" : "previsualitzar");
  const [draft, setDraft] = useState(valor ?? "");
  const [estat, setEstat] = useState<Estat>({ k: "idle" });
  const brut = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const darrerDesat = useRef(valor ?? "");

  // Sincronitza amb el servidor quan no hi ha canvis locals pendents
  useEffect(() => {
    if (!brut.current) {
      setDraft(valor ?? "");
      darrerDesat.current = valor ?? "";
    }
  }, [valor]);

  useEffect(() => { if (!editable) setMode("previsualitzar"); }, [editable]);

  const desa = useCallback(async (text: string) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (text === darrerDesat.current) { brut.current = false; return; }
    setEstat({ k: "desant" });
    const ok = await onDesar(text);
    if (ok) {
      darrerDesat.current = text;
      brut.current = false;
      setEstat({ k: "desat", at: new Date().toISOString() });
    } else {
      setEstat({ k: "error" });
    }
  }, [onDesar]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const onChange = (t: string) => {
    setDraft(t);
    brut.current = true;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => desa(t), 1200);
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center gap-8 flex-wrap">
        {editable && (
          <Segmented
            size="xs"
            value={mode}
            onChange={setMode}
            options={[{ key: "escriure", label: "Escriure", icon: PenLine }, { key: "previsualitzar", label: "Previsualitzar", icon: Eye }]}
          />
        )}
        <EstatDesat estat={estat} onRetry={() => desa(draft)} />
        <div className="flex-1" />
        {accions}
      </div>
      {mode === "escriure" && editable ? (
        <div>
          <textarea
            id={id}
            className={`${INPUT} resize-y leading-relaxed`}
            style={{ minHeight }}
            value={draft}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => desa(draft)}
          />
          <div className="flex justify-between mt-3 text-[10px] text-text-tertiary">
            <span>Admet Markdown: **negreta**, _cursiva_, llistes amb -, ## títols</span>
            <span className="tabular-nums">{draft.trim() ? draft.trim().split(/\s+/).length : 0} paraules</span>
          </div>
        </div>
      ) : (
        <div className="border border-border rounded-small px-14 py-12 bg-background/40" style={{ minHeight: Math.min(minHeight, 120) }}>
          <MarkdownView text={draft} empty={buit} />
        </div>
      )}
    </div>
  );
}
