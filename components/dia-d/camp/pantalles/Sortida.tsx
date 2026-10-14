"use client";

/**
 * Cua d'enviament: què hi ha pendent al mòbil, què s'està enviant (amb progrés) i què ha
 * fallat, amb «Envia ara», «Torna-ho a provar» i «Elimina» (amb confirmació). Inclou el pla C:
 * les xifres de l'acta en un missatge curt per SMS o WhatsApp quan no hi ha dades mòbils.
 */

import { useEffect, useState } from "react";
import { AlertOctagon, ArrowRight, CheckCircle2, CloudOff, Copy, KeyRound, Loader2, MessageCircle, MessageSquareText, RotateCcw, Send, Trash2 } from "lucide-react";
import { useCamp, useCua } from "../ContextCamp";
import { PillSortida, useRellotge } from "../comuns";
import type { ElementSortida } from "../cuaCore";
import { enllacosTelefon, fa, hora, mida } from "../format";
import { llegeixDada } from "../magatzem";
import { missatgeCurt } from "../missatgeCurt";
import { navega } from "../navegacio";
import { Avis, BarraProgres, BotoCamp, CapcaleraPantalla, DialegConfirmacio, EstatBuit, Etiqueta, Targeta, classeBoto, useAvisos } from "../ui";
import { clauEsborrany, valorsDe, type EsborranyActa } from "./Acta";

