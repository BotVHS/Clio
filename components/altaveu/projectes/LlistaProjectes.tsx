"use client";

/**
 * Llista de projectes d'Altaveu (/altaveu): taula de mitjans dins d'un sol
 * contenidor, files de 56 px, estat agregat (preparació + darrera exportació)
 * com a punt + text. docs/altaveu/v2-pla.md §3.1, §11.3 · revisio-ui.md §3.3.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { FORMATS } from "@/lib/altaveu/base";
import type { ProjecteResum } from "@/lib/altaveu/api";
import { ActionButton, SearchInput } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useAmbitAltaveu, usePotAltaveu, useRutaAltaveu } from "../AltaveuApp";
import { projecteActiu, useProjecteMutacions, useProjectes } from "../useAltaveu";
import { ConfirmaDialog, EstatPunt, MenuFila, Miniatura, PestanyesFiltre, formatDurada, formatFa, formatData, type ItemMenu } from "../exportacions/comuns";
import { estatProjecte, grupProjecte, type GrupProjecte } from "../exportacions/estats";
import { NouProjecte } from "./NouProjecte";
import { CompartirProjecte } from "./CompartirProjecte";
import { InsigniaAprovacio } from "./InsigniaAprovacio";
import { InsigniaProposta, esPropostaPendent } from "./InsigniaProposta";

/** «propostes»: propostes de vídeo d'un client MCP pendents de revisar */
type Filtre = "tots" | GrupProjecte | "propostes";

const selectCls = "h-[32px] max-w-full rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary hover:border-slate-300 focus:outline-none focus:border-brand/60";

function useDebounced<T>(v: T, ms: number): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

const ROL: Record<ProjecteResum["rol"], string> = { PROPIETARI: "", EDITOR: "Compartit", LECTOR: "Només lectura", ESPAI: "", ORGANITZACIO: "Organització" };

