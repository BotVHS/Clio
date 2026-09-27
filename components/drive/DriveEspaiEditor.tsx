"use client";

/**
 * Diàleg de creació/edició d'un espai de treball (només administradors).
 * Mode "comu": carpeta a l'arrel de l'Espai Comú (o adopta la que ja tingui el
 * mateix nom). Mode "grup": carpeta compartida amb el grup amb ESCRIPTURA.
 */
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Briefcase, Loader2 } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { useToast } from "@/components/ui/Toast";
import { DRIVE_COLLECCIONS_CHANGED_EVENT } from "./useDriveColleccio";

export interface EspaiDTO {
  id: string;
  nom: string;
  descripcio: string | null;
  color: string | null;
  arrelId: string;
  comissioId: string | null;
  grupId: string | null;
  dataInici: string | null;
  dataFi: string | null;
  comissio?: { id: string; nom: string; color: string } | null;
  grup?: { id: string; nom: string; color: string | null } | null;
  arrel?: { id: string; nom: string; esCompartit: boolean };
}

const COLORS = ["#0f4c81", "#7c3aed", "#0d9488", "#c2410c", "#be185d", "#4d7c0f", "#a16207", "#64748b"];
const LABEL = "block text-[12px] font-medium text-text-secondary mb-4";
const dateOnly = (d: string | null | undefined) => (d ? d.slice(0, 10) : "");

export function DriveEspaiEditor({ espai, onClose, onSaved }: { espai?: EspaiDTO | null; onClose: () => void; onSaved?: (e: EspaiDTO) => void }) {
  const { toast } = useToast();
  const router = useRouter();
  const [nom, setNom] = useState(espai?.nom ?? "");
  const [descripcio, setDescripcio] = useState(espai?.descripcio ?? "");
  const [color, setColor] = useState<string | null>(espai?.color ?? COLORS[0]);
  const [mode, setMode] = useState<"comu" | "grup">("comu");
  const [comissioId, setComissioId] = useState(espai?.comissioId ?? "");
  const [grupId, setGrupId] = useState(espai?.grupId ?? "");
  const [dataInici, setDataInici] = useState(dateOnly(espai?.dataInici));
  const [dataFi, setDataFi] = useState(dateOnly(espai?.dataFi));
  const [comissions, setComissions] = useState<{ id: string; nom: string }[]>([]);
  const [grups, setGrups] = useState<{ id: string; nom: string }[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/comissions").then((r) => (r.ok ? r.json() : [])).then((d) => setComissions(Array.isArray(d) ? d : [])).catch(() => null);
    fetch("/api/admin/grups").then((r) => (r.ok ? r.json() : [])).then((d) => {
      const list = Array.isArray(d) ? d : Array.isArray(d?.grups) ? d.grups : [];
      setGrups(list.map((g: { id: string; nom: string }) => ({ id: g.id, nom: g.nom })));
    }).catch(() => null);
  }, []);

  async function save() {
    if (!nom.trim()) { toast("Posa un nom a l'espai", "error"); return; }
    if (!espai && mode === "grup" && !grupId) { toast("Tria el grup que hi treballarà", "error"); return; }
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        nom: nom.trim(),
        descripcio: descripcio.trim() || null,
        color,
        comissioId: comissioId || null,
        grupId: grupId || null,
        dataInici: dataInici || null,
        dataFi: dataFi || null,
      };
      if (!espai) body.mode = mode;
      const res = await fetch(espai ? `/api/drive/espais/${espai.id}` : "/api/drive/espais", {
        method: espai ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) { toast(d?.error ?? "No s'ha pogut desar", "error"); return; }
      window.dispatchEvent(new CustomEvent(DRIVE_COLLECCIONS_CHANGED_EVENT));
      toast(espai ? "Espai actualitzat" : "Espai creat", "success");
      onSaved?.(d);
      onClose();
      if (!espai) router.push(`/arxius/espai/${d.id}`);
    } catch {
      toast("Error de connexió", "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <DriveSheet
      onClose={onClose}
      locked={saving}
      title={espai ? "Editar espai de treball" : "Nou espai de treball"}
      subtitle="Carpeta i tauler per a una comissió o campanya"
      icon={<Briefcase size={17} />}
      widthClass="sm:max-w-[560px]"
      footer={
        <div className="flex items-center justify-end gap-8">
          <button type="button" onClick={onClose} disabled={saving} className={btn.secondary}>Cancel·lar</button>
          <button type="button" onClick={save} disabled={saving} className={btn.primary}>
            {saving && <Loader2 size={14} className="animate-spin" />} {espai ? "Desar" : "Crear espai"}
          </button>
        </div>
      }
    >
      <div className="px-16 sm:px-20 py-16 space-y-14">
        <div>
          <label className={LABEL} htmlFor="esp-nom">Nom</label>
          <input id="esp-nom" data-autofocus className={inputClass} value={nom} maxLength={120} onChange={(e) => setNom(e.target.value)} placeholder="P. ex. Comissió d'Economia" />
        </div>
        <div>
          <label className={LABEL} htmlFor="esp-desc">Descripció</label>
          <textarea id="esp-desc" className={`${inputClass} min-h-[64px]`} value={descripcio} maxLength={2000} onChange={(e) => setDescripcio(e.target.value)} />
        </div>
        <div>
          <span className={LABEL}>Color</span>
          <div className="flex gap-4 flex-wrap">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Color ${c}`} onClick={() => setColor(c)}
                className={`w-[26px] h-[26px] rounded-full border-2 ${color === c ? "border-text-primary" : "border-transparent"}`} style={{ background: c }} />
            ))}
          </div>
        </div>
        {!espai && (
          <fieldset className="space-y-6">
            <legend className={LABEL}>Carpeta arrel</legend>
            <label className="flex items-start gap-8 text-[13px]">
              <input type="radio" name="esp-mode" className="mt-2" checked={mode === "comu"} onChange={() => setMode("comu")} />
              <span>A l&apos;Espai Comú <span className="block text-[12px] text-text-secondary">Visible per a tot l&apos;equip. Si ja hi ha una carpeta amb aquest nom, s&apos;adopta.</span></span>
            </label>
            <label className="flex items-start gap-8 text-[13px]">
              <input type="radio" name="esp-mode" className="mt-2" checked={mode === "grup"} onChange={() => setMode("grup")} />
              <span>Només per a un grup <span className="block text-[12px] text-text-secondary">Es crea una carpeta i es comparteix amb el grup amb permís d&apos;escriptura.</span></span>
            </label>
          </fieldset>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-8">
          <div>
            <label className={LABEL} htmlFor="esp-com">Comissió</label>
            <select id="esp-com" className={inputClass} value={comissioId} onChange={(e) => setComissioId(e.target.value)}>
              <option value="">Cap</option>
              {comissions.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="esp-grup">Grup{!espai && mode === "grup" ? " *" : ""}</label>
            <select id="esp-grup" className={inputClass} value={grupId} onChange={(e) => setGrupId(e.target.value)}>
              <option value="">Cap</option>
              {grups.map((g) => <option key={g.id} value={g.id}>{g.nom}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="esp-ini">Inici</label>
            <input id="esp-ini" type="date" className={inputClass} value={dataInici} onChange={(e) => setDataInici(e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="esp-fi">Final</label>
            <input id="esp-fi" type="date" className={inputClass} value={dataFi} onChange={(e) => setDataFi(e.target.value)} />
          </div>
        </div>
      </div>
    </DriveSheet>
  );
}
