"use client";

/**
 * Usuaris d'un espai municipal: qui hi té accés i amb quin rol.
 *
 *  - "Usuari exclusiu": compte nou que només pot entrar a municipis (no a Clio).
 *  - "Usuari existent" (només administradors de Clio): afegeix un compte que ja
 *    existeix, típicament un usuari de Clio.
 *
 * S'usa dins de l'espai (/municipi/{slug}/usuaris) i a /admin/municipis.
 */

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { KeyRound, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { ParlamentRolRow } from "./ParlamentRolsPanel";
import { ActionButton, Avatar, EmptyState, IconButton, fieldCls } from "./tauler/ui";

interface MembreRow {
  id: string;
  createdAt: string;
  rol: { id: string; nom: string; sistema: boolean };
  /** email: null si qui mira no pot gestionar usuaris */
  user: { id: string; name: string; email: string | null; active: boolean; parlamentOnly: boolean };
}

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ParlamentMembresPanel({
  apiBase,
  canEdit,
  clioAdmin,
}: {
  apiBase: string;
  canEdit: boolean;
  clioAdmin: boolean;
}) {
  const { data: session } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();
  const [membres, setMembres] = useState<MembreRow[] | null>(null);
  const [rols, setRols] = useState<ParlamentRolRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([
        fetch(`${apiBase}/membres`).then((res) => jsonOrThrow<MembreRow[]>(res, "Error carregant els usuaris")),
        fetch(`${apiBase}/rols`).then((res) => jsonOrThrow<ParlamentRolRow[]>(res, "Error carregant els rols")),
      ]);
      setMembres(m);
      setRols(r);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant els usuaris");
      setMembres((prev) => prev ?? []);
    }
  }, [apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  async function changeRol(m: MembreRow, rolId: string) {
    setBusyId(m.id);
    try {
      await jsonOrThrow(
        await fetch(`${apiBase}/membres/${m.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ rolId }),
        }),
        "Error canviant el rol"
      );
      toastSuccess(`${m.user.name}: rol actualitzat`);
      await load();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error canviant el rol");
    } finally {
      setBusyId(null);
    }
  }

  async function remove(m: MembreRow) {
    setBusyId(m.id);
    try {
      const r = await jsonOrThrow<{ desactivat?: boolean }>(
        await fetch(`${apiBase}/membres/${m.id}`, { method: "DELETE" }),
        "Error traient l'usuari"
      );
      toastSuccess(r.desactivat ? `${m.user.name} tret del municipi (compte desactivat)` : `${m.user.name} tret del municipi`);
      setConfirmRemove(null);
      await load();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error traient l'usuari");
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
            Usuaris amb accés
            <span className="min-w-[22px] h-[20px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-200/80 text-[11px] font-bold text-text-secondary tabular-nums">{membres.length}</span>
          </h2>
          <p className="text-[12px] text-text-secondary mt-2">
            Només aquests usuaris poden entrar al municipi. Els comptes exclusius no tenen accés a Clio.
          </p>
        </div>
        {canEdit && !adding && (
          <ActionButton size="bar" onClick={() => setAdding(true)}>
            <UserPlus size={14} /> Afegir usuari
          </ActionButton>
        )}
      </div>

      {adding && (
        <AfegirMembreForm
          apiBase={apiBase}
          rols={rols}
          clioAdmin={clioAdmin}
          onCancel={() => setAdding(false)}
          onAdded={async (nom) => {
            setAdding(false);
            toastSuccess(`${nom} ja té accés al municipi`);
            await load();
          }}
        />
      )}

      {membres.length === 0 ? (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<Users size={20} />}
          title="Encara no hi ha cap usuari"
          text="Afegeix-hi usuaris perquè puguin entrar al municipi."
        />
      ) : (
        <div className="border border-border rounded-card divide-y divide-border bg-surface shadow-card">
          {membres.map((m) => {
            const isSelf = m.user.id === selfId;
            const editable = canEdit && (!isSelf || clioAdmin);
            return (
              <div key={m.id} className="px-16 py-12 space-y-10 hover:bg-slate-50/60 transition-colors first:rounded-t-card last:rounded-b-card">
                <div className="flex items-center gap-12 flex-wrap">
                  <span className={m.user.active ? "" : "opacity-40 grayscale"}>
                    <Avatar membre={{ id: m.user.id, name: m.user.name }} size={34} ring={false} />
                  </span>
                  <div className="flex-1 min-w-[180px]">
                    <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6 flex-wrap">
                      {m.user.name}
                      {isSelf && <span className="text-[11px] text-text-secondary font-normal">(tu)</span>}
                      <span
                        className={`text-[10px] font-semibold px-6 py-[1px] rounded-pill border ${
                          m.user.parlamentOnly
                            ? "text-slate-700 border-slate-200 bg-slate-50"
                            : "text-brand border-brand/20 bg-brand-light"
                        }`}
                      >
                        {m.user.parlamentOnly ? "Exclusiu municipi" : "Usuari de Clio"}
                      </span>
                      {!m.user.active && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-red-200 bg-red-50 text-red-700">Desactivat</span>}
                    </p>
                    {m.user.email && <p className="text-[12px] text-text-secondary truncate">{m.user.email}</p>}
                  </div>

                  {editable ? (
                    <select
                      value={m.rol.id}
                      disabled={busyId === m.id}
                      onChange={(e) => changeRol(m, e.target.value)}
                      aria-label={`Rol de ${m.user.name}`}
                      className={`${fieldCls} !w-auto min-w-[150px] h-[32px] text-[12px] font-medium cursor-pointer`}
                    >
                      {rols.map((r) => (
                        <option key={r.id} value={r.id}>{r.nom}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[12px] font-medium px-10 py-[3px] rounded-pill border border-border bg-background text-text-secondary">{m.rol.nom}</span>
                  )}

                  {editable && m.user.parlamentOnly && (
                    <IconButton
                      label={`Canviar la contrasenya de ${m.user.name}`}
                      onClick={() => setResetFor((cur) => (cur === m.id ? null : m.id))}
                      aria-expanded={resetFor === m.id}
                      className={resetFor === m.id ? "bg-background text-text-primary" : ""}
                    >
                      <KeyRound size={14} />
                    </IconButton>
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

                {resetFor === m.id && (
                  <ResetPasswordForm
                    apiBase={apiBase}
                    membre={m}
                    onDone={() => {
                      setResetFor(null);
                      toastSuccess(`Contrasenya de ${m.user.name} canviada`);
                    }}
                  />
                )}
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
  clioAdmin,
  onCancel,
  onAdded,
}: {
  apiBase: string;
  rols: ParlamentRolRow[];
  clioAdmin: boolean;
  onCancel: () => void;
  onAdded: (nom: string) => void;
}) {
  const { error: toastError } = useToast();
  const [mode, setMode] = useState<"nou" | "existent">("nou");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const defaultRol = rols.find((r) => !r.sistema) ?? rols[0];
  const [rolId, setRolId] = useState(defaultRol?.id ?? "");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const body = mode === "nou" ? { mode, name, email, password, rolId } : { mode, email, rolId };
      const m = await jsonOrThrow<MembreRow>(
        await fetch(`${apiBase}/membres`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        "Error afegint l'usuari"
      );
      onAdded(m.user.name);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error afegint l'usuari");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="border border-brand/20 rounded-card p-16 bg-surface shadow-card space-y-12">
      <h3 className="text-[14px] font-bold text-text-primary flex items-center gap-8">
        <UserPlus size={15} className="text-brand" /> Afegir un usuari
      </h3>
      {clioAdmin && (
        <div className="inline-flex p-3 rounded-[10px] bg-slate-100 border border-border" role="radiogroup" aria-label="Tipus d'usuari">
          {(["nou", "existent"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => setMode(m)}
              className={`h-[28px] px-10 rounded-[8px] text-[12px] font-semibold transition-all ${
                mode === m ? "bg-surface text-text-primary shadow-card" : "text-text-secondary hover:text-text-primary"
              }`}
            >
              {m === "nou" ? "Nou usuari exclusiu" : "Usuari existent de Clio"}
            </button>
          ))}
        </div>
      )}

      <p className="text-[12px] text-text-secondary">
        {mode === "nou"
          ? "Es crea un compte que només pot entrar a aquest municipi (no té accés a Clio)."
          : "Dona accés al municipi a un compte que ja existeix, amb el rol que triïs."}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        {mode === "nou" && (
          <Input label="Nom" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        )}
        <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
        {mode === "nou" && (
          <Input
            label="Contrasenya inicial"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
            placeholder="Mínim 12 caràcters, amb majúscules, números i símbols"
          />
        )}
        <label className="flex flex-col gap-4">
          <span className="text-section-label uppercase text-text-secondary">Rol</span>
          <select
            value={rolId}
            onChange={(e) => setRolId(e.target.value)}
            className={`${fieldCls} h-[42px] text-[14px] cursor-pointer`}
            required
          >
            {rols.map((r) => (
              <option key={r.id} value={r.id}>{r.nom}</option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex items-center gap-8 justify-end pt-4">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel·lar</Button>
        <Button type="submit" size="sm" loading={saving} disabled={!rolId}>
          {!saving && <Plus size={12} />} {mode === "nou" ? "Crear i donar accés" : "Donar accés"}
        </Button>
      </div>
    </form>
  );
}

function ResetPasswordForm({ apiBase, membre, onDone }: { apiBase: string; membre: MembreRow; onDone: () => void }) {
  const { error: toastError } = useToast();
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await jsonOrThrow(
        await fetch(`${apiBase}/membres/${membre.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password }),
        }),
        "Error canviant la contrasenya"
      );
      onDone();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error canviant la contrasenya");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-8 sm:ml-[46px] p-12 rounded-card bg-background border border-border">
      <div className="flex-1 max-w-[320px]">
        <Input
          label="Nova contrasenya"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          autoComplete="new-password"
        />
      </div>
      <Button type="submit" size="sm" loading={saving}>Desar</Button>
    </form>
  );
}