export function LlistaProjectes() {
  const ambitApp = useAmbitAltaveu();
  const pot = usePotAltaveu();
  const sp = useSearchParams();
  const [ambit, setAmbit] = useState<string>(() => (ambitApp.espai ? "" : sp?.get("ambit") ?? ""));
  const [meus, setMeus] = useState(false);
  const [arxivats, setArxivats] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>("tots");
  const [q, setQ] = useState("");
  const qDeb = useDebounced(q.trim(), 300);
  const [nou, setNou] = useState(false);
  const { data, isLoading, isError, refetch, isFetching } = useProjectes({ ambit: ambit || undefined, meus, estat: arxivats ? "ARXIVAT" : undefined, q: qDeb || undefined });

  const projectes = useMemo(() => data?.projectes ?? [], [data]);
  const amb = useMemo(() => projectes.map((p) => ({ p, e: estatProjecte(p) })), [projectes]);
  const compte = useMemo(() => {
    const c: Record<Filtre, number> = { tots: amb.length, editar: 0, curs: 0, exportats: 0, error: 0, propostes: 0 };
    for (const x of amb) {
      c[grupProjecte(x.e)]++;
      if (esPropostaPendent(x.p)) c.propostes++;
    }
    return c;
  }, [amb]);
  const visibles = amb.filter((x) => filtre === "tots" || (filtre === "propostes" ? esPropostaPendent(x.p) : grupProjecte(x.e) === filtre));

  // Municipis per al filtre d'àmbit (els dels projectes carregats + el de l'URL)
  const municipis = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of projectes) if (p.ambit) m.set(p.ambit.slug, p.ambit.nom);
    if (ambit.startsWith("mun:") && !m.has(ambit.slice(4))) m.set(ambit.slice(4), ambit.slice(4));
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1], "ca"));
  }, [projectes, ambit]);

  const senseFiltres = !qDeb && !ambit && !meus && !arxivats;

  return (
    <div className="max-w-[1180px] space-y-10">
      <div className="flex flex-wrap items-center gap-x-16 gap-y-8 border-b border-border">
        <PestanyesFiltre
          label="Filtra per estat"
          valor={filtre}
          onChange={setFiltre}
          opcions={[
            { id: "tots", label: "Tots", n: compte.tots },
            { id: "editar", label: "Per editar", n: compte.editar },
            { id: "curs", label: "En curs", n: compte.curs },
            { id: "exportats", label: "Exportats", n: compte.exportats },
            { id: "error", label: "Errors", n: compte.error, error: true },
            ...(compte.propostes || filtre === "propostes" ? [{ id: "propostes" as const, label: "Propostes (MCP)", n: compte.propostes }] : []),
          ]}
        />
        <div className="ml-auto flex flex-wrap items-center gap-8 pb-4">
          <SearchInput wrapperClassName="w-full sm:w-[220px]" placeholder="Cerca" aria-label="Cerca projectes" value={q} onChange={(ev) => setQ(ev.target.value)} />
          {ambitApp.espai ? (
            <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
              <input type="checkbox" checked={meus} onChange={(ev) => setMeus(ev.target.checked)} className="accent-brand" />
              Els meus
            </label>
          ) : (
            <select aria-label="Àmbit" value={ambit} onChange={(ev) => setAmbit(ev.target.value)} className={`${selectCls} sm:w-[170px]`}>
              <option value="">Tots els àmbits</option>
              <option value="meus">Els meus</option>
              <option value="compartits">Compartits amb mi</option>
              <option value="organitzacio">Organització</option>
              {municipis.map(([slug, nom]) => (
                <option key={slug} value={`mun:${slug}`}>
                  {nom}
                </option>
              ))}
            </select>
          )}
          <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary">
            <input type="checkbox" checked={arxivats} onChange={(ev) => setArxivats(ev.target.checked)} className="accent-brand" />
            Arxivats
          </label>
          {pot.crear && (
            <ActionButton size="bar" onClick={() => setNou(true)}>
              <Plus size={14} aria-hidden /> Nou projecte
            </ActionButton>
          )}
        </div>
      </div>

      <div className="bg-surface border border-border rounded-card">
        {isLoading ? (
          <ul aria-busy="true" aria-label="Carregant" className="divide-y divide-border">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="h-[56px] px-12 flex items-center gap-12">
                <span className="w-[64px] aspect-video rounded-[4px] bg-slate-100" />
                <span className="h-[12px] w-1/3 rounded-[2px] bg-slate-100" />
              </li>
            ))}
          </ul>
        ) : isError ? (
          <p role="alert" className="h-[56px] px-12 flex items-center gap-12 text-[13px] text-red-700">
            No s&apos;han pogut carregar els projectes.
            <button type="button" onClick={() => refetch()} disabled={isFetching} className="font-medium text-brand hover:underline">
              Torna-ho a provar
            </button>
          </p>
        ) : !projectes.length && senseFiltres ? (
          <Buit onNou={pot.crear ? () => setNou(true) : undefined} />
        ) : !visibles.length ? (
          <p className="h-[56px] px-12 flex items-center gap-8 text-[13px] text-text-secondary">
            Cap projecte amb aquests filtres.
            <button
              type="button"
              onClick={() => {
                setFiltre("tots");
                setQ("");
                setAmbit("");
                setMeus(false);
                setArxivats(false);
              }}
              className="font-medium text-brand hover:underline"
            >
              Treu els filtres
            </button>
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {visibles.map(({ p }) => (
              <FilaProjecte key={p.id} p={p} />
            ))}
          </ul>
        )}
      </div>
      {data?.seguent && <p className="text-[12px] text-text-tertiary">Només els més recents. Fes servir la cerca per trobar-ne d&apos;anteriors.</p>}
      <NouProjecte open={nou} onClose={() => setNou(false)} />
    </div>
  );
}

function Buit({ onNou }: { onNou?: () => void }) {
  const ambit = useAmbitAltaveu();
  return (
    <div className="px-16 py-20 space-y-8">
      <p className="text-[13px] font-medium text-text-primary">Encara no hi ha projectes.</p>
      <p className="text-[12px] text-text-secondary">
        {ambit.espai ? "Crea'n un des de la transcripció d'un ple: clic dret sobre una intervenció." : "Crea'n un de nou o des de la transcripció d'un ple."}
      </p>
      <div className="flex gap-8">
        {onNou && (
          <button type="button" onClick={onNou} className="inline-flex items-center h-[32px] px-12 rounded-small border border-border text-[13px] font-medium text-text-primary hover:bg-background">
            Nou projecte
          </button>
        )}
        {ambit.espai && (
          <Link
            href={ambit.arrel.replace(/\/altaveu$/, "/plens")}
            className="inline-flex items-center h-[32px] px-12 rounded-small border border-border text-[13px] font-medium text-text-primary hover:bg-background"
          >
            Obre els plens
          </Link>
        )}
      </div>
    </div>
  );
}

