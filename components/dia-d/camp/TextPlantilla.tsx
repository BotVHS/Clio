"use client";

/**
 * Text d'una plantilla (protesta, reclamació…) emplenat amb les dades de la mesa i de la
 * persona, per copiar, compartir o llegir en veu alta al president de la mesa. Les variables
 * que falten es poden escriure aquí mateix; si no, queden com a «________» per omplir a mà.
 */

import { useCallback, useMemo, useState } from "react";
import { Copy, Printer, Share2, Square, Volume2 } from "lucide-react";
import { emplenaPlantilla, emplenaText, plantilla, variablesDeContext, type Idioma } from "@/lib/diad-plantilles";
import { useCamp } from "./ContextCamp";
import { BotoCamp, useAvisos } from "./ui";

/** Variables que només apareixen als fragments del catàleg d'incidències. */
const ETIQUETES_EXTRA: Record<string, string> = {
  h1: "Hora d'inici dels fets (hh:mm)",
  h2: "Hora de fi dels fets (hh:mm)",
  hora: "Hora (hh:mm)",
  candidatura: "Candidatura",
  n: "Número de l'elector a la llista del cens",
  s: "Nombre de sobres",
  v: "Votants anotats a la llista numerada",
  diferencia: "Diferència",
  V: "Votants segons l'acta",
  N: "Vots nuls",
  B: "Vots en blanc",
  sumaCandidatures: "Vots a candidatures",
  suma: "Suma total",
};

