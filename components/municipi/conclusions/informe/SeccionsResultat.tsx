"use client";

/**
 * Marcador superior, resum executiu, dades del ple, punt per punt (amb la
 * matriu previsió vs realitat per grup), precisió de les previsions i mocions.
 */

import { CalendarClock, FileText, Gavel, Grid3x3, Target, Users } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import {
  CLASSES_COLOR,
  COLOR_SEMAFOR,
  PREVISIO_VOT_LABEL,
  SEMAFOR_LABEL,
  TIPUS_PLE_LABEL,
  TIPUS_PUNT_ORDRE_LABEL,
} from "@/lib/municipi-preparacio";
import {
  ALINEACIO_VOT_LABEL,
  BALANC_LABEL,
  COLOR_ALINEACIO_VOT,
  COLOR_BALANC,
  COLOR_RESULTAT_ESMENA,
  COLOR_RESULTAT_PUNT,
  COLOR_VOT_REAL,
  RESULTAT_ESMENA_LABEL,
  RESULTAT_PUNT,
  RESULTAT_PUNT_LABEL,
  VOT_REAL_LABEL,
  type ComptadorsConclusions,
  type DadesPle,
  type EsmenaReal,
  type InformeConclusions,
  type MocioConclusions,
  type PrecisioPrevisions,
  type PuntConclusions,
  type ResumExecutiuConclusions,
  type VotGrupReal,
  type VotReal,
} from "@/lib/municipi-conclusions";
import { Bloc, Desplegable, Fonts, GrupMarca, Vinyetes, Xip, nomRegidor, useRefs } from "@/components/municipi/preparacio/ui";
import { PrioritatXip, PuntRef, Targeta, TextCopiable, VotXip } from "@/components/municipi/preparacio/informe/comu";
import { BarraPercent, Cites, EncertMarca, Linia, Minut, NotaAnell, QuiMarca, VotRealXip, fmtNota, idSeccio } from "./comu";

type Recompte = PuntConclusions["recompte"];

// ─── Marcador ────────────────────────────────────────────────────────────────

export function Marcador({ inf, c }: { inf: InformeConclusions; c: ComptadorsConclusions }) {
  const vg = inf.resumExecutiu?.valoracioGlobal;
  const sem = vg?.semafor;
  const semC = sem ? CLASSES_COLOR[COLOR_SEMAFOR[sem]] : null;
  const pctEncert = inf.precisioPrevisions?.percentatgeEncert ?? c.precisio.percentatge;
  const encerts = inf.precisioPrevisions?.encerts ?? c.precisio.encerts;
  const totalPrev = inf.precisioPrevisions?.total ?? c.precisio.total;
  const seguit = c.alineacio.SEGUIT;
  const avaluables = seguit + c.alineacio.DESVIACIO_JUSTIFICADA + c.alineacio.DESVIACIO;
  const intervencions = inf.actuacioRegidors.reduce((s, a) => s + (a.nombreIntervencions ?? 0), 0);
  const tempsParlat = inf.actuacioRegidors.reduce((s, a) => s + (a.tempsParlatSegons ?? 0), 0);
  const teIntervencions = inf.actuacioRegidors.some((a) => a.nombreIntervencions != null);

  return (
    <section aria-label="Marcador del ple" className="grid gap-10 grid-cols-2 lg:grid-cols-5">
      <Rajola etiqueta="Nota del ple" className="col-span-2 lg:col-span-1">
        <div className="flex items-center gap-12">
          <NotaAnell nota={vg?.nota} mida={58} label="Nota global del ple" />
          <div className="min-w-0">
            {sem && semC ? (
              <span className={`inline-flex items-center gap-5 px-8 py-[2px] rounded-pill border text-[11px] font-bold ${semC.chip}`}>
                <span className={`w-[8px] h-[8px] rounded-full ${semC.dot}`} aria-hidden />
                {SEMAFOR_LABEL[sem]}
              </span>
            ) : (
              <span className="text-[11px] text-text-tertiary">Sense semàfor</span>
            )}
            <p className="text-[11px] text-text-secondary mt-3">{vg?.nota != null ? `${fmtNota(vg.nota)} sobre 10` : "Sense nota"}</p>
          </div>
        </div>
      </Rajola>
      <Rajola etiqueta="Encert de les previsions" href={`#${idSeccio("precisioPrevisions")}`}>
        <p className="text-[22px] font-bold leading-tight tabular-nums text-text-primary">{pctEncert != null ? `${Math.round(pctEncert)} %` : "—"}</p>
        <p className="text-[11px] text-text-secondary mt-2">{totalPrev ? `${encerts ?? 0} de ${totalPrev} vots de grup` : "Sense previsions avaluables"}</p>
      </Rajola>
      <Rajola etiqueta="Vot segons la recomanació" href={`#${idSeccio("punts")}`}>
        <p className={`text-[22px] font-bold leading-tight tabular-nums ${c.alineacio.DESVIACIO > 0 ? "text-amber-800" : "text-text-primary"}`}>
          {avaluables ? (
            <>
              {seguit}
              <span className="text-[15px] text-text-tertiary font-semibold">/{avaluables}</span>
            </>
          ) : (
            "—"
          )}
        </p>
        <p className="text-[11px] text-text-secondary mt-2">
          {avaluables
            ? c.alineacio.DESVIACIO + c.alineacio.DESVIACIO_JUSTIFICADA
              ? `${c.alineacio.DESVIACIO + c.alineacio.DESVIACIO_JUSTIFICADA} desviacions (${c.alineacio.DESVIACIO_JUSTIFICADA} justificades)`
              : "Cap desviació"
            : "Sense recomanacions per comparar"}
        </p>
      </Rajola>
      <Rajola etiqueta="Intervencions nostres" href={`#${idSeccio("actuacioRegidors")}`}>
        <p className="text-[22px] font-bold leading-tight tabular-nums text-text-primary">{teIntervencions ? intervencions : "—"}</p>
        <p className="text-[11px] text-text-secondary mt-2">
          {[
            inf.actuacioRegidors.length ? `${inf.actuacioRegidors.length} ${inf.actuacioRegidors.length === 1 ? "regidor" : "regidors"}` : null,
            tempsParlat ? `${Math.round(tempsParlat / 60)} min de paraula` : null,
          ]
            .filter(Boolean)
            .join(" · ") || "Sense dades d'actuació"}
        </p>
      </Rajola>
      <Rajola etiqueta="Seguiment pendent" href={`#${idSeccio("seguiment")}`} className="col-span-2 lg:col-span-1">
        <p className={`text-[22px] font-bold leading-tight tabular-nums ${c.seguimentAlta > 0 ? "text-rose-700" : "text-text-primary"}`}>{c.seguimentPendent}</p>
        <p className="text-[11px] text-text-secondary mt-2">
          {c.seguimentAlta ? `${c.seguimentAlta} de prioritat alta` : c.seguimentPendent ? "Cap d'urgent" : "Res pendent"}
          {c.compromisosNous ? ` · ${c.compromisosNous} compromisos nous` : ""}
        </p>
      </Rajola>
    </section>
  );
}

