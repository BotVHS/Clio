"use client";

/**
 * Membres d'un espai parlamentari: qui hi té accés, amb quin rol (permisos) i
 * quin càrrec dins del grup (diputat/da, portaveu, assessor/a...). Només usuaris
 * de Clio: el Parlament no té comptes exclusius.
 */

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Plus, Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { PARLAMENT_CARRECS, PARLAMENT_CARREC_LABELS, type ParlamentCarrecKey } from "@/lib/parlament-espai-permissions";
import type { ParlamentRolRow } from "./ParlamentRolsPanel";
import { ActionButton, Avatar, EmptyState, IconButton, fieldCls } from "./tauler/ui";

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
      <div className="border border-border rounded-card divide-y divide-border bg-surface" aria-busy="true">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-12 px-16 py-14">
            <span className="w-[34px] h-[34px] rounded-full bg-slate-100 animate-pulse" />
            <span className="flex-1 space-y-6">
              <span className="block h-[10px] w-[160px] rounded bg-slate-100 animate-pulse" />
              <span className="block h-[8px] w-[120px] rounded bg-slate-100 animate-pulse" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  const selfId = session?.user?.id;

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-12">
        <div className="max-w-xl">
          <h2 className="text-[15px] font-bold text-text-primary flex items-center gap-8">
            Membres de l&apos;espai
            <span className="min-w-[22px] h-[20px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-200/80 text-[11px] font-bold text-text-secondary tabular-nums">{membres.length}</span>
          </h2>
          <p className="text-[12px] text-text-secondary mt-2">
            Només aquests usuaris de Clio poden entrar a l&apos;espai. El rol decideix què poden fer; el càrrec és informatiu.
          </p>
        </div>
        {canEdit && !adding && (
          <ActionButton size="bar" onClick={() => setAdding(true)}>
            <UserPlus size={14} /> Afegir membre
          </ActionButton>
        )}
      </div>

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
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<Users size={20} />}
          title="Encara no hi ha cap membre"
          text="Afegeix-hi els diputats, assessors i la resta de l'equip del grup."
        />
      ) : (
        <div className="border border-border rounded-card divide-y divide-border bg-surface shadow-card">
          {membres.map((m) => {
            const isSelf = m.user.id === selfId;
            const editable = canEdit && (!isSelf || clioAdmin);
            return (
              <div key={m.id} className="px-16 py-12 hover:bg-slate-50/60 transition-colors first:rounded-t-card last:rounded-b-card">
                <div className="flex items-center gap-12 flex-wrap">
                  <span className={m.user.active ? "" : "opacity-40 grayscale"}>
                    <Avatar membre={{ id: m.user.id, name: m.user.name }} size={34} ring={false} />
                  </span>
                  <div className="flex-1 min-w-[180px]">
                    <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6 flex-wrap">
                      {m.user.name}
                      {isSelf && <span className="text-[11px] text-text-secondary font-normal">(tu)</span>}
                      {!editable && (
                        <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border text-brand border-brand/20 bg-brand-light">
                          {PARLAMENT_CARREC_LABELS[m.carrec] ?? m.carrec}
                        </span>
                      )}
                      {!m.user.active && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-red-200 bg-red-50 text-red-700">Desactivat</span>}
                    </p>
                    {m.user.email && <p className="text-[12px] text-text-secondary truncate">{m.user.email}</p>}
                  </div>

                  {editable ? (
                    <>
                      <select
                        value={m.carrec}
                        disabled={busyId === m.id}
                        onChange={(e) => patch(m, { carrec: e.target.value }, `${m.user.name}: càrrec actualitzat`)}
                        aria-label={`Càrrec de ${m.user.name}`}
                        className={`${fieldCls} !w-auto min-w-[130px] h-[32px] text-[12px] font-medium cursor-pointer`}
                      >
                        {PARLAMENT_CARRECS.map((c) => (
                          <option key={c} value={c}>{PARLAMENT_CARREC_LABELS[c]}</option>
                        ))}
                      </select>
                      <select
                        value={m.rol.id}
                        disabled={busyId === m.id || isSelf}
                        onChange={(e) => patch(m, { rolId: e.target.value }, `${m.user.name}: rol actualitzat`)}
                        aria-label={`Rol de ${m.user.name}`}
                        className={`${fieldCls} !w-auto min-w-[150px] h-[32px] text-[12px] font-medium cursor-pointer`}
                      >
                        {rols.map((r) => (
                          <option key={r.id} value={r.id}>{r.nom}</option>
                        ))}
                      </select>
                    </>
                  ) : (
                    <span className="text-[12px] font-medium px-10 py-[3px] rounded-pill border border-border bg-background text-text-secondary">{m.rol.nom}</span>
                  )}

                  {editable &&
                    (confirmRemove === m.id ? (
                      <span className="flex items-center gap-4">
                        <ActionButton size="sm" variant="danger" onClick={() => remove(m)} loading={busyId === m.id}>
                          Treure l&apos;accés
                        </ActionButton>
                        <ActionButton size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>
                          No
                        </ActionButton>
                      </span>
                    ) : (
                      <IconButton label={`Treure l'accés de ${m.user.name}`} tone="danger" onClick={() => setConfirmRemove(m.id)}>
                        <Trash2 size={14} />
                      </IconButton>
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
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
    <form onSubmit={handleSubmit} className="border border-brand/20 rounded-card p-16 bg-surface shadow-card space-y-12">
      <h3 className="text-[14px] font-bold text-text-primary flex items-center gap-8">
        <UserPlus size={15} className="text-brand" /> Afegir un membre
      </h3>
      <p className="text-[12px] text-text-secondary">Dona accés a l&apos;espai a un usuari de Clio, amb el rol i el càrrec que triïs.</p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-12">
        <Input label="Email de l'usuari" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
        <label className="flex flex-col gap-4">
          <span className="text-section-label uppercase text-text-secondary">Càrrec</span>
          <select value={carrec} onChange={(e) => setCarrec(e.target.value as ParlamentCarrecKey)} className={`${fieldCls} h-[42px] text-[14px] cursor-pointer`}>
            {PARLAMENT_CARRECS.map((c) => (
              <option key={c} value={c}>{PARLAMENT_CARREC_LABELS[c]}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-4">
          <span className="text-section-label uppercase text-text-secondary">Rol</span>
          <select value={rolId} onChange={(e) => setRolId(e.target.value)} className={`${fieldCls} h-[42px] text-[14px] cursor-pointer`} required>
            {rols.map((r) => (
              <option key={r.id} value={r.id}>{r.nom}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-8 justify-end pt-4">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel·lar</Button>
        <Button type="submit" size="sm" loading={saving} disabled={!rolId}>
          {!saving && <Plus size={12} />} Donar accés
        </Button>
      </div>
    </form>
  );
}
