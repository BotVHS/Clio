"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlignLeft, Archive, ArchiveRestore, ArrowDown, ArrowUp, CalendarClock, Check, Columns3, Copy, Flag, Hash, History,
  Landmark, Link2, ListChecks, Lock, MessageSquare, Plus, Rocket, SquareArrowOutUpRight, Tag, Trash2, Unlink, UserPlus, Users, X,
} from "lucide-react";
import { descriuActivitat, ordreDesplacat } from "@/lib/municipi-activitat";
import { useMunicipi } from "../MunicipiContext";
import {
  PRIORITATS,
  PRIORITAT_META,
  TIPUS,
  TIPUS_META,
  clauTasca,
  colorClasses,
  estatDataLimit,
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type SubtascaDTO,
  type TascaDetallDTO,
  type ActivitatDTO,
  type DecretVinculatDTO,
} from "@/lib/municipi-tauler";
import { useTascaDetall, useTaulerMutations, type TascaPatch } from "./useTauler";
import {
  ActionButton, Avatar, BodyPortal, EmptyState, EtiquetaChip, IconButton, MembresPicker, MenuItem, MenuLabel, Popover, PrioritatIcon, ProgressBar,
  SearchInput, TipusIcon, formatDia,
} from "./ui";

interface Props {
  apiBase: string;
  slug: string;
  tascaId: string | null;
  columnes: ColumnaDTO[];
  sprints: SprintDTO[];
  membres: MembreTauler[];
  canEdit: boolean;
  canModerar: boolean;
  onClose: () => void;
  /** Obre una altra targeta (p. ex. la còpia acabada de crear) */
  onOpen?: (id: string) => void;
}

