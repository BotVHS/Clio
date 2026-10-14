"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowDown, ChevronDown, ChevronRight, Clock, FlaskConical, Network, Phone, Plus, Star, Trash2, UserCog } from "lucide-react";
import {
  DIAD_ENUMS,
  DIAD_RUTES,
  type Colegi,
  type Coordinacio as TCoordinacio,
  type CoordinacionsResposta,
  type Mesa,
  type NivellAmbit,
  type PersonaMinima,
  type Prioritat,
  type SimulacreResposta,
  type GraoCadena,
} from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E } from "../etiquetes";
import { fmtDataHora, fmtNum, fmtPct, pct, plural } from "../format";
import { SelectorMesa, SelectorMunicipi, SelectorPersona } from "../selectors";
import { Avis, BarraProgres, BotoIcona, Camp, CapcaleraPagina, ConfirmDialeg, Dialeg, EsqueletLlista, EstatBuit, EstatError, InputDataHora, Interruptor, Panell, SensePermis, StatusPill } from "../ui";
import { construeixArbre, forats, type NodeArbre } from "./arbre";

const NIVELL_CAP: Record<NivellAmbit, string> = { NACIONAL: "Cap nacional", VEGUERIA: "Cap de vegueria", COMARCA: "Cap de comarca", MUNICIPI: "Cap de municipi", COLEGI: "Cap de col·legi" };

