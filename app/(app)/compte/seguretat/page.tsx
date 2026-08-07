"use client";

import { useEffect, useState, useCallback } from "react";
import { useSession } from "next-auth/react";
import { ShieldCheck, KeyRound, Smartphone, Trash2, RefreshCw, Copy, Check, Laptop } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";

interface TwoFactorStatus {
  enabled: boolean;
  required: boolean;
  totp: { enabledAt: string; lastUsedAt: string | null } | null;
  passkeys: { id: string; deviceName: string | null; createdAt: string; lastUsedAt: string | null }[];
  unusedBackupCodes: number;
  trustedDevices: { id: string; userAgent: string | null; createdAt: string; lastUsedAt: string | null; expiresAt: string }[];
}

function deviceLabel(ua: string | null): string {
  if (!ua) return "Dispositiu desconegut";
  let browser = "Navegador";
  if (/Edg\//.test(ua)) browser = "Edge";
  else if (/Chrome\//.test(ua)) browser = "Chrome";
  else if (/Firefox\//.test(ua)) browser = "Firefox";
  else if (/Safari\//.test(ua)) browser = "Safari";
  let os = "";
  if (/Windows/.test(ua)) os = "Windows";
  else if (/Mac OS X/.test(ua)) os = "macOS";
  else if (/Android/.test(ua)) os = "Android";
  else if (/iPhone|iPad/.test(ua)) os = "iOS";
  else if (/Linux/.test(ua)) os = "Linux";
  return [browser, os].filter(Boolean).join(" · ");
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

// ─── Codis de recuperació — mostrats un sol cop ───────────────────────────────
function BackupCodesBlock({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-16 p-16 bg-background border border-border rounded-card">
      <p className="text-[13px] font-medium text-text-primary mb-4">Codis de recuperació</p>
      <p className="text-[12px] text-text-secondary mb-12">
        Guarda&apos;ls en un lloc segur. Cada codi només es pot usar un cop si perds l&apos;accés al teu
        segon factor. No es tornaran a mostrar.
      </p>
      <div className="grid grid-cols-2 gap-6 font-mono text-[13px] text-text-primary mb-12">
        {codes.map((c) => (
          <span key={c} className="px-8 py-4 bg-surface border border-border rounded-small text-center">{c}</span>
        ))}
      </div>
      <div className="flex gap-8">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => {
            navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true));
          }}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? "Copiat" : "Copiar"}
        </Button>
        <Button type="button" size="sm" onClick={onDone}>Ja els tinc guardats</Button>
      </div>
    </div>
  );
}

export default function SeguretatPage() {
  const { update } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);

  // TOTP setup
  const [totpSetup, setTotpSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [totpCode, setTotpCode] = useState("");
  const [confirming, setConfirming] = useState(false);

  // Passkey registration
  const [deviceName, setDeviceName] = useState("");
  const [registeringPasskey, setRegisteringPasskey] = useState(false);
  const [addingPasskey, setAddingPasskey] = useState(false);

  // Backup codes just generated (setup or regeneration)
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);

  // Disable / regenerate password prompts
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [disabling, setDisabling] = useState(false);
  const [regenPassword, setRegenPassword] = useState("");
  const [showRegen, setShowRegen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);

  const loadStatus = useCallback(async () => {
    const res = await fetch("/api/me/2fa/status");
    if (res.ok) setStatus(await res.json());
  }, []);

  useEffect(() => { loadStatus(); }, [loadStatus]);

  async function startTotpSetup() {
    const res = await fetch("/api/me/2fa/totp/setup", { method: "POST" });
    const data = await res.json();
    if (!res.ok) return toastError(data.error || "Error activant TOTP");
    setTotpSetup({ qrDataUrl: data.qrDataUrl, secret: data.secret });
  }

  async function confirmTotp(e: React.FormEvent) {
    e.preventDefault();
    setConfirming(true);
    try {
      const res = await fetch("/api/me/2fa/totp/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: totpCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Codi incorrecte");
      toastSuccess("Verificació en dos passos activada");
      setTotpSetup(null);
      setTotpCode("");
      setNewBackupCodes(data.backupCodes);
      await update({ twoFactorEnabled: true });
      await loadStatus();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error confirmant el codi");
    } finally {
      setConfirming(false);
    }
  }

  async function addPasskey(e: React.FormEvent) {
    e.preventDefault();
    setAddingPasskey(true);
    try {
      const { startRegistration } = await import("@simplewebauthn/browser");
      const optsRes = await fetch("/api/me/2fa/webauthn/register-options", { method: "POST" });
      const options = await optsRes.json();
      if (!optsRes.ok) throw new Error(options.error || "Error preparant el registre");

      const response = await startRegistration(options);

      const res = await fetch("/api/me/2fa/webauthn/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName: deviceName.trim() || "Dispositiu", response }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error registrant la clau d'accés");

      toastSuccess("Clau d'accés afegida");
      setDeviceName("");
      setRegisteringPasskey(false);
      await update({ twoFactorEnabled: true });
      await loadStatus();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut registrar la clau d'accés");
    } finally {
      setAddingPasskey(false);
    }
  }

  async function removePasskey(id: string) {
    const res = await fetch(`/api/me/2fa/webauthn/${id}`, { method: "DELETE" });
    if (!res.ok) return toastError("Error eliminant la clau d'accés");
    toastSuccess("Clau d'accés eliminada");
    await update({ twoFactorEnabled: (status?.passkeys.length ?? 1) > 1 || !!status?.totp });
    await loadStatus();
  }

  async function handleDisable(e: React.FormEvent) {
    e.preventDefault();
    setDisabling(true);
    try {
      const res = await fetch("/api/me/2fa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: disablePassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error desactivant el 2FA");
      toastSuccess("Verificació en dos passos desactivada");
      setShowDisable(false);
      setDisablePassword("");
      await update({ twoFactorEnabled: false });
      await loadStatus();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error desactivant el 2FA");
    } finally {
      setDisabling(false);
    }
  }

  async function removeTrustedDevice(id: string) {
    const res = await fetch(`/api/me/2fa/trusted-devices/${id}`, { method: "DELETE" });
    if (!res.ok) return toastError("Error oblidant el dispositiu");
    toastSuccess("Dispositiu oblidat");
    await loadStatus();
  }

  async function handleRegenerate(e: React.FormEvent) {
    e.preventDefault();
    setRegenerating(true);
    try {
      const res = await fetch("/api/me/2fa/backup-codes/regenerate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: regenPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error generant codis nous");
      setNewBackupCodes(data.backupCodes);
      setShowRegen(false);
      setRegenPassword("");
      await loadStatus();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error generant codis nous");
    } finally {
      setRegenerating(false);
    }
  }

  if (!status) return null;

  return (
    <div className="max-w-2xl space-y-24">
      <div>
        <h1 className="text-page-title flex items-center gap-10">
          <ShieldCheck size={20} className="text-brand" />
          Seguretat
        </h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Verificació en dos passos i claus d&apos;accés per protegir el teu compte.
        </p>
        {status.required && !status.enabled && (
          <p className="text-[12px] text-red-600 mt-8 font-medium">
            Com a administrador, has d&apos;activar la verificació en dos passos per continuar usant Clio amb normalitat.
          </p>
        )}
      </div>

      {newBackupCodes && (
        <BackupCodesBlock codes={newBackupCodes} onDone={() => setNewBackupCodes(null)} />
      )}

      {/* ── TOTP ─────────────────────────────────────────────────────────── */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">App d&apos;autenticació (TOTP)</p>
        <Card className="space-y-12">
          {status.totp ? (
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[14px] text-text-primary font-medium">Activada</p>
                <p className="text-[12px] text-text-tertiary mt-2">
                  Des del {formatDate(status.totp.enabledAt)}
                  {status.totp.lastUsedAt && ` · últim ús ${formatDate(status.totp.lastUsedAt)}`}
                </p>
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={startTotpSetup}>
                <RefreshCw size={13} /> Reconfigurar
              </Button>
            </div>
          ) : totpSetup ? (
            <form onSubmit={confirmTotp} className="space-y-12">
              <p className="text-[13px] text-text-secondary">
                Escaneja el codi amb Google Authenticator, Authy o una app similar, o introdueix el codi manualment.
              </p>
              <div className="flex items-center gap-16">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={totpSetup.qrDataUrl} alt="Codi QR" width={140} height={140} className="rounded-small border border-border" />
                <div className="min-w-0">
                  <p className="text-[11px] text-text-tertiary uppercase tracking-wide">Codi manual</p>
                  <p className="font-mono text-[13px] text-text-primary break-all">{totpSetup.secret}</p>
                </div>
              </div>
              <Input
                label="Codi de 6 dígits"
                inputMode="numeric"
                maxLength={6}
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, ""))}
                placeholder="000000"
                required
              />
              <div className="flex gap-8">
                <Button type="submit" size="sm" loading={confirming}>Confirmar i activar</Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setTotpSetup(null)}>Cancel·lar</Button>
              </div>
            </form>
          ) : (
            <div className="flex items-center justify-between">
              <p className="text-[13px] text-text-secondary">No activada</p>
              <Button type="button" size="sm" onClick={startTotpSetup}>
                <Smartphone size={13} /> Activar
              </Button>
            </div>
          )}
        </Card>
      </section>

      {/* ── Passkeys ─────────────────────────────────────────────────────── */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Claus d&apos;accés (passkeys)</p>
        <Card className="space-y-12">
          {status.passkeys.length === 0 && !registeringPasskey && (
            <p className="text-[13px] text-text-secondary">Cap clau d&apos;accés registrada.</p>
          )}
          {status.passkeys.map((pk) => (
            <div key={pk.id} className="flex items-center justify-between py-4">
              <div>
                <p className="text-[13px] text-text-primary">{pk.deviceName || "Dispositiu"}</p>
                <p className="text-[11px] text-text-tertiary mt-1">
                  Afegida el {formatDate(pk.createdAt)}{pk.lastUsedAt && ` · últim ús ${formatDate(pk.lastUsedAt)}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => removePasskey(pk.id)}
                className="p-6 text-text-tertiary hover:text-red-500 transition-colors"
                aria-label="Eliminar clau d'accés"
              >
                <Trash2 size={15} />
              </button>
            </div>
          ))}

          {registeringPasskey ? (
            <form onSubmit={addPasskey} className="flex items-end gap-8 pt-8 border-t border-border">
              <div className="flex-1">
                <Input
                  label="Nom del dispositiu"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  placeholder="p. ex. El meu mòbil"
                  autoFocus
                />
              </div>
              <Button type="submit" size="sm" loading={addingPasskey}>Registrar</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setRegisteringPasskey(false)}>Cancel·lar</Button>
            </form>
          ) : (
            <Button type="button" variant="secondary" size="sm" onClick={() => setRegisteringPasskey(true)}>
              <KeyRound size={13} /> Afegir clau d&apos;accés
            </Button>
          )}
        </Card>
      </section>

      {/* ── Dispositius de confiança ─────────────────────────────────────── */}
      {status.enabled && status.trustedDevices.length > 0 && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">Dispositius de confiança</p>
          <Card className="space-y-12">
            <p className="text-[12px] text-text-secondary">
              Dispositius on has marcat &quot;Recorda aquest dispositiu&quot; — no et demanaran el segon
              factor fins que caduquin o els oblidis.
            </p>
            {status.trustedDevices.map((d) => (
              <div key={d.id} className="flex items-center justify-between py-4 border-t border-border first:border-t-0 first:pt-0">
                <div className="flex items-center gap-10">
                  <Laptop size={15} className="text-text-tertiary shrink-0" />
                  <div>
                    <p className="text-[13px] text-text-primary">{deviceLabel(d.userAgent)}</p>
                    <p className="text-[11px] text-text-tertiary mt-1">
                      Caduca el {formatDate(d.expiresAt)}
                      {d.lastUsedAt && ` · últim ús ${formatDate(d.lastUsedAt)}`}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeTrustedDevice(d.id)}
                  className="p-6 text-text-tertiary hover:text-red-500 transition-colors"
                  aria-label="Oblidar dispositiu"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </Card>
        </section>
      )}

      {/* ── Codis de recuperació ─────────────────────────────────────────── */}
      {status.enabled && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">Codis de recuperació</p>
          <Card className="space-y-12">
            <p className="text-[13px] text-text-secondary">
              {status.unusedBackupCodes} codi{status.unusedBackupCodes === 1 ? "" : "s"} sense usar.
            </p>
            {showRegen ? (
              <form onSubmit={handleRegenerate} className="space-y-8">
                <Input
                  label="Confirma la teva contrasenya"
                  type="password"
                  value={regenPassword}
                  onChange={(e) => setRegenPassword(e.target.value)}
                  required
                  autoFocus
                />
                <div className="flex gap-8">
                  <Button type="submit" size="sm" variant="danger" loading={regenerating}>Generar codis nous</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowRegen(false)}>Cancel·lar</Button>
                </div>
              </form>
            ) : (
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowRegen(true)}>
                <RefreshCw size={13} /> Regenerar codis
              </Button>
            )}
          </Card>
        </section>
      )}

      {/* ── Desactivar ───────────────────────────────────────────────────── */}
      {status.enabled && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">Desactivar</p>
          <Card className="space-y-12">
            {status.required && (
              <p className="text-[12px] text-text-tertiary">
                Com a administrador, si desactives el 2FA se&apos;t tornarà a demanar que el configuris en tornar a entrar.
              </p>
            )}
            {showDisable ? (
              <form onSubmit={handleDisable} className="space-y-8">
                <Input
                  label="Confirma la teva contrasenya"
                  type="password"
                  value={disablePassword}
                  onChange={(e) => setDisablePassword(e.target.value)}
                  required
                  autoFocus
                />
                <div className="flex gap-8">
                  <Button type="submit" size="sm" variant="danger" loading={disabling}>Desactivar 2FA</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowDisable(false)}>Cancel·lar</Button>
                </div>
              </form>
            ) : (
              <Button type="button" variant="danger" size="sm" onClick={() => setShowDisable(true)}>
                Desactivar verificació en dos passos
              </Button>
            )}
          </Card>
        </section>
      )}
    </div>
  );
}
