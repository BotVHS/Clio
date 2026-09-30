"use client";

/**
 * Rols i permisos d'un espai municipal: cada rol té una matriu de permisos
 * (mateix patró que la matriu global de Clio, components/admin/PermissionMatrix.tsx)
 * i s'assigna als usuaris del municipi. El rol Administrador és de sistema:
 * té sempre tots els permisos i no es pot modificar ni eliminar.
 *
 * S'usa dins de l'espai (/municipi/{slug}/permisos) i a /admin/municipis.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Eye, EyeOff, Lock, Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import {
  MUNICIPI_PERMISSION_CATALOG,
  MUNICIPI_FEATURE_MAP,
  emptyMunicipiPermisos,
  normalizeMunicipiPermisos,
  type MunicipiPermFeature,
  type MunicipiPermisos,
  type PermLevel,
} from "@/lib/municipi-permissions";

export interface MunicipiRolRow {
  id: string;
  nom: string;
  descripcio: string | null;
  sistema: boolean;
  permisos: MunicipiPermisos;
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

export function MunicipiRolsPanel({ apiBase }: { apiBase: string }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [rols, setRols] = useState<MunicipiRolRow[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setRols(await jsonOrThrow<MunicipiRolRow[]>(await fetch(`${apiBase}/rols`), "Error carregant els rols"));
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant els rols");
    }
  }, [apiBase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  if (!rols) {
    return (
      <div className="space-y-8">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-[56px] bg-surface border border-border rounded-card animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-12">
      <div className="flex items-start justify-between gap-12">
        <p className="text-[12px] text-text-secondary max-w-xl">
          Cada usuari del municipi té un rol, i el rol decideix què pot veure i què pot editar dins d&apos;aquest espai.
          Res no es permet si no s&apos;activa expressament.
        </p>
        {!creating && (
          <Button size="sm" variant="secondary" className="shrink-0 whitespace-nowrap" onClick={() => setCreating(true)}>
            <Plus size={13} /> Nou rol
          </Button>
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
  rols: MunicipiRolRow[];
  onCancel: () => void;
  onCreated: (rol: MunicipiRolRow) => void;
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
      const rol = await jsonOrThrow<MunicipiRolRow>(
        await fetch(`${apiBase}/rols`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nom, descripcio: descripcio || null, permisos: base?.permisos ?? emptyMunicipiPermisos() }),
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
    <form onSubmit={handleSubmit} className="border border-border rounded-card p-14 bg-surface space-y-12">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <Input label="Nom del rol" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={60} placeholder="p. ex. Regidor" />
        <div className="flex flex-col gap-4">
          <label className="text-section-label uppercase text-text-tertiary">Permisos inicials</label>
          <select
            value={baseRolId}
            onChange={(e) => setBaseRolId(e.target.value)}
            className="w-full px-12 py-8 bg-surface border border-border rounded-small text-[14px] outline-none"
          >
            <option value="">Cap permís</option>
            {rols.map((r) => (
              <option key={r.id} value={r.id}>Copiar de «{r.nom}»</option>
            ))}
          </select>
        </div>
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
  rol: MunicipiRolRow;
  open: boolean;
  onToggle: () => void;
  onSaved: (rol: MunicipiRolRow) => void;
  onDeleted: () => void;
}) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [perms, setPerms] = useState<MunicipiPermisos>(rol.permisos);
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
    setPerms((prev) => normalizeMunicipiPermisos({ ...prev, [key]: level }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      const updated = await jsonOrThrow<MunicipiRolRow>(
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
    <div className="border border-border rounded-card overflow-hidden bg-surface">
      <button onClick={onToggle} className="w-full flex items-center gap-12 px-14 py-10 text-left hover:bg-background transition-colors">
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold text-text-primary flex items-center gap-6">
            {rol.nom}
            {rol.sistema && (
              <span className="flex items-center gap-3 text-[10px] font-semibold text-slate-600 border border-slate-200 bg-slate-50 rounded-pill px-6 py-[1px]">
                <Lock size={9} /> Sistema
              </span>
            )}
          </p>
          {rol.descripcio && <p className="text-[12px] text-text-tertiary truncate">{rol.descripcio}</p>}
        </div>
        <span className="text-[11px] text-text-tertiary whitespace-nowrap">
          {rol.membres} {rol.membres === 1 ? "usuari" : "usuaris"} · {actius} permisos
        </span>
        {open ? <ChevronUp size={14} className="text-text-tertiary" /> : <ChevronDown size={14} className="text-text-tertiary" />}
      </button>

      {open && (
        <div className="border-t border-border p-14 space-y-14">
          {rol.sistema ? (
            <p className="text-[12px] text-text-secondary">
              El rol Administrador té sempre tots els permisos del municipi i no es pot modificar ni eliminar.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
              <Input label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} />
              <Input label="Descripció" value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={300} />
            </div>
          )}

          {MUNICIPI_PERMISSION_CATALOG.map((group) => (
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
                        <p className="text-[13px] font-medium text-text-primary">{feature.label}</p>
                        <p className="text-[11px] text-text-tertiary">{feature.description}</p>
                        {parentOff && feature.parent && (
                          <p className="text-[10px] text-text-tertiary italic">Requereix «{MUNICIPI_FEATURE_MAP[feature.parent]?.label}»</p>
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
                  className="flex items-center gap-6 text-[12px] text-red-500 hover:text-red-600 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 size={12} /> Eliminar rol
                </button>
              ) : (
                <div className="flex items-center gap-8 text-[12px]">
                  <span className="text-text-secondary">Segur?</span>
                  <button onClick={handleDelete} disabled={saving} className="px-10 py-5 rounded-small bg-red-500 text-white hover:bg-red-600">
                    Sí, eliminar
                  </button>
                  <button onClick={() => setConfirmDelete(false)} className="text-text-tertiary hover:text-text-primary">Cancel·lar</button>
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
  feature: MunicipiPermFeature;
  value: PermLevel;
  disabled: boolean;
  onChange: (level: PermLevel) => void;
}) {
  // Funcionalitats de dos nivells (NONE/EDIT): es mostren com a No/Sí
  const isAction = feature.levels.length === 2 && feature.levels[1] === "EDIT";
  return (
    <div className="flex items-center rounded-small border border-border overflow-hidden shrink-0">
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
            className={`flex items-center gap-4 px-8 py-5 text-[11px] font-medium transition-colors border-r border-border last:border-r-0 ${
              active
                ? lvl === "NONE"
                  ? "bg-text-primary text-white"
                  : lvl === "VIEW"
                  ? "bg-blue-600 text-white"
                  : "bg-green-600 text-white"
                : "bg-background text-text-tertiary hover:text-text-primary"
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
