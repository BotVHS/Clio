"use client";

/**
 * Camp de comentari amb mencions: «@» obre l'autocompletat amb NOMÉS els
 * usuaris que poden veure el projecte (el servidor ho recalcula, també l'àmbit
 * municipal). En enviar, només compten les mencions que encara són al text.
 */

import { useRef, useState } from "react";
import { consultaMencio, mencionsDelText } from "@/lib/altaveu/colaboracio/regles";
import { FOCUS } from "../ui";
import { useCandidatsMencio } from "./api";

export function CampComentari({
  projecteId,
  enabled,
  placeholder = "Escriu un comentari",
  onEnvia,
  enviant,
  autoFocus,
  etiquetaBoto = "Comenta",
  onCancela,
}: {
  projecteId: string;
  enabled: boolean;
  placeholder?: string;
  onEnvia: (text: string, mencions: string[]) => Promise<boolean | void> | boolean | void;
  enviant?: boolean;
  autoFocus?: boolean;
  etiquetaBoto?: string;
  onCancela?: () => void;
}) {
  const [text, setText] = useState("");
  const [cursor, setCursor] = useState(0);
  const [triats, setTriats] = useState<Array<{ id: string; name: string }>>([]);
  const [idx, setIdx] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);
  const consulta = consultaMencio(text, cursor);
  const cand = useCandidatsMencio(projecteId, consulta?.q ?? "", enabled && !!consulta);
  const opcions = consulta ? cand.data ?? [] : [];

  const tria = (u: { id: string; name: string }) => {
    if (!consulta) return;
    const nou = `${text.slice(0, consulta.inici)}@${u.name} ${text.slice(cursor)}`;
    const pos = consulta.inici + u.name.length + 2;
    setText(nou);
    setTriats((t) => (t.some((x) => x.id === u.id) ? t : [...t, u]));
    setIdx(0);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(pos, pos);
      setCursor(pos);
    });
  };

  const envia = async () => {
    const t = text.trim();
    if (!t || enviant) return;
    const r = await onEnvia(t, mencionsDelText(t, triats));
    if (r !== false) {
      setText("");
      setTriats([]);
    }
  };

  return (
    <div className="relative space-y-6">
      <textarea
        ref={ref}
        value={text}
        autoFocus={autoFocus}
        rows={2}
        maxLength={4000}
        placeholder={placeholder}
        aria-label={placeholder}
        onChange={(e) => {
          setText(e.target.value);
          setCursor(e.target.selectionStart ?? e.target.value.length);
        }}
        onSelect={(e) => setCursor(e.currentTarget.selectionStart ?? 0)}
        onKeyDown={(e) => {
          if (opcions.length && consulta) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIdx((i) => (i + 1) % opcions.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setIdx((i) => (i - 1 + opcions.length) % opcions.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              tria(opcions[Math.min(idx, opcions.length - 1)]);
              return;
            }
          }
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            void envia();
          }
          if (e.key === "Escape" && onCancela) {
            e.preventDefault();
            onCancela();
          }
          e.stopPropagation();
        }}
        className={`w-full px-6 py-4 rounded-[4px] bg-studio-3 border border-studio-line-strong text-[12px] text-studio-text placeholder:text-studio-mute resize-y ${FOCUS}`}
      />
      {consulta && opcions.length > 0 && (
        <ul role="listbox" aria-label="Mencions" className="absolute left-0 right-0 top-full -mt-4 z-20 max-h-[180px] overflow-y-auto rounded-[6px] bg-studio-3 border border-studio-line-strong shadow-[0_6px_20px_rgba(0,0,0,0.45)] py-2">
          {opcions.map((u, i) => (
            <li key={u.id} role="option" aria-selected={i === idx}>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  tria(u);
                }}
                className={`w-full h-24 px-8 text-left text-[12px] truncate ${i === idx ? "bg-studio-4 text-studio-text" : "text-studio-text-2 hover:bg-studio-4"}`}
              >
                {u.name || "Sense nom"}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center gap-6 justify-end">
        {onCancela && (
          <button type="button" onClick={onCancela} className={`h-24 px-8 rounded-[4px] text-[12px] text-studio-text-2 hover:bg-studio-4 ${FOCUS}`}>
            Cancel·la
          </button>
        )}
        <button
          type="button"
          onClick={() => void envia()}
          disabled={!text.trim() || enviant}
          title="Ctrl+Retorn"
          className={`h-24 px-8 rounded-[4px] bg-accent-fill hover:bg-accent-fill-hover text-white text-[12px] font-medium disabled:opacity-40 ${FOCUS}`}
        >
          {etiquetaBoto}
        </button>
      </div>
    </div>
  );
}
