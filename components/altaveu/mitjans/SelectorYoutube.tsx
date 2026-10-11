"use client";

/**
 * Importa un vídeo de YouTube com a recurs (docs/altaveu/v2-pla.md §8, §11.4):
 * enganxar l'enllaç, previsualització amb l'iframe `youtube-nocookie` i, si es
 * vol, entrada i sortida (màxim 30 min). Requereix `altaveu.youtube`, excepte
 * els plens municipals (el servidor els desvia pel camí del ple).
 */

import { useMemo, useState } from "react";
import type { RecursDetall } from "@/lib/altaveu/api";
import { missatgeError, useMutacionsRecursos } from "./api";
import { TEMA, durada, llegeixTemps, type Tema } from "./comuns";

/** Id d'un vídeo de YouTube (mateixa lògica que lib/altaveu/fonts/youtube.ts). */
export function idYoutube(url: string): { id: string; t: number | null } | null {
  const s = url.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return { id: s, t: null };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  const host = u.hostname.replace(/^(www|m|music)\./, "");
  let id: string | null = null;
  if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") id = u.pathname === "/watch" ? u.searchParams.get("v") : /^\/(?:shorts|live|embed|v)\/([^/?#]+)/.exec(u.pathname)?.[1] ?? null;
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const tt = u.searchParams.get("t") ?? u.searchParams.get("start");
  let t: number | null = null;
  if (tt) {
    if (/^\d+$/.test(tt)) t = Number(tt);
    else {
      const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(tt);
      if (m?.[0]) t = Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
    }
  }
  return { id, t };
}

export function SelectorYoutube({
  tema,
  espaiSlug,
  projecteId,
  onCreat,
  className = "",
}: {
  tema: Tema;
  espaiSlug?: string | null;
  projecteId?: string | null;
  onCreat?: (recurs: RecursDetall) => void;
  className?: string;
}) {
  const t = TEMA[tema];
  const { crear } = useMutacionsRecursos();
  const [url, setUrl] = useState("");
  const [entrada, setEntrada] = useState("");
  const [sortida, setSortida] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fet, setFet] = useState<string | null>(null);
  const yt = useMemo(() => idYoutube(url), [url]);
  const a = entrada.trim() ? llegeixTemps(entrada) : null;
  const b = sortida.trim() ? llegeixTemps(sortida) : null;
  const ambInterval = a !== null || b !== null;
  const intervalValid = !ambInterval || (a !== null && b !== null && b - a >= 1 && b - a <= 1800);
  const inici = a ?? yt?.t ?? 0;

  async function importa() {
    if (!yt || !intervalValid) return;
    setError(null);
    setFet(null);
    try {
      const r = await crear.mutateAsync({
        origen: { tipus: "YOUTUBE", url: `https://www.youtube.com/watch?v=${yt.id}`, ...(ambInterval ? { inici: a!, fi: b! } : {}) },
        ...(espaiSlug ? { espaiSlug } : {}),
        ...(projecteId ? { projecteId } : {}),
      });
      setFet(r.reutilitzat ? "Ja era als mitjans" : "Afegit als mitjans");
      setUrl("");
      setEntrada("");
      setSortida("");
      onCreat?.(r.recurs);
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut importar"));
    }
  }

  const etiqueta = `text-[11px] ${t.text2}`;
  return (
    <div className={`space-y-8 ${className}`}>
      <input
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => (setUrl(e.target.value), setFet(null), setError(null))}
        placeholder="Enganxa un enllaç de YouTube"
        aria-label="Enllaç de YouTube"
        className={`${t.camp} ${t.focus} w-full`}
      />
      {url.trim() && !yt && <p className={`text-[11px] ${t.error}`}>No és un enllaç de YouTube</p>}
      {yt && (
        <>
          <div className="relative w-full aspect-video rounded-[4px] overflow-hidden bg-black">
            <iframe
              key={`${yt.id}-${Math.floor(inici)}`}
              src={`https://www.youtube-nocookie.com/embed/${yt.id}?start=${Math.floor(inici)}&rel=0&modestbranding=1`}
              title="Previsualització de YouTube"
              allow="encrypted-media; picture-in-picture"
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 w-full h-full"
            />
          </div>
          <div className="grid grid-cols-[64px_1fr] gap-x-8 gap-y-6 items-center">
            <label htmlFor="yt-entrada" className={etiqueta}>
              Entrada
            </label>
            <input id="yt-entrada" value={entrada} onChange={(e) => setEntrada(e.target.value)} placeholder="0:00" className={`${t.camp} ${t.focus} font-mono tabular-nums w-[96px]`} />
            <label htmlFor="yt-sortida" className={etiqueta}>
              Sortida
            </label>
            <input id="yt-sortida" value={sortida} onChange={(e) => setSortida(e.target.value)} placeholder="Tot el vídeo" className={`${t.camp} ${t.focus} font-mono tabular-nums w-[96px]`} />
          </div>
          <div className="flex items-center gap-8">
            <span className={`flex-1 text-[11px] font-mono tabular-nums ${intervalValid ? t.text3 : t.error}`}>
              {ambInterval ? (intervalValid ? durada(b! - a!) : a !== null && b !== null && b - a > 1800 ? "màxim 30:00" : "interval no vàlid") : "màxim 30:00"}
            </span>
            <button type="button" onClick={importa} disabled={!intervalValid || crear.isPending} className={`${t.primari} ${t.focus}`}>
              {crear.isPending ? "Important…" : "Importa"}
            </button>
          </div>
          <p className={`text-[11px] ${t.text3}`}>Fes servir només vídeos que tinguis dret a reutilitzar.</p>
        </>
      )}
      {error && (
        <p role="alert" className={`text-[11px] ${t.error}`}>
          {error}
        </p>
      )}
      {fet && (
        <p role="status" className={`text-[11px] ${t.text2}`}>
          {fet}
        </p>
      )}
    </div>
  );
}
