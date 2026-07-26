"use client";

/**
 * Matriu de permisos granulars d'un usuari.
 *
 * Mostra totes les funcionalitats de Clio agrupades per secció, amb un selector
 * de nivell per funcionalitat: Ocult / Veure / Editar (o No/Sí per a accions).
 * Les accions globals ("Tot: ...") no toquen el grup d'Administració: la
 * delegació de pestanyes d'admin sempre s'ha d'activar explícitament.
 */

import { useEffect, useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Pencil,
  Check,
  X,
  RotateCcw,
  Copy,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  PERMISSION_CATALOG,
  type PermLevel,
  type PermissionFeature,
  maxLevel,
  defaultLevelOf,
} from "@/lib/permissions-catalog";

export interface MatrixUser {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
}

const LEVEL_META: Record<PermLevel, { label: string; icon: typeof Eye }> = {
  NONE: { label: "Ocult", icon: EyeOff },
  VIEW: { label: "Veure", icon: Eye },
  EDIT: { label: "Editar", icon: Pencil },
};

/** Nivell més alt de la llista que no supera `target` */
function clampToTarget(feature: PermissionFeature, target: PermLevel): PermLevel {
  const order: PermLevel[] = ["NONE", "VIEW", "EDIT"];
  const targetIdx = order.indexOf(target);
  let best: PermLevel = feature.levels[0];
  for (const lvl of feature.levels) {
    if (order.indexOf(lvl) <= targetIdx) best = lvl;
  }
  return best;
}

/** Un grup és "delegable" (admin) si la seva secció per defecte és NONE */
function isDelegatedGroup(groupKey: string): boolean {
  const group = PERMISSION_CATALOG.find((g) => g.key === groupKey);
  if (!group) return false;
  const section = group.features.find((f) => f.key === group.sectionKey);
  return !!section && defaultLevelOf(section) === "NONE";
}

