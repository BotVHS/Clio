"use client";
import { useState, useRef, useEffect } from "react";
import { Send, X, BrainCircuit, Loader2 } from "lucide-react";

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

  return (
    <div
      className="fixed inset-0 z-[250] flex items-end justify-center sm:items-center bg-black/50 backdrop-blur-sm p-0 sm:p-16"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-label="Xat sobre el document" className="flex flex-col w-full max-w-lg h-[600px] max-h-[90vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-20 py-14 border-b shrink-0">
          <div className="flex items-center gap-10 min-w-0">
            <BrainCircuit size={16} className="text-brand shrink-0" />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-gray-900">Xat sobre el document</p>
              <p className="text-[11px] text-gray-400 truncate">{nodeName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tancar xat"
            className="p-6 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-16 space-y-12">
          {!hasText && (
            <div className="p-12 bg-amber-50 border border-amber-200 rounded-xl text-[12px] text-amber-700">
              Aquest document no té text extret. Processa&apos;l amb IA primer per poder fer
              preguntes.
            </div>
          )}
          {messages.length === 0 && hasText && (
            <div className="flex flex-col items-center justify-center h-full gap-12 text-center">
              <BrainCircuit size={32} className="text-brand/30" />
              <p className="text-[13px] text-gray-400">
                Fes una pregunta sobre el contingut del document
              </p>
              <div className="flex flex-wrap gap-6 justify-center">
                {[
                  "De què tracta?",
                  "Quines són les conclusions?",
                  "Quins punts importants hi ha?",
                ].map((s) => (
                  <button
                    key={s}
                    onClick={() => handleSuggestion(s)}
                    className="text-[11px] px-10 py-6 rounded-full border border-brand/20 text-brand hover:bg-brand/5 transition-colors"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-14 py-10 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                  m.role === "user"
                    ? "bg-brand text-white rounded-tr-sm"
                    : "bg-gray-100 text-gray-800 rounded-tl-sm"
                }`}
              >
                {m.content}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="bg-gray-100 rounded-2xl rounded-tl-sm px-14 py-10">
                <Loader2 size={14} className="text-gray-400 animate-spin" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="px-16 py-12 border-t shrink-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex gap-8"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={hasText ? "Pregunta sobre el document..." : "Processant IA primer..."}
              disabled={!hasText || loading}
              autoFocus={hasText}
              aria-label="Pregunta"
              className="flex-1 px-12 py-8 bg-gray-50 border border-gray-200 rounded-xl text-[13px] outline-none focus:border-brand/40 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || !hasText}
              aria-label="Enviar"
              className="p-8 bg-brand text-white rounded-xl hover:bg-brand-hover transition-colors disabled:opacity-50"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
