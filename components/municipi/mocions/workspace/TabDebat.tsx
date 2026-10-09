"use client";

/**
 * Pestanya «Debat»: argumentari (missatge clau, arguments amb dades),
 * intervenció oral amb durada estimada i mode lectura a pantalla completa
 * amb cronòmetre, rèpliques per grup, preguntes difícils i frases curtes.
 */

import { useEffect, useRef, useState } from "react";
import { MessageCircleQuestion, MessagesSquare, Mic, Minus, Pause, Play, Plus, Quote, RotateCcw, Swords, Timer, X } from "lucide-react";
import { ActionButton, BodyPortal, EmptyState, IconButton } from "@/components/municipi/tauler/ui";
import { BotoCopia, Seccio } from "@/components/municipi/decrets/detall/comu";
import { Desplegable, tempsRelatiu } from "@/components/municipi/preparacio/ui";
import type { ArgumentariMocio } from "@/lib/municipi-mocions-api";
import { BotoIA, useMocioCtx } from "./context";

/** Ritme de lectura en veu alta (paraules per minut) */
const PPM = 130;

function durada(text: string): { paraules: number; segons: number } {
  const paraules = text.trim() ? text.trim().split(/\s+/).length : 0;
  return { paraules, segons: Math.round((paraules / PPM) * 60) };
}
function mmss(s: number): string {
  const neg = s < 0;
  const a = Math.abs(s);
  return `${neg ? "−" : ""}${Math.floor(a / 60)}:${String(a % 60).padStart(2, "0")}`;
}

export function TabDebat() {
  const { m } = useMocioCtx();
  const a = m.argumentari;
  if (!a) {
    return (
      <div className="rounded-card border border-border bg-surface shadow-card">
        <EmptyState
          icon={<MessagesSquare size={20} />}
          title="Encara no hi ha argumentari"
          text="La IA prepararà el missatge clau, els arguments amb dades, una intervenció oral cronometrada, rèpliques per a cada grup i les preguntes difícils que et poden fer."
          action={<BotoIA operacio="ARGUMENTARI" label="Prepara l'argumentari" variant="primary" />}
        />
      </div>
    );
  }
  return <Argumentari a={a} />;
}

