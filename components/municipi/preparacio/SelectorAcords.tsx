"use client";

/**
 * Acords de la Junta de Govern Local del dossier, agrupats per sessió.
 * Diàleg per afegir-ne (interval de dates + filtre de text) i «els del darrer mes».
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Check, Gavel, Plus, RotateCcw, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, Modal, SearchInput, controlCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { RellevanciaPips, eurosCurts } from "@/components/municipi/decrets/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { categoriaAcordInfo } from "@/lib/municipi-juntes";
import type { AcordSeleccionat, PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { errorText, prepFetch, prepKey, useAutoseleccio, usePatchPreparacio } from "./usePreparacio";
import { intervalDefecte } from "./SelectorDecrets";
import { Confirmacio, dataCurta } from "./ui";

interface AcordLlista {
  id: string;
  juntaId: string;
  ordre: number | null;
  expedient: string | null;
  titol: string;
  resum: string | null;
  categoria: string | null;
  importTotal: number | null;
  rellevancia: number | null;
  juntaNumero: string | null;
  data: string;
}

interface Sessio<T> {
  juntaId: string;
  numero: string | null;
  data: string;
  acords: T[];
}

function perSessio<T extends { juntaId: string; juntaNumero: string | null; data: string }>(items: T[]): Sessio<T>[] {
  const m = new Map<string, Sessio<T>>();
  for (const a of items) {
    const s = m.get(a.juntaId) ?? { juntaId: a.juntaId, numero: a.juntaNumero, data: a.data, acords: [] };
    s.acords.push(a);
    m.set(a.juntaId, s);
  }
  return Array.from(m.values()).sort((a, b) => b.data.localeCompare(a.data));
}

function nomSessio(s: { numero: string | null; data: string }): string {
  return `JGL${s.numero ? ` núm. ${s.numero}` : ""} · ${dataCurta(s.data)}`;
}

export function CategoriaAcord({ categoria }: { categoria: string | null }) {
  if (!categoria) return null;
  const c = categoriaAcordInfo(categoria);
  return (
    <span className="inline-flex items-center gap-5 rounded-pill border border-border bg-surface text-[10px] px-6 py-[1px] font-semibold text-text-primary whitespace-nowrap">
      <span className="w-[7px] h-[7px] rounded-full shrink-0" style={{ background: c.color }} aria-hidden />
      {c.label}
    </span>
  );
}

/** juntaIds coherents amb els acords seleccionats (es conserven les sessions sense acords) */
function juntesDe(p: PreparacioDetall, acords: { juntaId: string }[]): string[] {
  const ambAcords = new Set(p.acords.map((a) => a.juntaId));
  const buides = p.juntaIds.filter((j) => !ambAcords.has(j));
  return Array.from(new Set([...buides, ...acords.map((a) => a.juntaId)]));
}

