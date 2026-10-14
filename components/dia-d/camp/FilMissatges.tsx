"use client";

/**
 * Fil de missatges d'una incidència o sol·licitud (interventor ↔ coordinació).
 * Les notes internes només les rep qui coordina (separació a l'API) i es mostren en ambre.
 * Els missatges s'envien per la cua: sense cobertura queden «Pendent d'enviar».
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloudOff, Lock, Send } from "lucide-react";
import { DIAD_RUTES, type FilResposta, type MissatgeFil } from "@/lib/diad-contracte";
import { api, missatgeError } from "./api";
import { useCua } from "./ContextCamp";
import { fa, hora, nouClientId } from "./format";
import { useRellotge } from "./comuns";
import { Esquelet } from "./ui";

export function FilMissatges({
  tipus,
  id,
  potRespondre,
  coordinador = false,
  rapides = [],
  onMissatge,
}: {
  tipus: "incidencia" | "sollicitud";
  /** Id del servidor (null si l'element encara no s'ha enviat) */
  id: string | null;
  potRespondre: boolean;
  coordinador?: boolean;
  rapides?: string[];
  onMissatge?: () => void;
}) {
  const { items, encua } = useCua();
  const [missatges, setMissatges] = useState<MissatgeFil[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [intern, setIntern] = useState(false);
  const ara = useRellotge(30_000);
  const final = useRef<HTMLDivElement>(null);

  // Cada càrrega té un número: una resposta que arriba tard (iniciada abans d'un enviament)
  // no pot esborrar els missatges que ja s'han confirmat.
  const seq = useRef(0);
  const carrega = useCallback(async () => {
    if (!id) return;
    const n = ++seq.current;
    try {
      const r = await api<FilResposta>(DIAD_RUTES.public.fil(tipus, id));
      if (n !== seq.current) return;
      setMissatges(r.items);
      setError(null);
    } catch (e) {
      if (n !== seq.current) return;
      setError(missatgeError(e, "No s'han pogut carregar els missatges."));
    }
  }, [id, tipus]);

  useEffect(() => {
    void carrega();
    const t = setInterval(() => document.visibilityState === "visible" && void carrega(), 15_000);
    return () => clearInterval(t);
  }, [carrega]);

  const locals = useMemo(() => items.filter((e) => e.tipus === "missatge" && e.ref?.filId === id), [items, id]);
  const enviats = locals.filter((e) => e.estat === "ENVIAT");
  const darrerEnviat = enviats.reduce<(typeof enviats)[number] | null>((m, e) => (!m || (e.enviatAt ?? 0) > (m.enviatAt ?? 0) ? e : m), null);
  // El POST retorna el fil sencer: es mostra de seguida i s'invaliden les lectures en curs
  useEffect(() => {
    const r = darrerEnviat?.resposta as FilResposta | undefined;
    if (!r?.items) return;
    seq.current++;
    setMissatges((act) => (!act || r.items.length >= act.length ? r.items : act));
  }, [darrerEnviat?.id, darrerEnviat?.resposta]);

  const pendents = locals.filter((e) => e.estat !== "ENVIAT");

  useEffect(() => {
    final.current?.scrollIntoView({ block: "nearest" });
  }, [missatges?.length, pendents.length]);

  const envia = (t: string) => {
    const net = t.trim();
    if (!net || !id) return;
    const clientId = nouClientId("msg");
    void encua({
      id: clientId,
      tipus: "missatge",
      etiqueta: intern ? "Nota interna" : "Missatge",
      metode: "POST",
      url: DIAD_RUTES.public.fil(tipus, id),
      cos: { text: net.slice(0, 2000), clientId, ...(intern ? { intern: true } : {}) },
      ref: { filId: id, text: net.slice(0, 2000), intern: intern ? "1" : "" },
    });
    setText("");
    onMissatge?.();
  };

  if (!id) {
    return <p className="rounded-small bg-background p-12 text-[14px] text-text-secondary">Podràs escriure a la coordinació quan s&apos;hagi enviat.</p>;
  }

  return (
    <div className="flex flex-col gap-12">
      <div aria-live="polite" aria-label="Missatges" className="flex flex-col gap-8">
        {missatges === null && !error && (
          <>
            <Esquelet className="h-[48px] w-3/4" />
            <Esquelet className="ml-auto h-[48px] w-2/3" />
          </>
        )}
        {error && missatges === null && <p className="text-[14px] text-red-700">{error}</p>}
        {missatges?.length === 0 && pendents.length === 0 && <p className="text-[14px] text-text-secondary">Encara no hi ha missatges.</p>}
        {missatges?.map((m) => (
          <Bombolla key={m.id} propi={m.propi} intern={m.intern} autor={m.autor} peu={`${hora(m.createdAt)} · ${fa(m.createdAt, ara)}`}>
            {m.text}
          </Bombolla>
        ))}
        {pendents.map((e) => (
          <Bombolla key={e.id} propi intern={e.ref?.intern === "1"} autor={null} peu={e.estat === "ERROR" ? "No s'ha pogut enviar" : "Pendent d'enviar"} pendent>
            {e.ref?.text}
          </Bombolla>
        ))}
        <div ref={final} />
      </div>

      {potRespondre && (
        <div className="flex flex-col gap-8">
          {coordinador && (
            <div role="tablist" aria-label="Tipus de missatge" className="grid grid-cols-2 gap-4 rounded-small bg-background p-4">
              {[
                { v: false, t: "Resposta a l'interventor" },
                { v: true, t: "Nota interna" },
              ].map((o) => (
                <button key={String(o.v)} role="tab" aria-selected={intern === o.v} onClick={() => setIntern(o.v)} className={`min-h-[40px] rounded-small text-[13px] font-semibold ${intern === o.v ? (o.v ? "bg-amber-100 text-amber-900" : "bg-surface text-brand shadow-card") : "text-text-secondary"}`}>
                  {o.t}
                </button>
              ))}
            </div>
          )}
          {intern && <p className="text-[12px] font-medium text-amber-800">Nota interna · l&apos;interventor no la veu</p>}
          {rapides.length > 0 && !intern && (
            <div className="flex gap-8 overflow-x-auto pb-2 hide-scrollbar">
              {rapides.map((r) => (
                <button key={r} type="button" onClick={() => envia(r)} className="min-h-[44px] shrink-0 rounded-pill border-2 border-border bg-surface px-14 text-[14px] font-semibold text-text-primary">
                  {r}
                </button>
              ))}
            </div>
          )}
          <form
            className="flex items-end gap-8"
            onSubmit={(e) => {
              e.preventDefault();
              envia(text);
            }}
          >
            <label htmlFor={`fil-${id}`} className="sr-only">
              {intern ? "Nota interna" : "Escriu un missatge"}
            </label>
            <textarea
              id={`fil-${id}`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={1}
              maxLength={2000}
              placeholder={intern ? "Nota per a la coordinació…" : "Escriu un missatge…"}
              className="min-h-[48px] flex-1 resize-none rounded-small border-2 border-text-secondary/40 bg-surface px-12 py-10 text-[16px] text-text-primary focus:border-brand focus:outline-none"
            />
            <button type="submit" disabled={!text.trim()} aria-label="Envia el missatge" className="flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-small bg-brand text-white disabled:opacity-50">
              <Send size={20} aria-hidden="true" />
            </button>
          </form>
          {coordinador && !intern && text.length > 200 && <p className="text-[12px] text-amber-800">{text.length} caràcters: un missatge curt es llegeix millor a peu de mesa.</p>}
        </div>
      )}
    </div>
  );
}

function Bombolla({ propi, intern, autor, peu, pendent, children }: { propi: boolean; intern: boolean; autor: string | null; peu: string; pendent?: boolean; children: React.ReactNode }) {
  const tons = intern ? "border border-amber-200 bg-amber-50 text-amber-950" : propi ? "bg-brand text-white" : "border border-border bg-surface text-text-primary";
  return (
    <div className={`flex max-w-[85%] flex-col ${propi ? "items-end self-end" : "items-start self-start"}`}>
      {(autor || intern) && (
        <span className="mb-2 flex items-center gap-4 text-[12px] font-semibold text-text-secondary">
          {intern && <Lock size={11} aria-hidden="true" />}
          {intern ? "Nota interna" : null}
          {intern && autor ? " · " : null}
          {!propi || intern ? autor : null}
        </span>
      )}
      <div className={`whitespace-pre-line rounded-card px-12 py-8 text-[15px] ${tons} ${pendent ? "opacity-80" : ""}`}>{children}</div>
      <span className="mt-2 flex items-center gap-4 text-[11px] text-text-secondary">
        {pendent && <CloudOff size={11} aria-hidden="true" />}
        {peu}
      </span>
    </div>
  );
}
