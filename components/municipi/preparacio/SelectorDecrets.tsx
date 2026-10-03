"use client";

/**
 * Decrets d'Alcaldia del dossier: llista dels seleccionats i diàleg per
 * afegir-ne (cerca + interval de dates), o «els del darrer mes» d'un cop.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { AlertTriangle, CalendarRange, Check, Plus, RotateCcw, ScrollText, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, Modal, SearchInput, controlCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { CategoriaBadge, RellevanciaPips, eurosCurts } from "@/components/municipi/decrets/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import type { PreparacioDetall } from "@/lib/municipi-preparacio-api";
import { errorText, prepFetch, prepKey, useAutoseleccio, usePatchPreparacio } from "./usePreparacio";
import { Confirmacio, dataCurta } from "./ui";

interface DecretLlista {
  id: string;
  titol: string;
  numero: string | null;
  data: string;
  categoria: string | null;
  importTotal: number | null;
  rellevancia: number | null;
  resum: string | null;
  numAlertes?: number | null;
}

/** Interval per defecte: el mes anterior al ple (o a avui) */
export function intervalDefecte(dataPle: string | null, dies = 31): { desde: string; fins: string } {
  const fins = dataPle ? new Date(`${dataPle.slice(0, 10)}T00:00:00`) : new Date();
  const desde = new Date(fins.getTime() - dies * 86_400_000);
  const f = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { desde: f(desde), fins: f(fins) };
}

const VISIBLES = 8;

