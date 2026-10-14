"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, BellRing, CheckCheck, FileCheck2, Megaphone, MessageSquareText, RotateCcw, Shuffle, Sigma } from "lucide-react";
import {
  DIAD_ENUMS,
  DIAD_RUTES,
  type ActesResposta,
  type AlertaWarRoom,
  type FeedElement,
  type Mesa,
  type MissatgeCurtResposta,
  type MissatgeDifusio,
  type MissatgesResposta,
  type MostraResposta,
  type NivellAmbit,
  type ResultatsResposta,
  type RolPersona,
  type TipusMissatge,
} from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, TO_ACTA, TO_GRAVETAT, toDiferenciaPp } from "../etiquetes";
import { fmtNum, fmtPct, fmtPp, pct, plural, tempsRelatiu } from "../format";
import { SelectorMesa, SelectorMunicipi } from "../selectors";
import { Avis, BarraProgres, BarraSegmentada, Camp, ConfirmDialeg, EsqueletLlista, EstatBuit, EstatError, Interruptor, Panell, StatusPill } from "../ui";

// ─────────────────────────────────────────────────────────────────────────────
// Alertes
// ─────────────────────────────────────────────────────────────────────────────

const ORDRE_GRAV = { CRITICA: 0, ALTA: 1, MITJANA: 2, BAIXA: 3 } as const;

/** Les alertes d'escalat porten l'element a la clau («TIPUS:KIND:id»). */
function elementDeAlerta(clau: string): { kind: "INCIDENCIA" | "SOLLICITUD"; id: string } | null {
  const m = /:(INCIDENCIA|SOLLICITUD):([^:]+)$/.exec(clau);
  return m ? { kind: m[1] as "INCIDENCIA" | "SOLLICITUD", id: m[2] } : null;
}

