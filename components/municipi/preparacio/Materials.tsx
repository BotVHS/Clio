"use client";

/**
 * Pestanya «Materials»: tot el que rebrà la IA. Per a les comissions
 * informatives, la comissió (membres i vot ponderat); ordre del dia (amb vista
 * prèvia dels punts), instruccions, documents i mocions, decrets, acords de la
 * JGL, compromisos i anàlisi transversal. Els textos es desen sols.
 */

import { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Check, CheckCircle2, Circle, FileText, Gavel, Handshake, ListOrdered, Loader2, Lock, NotebookPen, ScrollText, Users } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { esComissio, puntsOrdreDia, type PreparacioDetall, type PreparacioPatch } from "@/lib/municipi-preparacio-api";
import { usePatchPreparacio, errorText } from "./usePreparacio";
import { DocumentsPanel } from "./DocumentsPanel";
import { SelectorDecrets } from "./SelectorDecrets";
import { SelectorAcords } from "./SelectorAcords";
import { CompromisosPanel, TransversalTargeta } from "./CompromisosPanel";
import { ComissioPanel } from "./ComissioPanel";

export function Materials({ p, potEditar }: { p: PreparacioDetall; potEditar: boolean }) {
  const punts = puntsOrdreDia(p.ordreDia);
  const comissio = esComissio(p);
  const items = [
    ...(comissio
      ? [{ id: "materials-comissio", label: "La comissió", n: p.organMembresIds.length, unitat: p.organMembresIds.length === 1 ? "membre" : "membres", icon: Users }]
      : []),
    { id: "materials-ordre", label: "Ordre del dia", n: punts.length, unitat: punts.length === 1 ? "punt" : "punts", icon: ListOrdered },
    { id: "materials-documents", label: "Documents i mocions", n: p.documents.length, unitat: p.documents.length === 1 ? "document" : "documents", icon: FileText },
    { id: "materials-decrets", label: "Decrets", n: p.decrets.length, unitat: p.decrets.length === 1 ? "decret" : "decrets", icon: ScrollText },
    { id: "materials-acords", label: "Acords de JGL", n: p.acords.length, unitat: p.acords.length === 1 ? "acord" : "acords", icon: Gavel },
    { id: "materials-compromisos", label: "Compromisos", n: p.compromisos.length, unitat: p.compromisos.length === 1 ? "compromís" : "compromisos", icon: Handshake },
  ];

  return (
    <div className="space-y-16">
      {/* Resum del dossier: què rebrà la IA */}
      <nav aria-label="Contingut del dossier" className="rounded-card border border-border bg-surface shadow-card p-12">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary px-4 mb-8">Què rebrà la IA</p>
        <ul className={`grid grid-cols-2 sm:grid-cols-3 gap-6 ${comissio ? "lg:grid-cols-6" : "lg:grid-cols-5"}`}>
          {items.map(({ id, label, n, unitat }) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="flex items-center gap-8 min-h-[44px] px-8 py-6 rounded-small hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                {n > 0 ? <CheckCircle2 size={16} className="text-emerald-600 shrink-0" aria-hidden /> : <Circle size={16} className="text-slate-300 shrink-0" aria-hidden />}
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-text-primary truncate">{label}</span>
                  <span className="block text-[11px] text-text-secondary tabular-nums">
                    {n > 0 ? `${n.toLocaleString("ca-ES")} ${unitat}` : "Cap encara"}
                  </span>
                </span>
              </a>
            </li>
          ))}
        </ul>
        {p.transversal && (
          <p className="mt-8 px-4 text-[11px] text-text-secondary">
            També s&apos;hi inclou l&apos;anàlisi transversal vigent del municipi
            {p.potCorpus ? " i el corpus del partit (intervencions i Base de Coneixement)." : "."}
          </p>
        )}
      </nav>

      {!p.potCorpus && (
        <div role="note" className="flex gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-12">
          <Lock size={15} className="text-amber-700 shrink-0 mt-2" aria-hidden />
          <p className="text-[12px] text-amber-900 leading-relaxed">
            <strong className="font-semibold">El posicionament del partit no s&apos;inclourà.</strong> El teu usuari no té accés a la Base de Coneixement ni a les
            intervencions del partit, de manera que la IA no les podrà fer servir: les posicions sortiran marcades com a «inferides». Si cal, demana a un
            administrador de Clio que et doni accés, o que generi l&apos;informe algú que en tingui.
          </p>
        </div>
      )}

      {comissio && <ComissioPanel p={p} potEditar={potEditar} />}

      <div className="grid gap-16 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
        <OrdreDia p={p} potEditar={potEditar} />
        <Seccio
          id="materials-notes"
          titol="Instruccions per a la IA"
          icon={<NotebookPen size={14} />}
          subtitol="Context que no surt als documents: prioritats del grup, acords amb altres grups, temes a evitar..."
        >
          <TextAutodesat
            id={p.id}
            camp="notes"
            valor={p.notes}
            potEditar={potEditar}
            files={8}
            label="Instruccions per a la IA"
            placeholder={
              comissio
                ? "P. ex.: El nostre regidor és nou a la comissió: explica-li què ha de demanar.\nVolem saber si hi ha informe d'Intervenció de la modificació de crèdit."
                : "P. ex.: Volem centrar-nos en la seguretat al barri del Centre.\nVotarem en contra de qualsevol augment de la taxa d'escombraries."
            }
          />
        </Seccio>
      </div>

      <DocumentsPanel p={p} potEditar={potEditar} />
      <SelectorDecrets p={p} potEditar={potEditar} />
      <SelectorAcords p={p} potEditar={potEditar} />
      {p.transversal && <TransversalTargeta t={p.transversal} />}
      <CompromisosPanel p={p} />
    </div>
  );
}