export function TascaDrawer(props: Props) {
  const { tascaId, onClose } = props;
  useEffect(() => {
    if (!tascaId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.("textarea,input")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tascaId, onClose]);

  return (
    <BodyPortal>
    <AnimatePresence>
      {tascaId && (
        <>
          <motion.div
            className="fixed inset-0 z-[120] bg-slate-900/30 backdrop-blur-[1px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Detall de la targeta"
            className="fixed top-0 right-0 bottom-0 z-[130] w-full max-w-[860px] bg-background shadow-2xl flex flex-col"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 320 }}
          >
            <DrawerContent key={tascaId} {...props} tascaId={tascaId} />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
    </BodyPortal>
  );
}

function DrawerContent({ apiBase, slug, tascaId, columnes, sprints, membres, canEdit, canModerar, onClose, onOpen }: Props & { tascaId: string }) {
  const { data: t, isLoading, isError } = useTascaDetall(apiBase, tascaId);
  const m = useTaulerMutations(apiBase);
  const { can } = useMunicipi();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmArxiu, setConfirmArxiu] = useState(false);

  if (isLoading || !t) {
    if (isError) {
      return (
        <div className="flex-1 flex flex-col">
          <div className="flex justify-end px-12 py-10 bg-surface border-b border-border">
            <IconButton label="Tancar" onClick={onClose}><X size={17} /></IconButton>
          </div>
          <EmptyState icon={<X size={18} />} title="No s'ha pogut carregar la targeta" text="Potser s'ha eliminat o ja no hi tens accés." />
        </div>
      );
    }
    return <DrawerSkeleton />;
  }

  const columna = columnes.find((c) => c.id === t.columnaId);
  const finalitzada = !!columna?.finalitza;
  const save = (patch: TascaPatch) => m.actualitza.mutate({ id: t.id, patch });
  // Les targetes de sprints tancats i les arxivades no es poden moure
  const fixada = !!t.sprintTancat || !!t.arxivadaAt;
  const enSprintObert = !!t.sprintId && !t.sprintTancat;

  return (
    <>
      {/* Capçalera */}
      <header className="flex flex-wrap items-center gap-x-10 gap-y-6 px-16 sm:px-20 py-10 bg-surface border-b border-border">
        <TipusIcon tipus={t.tipus} size={13} />
        <span className="text-[12px] font-bold text-text-secondary tabular-nums">{clauTasca(slug, t.numero)}</span>
        {columna && (
          <span className={`hidden sm:inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-wide px-6 py-[2px] rounded-pill ${colorClasses(columna.color).soft} ${colorClasses(columna.color).text}`}>
            {finalitzada ? <Check size={11} /> : <span className={`w-[6px] h-[6px] rounded-full ${colorClasses(columna.color).dot}`} />}
            {finalitzada ? "Completada" : columna.nom}
          </span>
        )}
        <span className="ml-auto flex items-center gap-2">
          <IconButton label="Copiar l'enllaç" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}?tasca=${t.id}`)}>
            <Link2 size={15} />
          </IconButton>
          {canEdit && (
            <IconButton label="Duplicar la targeta" onClick={() => m.duplica.mutate(t.id, { onSuccess: (nova) => onOpen?.(nova.id) })} disabled={m.duplica.isPending}>
              <Copy size={15} />
            </IconButton>
          )}
          {canEdit && !t.sprintTancat &&
            (t.arxivadaAt ? (
              <IconButton label="Recuperar de l'arxiu" onClick={() => m.lot.mutate({ ids: [t.id], accio: { accio: "desarxivar" } })}>
                <ArchiveRestore size={15} />
              </IconButton>
            ) : confirmArxiu ? (
              <span className="flex items-center gap-4">
                <ActionButton
                  size="sm"
                  variant="dark"
                  onClick={() => m.lot.mutate({ ids: [t.id], accio: { accio: "arxivar" } }, { onSuccess: onClose })}
                  title={enSprintObert ? "La targeta sortirà del sprint" : undefined}
                >
                  Arxivar{enSprintObert ? " i treure del sprint" : ""}
                </ActionButton>
                <ActionButton size="sm" variant="ghost" onClick={() => setConfirmArxiu(false)}>No</ActionButton>
              </span>
            ) : (
              <IconButton
                label="Arxivar la targeta"
                onClick={() => (enSprintObert ? setConfirmArxiu(true) : m.lot.mutate({ ids: [t.id], accio: { accio: "arxivar" } }, { onSuccess: onClose }))}
              >
                <Archive size={15} />
              </IconButton>
            ))}
          {canEdit &&
            (confirmDelete ? (
              <span className="flex items-center gap-4">
                <ActionButton size="sm" variant="danger" onClick={() => m.elimina.mutate(t.id, { onSuccess: onClose })}>Eliminar</ActionButton>
                <ActionButton size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>No</ActionButton>
              </span>
            ) : (
              <IconButton label="Eliminar la targeta" tone="danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={15} />
              </IconButton>
            ))}
          <span className="w-[1px] h-[18px] bg-border mx-4" aria-hidden />
          <IconButton label="Tancar" onClick={onClose}>
            <X size={17} />
          </IconButton>
        </span>
      </header>

      <div className="flex-1 overflow-y-auto">
        {(t.arxivadaAt || t.sprintTancat) && (
          <p className="flex items-center gap-8 px-20 py-8 text-[12px] bg-amber-50 border-b border-amber-100 text-amber-800">
            {t.arxivadaAt ? <Archive size={13} /> : <Lock size={13} />}
            {t.arxivadaAt
              ? `Targeta arxivada el ${formatDia(t.arxivadaAt, { day: "numeric", month: "long", year: "numeric" })}: no surt al tauler ni al backlog.`
              : `Forma part del sprint tancat «${t.sprintTancat!.nom}»: l'estat i el sprint ja no es poden canviar.`}
            {t.arxivadaAt && canEdit && (
              <button type="button" onClick={() => m.lot.mutate({ ids: [t.id], accio: { accio: "desarxivar" } })} className="ml-auto font-semibold hover:underline">
                Recupera-la
              </button>
            )}
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_300px] md:min-h-full">
          {/* Contingut principal */}
          <div className="p-16 sm:p-20 space-y-24 min-w-0">
            <TitolEditable value={t.titol} disabled={!canEdit} onSave={(titol) => save({ titol })} />
            <Descripcio value={t.descripcio} disabled={!canEdit} onSave={(descripcio) => save({ descripcio })} />
            <Subtasques t={t} membres={membres} canEdit={canEdit} m={m} />
            <Comentaris t={t} canEdit={canEdit} canModerar={canModerar} m={m} />
            <Historial activitat={t.activitat} />
          </div>

          {/* Propietats */}
          <aside className="p-16 border-t md:border-t-0 md:border-l border-border bg-surface/70 space-y-2" aria-label="Propietats de la targeta">
            <Propietat icon={Columns3} label="Estat">
              <SelectInline
                disabled={!canEdit || fixada}
                value={t.columnaId}
                onChange={(columnaId) => save({ columnaId })}
                options={columnes.map((c) => ({ value: c.id, label: c.nom, dot: colorClasses(c.color).dot }))}
              />
            </Propietat>
            <Propietat icon={Rocket} label="Sprint">
              <SelectInline
                disabled={!canEdit || fixada}
                value={t.sprintId ?? ""}
                onChange={(v) => save({ sprintId: v || null })}
                options={[
                  { value: "", label: "Backlog" },
                  ...sprints.map((s) => ({ value: s.id, label: s.estat === "ACTIU" ? `${s.nom} (actiu)` : s.nom })),
                  ...(t.sprintTancat ? [{ value: t.sprintTancat.id, label: `${t.sprintTancat.nom} (tancat)` }] : []),
                ]}
              />
            </Propietat>
            <Propietat icon={Users} label="Assignada a">
              <AssignatsEditor membres={membres} selected={t.assignats} disabled={!canEdit} onChange={(assignats) => save({ assignats })} />
            </Propietat>
            <Propietat icon={Flag} label="Prioritat">
              <SelectInline
                disabled={!canEdit}
                value={t.prioritat}
                onChange={(prioritat) => save({ prioritat })}
                options={PRIORITATS.map((p) => ({ value: p, label: PRIORITAT_META[p].label, dot: PRIORITAT_META[p].dot }))}
                render={(v) => <span className="inline-flex items-center gap-6"><PrioritatIcon prioritat={v as typeof t.prioritat} size={13} />{PRIORITAT_META[v as typeof t.prioritat].label}</span>}
              />
            </Propietat>
            <Propietat icon={ListChecks} label="Tipus">
              <SelectInline
                disabled={!canEdit}
                value={t.tipus}
                onChange={(tipus) => save({ tipus })}
                options={TIPUS.map((x) => ({ value: x, label: TIPUS_META[x].label, dot: TIPUS_META[x].accent }))}
              />
            </Propietat>
            <Propietat icon={Hash} label="Punts">
              <PuntsEditor value={t.punts} disabled={!canEdit} onChange={(punts) => save({ punts })} />
            </Propietat>
            <Propietat icon={CalendarClock} label="Data límit">
              <DataLimitEditor value={t.dataLimit} disabled={!canEdit} finalitzada={finalitzada} onSave={(dataLimit) => save({ dataLimit })} />
            </Propietat>
            <Propietat icon={Tag} label="Etiquetes">
              <EtiquetesEditor value={t.etiquetes} disabled={!canEdit} onChange={(etiquetes) => save({ etiquetes })} />
            </Propietat>
            <Propietat icon={Landmark} label="Decret">
              <DecretEditor
                apiBase={apiBase}
                decret={t.decret}
                teDecret={t.teDecret}
                potVeure={can("decrets", "VIEW")}
                disabled={!canEdit}
                onChange={(decretId) => save({ decretId })}
              />
            </Propietat>

            <div className="pt-12 mt-10 border-t border-border space-y-4 text-[11px] text-text-secondary">
              {t.creador && <p className="flex items-center gap-6">Creada per <Avatar membre={t.creador} size={16} ring={false} /> <span className="font-medium text-text-primary">{t.creador.name}</span></p>}
              <p>Creada el {formatDia(t.createdAt, { day: "numeric", month: "long", year: "numeric" })}</p>
              {t.completadaAt && <p>Completada el {formatDia(t.completadaAt, { day: "numeric", month: "long", year: "numeric" })}</p>}
            </div>
          </aside>
        </div>
      </div>
    </>
  );
}