export function Coordinacio() {
  const { eleccioId, can, territori, nomVegueria, nomComarca, nomMunicipi, municipi } = useDiaD();
  const edita = can("diad.coordinacio", "EDIT");
  const k = claus(eleccioId);
  const q = useQuery({ queryKey: k.coordinacions({}), queryFn: () => diadFetch<CoordinacionsResposta>(DIAD_RUTES.coordinacions(eleccioId)), enabled: can("diad.coordinacio") });
  const qc = useQuery({ queryKey: k.colegis({}), queryFn: () => diadFetch<{ items: Colegi[] }>(DIAD_RUTES.colegis(eleccioId)), enabled: can("diad.coordinacio") });
  const [nou, setNou] = useState<{ nivell: NivellAmbit; ref: string | null } | null>(null);

  const arbre = useMemo(() => {
    if (!q.data) return null;
    const colegis = new Map((qc.data?.items ?? []).map((c) => [c.id, c]));
    return construeixArbre(q.data.items, {
      municipi: (ine) => {
        const m = municipi(ine);
        return m ? { comarcaCodi: m.comarcaCodi, vegueriaCodi: m.vegueriaCodi } : null;
      },
      vegueriaDeComarca: (c) => territori.comarques.find((x) => x.codi === c)?.vegueries[0] ?? null,
      municipiDeColegi: (id) => colegis.get(id)?.municipiIne ?? null,
      nomVegueria: (c) => nomVegueria(c),
      nomComarca: (c) => nomComarca(c),
      nomMunicipi: (i) => nomMunicipi(i),
      nomColegi: (id) => colegis.get(id)?.nom ?? q.data!.items.find((x) => x.colegiId === id)?.etiqueta ?? "Col·legi",
    });
  }, [q.data, qc.data, municipi, territori, nomVegueria, nomComarca, nomMunicipi]);

  if (!can("diad.coordinacio")) return <SensePermis text="Cal el permís «Coordinadors» per veure l'arbre de coordinació." />;
  const cob = q.data?.cobertura;
  const f = arbre ? forats(arbre) : null;

  return (
    <div className="space-y-16">
      <CapcaleraPagina
        titol="Coordinadors i àmbits"
        icona={Network}
        descripcio="Cada àmbit té un titular i, si cal, coordinadors de guàrdia. Les incidències i sol·licituds entren al coordinador més proper a la mesa i, si ningú respon a temps, pugen al nivell superior."
        accions={
          edita ? (
            <Button onClick={() => setNou({ nivell: "MUNICIPI", ref: null })}>
              <Plus size={14} aria-hidden="true" /> Afegeix coordinador
            </Button>
          ) : undefined
        }
      />
      {q.isLoading ? (
        <EsqueletLlista files={5} etiqueta="Carregant coordinadors…" />
      ) : q.isError || !q.data || !arbre ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          {cob && (
            <div className="grid gap-12 md:grid-cols-3">
              <div className="bg-surface border border-border rounded-card shadow-card p-14 md:col-span-2">
                <p className="text-[13px] text-text-primary">
                  <strong className="tabular-nums">{fmtNum(cob.municipisAmbCoordinador)}</strong> de <strong className="tabular-nums">{fmtNum(cob.municipisAmbMeses)}</strong> municipis amb meses tenen coordinador
                  {cob.colegisSenseCoordinador > 0 && <span className="text-amber-800"> · {fmtNum(cob.colegisSenseCoordinador)} col·legis sense cap de col·legi</span>}
                </p>
                <BarraProgres
                  className="mt-8"
                  valor={pct(cob.municipisAmbCoordinador, cob.municipisAmbMeses)}
                  etiqueta="Municipis amb coordinador"
                  textValor={`${cob.municipisAmbCoordinador} de ${cob.municipisAmbMeses}`}
                  to={cob.municipisAmbCoordinador >= cob.municipisAmbMeses ? "ok" : "avis"}
                />
                <p className="mt-6 text-[12px] text-text-secondary">{fmtPct(pct(cob.municipisAmbCoordinador, cob.municipisAmbMeses), 0)} d&apos;àmbits municipals coberts</p>
              </div>
              {f && (
                <div className="bg-surface border border-border rounded-card shadow-card p-14 text-[13px] space-y-4">
                  <p className={f.senseCoordinador ? "text-amber-800" : "text-emerald-800"}>{f.senseCoordinador === 0 ? "Tots els àmbits de l'arbre tenen coordinador actiu" : `${plural(f.senseCoordinador, "àmbit", "àmbits")} de l'arbre sense coordinador actiu`}</p>
                  <p className={f.senseTitular ? "text-amber-800" : "text-emerald-800"}>{f.senseTitular === 0 ? "Cap àmbit amb guàrdies sense titular" : `${plural(f.senseTitular, "àmbit", "àmbits")} amb guàrdies però sense titular`}</p>
                </div>
              )}
            </div>
          )}
          <div className="grid gap-16 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
            <Panell titol="Arbre de coordinació" icona={Network} padding="p-8">
              {q.data.items.length === 0 ? (
                <EstatBuit
                  icona={UserCog}
                  titol="Encara no hi ha coordinadors"
                  text="Comença pel cap nacional i baixa per l'arbre: vegueries, comarques, municipis i col·legis."
                  accio={edita ? <Button onClick={() => setNou({ nivell: "NACIONAL", ref: null })}>Afegeix el cap nacional</Button> : undefined}
                />
              ) : (
                <Arbre arrel={arbre} edita={edita} onAfegeix={(n) => setNou({ nivell: n.nivell, ref: n.ref })} />
              )}
            </Panell>
            <div className="space-y-16">
              <CadenaEscalada />
              {edita && <Simulacre />}
            </div>
          </div>
        </>
      )}
      {nou && <FormCoordinador inicial={nou} colegis={qc.data?.items ?? []} onTanca={() => setNou(null)} />}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Arbre (WAI-ARIA tree)
// ─────────────────────────────────────────────────────────────────────────────

function Arbre({ arrel, edita, onAfegeix }: { arrel: NodeArbre; edita: boolean; onAfegeix: (n: NodeArbre) => void }) {
  const [oberts, setOberts] = useState<Set<string>>(() => {
    // Obert per defecte fins a nivell de comarca: es veuen els municipis i els forats
    const s = new Set<string>();
    const visita = (n: NodeArbre) => {
      if (n.nivell === "NACIONAL" || n.nivell === "VEGUERIA" || n.nivell === "COMARCA") s.add(n.clau);
      n.fills.forEach(visita);
    };
    visita(arrel);
    return s;
  });
  const ref = useRef<HTMLUListElement>(null);
  const commuta = (k: string, v?: boolean) =>
    setOberts((s) => {
      const n = new Set(s);
      const obrir = v ?? !n.has(k);
      if (obrir) n.add(k);
      else n.delete(k);
      return n;
    });
  const onKey = (e: React.KeyboardEvent) => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="treeitem"] > [data-fila]') ?? []);
    const i = items.findIndex((x) => x === document.activeElement);
    if (i < 0) return;
    const clau = items[i].dataset.fila!;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[Math.min(i + 1, items.length - 1)]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[Math.max(i - 1, 0)]?.focus();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      commuta(clau, true);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      commuta(clau, false);
    }
  };
  return (
    <ul ref={ref} role="tree" aria-label="Arbre de coordinació" onKeyDown={onKey} className="space-y-2">
      <NodeVista n={arrel} nivell={1} oberts={oberts} commuta={commuta} edita={edita} onAfegeix={onAfegeix} primer />
    </ul>
  );
}

