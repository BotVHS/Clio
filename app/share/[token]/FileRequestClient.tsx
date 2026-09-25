"use client";

// Pàgina pública d'una sol·licitud de fitxers (DriveShare PUBLIC + NOMES_PUJADA):
// zona per deixar-hi fitxers, amb el missatge del propietari, nom i email
// opcionals i progrés per fitxer. Qui té l'enllaç NO pot veure ni descarregar res.
// Les pujades fan servir el mateix client per trossos que el Drive
// (lib/drive-upload-client) contra /api/share/<token>/upload.

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  Inbox, UploadCloud, Lock, Loader2, Check, X, RefreshCw, AlertTriangle, ShieldCheck, File as FileIcon,
} from "lucide-react";
import { UploadQueue, type UploadItem } from "@/lib/drive-upload-client";
import { formatBytes } from "@/lib/drive-file-types";
import { UPLOADER_EMAIL_MAX_LENGTH, UPLOADER_NOM_MAX_LENGTH } from "@/lib/drive-file-request";
import { btn, inputClass } from "@/components/drive/preview/ui";

interface Props {
  token: string;
  missatge: string | null;
  requiresPassword: boolean;
  maxFitxers: number | null;
  maxBytes: string | null;
}

function Header() {
  return (
    <header className="bg-surface/90 backdrop-blur-md border-b border-border sticky top-0 z-20">
      <div className="max-w-3xl mx-auto px-16 sm:px-24 h-[56px] flex items-center gap-10">
        <span className="w-[30px] h-[30px] rounded-small bg-brand text-white flex items-center justify-center text-[15px] font-bold tracking-tight shrink-0" aria-hidden="true">
          C
        </span>
        <span className="text-[17px] font-bold tracking-tight text-text-primary">Clio</span>
        <span className="hidden sm:inline-block w-px h-[18px] bg-border" aria-hidden="true" />
        <span className="hidden sm:inline text-[12px] font-medium text-text-secondary">Sol·licitud de fitxers</span>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="max-w-3xl mx-auto px-16 sm:px-24 py-24 flex items-center justify-center gap-6 text-[12px] text-text-tertiary text-center">
      <ShieldCheck size={13} className="shrink-0" />
      <span>
        Enviament segur amb <span className="font-semibold text-text-secondary">Clio</span>. Només el destinatari podrà veure els fitxers que enviïs.
      </span>
    </footer>
  );
}

// ─── Contrasenya ─────────────────────────────────────────────────────────────

function PasswordStep({ base, onVerified }: { base: string; onVerified: () => void }) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!password) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${base}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        credentials: "same-origin",
      });
      if (res.ok) { onVerified(); return; }
      const d = await res.json().catch(() => null) as { error?: string } | null;
      setError(res.status === 429 ? "Massa intents. Torna-ho a provar d'aquí a una estona." : d?.error || "No s'ha pogut verificar la contrasenya");
    } catch {
      setError("Error de connexió");
    } finally { setBusy(false); }
  }

  return (
    <form
      className="space-y-12"
      onSubmit={(e) => { e.preventDefault(); void submit(); }}
    >
      <div className="flex items-center gap-8 text-[13px] text-text-secondary">
        <Lock size={14} className="text-text-tertiary" /> Aquesta sol·licitud està protegida amb contrasenya.
      </div>
      <input
        type="password"
        autoFocus
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Contrasenya"
        aria-label="Contrasenya"
        className={inputClass}
      />
      {error && (
        <p role="alert" className="flex items-center gap-6 text-[12px] text-red-700">
          <AlertTriangle size={13} /> {error}
        </p>
      )}
      <button type="submit" disabled={busy || !password} className={`${btn.primary} w-full`}>
        {busy && <Loader2 size={14} className="animate-spin" />} Continuar
      </button>
    </form>
  );
}

// ─── Llista de pujades ───────────────────────────────────────────────────────

