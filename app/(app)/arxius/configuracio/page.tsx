"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Share2,
  Eye,
  Upload,
  Clock,
  LayoutGrid,
  SortAsc,
  Check,
  Info,
} from "lucide-react";

// ─── localStorage keys ───────────────────────────────────────────
const KEYS = {
  shareExpiry:   "drive.share.expiryDays",  // "never" | "7" | "30" | "90"
  shareRecursive:"drive.share.recursive",   // "true" | "false"
  shareAutoNew:  "drive.share.autoNew",     // "true" | "false"
  viewMode:      "drive.view.mode",         // "grid" | "list"
  viewSort:      "drive.view.sort",         // "nom" | "creat" | "mida"
  uploadAutoAI:  "drive.upload.autoAI",     // "true" | "false"
} as const;

function readKey(key: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}

/** Llegeix una clau i valida que sigui un dels valors permesos (evita estats invàlids) */
function readEnum<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const v = readKey(key, fallback);
  return (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

function writeKey(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

// ─── Sub-components ──────────────────────────────────────────────

function SectionTitle({ icon: Icon, label }: { icon: React.ElementType; label: string }) {
  return (
    <div className="flex items-center gap-8 mb-16">
      <div className="w-[30px] h-[30px] rounded-card bg-brand/10 flex items-center justify-center shrink-0">
        <Icon size={14} className="text-brand" />
      </div>
      <h2 className="text-[14px] font-semibold text-text-primary">{label}</h2>
    </div>
  );
}

function Toggle({
  value,
  onChange,
  label,
  description,
  disabled,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <div className={`flex items-start gap-12 py-10 ${disabled ? "opacity-40 pointer-events-none" : ""}`}>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-text-primary">{label}</p>
        {description && <p className="text-[11px] text-text-tertiary mt-2 leading-snug">{description}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        aria-label={label}
        onClick={() => onChange(!value)}
        className={`relative w-[40px] h-[22px] rounded-full transition-colors shrink-0 mt-1 ${
          value ? "bg-brand" : "bg-border"
        }`}
      >
        <span
          className={`absolute top-[3px] left-[3px] w-[16px] h-[16px] rounded-full bg-white shadow transition-transform ${
            value ? "translate-x-[18px]" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function OptionGroup<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { id: T; label: string; description?: string }[];
}) {
  return (
    <div className="flex flex-wrap gap-6 mt-2">
      {options.map((opt) => (
        <button
          key={opt.id}
          onClick={() => onChange(opt.id)}
          className={`flex items-center gap-6 px-12 py-7 rounded-small border text-[12px] font-medium transition-all ${
            value === opt.id
              ? "border-brand bg-brand/5 text-brand"
              : "border-border bg-background text-text-secondary hover:border-brand/40 hover:text-text-primary"
          }`}
          title={opt.description}
        >
          {value === opt.id && <Check size={11} className="shrink-0" />}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────

export default function DriveConfigPage() {
  const router = useRouter();

  // State — loaded from localStorage after mount
  const [mounted, setMounted]             = useState(false);
  const [shareExpiry, setShareExpiry]     = useState("never");
  const [shareRecursive, setShareRecursive] = useState(true);
  const [shareAutoNew, setShareAutoNew]   = useState(false);
  const [viewMode, setViewMode]           = useState<"grid" | "list">("grid");
  const [viewSort, setViewSort]           = useState<"nom" | "creat" | "mida">("creat");
  const [uploadAutoAI, setUploadAutoAI]   = useState(false);
  const [saved, setSaved]                 = useState(false);
  const [saveError, setSaveError]         = useState(false);

  // Load from localStorage on mount
  useEffect(() => {
    setShareExpiry(readEnum(KEYS.shareExpiry, ["never", "7", "30", "90"] as const, "never"));
    setShareRecursive(readKey(KEYS.shareRecursive, "true") === "true");
    setShareAutoNew(readKey(KEYS.shareAutoNew, "false") === "true");
    setViewMode(readEnum(KEYS.viewMode, ["grid", "list"] as const, "grid"));
    // Per defecte "nom": és l'ordenació per defecte real del llistat d'arxius
    setViewSort(readEnum(KEYS.viewSort, ["nom", "creat", "mida"] as const, "nom"));
    setUploadAutoAI(readKey(KEYS.uploadAutoAI, "false") === "true");
    setMounted(true);
  }, []);

  const savedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (savedTimerRef.current) clearTimeout(savedTimerRef.current); }, []);

  function handleSave() {
    const ok = [
      writeKey(KEYS.shareExpiry,    shareExpiry),
      writeKey(KEYS.shareRecursive, String(shareRecursive)),
      writeKey(KEYS.shareAutoNew,   String(shareAutoNew)),
      writeKey(KEYS.viewMode,       viewMode),
      writeKey(KEYS.viewSort,       viewSort),
      writeKey(KEYS.uploadAutoAI,   String(uploadAutoAI)),
    ].every(Boolean);
    // La direcció d'ordenació desada des de la barra d'eines deixa de valer: s'aplica la per defecte
    try { localStorage.removeItem("drive.view.sortDir"); } catch { /* ignore */ }
    setSaveError(!ok);
    setSaved(ok);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    if (ok) savedTimerRef.current = setTimeout(() => setSaved(false), 2500);
  }

  function goBack() {
    // Si s'ha obert directament (sense historial), torna a /arxius
    if (window.history.length > 1) router.back();
    else router.push("/arxius");
  }

  if (!mounted) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="w-[22px] h-[22px] border-2 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="max-w-[580px] mx-auto px-24 py-32">

        {/* Back + header */}
        <button
          onClick={goBack}
          className="flex items-center gap-8 text-[12px] text-text-tertiary hover:text-text-primary transition-colors mb-24"
        >
          <ArrowLeft size={14} />
          Tornar
        </button>

        <h1 className="text-[22px] font-bold text-text-primary mb-4">Configuració</h1>
        <p className="text-[13px] text-text-tertiary mb-32">
          Preferències personals emmagatzemades en aquest navegador.
        </p>

        {/* ─── Sharing settings ─── */}
        <div className="bg-surface border border-border rounded-card p-20 mb-16">
          <SectionTitle icon={Share2} label="Compartició" />

          {/* Default expiry */}
          <div className="mb-16">
            <div className="flex items-center gap-8 mb-4">
              <Clock size={13} className="text-text-tertiary" />
              <p className="text-[13px] font-medium text-text-primary">Caducitat per defecte dels enllaços</p>
            </div>
            <p className="text-[11px] text-text-tertiary mb-8 pl-21">
              S&apos;aplicarà automàticament en crear nous enllaços públics.
            </p>
            <div className="pl-21">
              <OptionGroup
                value={shareExpiry}
                onChange={setShareExpiry}
                options={[
                  { id: "never", label: "Mai", description: "L'enllaç no caduca" },
                  { id: "7",     label: "7 dies" },
                  { id: "30",    label: "30 dies" },
                  { id: "90",    label: "90 dies" },
                ]}
              />
            </div>
          </div>

          <div className="h-px bg-border mb-4" />

          {/* Recursive sharing */}
          <Toggle
            value={shareRecursive}
            onChange={setShareRecursive}
            label="Compartir carpetes recursivament"
            description="Quan comparteixis una carpeta, el contingut intern (fitxers i subcarpetes) serà accessible via l'enllaç públic."
          />

          <div className="h-px bg-border" />

          {/* Auto-share new subfolders */}
          <Toggle
            value={shareAutoNew}
            onChange={setShareAutoNew}
            label="Compartir automàticament carpetes noves"
            description="Les subcarpetes creades dins d'una carpeta ja compartida s'afegiran automàticament a la compartició."
            disabled={!shareRecursive}
          />

          {!shareRecursive && (
            <div className="mt-8 flex items-start gap-8 px-12 py-10 bg-amber-50 border border-amber-100 rounded-small">
              <Info size={12} className="text-amber-500 shrink-0 mt-1" />
              <p className="text-[11px] text-amber-700 leading-snug">
                Activa la compartició recursiva per habilitar aquesta opció.
              </p>
            </div>
          )}
        </div>

        {/* ─── View settings ─── */}
        <div className="bg-surface border border-border rounded-card p-20 mb-16">
          <SectionTitle icon={Eye} label="Vista i ordenació" />

          {/* View mode */}
          <div className="mb-16">
            <div className="flex items-center gap-8 mb-4">
              <LayoutGrid size={13} className="text-text-tertiary" />
              <p className="text-[13px] font-medium text-text-primary">Vista per defecte</p>
            </div>
            <div className="pl-21">
              <OptionGroup
                value={viewMode}
                onChange={setViewMode}
                options={[
                  { id: "grid", label: "Quadrícula" },
                  { id: "list", label: "Llista" },
                ]}
              />
            </div>
          </div>

          <div className="h-px bg-border mb-4" />

          {/* Sort */}
          <div>
            <div className="flex items-center gap-8 mb-4 mt-12">
              <SortAsc size={13} className="text-text-tertiary" />
              <p className="text-[13px] font-medium text-text-primary">Ordenació per defecte</p>
            </div>
            <div className="pl-21">
              <OptionGroup
                value={viewSort}
                onChange={setViewSort}
                options={[
                  { id: "nom",   label: "Nom" },
                  { id: "creat", label: "Data de creació" },
                  { id: "mida",  label: "Mida" },
                ]}
              />
            </div>
          </div>
        </div>

        {/* ─── Upload settings ─── */}
        <div className="bg-surface border border-border rounded-card p-20 mb-32">
          <SectionTitle icon={Upload} label="Pujada d'arxius" />

          <Toggle
            value={uploadAutoAI}
            onChange={setUploadAutoAI}
            label="Processament IA automàtic"
            description="Analitza i etiqueta automàticament els fitxers pujats amb intel·ligència artificial. (Funció experimental)"
          />

          <div className="mt-8 flex items-start gap-8 px-12 py-10 bg-blue-50 border border-blue-100 rounded-small">
            <Info size={12} className="text-blue-500 shrink-0 mt-1" />
            <p className="text-[11px] text-blue-700 leading-snug">
              El processament IA pot trigar uns segons per fitxer i consumeix crèdits del compte.
            </p>
          </div>
        </div>

        {/* Save button */}
        <div className="flex items-center gap-12">
          <button
            onClick={handleSave}
            className={`flex items-center gap-8 px-20 py-10 rounded-small text-[13px] font-semibold transition-all ${
              saved
                ? "bg-green-500 text-white"
                : "bg-brand text-white hover:bg-brand/90"
            }`}
          >
            {saved ? (
              <>
                <Check size={14} />
                Guardat!
              </>
            ) : (
              "Guardar canvis"
            )}
          </button>
          <button
            onClick={goBack}
            className="px-16 py-10 rounded-small text-[13px] text-text-secondary border border-border hover:bg-background transition-colors"
          >
            Cancel·lar
          </button>
          {saveError && (
            <p role="alert" className="text-[12px] text-red-500">No s&apos;han pogut desar les preferències en aquest navegador</p>
          )}
        </div>

      </div>
    </div>
  );
}
