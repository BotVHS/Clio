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

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Close on Escape
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  async function sendMessage() {
    if (!input.trim() || loading) return;
    const question = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setLoading(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      if (res.ok) {
        const { answer } = await res.json();
        setMessages((prev) => [...prev, { role: "assistant", content: answer }]);
      } else {
        const err = await res.json();
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${err.error ?? "Resposta no disponible"}` },
        ]);
      }
    } catch {
      setMessages((prev) => [...prev, { role: "assistant", content: "Error de connexió" }]);
    } finally {
      setLoading(false);
    }
  }

  function handleSuggestion(s: string) {
    setInput(s);
  }

  return (
    <div className="fixed inset-0 z-[250] flex items-end justify-center sm:items-center bg-black/50 backdrop-blur-sm p-0 sm:p-16">
      <div className="flex flex-col w-full max-w-lg h-[600px] max-h-[90vh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden">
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
            onClick={onClose}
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
                className={`max-w-[85%] rounded-2xl px-14 py-10 text-[13px] leading-relaxed ${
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
              className="flex-1 px-12 py-8 bg-gray-50 border border-gray-200 rounded-xl text-[13px] outline-none focus:border-brand/40 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading || !hasText}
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
