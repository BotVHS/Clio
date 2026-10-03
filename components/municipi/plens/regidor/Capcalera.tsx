"use client";

/**
 * Capçalera de la fitxa: foto/avatar, nom, càrrec, rol, grup (amb color),
 * govern/oposició, portaveu, mandat, relleus i historial de grups.
 */

import Link from "next/link";
import { ArrowLeft, CalendarDays, History, Mail, Megaphone, UserRoundCheck } from "lucide-react";
import { REGIDOR_ROL_LABEL, type Regidor } from "@/lib/municipi-grups";
import { hrefFitxaRegidor, type FitxaRegidor } from "@/lib/municipi-regidor-fitxa";
import { AvatarRegidor } from "../regidors-ui";
import { colorGrup, dataCurta, grupActualDe, grupDe, nomGrupCurt, useFitxaRefs } from "./comu";

function Badge({ children, cls }: { children: React.ReactNode; cls: string }) {
  return <span className={`inline-flex items-center gap-4 h-[22px] px-8 rounded-pill border text-[11px] font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}

export function Capcalera({ regidor: r, fitxa: f, accions }: { regidor: Regidor; fitxa: FitxaRegidor; accions?: React.ReactNode }) {
  const refs = useFitxaRefs();
  const g = grupActualDe(refs, r);
  const enCarrec = r.actiu && !r.dataBaixa;
  const mandat = [r.dataAlta ? `des del ${dataCurta(r.dataAlta)}` : "des de l'inici del mandat", r.dataBaixa ? `fins al ${dataCurta(r.dataBaixa)}` : null].filter(Boolean).join(" ");

  return (
    <div className="space-y-12">
      <Link
        href={`${refs.basePath}/plens/grups`}
        className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <ArrowLeft size={14} aria-hidden /> Grups municipals
      </Link>

      <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
        <div className="h-[4px]" style={{ backgroundColor: colorGrup(g) }} aria-hidden />
        <div className="px-16 sm:px-20 py-16 flex flex-col sm:flex-row gap-16">
          <AvatarRegidor regidor={r} grup={g} size={72} className="self-start" />
          <div className="flex-1 min-w-0 space-y-8">
            <div className="flex flex-wrap items-start gap-x-12 gap-y-8">
              <div className="min-w-0 flex-1">
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Fitxa del regidor/a</p>
                <h2 className="text-[22px] font-bold text-text-primary leading-tight break-words">{r.nom}</h2>
                <p className="text-[13px] text-text-secondary mt-2">
                  {[r.carrec, REGIDOR_ROL_LABEL[r.rol]].filter(Boolean).join(" · ")}
                </p>
              </div>
              {accions && <div className="flex flex-wrap items-center gap-6">{accions}</div>}
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <Badge cls="border-border bg-background text-text-primary">
                <span className="w-[8px] h-[8px] rounded-[2px]" style={{ backgroundColor: colorGrup(g) }} aria-hidden />
                {g ? g.nom : "Sense grup"}
              </Badge>
              {f.govern === true && <Badge cls="bg-emerald-50 text-emerald-800 border-emerald-200">Equip de govern</Badge>}
              {f.govern === false && <Badge cls="bg-slate-100 text-slate-700 border-slate-200">Oposició</Badge>}
              {r.portaveu && (
                <Badge cls="bg-sky-50 text-sky-800 border-sky-200">
                  <Megaphone size={11} aria-hidden /> Portaveu
                </Badge>
              )}
              {r.propi && <Badge cls="bg-violet-50 text-violet-700 border-violet-200">Dels nostres</Badge>}
              {!enCarrec && <Badge cls="bg-amber-50 text-amber-800 border-amber-200">Ja no és regidor/a</Badge>}
            </div>

            <dl className="grid gap-x-16 gap-y-4 sm:grid-cols-2 text-[12px]">
              <div className="flex items-start gap-6 min-w-0">
                <dt className="sr-only">Mandat</dt>
                <CalendarDays size={13} className="text-text-tertiary mt-[2px] shrink-0" aria-hidden />
                <dd className="text-text-secondary">
                  Mandat {mandat}
                  {r.motiuBaixa ? ` (${r.motiuBaixa})` : ""}
                </dd>
              </div>
              {(f.substitueix || f.substitut) && (
                <div className="flex items-start gap-6 min-w-0">
                  <dt className="sr-only">Relleus</dt>
                  <UserRoundCheck size={13} className="text-text-tertiary mt-[2px] shrink-0" aria-hidden />
                  <dd className="text-text-secondary">
                    {f.substitueix && (
                      <>
                        Substitueix{" "}
                        <Link href={hrefFitxaRegidor(refs.basePath, f.substitueix.id)} className="font-semibold text-text-primary hover:underline">
                          {f.substitueix.nom}
                        </Link>
                      </>
                    )}
                    {f.substitueix && f.substitut && " · "}
                    {f.substitut && (
                      <>
                        Rellevat/da per{" "}
                        <Link href={hrefFitxaRegidor(refs.basePath, f.substitut.id)} className="font-semibold text-text-primary hover:underline">
                          {f.substitut.nom}
                        </Link>
                        {f.substitut.dataAlta ? ` (${dataCurta(f.substitut.dataAlta)})` : ""}
                      </>
                    )}
                  </dd>
                </div>
              )}
              {r.email && (
                <div className="flex items-start gap-6 min-w-0">
                  <dt className="sr-only">Correu</dt>
                  <Mail size={13} className="text-text-tertiary mt-[2px] shrink-0" aria-hidden />
                  <dd className="min-w-0 truncate">
                    <a href={`mailto:${r.email}`} className="text-brand hover:underline">
                      {r.email}
                    </a>
                  </dd>
                </div>
              )}
            </dl>

            {r.delegacions && (
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">Delegacions</p>
                <p className="mt-2 text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{r.delegacions}</p>
              </div>
            )}

            {f.trajectoria.length > 1 && (
              <div>
                <p className="flex items-center gap-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                  <History size={11} aria-hidden /> Historial de grups
                </p>
                <ol className="mt-4 flex flex-wrap items-center gap-4 text-[11px]">
                  {f.trajectoria.map((a, i) => {
                    const ga = a.tipus === "GRUP" ? grupDe(refs, a.grupId) : null;
                    const nom = a.tipus === "NO_ADSCRIT" ? "No adscrit/a" : a.tipus === "SENSE_GRUP" ? "Sense grup" : nomGrupCurt(ga);
                    return (
                      <li key={i} className="inline-flex items-center gap-4">
                        {i > 0 && <span className="text-text-tertiary" aria-hidden>→</span>}
                        <span className="inline-flex items-center gap-4 h-[22px] px-6 rounded-[6px] bg-background border border-border">
                          <span className="w-[8px] h-[8px] rounded-[2px]" style={{ backgroundColor: colorGrup(ga) }} aria-hidden />
                          <span className="font-semibold text-text-primary">{nom}</span>
                          <span className="text-text-tertiary">
                            {a.desde ? dataCurta(a.desde, { month: "short", year: "numeric" }) : "inici"} – {a.fins ? dataCurta(a.fins, { month: "short", year: "numeric" }) : "ara"}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
