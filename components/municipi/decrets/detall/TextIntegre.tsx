"use client";

/**
 * Text íntegre del decret, plegable, amb cerca dins del text (sense distingir
 * majúscules ni accents), ressaltat de coincidències i navegació entre elles.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Download, FileText } from "lucide-react";
import { SearchInput } from "@/components/municipi/tauler/ui";
import { descarregaText, nomFitxer } from "@/components/municipi/plens/ui";
import { BotoCopia, SECCIONS } from "./comu";

const MAX_COINCIDENCIES = 500;

/** Plega cada unitat UTF-16 a minúscula sense accent conservant la longitud (els índexs coincideixen). */
function plega(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    const f = c.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    out += f.length === 1 ? f : c;
  }
  return out;
}

export function TextIntegre({ text, titol }: { text: string; titol: string }) {
  const [obert, setObert] = useState(false);
  const [q, setQ] = useState("");
  const [actiu, setActiu] = useState(0);
  const contRef = useRef<HTMLDivElement>(null);
  const paraules = useMemo(() => text.trim().split(/\s+/).length, [text]);
  const plegat = useMemo(() => (obert ? plega(text) : ""), [text, obert]);

  const coincidencies = useMemo(() => {
    const agulla = plega(q.trim());
    if (agulla.length < 2 || !plegat) return [] as number[];
    const out: number[] = [];
    let i = plegat.indexOf(agulla);
    while (i >= 0 && out.length < MAX_COINCIDENCIES) {
      out.push(i);
      i = plegat.indexOf(agulla, i + agulla.length);
    }
    return out;
  }, [q, plegat]);
  const llarg = q.trim().length;

  useEffect(() => setActiu(0), [q]);
  useEffect(() => {
    if (!coincidencies.length) return;
    const el = contRef.current?.querySelector<HTMLElement>(`[data-m="${actiu}"]`);
    if (el && contRef.current) {
      const c = contRef.current;
      c.scrollTo({ top: el.offsetTop - c.clientHeight / 3, behavior: "smooth" });
    }
  }, [actiu, coincidencies]);

  const trossos = useMemo(() => {
    if (!coincidencies.length) return [text];
    const out: React.ReactNode[] = [];
    let pos = 0;
    coincidencies.forEach((ini, k) => {
      if (ini > pos) out.push(text.slice(pos, ini));
      out.push(
        <mark key={k} data-m={k} className={`rounded-[2px] px-[1px] ${k === actiu ? "bg-amber-400 text-text-primary ring-2 ring-amber-500" : "bg-amber-100 text-text-primary"}`}>
          {text.slice(ini, ini + llarg)}
        </mark>,
      );
      pos = ini + llarg;
    });
    out.push(text.slice(pos));
    return out;
  }, [text, coincidencies, actiu, llarg]);

  const mou = (d: number) => coincidencies.length && setActiu((a) => (a + d + coincidencies.length) % coincidencies.length);

  return (
    <section id={SECCIONS.text} aria-labelledby="text-integre-titol" className="scroll-mt-[120px] rounded-card border border-border bg-surface shadow-card min-w-0">
      <h3 id="text-integre-titol" className="m-0">
        <button
          type="button"
          onClick={() => setObert((o) => !o)}
          aria-expanded={obert}
          aria-controls="text-integre-cos"
          className="w-full flex items-center gap-10 px-14 sm:px-16 min-h-[52px] text-left rounded-card hover:bg-background/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <span className="w-[28px] h-[28px] rounded-small bg-background border border-border text-text-secondary flex items-center justify-center shrink-0" aria-hidden>
            <FileText size={14} />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-[15px] font-semibold text-text-primary">Text íntegre del decret</span>
            <span className="block text-[12px] text-text-secondary">{paraules.toLocaleString("ca-ES")} paraules{obert ? "" : " · cerca dins del text"}</span>
          </span>
          {obert ? <ChevronUp size={16} className="text-text-tertiary" aria-hidden /> : <ChevronDown size={16} className="text-text-tertiary" aria-hidden />}
        </button>
      </h3>
      {obert && (
        <div id="text-integre-cos" className="border-t border-border">
          <div className="flex flex-wrap items-center gap-8 px-14 sm:px-16 py-10 border-b border-border bg-background/60 print:hidden">
            <SearchInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  mou(e.shiftKey ? -1 : 1);
                } else if (e.key === "Escape") setQ("");
              }}
              placeholder="Cerca dins del text…"
              aria-label="Cerca dins del text del decret"
              wrapperClassName="flex-1 min-w-[180px]"
            />
            <span className="text-[12px] tabular-nums text-text-secondary min-w-[88px]" aria-live="polite">
              {llarg >= 2 ? (coincidencies.length ? `${actiu + 1} de ${coincidencies.length}${coincidencies.length >= MAX_COINCIDENCIES ? "+" : ""}` : "Cap coincidència") : ""}
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => mou(-1)} disabled={!coincidencies.length} aria-label="Coincidència anterior" title="Anterior (Maj+Intro)" className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small text-text-secondary hover:bg-surface hover:text-text-primary disabled:opacity-35">
                <ChevronUp size={15} aria-hidden />
              </button>
              <button type="button" onClick={() => mou(1)} disabled={!coincidencies.length} aria-label="Coincidència següent" title="Següent (Intro)" className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small text-text-secondary hover:bg-surface hover:text-text-primary disabled:opacity-35">
                <ChevronDown size={15} aria-hidden />
              </button>
              <span className="w-[1px] h-[20px] bg-border mx-4" aria-hidden />
              <BotoCopia text={text} label="Copia el text íntegre" />
              <button
                type="button"
                onClick={() => descarregaText(nomFitxer(titol, "txt"), text)}
                aria-label="Descarrega el text (.txt)"
                title="Descarrega el text (.txt)"
                className="w-[32px] h-[32px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:bg-surface hover:text-text-primary"
              >
                <Download size={14} aria-hidden />
              </button>
            </div>
          </div>
          <div ref={contRef} className="relative max-h-[70vh] overflow-y-auto overscroll-contain px-14 sm:px-20 py-14 print:max-h-none print:overflow-visible">
            <p className="text-[13px] text-text-primary leading-[1.7] whitespace-pre-wrap break-words max-w-[72ch]">{trossos}</p>
          </div>
        </div>
      )}
    </section>
  );
}