function ItemRow({ item, onCancel, onRetry }: { item: UploadItem; onCancel: () => void; onRetry: () => void }) {
  const active = item.status === "uploading" || item.status === "pending";
  return (
    <li className="flex items-center gap-10 px-12 py-10">
      <span className={`w-[32px] h-[32px] rounded-small flex items-center justify-center shrink-0 ${
        item.status === "done" ? "bg-green-50 text-green-700" : item.status === "error" ? "bg-red-50 text-red-600" : "bg-background text-text-secondary"
      }`}>
        {item.status === "done" ? <Check size={15} /> : item.status === "error" ? <AlertTriangle size={15} /> : <FileIcon size={15} />}
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium text-text-primary truncate" title={item.name}>{item.name}</p>
        {active ? (
          <div className="mt-4 flex items-center gap-8">
            <div
              className="flex-1 h-[6px] rounded-full bg-background overflow-hidden"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={item.progress}
              aria-label={`Progrés de ${item.name}`}
            >
              <div className="h-full bg-brand transition-[width] duration-200" style={{ width: `${item.progress}%` }} />
            </div>
            <span className="text-[11px] text-text-tertiary tabular-nums w-[34px] text-right">{item.progress}%</span>
          </div>
        ) : (
          <p className={`text-[11px] mt-2 truncate ${item.status === "error" ? "text-red-600" : "text-text-tertiary"}`}>
            {item.status === "done" ? `Enviat · ${formatBytes(item.size)}`
              : item.status === "cancelled" ? "Cancel·lat"
              : item.error ?? "Error"}
          </p>
        )}
      </div>
      {active && (
        <button type="button" onClick={onCancel} className={btn.icon} aria-label={`Cancel·lar ${item.name}`} title="Cancel·lar">
          <X size={14} />
        </button>
      )}
      {(item.status === "error" || item.status === "cancelled") && (
        <button type="button" onClick={onRetry} className={btn.icon} aria-label={`Reintentar ${item.name}`} title="Reintentar">
          <RefreshCw size={14} />
        </button>
      )}
    </li>
  );
}

// ─── Component principal ─────────────────────────────────────────────────────

