"use client";

/**
 * Compartir un vídeo exportat amb la Web Share API nivell 2
 * (`navigator.share({ files })`): a mòbil obre Instagram, TikTok, WhatsApp...
 *
 * El fitxer s'ha de descarregar abans de compartir i alguns navegadors (Safari)
 * exigeixen que `share()` es cridi dins d'un gest de l'usuari recent. Per això
 * el hook té dos passos: el primer toc prepara el fitxer i ho intenta; si el
 * navegador ja no considera el gest «recent», el botó passa a «Toca per
 * compartir» i el segon toc comparteix a l'instant.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export function potCompartirFitxers(): boolean {
  if (typeof navigator === "undefined") return false;
  return typeof navigator.canShare === "function" && typeof navigator.share === "function";
}

export type EstatCompartir = "inactiu" | "preparant" | "llest" | "compartit" | "error";

export function useCompartirVideo() {
  const [estat, setEstat] = useState<EstatCompartir>("inactiu");
  const [suportat, setSuportat] = useState(false);
  const fitxer = useRef<{ url: string; file: File } | null>(null);

  useEffect(() => setSuportat(potCompartirFitxers()), []);

  const comparteix = useCallback(async (url: string, nom: string, titol?: string, text?: string) => {
    try {
      let file = fitxer.current?.url === url ? fitxer.current.file : null;
      if (!file) {
        setEstat("preparant");
        const res = await fetch(url, { credentials: "same-origin" });
        if (!res.ok) throw new Error(`Error ${res.status}`);
        const blob = await res.blob();
        file = new File([blob], nom, { type: blob.type || "video/mp4" });
        fitxer.current = { url, file };
      }
      const dades: ShareData = { files: [file], title: titol, text };
      if (!navigator.canShare?.(dades)) {
        setEstat("error");
        return "nosuportat" as const;
      }
      try {
        await navigator.share(dades);
        setEstat("compartit");
        return "compartit" as const;
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          setEstat("llest");
          return "cancel" as const;
        }
        if (e instanceof DOMException && e.name === "NotAllowedError") {
          // El gest de l'usuari ha caducat mentre es descarregava: cal un segon toc
          setEstat("llest");
          return "cal-toc" as const;
        }
        throw e;
      }
    } catch {
      setEstat("error");
      return "error" as const;
    }
  }, []);

  return { suportat, estat, comparteix };
}

/** Descàrrega amb `<a download>` (a iOS antic s'obre en una pestanya nova). */
export function descarregaUrl(url: string, nom: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
