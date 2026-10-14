"use client";

/**
 * Assistent «És vàlida aquesta papereta?» sobre el motor de regles de lib/diad-paperetes.ts.
 * Preguntes curtes d'una en una; en acabar, la qualificació, el motiu i la base legal. Si la
 * mesa qualifica diferent, proposa la reclamació (T-03), que conserva la papereta (art. 97.3).
 */

import { useState } from "react";
import { CheckCircle2, CircleSlash, FileText, RotateCcw, Siren, Square, Undo2 } from "lucide-react";
import { calReclamar, type Qualificacio } from "@/lib/diad-paperetes";
import { useCamp } from "../ContextCamp";
import { seguentPas, type ContextPapereta, type Respostes } from "../paperetaFlux";
import { navega } from "../navegacio";
import { Avis, BarraProgres, BotoCamp, CapcaleraPantalla, Targeta } from "../ui";

const ETIQ: Record<Qualificacio, string> = { VALID: "Vàlid", NUL: "Nul", BLANC: "En blanc" };

export function Papereta() {
  const { jo } = useCamp();
  const tipus = jo?.eleccio.tipus ?? "MUNICIPALS";
  const [ctx, setCtx] = useState<ContextPapereta>({ tipusEleccio: tipus, llistaOberta: null, senat: false });
  const [r, setR] = useState<Respostes>({});
  const [historial, setHistorial] = useState<(keyof Respostes)[]>([]);
  const [mesa, setMesa] = useState<Qualificacio | null>(null);
  const [perjudica, setPerjudica] = useState<boolean | null>(null);
  const [nombreTmp, setNombreTmp] = useState("");

  const pas = seguentPas(r, ctx);
  const respon = (camp: keyof Respostes, valor: Respostes[keyof Respostes]) => {
    setR((x) => ({ ...x, [camp]: valor }));
    setHistorial((h) => [...h, camp]);
    setNombreTmp("");
  };
  const enrere = () => {
    const darrer = historial[historial.length - 1];
    if (!darrer) return;
    setR((x) => {
      const c = { ...x };
      delete c[darrer];
      return c;
    });
    setHistorial((h) => h.slice(0, -1));
    setMesa(null);
    setPerjudica(null);
  };
  const reinicia = () => {
    setR({});
    setHistorial([]);
    setMesa(null);
    setPerjudica(null);
  };

  return (
    <>
      <CapcaleraPantalla titol="És vàlida aquesta papereta?" subtitol="Respon el que veus. Si tens dubtes, reclama: la papereta es conserva." enrere="/guia" />

      {historial.length === 0 && (
        <Targeta className="mb-16">
          <p className="text-[14px] font-semibold text-text-primary">Tipus de papereta</p>
          {tipus === "MUNICIPALS" && (
            <div className="mt-8 grid grid-cols-3 gap-6" role="group" aria-label="Mida del municipi">
              {(
                [
                  [null, "Llista tancada"],
                  ["FINS_250", "Oberta (≤ 250 hab.)"],
                  ["FINS_100", "Oberta (≤ 100 hab.)"],
                ] as const
              ).map(([v, t]) => (
                <button key={String(v)} type="button" aria-pressed={ctx.llistaOberta === v} onClick={() => setCtx((c) => ({ ...c, llistaOberta: v }))} className={`min-h-[48px] rounded-small border-2 px-4 text-[13px] font-semibold ${ctx.llistaOberta === v ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                  {t}
                </button>
              ))}
            </div>
          )}
          {tipus === "GENERALS" && (
            <div className="mt-8 grid grid-cols-2 gap-6" role="group" aria-label="Cambra">
              {[false, true].map((s) => (
                <button key={String(s)} type="button" aria-pressed={ctx.senat === s} onClick={() => setCtx((c) => ({ ...c, senat: s }))} className={`min-h-[48px] rounded-small border-2 text-[14px] font-semibold ${ctx.senat === s ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                  {s ? "Senat" : "Congrés"}
                </button>
              ))}
            </div>
          )}
          {tipus !== "MUNICIPALS" && tipus !== "GENERALS" && <p className="mt-4 text-[13px] text-text-secondary">Llista tancada.</p>}
        </Targeta>
      )}

      {pas.tipus === "PREGUNTA" ? (
        <Targeta>
          <BarraProgres valor={(pas.index / Math.max(1, pas.total)) * 100} etiqueta={`Pregunta ${pas.index + 1} de ${pas.total}`} gruix={6} />
          <p className="mt-4 text-[12px] text-text-secondary">
            Pregunta {pas.index + 1} de {pas.total}
          </p>
          <h2 className="mt-10 text-[19px] font-bold leading-snug text-text-primary" aria-live="polite">
            {pas.pregunta.pregunta}
          </h2>
          {pas.pregunta.ajuda && <p className="mt-6 text-[14px] text-text-secondary">{pas.pregunta.ajuda}</p>}
          <div className="mt-16">
            {pas.pregunta.tipus === "SI_NO" && (
              <div className="grid grid-cols-2 gap-12">
                <BotoCamp onClick={() => respon(pas.pregunta.camp, true)}>Sí</BotoCamp>
                <BotoCamp variant="secundari" onClick={() => respon(pas.pregunta.camp, false)}>
                  No
                </BotoCamp>
              </div>
            )}
            {pas.pregunta.tipus === "SENYAL" && (
              <div className="flex flex-col gap-10">
                <BotoCamp variant="secundari" onClick={() => respon("senyal", "CAP")}>
                  Cap senyal
                </BotoCamp>
                <BotoCamp variant="secundari" onClick={() => respon("senyal", "NEUTRE")}>
                  Una creu o aspa neutra
                </BotoCamp>
                <BotoCamp variant="secundari" onClick={() => respon("senyal", "RETRET")}>
                  Un senyal de retret o que altera la papereta
                </BotoCamp>
              </div>
            )}
            {pas.pregunta.tipus === "NOMBRE" &&
              (pas.pregunta.camp === "paperetes" ? (
                <div className="grid grid-cols-3 gap-10">
                  {[0, 1, 2].map((x) => (
                    <BotoCamp key={x} variant="secundari" onClick={() => respon("paperetes", x)}>
                      {x === 2 ? "2 o més" : x}
                    </BotoCamp>
                  ))}
                </div>
              ) : (
                <form
                  className="flex gap-10"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (nombreTmp !== "") respon(pas.pregunta.camp, Number(nombreTmp));
                  }}
                >
                  <label htmlFor="num-pap" className="sr-only">
                    {pas.pregunta.pregunta}
                  </label>
                  <input id="num-pap" inputMode="numeric" pattern="[0-9]*" value={nombreTmp} onChange={(e) => setNombreTmp(e.target.value.replace(/\D/g, "").slice(0, 2))} className="h-[56px] w-0 min-w-0 flex-1 rounded-small border-2 border-text-secondary/40 px-12 text-right text-[22px] font-bold tabular-nums focus:border-brand focus:outline-none" />
                  <BotoCamp type="submit" disabled={nombreTmp === ""}>
                    D&apos;acord
                  </BotoCamp>
                </form>
              ))}
          </div>
          {historial.length > 0 && (
            <BotoCamp mida="md" variant="fantasma" icona={Undo2} className="mt-12" onClick={enrere}>
              Pregunta anterior
            </BotoCamp>
          )}
        </Targeta>
      ) : (
        <Resultat q={pas.resultat.qualificacio} motiu={pas.resultat.motiu} base={pas.resultat.base} mesa={mesa} setMesa={setMesa} perjudica={perjudica} setPerjudica={setPerjudica} onEnrere={enrere} onReinicia={reinicia} />
      )}
      <p className="mt-16 text-[12px] text-text-secondary">Orientatiu (LOREG art. 96 i instruccions de la JEC). La mesa decideix per majoria; tu tens dret a reclamar.</p>
    </>
  );
}

