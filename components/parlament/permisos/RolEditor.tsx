"use client";

/**
 * Editor d'un rol: dades (nom, descripció, color, prioritat) i matriu de
 * permisos àrea → funcionalitat → accions, amb cerca, accions massives,
 * marques de canvis, guarda d'escalada (no pots concedir més del que tens),
 * barra de desar enganxosa, revisió de canvis abans de desar i avís de canvis
 * sense desar en sortir.
 */

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronsDownUp, Eye, Lock, Minus, Plus, ShieldAlert } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import {
  NIVELL_ORDRE,
  type CatalegResponse,
  type ColorRol,
  type EfectiusResponse,
  type NivellPermis,
  type RolResponse,
  type RolUpdateRequest,
} from "@/lib/parlament-permisos-contracte";
import { useParlament } from "../ParlamentContext";
import { ActionButton, Field, Modal, SearchInput, Skeleton, StatusBadge, controlCls } from "../ui";
import { ApiError, api, missatgeError, urls, useCarrega } from "./api";
import { plural } from "./format";
import { LEVEL_OPTIONS, areesMatriu, colorHex, llistaCanvis, nivellsComplets, overridesContracte, overridesVista } from "./model";
import { PermissionMatrix, diffNivells, type ActionOverride } from "./PermissionMatrix";
import { DiffSummary, InlineNote, LevelLegend, RoleIcon, SaveBar, useUnsavedGuard } from "./primitives";
import { ColorPicker, LoadError, PermisosNav } from "./shared";

export function RolEditor({ rolId }: { rolId: string }) {
  const { apiBase, basePath } = useParlament();
  const u = urls(apiBase);
  const rol = useCarrega<RolResponse>(u.rol(rolId));
  const cat = useCarrega<CatalegResponse>(u.cataleg);
  const jo = useCarrega<EfectiusResponse>(u.efectius());

  if ((rol.estat === "error" && !rol.dades) || (cat.estat === "error" && !cat.dades)) {
    const e = (rol.error ?? cat.error)!;
    return (
      <div className="space-y-16">
        <PermisosNav basePath={basePath} />
        <LoadError error={e} onRetry={() => { rol.recarrega(); cat.recarrega(); }} what={e instanceof ApiError && e.status === 404 ? "aquest rol (potser s'ha eliminat)" : "el rol"} />
      </div>
    );
  }
  if (!rol.dades || !cat.dades) return <EditorSkeleton basePath={basePath} />;
  return (
    <EditorCos
      key={rol.dades.rol.updatedAt}
      rolResp={rol.dades}
      cat={cat.dades}
      jo={jo.dades}
      onSaved={(r) => rol.set(r)}
    />
  );
}

function EditorSkeleton({ basePath }: { basePath: string }) {
  return (
    <div className="space-y-16" aria-busy="true" aria-label="Carregant el rol">
      <PermisosNav basePath={basePath} />
      <div className="flex items-center gap-12">
        <Skeleton className="w-[40px] h-[40px] rounded-small" />
        <div className="space-y-6 flex-1">
          <Skeleton className="h-[16px] w-[200px]" />
          <Skeleton className="h-[11px] w-[320px] max-w-full" />
        </div>
      </div>
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-[56px] w-full rounded-card" />
      ))}
    </div>
  );
}