export function FileRequestClient({ token, missatge, requiresPassword, maxFitxers, maxBytes }: Props) {
  const base = `/api/share/${encodeURIComponent(token)}/upload`;
  const [verified, setVerified] = useState(!requiresPassword);
  const [checking, setChecking] = useState(requiresPassword);
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const extraRef = useRef({ nom: "", email: "" });
  extraRef.current = { nom, email };
  const inputRef = useRef<HTMLInputElement>(null);

  // Galeta de contrasenya encara vigent (p.ex. després de recarregar)?
  useEffect(() => {
    if (!requiresPassword) return;
    let alive = true;
    fetch(`${base}/verify`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d?.verified) setVerified(true); })
      .catch(() => null)
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [base, requiresPassword]);

  const queue = useMemo(
    () =>
      new UploadQueue({
        baseUrl: base,
        onChange: setItems,
        getInitExtra: () => ({
          uploaderNom: extraRef.current.nom.trim() || null,
          uploaderEmail: extraRef.current.email.trim() || null,
        }),
      }),
    [base]
  );
  useEffect(() => () => queue.dispose(), [queue]);

  // Si la galeta de contrasenya caduca a mig enviament, es torna a demanar
  useEffect(() => {
    if (requiresPassword && items.some((i) => i.status === "error" && i.errorCode === "PASSWORD_REQUIRED")) {
      setVerified(false);
    }
  }, [items, requiresPassword]);

  const addFiles = useCallback((files: FileList | File[] | null) => {
    if (!files || !files.length) return;
    // Sense estructura de carpetes: tots els fitxers van al mateix destí
    queue.add(Array.from(files), { parentId: null, esCompartit: false, relativePaths: Array.from(files).map(() => null) });
  }, [queue]);

  function onDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOver(false);
    addFiles(e.dataTransfer?.files ?? null);
  }

  const busy = items.some((i) => i.status === "uploading" || i.status === "pending");
  const done = items.filter((i) => i.status === "done").length;
  const failed = items.filter((i) => i.status === "error").length;
  const emailInvalid = !!email.trim() && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email.trim());

  const limits: string[] = [];
  if (maxFitxers) limits.push(`fins a ${maxFitxers} fitxer${maxFitxers === 1 ? "" : "s"}`);
  if (maxBytes) limits.push(`${formatBytes(maxBytes)} en total`);
  limits.push("màxim 3 GB per fitxer");

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 w-full max-w-3xl mx-auto px-16 sm:px-24 py-24 sm:py-40">
        <div className="bg-surface border border-border rounded-card shadow-card-md overflow-hidden">
          <div className="px-20 sm:px-28 pt-24 pb-16 border-b border-border">
            <div className="flex items-center gap-12">
              <span className="w-[44px] h-[44px] rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0">
                <Inbox size={20} />
              </span>
              <div className="min-w-0">
                <h1 className="text-[18px] font-bold tracking-tight text-text-primary">Envia fitxers</h1>
                <p className="text-[12px] text-text-secondary">T&apos;han demanat que hi pugis fitxers. No podràs veure el contingut de la carpeta.</p>
              </div>
            </div>
            {missatge && (
              <blockquote className="mt-16 px-14 py-12 rounded-small bg-background border-l-[3px] border-brand text-[13px] text-text-primary whitespace-pre-wrap break-words">
                {missatge}
              </blockquote>
            )}
          </div>

          <div className="px-20 sm:px-28 py-20 space-y-16">
            {checking ? (
              <div className="flex items-center gap-8 text-[13px] text-text-secondary" aria-busy="true">
                <Loader2 size={14} className="animate-spin" /> Carregant…
              </div>
            ) : !verified ? (
              <PasswordStep base={base} onVerified={() => { setVerified(true); queue.retryFailed(); }} />
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
                  <label className="block space-y-4">
                    <span className="text-[12px] font-medium text-text-secondary">El teu nom (opcional)</span>
                    <input
                      value={nom}
                      onChange={(e) => setNom(e.target.value)}
                      maxLength={UPLOADER_NOM_MAX_LENGTH}
                      autoComplete="name"
                      placeholder="Nom i cognoms"
                      className={inputClass}
                    />
                  </label>
                  <label className="block space-y-4">
                    <span className="text-[12px] font-medium text-text-secondary">Email (opcional)</span>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      maxLength={UPLOADER_EMAIL_MAX_LENGTH}
                      autoComplete="email"
                      placeholder="nom@exemple.cat"
                      aria-invalid={emailInvalid}
                      className={`${inputClass} ${emailInvalid ? "!border-red-300" : ""}`}
                    />
                  </label>
                </div>

                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Selecciona o arrossega fitxers per enviar-los"
                  onClick={() => !emailInvalid && inputRef.current?.click()}
                  onKeyDown={(e) => {
                    if ((e.key === "Enter" || e.key === " ") && !emailInvalid) { e.preventDefault(); inputRef.current?.click(); }
                  }}
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => { if (emailInvalid) { e.preventDefault(); setDragOver(false); return; } onDrop(e); }}
                  className={`flex flex-col items-center justify-center gap-10 text-center rounded-card border-2 border-dashed px-16 py-40 cursor-pointer transition-colors outline-none focus-visible:border-brand ${
                    dragOver ? "border-brand bg-brand-light/60" : "border-border hover:border-brand/60 hover:bg-background"
                  } ${emailInvalid ? "opacity-60 cursor-not-allowed" : ""}`}
                >
                  <span className="w-[52px] h-[52px] rounded-full bg-brand-light text-brand flex items-center justify-center">
                    <UploadCloud size={24} />
                  </span>
                  <p className="text-[14px] font-semibold text-text-primary">
                    {dragOver ? "Deixa anar els fitxers aquí" : "Arrossega fitxers aquí o fes clic per triar-los"}
                  </p>
                  <p className="text-[12px] text-text-tertiary">{limits.join(" · ")}</p>
                  {emailInvalid && <p className="text-[12px] text-red-600">Revisa l&apos;email abans d&apos;enviar.</p>}
                  <input
                    ref={inputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }}
                  />
                </div>

                {items.length > 0 && (
                  <div className="space-y-8">
                    <div className="flex items-center justify-between gap-8">
                      <p className="text-[12px] text-text-secondary" aria-live="polite">
                        {busy ? "Enviant…" : `${done} enviat${done === 1 ? "" : "s"}${failed ? ` · ${failed} amb error` : ""}`}
                      </p>
                      {!busy && (
                        <button type="button" onClick={() => queue.clearFinished()} className={btn.ghost}>Netejar llista</button>
                      )}
                    </div>
                    <ul className="divide-y divide-border border border-border rounded-small">
                      {items.map((it) => (
                        <ItemRow key={it.id} item={it} onCancel={() => queue.cancel(it.id)} onRetry={() => queue.retry(it.id)} />
                      ))}
                    </ul>
                    {!busy && done > 0 && (
                      <p className="flex items-center gap-6 text-[13px] text-green-700">
                        <Check size={14} /> Fitxers enviats correctament. Ja pots tancar aquesta pàgina.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
