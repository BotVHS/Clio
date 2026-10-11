"use client";

/**
 * Pàgina pública de revisió (G3): reproductor de l'exportació, comentaris amb
 * temps (i rang) signats amb un nom i resum de procedència (G6). Cap dada més
 * del projecte ni del municipi. Pantalla clara, densitat de biblioteca
 * (docs/altaveu/revisio-ui.md §2.6): un sol contenidor i text gris per als estats.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import type { RevisioPublica } from "@/lib/altaveu/api-v3";
import type { ResumProcedenciaPublica } from "@/lib/altaveu/render/procedencia";

type Dades = RevisioPublica & { procedencia: ResumProcedenciaPublica | null };
type Comentari = RevisioPublica["comentaris"][number];

/** m:ss,d (coma decimal) o h:mm:ss per als moments del ple */
function tc(s: number): string {
  const t = Math.max(0, s);
  const m = Math.floor(t / 60);
  const sec = Math.floor(t % 60);
  const d = Math.floor((t * 10) % 10);
  return `${m}:${String(sec).padStart(2, "0")},${d}`;
}
function hms(s: number): string {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 3600)}:${String(Math.floor((t % 3600) / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

const CLAU_NOM = "altaveu-revisio-nom";
const RATIO: Record<string, string> = { "9:16": "9 / 16", "1:1": "1 / 1", "4:5": "4 / 5", "16:9": "16 / 9" };

export function RevisioPublicaClient({ token, inicial }: { token: string; inicial: Dades }) {
  const [dades, setDades] = useState<Dades>(inicial);
  const video = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const [nom, setNom] = useState("");
  const [text, setText] = useState("");
  const [rangInici, setRangInici] = useState<number | null>(null);
  const [respostaA, setRespostaA] = useState<Comentari | null>(null);
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [web, setWeb] = useState("");
  const base = `/api/public/altaveu/revisio/${encodeURIComponent(token)}`;

  // Compta la visita i refresca (comentaris nous de l'equip)
  useEffect(() => {
    try {
      setNom(localStorage.getItem(CLAU_NOM) ?? "");
    } catch {
      /* sense emmagatzematge */
    }
    let viu = true;
    const carrega = (visita: boolean) =>
      fetch(`${base}${visita ? "?visita=1" : ""}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: Dades | null) => {
          if (viu && d) setDades(d);
        })
        .catch(() => null);
    void carrega(true);
    const id = window.setInterval(() => void carrega(false), 60_000);
    return () => {
      viu = false;
      window.clearInterval(id);
    };
  }, [base]);

  const fils = useMemo(() => {
    const arrels = dades.comentaris.filter((c) => !c.pareId).sort((a, b) => a.t - b.t || a.createdAt.localeCompare(b.createdAt));
    return arrels.map((a) => ({ ...a, respostes: dades.comentaris.filter((c) => c.pareId === a.id) }));
  }, [dades.comentaris]);

  const salta = (s: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = s;
    void v.play().catch(() => null);
  };

  const envia = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!nom.trim() || !text.trim() || enviant) return;
    setEnviant(true);
    setError(null);
    const ara = video.current?.currentTime ?? t;
    const cos = respostaA
      ? { nom: nom.trim(), t: respostaA.t, text: text.trim(), pareId: respostaA.id, web }
      : { nom: nom.trim(), t: rangInici ?? ara, tFi: rangInici != null ? ara : null, text: text.trim(), web };
    try {
      const r = await fetch(`${base}/comentaris`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cos) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; comentaris?: Comentari[] };
      if (!r.ok) throw new Error(d.error || "No s'ha pogut enviar el comentari");
      if (d.comentaris) setDades((x) => ({ ...x, comentaris: d.comentaris! }));
      setText("");
      setRangInici(null);
      setRespostaA(null);
      try {
        localStorage.setItem(CLAU_NOM, nom.trim());
      } catch {
        /* res */
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut enviar el comentari");
    } finally {
      setEnviant(false);
    }
  };

  const vertical = dades.format === "9:16" || dades.format === "4:5";
  const [rw, rh] = (RATIO[dades.format] ?? "9 / 16").split("/").map(Number);
  const ampleVideo = `min(100%, calc(78vh * ${rw / rh}))`;

  return (
    <main className="min-h-screen bg-background text-text-primary">
      <header className="h-[48px] px-16 flex items-center gap-12 border-b border-border bg-surface">
        <span className="text-[13px] font-semibold whitespace-nowrap">Revisió de vídeo</span>
        <span className="min-w-0 text-[12px] text-text-tertiary truncate">{dades.titol}</span>
        <span className="ml-auto shrink-0 font-mono tabular-nums text-[11px] text-text-tertiary" title="Data de caducitat de l'enllaç">
          fins al {new Date(dades.caducaAt).toLocaleDateString("ca-ES")}
        </span>
      </header>
      {/* La franja de comentaris ha de tenir l'amplada del vídeo (abans sobresortia pels costats) */}
      <div className={`max-w-[1120px] mx-auto p-16 gap-16 ${vertical ? "grid lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]" : "grid lg:grid-cols-[minmax(0,1fr)_360px]"}`}>
        <section aria-label="Vídeo" className="space-y-8">
          <div className="bg-black rounded-[6px] overflow-hidden mx-auto" style={{ aspectRatio: RATIO[dades.format] ?? "9 / 16", maxHeight: "78vh", width: ampleVideo }}>
            <video ref={video} src={dades.videoUrl} poster={dades.posterUrl ?? undefined} controls playsInline preload="metadata" className="w-full h-full object-contain" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} />
          </div>
          <div className="mx-auto" style={{ width: ampleVideo }}>
            <MarquesComentaris fils={fils} durada={dades.durada} onSalta={salta} />
          </div>
          {dades.procedencia && <Procedencia p={dades.procedencia} />}
        </section>

        <section aria-label="Comentaris" className="bg-surface border border-border rounded-card flex flex-col min-h-[320px]">
          <h2 className="h-[40px] px-12 flex items-center text-[13px] font-semibold border-b border-border">
            Comentaris <span className="ml-6 font-mono tabular-nums text-[12px] font-normal text-text-tertiary">{dades.comentaris.length}</span>
          </h2>
          <ol className="flex-1 overflow-y-auto divide-y divide-border">
            {!fils.length && <li className="px-12 py-16 text-[13px] text-text-secondary">Encara no hi ha comentaris.</li>}
            {fils.map((f) => (
              <li key={f.id} className="px-12 py-10 space-y-6">
                <FilaComentari c={f} onSalta={salta} />
                {f.respostes.map((r) => (
                  <div key={r.id} className="pl-12 border-l border-border">
                    <FilaComentari c={r} onSalta={salta} />
                  </div>
                ))}
                {dades.permetComentaris && (
                  <button type="button" onClick={() => setRespostaA(f)} className="text-[12px] text-text-secondary hover:text-text-primary">
                    Respon
                  </button>
                )}
              </li>
            ))}
          </ol>
          {dades.permetComentaris ? (
            <form onSubmit={envia} className="border-t border-border p-12 space-y-8">
              {respostaA ? (
                <p className="text-[12px] text-text-secondary flex items-center gap-8">
                  Responent a {respostaA.nom} · <span className="font-mono tabular-nums">{tc(respostaA.t)}</span>
                  <button type="button" onClick={() => setRespostaA(null)} className="ml-auto text-text-secondary hover:text-text-primary">
                    Cancel·la
                  </button>
                </p>
              ) : (
                <p className="text-[12px] text-text-secondary flex items-center gap-8">
                  A <span className="font-mono tabular-nums text-text-primary">{rangInici != null ? `${tc(rangInici)}–${tc(t)}` : tc(t)}</span>
                  <button type="button" onClick={() => setRangInici(rangInici == null ? t : null)} className="ml-auto text-text-secondary hover:text-text-primary" title="Marca l'inici d'un tram i atura't al final">
                    {rangInici == null ? "Comença un tram" : "Sense tram"}
                  </button>
                </p>
              )}
              <label className="block">
                <span className="sr-only">El teu nom</span>
                <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} required placeholder="El teu nom" className="w-full h-[32px] px-8 rounded-small border border-border bg-background text-[13px] focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/20" />
              </label>
              <label className="block">
                <span className="sr-only">Comentari</span>
                <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} required rows={3} placeholder="Escriu el comentari" className="w-full px-8 py-6 rounded-small border border-border bg-background text-[13px] resize-y focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/20" />
              </label>
              {/* Parany per a robots: invisible per a les persones */}
              <input value={web} onChange={(e) => setWeb(e.target.value)} name="web" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
              {error && (
                <p role="alert" className="text-[12px] text-red-700">
                  {error}
                </p>
              )}
              <button type="submit" disabled={enviant || !nom.trim() || !text.trim()} className="h-[32px] px-12 rounded-small bg-brand hover:bg-brand-hover text-white text-[13px] font-medium disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:ring-offset-1">
                {enviant ? "Enviant…" : "Envia"}
              </button>
            </form>
          ) : (
            <p className="border-t border-border p-12 text-[12px] text-text-tertiary">Aquest enllaç és només per veure el vídeo.</p>
          )}
        </section>
      </div>
    </main>
  );
}

function FilaComentari({ c, onSalta }: { c: Comentari; onSalta: (t: number) => void }) {
  return (
    <div className="space-y-2">
      <p className="flex items-baseline gap-8 text-[12px]">
        <span className="font-medium text-text-primary truncate">{c.nom}</span>
        {!c.pareId && (
          <button type="button" onClick={() => onSalta(c.t)} className="font-mono tabular-nums text-text-tertiary hover:text-brand" title="Ves a aquest moment">
            {c.tFi != null ? `${tc(c.t)}–${tc(c.tFi)}` : tc(c.t)}
          </button>
        )}
        <span className="ml-auto text-[11px] text-text-tertiary">{new Date(c.createdAt).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })}</span>
      </p>
      <p className="text-[13px] text-text-primary whitespace-pre-wrap break-words">{c.text}</p>
    </div>
  );
}

function MarquesComentaris({ fils, durada, onSalta }: { fils: Array<Comentari>; durada: number | null; onSalta: (t: number) => void }) {
  if (!durada || !fils.length) return null;
  return (
    <div className="relative h-[10px] bg-surface border border-border rounded-[2px]" aria-label="Comentaris al llarg del vídeo">
      {fils.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => onSalta(f.t)}
          title={`${f.nom}: ${f.text.slice(0, 80)}`}
          aria-label={`Comentari de ${f.nom} a ${tc(f.t)}`}
          className="absolute top-0 h-full bg-brand/70 hover:bg-brand rounded-[1px]"
          style={{ left: `${(f.t / durada) * 100}%`, width: f.tFi != null ? `${Math.max(0.5, ((f.tFi - f.t) / durada) * 100)}%` : 3 }}
        />
      ))}
    </div>
  );
}

function Procedencia({ p }: { p: ResumProcedenciaPublica }) {
  return (
    <details className="bg-surface border border-border rounded-card px-12 py-8 text-[12px]">
      <summary className="cursor-pointer text-text-secondary">Procedència</summary>
      <div className="pt-8 space-y-8">
        <ul className="space-y-4">
          {p.fonts.map((f) => (
            <li key={f.descripcio}>
              <span className="text-text-primary">{f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{f.descripcio}</a> : f.descripcio}</span>
              {f.moments.length > 0 && <span className="block font-mono tabular-nums text-[11px] text-text-tertiary">{f.moments.map(([a, b]) => `${hms(a)}–${hms(b)}`).join(" · ")}</span>}
            </li>
          ))}
        </ul>
        {p.avisos.length > 0 && (
          <ul className="space-y-2 text-text-secondary">
            {p.avisos.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        )}
        <p className="text-text-tertiary">Exportat el {new Date(p.exportatAt).toLocaleDateString("ca-ES")}{p.aprovat ? " · aprovat" : ""}</p>
      </div>
    </details>
  );
}