export function SelectorAcords({ p, potEditar }: { p: PreparacioDetall; potEditar: boolean }) {
  const { basePath, can } = useMunicipi();
  const toast = useToast();
  const patch = usePatchPreparacio(p.id);
  const auto = useAutoseleccio(p.id);
  const [obert, setObert] = useState(false);
  const [confirmaBuidar, setConfirmaBuidar] = useState(false);
  const potJuntes = can("juntes");
  const potAfegir = potEditar && potJuntes;
  const sessions = useMemo(() => perSessio(p.acords), [p.acords]);
  const importTotal = p.acords.reduce((s, a) => s + (a.importTotal ?? 0), 0);

  const desaAcords = (resta: AcordSeleccionat[]) =>
    patch.mutate(
      { acordIds: resta.map((a) => a.id), juntaIds: juntesDe(p, resta) },
      { onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) }
    );

  const darrerMes = () =>
    auto.mutate(
      { dies: 31, decrets: false, juntes: true },
      {
        onSuccess: (r) => {
          const nous = r.acords.length - p.acords.length;
          toast.success(nous > 0 ? `${nous} ${nous === 1 ? "acord afegit" : "acords afegits"}` : "No hi ha acords nous en aquest període");
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );

  return (
    <Seccio
      id="materials-acords"
      titol="Junta de Govern Local"
      icon={<Gavel size={14} />}
      n={p.acords.length}
      subtitol={
        p.acords.length
          ? `${p.acords.length.toLocaleString("ca-ES")} acords de ${sessions.length} ${sessions.length === 1 ? "sessió" : "sessions"} · ${eurosCurts(importTotal)}`
          : "Els acords de la JGL completen la fiscalització de la gestió del govern."
      }
      dreta={
        potAfegir ? (
          <div className="flex flex-wrap gap-6">
            <ActionButton size="sm" variant="secondary" onClick={darrerMes} loading={auto.isPending}>
              <CalendarRange size={12} aria-hidden /> Els del darrer mes
            </ActionButton>
            <ActionButton size="sm" onClick={() => setObert(true)}>
              <Plus size={12} aria-hidden /> Afegeix
            </ActionButton>
          </div>
        ) : undefined
      }
    >
      {!potJuntes && potEditar && (
        <p className="text-[12px] text-text-secondary mb-10">El teu rol no permet consultar la Junta de Govern: no hi pots afegir acords.</p>
      )}
      {p.acords.length === 0 ? (
        <div className="rounded-small border border-dashed border-border px-14 py-16 text-center">
          <p className="text-[12px] text-text-secondary">Encara no hi ha cap acord seleccionat.</p>
          {potAfegir && (
            <ActionButton size="sm" variant="secondary" className="mt-10" onClick={darrerMes} loading={auto.isPending}>
              <CalendarRange size={12} aria-hidden /> Afegeix els del darrer mes
            </ActionButton>
          )}
        </div>
      ) : (
        <div className="space-y-10">
          {sessions.map((s) => (
            <section key={s.juntaId} aria-label={nomSessio(s)} className="rounded-small border border-border overflow-hidden">
              <header className="flex items-center gap-8 px-10 py-6 bg-background border-b border-border">
                <Link
                  href={`${basePath}/juntes/${encodeURIComponent(s.juntaId)}`}
                  className="flex-1 min-w-0 text-[12px] font-semibold text-text-primary hover:text-brand truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
                >
                  {nomSessio(s)}
                </Link>
                <span className="text-[11px] text-text-tertiary tabular-nums shrink-0">
                  {s.acords.length} {s.acords.length === 1 ? "acord" : "acords"}
                </span>
                {potEditar && (
                  <IconButton
                    label={`Treu tota la sessió ${nomSessio(s)}`}
                    size={28}
                    onClick={() => desaAcords(p.acords.filter((a) => a.juntaId !== s.juntaId))}
                    disabled={patch.isPending}
                  >
                    <X size={13} />
                  </IconButton>
                )}
              </header>
              <ul className="divide-y divide-border">
                {s.acords.map((a) => (
                  <li key={a.id} className="flex items-start gap-8 px-10 py-6">
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] text-text-primary leading-snug line-clamp-2">{a.titol}</p>
                      <p className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-3 text-[11px] text-text-tertiary">
                        <CategoriaAcord categoria={a.categoria} />
                        {a.expedient && <span>Exp. {a.expedient}</span>}
                        {a.importTotal ? <span className="font-semibold text-text-primary tabular-nums">{eurosCurts(a.importTotal)}</span> : null}
                        <RellevanciaPips valor={a.rellevancia} />
                      </p>
                    </div>
                    {potEditar && (
                      <IconButton label={`Treu l'acord «${a.titol.slice(0, 60)}»`} size={32} onClick={() => desaAcords(p.acords.filter((x) => x.id !== a.id))} disabled={patch.isPending}>
                        <X size={14} />
                      </IconButton>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {potEditar && (
            <div className="flex">
              <ActionButton size="sm" variant="ghost" className="ml-auto text-rose-700 hover:text-rose-800 hover:bg-rose-50" onClick={() => setConfirmaBuidar(true)}>
                Treu-los tots
              </ActionButton>
            </div>
          )}
        </div>
      )}

      {potAfegir && <AfegirAcords open={obert} onClose={() => setObert(false)} p={p} />}
      <Confirmacio
        open={confirmaBuidar}
        onClose={() => setConfirmaBuidar(false)}
        titol="Treure tots els acords?"
        text={<>Es trauran els {p.acords.length.toLocaleString("ca-ES")} acords de la JGL del dossier. No s&apos;esborren de Clio.</>}
        accio="Treu-los tots"
        loading={patch.isPending}
        onConfirm={() => patch.mutate({ acordIds: [], juntaIds: [] }, { onSuccess: () => setConfirmaBuidar(false), onError: (e) => toast.error(errorText(e)) })}
      />
    </Seccio>
  );
}

function AfegirAcords({ open, onClose, p }: { open: boolean; onClose: () => void; p: PreparacioDetall }) {
  const { slug, apiBase } = useMunicipi();
  const toast = useToast();
  const patch = usePatchPreparacio(p.id);
  const defecte = intervalDefecte(p.dataPle, 62);
  const [desde, setDesde] = useState(defecte.desde);
  const [fins, setFins] = useState(intervalDefecte(p.dataPle).fins);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const jaHi = useMemo(() => new Set(p.acordIds), [p.acordIds]);

  const consulta = useQuery({
    queryKey: prepKey(slug, "selector-acords", desde, fins),
    queryFn: () => {
      const sp = new URLSearchParams();
      if (desde) sp.set("desde", desde);
      if (fins) sp.set("fins", fins);
      return prepFetch<{ items: AcordLlista[] }>(`${apiBase}/juntes/acords?${sp}`).then((r) => r.items);
    },
    enabled: open,
  });

  const filtrats = useMemo(() => {
    const t = q.trim().toLowerCase();
    const items = consulta.data ?? [];
    return t ? items.filter((a) => `${a.titol} ${a.expedient ?? ""} ${a.resum ?? ""}`.toLowerCase().includes(t)) : items;
  }, [consulta.data, q]);
  const sessions = useMemo(() => perSessio(filtrats), [filtrats]);
  const perId = useMemo(() => new Map((consulta.data ?? []).map((a) => [a.id, a])), [consulta.data]);

  const commuta = (ids: string[], on: boolean) =>
    setSel((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  const afegeix = () => {
    const nous = Array.from(sel).map((id) => perId.get(id)).filter((a): a is AcordLlista => !!a);
    const acordIds = Array.from(new Set([...p.acordIds, ...nous.map((a) => a.id)]));
    const juntaIds = Array.from(new Set([...p.juntaIds, ...nous.map((a) => a.juntaId)]));
    patch.mutate(
      { acordIds, juntaIds },
      {
        onSuccess: () => {
          toast.success(nous.length === 1 ? "Acord afegit" : `${nous.length} acords afegits`);
          setSel(new Set());
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );
  };

  return (
    <Modal open={open} onClose={onClose} title="Afegeix acords de la Junta de Govern" subtitle="Tria'ls per sessió o un per un." width={720}>
      <div className="space-y-10">
        <div className="grid grid-cols-2 gap-10">
          <Field label="Des de">
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={controlCls} />
          </Field>
          <Field label="Fins a">
            <input type="date" value={fins} onChange={(e) => setFins(e.target.value)} className={controlCls} />
          </Field>
        </div>
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtra per títol o expedient…" aria-label="Filtra els acords" />
        <p className="text-[12px] text-text-secondary" aria-live="polite">
          {consulta.isLoading
            ? "Carregant els acords…"
            : consulta.data
              ? `${filtrats.length.toLocaleString("ca-ES")} acords en ${sessions.length} ${sessions.length === 1 ? "sessió" : "sessions"}`
              : ""}
        </p>

        {consulta.isError ? (
          <div role="alert" className="rounded-small border border-red-200 bg-red-50 p-12 flex flex-wrap items-center gap-10">
            <p className="flex-1 text-[12px] text-red-800">{errorText(consulta.error)}</p>
            <ActionButton size="sm" variant="secondary" onClick={() => consulta.refetch()}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
          </div>
        ) : consulta.isLoading ? (
          <div className="space-y-6" aria-busy="true">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[52px] w-full" />
            ))}
          </div>
        ) : sessions.length === 0 ? (
          <p className="text-[12px] text-text-tertiary py-20 text-center">No hi ha acords en aquest període. Prova d&apos;ampliar les dates.</p>
        ) : (
          <div className="space-y-8 max-h-[50vh] overflow-y-auto pr-2">
            {sessions.map((s) => {
              const nous = s.acords.filter((a) => !jaHi.has(a.id));
              const tots = nous.length > 0 && nous.every((a) => sel.has(a.id));
              return (
                <section key={s.juntaId} aria-label={nomSessio(s)} className="rounded-small border border-border overflow-hidden">
                  <header className="flex items-center gap-8 px-10 py-4 bg-background border-b border-border">
                    <p className="flex-1 min-w-0 text-[12px] font-semibold text-text-primary truncate">{nomSessio(s)}</p>
                    {nous.length > 0 ? (
                      <ActionButton size="sm" variant="ghost" onClick={() => commuta(nous.map((a) => a.id), !tots)}>
                        {tots ? "Desmarca la sessió" : `Tota la sessió (${nous.length})`}
                      </ActionButton>
                    ) : (
                      <span className="inline-flex items-center gap-3 text-[11px] text-emerald-700 font-semibold py-6">
                        <Check size={11} aria-hidden /> Ja afegida
                      </span>
                    )}
                  </header>
                  <ul className="divide-y divide-border">
                    {s.acords.map((a) => {
                      const ja = jaHi.has(a.id);
                      return (
                        <li key={a.id}>
                          <label className={`flex items-start gap-10 px-10 py-6 ${ja ? "opacity-60" : "cursor-pointer hover:bg-background"}`}>
                            <input
                              type="checkbox"
                              checked={ja || sel.has(a.id)}
                              disabled={ja}
                              onChange={(e) => commuta([a.id], e.target.checked)}
                              className="mt-2 w-[16px] h-[16px] accent-[#0f4c81] shrink-0"
                            />
                            <span className="flex-1 min-w-0">
                              <span className="block text-[13px] text-text-primary leading-snug line-clamp-2">{a.titol}</span>
                              <span className="mt-3 flex flex-wrap items-center gap-x-8 gap-y-3 text-[11px] text-text-tertiary">
                                <CategoriaAcord categoria={a.categoria} />
                                {a.expedient && <span>Exp. {a.expedient}</span>}
                                {a.importTotal ? <span className="font-semibold text-text-primary tabular-nums">{eurosCurts(a.importTotal)}</span> : null}
                                <RellevanciaPips valor={a.rellevancia} />
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}

        <div className="sticky bottom-0 -mx-20 -mb-18 px-20 py-12 bg-surface/95 backdrop-blur-sm border-t border-border flex flex-col-reverse sm:flex-row sm:items-center gap-8">
          <p className="text-[12px] text-text-secondary sm:flex-1" aria-live="polite">
            {sel.size ? `${sel.size} ${sel.size === 1 ? "acord seleccionat" : "acords seleccionats"}` : "Marca els acords que vulguis afegir"}
          </p>
          <ActionButton variant="secondary" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton onClick={afegeix} disabled={!sel.size} loading={patch.isPending}>
            <Plus size={14} aria-hidden /> Afegeix{sel.size ? ` ${sel.size}` : ""}
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}
