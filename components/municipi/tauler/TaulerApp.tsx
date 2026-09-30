"use client";

/**
 * Tauler kanban d'un espai municipal: tauler del sprint actiu (o del backlog si
 * no n'hi ha cap), backlog amb planificació de sprints i informes.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  Archive, BarChart3, CalendarRange, CalendarX2, CircleCheck, Columns3, Filter, KanbanSquare, ListTodo, Plus, Rocket, Rows3, Search, Target, X,
} from "lucide-react";
import { coincideixCerca, esVencuda } from "@/lib/municipi-activitat";
import {
  PRIORITATS,
  PRIORITAT_META,
  TIPUS,
  TIPUS_META,
  diesRestants,
  prefixClau,
  sprintStats,
  type SprintDTO,
  type TascaDTO,
} from "@/lib/municipi-tauler";
import { useMunicipi } from "../MunicipiContext";
import { useTaulerData, useTaulerMutations, type AccioLot, type TascaPatch } from "./useTauler";
import { ArxiuDialog, AvisosButton } from "./Avisos";
import { KanbanBoard } from "./KanbanBoard";
import { BacklogView } from "./BacklogView";
import { InformesView } from "./InformesView";
import { TascaDrawer } from "./TascaDrawer";
import { ColumnesDialog, NovaTascaDialog, SprintDialog, TancarSprintDialog } from "./Dialogs";
import { Avatar, Popover, PrioritatIcon, ProgressRing, ToolButton, formatDia } from "./ui";

type Vista = "tauler" | "backlog" | "informes";
type Agrupa = "cap" | "persona" | "prioritat";

interface Filtres {
  q: string;
  persones: string[];
  prioritats: string[];
  tipus: string[];
  etiqueta: string | null;
  meves: boolean;
  /** Només targetes amb la data límit passada i no completades */
  vencudes: boolean;
}
const FILTRES_BUITS: Filtres = { q: "", persones: [], prioritats: [], tipus: [], etiqueta: null, meves: false, vencudes: false };

