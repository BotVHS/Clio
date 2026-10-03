"use client";

/**
 * Xat amb la IA sobre el dossier del ple. Resposta no en temps real (pot trigar
 * uns minuts): indicador d'escriptura amb temps transcorregut. Les cites
 * [REF:id] es mostren com a xips enllaçats a decrets, acords, documents i compromisos.
 */

import { Fragment, useEffect, useRef, useState } from "react";
import { AlertCircle, ArrowUp, Bot, Eraser, RotateCcw, Settings, Sparkles } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, IconButton } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { REF_XAT_RE, type RefFont } from "@/lib/municipi-preparacio";
import type { MissatgeXat, PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { errorText, useBuidaXat, usePreguntaXat, useXat } from "./usePreparacio";
import { BotoCopiar } from "./informe/comu";
import { Confirmacio, FontXip, dataHora, useRefs, type Refs } from "./ui";

const SUGGERIMENTS = [
  "Quins decrets podríem fiscalitzar?",
  "Resumeix les mocions i què hi votem",
  "Redacta 3 preguntes per al torn de precs i preguntes",
  "Quines promeses incomplertes podem fer servir?",
];

export function XatPreparacio({ p, potEditar, enCalaix = false }: { p: PreparacioDetall; potEditar: boolean; enCalaix?: boolean }) {
  const { basePath, can } = useMunicipi();
  const toast = useToast();
  const xat = useXat(p.id);
  const pregunta = usePreguntaXat(p.id);
  const buida = useBuidaXat(p.id);
  const [text, setText] = useState("");
  const [ultim, setUltim] = useState<string | null>(null);
  const [confirma, setConfirma] = useState(false);
  const llistaRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const model = xat.data?.model ?? p.model;
  const missatges = xat.data?.missatges ?? [];
  const potEscriure = potEditar && !!model;

  // Desplaça al final quan arriben missatges nous o mentre la IA escriu
  useEffect(() => {
    const el = llistaRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [missatges.length, pregunta.isPending]);

  const envia = (m: string) => {
    const t = m.trim();
    if (!t || pregunta.isPending) return;
    setUltim(t);
    setText("");
    // Si falla, el missatge d'error ofereix «Torna-ho a provar» amb la mateixa pregunta
    pregunta.mutate(t);
  };

  return (
    <section
      aria-label="Xat amb la IA sobre el dossier"
      className={`flex flex-col min-h-0 ${enCalaix ? "h-full" : "rounded-card border border-border bg-surface shadow-card h-[min(78vh,760px)] min-h-[420px]"}`}
    >
      <header className={`flex items-center gap-8 ${enCalaix ? "pb-10" : "px-14 py-10 border-b border-border"}`}>
        <Bot size={16} className="text-brand shrink-0" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-text-primary">Pregunta al dossier</p>
          <p className="text-[11px] text-text-secondary truncate">{model ? <>Model: {model.split("/").pop()}</> : "Sense model d'IA configurat"}</p>
        </div>
        {potEditar && missatges.length > 0 && (
          <IconButton label="Esborra la conversa" tone="danger" size={32} onClick={() => setConfirma(true)}>
            <Eraser size={14} />
          </IconButton>
        )}
      </header>

      <div
        ref={llistaRef}
        role="log"
        aria-live="polite"
        aria-busy={pregunta.isPending}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-12 ${enCalaix ? "py-8" : "px-14 py-14"} bg-background/40`}
      >
        {xat.isLoading ? (
          <div className="space-y-10" aria-label="Carregant la conversa">
            <Skeleton className="h-[48px] w-2/3" />
            <Skeleton className="h-[72px] w-4/5 ml-auto" />
          </div>
        ) : xat.isError ? (
          <div role="alert" className="rounded-small border border-red-200 bg-red-50 p-12 flex flex-wrap items-center gap-10">
            <p className="flex-1 text-[12px] text-red-800">No s&apos;ha pogut carregar la conversa: {errorText(xat.error)}</p>
            <ActionButton size="sm" variant="secondary" onClick={() => xat.refetch()}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
          </div>
        ) : missatges.length === 0 && !pregunta.isPending ? (
          <div className="h-full flex flex-col items-center justify-center text-center gap-10 py-20">
            <span className="w-[40px] h-[40px] rounded-full bg-brand-light text-brand flex items-center justify-center" aria-hidden>
              <Sparkles size={18} />
            </span>
            <p className="text-[13px] font-semibold text-text-primary">Pregunta el que vulguis sobre el material del ple</p>
            <p className="text-[12px] text-text-secondary max-w-[360px] leading-relaxed">
              La IA té l&apos;ordre del dia, els documents, els decrets, els acords de la JGL, els compromisos i l&apos;informe vigent. Cita les fonts perquè
              les puguis comprovar.
            </p>
          </div>
        ) : (
          missatges.map((m) => <Missatge key={m.id} m={m} />)
        )}
        {pregunta.isPending && <Escrivint />}
        {pregunta.isError && !pregunta.isPending && (
          <div role="alert" className="rounded-small border border-red-200 bg-red-50 px-12 py-8 flex flex-wrap items-center gap-8">
            <AlertCircle size={14} className="text-red-700 shrink-0" aria-hidden />
            <p className="flex-1 min-w-[160px] text-[12px] text-red-800">{errorText(pregunta.error)}</p>
            {ultim && (
              <ActionButton size="sm" variant="secondary" onClick={() => envia(ultim)}>
                <RotateCcw size={12} aria-hidden /> Torna-ho a provar
              </ActionButton>
            )}
          </div>
        )}
      </div>

      <footer className={`${enCalaix ? "pt-10" : "px-14 py-10 border-t border-border"} space-y-8`}>
        {!model ? (
          <div className="flex gap-8 rounded-small border border-amber-200 bg-amber-50 px-10 py-8">
            <Settings size={14} className="text-amber-700 shrink-0 mt-2" aria-hidden />
            <p className="text-[12px] text-amber-900 leading-relaxed">
              El xat necessita un model d&apos;IA. Un administrador l&apos;ha de configurar a{" "}
              {can("permisos", "EDIT") ? (
                <a href={`${basePath}/configuracio?seccio=ia`} className="font-semibold underline">
                  Configuració → Model d&apos;IA → Preparació del ple
                </a>
              ) : (
                <strong className="font-semibold">Configuració → Model d&apos;IA → Preparació del ple</strong>
              )}
              .
            </p>
          </div>
        ) : !potEditar ? (
          <p className="text-[12px] text-text-tertiary">El teu rol només permet llegir la conversa.</p>
        ) : (
          <>
            {missatges.length < 4 && !pregunta.isPending && (
              <div className="flex gap-6 overflow-x-auto hide-scrollbar -mx-2 px-2" aria-label="Suggeriments">
                {SUGGERIMENTS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => envia(s)}
                    className="shrink-0 min-h-[32px] px-10 rounded-pill border border-border bg-surface text-[12px] text-text-secondary hover:text-brand hover:border-brand/40 hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                envia(text);
              }}
              className="flex items-end gap-8"
            >
              <label className="flex-1 min-w-0">
                <span className="sr-only">Escriu la pregunta</span>
                <textarea
                  ref={inputRef}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      envia(text);
                    }
                  }}
                  rows={Math.min(6, Math.max(1, text.split("\n").length))}
                  maxLength={4000}
                  disabled={!potEscriure}
                  placeholder="Escriu la pregunta… (Maj+Retorn per a una línia nova)"
                  className="w-full px-12 py-8 bg-surface border border-border rounded-card text-[13px] text-text-primary placeholder:text-text-tertiary leading-relaxed resize-none outline-none focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15"
                />
              </label>
              <button
                type="submit"
                aria-label="Envia la pregunta"
                title="Envia"
                disabled={!text.trim() || pregunta.isPending || !potEscriure}
                className="w-[40px] h-[40px] shrink-0 rounded-full bg-brand text-white flex items-center justify-center hover:bg-brand-hover disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand/60"
              >
                <ArrowUp size={18} aria-hidden />
              </button>
            </form>
            {text.length > 3500 && <p className="text-[11px] text-amber-800 tabular-nums">{text.length} / 4.000 caràcters</p>}
          </>
        )}
      </footer>

      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Esborrar la conversa?"
        text="S'esborraran tots els missatges d'aquest projecte per a tot l'equip. L'informe i els materials no es toquen."
        accio="Esborra la conversa"
        loading={buida.isPending}
        onConfirm={() =>
          buida.mutate(undefined, {
            onSuccess: () => {
              setConfirma(false);
              toast.success("Conversa esborrada");
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </section>
  );
}

function Escrivint() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setS((x) => x + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  const temps = s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`;
  return (
    <div className="flex items-start gap-8" role="status">
      <span className="w-[28px] h-[28px] rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0" aria-hidden>
        <Bot size={14} />
      </span>
      <div className="rounded-card rounded-tl-[4px] border border-border bg-surface px-12 py-10">
        <span className="inline-flex items-center gap-4" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className="w-[6px] h-[6px] rounded-full bg-brand/60 animate-bounce motion-reduce:animate-none" style={{ animationDelay: `${i * 150}ms` }} />
          ))}
        </span>
        <p className="text-[11px] text-text-secondary mt-4">
          La IA està llegint el dossier… <span className="tabular-nums">{temps}</span>
          {s > 20 && <span className="block text-text-tertiary">Les respostes llargues poden trigar uns minuts.</span>}
        </p>
      </div>
    </div>
  );
}