// ─── Blocs ───────────────────────────────────────────────────────────────────

function Seccio({ icon: Icon, title, right, children }: { icon: typeof AlignLeft; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="flex items-center gap-8 mb-10">
        <Icon size={15} className="text-text-tertiary" />
        <h3 className="text-[13px] font-bold text-text-primary">{title}</h3>
        {right && <span className="ml-auto">{right}</span>}
      </div>
      {children}
    </section>
  );
}

function TitolEditable({ value, disabled, onSave }: { value: string; disabled: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <textarea
      rows={1}
      value={v}
      disabled={disabled}
      onChange={(e) => setV(e.target.value.replace(/\n/g, ""))}
      onBlur={() => v.trim() && v.trim() !== value && onSave(v.trim())}
      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), (e.target as HTMLTextAreaElement).blur())}
      className="w-full resize-none bg-transparent text-[22px] font-bold leading-tight text-text-primary outline-none rounded-small px-6 -mx-6 py-4 hover:bg-surface focus:bg-surface focus:ring-2 focus:ring-brand/20 [field-sizing:content]"
      maxLength={200}
    />
  );
}

function Descripcio({ value, disabled, onSave }: { value: string | null; disabled: boolean; onSave: (v: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  return (
    <Seccio icon={AlignLeft} title="Descripció">
      {editing ? (
        <div className="space-y-8">
          <textarea
            autoFocus
            rows={8}
            value={v}
            onChange={(e) => setV(e.target.value)}
            placeholder="Context, criteris d'acceptació, enllaços..."
            className="w-full text-[13px] leading-relaxed bg-surface border border-border rounded-card p-12 outline-none focus:border-brand/40 focus:ring-2 focus:ring-brand/10"
          />
          <div className="flex gap-6">
            <ActionButton size="sm" onClick={() => { onSave(v.trim() || null); setEditing(false); }}>Desar</ActionButton>
            <ActionButton size="sm" variant="ghost" onClick={() => { setV(value ?? ""); setEditing(false); }}>Cancel·la</ActionButton>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setEditing(true)}
          className="w-full text-left rounded-card p-12 bg-surface border border-border hover:border-slate-300 hover:shadow-card transition-[border-color,box-shadow] disabled:cursor-default disabled:hover:shadow-none disabled:hover:border-border"
        >
          {value ? (
            <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap break-words">{value}</p>
          ) : (
            <p className="text-[13px] text-text-tertiary">{disabled ? "Sense descripció" : "Afegeix una descripció..."}</p>
          )}
        </button>
      )}
    </Seccio>
  );
}

type Muts = ReturnType<typeof useTaulerMutations>;

function Subtasques({ t, membres, canEdit, m }: { t: TascaDetallDTO; membres: MembreTauler[]; canEdit: boolean; m: Muts }) {
  const [nova, setNova] = useState("");
  const total = t.llistaSubtasques.length;
  const fetes = t.llistaSubtasques.filter((s) => s.feta).length;
  const call = (url: string, method: string, body?: unknown) => m.detall.mutate({ url: `${t.id}/subtasques${url}`, method, body });

  return (
    <Seccio
      icon={ListChecks}
      title="Subtasques"
      right={total > 0 ? <span className="text-[12px] font-semibold text-text-tertiary tabular-nums">{fetes}/{total}</span> : undefined}
    >
      {total > 0 && <div className="mb-10"><ProgressBar value={fetes / total} className={fetes === total ? "bg-emerald-500" : "bg-sky-500"} /></div>}
      <div className="rounded-card border border-border bg-surface divide-y divide-border overflow-hidden">
        {t.llistaSubtasques.map((s, i) => {
          const ordres = t.llistaSubtasques.map((x) => x.ordre);
          const mou = (dir: -1 | 1) => {
            const ordre = ordreDesplacat(ordres, i, dir);
            if (ordre !== null) call(`/${s.id}`, "PATCH", { ordre });
          };
          return (
            <SubtascaFila
              key={s.id}
              s={s}
              membres={membres}
              canEdit={canEdit}
              call={call}
              onUp={i > 0 ? () => mou(-1) : undefined}
              onDown={i < total - 1 ? () => mou(1) : undefined}
              onConvert={() => m.convertir.mutate({ tascaId: t.id, subId: s.id })}
            />
          );
        })}
        {canEdit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!nova.trim()) return;
              call("", "POST", { titol: nova.trim() });
              setNova("");
            }}
            className="flex items-center gap-8 px-12 py-8"
          >
            <Plus size={14} className="text-text-tertiary" />
            <input
              value={nova}
              onChange={(e) => setNova(e.target.value)}
              aria-label="Nova subtasca"
              placeholder="Afegeix una subtasca i prem Enter"
              className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-tertiary"
              maxLength={300}
            />
          </form>
        )}
        {!canEdit && total === 0 && <p className="px-12 py-10 text-[12px] text-text-secondary">Sense subtasques</p>}
      </div>
    </Seccio>
  );
}

