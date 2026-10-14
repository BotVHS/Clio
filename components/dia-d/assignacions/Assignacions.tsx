"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, BadgeCheck, Download, FileWarning, Plus, Search, Sparkles, Trash2, UserCheck, Wand2 } from "lucide-react";
import {
  DIAD_ENUMS,
  DIAD_RUTES,
  type Assignacio,
  type AssignacionsResposta,
  type EstatAcreditacio,
  type Mesa,
  type Pagina,
  type PersonaMinima,
  type RolPersona,
  type Torn,
} from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, descarregaFitxer, diadFetch, missatgeError } from "../api";
import { claus, useDiaD, useEleccio } from "../DiaDContext";
import { E, TO_ACREDITACIO } from "../etiquetes";
import { fmtNum, fmtPct, pct, plural } from "../format";
import { SelectorMesa, SelectorPersona } from "../selectors";
import {
  Avis,
  BarraProgres,
  BotoIcona,
  Camp,
  CapcaleraPagina,
  ConfirmDialeg,
  Dialeg,
  EsqueletLlista,
  EstatBuit,
  EstatError,
  Panell,
  Segmentat,
  SensePermis,
  StatusPill,
  classeControl,
} from "../ui";
import { enSerie, proposaAssignacions, type Parella } from "./proposta";

type Vista = "assignacions" | "acreditacions";

