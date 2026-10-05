"use client";

/**
 * Actuació dels nostres regidors (notes per dimensions, punts forts i a
 * millorar, missatges, arguments, rèpliques i cites), preguntes i precs amb la
 * resposta del govern, i atacs rebuts.
 */

import { Check, MessageCircleQuestion, ShieldAlert, UserRound, X } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import {
  COLOR_GESTIO_REPLICA,
  COLOR_ESTAT_FORMULACIO,
  COLOR_IMPACTE,
  COLOR_TO_INTERVENCIO,
  COLOR_VALORACIO_RESPOSTA,
  DIMENSIONS_ACTUACIO,
  DIMENSIO_ACTUACIO_LABEL,
  ESTAT_FORMULACIO_LABEL,
  GESTIO_REPLICA_LABEL,
  IMPACTE_LABEL,
  TO_INTERVENCIO_LABEL,
  VALORACIO_RESPOSTA_LABEL,
  type ActuacioRegidor,
  type AtacRebut,
  type PreguntaPrecConclusions,
} from "@/lib/municipi-conclusions";
import { Bloc, Desplegable, Fonts, Vinyetes, Xip, nomRegidor, useRefs } from "@/components/municipi/preparacio/ui";
import { AccioXip, GravetatXip, PrioritatXip, PuntRef, Targeta, TextCopiable, ACCENT_GRAVETAT } from "@/components/municipi/preparacio/informe/comu";
import { BarraNota, Cites, Linia, Minut, NotaAnell, QuiMarca, idSeccio } from "./comu";

// ─── Actuació dels regidors ──────────────────────────────────────────────────

export function SeccioActuacio({ items }: { items: ActuacioRegidor[] }) {
  return (
    <Seccio id={idSeccio("actuacioRegidors")} titol="Actuació dels nostres regidors" icon={<UserRound size={14} />} n={items.length}>
      <div className="space-y-14">
        {items.map((a, i) => (
          <Regidor key={`${a.regidorId ?? a.nom}-${i}`} a={a} />
        ))}
      </div>
    </Seccio>
  );
}

function durada(s: number | undefined): string | null {
  if (!s) return null;
  const m = Math.floor(s / 60);
  return m ? `${m} min ${String(s % 60).padStart(2, "0")} s` : `${s} s`;
}

