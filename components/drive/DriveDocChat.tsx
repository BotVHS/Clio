"use client";
import { useState, useRef, useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Send, BrainCircuit, Loader2, Sparkles, AlertTriangle } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface DriveDocChatProps {
  nodeId: string;
  nodeName: string;
  hasText: boolean;
  onClose: () => void;
}

export function DriveDocChat({ nodeId, nodeName, hasText, onClose }: DriveDocChatProps) {
  const reduce = useReducedMotion();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Si canvia el document, es reinicia la conversa i es cancel·la la petició en curs
  useEffect(() => {
    setMessages([]);
    setInput("");
    setLoading(false);
    return () => { abortRef.current?.abort(); };
  }, [nodeId]);

  // Close on Escape — en fase de captura i aturant la propagació perquè
  // l'Esc tanqui només el xat i no també el visor/panell que hi ha a sota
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

  async function sendMessage() {
    if (!input.trim() || loading) return;
    const question = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setLoading(true);
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => null);
      if (ctrl.signal.aborted) return;
      if (res.ok && typeof data?.answer === "string") {
        setMessages((prev) => [...prev, { role: "assistant", content: data.answer }]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${data?.error ?? "Resposta no disponible"}` },
        ]);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      setMessages((prev) => [...prev, { role: "assistant", content: "Error de connexió" }]);
    } finally {
      if (abortRef.current === ctrl) setLoading(false);
    }
  }

  function handleSuggestion(s: string) {
    setInput(s);
  }

  const canAsk = hasText && !loading;

  return (
    <DriveSheet
      onClose={onClose}
      zClass="z-[250]"
      widthClass="sm:max-w-[560px]"
      panelClassName="sm:h-[640px]"
      ariaLabel="Xat sobre el document"
      icon={<BrainCircuit size={17} />}
      title="Xat sobre el document"
      subtitle={<span title={nodeName}>{nodeName}</span>}
      footer={
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="flex items-end gap-8"
        >
          <label htmlFor="drive-doc-chat-input" className="sr-only">Pregunta</label>
          <textarea
            id="drive-doc-chat-input"
            data-autofocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
            }}
            rows={1}
            placeholder={hasText ? "Pregunta sobre el document…" : "Cal processar el document amb IA primer"}
            disabled={!canAsk}
            className={`${inputClass} resize-none max-h-[120px] leading-snug`}
          />
          <button
            type="submit"
            disabled={!input.trim() || !canAsk}
            aria-label="Enviar"
            title="Enviar (Enter)"
            className={`${btn.primary} !px-0 w-[40px] shrink-0`}
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </form>
      }
    >
      <div className="flex flex-col min-h-full p-16 gap-12" aria-live="polite">
        {!hasText && (
          <div className="flex items-start gap-8 p-12 bg-amber-50 border border-amber-100 rounded-small text-[12px] text-amber-800 leading-snug">
            <AlertTriangle size={14} className="shrink-0 mt-[1px]" />
            <span>Aquest document no té text extret. Processa&apos;l amb IA primer per poder fer preguntes.</span>
          </div>
        )}
        {messages.length === 0 && hasText && (
          <div className="flex-1 flex flex-col items-center justify-center gap-14 text-center py-24">
            <span className="w-[52px] h-[52px] rounded-full bg-brand-light text-brand flex items-center justify-center">
              <Sparkles size={22} />
            </span>
            <div className="space-y-4">
              <p className="text-[14px] font-semibold text-text-primary">Pregunta el que vulguis</p>
              <p className="text-[12px] text-text-secondary max-w-[300px]">Les respostes es basen només en el contingut d&apos;aquest document.</p>
            </div>
            <div className="flex flex-wrap gap-6 justify-center">
              {[
                "De què tracta?",
                "Quines són les conclusions?",
                "Quins punts importants hi ha?",
              ].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => handleSuggestion(s)}
                  className="min-h-[36px] text-[12px] font-medium px-12 rounded-pill border border-border bg-surface text-text-secondary hover:border-brand/40 hover:text-brand hover:bg-brand-light/50 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <motion.div
            key={i}
            initial={reduce ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className={`flex items-end gap-8 ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {m.role === "assistant" && (
              <span className="w-[26px] h-[26px] rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0" aria-hidden="true">
                <BrainCircuit size={13} />
              </span>
            )}
            <div
              className={`max-w-[82%] rounded-card px-14 py-10 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                m.role === "user"
                  ? "bg-brand text-white rounded-br-[4px]"
                  : m.content.startsWith("Error") ? "bg-red-50 text-red-800 border border-red-100 rounded-bl-[4px]"
                  : "bg-background text-text-primary border border-border rounded-bl-[4px]"
              }`}
            >
              <span className="sr-only">{m.role === "user" ? "Tu: " : "IA: "}</span>
              {m.content}
            </div>
          </motion.div>
        ))}
        {loading && (
          <div className="flex items-end gap-8" role="status" aria-label="La IA està responent">
            <span className="w-[26px] h-[26px] rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0" aria-hidden="true">
              <BrainCircuit size={13} />
            </span>
            <div className="bg-background border border-border rounded-card rounded-bl-[4px] px-14 py-12 flex items-center gap-4">
              {[0, 1, 2].map((d) => (
                <span key={d} className="w-[6px] h-[6px] rounded-full bg-text-tertiary animate-bounce" style={{ animationDelay: `${d * 120}ms` }} />
              ))}
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </DriveSheet>
  );
}
