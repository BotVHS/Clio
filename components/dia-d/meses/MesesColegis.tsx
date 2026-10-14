"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, MapPin, Pencil, Plus, School, Search, Star, Trash2, Upload } from "lucide-react";
import { DIAD_RUTES, type Colegi, type EstatCobertura, type Mesa, type Pagina } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ambParams, diadFetch, missatgeError } from "../api";
import { claus, useDiaD } from "../DiaDContext";
import { E, TO_COBERTURA } from "../etiquetes";
import { fmtHora, fmtNum, fmtPct, pct } from "../format";
import { SelectorMunicipi } from "../selectors";
import { BarraSegmentada, BotoIcona, Camp, CapcaleraPagina, ConfirmDialeg, Dialeg, EsqueletLlista, EstatBuit, EstatError, Interruptor, StatusPill, classeControl } from "../ui";

interface Grup {
  colegi: Colegi | null;
  id: string;
  meses: Mesa[];
}

function recompte(meses: Mesa[]) {
  const c: Record<EstatCobertura, number> = { COBERTA: 0, ASSIGNADA: 0, ABSENT: 0, SENSE_INTERVENTOR: 0 };
  for (const m of meses) c[m.cobertura?.estat ?? "SENSE_INTERVENTOR"]++;
  return c;
}

