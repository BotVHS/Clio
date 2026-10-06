"use client";

/**
 * Pantalla de Rols: llista (color, descripció, prioritat, membres, empremta
 * d'accés, rol de sistema protegit), accions de crear (en blanc / plantilla /
 * clonar), canviar nom, clonar, «veure com» i eliminar amb reassignació, i
 * galeria de plantilles per a un grup parlamentari.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Copy, Eye, LayoutTemplate, Lock, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  type CatalegResponse,
  type ColorRol,
  type PlantillaRol,
  type RolCreateRequest,
  type RolDTO,
  type RolResponse,
  type RolsListResponse,
} from "@/lib/parlament-permisos-contracte";
import { useParlament } from "../ParlamentContext";
import { ActionButton, ConfirmDialog, EmptyState, Field, MenuItem, Modal, Popover, SectionHeader, SegmentedControl, Skeleton, StatusBadge, controlCls } from "../ui";
import { api, missatgeError, urls, useCarrega } from "./api";
import { plural } from "./format";
import { colorHex, nivellsComplets } from "./model";
import { InlineNote, RoleIcon } from "./primitives";
import { AccessStrip, ColorPicker, LoadError, PermisosNav } from "./shared";

export function RolsApp() {
  const { apiBase, basePath } = useParlament();
  const u = urls(apiBase);
  const router = useRouter();
  const { success, error: toastError } = useToast();
  const rols = useCarrega<RolsListResponse>(u.rols);
  const cat = useCarrega<CatalegResponse>(u.cataleg);
  const [crear, setCrear] = useState<null | { mode: Origen; plantilla?: string; clonarDe?: string }>(null);
  const [editar, setEditar] = useState<RolDTO | null>(null);
  const [esborrar, setEsborrar] = useState<RolDTO | null>(null);

  const llista = useMemo(() => [...(rols.dades?.rols ?? [])].sort((a, b) => Number(b.sistema) - Number(a.sistema) || b.prioritat - a.prioritat || a.nom.localeCompare(b.nom, "ca")), [rols.dades]);
  const potCrear = !!rols.dades?.potCrear;
  const plantilles = rols.dades?.plantilles ?? cat.dades?.plantilles ?? [];
  const cataleg = cat.dades?.cataleg ?? [];
  const nomsUsats = new Set(llista.map((r) => r.nom.toLowerCase()));
  const plantillesNoUsades = plantilles.filter((p) => !llista.some((r) => r.plantilla === p.clau));

  return (
    <div className="space-y-16">
      <PermisosNav basePath={basePath} />
      <SectionHeader
        title="Rols"
        count={rols.dades ? llista.length : null}
        description="Cada rol és un conjunt de permisos per àrea i funcionalitat. Un membre pot tenir diversos rols: se suma el que concedeixen i qualsevol denegació explícita guanya."
        actions={
          potCrear ? (
            <>
              <ActionButton variant="secondary" size="bar" onClick={() => setCrear({ mode: "plantilla" })}>
                <LayoutTemplate size={14} aria-hidden /> Des d&apos;una plantilla
              </ActionButton>
              <ActionButton size="bar" onClick={() => setCrear({ mode: "blanc" })}>
                <Plus size={14} aria-hidden /> Nou rol
              </ActionButton>
            </>
          ) : undefined
        }
      />

      {rols.estat === "error" && !rols.dades ? (
        <LoadError error={rols.error} onRetry={rols.recarrega} what="els rols" />
      ) : !rols.dades ? (
        <RolsSkeleton />
      ) : llista.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={20} />}
          title="Encara no hi ha cap rol"
          text="Comença amb una plantilla pensada per a un grup parlamentari i ajusta-la després."
          action={potCrear ? <ActionButton onClick={() => setCrear({ mode: "plantilla" })}><LayoutTemplate size={14} aria-hidden /> Triar una plantilla</ActionButton> : undefined}
        />
      ) : (
        <div className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
          <div className="hidden lg:grid grid-cols-[minmax(0,1fr)_72px_96px_220px_40px] gap-12 items-center px-16 h-[36px] bg-background border-b border-border text-[11px] font-semibold text-text-secondary">
            <span>Rol</span>
            <span className="text-right">Prioritat</span>
            <span className="text-right">Membres</span>
            <span>Accés per funcionalitat</span>
            <span className="sr-only">Accions</span>
          </div>
          <ul className="divide-y divide-border">
            {llista.map((r) => (
              <RolRow
                key={r.id}
                rol={r}
                href={`${basePath}/rols/${r.id}`}
                previewHref={`${basePath}/permisos?vista=veure-com&rol=${r.id}`}
                strip={cataleg.length ? <AccessStrip cataleg={cataleg} nivells={nivellsComplets(cataleg, r.permisos)} /> : <Skeleton className="h-[14px] w-[160px]" />}
                potCrear={potCrear}
                onRename={() => setEditar(r)}
                onClone={() => setCrear({ mode: "clonar", clonarDe: r.id })}
                onDelete={() => setEsborrar(r)}
              />
            ))}
          </ul>
        </div>
      )}

      {rols.estat === "error" && rols.dades && <LoadError error={rols.error} onRetry={rols.recarrega} what="els rols actualitzats" />}

      {/* Galeria de plantilles */}
      {potCrear && plantillesNoUsades.length > 0 && (
        <section aria-labelledby="plantilles-titol" className="space-y-10 pt-8">
          <div>
            <h2 id="plantilles-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">Plantilles per a un grup parlamentari</h2>
            <p className="text-[12px] text-text-secondary mt-2">Punts de partida habituals. En crear-ne un rol, el pots ajustar com vulguis.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-10">
            {plantillesNoUsades.map((p) => (
              <PlantillaCard key={p.clau} p={p} cataleg={cataleg} onUse={() => setCrear({ mode: "plantilla", plantilla: p.clau })} />
            ))}
          </div>
        </section>
      )}

      <CrearRolDialog
        open={!!crear}
        inicial={crear}
        rols={llista}
        plantilles={plantilles}
        nomsUsats={nomsUsats}
        onClose={() => setCrear(null)}
        onCreate={async (body) => {
          const { rol } = await api<RolResponse>(u.rols, { method: "POST", json: body }, "No s'ha pogut crear el rol");
          success(`Rol «${rol.nom}» creat`);
          setCrear(null);
          router.push(`${basePath}/rols/${rol.id}`);
        }}
      />

      <EditarRolDialog
        rol={editar}
        nomsUsats={nomsUsats}
        onClose={() => setEditar(null)}
        onSave={async (body) => {
          if (!editar) return;
          const { rol } = await api<RolResponse>(u.rol(editar.id), { method: "PATCH", json: body }, "No s'ha pogut desar el rol");
          success(`Rol «${rol.nom}» desat`);
          setEditar(null);
          rols.recarrega();
        }}
      />

      <EsborrarRolDialog
        rol={esborrar}
        alternatives={llista.filter((r) => r.id !== esborrar?.id && r.potAssignar)}
        onClose={() => setEsborrar(null)}
        onConfirm={async (reassignarA) => {
          if (!esborrar) return;
          try {
            await api(`${u.rol(esborrar.id)}${reassignarA ? `?reassignarA=${encodeURIComponent(reassignarA)}` : ""}`, { method: "DELETE" }, "No s'ha pogut eliminar el rol");
            success(`Rol «${esborrar.nom}» eliminat`);
            setEsborrar(null);
            rols.recarrega();
          } catch (e) {
            toastError(missatgeError(e));
          }
        }}
      />
    </div>
  );
}