function SubtascaFila({
  s, membres, canEdit, call, onUp, onDown, onConvert,
}: {
  s: SubtascaDTO;
  membres: MembreTauler[];
  canEdit: boolean;
  call: (url: string, method: string, body?: unknown) => void;
  onUp?: () => void;
  onDown?: () => void;
  onConvert: () => void;
}) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(s.titol);
  return (
    <div className="group flex items-center gap-10 px-12 py-8 hover:bg-slate-50/60">
      <button
        type="button"
        disabled={!canEdit}
        onClick={() => call(`/${s.id}`, "PATCH", { feta: !s.feta })}
        className={`w-[18px] h-[18px] rounded-[5px] border-2 flex items-center justify-center shrink-0 transition-colors ${
          s.feta ? "bg-emerald-500 border-emerald-500 text-white" : "border-slate-300 hover:border-emerald-400"
        }`}
        aria-label={s.feta ? "Marcar com a pendent" : "Marcar com a feta"}
      >
        {s.feta && <Check size={12} strokeWidth={3} />}
      </button>
      {edit ? (
        <input
          autoFocus
          value={v}
          onChange={(e) => setV(e.target.value)}
          onBlur={() => { if (v.trim() && v.trim() !== s.titol) call(`/${s.id}`, "PATCH", { titol: v.trim() }); setEdit(false); }}
          onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setV(s.titol); setEdit(false); } }}
          className="flex-1 text-[13px] bg-transparent outline-none border-b border-brand/40"
        />
      ) : (
        <span
          onClick={() => canEdit && setEdit(true)}
          className={`flex-1 text-[13px] ${s.feta ? "line-through text-text-tertiary" : "text-text-primary"} ${canEdit ? "cursor-text" : ""}`}
        >
          {s.titol}
        </span>
      )}
      <Popover
        align="right"
        width={220}
        trigger={(_o, toggle) => (
          <button
            type="button"
            disabled={!canEdit}
            onClick={toggle}
            className="shrink-0 rounded-full"
            title={s.assignat ? s.assignat.name : "Assignar"}
            aria-label={s.assignat ? `Assignada a ${s.assignat.name}` : "Assignar la subtasca"}
          >
            {s.assignat ? (
              <Avatar membre={s.assignat} size={22} ring={false} />
            ) : (
              <span className="w-[22px] h-[22px] rounded-full border border-dashed border-slate-300 flex items-center justify-center text-slate-400 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                <UserPlus size={11} />
              </span>
            )}
          </button>
        )}
      >
        {(close) => (
          <MembresPicker
            membres={membres}
            selected={s.assignat ? [s.assignat.id] : []}
            onToggle={(id) => { call(`/${s.id}`, "PATCH", { assignatId: s.assignat?.id === id ? null : id }); close(); }}
          />
        )}
      </Popover>
      {canEdit && (
        <span className="flex items-center opacity-0 group-hover:opacity-100 focus-within:opacity-100">
          <button type="button" disabled={!onUp} onClick={onUp} className="p-3 text-slate-400 hover:text-text-primary disabled:opacity-30" aria-label="Moure amunt" title="Moure amunt">
            <ArrowUp size={13} />
          </button>
          <button type="button" disabled={!onDown} onClick={onDown} className="p-3 text-slate-400 hover:text-text-primary disabled:opacity-30" aria-label="Moure avall" title="Moure avall">
            <ArrowDown size={13} />
          </button>
          <button type="button" onClick={onConvert} className="p-3 text-slate-400 hover:text-brand" aria-label="Convertir en targeta" title="Convertir en targeta">
            <SquareArrowOutUpRight size={13} />
          </button>
          <button type="button" onClick={() => call(`/${s.id}`, "DELETE")} className="p-3 text-slate-300 hover:text-rose-500" aria-label="Eliminar subtasca" title="Eliminar subtasca">
            <Trash2 size={13} />
          </button>
        </span>
      )}
    </div>
  );
}

