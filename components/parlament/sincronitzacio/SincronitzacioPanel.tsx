"use client";

/**
 * Sincronització de l'espai amb parlament.cat: fonts registrades
 * (lib/parlament-sync-fonts.ts) amb el darrer estat, recomptes i «Sincronitza
 * ara»; configuració (sincronització automàtica i terminis automàtics) i
 * historial d'execucions amb el registre de cadascuna.
 */

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, History, RefreshCw } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  ESTAT_SYNC_LABELS,
  TERMINIS_AUTO,
  TERMINIS_AUTO_LABELS,
  type ConfigSync,
  type EstatSync,
  type TerminisAuto,
} from "@/lib/parlament-sync-tipus";
import type { EstatFontDTO, ExecucioDTO } from "@/lib/parlament-sync";
import type { CarregaDTO } from "@/lib/parlament-sync-carrega-core";
import { CarregaCompleta } from "./CarregaCompleta";
import { TranscripcioIaPanel } from "./TranscripcioIaPanel";
import { useParlament } from "../ParlamentContext";
import { formatDia } from "../tauler/ui";
import {
  CardList, CardListItem, DataTable, Drawer, EmptyState, ErrorState, FilterSelect, PageHeader, SectionCard, SkeletonRows,
  StatusBadge, THead, Td, Th, Tr, type Tone,
} from "../ui";
import { SyncStatusPanel, type SyncFontStatus } from "../ui/viz";

interface DadesSync {
  legislatura: string | null;
  config: ConfigSync;
  fonts: EstatFontDTO[];
  historial: ExecucioDTO[];
  /** Càrrega completa (darrera o en curs); null si no n'hi ha hagut cap */
  carrega?: CarregaDTO | null;
}

export const TO_ESTAT: Record<EstatSync, Tone> = {
  EN_CURS: "progress",
  OK: "success",
  AMB_ERRORS: "warning",
  PARCIAL: "warning",
  ERROR: "danger",
  CANCELLADA: "neutral",
};

