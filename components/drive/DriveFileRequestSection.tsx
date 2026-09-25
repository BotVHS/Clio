"use client";

// Secció "Sol·licitud de fitxers" del modal de compartir (només carpetes):
// crea, edita, copia i revoca un enllaç públic que NOMÉS permet pujar fitxers
// a la carpeta (DriveShare PUBLIC + NOMES_PUJADA). Qui té l'enllaç no pot veure
// ni descarregar res.

import { useEffect, useRef, useState } from "react";
import { Inbox, Copy, Check, Trash2, Pencil, Lock, Clock, Loader2 } from "lucide-react";
import { formatBytes } from "@/lib/drive-file-types";
import { MISSATGE_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/drive-file-request";
import { btn, inputClass } from "./preview/ui";

export interface FileRequestEntry {
  id: string;
  token?: string | null;
  expiresAt?: string | null;
  maxBytes?: string | null;
  maxFitxers?: number | null;
  hasPassword?: boolean;
  usos?: number;
  bytesRebuts?: string;
  missatge?: string | null;
}

const EXPIRY = [
  { id: "never", label: "Sense caducitat" },
  { id: "7", label: "7 dies" },
  { id: "30", label: "30 dies" },
  { id: "90", label: "90 dies" },
] as const;
type ExpiryId = (typeof EXPIRY)[number]["id"] | "keep";

const MB = 1024 * 1024;

async function readError(res: Response, fallback: string): Promise<string> {
  const d = await res.json().catch(() => null);
  return (d && typeof d.error === "string" && d.error) || fallback;
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fallback */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch { return false; }
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

interface Props {
  nodeId: string;
  initial: FileRequestEntry | null;
  onError: (msg: string | null) => void;
}

export function DriveFileRequestSection({ nodeId, initial, onError }: Props) {
  const [share, setShare] = useState<FileRequestEntry | null>(initial);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Formulari
  const [missatge, setMissatge] = useState("");
  const [password, setPassword] = useState("");
  const [removePassword, setRemovePassword] = useState(false);
  const [maxMb, setMaxMb] = useState("");
  const [maxFitxers, setMaxFitxers] = useState("");
  const [expiry, setExpiry] = useState<ExpiryId>("never");

  useEffect(() => setShare(initial), [initial]);
  useEffect(() => () => { if (copiedTimer.current) clearTimeout(copiedTimer.current); }, []);

  function openForm() {
    setMissatge(share?.missatge ?? "");
    setPassword("");
    setRemovePassword(false);
    setMaxMb(share?.maxBytes ? String(Math.max(1, Math.round(Number(share.maxBytes) / MB))) : "");
    setMaxFitxers(share?.maxFitxers ? String(share.maxFitxers) : "");
    setExpiry(share ? "keep" : "never");
    setEditing(true);
    onError(null);
  }

  async function save() {
    if (password && password.length < PASSWORD_MIN_LENGTH) {
      onError(`La contrasenya ha de tenir almenys ${PASSWORD_MIN_LENGTH} caràcters`);
      return;
    }
    const mb = maxMb.trim() ? Number(maxMb) : null;
    if (mb !== null && (!Number.isFinite(mb) || mb <= 0)) { onError("Límit de mida no vàlid"); return; }
    const nf = maxFitxers.trim() ? Number(maxFitxers) : null;
    if (nf !== null && (!Number.isInteger(nf) || nf <= 0)) { onError("Límit de fitxers no vàlid"); return; }

    let expiresAt: string | null;
    if (expiry === "keep") {
      expiresAt = share?.expiresAt ?? null;
      if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) expiresAt = null;
    } else if (expiry === "never") {
      expiresAt = null;
    } else {
      const d = new Date();
      d.setDate(d.getDate() + parseInt(expiry, 10));
      expiresAt = d.toISOString();
    }

    const body: Record<string, unknown> = {
      tipus: "PUBLIC",
      permis: "NOMES_PUJADA",
      missatge: missatge.trim() || null,
      maxBytes: mb !== null ? Math.round(mb * MB) : null,
      maxFitxers: nf,
      expiresAt,
    };
    // Contrasenya: buida = no canviar; "treure" = null
    if (password) body.password = password;
    else if (removePassword) body.password = null;

    setSaving(true);
    onError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) { onError(await readError(res, "No s'ha pogut desar la sol·licitud")); return; }
      setShare(await res.json());
      setEditing(false);
      setPassword("");
    } catch {
      onError("Error de connexió");
    } finally { setSaving(false); }
  }

  async function revoke() {
    if (!share) return;
    if (!window.confirm("Revocar la sol·licitud? L'enllaç deixarà de funcionar. Els fitxers ja rebuts es conserven.")) return;
    setSaving(true);
    onError(null);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/share?shareId=${encodeURIComponent(share.id)}`, { method: "DELETE" });
      if (!res.ok) { onError(await readError(res, "No s'ha pogut revocar la sol·licitud")); return; }
      setShare(null);
      setEditing(false);
    } catch {
      onError("Error de connexió");
    } finally { setSaving(false); }
  }

  const url = share?.token && typeof window !== "undefined" ? `${window.location.origin}/share/${share.token}` : null;
  const expired = !!share?.expiresAt && new Date(share.expiresAt).getTime() <= Date.now();

  async function copy() {
    if (!url) return;
    if (!(await copyText(url))) { onError("No s'ha pogut copiar l'enllaç"); return; }
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section aria-labelledby="share-request-title" className="space-y-10">
      <h3 id="share-request-title" className="text-section-label uppercase text-text-tertiary flex items-center gap-6">
        <Inbox size={12} /> Sol·licitud de fitxers
      </h3>
      <div className={`rounded-small border transition-colors ${share ? "border-brand/30 bg-brand-light/40" : "border-border"}`}>
        <div className="flex items-start gap-12 p-12">
          <span className={`w-[36px] h-[36px] rounded-full flex items-center justify-center shrink-0 ${share ? "bg-brand text-white" : "bg-background text-text-tertiary border border-border"}`}>
            <Inbox size={16} />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-medium text-text-primary">
              {share ? (expired ? "Sol·licitud caducada" : "Sol·licitud activa") : "Rep fitxers de qualsevol persona"}
            </p>
            <p className="text-[12px] text-text-secondary mt-2 leading-snug">
              {share
                ? "Qui tingui l'enllaç només pot pujar fitxers a aquesta carpeta. No pot veure'n el contingut."
                : "Crea un enllaç perquè altres et puguin enviar fitxers sense compte ni accés a la carpeta."}
            </p>
          </div>
          {!share && !editing && (
            <button type="button" onClick={openForm} disabled={saving} className={`${btn.secondary} shrink-0`}>
              Crear
            </button>
          )}
        </div>

        {share && !editing && (
          <div className="px-12 pb-12 space-y-10">
            {url && (
              <div className="flex items-stretch gap-6">
                <input
                  readOnly
                  value={url}
                  aria-label="URL de la sol·licitud de fitxers"
                  onFocus={(e) => e.currentTarget.select()}
                  className={`${inputClass} font-mono text-[12px] text-text-secondary bg-surface`}
                />
                <button
                  type="button"
                  onClick={copy}
                  className={`${copied ? `${btn.secondary} !text-green-700 !border-green-200 !bg-green-50` : btn.primary} shrink-0 min-w-[96px]`}
                  aria-live="polite"
                >
                  {copied ? <><Check size={14} /> Copiat</> : <><Copy size={14} /> Copiar</>}
                </button>
              </div>
            )}
            <ul className="flex flex-wrap gap-6 text-[11px]">
              <li className="inline-flex items-center gap-4 px-8 py-2 rounded-pill bg-surface border border-border text-text-secondary">
                {share.usos ?? 0} fitxer{share.usos === 1 ? "" : "s"} rebut{share.usos === 1 ? "" : "s"}
                {share.bytesRebuts && share.bytesRebuts !== "0" ? ` · ${formatBytes(share.bytesRebuts)}` : ""}
              </li>
              {share.maxFitxers ? (
                <li className="px-8 py-2 rounded-pill bg-surface border border-border text-text-secondary">Màx. {share.maxFitxers} fitxers</li>
              ) : null}
              {share.maxBytes ? (
                <li className="px-8 py-2 rounded-pill bg-surface border border-border text-text-secondary">Màx. {formatBytes(share.maxBytes)}</li>
              ) : null}
              {share.hasPassword && (
                <li className="inline-flex items-center gap-4 px-8 py-2 rounded-pill bg-surface border border-border text-text-secondary">
                  <Lock size={10} /> Amb contrasenya
                </li>
              )}
              <li className={`inline-flex items-center gap-4 px-8 py-2 rounded-pill border ${expired ? "bg-red-50 border-red-200 text-red-700" : share.expiresAt ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-surface border-border text-text-secondary"}`}>
                <Clock size={10} /> {expired ? "Caducada" : share.expiresAt ? `Caduca ${formatDate(share.expiresAt)}` : "Sense caducitat"}
              </li>
            </ul>
            <div className="flex items-center gap-6">
              <button type="button" onClick={openForm} disabled={saving} className={btn.secondary}>
                <Pencil size={13} /> Editar
              </button>
              <button type="button" onClick={revoke} disabled={saving} className={`${btn.ghost} hover:!text-red-600 hover:!bg-red-50`}>
                <Trash2 size={13} /> Revocar
              </button>
            </div>
          </div>
        )}

        {editing && (
          <form
            className="px-12 pb-12 space-y-10"
            onSubmit={(e) => { e.preventDefault(); void save(); }}
          >
            <label className="block space-y-4">
              <span className="text-[12px] font-medium text-text-secondary">Missatge per a qui puja (opcional)</span>
              <textarea
                value={missatge}
                onChange={(e) => setMissatge(e.target.value)}
                maxLength={MISSATGE_MAX_LENGTH}
                rows={3}
                placeholder="P. ex.: Envia'ns les fotos de l'acte d'ahir."
                className={`${inputClass} resize-y`}
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
              <label className="block space-y-4">
                <span className="text-[12px] font-medium text-text-secondary">Mida total màxima (MB)</span>
                <input type="number" min={1} inputMode="numeric" value={maxMb} onChange={(e) => setMaxMb(e.target.value)} placeholder="Sense límit" className={inputClass} />
              </label>
              <label className="block space-y-4">
                <span className="text-[12px] font-medium text-text-secondary">Nombre màxim de fitxers</span>
                <input type="number" min={1} step={1} inputMode="numeric" value={maxFitxers} onChange={(e) => setMaxFitxers(e.target.value)} placeholder="Sense límit" className={inputClass} />
              </label>
              <label className="block space-y-4">
                <span className="text-[12px] font-medium text-text-secondary">
                  {share?.hasPassword ? "Nova contrasenya (buida = no canviar)" : "Contrasenya (opcional)"}
                </span>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); if (e.target.value) setRemovePassword(false); }}
                  minLength={PASSWORD_MIN_LENGTH}
                  placeholder={`Mínim ${PASSWORD_MIN_LENGTH} caràcters`}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-4">
                <span className="text-[12px] font-medium text-text-secondary">Caducitat</span>
                <select value={expiry} onChange={(e) => setExpiry(e.target.value as ExpiryId)} className={inputClass}>
                  {share && <option value="keep">{share.expiresAt ? `Mantenir (${formatDate(share.expiresAt)})` : "Mantenir (sense caducitat)"}</option>}
                  {EXPIRY.map((o) => <option key={o.id} value={o.id}>{o.id === "never" ? o.label : `Caduca en ${o.label}`}</option>)}
                </select>
              </label>
            </div>
            {share?.hasPassword && !password && (
              <label className="flex items-center gap-8 text-[12px] text-text-secondary">
                <input type="checkbox" checked={removePassword} onChange={(e) => setRemovePassword(e.target.checked)} />
                Treure la contrasenya
              </label>
            )}
            <p className="text-[11px] text-text-tertiary leading-snug">
              Els fitxers es desen en aquesta carpeta (o a &quot;Pujades de &lt;nom&gt;&quot; si qui puja indica el nom) i ocupen la quota del propietari.
            </p>
            <div className="flex items-center justify-end gap-6">
              <button type="button" onClick={() => setEditing(false)} disabled={saving} className={btn.ghost}>Cancel·lar</button>
              <button type="submit" disabled={saving} className={btn.primary}>
                {saving && <Loader2 size={13} className="animate-spin" />}
                {share ? "Desar" : "Crear enllaç"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
