"use client";

/**
 * Rols i permisos d'un espai municipal: cada rol té una matriu de permisos
 * (mateix patró que la matriu global de Clio, components/admin/PermissionMatrix.tsx)
 * i s'assigna als membres de l'espai. El rol Administrador és de sistema:
 * té sempre tots els permisos i no es pot modificar ni eliminar.
 *
 * S'usa dins de l'espai (/parlament/{slug}/rols).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Eye, EyeOff, Lock, Pencil, Plus, ShieldCheck, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, fieldCls } from "./tauler/ui";
import {
  PARLAMENT_PERMISSION_CATALOG,
  PARLAMENT_FEATURE_MAP,
  emptyParlamentPermisos,
  normalizeParlamentPermisos,
  type ParlamentPermFeature,
  type ParlamentPermisos,
  type PermLevel,
} from "@/lib/parlament-espai-permissions";

export interface ParlamentRolRow {
  id: string;
  nom: string;
  descripcio: string | null;
  sistema: boolean;
  permisos: ParlamentPermisos;
  membres: number;
}

const LEVEL_META: Record<PermLevel, { label: string; icon: typeof Eye }> = {
  NONE: { label: "Ocult", icon: EyeOff },
  VIEW: { label: "Veure", icon: Eye },
  EDIT: { label: "Editar", icon: Pencil },
};

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ParlamentRolsPanel({ apiBase }: { apiBase: string }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [rols, setRols] = useState<ParlamentRolRow[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setRols(await jsonOrThrow<ParlamentRolRow[]>(await fetch(`${apiBase}/rols`), "Error carregant els rols"));
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant els rols");
    }
  }, [apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  if (!rols) {
    return (
      <div className="space-y-8" aria-busy="true">
        {[1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-12 h-[62px] px-16 bg-surface border border-border rounded-card">
            <span className="w-[32px] h-[32px] rounded-[8px] bg-slate-100 animate-pulse" />
            <span className="h-[10px] w-[180px] rounded bg-slate-100 animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-12">
        <div className="max-w-xl">
          <h2 className="text-[15px] font-bold text-text-primary flex items-center gap-8">
            Rols
            <span className="min-w-[22px] h-[20px] px-6 inline-flex items-center justify-center rounded-pill bg-slate-200/80 text-[11px] font-bold text-text-secondary tabular-nums">{rols.length}</span>
          </h2>
          <p className="text-[12px] text-text-secondary mt-2">
            Cada membre de l&apos;espai té un rol, i el rol decideix què pot veure i què pot editar dins d&apos;aquest espai.
            Res no es permet si no s&apos;activa expressament.
          </p>
        </div>
        {!creating && (
          <ActionButton size="bar" onClick={() => setCreating(true)}>
            <Plus size={14} /> Nou rol
          </ActionButton>
        )}
      </div>

      {creating && (
        <NouRolForm
          apiBase={apiBase}
          rols={rols}
          onCancel={() => setCreating(false)}
          onCreated={(rol) => {
            setCreating(false);
            setRols((prev) => (prev ? [...prev, rol] : [rol]));
            setOpenId(rol.id);
            toastSuccess(`Rol «${rol.nom}» creat`);
          }}
        />
      )}

      <div className="space-y-8">
        {rols.map((rol) => (
          <RolCard
            key={rol.id}
            apiBase={apiBase}
            rol={rol}
            open={openId === rol.id}
            onToggle={() => setOpenId((cur) => (cur === rol.id ? null : rol.id))}
            onSaved={(updated) => setRols((prev) => prev?.map((r) => (r.id === updated.id ? updated : r)) ?? null)}
            onDeleted={() => {
              setRols((prev) => prev?.filter((r) => r.id !== rol.id) ?? null);
              toastSuccess(`Rol «${rol.nom}» eliminat`);
            }}
          />
        ))}
      </div>
    </div>
  );
}

// ─── Crear rol ───────────────────────────────────────────────────────────────

function NouRolForm({
  apiBase,
  rols,
  onCancel,
  onCreated,
}: {
  apiBase: string;
  rols: ParlamentRolRow[];
  onCancel: () => void;
  onCreated: (rol: ParlamentRolRow) => void;
}) {
  const { error: toastError } = useToast();
  const [nom, setNom] = useState("");
  const [descripcio, setDescripcio] = useState("");
  const [baseRolId, setBaseRolId] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const base = rols.find((r) => r.id === baseRolId);
      const rol = await jsonOrThrow<ParlamentRolRow>(
        await fetch(`${apiBase}/rols`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nom, descripcio: descripcio || null, permisos: base?.permisos ?? emptyParlamentPermisos() }),
        }),
        "Error creant el rol"
      );
      onCreated(rol);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error creant el rol");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="border border-brand/20 rounded-card p-16 bg-surface shadow-card space-y-12">
      <h3 className="text-[14px] font-bold text-text-primary flex items-center gap-8">
        <ShieldCheck size={15} className="text-brand" /> Nou rol
      </h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <Input label="Nom del rol" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={60} placeholder="p. ex. Premsa" />
        <label className="flex flex-col gap-4">
          <span className="text-section-label uppercase text-text-secondary">Permisos inicials</span>
          <select
            value={baseRolId}
            onChange={(e) => setBaseRolId(e.target.value)}
            className={`${fieldCls} h-[42px] text-[14px] cursor-pointer`}
          >
            <option value="">Cap permís</option>
            {rols.map((r) => (
              <option key={r.id} value={r.id}>Copiar de «{r.nom}»</option>
            ))}
          </select>
        </label>
      </div>
      <Input label="Descripció (opcional)" value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={300} />
      <div className="flex items-center gap-8 justify-end">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel·lar</Button>
        <Button type="submit" size="sm" loading={saving} disabled={!nom.trim()}>Crear rol</Button>
      </div>
    </form>
  );
}

// ─── Targeta de rol amb la matriu ────────────────────────────────────────────

function RolCard({
  apiBase,
  rol,
  open,
  onToggle,
  onSaved,
  onDeleted,
}: {
  apiBase: string;
  rol: ParlamentRolRow;
  open: boolean;
  onToggle: () => void;
  onSaved: (rol: ParlamentRolRow) => void;
  onDeleted: () => void;
}) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [perms, setPerms] = useState<ParlamentPermisos>(rol.permisos);
  const [nom, setNom] = useState(rol.nom);
  const [descripcio, setDescripcio] = useState(rol.descripcio ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setPerms(rol.permisos);
    setNom(rol.nom);
    setDescripcio(rol.descripcio ?? "");
  }, [rol]);

  const dirty = useMemo(
    () =>
      nom.trim() !== rol.nom ||
      (descripcio.trim() || null) !== (rol.descripcio || null) ||
      Object.keys(perms).some((k) => perms[k] !== rol.permisos[k]),
    [perms, nom, descripcio, rol]
  );

  const actius = Object.values(rol.permisos).filter((l) => l !== "NONE").length;

  function setLevel(key: string, level: PermLevel) {
    // La cascada (pare NONE → fills NONE) s'aplica igual que al servidor
    setPerms((prev) => normalizeParlamentPermisos({ ...prev, [key]: level }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await jsonOrThrow<ParlamentRolRow>(
        await fetch(`${apiBase}/rols/${rol.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nom: nom.trim(), descripcio: descripcio.trim() || null, permisos: perms }),
        }),
        "Error desant el rol"
      );
      onSaved(updated);
      toastSuccess(`Rol «${updated.nom}» desat`);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error desant el rol");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await jsonOrThrow(await fetch(`${apiBase}/rols/${rol.id}`, { method: "DELETE" }), "Error eliminant el rol");
      onDeleted();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error eliminant el rol");
      setConfirmDelete(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`border rounded-card overflow-hidden bg-surface transition-shadow ${open ? "border-slate-300 shadow-card-md" : "border-border shadow-card hover:border-slate-300"}`}>
      <button onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-12 px-16 py-12 text-left hover:bg-slate-50/60 transition-colors">
        <span className={`w-[32px] h-[32px] rounded-[8px] flex items-center justify-center shrink-0 ${rol.sistema ? "bg-gradient-to-br from-slate-600 to-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>
          {rol.sistema ? <Lock size={14} /> : <ShieldCheck size={15} />}
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold text-text-primary flex items-center gap-6">
            {rol.nom}
            {rol.sistema && (
              <span className="flex items-center gap-3 text-[10px] font-semibold text-slate-600 border border-slate-200 bg-slate-50 rounded-pill px-6 py-[1px]">
                <Lock size={9} /> Sistema
              </span>
            )}
          </p>
          {rol.descripcio && <p className="text-[12px] text-text-secondary truncate">{rol.descripcio}</p>}
        </div>
        <span className="hidden sm:flex items-center gap-6 text-[11px] text-text-secondary whitespace-nowrap">
          <span className="px-8 py-[2px] rounded-pill bg-background border border-border tabular-nums">{rol.membres} {rol.membres === 1 ? "usuari" : "usuaris"}</span>
          <span className="px-8 py-[2px] rounded-pill bg-background border border-border tabular-nums">{actius} permisos</span>
        </span>
        <ChevronDown size={15} className={`text-text-tertiary shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-border p-16 space-y-14 bg-slate-50/40">
          {rol.sistema ? (
            <p className="text-[12px] text-text-secondary">
              El rol Administrador té sempre tots els permisos de l&apos;espai i no es pot modificar ni eliminar.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
              <Input label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} />
              <Input label="Descripció" value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={300} />
            </div>
          )}

          {PARLAMENT_PERMISSION_CATALOG.map((group) => (
            <div key={group.key} className="border border-border rounded-card overflow-hidden">
              <div className="px-12 py-8 bg-background border-b border-border">
                <p className="text-[12px] font-bold uppercase tracking-wide text-text-secondary">{group.label}</p>
              </div>
              <div className="divide-y divide-border">
                {group.features.map((feature) => {
                  const parentOff = !!feature.parent && perms[feature.parent] === "NONE";
                  const locked = rol.sistema || parentOff;
                  return (
                    <div key={feature.key} className={`flex items-center justify-between gap-12 px-12 py-8 ${parentOff ? "opacity-40" : ""}`}>
                      <div className="min-w-0">
                        <p className="flex items-center gap-6 text-[13px] font-medium text-text-primary">
                          {feature.label}
                          {feature.properament && (
                            <span className="text-[9px] font-bold uppercase tracking-[0.5px] px-5 py-[1px] rounded-pill bg-slate-100 text-slate-500">Properament</span>
                          )}
                        </p>
                        <p className="text-[11px] text-text-secondary">{feature.description}</p>
                        {parentOff && feature.parent && (
                          <p className="text-[10px] text-text-tertiary italic">Requereix «{PARLAMENT_FEATURE_MAP[feature.parent]?.label}»</p>
                        )}
                      </div>
                      <LevelSelector
                        feature={feature}
                        value={perms[feature.key] ?? "NONE"}
                        disabled={locked || saving}
                        onChange={(lvl) => setLevel(feature.key, lvl)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {!rol.sistema && (
            <div className="flex items-center justify-between gap-8 pt-4">
              {!confirmDelete ? (
                <button
                  onClick={() => setConfirmDelete(true)}
                  disabled={rol.membres > 0}
                  title={rol.membres > 0 ? "Canvia de rol els usuaris que el tenen abans d'eliminar-lo" : undefined}
                  className="flex items-center gap-6 h-[28px] px-8 -ml-8 rounded-small text-[12px] font-medium text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent transition-colors"
                >
                  <Trash2 size={12} /> Eliminar rol
                </button>
              ) : (
                <div className="flex items-center gap-8 text-[12px]">
                  <span className="text-text-secondary">Segur?</span>
                  <ActionButton size="sm" variant="danger" onClick={handleDelete} loading={saving}>Sí, eliminar</ActionButton>
                  <ActionButton size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel·lar</ActionButton>
                </div>
              )}
              {dirty && (
                <div className="flex items-center gap-8">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setPerms(rol.permisos);
                      setNom(rol.nom);
                      setDescripcio(rol.descripcio ?? "");
                    }}
                    disabled={saving}
                  >
                    Descartar
                  </Button>
                  <Button size="sm" onClick={handleSave} loading={saving} disabled={!nom.trim()}>
                    {!saving && <Check size={12} />} Desar canvis
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function LevelSelector({
  feature,
  value,
  disabled,
  onChange,
}: {
  feature: ParlamentPermFeature;
  value: PermLevel;
  disabled: boolean;
  onChange: (level: PermLevel) => void;
}) {
  // Funcionalitats de dos nivells (NONE/EDIT): es mostren com a No/Sí
  const isAction = feature.levels.length === 2 && feature.levels[1] === "EDIT";
  return (
    <div className="flex items-center p-2 gap-2 rounded-small border border-border bg-background shrink-0" role="radiogroup" aria-label={`Nivell d'accés: ${feature.label}`}>
      {feature.levels.map((lvl) => {
        const meta = LEVEL_META[lvl];
        const active = value === lvl;
        const label = isAction ? (lvl === "NONE" ? "No" : "Sí") : meta.label;
        const Icon = isAction ? (lvl === "NONE" ? X : Check) : meta.icon;
        return (
          <button
            key={lvl}
            type="button"
            onClick={() => !disabled && onChange(lvl)}
            disabled={disabled}
            role="radio"
            aria-checked={active}
            aria-label={label}
            className={`flex items-center gap-4 h-[26px] px-8 rounded-[6px] text-[11px] font-semibold transition-colors ${
              active
                ? lvl === "NONE"
                  ? "bg-slate-700 text-white shadow-sm"
                  : lvl === "VIEW"
                  ? "bg-blue-600 text-white shadow-sm"
                  : "bg-emerald-600 text-white shadow-sm"
                : "text-text-secondary hover:text-text-primary hover:bg-surface"
            } ${disabled ? "cursor-not-allowed" : ""}`}
            title={label}
          >
            <Icon size={11} />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