function RolsSkeleton() {
  return (
    <div className="rounded-card border border-border bg-surface shadow-card divide-y divide-border" aria-busy="true" aria-label="Carregant els rols">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="flex items-center gap-12 px-16 py-14">
          <Skeleton className="w-[32px] h-[32px] rounded-small" />
          <div className="flex-1 space-y-6">
            <Skeleton className="h-[12px] w-[30%]" />
            <Skeleton className="h-[10px] w-[55%]" />
          </div>
          <Skeleton className="hidden lg:block h-[14px] w-[200px]" />
        </div>
      ))}
    </div>
  );
}

function RolRow({
  rol,
  href,
  previewHref,
  strip,
  potCrear,
  onRename,
  onClone,
  onDelete,
}: {
  rol: RolDTO;
  href: string;
  previewHref: string;
  strip: React.ReactNode;
  potCrear: boolean;
  onRename: () => void;
  onClone: () => void;
  onDelete: () => void;
}) {
  const nExc = Object.keys(rol.permisos.accions ?? {}).length;
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_72px_96px_220px_40px] gap-x-12 gap-y-8 items-center px-16 py-12 hover:bg-slate-50/70 transition-colors motion-reduce:transition-none">
      <div className="flex items-center gap-12 min-w-0">
        <RoleIcon color={colorHex(rol.color)} protegit={rol.sistema} />
        <div className="min-w-0">
          <p className="flex items-center gap-6 flex-wrap">
            <Link href={href} className="text-[14px] font-semibold text-text-primary hover:text-brand focus-visible:outline-none focus-visible:underline after:absolute after:inset-0 after:content-[''] lg:after:right-[52px]">
              {rol.nom}
            </Link>
            {rol.sistema && (
              <StatusBadge size="xs" icon={<Lock size={9} aria-hidden />} title="Rol de sistema: té tots els permisos i no es pot modificar ni eliminar">
                Sistema
              </StatusBadge>
            )}
            {!rol.sistema && !rol.potEditar && (
              <StatusBadge size="xs" tone="warning" icon={<Lock size={9} aria-hidden />} title="Concedeix més del que tu tens: no el pots modificar">
                Protegit
              </StatusBadge>
            )}
            {nExc > 0 && <StatusBadge size="xs" tone="info">{plural(nExc, "excepció", "excepcions")}</StatusBadge>}
          </p>
          <p className="text-[12px] text-text-secondary line-clamp-2 lg:truncate">{rol.descripcio || <span className="text-text-tertiary">Sense descripció</span>}</p>
          {/* Metadades a mòbil */}
          <p className="lg:hidden mt-6 flex flex-wrap items-center gap-x-12 gap-y-4 text-[11px] text-text-secondary">
            <span className="inline-flex items-center gap-4"><Users size={11} aria-hidden /> {plural(rol.numMembres, "membre", "membres")}</span>
            <span>Prioritat {rol.prioritat}</span>
            {strip}
          </p>
        </div>
      </div>
      <span className="hidden lg:block text-right text-[13px] text-text-secondary tabular-nums">{rol.prioritat}</span>
      <span className="hidden lg:flex justify-end items-center gap-4 text-[13px] text-text-primary tabular-nums">
        {rol.numMembres}
        <Users size={12} className="text-text-tertiary" aria-hidden />
      </span>
      <span className="hidden lg:block">{strip}</span>
      <div className="relative z-[1] flex justify-end">
        <Popover
          align="right"
          width={220}
          trigger={(o, t) => (
            <button
              type="button"
              onClick={t}
              aria-haspopup="menu"
              aria-expanded={o}
              aria-label={`Accions del rol ${rol.nom}`}
              className="w-[32px] h-[32px] rounded-small inline-flex items-center justify-center text-text-tertiary hover:text-text-primary hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <MoreHorizontal size={16} aria-hidden />
            </button>
          )}
        >
          {(close) => (
            <div role="menu">
              <Link href={href} role="menuitem" className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-[13px] text-text-primary hover:bg-background">
                <ShieldCheck size={13} className="text-text-tertiary" aria-hidden /> {rol.potEditar && !rol.sistema ? "Editar permisos" : "Veure permisos"}
              </Link>
              <Link href={previewHref} role="menuitem" className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-[13px] text-text-primary hover:bg-background">
                <Eye size={13} className="text-text-tertiary" aria-hidden /> Veure com aquest rol
              </Link>
              {rol.potEditar && !rol.sistema && (
                <MenuItem role="menuitem" onClick={() => { close(); onRename(); }}>
                  <Pencil size={13} className="text-text-tertiary" aria-hidden /> Nom, color i prioritat
                </MenuItem>
              )}
              {potCrear && (
                <MenuItem role="menuitem" onClick={() => { close(); onClone(); }}>
                  <Copy size={13} className="text-text-tertiary" aria-hidden /> Clonar
                </MenuItem>
              )}
              {rol.potEsborrar && !rol.sistema && (
                <>
                  <div className="my-4 h-px bg-border" />
                  <MenuItem role="menuitem" tone="danger" onClick={() => { close(); onDelete(); }}>
                    <Trash2 size={13} aria-hidden /> Eliminar
                  </MenuItem>
                </>
              )}
            </div>
          )}
        </Popover>
      </div>
    </li>
  );
}

