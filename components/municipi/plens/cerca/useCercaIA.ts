"use client";

/**
 * Cerca IA dels plens: POST {apiBase}/plens/cerca-ia amb resposta NDJSON
 * (una línia JSON per esdeveniment). Es llegeix en streaming i es cancel·la
 * en llançar una altra cerca, en reiniciar o en desmuntar el component.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import type { CercaHit, CercaIaEvent } from "@/lib/municipi-plens-cerca";
import { filtresApi, type FiltresCerca } from "./model";

export type PasIA = "understanding" | "searching" | "interpreting";
export const PASSOS_IA: { id: PasIA; label: string }[] = [
  { id: "understanding", label: "Entenent la consulta" },
  { id: "searching", label: "Cercant als plens" },
  { id: "interpreting", label: "Redactant la resposta" },
];

export interface EstatCercaIA {
  estat: "inicial" | "cercant" | "fet" | "error";
  /** Consulta enviada (la del camp pot haver canviat després) */
  consulta: string;
  pas: PasIA | null;
  pasMsg: string;
  entesa: { intent: string; topics: string[]; searchQuery: string } | null;
  hits: CercaHit[];
  resposta: string | null;
  error: string | null;
  iniciatAt: number | null;
  acabatAt: number | null;
}

const INICIAL: EstatCercaIA = {
  estat: "inicial",
  consulta: "",
  pas: null,
  pasMsg: "",
  entesa: null,
  hits: [],
  resposta: null,
  error: null,
  iniciatAt: null,
  acabatAt: null,
};

export function useCercaIA() {
  const { apiBase } = useMunicipi();
  const [st, setSt] = useState<EstatCercaIA>(INICIAL);
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => () => ctrl.current?.abort(), []);

  const reinicia = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    setSt(INICIAL);
  }, []);

  const cerca = useCallback(
    async (query: string, filtres: FiltresCerca) => {
      const consulta = query.trim();
      if (!consulta) return;
      ctrl.current?.abort();
      const ac = new AbortController();
      ctrl.current = ac;
      setSt({ ...INICIAL, estat: "cercant", consulta, pas: "understanding", pasMsg: "Entenent la consulta…", iniciatAt: Date.now() });

      const aplica = (ev: CercaIaEvent) => {
        setSt((s) => {
          switch (ev.type) {
            case "step":
              return { ...s, pas: ev.step, pasMsg: ev.msg || s.pasMsg };
            case "understood":
              return { ...s, entesa: { intent: ev.intent, topics: ev.topics ?? [], searchQuery: ev.searchQuery } };
            case "hits":
              return { ...s, hits: ev.hits ?? [] };
            case "done":
              return { ...s, estat: "fet", pas: null, hits: ev.hits ?? s.hits, resposta: ev.answer ?? "", acabatAt: Date.now() };
            case "error":
              return { ...s, estat: "error", pas: null, error: ev.msg || "Error desconegut", acabatAt: Date.now() };
            default:
              return s;
          }
        });
      };

      try {
        const f = filtresApi(filtres);
        const res = await fetch(`${apiBase}/plens/cerca-ia`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.keys(f).length ? { query: consulta, filtres: f } : { query: consulta }),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) {
          const d = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(d.error || `Error ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let acabat = false;
        const processa = (line: string) => {
          if (!line.trim()) return;
          try {
            const ev = JSON.parse(line) as CercaIaEvent;
            if (ev.type === "done" || ev.type === "error") acabat = true;
            aplica(ev);
          } catch {
            /* línia malformada: s'ignora */
          }
        };
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          lines.forEach(processa);
        }
        buf += decoder.decode();
        processa(buf);
        if (!acabat && !ac.signal.aborted) {
          aplica({ type: "error", msg: "La connexió s'ha tallat abans d'acabar la resposta." });
        }
      } catch (e) {
        if (ac.signal.aborted) return;
        aplica({ type: "error", msg: e instanceof Error ? e.message : "Error de connexió" });
      } finally {
        if (ctrl.current === ac) ctrl.current = null;
      }
    },
    [apiBase]
  );

  return { ...st, cerca, reinicia };
}
