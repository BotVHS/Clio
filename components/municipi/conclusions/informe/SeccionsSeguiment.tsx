"use client";

/**
 * Comunicació post-ple, seguiment i accions (llista de comprovació amb marques
 * locals), lliçons per al proper ple, limitacions i fonts consultades.
 */

import { BookOpen, CircleSlash, GraduationCap, ListTodo, Megaphone, Scissors } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { CANAL_COMUNICACIO_LABEL, TIPUS_FONT_LABEL, type RefFont } from "@/lib/municipi-preparacio";
import {
  TIPUS_LLICO_LABEL,
  TIPUS_PECA_LABEL,
  fmtMinut,
  ordenarSeguiment,
  type AccioSeguiment,
  type ComunicacioConclusions,
  type Llico,
} from "@/lib/municipi-conclusions";
import { Bloc, Desplegable, Fonts, Vinyetes, Xip, nomRegidor, useRefs } from "@/components/municipi/preparacio/ui";
import { AccioXip, BotoCopiar, PrioritatXip, PuntRef, Targeta, TextCopiable, textLlista } from "@/components/municipi/preparacio/informe/comu";
import { Minut, idSeccio, useCtxConclusions, useMarques } from "./comu";

// ─── Comunicació ─────────────────────────────────────────────────────────────