export function MesesColegis() {
  const { eleccioId, can, nomMunicipi } = useDiaD();
  const edita = can("diad", "EDIT");
  const [q, setQ] = useState("");
  const [municipi, setMunicipi] = useState<string | null>(null);
  const [senseCobrir, setSenseCobrir] = useState(false);
  const [prioritaria, setPrioritaria] = useState(false);
  const [obertS, setObertS] = useState<Record<string, boolean>>({});
  const [nouColegi, setNouColegi] = useState<Colegi | "nou" | null>(null);
  const [novaMesa, setNovaMesa] = useState<{ colegi: Colegi | null } | null>(null);
  const params = { q: q.trim(), municipiIne: municipi, senseCobrir, prioritaria };

  const qCol = useQuery({
    queryKey: claus(eleccioId).colegis({ municipiIne: municipi }),
    queryFn: () => diadFetch<{ items: Colegi[] }>(ambParams(DIAD_RUTES.colegis(eleccioId), { municipiIne: municipi })),
  });
  const qMes = useInfiniteQuery({
    queryKey: claus(eleccioId).meses(params),
    queryFn: ({ pageParam }) => diadFetch<Pagina<Mesa>>(ambParams(DIAD_RUTES.meses(eleccioId), { ...params, ambCobertura: true, limit: 500, cursor: pageParam })),
    initialPageParam: null as string | null,
    getNextPageParam: (p) => p.seguent,
  });
  const meses = useMemo(() => qMes.data?.pages.flatMap((p) => p.items) ?? [], [qMes.data]);
  const total = qMes.data?.pages[0]?.total ?? 0;
  const filtrant = !!(q.trim() || senseCobrir || prioritaria);

  const grups: Grup[] = useMemo(() => {
    const perColegi = new Map<string, Grup>();
    for (const c of qCol.data?.items ?? []) perColegi.set(c.id, { colegi: c, id: c.id, meses: [] });
    const sense: Grup = { colegi: null, id: "__sense__", meses: [] };
    for (const m of meses) {
      if (m.colegiId && perColegi.has(m.colegiId)) perColegi.get(m.colegiId)!.meses.push(m);
      else sense.meses.push(m);
    }
    let llista = Array.from(perColegi.values());
    if (filtrant) llista = llista.filter((g) => g.meses.length > 0);
    // Pitjor cobertura primer
    llista.sort((a, b) => {
      const ra = recompte(a.meses);
      const rb = recompte(b.meses);
      return rb.SENSE_INTERVENTOR + rb.ABSENT - (ra.SENSE_INTERVENTOR + ra.ABSENT) || (a.colegi?.nom ?? "").localeCompare(b.colegi?.nom ?? "", "ca");
    });
    if (sense.meses.length) llista.push(sense);
    return llista;
  }, [qCol.data, meses, filtrant]);

  const r = recompte(meses);
  const municipisAmbColegis = useMemo(() => Array.from(new Set((qCol.data?.items ?? []).map((c) => c.municipiIne))), [qCol.data]);

  return (
    <div className="space-y-16">
      <CapcaleraPagina
        titol="Col·legis i meses"
        icona={School}
        descripcio="Catàleg de col·legis i meses amb l'estat de cobertura. Ordenat per pitjor cobertura. Marca com a prioritàries les meses on la presència és més important."
        accions={
          edita ? (
            <>
              {can("diad.import", "EDIT") && (
                <Link href={`/dia-d/${eleccioId}/importacio`} className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary hover:bg-background shadow-card">
                  <Upload size={14} aria-hidden="true" /> Importa
                </Link>
              )}
              <Button variant="secondary" onClick={() => setNovaMesa({ colegi: null })}>
                <Plus size={14} aria-hidden="true" /> Mesa
              </Button>
              <Button onClick={() => setNouColegi("nou")}>
                <Plus size={14} aria-hidden="true" /> Col·legi
              </Button>
            </>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-10 lg:flex-row lg:items-end">
        <div className="flex-1 min-w-0 grid gap-10 sm:grid-cols-2">
          <div>
            <label htmlFor="cerca-meses" className="block text-[12px] font-semibold text-text-primary">
              Cerca
            </label>
            <div className="relative mt-4">
              <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
              <input id="cerca-meses" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Codi de mesa, secció o col·legi" className={`${classeControl} pl-28`} />
            </div>
          </div>
          <div>
            <p className="text-[12px] font-semibold text-text-primary" id="filtre-mun">
              Municipi
            </p>
            <div className="mt-4">
              <SelectorMunicipi valor={municipi} onChange={setMunicipi} etiqueta="Filtra per municipi" describedBy="filtre-mun" />
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-12">
          <label className="inline-flex items-center gap-6 text-[13px] text-text-primary min-h-[32px]">
            <input type="checkbox" checked={senseCobrir} onChange={(e) => setSenseCobrir(e.target.checked)} className="w-[16px] h-[16px] accent-brand" />
            Només sense interventor
          </label>
          <label className="inline-flex items-center gap-6 text-[13px] text-text-primary min-h-[32px]">
            <input type="checkbox" checked={prioritaria} onChange={(e) => setPrioritaria(e.target.checked)} className="w-[16px] h-[16px] accent-brand" />
            Només prioritàries
          </label>
        </div>
      </div>

      {!qMes.isLoading && !qMes.isError && meses.length > 0 && (
        <div className="bg-surface border border-border rounded-card shadow-card p-14 space-y-8" aria-live="polite">
          <div className="flex flex-wrap items-baseline justify-between gap-8">
            <p className="text-[13px] text-text-primary">
              <strong className="tabular-nums">{fmtNum(r.COBERTA + r.ASSIGNADA)}</strong> de <strong className="tabular-nums">{fmtNum(meses.length)}</strong> meses amb interventor{" "}
              <span className="text-text-secondary">({fmtPct(pct(r.COBERTA + r.ASSIGNADA, meses.length), 0)})</span>
            </p>
            <p className="text-[12px] text-text-secondary">
              {meses.length < total ? `Mostrant ${fmtNum(meses.length)} de ${fmtNum(total)}` : `${fmtNum(total)} meses`}
            </p>
          </div>
          <BarraSegmentada
            etiqueta="Cobertura de les meses mostrades"
            total={meses.length}
            textValor={`${r.COBERTA} cobertes, ${r.ASSIGNADA} assignades, ${r.ABSENT} absents, ${r.SENSE_INTERVENTOR} sense interventor`}
            segments={[
              { valor: r.COBERTA, to: "ok", nom: "Cobertes (amb check-in)" },
              { valor: r.ASSIGNADA, to: "curs", nom: "Assignades" },
              { valor: r.ABSENT, to: "error", nom: "Absents" },
              { valor: r.SENSE_INTERVENTOR, to: "avis", nom: "Sense interventor" },
            ]}
          />
          <ul className="flex flex-wrap gap-x-14 gap-y-4 text-[12px] text-text-secondary">
            {(["COBERTA", "ASSIGNADA", "ABSENT", "SENSE_INTERVENTOR"] as EstatCobertura[]).map((s) => (
              <li key={s} className="inline-flex items-center gap-4">
                <StatusPill to={TO_COBERTURA[s]} petita senseIcona>
                  {fmtNum(r[s])}
                </StatusPill>
                {E.estatCobertura[s]}
              </li>
            ))}
          </ul>
        </div>
      )}

      {qMes.isLoading || qCol.isLoading ? (
        <EsqueletLlista files={5} alcada="h-[64px]" etiqueta="Carregant col·legis i meses…" />
      ) : qMes.isError || qCol.isError ? (
        <EstatError error={qMes.error ?? qCol.error} onRetry={() => (qMes.refetch(), qCol.refetch())} />
      ) : grups.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          {filtrant || municipi ? (
            <EstatBuit
              icona={Search}
              titol="Cap mesa coincideix amb els filtres"
              accio={
                <Button variant="secondary" onClick={() => (setQ(""), setMunicipi(null), setSenseCobrir(false), setPrioritaria(false))}>
                  Neteja els filtres
                </Button>
              }
            />
          ) : (
            <EstatBuit
              icona={School}
              titol="Encara no hi ha col·legis carregats"
              text="Importa el fitxer oficial de col·legis i meses (XLSX o CSV) o afegeix-los a mà."
              accio={
                can("diad.import", "EDIT") ? (
                  <Link href={`/dia-d/${eleccioId}/importacio`} className="inline-flex items-center gap-6 h-[32px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover">
                    <Upload size={14} aria-hidden="true" /> Importa col·legis i meses
                  </Link>
                ) : undefined
              }
            />
          )}
        </div>
      ) : (
        <ul className="space-y-8">
          {grups.map((g) => (
            <GrupColegi
              key={g.id}
              g={g}
              obert={obertS[g.id] ?? (filtrant || grups.length <= 3)}
              onCommuta={() => setObertS((s) => ({ ...s, [g.id]: !(s[g.id] ?? (filtrant || grups.length <= 3)) }))}
              edita={edita}
              nomMunicipi={nomMunicipi}
              onEditaColegi={(c) => setNouColegi(c)}
              onNovaMesa={(c) => setNovaMesa({ colegi: c })}
            />
          ))}
        </ul>
      )}
      {qMes.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => qMes.fetchNextPage()} loading={qMes.isFetchingNextPage}>
            Carrega&apos;n més
          </Button>
        </div>
      )}
      {nouColegi && <FormColegi c={nouColegi === "nou" ? null : nouColegi} onTanca={() => setNouColegi(null)} />}
      {novaMesa && <FormMesa colegi={novaMesa.colegi} colegis={qCol.data?.items ?? []} municipisPerDefecte={municipi ?? municipisAmbColegis[0] ?? null} onTanca={() => setNovaMesa(null)} />}
    </div>
  );
}

