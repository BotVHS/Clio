"use client";

/**
 * Temes (punts) a tractar a la reunió: títol, prioritat, objectiu, context i
 * la llista de preguntes que volem fer. Ordre amb ↑/↓ (teclat i mòbil),
 * «Enganxa'n uns quants» (un per línia) i desament automàtic.
 */

import { useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, ArrowUp, Check, ChevronDown, ClipboardPaste, ListChecks, Loader2, Plus, X } from "lucide-react";
import { ActionButton, IconButton, Modal, fieldCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { PRIORITATS_TEMA, PRIORITAT_TEMA_LABEL, nouIdTema, type PrioritatTema, type TemaReunio } from "@/lib/municipi-reunions";
import { errorText, usePatchReunio } from "./useReunions";

const CLS_PRIORITAT: Record<PrioritatTema, string> = {
  ALTA: "border-rose-200 bg-rose-50 text-rose-800",
  MITJANA: "border-amber-200 bg-amber-50 text-amber-800",
  BAIXA: "border-slate-200 bg-slate-50 text-slate-700",
};

/** Treu la numeració i les vinyetes d'una línia enganxada */
function netejaLinia(l: string): string {
  return l.replace(/^\s*(?:[-*•·–—]|\(?\d{1,3}[.)\-:]|[a-z][.)])\s*/i, "").trim();
}