function PlantillaCard({ p, cataleg, onUse }: { p: PlantillaRol; cataleg: CatalegResponse["cataleg"]; onUse: () => void }) {
  return (
    <article className="flex flex-col gap-10 rounded-card border border-border bg-surface p-14 shadow-card hover:shadow-card-hover hover:border-slate-300 transition-shadow motion-reduce:transition-none">
      <div className="flex items-start gap-10">
        <RoleIcon color={colorHex(p.color)} size={28} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold text-text-primary">{p.nom}</h3>
          <p className="text-[12px] text-text-secondary leading-snug line-clamp-2">{p.descripcio}</p>
        </div>
      </div>
      {cataleg.length > 0 && <AccessStrip cataleg={cataleg} nivells={nivellsComplets(cataleg, p.permisos)} />}
      <div className="flex items-center justify-between gap-8 mt-auto">
        <span className="text-[11px] text-text-tertiary">
          Prioritat {p.prioritat}
          {p.suggereixAmbit?.length ? " · pensat per restringir per àmbit" : ""}
        </span>
        <ActionButton size="sm" variant="secondary" onClick={onUse} aria-label={`Crear un rol a partir de la plantilla ${p.nom}`}>
          <Plus size={12} aria-hidden /> Fer-la servir
        </ActionButton>
      </div>
    </article>
  );
}