export function PanellAlertes({ alertes, edita, pantallaGran, feed = [] }: { alertes: AlertaWarRoom[]; edita: boolean; pantallaGran?: boolean; feed?: FeedElement[] }) {
  const { eleccioId, nomMunicipi } = useDiaD();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [revisades, setRevisades] = useState(false);
  const [ack, setAck] = useState<AlertaWarRoom | null>(null);
  const m = useMutation({
    mutationFn: (v: { a: AlertaWarRoom; obre?: boolean; nota?: string }) =>
      diadFetch(DIAD_RUTES.alertaAck(eleccioId, v.a.clau), v.obre ? { method: "DELETE" } : { method: "POST", json: { nota: v.nota || null } }),
    onSuccess: (_r, v) => {
      qc.invalidateQueries({ queryKey: claus(eleccioId).warroom });
      success(v.obre ? "Alerta reoberta" : "Alerta marcada com a revisada");
      setAck(null);
    },
    onError: (err) => error(missatgeError(err)),
  });
  const pendents = alertes.filter((a) => !a.ack).sort((a, b) => ORDRE_GRAV[a.gravetat] - ORDRE_GRAV[b.gravetat]);
  const fetes = alertes.filter((a) => a.ack);
  const llista = revisades ? fetes : pendents;
  return (
    <Panell
      id="alertes"
      titol={`Alertes${pendents.length ? ` (${pendents.length})` : ""}`}
      icona={BellRing}
      accions={
        fetes.length > 0 ? (
          <button type="button" onClick={() => setRevisades(!revisades)} className="text-[12px] font-medium text-brand hover:underline">
            {revisades ? "Pendents" : `Revisades (${fetes.length})`}
          </button>
        ) : undefined
      }
      padding="p-0"
    >
      {llista.length === 0 ? (
        <EstatBuit compacte icona={CheckCheck} titol={revisades ? "Cap alerta revisada" : "Cap alerta activa. Tot sota control."} />
      ) : (
        <ul className="divide-y divide-border max-h-[420px] overflow-y-auto">
          {llista.map((a) => (
            <li key={a.clau} className={`px-14 py-10 flex items-start gap-10 border-l-4 ${a.gravetat === "CRITICA" ? "border-l-red-600" : a.gravetat === "ALTA" ? "border-l-red-400" : a.gravetat === "MITJANA" ? "border-l-amber-500" : "border-l-sky-500"}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-6">
                  <StatusPill to={TO_GRAVETAT[a.gravetat]} petita>
                    {E.gravetat[a.gravetat]}
                  </StatusPill>
                  {a.municipiIne && <span className="text-[12px] text-text-secondary">{nomMunicipi(a.municipiIne)}</span>}
                </div>
                <p className="mt-4 text-[13px] text-text-primary">{a.missatge.replace(/\b([A-Z])-(\d)/g, "$1\u2011$2")}</p>
                {(() => {
                  const el = elementDeAlerta(a.clau);
                  if (!el) return null;
                  const f = feed.find((x) => x.kind === el.kind && x.id === el.id);
                  return (
                    <p className="mt-2 text-[12px] text-text-secondary">
                      {f ? `«${f.titol}»${f.mesaCodi ? ` · mesa ${f.mesaCodi}` : ""} · ` : ""}
                      <Link href={`/dia-d/${eleccioId}/incidencies?el=${el.kind}:${el.id}`} className="inline-block py-6 font-medium text-brand hover:underline">
                        Obre a la safata
                      </Link>
                    </p>
                  );
                })()}
                {a.ack && (
                  <p className="mt-2 text-[11px] text-text-secondary">
                    Revisada {tempsRelatiu(a.ack.at)}
                    {a.ack.nota ? ` · «${a.ack.nota}»` : ""}
                  </p>
                )}
              </div>
              {edita && !pantallaGran && (
                <div className="shrink-0">
                  {a.ack ? (
                    <Button size="sm" variant="ghost" onClick={() => m.mutate({ a, obre: true })} disabled={m.isPending}>
                      <RotateCcw size={12} aria-hidden="true" /> Reobre
                    </Button>
                  ) : (
                    <Button size="sm" variant="secondary" onClick={() => setAck(a)}>
                      Marca revisada
                    </Button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialeg
        obert={!!ack}
        onTanca={() => setAck(null)}
        titol="Marcar l'alerta com a revisada?"
        text={ack?.missatge}
        textConfirma="Marca revisada"
        motiu={{ etiqueta: "Què s'ha comprovat? (opcional)", placeholder: "Ex.: trucat al coordinador, l'interventor ja és a la mesa" }}
        ocupat={m.isPending}
        onConfirma={(nota) => ack && m.mutate({ a: ack, nota })}
      />
    </Panell>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Actes pendents de revisió
// ─────────────────────────────────────────────────────────────────────────────

export function PanellActes({ kpis }: { kpis: { meses: number; actesRebudes: number; actesValidades: number; actesDiscrepants: number; actesEnCuaIa: number } }) {
  const { eleccioId, can } = useDiaD();
  const q = useQuery({
    queryKey: claus(eleccioId).actes({ pendents: true }),
    queryFn: () => diadFetch<ActesResposta>(ambParams(DIAD_RUTES.actes(eleccioId), { estat: "AMB_DISCREPANCIES,PENDENT_REVISIO", limit: 8 })),
    refetchInterval: 10_000,
    enabled: can("diad.actes"),
  });
  const base = `/dia-d/${eleccioId}/actes`;
  const pctRebudes = pct(kpis.actesRebudes, kpis.meses);
  return (
    <Panell
      titol="Actes"
      icona={FileCheck2}
      accions={
        can("diad.actes") ? (
          <Link href={base} className="text-[12px] font-medium text-brand hover:underline">
            Totes les actes
          </Link>
        ) : undefined
      }
    >
      <div className="space-y-6">
        <BarraSegmentada
          etiqueta="Actes rebudes"
          total={Math.max(1, kpis.meses)}
          textValor={`${kpis.actesRebudes} actes rebudes de ${kpis.meses} meses; ${kpis.actesValidades} validades`}
          alcada="h-[10px]"
          segments={[
            { valor: kpis.actesValidades, to: "ok", nom: "Validades" },
            { valor: kpis.actesDiscrepants, to: "error", nom: "Amb discrepàncies" },
            { valor: Math.max(0, kpis.actesRebudes - kpis.actesValidades - kpis.actesDiscrepants), to: "curs", nom: "En revisió o lectura" },
          ]}
        />
        <p className="text-[12px] text-text-secondary tabular-nums">
          {fmtNum(kpis.actesRebudes)} de {fmtNum(kpis.meses)} meses ({fmtPct(pctRebudes, 0)}) · {fmtNum(kpis.actesValidades)} validades · {fmtNum(kpis.actesDiscrepants)} amb discrepàncies
        </p>
        {kpis.actesEnCuaIa > 0 && (
          <p className="text-[12px] text-sky-800 flex items-center gap-6">
            <span className="w-[8px] h-[8px] rounded-pill bg-sky-500 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            Lectura automàtica: {plural(kpis.actesEnCuaIa, "acta en cua", "actes en cua")}
          </p>
        )}
      </div>
      <div className="mt-12">
        {!can("diad.actes") ? null : q.isLoading ? (
          <EsqueletLlista files={3} alcada="h-[40px]" />
        ) : q.isError ? (
          <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
        ) : (q.data?.items.length ?? 0) === 0 ? (
          <p className="text-[12px] text-text-secondary">Cap acta pendent de revisió.</p>
        ) : (
          <ul className="space-y-6">
            {q.data!.items.map((a) => (
              <li key={a.id}>
                <Link href={`${base}/${a.id}`} className="flex flex-wrap items-center gap-x-8 gap-y-4 rounded-small border border-border px-10 py-8 hover:border-text-tertiary hover:bg-background min-h-[44px]">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-semibold text-text-primary tabular-nums whitespace-nowrap">Mesa {a.mesaCodi}</span>
                    <span className="block text-[11px] text-text-secondary">
                      {a.colegiNom ?? "—"} · {tempsRelatiu(a.updatedAt)}
                      {a.problemes ? ` · ${plural(a.problemes, "problema", "problemes")}` : ""}
                    </span>
                  </span>
                  <StatusPill to={TO_ACTA[a.estat]} petita>
                    {E.estatActa[a.estat]}
                  </StatusPill>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panell>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Recompte paral·lel (resum)
// ─────────────────────────────────────────────────────────────────────────────

export function PanellRecompte() {
  const { eleccioId, can } = useDiaD();
  const q = useQuery({
    queryKey: claus(eleccioId).resultats({}),
    queryFn: () => diadFetch<ResultatsResposta>(DIAD_RUTES.resultats(eleccioId)),
    refetchInterval: 30_000,
    enabled: can("diad.actes"),
  });
  if (!can("diad.actes")) return null;
  return (
    <Panell
      titol="Recompte paral·lel"
      icona={Sigma}
      accions={
        <Link href={`/dia-d/${eleccioId}/resultats`} className="text-[12px] font-medium text-brand hover:underline">
          Resultats i escons
        </Link>
      }
    >
      {q.isLoading ? (
        <EsqueletLlista files={4} alcada="h-[28px]" />
      ) : q.isError || !q.data ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
      ) : (
        <ResumRecompte r={q.data} />
      )}
    </Panell>
  );
}

export function ResumRecompte({ r, maxFiles = 8 }: { r: ResultatsResposta; maxFiles?: number }) {
  const { propi, provisional, oficial } = r.total;
  const cob = r.coberturaMostra;
  const files = propi.candidatures.slice(0, maxFiles);
  return (
    <div className="space-y-10">
      <Avis to={cob.percentatge < 60 ? "avis" : "neutre"}>
        Mostra: {fmtNum(cob.ambRecomptePropi)} de {fmtNum(cob.meses)} meses ({fmtPct(cob.percentatge)}). {r.avis}
      </Avis>
      {files.length === 0 ? (
        <p className="text-[12px] text-text-secondary">Encara no hi ha cap recompte propi.</p>
      ) : (
        <table className="w-full text-[13px]">
          <caption className="sr-only">Recompte propi comparat amb el provisional i l&apos;oficial</caption>
          <thead>
            <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary">
              <th scope="col" className="py-6 font-semibold">Candidatura</th>
              <th scope="col" className="py-6 font-semibold text-right">Propi</th>
              {provisional && <th scope="col" className="py-6 font-semibold text-right">Provisional</th>}
              {provisional && <th scope="col" className="py-6 font-semibold text-right">Dif.</th>}
              {oficial && <th scope="col" className="py-6 font-semibold text-right">Oficial</th>}
            </tr>
          </thead>
          <tbody>
            {files.map((c) => {
              const pv = provisional?.candidatures.find((x) => x.candidaturaId === c.candidaturaId);
              const of = oficial?.candidatures.find((x) => x.candidaturaId === c.candidaturaId);
              const dif = pv ? c.percentatge - pv.percentatge : null;
              const to = dif !== null ? toDiferenciaPp(dif) : "neutre";
              return (
                <tr key={c.candidaturaId} className={`border-t border-border ${c.propia ? "bg-brand-light/60" : ""}`}>
                  <th scope="row" className="py-6 text-left font-semibold text-text-primary">
                    {c.sigles}
                    <span className="block w-full max-w-[160px] mt-2">
                      <BarraProgres valor={c.percentatge} etiqueta={`${c.sigles}: ${fmtPct(c.percentatge)}`} alcada="h-[4px]" to={c.propia ? "marca" : "neutre"} />
                    </span>
                  </th>
                  <td className="py-6 text-right tabular-nums">
                    {fmtPct(c.percentatge)}
                    <span className="block text-[11px] text-text-secondary">{fmtNum(c.vots)}</span>
                  </td>
                  {provisional && <td className="py-6 text-right tabular-nums">{pv ? fmtPct(pv.percentatge) : "—"}</td>}
                  {provisional && (
                    <td className={`py-6 text-right tabular-nums font-semibold ${to === "ok" ? "text-emerald-800" : to === "avis" ? "text-amber-800" : to === "error" ? "text-red-700" : "text-text-secondary"}`}>{dif !== null ? fmtPp(dif) : "—"}</td>
                  )}
                  {oficial && <td className="py-6 text-right tabular-nums">{of ? fmtPct(of.percentatge) : "—"}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="text-[11px] text-text-secondary tabular-nums">
        Participació (propi): {fmtPct(pct(propi.votants, propi.electors))} · nuls {fmtNum(propi.nuls)} · blancs {fmtNum(propi.blanc)} · actualitzat {tempsRelatiu(r.generatAt)}
      </p>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Avisos de difusió
// ─────────────────────────────────────────────────────────────────────────────

const ROLS_DESTI: (RolPersona | "")[] = ["", ...DIAD_ENUMS.rol];

export function PanellAvisos({ edita }: { edita: boolean }) {
  const { eleccioId, territori, nomVegueria, nomComarca, nomMunicipi } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const q = useQuery({ queryKey: claus(eleccioId).missatges, queryFn: () => diadFetch<MissatgesResposta>(DIAD_RUTES.missatges(eleccioId)), refetchInterval: 15_000 });
  const [tipus, setTipus] = useState<TipusMissatge>("AVIS");
  const [text, setText] = useState("");
  const [nivell, setNivell] = useState<NivellAmbit>("NACIONAL");
  const [ref, setRef] = useState<string | null>(null);
  const [rol, setRol] = useState<RolPersona | "">("");
  const [confirmacio, setConfirmacio] = useState(false);
  const [confirma, setConfirma] = useState(false);
  const valid = text.trim().length > 0 && (nivell === "NACIONAL" || !!ref) && nivell !== "COLEGI";
  const m = useMutation({
    mutationFn: () => diadFetch<MissatgeDifusio>(DIAD_RUTES.missatges(eleccioId), { method: "POST", json: { tipus, text: text.trim(), destiNivell: nivell, destiRef: nivell === "NACIONAL" ? null : ref, destiRol: rol || null, requereixConfirmacio: confirmacio } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: claus(eleccioId).missatges });
      success(`Avís enviat a ${plural(r.estadistica.destinataris, "persona", "persones")}`);
      setText("");
      setConfirma(false);
    },
  });
  const nomDesti = nivell === "NACIONAL" ? "tot Catalunya" : nivell === "VEGUERIA" ? nomVegueria(ref) : nivell === "COMARCA" ? nomComarca(ref) : nomMunicipi(ref);
  return (
    <Panell titol="Avisos als equips" icona={Megaphone} sub="Només comunicació operativa interna (mai propaganda el dia de la votació).">
      {edita && (
        <form
          className="space-y-10"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) setConfirma(true);
          }}
        >
          <div className="grid gap-10 sm:grid-cols-2">
            <Camp etiqueta="Tipus">
              {(p) => (
                <select {...p} value={tipus} onChange={(e) => setTipus(e.target.value as TipusMissatge)}>
                  <option value="AVIS">Avís</option>
                  <option value="INSTRUCCIO">Instrucció</option>
                  <option value="ALERTA">Alerta</option>
                </select>
              )}
            </Camp>
            <Camp etiqueta="Rol destinatari">
              {(p) => (
                <select {...p} value={rol} onChange={(e) => setRol(e.target.value as RolPersona | "")}>
                  {ROLS_DESTI.map((r) => (
                    <option key={r || "tots"} value={r}>
                      {r ? E.rol[r] : "Tots els rols"}
                    </option>
                  ))}
                </select>
              )}
            </Camp>
            <Camp etiqueta="Àmbit">
              {(p) => (
                <select
                  {...p}
                  value={nivell}
                  onChange={(e) => {
                    setNivell(e.target.value as NivellAmbit);
                    setRef(null);
                  }}
                >
                  <option value="NACIONAL">Tot Catalunya</option>
                  <option value="VEGUERIA">Una vegueria</option>
                  <option value="COMARCA">Una comarca</option>
                  <option value="MUNICIPI">Un municipi</option>
                </select>
              )}
            </Camp>
            {nivell === "VEGUERIA" && (
              <Camp etiqueta="Vegueria">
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
              <Camp etiqueta="Comarca">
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
            {nivell === "MUNICIPI" && <Camp etiqueta="Municipi">{(p) => <SelectorMunicipi id={p.id} valor={ref} onChange={setRef} />}</Camp>}
          </div>
          <Camp etiqueta="Missatge" ajuda={`${text.length}/1000 · curt i clar: es llegirà al mòbil`}>
            {(p) => <textarea {...p} rows={3} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} className={`${p.className} h-auto py-8`} placeholder="Ex.: Recordeu demanar la còpia de l'acta de constitució." />}
          </Camp>
          <Interruptor actiu={confirmacio} onChange={setConfirmacio} etiqueta="Demana confirmació de lectura" descripcio="Cada persona haurà de tocar «Entesos»." />
          <div className="flex justify-end">
            <Button type="submit" disabled={!valid}>
              <Megaphone size={14} aria-hidden="true" /> Envia l&apos;avís
            </Button>
          </div>
          {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
        </form>
      )}
      <div className={edita ? "mt-14 pt-12 border-t border-border" : ""}>
        {q.isLoading ? (
          <EsqueletLlista files={2} alcada="h-[44px]" />
        ) : q.isError ? (
          <EstatError error={q.error} onRetry={() => q.refetch()} compacte />
        ) : (q.data?.items.length ?? 0) === 0 ? (
          <p className="text-[12px] text-text-secondary">Encara no s&apos;ha enviat cap avís.</p>
        ) : (
          <ul className="space-y-8 max-h-[320px] overflow-y-auto">
            {q.data!.items.slice(0, 20).map((a) => {
              const s = a.estadistica;
              const objectiu = a.requereixConfirmacio ? s.confirmats : s.llegits;
              return (
                <li key={a.id} className="rounded-small border border-border px-10 py-8">
                  <div className="flex flex-wrap items-center gap-6 text-[11px] text-text-secondary">
                    <StatusPill to={a.tipus === "ALERTA" ? "error" : a.tipus === "INSTRUCCIO" ? "curs" : "neutre"} petita senseIcona>
                      {a.tipus === "ALERTA" ? "Alerta" : a.tipus === "INSTRUCCIO" ? "Instrucció" : "Avís"}
                    </StatusPill>
                    {tempsRelatiu(a.createdAt)}
                    {a.autor ? ` · ${a.autor}` : ""}
                  </div>
                  <p className="mt-4 text-[13px] text-text-primary whitespace-pre-wrap">{a.text}</p>
                  <div className="mt-6">
                    <BarraProgres
                      valor={objectiu}
                      max={Math.max(1, s.destinataris)}
                      etiqueta={a.requereixConfirmacio ? "Confirmacions de lectura" : "Lectures"}
                      textValor={`${objectiu} de ${s.destinataris}`}
                      to={objectiu >= s.destinataris ? "ok" : "curs"}
                      alcada="h-[4px]"
                    />
                    <p className="mt-2 text-[11px] text-text-secondary tabular-nums">
                      {fmtNum(s.llegits)}/{fmtNum(s.destinataris)} l&apos;han llegit{a.requereixConfirmacio ? ` · ${fmtNum(s.confirmats)} han confirmat` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <ConfirmDialeg
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol="Enviar l'avís?"
        text={`S'enviarà a ${rol ? E.rol[rol].toLowerCase() : "totes les persones"} de ${nomDesti}${confirmacio ? ", amb confirmació de lectura" : ""}. No es pot desfer.`}
        textConfirma="Envia"
        ocupat={m.isPending}
        onConfirma={() => m.mutate()}
      >
        <blockquote className="mb-8 rounded-small border-l-4 border-l-brand bg-background px-10 py-8 text-[13px] text-text-primary whitespace-pre-wrap">{text}</blockquote>
      </ConfirmDialeg>
    </Panell>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Missatge curt (pla C)
// ─────────────────────────────────────────────────────────────────────────────

export function PanellMissatgeCurt() {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [text, setText] = useState("");
  const [mesa, setMesa] = useState<Mesa | null>(null);
  const [desant, setDesant] = useState(false);
  const interpreta = useMutation({
    mutationFn: (confirma: boolean) => diadFetch<MissatgeCurtResposta>(DIAD_RUTES.missatgeCurt(eleccioId), { method: "POST", json: { text: text.trim(), confirma, mesaId: mesa?.id } }),
    onSuccess: (r) => {
      if (r.registrat) {
        success(`Recompte de la mesa ${r.interpretat.mesaCodi ?? ""} desat`);
        qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
        setText("");
        setMesa(null);
        interpreta.reset();
      }
    },
  });
  const r = interpreta.data;
  return (
    <Panell titol="Missatge curt (pla C)" icona={MessageSquareText} sub="Per a interventors sense dades mòbils: enganxa l'SMS o el WhatsApp amb les xifres.">
      <div className="space-y-10">
        <Camp etiqueta="Missatge" ajuda="Format: M 08-019-01-001-A V:312 N:3 B:4 AC:57 …">
          {(p) => (
            <textarea
              {...p}
              rows={3}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (interpreta.data) interpreta.reset();
              }}
              className={`${p.className} h-auto py-8 font-mono`}
              spellCheck={false}
            />
          )}
        </Camp>
        <Camp etiqueta="Mesa (si el missatge porta un codi curt)">{(p) => <SelectorMesa id={p.id} valor={mesa} onChange={setMesa} />}</Camp>
        <div className="flex flex-wrap gap-8">
          <Button variant="secondary" onClick={() => (setDesant(false), interpreta.mutate(false))} disabled={!text.trim()} loading={interpreta.isPending && !desant}>
            Interpreta
          </Button>
          {r && !r.registrat && r.interpretat.mesaId && (
            <Button onClick={() => (setDesant(true), interpreta.mutate(true))} loading={interpreta.isPending && desant}>
              Desa com a recompte
            </Button>
          )}
        </div>
        {interpreta.isError && <Avis to="error" role="alert">{missatgeError(interpreta.error)}</Avis>}
        {r && !r.registrat && (
          <div aria-live="polite" className="space-y-8">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-6 text-[12px]">
              {(
                [
                  ["Mesa", r.interpretat.mesaCodi ?? "—"],
                  ["Votants", fmtNum(r.interpretat.votants)],
                  ["Nuls", fmtNum(r.interpretat.nuls)],
                  ["Blancs", fmtNum(r.interpretat.blanc)],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="rounded-small bg-background px-8 py-6">
                  <dt className="text-text-secondary">{k}</dt>
                  <dd className="font-semibold tabular-nums text-text-primary">{v}</dd>
                </div>
              ))}
            </dl>
            {r.interpretat.linies.length > 0 && (
              <p className="text-[12px] text-text-primary tabular-nums">
                {r.interpretat.linies.map((l) => `${l.sigles} ${fmtNum(l.vots)}${l.candidaturaId ? "" : " (?)"}`).join(" · ")}
              </p>
            )}
            {r.errors.map((e) => (
              <p key={e} role="alert" className="text-[12px] font-medium text-red-700 flex items-start gap-4">
                <AlertOctagon size={12} className="mt-[2px] shrink-0" aria-hidden="true" /> {e}
              </p>
            ))}
            {r.validacio && (r.validacio.errors.length > 0 || r.validacio.avisos.length > 0) && (
              <ul className="space-y-2 text-[12px]">
                {r.validacio.errors.map((p) => (
                  <li key={p.id} className="text-red-700">
                    {p.missatge}
                  </li>
                ))}
                {r.validacio.avisos.map((p) => (
                  <li key={p.id} className="text-amber-800">
                    {p.missatge}
                  </li>
                ))}
              </ul>
            )}
            {r.validacio?.ok && r.errors.length === 0 && <p className="text-[12px] font-semibold text-emerald-800">Les xifres quadren.</p>}
          </div>
        )}
      </div>
    </Panell>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Mostra PVT
// ─────────────────────────────────────────────────────────────────────────────

export function PanellMostra() {
  const { eleccioId, nomComarca } = useDiaD();
  const qc = useQueryClient();
  const [n, setN] = useState("200");
  const [sembra, setSembra] = useState("");
  const [marca, setMarca] = useState(true);
  const [confirma, setConfirma] = useState(false);
  const nValid = /^\d+$/.test(n) && Number(n) >= 10 && Number(n) <= 5000;
  const m = useMutation({
    mutationFn: () => diadFetch<MostraResposta>(DIAD_RUTES.mostra(eleccioId), { method: "POST", json: { n: Number(n), sembra: sembra ? Number(sembra) : undefined, marcaPrioritaries: marca } }),
    onSuccess: () => {
      if (marca) qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      setConfirma(false);
    },
  });
  const r = m.data;
  const estrats = r ? Object.entries(r.estrats).sort((a, b) => b[1] - a[1]) : [];
  return (
    <Panell titol="Mostra per al recompte ràpid (PVT)" icona={Shuffle} sub="Selecció aleatòria estratificada per comarca i mida de municipi. Reproduïble amb la mateixa llavor.">
      <div className="space-y-10">
        <div className="grid grid-cols-2 gap-10">
          <Camp etiqueta="Meses a la mostra" error={nValid ? null : "Entre 10 i 5.000"}>
            {(p) => <input {...p} inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ""))} />}
          </Camp>
          <Camp etiqueta="Llavor" ajuda="Opcional, per repetir una mostra">
            {(p) => <input {...p} inputMode="numeric" value={sembra} onChange={(e) => setSembra(e.target.value.replace(/\D/g, ""))} />}
          </Camp>
        </div>
        <Interruptor actiu={marca} onChange={setMarca} etiqueta="Marca les meses de la mostra com a prioritàries" descripcio="Així se'n garanteix la cobertura i s'avisa si queden sense interventor." />
        <Button onClick={() => (marca ? setConfirma(true) : m.mutate())} disabled={!nValid} loading={m.isPending}>
          <Shuffle size={14} aria-hidden="true" /> Genera la mostra
        </Button>
        {m.isError && <Avis to="error" role="alert">{missatgeError(m.error)}</Avis>}
        {r && (
          <div aria-live="polite" className="space-y-8">
            <p className="text-[13px] text-text-primary">
              <strong className="tabular-nums">{fmtNum(r.n)}</strong> meses seleccionades · llavor <span className="font-mono">{r.sembra}</span>
              {r.marcades ? ` · ${fmtNum(r.marcades)} marcades com a prioritàries` : ""}
            </p>
            <ul className="flex flex-wrap gap-6">
              {estrats.slice(0, 24).map(([k, v]) => {
                const [com, mida] = k.split("·");
                return (
                  <li key={k} className="rounded-pill border border-border bg-background px-8 py-[2px] text-[11px] text-text-secondary">
                    {nomComarca(com)} · {mida === "?" ? "mida desconeguda" : `mida ${mida}`}: <strong className="text-text-primary tabular-nums">{v}</strong>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <ConfirmDialeg
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol="Generar la mostra i marcar-la?"
        text={`Es marcaran ${n} meses com a prioritàries. Les que ja ho eren es mantenen.`}
        textConfirma="Genera i marca"
        ocupat={m.isPending}
        onConfirma={() => m.mutate()}
      />
    </Panell>
  );
}