function NodeVista({ n, nivell, oberts, commuta, edita, onAfegeix, primer }: { n: NodeArbre; nivell: number; oberts: Set<string>; commuta: (k: string, v?: boolean) => void; edita: boolean; onAfegeix: (n: NodeArbre) => void; primer?: boolean }) {
  const obert = oberts.has(n.clau);
  const actius = n.coordinadors.filter((c) => c.actiu);
  const buit = actius.length === 0;
  const teFills = n.fills.length > 0;
  return (
    <li role="treeitem" aria-expanded={teFills ? obert : undefined} aria-level={nivell} aria-selected={false}>
      <div
        data-fila={n.clau}
        tabIndex={primer ? 0 : -1}
        onClick={() => teFills && commuta(n.clau)}
        className={`flex items-start gap-6 rounded-small px-8 py-8 hover:bg-background cursor-default ${buit ? "bg-amber-50/70" : ""}`}
        style={{ paddingLeft: `${8 + (nivell - 1) * 16}px` }}
      >
        <span className="w-[16px] h-[20px] flex items-center justify-center shrink-0 text-text-secondary" aria-hidden="true">
          {teFills ? obert ? <ChevronDown size={14} /> : <ChevronRight size={14} /> : null}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-6 text-[13px]">
            <span className="font-semibold text-text-primary">{n.etiqueta}</span>
            <span className="text-[11px] text-text-secondary">{E.nivell[n.nivell]}</span>
            {buit && (
              <StatusPill to="avis" petita>
                Àmbit sense coordinador
              </StatusPill>
            )}
          </p>
          {n.coordinadors.length > 0 && (
            <ul className="mt-4 space-y-4" onClick={(e) => e.stopPropagation()}>
              {n.coordinadors.map((c) => (
                <FilaCoordinador key={c.id} c={c} edita={edita} companys={n.coordinadors.filter((x) => x.id !== c.id && x.actiu)} />
              ))}
            </ul>
          )}
        </div>
        {edita && (
          <BotoIcona
            etiqueta={`Afegeix coordinador a ${n.etiqueta}`}
            onClick={() => {
              onAfegeix(n);
            }}
          >
            <Plus size={14} aria-hidden="true" />
          </BotoIcona>
        )}
      </div>
      {teFills && obert && (
        <ul role="group" className="space-y-2">
          {n.fills.map((f) => (
            <NodeVista key={f.clau} n={f} nivell={nivell + 1} oberts={oberts} commuta={commuta} edita={edita} onAfegeix={onAfegeix} />
          ))}
        </ul>
      )}
    </li>
  );
}