// ─── Diàlegs ─────────────────────────────────────────────────────────────────

type Origen = "blanc" | "plantilla" | "clonar";

function CrearRolDialog({
  open,
  inicial,
  rols,
  plantilles,
  nomsUsats,
  onClose,
  onCreate,
}: {
  open: boolean;
  inicial: { mode: Origen; plantilla?: string; clonarDe?: string } | null;
  rols: RolDTO[];
  plantilles: PlantillaRol[];
  nomsUsats: Set<string>;
  onClose: () => void;
  onCreate: (b: RolCreateRequest) => Promise<void>;
}) {
  const [mode, setMode] = useState<Origen>("blanc");
  const [plantilla, setPlantilla] = useState("");
  const [clonarDe, setClonarDe] = useState("");
  const [nom, setNom] = useState("");
  const [descripcio, setDescripcio] = useState("");
  const [color, setColor] = useState<ColorRol | null>("blue");
  const [prioritat, setPrioritat] = useState(50);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [obert, setObert] = useState(false);

  // Inicialitza en obrir (patró «estat derivat»: sense efectes)
  if (open && !obert) {
    setObert(true);
    const m = inicial?.mode ?? "blanc";
    setMode(m);
    setErr(null);
    const p = plantilles.find((x) => x.clau === inicial?.plantilla) ?? (m === "plantilla" ? plantilles[0] : undefined);
    const c = rols.find((x) => x.id === inicial?.clonarDe);
    setPlantilla(p?.clau ?? "");
    setClonarDe(c?.id ?? "");
    if (m === "plantilla" && p) aplicaPlantilla(p);
    else if (m === "clonar" && c) aplicaClon(c);
    else {
      setNom("");
      setDescripcio("");
      setColor("blue");
      setPrioritat(50);
    }
  }
  if (!open && obert) setObert(false);

  function aplicaPlantilla(p: PlantillaRol) {
    setNom(p.nom);
    setDescripcio(p.descripcio);
    setColor(p.color);
    setPrioritat(p.prioritat);
  }
  function aplicaClon(c: RolDTO) {
    setNom(`${c.nom} (còpia)`);
    setDescripcio(c.descripcio ?? "");
    setColor(c.color);
    setPrioritat(c.prioritat);
  }

  const duplicat = nomsUsats.has(nom.trim().toLowerCase());
  const valid = nom.trim().length > 0 && !duplicat && (mode !== "plantilla" || !!plantilla) && (mode !== "clonar" || !!clonarDe);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    setErr(null);
    try {
      await onCreate({
        nom: nom.trim(),
        descripcio: descripcio.trim() || null,
        color,
        prioritat,
        ...(mode === "plantilla" ? { plantilla } : mode === "clonar" ? { clonarDe } : { permisos: { nivells: {} } }),
      });
    } catch (e2) {
      setErr(missatgeError(e2, "No s'ha pogut crear el rol"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Nou rol" subtitle="Després podràs ajustar-ne tots els permisos" width={560}>
      <form onSubmit={submit} className="space-y-14">
        <SegmentedControl<Origen>
          label="Origen dels permisos"
          value={mode}
          onChange={(m) => {
            setMode(m);
            if (m === "plantilla") {
              const p = plantilles.find((x) => x.clau === plantilla) ?? plantilles[0];
              if (p) {
                setPlantilla(p.clau);
                aplicaPlantilla(p);
              }
            } else if (m === "clonar") {
              const c = rols.find((x) => x.id === clonarDe) ?? rols.find((x) => !x.sistema) ?? rols[0];
              if (c) {
                setClonarDe(c.id);
                aplicaClon(c);
              }
            }
          }}
          options={[
            { value: "blanc", label: "En blanc" },
            { value: "plantilla", label: "Plantilla", count: plantilles.length },
            { value: "clonar", label: "Clonar un rol" },
          ]}
          className="w-full [&>button]:flex-1 [&>button]:justify-center"
        />

        {mode === "plantilla" && (
          <fieldset>
            <legend className="sr-only">Plantilla</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 max-h-[220px] overflow-y-auto p-1">
              {plantilles.map((p) => {
                const on = plantilla === p.clau;
                return (
                  <label key={p.clau} className={`flex items-start gap-8 p-10 rounded-small border cursor-pointer transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/50 ${on ? "border-brand/50 bg-brand-light/60" : "border-border hover:border-slate-300"}`}>
                    <input
                      type="radio"
                      name="plantilla"
                      className="sr-only"
                      checked={on}
                      onChange={() => {
                        setPlantilla(p.clau);
                        aplicaPlantilla(p);
                      }}
                    />
                    <span className="mt-2 w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ background: colorHex(p.color) }} aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-text-primary">{p.nom}</span>
                      <span className="block text-[11px] text-text-secondary leading-snug line-clamp-2">{p.descripcio}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {mode === "clonar" && (
          <Field label="Rol que es clona">
            <select
              className={`${controlCls} cursor-pointer`}
              value={clonarDe}
              onChange={(e) => {
                setClonarDe(e.target.value);
                const c = rols.find((x) => x.id === e.target.value);
                if (c) aplicaClon(c);
              }}
            >
              {rols.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nom}
                  {r.sistema ? " (sistema)" : ""}
                </option>
              ))}
            </select>
          </Field>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px] gap-12">
          <Field label="Nom del rol" hint={duplicat ? <span className="text-red-700">Ja hi ha un rol amb aquest nom.</span> : undefined}>
            <input className={controlCls} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} required autoFocus aria-invalid={duplicat || undefined} placeholder="p. ex. Premsa" />
          </Field>
          <Field label="Prioritat" hint="0–100">
            <input className={controlCls} type="number" min={0} max={100} value={prioritat} onChange={(e) => setPrioritat(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
          </Field>
        </div>
        <Field label="Descripció (opcional)">
          <input className={controlCls} value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={300} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />

        {err && <InlineNote tone="danger">{err}</InlineNote>}

        <div className="flex flex-wrap justify-end gap-8 pt-4">
          <ActionButton variant="ghost" onClick={onClose}>Cancel·lar</ActionButton>
          <ActionButton type="submit" loading={saving} disabled={!valid}>
            <Plus size={14} aria-hidden /> Crear i editar permisos
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}

function EditarRolDialog({ rol, nomsUsats, onClose, onSave }: { rol: RolDTO | null; nomsUsats: Set<string>; onClose: () => void; onSave: (b: { nom: string; descripcio: string | null; color: ColorRol | null; prioritat: number }) => Promise<void> }) {
  const [id, setId] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [descripcio, setDescripcio] = useState("");
  const [color, setColor] = useState<ColorRol | null>(null);
  const [prioritat, setPrioritat] = useState(50);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (rol && rol.id !== id) {
    setId(rol.id);
    setNom(rol.nom);
    setDescripcio(rol.descripcio ?? "");
    setColor(rol.color);
    setPrioritat(rol.prioritat);
    setErr(null);
  }
  if (!rol && id) setId(null);
  const duplicat = !!rol && nom.trim().toLowerCase() !== rol.nom.toLowerCase() && nomsUsats.has(nom.trim().toLowerCase());

  return (
    <Modal open={!!rol} onClose={onClose} title="Nom, color i prioritat" subtitle={rol?.nom} width={480}>
      <form
        className="space-y-14"
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          setErr(null);
          try {
            await onSave({ nom: nom.trim(), descripcio: descripcio.trim() || null, color, prioritat });
          } catch (e2) {
            setErr(missatgeError(e2));
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px] gap-12">
          <Field label="Nom" hint={duplicat ? <span className="text-red-700">Ja hi ha un rol amb aquest nom.</span> : undefined}>
            <input className={controlCls} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} required autoFocus />
          </Field>
          <Field label="Prioritat" hint="Més alta, més amunt">
            <input className={controlCls} type="number" min={0} max={100} value={prioritat} onChange={(e) => setPrioritat(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
          </Field>
        </div>
        <Field label="Descripció">
          <input className={controlCls} value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={300} />
        </Field>
        <ColorPicker value={color} onChange={setColor} />
        {err && <InlineNote tone="danger">{err}</InlineNote>}
        <div className="flex flex-wrap justify-end gap-8">
          <ActionButton variant="ghost" onClick={onClose}>Cancel·lar</ActionButton>
          <ActionButton type="submit" loading={saving} disabled={!nom.trim() || duplicat}>Desar</ActionButton>
        </div>
      </form>
    </Modal>
  );
}

function EsborrarRolDialog({ rol, alternatives, onClose, onConfirm }: { rol: RolDTO | null; alternatives: RolDTO[]; onClose: () => void; onConfirm: (reassignarA: string | null) => Promise<void> }) {
  const [desti, setDesti] = useState("");
  const [loading, setLoading] = useState(false);
  const [id, setId] = useState<string | null>(null);
  if (rol && rol.id !== id) {
    setId(rol.id);
    setDesti(alternatives.find((a) => !a.sistema)?.id ?? alternatives[0]?.id ?? "");
  }
  const calReassignar = (rol?.numMembres ?? 0) > 0;
  return (
    <ConfirmDialog
      open={!!rol}
      onClose={onClose}
      title="Eliminar el rol"
      confirmLabel="Eliminar el rol"
      confirmIcon={<Trash2 size={14} aria-hidden />}
      loading={loading}
      disabled={calReassignar && !desti}
      onConfirm={async () => {
        setLoading(true);
        await onConfirm(calReassignar ? desti : null);
        setLoading(false);
      }}
    >
      <div className="space-y-12">
        <p>
          S&apos;eliminarà <strong className="text-text-primary">{rol?.nom}</strong> i tots els seus permisos. Aquesta acció no es pot desfer.
        </p>
        {calReassignar && (
          <>
            <InlineNote tone="warning">
              {plural(rol?.numMembres ?? 0, "membre té", "membres tenen")} aquest rol. Tria a quin rol passen perquè no perdin l&apos;accés.
            </InlineNote>
            <Field label="Reassignar els membres a">
              <select className={`${controlCls} cursor-pointer`} value={desti} onChange={(e) => setDesti(e.target.value)}>
                {alternatives.length === 0 && <option value="">Cap rol disponible</option>}
                {alternatives.map((a) => (
                  <option key={a.id} value={a.id}>{a.nom}</option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>
    </ConfirmDialog>
  );
}
