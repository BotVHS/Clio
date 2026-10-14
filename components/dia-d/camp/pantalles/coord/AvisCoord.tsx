"use client";

/**
 * Avís del coordinador als interventors i apoderats del seu àmbit (comunicació operativa,
 * mai de campanya: N-13). Es pot demanar confirmació de lectura («Entesos»).
 */

import { useState } from "react";
import { Megaphone, Send } from "lucide-react";
import { DIAD_RUTES, type MissatgeDifusio, type RolPersona, type TipusMissatge } from "@/lib/diad-contracte";
import { api, missatgeError } from "../../api";
import { useCamp } from "../../ContextCamp";
import { Avis, BotoCamp, CapcaleraPantalla, DialegConfirmacio, EstatBuit, Targeta, useAvisos } from "../../ui";

const PLANTILLES = ["Recordeu fer el check-in en arribar a la mesa.", "Comproveu que hi ha paperetes de la candidatura a totes les cabines.", "A les 19:55 prepareu-vos per al tancament: hi han de ser tots dos interventors.", "Envieu la participació de les 14:00 si encara no ho heu fet."];

export function AvisCoord() {
  const { jo } = useCamp();
  const { avisa } = useAvisos();
  const [text, setText] = useState("");
  const [tipus, setTipus] = useState<TipusMissatge>("AVIS");
  const [rol, setRol] = useState<RolPersona | "">("");
  const [confirmacio, setConfirmacio] = useState(true);
  const [dialeg, setDialeg] = useState(false);
  const [enviant, setEnviant] = useState(false);
  const [enviat, setEnviat] = useState<MissatgeDifusio | null>(null);

  if (!jo?.esCoordinador) return <EstatBuit icona={Megaphone} titol="Només per a coordinadors" />;
  const ambit = jo.ambits[0];

  const envia = async () => {
    setEnviant(true);
    try {
      const r = await api<MissatgeDifusio>(DIAD_RUTES.public.coordMissatges, { metode: "POST", cos: { tipus, text: text.trim(), requereixConfirmacio: confirmacio, ...(rol ? { destiRol: rol } : {}) } });
      setEnviat(r);
      setText("");
      avisa(`Avís enviat a ${r.estadistica.destinataris} persones`, { to: "ok" });
    } catch (e) {
      avisa(missatgeError(e, "No s'ha pogut enviar l'avís."), { to: "error", durada: 7000 });
    } finally {
      setEnviant(false);
      setDialeg(false);
    }
  };

  return (
    <>
      <CapcaleraPantalla titol="Envia un avís" subtitol={ambit ? `A ${ambit.etiqueta}` : undefined} enrere="/coord" />
      <div className="flex flex-col gap-16">
        {enviat && (
          <Avis to="ok" titol="Avís enviat">
            L&apos;han rebut {enviat.estadistica.destinataris} persones. Ho veuràs a la coordinació quan el llegeixin.
          </Avis>
        )}
        <Targeta>
          <fieldset>
            <legend className="mb-8 text-[14px] font-semibold text-text-primary">Tipus</legend>
            <div className="grid grid-cols-3 gap-6">
              {(
                [
                  ["AVIS", "Avís"],
                  ["INSTRUCCIO", "Instrucció"],
                  ["ALERTA", "Alerta"],
                ] as const
              ).map(([v, t]) => (
                <button key={v} type="button" aria-pressed={tipus === v} onClick={() => setTipus(v)} className={`min-h-[44px] rounded-small border-2 text-[14px] font-semibold ${tipus === v ? (v === "ALERTA" ? "border-red-600 bg-red-50 text-red-700" : "border-brand bg-brand-light text-brand") : "border-border bg-surface"}`}>
                  {t}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="mt-14">
            <legend className="mb-8 text-[14px] font-semibold text-text-primary">Per a</legend>
            <div className="grid grid-cols-3 gap-6">
              {(
                [
                  ["", "Tothom"],
                  ["INTERVENTOR", "Interventors"],
                  ["APODERAT", "Apoderats"],
                ] as const
              ).map(([v, t]) => (
                <button key={v} type="button" aria-pressed={rol === v} onClick={() => setRol(v)} className={`min-h-[44px] rounded-small border-2 text-[14px] font-semibold ${rol === v ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                  {t}
                </button>
              ))}
            </div>
          </fieldset>
          <label htmlFor="text-avis" className="mt-14 block text-[14px] font-semibold text-text-primary">
            Missatge
          </label>
          <textarea id="text-avis" value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={1000} className="mt-6 w-full rounded-small border-2 border-text-secondary/40 p-10 text-[16px] focus:border-brand focus:outline-none" />
          <p className="mt-2 text-right text-[12px] text-text-secondary">{text.length} / 1000</p>
          <div className="mt-6 flex gap-8 overflow-x-auto pb-2 hide-scrollbar">
            {PLANTILLES.map((p) => (
              <button key={p} type="button" onClick={() => setText(p)} className="min-h-[40px] shrink-0 rounded-pill border border-border bg-background px-12 text-left text-[13px]">
                {p.length > 42 ? `${p.slice(0, 40)}…` : p}
              </button>
            ))}
          </div>
          <label className="mt-12 flex min-h-[48px] items-center gap-12">
            <input type="checkbox" checked={confirmacio} onChange={(e) => setConfirmacio(e.target.checked)} className="h-[22px] w-[22px] accent-[#0f4c81]" />
            <span className="text-[15px]">Demana confirmació de lectura («Entesos»)</span>
          </label>
        </Targeta>
        <p className="text-[13px] text-text-secondary">Només avisos operatius de la jornada: mai propaganda ni mobilització de votants.</p>
        <BotoCamp ample icona={Send} disabled={!text.trim()} onClick={() => setDialeg(true)}>
          Envia l&apos;avís
        </BotoCamp>
      </div>
      <DialegConfirmacio obert={dialeg} titol="Enviar l'avís?" confirma="Envia" carregant={enviant} onCancella={() => setDialeg(false)} onConfirma={() => void envia()}>
        <p>
          S&apos;enviarà a {rol === "INTERVENTOR" ? "els interventors" : rol === "APODERAT" ? "els apoderats" : "totes les persones"} de {ambit?.etiqueta ?? "el teu àmbit"}.
        </p>
        <p className="mt-8 whitespace-pre-line rounded-small bg-background p-10 text-[14px]">{text}</p>
      </DialegConfirmacio>
    </>
  );
}