export function TaulerApp() {
  const { slug, apiBase, can } = useMunicipi();
  const canEdit = can("tauler", "EDIT");
  const canSprints = can("tauler.sprints", "EDIT");
  const { data: session } = useSession();
  const me = session?.user?.id;
  const router = useRouter();
  const params = useSearchParams();

  const { data, isLoading, isError } = useTaulerData(apiBase);
  const m = useTaulerMutations(apiBase);

  const [vista, setVista] = useState<Vista>(() => (["backlog", "informes"].includes(params.get("vista") ?? "") ? (params.get("vista") as Vista) : "tauler"));
  const [agrupa, setAgrupa] = useState<Agrupa>("cap");
  const [f, setF] = useState<Filtres>(FILTRES_BUITS);
  const tascaOberta = params.get("tasca");
  const searchRef = useRef<HTMLInputElement>(null);

  const [dlgSprint, setDlgSprint] = useState<{ mode: "crear" | "editar" | "iniciar"; sprint: SprintDTO | null } | null>(null);
  const [dlgTancar, setDlgTancar] = useState<SprintDTO | null>(null);
  const [dlgColumnes, setDlgColumnes] = useState(false);
  const [dlgNova, setDlgNova] = useState(false);
  const [dlgArxiu, setDlgArxiu] = useState(false);

  const setParam = useCallback(
    (key: string, value: string | null) => {
      const p = new URLSearchParams(params.toString());
      if (value) p.set(key, value);
      else p.delete(key);
      const qs = p.toString();
      router.replace(`${window.location.pathname}${qs ? `?${qs}` : ""}`, { scroll: false });
    },
    [params, router]
  );
  const obre = useCallback((id: string) => setParam("tasca", id), [setParam]);
  const tanca = useCallback(() => setParam("tasca", null), [setParam]);
  const canviaVista = (v: Vista) => { setVista(v); setParam("vista", v === "tauler" ? null : v); };

  // Dreceres: N = nova targeta, / = cerca
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "n" && canEdit) { e.preventDefault(); setDlgNova(true); }
      if (e.key === "/") { e.preventDefault(); searchRef.current?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canEdit]);

  const actiu = data?.sprints.find((s) => s.estat === "ACTIU") ?? null;
  const planificats = data?.sprints.filter((s) => s.estat === "PLANIFICAT") ?? [];

  const finalsIds = useMemo(() => new Set((data?.columnes ?? []).filter((c) => c.finalitza).map((c) => c.id)), [data]);
  const prefix = prefixClau(slug);
  const filtra = useCallback(
    (t: TascaDTO) => {
      if (f.q && !coincideixCerca(t, f.q, prefix)) return false;
      if (f.vencudes && !esVencuda(t.dataLimit, finalsIds.has(t.columnaId))) return false;
      if (f.meves && !t.assignats.some((a) => a.id === me)) return false;
      if (f.persones.length && !t.assignats.some((a) => f.persones.includes(a.id)) && !(f.persones.includes("_") && t.assignats.length === 0)) return false;
      if (f.prioritats.length && !f.prioritats.includes(t.prioritat)) return false;
      if (f.tipus.length && !f.tipus.includes(t.tipus)) return false;
      if (f.etiqueta && !t.etiquetes.includes(f.etiqueta)) return false;
      return true;
    },
    [f, me, prefix, finalsIds]
  );

  const abast = useMemo(() => (data ? data.tasques.filter((t) => t.sprintId === (actiu?.id ?? null)) : []), [data, actiu]);
  const abastFiltrat = useMemo(() => abast.filter(filtra), [abast, filtra]);
  const comptesWip = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of abast) c[t.columnaId] = (c[t.columnaId] ?? 0) + 1;
    return c;
  }, [abast]);
  const comptesTotals = useMemo(() => {
    const c: Record<string, number> = {};
    for (const t of data?.tasques ?? []) c[t.columnaId] = (c[t.columnaId] ?? 0) + 1;
    return c;
  }, [data]);
  const etiquetes = useMemo(() => Array.from(new Set((data?.tasques ?? []).flatMap((t) => t.etiquetes))).sort(), [data]);
  const nFiltres = (f.q ? 1 : 0) + f.persones.length + f.prioritats.length + f.tipus.length + (f.etiqueta ? 1 : 0) + (f.meves ? 1 : 0) + (f.vencudes ? 1 : 0);

  if (isLoading) return <TaulerSkeleton />;
  if (isError || !data) return <p className="text-[13px] text-text-secondary">No s&apos;ha pogut carregar el tauler.</p>;

  const finals = new Set(data.columnes.filter((c) => c.finalitza).map((c) => c.id));
  const statsActiu = sprintStats(abast.map((t) => ({ punts: t.punts, completadaAt: t.completadaAt, finalitzada: finals.has(t.columnaId) })));

  const mou = (id: string, columnaId: string, ordre: number) => m.actualitza.mutate({ id, patch: { columnaId, ordre } });
  const mouSprint = (id: string, sprintId: string | null, ordre: number) => m.actualitza.mutate({ id, patch: { sprintId, ordre } });
  const creaRapid = async (patch: TascaPatch & { titol: string }) => {
    await m.crea.mutateAsync({ sprintId: actiu?.id ?? null, ...patch });
  };
  const lot = (ids: string[], accio: AccioLot, onSuccess?: () => void) => m.lot.mutate({ ids, accio }, { onSuccess });
  /** Enter a la cerca: si és la clau exacta d'una targeta (RIP-12), l'obre */
  const obreClau = () => {
    const exactes = data.tasques.filter((t) => /^[a-z]{2,6}-?\d+$|^#\d+$/i.test(f.q.trim()) && coincideixCerca(t, f.q, prefix));
    if (exactes.length === 1) obre(exactes[0].id);
  };

  const lanes: Array<{ key: string; label: React.ReactNode; tasques: TascaDTO[] }> =
    agrupa === "persona"
      ? [
          ...data.membres
            .map((mb) => ({ key: mb.id, label: <span className="flex items-center gap-8"><Avatar membre={mb} size={22} ring={false} />{mb.name}</span>, tasques: abastFiltrat.filter((t) => t.assignats.some((a) => a.id === mb.id)) }))
            .filter((l) => l.tasques.length > 0),
          { key: "_", label: <span className="text-text-tertiary italic">Sense assignar</span>, tasques: abastFiltrat.filter((t) => t.assignats.length === 0) },
        ]
      : agrupa === "prioritat"
      ? [...PRIORITATS].reverse().map((p) => ({ key: p, label: <span className="flex items-center gap-8"><PrioritatIcon prioritat={p} />{PRIORITAT_META[p].label}</span>, tasques: abastFiltrat.filter((t) => t.prioritat === p) }))
      : [{ key: "tot", label: null, tasques: abastFiltrat }];

  return (
    <>
      <div className="space-y-16">
        {/* ─── Capçalera del sprint ─────────────────────────────────────────── */}
        <SprintHero
          sprint={actiu}
          stats={statsActiu}
          canSprints={canSprints}
          onClose={() => actiu && setDlgTancar(actiu)}
          onPlan={() => canviaVista("backlog")}
        />

        {/* ─── Barra de vistes i accions ────────────────────────────────────── */}
        <div className="flex flex-wrap items-center gap-8">
          <div className="inline-flex p-3 rounded-[10px] bg-slate-100 border border-border">
            {([
              ["tauler", "Tauler", KanbanSquare],
              ["backlog", "Backlog", ListTodo],
              ["informes", "Informes", BarChart3],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => canviaVista(id)}
                className={`inline-flex items-center gap-6 h-[30px] px-12 rounded-[8px] text-[13px] font-semibold transition-all ${
                  vista === id ? "bg-surface text-text-primary shadow-card" : "text-text-tertiary hover:text-text-primary"
                }`}
              >
                <Icon size={14} /> {label}
                {id === "backlog" && <span className="text-[10px] font-bold tabular-nums text-text-tertiary">{data.tasques.filter((t) => !t.sprintId).length}</span>}
              </button>
            ))}
          </div>

          <span className="flex-1" />
          <AvisosButton apiBase={apiBase} slug={slug} onOpen={obre} />
          {vista === "backlog" && (
            <ToolButton onClick={() => setDlgArxiu(true)} title="Targetes arxivades">
              <Archive size={14} /> <span className="hidden sm:inline">Arxiu</span>
            </ToolButton>
          )}
          {canSprints && vista === "tauler" && (
            <ToolButton onClick={() => setDlgColumnes(true)} title="Configurar columnes">
              <Columns3 size={14} /> <span className="hidden sm:inline">Columnes</span>
            </ToolButton>
          )}
          {canSprints && vista === "backlog" && (
            <ToolButton onClick={() => setDlgSprint({ mode: "crear", sprint: null })}>
              <Rocket size={14} /> Nou sprint
            </ToolButton>
          )}
          {canEdit && (
            <button
              type="button"
              onClick={() => setDlgNova(true)}
              className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover"
              title="Nova targeta (N)"
            >
              <Plus size={15} /> Nova targeta
            </button>
          )}
        </div>

        {/* ─── Filtres ──────────────────────────────────────────────────────── */}
        {vista !== "informes" && (
          <div className="flex flex-wrap items-center gap-8">
            <label className="relative flex items-center">
              <Search size={14} className="absolute left-10 text-text-tertiary pointer-events-none" />
              <input
                ref={searchRef}
                value={f.q}
                onChange={(e) => setF({ ...f, q: e.target.value })}
                onKeyDown={(e) => { if (e.key === "Enter") obreClau(); if (e.key === "Escape") setF({ ...f, q: "" }); }}
                placeholder={`Cerca o ${prefix}-12...  /`}
                className="h-[32px] w-[220px] pl-32 pr-10 rounded-small border border-border bg-surface text-[13px] outline-none focus:border-brand/40 focus:ring-2 focus:ring-brand/10"
              />
            </label>

            {/* Persones: avatars clicables */}
            <div className="flex items-center -space-x-4">
              {data.membres.slice(0, 8).map((mb) => {
                const on = f.persones.includes(mb.id);
                return (
                  <button
                    key={mb.id}
                    type="button"
                    onClick={() => setF({ ...f, persones: on ? f.persones.filter((x) => x !== mb.id) : [...f.persones, mb.id] })}
                    className={`rounded-full transition-transform hover:-translate-y-[2px] hover:z-10 ${on ? "ring-2 ring-brand ring-offset-1 z-10" : ""}`}
                    title={mb.name}
                  >
                    <Avatar membre={mb} size={30} />
                  </button>
                );
              })}
            </div>

            <ToolButton active={f.meves} onClick={() => setF({ ...f, meves: !f.meves })}>Només les meves</ToolButton>
            <ToolButton active={f.vencudes} onClick={() => setF({ ...f, vencudes: !f.vencudes })} title="Data límit passada i no completades">
              <CalendarX2 size={13} /> Vençudes
            </ToolButton>

            <Popover
              width={260}
              trigger={(_o, toggle) => (
                <ToolButton active={f.prioritats.length + f.tipus.length + (f.etiqueta ? 1 : 0) > 0} onClick={toggle}>
                  <Filter size={13} /> Filtres
                </ToolButton>
              )}
            >
              {() => (
                <div className="p-4 space-y-10">
                  <FiltreGrup title="Prioritat">
                    {PRIORITATS.map((p) => (
                      <Chip key={p} on={f.prioritats.includes(p)} onClick={() => setF({ ...f, prioritats: toggle(f.prioritats, p) })}>
                        <PrioritatIcon prioritat={p} size={12} /> {PRIORITAT_META[p].label}
                      </Chip>
                    ))}
                  </FiltreGrup>
                  <FiltreGrup title="Tipus">
                    {TIPUS.map((t) => (
                      <Chip key={t} on={f.tipus.includes(t)} onClick={() => setF({ ...f, tipus: toggle(f.tipus, t) })}>{TIPUS_META[t].label}</Chip>
                    ))}
                  </FiltreGrup>
                  {etiquetes.length > 0 && (
                    <FiltreGrup title="Etiqueta">
                      {etiquetes.slice(0, 20).map((e) => (
                        <Chip key={e} on={f.etiqueta === e} onClick={() => setF({ ...f, etiqueta: f.etiqueta === e ? null : e })}>{e}</Chip>
                      ))}
                    </FiltreGrup>
                  )}
                </div>
              )}
            </Popover>

            {vista === "tauler" && (
              <Popover
                width={200}
                trigger={(_o, toggle) => (
                  <ToolButton active={agrupa !== "cap"} onClick={toggle}>
                    <Rows3 size={13} /> Carrils{agrupa !== "cap" && `: ${agrupa === "persona" ? "persona" : "prioritat"}`}
                  </ToolButton>
                )}
              >
                {(close) => (
                  <div>
                    {([["cap", "Sense carrils"], ["persona", "Per persona"], ["prioritat", "Per prioritat"]] as const).map(([k, l]) => (
                      <button key={k} type="button" onClick={() => { setAgrupa(k); close(); }} className={`w-full text-left px-8 py-6 rounded-small text-[13px] ${agrupa === k ? "bg-brand-light text-brand font-semibold" : "hover:bg-background"}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                )}
              </Popover>
            )}

            {nFiltres > 0 && (
              <button type="button" onClick={() => setF(FILTRES_BUITS)} className="inline-flex items-center gap-4 text-[12px] text-text-tertiary hover:text-text-primary">
                <X size={13} /> Neteja ({nFiltres})
              </button>
            )}
          </div>
        )}

        {/* ─── Vistes ───────────────────────────────────────────────────────── */}
        {vista === "tauler" && (
          <div className="space-y-20">
            {!actiu && (
              <p className="flex items-center gap-8 text-[12px] text-text-secondary px-12 py-8 rounded-card bg-sky-50 border border-sky-100">
                <Target size={14} className="text-sky-600" />
                No hi ha cap sprint actiu: el tauler mostra les targetes del backlog.
                {canSprints && <button type="button" onClick={() => canviaVista("backlog")} className="font-semibold text-sky-700 hover:underline">Planifica un sprint</button>}
              </p>
            )}
            {lanes.map((lane) => (
              <div key={lane.key}>
                {lane.label && (
                  <div className="flex items-center gap-8 mb-8 text-[13px] font-semibold text-text-primary">
                    {lane.label}
                    <span className="text-[11px] font-bold text-text-tertiary tabular-nums">{lane.tasques.length}</span>
                  </div>
                )}
                <KanbanBoard
                  slug={slug}
                  columnes={data.columnes}
                  tasques={lane.tasques}
                  comptesWip={comptesWip}
                  canEdit={canEdit}
                  onOpen={obre}
                  onMove={mou}
                  onArchiveDone={
                    canEdit && !actiu
                      ? (ids) => {
                          if (window.confirm(`Arxivar ${ids.length} ${ids.length === 1 ? "targeta completada" : "targetes completades"}? Les podràs recuperar des de l'Arxiu del backlog.`)) lot(ids, { accio: "arxivar" });
                        }
                      : undefined
                  }
                  onQuickAdd={(columnaId, titol) =>
                    creaRapid({
                      columnaId,
                      titol,
                      ...(agrupa === "persona" && lane.key !== "_" ? { assignats: [lane.key] } : {}),
                      ...(agrupa === "prioritat" ? { prioritat: lane.key } : {}),
                    })
                  }
                />
              </div>
            ))}
          </div>
        )}

        {vista === "backlog" && (
          <BacklogView
            slug={slug}
            columnes={data.columnes}
            sprints={data.sprints}
            tasques={data.tasques.filter(filtra)}
            canEdit={canEdit}
            canSprints={canSprints}
            membres={data.membres}
            onBulk={lot}
            bulkBusy={m.lot.isPending}
            onOpen={obre}
            onMove={mouSprint}
            onQuickAdd={(sprintId, titol) => creaRapid({ sprintId, titol })}
            onEditSprint={(s) => setDlgSprint({ mode: "editar", sprint: s })}
            onStartSprint={(s) => setDlgSprint({ mode: "iniciar", sprint: s })}
            onCloseSprint={(s) => setDlgTancar(s)}
            onDeleteSprint={(s) => {
              if (window.confirm(`Eliminar «${s.nom}»? Les seves targetes tornaran al backlog.`)) m.sprint.mutate({ id: s.id, method: "DELETE" });
            }}
            onNewSprint={() => setDlgSprint({ mode: "crear", sprint: null })}
          />
        )}

        {vista === "informes" && (
          <InformesView columnes={data.columnes} sprintActiu={actiu} sprintsTancats={data.sprintsTancats} tasques={data.tasques} membres={data.membres} />
        )}

      </div>

      {/* ─── Detall i diàlegs (fora del contenidor space-y: són fixed) ─────── */}
      <TascaDrawer
        apiBase={apiBase}
        slug={slug}
        tascaId={tascaOberta}
        columnes={data.columnes}
        sprints={data.sprints}
        membres={data.membres}
        canEdit={canEdit}
        canModerar={canSprints}
        onClose={tanca}
        onOpen={obre}
      />
      <ArxiuDialog
        open={dlgArxiu}
        apiBase={apiBase}
        slug={slug}
        canEdit={canEdit}
        busy={m.lot.isPending}
        onClose={() => setDlgArxiu(false)}
        onOpen={(id) => { setDlgArxiu(false); obre(id); }}
        onRestore={(ids) => lot(ids, { accio: "desarxivar" })}
      />
      <SprintDialog
        open={!!dlgSprint}
        mode={dlgSprint?.mode ?? "crear"}
        sprint={dlgSprint?.sprint ?? null}
        busy={m.sprint.isPending}
        onClose={() => setDlgSprint(null)}
        onSubmit={(d) => {
          const s = dlgSprint;
          if (!s) return;
          const body = s.mode === "iniciar" ? { ...d, nom: d.nom || undefined, accio: "iniciar" } : { ...d, nom: d.nom || undefined };
          m.sprint.mutate(
            { id: s.sprint?.id, method: s.mode === "crear" ? "POST" : "PATCH", body },
            { onSuccess: () => { setDlgSprint(null); if (s.mode === "iniciar") canviaVista("tauler"); } }
          );
        }}
      />
      <TancarSprintDialog
        open={!!dlgTancar}
        sprint={dlgTancar}
        tasques={data.tasques}
        columnes={data.columnes}
        sprintsPlanificats={planificats}
        busy={m.sprint.isPending}
        onClose={() => setDlgTancar(null)}
        onSubmit={(destinacio) => dlgTancar && m.sprint.mutate({ id: dlgTancar.id, method: "PATCH", body: { accio: "tancar", destinacio } }, { onSuccess: () => setDlgTancar(null) })}
      />
      <ColumnesDialog
        open={dlgColumnes}
        columnes={data.columnes}
        comptes={comptesTotals}
        busy={m.columnes.isPending}
        onClose={() => setDlgColumnes(false)}
        onSubmit={(cols) =>
          m.columnes.mutate(
            cols.map((c) => ({ id: c.id, nom: c.nom.trim(), color: c.color, limitWip: c.limitWip, finalitza: c.finalitza })),
            { onSuccess: () => setDlgColumnes(false) }
          )
        }
      />
      <NovaTascaDialog
        open={dlgNova}
        columnes={data.columnes}
        sprints={data.sprints}
        membres={data.membres}
        defaultSprintId={vista === "backlog" ? null : actiu?.id ?? null}
        busy={m.crea.isPending}
        onClose={() => setDlgNova(false)}
        onSubmit={(d) => m.crea.mutate(d, { onSuccess: () => setDlgNova(false) })}
      />
    </>
  );
}

function toggle(list: string[], v: string): string[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function FiltreGrup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-[0.8px] text-text-tertiary mb-6">{title}</p>
      <div className="flex flex-wrap gap-4">{children}</div>
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-4 text-[12px] px-8 py-4 rounded-pill border transition-colors ${
        on ? "bg-text-primary text-white border-text-primary" : "bg-surface text-text-secondary border-border hover:border-text-tertiary"
      }`}
    >
      {children}
    </button>
  );
}

function SprintHero({
  sprint, stats, canSprints, onClose, onPlan,
}: {
  sprint: SprintDTO | null;
  stats: ReturnType<typeof sprintStats>;
  canSprints: boolean;
  onClose: () => void;
  onPlan: () => void;
}) {
  if (!sprint) {
    return (
      <div className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-24 py-20 shadow-card-md">
        <div className="absolute -top-16 -right-16 w-[180px] h-[180px] rounded-full bg-white/5" />
        <div className="relative flex flex-wrap items-center gap-16">
          <span className="w-[44px] h-[44px] rounded-card bg-white/15 flex items-center justify-center"><KanbanSquare size={20} className="text-white" /></span>
          <div className="flex-1 min-w-[200px]">
            <h2 className="text-[20px] font-bold text-white leading-tight">Tauler</h2>
            <p className="text-[12px] text-white/70 mt-3">Organitza la feina en targetes, planifica-la en sprints i segueix-ne el progrés.</p>
          </div>
          {canSprints && (
            <button type="button" onClick={onPlan} className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-white text-slate-800 text-[13px] font-semibold hover:bg-white/90">
              <Rocket size={14} /> Planifica un sprint
            </button>
          )}
        </div>
      </div>
    );
  }

  const dies = diesRestants(sprint.dataFi);
  return (
    <div className="relative overflow-hidden rounded-[16px] bg-gradient-to-br from-brand via-[#124f86] to-slate-900 px-24 py-20 shadow-card-md text-white">
      <div className="absolute -top-20 -right-12 w-[220px] h-[220px] rounded-full bg-white/5" />
      <div className="absolute -bottom-24 left-[30%] w-[160px] h-[160px] rounded-full bg-white/5" />
      <div className="relative flex flex-wrap items-center gap-20">
        <ProgressRing value={stats.progres} size={64} stroke={6} />
        <div className="flex-1 min-w-[220px]">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-white/60 flex items-center gap-6">
            <span className="w-[6px] h-[6px] rounded-full bg-emerald-400 animate-pulse" /> Sprint actiu
          </p>
          <h2 className="text-[22px] font-bold leading-tight mt-2">{sprint.nom}</h2>
          {sprint.objectiu && <p className="text-[13px] text-white/75 mt-4 max-w-[640px]">{sprint.objectiu}</p>}
        </div>
        <div className="flex items-center gap-20 text-[12px]">
          <HeroStat label="Targetes" value={`${stats.fetes}/${stats.total}`} />
          {stats.punts > 0 && <HeroStat label="Punts" value={`${stats.puntsFets}/${stats.punts}`} />}
          {dies !== null && <HeroStat label={dies < 0 ? "Dies de retard" : "Dies restants"} value={String(Math.abs(dies))} alert={dies < 0} />}
          {sprint.dataInici && sprint.dataFi && (
            <span className="hidden md:flex items-center gap-6 text-white/70 tabular-nums">
              <CalendarRange size={14} /> {formatDia(sprint.dataInici)} – {formatDia(sprint.dataFi)}
            </span>
          )}
        </div>
        {canSprints && (
          <button type="button" onClick={onClose} className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-white/15 hover:bg-white/25 border border-white/20 text-[13px] font-semibold">
            <CircleCheck size={14} /> Tancar sprint
          </button>
        )}
      </div>
    </div>
  );
}

function HeroStat({ label, value, alert }: { label: string; value: string; alert?: boolean }) {
  return (
    <div>
      <p className={`text-[20px] font-bold leading-none tabular-nums ${alert ? "text-rose-300" : ""}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-[0.8px] text-white/60 mt-4">{label}</p>
    </div>
  );
}

function TaulerSkeleton() {
  return (
    <div className="space-y-16">
      <div className="h-[104px] rounded-[16px] bg-slate-200 animate-pulse" />
      <div className="flex gap-12">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="w-[288px] shrink-0 rounded-[14px] bg-slate-100 p-8 space-y-8">
            <div className="h-[20px] w-[120px] bg-slate-200 rounded animate-pulse" />
            {[0, 1, 2].slice(0, 3 - (i % 2)).map((k) => <div key={k} className="h-[88px] bg-white rounded-[10px] animate-pulse" />)}
          </div>
        ))}
      </div>
    </div>
  );
}
