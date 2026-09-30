"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlignLeft, Archive, ArchiveRestore, ArrowDown, ArrowUp, CalendarClock, Check, Columns3, Copy, Flag, Hash, History,
  Landmark, Link2, ListChecks, Loader2, Lock, MessageSquare, Plus, Rocket, SquareArrowOutUpRight, Tag, Trash2, UserPlus, Users, X,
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
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type SubtascaDTO,
  type TascaDetallDTO,
  type ActivitatDTO,
  type DecretVinculatDTO,
} from "@/lib/municipi-tauler";
import { useTascaDetall, useTaulerMutations, type TascaPatch } from "./useTauler";
import { Avatar, BodyPortal, EtiquetaChip, MembresPicker, Popover, PrioritatIcon, ProgressBar, TipusIcon, formatDia } from "./ui";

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
    return (
      <div className="flex-1 flex items-center justify-center text-text-tertiary">
        {isError ? <p className="text-[13px]">No s&apos;ha pogut carregar la targeta.</p> : <Loader2 size={20} className="animate-spin" />}
      </div>
    );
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
      <header className="flex items-center gap-10 px-20 py-12 bg-surface border-b border-border">
        <TipusIcon tipus={t.tipus} size={13} />
        <span className="text-[12px] font-bold text-text-tertiary tabular-nums">{clauTasca(slug, t.numero)}</span>
        {finalitzada && (
          <span className="inline-flex items-center gap-4 text-[10px] font-bold uppercase tracking-wide text-emerald-700 bg-emerald-50 px-6 py-[2px] rounded-pill">
            <Check size={11} /> Completada
          </span>
        )}
        <span className="ml-auto flex items-center gap-4">
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}?tasca=${t.id}`)}
            className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background"
            title="Copiar l'enllaç"
          >
            <Link2 size={15} />
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => m.duplica.mutate(t.id, { onSuccess: (nova) => onOpen?.(nova.id) })}
              disabled={m.duplica.isPending}
              className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-40"
              title="Duplicar la targeta"
            >
              <Copy size={15} />
            </button>
          )}
          {canEdit && !t.sprintTancat &&
            (t.arxivadaAt ? (
              <button
                type="button"
                onClick={() => m.lot.mutate({ ids: [t.id], accio: { accio: "desarxivar" } })}
                className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background"
                title="Recuperar de l'arxiu"
              >
                <ArchiveRestore size={15} />
              </button>
            ) : confirmArxiu ? (
              <span className="flex items-center gap-6 text-[12px]">
                <button
                  type="button"
                  onClick={() => m.lot.mutate({ ids: [t.id], accio: { accio: "arxivar" } }, { onSuccess: onClose })}
                  className="px-8 py-4 rounded-small bg-slate-700 text-white font-semibold hover:bg-slate-800"
                  title={enSprintObert ? "La targeta sortirà del sprint" : undefined}
                >
                  Arxivar{enSprintObert ? " i treure del sprint" : ""}
                </button>
                <button type="button" onClick={() => setConfirmArxiu(false)} className="text-text-tertiary hover:text-text-primary">No</button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => (enSprintObert ? setConfirmArxiu(true) : m.lot.mutate({ ids: [t.id], accio: { accio: "arxivar" } }, { onSuccess: onClose }))}
                className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background"
                title="Arxivar la targeta"
              >
                <Archive size={15} />
              </button>
            ))}
          {canEdit &&
            (confirmDelete ? (
              <span className="flex items-center gap-6 text-[12px]">
                <button
                  type="button"
                  onClick={() => m.elimina.mutate(t.id, { onSuccess: onClose })}
                  className="px-8 py-4 rounded-small bg-rose-600 text-white font-semibold hover:bg-rose-700"
                >
                  Eliminar
                </button>
                <button type="button" onClick={() => setConfirmDelete(false)} className="text-text-tertiary hover:text-text-primary">No</button>
              </span>
            ) : (
              <button type="button" onClick={() => setConfirmDelete(true)} className="p-6 rounded-small text-text-tertiary hover:text-rose-600 hover:bg-rose-50" title="Eliminar la targeta">
                <Trash2 size={15} />
              </button>
            ))}
          <button type="button" onClick={onClose} className="p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background" aria-label="Tancar">
            <X size={17} />
          </button>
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
        <div className="grid grid-cols-1 md:grid-cols-[1fr_260px]">
          {/* Contingut principal */}
          <div className="p-20 space-y-24 min-w-0">
            <TitolEditable value={t.titol} disabled={!canEdit} onSave={(titol) => save({ titol })} />
            <Descripcio value={t.descripcio} disabled={!canEdit} onSave={(descripcio) => save({ descripcio })} />
            <Subtasques t={t} membres={membres} canEdit={canEdit} m={m} />
            <Comentaris t={t} canEdit={canEdit} canModerar={canModerar} m={m} />
            <Historial activitat={t.activitat} />
          </div>

          {/* Propietats */}
          <aside className="p-16 md:border-l border-border bg-surface/60 space-y-4">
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
              <input
                type="date"
                disabled={!canEdit}
                value={t.dataLimit ? t.dataLimit.slice(0, 10) : ""}
                onChange={(e) => save({ dataLimit: e.target.value || null })}
                className="w-full bg-transparent text-[13px] text-text-primary outline-none px-6 py-4 rounded-small hover:bg-background focus:bg-background disabled:opacity-70"
              />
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

            <div className="pt-12 mt-8 border-t border-border space-y-4 text-[11px] text-text-tertiary">
              {t.creador && <p className="flex items-center gap-6">Creada per <Avatar membre={t.creador} size={16} ring={false} /> {t.creador.name}</p>}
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
            <button type="button" onClick={() => { onSave(v.trim() || null); setEditing(false); }} className="text-[12px] font-semibold px-12 py-6 rounded-small bg-brand text-white hover:bg-brand-hover">
              Desar
            </button>
            <button type="button" onClick={() => { setV(value ?? ""); setEditing(false); }} className="text-[12px] px-10 py-6 text-text-tertiary hover:text-text-primary">
              Cancel·la
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setEditing(true)}
          className="w-full text-left rounded-card p-12 bg-surface border border-border hover:border-slate-300 transition-colors disabled:cursor-default"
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
              placeholder="Afegeix una subtasca i prem Enter"
              className="flex-1 bg-transparent text-[13px] outline-none placeholder:text-text-tertiary"
              maxLength={300}
            />
          </form>
        )}
        {!canEdit && total === 0 && <p className="px-12 py-10 text-[12px] text-text-tertiary">Sense subtasques</p>}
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
          <button type="button" disabled={!canEdit} onClick={toggle} className="shrink-0" title={s.assignat ? s.assignat.name : "Assignar"}>
            {s.assignat ? (
              <Avatar membre={s.assignat} size={22} ring={false} />
            ) : (
              <span className="w-[22px] h-[22px] rounded-full border border-dashed border-slate-300 flex items-center justify-center text-slate-400 opacity-0 group-hover:opacity-100">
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
                    className="ml-8 text-text-tertiary hover:text-rose-600 opacity-0 group-hover:opacity-100 text-[11px]"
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
              placeholder="Escriu un comentari... (Ctrl+Enter per enviar)"
              className="w-full resize-none bg-transparent text-[13px] outline-none px-12 pt-10"
              maxLength={5000}
            />
            <div className="flex justify-end px-8 pb-8">
              <button type="submit" disabled={!text.trim() || m.detall.isPending} className="text-[12px] font-semibold px-12 py-5 rounded-small bg-brand text-white hover:bg-brand-hover disabled:opacity-40">
                Comentar
              </button>
            </div>
          </form>
        )}
        {!canEdit && t.llistaComentaris.length === 0 && <p className="text-[12px] text-text-tertiary">Sense comentaris</p>}
      </div>
    </Seccio>
  );
}

// ─── Editors de propietats ───────────────────────────────────────────────────

function Propietat({ icon: Icon, label, children }: { icon: typeof Flag; label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[100px_1fr] items-center gap-6 min-h-[34px]">
      <span className="flex items-center gap-6 text-[12px] text-text-tertiary">
        <Icon size={13} /> {label}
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
      width={220}
      trigger={(_o, toggle) => (
        <button
          type="button"
          disabled={disabled}
          onClick={toggle}
          className="w-full flex items-center gap-6 px-6 py-4 rounded-small text-left text-[13px] text-text-primary hover:bg-background disabled:hover:bg-transparent disabled:cursor-default"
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
        <div>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              onClick={() => { if (o.value !== value) onChange(o.value); close(); }}
              className={`w-full flex items-center gap-8 px-6 py-5 rounded-small text-left text-[13px] ${o.value === value ? "bg-brand-light" : "hover:bg-background"}`}
            >
              {o.dot && <span className={`w-[8px] h-[8px] rounded-full ${o.dot}`} />}
              <span className="flex-1 truncate">{o.label}</span>
              {o.value === value && <Check size={13} className="text-brand" />}
            </button>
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
      width={240}
      trigger={(_o, toggle) => (
        <button type="button" disabled={disabled} onClick={toggle} className="w-full flex flex-wrap items-center gap-4 px-6 py-4 rounded-small text-left hover:bg-background disabled:hover:bg-transparent">
          {selected.length === 0 ? (
            <span className="text-[13px] text-text-tertiary">Ningú</span>
          ) : (
            selected.map((s) => (
              <span key={s.id} className="inline-flex items-center gap-4 text-[12px] text-text-primary bg-background rounded-pill pr-6">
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
    <div className="flex flex-wrap gap-3 px-4">
      {PUNTS_FIB.map((p) => (
        <button
          key={p}
          type="button"
          disabled={disabled}
          onClick={() => onChange(value === p ? null : p)}
          className={`min-w-[24px] h-[24px] px-4 rounded-[6px] text-[11px] font-bold tabular-nums transition-colors ${
            value === p ? "bg-brand text-white" : "bg-background text-text-secondary hover:bg-slate-200"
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
    <div className="flex flex-wrap items-center gap-4 px-6 py-4">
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
          placeholder={value.length ? "+" : "Afegeix..."}
          className="flex-1 min-w-[60px] bg-transparent text-[12px] outline-none placeholder:text-text-tertiary"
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
    return <span className="px-6 text-[13px] text-text-tertiary">{teDecret ? "Vinculat (sense accés)" : "—"}</span>;
  }

  return (
    <div className="flex items-center gap-4 min-w-0">
      {decret && (
        <Link href={`${basePath}/decrets/${decret.id}`} className="flex-1 min-w-0 px-6 py-4 text-[13px] text-brand hover:underline truncate" title={decret.titol}>
          {decret.numero ? `${decret.numero} · ` : ""}{decret.titol}
        </Link>
      )}
      {!disabled && (
        <Popover
          align="right"
          width={300}
          trigger={(_o, toggle) => (
            <button
              type="button"
              onClick={() => { setObert(true); toggle(); }}
              className={`${decret ? "shrink-0 p-4" : "text-left px-6 py-4 whitespace-nowrap"} rounded-small text-[13px] text-text-tertiary hover:bg-background hover:text-text-primary`}
              title={decret ? "Canviar el decret" : "Vincular un decret"}
            >
              {decret ? <Link2 size={13} /> : "Vincula un decret..."}
            </button>
          )}
        >
          {(close) => (
            <div className="space-y-4">
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cerca per títol o número..."
                className="w-full px-8 py-5 text-[12px] bg-background border border-border rounded-small outline-none focus:border-text-tertiary"
              />
              <div className="max-h-[260px] overflow-y-auto">
                {cerca.isLoading && <p className="px-6 py-6 text-[12px] text-text-tertiary">Cercant...</p>}
                {cerca.data?.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => { onChange(d.id); close(); }}
                    className={`w-full text-left px-6 py-5 rounded-small text-[12px] ${decret?.id === d.id ? "bg-brand-light" : "hover:bg-background"}`}
                  >
                    <span className="block text-text-primary line-clamp-2">{d.titol}</span>
                    <span className="block text-[11px] text-text-tertiary">
                      {d.numero ? `${d.numero} · ` : ""}{formatDia(d.data, { day: "numeric", month: "short", year: "numeric" })}
                    </span>
                  </button>
                ))}
                {cerca.data?.length === 0 && <p className="px-6 py-6 text-[12px] text-text-tertiary">Cap decret</p>}
                {cerca.isError && <p className="px-6 py-6 text-[12px] text-rose-600">No s&apos;han pogut carregar els decrets</p>}
              </div>
              {decret && (
                <button type="button" onClick={() => { onChange(null); close(); }} className="w-full text-left px-6 py-5 rounded-small text-[12px] text-rose-600 hover:bg-rose-50">
                  Desvincula el decret
                </button>
              )}
            </div>
          )}
        </Popover>
      )}
      {disabled && !decret && <span className="px-6 text-[13px] text-text-tertiary">—</span>}
    </div>
  );
}

function Historial({ activitat }: { activitat: ActivitatDTO[] }) {
  const [tot, setTot] = useState(false);
  const visibles = tot ? activitat : activitat.slice(0, 8);
  return (
    <Seccio icon={History} title="Historial" right={<span className="text-[12px] text-text-tertiary tabular-nums">{activitat.length}</span>}>
      {activitat.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Encara no hi ha activitat registrada.</p>
      ) : (
        <ol className="relative space-y-8 pl-16 before:absolute before:left-[5px] before:top-4 before:bottom-4 before:w-[1px] before:bg-border">
          {visibles.map((a) => (
            <li key={a.id} className="relative text-[12px] leading-snug">
              <span className="absolute -left-16 top-[5px] w-[11px] h-[11px] rounded-full bg-surface border-2 border-slate-300" />
              <span className="font-semibold text-text-primary">{a.actor?.name ?? "Algú"}</span>{" "}
              <span className="text-text-secondary">{descriuActivitat(a.tipus, a.dades)}</span>
              <span className="text-text-tertiary ml-6 whitespace-nowrap" title={new Date(a.createdAt).toLocaleString("ca-ES")}>{tempsRelatiu(a.createdAt)}</span>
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
