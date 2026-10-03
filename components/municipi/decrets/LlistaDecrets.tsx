"use client";

/**
 * Llista de decrets amb filtres: text, categories (xips), només amb alertes,
 * rellevància mínima, estat de l'anàlisi IA i dates. Amb el permís «Eliminar
 * decrets», mode de selecció per esborrar-ne uns quants o tots els filtrats.
 */

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { CheckSquare, ChevronDown, ChevronRight, Landmark, Loader2, ScrollText, Search, Trash2, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, Modal } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { paramsFiltresDecrets, useMunicipiDecrets } from "@/lib/hooks";
import type { FiltresDecretsLlista, MunicipiDecretListItem } from "@/lib/types";
import { CATEGORIES_DECRET } from "@/lib/municipi-decrets-ia";
import { AlertesBadge, CategoriaBadge, eurosCurts, formatDia, RellevanciaPips } from "./ui";

const ESTATS_IA: { id: string; label: string }[] = [
  { id: "", label: "Qualsevol estat IA" },
  { id: "COMPLETAT", label: "Analitzats" },
  { id: "SENSE", label: "Sense analitzar" },
  { id: "PENDENT", label: "A la cua" },
  { id: "PROCESSANT", label: "Analitzant-se" },
  { id: "ERROR", label: "Amb error" },
];

const ctrl = "h-[34px] rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40";