function tempsRelatiu(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "ara mateix";
  if (s < 3600) return `fa ${Math.round(s / 60)} min`;
  if (s < 86400) return `fa ${Math.round(s / 3600)} h`;
  if (s < 7 * 86400) return `fa ${Math.round(s / 86400)} dies`;
  return formatDia(iso, { day: "numeric", month: "short", year: "numeric" });
}

function Comentaris({ t, canEdit, canModerar, m }: { t: TascaDetallDTO; canEdit: boolean; canModerar: boolean; m: Muts }) {
  const { data: session } = useSession();
  const [text, setText] = useState("");
  const me = session?.user?.id;
  return (
    <Seccio icon={MessageSquare} title="Comentaris" right={<span className="text-[12px] text-text-tertiary tabular-nums">{t.llistaComentaris.length}</span>}>
      <div className="space-y-12">
        {t.llistaComentaris.map((c) => (
          <div key={c.id} className="group flex gap-10">
            {c.autor ? <Avatar membre={c.autor} size={28} ring={false} /> : <span className="w-[28px] h-[28px] rounded-full bg-slate-200 shrink-0" />}
            <div className="flex-1 min-w-0">
              <p className="text-[12px]">
                <span className="font-semibold text-text-primary">{c.autor?.name ?? "Usuari eliminat"}</span>
                <span className="text-text-tertiary ml-6">{tempsRelatiu(c.createdAt)}</span>
                {canEdit && (c.autor?.id === me || canModerar) && (
                  <button
                    type="button"
                    onClick={() => m.detall.mutate({ url: `${t.id}/comentaris/${c.id}`, method: "DELETE" })}
                    className="ml-8 text-text-tertiary hover:text-rose-600 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 text-[11px]"
                  >
                    Esborrar
                  </button>
                )}
              </p>
              <div className="mt-4 text-[13px] text-text-primary leading-relaxed whitespace-pre-wrap break-words bg-surface border border-border rounded-card rounded-tl-[4px] px-12 py-8">
                {c.text}
              </div>
            </div>
          </div>
        ))}
        {canEdit && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!text.trim()) return;
              m.detall.mutate({ url: `${t.id}/comentaris`, method: "POST", body: { text: text.trim() } }, { onSuccess: () => setText("") });
            }}
            className="bg-surface border border-border rounded-card focus-within:border-brand/40 focus-within:ring-2 focus-within:ring-brand/10"
          >
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) (e.currentTarget.form as HTMLFormElement).requestSubmit(); }}
              aria-label="Nou comentari"
              placeholder="Escriu un comentari... (Ctrl+Enter per enviar)"
              className="w-full resize-none bg-transparent text-[13px] outline-none px-12 pt-10"
              maxLength={5000}
            />
            <div className="flex justify-end px-8 pb-8">
              <ActionButton type="submit" size="sm" disabled={!text.trim()} loading={m.detall.isPending}>
                Comentar
              </ActionButton>
            </div>
          </form>
        )}
        {!canEdit && t.llistaComentaris.length === 0 && <p className="text-[12px] text-text-secondary">Sense comentaris</p>}
      </div>
    </Seccio>
  );
}

// ─── Editors de propietats ───────────────────────────────────────────────────