function Regidor({ a }: { a: ActuacioRegidor }) {
  const refs = useRefs();
  const reg = a.regidorId ? refs.regidors.get(a.regidorId) : undefined;
  const nom = nomRegidor(refs, a.regidorId, a.nom) ?? "Regidor/a";
  const dims = DIMENSIONS_ACTUACIO.filter((d) => a.notes?.[d] != null);
  const stats = [
    a.nombreIntervencions != null ? { k: "Intervencions", v: String(a.nombreIntervencions) } : null,
    a.tempsParlatSegons ? { k: "Temps de paraula", v: durada(a.tempsParlatSegons)! } : null,
    a.puntsIntervinguts.length ? { k: "Punts", v: a.puntsIntervinguts.join(", ") } : null,
  ].filter(Boolean) as { k: string; v: string }[];

  return (
    <article className="rounded-small border border-border bg-surface overflow-hidden min-w-0">
      {/* Capçalera */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-12 px-12 sm:px-14 py-12 bg-background/60 border-b border-border">
        <div className="flex items-center gap-12 flex-1 min-w-0">
          <NotaAnell nota={a.notes?.global} mida={52} label={`Nota global de ${nom}`} />
          <div className="min-w-0">
            <h4 className="text-[15px] font-semibold text-text-primary leading-snug truncate">{nom}</h4>
            <p className="text-[11px] text-text-secondary truncate">{[reg?.carrec, a.present ? null : "No ha assistit al ple"].filter(Boolean).join(" · ") || "Regidor/a del grup"}</p>
            <div className="flex flex-wrap gap-4 mt-4">
              {a.to && (
                <Xip color={COLOR_TO_INTERVENCIO[a.to]} size="xs">
                  To {TO_INTERVENCIO_LABEL[a.to].toLowerCase()}
                </Xip>
              )}
              {a.temes.slice(0, 4).map((t) => (
                <Xip key={t} color="slate" size="xs">
                  {t}
                </Xip>
              ))}
            </div>
          </div>
        </div>
        {stats.length > 0 && (
          <dl className="flex flex-wrap gap-x-16 gap-y-6 sm:justify-end">
            {stats.map((s) => (
              <div key={s.k} className="min-w-0">
                <dt className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary">{s.k}</dt>
                <dd className="text-[14px] font-bold text-text-primary tabular-nums truncate max-w-[180px]">{s.v}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>

      <div className="px-12 sm:px-14 py-12 space-y-14">
        {a.resum && <p className="text-[13px] text-text-primary leading-relaxed">{a.resum}</p>}

        {dims.length > 0 && (
          <Bloc titol="Notes per dimensions">
            <div className="space-y-6">
              {dims.map((d) => (
                <BarraNota key={d} label={DIMENSIO_ACTUACIO_LABEL[d]} nota={a.notes?.[d]} />
              ))}
            </div>
            {a.notesComentari && <p className="text-[11px] text-text-secondary mt-6 leading-snug">{a.notesComentari}</p>}
          </Bloc>
        )}

        {(a.puntsForts.length > 0 || a.puntsMillorar.length > 0) && (
          <div className="grid gap-10 sm:grid-cols-2">
            {a.puntsForts.length > 0 && (
              <div className="rounded-small border border-emerald-200 bg-emerald-50/40 px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-emerald-800 mb-4">Punts forts</p>
                <Vinyetes items={a.puntsForts} className="!text-[12px]" marcador="+" />
              </div>
            )}
            {a.puntsMillorar.length > 0 && (
              <div className="rounded-small border border-amber-200 bg-amber-50/40 px-10 py-8">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-amber-800 mb-4">A millorar</p>
                <Vinyetes items={a.puntsMillorar} className="!text-[12px]" marcador="→" />
              </div>
            )}
          </div>
        )}

        {a.efectivitat && <Linia etiqueta="Què ha aconseguit">{a.efectivitat}</Linia>}
        {a.toComentari && <Linia etiqueta="To">{a.toComentari}</Linia>}

        {a.missatgesClau.length > 0 && (
          <Bloc titol="Missatges clau">
            <ul className="space-y-6">
              {a.missatgesClau.map((m, i) => (
                <li key={i} className="flex items-start gap-8 text-[12px] leading-snug">
                  {m.haPassat ? (
                    <Check size={14} className="text-emerald-600 shrink-0 mt-1" aria-label="Transmès" />
                  ) : (
                    <X size={14} className="text-rose-600 shrink-0 mt-1" aria-label="No transmès" />
                  )}
                  <div className="flex-1 min-w-0">
                    <p className="text-text-primary">{m.missatge}</p>
                    <div className="flex flex-wrap items-center gap-4 mt-3">
                      <Xip color={COLOR_IMPACTE[m.impacte]} size="xs">
                        Impacte {IMPACTE_LABEL[m.impacte].toLowerCase()}
                      </Xip>
                      <Minut inici={m.inici} />
                    </div>
                    <Fonts fonts={m.fonts} className="mt-3" />
                  </div>
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {(a.argumentsUsats.length > 0 || a.argumentsNoUsats.length > 0) && (
          <div className="grid gap-10 lg:grid-cols-2">
            {a.argumentsUsats.length > 0 && (
              <Bloc titol={`Arguments usats (${a.argumentsUsats.length})`}>
                <ul className="space-y-6">
                  {a.argumentsUsats.map((x, i) => (
                    <li key={i} className="text-[12px] leading-snug">
                      <p className="text-text-primary">{x.argument}</p>
                      <div className="flex flex-wrap items-center gap-4 mt-3">
                        <Xip color={COLOR_IMPACTE[x.efectivitat]} size="xs">
                          Efectivitat {IMPACTE_LABEL[x.efectivitat].toLowerCase()}
                        </Xip>
                        {x.puntNumero && <PuntRef numero={x.puntNumero} />}
                        <Minut inici={x.inici} />
                      </div>
                    </li>
                  ))}
                </ul>
              </Bloc>
            )}
            {a.argumentsNoUsats.length > 0 && (
              <Bloc titol={`Arguments que no s'han fet servir (${a.argumentsNoUsats.length})`}>
                <ul className="space-y-6">
                  {a.argumentsNoUsats.map((x, i) => (
                    <li key={i} className="text-[12px] leading-snug">
                      <p className="text-text-primary">
                        {x.argument} {x.puntNumero && <PuntRef numero={x.puntNumero} />}
                      </p>
                      {x.perQueImportava && <p className="text-text-secondary mt-2">{x.perQueImportava}</p>}
                    </li>
                  ))}
                </ul>
              </Bloc>
            )}
          </div>
        )}

        {a.errors.length > 0 && (
          <Bloc titol={`Errors i relliscades (${a.errors.length})`}>
            <ul className="space-y-6">
              {a.errors.map((e, i) => (
                <li key={i} className="rounded-small border border-border px-10 py-8 border-l-[4px]" style={{ borderLeftColor: ACCENT_GRAVETAT[e.gravetat] }}>
                  <div className="flex flex-wrap items-center gap-6 mb-3">
                    <GravetatXip gravetat={e.gravetat} />
                    <Minut inici={e.inici} />
                  </div>
                  <p className="text-[12px] text-text-primary leading-relaxed">{e.descripcio}</p>
                  {e.comCorregir && <Linia etiqueta="Com corregir-ho" className="mt-3">{e.comCorregir}</Linia>}
                  <Fonts fonts={e.fonts} className="mt-4" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}

        {a.repliques.length > 0 && (
          <Desplegable titol={`Rèpliques i atacs gestionats (${a.repliques.length})`}>
            <ul className="space-y-8 pt-4">
              {a.repliques.map((r, i) => (
                <li key={i} className="rounded-small border border-border bg-surface px-10 py-8">
                  <div className="flex flex-wrap items-center gap-6 mb-4">
                    <QuiMarca qui={r.de} />
                    <Minut inici={r.inici} />
                    <Xip color={COLOR_GESTIO_REPLICA[r.gestio]} size="xs" className="ml-auto">
                      {GESTIO_REPLICA_LABEL[r.gestio]}
                    </Xip>
                  </div>
                  <Linia etiqueta="Ens han dit">{r.atac}</Linia>
                  {r.resposta && <Linia etiqueta="Hem respost" className="mt-3">{r.resposta}</Linia>}
                  {r.millorResposta && <TextCopiable text={r.millorResposta} titol="Millor resposta per a la propera vegada" className="mt-6" />}
                  <Fonts fonts={r.fonts} className="mt-4" />
                </li>
              ))}
            </ul>
          </Desplegable>
        )}

        <Cites items={a.cites} titol="Cites destacades" />

        {a.recomanacions.length > 0 && (
          <Bloc titol="Recomanacions de millora">
            <ol className="space-y-6">
              {a.recomanacions.map((r, i) => (
                <li key={i} className="flex items-start gap-8 text-[12px] leading-snug">
                  <span className="w-[20px] h-[20px] rounded-full bg-brand-light text-brand text-[10px] font-bold flex items-center justify-center shrink-0" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-text-primary">{r.text}</p>
                    <div className="flex flex-wrap gap-4 mt-3">
                      <PrioritatXip prioritat={r.prioritat} />
                      {r.dimensio && (
                        <Xip color="slate" size="xs">
                          {DIMENSIO_ACTUACIO_LABEL[r.dimensio]}
                        </Xip>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </Bloc>
        )}
        <Fonts fonts={a.fonts} />
      </div>
    </article>
  );
}

// ─── Preguntes i precs ───────────────────────────────────────────────────────

export function SeccioPreguntesPrecs({ items }: { items: PreguntaPrecConclusions[] }) {
  const formulades = items.filter((p) => p.formulacio === "FORMULADA" || p.formulacio === "REFORMULADA").length;
  const ambCompromis = items.filter((p) => p.valoracio === "COMPROMIS" || p.compromisObtingut).length;
  return (
    <Seccio
      id={idSeccio("preguntesPrecs")}
      titol="Preguntes i precs"
      icon={<MessageCircleQuestion size={14} />}
      n={items.length}
      subtitol={`${formulades} de ${items.length} formulades${ambCompromis ? ` · ${ambCompromis} amb compromís del govern` : ""}`}
    >
      <ul className="space-y-10">
        {items.map((p, i) => {
          const dolenta = ["EVASIVA", "NEGATIVA", "SENSE_RESPOSTA"].includes(p.valoracio);
          return (
            <li key={i}>
              <Targeta accent={dolenta ? "#f43f5e" : p.valoracio === "COMPROMIS" || p.valoracio === "SATISFACTORIA" ? "#10b981" : undefined}>
                <div className="flex flex-wrap items-center gap-6 mb-6">
                  <Xip color={p.tipus === "PREC" ? "indigo" : "sky"} size="xs">
                    {p.tipus === "PREC" ? "Prec" : "Pregunta"}
                  </Xip>
                  <Xip color={COLOR_ESTAT_FORMULACIO[p.formulacio]} size="xs">
                    {ESTAT_FORMULACIO_LABEL[p.formulacio]}
                  </Xip>
                  {!p.preparada && (
                    <Xip color="slate" size="xs">
                      No preparada
                    </Xip>
                  )}
                  <Minut inici={p.inici} />
                  <Xip color={COLOR_VALORACIO_RESPOSTA[p.valoracio]} size="sm" className="ml-auto">
                    {VALORACIO_RESPOSTA_LABEL[p.valoracio]}
                  </Xip>
                </div>
                <p className="text-[13px] font-semibold text-text-primary leading-relaxed">{p.text}</p>
                {(p.formuladaPer || p.destinatari) && (
                  <p className="mt-4 flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                    {p.formuladaPer && (
                      <>
                        Per <QuiMarca qui={p.formuladaPer} className="!text-[11px]" />
                      </>
                    )}
                    {p.destinatari && (
                      <>
                        a <QuiMarca qui={p.destinatari} className="!text-[11px]" />
                      </>
                    )}
                  </p>
                )}
                {(p.resposta || p.respostaLiteral) && (
                  <div className="mt-8 rounded-small border border-border bg-background/60 px-10 py-8 space-y-4">
                    <p className="flex flex-wrap items-center gap-6 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                      Resposta del govern {p.respostaPer && <QuiMarca qui={p.respostaPer} className="!text-[11px] normal-case tracking-normal" />}
                    </p>
                    {p.resposta && <p className="text-[12px] text-text-primary leading-relaxed">{p.resposta}</p>}
                    {p.respostaLiteral && <blockquote className="border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-secondary">«{p.respostaLiteral}»</blockquote>}
                  </div>
                )}
                {p.compromisObtingut && <Linia etiqueta="Compromís obtingut" className="mt-6 !text-emerald-800">{p.compromisObtingut}</Linia>}
                {p.dadaObtinguda && <Linia etiqueta="Dada obtinguda" className="mt-4">{p.dadaObtinguda}</Linia>}
                {p.seguiment?.necessari && (
                  <div className="mt-8 space-y-6">
                    <p className="flex flex-wrap items-center gap-6 text-[11px] font-semibold text-text-primary">
                      Cal seguiment <AccioXip accio={p.seguiment.accio} />
                      {p.seguiment.termini && <span className="font-normal text-text-secondary">· {p.seguiment.termini}</span>}
                    </p>
                    {p.seguiment.text && <TextCopiable text={p.seguiment.text} label="Copia el text" />}
                  </div>
                )}
                <Fonts fonts={p.fonts} className="mt-6" />
              </Targeta>
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

// ─── Atacs rebuts ────────────────────────────────────────────────────────────

export function SeccioAtacs({ items }: { items: AtacRebut[] }) {
  const sense = items.filter((a) => !a.respost).length;
  return (
    <Seccio
      id={idSeccio("atacsRebuts")}
      titol="Atacs rebuts"
      icon={<ShieldAlert size={14} />}
      n={items.length}
      subtitol={sense ? `${sense} sense resposta` : "Tots han tingut resposta"}
      to={sense ? "red" : "default"}
    >
      <ul className="space-y-10">
        {items.map((a, i) => (
          <li key={i}>
            <Targeta accent={ACCENT_GRAVETAT[a.gravetat]}>
              <div className="flex flex-wrap items-center gap-6 mb-6">
                <QuiMarca qui={a.de} />
                {a.contra && (
                  <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
                    contra <QuiMarca qui={a.contra} className="!text-[11px]" />
                  </span>
                )}
                {a.puntNumero && <PuntRef numero={a.puntNumero} />}
                <Minut inici={a.inici} />
                <span className="ml-auto inline-flex flex-wrap gap-4">
                  <GravetatXip gravetat={a.gravetat} />
                  <Xip color={COLOR_GESTIO_REPLICA[a.gestio]} size="xs">
                    {GESTIO_REPLICA_LABEL[a.gestio]}
                  </Xip>
                </span>
              </div>
              <p className="text-[13px] text-text-primary leading-relaxed">{a.descripcio}</p>
              {a.cita && <blockquote className="mt-6 border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-secondary">«{a.cita}»</blockquote>}
              {a.comRespondreAra && <TextCopiable text={a.comRespondreAra} titol="Com respondre ara" className="mt-8" />}
              <Fonts fonts={a.fonts} className="mt-6" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

