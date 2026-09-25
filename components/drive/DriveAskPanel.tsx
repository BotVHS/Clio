"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Send, Sparkles, Loader2, AlertTriangle, FileText, RotateCcw } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";

/** Font citada per la resposta (vegeu POST /api/drive/ask). */
export interface DriveAskFont {
  n: number;
  nodeId: string;
  nom: string;
  idx: number;
  fragment: string;
}

interface Turn {
  pregunta: string;
  resposta?: string;
  fonts?: DriveAskFont[];
  error?: string;
}

interface DriveAskPanelProps {
  carpetaId: string;
  carpetaNom: string;
  onClose: () => void;
  /** Obre un fitxer dins la pàgina actual; si no es passa, es navega a /arxius?obrir=<id>. */
  onOpenNode?: (nodeId: string) => void;
}

const MAX_PREGUNTA = 2000;

function openHref(nodeId: string) {
  return `/arxius?obrir=${encodeURIComponent(nodeId)}`;
}

export function DriveAskPanel({ carpetaId, carpetaNom, onClose, onOpenNode }: DriveAskPanelProps) {
  const reduce = useReducedMotion();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [turns, loading]);

  // Canvi de carpeta: es reinicia i es cancel·la la petició en curs
  useEffect(() => {
    setTurns([]);
    setInput("");
    setLoading(false);
    return () => { abortRef.current?.abort(); };
  }, [carpetaId]);

  // Esc tanca només aquest panell (fase de captura)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [onClose]);

  async function ask(preguntaRaw?: string) {
    const pregunta = (preguntaRaw ?? input).trim();
    if (!pregunta || loading) return;
    if (pregunta.length > MAX_PREGUNTA) return;
    setInput("");
    setTurns((prev) => [...prev, { pregunta }]);
    setLoading(true);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const settle = (patch: Partial<Turn>) =>
      setTurns((prev) => prev.map((t, i) => (i === prev.length - 1 ? { ...t, ...patch } : t)));
    try {
      const res = await fetch("/api/drive/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pregunta, carpetaId }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (res.ok && typeof data?.resposta === "string") {
        settle({ resposta: data.resposta, fonts: Array.isArray(data.fonts) ? data.fonts : [] });
      } else {
        settle({ error: data?.error ?? "No s'ha pogut obtenir resposta" });
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      settle({ error: "Error de connexió" });
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }

  function handleOpen(e: React.MouseEvent, nodeId: string) {
    // Clic normal: obre dins la pàgina; amb modificadors, comportament d'enllaç (pestanya nova…)
    if (!onOpenNode || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    onOpenNode(nodeId);
  }

  /** Resposta amb les cites [n] convertides en enllaços al fitxer. */
  function renderResposta(text: string, fonts: DriveAskFont[]) {
    const byN = new Map(fonts.map((f) => [f.n, f]));
    const parts = text.split(/(\[\d{1,3}\])/g);
    return parts.map((part, i) => {
      const m = /^\[(\d{1,3})\]$/.exec(part);
      const font = m ? byN.get(Number(m[1])) : undefined;
      if (!font) return <Fragment key={i}>{part}</Fragment>;
      return (
        <a
          key={i}
          href={openHref(font.nodeId)}
          onClick={(e) => handleOpen(e, font.nodeId)}
          title={`${font.nom} — fragment ${font.idx + 1}`}
          className="inline-flex items-center justify-center min-w-[20px] h-[18px] px-4 mx-[1px] align-[1px] rounded-[5px] bg-brand-light text-brand text-[11px] font-semibold no-underline hover:bg-brand hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          {font.n}
        </a>
      );
    });
  }

  const tooLong = input.trim().length > MAX_PREGUNTA;

  return (
    <DriveSheet
      onClose={onClose}
      zClass="z-[250]"
      widthClass="sm:max-w-[600px]"
      panelClassName="sm:h-[680px]"
      ariaLabel="Preguntar a la carpeta"
      icon={<Sparkles size={17} />}
      title="Preguntar a la carpeta"
      subtitle={<span title={carpetaNom}>{carpetaNom}</span>}
      footer={
        <form
          onSubmit={(e) => { e.preventDefault(); ask(); }}
          className="flex flex-col gap-6"
        >
          <div className="flex items-end gap-8">
            <label htmlFor="drive-ask-input" className="sr-only">Pregunta</label>
            <textarea
              id="drive-ask-input"
              data-autofocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(); }
              }}
              rows={2}
              placeholder="Pregunta sobre els documents d'aquesta carpeta…"
              disabled={loading}
              aria-invalid={tooLong || undefined}
              className={`${inputClass} resize-none max-h-[140px] leading-snug`}
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || tooLong}
              aria-label="Enviar"
              title="Enviar (Enter)"
              className={`${btn.primary} !px-0 w-[40px] shrink-0`}
            >
              {loading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
            </button>
          </div>
          {tooLong && (
            <p className="text-[11px] text-red-600">La pregunta és massa llarga (màxim 2.000 caràcters).</p>
          )}
        </form>
      }
    >
      <div className="flex flex-col min-h-full p-16 gap-16" aria-live="polite">
        {turns.length === 0 && (
          <div className="flex-1 flex flex-col items-center justify-center gap-14 text-center py-24">
            <span className="w-[52px] h-[52px] rounded-full bg-brand-light text-brand flex items-center justify-center">
              <Sparkles size={22} />
            </span>
            <div className="space-y-4">
              <p className="text-[14px] font-semibold text-text-primary">Pregunta als documents de la carpeta</p>
              <p className="text-[12px] text-text-secondary max-w-[340px]">
                Les respostes es basen en el contingut dels fitxers d&apos;aquesta carpeta i les seves subcarpetes, amb cites a les fonts.
              </p>
            </div>
            <div className="flex flex-wrap gap-6 justify-center">
              {["Fes un resum dels documents", "Quines dates o terminis s'hi esmenten?", "Quins acords o conclusions hi ha?"].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setInput(s)}
                  className="min-h-[36px] text-[12px] font-medium px-12 rounded-pill border border-border bg-surface text-text-secondary hover:border-brand/40 hover:text-brand hover:bg-brand-light/50 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {turns.map((t, i) => {
          const pending = !t.resposta && !t.error;
          return (
            <motion.section
              key={i}
              initial={reduce ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="flex flex-col gap-10"
            >
              <div className="self-end max-w-[85%] rounded-card rounded-br-[4px] px-14 py-10 bg-brand text-white text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                <span className="sr-only">Pregunta: </span>{t.pregunta}
              </div>

              {pending && (
                <div className="flex items-center gap-8 text-[12px] text-text-secondary" role="status">
                  <Loader2 size={14} className="animate-spin text-brand" aria-hidden />
                  Cercant als documents i redactant la resposta…
                </div>
              )}

              {t.error && (
                <div className="flex items-start gap-8 p-12 bg-red-50 border border-red-100 rounded-small text-[12px] text-red-800 leading-snug">
                  <AlertTriangle size={14} className="shrink-0 mt-[1px]" aria-hidden />
                  <span className="flex-1">{t.error}</span>
                  {i === turns.length - 1 && !loading && (
                    <button
                      type="button"
                      onClick={() => { setTurns((prev) => prev.slice(0, -1)); ask(t.pregunta); }}
                      className="inline-flex items-center gap-4 shrink-0 font-medium text-red-700 hover:underline"
                    >
                      <RotateCcw size={12} aria-hidden /> Reintentar
                    </button>
                  )}
                </div>
              )}

              {t.resposta && (
                <div className="rounded-card rounded-bl-[4px] px-14 py-12 bg-background border border-border text-[13px] leading-relaxed text-text-primary whitespace-pre-wrap break-words">
                  <span className="sr-only">Resposta: </span>
                  {renderResposta(t.resposta, t.fonts ?? [])}
                </div>
              )}

              {t.fonts && t.fonts.length > 0 && (
                <div className="flex flex-col gap-6">
                  <p className="text-section-label uppercase text-text-tertiary">Fonts</p>
                  <ol className="flex flex-col gap-6">
                    {t.fonts.map((f) => (
                      <li key={f.n}>
                        <a
                          href={openHref(f.nodeId)}
                          onClick={(e) => handleOpen(e, f.nodeId)}
                          className="group flex gap-10 p-10 rounded-small border border-border bg-surface hover:border-brand/40 hover:bg-brand-light/30 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                        >
                          <span className="inline-flex items-center justify-center w-[22px] h-[22px] shrink-0 rounded-[6px] bg-brand-light text-brand text-[11px] font-semibold">
                            {f.n}
                          </span>
                          <span className="flex-1 min-w-0">
                            <span className="flex items-center gap-6 text-[12px] font-medium text-text-primary group-hover:text-brand">
                              <FileText size={13} className="shrink-0 text-text-tertiary" aria-hidden />
                              <span className="truncate">{f.nom}</span>
                            </span>
                            <span className="mt-2 block text-[12px] text-text-secondary leading-snug line-clamp-3">{f.fragment}</span>
                          </span>
                        </a>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </motion.section>
          );
        })}
        <div ref={bottomRef} />
      </div>
    </DriveSheet>
  );
}