function Argumentari({ a }: { a: ArgumentariMocio }) {
  const { m } = useMocioCtx();
  const [lectura, setLectura] = useState(false);
  const d = durada(a.intervencio.text);
  const objectiu = a.intervencio.minuts * 60;
  const desviacio = d.segons - objectiu;
  const color = Math.abs(desviacio) <= objectiu * 0.1 ? "text-emerald-700" : desviacio > 0 ? "text-rose-700" : "text-amber-800";

  return (
    <div className="space-y-16">
      <section aria-label="Missatge clau" className="rounded-card border border-brand/20 bg-brand-light/50 p-14 sm:p-16">
        <div className="flex items-start gap-10">
          <Quote size={18} className="text-brand shrink-0 mt-2" aria-hidden />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand">Missatge clau</p>
            <p className="mt-4 text-[17px] font-semibold leading-snug text-text-primary">{a.missatgeClau}</p>
          </div>
          <BotoCopia text={a.missatgeClau} label="Copia el missatge clau" />
        </div>
        <div className="mt-10 flex flex-wrap items-center gap-8">
          <span className="text-[11px] text-text-tertiary">Generat {tempsRelatiu(m.argumentariAt)}</span>
          <span className="flex-1" />
          <BotoIA operacio="ARGUMENTARI" label="Torna a generar" size="sm" />
        </div>
      </section>

      <div className="grid gap-16 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] items-start">
        <Seccio
          id="debat-intervencio"
          titol="Intervenció al ple"
          icon={<Mic size={14} />}
          subtitol={
            <span className="tabular-nums">
              Objectiu {a.intervencio.minuts} min · {d.paraules} paraules ·{" "}
              <span className={`font-semibold ${color}`}>
                ≈ {mmss(d.segons)} en veu alta {Math.abs(desviacio) > objectiu * 0.1 ? (desviacio > 0 ? "(massa llarga)" : "(curta)") : ""}
              </span>
            </span>
          }
          dreta={
            <>
              <BotoCopia text={a.intervencio.text} label="Copia la intervenció" />
              <ActionButton size="sm" onClick={() => setLectura(true)}>
                <Timer size={12} aria-hidden /> Mode lectura
              </ActionButton>
            </>
          }
        >
          <div className="text-[14px] leading-[1.75] text-text-primary whitespace-pre-wrap">{a.intervencio.text}</div>
        </Seccio>

        <div className="space-y-16 min-w-0">
          <Seccio id="debat-arguments" titol="Arguments" icon={<Swords size={14} />} n={a.arguments.length}>
            <ol className="space-y-12">
              {a.arguments.map((x, i) => (
                <li key={i} className="flex gap-10">
                  <span className="w-[22px] h-[22px] rounded-full bg-brand-light text-brand text-[11px] font-bold flex items-center justify-center shrink-0" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-text-primary">{x.titol}</p>
                    <p className="mt-2 text-[12px] leading-relaxed text-text-secondary">{x.text}</p>
                    {x.dada && (
                      <p className="mt-4 inline-flex items-start gap-4 rounded-small bg-amber-50 border border-amber-200 px-8 py-4 text-[12px] font-semibold text-amber-900">
                        {x.dada}
                        {x.font && <span className="font-normal text-amber-800">· {x.font}</span>}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </Seccio>
          {a.frasesCurtes.length > 0 && (
            <Seccio id="debat-frases" titol="Frases curtes" icon={<Quote size={14} />} subtitol="Per tancar torns, titulars o xarxes.">
              <ul className="space-y-6">
                {a.frasesCurtes.map((f, i) => (
                  <li key={i} className="flex items-start gap-6 rounded-small border border-border bg-background/60 px-10 py-6">
                    <p className="flex-1 text-[13px] font-medium text-text-primary">«{f}»</p>
                    <BotoCopia text={f} label="Copia la frase" size={28} />
                  </li>
                ))}
              </ul>
            </Seccio>
          )}
        </div>
      </div>

      {a.repliques.length > 0 && (
        <Seccio id="debat-repliques" titol="Rèpliques per grup" icon={<MessagesSquare size={14} />} n={a.repliques.length}>
          <ul className="grid gap-12 md:grid-cols-2">
            {a.repliques.map((r, i) => {
              const g = m.grups.find((x) => (x.sigles || x.nom).toLowerCase() === r.grup.toLowerCase() || x.nom.toLowerCase() === r.grup.toLowerCase());
              return (
                <li key={i} className="rounded-small border border-border p-12" style={{ borderLeftWidth: 3, borderLeftColor: g?.color ?? "#94a3b8" }}>
                  <p className="text-[13px] font-semibold text-text-primary">{r.grup}</p>
                  <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">
                    <span className="font-semibold">Dirà:</span> {r.argumentPrevist}
                  </p>
                  <p className="mt-6 text-[13px] text-text-primary leading-relaxed">
                    <span className="font-semibold text-brand">Resposta:</span> {r.resposta}
                  </p>
                </li>
              );
            })}
          </ul>
        </Seccio>
      )}

      {a.preguntesDificils.length > 0 && (
        <Seccio id="debat-preguntes" titol="Preguntes difícils" icon={<MessageCircleQuestion size={14} />} n={a.preguntesDificils.length}>
          <div className="space-y-6">
            {a.preguntesDificils.map((p, i) => (
              <Desplegable key={i} titol={p.pregunta}>
                <p className="text-[13px] leading-relaxed text-text-primary">{p.resposta}</p>
              </Desplegable>
            ))}
          </div>
        </Seccio>
      )}

      {lectura && <ModeLectura text={a.intervencio.text} minuts={a.intervencio.minuts} titol={m.titol} onClose={() => setLectura(false)} />}
    </div>
  );
}

/** Text gran per llegir al ple, amb cronòmetre opcional i mida de lletra ajustable. */
function ModeLectura({ text, minuts, titol, onClose }: { text: string; minuts: number; titol: string; onClose: () => void }) {
  const [mida, setMida] = useState(26);
  const [enMarxa, setEnMarxa] = useState(false);
  const [segons, setSegons] = useState(0);
  const dialegRef = useRef<HTMLDivElement>(null);
  const objectiu = minuts * 60;

  useEffect(() => {
    if (!enMarxa) return;
    const t = window.setInterval(() => setSegons((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [enMarxa]);
  useEffect(() => {
    dialegRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === " " && (e.target as HTMLElement).tagName !== "BUTTON") {
        e.preventDefault();
        setEnMarxa((x) => !x);
      }
    };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const restant = objectiu - segons;
  const to = restant < 0 ? "text-rose-400" : restant <= 30 ? "text-amber-300" : "text-white";
  const pct = Math.min(100, (segons / objectiu) * 100);

  return (
    <BodyPortal>
      <div ref={dialegRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Mode lectura de la intervenció" className="fixed inset-0 z-[300] flex flex-col bg-slate-950 text-white outline-none">
        <div className="flex flex-wrap items-center gap-8 px-16 py-10 border-b border-white/10">
          <p className="flex-1 min-w-[160px] text-[12px] text-white/60 truncate">{titol}</p>
          <div className="flex items-center gap-4" aria-label="Mida de la lletra">
            <IconButton label="Lletra més petita" tone="onDark" size={36} onClick={() => setMida((x) => Math.max(16, x - 2))}>
              <Minus size={16} />
            </IconButton>
            <span className="text-[11px] text-white/60 tabular-nums w-[32px] text-center">{mida}px</span>
            <IconButton label="Lletra més gran" tone="onDark" size={36} onClick={() => setMida((x) => Math.min(48, x + 2))}>
              <Plus size={16} />
            </IconButton>
          </div>
          <div className="flex items-center gap-6 pl-8 border-l border-white/10">
            <span className={`text-[22px] font-bold tabular-nums ${to}`} aria-live="off" title={restant < 0 ? "Temps exhaurit" : "Temps restant"}>
              {mmss(restant)}
            </span>
            <IconButton label={enMarxa ? "Atura el cronòmetre" : "Engega el cronòmetre"} tone="onDark" size={36} onClick={() => setEnMarxa((x) => !x)}>
              {enMarxa ? <Pause size={16} /> : <Play size={16} />}
            </IconButton>
            <IconButton
              label="Reinicia el cronòmetre"
              tone="onDark"
              size={36}
              onClick={() => {
                setEnMarxa(false);
                setSegons(0);
              }}
            >
              <RotateCcw size={16} />
            </IconButton>
          </div>
          <IconButton label="Surt del mode lectura" tone="onDark" size={36} onClick={onClose}>
            <X size={18} />
          </IconButton>
        </div>
        <div role="progressbar" aria-label="Temps consumit" aria-valuemin={0} aria-valuemax={objectiu} aria-valuenow={Math.min(segons, objectiu)} className="h-[3px] bg-white/10">
          <div className={`h-full transition-all motion-reduce:transition-none ${restant < 0 ? "bg-rose-500" : restant <= 30 ? "bg-amber-400" : "bg-emerald-400"}`} style={{ width: `${pct}%` }} />
        </div>
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-[860px] mx-auto px-20 sm:px-40 py-32 whitespace-pre-wrap leading-[1.6] font-medium" style={{ fontSize: mida }}>
            {text}
          </div>
        </div>
        <p className="px-16 py-8 text-[11px] text-white/40 border-t border-white/10">Espai: engega o atura el cronòmetre · Esc: surt</p>
      </div>
    </BodyPortal>
  );
}
