"use client";

/**
 * Participació horària: només el darrer número de la llista numerada a cada hora de control.
 * Mai noms ni números de cens (N-02).
 */

import { useMemo, useState } from "react";
import { CheckCircle2, CloudOff, ShieldCheck, Users } from "lucide-react";
import { DIAD_RUTES } from "@/lib/diad-contracte";
import { useCamp, useCua } from "../ContextCamp";
import { useRellotge } from "../comuns";
import { franjaArribada, nombre, nouClientId, percentatge } from "../format";
import { Avis, BotoCamp, CapcaleraPantalla, EstatBuit, Targeta, useAvisos } from "../ui";

export function Participacio() {
  const { jo, assignacio, mesaTreball } = useCamp();
  const { items, encua } = useCua();
  const { avisa } = useAvisos();
  const ara = useRellotge();
  const [valors, setValors] = useState<Record<string, string>>({});

  const registrats = useMemo(() => {
    const out = new Map<string, { votants: number; pendent: boolean }>();
    if (mesaTreball?.propia) for (const p of assignacio?.participacio ?? []) out.set(p.hora, { votants: p.votants, pendent: false });
    for (const e of items.filter((x) => x.tipus === "participacio" && x.ref?.mesaId === mesaTreball?.id).sort((a, b) => a.actualitzatAt - b.actualitzatAt)) {
      const c = e.cos as { hora: string; votants: number };
      out.set(c.hora, { votants: c.votants, pendent: e.estat !== "ENVIAT" });
    }
    return out;
  }, [assignacio, items, mesaTreball]);

  if (!jo || !assignacio) return null;
  if (!mesaTreball) return <EstatBuit icona={Users} titol="Tria primer la mesa" text="La participació s'envia per mesa." />;

  const hores = jo.eleccio.horesAvanc;
  const electors = mesaTreball.electors;

  const avisosDe = (h: string, v: number): string[] => {
    const out: string[] = [];
    if (electors != null && v > electors) out.push(`Més votants que electors (${nombre(electors)}): comprova el número.`);
    const anteriors = hores.filter((x) => x < h).map((x) => registrats.get(x)?.votants).filter((x): x is number => x != null);
    if (anteriors.some((x) => x > v)) out.push("És inferior al d'una hora anterior.");
    return out;
  };

  const envia = (h: string) => {
    const v = Number(valors[h]);
    if (!Number.isInteger(v) || v < 0) return;
    void encua({
      id: nouClientId("part"),
      tipus: "participacio",
      etiqueta: `Participació de les ${h}`,
      metode: "PUT",
      url: DIAD_RUTES.public.participacio,
      cos: { mesaId: mesaTreball.id, hora: h, votants: v, clientId: nouClientId("p") },
      fusio: `part:${mesaTreball.id}:${h}`,
      ref: { mesaId: mesaTreball.id },
    });
    setValors((x) => ({ ...x, [h]: "" }));
    avisa(`Participació de les ${h}: ${nombre(v)} votants`, { to: "ok" });
  };

  return (
    <>
      <CapcaleraPantalla titol="Participació" subtitol={`Mesa ${mesaTreball.codi}${electors ? ` · ${nombre(electors)} electors` : ""}`} />
      <Avis to="curs" icona={ShieldCheck} titol="Només el número">
        Escriu el darrer número anotat a la llista numerada de votants. Mai noms ni números del cens.
      </Avis>
      <ul className="mt-16 flex flex-col gap-12">
        {hores.map((h) => {
          const r = registrats.get(h);
          const toca = franjaArribada(h, jo.eleccio.data, ara);
          const v = valors[h] ?? "";
          const num = v === "" ? null : Number(v);
          const avisos = num != null && Number.isFinite(num) ? avisosDe(h, num) : [];
          return (
            <li key={h}>
              <Targeta className={toca && !r ? "border-2 border-brand" : ""}>
                <div className="flex items-center justify-between gap-8">
                  <p className="text-[18px] font-bold tabular-nums text-text-primary">{h}</p>
                  {r ? (
                    <span className={`inline-flex items-center gap-4 text-[14px] font-semibold ${r.pendent ? "text-indigo-800" : "text-emerald-800"}`}>
                      {r.pendent ? <CloudOff size={14} aria-hidden="true" /> : <CheckCircle2 size={14} aria-hidden="true" />}
                      {nombre(r.votants)} votants{electors ? ` · ${percentatge(r.votants / electors)}` : ""}
                      {r.pendent ? " · pendent" : ""}
                    </span>
                  ) : (
                    <span className="text-[13px] text-text-secondary">{toca ? "Toca enviar-la" : "Encara no"}</span>
                  )}
                </div>
                {toca && (
                  <form
                    className="mt-10 flex items-end gap-8"
                    onSubmit={(e) => {
                      e.preventDefault();
                      envia(h);
                    }}
                  >
                    <label className="flex min-w-0 flex-1 flex-col gap-4 text-[13px] font-semibold text-text-primary">
                      {r ? "Corregeix el número" : "Darrer número de la llista"}
                      <input
                        inputMode="numeric"
                        pattern="[0-9]*"
                        autoComplete="off"
                        enterKeyHint="send"
                        value={v}
                        onChange={(e) => setValors((x) => ({ ...x, [h]: e.target.value.replace(/\D/g, "").slice(0, 6) }))}
                        aria-describedby={avisos.length ? `av-${h}` : undefined}
                        className="h-[56px] w-full rounded-small border-2 border-text-secondary/40 bg-surface px-12 text-right text-[22px] font-bold tabular-nums focus:border-brand focus:outline-none"
                      />
                    </label>
                    <BotoCamp type="submit" disabled={v === ""}>
                      Envia
                    </BotoCamp>
                  </form>
                )}
                {avisos.length > 0 && (
                  <ul id={`av-${h}`} role="alert" className="mt-6 text-[13px] font-medium text-amber-800">
                    {avisos.map((a) => (
                      <li key={a}>{a}</li>
                    ))}
                  </ul>
                )}
              </Targeta>
            </li>
          );
        })}
      </ul>
    </>
  );
}