export function LlistaDecrets({ filtres, onFiltres }: { filtres: FiltresDecretsLlista; onFiltres: (f: FiltresDecretsLlista) => void }) {
  const { slug, apiBase, can } = useMunicipi();
  const queryClient = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const potEliminar = can("decrets.eliminar", "EDIT");
  /** null = sense mode de selecció */
  const [seleccio, setSeleccio] = useState<Set<string> | null>(null);
  /** Tots els que compleixen els filtres (també els no carregats) */
  const [totsFiltrats, setTotsFiltrats] = useState(false);
  const [confirma, setConfirma] = useState(false);
  const [esborrant, setEsborrant] = useState(false);
  const [text, setText] = useState(filtres.q ?? "");
  const [mesFiltres, setMesFiltres] = useState(!!(filtres.desde || filtres.fins || filtres.iaEstat || filtres.rellevanciaMin));

  // Cerca de text amb retard (no una petició per tecla)
  useEffect(() => {
    const t = setTimeout(() => {
      if ((filtres.q ?? "") !== text.trim()) onFiltres({ ...filtres, q: text.trim() || undefined });
    }, 350);
    return () => clearTimeout(t);
  }, [text, filtres, onFiltres]);

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useMunicipiDecrets(slug, filtres);
  const decrets = data?.pages?.flatMap((p) => p.items) || [];
  const total = data?.pages?.[0]?.total;
  const cats = new Set(filtres.categories ?? []);
  const hiHaFiltres = !!(filtres.q || filtres.categories?.length || filtres.alerta || filtres.rellevanciaMin || filtres.iaEstat || filtres.desde || filtres.fins);

  // Canviar els filtres buida la selecció (els decrets visibles ja no són els mateixos)
  useEffect(() => {
    setSeleccio((s) => (s ? new Set() : s));
    setTotsFiltrats(false);
  }, [filtres]);

  const nSeleccionats = totsFiltrats ? total ?? 0 : seleccio?.size ?? 0;
  const totsCarregatsMarcats = decrets.length > 0 && decrets.every((d) => seleccio?.has(d.id));

  const surtSeleccio = () => {
    setSeleccio(null);
    setTotsFiltrats(false);
    setConfirma(false);
  };

  const commuta = (id: string) => {
    setTotsFiltrats(false);
    setSeleccio((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const commutaCarregats = () => {
    setTotsFiltrats(false);
    setSeleccio(totsCarregatsMarcats ? new Set() : new Set(decrets.map((d) => d.id)));
  };

  async function elimina() {
    setEsborrant(true);
    try {
      const body = totsFiltrats ? { filtres: paramsFiltresDecrets(filtres), esperats: total ?? 0 } : { ids: Array.from(seleccio ?? []) };
      const res = await fetch(`${apiBase}/decrets/eliminar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = (await res.json().catch(() => ({}))) as { eliminats?: number; error?: string };
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      toastSuccess(`${d.eliminats ?? 0} decret${d.eliminats === 1 ? "" : "s"} eliminat${d.eliminats === 1 ? "" : "s"}`);
      surtSeleccio();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'han pogut eliminar els decrets");
      setConfirma(false);
    } finally {
      setEsborrant(false);
      queryClient.invalidateQueries({ queryKey: ["municipi-decrets", slug] });
      queryClient.invalidateQueries({ queryKey: ["municipi-decrets-ia", slug] });
      queryClient.invalidateQueries({ queryKey: ["municipi-decrets-stats", slug] });
    }
  }

  const toggleCat = (id: string) => {
    const n = new Set(cats);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onFiltres({ ...filtres, categories: Array.from(n) });
  };

  return (
    <div className="space-y-12">
      {/* ─── Filtres ─────────────────────────────────────────────────────── */}
      <div className="space-y-10 rounded-card border border-border bg-surface shadow-card p-12">
        <div className="flex flex-wrap items-center gap-8">
          <label className="relative flex-1 min-w-[200px]">
            <span className="sr-only">Cerca per títol, número o resum</span>
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Títol, número, resum o etiqueta…" className={`${ctrl} w-full pl-32`} />
          </label>
          <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
            <input
              type="checkbox"
              checked={!!filtres.alerta}
              onChange={(e) => onFiltres({ ...filtres, alerta: e.target.checked || undefined })}
              className="w-[15px] h-[15px] accent-red-600"
            />
            Només amb alertes
          </label>
          <button
            type="button"
            onClick={() => setMesFiltres((v) => !v)}
            aria-expanded={mesFiltres}
            className="inline-flex items-center gap-4 text-[12px] font-medium text-text-secondary hover:text-text-primary"
          >
            Més filtres <ChevronDown size={12} className={mesFiltres ? "rotate-180" : ""} aria-hidden />
          </button>
          {hiHaFiltres && (
            <button
              type="button"
              onClick={() => {
                setText("");
                onFiltres({});
              }}
              className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline"
            >
              <X size={12} aria-hidden /> Neteja
            </button>
          )}
        </div>

        {mesFiltres && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-8">
            <label className="text-[11px] text-text-secondary space-y-3">
              <span className="block font-semibold">Rellevància mínima</span>
              <select
                value={filtres.rellevanciaMin ?? ""}
                onChange={(e) => onFiltres({ ...filtres, rellevanciaMin: e.target.value ? Number(e.target.value) : undefined })}
                className={`${ctrl} w-full`}
              >
                <option value="">Qualsevol</option>
                {[2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>≥ {n}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] text-text-secondary space-y-3">
              <span className="block font-semibold">Estat IA</span>
              <select value={filtres.iaEstat ?? ""} onChange={(e) => onFiltres({ ...filtres, iaEstat: e.target.value || undefined })} className={`${ctrl} w-full`}>
                {ESTATS_IA.map((e) => (
                  <option key={e.id} value={e.id}>{e.label}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] text-text-secondary space-y-3">
              <span className="block font-semibold">Des de</span>
              <input type="date" value={filtres.desde ?? ""} onChange={(e) => onFiltres({ ...filtres, desde: e.target.value || undefined })} className={`${ctrl} w-full`} />
            </label>
            <label className="text-[11px] text-text-secondary space-y-3">
              <span className="block font-semibold">Fins a</span>
              <input type="date" value={filtres.fins ?? ""} onChange={(e) => onFiltres({ ...filtres, fins: e.target.value || undefined })} className={`${ctrl} w-full`} />
            </label>
          </div>
        )}

        <div className="-mx-12 px-12 overflow-x-auto hide-scrollbar">
          <div className="flex gap-6 w-max" role="group" aria-label="Categories">
            {CATEGORIES_DECRET.map((c) => {
              const on = cats.has(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleCat(c.id)}
                  className={`inline-flex items-center gap-5 h-[28px] px-10 rounded-pill border text-[11px] font-medium whitespace-nowrap transition-colors ${
                    on ? "border-slate-700 bg-slate-700 text-white" : "border-border bg-surface text-text-secondary hover:border-slate-300"
                  }`}
                >
                  <span className="w-[7px] h-[7px] rounded-full" style={{ background: c.color }} aria-hidden />
                  {c.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {total != null && (
        <div className="flex items-center gap-8 px-2 min-h-[28px]">
          <p className="flex-1 text-[12px] text-text-secondary" aria-live="polite">
            {total.toLocaleString("ca-ES")} {total === 1 ? "decret" : "decrets"}
            {hiHaFiltres ? " amb aquests filtres" : ""}
          </p>
          {potEliminar && !seleccio && total > 0 && (
            <ActionButton size="sm" variant="ghost" onClick={() => setSeleccio(new Set())}>
              <CheckSquare size={13} aria-hidden /> Selecciona
            </ActionButton>
          )}
        </div>
      )}

      {seleccio && (
        <div
          role="toolbar"
          aria-label="Decrets seleccionats"
          className="sticky top-[60px] z-20 flex flex-wrap items-center gap-8 rounded-card border border-border bg-surface shadow-card px-12 py-8"
        >
          <label className="inline-flex items-center gap-6 text-[12px] font-medium text-text-primary cursor-pointer select-none">
            <input type="checkbox" checked={totsFiltrats || totsCarregatsMarcats} onChange={commutaCarregats} className="w-[15px] h-[15px] accent-slate-700" />
            {totsFiltrats ? "Tots" : `Carregats (${decrets.length})`}
          </label>
          <span className="text-[12px] text-text-secondary tabular-nums" aria-live="polite">
            {nSeleccionats.toLocaleString("ca-ES")} seleccionat{nSeleccionats === 1 ? "" : "s"}
          </span>
          {total != null && total > decrets.length && !totsFiltrats && (
            <button type="button" onClick={() => setTotsFiltrats(true)} className="text-[12px] font-medium text-brand hover:underline">
              Selecciona&apos;ls tots ({total.toLocaleString("ca-ES")}{hiHaFiltres ? " amb aquests filtres" : ""})
            </button>
          )}
          <span className="flex-1" />
          <ActionButton size="sm" variant="danger" onClick={() => setConfirma(true)} disabled={!nSeleccionats}>
            <Trash2 size={13} aria-hidden /> Elimina{nSeleccionats ? ` (${nSeleccionats.toLocaleString("ca-ES")})` : ""}
          </ActionButton>
          <ActionButton size="sm" variant="ghost" onClick={surtSeleccio}>
            <X size={12} aria-hidden /> Cancel·la
          </ActionButton>
        </div>
      )}

      <Modal
        open={confirma}
        onClose={() => !esborrant && setConfirma(false)}
        title={`Vols eliminar ${nSeleccionats.toLocaleString("ca-ES")} decret${nSeleccionats === 1 ? "" : "s"}?`}
        subtitle={totsFiltrats ? (hiHaFiltres ? "Tots els decrets que compleixen els filtres actuals" : "Tots els decrets del municipi") : undefined}
        width={440}
      >
        <p className="text-[13px] text-text-secondary leading-relaxed">
          S&apos;esborraran el text, l&apos;anàlisi IA i l&apos;anàlisi de l&apos;Analista. Les targetes del tauler vinculades es conservaran, però sense el vincle. Aquesta acció no es pot desfer.
        </p>
        <div className="flex flex-wrap justify-end gap-8 mt-16">
          <ActionButton variant="secondary" onClick={() => setConfirma(false)} disabled={esborrant}>
            Cancel·la
          </ActionButton>
          <ActionButton variant="danger" onClick={() => void elimina()} loading={esborrant}>
            {!esborrant && <Trash2 size={13} aria-hidden />} Elimina
          </ActionButton>
        </div>
      </Modal>

      {/* ─── Llista ─────────────────────────────────────────────────────── */}
      {isLoading ? (
        <div className="space-y-10"><CardSkeleton /><CardSkeleton /><CardSkeleton /></div>
      ) : decrets.length > 0 ? (
        <div className="space-y-10">
          {decrets.map((d) => (
            <DecretCard
              key={d.id}
              decret={d}
              seleccio={seleccio ? { marcat: totsFiltrats || seleccio.has(d.id), commuta: () => commuta(d.id) } : undefined}
            />
          ))}
          {hasNextPage && (
            <button
              onClick={() => fetchNextPage()}
              disabled={isFetchingNextPage}
              className="w-full py-12 text-[13px] font-medium text-text-secondary hover:text-slate-700 border border-border hover:border-slate-300 rounded-card bg-surface hover:bg-slate-50 transition-all disabled:opacity-50 flex items-center justify-center gap-6"
            >
              {isFetchingNextPage ? <><Loader2 size={12} className="animate-spin" />Carregant...</> : <>Carregar més <ChevronDown size={12} /></>}
            </button>
          )}
        </div>
      ) : (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<ScrollText size={20} />}
          title={hiHaFiltres ? "Cap decret amb aquests filtres" : "Cap decret importat"}
          text={hiHaFiltres ? "Prova de treure algun filtre." : can("decrets", "EDIT") ? "Importa decrets des de la pestanya «Importa i IA»." : "Encara no s'ha importat cap decret en aquest municipi."}
        />
      )}
    </div>
  );
}

const ESTAT_IA_CHIP: Record<string, { label: string; cls: string }> = {
  PENDENT: { label: "A la cua", cls: "border-sky-200 text-sky-800 bg-sky-50" },
  PROCESSANT: { label: "Analitzant…", cls: "border-sky-200 text-sky-800 bg-sky-50" },
  ERROR: { label: "Error IA", cls: "border-red-200 text-red-700 bg-red-50" },
};

function DecretCard({ decret, seleccio }: { decret: MunicipiDecretListItem; seleccio?: { marcat: boolean; commuta: () => void } }) {
  const { basePath } = useMunicipi();
  const estat = decret.iaEstat ? ESTAT_IA_CHIP[decret.iaEstat] : null;
  const cls = "group flex items-start gap-14 p-14 sm:p-16 rounded-card border bg-surface shadow-card hover:shadow-card-hover hover:border-slate-300 transition-all";

  // En mode de selecció la targeta sencera marca/desmarca (no navega)
  if (seleccio) {
    return (
      <label className={`${cls} cursor-pointer ${seleccio.marcat ? "border-slate-500 ring-1 ring-slate-500" : "border-border"}`}>
        <input
          type="checkbox"
          checked={seleccio.marcat}
          onChange={seleccio.commuta}
          aria-label={`Selecciona ${decret.numero ? `el decret ${decret.numero}` : "el decret"}: ${decret.titol}`}
          className="mt-[3px] w-[16px] h-[16px] shrink-0 accent-slate-700"
        />
        <ContingutTargeta decret={decret} estat={estat} />
      </label>
    );
  }

  return (
    <Link href={`${basePath}/decrets/${decret.id}`} className={`${cls} border-border hover:-translate-y-[1px]`}>
      <ContingutTargeta decret={decret} estat={estat} />
      <ChevronRight size={16} className="self-center text-text-tertiary group-hover:text-brand group-hover:translate-x-[2px] transition-all shrink-0" aria-hidden />
    </Link>
  );
}

function ContingutTargeta({ decret, estat }: { decret: MunicipiDecretListItem; estat: { label: string; cls: string } | null }) {
  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center gap-6 mb-6 flex-wrap">
        <CategoriaBadge categoria={decret.categoria} size="sm" />
        {decret.numero && (
          <span className="text-[11px] font-semibold text-text-secondary tabular-nums bg-background px-6 py-[1px] rounded-[6px] border border-border">{decret.numero}</span>
        )}
        <AlertesBadge n={decret.numAlertes} />
        {estat && <span className={`text-[11px] font-semibold px-8 py-[1px] rounded-pill border ${estat.cls}`}>{estat.label}</span>}
        {!decret.iaEstat && !decret.processedAt && (
          <span className="flex items-center gap-4 text-[11px] font-semibold px-8 py-[1px] rounded-pill border border-amber-200 text-amber-800 bg-amber-50">
            <span className="w-[6px] h-[6px] rounded-full bg-amber-500" aria-hidden />
            Sense analitzar
          </span>
        )}
        <time className="text-[12px] text-text-secondary ml-auto tabular-nums whitespace-nowrap" dateTime={String(decret.data)}>{formatDia(decret.data)}</time>
      </div>
      <p className="text-[14px] font-semibold leading-snug text-text-primary group-hover:text-brand transition-colors">{decret.titol}</p>
      {decret.resum && <p className="text-[13px] text-text-secondary mt-6 leading-relaxed line-clamp-2">{decret.resum}</p>}
      <div className="flex items-center gap-12 mt-8 flex-wrap text-[12px] text-text-secondary">
        {decret.importTotal != null && <span className="font-semibold text-text-primary tabular-nums">{eurosCurts(decret.importTotal)}</span>}
        <RellevanciaPips valor={decret.rellevancia} />
        {decret.ajuntament && (
          <span className="inline-flex items-center gap-4 min-w-0 truncate"><Landmark size={11} aria-hidden />{decret.ajuntament}</span>
        )}
      </div>
    </div>
  );
}