export function TextPlantilla({ id, extra = {} }: { id: string; extra?: Record<string, string | null | undefined> }) {
  const { jo, assignacio, mesaTreball, ara } = useCamp();
  const { avisa } = useAvisos();
  const [idioma, setIdioma] = useState<Idioma>("ca");
  const [manuals, setManuals] = useState<Record<string, string>>({});
  const [llegint, setLlegint] = useState(false);
  const p = plantilla(id);

  const vars = useMemo(() => {
    const propia = assignacio?.candidatures.find((c) => c.propia);
    const base = variablesDeContext({
      persona: { nom: jo?.persona?.nom ?? null, rol: assignacio?.rol ?? jo?.persona?.rolPrincipal ?? null },
      candidatura: propia?.nom ?? propia?.sigles ?? null,
      mesa: mesaTreball?.parts ? { ...mesaTreball.parts, municipiNom: mesaTreball.municipiNom } : null,
      colegi: assignacio?.colegi ? { nom: assignacio.colegi.nom, adreca: assignacio.colegi.adreca } : null,
      eleccio: jo ? { nom: jo.eleccio.nom, data: jo.eleccio.data } : null,
      ara: new Date(ara()),
      idioma,
    });
    // Els fragments del catàleg acaben amb punt i la plantilla també n'hi posa: s'evita «fets..»
    const net = Object.fromEntries(
      Object.entries(extra)
        .filter(([, v]) => v != null && v !== "")
        .map(([k, v]) => [k, String(v).trim().replace(/[.\s]+$/, "")])
    ) as Record<string, string>;
    return { ...base, ...net } as Record<string, string | number | null | undefined>;
  }, [jo, assignacio, mesaTreball, ara, idioma, extra]);

  // Dues passades: els valors injectats (p. ex. el fragment d'una incidència) poden portar
  // variables pròpies («Entre les {{h1}} i les {{h2}} h…») que també s'han de poder completar.
  const emplena = useCallback(
    (v: Record<string, string | number | null | undefined>) => {
      const u = emplenaPlantilla(id, v, idioma);
      if (!u) return null;
      const d = emplenaText(u.text, v);
      return { ...u, text: d.text, pendents: [...u.pendents, ...d.pendents.filter((c) => !u.pendents.includes(c))] };
    },
    [id, idioma]
  );
  // Els camps editables surten de les dades automàtiques: no desapareixen mentre s'escriuen
  const editables = useMemo(() => emplena(vars)?.pendents ?? [], [emplena, vars]);

  const r = useMemo(() => emplena({ ...vars, ...Object.fromEntries(Object.entries(manuals).filter(([, v]) => v.trim())) }), [emplena, vars, manuals]);
  if (!p || !r) return <p className="text-[14px] text-text-secondary">Plantilla no disponible.</p>;

  const copia = async () => {
    try {
      await navigator.clipboard.writeText(r.text);
      avisa("Text copiat", { to: "ok" });
    } catch {
      avisa("No s'ha pogut copiar. Mantén premut el text per seleccionar-lo.", { to: "error" });
    }
  };
  const comparteix = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: r.titol, text: r.text });
      } catch {
        /* cancel·lat */
      }
    } else void copia();
  };
  const llegeix = () => {
    if (!("speechSynthesis" in window)) return avisa("Aquest mòbil no pot llegir en veu alta.", { to: "error" });
    if (llegint) {
      window.speechSynthesis.cancel();
      setLlegint(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(r.text.replace(/_{3,}/g, " … "));
    u.lang = idioma === "ca" ? "ca-ES" : "es-ES";
    u.rate = 0.95;
    u.onend = () => setLlegint(false);
    u.onerror = () => setLlegint(false);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
    setLlegint(true);
  };
  const imprimeix = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
    w.document.write(`<!doctype html><html lang="${idioma}"><meta charset="utf-8"><title>${esc(r.titol)}</title><body style="font:15px/1.6 system-ui;margin:32px;white-space:pre-wrap">${esc(r.text)}\n\n—\n\n${esc(r.text)}</body></html>`);
    w.document.close();
    w.print();
  };

  return (
    <div className="flex flex-col gap-12">
      <div className="flex flex-wrap items-center justify-between gap-8">
        <p className="text-[13px] text-text-secondary">
          {p.base}
          {p.termini ? ` · Termini: ${p.termini}` : ""}
        </p>
        <div role="group" aria-label="Idioma del text" className="flex rounded-small border border-border p-2">
          {(["ca", "es"] as Idioma[]).map((i) => (
            <button key={i} type="button" aria-pressed={idioma === i} onClick={() => setIdioma(i)} className={`min-h-[36px] min-w-[44px] rounded-small px-10 text-[13px] font-semibold ${idioma === i ? "bg-brand text-white" : "text-text-secondary"}`}>
              {i === "ca" ? "Català" : "Castellà"}
            </button>
          ))}
        </div>
      </div>

      {editables.length > 0 && (
        <details className="rounded-small border border-border bg-background p-12">
          <summary className="min-h-[32px] cursor-pointer text-[14px] font-semibold text-text-primary">
            Completa {editables.length === 1 ? "1 dada" : `${editables.length} dades`} (opcional)
            {r.pendents.length < editables.length ? ` · ${editables.length - r.pendents.length} fetes` : ""}
          </summary>
          <div className="mt-8 flex flex-col gap-10">
            {editables.map((clau) => {
              const v = p.variables.find((x) => x.clau === clau);
              return (
                <label key={clau} className="flex flex-col gap-4 text-[13px] font-semibold text-text-primary">
                  {v?.etiqueta ?? ETIQUETES_EXTRA[clau] ?? clau}
                  {v?.opcions ? (
                    <select value={manuals[clau] ?? ""} onChange={(e) => setManuals((m) => ({ ...m, [clau]: e.target.value }))} className="min-h-[44px] rounded-small border-2 border-text-secondary/40 bg-surface px-10 text-[15px] font-normal">
                      <option value="">—</option>
                      {v.opcions.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input value={manuals[clau] ?? ""} onChange={(e) => setManuals((m) => ({ ...m, [clau]: e.target.value }))} className="min-h-[44px] rounded-small border-2 border-text-secondary/40 bg-surface px-10 text-[15px] font-normal" />
                  )}
                </label>
              );
            })}
          </div>
        </details>
      )}

      <pre lang={idioma} className="max-h-[360px] overflow-y-auto whitespace-pre-wrap rounded-small border border-border bg-surface p-12 font-sans text-[15px] leading-relaxed text-text-primary">
        {r.text}
      </pre>

      <div className="grid grid-cols-2 gap-8">
        <BotoCamp mida="lg" variant="secundari" icona={Copy} onClick={() => void copia()}>
          Copia
        </BotoCamp>
        <BotoCamp mida="lg" variant="secundari" icona={llegint ? Square : Volume2} onClick={llegeix} aria-pressed={llegint}>
          {llegint ? "Atura" : "Llegeix-la"}
        </BotoCamp>
        <BotoCamp mida="lg" variant="secundari" icona={Share2} onClick={() => void comparteix()}>
          Comparteix
        </BotoCamp>
        <BotoCamp mida="lg" variant="secundari" icona={Printer} onClick={imprimeix}>
          Per duplicat
        </BotoCamp>
      </div>
    </div>
  );
}