export function TemesEditor({ reunioId, temes: temesServidor, potEditar }: { reunioId: string; temes: TemaReunio[]; potEditar: boolean }) {
  const patch = usePatchReunio(reunioId);
  const [temes, setTemes] = useState<TemaReunio[]>(temesServidor);
  const [estat, setEstat] = useState<"net" | "brut" | "desant" | "desat" | "error">("net");
  const [error, setError] = useState<string | null>(null);
  const [oberts, setOberts] = useState<Set<string>>(new Set());
  const [enganxa, setEnganxa] = useState(false);
  const temporitzador = useRef<number | null>(null);
  const pendent = useRef<TemaReunio[] | null>(null);
  const brut = estat === "brut" || estat === "desant";

  // Adopta els canvis del servidor si no n'hi ha de locals pendents
  useEffect(() => {
    if (!brut) setTemes(temesServidor);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [temesServidor]);

  useEffect(
    () => () => {
      if (temporitzador.current) window.clearTimeout(temporitzador.current);
    },
    []
  );

  const envia = (t: TemaReunio[]) => {
    if (temporitzador.current) window.clearTimeout(temporitzador.current);
    temporitzador.current = null;
    pendent.current = null;
    setEstat("desant");
    // Els temes sense títol no es desen (el servidor els rebutjaria)
    const valids = t
      .filter((x) => x.titol.trim())
      .map((x) => ({ ...x, titol: x.titol.trim(), preguntes: x.preguntes.map((p) => p.trim()).filter(Boolean) }));
    patch.mutate(
      { temes: valids },
      {
        onSuccess: () => {
          setEstat(pendent.current ? "brut" : "desat");
          setError(null);
        },
        onError: (e) => {
          setEstat("error");
          setError(errorText(e));
        },
      }
    );
  };

  const canvia = (t: TemaReunio[], immediat = false) => {
    setTemes(t);
    setEstat("brut");
    pendent.current = t;
    if (temporitzador.current) window.clearTimeout(temporitzador.current);
    if (immediat) envia(t);
    else temporitzador.current = window.setTimeout(() => envia(t), 1200);
  };

  const actualitza = (id: string, c: Partial<TemaReunio>, immediat = false) => canvia(temes.map((t) => (t.id === id ? { ...t, ...c } : t)), immediat);
  const mou = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= temes.length) return;
    const n = [...temes];
    [n[i], n[j]] = [n[j], n[i]];
    canvia(n, true);
  };
  const afegeix = () => {
    const nou: TemaReunio = { id: nouIdTema(), titol: "", descripcio: null, prioritat: "MITJANA", objectiu: null, preguntes: [] };
    setTemes((t) => [...t, nou]);
    setOberts((o) => new Set(o).add(nou.id));
    window.setTimeout(() => document.getElementById(`tema-${nou.id}`)?.focus(), 30);
  };

  const commutaObert = (id: string) =>
    setOberts((o) => {
      const n = new Set(o);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  if (!potEditar) {
    return (
      <Seccio id="fitxa-temes" titol="Temes a tractar" icon={<ListChecks size={14} />} n={temesServidor.length}>
        {temesServidor.length === 0 ? (
          <p className="text-[12px] text-text-secondary">Encara no s&apos;hi ha afegit cap tema.</p>
        ) : (
          <ol className="space-y-10">
            {temesServidor.map((t, i) => (
              <li key={t.id} className="flex gap-10">
                <span className="w-[22px] text-[12px] font-bold text-text-tertiary tabular-nums text-right">{i + 1}</span>
                <div className="min-w-0 flex-1 space-y-4">
                  <p className="flex flex-wrap items-center gap-6 text-[13px] font-semibold text-text-primary">
                    {t.titol}
                    <span className={`text-[10px] font-bold px-6 py-[1px] rounded-pill border ${CLS_PRIORITAT[t.prioritat]}`}>{PRIORITAT_TEMA_LABEL[t.prioritat]}</span>
                  </p>
                  {t.objectiu && <p className="text-[12px] text-text-secondary">Objectiu: {t.objectiu}</p>}
                  {t.descripcio && <p className="text-[12px] text-text-secondary whitespace-pre-wrap">{t.descripcio}</p>}
                  {t.preguntes.length > 0 && (
                    <ul className="list-disc pl-16 text-[12px] text-text-primary space-y-2">
                      {t.preguntes.map((p, k) => (
                        <li key={k}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </Seccio>
    );
  }

  return (
    <Seccio
      id="fitxa-temes"
      titol="Temes a tractar"
      icon={<ListChecks size={14} />}
      n={temes.filter((t) => t.titol.trim()).length}
      subtitol="La IA prepararà preguntes i arguments per a cada tema. Ordena'ls per importància."
      dreta={<EstatDesament estat={estat} error={error} onReintenta={() => envia(temes)} />}
    >
      {temes.length === 0 ? (
        <p className="text-[12px] text-text-secondary mb-10">Encara no hi ha temes. Afegeix-ne un o enganxa&apos;n una llista.</p>
      ) : (
        <ol className="space-y-8 mb-12">
          {temes.map((t, i) => {
            const obert = oberts.has(t.id);
            return (
              <li key={t.id} className="rounded-small border border-border bg-background/50">
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-6 p-6">
                  <span className="w-[20px] text-[12px] font-bold text-text-tertiary tabular-nums text-right shrink-0" aria-hidden>
                    {i + 1}
                  </span>
                  <input
                    id={`tema-${t.id}`}
                    value={t.titol}
                    onChange={(e) => actualitza(t.id, { titol: e.target.value })}
                    onBlur={() => pendent.current && envia(pendent.current)}
                    maxLength={400}
                    placeholder="P. ex. Inversions del capítol 6"
                    aria-label={`Títol del tema ${i + 1}`}
                    className={`${fieldCls} h-[34px] flex-1 min-w-[160px] font-semibold`}
                  />
                  <select
                    value={t.prioritat}
                    onChange={(e) => actualitza(t.id, { prioritat: e.target.value as PrioritatTema }, true)}
                    aria-label={`Prioritat del tema ${i + 1}`}
                    className={`h-[32px] px-8 rounded-small border text-[12px] font-semibold ${CLS_PRIORITAT[t.prioritat]}`}
                  >
                    {PRIORITATS_TEMA.map((p) => (
                      <option key={p} value={p}>
                        {PRIORITAT_TEMA_LABEL[p]}
                      </option>
                    ))}
                  </select>
                  <span className="flex items-center ml-auto">
                    <IconButton label={`Puja el tema ${i + 1}`} size={32} onClick={() => mou(i, -1)} disabled={i === 0}>
                      <ArrowUp size={14} />
                    </IconButton>
                    <IconButton label={`Baixa el tema ${i + 1}`} size={32} onClick={() => mou(i, 1)} disabled={i === temes.length - 1}>
                      <ArrowDown size={14} />
                    </IconButton>
                    <IconButton
                      label={obert ? "Amaga els detalls" : "Objectiu, context i preguntes"}
                      size={32}
                      onClick={() => commutaObert(t.id)}
                      aria-expanded={obert}
                      aria-controls={`tema-det-${t.id}`}
                    >
                      <ChevronDown size={14} className={`transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} />
                    </IconButton>
                    <IconButton label={`Treu el tema ${i + 1}`} tone="danger" size={32} onClick={() => canvia(temes.filter((x) => x.id !== t.id), true)}>
                      <X size={14} />
                    </IconButton>
                  </span>
                </div>
                {!obert && (t.objectiu || t.preguntes.length > 0) && (
                  <p className="px-10 pb-8 pl-[34px] text-[11px] text-text-secondary truncate">
                    {t.objectiu ? `Objectiu: ${t.objectiu}` : ""}
                    {t.objectiu && t.preguntes.length ? " · " : ""}
                    {t.preguntes.length ? `${t.preguntes.length} ${t.preguntes.length === 1 ? "pregunta" : "preguntes"}` : ""}
                  </p>
                )}
                {obert && (
                  <div id={`tema-det-${t.id}`} className="px-10 pb-10 sm:pl-[34px] space-y-10">
                    <label className="block">
                      <span className="block text-[11px] font-semibold text-text-secondary mb-4">Què en volem treure</span>
                      <input
                        value={t.objectiu ?? ""}
                        onChange={(e) => actualitza(t.id, { objectiu: e.target.value || null })}
                        maxLength={1000}
                        placeholder="P. ex. Saber si la reforma de la piscina té partida"
                        className={`${fieldCls} h-[34px]`}
                      />
                    </label>
                    <label className="block">
                      <span className="block text-[11px] font-semibold text-text-secondary mb-4">Context o notes</span>
                      <textarea
                        value={t.descripcio ?? ""}
                        onChange={(e) => actualitza(t.id, { descripcio: e.target.value || null })}
                        rows={2}
                        maxLength={4000}
                        className={`${textareaCls} resize-y text-[13px]`}
                      />
                    </label>
                    <Preguntes temaN={i + 1} preguntes={t.preguntes} onChange={(p) => actualitza(t.id, { preguntes: p })} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <div className="flex flex-wrap gap-6">
        <ActionButton size="sm" variant="secondary" onClick={afegeix} disabled={temes.length >= 40}>
          <Plus size={12} aria-hidden /> Afegeix un tema
        </ActionButton>
        <ActionButton size="sm" variant="ghost" onClick={() => setEnganxa(true)} disabled={temes.length >= 40}>
          <ClipboardPaste size={12} aria-hidden /> Enganxa&apos;n uns quants
        </ActionButton>
      </div>

      <EnganxaTemes
        open={enganxa}
        onClose={() => setEnganxa(false)}
        onAfegeix={(titols) => {
          const nous = titols.slice(0, 40 - temes.length).map((titol) => ({ id: nouIdTema(), titol, descripcio: null, prioritat: "MITJANA" as const, objectiu: null, preguntes: [] }));
          canvia([...temes, ...nous], true);
          setEnganxa(false);
        }}
      />
    </Seccio>
  );
}

function Preguntes({ temaN, preguntes, onChange }: { temaN: number; preguntes: string[]; onChange: (p: string[]) => void }) {
  return (
    <div>
      <p className="text-[11px] font-semibold text-text-secondary mb-4">Preguntes que volem fer</p>
      <ul className="space-y-4">
        {preguntes.map((p, k) => (
          <li key={k} className="flex items-center gap-4">
            <span className="text-text-tertiary text-[12px] w-[12px]" aria-hidden>
              ?
            </span>
            <input
              value={p}
              onChange={(e) => onChange(preguntes.map((x, j) => (j === k ? e.target.value : x)))}
              maxLength={800}
              aria-label={`Pregunta ${k + 1} del tema ${temaN}`}
              className={`${fieldCls} h-[32px] flex-1`}
            />
            <IconButton label={`Treu la pregunta ${k + 1}`} tone="danger" size={32} onClick={() => onChange(preguntes.filter((_, j) => j !== k))}>
              <X size={13} />
            </IconButton>
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={preguntes.length >= 20}
        onClick={() => onChange([...preguntes, ""])}
        className="mt-6 inline-flex items-center gap-4 min-h-[28px] px-6 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light disabled:opacity-40"
      >
        <Plus size={12} aria-hidden /> Afegeix una pregunta
      </button>
    </div>
  );
}

function EnganxaTemes({ open, onClose, onAfegeix }: { open: boolean; onClose: () => void; onAfegeix: (t: string[]) => void }) {
  const [text, setText] = useState("");
  const linies = text
    .split(/\r?\n/)
    .map(netejaLinia)
    .filter(Boolean)
    .map((l) => l.slice(0, 400));
  return (
    <Modal open={open} onClose={onClose} title="Enganxa temes" subtitle="Un tema per línia. Es treuen la numeració i les vinyetes." width={520}>
      <textarea
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={8}
        aria-label="Temes, un per línia"
        placeholder={"1. Inversions del capítol 6\n2. Ingressos per l'IBI\n- Calendari de la piscina"}
        className={`${textareaCls} resize-y text-[13px]`}
      />
      <p className="mt-6 text-[12px] text-text-secondary" aria-live="polite">
        {linies.length ? `S'afegiran ${linies.length} ${linies.length === 1 ? "tema" : "temes"}.` : "Encara no hi ha cap tema."}
      </p>
      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 mt-14">
        <ActionButton variant="secondary" onClick={onClose}>
          Cancel·la
        </ActionButton>
        <ActionButton
          disabled={!linies.length}
          onClick={() => {
            onAfegeix(linies);
            setText("");
          }}
        >
          Afegeix-los
        </ActionButton>
      </div>
    </Modal>
  );
}

export function EstatDesament({ estat, error, onReintenta }: { estat: "net" | "brut" | "desant" | "desat" | "error"; error: string | null; onReintenta: () => void }) {
  return (
    <span role="status" aria-live="polite" className="text-[11px] inline-flex items-center gap-4">
      {estat === "desant" && (
        <span className="inline-flex items-center gap-4 text-text-secondary">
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
        <span className="inline-flex items-center gap-4 text-red-700" title={error ?? undefined}>
          <AlertCircle size={11} aria-hidden /> No s&apos;ha pogut desar.{" "}
          <button type="button" onClick={onReintenta} className="underline font-semibold">
            Torna-ho a provar
          </button>
        </span>
      )}
    </span>
  );
}