function Propietat({ icon: Icon, label, children }: { icon: typeof Flag; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_1fr] items-center gap-6 min-h-[36px]">
      <span className="flex items-center gap-6 text-[12px] text-text-secondary">
        <Icon size={13} className="text-text-tertiary" /> {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function SelectInline({
  value, options, onChange, disabled, render,
}: {
  value: string;
  options: Array<{ value: string; label: string; dot?: string }>;
  onChange: (v: string) => void;
  disabled: boolean;
  render?: (v: string) => React.ReactNode;
}) {
  const current = options.find((o) => o.value === value);
  return (
    <Popover
      block
      width={220}
      trigger={(open, toggle) => (
        <button
          type="button"
          disabled={disabled}
          onClick={toggle}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={`w-full min-w-0 flex items-center gap-6 px-8 py-5 rounded-small text-left text-[13px] text-text-primary transition-colors hover:bg-background disabled:hover:bg-transparent disabled:cursor-default ${open ? "bg-background" : ""}`}
        >
          {render ? render(value) : (
            <>
              {current?.dot && <span className={`w-[8px] h-[8px] rounded-full ${current.dot}`} />}
              <span className="truncate">{current?.label ?? "—"}</span>
            </>
          )}
        </button>
      )}
    >
      {(close) => (
        <div role="listbox">
          {options.map((o) => (
            <MenuItem
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              selected={o.value === value}
              onClick={() => { if (o.value !== value) onChange(o.value); close(); }}
            >
              {o.dot && <span className={`w-[8px] h-[8px] rounded-full shrink-0 ${o.dot}`} />}
              <span className="flex-1 truncate">{o.label}</span>
            </MenuItem>
          ))}
        </div>
      )}
    </Popover>
  );
}

function AssignatsEditor({ membres, selected, disabled, onChange }: { membres: MembreTauler[]; selected: MembreTauler[]; disabled: boolean; onChange: (ids: string[]) => void }) {
  const ids = selected.map((s) => s.id);
  return (
    <Popover
      block
      width={240}
      trigger={(open, toggle) => (
        <button
          type="button"
          disabled={disabled}
          onClick={toggle}
          aria-haspopup="true"
          aria-expanded={open}
          aria-label={selected.length ? `Assignada a ${selected.map((s) => s.name).join(", ")}` : "Assigna la targeta"}
          className={`w-full flex flex-wrap items-center gap-4 px-8 py-5 rounded-small text-left transition-colors hover:bg-background disabled:hover:bg-transparent ${open ? "bg-background" : ""}`}
        >
          {selected.length === 0 ? (
            <span className="text-[13px] text-text-tertiary">Ningú</span>
          ) : (
            selected.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-4 text-[12px] text-text-primary bg-background border border-border rounded-pill pr-8">
                <Avatar membre={s} size={20} ring={false} />
                {s.name.split(" ")[0]}
              </span>
            ))
          )}
        </button>
      )}
    >
      {() => (
        <MembresPicker
          membres={membres}
          selected={ids}
          onToggle={(id) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])}
        />
      )}
    </Popover>
  );
}

const PUNTS_FIB = [1, 2, 3, 5, 8, 13, 21];

function PuntsEditor({ value, disabled, onChange }: { value: number | null; disabled: boolean; onChange: (v: number | null) => void }) {
  return (
    <div className="flex flex-wrap gap-3 px-6" role="group" aria-label="Punts">
      {PUNTS_FIB.map((p) => (
        <button
          key={p}
          type="button"
          disabled={disabled}
          aria-pressed={value === p}
          onClick={() => onChange(value === p ? null : p)}
          className={`min-w-[26px] h-[26px] px-4 rounded-[6px] text-[11px] font-bold tabular-nums transition-colors disabled:cursor-default ${
            value === p ? "bg-brand text-white shadow-sm" : "bg-background text-text-secondary hover:bg-slate-200 disabled:hover:bg-background"
          }`}
        >
          {p}
        </button>
      ))}
    </div>
  );
}

function EtiquetesEditor({ value, disabled, onChange }: { value: string[]; disabled: boolean; onChange: (v: string[]) => void }) {
  const [nova, setNova] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-4 px-8 py-5">
      {value.map((e) => (
        <EtiquetaChip key={e} text={e} onRemove={disabled ? undefined : () => onChange(value.filter((x) => x !== e))} />
      ))}
      {!disabled && value.length < 8 && (
        <input
          value={nova}
          onChange={(e) => setNova(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === ",") && nova.trim()) {
              e.preventDefault();
              const t = nova.trim().toLowerCase();
              if (!value.includes(t)) onChange([...value, t]);
              setNova("");
            }
          }}
          placeholder={value.length ? "+ etiqueta" : "Afegeix..."}
          aria-label="Nova etiqueta (Enter per afegir)"
          className="flex-1 min-w-[70px] bg-transparent text-[12px] outline-none placeholder:text-text-tertiary"
          maxLength={30}
        />
      )}
      {disabled && value.length === 0 && <span className="text-[13px] text-text-tertiary">—</span>}
    </div>
  );
}