export function Assignacions() {
  const { eleccioId, can } = useDiaD();
  const [vista, setVista] = useState<Vista>("assignacions");
  const q = useQuery({
    queryKey: claus(eleccioId).assignacions({}),
    queryFn: () => diadFetch<AssignacionsResposta>(DIAD_RUTES.assignacions(eleccioId)),
    enabled: can("diad.persones"),
  });
  if (!can("diad.persones")) return <SensePermis text="Cal el permís «Interventors i apoderats» per veure les assignacions." />;
  return (
    <div className="space-y-16">
      <CapcaleraPagina
        titol={vista === "assignacions" ? "Assignacions" : "Acreditacions"}
        icona={vista === "assignacions" ? UserCheck : BadgeCheck}
        descripcio={
          vista === "assignacions"
            ? "Qui és a cada mesa i en quin torn. La llei permet 2 interventors per mesa (art. 79.3) i el nomenament es tanca 3 dies abans (art. 78.1)."
            : "Seguiment de les credencials: dades completes → presentades a la Junta Electoral de Zona → acreditades."
        }
        accions={
          <Segmentat<Vista>
            etiqueta="Vista"
            valor={vista}
            onChange={setVista}
            opcions={[
              { valor: "assignacions", text: "Assignacions" },
              { valor: "acreditacions", text: "Acreditacions" },
            ]}
          />
        }
      />
      {q.isLoading ? (
        <EsqueletLlista files={6} etiqueta="Carregant assignacions…" />
      ) : q.isError || !q.data ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : vista === "assignacions" ? (
        <VistaAssignacions d={q.data} />
      ) : (
        <VistaAcreditacions d={q.data} />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Assignacions
// ─────────────────────────────────────────────────────────────────────────────

function VistaAssignacions({ d }: { d: AssignacionsResposta }) {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const edita = can("diad.persones", "EDIT");
  const potForcar = can("diad.configuracio", "EDIT");
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [filtre, setFiltre] = useState("");
  const [rol, setRol] = useState<RolPersona | "">("");
  const [nova, setNova] = useState(false);
  const [massiva, setMassiva] = useState(false);
  const [esborra, setEsborra] = useState<Assignacio | null>(null);
  const patch = useMutation({
    mutationFn: (v: { a: Assignacio; cos: Record<string, unknown> }) => diadFetch<Assignacio>(DIAD_RUTES.assignacio(eleccioId, v.a.id), { method: "PATCH", json: v.cos }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["diad", eleccioId, "assignacions"] }),
    onError: (err) => error(missatgeError(err)),
  });
  const del = useMutation({
    mutationFn: (a: Assignacio) => diadFetch(DIAD_RUTES.assignacio(eleccioId, a.id), { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success("Assignació eliminada");
      setEsborra(null);
    },
    onError: (err) => error(missatgeError(err)),
  });
  const conflictius = useMemo(() => new Set(d.conflictes.flatMap((c) => c.assignacioIds)), [d.conflictes]);
  const items = d.items.filter((a) => {
    if (rol && a.rol !== rol) return false;
    const t = filtre.trim().toLowerCase();
    if (!t) return true;
    return a.personaNom.toLowerCase().includes(t) || (a.mesaCodi ?? "").toLowerCase().includes(t) || (a.colegiNom ?? "").toLowerCase().includes(t) || nomMunicipi(a.municipiIne).toLowerCase().includes(t);
  });
  const p = pct(d.resum.mesesAmbInterventor, d.resum.meses);

  return (
    <div className="space-y-16">
      {d.terminiInterventorsTancat && (
        <Avis to="avis" icona={AlertTriangle}>
          Ha passat el termini de nomenament d&apos;interventors (art. 78.1 LOREG). Ja només es poden afegir apoderats{potForcar ? "; pots forçar un canvi d'interventor, que quedarà auditat" : ""}.
        </Avis>
      )}

      <div className="bg-surface border border-border rounded-card shadow-card p-14 space-y-8">
        <div className="flex flex-wrap items-baseline justify-between gap-8">
          <p className="text-[13px] text-text-primary">
            <strong className="tabular-nums">{fmtNum(d.resum.mesesAmbInterventor)}</strong> de <strong className="tabular-nums">{fmtNum(d.resum.meses)}</strong> meses amb interventor ·{" "}
            <span className={d.resum.senseInterventor ? "text-amber-800 font-semibold" : "text-emerald-800"}>{plural(d.resum.senseInterventor, "sense cobrir", "sense cobrir")}</span>
          </p>
          <p className="text-[20px] font-bold tabular-nums text-text-primary">{fmtPct(p, 0)}</p>
        </div>
        <BarraProgres valor={p} etiqueta="Meses amb interventor" to={p >= 90 ? "ok" : p >= 60 ? "avis" : "error"} textValor={`${d.resum.mesesAmbInterventor} de ${d.resum.meses}`} />
      </div>

      {d.conflictes.length > 0 && (
        <Panell titol={`Conflictes (${d.conflictes.length})`} icona={FileWarning}>
          <ul className="space-y-6">
            {d.conflictes.map((c, i) => (
              <li key={i} className="flex items-start gap-6 text-[13px] text-amber-800">
                <AlertTriangle size={14} className="shrink-0 mt-[2px]" aria-hidden="true" />
                {c.missatge}
              </li>
            ))}
          </ul>
        </Panell>
      )}

      <div className="flex flex-col gap-10 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-10 sm:flex-row sm:items-end flex-1">
          <div className="flex-1 max-w-[360px]">
            <label htmlFor="f-assig" className="block text-[12px] font-semibold text-text-primary">
              Cerca
            </label>
            <div className="relative mt-4">
              <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
              <input id="f-assig" value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Persona, mesa, col·legi o municipi" className={`${classeControl} pl-28`} />
            </div>
          </div>
          <Camp etiqueta="Rol">
            {(p) => (
              <select {...p} value={rol} onChange={(e) => setRol(e.target.value as RolPersona | "")} className={`${p.className} sm:w-[200px]`}>
                <option value="">Tots</option>
                {DIAD_ENUMS.rol.map((r) => (
                  <option key={r} value={r}>
                    {E.rol[r]}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        </div>
        {edita && (
          <div className="flex flex-wrap gap-8">
            <Button variant="secondary" onClick={() => setMassiva(true)} disabled={d.resum.senseInterventor === 0}>
              <Wand2 size={14} aria-hidden="true" /> Assignació massiva
            </Button>
            <Button onClick={() => setNova(true)}>
              <Plus size={14} aria-hidden="true" /> Nova assignació
            </Button>
          </div>
        )}
      </div>

      {items.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          <EstatBuit
            icona={UserCheck}
            titol={d.items.length ? "Cap assignació coincideix" : "Encara no hi ha assignacions"}
            text={d.items.length ? undefined : "Assigna persones a les meses una a una o fes una proposta automàtica per municipi."}
            accio={edita && !d.items.length ? <Button onClick={() => setMassiva(true)}>Proposa assignacions</Button> : undefined}
          />
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
          <table className="hidden md:table w-full text-[13px]">
            <caption className="sr-only">Assignacions</caption>
            <thead>
              <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary bg-background">
                <th scope="col" className="px-14 py-8 font-semibold">Destí</th>
                <th scope="col" className="px-8 py-8 font-semibold">Persona</th>
                <th scope="col" className="px-8 py-8 font-semibold">Rol</th>
                <th scope="col" className="px-8 py-8 font-semibold">Torn</th>
                <th scope="col" className="px-8 py-8 font-semibold">Acreditació</th>
                <th scope="col" className="px-14 py-8"><span className="sr-only">Accions</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} className={`border-t border-border hover:bg-background ${conflictius.has(a.id) ? "bg-amber-50/60" : ""}`}>
                  <td className="px-14 py-8">
                    <p className="font-semibold text-text-primary tabular-nums whitespace-nowrap">{a.mesaCodi ? `Mesa ${a.mesaCodi}` : a.colegiNom ?? nomMunicipi(a.municipiIne)}</p>
                    <p className="text-[12px] text-text-secondary">{[a.colegiNom && a.mesaCodi ? a.colegiNom : null, nomMunicipi(a.municipiIne)].filter(Boolean).join(" · ")}</p>
                  </td>
                  <td className="px-8 py-8">
                    <p className="text-text-primary">{a.personaNom}</p>
                    {a.elegibilitat?.avisos.map((av) => (
                      <p key={av} className="text-[11px] text-amber-800 flex items-start gap-4">
                        <AlertTriangle size={11} className="mt-[2px] shrink-0" aria-hidden="true" /> {av.replace(/T-(\d)/g, "T\u2011$1")}
                      </p>
                    ))}
                  </td>
                  <td className="px-8 py-8">
                    {edita ? (
                      <select aria-label={`Rol de ${a.personaNom}`} value={a.rol} onChange={(e) => patch.mutate({ a, cos: { rol: e.target.value, forcar: potForcar && d.terminiInterventorsTancat ? true : undefined } })} className={`${classeControl} h-[32px] w-[170px] min-w-[160px]`}>
                        {DIAD_ENUMS.rol.map((r) => (
                          <option key={r} value={r}>
                            {E.rol[r]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      E.rol[a.rol]
                    )}
                  </td>
                  <td className="px-8 py-8">
                    {edita ? (
                      <select aria-label={`Torn de ${a.personaNom}`} value={a.torn} onChange={(e) => patch.mutate({ a, cos: { torn: e.target.value } })} className={`${classeControl} h-[32px] w-[170px] min-w-[160px]`}>
                        {DIAD_ENUMS.torn.map((t) => (
                          <option key={t} value={t}>
                            {E.torn[t]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      E.torn[a.torn]
                    )}
                  </td>
                  <td className="px-8 py-8">
                    <StatusPill to={TO_ACREDITACIO[a.estatAcreditacio]} petita>
                      {E.estatAcreditacio[a.estatAcreditacio]}
                    </StatusPill>
                  </td>
                  <td className="px-14 py-8 text-right">
                    {edita && (
                      <BotoIcona etiqueta={`Elimina l'assignació de ${a.personaNom}`} perill onClick={() => setEsborra(a)}>
                        <Trash2 size={14} aria-hidden="true" />
                      </BotoIcona>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="md:hidden divide-y divide-border">
            {items.map((a) => (
              <li key={a.id} className={`px-12 py-10 flex items-start gap-8 ${conflictius.has(a.id) ? "bg-amber-50/60" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold text-text-primary">{a.personaNom}</p>
                  <p className="text-[12px] text-text-secondary tabular-nums">
                    {a.mesaCodi ? `Mesa ${a.mesaCodi}` : a.colegiNom ?? nomMunicipi(a.municipiIne)} · {E.rol[a.rol]} · {E.torn[a.torn]}
                  </p>
                  <div className="mt-4">
                    <StatusPill to={TO_ACREDITACIO[a.estatAcreditacio]} petita>
                      {E.estatAcreditacio[a.estatAcreditacio]}
                    </StatusPill>
                  </div>
                  {a.elegibilitat?.avisos.map((av) => (
                    <p key={av} className="mt-4 text-[11px] text-amber-800">{av}</p>
                  ))}
                </div>
                {edita && (
                  <BotoIcona etiqueta={`Elimina l'assignació de ${a.personaNom}`} perill onClick={() => setEsborra(a)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </BotoIcona>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {nova && <FormAssignacio termini={d.terminiInterventorsTancat} potForcar={potForcar} onTanca={() => setNova(false)} />}
      {massiva && <AssignacioMassiva termini={d.terminiInterventorsTancat} potForcar={potForcar} onTanca={() => setMassiva(false)} />}
      <ConfirmDialeg
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol="Vols eliminar aquesta assignació?"
        text={esborra ? `${esborra.personaNom} deixarà d'estar assignat/da a ${esborra.mesaCodi ? `la mesa ${esborra.mesaCodi}` : esborra.colegiNom ?? "aquest destí"}. ${d.terminiInterventorsTancat ? "Fora de termini, no es podrà tornar a nomenar com a interventor." : ""}` : ""}
        textConfirma="Elimina"
        perill
        ocupat={del.isPending}
        onConfirma={() => esborra && del.mutate(esborra)}
      />
    </div>
  );
}

function FormAssignacio({ termini, potForcar, onTanca }: { termini: boolean; potForcar: boolean; onTanca: () => void }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [persona, setPersona] = useState<PersonaMinima | null>(null);
  const [mesa, setMesa] = useState<Mesa | null>(null);
  const [rol, setRol] = useState<RolPersona>("INTERVENTOR");
  const [torn, setTorn] = useState<Torn>("COMPLET");
  const [forcar, setForcar] = useState(false);
  const [intent, setIntent] = useState(false);
  const esInterventor = rol === "INTERVENTOR" || rol === "INTERVENTOR_SUPLENT";
  const bloquejat = termini && esInterventor && !forcar;
  const m = useMutation({
    mutationFn: () => diadFetch<Assignacio>(DIAD_RUTES.assignacions(eleccioId), { method: "POST", json: { personaId: persona!.id, rol, mesaId: mesa!.id, torn, forcar: forcar || undefined } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success("Assignació creada");
      onTanca();
    },
  });
  const envia = () => {
    setIntent(true);
    if (persona && mesa && !bloquejat) m.mutate();
  };
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol="Nova assignació"
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={envia} loading={m.isPending} disabled={bloquejat}>
            Assigna
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <Camp etiqueta="Persona" obligatori error={intent && !persona ? "Tria una persona" : null}>
          {(p) => <SelectorPersona id={p.id} valor={persona} onChange={(x) => (setPersona(x), x && setRol(x.rolPrincipal === "COORDINADOR" ? "APODERAT" : x.rolPrincipal))} autoFocus />}
        </Camp>
        <Camp etiqueta="Mesa" obligatori error={intent && !mesa ? "Tria una mesa" : null}>
          {(p) => <SelectorMesa id={p.id} valor={mesa} onChange={setMesa} municipiIne={persona?.municipiIne ?? null} />}
        </Camp>
        <div className="grid gap-12 grid-cols-2">
          <Camp etiqueta="Rol">
            {(p) => (
              <select {...p} value={rol} onChange={(e) => setRol(e.target.value as RolPersona)}>
                {DIAD_ENUMS.rol
                  .filter((r) => r !== "COORDINADOR")
                  .map((r) => (
                    <option key={r} value={r}>
                      {E.rol[r]}
                    </option>
                  ))}
              </select>
            )}
          </Camp>
          <Camp etiqueta="Torn">
            {(p) => (
              <select {...p} value={torn} onChange={(e) => setTorn(e.target.value as Torn)}>
                {DIAD_ENUMS.torn.map((t) => (
                  <option key={t} value={t}>
                    {E.torn[t]}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        </div>
        {termini && esInterventor && (
          <Avis to="avis">
            Fora del termini de nomenament d&apos;interventors.
            {potForcar ? (
              <label className="mt-6 flex items-center gap-6 font-semibold">
                <input type="checkbox" className="w-[16px] h-[16px] accent-brand" checked={forcar} onChange={(e) => setForcar(e.target.checked)} /> Forçar igualment (queda auditat)
              </label>
            ) : (
              " Només es poden afegir apoderats."
            )}
          </Avis>
        )}
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
      </div>
    </Dialeg>
  );
}

function AssignacioMassiva({ termini, potForcar, onTanca }: { termini: boolean; potForcar: boolean; onTanca: () => void }) {
  const { eleccioId, nomMunicipi } = useDiaD();
  const qc = useQueryClient();
  const qm = useQuery({ queryKey: ["diad", eleccioId, "massiva-meses"], queryFn: () => diadFetch<Pagina<Mesa>>(ambParams(DIAD_RUTES.meses(eleccioId), { senseCobrir: true, limit: 500 })) });
  const qp = useQuery({ queryKey: ["diad", eleccioId, "massiva-persones"], queryFn: () => diadFetch<Pagina<PersonaMinima>>(ambParams(DIAD_RUTES.persones(eleccioId), { assignat: "no", rol: "INTERVENTOR", limit: 500 })) });
  const proposta = useMemo(
    () => (qm.data && qp.data ? proposaAssignacions(qm.data.items, qp.data.items.map((p) => ({ id: p.id, nom: p.nom, municipiIne: p.municipiIne, mesaPreferidaId: p.mesaPreferidaId }))) : null),
    [qm.data, qp.data]
  );
  const [descartades, setDescartades] = useState<Set<string>>(new Set());
  const [forcar, setForcar] = useState(false);
  const [estat, setEstat] = useState<{ fets: number; total: number; errors: { item: Parella; error: unknown }[]; inici: number; acabat: boolean } | null>(null);
  const cancel = useRef(false);
  const seleccionades = proposta?.parelles.filter((p) => !descartades.has(p.mesa.id)) ?? [];
  const bloquejat = termini && !forcar;

  const executa = async () => {
    cancel.current = false;
    const inici = Date.now();
    setEstat({ fets: 0, total: seleccionades.length, errors: [], inici, acabat: false });
    const r = await enSerie(
      seleccionades,
      async (p) => {
        await diadFetch(DIAD_RUTES.assignacions(eleccioId), { method: "POST", json: { personaId: p.persona.id, rol: "INTERVENTOR", mesaId: p.mesa.id, torn: "COMPLET", forcar: forcar || undefined } });
      },
      (fets, errors) => setEstat({ fets, total: seleccionades.length, errors: [...errors], inici, acabat: false }),
      () => cancel.current
    );
    setEstat({ fets: r.fets, total: seleccionades.length, errors: r.errors, inici, acabat: true });
    qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
  };

  const enCurs = estat && !estat.acabat;
  return (
    <Dialeg
      obert
      onTanca={() => {
        if (enCurs) cancel.current = true;
        else onTanca();
      }}
      tancable={!enCurs}
      amplada="max-w-[760px]"
      titol="Assignació massiva"
      descripcio="Proposta automàtica: cada mesa sense interventor rep una persona sense assignar que vota al mateix municipi. Les prioritàries van primer. Revisa-la abans d'aplicar-la."
      peu={
        estat?.acabat ? (
          <Button onClick={onTanca}>Fet</Button>
        ) : enCurs ? (
          <Button variant="secondary" onClick={() => (cancel.current = true)}>
            Atura
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onTanca}>
              Cancel·la
            </Button>
            <Button onClick={executa} disabled={!seleccionades.length || bloquejat}>
              <Sparkles size={14} aria-hidden="true" /> Aplica {plural(seleccionades.length, "assignació", "assignacions")}
            </Button>
          </>
        )
      }
    >
      {qm.isLoading || qp.isLoading ? (
        <EsqueletLlista files={4} alcada="h-[40px]" etiqueta="Calculant la proposta…" />
      ) : qm.isError || qp.isError ? (
        <EstatError error={qm.error ?? qp.error} onRetry={() => (qm.refetch(), qp.refetch())} compacte />
      ) : estat ? (
        <ProgresLot estat={estat} etiqueta="assignacions" />
      ) : proposta ? (
        <div className="space-y-12">
          <p className="text-[13px] text-text-primary">
            <strong>{fmtNum(proposta.parelles.length)}</strong> parelles proposades · {fmtNum(proposta.mesesSensePersona.length)} meses sense ningú disponible al municipi · {fmtNum(proposta.personesSobrants.length)} persones sobrants
          </p>
          {termini && (
            <Avis to="avis">
              Fora del termini de nomenament d&apos;interventors.
              {potForcar && (
                <label className="mt-6 flex items-center gap-6 font-semibold">
                  <input type="checkbox" className="w-[16px] h-[16px] accent-brand" checked={forcar} onChange={(e) => setForcar(e.target.checked)} /> Forçar igualment (queda auditat)
                </label>
              )}
            </Avis>
          )}
          {proposta.parelles.length === 0 ? (
            <EstatBuit compacte icona={UserCheck} titol="No hi ha cap parella possible" text="Cal donar d'alta interventors sense assignar amb el municipi del cens informat." />
          ) : (
            <ul className="max-h-[360px] overflow-y-auto divide-y divide-border rounded-small border border-border">
              {proposta.parelles.map((p) => (
                <li key={p.mesa.id}>
                  <label className="flex items-center gap-10 px-12 py-8 min-h-[44px] cursor-pointer hover:bg-background">
                    <input
                      type="checkbox"
                      className="w-[16px] h-[16px] accent-brand"
                      checked={!descartades.has(p.mesa.id)}
                      onChange={(e) =>
                        setDescartades((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.delete(p.mesa.id);
                          else n.add(p.mesa.id);
                          return n;
                        })
                      }
                    />
                    <span className="min-w-0 flex-1 text-[13px]">
                      <span className="font-semibold tabular-nums text-text-primary">Mesa {p.mesa.codi}</span>
                      {p.mesa.prioritaria && <StatusPill to="avis" petita senseIcona>Prioritària</StatusPill>}
                      <span className="block text-[12px] text-text-secondary">
                        {p.persona.nom} · {nomMunicipi(p.mesa.municipiIne)}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </Dialeg>
  );
}

/** Progrés llegible d'una acció en bloc: barra, percentatge, fase en paraules i temps. */
export function ProgresLot({ estat, etiqueta }: { estat: { fets: number; total: number; errors: { error: unknown }[]; inici: number; acabat: boolean }; etiqueta: string }) {
  const p = pct(estat.fets, estat.total);
  const segons = Math.round((Date.now() - estat.inici) / 1000);
  const ok = estat.fets - estat.errors.length;
  return (
    <div className="space-y-10" role="status" aria-live="polite">
      <p className="text-[13px] font-semibold text-text-primary">
        {estat.acabat
          ? estat.fets < estat.total
            ? `Aturat: ${fmtNum(ok)} ${etiqueta} fetes de ${fmtNum(estat.total)}`
            : `Fet: ${fmtNum(ok)} ${etiqueta} correctes${estat.errors.length ? `, ${fmtNum(estat.errors.length)} amb error` : ""}`
          : `Aplicant ${fmtNum(estat.fets)} de ${fmtNum(estat.total)} ${etiqueta}…`}
      </p>
      <BarraProgres valor={p} etiqueta={`Progrés: ${etiqueta}`} textValor={`${estat.fets} de ${estat.total}`} to={estat.errors.length ? "avis" : estat.acabat ? "ok" : "curs"} alcada="h-[10px]" />
      <p className="text-[12px] text-text-secondary tabular-nums">
        {fmtPct(p, 0)} · fa {segons} s que ha començat
      </p>
      {estat.errors.length > 0 && (
        <ul className="max-h-[160px] overflow-y-auto space-y-2 rounded-small border border-red-200 bg-red-50 px-10 py-8 text-[12px] text-red-700">
          {estat.errors.slice(0, 50).map((e, i) => (
            <li key={i}>{missatgeError(e.error)}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Acreditacions
// ─────────────────────────────────────────────────────────────────────────────

function VistaAcreditacions({ d }: { d: AssignacionsResposta }) {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const qe = useEleccio();
  const edita = can("diad.persones", "EDIT");
  const potExportar = can("diad.exportar") && can("diad.persones.dni");
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [filtre, setFiltre] = useState<EstatAcreditacio | "TOTES">("TOTES");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [desti, setDesti] = useState<EstatAcreditacio>("PRESENTADA_JE");
  const [confirma, setConfirma] = useState(false);
  const [exporta, setExporta] = useState(false);
  const [exportant, setExportant] = useState(false);
  const [lot, setLot] = useState<{ fets: number; total: number; errors: { item: Assignacio; error: unknown }[]; inici: number; acabat: boolean } | null>(null);
  const credencials = d.items.filter((a) => a.rol !== "COORDINADOR");
  const comptes = Object.fromEntries(DIAD_ENUMS.estatAcreditacio.map((s) => [s, credencials.filter((a) => a.estatAcreditacio === s).length])) as Record<EstatAcreditacio, number>;
  const items = filtre === "TOTES" ? credencials : credencials.filter((a) => a.estatAcreditacio === filtre);
  const totsSel = items.length > 0 && items.every((a) => sel.has(a.id));
  const patch = useMutation({
    mutationFn: (v: { a: Assignacio; cos: Record<string, unknown> }) => diadFetch<Assignacio>(DIAD_RUTES.assignacio(eleccioId, v.a.id), { method: "PATCH", json: v.cos }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["diad", eleccioId, "assignacions"] }),
    onError: (err) => error(missatgeError(err)),
  });

  const aplicaLot = async () => {
    setConfirma(false);
    const triades = credencials.filter((a) => sel.has(a.id));
    const inici = Date.now();
    setLot({ fets: 0, total: triades.length, errors: [], inici, acabat: false });
    const r = await enSerie(
      triades,
      async (a) => {
        await diadFetch(DIAD_RUTES.assignacio(eleccioId, a.id), { method: "PATCH", json: { estatAcreditacio: desti } });
      },
      (fets, errors) => setLot({ fets, total: triades.length, errors: [...errors], inici, acabat: false })
    );
    setLot({ fets: r.fets, total: triades.length, errors: r.errors, inici, acabat: true });
    setSel(new Set());
    qc.invalidateQueries({ queryKey: ["diad", eleccioId, "assignacions"] });
  };

  const descarrega = async () => {
    setExportant(true);
    try {
      await descarregaFitxer(DIAD_RUTES.exportar(eleccioId, "credencials-jez"), "credencials-jez.xlsx");
      success("Credencials descarregades");
      setExporta(false);
    } catch (err) {
      error(missatgeError(err));
    } finally {
      setExportant(false);
    }
  };

  const pipeline: EstatAcreditacio[] = ["PENDENT_DADES", "PREPARADA", "PRESENTADA_JE", "ACREDITADA", "REBUTJADA", "ANULLADA"];
  const termini = qe.data?.calendari.find((f) => /interventor/i.test(f.titol) && f.critica);

  return (
    <div className="space-y-16">
      {termini && (
        <Avis to="neutre" icona={AlertTriangle}>
          {termini.titol}: <strong>{termini.data}</strong>. {termini.accio}
        </Avis>
      )}
      <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-8" aria-label="Estat de les credencials">
        {pipeline.map((s) => (
          <li key={s}>
            <button
              type="button"
              aria-pressed={filtre === s}
              onClick={() => setFiltre(filtre === s ? "TOTES" : s)}
              className={`w-full text-left rounded-card border p-10 transition-colors ${filtre === s ? "border-brand bg-brand-light" : "border-border bg-surface hover:border-text-tertiary"} shadow-card`}
            >
              <span className="block text-[11px] font-semibold text-text-secondary">{E.estatAcreditacio[s]}</span>
              <span className="block mt-2 text-[22px] font-bold tabular-nums text-text-primary">{fmtNum(comptes[s])}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="flex flex-col gap-10 md:flex-row md:items-center md:justify-between">
        <p className="text-[13px] text-text-secondary" aria-live="polite">
          {sel.size > 0 ? `${plural(sel.size, "credencial seleccionada", "credencials seleccionades")}` : `${plural(items.length, "credencial", "credencials")}${filtre !== "TOTES" ? ` · ${E.estatAcreditacio[filtre].toLowerCase()}` : ""}`}
        </p>
        <div className="flex flex-wrap items-center gap-8">
          {edita && sel.size > 0 && (
            <>
              <label htmlFor="desti-acr" className="sr-only">
                Nou estat
              </label>
              <select id="desti-acr" value={desti} onChange={(e) => setDesti(e.target.value as EstatAcreditacio)} className={`${classeControl} w-auto h-[32px]`}>
                {DIAD_ENUMS.estatAcreditacio.map((s) => (
                  <option key={s} value={s}>
                    {E.estatAcreditacio[s]}
                  </option>
                ))}
              </select>
              <Button size="sm" onClick={() => setConfirma(true)}>
                Canvia l&apos;estat
              </Button>
            </>
          )}
          {potExportar && (
            <Button variant="secondary" onClick={() => setExporta(true)}>
              <Download size={14} aria-hidden="true" /> Credencials per a la Junta (XLSX)
            </Button>
          )}
        </div>
      </div>

      {lot && (
        <Panell titol="Canvi d'estat en bloc">
          <ProgresLot estat={lot} etiqueta="credencials" />
          {lot.acabat && (
            <div className="mt-10">
              <Button size="sm" variant="secondary" onClick={() => setLot(null)}>
                Tanca
              </Button>
            </div>
          )}
        </Panell>
      )}

      {items.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          <EstatBuit icona={BadgeCheck} titol="Cap credencial en aquest estat" />
        </div>
      ) : (
        <div className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
          {edita && (
            <label className="flex items-center gap-8 px-14 py-8 border-b border-border bg-background text-[12px] font-semibold text-text-secondary min-h-[40px]">
              <input type="checkbox" className="w-[16px] h-[16px] accent-brand" checked={totsSel} onChange={(e) => setSel(e.target.checked ? new Set(items.map((a) => a.id)) : new Set())} />
              Selecciona-les totes ({fmtNum(items.length)})
            </label>
          )}
          <ul className="divide-y divide-border">
            {items.map((a) => (
              <li key={a.id} className="flex flex-col gap-8 px-14 py-10 sm:flex-row sm:items-center">
                <label className="flex items-start gap-10 min-w-0 flex-1">
                  {edita && (
                    <input
                      type="checkbox"
                      className="w-[16px] h-[16px] mt-2 accent-brand"
                      checked={sel.has(a.id)}
                      onChange={(e) =>
                        setSel((s) => {
                          const n = new Set(s);
                          if (e.target.checked) n.add(a.id);
                          else n.delete(a.id);
                          return n;
                        })
                      }
                      aria-label={`Selecciona ${a.personaNom}`}
                    />
                  )}
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-text-primary">{a.personaNom}</span>
                    <span className="block text-[12px] text-text-secondary tabular-nums">
                      {E.rol[a.rol]} · {a.mesaCodi ? `Mesa ${a.mesaCodi}` : a.colegiNom ?? nomMunicipi(a.municipiIne)}
                      {a.acreditacioRef ? ` · Ref. ${a.acreditacioRef}` : ""}
                    </span>
                  </span>
                </label>
                {edita ? (
                  <select
                    aria-label={`Estat de la credencial de ${a.personaNom}`}
                    value={a.estatAcreditacio}
                    onChange={(e) => patch.mutate({ a, cos: { estatAcreditacio: e.target.value } })}
                    className={`${classeControl} sm:w-[220px] h-[32px]`}
                  >
                    {DIAD_ENUMS.estatAcreditacio.map((s) => (
                      <option key={s} value={s}>
                        {E.estatAcreditacio[s]}
                      </option>
                    ))}
                  </select>
                ) : (
                  <StatusPill to={TO_ACREDITACIO[a.estatAcreditacio]}>{E.estatAcreditacio[a.estatAcreditacio]}</StatusPill>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <ConfirmDialeg
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol={`Aplicar a ${plural(sel.size, "credencial", "credencials")}?`}
        text={`L'estat passarà a «${E.estatAcreditacio[desti]}».`}
        textConfirma="Aplica"
        onConfirma={aplicaLot}
      />
      <ConfirmDialeg
        obert={exporta}
        onTanca={() => setExporta(false)}
        titol="Descarregar les credencials per a la Junta Electoral de Zona?"
        text="El fitxer conté el DNI i les dades de nomenament de cada interventor i apoderat (format de la Instrucció JEC 2/2007). La descàrrega queda registrada. Desa'l només en un lloc segur i esborra'l quan l'hagis presentat."
        textConfirma="Descarrega"
        ocupat={exportant}
        onConfirma={descarrega}
      />
    </div>
  );
}
