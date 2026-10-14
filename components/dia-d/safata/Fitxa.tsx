"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDownCircle, ArrowUpCircle, CheckCircle2, FileDown, Lock, Send, UserPlus, X } from "lucide-react";
import {
  DIAD_ENUMS,
  DIAD_RUTES,
  type CoordinacionsResposta,
  type ElementCua,
  type ElementDetallResposta,
  type EstatTriatge,
  type FilResposta,
  type Gravetat,
  type Prioritat,
} from "@/lib/diad-contracte";
import { CATALEG_INCIDENCIES } from "@/lib/diad-incidencies";
import { transicionsValides } from "@/lib/diad-core";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambEleccio, descarregaFitxer, diadFetch, missatgeError, nouClientId } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, TO_TRIATGE, etiquetaElement, toElement } from "../etiquetes";
import { fmtDataHora, fmtHora, tempsRelatiu } from "../format";
import { BotoIcona, Camp, ConfirmDialeg, EsqueletLlista, EstatError, Etiqueta, StatusPill, classeControl, useAra } from "../ui";
import { IconaKind, SlaTimer, entitatDe, llocElement, useAccioElement } from "./comu";
import { DialegEscala, DialegResol } from "./dialegs";

const RESPOSTES_RAPIDES = ["Entesos, ho mirem ara.", "Vaig cap allà.", "Truco ara.", "T'enviem relleu en 15 minuts.", "Fes constar la protesta a l'acta de sessió."];

const ETIQUETA_ESTAT_ACCIO: Partial<Record<EstatTriatge, string>> = { OBERTA: "Torna a obrir", PRESA: "Marca com a assignada", EN_CURS: "Marca en gestió", CANCELLADA: "Cancel·la" };