function DecretEditor({
  apiBase, decret, teDecret, potVeure, disabled, onChange,
}: {
  apiBase: string;
  decret: DecretVinculatDTO | null;
  teDecret: boolean;
  potVeure: boolean;
  disabled: boolean;
  onChange: (decretId: string | null) => void;
}) {
  const { basePath } = useMunicipi();
  const [q, setQ] = useState("");
  const [obert, setObert] = useState(false);
  const cerca = useQuery({
    queryKey: ["municipi-decrets-cerca", apiBase, q],
    queryFn: async () => {
      const res = await fetch(`${apiBase}/decrets?limit=8${q.trim() ? `&q=${encodeURIComponent(q.trim())}` : ""}`);
      if (!res.ok) throw new Error();
      return ((await res.json()) as { items: Array<{ id: string; titol: string; numero: string | null; data: string }> }).items;
    },
    enabled: obert && potVeure,
    staleTime: 30_000,
  });

  // Sense accés als decrets: només es diu si n'hi ha un de vinculat
  if (!potVeure) {
    return (
      <span className="inline-flex items-center gap-4 px-8 text-[13px] text-text-secondary">
        {teDecret ? <><Lock size={12} className="text-text-tertiary" /> Vinculat (sense accés)</> : "—"}
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2 min-w-0">
      {decret && (
        <Link
          href={`${basePath}/decrets/${decret.id}`}
          className="flex-1 min-w-0 flex items-center gap-6 px-8 py-5 rounded-small text-[13px] text-brand hover:bg-brand-light transition-colors"
          title={decret.titol}
        >
          <span className="truncate">
            {decret.numero && <span className="font-semibold tabular-nums">{decret.numero} · </span>}
            {decret.titol}
          </span>
        </Link>
      )}
      {!disabled && (
        <Popover
          align="right"
          block={!decret}
          width={320}
          trigger={(open, toggle) =>
            decret ? (
              <IconButton label="Canviar el decret" size={28} onClick={() => { setObert(true); toggle(); }} className={open ? "bg-background text-text-primary" : ""}>
                <Link2 size={13} />
              </IconButton>
            ) : (
              <button
                type="button"
                onClick={() => { setObert(true); toggle(); }}
                aria-haspopup="true"
                aria-expanded={open}
                className={`w-full flex items-center gap-6 px-8 py-5 rounded-small text-left text-[13px] text-text-secondary transition-colors hover:bg-background hover:text-text-primary ${open ? "bg-background" : ""}`}
              >
                <Plus size={13} className="text-text-tertiary shrink-0" /> <span className="whitespace-nowrap">Vincula un decret</span>
              </button>
            )
          }
        >
          {(close) => (
            <div>
              <MenuLabel>{decret ? "Canvia el decret" : "Vincula un decret"}</MenuLabel>
              <div className="px-2 pb-6">
                <SearchInput autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca per títol o número..." aria-label="Cerca decrets" />
              </div>
              <div className="max-h-[280px] overflow-y-auto space-y-2" role="listbox" aria-label="Decrets">
                {cerca.isLoading &&
                  [0, 1, 2].map((i) => (
                    <div key={i} className="px-8 py-8 space-y-4">
                      <span className="block h-[10px] w-4/5 rounded bg-slate-100 animate-pulse" />
                      <span className="block h-[8px] w-2/5 rounded bg-slate-100 animate-pulse" />
                    </div>
                  ))}
                {cerca.data?.map((d) => {
                  const sel = decret?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      role="option"
                      aria-selected={sel}
                      onClick={() => { onChange(d.id); close(); }}
                      className={`w-full flex items-start gap-8 text-left px-8 py-7 rounded-small transition-colors ${sel ? "bg-brand-light" : "hover:bg-background"}`}
                    >
                      <span className="mt-2 w-[22px] h-[22px] rounded-[6px] bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Landmark size={12} />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-[12px] font-medium text-text-primary line-clamp-2 leading-snug">{d.titol}</span>
                        <span className="block text-[11px] text-text-secondary mt-2 tabular-nums">
                          {d.numero ? `${d.numero} · ` : ""}{formatDia(d.data, { day: "numeric", month: "short", year: "numeric" })}
                        </span>
                      </span>
                      {sel && <Check size={13} className="mt-4 text-brand shrink-0" />}
                    </button>
                  );
                })}
                {cerca.data?.length === 0 && (
                  <EmptyState compact icon={<Landmark size={15} />} title={q.trim() ? "Cap coincidència" : "Encara no hi ha decrets"} text={q.trim() ? "Prova amb un altre títol o número." : undefined} />
                )}
                {cerca.isError && <p className="px-8 py-8 text-[12px] text-rose-600">No s&apos;han pogut carregar els decrets.</p>}
              </div>
              {decret && (
                <div className="mt-4 pt-4 border-t border-border">
                  <MenuItem tone="danger" onClick={() => { onChange(null); close(); }}>
                    <Unlink size={13} /> Desvincula el decret
                  </MenuItem>
                </div>
              )}
            </div>
          )}
        </Popover>
      )}
      {disabled && !decret && <span className="px-8 text-[13px] text-text-tertiary">—</span>}
    </div>
  );
}