function EditorCos({ rolResp, cat, jo, onSaved }: { rolResp: RolResponse; cat: CatalegResponse; jo: EfectiusResponse | null; onSaved: (r: RolResponse) => void }) {
  const { apiBase, basePath } = useParlament();
  const u = urls(apiBase);
  const { success } = useToast();
  const r = rolResp.rol;
  const readOnly = r.sistema || !r.potEditar;
  const arees = useMemo(() => areesMatriu(cat.cataleg), [cat.cataleg]);

  const baseNivells = useMemo(() => nivellsComplets(cat.cataleg, r.permisos), [cat.cataleg, r.permisos]);
  const baseOv = useMemo(() => overridesVista(r.permisos.accions), [r.permisos.accions]);
  const [nivells, setNivells] = useState(baseNivells);
  const [ov, setOv] = useState<Record<string, ActionOverride>>(baseOv);
  const [nom, setNom] = useState(r.nom);
  const [descripcio, setDescripcio] = useState(r.descripcio ?? "");
  const [color, setColor] = useState<ColorRol | null>(r.color);
  const [prioritat, setPrioritat] = useState(r.prioritat);
  const [q, setQ] = useState("");
  const [revisio, setRevisio] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [matrixKey, setMatrixKey] = useState(0);

  const diff = useMemo(() => diffNivells(baseNivells, nivells, (k: NivellPermis) => NIVELL_ORDRE[k], baseOv, ov), [baseNivells, nivells, baseOv, ov]);
  const metaDirty = nom.trim() !== r.nom || (descripcio.trim() || null) !== (r.descripcio || null) || color !== r.color || prioritat !== r.prioritat;
  const permDirty = diff.added + diff.removed + diff.changed > 0;
  const dirty = !readOnly && (metaDirty || permDirty);
  useUnsavedGuard(dirty);

  // Guarda d'escalada: el teu nivell efectiu és el sostre (MASTER i admins de Clio, sense sostre)
  const ilimitat = !jo || jo.efectius.mode === "MASTER" || jo.efectius.mode === "CLIO_ADMIN";
  const maxRank = useCallback((f: string) => (ilimitat ? undefined : NIVELL_ORDRE[jo!.efectius.nivells[f] ?? "CAP"]), [ilimitat, jo]);
  const limitades = useMemo(
    () => (ilimitat ? 0 : cat.cataleg.flatMap((a) => a.funcionalitats).filter((f) => NIVELL_ORDRE[f.nivells[f.nivells.length - 1]] > (maxRank(f.clau) ?? 9)).length),
    [ilimitat, cat.cataleg, maxRank]
  );

  const descartar = () => {
    setNivells(baseNivells);
    setOv(baseOv);
    setNom(r.nom);
    setDescripcio(r.descripcio ?? "");
    setColor(r.color);
    setPrioritat(r.prioritat);
    setErr(null);
  };

  async function desar() {
    setSaving(true);
    setErr(null);
    const body: RolUpdateRequest = {};
    if (metaDirty) Object.assign(body, { nom: nom.trim(), descripcio: descripcio.trim() || null, color, prioritat });
    if (permDirty) {
      const net: Record<string, NivellPermis> = {};
      for (const [k, v] of Object.entries(nivells)) if (v !== "CAP") net[k] = v;
      body.permisos = { nivells: net, accions: overridesContracte(ov) };
    }
    try {
      const res = await api<RolResponse>(u.rol(r.id), { method: "PATCH", json: body }, "No s'ha pogut desar el rol");
      success(`Rol «${res.rol.nom}» desat`);
      setRevisio(false);
      onSaved(res);
    } catch (e) {
      setErr(missatgeError(e, "No s'ha pogut desar el rol"));
    } finally {
      setSaving(false);
    }
  }

  const canvis = useMemo(() => llistaCanvis(cat.cataleg, baseNivells, nivells, baseOv, ov), [cat.cataleg, baseNivells, nivells, baseOv, ov]);
  const ambAcces = Object.values(nivells).filter((n) => n !== "CAP").length;
  const total = Object.keys(nivells).length;

  return (
    <div className="space-y-16 pb-24">
      <PermisosNav basePath={basePath} />

      <div className="space-y-12">
        <Link href={`${basePath}/rols`} className="inline-flex items-center gap-4 text-[12px] font-medium text-text-secondary hover:text-text-primary rounded-[4px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50">
          <ArrowLeft size={13} aria-hidden /> Tots els rols
        </Link>
        <div className="flex flex-wrap items-start gap-12">
          <RoleIcon color={colorHex(color)} protegit={r.sistema} size={40} />
          <div className="flex-1 min-w-[200px]">
            <h1 className="flex items-center gap-8 flex-wrap text-[20px] font-bold text-text-primary leading-tight">
              {nom.trim() || r.nom}
              {r.sistema && <StatusBadge size="sm" icon={<Lock size={10} aria-hidden />}>Sistema</StatusBadge>}
              {!r.sistema && !r.potEditar && <StatusBadge size="sm" tone="warning" icon={<Lock size={10} aria-hidden />}>Protegit</StatusBadge>}
            </h1>
            <p className="text-[12px] text-text-secondary mt-2">
              {plural(r.numMembres, "membre", "membres")} · {ambAcces} de {total} funcionalitats amb accés · prioritat {r.prioritat}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-8">
            <Link
              href={`${basePath}/permisos?vista=veure-com&rol=${r.id}`}
              className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary shadow-sm hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <Eye size={14} aria-hidden /> Veure com aquest rol
            </Link>
          </div>
        </div>
      </div>

      {r.sistema ? (
        <InlineNote tone="neutral" icon={<Lock size={13} />}>
          És el rol de sistema: té sempre tots els permisos de l&apos;espai i no es pot modificar ni eliminar. Per a un rol semblant però ajustable, clona&apos;l des de la llista de rols.
        </InlineNote>
      ) : !r.potEditar ? (
        <InlineNote tone="warning" icon={<ShieldAlert size={13} />}>
          Aquest rol concedeix permisos que tu no tens, i per això no el pots modificar ni assignar. Demana-ho a algú amb més accés.
        </InlineNote>
      ) : null}

      {!readOnly && (
        <section aria-labelledby="dades-rol" className="rounded-card border border-border bg-surface shadow-card p-16 space-y-14">
          <h2 id="dades-rol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">Dades del rol</h2>
          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_110px] gap-12">
            <Field label="Nom">
              <input className={controlCls} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} required />
            </Field>
            <Field label="Descripció">
              <input className={controlCls} value={descripcio} onChange={(e) => setDescripcio(e.target.value)} maxLength={300} placeholder="Per a què serveix aquest rol?" />
            </Field>
            <Field label="Prioritat" hint="0–100">
              <input className={controlCls} type="number" min={0} max={100} value={prioritat} onChange={(e) => setPrioritat(Math.max(0, Math.min(100, Number(e.target.value) || 0)))} />
            </Field>
          </div>
          <ColorPicker value={color} onChange={setColor} />
        </section>
      )}

      <section aria-labelledby="permisos-rol" className="space-y-10">
        <div className="flex flex-wrap items-end justify-between gap-10">
          <div>
            <h2 id="permisos-rol" className="text-[15px] font-semibold text-text-primary">Permisos</h2>
            <p className="text-[12px] text-text-secondary mt-2 max-w-[620px]">
              Tria un nivell per funcionalitat; cada nivell inclou les accions dels anteriors. Obre les accions per afegir-hi excepcions concretes.
            </p>
          </div>
          <div className="flex items-center gap-8 w-full sm:w-auto">
            <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca un permís" aria-label="Cerca un permís" wrapperClassName="flex-1 sm:w-[240px]" />
            <button
              type="button"
              onClick={() => setMatrixKey((k) => k + 1)}
              title="Plegar totes les àrees"
              aria-label="Plegar totes les àrees"
              className="w-[32px] h-[32px] shrink-0 rounded-small border border-border bg-surface inline-flex items-center justify-center text-text-tertiary hover:text-text-primary hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
            >
              <ChevronsDownUp size={14} aria-hidden />
            </button>
          </div>
        </div>
        {!readOnly && limitades > 0 && (
          <InlineNote tone="info" icon={<Lock size={13} />}>
            Només pots concedir fins al nivell que tens tu: {plural(limitades, "funcionalitat té", "funcionalitats tenen")} nivells bloquejats amb un cadenat.
          </InlineNote>
        )}
        <LevelLegend options={LEVEL_OPTIONS} />
        <PermissionMatrix<NivellPermis>
          key={matrixKey}
          areas={arees}
          levels={LEVEL_OPTIONS}
          value={nivells}
          baseline={readOnly ? undefined : baseNivells}
          onChange={readOnly ? undefined : (patch) => setNivells((p) => ({ ...p, ...patch }))}
          actionOverrides={ov}
          baselineOverrides={readOnly ? undefined : baseOv}
          onActionOverride={
            readOnly
              ? undefined
              : (k, v) =>
                  setOv((p) => {
                    const n = { ...p };
                    if (v) n[k] = v;
                    else delete n[k];
                    return n;
                  })
          }
          maxRank={readOnly ? undefined : maxRank}
          readOnly={readOnly}
          query={q}
          defaultOpen={matrixKey === 0 ? undefined : []}
        />
      </section>

      {!readOnly && (
        <SaveBar
          open={dirty}
          summary={
            <>
              {permDirty ? <DiffSummary diff={diff} /> : null}
              {permDirty && metaDirty ? <span aria-hidden> · </span> : null}
              {metaDirty ? <span>Dades del rol modificades</span> : null}
            </>
          }
          onDiscard={descartar}
          onSave={() => (permDirty ? setRevisio(true) : desar())}
          saveLabel={permDirty ? "Revisar i desar" : "Desar"}
          saving={saving && !revisio}
          disabled={!nom.trim()}
          warning={!revisio && err ? err : undefined}
        />
      )}

      <Modal open={revisio} onClose={() => !saving && setRevisio(false)} title="Revisar els canvis" subtitle={`${r.nom} · afecta ${plural(r.numMembres, "membre", "membres")}`} width={560}>
        <div className="space-y-14">
          <p className="text-[13px]">
            <DiffSummary diff={diff} />
          </p>
          <ul className="max-h-[320px] overflow-y-auto rounded-small border border-border divide-y divide-border">
            {canvis.map((c) => (
              <li key={c.clau} className="flex items-center gap-10 px-12 py-8">
                <span
                  className={`w-[20px] h-[20px] rounded-full inline-flex items-center justify-center shrink-0 ${c.tipus === "afegit" ? "bg-emerald-100 text-emerald-700" : c.tipus === "tret" ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}
                  aria-label={c.tipus === "afegit" ? "Més accés" : c.tipus === "tret" ? "Menys accés" : "Canvi"}
                  role="img"
                >
                  {c.tipus === "afegit" ? <Plus size={11} strokeWidth={3} aria-hidden /> : c.tipus === "tret" ? <Minus size={11} strokeWidth={3} aria-hidden /> : <Check size={11} aria-hidden />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[13px] font-medium text-text-primary truncate">{c.label}</span>
                  <span className="block text-[11px] text-text-tertiary">{c.area}</span>
                </span>
                <span className="text-[12px] text-text-secondary whitespace-nowrap">
                  <span className="line-through decoration-slate-400">{c.abans}</span> → <strong className="text-text-primary">{c.despres}</strong>
                </span>
              </li>
            ))}
          </ul>
          {r.numMembres > 0 && (
            <InlineNote tone="info">Els canvis s&apos;apliquen de seguida als {plural(r.numMembres, "membre", "membres")} amb aquest rol i queden registrats a l&apos;auditoria.</InlineNote>
          )}
          {err && <InlineNote tone="danger">{err}</InlineNote>}
          <div className="flex flex-wrap justify-end gap-8">
            <ActionButton variant="ghost" onClick={() => setRevisio(false)} disabled={saving}>Continuar editant</ActionButton>
            <ActionButton onClick={desar} loading={saving}>
              <Check size={14} aria-hidden /> Desar els canvis
            </ActionButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}