function Resultat({
  q,
  motiu,
  base,
  mesa,
  setMesa,
  perjudica,
  setPerjudica,
  onEnrere,
  onReinicia,
}: {
  q: Qualificacio;
  motiu: string;
  base: string;
  mesa: Qualificacio | null;
  setMesa: (q: Qualificacio) => void;
  perjudica: boolean | null;
  setPerjudica: (b: boolean) => void;
  onEnrere: () => void;
  onReinicia: () => void;
}) {
  const tons = { VALID: "border-emerald-300 bg-emerald-50 text-emerald-900", NUL: "border-red-300 bg-red-50 text-red-900", BLANC: "border-sky-300 bg-sky-50 text-sky-900" }[q];
  const Icona = q === "VALID" ? CheckCircle2 : q === "NUL" ? CircleSlash : Square;
  const rec = mesa ? calReclamar(q, mesa, !!perjudica) : null;
  return (
    <div className="flex flex-col gap-16">
      <div role="status" aria-live="polite" className={`rounded-card border-2 p-16 ${tons}`}>
        <p className="flex items-center gap-10 text-[26px] font-bold">
          <Icona size={28} aria-hidden="true" />
          {ETIQ[q]}
        </p>
        <p className="mt-6 text-[16px] font-medium">{motiu}</p>
        <p className="mt-4 text-[13px] opacity-90">Base: LOREG {base}</p>
      </div>

      <Targeta>
        <p className="text-[15px] font-semibold text-text-primary">Com l&apos;ha qualificat la mesa?</p>
        <div className="mt-8 grid grid-cols-3 gap-8" role="group" aria-label="Qualificació de la mesa">
          {(["VALID", "NUL", "BLANC"] as Qualificacio[]).map((x) => (
            <button key={x} type="button" aria-pressed={mesa === x} onClick={() => setMesa(x)} className={`min-h-[48px] rounded-small border-2 text-[15px] font-semibold ${mesa === x ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
              {ETIQ[x]}
            </button>
          ))}
        </div>
        {mesa && mesa !== q && (
          <div className="mt-12">
            <p className="text-[14px] font-semibold text-text-primary">Aquesta decisió resta un vot a la nostra candidatura?</p>
            <div className="mt-8 grid grid-cols-2 gap-8">
              {[true, false].map((b) => (
                <button key={String(b)} type="button" aria-pressed={perjudica === b} onClick={() => setPerjudica(b)} className={`min-h-[48px] rounded-small border-2 text-[15px] font-semibold ${perjudica === b ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                  {b ? "Sí" : "No"}
                </button>
              ))}
            </div>
          </div>
        )}
      </Targeta>

      {rec && !rec.reclamar && <Avis to="ok">La mesa coincideix amb la qualificació. No cal reclamar.</Avis>}
      {rec?.reclamar && (
        <Avis to={rec.prioritari ? "error" : "avis"} titol={rec.prioritari ? "Reclama ara: perjudica la candidatura" : "Pots reclamar"}>
          Formula la reclamació en veu alta i demana que la papereta es conservi i s&apos;adjunti a l&apos;acta (art. 97.3). Sense reclamació, es destrueix.
        </Avis>
      )}
      {rec?.reclamar && (
        <div className="flex flex-col gap-12">
          <BotoCamp ample variant="perill" icona={Siren} onClick={() => navega("/incidencia/nova?codi=INC-ESC-05")}>
            Registra la incidència
          </BotoCamp>
          <BotoCamp ample variant="secundari" icona={FileText} onClick={() => navega("/plantilla/T-03")}>
            Plantilla de reclamació (T-03)
          </BotoCamp>
        </div>
      )}

      <div className="grid grid-cols-2 gap-12">
        <BotoCamp mida="lg" variant="secundari" icona={Undo2} onClick={onEnrere}>
          Enrere
        </BotoCamp>
        <BotoCamp mida="lg" variant="secundari" icona={RotateCcw} onClick={onReinicia}>
          Una altra
        </BotoCamp>
      </div>
    </div>
  );
}
