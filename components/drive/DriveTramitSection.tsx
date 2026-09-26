"use client";

/**
 * Secció "Tràmit parlamentari" del panell de detalls d'un fitxer del Drive:
 * tipus, estat (esborrany → registrat → tramitat), número de registre, tram,
 * BOPC, legislatura, comissió i diputat (API: /api/drive/nodes/[id]/tramit).
 * En passar a REGISTRAT el servidor desa una versió i el contingut queda
 * només de lectura (excepte admin). Inclou l'interruptor "Plantilla"
 * (/api/drive/nodes/[id]/plantilla) per als .docx/.txt/.md.
 *
 * També exporta `DriveTramitBadge`, el badge petit de les targetes.
 */

import { useCallback, useEffect, useState } from "react";
import { FileSignature, LayoutTemplate, Loader2, Lock, Pencil } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useMyPermissions } from "@/lib/hooks";
import {
  TRAMIT_ESTATS,
  TRAMIT_ESTAT_BADGE,
  TRAMIT_ESTAT_LABEL,
  TRAMIT_TIPUS,
  TRAMIT_TIPUS_LABEL,
  type TramitEstat,
  type TramitTipus,
} from "@/lib/drive-tramit-core";
import { btn, inputClass } from "./preview/ui";

interface Tramit {
  tipus: TramitTipus;
  estat: TramitEstat;
  numRegistre: string | null;
  dataRegistre: string | null;
  numTram: string | null;
  bopc: string | null;
  legislatura: string | null;
  comissioId: string | null;
  diputatCodi: string | null;
  comissio: { id: string; nom: string } | null;
  diputat: { codi: string; nom: string } | null;
}

interface Info {
  tramit: Tramit | null;
  esPlantilla: boolean;
  potSerPlantilla: boolean;
  canEdit: boolean;
  nomesLectura: boolean;
  isAdmin: boolean;
}

interface Opcions {
  diputats: { codi: string; nom: string }[];
  comissions: { id: string; nom: string }[];
  legislatura: string;
}

type Form = {
  tipus: TramitTipus; estat: TramitEstat; numRegistre: string; dataRegistre: string; numTram: string;
  bopc: string; legislatura: string; comissioId: string; diputatCodi: string;
};

function toForm(t: Tramit | null, legislatura: string): Form {
  return {
    tipus: t?.tipus ?? "MOCIO",
    estat: t?.estat ?? "ESBORRANY",
    numRegistre: t?.numRegistre ?? "",
    dataRegistre: t?.dataRegistre ? t.dataRegistre.slice(0, 10) : "",
    numTram: t?.numTram ?? "",
    bopc: t?.bopc ?? "",
    legislatura: t?.legislatura ?? legislatura,
    comissioId: t?.comissioId ?? "",
    diputatCodi: t?.diputatCodi ?? "",
  };
}

export function DriveTramitBadge({ tramit, esPlantilla, compact }: {
  tramit?: { tipus: string; estat: string } | null;
  esPlantilla?: boolean;
  compact?: boolean;
}) {
  if (!tramit && !esPlantilla) return null;
  return (
    <>
      {esPlantilla && (
        <span className="shrink-0 inline-flex items-center gap-3 text-[10px] font-medium px-6 h-[18px] rounded-pill bg-sky-50 text-sky-700" title="Plantilla">
          <LayoutTemplate size={10} aria-hidden />{!compact && <span className="hidden sm:inline">Plantilla</span>}
        </span>
      )}
      {tramit && (
        <span
          className={`shrink-0 inline-flex items-center gap-3 text-[10px] font-medium px-6 h-[18px] rounded-pill ${TRAMIT_ESTAT_BADGE[tramit.estat as TramitEstat] ?? ""}`}
          title={`${TRAMIT_TIPUS_LABEL[tramit.tipus as TramitTipus] ?? tramit.tipus} · ${TRAMIT_ESTAT_LABEL[tramit.estat as TramitEstat] ?? tramit.estat}`}
        >
          <FileSignature size={10} aria-hidden />
          {!compact && <span className="hidden sm:inline">{TRAMIT_ESTAT_LABEL[tramit.estat as TramitEstat] ?? tramit.estat}</span>}
        </span>
      )}
    </>
  );
}