export function useSincronitzacio(apiBase: string, enabled = true) {
  return useQuery({
    queryKey: ["parlament-sync", apiBase],
    enabled,
    queryFn: async (): Promise<DadesSync> => {
      const r = await fetch(`${apiBase}/sincronitzacio?limit=40`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      return r.json();
    },
    refetchInterval: (q) => (q.state.data?.carrega?.actiu || q.state.data?.fonts.some((f) => f.enCurs) ? 4_000 : false),
  });
}

export function quanFa(iso: string | null): string {
  if (!iso) return "mai";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "ara mateix";
  if (s < 3600) return `fa ${Math.round(s / 60)} min`;
  if (s < 86_400) return `fa ${Math.round(s / 3600)} h`;
  return `fa ${Math.round(s / 86_400)} dies`;
}

function durada(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  return `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;
}

export function SincronitzacioPanel() {
  const { apiBase, can, pot } = useParlament();
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const potEditar = can("sincronitzacio", "EDIT");
  const q = useSincronitzacio(apiBase);
  const [fent, setFent] = useState<string | null>(null);
  const [obert, setObert] = useState<string | null>(null);
  const [filtreFont, setFiltreFont] = useState("");

  const d = q.data;
  const titolFont = (clau: string) => d?.fonts.find((f) => f.clau === clau)?.titol ?? clau;

  async function crida(clau: string, url: string, init: RequestInit, ok: string) {
    setFent(clau);
    try {
      const r = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      toastSuccess(ok);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut fer");
    } finally {
      setFent(null);
      qc.invalidateQueries({ queryKey: ["parlament-sync", apiBase] });
    }
  }

  const desaConfig = (canvi: Partial<ConfigSync>) =>
    crida("config", `${apiBase}/sincronitzacio`, { method: "PATCH", body: JSON.stringify(canvi) }, "Configuració desada");

  const historial = (d?.historial ?? []).filter((h) => !filtreFont || h.font === filtreFont);
  const fontsViz: SyncFontStatus[] = useMemo(
    () =>
      (d?.fonts ?? []).map((f) => {
        const exec = (d?.historial ?? []).filter((h) => h.font === f.clau);
        if (f.darrera && !exec.some((h) => h.id === f.darrera?.id)) exec.push(f.darrera);
        return {
          clau: f.clau,
          titol: f.titol,
          descripcio: f.descripcio,
          cadencia: f.cadencia,
          darreraCorrecta: f.darreraCorrecta,
          historial: exec.map((h) => ({
            id: h.id,
            inici: h.inici,
            fi: h.fi,
            estat: h.estat,
            duradaMs: h.durada,
            creats: h.creats,
            actualitzats: h.actualitzats,
            errors: h.errors,
            error: h.error,
          })),
        };
      }),
    [d?.fonts, d?.historial]
  );

  return (
    <div className="max-w-[1100px] space-y-16">
      <PageHeader
        title="Sincronització"
        icon={<RefreshCw size={18} />}
        subtitle="Fonts de dades públiques de parlament.cat que alimenten l'espai. Les automàtiques s'executen soles (cada hora o de matinada); les peticions al Parlament es limiten per servidor i es frenen soles si va carregat."
      />

      {q.isError ? (
        <ErrorState title="No s'ha pogut carregar l'estat de la sincronització" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !d ? (
        <SkeletonRows rows={3} avatar={false} />
      ) : (
        <>
          {!d.legislatura && (
            <ErrorState title="L'espai no té legislatura configurada" message="Configura-la a Configuració: les fonts la necessiten per saber què han de sincronitzar." />
          )}

          <CarregaCompleta
            carrega={d.carrega ?? null}
            potExecutar={potEditar}
            desactivat={!d.legislatura}
            fent={fent === "carrega"}
            onInicia={() => crida("carrega", `${apiBase}/sincronitzacio`, { method: "POST", body: JSON.stringify({ mode: "carrega" }) }, "Càrrega completa iniciada")}
            onAtura={() => crida("carrega", `${apiBase}/sincronitzacio`, { method: "POST", body: JSON.stringify({ mode: "atura-carrega" }) }, "Càrrega completa aturada")}
          />

          <SyncStatusPanel
            fonts={fontsViz}
            running={fent ? [fent] : []}
            runDisabled={!d.legislatura}
            onRun={
              potEditar
                ? (clau) => crida(clau, `${apiBase}/sincronitzacio`, { method: "POST", body: JSON.stringify({ font: clau }) }, `${titolFont(clau)}: sincronització llançada`)
                : undefined
            }
            onCancel={
              potEditar
                ? (clau) => {
                    const enCurs = d.fonts.find((f) => f.clau === clau)?.enCurs;
                    if (enCurs) crida(clau, `${apiBase}/sincronitzacio/${enCurs.id}`, { method: "DELETE" }, "Cancel·lació demanada");
                  }
                : undefined
            }
            onDetail={(clau) => {
              const darrera = d.fonts.find((f) => f.clau === clau)?.darrera;
              if (darrera) setObert(darrera.id);
            }}
          />

          <TranscripcioIaPanel apiBase={apiBase} potExecutar={potEditar} potGestionar={pot("configuracio.transcripcio_ia")} />

          <SectionCard title="Configuració" icon={<CalendarClock size={15} />} description="Afecta totes les fonts d'aquest espai.">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-16">
              <label className="flex items-start gap-10 text-[13px]">
                <input
                  type="checkbox"
                  className="mt-[3px] accent-brand"
                  checked={d.config.auto}
                  disabled={!potEditar || fent === "config"}
                  onChange={(e) => desaConfig({ auto: e.target.checked })}
                />
                <span>
                  <span className="font-medium text-text-primary">Sincronització automàtica</span>
                  <span className="block text-[12px] text-text-secondary">Executa les fonts horàries i diàries soles. Desactivada, només funciona «Sincronitza ara».</span>
                </span>
              </label>
              <div className="text-[13px]">
                <p className="font-medium text-text-primary mb-6">Terminis automàtics a l&apos;agenda</p>
                <FilterSelect
                  label="Terminis automàtics"
                  value={d.config.terminis}
                  onChange={(v) => potEditar && desaConfig({ terminis: v as TerminisAuto })}
                  className="w-full sm:w-[280px]"
                >
                  {TERMINIS_AUTO.map((t) => (
                    <option key={t} value={t} disabled={!potEditar}>{TERMINIS_AUTO_LABELS[t]}</option>
                  ))}
                </FilterSelect>
                <p className="text-[12px] text-text-secondary mt-6">
                  Els terminis de la tramitació («15 dies hàbils (del … al …)») es creen a l&apos;agenda de Clio i hi envien recordatoris.
                </p>
              </div>
            </div>
          </SectionCard>

          <section className="space-y-10" aria-labelledby="historial-titol">
            <div className="flex flex-wrap items-center gap-8">
              <h2 id="historial-titol" className="flex items-center gap-8 text-[15px] font-semibold text-text-primary">
                <History size={15} className="text-text-tertiary" aria-hidden /> Historial
              </h2>
              <FilterSelect label="Font" value={filtreFont} onChange={setFiltreFont} active={!!filtreFont} className="ml-auto">
                <option value="">Totes les fonts</option>
                {d.fonts.map((f) => <option key={f.clau} value={f.clau}>{f.titol}</option>)}
              </FilterSelect>
            </div>
            {historial.length === 0 ? (
              <EmptyState compact icon={<History size={16} />} title="Encara no hi ha cap execució" />
            ) : (
              <>
                <div className="hidden md:block">
                  <DataTable label="Historial de sincronitzacions">
                    <THead>
                      <tr>
                        <Th>Font</Th>
                        <Th>Inici</Th>
                        <Th>Durada</Th>
                        <Th>Estat</Th>
                        <Th align="right">Nous</Th>
                        <Th align="right">Actualitzats</Th>
                        <Th>Llançada per</Th>
                      </tr>
                    </THead>
                    <tbody>
                      {historial.map((h) => (
                        <Tr key={h.id} onActivate={() => setObert(h.id)} label={`${titolFont(h.font)}, ${formatDia(h.inici, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`}>
                          <Td className="font-medium">{titolFont(h.font)}</Td>
                          <Td className="whitespace-nowrap tabular-nums text-text-secondary">{formatDia(h.inici, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</Td>
                          <Td className="whitespace-nowrap tabular-nums text-text-secondary">{durada(h.durada)}</Td>
                          <Td>
                            <StatusBadge tone={TO_ESTAT[h.estat]} dot={h.estat === "EN_CURS"}>{ESTAT_SYNC_LABELS[h.estat]}</StatusBadge>
                            {h.errors.length > 0 && <span className="ml-6 text-[11px] text-amber-700">{h.errors.length} avisos</span>}
                          </Td>
                          <Td align="right" className="tabular-nums">{h.creats.toLocaleString("ca-ES")}</Td>
                          <Td align="right" className="tabular-nums">{h.actualitzats.toLocaleString("ca-ES")}</Td>
                          <Td className="text-text-secondary">{h.disparadaPer?.tipus === "USUARI" ? h.disparadaPer.nom ?? "Usuari" : "Automàtica"}</Td>
                        </Tr>
                      ))}
                    </tbody>
                  </DataTable>
                </div>
                <div className="md:hidden">
                  <CardList label="Historial de sincronitzacions">
                    {historial.map((h) => (
                      <CardListItem key={h.id} onActivate={() => setObert(h.id)}>
                        <span className="flex items-center gap-8">
                          <span className="text-[13px] font-medium text-text-primary flex-1 min-w-0 truncate">{titolFont(h.font)}</span>
                          <StatusBadge tone={TO_ESTAT[h.estat]}>{ESTAT_SYNC_LABELS[h.estat]}</StatusBadge>
                        </span>
                        <span className="block text-[12px] text-text-secondary mt-4 tabular-nums">
                          {formatDia(h.inici, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {h.creats} nous · {h.actualitzats} actualitzats
                        </span>
                      </CardListItem>
                    ))}
                  </CardList>
                </div>
              </>
            )}
          </section>
        </>
      )}

      <DetallExecucio id={obert} apiBase={apiBase} titolFont={titolFont} onClose={() => setObert(null)} />
    </div>
  );
}

function DetallExecucio({ id, apiBase, titolFont, onClose }: { id: string | null; apiBase: string; titolFont: (c: string) => string; onClose: () => void }) {
  const q = useQuery({
    queryKey: ["parlament-sync-execucio", apiBase, id],
    enabled: !!id,
    refetchInterval: (s) => (s.state.data?.estat === "EN_CURS" ? 4_000 : false),
    queryFn: async (): Promise<ExecucioDTO> => {
      const r = await fetch(`${apiBase}/sincronitzacio/${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error(`Error ${r.status}`);
      return r.json();
    },
  });
  const e = q.data;
  return (
    <Drawer
      open={!!id}
      onClose={onClose}
      label="Detall de l'execució"
      width={560}
      header={
        <div className="px-20 py-14 pr-56">
          <p className="text-[15px] font-semibold text-text-primary">{e ? titolFont(e.font) : "Execució"}</p>
          {e && (
            <p className="text-[12px] text-text-secondary mt-2 flex flex-wrap items-center gap-6">
              <StatusBadge tone={TO_ESTAT[e.estat]} dot={e.estat === "EN_CURS"}>{ESTAT_SYNC_LABELS[e.estat]}</StatusBadge>
              {formatDia(e.inici, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · {durada(e.durada)}
            </p>
          )}
        </div>
      }
    >
      <div className="px-20 py-16 space-y-16 text-[13px]">
        {q.isError && <ErrorState compact title="No s'ha pogut carregar l'execució" onRetry={() => q.refetch()} />}
        {!e ? (
          !q.isError && <SkeletonRows rows={3} avatar={false} />
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-10">
              <div><dt className="text-[11px] text-text-secondary">Nous</dt><dd className="tabular-nums">{e.creats.toLocaleString("ca-ES")}</dd></div>
              <div><dt className="text-[11px] text-text-secondary">Actualitzats</dt><dd className="tabular-nums">{e.actualitzats.toLocaleString("ca-ES")}</dd></div>
              {e.detalls &&
                Object.entries(e.detalls)
                  .filter(([, v]) => typeof v === "number" || typeof v === "boolean" || typeof v === "string")
                  .map(([k, v]) => (
                    <div key={k}><dt className="text-[11px] text-text-secondary">{k}</dt><dd className="tabular-nums break-words">{String(v)}</dd></div>
                  ))}
            </dl>
            {e.error && <ErrorState compact title="Error" message={e.error} />}
            {e.errors.length > 0 && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Avisos ({e.errors.length})</p>
                <ul className="space-y-4 text-[12px] text-amber-800 list-disc pl-16">
                  {e.errors.map((x, i) => <li key={i} className="break-words">{x}</li>)}
                </ul>
              </div>
            )}
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Registre</p>
              {e.log.length === 0 ? (
                <p className="text-[12px] text-text-tertiary">{e.estat === "EN_CURS" ? "El registre es desa en acabar." : "Sense registre."}</p>
              ) : (
                <pre className="text-[11px] leading-relaxed bg-background border border-border rounded-small p-10 overflow-x-auto whitespace-pre-wrap break-words">{e.log.join("\n")}</pre>
              )}
            </div>
          </>
        )}
      </div>
    </Drawer>
  );
}
