"use client";

/** Camps del workspace que es desen sols en perdre el focus, amb indicador d'estat. */

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { controlCls, labelCls, textareaCls } from "@/components/municipi/tauler/ui";

type Estat = "idle" | "desant" | "desat" | "error";

export function CampAutodesa({
  label,
  valor,
  onDesa,
  multiline = false,
  rows = 3,
  placeholder,
  hint,
  maxLength,
  disabled,
  type = "text",
}: {
  label: string;
  valor: string | null;
  onDesa: (v: string | null) => Promise<boolean>;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  hint?: React.ReactNode;
  maxLength?: number;
  disabled?: boolean;
  type?: "text" | "date";
}) {
  const id = useId();
  const [text, setText] = useState(valor ?? "");
  const [estat, setEstat] = useState<Estat>("idle");
  const brut = useRef(false);
  useEffect(() => {
    if (!brut.current) setText(valor ?? "");
  }, [valor]);

  const desa = async () => {
    const net = type === "date" ? text : text.trim();
    if ((net || null) === (valor || null)) {
      brut.current = false;
      return;
    }
    setEstat("desant");
    const ok = await onDesa(net || null);
    brut.current = !ok;
    setEstat(ok ? "desat" : "error");
    if (ok) window.setTimeout(() => setEstat((e) => (e === "desat" ? "idle" : e)), 2000);
  };

  const comu = {
    id,
    value: text,
    disabled,
    placeholder,
    maxLength,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      brut.current = true;
      setText(e.target.value);
    },
    onBlur: () => void desa(),
  };

  return (
    <div className="min-w-0">
      <div className="flex items-center gap-8">
        <label htmlFor={id} className={`${labelCls} flex-1`}>
          {label}
        </label>
        <span className="mb-5 text-[11px] min-h-[16px]" aria-live="polite">
          {estat === "desant" && (
            <span className="inline-flex items-center gap-3 text-text-tertiary">
              <Loader2 size={11} className="animate-spin motion-reduce:animate-none" aria-hidden /> Desant…
            </span>
          )}
          {estat === "desat" && (
            <span className="inline-flex items-center gap-3 text-emerald-700">
              <Check size={11} aria-hidden /> Desat
            </span>
          )}
          {estat === "error" && (
            <button type="button" onClick={() => void desa()} className="inline-flex items-center gap-3 text-red-700 font-semibold hover:underline">
              <AlertCircle size={11} aria-hidden /> No desat · reintenta
            </button>
          )}
        </span>
      </div>
      {multiline ? (
        <textarea {...comu} rows={rows} className={`${textareaCls} resize-y`} />
      ) : (
        <input {...comu} type={type} className={controlCls} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
      )}
      {hint && <span className="block mt-4 text-[11px] text-text-tertiary">{hint}</span>}
    </div>
  );
}