export function SeccioComunicacio({ c }: { c: ComunicacioConclusions }) {
  const refs = useRefs();
  const nota = c.notaPremsa;
  const textNota = nota ? [nota.titular, nota.subtitol, nota.cos, ...nota.cites.map((x) => `«${x}»`)].filter(Boolean).join("\n\n") : "";
  return (
    <Seccio id={idSeccio("comunicacio")} titol="Comunicació post-ple" icon={<Megaphone size={14} />} n={c.peces.length || undefined}>
      <div className="space-y-14">
        {c.missatgeCentral && (
          <div className="rounded-small border border-brand/20 bg-brand-light/50 px-12 py-10">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-brand mb-4">Missatge central</p>
            <p className="text-[15px] font-semibold text-text-primary leading-snug">{c.missatgeCentral}</p>
          </div>
        )}
        {c.peces.length > 0 && (
          <Bloc titol={`Peces (${c.peces.length})`}>
            <ul className="grid gap-8 lg:grid-cols-2">
              {c.peces.map((p, i) => {
                const reg = nomRegidor(refs, p.regidorId, null);
                const tall = p.tipus === "VIDEO_TALL" && p.inici != null;
                return (
                  <li key={i} className="min-w-0">
                    <Targeta className="h-full flex flex-col">
                      <div className="flex flex-wrap items-center gap-6 mb-6">
                        <Xip color="violet" size="xs">
                          {TIPUS_PECA_LABEL[p.tipus]}
                        </Xip>
                        <span className="text-[11px] text-text-secondary">{CANAL_COMUNICACIO_LABEL[p.canal]}</span>
                        {p.puntNumero && <PuntRef numero={p.puntNumero} />}
                        <span className="ml-auto">
                          <PrioritatXip prioritat={p.prioritat} />
                        </span>
                      </div>
                      {p.titol && <p className="text-[13px] font-semibold text-text-primary mb-4">{p.titol}</p>}
                      {tall && (
                        <p className="flex flex-wrap items-center gap-6 mb-6 text-[11px] text-text-secondary">
                          <Scissors size={12} className="text-text-tertiary" aria-hidden /> Tall
                          <Minut inici={p.inici} />
                          {p.fi != null && <span className="tabular-nums">fins a {fmtMinut(p.fi)}</span>}
                          {reg && <span>· {reg}</span>}
                        </p>
                      )}
                      <TextCopiable text={p.text} label="Copia el text" preformatat className="flex-1" />
                      {p.canal === "X" && p.text.length > 280 && <p className="mt-4 text-[11px] text-amber-800">{p.text.length} caràcters: supera el límit de 280 de X.</p>}
                      <div className="mt-6 flex flex-wrap gap-x-12 gap-y-2 text-[11px] text-text-secondary">
                        {p.quan && (
                          <span>
                            <span className="font-semibold text-text-primary">Quan:</span> {p.quan}
                          </span>
                        )}
                        {!tall && reg && <span>Protagonista: {reg}</span>}
                      </div>
                      {p.suggerimentVisual && <p className="mt-3 text-[11px] text-text-secondary">Visual: {p.suggerimentVisual}</p>}
                      <Fonts fonts={p.fonts} className="mt-4" />
                    </Targeta>
                  </li>
                );
              })}
            </ul>
          </Bloc>
        )}
        {(c.titularsPremsa.length > 0 || c.hashtags.length > 0) && (
          <div className="grid gap-12 lg:grid-cols-2">
            {c.titularsPremsa.length > 0 && (
              <Bloc titol="Titulars per a premsa" dreta={<BotoCopiar text={textLlista(c.titularsPremsa)} label="Copia" />}>
                <Vinyetes items={c.titularsPremsa} className="!text-[12px]" />
              </Bloc>
            )}
            {c.hashtags.length > 0 && (
              <Bloc titol="Etiquetes" dreta={<BotoCopiar text={c.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")} label="Copia" />}>
                <div className="flex flex-wrap gap-4">
                  {c.hashtags.map((h) => (
                    <Xip key={h} color="sky" size="xs">
                      {h.startsWith("#") ? h : `#${h}`}
                    </Xip>
                  ))}
                </div>
              </Bloc>
            )}
          </div>
        )}
        {nota && (
          <Desplegable titol={`Nota de premsa: ${nota.titular}`}>
            <div className="pt-4">
              <TextCopiable text={textNota} label="Copia la nota" preformatat />
            </div>
          </Desplegable>
        )}
        {c.evitar.length > 0 && (
          <div className="rounded-small border border-rose-200 bg-rose-50/40 px-10 py-8">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-rose-800 mb-4">Què no convé comunicar</p>
            <Vinyetes items={c.evitar} className="!text-[12px]" marcador="×" />
          </div>
        )}
      </div>
    </Seccio>
  );
}

// ─── Seguiment ───────────────────────────────────────────────────────────────

export function SeccioSeguiment({ items }: { items: AccioSeguiment[] }) {
  const { versioId } = useCtxConclusions();
  const refs = useRefs();
  const ordenades = ordenarSeguiment(items);
  const [marques, commuta] = useMarques(`clio-conclusions-seguiment-${versioId}`, ordenades.map((t) => t.fet));
  const fetes = ordenades.filter((_, i) => marques[i]).length;
  const pct = ordenades.length ? Math.round((fetes / ordenades.length) * 100) : 0;
  const properPle = ordenades.filter((t) => t.properPle).length;

  return (
    <Seccio
      id={idSeccio("seguiment")}
      titol="Seguiment i accions"
      icon={<ListTodo size={14} />}
      n={items.length}
      subtitol={`${properPle ? `${properPle} per preparar el proper ple · ` : ""}Les marques es desen en aquest navegador`}
    >
      <div className="flex items-center gap-10 mb-12">
        <div
          role="progressbar"
          aria-label="Accions fetes"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={`${fetes} de ${ordenades.length} accions fetes`}
          className="flex-1 h-[6px] rounded-full bg-slate-100 overflow-hidden"
        >
          <div className="h-full rounded-full bg-emerald-500 transition-all motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
        <span className="text-[12px] font-semibold text-text-secondary tabular-nums" aria-live="polite">
          {fetes} de {ordenades.length} fetes
        </span>
      </div>
      <ul className="space-y-6">
        {ordenades.map((t, i) => {
          const fet = !!marques[i];
          const reg = nomRegidor(refs, t.regidorId, null);
          return (
            <li key={i} className={`rounded-small border px-10 py-8 transition-colors motion-reduce:transition-none ${fet ? "border-emerald-200 bg-emerald-50/40" : "border-border bg-surface"}`}>
              <label className="flex items-start gap-10 cursor-pointer min-h-[32px]">
                <input type="checkbox" checked={fet} onChange={() => commuta(i)} className="mt-2 w-[18px] h-[18px] accent-emerald-600 shrink-0 cursor-pointer" />
                <span className="flex-1 min-w-0">
                  <span className={`block text-[13px] font-semibold leading-snug ${fet ? "text-text-tertiary line-through" : "text-text-primary"}`}>{t.titol}</span>
                  <span className="mt-4 flex flex-wrap items-center gap-4">
                    <AccioXip accio={t.tipus} />
                    <PrioritatXip prioritat={t.prioritat} />
                    {t.properPle && (
                      <Xip color="indigo" size="xs">
                        Proper ple
                      </Xip>
                    )}
                    {t.termini && <span className="text-[11px] text-text-secondary">· {t.termini}</span>}
                    {(t.responsable || reg) && <span className="text-[11px] text-text-secondary">· {[t.responsable, reg].filter(Boolean).join(", ")}</span>}
                  </span>
                </span>
              </label>
              {(t.descripcio || t.textProposat || t.puntNumero || t.fonts.length > 0) && (
                <div className="pl-[28px] mt-6 space-y-6">
                  {t.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed">{t.descripcio}</p>}
                  {t.textProposat && <TextCopiable text={t.textProposat} titol="Text proposat" preformatat />}
                  <div className="flex flex-wrap items-center gap-4">
                    {t.puntNumero && <PuntRef numero={t.puntNumero} />}
                    <Fonts fonts={t.fonts} />
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Seccio>
  );
}

// ─── Lliçons ─────────────────────────────────────────────────────────────────

export function SeccioLlicons({ llicons, recomanacions }: { llicons: Llico[]; recomanacions: string[] }) {
  return (
    <Seccio id={idSeccio("llicons")} titol="Lliçons per al proper ple" icon={<GraduationCap size={14} />} n={llicons.length + recomanacions.length}>
      <div className="space-y-14">
        {llicons.length > 0 && (
          <ul className="grid gap-8 lg:grid-cols-2">
            {llicons.map((l, i) => (
              <li key={i} className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                <Xip color="indigo" size="xs">
                  {TIPUS_LLICO_LABEL[l.tipus]}
                </Xip>
                <p className="text-[12px] text-text-primary leading-relaxed mt-6">{l.text}</p>
                {l.recomanacio && (
                  <p className="text-[12px] text-text-secondary leading-relaxed mt-4">
                    <span className="font-semibold text-text-primary">La propera vegada:</span> {l.recomanacio}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {recomanacions.length > 0 && (
          <Bloc titol="Recomanacions per al proper ple" dreta={<BotoCopiar text={textLlista(recomanacions)} label="Copia" />}>
            <Vinyetes items={recomanacions} marcador="→" />
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── Limitacions i fonts ─────────────────────────────────────────────────────

export function SeccioLimitacions({ items }: { items: string[] }) {
  return (
    <Seccio id={idSeccio("limitacions")} titol="Limitacions" icon={<CircleSlash size={14} />} n={items.length} subtitol="Què no s'ha pogut analitzar amb el material disponible">
      <Vinyetes items={items} className="!text-[12px]" />
    </Seccio>
  );
}

export function SeccioFonts({ fonts }: { fonts: RefFont[] }) {
  const perTipus = new Map<string, RefFont[]>();
  for (const f of fonts) perTipus.set(f.tipus, [...(perTipus.get(f.tipus) ?? []), f]);
  return (
    <Seccio id={idSeccio("fontsConsultades")} titol="Fonts consultades" icon={<BookOpen size={14} />} n={fonts.length}>
      <div className="space-y-10">
        {Array.from(perTipus.entries()).map(([tipus, llista]) => (
          <Bloc key={tipus} titol={`${TIPUS_FONT_LABEL[tipus as RefFont["tipus"]] ?? tipus} (${llista.length})`}>
            <Fonts fonts={llista} />
          </Bloc>
        ))}
      </div>
    </Seccio>
  );
}