function Missatge({ m }: { m: MissatgeXat }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-card rounded-tr-[4px] bg-brand text-white px-12 py-8">
          <p className="text-[13px] leading-relaxed whitespace-pre-wrap break-words">{m.content}</p>
          <p className="text-[10px] text-white/70 mt-2 text-right">{dataHora(m.createdAt)}</p>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-8">
      <span className="w-[28px] h-[28px] rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0" aria-hidden>
        <Bot size={14} />
      </span>
      <div className="min-w-0 max-w-[92%] rounded-card rounded-tl-[4px] border border-border bg-surface px-12 py-10">
        <RespostaIA text={m.content} />
        <div className="flex items-center gap-6 mt-6 pt-6 border-t border-border">
          <p className="flex-1 text-[10px] text-text-tertiary truncate">
            {dataHora(m.createdAt)}
            {m.model ? ` · ${m.model.split("/").pop()}` : ""}
          </p>
          <BotoCopiar text={m.content.replace(REF_XAT_RE, "").replace(/[ \t]+\n/g, "\n")} compacte label="Copia la resposta" />
        </div>
      </div>
    </div>
  );
}

// ─── Resposta amb format i cites ─────────────────────────────────────────────

/** Converteix un id citat en una font del dossier (o null si no se sap què és) */
function fontDesDeId(refs: Refs, id: string): RefFont | { nom: string } | null {
  if (refs.decrets.has(id)) return { tipus: "DECRET", id };
  if (refs.acords.has(id)) return { tipus: "JUNTA_ACORD", id };
  if (refs.documents.has(id)) return { tipus: refs.documents.get(id)!.tipus === "MOCIO" ? "MOCIO" : "DOCUMENT", id };
  if (refs.compromisos.has(id)) return { tipus: "COMPROMIS", id };
  const g = refs.grups.get(id);
  if (g) return { nom: g.sigles || g.nom };
  const r = refs.regidors.get(id);
  if (r) return { nom: r.nom };
  return null;
}