function OrdreDia({ p, potEditar }: { p: PreparacioDetall; potEditar: boolean }) {
  const [text, setText] = useState(p.ordreDia ?? "");
  const punts = puntsOrdreDia(text);
  return (
    <Seccio
      id="materials-ordre"
      titol="Ordre del dia"
      icon={<ListOrdered size={14} />}
      n={punts.length}
      subtitol={
        esComissio(p)
          ? "Enganxa-hi l'ordre del dia de la comissió (els assumptes a dictaminar): un punt per línia. Adjunta les propostes de dictamen i els informes a «Documents»."
          : "Enganxa-hi l'ordre del dia: un punt per línia. També el pots adjuntar com a document."
      }
    >
      <TextAutodesat
        id={p.id}
        camp="ordreDia"
        valor={p.ordreDia}
        potEditar={potEditar}
        files={10}
        label="Text de l'ordre del dia"
        placeholder={
          esComissio(p)
            ? "1. Aprovació de l'acta de la sessió anterior\n2. Dictamen de l'aprovació inicial de la modificació d'ordenances fiscals\n3. Dictamen de l'expedient de modificació de crèdit 5/2026\n4. Seguiment de la gestió de l'àrea"
            : "1. Aprovació de l'acta de la sessió anterior\n2. Donar compte dels decrets d'Alcaldia\n3. Aprovació inicial de la modificació d'ordenances fiscals\n4. Moció del grup municipal..."
        }
        onLocal={setText}
      />
      {punts.length > 0 && (
        <div className="mt-12">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">Punts detectats</p>
          <ol className="divide-y divide-border rounded-small border border-border bg-background/60 max-h-[280px] overflow-y-auto">
            {punts.map((pt, i) => (
              <li key={i} className="flex gap-10 px-10 py-6 text-[12px] leading-snug">
                <span className="w-[24px] shrink-0 text-right font-bold tabular-nums text-text-tertiary">{pt.numero}.</span>
                <span className="min-w-0 text-text-primary break-words">{pt.text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </Seccio>
  );
}

/**
 * Àrea de text que es desa sola (1,2 s després de deixar d'escriure, o en sortir).
 * Mostra l'estat del desament i no trepitja el que l'usuari escriu.
 */
function TextAutodesat({
  id,
  camp,
  valor,
  potEditar,
  files,
  label,
  placeholder,
  onLocal,
}: {
  id: string;
  camp: "ordreDia" | "notes";
  valor: string | null;
  potEditar: boolean;
  files: number;
  label: string;
  placeholder: string;
  onLocal?: (t: string) => void;
}) {
  const { can } = useMunicipi();
  const patch = usePatchPreparacio(id);
  const [text, setText] = useState(valor ?? "");
  const [estat, setEstat] = useState<"net" | "brut" | "desant" | "desat" | "error">("net");
  const [error, setError] = useState<string | null>(null);
  const desat = useRef(valor ?? "");
  const temporitzador = useRef<number | null>(null);
  const statusId = useId();

  // Si el valor canvia al servidor i no hi ha canvis locals pendents, l'adoptem
  useEffect(() => {
    const v = valor ?? "";
    if (text === desat.current && v !== desat.current) {
      desat.current = v;
      setText(v);
      onLocal?.(v);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  useEffect(() => () => {
    if (temporitzador.current) window.clearTimeout(temporitzador.current);
  }, []);

  const desa = (t: string) => {
    if (temporitzador.current) window.clearTimeout(temporitzador.current);
    temporitzador.current = null;
    if (t === desat.current) {
      setEstat((e) => (e === "brut" ? "net" : e));
      return;
    }
    setEstat("desant");
    const cos: PreparacioPatch = { [camp]: t.trim() ? t : null };
    patch.mutate(cos, {
      onSuccess: () => {
        desat.current = t;
        setEstat("desat");
        setError(null);
      },
      onError: (e) => {
        setEstat("error");
        setError(errorText(e));
      },
    });
  };

  if (!potEditar || !can("preparacio", "EDIT")) {
    return valor ? (
      <p className="text-[13px] text-text-primary whitespace-pre-wrap leading-relaxed">{valor}</p>
    ) : (
      <p className="text-[12px] text-text-tertiary">Encara no s&apos;hi ha escrit res.</p>
    );
  }

  return (
    <div>
      <textarea
        value={text}
        aria-label={label}
        aria-describedby={statusId}
        rows={files}
        placeholder={placeholder}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          onLocal?.(t);
          setEstat("brut");
          if (temporitzador.current) window.clearTimeout(temporitzador.current);
          temporitzador.current = window.setTimeout(() => desa(t), 1200);
        }}
        onBlur={() => desa(text)}
        className={`${textareaCls} resize-y min-h-[120px] text-[13px]`}
      />
      <p id={statusId} aria-live="polite" className="mt-4 h-[16px] text-[11px] flex items-center gap-4">
        {estat === "desant" && (
          <span className="inline-flex items-center gap-4 text-text-tertiary">
            <Loader2 size={11} className="animate-spin motion-reduce:animate-none" aria-hidden /> Desant…
          </span>
        )}
        {estat === "desat" && (
          <span className="inline-flex items-center gap-4 text-emerald-700">
            <Check size={11} aria-hidden /> Desat
          </span>
        )}
        {estat === "brut" && <span className="text-text-tertiary">Canvis sense desar</span>}
        {estat === "error" && (
          <span className="inline-flex items-center gap-4 text-red-700">
            <AlertCircle size={11} aria-hidden /> No s&apos;ha pogut desar: {error}.{" "}
            <button type="button" onClick={() => desa(text)} className="underline font-semibold">
              Torna-ho a provar
            </button>
          </span>
        )}
      </p>
    </div>
  );
}
