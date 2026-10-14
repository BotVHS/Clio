"use client";

/**
 * Avisos de la coordinació: es marquen com a llegits en obrir-los; els que ho demanen
 * necessiten un «Entesos» (acusament de lectura que veu qui els ha enviat).
 */

import { useEffect, useRef } from "react";
import { AlertOctagon, Bell, CheckCircle2, Info, ListChecks } from "lucide-react";
import { DIAD_RUTES, type AvisCamp } from "@/lib/diad-contracte";
import { useCamp, useCua } from "../ContextCamp";
import { useRellotge } from "../comuns";
import { fa, hora, nouClientId } from "../format";
import { BotoCamp, CapcaleraPantalla, EstatBuit, Pill } from "../ui";

export function Avisos() {
  const { jo } = useCamp();
  const { items, encua } = useCua();
  const ara = useRellotge();
  const marcats = useRef(new Set<string>());

  const locals = new Map<string, { confirmat: boolean }>();
  for (const e of items.filter((x) => x.tipus === "avis-llegit")) {
    const id = e.ref?.avisId;
    if (id) locals.set(id, { confirmat: !!(e.cos as { confirmat?: boolean })?.confirmat || !!locals.get(id)?.confirmat });
  }
  const avisos = jo?.avisos ?? [];

  // Marca com a llegits els que encara no ho estan
  useEffect(() => {
    for (const a of avisos) {
      if (a.llegitAt || locals.has(a.id) || marcats.current.has(a.id)) continue;
      marcats.current.add(a.id);
      void encua({ id: nouClientId("llegit"), tipus: "avis-llegit", etiqueta: "Avís llegit", metode: "POST", url: DIAD_RUTES.public.avisLlegit(a.id), cos: {}, ref: { avisId: a.id } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avisos.map((a) => a.id).join(",")]);

  const confirma = (a: AvisCamp) =>
    void encua({ id: nouClientId("entesos"), tipus: "avis-llegit", etiqueta: "Avís confirmat", metode: "POST", url: DIAD_RUTES.public.avisLlegit(a.id), cos: { confirmat: true }, ref: { avisId: a.id } });

  return (
    <>
      <CapcaleraPantalla titol="Avisos" subtitol="Missatges de la coordinació" />
      {avisos.length === 0 ? (
        <EstatBuit icona={Bell} titol="Cap avís" text="Quan la coordinació enviï un avís a la teva mesa, el veuràs aquí i a l'inici." />
      ) : (
        <ul className="flex flex-col gap-12" aria-live="polite">
          {avisos.map((a) => {
            const confirmat = !!a.confirmatAt || !!locals.get(a.id)?.confirmat;
            const Icona = a.tipus === "ALERTA" ? AlertOctagon : a.tipus === "INSTRUCCIO" ? ListChecks : Info;
            return (
              <li key={a.id} className={`rounded-card border p-14 ${a.tipus === "ALERTA" ? "border-red-200 bg-red-50" : "border-border bg-surface"}`}>
                <div className="flex flex-wrap items-center gap-6">
                  <Pill to={a.tipus === "ALERTA" ? "error" : a.tipus === "INSTRUCCIO" ? "marca" : "curs"} icona={Icona}>
                    {a.tipus === "ALERTA" ? "Alerta" : a.tipus === "INSTRUCCIO" ? "Instrucció" : "Avís"}
                  </Pill>
                  <span className="text-[13px] text-text-secondary">
                    {hora(a.createdAt)} · {fa(a.createdAt, ara)}
                  </span>
                </div>
                <p className="mt-8 whitespace-pre-line text-[15px] text-text-primary">{a.text}</p>
                {a.requereixConfirmacio &&
                  (confirmat ? (
                    <p className="mt-10 flex items-center gap-6 text-[14px] font-semibold text-emerald-800">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      Has confirmat que l&apos;has llegit
                    </p>
                  ) : (
                    <BotoCamp mida="lg" className="mt-10" onClick={() => confirma(a)}>
                      Entesos
                    </BotoCamp>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