function Cita({ id }: { id: string }) {
  const refs = useRefs();
  const f = fontDesDeId(refs, id);
  if (!f) {
    return (
      <span className="inline-flex items-center px-6 mx-[1px] rounded-pill border border-dashed border-border text-[10px] text-text-tertiary align-baseline" title={`Referència no trobada al dossier: ${id}`}>
        font
      </span>
    );
  }
  if ("nom" in f) return <span className="font-semibold">{f.nom}</span>;
  return (
    <span className="inline-flex align-middle mx-[1px] max-w-[260px]">
      <FontXip font={f} />
    </span>
  );
}

function enLinia(text: string, key: string): React.ReactNode[] {
  // Primer les cites, després negretes/cursives
  return text.split(/(\[REF:[^\]]+\])/g).flatMap((part, i) => {
    const m = part.match(/^\[REF:([^\]]+)\]$/);
    if (m) {
      return m[1]
        .split(/[,;]\s*/)
        .map((id) => id.replace(/^REF:/, "").trim())
        .filter(Boolean)
        .map((id, j) => <Cita key={`${key}-${i}-${j}`} id={id} />);
    }
    return part.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g).map((p, j) => {
      const k = `${key}-${i}-${j}`;
      if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k} className="font-semibold">{p.slice(2, -2)}</strong>;
      if (/^\*[^*\n]+\*$/.test(p)) return <em key={k}>{p.slice(1, -1)}</em>;
      if (/^`[^`]+`$/.test(p)) return <code key={k} className="px-3 rounded-[3px] bg-background text-[12px]">{p.slice(1, -1)}</code>;
      return <Fragment key={k}>{p}</Fragment>;
    });
  });
}

/** Markdown mínim: títols, llistes (- i 1.), paràgrafs, negretes i cites [REF:id] */
function RespostaIA({ text }: { text: string }) {
  const linies = text.split("\n");
  const blocs: React.ReactNode[] = [];
  let llista: { ordenada: boolean; items: string[] } | null = null;
  const tancaLlista = (k: number) => {
    if (!llista) return;
    const L = llista;
    const Tag = L.ordenada ? "ol" : "ul";
    blocs.push(
      <Tag key={`l${k}`} className={`${L.ordenada ? "list-decimal" : "list-disc"} pl-20 space-y-3 marker:text-text-tertiary`}>
        {L.items.map((it, i) => (
          <li key={i}>{enLinia(it, `l${k}-${i}`)}</li>
        ))}
      </Tag>
    );
    llista = null;
  };
  linies.forEach((l, i) => {
    const vinyeta = l.match(/^\s*[-•*]\s+(.*)$/);
    const numerada = l.match(/^\s*\d+[.)]\s+(.*)$/);
    if (vinyeta || numerada) {
      const ordenada = !!numerada;
      if (llista && llista.ordenada !== ordenada) tancaLlista(i);
      if (!llista) llista = { ordenada, items: [] };
      llista.items.push((vinyeta ?? numerada)![1]);
      return;
    }
    tancaLlista(i);
    if (!l.trim()) return;
    const titol = l.match(/^#{1,4}\s+(.*)$/);
    if (titol) {
      blocs.push(
        <p key={i} className="text-[13px] font-bold text-text-primary pt-4">
          {enLinia(titol[1], `t${i}`)}
        </p>
      );
      return;
    }
    blocs.push(<p key={i}>{enLinia(l, `p${i}`)}</p>);
  });
  tancaLlista(linies.length);
  return <div className="space-y-6 text-[13px] leading-relaxed text-text-primary break-words">{blocs}</div>;
}
