"use client";

/**
 * Altres grups, aliances (observades vs previstes), contradiccions del govern,
 * compromisos nous del govern i riscos previstos (materialitzats o no).
 */

import { AlertTriangle, Handshake, Landmark, Scale, Users } from "lucide-react";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { COLOR_TIPUS_ALIANCA, TIPUS_ALIANCA_LABEL, TIPUS_CONTRADICCIO_LABEL, TIPUS_RISC_LABEL } from "@/lib/municipi-preparacio";
import {
  ACTITUD_GRUP_LABEL,
  COLOR_ACTITUD_GRUP,
  COLOR_ESTAT_ALIANCA,
  COLOR_ESTAT_RISC,
  ESTAT_ALIANCA_LABEL,
  ESTAT_RISC_LABEL,
  type AliancaConclusions,
  type CompromisNou,
  type ContradiccioPle,
  type GrupConclusions,
  type RiscPrevist,
} from "@/lib/municipi-conclusions";
import { Bloc, Fonts, GrupMarca, Xip, nomRegidor, useRefs } from "@/components/municipi/preparacio/ui";
import { ACCENT_GRAVETAT, AccioXip, GravetatXip, PrioritatXip, PuntRef, Targeta } from "@/components/municipi/preparacio/informe/comu";
import { Cites, Linia, Minut, QuiMarca, idSeccio } from "./comu";

// ─── Altres grups ────────────────────────────────────────────────────────────

export function SeccioAltresGrups({ items }: { items: GrupConclusions[] }) {
  const refs = useRefs();
  return (
    <Seccio id={idSeccio("altresGrups")} titol="Altres grups" icon={<Users size={14} />} n={items.length}>
      <div className="grid gap-10 lg:grid-cols-2">
        {items.map((g, i) => {
          const grup = g.grupId ? refs.grups.get(g.grupId) ?? null : null;
          const govern = g.govern ?? grup?.govern;
          return (
            <Targeta key={`${g.grupId ?? g.nom}-${i}`} accent={grup?.color ?? "#cbd5e1"}>
              <div className="flex flex-wrap items-center gap-6 mb-6">
                <GrupMarca grup={grup} nom={g.nom} className="!text-[13px]" />
                {govern && !grup?.govern && (
                  <Xip color="slate" size="xs">
                    Govern
                  </Xip>
                )}
                <Xip color={COLOR_ACTITUD_GRUP[g.actitudAmbNosaltres]} size="xs" className="ml-auto" title="Actitud amb el nostre grup">
                  {ACTITUD_GRUP_LABEL[g.actitudAmbNosaltres]}
                </Xip>
              </div>
              {g.comportament && <p className="text-[12px] text-text-primary leading-relaxed">{g.comportament}</p>}
              {g.canvisPosicio.length > 0 && (
                <Bloc titol="Canvis de posició" className="mt-8">
                  <ul className="space-y-6">
                    {g.canvisPosicio.map((c, j) => (
                      <li key={j} className="text-[12px] leading-snug">
                        <p className="flex flex-wrap items-center gap-4">
                          {c.puntNumero && <PuntRef numero={c.puntNumero} />}
                          {c.abans && <span className="text-text-tertiary line-through decoration-slate-300">{c.abans}</span>}
                          {c.abans && <span aria-hidden>→</span>}
                          <span className="text-text-primary font-medium">{c.ara}</span>
                        </p>
                        <Fonts fonts={c.fonts} className="mt-3" />
                      </li>
                    ))}
                  </ul>
                </Bloc>
              )}
              {g.regidorsDestacats.length > 0 && (
                <Bloc titol="Regidors destacats" className="mt-8">
                  <ul className="space-y-4">
                    {g.regidorsDestacats.map((r, j) => (
                      <li key={j} className="text-[12px] leading-snug">
                        <span className="font-semibold text-text-primary">{nomRegidor(refs, r.regidorId, r.nom) ?? "Regidor/a"}:</span>{" "}
                        <span className="text-text-secondary">{r.paper}</span>
                      </li>
                    ))}
                  </ul>
                </Bloc>
              )}
              {g.cites.length > 0 && (
                <div className="mt-8">
                  <Cites items={g.cites} />
                </div>
              )}
              <Fonts fonts={g.fonts} className="mt-6" />
            </Targeta>
          );
        })}
      </div>
    </Seccio>
  );
}