/**
 * Data límit: es desa en perdre el focus (o amb Enter), no a cada tecla. Amb el
 * teclat, els camps de data emeten un canvi per cada dígit i desar-los
 * generava peticions (i entrades a l'historial) amb dates parcials.
 */
function DataLimitEditor({
  value, disabled, finalitzada, onSave,
}: {
  value: string | null;
  disabled: boolean;
  finalitzada: boolean;
  onSave: (v: string | null) => void;
}) {
  const actual = value ? value.slice(0, 10) : "";
  const [v, setV] = useState(actual);
  useEffect(() => setV(actual), [actual]);
  const confirma = () => {
    // Una data incompleta o invàlida deixa el camp buit: es restaura el valor desat
    if (v === actual) return;
    if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) { setV(actual); return; }
    onSave(v || null);
  };
  const vencuda = estatDataLimit(value, finalitzada) === "vencuda";
  return (
    <div className="flex items-center gap-2 min-w-0">
      <input
        type="date"
        disabled={disabled}
        value={v}
        aria-label="Data límit"
        onChange={(e) => setV(e.target.value)}
        onBlur={confirma}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") { e.stopPropagation(); setV(actual); }
        }}
        className={`flex-1 min-w-0 bg-transparent text-[13px] outline-none px-8 py-5 rounded-small transition-colors hover:bg-background focus:bg-background focus:ring-2 focus:ring-brand/15 disabled:hover:bg-transparent ${
          vencuda ? "text-rose-700 font-medium" : actual ? "text-text-primary" : "text-text-tertiary"
        }`}
      />
      {!disabled && actual && (
        <IconButton label="Treure la data límit" size={26} onClick={() => { setV(""); onSave(null); }}>
          <X size={13} />
        </IconButton>
      )}
    </div>
  );
}

function Historial({ activitat }: { activitat: ActivitatDTO[] }) {
  const [tot, setTot] = useState(false);
  const visibles = tot ? activitat : activitat.slice(0, 8);
  return (
    <Seccio icon={History} title="Historial" right={<span className="text-[12px] text-text-tertiary tabular-nums">{activitat.length}</span>}>
      {activitat.length === 0 ? (
        <p className="text-[12px] text-text-secondary px-12 py-10 rounded-card border border-dashed border-border">Encara no hi ha activitat registrada.</p>
      ) : (
        <ol className="relative space-y-10 before:absolute before:left-[10px] before:top-10 before:bottom-10 before:w-[2px] before:rounded-full before:bg-border">
          {visibles.map((a) => (
            <li key={a.id} className="relative flex items-start gap-10 text-[12px] leading-snug">
              <span className="relative z-[1] shrink-0 rounded-full ring-4 ring-background">
                {a.actor ? <Avatar membre={a.actor} size={22} ring={false} /> : <span className="block w-[22px] h-[22px] rounded-full bg-slate-200" />}
              </span>
              <p className="pt-[3px] min-w-0">
                <span className="font-semibold text-text-primary">{a.actor?.name ?? "Algú"}</span>{" "}
                <span className="text-text-secondary">{descriuActivitat(a.tipus, a.dades)}</span>
                <time className="text-text-tertiary ml-6 whitespace-nowrap" dateTime={a.createdAt} title={new Date(a.createdAt).toLocaleString("ca-ES")}>{tempsRelatiu(a.createdAt)}</time>
              </p>
            </li>
          ))}
        </ol>
      )}
      {activitat.length > 8 && (
        <button type="button" onClick={() => setTot(!tot)} className="mt-8 text-[12px] font-semibold text-brand hover:underline">
          {tot ? "Mostra'n menys" : `Mostra-ho tot (${activitat.length})`}
        </button>
      )}
    </Seccio>
  );
}

function DrawerSkeleton() {
  return (
    <div className="flex-1 flex flex-col" aria-busy="true" aria-label="Carregant la targeta">
      <div className="h-[51px] bg-surface border-b border-border" />
      <div className="grid grid-cols-1 md:grid-cols-[1fr_300px] flex-1">
        <div className="p-20 space-y-16">
          <div className="h-[26px] w-3/4 rounded bg-slate-200 animate-pulse" />
          <div className="h-[64px] rounded-card bg-white border border-border animate-pulse" />
          <div className="h-[44px] rounded-card bg-white border border-border animate-pulse" />
          <div className="h-[88px] rounded-card bg-white border border-border animate-pulse" />
        </div>
        <div className="hidden md:block p-16 border-l border-border bg-surface/70 space-y-12">
          {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-[20px] rounded bg-slate-100 animate-pulse" />)}
        </div>
      </div>
    </div>
  );
}