export function PermissionMatrix({
  user,
  otherUsers,
}: {
  user: MatrixUser;
  otherUsers: MatrixUser[];
}) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [perms, setPerms] = useState<Record<string, PermLevel> | null>(null);
  const [savedPerms, setSavedPerms] = useState<Record<string, PermLevel> | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");

  const dirty = useMemo(() => {
    if (!perms || !savedPerms) return false;
    return Object.keys(perms).some((k) => perms[k] !== savedPerms[k]);
  }, [perms, savedPerms]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch(`/api/users/${user.id}/permissions`)
      .then((r) => {
        if (!r.ok) throw new Error("Error carregant permisos");
        return r.json();
      })
      .then((data) => {
        if (cancelled) return;
        setPerms(data.effective);
        setSavedPerms(data.effective);
      })
      .catch(() => !cancelled && toastError("Error carregant permisos"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  function setLevel(key: string, level: PermLevel) {
    setPerms((prev) => (prev ? { ...prev, [key]: level } : prev));
  }

  function setAll(target: PermLevel) {
    setPerms((prev) => {
      if (!prev) return prev;
      const next = { ...prev };
      for (const group of PERMISSION_CATALOG) {
        // La delegació d'administració mai es toca amb accions globals
        if (isDelegatedGroup(group.key)) continue;
        for (const feature of group.features) {
          next[feature.key] = target === "EDIT" ? maxLevel(feature) : clampToTarget(feature, target);
        }
      }
      return next;
    });
  }

  function setGroup(groupKey: string, target: PermLevel) {
    setPerms((prev) => {
      if (!prev) return prev;
      const group = PERMISSION_CATALOG.find((g) => g.key === groupKey);
      if (!group) return prev;
      const next = { ...prev };
      for (const feature of group.features) {
        next[feature.key] = target === "EDIT" ? maxLevel(feature) : clampToTarget(feature, target);
      }
      return next;
    });
  }

  async function putBody(body: object, okMessage: string) {
    setSaving(true);
    try {
      const res = await fetch(`/api/users/${user.id}/permissions`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error desant permisos");
      setPerms(data.effective);
      setSavedPerms(data.effective);
      setCopyFrom("");
      toastSuccess(okMessage);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error desant permisos");
    } finally {
      setSaving(false);
    }
  }

  if (loading || !perms) {
    return (
      <div className="space-y-8">
        {[1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="h-[44px] bg-surface border border-border rounded-small animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-16">
      {/* Accions globals */}
      <div className="flex flex-wrap items-center gap-8">
        <span className="text-[11px] uppercase font-semibold text-text-tertiary mr-4">Tot:</span>
        <QuickButton icon={EyeOff} label="Ocult" onClick={() => setAll("NONE")} />
        <QuickButton icon={Eye} label="Visualització" onClick={() => setAll("VIEW")} />
        <QuickButton icon={Pencil} label="Edició" onClick={() => setAll("EDIT")} />
        <span className="text-[10px] text-text-tertiary">(no afecta l&apos;Administració delegable)</span>
        <span className="flex-1" />
        <button
          onClick={() => putBody({ reset: true }, "Permisos restablerts als valors per defecte")}
          disabled={saving}
          className="flex items-center gap-4 text-[11px] px-8 py-4 rounded-small border border-border text-text-tertiary hover:text-text-primary hover:border-text-tertiary transition-colors"
          title="Esborra la configuració i torna als valors per defecte"
        >
          <RotateCcw size={11} /> Per defecte
        </button>
      </div>

      {/* Copiar d'un altre usuari */}
      {otherUsers.length > 0 && (
        <div className="flex items-center gap-8">
          <Copy size={12} className="text-text-tertiary shrink-0" />
          <select
            value={copyFrom}
            onChange={(e) => setCopyFrom(e.target.value)}
            className="flex-1 max-w-[380px] px-8 py-4 bg-background border border-border rounded-small text-[12px] outline-none"
          >
            <option value="">Copiar permisos d&apos;un altre usuari...</option>
            {otherUsers.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
          {copyFrom && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => putBody({ copyFromUserId: copyFrom }, "Permisos copiats")}
              loading={saving}
            >
              Copiar
            </Button>
          )}
        </div>
      )}

      {/* Grups de funcionalitats */}
      <div className="space-y-14">
        {PERMISSION_CATALOG.map((group) => {
          const delegated = isDelegatedGroup(group.key);
          const sectionLevel = perms[group.sectionKey] ?? "NONE";
          const sectionHidden = sectionLevel === "NONE";
          return (
            <div key={group.key} className="border border-border rounded-card overflow-hidden">
              {/* Capçalera del grup */}
              <div className="flex items-center justify-between gap-8 px-12 py-8 bg-surface border-b border-border">
                <p className="text-[12px] font-bold uppercase tracking-wide text-text-secondary flex items-center gap-6">
                  {group.label}
                  {delegated && (
                    <span
                      className="flex items-center gap-3 text-[10px] font-semibold normal-case text-amber-600"
                      title="Aquestes funcionalitats estan desactivades per defecte: activa-les només per delegar administració"
                    >
                      <ShieldAlert size={11} /> desactivat per defecte
                    </span>
                  )}
                </p>
                {group.features.length > 1 && (
                  <div className="flex items-center gap-4">
                    <GroupQuickButton icon={EyeOff} title="Tot el grup ocult" onClick={() => setGroup(group.key, "NONE")} />
                    <GroupQuickButton icon={Eye} title="Tot el grup en visualització" onClick={() => setGroup(group.key, "VIEW")} />
                    <GroupQuickButton icon={Pencil} title="Tot el grup en edició" onClick={() => setGroup(group.key, "EDIT")} />
                  </div>
                )}
              </div>

              {/* Funcionalitats */}
              <div className="divide-y divide-border">
                {group.features.map((feature) => {
                  const isSection = feature.key === group.sectionKey;
                  const disabled = !isSection && sectionHidden;
                  const level = disabled ? "NONE" : (perms[feature.key] ?? feature.levels[0]);
                  return (
                    <div
                      key={feature.key}
                      className={`flex items-center justify-between gap-12 px-12 py-8 ${
                        disabled ? "opacity-40" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-text-primary flex items-center gap-6">
                          {feature.label}
                          {isSection && (
                            <span className="text-[10px] font-semibold uppercase text-text-tertiary border border-border rounded-pill px-6 py-[1px]">
                              Secció
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-text-tertiary">{feature.description}</p>
                      </div>
                      <LevelSelector
                        feature={feature}
                        value={level}
                        disabled={disabled || saving}
                        onChange={(lvl) => setLevel(feature.key, lvl)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Barra de desar */}
      {dirty && (
        <div className="sticky bottom-[64px] lg:bottom-12 flex items-center justify-between gap-12 px-14 py-10 bg-text-primary text-white rounded-card shadow-lg z-10">
          <p className="text-[12px] font-medium">Hi ha canvis sense desar</p>
          <div className="flex items-center gap-8">
            <button
              onClick={() => setPerms(savedPerms)}
              disabled={saving}
              className="text-[12px] text-white/70 hover:text-white transition-colors"
            >
              Descartar
            </button>
            <button
              onClick={() => putBody({ permissions: perms }, `Permisos de ${user.name} desats`)}
              disabled={saving}
              className="flex items-center gap-6 text-[12px] font-semibold px-12 py-6 rounded-small bg-white text-text-primary hover:bg-white/90 transition-colors"
            >
              {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
              Desar canvis
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Controls ────────────────────────────────────────────────────────────────

function QuickButton({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Eye;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-4 text-[11px] px-8 py-4 rounded-small border border-border text-text-secondary hover:text-text-primary hover:border-text-tertiary transition-colors"
    >
      <Icon size={11} /> {label}
    </button>
  );
}

function GroupQuickButton({
  icon: Icon,
  title,
  onClick,
}: {
  icon: typeof Eye;
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="p-4 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors"
    >
      <Icon size={12} />
    </button>
  );
}

function LevelSelector({
  feature,
  value,
  disabled,
  onChange,
}: {
  feature: PermissionFeature;
  value: PermLevel;
  disabled: boolean;
  onChange: (level: PermLevel) => void;
}) {
  const isAction = feature.kind === "action";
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
