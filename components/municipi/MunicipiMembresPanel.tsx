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
import { KeyRound, Plus, Trash2, UserCircle, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import type { MunicipiRolRow } from "./MunicipiRolsPanel";

interface MembreRow {
  id: string;
  createdAt: string;
  rol: { id: string; nom: string; sistema: boolean };
  user: { id: string; name: string; email: string; active: boolean; municipiOnly: boolean };
}

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function MunicipiMembresPanel({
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
  const [rols, setRols] = useState<MunicipiRolRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [resetFor, setResetFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, r] = await Promise.all([
        fetch(`${apiBase}/membres`).then((res) => jsonOrThrow<MembreRow[]>(res, "Error carregant els usuaris")),
        fetch(`${apiBase}/rols`).then((res) => jsonOrThrow<MunicipiRolRow[]>(res, "Error carregant els rols")),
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
      <div className="space-y-8">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-[52px] bg-surface border border-border rounded-card animate-pulse" />
        ))}
      </div>
    );
  }

  const selfId = session?.user?.id;

  return (
    <div className="space-y-12">
      <div className="flex items-start justify-between gap-12">
        <p className="text-[12px] text-text-secondary max-w-xl">
          Només aquests usuaris poden entrar al municipi. Els comptes exclusius no tenen accés a Clio.
        </p>
        {canEdit && !adding && (
          <Button size="sm" variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => setAdding(true)}>
            <UserPlus size={13} /> Afegir usuari
          </Button>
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
        <div className="py-32 text-center border border-dashed border-border rounded-card">
          <p className="text-[13px] text-text-secondary">Encara no hi ha cap usuari amb accés a aquest municipi.</p>
        </div>
      ) : (
        <div className="border border-border rounded-card divide-y divide-border bg-surface">
          {membres.map((m) => {
            const isSelf = m.user.id === selfId;
            const editable = canEdit && (!isSelf || clioAdmin);
            return (
              <div key={m.id} className="px-14 py-10 space-y-8">
                <div className="flex items-center gap-10 flex-wrap">
                  <UserCircle size={22} className={m.user.active ? "text-text-tertiary" : "text-red-400"} />
                  <div className="flex-1 min-w-[180px]">
                    <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6 flex-wrap">
                      {m.user.name}
                      {isSelf && <span className="text-[10px] text-text-tertiary font-normal">(tu)</span>}
                      <span
                        className={`text-[10px] font-semibold px-6 py-[1px] rounded-pill border ${
                          m.user.municipiOnly
                            ? "text-slate-700 border-slate-200 bg-slate-50"
                            : "text-brand border-brand/20 bg-brand-light"
                        }`}
                      >
                        {m.user.municipiOnly ? "Exclusiu municipi" : "Usuari de Clio"}
                      </span>
                      {!m.user.active && <span className="text-[10px] text-red-500">Desactivat</span>}
                    </p>
                    <p className="text-[12px] text-text-tertiary truncate">{m.user.email}</p>
                  </div>

                  {editable ? (
                    <select
                      value={m.rol.id}
                      disabled={busyId === m.id}
                      onChange={(e) => changeRol(m, e.target.value)}
                      className="px-8 py-5 bg-background border border-border rounded-small text-[12px] outline-none"
                    >
                      {rols.map((r) => (
                        <option key={r.id} value={r.id}>{r.nom}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-[12px] px-8 py-[3px] rounded-pill border border-border text-text-secondary">{m.rol.nom}</span>
                  )}

                  {editable && m.user.municipiOnly && (
                    <button
                      onClick={() => setResetFor((cur) => (cur === m.id ? null : m.id))}
                      className="p-5 text-text-tertiary hover:text-text-primary"
                      title="Canviar la contrasenya"
                    >
                      <KeyRound size={14} />
                    </button>
                  )}
                  {editable &&
                    (confirmRemove === m.id ? (
                      <span className="flex items-center gap-6 text-[12px]">
                        <button
                          onClick={() => remove(m)}
                          disabled={busyId === m.id}
                          className="px-8 py-4 rounded-small bg-red-500 text-white hover:bg-red-600"
                        >
                          Treure
                        </button>
                        <button onClick={() => setConfirmRemove(null)} className="text-text-tertiary hover:text-text-primary">
                          No
                        </button>
                      </span>
                    ) : (
                      <button
                        onClick={() => setConfirmRemove(m.id)}
                        className="p-5 text-text-tertiary hover:text-red-500"
                        title="Treure l'accés al municipi"
                      >
                        <Trash2 size={14} />
                      </button>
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
  rols: MunicipiRolRow[];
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
    <form onSubmit={handleSubmit} className="border border-border rounded-card p-14 bg-surface space-y-12">
      {clioAdmin && (
        <div className="flex items-center gap-0 rounded-small border border-border overflow-hidden w-fit">
          {(["nou", "existent"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMode(m)}
              className={`px-10 py-5 text-[12px] font-medium border-r border-border last:border-r-0 ${
                mode === m ? "bg-text-primary text-white" : "bg-background text-text-tertiary hover:text-text-primary"
              }`}
            >
              {m === "nou" ? "Nou usuari exclusiu" : "Usuari existent de Clio"}
            </button>
          ))}
        </div>
      )}

      <p className="text-[12px] text-text-tertiary">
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
        <div className="flex flex-col gap-4">
          <label className="text-section-label uppercase text-text-tertiary">Rol</label>
          <select
            value={rolId}
            onChange={(e) => setRolId(e.target.value)}
            className="w-full px-12 py-8 bg-surface border border-border rounded-small text-[14px] outline-none"
            required
          >
            {rols.map((r) => (
              <option key={r.id} value={r.id}>{r.nom}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex items-center gap-8 justify-end">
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
    <form onSubmit={handleSubmit} className="flex items-end gap-8 pl-32">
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