export function Sortida() {
  const { items, resum, reintenta, elimina, online, sessioCaducada } = useCua();
  const { sessio } = useCamp();
  const ara = useRellotge(15_000);
  const [esborra, setEsborra] = useState<ElementSortida | null>(null);
  const { avisa } = useAvisos();

  const actius = items.filter((e) => e.estat !== "ENVIAT").sort((a, b) => a.creatAt - b.creatAt);
  const enviats = items.filter((e) => e.estat === "ENVIAT").sort((a, b) => (b.enviatAt ?? 0) - (a.enviatAt ?? 0));
  const total = resum.total || 1;

  return (
    <>
      <CapcaleraPantalla titol="Cua d'enviament" subtitol={online ? "Amb connexió" : "Sense connexió"} />

      {(sessio === "SENSE" || sessioCaducada) && (
        <div className="mb-16">
          <Avis to="error" icona={KeyRound} titol="La sessió ha caducat">
            Els elements es mantenen en aquest mòbil. Torna a obrir l&apos;enllaç personal i posa el PIN per enviar-los.
          </Avis>
        </div>
      )}

      <Targeta className="mb-16">
        <div className="grid grid-cols-3 gap-8 text-center" role="status" aria-live="polite">
          <div>
            <p className="text-[24px] font-bold tabular-nums text-indigo-800">{resum.pendents + resum.enviant}</p>
            <p className="text-[12px] text-text-secondary">Pendents</p>
          </div>
          <div>
            <p className={`text-[24px] font-bold tabular-nums ${resum.requereixenAccio ? "text-red-700" : "text-text-primary"}`}>{resum.requereixenAccio}</p>
            <p className="text-[12px] text-text-secondary">Amb error</p>
          </div>
          <div>
            <p className="text-[24px] font-bold tabular-nums text-emerald-800">{resum.enviats}</p>
            <p className="text-[12px] text-text-secondary">Enviats</p>
          </div>
        </div>
        <BarraProgres valor={(resum.enviats / total) * 100} etiqueta="Elements enviats respecte del total" to="ok" gruix={8} className="mt-12" />
        {resum.midaPendent > 0 && <p className="mt-6 text-[13px] text-text-secondary">Queden {mida(resum.midaPendent)} per enviar.</p>}
        {actius.length > 0 && (
          <BotoCamp ample mida="lg" icona={Send} className="mt-12" onClick={() => void reintenta()}>
            Envia-ho tot ara
          </BotoCamp>
        )}
        <p className="mt-8 text-[12px] text-text-secondary">Es reintenta sol cada pocs segons (fins a 5 minuts d&apos;espera) i en recuperar la connexió.</p>
      </Targeta>

      {actius.length === 0 ? (
        <EstatBuit icona={CheckCircle2} titol="Tot enviat" text="No hi ha res pendent en aquest mòbil." />
      ) : (
        <ul className="flex flex-col gap-10" aria-label="Elements pendents">
          {actius.map((e) => (
            <li key={e.id} className={`rounded-card border bg-surface p-12 ${e.estat === "ERROR" || e.estat === "CONFLICTE" ? "border-red-200" : "border-border"}`}>
              <div className="flex items-start gap-10">
                {e.estat === "ENVIANT" ? (
                  <Loader2 size={18} className="mt-2 shrink-0 animate-spin text-sky-700 motion-reduce:animate-none" aria-hidden="true" />
                ) : e.estat === "ERROR" || e.estat === "CONFLICTE" ? (
                  <AlertOctagon size={18} className="mt-2 shrink-0 text-red-700" aria-hidden="true" />
                ) : (
                  <CloudOff size={18} className="mt-2 shrink-0 text-indigo-700" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-text-primary">{e.etiqueta}</p>
                  <p className="text-[12px] text-text-secondary">
                    {hora(e.creatAt)} · {fa(e.creatAt, ara)}
                    {e.mida > 20_000 ? ` · ${mida(e.mida)}` : ""}
                    {e.intents ? ` · ${e.intents} ${e.intents === 1 ? "intent" : "intents"}` : ""}
                  </p>
                  {e.error && e.estat !== "PENDENT" && <p className="mt-4 text-[13px] font-medium text-red-700">{e.error.missatge}</p>}
                  {e.estat === "PENDENT" && e.error && <p className="mt-4 text-[13px] text-text-secondary">Últim intent: {e.error.missatge.toLowerCase()}. Es tornarà a provar {e.properIntentAt > ara ? `d'aquí a ${Math.max(1, Math.round((e.properIntentAt - ara) / 1000))} s` : "ara"}.</p>}
                  {e.dependeixDe && e.estat === "PENDENT" && !e.error && <p className="mt-4 text-[13px] text-text-secondary">S&apos;enviarà després de l&apos;element principal.</p>}
                </div>
                <PillSortida e={e} />
              </div>
              {e.estat === "ENVIANT" && e.multipart?.fitxers.length ? <BarraProgres valor={(e.progres ?? 0) * 100} etiqueta={`Pujada de ${e.etiqueta}`} to="curs" gruix={6} className="mt-10" /> : null}
              {e.estat === "CONFLICTE" && e.error?.code === "JA_OBERTA" && (e.error.cos as { sollicitudId?: string } | null)?.sollicitudId ? (
                <div className="mt-10 flex flex-wrap gap-8">
                  <BotoCamp
                    mida="md"
                    icona={ArrowRight}
                    onClick={() => {
                      const desti = (e.error!.cos as { sollicitudId: string }).sollicitudId;
                      void elimina(e.id).then(() => navega(`/sollicitud/${desti}`));
                    }}
                  >
                    Obre la que ja tens
                  </BotoCamp>
                  <BotoCamp mida="md" variant="fantasma" icona={Trash2} onClick={() => setEsborra(e)} className="text-red-700 hover:bg-red-50">
                    Elimina
                  </BotoCamp>
                </div>
              ) : e.estat !== "ENVIANT" && (
                <div className="mt-10 flex gap-8">
                  <BotoCamp mida="md" variant="secundari" icona={e.estat === "PENDENT" ? Send : RotateCcw} onClick={() => void reintenta(e.id)}>
                    {e.estat === "PENDENT" ? "Envia ara" : "Torna-ho a provar"}
                  </BotoCamp>
                  <BotoCamp mida="md" variant="fantasma" icona={Trash2} onClick={() => setEsborra(e)} className="text-red-700 hover:bg-red-50">
                    Elimina
                  </BotoCamp>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <PlaC />

      {enviats.length > 0 && (
        <details className="mt-16 rounded-card border border-border bg-surface">
          <summary className="flex min-h-[52px] cursor-pointer items-center px-14 text-[15px] font-semibold text-text-primary">Enviats recentment ({enviats.length})</summary>
          <ul className="border-t border-border px-14 py-6">
            {enviats.slice(0, 40).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-8 py-6 text-[14px]">
                <span className="min-w-0 flex-1 truncate">{e.etiqueta}</span>
                <span className="text-[12px] text-text-secondary">{e.enviatAt ? hora(e.enviatAt) : ""}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <DialegConfirmacio
        obert={!!esborra}
        titol="Eliminar aquest element?"
        confirma="Elimina"
        perill
        onCancella={() => setEsborra(null)}
        onConfirma={() => {
          const e = esborra;
          setEsborra(null);
          if (e) void elimina(e.id).then((ok) => avisa(ok ? "Eliminat" : "S'està enviant: no es pot eliminar ara", { to: ok ? "ok" : "error" }));
        }}
      >
        <p>
          «{esborra?.etiqueta}» encara no ha arribat a la coordinació. Si l&apos;elimines, es perdrà{esborra?.tipus === "incidencia" ? " (i també les fotos i els detalls que en depenen)" : ""}.
        </p>
      </DialegConfirmacio>
    </>
  );
}

/** Pla C: missatge curt amb les xifres de l'acta per SMS o WhatsApp. */
function PlaC() {
  const { assignacio, mesaTreball } = useCamp();
  const { avisa } = useAvisos();
  const [esb, setEsb] = useState<EsborranyActa | null>(null);
  useEffect(() => {
    if (mesaTreball) void llegeixDada<EsborranyActa>(clauEsborrany(mesaTreball.id)).then(setEsb);
  }, [mesaTreball]);
  if (!mesaTreball || !assignacio) return null;
  const v = esb ? valorsDe(esb.xifres, assignacio.candidatures) : null;
  const teXifres = !!v && v.votants != null;
  const text = teXifres ? missatgeCurt(mesaTreball.codi, { electors: v!.electors, votants: v!.votants, nuls: v!.nuls, blanc: v!.blanc, linies: v!.linies.map((l) => ({ sigles: l.sigles ?? "", vots: l.vots })) }) : `M ${mesaTreball.codi} `;
  const coord = assignacio.coordinadors.find((c) => c.telefon);
  const tel = enllacosTelefon(coord?.telefon);
  return (
    <section className="mt-24" aria-labelledby="pla-c">
      <Etiqueta as="h2">
        <span id="pla-c">Pla C · Sense dades mòbils</span>
      </Etiqueta>
      <Targeta className="mt-8">
        <p className="text-[14px] text-text-primary">Si no hi ha internet però pots enviar SMS, envia les xifres de l&apos;acta al coordinador en aquest format. La coordinació les llegeix automàticament.</p>
        {teXifres ? (
          <pre className="mt-10 whitespace-pre-wrap break-all rounded-small bg-background p-10 font-mono text-[14px] text-text-primary">{text}</pre>
        ) : (
          <p className="mt-10 text-[13px] text-amber-800">Encara no has escrit les xifres de l&apos;acta: omple-les a la pantalla Acta i torna aquí.</p>
        )}
        {teXifres && (
          <div className="mt-12 grid grid-cols-3 gap-8">
            {tel ? (
              <>
                <a href={tel.sms(text)} className={classeBoto("primari", "lg")}>
                  <MessageSquareText size={18} aria-hidden="true" />
                  SMS
                </a>
                <a href={tel.whatsapp(text)} target="_blank" rel="noopener noreferrer" className={classeBoto("secundari", "lg")}>
                  <MessageCircle size={18} aria-hidden="true" />
                  WhatsApp
                </a>
              </>
            ) : (
              <p className="col-span-2 text-[13px] text-text-secondary">No hi ha cap telèfon de coordinació: copia el text i envia&apos;l a qui t&apos;ho hagin indicat.</p>
            )}
            <BotoCamp
              mida="lg"
              variant="secundari"
              icona={Copy}
              onClick={() =>
                void navigator.clipboard
                  .writeText(text)
                  .then(() => avisa("Missatge copiat", { to: "ok" }))
                  .catch(() => avisa("No s'ha pogut copiar", { to: "error" }))
              }
            >
              Copia
            </BotoCamp>
          </div>
        )}
        <p className="mt-10 text-[12px] text-text-secondary">Format: M codi-de-mesa · E electors · V votants · N nuls · B blanc · sigles:vots. Després envia igualment l&apos;acta per l&apos;app quan tinguis connexió.</p>
      </Targeta>
    </section>
  );
}