function GrupColegi({
  g,
  obert,
  onCommuta,
  edita,
  nomMunicipi,
  onEditaColegi,
  onNovaMesa,
}: {
  g: Grup;
  obert: boolean;
  onCommuta: () => void;
  edita: boolean;
  nomMunicipi: (ine: string | null | undefined) => string;
  onEditaColegi: (c: Colegi) => void;
  onNovaMesa: (c: Colegi | null) => void;
}) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success, error } = useToast();
  const [esborra, setEsborra] = useState<{ tipus: "colegi"; c: Colegi } | { tipus: "mesa"; m: Mesa } | null>(null);
  const r = recompte(g.meses);
  const amb = r.COBERTA + r.ASSIGNADA;
  const panelId = `meses-${g.id}`;
  const patchMesa = useMutation({
    mutationFn: (v: { m: Mesa; prioritaria: boolean }) => diadFetch<Mesa>(DIAD_RUTES.mesa(eleccioId, v.m.id), { method: "PATCH", json: { prioritaria: v.prioritaria } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["diad", eleccioId, "meses"] }),
    onError: (err) => error(missatgeError(err)),
  });
  const del = useMutation({
    mutationFn: async () => {
      if (!esborra) return;
      if (esborra.tipus === "colegi") await diadFetch(DIAD_RUTES.colegi(eleccioId, esborra.c.id), { method: "DELETE" });
      else await diadFetch(DIAD_RUTES.mesa(eleccioId, esborra.m.id), { method: "DELETE" });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success(esborra?.tipus === "colegi" ? "Col·legi eliminat" : "Mesa eliminada");
      setEsborra(null);
    },
    onError: (err) => error(missatgeError(err)),
  });

  return (
    <li className="bg-surface border border-border rounded-card shadow-card overflow-hidden">
      <div className="flex items-start gap-8 p-12 sm:p-14">
        <button type="button" onClick={onCommuta} aria-expanded={obert} aria-controls={panelId} className="flex items-start gap-8 min-w-0 flex-1 text-left rounded-small">
          {obert ? <ChevronDown size={16} className="mt-2 text-text-secondary shrink-0" aria-hidden="true" /> : <ChevronRight size={16} className="mt-2 text-text-secondary shrink-0" aria-hidden="true" />}
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] font-semibold text-text-primary">{g.colegi ? g.colegi.nom : "Meses sense col·legi"}</span>
            <span className="flex flex-wrap items-center gap-x-8 text-[12px] text-text-secondary">
              {g.colegi && (
                <span className="inline-flex items-center gap-4">
                  <MapPin size={11} aria-hidden="true" />
                  {nomMunicipi(g.colegi.municipiIne)}
                  {g.colegi.adreca ? ` · ${g.colegi.adreca}` : ""}
                </span>
              )}
              <span className="tabular-nums">
                {fmtNum(amb)}/{fmtNum(g.meses.length)} amb interventor
              </span>
            </span>
            <span className="block mt-6 max-w-[360px]">
              <BarraSegmentada
                etiqueta={`Cobertura de ${g.colegi?.nom ?? "les meses sense col·legi"}`}
                total={Math.max(1, g.meses.length)}
                alcada="h-[6px]"
                textValor={`${amb} de ${g.meses.length} meses amb interventor`}
                segments={[
                  { valor: r.COBERTA, to: "ok", nom: "Cobertes" },
                  { valor: r.ASSIGNADA, to: "curs", nom: "Assignades" },
                  { valor: r.ABSENT, to: "error", nom: "Absents" },
                  { valor: r.SENSE_INTERVENTOR, to: "avis", nom: "Sense interventor" },
                ]}
              />
            </span>
          </span>
        </button>
        <div className="flex items-center gap-4 shrink-0">
          {r.SENSE_INTERVENTOR > 0 && (
            <StatusPill to="avis" petita>
              <span className="sm:hidden">{r.SENSE_INTERVENTOR} sense interv.</span>
              <span className="hidden sm:inline">{r.SENSE_INTERVENTOR} sense interventor</span>
            </StatusPill>
          )}
          {edita && g.colegi && (
            <>
              <BotoIcona etiqueta={`Afegeix una mesa a ${g.colegi.nom}`} onClick={() => onNovaMesa(g.colegi)}>
                <Plus size={14} aria-hidden="true" />
              </BotoIcona>
              <BotoIcona etiqueta={`Edita ${g.colegi.nom}`} onClick={() => onEditaColegi(g.colegi!)}>
                <Pencil size={14} aria-hidden="true" />
              </BotoIcona>
              <BotoIcona etiqueta={`Elimina ${g.colegi.nom}`} perill onClick={() => setEsborra({ tipus: "colegi", c: g.colegi! })}>
                <Trash2 size={14} aria-hidden="true" />
              </BotoIcona>
            </>
          )}
        </div>
      </div>
      {obert && (
        <div id={panelId} className="border-t border-border">
          {g.meses.length === 0 ? (
            <p className="px-14 py-10 text-[12px] text-text-secondary">Aquest col·legi encara no té meses.</p>
          ) : (
            <>
              {/* Taula a partir de 768 px */}
              <table className="hidden md:table w-full text-[13px]">
                <caption className="sr-only">Meses de {g.colegi?.nom ?? "sense col·legi"}</caption>
                <thead>
                  <tr className="text-left text-[11px] font-semibold uppercase tracking-[1px] text-text-secondary bg-background">
                    <th scope="col" className="px-14 py-6 font-semibold">Mesa</th>
                    <th scope="col" className="px-8 py-6 font-semibold text-right">Electors</th>
                    <th scope="col" className="px-8 py-6 font-semibold">Estat</th>
                    <th scope="col" className="px-8 py-6 font-semibold">Interventors</th>
                    <th scope="col" className="px-8 py-6 font-semibold">Check-in</th>
                    <th scope="col" className="px-14 py-6 font-semibold text-right">
                      <span className="sr-only">Accions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {g.meses.map((m) => (
                    <tr key={m.id} className="border-t border-border h-[44px] hover:bg-background">
                      <th scope="row" className="px-14 font-semibold text-text-primary text-left tabular-nums whitespace-nowrap">
                        {m.codi}
                        {m.prioritaria && <Star size={12} className="inline ml-6 text-amber-600 fill-amber-400" aria-label="Prioritària" />}
                      </th>
                      <td className="px-8 text-right tabular-nums text-text-secondary">{fmtNum(m.electors)}</td>
                      <td className="px-8">{m.cobertura && <StatusPill to={TO_COBERTURA[m.cobertura.estat]} petita>{E.estatCobertura[m.cobertura.estat]}</StatusPill>}</td>
                      <td className="px-8 tabular-nums text-text-secondary">
                        {m.cobertura ? `${m.cobertura.presents}/${m.cobertura.interventors} presents` : "—"}
                      </td>
                      <td className="px-8 tabular-nums text-text-secondary">{m.cobertura?.darrerCheckinAt ? fmtHora(m.cobertura.darrerCheckinAt) : "—"}</td>
                      <td className="px-14">
                        <AccionsMesa m={m} edita={edita} onPrioritaria={(v) => patchMesa.mutate({ m, prioritaria: v })} onElimina={() => setEsborra({ tipus: "mesa", m })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {/* Targetes a mòbil */}
              <ul className="md:hidden divide-y divide-border">
                {g.meses.map((m) => (
                  <li key={m.id} className="flex items-center gap-8 px-12 py-10">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold text-text-primary tabular-nums">
                        {m.codi}
                        {m.prioritaria && <Star size={12} className="inline ml-6 text-amber-600 fill-amber-400" aria-label="Prioritària" />}
                      </p>
                      <p className="text-[12px] text-text-secondary">
                        {fmtNum(m.electors)} electors{m.cobertura ? ` · ${m.cobertura.presents}/${m.cobertura.interventors} presents` : ""}
                        {m.cobertura?.darrerCheckinAt ? ` · ${fmtHora(m.cobertura.darrerCheckinAt)}` : ""}
                      </p>
                      {m.cobertura && (
                        <span className="mt-4 inline-block">
                          <StatusPill to={TO_COBERTURA[m.cobertura.estat]} petita>
                            {E.estatCobertura[m.cobertura.estat]}
                          </StatusPill>
                        </span>
                      )}
                    </div>
                    <AccionsMesa m={m} edita={edita} onPrioritaria={(v) => patchMesa.mutate({ m, prioritaria: v })} onElimina={() => setEsborra({ tipus: "mesa", m })} />
                  </li>
                ))}
              </ul>
            </>
          )}
          {g.colegi?.notes && <p className="px-14 py-8 border-t border-border text-[12px] text-text-secondary">Notes d&apos;accés: {g.colegi.notes}</p>}
        </div>
      )}
      <ConfirmDialeg
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol={esborra?.tipus === "colegi" ? `Vols eliminar ${esborra.c.nom}?` : `Vols eliminar la mesa ${esborra?.tipus === "mesa" ? esborra.m.codi : ""}?`}
        text={esborra?.tipus === "colegi" ? "Les seves meses no s'eliminen: quedaran sense col·legi." : "Si la mesa ja té actes o recomptes no es podrà eliminar. També se n'eliminaran les assignacions."}
        textConfirma="Elimina"
        perill
        ocupat={del.isPending}
        onConfirma={() => del.mutate()}
      />
    </li>
  );
}

function AccionsMesa({ m, edita, onPrioritaria, onElimina }: { m: Mesa; edita: boolean; onPrioritaria: (v: boolean) => void; onElimina: () => void }) {
  if (!edita) return null;
  return (
    <div className="flex items-center justify-end gap-4">
      <BotoIcona etiqueta={m.prioritaria ? `Treu la prioritat de la mesa ${m.codi}` : `Marca la mesa ${m.codi} com a prioritària`} pressed={m.prioritaria} onClick={() => onPrioritaria(!m.prioritaria)}>
        <Star size={14} className={m.prioritaria ? "fill-current" : ""} aria-hidden="true" />
      </BotoIcona>
      <BotoIcona etiqueta={`Elimina la mesa ${m.codi}`} perill onClick={onElimina}>
        <Trash2 size={14} aria-hidden="true" />
      </BotoIcona>
    </div>
  );
}

function FormColegi({ c, onTanca }: { c: Colegi | null; onTanca: () => void }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [nom, setNom] = useState(c?.nom ?? "");
  const [adreca, setAdreca] = useState(c?.adreca ?? "");
  const [ine, setIne] = useState<string | null>(c?.municipiIne ?? null);
  const [notes, setNotes] = useState(c?.notes ?? "");
  const [intent, setIntent] = useState(false);
  const errors = { nom: !nom.trim() ? "Obligatori" : null, ine: !ine ? "Tria el municipi" : null };
  const m = useMutation({
    mutationFn: () => {
      const cos = { nom: nom.trim(), adreca: adreca.trim() || null, municipiIne: ine, notes: notes.trim() || null };
      return c ? diadFetch<Colegi>(DIAD_RUTES.colegi(eleccioId, c.id), { method: "PATCH", json: cos }) : diadFetch<Colegi>(DIAD_RUTES.colegis(eleccioId), { method: "POST", json: cos });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success(c ? "Col·legi actualitzat" : "Col·legi afegit");
      onTanca();
    },
  });
  const envia = () => {
    setIntent(true);
    if (!errors.nom && !errors.ine) m.mutate();
  };
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol={c ? "Edita el col·legi" : "Nou col·legi"}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={envia} loading={m.isPending}>
            {c ? "Desa" : "Afegeix"}
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <Camp etiqueta="Nom del col·legi" obligatori error={intent ? errors.nom : null}>
          {(p) => <input {...p} data-autofocus value={nom} maxLength={200} onChange={(e) => setNom(e.target.value)} placeholder="Escola Pau Casals" />}
        </Camp>
        <Camp etiqueta="Municipi" obligatori error={intent ? errors.ine : null}>
          {(p) => <SelectorMunicipi id={p.id} valor={ine} onChange={setIne} describedBy={p["aria-describedby"]} />}
        </Camp>
        <Camp etiqueta="Adreça">
          {(p) => <input {...p} value={adreca} maxLength={300} onChange={(e) => setAdreca(e.target.value)} />}
        </Camp>
        <Camp etiqueta="Notes d'accés" ajuda="Entrada, horari del conserge, aparcament… Ho veuran els coordinadors.">
          {(p) => <textarea {...p} rows={3} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} className={`${p.className} h-auto py-8`} />}
        </Camp>
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
      </div>
    </Dialeg>
  );
}