function Rajola({ etiqueta, children, href, className = "" }: { etiqueta: string; children: React.ReactNode; href?: string; className?: string }) {
  const cos = (
    <>
      <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary truncate mb-6">{etiqueta}</p>
      {children}
    </>
  );
  const cls = `block rounded-card border border-border bg-surface shadow-card px-14 py-12 min-w-0 ${className}`;
  if (!href) return <div className={cls}>{cos}</div>;
  return (
    <a
      href={href}
      onClick={(e) => {
        const el = document.getElementById(href.slice(1));
        if (!el) return;
        e.preventDefault();
        const redueix = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({ behavior: redueix ? "auto" : "smooth", block: "start" });
      }}
      className={`${cls} transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`}
    >
      {cos}
    </a>
  );
}

// ─── Resum executiu ──────────────────────────────────────────────────────────

export function SeccioResum({ r, c }: { r: ResumExecutiuConclusions; c: ComptadorsConclusions }) {
  const guanys = r.balanc.filter((b) => b.tipus === "GUANY");
  const perdues = r.balanc.filter((b) => b.tipus === "PERDUA");
  const neutres = r.balanc.filter((b) => b.tipus === "NEUTRE");
  const totalRes = RESULTAT_PUNT.reduce((s, v) => s + c.resultats[v], 0);
  const resultats = RESULTAT_PUNT.filter((v) => c.resultats[v] > 0);

  return (
    <section id={idSeccio("resumExecutiu")} aria-labelledby={`${idSeccio("resumExecutiu")}-titol`} className="scroll-mt-[120px] rounded-card border border-border bg-surface shadow-card-md overflow-hidden">
      <div className="px-16 sm:px-20 pt-16 pb-14">
        <h3 id={`${idSeccio("resumExecutiu")}-titol`} className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
          Resum executiu
        </h3>
        <p className="mt-8 text-[18px] sm:text-[20px] font-bold text-text-primary leading-snug">{r.titular}</p>
        {r.valoracioGlobal?.explicacio && <p className="mt-8 text-[13px] text-text-secondary leading-relaxed">{r.valoracioGlobal.explicacio}</p>}
      </div>

      {totalRes > 0 && (
        <div className="px-16 sm:px-20 py-12 border-t border-border bg-background/50">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">Resultats de les votacions</p>
          <div
            className="flex h-[10px] rounded-full overflow-hidden bg-slate-100"
            role="img"
            aria-label={resultats.map((v) => `${c.resultats[v]} ${RESULTAT_PUNT_LABEL[v].toLowerCase()}`).join(", ")}
          >
            {resultats.map((v) => (
              <span key={v} className={CLASSES_COLOR[COLOR_RESULTAT_PUNT[v]].dot} style={{ width: `${(c.resultats[v] / totalRes) * 100}%` }} />
            ))}
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-12 gap-y-4 text-[12px]" aria-hidden>
            {resultats.map((v) => (
              <li key={v} className="inline-flex items-center gap-5 text-text-secondary">
                <span className={`w-[8px] h-[8px] rounded-full ${CLASSES_COLOR[COLOR_RESULTAT_PUNT[v]].dot}`} />
                <span className="font-bold text-text-primary tabular-nums">{c.resultats[v]}</span> {RESULTAT_PUNT_LABEL[v].toLowerCase()}
              </li>
            ))}
          </ul>
          {r.resultatsResum && <p className="mt-6 text-[12px] text-text-secondary">{r.resultatsResum}</p>}
        </div>
      )}
      {totalRes === 0 && r.resultatsResum && (
        <p className="px-16 sm:px-20 py-12 border-t border-border bg-background/50 text-[12px] text-text-secondary">{r.resultatsResum}</p>
      )}

      {(r.claus.length > 0 || r.balanc.length > 0) && (
        <div className="px-16 sm:px-20 py-14 border-t border-border grid gap-16 lg:grid-cols-2">
          {r.claus.length > 0 && (
            <Bloc titol="Conclusions clau">
              <Vinyetes items={r.claus} />
            </Bloc>
          )}
          {r.balanc.length > 0 && (
            <Bloc titol="Balanç per al grup">
              <div className="grid gap-8 sm:grid-cols-2">
                {guanys.length > 0 && <ColumnaBalanc titol="Guanyat" items={guanys} to="emerald" signe="+" />}
                {perdues.length > 0 && <ColumnaBalanc titol="Perdut" items={perdues} to="rose" signe="−" />}
                {neutres.length > 0 && <ColumnaBalanc titol="Neutre" items={neutres} to="slate" signe="·" />}
              </div>
            </Bloc>
          )}
        </div>
      )}

      {r.fraseXarxes && (
        <div className="px-16 sm:px-20 py-14 border-t border-border">
          <TextCopiable text={r.fraseXarxes} titol="Frase per a xarxes" label="Copia la frase" />
        </div>
      )}
    </section>
  );
}

