"use client";

/**
 * Després d'una pujada, espera (amb unes poques consultes espaiades) que la IA
 * acabi de processar els fitxers pujats i avisa quan n'hi ha amb una carpeta
 * suggerida (`carpetaSuggeridaId`). Només s'activa on el servidor en calcula
 * (arrel privada o carpeta "Safata"/"Inbox"): la pàgina passa `listUrl` = null
 * a la resta de llocs.
 */

import { useEffect, useRef } from "react";
import type { DriveNode } from "./DriveCard";

/** Retards (ms) de les consultes des del final de la pujada (~2 min en total) */
const POLL_DELAYS = [5_000, 8_000, 12_000, 15_000, 20_000, 30_000, 30_000];
/** Marge per diferències de rellotge client/servidor */
const CLOCK_SKEW_MS = 60_000;

export function useSuggestedFolderNotice({
  uploading,
  finished,
  listUrl,
  onFound,
}: {
  /** Hi ha pujades en curs */
  uploading: boolean;
  /** La tanda de pujades ha acabat amb algun fitxer pujat */
  finished: boolean;
  /** URL del llistat de la carpeta on s'ha pujat (null = no aplica) */
  listUrl: string | null;
  /** Fitxers de la tanda amb carpeta suggerida (es crida com a molt un cop per tanda) */
  onFound: (nodes: DriveNode[]) => void;
}) {
  const startRef = useRef<number | null>(null);
  const onFoundRef = useRef(onFound);
  onFoundRef.current = onFound;

  useEffect(() => {
    if (uploading && startRef.current === null) startRef.current = Date.now();
  }, [uploading]);

  useEffect(() => {
    if (!finished || !listUrl || startRef.current === null) return;
    const since = startRef.current - CLOCK_SKEW_MS;
    startRef.current = null;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let step = 0;
    let idlePolls = 0;

    const isNew = (n: DriveNode) => n.tipus === "FITXER" && !!n.createdAt && Date.parse(n.createdAt) >= since;

    const poll = async () => {
      if (cancelled) return;
      let nodes: DriveNode[] = [];
      try {
        const res = await fetch(listUrl);
        if (res.ok) nodes = await res.json();
      } catch {
        // Silenciar errors de xarxa: es torna a provar
      }
      if (cancelled) return;
      const fresh = Array.isArray(nodes) ? nodes.filter(isNew) : [];
      const pending = fresh.some((n) => n.processatIA === "NO_PROCESSAT" || n.processatIA === "PROCESSANT");
      // La carpeta es calcula en segon pla després del processament: una consulta més
      if (!pending) idlePolls++;
      step++;
      if (idlePolls >= 2 || step >= POLL_DELAYS.length) {
        const found = fresh.filter((n) => n.carpetaSuggeridaId);
        if (found.length) onFoundRef.current(found);
        return;
      }
      timer = setTimeout(poll, POLL_DELAYS[step]);
    };
    timer = setTimeout(poll, POLL_DELAYS[0]);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [finished, listUrl]);
}