function FilaCoordinador({ c, edita, companys }: { c: TCoordinacio; edita: boolean; companys: TCoordinacio[] }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [esborra, setEsborra] = useState(false);
  const [reassigna, setReassigna] = useState("");
  const patch = useMutation({
    mutationFn: (cos: Record<string, unknown>) => diadFetch(DIAD_RUTES.coordinacio(eleccioId, c.id), { method: "PATCH", json: cos }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["diad", eleccioId, "coordinacions"] }),
    onError: (err) => error(missatgeError(err)),
  });
  const del = useMutation({
    mutationFn: () => diadFetch<{ reassignats: number }>(`${DIAD_RUTES.coordinacio(eleccioId, c.id)}${reassigna ? `?reassignaA=${encodeURIComponent(reassigna)}` : ""}`, { method: "DELETE" }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success(r.reassignats ? `Coordinador retirat · ${r.reassignats} elements reassignats` : "Coordinador retirat");
      setEsborra(false);
    },
    onError: (err) => error(missatgeError(err)),
  });
  const guardia = c.tornInici || c.tornFi;
  return (
    <li className={`flex flex-wrap items-center gap-x-8 gap-y-4 text-[12px] ${c.actiu ? "" : "opacity-60"}`}>
      {c.principal ? <Star size={12} className="text-amber-600 fill-amber-400" aria-label="Titular" /> : <Clock size={12} className="text-text-tertiary" aria-label="De guàrdia" />}
      <span className="font-medium text-text-primary">{c.personaNom}</span>
      <span className="text-text-secondary">{c.principal ? "Titular" : "Guàrdia"}</span>
      {guardia && (
        <span className="text-text-secondary tabular-nums">
          {c.tornInici ? fmtDataHora(c.tornInici) : "…"}–{c.tornFi ? fmtDataHora(c.tornFi) : "…"}
        </span>
      )}
      {c.telefonMascara && (
        <span className="inline-flex items-center gap-2 font-mono text-text-secondary">
          <Phone size={11} aria-hidden="true" />
          {c.telefonMascara}
        </span>
      )}
      {c.carrega > 0 && (
        <StatusPill to={c.carrega > 5 ? "avis" : "curs"} petita senseIcona>
          {c.carrega} oberts
        </StatusPill>
      )}
      {!c.actiu && (
        <StatusPill to="neutre" petita>
          Inactiu
        </StatusPill>
      )}
      {edita && (
        <span className="flex basis-full sm:basis-auto items-center justify-end gap-4 ml-auto">
          {!c.principal && c.actiu && (
            <Button size="sm" variant="ghost" className="whitespace-nowrap" onClick={() => patch.mutate({ principal: true })} disabled={patch.isPending}>
              Fes titular
            </Button>
          )}
          <Button size="sm" variant="ghost" className="whitespace-nowrap" onClick={() => patch.mutate({ actiu: !c.actiu })} disabled={patch.isPending}>
            {c.actiu ? "Desactiva" : "Activa"}
          </Button>
          <BotoIcona etiqueta={`Retira ${c.personaNom} d'aquest àmbit`} perill onClick={() => setEsborra(true)} mida="w-[32px] h-[32px]">
            <Trash2 size={13} aria-hidden="true" />
          </BotoIcona>
        </span>
      )}
      <ConfirmDialeg
        obert={esborra}
        onTanca={() => setEsborra(false)}
        titol={`Retirar ${c.personaNom} de ${c.etiqueta}?`}
        text={
          c.carrega > 0
            ? `Té ${c.carrega} incidències o sol·licituds obertes. Pots reassignar-les a un altre coordinador de l'àmbit; si no, tornaran a la safata sense assignar.`
            : "Deixarà de rebre les incidències i sol·licituds d'aquest àmbit."
        }
        textConfirma={reassigna ? "Reassigna i retira" : "Retira"}
        perill
        ocupat={del.isPending}
        onConfirma={() => del.mutate()}
      >
        {c.carrega > 0 && companys.length > 0 && (
          <Camp etiqueta="Reassigna els elements oberts a">
            {(p) => (
              <select {...p} value={reassigna} onChange={(e) => setReassigna(e.target.value)}>
                <option value="">Ningú (tornen a la safata)</option>
                {companys.map((x) => (
                  <option key={x.personaId} value={x.personaId}>
                    {x.personaNom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        )}
      </ConfirmDialeg>
    </li>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Alta
// ─────────────────────────────────────────────────────────────────────────────

function FormCoordinador({ inicial, colegis, onTanca }: { inicial: { nivell: NivellAmbit; ref: string | null }; colegis: Colegi[]; onTanca: () => void }) {
  const { eleccioId, territori } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [persona, setPersona] = useState<PersonaMinima | null>(null);
  const [nivell, setNivell] = useState<NivellAmbit>(inicial.nivell);
  const [ref, setRef] = useState<string | null>(inicial.ref);
  const [principal, setPrincipal] = useState(true);
  const [inici, setInici] = useState("");
  const [fi, setFi] = useState("");
  const [intent, setIntent] = useState(false);
  const errors = {
    persona: !persona ? "Tria una persona" : null,
    ref: nivell !== "NACIONAL" && !ref ? "Tria l'àmbit" : null,
    torn: inici && fi && fi <= inici ? "La fi ha de ser posterior a l'inici" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const m = useMutation({
    mutationFn: () =>
      diadFetch(DIAD_RUTES.coordinacions(eleccioId), {
        method: "POST",
        json: {
          personaId: persona!.id,
          nivell,
          vegueriaCodi: nivell === "VEGUERIA" ? ref : null,
          comarcaCodi: nivell === "COMARCA" ? ref : null,
          municipiIne: nivell === "MUNICIPI" ? ref : null,
          colegiId: nivell === "COLEGI" ? ref : null,
          principal,
          tornInici: inici ? new Date(inici).toISOString() : null,
          tornFi: fi ? new Date(fi).toISOString() : null,
        },
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success("Coordinador afegit");
      onTanca();
    },
  });
  const envia = () => {
    setIntent(true);
    if (valid) m.mutate();
  };
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol="Afegeix coordinador"
      descripcio="Un àmbit només pot tenir un titular. Els altres coordinadors fan guàrdies (opcionalment en una franja horària)."
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={envia} loading={m.isPending}>
            Afegeix
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <Camp etiqueta="Persona" obligatori error={intent ? errors.persona : null}>
          {(p) => <SelectorPersona id={p.id} valor={persona} onChange={setPersona} autoFocus />}
        </Camp>
        <Camp etiqueta="Nivell">
          {(p) => (
            <select
              {...p}
              value={nivell}
              onChange={(e) => {
                setNivell(e.target.value as NivellAmbit);
                setRef(null);
              }}
            >
              {DIAD_ENUMS.nivell.map((n) => (
                <option key={n} value={n}>
                  {NIVELL_CAP[n]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        {nivell === "VEGUERIA" && (
          <Camp etiqueta="Vegueria" obligatori error={intent ? errors.ref : null}>
            {(p) => (
              <select {...p} value={ref ?? ""} onChange={(e) => setRef(e.target.value || null)}>
                <option value="">Tria…</option>
                {territori.vegueries.map((v) => (
                  <option key={v.codi} value={v.codi}>
                    {v.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        )}
        {nivell === "COMARCA" && (
          <Camp etiqueta="Comarca" obligatori error={intent ? errors.ref : null}>
            {(p) => (
              <select {...p} value={ref ?? ""} onChange={(e) => setRef(e.target.value || null)}>
                <option value="">Tria…</option>
                {[...territori.comarques].sort((a, b) => a.nom.localeCompare(b.nom, "ca")).map((c) => (
                  <option key={c.codi} value={c.codi}>
                    {c.nom}
                  </option>
                ))}
              </select>
            )}
          </Camp>
        )}
        {nivell === "MUNICIPI" && (
          <Camp etiqueta="Municipi" obligatori error={intent ? errors.ref : null}>
            {(p) => <SelectorMunicipi id={p.id} valor={ref} onChange={setRef} describedBy={p["aria-describedby"]} />}
          </Camp>
        )}
        {nivell === "COLEGI" && (
          <Camp etiqueta="Col·legi" obligatori error={intent ? errors.ref : null} ajuda={colegis.length === 0 ? "Encara no hi ha col·legis: importa'ls primer." : undefined}>
            {(p) => (
              <select {...p} value={ref ?? ""} onChange={(e) => setRef(e.target.value || null)}>
                <option value="">Tria…</option>
                {colegis.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom} ({c.municipiNom ?? c.municipiIne})
                  </option>
                ))}
              </select>
            )}
          </Camp>
        )}
        <div className="rounded-small border border-border p-12">
          <Interruptor actiu={principal} onChange={setPrincipal} etiqueta="Titular de l'àmbit" descripcio="Desactivat: coordinador de guàrdia (suport)." />
        </div>
        <div className="grid gap-12 sm:grid-cols-2">
          <Camp etiqueta="Guàrdia des de" ajuda="Opcional">
            {(p) => <InputDataHora {...p} etiquetaHora="Hora d'inici de la guàrdia" value={inici} onChange={setInici} />}
          </Camp>
          <Camp etiqueta="Fins a" error={errors.torn}>
            {(p) => <InputDataHora {...p} etiquetaHora="Hora de fi de la guàrdia" value={fi} onChange={setFi} />}
          </Camp>
        </div>
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
      </div>
    </Dialeg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Cadena d'escalada i simulacre
// ─────────────────────────────────────────────────────────────────────────────

function VistaCadena({ cadena }: { cadena: GraoCadena[] }) {
  return (
    <ol className="space-y-4" aria-label="Cadena d'escalada">
      {cadena.map((g, i) => {
        const buit = g.coordinadors.length === 0;
        return (
          <li key={`${g.ambit.nivell}-${i}`}>
            <div className={`rounded-small border px-10 py-8 ${buit ? "border-amber-200 bg-amber-50" : "border-border bg-surface"}`}>
              <p className="text-[12px] text-text-secondary">{E.nivell[g.ambit.nivell]}</p>
              <p className="text-[13px] font-semibold text-text-primary">{g.ambit.etiqueta}</p>
              <p className={`text-[12px] ${buit ? "text-amber-800 font-medium" : "text-text-primary"}`}>
                {buit ? (
                  <span className="inline-flex items-center gap-4">
                    <AlertTriangle size={12} aria-hidden="true" /> Graó buit: se salta
                  </span>
                ) : (
                  g.coordinadors.map((c) => c.nom).join(", ")
                )}
              </p>
            </div>
            {i < cadena.length - 1 && (
              <div className="flex justify-center py-2 text-text-tertiary" aria-hidden="true">
                <ArrowDown size={14} />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function CadenaEscalada() {
  const { eleccioId } = useDiaD();
  const [mesa, setMesa] = useState<Mesa | null>(null);
  const q = useQuery({
    queryKey: claus(eleccioId).coordinacions({ mesaId: mesa?.id }),
    queryFn: () => diadFetch<CoordinacionsResposta>(`${DIAD_RUTES.coordinacions(eleccioId)}?mesaId=${encodeURIComponent(mesa!.id)}`),
    enabled: !!mesa,
  });
  return (
    <Panell titol="Cadena d'escalada d'una mesa" icona={ArrowDown}>
      <Camp etiqueta="Mesa">{(p) => <SelectorMesa id={p.id} valor={mesa} onChange={setMesa} />}</Camp>
      <div className="mt-12">
        {!mesa ? (
          <p className="text-[12px] text-text-secondary">Tria una mesa per veure qui rebrà una sol·licitud i a qui pujarà si ningú respon.</p>
        ) : q.isLoading ? (
          <EsqueletLlista files={3} alcada="h-[52px]" />
        ) : q.isError ? (
          <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
        ) : q.data?.cadena ? (
          <VistaCadena cadena={q.data.cadena} />
        ) : null}
      </div>
    </Panell>
  );
}

function Simulacre() {
  const { eleccioId } = useDiaD();
  const [mesa, setMesa] = useState<Mesa | null>(null);
  const [prioritat, setPrioritat] = useState<Prioritat>("URGENT");
  const [confirma, setConfirma] = useState(false);
  const m = useMutation({ mutationFn: () => diadFetch<SimulacreResposta>(DIAD_RUTES.simulacre(eleccioId), { method: "POST", json: { mesaId: mesa!.id, prioritat } }) });
  return (
    <div id="simulacre" className="scroll-mt-[72px]">
      <Panell titol="Simulacre d'escalada" icona={FlaskConical} sub="Crea una sol·licitud de PROVA per comprovar que la cadena funciona abans del dia.">
        <div className="space-y-12">
          <Camp etiqueta="Mesa">{(p) => <SelectorMesa id={p.id} valor={mesa} onChange={setMesa} />}</Camp>
          <Camp etiqueta="Prioritat">
            {(p) => (
              <select {...p} value={prioritat} onChange={(e) => setPrioritat(e.target.value as Prioritat)}>
                {DIAD_ENUMS.prioritat.map((x) => (
                  <option key={x} value={x}>
                    {E.prioritat[x]}
                  </option>
                ))}
              </select>
            )}
          </Camp>
          <Button onClick={() => setConfirma(true)} disabled={!mesa} loading={m.isPending}>
            <FlaskConical size={14} aria-hidden="true" /> Fes un simulacre
          </Button>
          {m.isError && <Avis to="error" role="alert">{missatgeError(m.error)}</Avis>}
          {m.data && (
            <div role="status" aria-live="polite" className="space-y-8">
              <Avis to="ok">
                Sol·licitud de prova creada al nivell <strong>{E.nivell[m.data.nivellInicial].toLowerCase()}</strong>. Comprova que la reben i que puja si no la responen.{" "}
                <Link href={`/dia-d/${eleccioId}/incidencies?el=SOLLICITUD:${m.data.sollicitudId}`} className="font-semibold underline">
                  Obre-la a la safata
                </Link>
              </Avis>
              <VistaCadena cadena={m.data.cadena} />
            </div>
          )}
        </div>
      </Panell>
      <ConfirmDialeg
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol="Fer un simulacre d'escalada?"
        text={`Es crearà una sol·licitud marcada [SIMULACRE] a la mesa ${mesa?.codi ?? ""}. Els coordinadors rebran avisos reals. Resol-la quan hagis comprovat la cadena.`}
        textConfirma="Fes el simulacre"
        onConfirma={() => {
          setConfirma(false);
          m.mutate();
        }}
      />
    </div>
  );
}