export function Fitxa({ kind, id, onTanca }: { kind: ElementCua["kind"]; id: string; onTanca?: () => void }) {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const ara = useAra(30_000);
  const q = useQuery({
    queryKey: claus(eleccioId).element(kind, id),
    queryFn: () =>
      diadFetch<ElementDetallResposta>(ambEleccio(kind === "INCIDENCIA" ? DIAD_RUTES.public.incidencia(id) : DIAD_RUTES.public.sollicitud(id), eleccioId)),
    refetchInterval: 10_000,
  });
  const accio = useAccioElement();
  const { success, error } = useToast();
  const [dialeg, setDialeg] = useState<"resol" | "escala" | "retorna" | "convertir" | null>(null);
  const [codiConv, setCodiConv] = useState(CATALEG_INCIDENCIES[0]?.codi ?? "INC-ALTRES");
  const [descarregant, setDescarregant] = useState(false);
  const coords = useQuery({
    queryKey: claus(eleccioId).coordinacions({}),
    queryFn: () => diadFetch<CoordinacionsResposta>(DIAD_RUTES.coordinacions(eleccioId)),
    enabled: can("diad.coordinacio"),
    staleTime: 60_000,
  });

  if (q.isLoading) return <div className="p-16"><EsqueletLlista files={4} alcada="h-[64px]" etiqueta="Carregant la fitxa…" /></div>;
  if (q.isError || !q.data) return <div className="p-16"><EstatError error={q.error} onRetry={() => q.refetch()} /></div>;
  const el = q.data.element;
  const obert = el.estat === "OBERTA" || el.estat === "PRESA" || el.estat === "EN_CURS";
  const pot = el.permisos.actuar;
  const transicions = transicionsValides(el.estat).filter((t) => t !== "RESOLTA" && t !== "DESCARTADA");
  const candidatsAssignar = (coords.data?.items ?? []).filter((c) => c.actiu).sort((a, b) => Number(b.municipiIne === el.municipiIne) - Number(a.municipiIne === el.municipiIne));
  const unics = Array.from(new Map(candidatsAssignar.map((c) => [c.personaId, c])).values());

  const dossier = async (idioma: "ca" | "es") => {
    setDescarregant(true);
    try {
      await descarregaFitxer(DIAD_RUTES.dossier(eleccioId, el.id, idioma), `dossier-${el.id}.pdf`);
      success("Dossier descarregat");
    } catch (err) {
      error(missatgeError(err));
    } finally {
      setDescarregant(false);
    }
  };

  return (
    <article className="flex flex-col min-h-0 h-full" aria-label={`Fitxa: ${el.titol}`}>
      <header className="px-16 pt-14 pb-12 border-b border-border space-y-8">
        <div className="flex items-start gap-8">
          <span className={`mt-2 ${el.kind === "INCIDENCIA" ? "text-red-700" : "text-brand"}`}>
            <IconaKind kind={el.kind} size={16} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-text-secondary">
              {el.kind === "INCIDENCIA" ? `Incidència · ${el.codi}` : "Sol·licitud"}
            </p>
            <h3 className="text-[16px] font-bold text-text-primary leading-snug">{el.titol}</h3>
          </div>
          {onTanca && (
            <BotoIcona etiqueta="Tanca la fitxa" onClick={onTanca}>
              <X size={16} aria-hidden="true" />
            </BotoIcona>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <StatusPill to={toElement(el)}>{etiquetaElement(el)}</StatusPill>
          <StatusPill to={TO_TRIATGE[el.estat]}>{E.estatTriatge[el.estat]}</StatusPill>
          <StatusPill to={el.escalats ? "avis" : "neutre"} icona={ArrowUpCircle} senseIcona={!el.escalats}>
            Nivell {E.nivell[el.nivellActual].toLowerCase()}
            {el.escalats ? ` · ${el.escalats} ${el.escalats === 1 ? "escalada" : "escalades"}` : ""}
          </StatusPill>
          <SlaTimer el={el} ara={ara} />
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 gap-y-4 text-[12px]">
          <div>
            <dt className="inline text-text-secondary">Lloc: </dt>
            <dd className="inline text-text-primary">{llocElement(el, nomMunicipi)}</dd>
          </div>
          <div>
            <dt className="inline text-text-secondary">Qui l&apos;ha enviat: </dt>
            <dd className="inline text-text-primary">{el.creadaPer?.nom ?? "Coordinació"}</dd>
          </div>
          <div>
            <dt className="inline text-text-secondary">Rebuda: </dt>
            <dd className="inline text-text-primary">
              {fmtDataHora(el.createdAt)} ({tempsRelatiu(el.createdAt, ara)})
            </dd>
          </div>
          <div>
            <dt className="inline text-text-secondary">Assignada a: </dt>
            <dd className="inline text-text-primary">{el.assignadaA?.nom ?? "ningú"}</dd>
          </div>
          {el.ocorregudaAt && el.kind === "INCIDENCIA" && (
            <div>
              <dt className="inline text-text-secondary">Fets: </dt>
              <dd className="inline text-text-primary">{fmtDataHora(el.ocorregudaAt)}</dd>
            </div>
          )}
          {el.primeraRespostaAt && (
            <div>
              <dt className="inline text-text-secondary">Primera resposta: </dt>
              <dd className="inline text-text-primary">{fmtHora(el.primeraRespostaAt)}</dd>
            </div>
          )}
        </dl>
      </header>

      <div className="flex-1 overflow-y-auto px-16 py-12 space-y-16">
        {el.descripcio && <p className="text-[13px] text-text-primary whitespace-pre-wrap leading-relaxed">{el.descripcio}</p>}
        {el.resolucio && (
          <p className="rounded-small border border-emerald-200 bg-emerald-50 px-10 py-8 text-[12px] text-emerald-800">
            <strong>Resolució:</strong> {el.resolucio}
          </p>
        )}
        {el.incidenciaId && el.kind === "SOLLICITUD" && <p className="text-[12px] text-text-secondary">Convertida en incidència.</p>}

        {/* Accions de triatge */}
        {pot && (
          <section aria-label="Accions de triatge" className="space-y-10">
            <Etiqueta>Accions</Etiqueta>
            <div className="flex flex-wrap gap-8">
              {obert && !el.assignadaA && (
                <Button size="sm" onClick={() => accio.mutate({ el, cos: { accio: "prendre" }, missatgeOk: "T'has assignat l'element" })} loading={accio.isPending}>
                  <UserPlus size={13} aria-hidden="true" /> Assigna&apos;m
                </Button>
              )}
              {obert && (
                <Button size="sm" onClick={() => setDialeg("resol")} variant={el.assignadaA ? "primary" : "secondary"}>
                  <CheckCircle2 size={13} aria-hidden="true" /> Resol
                </Button>
              )}
              {obert && (
                <Button size="sm" variant="secondary" onClick={() => setDialeg("escala")}>
                  <ArrowUpCircle size={13} aria-hidden="true" /> Escala
                </Button>
              )}
              {obert && el.permisos.retornar && (
                <Button size="sm" variant="secondary" onClick={() => setDialeg("retorna")}>
                  <ArrowDownCircle size={13} aria-hidden="true" /> Retorna al nivell inferior
                </Button>
              )}
              {el.kind === "SOLLICITUD" && obert && !el.incidenciaId && (
                <Button size="sm" variant="secondary" onClick={() => setDialeg("convertir")}>
                  Converteix en incidència
                </Button>
              )}
            </div>
            <div className="grid gap-10 sm:grid-cols-2">
              {obert && unics.length > 0 && (
                <Camp etiqueta="Assigna a…">
                  {(p) => (
                    <select
                      {...p}
                      value=""
                      onChange={(e) => {
                        const c = unics.find((x) => x.personaId === e.target.value);
                        if (c) accio.mutate({ el, cos: { accio: "assignar", personaId: c.personaId }, missatgeOk: `Assignada a ${c.personaNom}` });
                      }}
                    >
                      <option value="">Tria un coordinador</option>
                      {unics.map((c) => (
                        <option key={c.personaId} value={c.personaId}>
                          {c.personaNom} · {c.etiqueta} ({c.carrega} oberts)
                        </option>
                      ))}
                    </select>
                  )}
                </Camp>
              )}
              {transicions.length > 0 && (
                <Camp etiqueta="Estat">
                  {(p) => (
                    <select {...p} value="" onChange={(e) => e.target.value && accio.mutate({ el, cos: { accio: "estat", estat: e.target.value as EstatTriatge }, missatgeOk: "Estat actualitzat" })}>
                      <option value="">{E.estatTriatge[el.estat]} · canvia…</option>
                      {transicions.map((t) => (
                        <option key={t} value={t}>
                          {ETIQUETA_ESTAT_ACCIO[t] ?? E.estatTriatge[t]}
                        </option>
                      ))}
                    </select>
                  )}
                </Camp>
              )}
              {el.kind === "INCIDENCIA" && el.gravetat && obert && (
                <Camp etiqueta="Gravetat">
                  {(p) => (
                    <select {...p} value={el.gravetat ?? ""} onChange={(e) => accio.mutate({ el, cos: { accio: "gravetat", gravetat: e.target.value as Gravetat }, missatgeOk: "Gravetat actualitzada" })}>
                      {DIAD_ENUMS.gravetat.map((g) => (
                        <option key={g} value={g}>
                          {E.gravetat[g]}
                        </option>
                      ))}
                    </select>
                  )}
                </Camp>
              )}
              {el.kind === "SOLLICITUD" && obert && (
                <Camp etiqueta="Prioritat">
                  {(p) => (
                    <select {...p} value={el.prioritat} onChange={(e) => accio.mutate({ el, cos: { accio: "prioritat", prioritat: e.target.value as Prioritat }, missatgeOk: "Prioritat actualitzada" })}>
                      {DIAD_ENUMS.prioritat.map((g) => (
                        <option key={g} value={g}>
                          {E.prioritat[g]}
                        </option>
                      ))}
                    </select>
                  )}
                </Camp>
              )}
            </div>
            {el.kind === "INCIDENCIA" && (
              <fieldset className="flex flex-wrap gap-x-16 gap-y-6">
                <legend className="sr-only">Constància legal</legend>
                {(
                  [
                    ["protestaFormulada", "Protesta formulada"],
                    ["consignadaActa", "Consta a l'acta de sessió"],
                    ["reclamacioJE", "Reclamació a la Junta Electoral"],
                  ] as const
                ).map(([k, t]) => (
                  <label key={k} className="inline-flex items-center gap-6 text-[13px] min-h-[32px]">
                    <input
                      type="checkbox"
                      className="w-[16px] h-[16px] accent-brand"
                      checked={!!el[k]}
                      disabled={accio.isPending}
                      onChange={(e) => accio.mutate({ el, cos: { accio: "marques", [k]: e.target.checked }, missatgeOk: "Marca actualitzada" })}
                    />
                    {t}
                  </label>
                ))}
              </fieldset>
            )}
          </section>
        )}
        {!pot && (
          <p className="flex items-center gap-6 text-[12px] text-text-secondary">
            <Lock size={12} aria-hidden="true" /> Només lectura: no pots actuar sobre aquest element.
          </p>
        )}

        {el.kind === "INCIDENCIA" && can("diad.exportar") && (
          <section className="space-y-6">
            <Etiqueta>Dossier per a la Junta Electoral</Etiqueta>
            <p className="text-[12px] text-text-secondary">PDF amb la plantilla de reclamació emplenada, la cronologia, les evidències (amb empremta SHA-256) i els recomptes de la mesa. La descàrrega queda registrada.</p>
            <div className="flex flex-wrap gap-8">
              <Button size="sm" variant="secondary" onClick={() => dossier("ca")} loading={descarregant}>
                <FileDown size={13} aria-hidden="true" /> Dossier en català
              </Button>
              <Button size="sm" variant="secondary" onClick={() => dossier("es")} disabled={descarregant}>
                <FileDown size={13} aria-hidden="true" /> En castellà
              </Button>
            </div>
          </section>
        )}

        {q.data.escalades.length > 0 && (
          <section className="space-y-6">
            <Etiqueta>Historial d&apos;escalada</Etiqueta>
            <ol className="space-y-4 text-[12px]">
              {q.data.escalades.map((s, i) => (
                <li key={i} className="flex flex-wrap gap-x-6 text-text-primary">
                  <span className="tabular-nums text-text-secondary">{fmtHora(s.at)}</span>
                  {E.nivell[s.deNivell]} → <strong>{E.nivell[s.aNivell]}</strong>
                  <span className="text-text-secondary">({motiuEscalat(s.motiu)})</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <Fil el={el} />
      </div>

      {dialeg === "resol" && <DialegResol el={el} onTanca={() => setDialeg(null)} />}
      {dialeg === "escala" && <DialegEscala el={el} onTanca={() => setDialeg(null)} />}
      <ConfirmDialeg
        obert={dialeg === "retorna"}
        onTanca={() => setDialeg(null)}
        titol="Retornar al nivell inferior?"
        text="L'element tornarà al coordinador del nivell anterior perquè el gestioni."
        textConfirma="Retorna"
        motiu={{ etiqueta: "Nota (opcional)" }}
        ocupat={accio.isPending}
        onConfirma={(nota) => accio.mutate({ el, cos: { accio: "retornar", nota: nota || undefined }, missatgeOk: "Retornada" }, { onSettled: () => setDialeg(null) })}
      />
      <ConfirmDialeg
        obert={dialeg === "convertir"}
        onTanca={() => setDialeg(null)}
        titol="Convertir en incidència?"
        text="Es crearà una incidència amb la mateixa ubicació i descripció, i la sol·licitud quedarà resolta."
        textConfirma="Converteix"
        ocupat={accio.isPending}
        onConfirma={() => accio.mutate({ el, cos: { accio: "convertir", codi: codiConv }, missatgeOk: "Convertida en incidència" }, { onSettled: () => setDialeg(null) })}
      >
        <Camp etiqueta="Tipus d'incidència">
          {(p) => (
            <select {...p} value={codiConv} onChange={(e) => setCodiConv(e.target.value)}>
              {CATALEG_INCIDENCIES.map((t) => (
                <option key={t.codi} value={t.codi}>
                  {t.titol}
                </option>
              ))}
              <option value="INC-ALTRES">Altres</option>
            </select>
          )}
        </Camp>
      </ConfirmDialeg>
    </article>
  );
}

function motiuEscalat(m: string): string {
  const map: Record<string, string> = { TIMEOUT: "ningú ha respost a temps", MANUAL: "manual", SENSE_COORDINADOR: "sense coordinador", RETORN: "retornada" };
  return map[m] ?? m.toLowerCase();
}

function Fil({ el }: { el: ElementCua }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const tipus = entitatDe(el.kind);
  const q = useQuery({
    queryKey: claus(eleccioId).fil(el.kind, el.id),
    queryFn: () => diadFetch<FilResposta>(ambEleccio(DIAD_RUTES.public.fil(tipus, el.id), eleccioId)),
    refetchInterval: 10_000,
  });
  const [text, setText] = useState("");
  const [intern, setIntern] = useState(false);
  const final = useRef<HTMLDivElement>(null);
  const m = useMutation({
    mutationFn: (v: { text: string; intern: boolean }) => diadFetch<FilResposta>(ambEleccio(DIAD_RUTES.public.fil(tipus, el.id), eleccioId), { method: "POST", json: { text: v.text, intern: v.intern, clientId: nouClientId("fil") } }),
    onSuccess: (r) => {
      qc.setQueryData(claus(eleccioId).fil(el.kind, el.id), r);
      qc.invalidateQueries({ queryKey: ["diad", eleccioId, "cua"] });
      setText("");
    },
  });
  const n = q.data?.items.length ?? 0;
  useEffect(() => {
    final.current?.scrollIntoView({ block: "nearest" });
  }, [n]);
  const pot = el.permisos.respondre;
  return (
    <section className="space-y-8" aria-label="Fil de missatges">
      <Etiqueta>Missatges</Etiqueta>
      {q.isLoading ? (
        <EsqueletLlista files={2} alcada="h-[44px]" />
      ) : q.isError ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
      ) : n === 0 ? (
        <p className="text-[12px] text-text-secondary">Encara no hi ha missatges.</p>
      ) : (
        <ol className="space-y-8" aria-live="polite">
          {q.data!.items.map((m) => (
            <li key={m.id} className={`flex ${m.propi ? "justify-end" : "justify-start"}`}>
              <div
                className={`max-w-[85%] rounded-card px-12 py-8 text-[13px] ${
                  m.intern ? "bg-amber-50 border border-amber-200 text-amber-900" : m.propi ? "bg-brand text-white" : "bg-surface border border-border text-text-primary"
                }`}
              >
                {m.intern && <p className="text-[11px] font-semibold mb-2">Nota interna · l&apos;interventor no la veu</p>}
                <p className="whitespace-pre-wrap">{m.text}</p>
                <p className={`mt-2 text-[11px] ${m.propi && !m.intern ? "text-white/80" : "text-text-secondary"}`}>
                  {m.autor ?? "—"} · {fmtHora(m.createdAt)}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div ref={final} />
      {pot && (
        <form
          className="space-y-8 pt-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) m.mutate({ text: text.trim(), intern });
          }}
        >
          <div role="tablist" aria-label="Tipus de missatge" className="inline-flex gap-2 p-2 rounded-small bg-background border border-border">
            {[
              [false, "Resposta a l'interventor"],
              [true, "Nota interna"],
            ].map(([v, t]) => (
              <button
                key={String(v)}
                type="button"
                role="tab"
                aria-selected={intern === v}
                onClick={() => setIntern(v as boolean)}
                className={`h-[28px] px-10 rounded-[6px] text-[12px] font-medium ${intern === v ? "bg-surface shadow-card text-text-primary font-semibold" : "text-text-secondary"}`}
              >
                {t as string}
              </button>
            ))}
          </div>
          {!intern && (
            <div className="flex flex-wrap gap-6">
              {RESPOSTES_RAPIDES.map((r) => (
                <button key={r} type="button" onClick={() => setText(r)} className="rounded-pill border border-border bg-surface px-10 py-[3px] text-[12px] text-text-primary hover:border-brand hover:text-brand">
                  {r}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-end gap-8">
            <div className="flex-1">
              <label htmlFor={`resposta-${el.id}`} className="sr-only">
                {intern ? "Nota interna" : "Resposta"}
              </label>
              <textarea
                id={`resposta-${el.id}`}
                rows={2}
                maxLength={2000}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && text.trim()) {
                    e.preventDefault();
                    m.mutate({ text: text.trim(), intern });
                  }
                }}
                placeholder={intern ? "Només la veuran els coordinadors" : "Escriu una resposta curta"}
                className={`${classeControl} h-auto py-8 resize-y ${intern ? "bg-amber-50" : ""}`}
              />
              <p className={`text-[11px] mt-2 tabular-nums ${!intern && text.length > 200 ? "text-amber-800" : "text-text-secondary"}`}>
                {text.length} caràcters{!intern && text.length > 200 ? " · millor menys de 200 per llegir-ho al mòbil" : ""} · Ctrl+Retorn per enviar
              </p>
            </div>
            <Button type="submit" loading={m.isPending} disabled={!text.trim()} aria-label="Envia">
              <Send size={14} aria-hidden="true" />
            </Button>
          </div>
          {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
        </form>
      )}
    </section>
  );
}