export function SelectorDecrets({ p, potEditar }: { p: PreparacioDetall; potEditar: boolean }) {
  const { basePath, can } = useMunicipi();
  const toast = useToast();
  const patch = usePatchPreparacio(p.id);
  const auto = useAutoseleccio(p.id);
  const [obert, setObert] = useState(false);
  const [tots, setTots] = useState(false);
  const [filtre, setFiltre] = useState("");
  const [confirmaBuidar, setConfirmaBuidar] = useState(false);
  const potDecrets = can("decrets");
  const potAfegir = potEditar && potDecrets;

  const filtrats = useMemo(() => {
    const q = filtre.trim().toLowerCase();
    return q ? p.decrets.filter((d) => `${d.numero ?? ""} ${d.titol} ${d.resum ?? ""}`.toLowerCase().includes(q)) : p.decrets;
  }, [p.decrets, filtre]);
  const visibles = tots || filtre ? filtrats : filtrats.slice(0, VISIBLES);
  const importTotal = p.decrets.reduce((s, d) => s + (d.importTotal ?? 0), 0);

  const treu = (id: string) =>
    patch.mutate({ decretIds: p.decretIds.filter((x) => x !== id) }, { onError: (e) => toast.error(`No s'ha pogut treure: ${errorText(e)}`) });

  const darrerMes = () =>
    auto.mutate(
      { dies: 31, decrets: true, juntes: false },
      {
        onSuccess: (r) => {
          const nous = r.decrets.length - p.decrets.length;
          toast.success(nous > 0 ? `${nous} ${nous === 1 ? "decret afegit" : "decrets afegits"}` : "No hi ha decrets nous en aquest període");
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );

  return (
    <Seccio
      id="materials-decrets"
      titol="Decrets d'Alcaldia"
      icon={<ScrollText size={14} />}
      n={p.decrets.length}
      subtitol={
        p.decrets.length
          ? `${p.decrets.length.toLocaleString("ca-ES")} decrets · ${eurosCurts(importTotal)} en total`
          : "Els decrets del darrer mes són la base de la fiscalització."
      }
      dreta={
        potAfegir ? (
          <div className="flex flex-wrap gap-6">
            <ActionButton size="sm" variant="secondary" onClick={darrerMes} loading={auto.isPending} title={p.dataPle ? "Els 31 dies anteriors a la data del ple" : "Els darrers 31 dies"}>
              <CalendarRange size={12} aria-hidden /> Els del darrer mes
            </ActionButton>
            <ActionButton size="sm" onClick={() => setObert(true)}>
              <Plus size={12} aria-hidden /> Afegeix
            </ActionButton>
          </div>
        ) : undefined
      }
    >
      {!potDecrets && potEditar && (
        <p className="text-[12px] text-text-secondary mb-10">El teu rol no permet consultar els decrets: no en pots afegir, però la IA farà servir els que ja hi ha.</p>
      )}

      {p.decrets.length === 0 ? (
        <div className="rounded-small border border-dashed border-border px-14 py-16 text-center">
          <p className="text-[12px] text-text-secondary">Encara no hi ha cap decret seleccionat.</p>
          {potAfegir && (
            <ActionButton size="sm" variant="secondary" className="mt-10" onClick={darrerMes} loading={auto.isPending}>
              <CalendarRange size={12} aria-hidden /> Afegeix els del darrer mes
            </ActionButton>
          )}
        </div>
      ) : (
        <>
          {p.decrets.length > VISIBLES && (
            <SearchInput
              value={filtre}
              onChange={(e) => setFiltre(e.target.value)}
              placeholder="Filtra els decrets seleccionats…"
              aria-label="Filtra els decrets seleccionats"
              wrapperClassName="mb-10"
            />
          )}
          <ul className="divide-y divide-border border-y border-border -mx-14 sm:-mx-16">
            {visibles.map((d) => (
              <li key={d.id} className="flex items-start gap-10 px-14 sm:px-16 py-8">
                <div className="flex-1 min-w-0">
                  <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-tertiary">
                    <span className="font-semibold text-text-secondary tabular-nums">{d.numero ? `Decret ${d.numero}` : "Decret"}</span>
                    <span>{dataCurta(d.data)}</span>
                    {d.importTotal ? <span className="font-semibold text-text-primary tabular-nums">{eurosCurts(d.importTotal)}</span> : null}
                    <RellevanciaPips valor={d.rellevancia} />
                  </p>
                  <Link
                    href={`${basePath}/decrets/${encodeURIComponent(d.id)}`}
                    className="block text-[13px] text-text-primary leading-snug hover:text-brand hover:underline underline-offset-2 line-clamp-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-[4px]"
                  >
                    {d.titol}
                  </Link>
                  <div className="mt-4">
                    <CategoriaBadge categoria={d.categoria} size="sm" />
                  </div>
                </div>
                {potEditar && (
                  <IconButton label={`Treu el decret ${d.numero ?? d.titol}`} size={32} onClick={() => treu(d.id)} disabled={patch.isPending}>
                    <X size={14} />
                  </IconButton>
                )}
              </li>
            ))}
          </ul>
          {filtre && filtrats.length === 0 && <p className="text-[12px] text-text-tertiary pt-10">Cap decret seleccionat coincideix amb «{filtre}».</p>}
          <div className="flex flex-wrap items-center gap-8 pt-10">
            {!filtre && filtrats.length > VISIBLES && (
              <ActionButton size="sm" variant="ghost" onClick={() => setTots((t) => !t)}>
                {tots ? "Mostra'n menys" : `Mostra'ls tots (${filtrats.length.toLocaleString("ca-ES")})`}
              </ActionButton>
            )}
            {potEditar && (
              <ActionButton size="sm" variant="ghost" className="ml-auto text-rose-700 hover:text-rose-800 hover:bg-rose-50" onClick={() => setConfirmaBuidar(true)}>
                Treu-los tots
              </ActionButton>
            )}
          </div>
        </>
      )}

      {potAfegir && <AfegirDecrets open={obert} onClose={() => setObert(false)} p={p} />}
      <Confirmacio
        open={confirmaBuidar}
        onClose={() => setConfirmaBuidar(false)}
        titol="Treure tots els decrets?"
        text={<>Es trauran els {p.decrets.length.toLocaleString("ca-ES")} decrets del dossier. Els decrets no s&apos;esborren de Clio.</>}
        accio="Treu-los tots"
        loading={patch.isPending}
        onConfirm={() =>
          patch.mutate({ decretIds: [] }, { onSuccess: () => setConfirmaBuidar(false), onError: (e) => toast.error(errorText(e)) })
        }
      />
    </Seccio>
  );
}

function AfegirDecrets({ open, onClose, p }: { open: boolean; onClose: () => void; p: PreparacioDetall }) {
  const { slug, apiBase } = useMunicipi();
  const toast = useToast();
  const patch = usePatchPreparacio(p.id);
  const defecte = intervalDefecte(p.dataPle);
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  const [desde, setDesde] = useState(defecte.desde);
  const [fins, setFins] = useState(defecte.fins);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const jaHi = useMemo(() => new Set(p.decretIds), [p.decretIds]);

  useEffect(() => {
    const t = window.setTimeout(() => setQDeb(q.trim()), 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const consulta = useInfiniteQuery({
    queryKey: prepKey(slug, "selector-decrets", qDeb, desde, fins),
    queryFn: ({ pageParam }) => {
      const sp = new URLSearchParams({ limit: "50" });
      if (qDeb) sp.set("q", qDeb);
      if (desde) sp.set("desde", desde);
      if (fins) sp.set("fins", fins);
      if (pageParam) sp.set("cursor", pageParam);
      return prepFetch<{ items: DecretLlista[]; nextCursor: string | null; total: number | null }>(`${apiBase}/decrets?${sp}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
    enabled: open,
  });

  const items = consulta.data?.pages.flatMap((pg) => pg.items) ?? [];
  const total = consulta.data?.pages[0]?.total ?? null;
  const nous = items.filter((d) => !jaHi.has(d.id));
  const totsMarcats = nous.length > 0 && nous.every((d) => sel.has(d.id));

  const commuta = (id: string) =>
    setSel((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const afegeix = () => {
    const ids = Array.from(new Set([...p.decretIds, ...Array.from(sel)]));
    patch.mutate(
      { decretIds: ids },
      {
        onSuccess: () => {
          toast.success(sel.size === 1 ? "Decret afegit" : `${sel.size} decrets afegits`);
          setSel(new Set());
          onClose();
        },
        onError: (e) => toast.error(errorText(e)),
      }
    );
  };

  return (
    <Modal open={open} onClose={onClose} title="Afegeix decrets d'Alcaldia" subtitle="Cerca per títol, número o tema, i limita'ls per dates." width={720}>
      <div className="space-y-10">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca decrets…" aria-label="Cerca decrets" autoFocus />
        <div className="grid grid-cols-2 gap-10">
          <Field label="Des de">
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className={controlCls} />
          </Field>
          <Field label="Fins a">
            <input type="date" value={fins} onChange={(e) => setFins(e.target.value)} className={controlCls} />
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-8 min-h-[28px]">
          <p className="text-[12px] text-text-secondary flex-1" aria-live="polite">
            {consulta.isLoading ? "Cercant…" : total != null ? `${total.toLocaleString("ca-ES")} ${total === 1 ? "decret" : "decrets"} en aquest període` : ""}
          </p>
          {nous.length > 0 && (
            <ActionButton
              size="sm"
              variant="ghost"
              onClick={() =>
                setSel((s) => {
                  const n = new Set(s);
                  for (const d of nous) {
                    if (totsMarcats) n.delete(d.id);
                    else n.add(d.id);
                  }
                  return n;
                })
              }
            >
              {totsMarcats ? "Desmarca els visibles" : `Marca els visibles (${nous.length})`}
            </ActionButton>
          )}
        </div>

        {consulta.isError ? (
          <div role="alert" className="rounded-small border border-red-200 bg-red-50 p-12 flex flex-wrap items-center gap-10">
            <p className="flex-1 text-[12px] text-red-800">{errorText(consulta.error)}</p>
            <ActionButton size="sm" variant="secondary" onClick={() => consulta.refetch()}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
          </div>
        ) : consulta.isLoading ? (
          <div className="space-y-6" aria-busy="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-[52px] w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="text-[12px] text-text-tertiary py-20 text-center">Cap decret coincideix amb la cerca. Prova d&apos;ampliar les dates.</p>
        ) : (
          <ul className="divide-y divide-border rounded-small border border-border max-h-[50vh] overflow-y-auto">
            {items.map((d) => {
              const ja = jaHi.has(d.id);
              const on = ja || sel.has(d.id);
              return (
                <li key={d.id}>
                  <label className={`flex items-start gap-10 px-10 py-8 ${ja ? "opacity-60" : "cursor-pointer hover:bg-background"}`}>
                    <input
                      type="checkbox"
                      checked={on}
                      disabled={ja}
                      onChange={() => commuta(d.id)}
                      className="mt-2 w-[16px] h-[16px] accent-[#0f4c81] shrink-0"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[11px] text-text-tertiary">
                        <span className="font-semibold text-text-secondary">{d.numero ? `Decret ${d.numero}` : "Decret"}</span>
                        <span>{dataCurta(d.data)}</span>
                        {d.importTotal ? <span className="font-semibold text-text-primary tabular-nums">{eurosCurts(d.importTotal)}</span> : null}
                        {d.numAlertes ? (
                          <span className="inline-flex items-center gap-3 text-red-700 font-semibold">
                            <AlertTriangle size={10} aria-hidden /> {d.numAlertes}
                          </span>
                        ) : null}
                        {ja && (
                          <span className="inline-flex items-center gap-3 text-emerald-700 font-semibold">
                            <Check size={10} aria-hidden /> Ja afegit
                          </span>
                        )}
                      </span>
                      <span className="block text-[13px] text-text-primary leading-snug line-clamp-2">{d.titol}</span>
                      <span className="mt-3 flex flex-wrap items-center gap-6">
                        <CategoriaBadge categoria={d.categoria} size="sm" />
                        <RellevanciaPips valor={d.rellevancia} />
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
            {consulta.hasNextPage && (
              <li className="p-8 text-center">
                <ActionButton size="sm" variant="ghost" onClick={() => consulta.fetchNextPage()} loading={consulta.isFetchingNextPage}>
                  Carrega&apos;n més
                </ActionButton>
              </li>
            )}
          </ul>
        )}

        <div className="sticky bottom-0 -mx-20 -mb-18 px-20 py-12 bg-surface/95 backdrop-blur-sm border-t border-border flex flex-col-reverse sm:flex-row sm:items-center gap-8">
          <p className="text-[12px] text-text-secondary sm:flex-1" aria-live="polite">
            {sel.size ? `${sel.size} ${sel.size === 1 ? "decret seleccionat" : "decrets seleccionats"}` : "Marca els decrets que vulguis afegir"}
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