function FilaProjecte({ p }: { p: ProjecteResum }) {
  const router = useRouter();
  const ruta = useRutaAltaveu();
  const ambitApp = useAmbitAltaveu();
  const { accio, eliminar, proposta } = useProjecteMutacions();
  const { success, error: toastError } = useToast();
  const [confirma, setConfirma] = useState(false);
  const [compartir, setCompartir] = useState(false);
  const estat = estatProjecte(p);
  const href = ruta(`/p/${encodeURIComponent(p.id)}`);
  const propi = p.rol === "PROPIETARI";
  const editor = propi || p.rol === "EDITOR" || p.rol === "ESPAI";
  const segona = [!ambitApp.espai ? p.ambit?.nom : null, FORMATS[p.formatPrincipal]?.curt, ROL[p.rol] || null, !propi && p.propietari ? p.propietari.name : null].filter(Boolean).join(" · ");
  const origen = p.ple ? p.ple.titol || formatData(p.ple.dataPle) : null;

  const fer = async (a: "duplicar" | "arxivar" | "restaurar", ok: string) => {
    try {
      await accio.mutateAsync({ id: p.id, accio: a });
      success(ok);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut fer");
    }
  };
  const pendent = esPropostaPendent(p);
  const resolProposta = async (a: "accepta" | "descarta") => {
    try {
      await proposta.mutateAsync({ id: p.id, accio: a });
      success(a === "accepta" ? "Proposta acceptada: ja és un esborrany" : "Proposta descartada i arxivada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut fer");
    }
  };
  const items: ItemMenu[] = [
    { label: "Obre", onClick: () => router.push(href) },
    ...(pendent && editor ? [{ label: "Accepta la proposta", onClick: () => resolProposta("accepta") }, { label: "Descarta la proposta", onClick: () => resolProposta("descarta") }] : []),
    ...(propi ? [{ label: "Comparteix…", onClick: () => setCompartir(true) }] : []),
    { label: "Duplica", onClick: () => fer("duplicar", "Projecte duplicat") },
    ...(editor ? [p.estat === "ARXIVAT" ? { label: "Restaura", onClick: () => fer("restaurar", "Projecte restaurat") } : { label: "Arxiva", onClick: () => fer("arxivar", "Projecte arxivat") }] : []),
    ...(propi ? [{ label: "Elimina", onClick: () => setConfirma(true), perill: true }] : []),
  ];

  return (
    <li className="group relative cursor-pointer hover:bg-background focus-within:bg-background" onClick={() => router.push(href)}>
      <div className="hidden lg:grid grid-cols-[64px_minmax(0,1fr)_160px_56px_220px_64px_32px] items-center gap-12 h-[56px] px-12">
        <Miniatura src={p.posterUrl} durada={p.duradaSegons} />
        <div className="min-w-0">
          <Link href={href} onClick={(ev) => ev.stopPropagation()} className="block text-[13px] font-medium text-text-primary truncate focus-visible:outline-none focus-visible:underline">
            {p.titol}
          </Link>
          <p className="flex items-center gap-6 text-[12px] text-text-tertiary min-w-0">
            <InsigniaProposta p={p} />
            <InsigniaAprovacio estat={p.estat} />
            <span className="truncate">{segona}</span>
          </p>
        </div>
        <span className="text-[12px] text-text-secondary truncate" title={origen ?? undefined}>
          {origen ?? ""}
        </span>
        <span className="font-mono tabular-nums text-[12px] text-text-secondary">{formatDurada(p.duradaSegons)}</span>
        <EstatPunt estat={estat} />
        <span className="font-mono tabular-nums text-[12px] text-text-tertiary" title={p.propietari ? `Creat per ${p.propietari.name}` : undefined}>
          {formatFa(p.editatAt ?? p.updatedAt)}
        </span>
        <span onClick={(ev) => ev.stopPropagation()}>
          <MenuFila items={items} />
        </span>
      </div>
      <div className="lg:hidden flex gap-10 min-h-[64px] px-12 py-10">
        <Miniatura src={p.posterUrl} durada={p.duradaSegons} className="w-[56px] self-start" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text-primary line-clamp-2">{p.titol}</p>
          <p className="flex items-center gap-6 text-[12px] text-text-tertiary min-w-0">
            <span className="truncate">{[p.ambit && !ambitApp.espai ? p.ambit.nom : null, formatDurada(p.duradaSegons)].filter(Boolean).join(" · ")}</span>
            <EstatPunt estat={estat} ambBarra={false} />
            <InsigniaProposta p={p} />
            <InsigniaAprovacio estat={p.estat} />
          </p>
        </div>
        <span onClick={(ev) => ev.stopPropagation()}>
          <MenuFila items={items} />
        </span>
      </div>
      {projecteActiu(p) && <span className="sr-only">En curs</span>}
      <span onClick={(ev) => ev.stopPropagation()}>
        <ConfirmaDialog
          open={confirma}
          title="Vols eliminar aquest projecte?"
          text="També se n'eliminaran les exportacions. Els mitjans es conserven."
          loading={eliminar.isPending}
          onConfirm={async () => {
            try {
              await eliminar.mutateAsync(p.id);
              setConfirma(false);
            } catch (err) {
              toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar");
            }
          }}
          onClose={() => setConfirma(false)}
        />
        {compartir && <CompartirProjecte id={p.id} onClose={() => setCompartir(false)} />}
      </span>
    </li>
  );
}
