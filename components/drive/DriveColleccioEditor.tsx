"use client";

/**
 * Editor de col·leccions intel·ligents (cerques desades dinàmiques): constructor
 * de regles amb recompte en viu (POST /api/drive/colleccions/preview).
 * També exporta el botó "Desa com a col·lecció" de /arxius/cerca.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookmarkPlus, Layers, Loader2, Trash2, X } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { useToast } from "@/components/ui/Toast";
import {
  ENTITAT_TIPUS,
  ESTATS,
  MIME_CATS,
  MIME_CAT_LABELS,
  type ColleccioMimeCat,
  type ColleccioReglesInput,
} from "@/lib/drive-colleccions-core";
import { ENLLAC_TIPUS_INFO } from "@/lib/drive-enllacos-core";
import { ESTAT_INFO } from "@/lib/drive-tasques-core";
import { DRIVE_COLLECCIONS_CHANGED_EVENT, openColleccio } from "./useDriveColleccio";

export interface ColleccioDTO {
  id: string;
  nom: string;
  icona: string | null;
  color: string | null;
  regles: ColleccioReglesInput;
  compartida: boolean;
  ordre: number;
  esMeva: boolean;
  owner?: { id: string; name: string } | null;
}

const COLORS = ["#0f4c81", "#7c3aed", "#0d9488", "#c2410c", "#be185d", "#4d7c0f", "#a16207", "#64748b"];

const LABEL = "block text-[12px] font-medium text-text-secondary mb-4";

interface FolderOpt { id: string; nom: string }

function netejaRegles(r: ColleccioReglesInput): ColleccioReglesInput {
  const out: ColleccioReglesInput = { tags: r.tags ?? [], mimeCats: r.mimeCats ?? [] };
  if (r.q?.trim()) { out.q = r.q.trim(); if (r.semantic) out.semantic = true; }
  if (r.tagsMode === "all" && out.tags!.length > 1) out.tagsMode = "all";
  if (r.dataDes) out.dataDes = r.dataDes;
  if (r.dataFins) out.dataFins = r.dataFins;
  if ((r.dataDes || r.dataFins) && r.dataCamp === "createdAt") out.dataCamp = "createdAt";
  if (r.entitatTipus) { out.entitatTipus = r.entitatTipus; if (r.entitatId?.trim()) out.entitatId = r.entitatId.trim(); }
  if (r.ownerId) out.ownerId = r.ownerId;
  if (r.carpetaId) out.carpetaId = r.carpetaId;
  if (typeof r.estelat === "boolean") out.estelat = r.estelat;
  if (r.estat) out.estat = r.estat;
  return out;
}

export function DriveColleccioEditor({
  colleccio, initialRegles, initialNom, carpetaNom, onClose, onSaved,
}: {
  colleccio?: ColleccioDTO | null;
  initialRegles?: ColleccioReglesInput;
  initialNom?: string;
  /** Nom de la carpeta de initialRegles.carpetaId (si se sap) */
  carpetaNom?: string;
  onClose: () => void;
  onSaved?: (c: ColleccioDTO) => void;
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [nom, setNom] = useState(colleccio?.nom ?? initialNom ?? "");
  const [color, setColor] = useState<string | null>(colleccio?.color ?? COLORS[0]);
  const [compartida, setCompartida] = useState(colleccio?.compartida ?? false);
  const [regles, setRegles] = useState<ColleccioReglesInput>(
    netejaRegles(colleccio?.regles ?? initialRegles ?? { tags: [], mimeCats: [] })
  );
  const [tagsText, setTagsText] = useState((regles.tags ?? []).join(", "));
  const [carpeta, setCarpeta] = useState<FolderOpt | null>(
    regles.carpetaId ? { id: regles.carpetaId, nom: carpetaNom ?? "Carpeta seleccionada" } : null
  );
  const [folderQ, setFolderQ] = useState("");
  const [folderHits, setFolderHits] = useState<FolderOpt[]>([]);
  const [count, setCount] = useState<{ total: number; truncat: boolean } | null>(null);
  const [counting, setCounting] = useState(false);
  const [countError, setCountError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ColleccioReglesInput>(k: K, v: ColleccioReglesInput[K]) =>
    setRegles((prev) => ({ ...prev, [k]: v }));

  // Nom real de la carpeta (si només tenim l'id)
  useEffect(() => {
    if (!carpeta || carpetaNom || carpeta.nom !== "Carpeta seleccionada") return;
    fetch(`/api/drive/nodes/${encodeURIComponent(carpeta.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((n) => { if (n?.nom) setCarpeta({ id: carpeta.id, nom: n.nom }); })
      .catch(() => null);
  }, [carpeta, carpetaNom]);

  const net = useMemo(() => {
    const tags = tagsText.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 20);
    return netejaRegles({ ...regles, tags, carpetaId: carpeta?.id });
  }, [regles, tagsText, carpeta]);

  // Recompte en viu (amb retard)
  const seqRef = useRef(0);
  useEffect(() => {
    const seq = ++seqRef.current;
    setCounting(true);
    const t = setTimeout(async () => {
      try {
        const res = await fetch("/api/drive/colleccions/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ regles: net }),
        });
        const d = await res.json().catch(() => null);
        if (seq !== seqRef.current) return;
        if (!res.ok) { setCountError(d?.error ?? "No s'ha pogut comptar"); setCount(null); }
        else { setCountError(null); setCount({ total: d.total, truncat: !!d.truncat }); }
      } catch {
        if (seq === seqRef.current) setCountError("Error de connexió");
      } finally {
        if (seq === seqRef.current) setCounting(false);
      }
    }, net.semantic ? 900 : 450);
    return () => clearTimeout(t);
  }, [net]);

  // Cercador de carpetes
  useEffect(() => {
    const q = folderQ.trim();
    if (q.length < 2) { setFolderHits([]); return; }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/drive/search?${new URLSearchParams({ q, limit: "30" })}`);
        const d = res.ok ? await res.json() : null;
        const hits = Array.isArray(d?.hits) ? d.hits : [];
        setFolderHits(hits.filter((h: { tipus?: string }) => h?.tipus === "CARPETA").slice(0, 8));
      } catch { setFolderHits([]); }
    }, 300);
    return () => clearTimeout(t);
  }, [folderQ]);

  function toggleCat(c: ColleccioMimeCat) {
    const cur = regles.mimeCats ?? [];
    set("mimeCats", cur.includes(c) ? cur.filter((x) => x !== c) : [...cur, c]);
  }

  async function save() {
    if (!nom.trim()) { toast("Posa un nom a la col·lecció", "error"); return; }
    setSaving(true);
    try {
      const body = { nom: nom.trim(), color, icona: colleccio?.icona ?? null, compartida, regles: net };
      const res = await fetch(colleccio ? `/api/drive/colleccions/${colleccio.id}` : "/api/drive/colleccions", {
        method: colleccio ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.error ?? "No s'ha pogut desar", "error"); return; }
      window.dispatchEvent(new CustomEvent(DRIVE_COLLECCIONS_CHANGED_EVENT));
      toast(colleccio ? "Col·lecció actualitzada" : "Col·lecció creada", "success");
      onSaved?.(d);
      onClose();
      if (!colleccio) openColleccio({ id: d.id, nom: d.nom }, router.push);
    } catch {
      toast("Error de connexió", "error");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!colleccio || !confirm(`Eliminar la col·lecció «${colleccio.nom}»? Els fitxers no es toquen.`)) return;
    setSaving(true);
    const res = await fetch(`/api/drive/colleccions/${colleccio.id}`, { method: "DELETE" }).catch(() => null);
    setSaving(false);
    if (!res?.ok) { toast("No s'ha pogut eliminar", "error"); return; }
    window.dispatchEvent(new CustomEvent(DRIVE_COLLECCIONS_CHANGED_EVENT));
    toast("Col·lecció eliminada", "success");
    onClose();
  }

  const countLabel = countError
    ? countError
    : count === null
      ? "Comptant…"
      : `${count.total}${count.truncat ? "+" : ""} element${count.total === 1 ? "" : "s"}`;

  return (
    <DriveSheet
      onClose={onClose}
      locked={saving}
      title={colleccio ? "Editar col·lecció" : "Nova col·lecció"}
      subtitle="Una cerca desada que s'actualitza sola"
      icon={<Layers size={17} />}
      widthClass="sm:max-w-[620px]"
      footer={
        <div className="flex items-center gap-8">
          <span className={`flex items-center gap-6 text-[12px] ${countError ? "text-red-600" : "text-text-secondary"}`} aria-live="polite">
            {counting && <Loader2 size={13} className="animate-spin" aria-hidden />} {countLabel}
          </span>
          <span className="flex-1" />
          {colleccio && (
            <button type="button" onClick={remove} disabled={saving} className={`${btn.ghost} text-red-600`}>
              <Trash2 size={14} /> Eliminar
            </button>
          )}
          <button type="button" onClick={onClose} disabled={saving} className={btn.secondary}>Cancel·lar</button>
          <button type="button" onClick={save} disabled={saving} className={btn.primary}>
            {saving && <Loader2 size={14} className="animate-spin" />} Desar
          </button>
        </div>
      }
    >
      <div className="px-16 sm:px-20 py-16 space-y-16">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-12">
          <div>
            <label className={LABEL} htmlFor="col-nom">Nom</label>
            <input id="col-nom" data-autofocus className={inputClass} value={nom} maxLength={80}
              onChange={(e) => setNom(e.target.value)} placeholder="P. ex. Esmenes pendents de revisar" />
          </div>
          <div>
            <span className={LABEL}>Color</span>
            <div className="flex gap-4 flex-wrap">
              {COLORS.map((c) => (
                <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => setColor(c)}
                  className={`w-[26px] h-[26px] rounded-full border-2 ${color === c ? "border-text-primary" : "border-transparent"}`}
                  style={{ background: c }} />
              ))}
            </div>
          </div>
        </div>

        <fieldset className="space-y-12 rounded-card border border-border p-12">
          <legend className="px-4 text-[12px] font-semibold text-text-primary">Regles</legend>

          <div>
            <label className={LABEL} htmlFor="col-q">Text</label>
            <div className="flex gap-8 items-center">
              <input id="col-q" className={inputClass} value={regles.q ?? ""} maxLength={200}
                onChange={(e) => set("q", e.target.value)} placeholder="Paraules del nom o del contingut" />
              <label className="flex items-center gap-6 text-[12px] text-text-secondary shrink-0">
                <input type="checkbox" checked={!!regles.semantic} onChange={(e) => set("semantic", e.target.checked)} /> Semàntica
              </label>
            </div>
          </div>

          <div>
            <label className={LABEL} htmlFor="col-tags">Etiquetes (separades per comes)</label>
            <div className="flex gap-8 items-center">
              <input id="col-tags" className={inputClass} value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="pressupostos, esmenes" />
              <select className={`${inputClass} w-auto`} value={regles.tagsMode ?? "any"} onChange={(e) => set("tagsMode", e.target.value as "any" | "all")} aria-label="Mode de les etiquetes">
                <option value="any">Alguna</option>
                <option value="all">Totes</option>
              </select>
            </div>
          </div>

          <div>
            <span className={LABEL}>Tipus</span>
            <div className="flex flex-wrap gap-6">
              {MIME_CATS.map((c) => {
                const on = (regles.mimeCats ?? []).includes(c);
                return (
                  <button key={c} type="button" onClick={() => toggleCat(c)} aria-pressed={on}
                    className={`h-[30px] px-10 rounded-pill text-[12px] border transition-colors ${on ? "bg-brand text-white border-brand" : "bg-surface text-text-secondary border-border hover:border-text-tertiary"}`}>
                    {MIME_CAT_LABELS[c]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
            <div>
              <label className={LABEL} htmlFor="col-camp">Data</label>
              <select id="col-camp" className={inputClass} value={regles.dataCamp ?? "updatedAt"} onChange={(e) => set("dataCamp", e.target.value as "updatedAt" | "createdAt")}>
                <option value="updatedAt">Modificat</option>
                <option value="createdAt">Creat</option>
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="col-des">Des de</label>
              <input id="col-des" type="date" className={inputClass} value={regles.dataDes ?? ""} onChange={(e) => set("dataDes", e.target.value || undefined)} />
            </div>
            <div>
              <label className={LABEL} htmlFor="col-fins">Fins a</label>
              <input id="col-fins" type="date" className={inputClass} value={regles.dataFins ?? ""} onChange={(e) => set("dataFins", e.target.value || undefined)} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-8">
            <div>
              <label className={LABEL} htmlFor="col-estat">Estat</label>
              <select id="col-estat" className={inputClass} value={regles.estat ?? ""} onChange={(e) => set("estat", (e.target.value || undefined) as ColleccioReglesInput["estat"])}>
                <option value="">Qualsevol</option>
                {ESTATS.map((e) => <option key={e} value={e}>{ESTAT_INFO[e].label}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="col-estelat">Destacats</label>
              <select id="col-estelat" className={inputClass} value={regles.estelat === undefined ? "" : regles.estelat ? "si" : "no"}
                onChange={(e) => set("estelat", e.target.value === "" ? undefined : e.target.value === "si")}>
                <option value="">Tots</option>
                <option value="si">Només destacats</option>
                <option value="no">No destacats</option>
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="col-owner">Propietari</label>
              <select id="col-owner" className={inputClass} value={regles.ownerId === "me" ? "me" : ""} onChange={(e) => set("ownerId", e.target.value ? "me" : undefined)}>
                <option value="">Qualsevol</option>
                <option value="me">Meus</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
            <div>
              <label className={LABEL} htmlFor="col-ent">Vinculat a</label>
              <select id="col-ent" className={inputClass} value={regles.entitatTipus ?? ""} onChange={(e) => set("entitatTipus", (e.target.value || undefined) as ColleccioReglesInput["entitatTipus"])}>
                <option value="">—</option>
                {ENTITAT_TIPUS.map((t) => <option key={t} value={t}>{ENLLAC_TIPUS_INFO[t].label}</option>)}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="col-entid">Id de l&apos;entitat (opcional)</label>
              <input id="col-entid" className={inputClass} value={regles.entitatId ?? ""} disabled={!regles.entitatTipus}
                onChange={(e) => set("entitatId", e.target.value || undefined)} placeholder="Qualsevol" />
            </div>
          </div>

          <div>
            <span className={LABEL}>Dins de la carpeta (i subcarpetes)</span>
            {carpeta ? (
              <div className="flex items-center gap-8 h-[36px] px-12 rounded-small bg-background border border-border text-[13px]">
                <span className="flex-1 truncate">{carpeta.nom}</span>
                <button type="button" onClick={() => setCarpeta(null)} className={btn.icon} aria-label="Treure la carpeta"><X size={14} /></button>
              </div>
            ) : (
              <div className="relative">
                <input className={inputClass} value={folderQ} onChange={(e) => setFolderQ(e.target.value)} placeholder="Cerca una carpeta pel nom…" aria-label="Cerca una carpeta" />
                {folderHits.length > 0 && (
                  <ul className="absolute z-10 left-0 right-0 mt-4 bg-surface border border-border rounded-small shadow-card max-h-[200px] overflow-auto">
                    {folderHits.map((f) => (
                      <li key={f.id}>
                        <button type="button" className="w-full text-left px-12 py-8 text-[13px] hover:bg-background"
                          onClick={() => { setCarpeta({ id: f.id, nom: f.nom }); setFolderQ(""); setFolderHits([]); }}>
                          {f.nom}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </fieldset>

        <label className="flex items-start gap-8 text-[13px] text-text-primary">
          <input type="checkbox" className="mt-2" checked={compartida} onChange={(e) => setCompartida(e.target.checked)} />
          <span>
            Compartir amb tot l&apos;equip
            <span className="block text-[12px] text-text-secondary">La veuran (sense poder-la editar) tots els usuaris del Drive; cadascú hi veu només els fitxers als quals té accés.</span>
          </span>
        </label>
      </div>
    </DriveSheet>
  );
}

// ─── "Desa com a col·lecció" (/arxius/cerca) ──────────────────────────────────

const KIND_CATS: Record<string, ColleccioMimeCat[]> = {
  docs: ["pdf", "docx", "legacy-doc", "xlsx", "pptx", "csv", "markdown", "text"],
  images: ["image"],
  media: ["video", "audio"],
  folders: ["carpeta"],
};

export function DesaColleccioButton({ q, semantic, kind, scope }: { q: string; semantic: boolean; kind?: string; scope?: string }) {
  const [open, setOpen] = useState(false);
  if (q.trim().length < 2) return null;
  const regles: ColleccioReglesInput = {
    q: q.trim(),
    ...(semantic ? { semantic: true } : {}),
    tags: [],
    mimeCats: (kind && KIND_CATS[kind]) || [],
    ...(scope === "personal" ? { ownerId: "me" } : {}),
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${btn.secondary} text-[12px]`} title="Desa aquesta cerca com una col·lecció que s'actualitza sola">
        <BookmarkPlus size={13} /> Desa com a col·lecció
      </button>
      {open && <DriveColleccioEditor initialRegles={regles} initialNom={q.trim().slice(0, 80)} onClose={() => setOpen(false)} />}
    </>
  );
}
