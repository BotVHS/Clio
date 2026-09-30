"use client";

/**
 * /admin/municipis — gestió dels espais municipals compartimentats (només ADMIN).
 *
 * Des d'aquí l'administrador crea municipis, hi dona accés (comptes exclusius
 * del municipi o usuaris de Clio) i en gestiona els rols i permisos. Crear o
 * gestionar un municipi NO dona accés al seu contingut: cal afegir-s'hi com a membre.
 */

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ExternalLink, Landmark, Plus, Power, Settings, ShieldCheck, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { MunicipiMembresPanel } from "@/components/municipi/MunicipiMembresPanel";
import { MunicipiRolsPanel } from "@/components/municipi/MunicipiRolsPanel";
import { isValidMunicipiSlug, slugifyMunicipi } from "@/lib/municipi-permissions";
import { EmptyState } from "@/components/municipi/tauler/ui";

interface EspaiRow {
  id: string;
  slug: string;
  nom: string;
  descripcio: string | null;
  actiu: boolean;
  createdAt: string;
  _count: { membres: number; decrets: number; rols: number };
}

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

/** URL del subdomini del municipi a partir de l'host actual (localhost:3000 → slug.localhost:3000). */
function subdomainUrl(slug: string): string {
  if (typeof window === "undefined") return `${slug}.localhost:3000`;
  const { protocol, host } = window.location;
  return `${protocol}//${slug}.${host}`;
}