// ─── Aliances ────────────────────────────────────────────────────────────────

export function SeccioAliances({ items }: { items: AliancaConclusions[] }) {
  return (
    <Seccio id={idSeccio("aliances")} titol="Aliances" icon={<Handshake size={14} />} n={items.length} subtitol="Observades al ple vs previstes a la preparació">
      <ul className="space-y-8">
        {items.map((a, i) => (
          <li key={i}>
            <Targeta>
              <div className="flex flex-wrap items-center gap-6 mb-6">
                <span className="inline-flex flex-wrap items-center gap-x-8 gap-y-4 mr-auto">
                  {a.grups.map((g, j) => (
                    <QuiMarca key={j} qui={g} />
                  ))}
                </span>
                {a.prevista && (
                  <Xip color={COLOR_TIPUS_ALIANCA[a.prevista]} size="xs" title="Tipus d'aliança prevista a la preparació">
                    Prevista: {TIPUS_ALIANCA_LABEL[a.prevista].toLowerCase()}
                  </Xip>
                )}
                <Xip color={COLOR_ESTAT_ALIANCA[a.estat]} size="sm">
                  {ESTAT_ALIANCA_LABEL[a.estat]}
                </Xip>
              </div>
              {a.punts.length > 0 && (
                <p className="flex flex-wrap items-center gap-4 mb-4 text-[11px] text-text-secondary">
                  Punts:{" "}
                  {a.punts.map((n) => (
                    <PuntRef key={n} numero={n} />
                  ))}
                </p>
              )}
              {a.descripcio && <p className="text-[12px] text-text-primary leading-relaxed">{a.descripcio}</p>}
              {a.implicacions && <Linia etiqueta="Implicacions" className="mt-4">{a.implicacions}</Linia>}
              <Fonts fonts={a.fonts} className="mt-6" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── Contradiccions del govern ───────────────────────────────────────────────

export function SeccioContradiccions({ items }: { items: ContradiccioPle[] }) {
  return (
    <Seccio id={idSeccio("contradiccionsGovern")} titol="Contradiccions del govern" icon={<Scale size={14} />} n={items.length}>
      <ul className="space-y-10">
        {items.map((c, i) => (
          <li key={i}>
            <Targeta accent={ACCENT_GRAVETAT[c.gravetat]}>
              <div className="flex flex-wrap items-center gap-6 mb-6">
                <h4 className="text-[14px] font-semibold text-text-primary leading-snug mr-auto">{c.titol}</h4>
                <Xip color="slate" size="xs">
                  {TIPUS_CONTRADICCIO_LABEL[c.tipus]}
                </Xip>
                <GravetatXip gravetat={c.gravetat} />
              </div>
              {c.responsable && (
                <p className="mb-6">
                  <QuiMarca qui={c.responsable} />
                </p>
              )}
              <div className="grid gap-8 sm:grid-cols-2">
                <div className="rounded-small border border-border bg-background/60 px-10 py-8 min-w-0">
                  <p className="flex items-center gap-6 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-4">
                    Ha dit al ple <Minut inici={c.dit.inici} className="normal-case tracking-normal" />
                  </p>
                  <p className="text-[12px] text-text-primary leading-relaxed">{c.dit.text}</p>
                  <Fonts fonts={c.dit.fonts} className="mt-4" />
                </div>
                {c.fet && (
                  <div className="rounded-small border border-rose-200 bg-rose-50/40 px-10 py-8 min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-rose-800 mb-4">Però consta que</p>
                    <p className="text-[12px] text-text-primary leading-relaxed">{c.fet.text}</p>
                    <Fonts fonts={c.fet.fonts} className="mt-4" />
                  </div>
                )}
              </div>
              {c.explicacio && <p className="text-[12px] text-text-secondary leading-relaxed mt-8">{c.explicacio}</p>}
              {c.argument && <Linia etiqueta="Argument per a nosaltres" className="mt-4">{c.argument}</Linia>}
              {c.usRecomanat && (
                <p className="mt-6 flex items-center gap-6 text-[11px] text-text-secondary">
                  Ús recomanat <AccioXip accio={c.usRecomanat} />
                </p>
              )}
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── Compromisos nous ────────────────────────────────────────────────────────

export function SeccioCompromisos({ items }: { items: CompromisNou[] }) {
  return (
    <Seccio
      id={idSeccio("compromisosNous")}
      titol="Compromisos nous del govern"
      icon={<Landmark size={14} />}
      n={items.length}
      subtitol="Promeses fetes al ple: per vigilar-ne el compliment"
    >
      <ul className="space-y-8">
        {items.map((c, i) => (
          <li key={i}>
            <Targeta>
              <div className="flex flex-wrap items-center gap-6 mb-6">
                <QuiMarca qui={c.qui} />
                {c.puntNumero && <PuntRef numero={c.puntNumero} />}
                <Minut inici={c.inici} />
                <span className="ml-auto inline-flex flex-wrap gap-4">
                  <PrioritatXip prioritat={c.prioritat} />
                  {!c.verificable && (
                    <Xip color="amber" size="xs" title="Difícil de comprovar objectivament">
                      Poc verificable
                    </Xip>
                  )}
                </span>
              </div>
              <p className="text-[13px] font-semibold text-text-primary leading-relaxed">{c.text}</p>
              {c.cita && <blockquote className="mt-6 border-l-2 border-slate-300 pl-8 text-[12px] italic text-text-secondary">«{c.cita}»</blockquote>}
              <div className="mt-8 flex flex-wrap items-center gap-x-12 gap-y-4 text-[11px] text-text-secondary">
                {c.dataPrevista && (
                  <span>
                    <span className="font-semibold text-text-primary">Termini:</span> {c.dataPrevista}
                  </span>
                )}
                <span className="inline-flex items-center gap-4">
                  Acció <AccioXip accio={c.accioSeguiment} />
                </span>
                {c.compromisId && (
                  <Xip color="sky" size="xs" title="Relacionat amb un compromís que ja consta a Clio">
                    Ja registrat a Clio
                  </Xip>
                )}
              </div>
              <Fonts fonts={c.fonts} className="mt-6" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

// ─── Riscos previstos ────────────────────────────────────────────────────────

export function SeccioRiscos({ items }: { items: RiscPrevist[] }) {
  const mat = items.filter((r) => r.estat === "MATERIALITZAT" || r.estat === "PARCIAL").length;
  const evitats = items.filter((r) => r.estat === "EVITAT").length;
  return (
    <Seccio
      id={idSeccio("riscosPrevistos")}
      titol="Riscos previstos"
      icon={<AlertTriangle size={14} />}
      n={items.length}
      subtitol={`${mat} materialitzats · ${evitats} evitats`}
    >
      <ul className="grid gap-8 lg:grid-cols-2">
        {items.map((r, i) => (
          <li key={i} className="min-w-0">
            <Targeta accent={r.estat === "MATERIALITZAT" ? "#e11d48" : r.estat === "PARCIAL" ? "#f59e0b" : r.estat === "EVITAT" ? "#10b981" : "#cbd5e1"} className="h-full">
              <div className="flex flex-wrap items-center gap-6 mb-6">
                <Xip color={COLOR_ESTAT_RISC[r.estat]} size="sm">
                  {ESTAT_RISC_LABEL[r.estat]}
                </Xip>
                {r.tipus && <span className="text-[11px] text-text-tertiary">{TIPUS_RISC_LABEL[r.tipus]}</span>}
                {r.puntNumero && <PuntRef numero={r.puntNumero} />}
                <Minut inici={r.inici} />
                {r.gravetat && (
                  <span className="ml-auto">
                    <GravetatXip gravetat={r.gravetat} />
                  </span>
                )}
              </div>
              <h4 className="text-[13px] font-semibold text-text-primary leading-snug">{r.titol}</h4>
              {r.descripcio && <p className="text-[12px] text-text-secondary leading-relaxed mt-4">{r.descripcio}</p>}
              {r.gestio && <Linia etiqueta="Gestió" className="mt-4">{r.gestio}</Linia>}
              {r.llico && <Linia etiqueta="Lliçó" className="mt-4">{r.llico}</Linia>}
              <Fonts fonts={r.fonts} className="mt-6" />
            </Targeta>
          </li>
        ))}
      </ul>
    </Seccio>
  );
}