function ColumnaBalanc({ titol, items, to, signe }: { titol: string; items: ResumExecutiuConclusions["balanc"]; to: "emerald" | "rose" | "slate"; signe: string }) {
  const c = CLASSES_COLOR[to];
  return (
    <div className={`rounded-small border px-10 py-8 ${c.border} ${c.bg} min-w-0`}>
      <p className={`text-[10px] font-bold uppercase tracking-[1.5px] mb-4 ${c.text}`}>
        {titol} ({items.length})
      </p>
      <ul className="space-y-6">
        {items.map((b, i) => (
          <li key={i} className="text-[12px] leading-snug">
            <p className="font-semibold text-text-primary">
              <span className={`mr-4 ${c.text}`} aria-hidden>
                {signe}
              </span>
              {b.titol} {b.puntNumero && <PuntRef numero={b.puntNumero} />}
            </p>
            {b.descripcio && <p className="text-text-secondary mt-1">{b.descripcio}</p>}
            <Fonts fonts={b.fonts} className="mt-3" />
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Dades del ple ───────────────────────────────────────────────────────────

export function SeccioDadesPle({ d }: { d: DadesPle }) {
  const refs = useRefs();
  const absents = d.assistencia.filter((a) => !a.present || a.parcial);
  const meta = [
    d.data ? { k: "Data", v: d.data } : null,
    d.horaInici || d.horaFi ? { k: "Horari", v: [d.horaInici, d.horaFi].filter(Boolean).join(" – ") } : null,
    d.duradaMinuts != null ? { k: "Durada", v: d.duradaMinuts >= 60 ? `${Math.floor(d.duradaMinuts / 60)} h ${d.duradaMinuts % 60} min` : `${d.duradaMinuts} min` } : null,
    d.tipusPle && d.tipusPle !== "DESCONEGUT" ? { k: "Tipus", v: TIPUS_PLE_LABEL[d.tipusPle] } : null,
  ].filter(Boolean) as { k: string; v: string }[];
  return (
    <Seccio id={idSeccio("dadesPle")} titol="Dades del ple" icon={<CalendarClock size={14} />}>
      <div className="space-y-14">
        {(meta.length > 0 || d.presidencia) && (
          <dl className="grid gap-8 grid-cols-2 sm:grid-cols-4">
            {meta.map((m) => (
              <div key={m.k} className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                <dt className="text-[11px] text-text-secondary">{m.k}</dt>
                <dd className="text-[14px] font-bold text-text-primary tabular-nums truncate">{m.v}</dd>
              </div>
            ))}
            {d.presidencia && (
              <div className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                <dt className="text-[11px] text-text-secondary">Presidència</dt>
                <dd className="mt-2">
                  <QuiMarca qui={d.presidencia} />
                </dd>
              </div>
            )}
          </dl>
        )}
        {d.ambient && <Linia etiqueta="Ambient">{d.ambient}</Linia>}
        {absents.length > 0 && (
          <Bloc titol={`Absències i sortides (${absents.length})`}>
            <ul className="grid gap-6 sm:grid-cols-2">
              {absents.map((a, i) => {
                const grup = a.grupId ? refs.grups.get(a.grupId) ?? null : null;
                return (
                  <li key={i} className="rounded-small border border-border px-10 py-6 text-[12px] min-w-0">
                    <div className="flex items-center gap-6">
                      <span className="font-semibold text-text-primary truncate">{nomRegidor(refs, a.regidorId, a.nom) ?? "Regidor/a"}</span>
                      {grup && <GrupMarca grup={grup} className="!text-[11px]" />}
                      <Xip color={a.present ? "amber" : "slate"} size="xs" className="ml-auto">
                        {a.present ? "Parcial" : "Absent"}
                      </Xip>
                    </div>
                    {(a.parcial || a.motiu) && <p className="text-text-secondary mt-2">{[a.parcial, a.motiu].filter(Boolean).join(" · ")}</p>}
                  </li>
                );
              })}
            </ul>
          </Bloc>
        )}
        {d.canvisOrdreDia.length > 0 && (
          <Bloc titol="Canvis a l'ordre del dia">
            <Vinyetes items={d.canvisOrdreDia} className="!text-[12px]" />
          </Bloc>
        )}
        {d.incidencies.length > 0 && (
          <Bloc titol="Incidències">
            <ul className="space-y-6">
              {d.incidencies.map((x, i) => (
                <li key={i} className="flex flex-wrap items-start gap-6 text-[12px] text-text-primary leading-relaxed">
                  <Minut inici={x.inici} />
                  <span className="flex-1 min-w-[200px]">{x.descripcio}</span>
                  <Fonts fonts={x.fonts} className="basis-full" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── Peces de votació ────────────────────────────────────────────────────────

function textRecompte(r: Recompte): string | null {
  if (!r) return null;
  const parts = [
    r.aFavor != null ? `${r.aFavor} a favor` : null,
    r.enContra != null ? `${r.enContra} en contra` : null,
    r.abstencions != null ? `${r.abstencions} abst.` : null,
    r.absents ? `${r.absents} absents` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function NostreVot({ v }: { v: NonNullable<PuntConclusions["nostreVot"]> }) {
  const c = CLASSES_COLOR[COLOR_ALINEACIO_VOT[v.alineacio]];
  return (
    <div className={`rounded-small border px-10 py-8 ${c.border} ${c.bg}`}>
      <div className="flex flex-wrap items-center gap-6">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mr-auto">El nostre vot</p>
        {v.recomanat && (
          <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
            Recomanat <VotXip vot={v.recomanat} mida="sm" />
          </span>
        )}
        <span className="text-text-tertiary" aria-hidden>
          →
        </span>
        <span className="inline-flex items-center gap-4 text-[11px] text-text-secondary">
          Real <VotRealXip vot={v.real} />
        </span>
        <Xip color={COLOR_ALINEACIO_VOT[v.alineacio]} size="xs">
          {ALINEACIO_VOT_LABEL[v.alineacio]}
        </Xip>
      </div>
      {v.explicacio && <p className="text-[12px] text-text-primary leading-relaxed mt-6">{v.explicacio}</p>}
      {v.valoracio && <p className="text-[12px] text-text-secondary leading-relaxed mt-4">{v.valoracio}</p>}
    </div>
  );
}

function VotsGrups({ items }: { items: VotGrupReal[] }) {
  const refs = useRefs();
  if (!items.length) return null;
  return (
    <Bloc titol="Previsió vs vot real per grup">
      <ul className="grid gap-6 grid-cols-1 sm:grid-cols-2">
        {items.map((v, i) => {
          const grup = v.grupId ? refs.grups.get(v.grupId) ?? null : null;
          return (
            <li key={`${v.grupId ?? v.nom}-${i}`} className="rounded-small border border-border bg-surface px-10 py-6 border-l-[4px] min-w-0" style={{ borderLeftColor: grup?.color ?? "#cbd5e1" }}>
              <div className="flex items-center gap-6 min-w-0">
                <GrupMarca grup={grup} nom={v.nom} className="flex-1" />
                <EncertMarca encert={v.encert} />
              </div>
              <p className="mt-4 flex flex-wrap items-center gap-4 text-[11px] text-text-secondary">
                <span>Previst: {v.previst ? <span className="font-semibold text-text-primary">{PREVISIO_VOT_LABEL[v.previst]}</span> : "—"}</span>
                <span aria-hidden>→</span>
                <VotRealXip vot={v.vot} />
                {v.vots != null && <span className="tabular-nums">({v.vots})</span>}
              </p>
              {v.discrepants.length > 0 && (
                <p className="mt-3 text-[11px] text-amber-800">
                  Discrepants: {v.discrepants.map((x) => `${nomRegidor(refs, x.regidorId, x.nom) ?? "?"} (${VOT_REAL_LABEL[x.vot].toLowerCase()})`).join(", ")}
                </p>
              )}
              {v.comentari && <p className="text-[11px] text-text-secondary leading-snug mt-3">{v.comentari}</p>}
            </li>
          );
        })}
      </ul>
    </Bloc>
  );
}

function EsmenesReals({ items }: { items: EsmenaReal[] }) {
  if (!items.length) return null;
  return (
    <Bloc titol={`Esmenes (${items.length})`}>
      <ul className="space-y-6">
        {items.map((e, i) => (
          <li key={i} className="rounded-small border border-border px-10 py-8">
            <div className="flex flex-wrap items-center gap-6 mb-4">
              <QuiMarca qui={e.presentadaPer} />
              {e.propia && (
                <Xip color="indigo" size="xs">
                  Nostra
                </Xip>
              )}
              {e.preparada && (
                <Xip color="slate" size="xs">
                  Preparada
                </Xip>
              )}
              <Xip color={COLOR_RESULTAT_ESMENA[e.resultat]} size="xs" className="ml-auto">
                {RESULTAT_ESMENA_LABEL[e.resultat]}
              </Xip>
            </div>
            <p className="text-[12px] text-text-primary leading-relaxed">{e.text}</p>
            {e.comentari && <p className="text-[11px] text-text-secondary mt-3">{e.comentari}</p>}
            <Fonts fonts={e.fonts} className="mt-4" />
          </li>
        ))}
      </ul>
    </Bloc>
  );
}

function CapcaleraVotacio({
  numero,
  titol,
  sub,
  resultat,
  balanc,
  recompte,
}: {
  numero?: string;
  titol: string;
  sub?: React.ReactNode;
  resultat: PuntConclusions["resultat"];
  balanc?: PuntConclusions["balanc"];
  recompte: Recompte;
}) {
  const rec = textRecompte(recompte);
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-8">
      <div className="flex items-start gap-10 flex-1 min-w-0">
        {numero && (
          <span className="min-w-[28px] h-[28px] px-4 rounded-small bg-background border border-border text-[12px] font-bold text-text-secondary flex items-center justify-center shrink-0 tabular-nums">
            {numero}
          </span>
        )}
        <div className="min-w-0">
          <h4 className="text-[14px] font-semibold text-text-primary leading-snug break-words">{titol}</h4>
          {sub && <div className="mt-3 flex flex-wrap items-center gap-6">{sub}</div>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-6 sm:justify-end sm:max-w-[45%] pl-[38px] sm:pl-0">
        <Xip color={COLOR_RESULTAT_PUNT[resultat]} size="sm">
          {RESULTAT_PUNT_LABEL[resultat]}
        </Xip>
        {balanc && (
          <Xip color={COLOR_BALANC[balanc]} size="xs">
            {BALANC_LABEL[balanc]}
          </Xip>
        )}
        {rec && <span className="basis-full sm:text-right text-[11px] text-text-tertiary tabular-nums">{rec}</span>}
      </div>
    </div>
  );
}

// ─── Punt per punt ───────────────────────────────────────────────────────────

export function SeccioPunts({ punts, c }: { punts: PuntConclusions[]; c: ComptadorsConclusions }) {
  return (
    <Seccio
      id={idSeccio("punts")}
      titol="Punt per punt"
      icon={<Gavel size={14} />}
      n={punts.length}
      subtitol={c.desviacionsVot > 0 ? `${c.desviacionsVot} ${c.desviacionsVot === 1 ? "punt" : "punts"} on ens hem desviat del vot recomanat` : "Resultat real, previsió i el nostre vot"}
    >
      <div className="space-y-12">
        <MatriuVots files={punts.map((p, i) => ({ clau: `${p.numero ?? i}`, numero: p.numero, titol: p.titol, resultat: p.resultat, vots: p.votsGrups, nostre: p.nostreVot }))} />
        {punts.map((p, i) => (
          <Punt key={`${p.numero ?? ""}-${i}`} p={p} />
        ))}
      </div>
    </Seccio>
  );
}

function Punt({ p }: { p: PuntConclusions }) {
  const accent = p.balanc === "GUANY" ? "#10b981" : p.balanc === "PERDUA" ? "#f43f5e" : undefined;
  const teDebat = !!p.debatClau || p.intervencionsNostres.length > 0 || p.cites.length > 0;
  return (
    <Targeta id={p.numero ? `punt-${p.numero}` : undefined} accent={accent}>
      <CapcaleraVotacio
        numero={p.numero}
        titol={p.titol}
        resultat={p.resultat}
        balanc={p.balanc}
        recompte={p.recompte}
        sub={
          <>
            {p.tipus !== "ALTRE" && <span className="text-[11px] text-text-tertiary">{TIPUS_PUNT_ORDRE_LABEL[p.tipus]}</span>}
            {p.presentatPer && <QuiMarca qui={p.presentatPer} className="!text-[11px]" />}
            <PrioritatXip prioritat={p.importancia} />
          </>
        }
      />
      <div className="mt-12 space-y-12">
        {(p.resultatPrevist || p.encertResultat !== "SENSE_PREVISIO") && (
          <p className="flex flex-wrap items-center gap-6 text-[12px] text-text-secondary">
            <EncertMarca encert={p.encertResultat} />
            <span>
              <span className="font-semibold text-text-primary">Resultat previst:</span> {p.resultatPrevist ?? "—"}
            </span>
          </p>
        )}
        {p.nostreVot && <NostreVot v={p.nostreVot} />}
        <VotsGrups items={p.votsGrups} />
        <EsmenesReals items={p.esmenes} />
        {p.valoracio && <Linia etiqueta="Què significa per a nosaltres">{p.valoracio}</Linia>}
        {p.oportunitats.length > 0 && (
          <Bloc titol="Oportunitats">
            <Vinyetes items={p.oportunitats} className="!text-[12px]" marcador="→" />
          </Bloc>
        )}
        {teDebat && (
          <Desplegable titol={`Debat${p.cites.length ? ` i cites (${p.cites.length})` : ""}`}>
            <div className="space-y-10 pt-4">
              {p.debatClau && <p className="text-[12px] text-text-primary leading-relaxed whitespace-pre-line">{p.debatClau}</p>}
              {p.intervencionsNostres.length > 0 && (
                <Bloc titol="El que hem dit">
                  <Vinyetes items={p.intervencionsNostres} className="!text-[12px]" />
                </Bloc>
              )}
              <Cites items={p.cites} />
            </div>
          </Desplegable>
        )}
        <Fonts fonts={p.fonts} />
      </div>
    </Targeta>
  );
}

// ─── Matriu previsió vs realitat ─────────────────────────────────────────────

const CURT_VOT: Record<VotReal, string> = { A_FAVOR: "Sí", EN_CONTRA: "No", ABSTENCIO: "Abs", DIVIDIT: "Div", ABSENT: "—", NO_VOTA: "NV", DESCONEGUT: "?" };

interface FilaMatriu {
  clau: string;
  numero?: string;
  titol: string;
  resultat: PuntConclusions["resultat"];
  vots: VotGrupReal[];
  nostre?: PuntConclusions["nostreVot"];
}

function MatriuVots({ files }: { files: FilaMatriu[] }) {
  const refs = useRefs();
  const ambVots = files.filter((f) => f.vots.length > 0);
  if (ambVots.length < 2) return null;

  // Columnes: grups en l'ordre del consistori (el nostre primer), i després els que només tenen nom
  const claus = new Map<string, { grupId: string | null; nom: string | null }>();
  for (const f of ambVots) for (const v of f.vots) {
    const k = v.grupId ?? `nom:${v.nom ?? "?"}`;
    if (!claus.has(k)) claus.set(k, { grupId: v.grupId ?? null, nom: v.nom ?? null });
  }
  const ordre = Array.from(refs.grups.values());
  const cols = Array.from(claus.entries()).sort(([, a], [, b]) => {
    const ga = a.grupId ? refs.grups.get(a.grupId) : undefined;
    const gb = b.grupId ? refs.grups.get(b.grupId) : undefined;
    const pa = ga ? (ga.propi ? -1 : ordre.indexOf(ga)) : 999;
    const pb = gb ? (gb.propi ? -1 : ordre.indexOf(gb)) : 999;
    return pa - pb;
  });

  let encerts = 0, total = 0;
  for (const f of ambVots) for (const v of f.vots) {
    if (v.encert === "ENCERT" || v.encert === "ENCERT_PARCIAL" || v.encert === "ERROR") {
      total++;
      if (v.encert === "ENCERT") encerts++;
    }
  }

  return (
    <div className="rounded-small border border-border">
      <div className="flex flex-wrap items-center gap-x-12 gap-y-4 px-10 py-8 border-b border-border bg-background/60">
        <p className="flex items-center gap-6 text-[12px] font-semibold text-text-primary mr-auto">
          <Grid3x3 size={13} className="text-text-tertiary" aria-hidden /> Matriu de vots: previsió vs realitat
        </p>
        {total > 0 && (
          <span className="text-[11px] text-text-secondary tabular-nums">
            {encerts} de {total} previsions encertades
          </span>
        )}
      </div>
      <div className="overflow-x-auto overscroll-x-contain">
        <table className="w-full border-collapse text-[11px]">
          <caption className="sr-only">Vot real de cada grup per punt; la marca indica si la previsió de la preparació era correcta</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 z-[1] bg-surface text-left font-semibold text-text-secondary px-10 py-6 min-w-[150px] max-w-[220px]">
                Punt
              </th>
              {cols.map(([k, g]) => {
                const grup = g.grupId ? refs.grups.get(g.grupId) ?? null : null;
                return (
                  <th key={k} scope="col" className="px-4 py-6 font-semibold text-text-secondary text-center whitespace-nowrap" title={grup?.nom ?? g.nom ?? undefined}>
                    <span className="inline-flex items-center gap-4">
                      <span className="w-[8px] h-[8px] rounded-[2px]" style={{ backgroundColor: grup?.color ?? "#94a3b8" }} aria-hidden />
                      {grup ? grup.sigles || grup.nom : g.nom}
                      {grup?.propi && <span className="sr-only"> (nostre)</span>}
                    </span>
                  </th>
                );
              })}
              <th scope="col" className="px-8 py-6 font-semibold text-text-secondary text-left whitespace-nowrap">
                Resultat
              </th>
            </tr>
          </thead>
          <tbody>
            {ambVots.map((f) => (
              <tr key={f.clau} className="border-t border-border">
                <th scope="row" className="sticky left-0 z-[1] bg-surface text-left font-normal px-10 py-6 max-w-[220px]">
                  <a
                    href={f.numero ? `#punt-${encodeURIComponent(f.numero)}` : undefined}
                    className="flex items-baseline gap-6 min-w-0 text-text-primary hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
                    title={f.titol}
                  >
                    {f.numero && <span className="font-bold tabular-nums text-text-secondary shrink-0">{f.numero}</span>}
                    <span className="truncate">{f.titol}</span>
                  </a>
                </th>
                {cols.map(([k]) => {
                  const v = f.vots.find((x) => (x.grupId ?? `nom:${x.nom ?? "?"}`) === k);
                  if (!v) return <td key={k} className="px-4 py-6 text-center text-text-tertiary">·</td>;
                  const c = CLASSES_COLOR[COLOR_VOT_REAL[v.vot]];
                  const error = v.encert === "ERROR";
                  const encert = v.encert === "ENCERT";
                  const parcial = v.encert === "ENCERT_PARCIAL";
                  const desc = `${VOT_REAL_LABEL[v.vot]}${v.previst ? `; previst: ${PREVISIO_VOT_LABEL[v.previst].toLowerCase()}` : ""}${encert ? " (encert)" : error ? " (error de previsió)" : parcial ? " (encert parcial)" : ""}`;
                  return (
                    <td key={k} className="px-4 py-6 text-center">
                      <span
                        title={desc}
                        className={`relative inline-flex items-center justify-center min-w-[34px] h-[24px] px-4 rounded-[5px] border font-bold ${c.bg} ${c.text} ${
                          error ? "border-rose-500 border-2" : c.border
                        }`}
                      >
                        <span aria-hidden>{CURT_VOT[v.vot]}</span>
                        <span className="sr-only">{desc}</span>
                        {(encert || error || parcial) && (
                          <span
                            aria-hidden
                            className={`absolute -top-[5px] -right-[5px] w-[12px] h-[12px] rounded-full text-[8px] leading-[12px] font-bold text-white ${
                              encert ? "bg-emerald-600" : error ? "bg-rose-600" : "bg-amber-500"
                            }`}
                          >
                            {encert ? "✓" : error ? "✗" : "≈"}
                          </span>
                        )}
                      </span>
                    </td>
                  );
                })}
                <td className="px-8 py-6 whitespace-nowrap">
                  <span className={`inline-flex items-center gap-4 font-semibold ${CLASSES_COLOR[COLOR_RESULTAT_PUNT[f.resultat]].text}`}>
                    <span className={`w-[7px] h-[7px] rounded-full ${CLASSES_COLOR[COLOR_RESULTAT_PUNT[f.resultat]].dot}`} aria-hidden />
                    {RESULTAT_PUNT_LABEL[f.resultat]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-10 py-6 border-t border-border text-[10px] text-text-tertiary flex flex-wrap gap-x-10 gap-y-2" aria-hidden>
        <span>Sí · No · Abs = vot real</span>
        <span>
          <span className="text-emerald-700 font-bold">✓</span> previsió encertada
        </span>
        <span>
          <span className="text-amber-600 font-bold">≈</span> parcial
        </span>
        <span>
          <span className="text-rose-700 font-bold">✗</span> previsió errada
        </span>
      </p>
    </div>
  );
}

// ─── Precisió de les previsions ──────────────────────────────────────────────

export function SeccioPrecisio({ p, c }: { p: PrecisioPrevisions | undefined; c: ComptadorsConclusions }) {
  const refs = useRefs();
  const pctVots = p?.percentatgeEncert ?? c.precisio.percentatge;
  const perGrup =
    p?.perGrup.length
      ? p.perGrup.map((g, i) => ({ clau: `${g.grupId ?? g.nom ?? i}`, grupId: g.grupId ?? null, nom: g.nom ?? null, encerts: g.encerts, total: g.total, percentatge: g.percentatge ?? null, comentari: g.comentari }))
      : c.precisio.perGrup.map((g) => ({ ...g, comentari: undefined as string | undefined }));
  const indicadors = [
    { label: "Vots dels grups", v: pctVots },
    { label: "Resultats dels punts", v: p?.percentatgeResultats },
    { label: "El nostre vot segons la recomanació", v: p?.percentatgeNostreVot },
  ].filter((x) => x.v != null);

  return (
    <Seccio id={idSeccio("precisioPrevisions")} titol="Precisió de les previsions" icon={<Target size={14} />} n={p?.sorpreses.length || undefined} subtitol="Com d'encertada era la preparació">
      <div className="space-y-14">
        {indicadors.length > 0 && (
          <dl className="grid gap-8 sm:grid-cols-3">
            {indicadors.map((x) => (
              <div key={x.label} className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                <dt className="text-[11px] text-text-secondary">{x.label}</dt>
                <dd className="text-[20px] font-bold text-text-primary tabular-nums leading-tight mt-1">{Math.round(x.v!)} %</dd>
                <dd className="mt-4">
                  <BarraPercent valor={x.v} label={x.label} />
                </dd>
              </div>
            ))}
          </dl>
        )}
        {p?.valoracio && <p className="text-[13px] text-text-primary leading-relaxed">{p.valoracio}</p>}
        {perGrup.length > 0 && (
          <Bloc titol="Encert per grup">
            <ul className="space-y-6">
              {perGrup.map((g) => {
                const grup = g.grupId ? refs.grups.get(g.grupId) ?? null : null;
                return (
                  <li key={g.clau} className="min-w-0">
                    <div className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)_auto] items-center gap-10">
                      <GrupMarca grup={grup} nom={g.nom} />
                      <BarraPercent valor={g.percentatge} label={`Encert amb ${grup?.sigles ?? grup?.nom ?? g.nom ?? "el grup"}`} />
                      <span className="text-[11px] text-text-tertiary tabular-nums whitespace-nowrap">{g.total != null ? `${g.encerts ?? 0}/${g.total}` : ""}</span>
                    </div>
                    {g.comentari && <p className="text-[11px] text-text-secondary mt-2 leading-snug">{g.comentari}</p>}
                  </li>
                );
              })}
            </ul>
          </Bloc>
        )}
        {p && p.sorpreses.length > 0 && (
          <Bloc titol={`Sorpreses (${p.sorpreses.length})`}>
            <ul className="space-y-8">
              {p.sorpreses.map((s, i) => (
                <li key={i} className="rounded-small border border-amber-200 bg-amber-50/40 px-10 py-8">
                  <div className="flex flex-wrap items-center gap-6 mb-4">
                    <QuiMarca qui={s.qui} />
                    {s.puntNumero && <PuntRef numero={s.puntNumero} />}
                    {(s.previst || s.real) && (
                      <span className="ml-auto inline-flex items-center gap-4 text-[11px] text-text-secondary">
                        {s.previst ? PREVISIO_VOT_LABEL[s.previst] : "—"} <span aria-hidden>→</span>
                        <span className="sr-only">en realitat</span> <VotRealXip vot={s.real} />
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-text-primary leading-relaxed">{s.descripcio}</p>
                  {s.perque && <Linia etiqueta="Per què" className="mt-3">{s.perque}</Linia>}
                  <Fonts fonts={s.fonts} className="mt-4" />
                </li>
              ))}
            </ul>
          </Bloc>
        )}
        {p && p.llicons.length > 0 && (
          <Bloc titol="Com afinar les previsions">
            <Vinyetes items={p.llicons} className="!text-[12px]" marcador="→" />
          </Bloc>
        )}
      </div>
    </Seccio>
  );
}

// ─── Mocions ─────────────────────────────────────────────────────────────────

export function SeccioMocions({ items }: { items: MocioConclusions[] }) {
  const propies = items.filter((m) => m.propia);
  return (
    <Seccio
      id={idSeccio("mocions")}
      titol="Mocions"
      icon={<FileText size={14} />}
      n={items.length}
      subtitol={propies.length ? `${propies.length} ${propies.length === 1 ? "pròpia" : "pròpies"}` : undefined}
    >
      <div className="space-y-12">
        {items.map((m, i) => (
          <Targeta key={i} accent={m.propia ? "#0f4c81" : undefined}>
            <CapcaleraVotacio
              numero={m.puntNumero}
              titol={m.titol}
              resultat={m.resultat}
              balanc={m.balanc}
              recompte={m.recompte}
              sub={
                <>
                  {m.presentadaPer && <QuiMarca qui={m.presentadaPer} className="!text-[11px]" />}
                  {m.propia && (
                    <Xip color="indigo" size="xs">
                      Moció nostra
                    </Xip>
                  )}
                </>
              }
            />
            <div className="mt-12 space-y-12">
              {m.nostreVot && <NostreVot v={m.nostreVot} />}
              <VotsGrups items={m.votsGrups} />
              <EsmenesReals items={m.esmenes} />
              {m.aliancesReals.length > 0 && (
                <Bloc titol="Majories reals">
                  <ul className="space-y-6">
                    {m.aliancesReals.map((a, j) => (
                      <li key={j} className="text-[12px]">
                        <span className="inline-flex flex-wrap items-center gap-6">
                          <Users size={12} className="text-text-tertiary" aria-hidden />
                          {a.grups.map((g, k) => (
                            <QuiMarca key={k} qui={g} className="!text-[11px]" />
                          ))}
                        </span>
                        {a.descripcio && <p className="text-text-secondary mt-2">{a.descripcio}</p>}
                      </li>
                    ))}
                  </ul>
                </Bloc>
              )}
              {m.trampaEvitada && <Linia etiqueta="Moció trampa">{m.trampaEvitada}</Linia>}
              {m.valoracio && <Linia etiqueta="Valoració">{m.valoracio}</Linia>}
              {m.impacte && <Linia etiqueta="Impacte">{m.impacte}</Linia>}
              <Fonts fonts={m.fonts} />
            </div>
          </Targeta>
        ))}
      </div>
    </Seccio>
  );
}