export function MunicipisAdminPanel() {
  const { error: toastError, success: toastSuccess } = useToast();
  const [espais, setEspais] = useState<EspaiRow[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEspais(await jsonOrThrow<EspaiRow[]>(await fetch("/api/admin/espais-municipals"), "Error carregant els municipis"));
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant els municipis");
      setEspais((prev) => prev ?? []);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-16">
      <div className="flex items-start justify-between gap-12">
        <div className="max-w-lg">
          <p className="text-[13px] text-text-secondary">
            Cada municipi és un espai tancat, amb els seus usuaris i rols. Ningú hi pot entrar si no s&apos;hi afegeix
            expressament — tampoc els administradors de Clio, que des d&apos;aquí només el gestionen.
          </p>
        </div>
        {!creating && (
          <Button size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setCreating(true)}>
            <Plus size={13} /> Nou municipi
          </Button>
        )}
      </div>

      {creating && (
        <NouMunicipiForm
          onCancel={() => setCreating(false)}
          onCreated={async (e) => {
            setCreating(false);
            toastSuccess(`Municipi «${e.nom}» creat`);
            await load();
            setOpenId(e.id);
          }}
        />
      )}

      {!espais ? (
        <div className="space-y-8" aria-busy="true">
          {[1, 2].map((i) => (
            <div key={i} className="flex items-center gap-12 h-[66px] px-16 bg-surface border border-border rounded-card">
              <span className="w-[36px] h-[36px] rounded-card bg-slate-100 animate-pulse" />
              <span className="flex-1 space-y-6">
                <span className="block h-[10px] w-[140px] rounded bg-slate-100 animate-pulse" />
                <span className="block h-[8px] w-[80px] rounded bg-slate-100 animate-pulse" />
              </span>
            </div>
          ))}
        </div>
      ) : espais.length === 0 ? (
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<Landmark size={20} />}
          title="Encara no hi ha cap municipi"
          text="Crea'n un per començar: tindrà els seus propis usuaris, rols i decrets."
        />
      ) : (
        <div className="space-y-8">
          {espais.map((e) => (
            <EspaiCard
              key={e.id}
              espai={e}
              open={openId === e.id}
              onToggle={() => setOpenId((cur) => (cur === e.id ? null : e.id))}
              onChanged={load}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function NouMunicipiForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (e: EspaiRow) => void }) {
  const { error: toastError } = useToast();
  const [nom, setNom] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [descripcio, setDescripcio] = useState("");
  const [saving, setSaving] = useState(false);

  const effectiveSlug = slugTouched ? slug : slugifyMunicipi(nom);
  const slugOk = isValidMunicipiSlug(effectiveSlug);

  async function handleSubmit(ev: React.FormEvent) {
    ev.preventDefault();
    setSaving(true);
    try {
      const e = await jsonOrThrow<EspaiRow>(
        await fetch("/api/admin/espais-municipals", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nom, slug: effectiveSlug, descripcio: descripcio || null }),
        }),
        "Error creant el municipi"
      );
      onCreated(e);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error creant el municipi");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="border border-border rounded-card p-14 bg-surface space-y-12">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <Input label="Nom del municipi" value={nom} onChange={(e) => setNom(e.target.value)} required maxLength={120} placeholder="p. ex. Ripoll" />
        <Input
          label="Identificador (URL)"
          value={effectiveSlug}
          onChange={(e) => {
            setSlugTouched(true);
            setSlug(e.target.value.toLowerCase());
          }}
          error={effectiveSlug && !slugOk ? "Només minúscules, números i guions" : undefined}
          maxLength={50}
        />
      </div>
      <Input label="Descripció (opcional)" value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={500} />
      {effectiveSlug && slugOk && (
        <p className="text-[12px] text-text-tertiary">
          Accés: <span className="font-mono">{subdomainUrl(effectiveSlug)}</span> o <span className="font-mono">/municipi/{effectiveSlug}</span>
        </p>
      )}
      <p className="text-[12px] text-text-tertiary">Es crearan els rols Administrador, Assessor i Consulta, que després pots ajustar.</p>
      <div className="flex items-center gap-8 justify-end">
        <Button type="button" size="sm" variant="ghost" onClick={onCancel}>Cancel·lar</Button>
        <Button type="submit" size="sm" loading={saving} disabled={!nom.trim() || !slugOk}>Crear municipi</Button>
      </div>
    </form>
  );
}

type Tab = "usuaris" | "rols" | "config";

function EspaiCard({
  espai,
  open,
  onToggle,
  onChanged,
}: {
  espai: EspaiRow;
  open: boolean;
  onToggle: () => void;
  onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState<Tab>("usuaris");
  const apiBase = `/api/municipi/${espai.slug}`;

  return (
    <div
      className={`border rounded-card overflow-hidden bg-surface transition-shadow ${
        !espai.actiu ? "border-amber-200" : open ? "border-slate-300 shadow-card-md" : "border-border shadow-card hover:border-slate-300"
      }`}
    >
      <button onClick={onToggle} aria-expanded={open} className="w-full flex items-center gap-12 px-16 py-12 text-left hover:bg-slate-50/60 transition-colors">
        <div className={`w-[36px] h-[36px] rounded-card flex items-center justify-center shrink-0 ${espai.actiu ? "bg-gradient-to-br from-slate-600 to-slate-900 text-white shadow-sm" : "bg-slate-100 text-slate-500"}`}>
          <Landmark size={16} />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-semibold text-text-primary flex items-center gap-6">
            {espai.nom}
            {!espai.actiu && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-amber-200 bg-amber-50 text-amber-800">Desactivat</span>}
          </p>
          <p className="text-[11px] text-text-secondary font-mono truncate">{espai.slug}</p>
        </div>
        <span className="hidden sm:flex items-center gap-6 text-[11px] text-text-secondary whitespace-nowrap">
          <span className="px-8 py-[2px] rounded-pill bg-background border border-border tabular-nums">{espai._count.membres} usuaris</span>
          <span className="px-8 py-[2px] rounded-pill bg-background border border-border tabular-nums">{espai._count.decrets} decrets</span>
        </span>
        <ChevronDown size={15} className={`text-text-tertiary shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="border-t border-border p-16 space-y-14">
          <div className="flex flex-wrap items-center gap-x-16 gap-y-6 text-[12px]">
            <a href={subdomainUrl(espai.slug)} target="_blank" rel="noreferrer" className="flex items-center gap-4 text-brand hover:underline font-mono">
              {subdomainUrl(espai.slug)} <ExternalLink size={11} />
            </a>
            <a href={`/municipi/${espai.slug}`} className="flex items-center gap-4 text-brand hover:underline font-mono">
              /municipi/{espai.slug} <ExternalLink size={11} />
            </a>
          </div>

          <div className="flex items-end gap-0 border-b border-border overflow-x-auto hide-scrollbar" role="tablist">
            {([
              ["usuaris", "Usuaris", Users],
              ["rols", "Rols i permisos", ShieldCheck],
              ["config", "Configuració", Settings],
            ] as const).map(([id, label, Icon]) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                role="tab"
                aria-selected={tab === id}
                className={`flex items-center gap-6 px-12 py-8 text-[12px] whitespace-nowrap border-b-2 -mb-px transition-colors ${
                  tab === id ? "border-brand text-text-primary font-semibold" : "border-transparent font-medium text-text-secondary hover:text-text-primary"
                }`}
              >
                <Icon size={13} className={tab === id ? "text-brand" : "text-text-tertiary"} /> {label}
              </button>
            ))}
          </div>

          {tab === "usuaris" && <MunicipiMembresPanel apiBase={apiBase} canEdit clioAdmin />}
          {tab === "rols" && <MunicipiRolsPanel apiBase={apiBase} />}
          {tab === "config" && <EspaiConfig espai={espai} onChanged={onChanged} />}
        </div>
      )}
    </div>
  );
}

function EspaiConfig({ espai, onChanged }: { espai: EspaiRow; onChanged: () => Promise<void> }) {
  const { success: toastSuccess, error: toastError } = useToast();
  const [nom, setNom] = useState(espai.nom);
  const [slug, setSlug] = useState(espai.slug);
  const [descripcio, setDescripcio] = useState(espai.descripcio ?? "");
  const [saving, setSaving] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [showDelete, setShowDelete] = useState(false);

  async function patch(body: object, ok: string) {
    setSaving(true);
    try {
      await jsonOrThrow(
        await fetch(`/api/admin/espais-municipals/${espai.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
        "Error desant el municipi"
      );
      toastSuccess(ok);
      await onChanged();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error desant el municipi");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await jsonOrThrow(
        await fetch(`/api/admin/espais-municipals/${espai.id}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ confirmSlug }),
        }),
        "Error eliminant el municipi"
      );
      toastSuccess(`Municipi «${espai.nom}» eliminat`);
      await onChanged();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error eliminant el municipi");
    } finally {
      setSaving(false);
    }
  }

  const dirty = nom !== espai.nom || slug !== espai.slug || descripcio !== (espai.descripcio ?? "");

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
        <Input label="Nom" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} />
        <Input
          label="Identificador (URL)"
          value={slug}
          onChange={(e) => setSlug(e.target.value.toLowerCase())}
          error={!isValidMunicipiSlug(slug) ? "Identificador invàlid" : undefined}
          maxLength={50}
        />
      </div>
      <Input label="Descripció" value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={500} />
      {slug !== espai.slug && (
        <p className="text-[12px] text-amber-600">Canviar l&apos;identificador canvia l&apos;adreça d&apos;accés del municipi.</p>
      )}
      <div className="flex items-center justify-between gap-8">
        <Button
          size="sm"
          variant="secondary"
          loading={saving}
          onClick={() => patch({ actiu: !espai.actiu }, espai.actiu ? "Municipi desactivat" : "Municipi activat")}
        >
          <Power size={12} /> {espai.actiu ? "Desactivar" : "Activar"}
        </Button>
        <Button
          size="sm"
          loading={saving}
          disabled={!dirty || !nom.trim() || !isValidMunicipiSlug(slug)}
          onClick={() => patch({ nom: nom.trim(), slug, descripcio: descripcio.trim() || null }, "Municipi desat")}
        >
          Desar
        </Button>
      </div>

      <div className="pt-12 border-t border-border space-y-8">
        {!showDelete ? (
          <button onClick={() => setShowDelete(true)} className="flex items-center gap-6 text-[12px] text-red-500 hover:text-red-600">
            <Trash2 size={12} /> Eliminar el municipi
          </button>
        ) : (
          <div className="space-y-8 p-12 rounded-card border border-red-200 bg-red-50">
            <p className="text-[12px] text-red-700">
              S&apos;eliminaran definitivament els {espai._count.decrets} decrets, tot el tauler (targetes i sprints), els rols i
              l&apos;accés de {espai._count.membres} usuaris. Escriu <span className="font-mono font-semibold">{espai.slug}</span> per confirmar.
            </p>
            <div className="flex items-center gap-8">
              <input
                value={confirmSlug}
                onChange={(e) => setConfirmSlug(e.target.value)}
                className="flex-1 max-w-[260px] px-10 py-6 bg-white border border-red-200 rounded-small text-[13px] font-mono outline-none"
              />
              <Button size="sm" variant="danger" loading={saving} disabled={confirmSlug !== espai.slug} onClick={handleDelete}>
                Eliminar
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setShowDelete(false)}>Cancel·lar</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