async function readError(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return (data && typeof data.error === "string" && data.error) || fallback;
}

export function DriveTramitSection({ nodeId }: { nodeId: string }) {
  const { toast } = useToast();
  const { data: perms } = useMyPermissions();
  const driveEdit = perms?.role === "ADMIN" || perms?.effective?.drive === "EDIT";

  const [info, setInfo] = useState<Info | null>(null);
  const [opcions, setOpcions] = useState<Opcions | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/tramit`);
      setInfo(res.ok ? await res.json() : null);
    } catch {
      setInfo(null);
    }
  }, [nodeId]);

  useEffect(() => { setInfo(null); setEditing(false); load(); }, [load]);

  async function startEdit() {
    let op = opcions;
    if (!op) {
      const res = await fetch("/api/drive/plantilles").catch(() => null);
      op = res?.ok ? await res.json() : { diputats: [], comissions: [], legislatura: "15" };
      setOpcions(op);
    }
    setForm(toForm(info?.tramit ?? null, op!.legislatura));
    setEditing(true);
  }

  async function save() {
    if (!form) return;
    if (form.estat === "REGISTRAT" && info?.tramit?.estat !== "REGISTRAT" &&
        !window.confirm("En registrar el document se'n desarà una versió i el contingut quedarà només de lectura. Continuar?")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/tramit`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          dataRegistre: form.dataRegistre || null,
          comissioId: form.comissioId || null,
          diputatCodi: form.diputatCodi || null,
        }),
      });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut desar el tràmit"), "error"); return; }
      const data = await res.json();
      toast(data.suggerits ? `Tràmit desat · ${data.suggerits} vincle(s) suggerit(s)` : "Tràmit desat", "success");
      setEditing(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function togglePlantilla() {
    if (!info) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/plantilla`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ esPlantilla: !info.esPlantilla }),
      });
      if (!res.ok) { toast(await readError(res, "No s'ha pogut canviar"), "error"); return; }
      setInfo({ ...info, esPlantilla: !info.esPlantilla });
    } finally {
      setBusy(false);
    }
  }

  if (!info) return null;
  const canEdit = driveEdit && info.canEdit;
  const t = info.tramit;
  const estatBloquejat = (e: TramitEstat) =>
    !info.isAdmin && info.nomesLectura && !["REGISTRAT", "TRAMITAT", "RETIRAT"].includes(e);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));
  const field = "!min-h-[32px] !py-4 !text-[12px]";

  return (
    <div>
      <div className="flex items-center gap-6 mb-8">
        <span className="text-text-tertiary"><FileSignature size={12} /></span>
        <p className="text-section-label uppercase text-text-tertiary flex-1">Tràmit parlamentari</p>
        {canEdit && !editing && (
          <button type="button" onClick={startEdit} className={`${btn.ghost} !px-6 !text-[12px]`} aria-label="Editar el tràmit">
            <Pencil size={12} /> {t ? "Editar" : "Afegir"}
          </button>
        )}
      </div>

      {!editing && (t ? (
        <div className="space-y-4 text-[12px]">
          <div className="flex flex-wrap items-center gap-6">
            <span className="font-medium text-text-primary">{TRAMIT_TIPUS_LABEL[t.tipus]}</span>
            <span className={`text-[10px] font-medium px-6 py-[1px] rounded-pill ${TRAMIT_ESTAT_BADGE[t.estat]}`}>{TRAMIT_ESTAT_LABEL[t.estat]}</span>
          </div>
          {info.nomesLectura && (
            <p className="inline-flex items-center gap-4 text-[11px] text-emerald-800"><Lock size={11} /> Contingut només de lectura</p>
          )}
          {t.numTram && <p className="text-text-secondary">Tram. <span className="text-text-primary">{t.numTram}</span></p>}
          {t.numRegistre && (
            <p className="text-text-secondary">Reg. <span className="text-text-primary">{t.numRegistre}</span>
              {t.dataRegistre && <> · {new Date(t.dataRegistre).toLocaleDateString("ca-ES")}</>}
            </p>
          )}
          {t.bopc && <p className="text-text-secondary">BOPC <span className="text-text-primary">{t.bopc}</span></p>}
          {t.comissio && <p className="text-text-secondary truncate" title={t.comissio.nom}>{t.comissio.nom}</p>}
          {t.diputat && <p className="text-text-secondary truncate">{t.diputat.nom}</p>}
          {t.legislatura && <p className="text-text-tertiary text-[11px]">Legislatura {t.legislatura}</p>}
        </div>
      ) : (
        <p className="text-[12px] text-text-tertiary">Sense tràmit</p>
      ))}

      {editing && form && (
        <div className="space-y-6 rounded-small border border-border bg-background/60 p-8">
          <select value={form.tipus} onChange={(e) => set("tipus", e.target.value as TramitTipus)} aria-label="Tipus" className={`${inputClass} ${field}`}>
            {TRAMIT_TIPUS.map((k) => <option key={k} value={k}>{TRAMIT_TIPUS_LABEL[k]}</option>)}
          </select>
          <select value={form.estat} onChange={(e) => set("estat", e.target.value as TramitEstat)} aria-label="Estat" className={`${inputClass} ${field}`}>
            {TRAMIT_ESTATS.map((k) => <option key={k} value={k} disabled={estatBloquejat(k)}>{TRAMIT_ESTAT_LABEL[k]}</option>)}
          </select>
          <input value={form.numTram} onChange={(e) => set("numTram", e.target.value)} placeholder="Tram (250-00123/15)" aria-label="Número de tram" className={`${inputClass} ${field}`} />
          <div className="flex gap-6">
            <input value={form.numRegistre} onChange={(e) => set("numRegistre", e.target.value)} placeholder="Núm. registre" aria-label="Número de registre" className={`${inputClass} ${field} flex-1 min-w-0`} />
            <input type="date" value={form.dataRegistre} onChange={(e) => set("dataRegistre", e.target.value)} aria-label="Data de registre" className={`${inputClass} ${field} w-[130px]`} />
          </div>
          <div className="flex gap-6">
            <input value={form.bopc} onChange={(e) => set("bopc", e.target.value)} placeholder="BOPC (núm., p.)" aria-label="BOPC" className={`${inputClass} ${field} flex-1 min-w-0`} />
            <input value={form.legislatura} onChange={(e) => set("legislatura", e.target.value)} placeholder="Leg." aria-label="Legislatura" className={`${inputClass} ${field} w-[64px]`} />
          </div>
          <select value={form.comissioId} onChange={(e) => set("comissioId", e.target.value)} aria-label="Comissió" className={`${inputClass} ${field}`}>
            <option value="">Sense comissió</option>
            {opcions?.comissions.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
          <select value={form.diputatCodi} onChange={(e) => set("diputatCodi", e.target.value)} aria-label="Diputat" className={`${inputClass} ${field}`}>
            <option value="">Sense diputat</option>
            {opcions?.diputats.map((d) => <option key={d.codi} value={d.codi}>{d.nom}</option>)}
          </select>
          <div className="flex justify-end gap-6 pt-2">
            <button type="button" onClick={() => setEditing(false)} className={`${btn.ghost} !px-8 !text-[12px]`}>Cancel·lar</button>
            <button type="button" onClick={save} disabled={busy} className={`${btn.primary} !px-10 !text-[12px]`}>
              {busy && <Loader2 size={12} className="animate-spin" />} Desar
            </button>
          </div>
        </div>
      )}

      {canEdit && info.potSerPlantilla && (
        <label className="mt-8 flex items-center gap-8 text-[12px] text-text-secondary cursor-pointer select-none">
          <input type="checkbox" checked={info.esPlantilla} onChange={togglePlantilla} disabled={busy} className="accent-brand" />
          <LayoutTemplate size={12} aria-hidden /> Usar com a plantilla
        </label>
      )}
    </div>
  );
}