function FormMesa({ colegi, colegis, municipisPerDefecte, onTanca }: { colegi: Colegi | null; colegis: Colegi[]; municipisPerDefecte: string | null; onTanca: () => void }) {
  const { eleccioId } = useDiaD();
  const qc = useQueryClient();
  const { success } = useToast();
  const [ine, setIne] = useState<string | null>(colegi?.municipiIne ?? municipisPerDefecte);
  const [districte, setDistricte] = useState("01");
  const [seccio, setSeccio] = useState("");
  const [lletra, setLletra] = useState("U");
  const [electors, setElectors] = useState("");
  const [colegiId, setColegiId] = useState<string>(colegi?.id ?? "");
  const [prioritaria, setPrioritaria] = useState(false);
  const [intent, setIntent] = useState(false);
  const delMunicipi = colegis.filter((c) => c.municipiIne === ine);
  const errors = {
    ine: !ine ? "Tria el municipi" : null,
    districte: !/^\d{1,2}$/.test(districte) ? "1 o 2 xifres" : null,
    seccio: !/^\d{1,3}$/.test(seccio) ? "De 1 a 3 xifres" : null,
    lletra: !/^[A-Za-z]$/.test(lletra) ? "Una lletra (U si és única)" : null,
    electors: electors && !/^\d+$/.test(electors) ? "Nombre enter" : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const m = useMutation({
    mutationFn: () =>
      diadFetch<Mesa>(DIAD_RUTES.meses(eleccioId), {
        method: "POST",
        json: { municipiIne: ine, districte, seccio, mesa: lletra.toUpperCase(), electors: electors ? Number(electors) : null, colegiId: colegiId || null, prioritaria },
      }),
    onSuccess: (mesa) => {
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
      success(`Mesa ${mesa.codi} afegida`);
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
      titol="Nova mesa"
      descripcio="Codi oficial: província + municipi (INE) + districte + secció + lletra."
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
        <Camp etiqueta="Municipi" obligatori error={intent ? errors.ine : null}>
          {(p) => <SelectorMunicipi id={p.id} valor={ine} onChange={(v) => (setIne(v), setColegiId(""))} describedBy={p["aria-describedby"]} />}
        </Camp>
        <div className="grid grid-cols-3 gap-10">
          <Camp etiqueta="Districte" obligatori error={intent ? errors.districte : null}>
            {(p) => <input {...p} inputMode="numeric" maxLength={2} value={districte} onChange={(e) => setDistricte(e.target.value.replace(/\D/g, ""))} />}
          </Camp>
          <Camp etiqueta="Secció" obligatori error={intent ? errors.seccio : null}>
            {(p) => <input {...p} inputMode="numeric" maxLength={3} value={seccio} onChange={(e) => setSeccio(e.target.value.replace(/\D/g, ""))} />}
          </Camp>
          <Camp etiqueta="Mesa" obligatori error={intent ? errors.lletra : null}>
            {(p) => <input {...p} maxLength={1} value={lletra} onChange={(e) => setLletra(e.target.value.toUpperCase())} />}
          </Camp>
        </div>
        <Camp etiqueta="Electors" error={errors.electors}>
          {(p) => <input {...p} inputMode="numeric" value={electors} onChange={(e) => setElectors(e.target.value.replace(/\D/g, ""))} />}
        </Camp>
        <Camp etiqueta="Col·legi" ajuda={ine && delMunicipi.length === 0 ? "Aquest municipi encara no té col·legis." : undefined}>
          {(p) => (
            <select {...p} value={colegiId} onChange={(e) => setColegiId(e.target.value)} disabled={!ine}>
              <option value="">Sense col·legi</option>
              {delMunicipi.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <div className="rounded-small border border-border p-12">
          <Interruptor actiu={prioritaria} onChange={setPrioritaria} etiqueta="Mesa prioritària" descripcio="Es mostra primer a la cobertura i genera alertes si queda sense interventor." />
        </div>
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
      </div>
    </Dialeg>
  );
}
