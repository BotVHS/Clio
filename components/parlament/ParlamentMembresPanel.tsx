"use client";

/**
 * Membres d'un espai parlamentari: qui hi té accés, amb quin rol (permisos) i
 * quin càrrec dins del grup (diputat/da, portaveu, assessor/a...). Només usuaris
 * de Clio: el Parlament no té comptes exclusius.
 */

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Lock, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { PARLAMENT_CARRECS, PARLAMENT_CARREC_LABELS, type ParlamentCarrecKey } from "@/lib/parlament-espai-permissions";
import type { ParlamentRolRow } from "./ParlamentRolsPanel";
import { Avatar } from "./tauler/ui";
import { ActionButton, CarrecBadge, Field, ConfirmDialog, EmptyState, IconButton, SectionCard, SectionHeader, SkeletonRows, StatusBadge, controlCls, fieldCls } from "./ui";

interface MembreRow {
  id: string;
  createdAt: string;
  carrec: ParlamentCarrecKey;
  rol: { id: string; nom: string; sistema: boolean };
  /** email: null si qui mira no pot gestionar membres */
  user: { id: string; name: string; email: string | null; active: boolean };
}

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ParlamentMembresPanel({ apiBase, canEdit, clioAdmin }: { apiBase: string; canEdit: boolean; clioAdmin: boolean }) {
  const { data: session } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();
  const [membres, setMembres] = useState<MembreRow[] | null>(null);
  const [rols, setRols] = useState<ParlamentRolRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([
        fetch(`${apiBase}/membres`).then((res) => jsonOrThrow<MembreRow[]>(res, "Error carregant els membres")),
        fetch(`${apiBase}/rols`).then((res) => jsonOrThrow<ParlamentRolRow[]>(res, "Error carregant els rols")),
      ]);
      setMembres(m);
      setRols(r);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant els membres");
      setMembres((prev) => prev ?? []);
    }
  }, [apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  async function patch(m: MembreRow, body: { rolId?: string; carrec?: string }, ok: string) {
    setBusyId(m.id);
    try {
      await jsonOrThrow(
        await fetch(`${apiBase}/membres/${m.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        "Error desant el canvi"
      );
      toastSuccess(ok);
      await load();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error desant el canvi");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(m: MembreRow) {
    setBusyId(m.id);
    try {
      await jsonOrThrow(await fetch(`${apiBase}/membres/${m.id}`, { method: "DELETE" }), "Error traient el membre");
      toastSuccess(`${m.user.name} ja no té accés a l'espai`);
      setConfirmRemove(null);
      await load();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error traient el membre");
    } finally {
      setBusyId(null);
    }
  }

  if (!membres) {
    return (
      <div className="space-y-14">
        <SectionHeader title="Membres de l'espai" description="Carregant…" />
        <SkeletonRows rows={4} />
      </div>
    );
  }

  const selfId = session?.user?.id;
  const perTreure = confirmRemove ? membres.find((m) => m.id === confirmRemove) ?? null : null;
  const fieldSel = `${fieldCls} h-[32px] text-[12px] font-medium cursor-pointer`;

  return (
    <div className="space-y-14">
      <SectionHeader
        title="Membres de l'espai"
        count={membres.length}
        description="Només aquests usuaris de Clio poden entrar a l'espai. El rol decideix què poden fer; el càrrec és informatiu."
        actions={
          canEdit && !adding ? (
            <ActionButton size="bar" onClick={() => setAdding(true)}>
              <UserPlus size={14} /> Afegir membre
            </ActionButton>
          ) : undefined
        }
      />

      {adding && (
        <AfegirMembreForm
          apiBase={apiBase}
          rols={rols}
          onCancel={() => setAdding(false)}
          onAdded={async (nom) => {
            setAdding(false);
            toastSuccess(`${nom} ja té accés a l'espai`);
            await load();
          }}
        />
      )}

      {membres.length === 0 ? (
        <EmptyState
          icon={<Users size={20} />}
          title="Encara no hi ha cap membre"
          text="Afegeix-hi els diputats, assessors i la resta de l'equip del grup."
          action={canEdit && !adding ? <ActionButton onClick={() => setAdding(true)}><UserPlus size={14} /> Afegir membre</ActionButton> : undefined}
        />
      ) : (
        <div className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
          <div className="hidden md:grid grid-cols-[minmax(0,1fr)_150px_170px_40px] gap-12 items-center px-16 h-[36px] bg-background border-b border-border text-[11px] font-semibold text-text-secondary">
            <span>Persona</span>
            <span>Càrrec</span>
            <span>Rol</span>
            <span className="sr-only">Accions</span>
          </div>
          <ul className="divide-y divide-border">
            {membres.map((m) => {
              const isSelf = m.user.id === selfId;
              const editable = canEdit && (!isSelf || clioAdmin);
              return (
                <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_150px_170px_40px] gap-x-12 gap-y-10 items-center px-16 py-12 hover:bg-slate-50/60 transition-colors">
                  <div className="flex items-center gap-12 min-w-0">
                    <span className={m.user.active ? "" : "opacity-40 grayscale"}>
                      <Avatar membre={{ id: m.user.id, name: m.user.name }} size={36} ring={false} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6 flex-wrap">
                        <span className="truncate">{m.user.name}</span>
                        {isSelf && <StatusBadge size="xs" tone="brand">Tu</StatusBadge>}
                        {!m.user.active && <StatusBadge size="xs" tone="danger">Desactivat</StatusBadge>}
                      </p>
                      {m.user.email && <p className="text-[12px] text-text-secondary truncate">{m.user.email}</p>}
                    </div>
                  </div>

                  {/* Accions (mòbil: a la dreta de la persona) */}
                  <div className="md:order-last flex justify-end">
                    {editable ? (
                      <IconButton label={`Treure l'accés de ${m.user.name}`} tone="danger" size={32} onClick={() => setConfirmRemove(m.id)}>
                        <Trash2 size={14} />
                      </IconButton>
                    ) : (
                      <span className="w-[32px]" aria-hidden />
                    )}
                  </div>

                  {editable ? (
                    <>
                      <label className="col-span-2 md:col-span-1 min-w-0">
                        <span className="md:sr-only block text-[11px] font-medium text-text-tertiary mb-4">Càrrec</span>
                        <select
                          value={m.carrec}
                          disabled={busyId === m.id}
                          onChange={(e) => patch(m, { carrec: e.target.value }, `${m.user.name}: càrrec actualitzat`)}
                          aria-label={`Càrrec de ${m.user.name}`}
                          className={fieldSel}
                        >
                          {PARLAMENT_CARRECS.map((c) => (
                            <option key={c} value={c}>{PARLAMENT_CARREC_LABELS[c]}</option>
                          ))}
                        </select>
                      </label>
                      <label className="col-span-2 md:col-span-1 min-w-0">
                        <span className="md:sr-only block text-[11px] font-medium text-text-tertiary mb-4">Rol</span>
                        <select
                          value={m.rol.id}
                          disabled={busyId === m.id || isSelf}
                          onChange={(e) => patch(m, { rolId: e.target.value }, `${m.user.name}: rol actualitzat`)}
                          aria-label={`Rol de ${m.user.name}`}
                          title={isSelf ? "No pots canviar el teu propi rol" : undefined}
                          className={fieldSel}
                        >
                          {rols.map((r) => (
                            <option key={r.id} value={r.id}>{r.nom}</option>
                          ))}
                        </select>
                      </label>
                    </>
                  ) : (
                    <>
                      <span className="col-span-2 md:col-span-1 flex md:block items-center gap-6">
                        <CarrecBadge emphasis>{PARLAMENT_CARREC_LABELS[m.carrec] ?? m.carrec}</CarrecBadge>
                      </span>
                      <span className="col-span-2 md:col-span-1 -mt-6 md:mt-0">
                        <StatusBadge icon={m.rol.sistema ? <Lock size={10} aria-hidden /> : undefined}>{m.rol.nom}</StatusBadge>
                      </span>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <ConfirmDialog
        open={!!perTreure}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => perTreure && remove(perTreure)}
        loading={!!perTreure && busyId === perTreure.id}
        title="Treure l'accés a l'espai"
        confirmLabel="Treure l'accés"
        confirmIcon={<Trash2 size={14} />}
      >
        <strong className="text-text-primary">{perTreure?.user.name}</strong> deixarà de poder entrar a l&apos;espai parlamentari. Les seves targetes i comentaris del tauler es conserven. Li pots tornar a donar accés quan vulguis.
      </ConfirmDialog>
    </div>
  );
}

function AfegirMembreForm({
  apiBase,
  rols,
  onCancel,
  onAdded,
}: {
  apiBase: string;
  rols: ParlamentRolRow[];
  onCancel: () => void;
  onAdded: (nom: string) => void;
}) {
  const { error: toastError } = useToast();
  const [email, setEmail] = useState("");
  const defaultRol = rols.find((r) => !r.sistema) ?? rols[0];
  const [rolId, setRolId] = useState(defaultRol?.id ?? "");
  const [carrec, setCarrec] = useState<ParlamentCarrecKey>("ASSESSOR");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const m = await jsonOrThrow<MembreRow>(
        await fetch(`${apiBase}/membres`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, rolId, carrec }),
        }),
        "Error afegint el membre"
      );
      onAdded(m.user.name);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error afegint el membre");
    } finally {
      setSaving(false);
    }
  }

  return (
    <SectionCard as="form" onSubmitForm={handleSubmit} title="Afegir un membre" icon={<UserPlus size={15} />} description="Dona accés a l'espai a un usuari de Clio, amb el rol i el càrrec que triïs." className="border-brand/25"
      footer={
        <>
          <ActionButton variant="ghost" onClick={onCancel}>Cancel·lar</ActionButton>
          <ActionButton type="submit" loading={saving} disabled={!rolId || !email.trim()}>
            <Plus size={14} /> Donar accés
          </ActionButton>
        </>
      }
    >
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-12">
        <Field label="Email de l'usuari">
          <input className={controlCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" autoFocus placeholder="nom@domini.cat" />
        </Field>
        <Field label="Càrrec">
          <select value={carrec} onChange={(e) => setCarrec(e.target.value as ParlamentCarrecKey)} className={`${controlCls} cursor-pointer`}>
            {PARLAMENT_CARRECS.map((c) => (
              <option key={c} value={c}>{PARLAMENT_CARREC_LABELS[c]}</option>
            ))}
          </select>
        </Field>
        <Field label="Rol">
          <select value={rolId} onChange={(e) => setRolId(e.target.value)} className={`${controlCls} cursor-pointer`} required>
            {rols.map((r) => (
              <option key={r.id} value={r.id}>{r.nom}</option>
            ))}
          </select>
        </Field>
      </div>
    </SectionCard>
  );
}
