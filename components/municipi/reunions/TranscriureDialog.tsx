"use client";

/**
 * Diàleg «Transcriu la reunió»: idioma (amb l'avís per a reunions bilingües),
 * nombre de veus (pista o exacte, preomplert amb els participants que hi van
 * assistir) i retall opcional de l'inici i el final de la gravació.
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, AudioLines, Languages, Scissors, Users } from "lucide-react";
import { ActionButton, Field, Modal, controlCls } from "@/components/municipi/tauler/ui";
import { Desplegable } from "@/components/municipi/preparacio/ui";
import { useToast } from "@/components/ui/Toast";
import { IDIOMES_REUNIO, IDIOMA_LABEL, type ReunioDetall } from "@/lib/municipi-reunions";
import { errorText, useAudioMutacions } from "./useReunions";
import { duradaText } from "./ui";

/** «12:30» o «1:02:03» → segons; "" → null; invàlid → NaN */
function segonsDe(t: string): number | null {
  const s = t.trim();
  if (!s) return null;
  if (!/^\d{1,2}(:\d{1,2}){0,2}$/.test(s)) return NaN;
  return s.split(":").reduce((acc, x) => acc * 60 + Number(x), 0);
}

export function TranscriureDialog({ r, open, onClose, onLlancada }: { r: ReunioDetall; open: boolean; onClose: () => void; onLlancada?: () => void }) {
  const toast = useToast();
  const { transcriu } = useAudioMutacions(r.id);
  const previstos = r.participants.filter((p) => p.assistencia !== "ABSENT").length;
  const [idioma, setIdioma] = useState<"ca" | "es" | "auto">("ca");
  const [modeVeus, setModeVeus] = useState<"auto" | "aprox" | "exacte">("aprox");
  const [veus, setVeus] = useState(2);
  const [inici, setInici] = useState("");
  const [fi, setFi] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setIdioma((IDIOMES_REUNIO as readonly string[]).includes(r.idioma) ? (r.idioma as "ca" | "es" | "auto") : "ca");
    setVeus(Math.max(1, Math.min(20, previstos || 2)));
    setModeVeus(previstos ? "aprox" : "auto");
    setInici("");
    setFi("");
    setError(null);
  }, [open, r.idioma, previstos]);

  const fitxers = r.gravacio?.fitxers ?? [];
  const durada = fitxers.reduce((s, f) => s + (f.duradaSegons ?? 0), 0) || r.gravacio?.duradaSegons || null;
  const retranscriu = r.gravacio?.estat === "COMPLETAT";

  const errorRetall = useMemo(() => {
    const a = segonsDe(inici);
    const b = segonsDe(fi);
    if (Number.isNaN(a) || Number.isNaN(b)) return "Escriu el temps com a mm:ss o h:mm:ss.";
    if (a != null && b != null && b <= a) return "El final ha de ser posterior a l'inici.";
    if (durada && ((a ?? 0) >= durada || (b ?? 0) > durada + 1)) return `La gravació dura ${duradaText(durada)}.`;
    return null;
  }, [inici, fi, durada]);

  const envia = () => {
    if (errorRetall) return setError(errorRetall);
    setError(null);
    const a = segonsDe(inici);
    const b = segonsDe(fi);
    transcriu.mutate(
      {
        idioma,
        ...(modeVeus === "exacte" ? { parlantsMin: veus, parlantsMax: veus, exacte: true } : modeVeus === "aprox" ? { parlantsMin: Math.max(1, veus - 1), parlantsMax: veus + 2 } : {}),
        retallInici: a ?? null,
        retallFi: b ?? null,
      },
      {
        onSuccess: () => {
          toast.success("Transcripció encuada: pots continuar treballant");
          onClose();
          onLlancada?.();
        },
        onError: (e) => setError(errorText(e)),
      }
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={retranscriu ? "Torna a transcriure la reunió" : "Transcriu la reunió"}
      subtitle="Clio separa les veus i transcriu l'àudio al servidor. Pot trigar uns minuts; pots tancar la pàgina."
      width={540}
    >
      <div className="space-y-16">
        <p className="flex items-center gap-8 rounded-small border border-border bg-background/60 px-10 py-8 text-[12px] text-text-secondary">
          <AudioLines size={14} className="text-text-tertiary shrink-0" aria-hidden />
          {fitxers.length ? `${fitxers.length === 1 ? "1 fitxer" : `${fitxers.length} fitxers en ordre`}${durada ? ` · ${duradaText(durada)}` : ""}` : "Àudio pujat"}
        </p>

        {retranscriu && (
          <p className="flex gap-8 rounded-small border border-amber-200 bg-amber-50 px-10 py-8 text-[12px] text-amber-900 leading-relaxed">
            <AlertTriangle size={14} className="shrink-0 mt-1" aria-hidden />
            Caldrà tornar a identificar qui parla: les assignacions de veus i les correccions de torns no es poden traslladar. Els participants i els blocs es conserven.
          </p>
        )}

        <fieldset>
          <legend className="flex items-center gap-6 text-[12px] font-semibold text-text-primary mb-6">
            <Languages size={13} className="text-text-tertiary" aria-hidden /> Idioma
          </legend>
          <div role="radiogroup" className="grid grid-cols-3 gap-6">
            {IDIOMES_REUNIO.map((i) => (
              <label
                key={i}
                className={`flex items-center justify-center h-[36px] px-8 rounded-small border text-[12px] text-center cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                  idioma === i ? "border-brand bg-brand-light font-semibold text-text-primary" : "border-border text-text-secondary hover:bg-background"
                }`}
              >
                <input type="radio" name="idioma-transcripcio" className="sr-only" checked={idioma === i} onChange={() => setIdioma(i)} />
                {IDIOMA_LABEL[i]}
              </label>
            ))}
          </div>
          <p className="mt-6 text-[11px] text-text-secondary leading-relaxed">
            Reunió bilingüe? Tria l&apos;idioma que s&apos;hi parli més. Amb «Detecció automàtica» l&apos;idioma es decideix pel principi de la gravació, i les
            intervencions en l&apos;altre idioma poden sortir amb més errors.
          </p>
        </fieldset>

        <fieldset>
          <legend className="flex items-center gap-6 text-[12px] font-semibold text-text-primary mb-6">
            <Users size={13} className="text-text-tertiary" aria-hidden /> Nombre de veus
          </legend>
          <div className="flex flex-col sm:flex-row sm:items-center gap-8">
            <select value={modeVeus} onChange={(e) => setModeVeus(e.target.value as typeof modeVeus)} aria-label="Com es compten les veus" className={`${controlCls} sm:w-[220px]`}>
              <option value="auto">Que ho detecti Clio</option>
              <option value="aprox">Aproximadament</option>
              <option value="exacte">Exactament</option>
            </select>
            {modeVeus !== "auto" && (
              <input
                type="number"
                min={1}
                max={20}
                value={veus}
                onChange={(e) => setVeus(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                aria-label="Nombre de veus"
                className={`${controlCls} sm:w-[90px]`}
              />
            )}
          </div>
          <p className="mt-6 text-[11px] text-text-secondary">
            {previstos ? `Hi ha ${previstos === 1 ? "1 participant" : `${previstos} participants`} que no consten com a absents. ` : ""}
            Ajuda a separar millor les veus. Marca «Exactament» només si n&apos;estàs segur.
          </p>
        </fieldset>

        <Desplegable titol="Retalla l'inici o el final (opcional)" icon={<Scissors size={13} className="text-text-tertiary" aria-hidden />}>
          <div className="grid grid-cols-2 gap-10 pt-4">
            <Field label="Comença a (mm:ss)">
              <input value={inici} onChange={(e) => setInici(e.target.value)} placeholder="0:00" inputMode="numeric" className={controlCls} />
            </Field>
            <Field label="Acaba a (mm:ss)">
              <input value={fi} onChange={(e) => setFi(e.target.value)} placeholder={durada ? duradaText(durada) : "final"} inputMode="numeric" className={controlCls} />
            </Field>
          </div>
          <p className="mt-6 text-[11px] text-text-secondary">Per treure l&apos;estona d&apos;abans de començar o la de després. Els temps de la transcripció seguiran sent els de la gravació.</p>
        </Desplegable>

        {(error || errorRetall) && (
          <p role="alert" className="text-[12px] text-red-700">
            {error ?? errorRetall}
          </p>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <ActionButton variant="secondary" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton onClick={envia} loading={transcriu.isPending} disabled={!!errorRetall}>
            {!transcriu.isPending && <AudioLines size={14} aria-hidden />}
            {retranscriu ? "Torna a transcriure" : "Transcriu"}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
