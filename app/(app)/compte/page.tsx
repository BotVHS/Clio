"use client";

import { useEffect, useState } from "react";
import { useSession, signOut } from "next-auth/react";
import Link from "next/link";
import { UserCircle, Mail, ShieldCheck, Plug, ArrowRight, Check, KeyRound, Monitor, Lock } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { PASSWORD_POLICY_HINT } from "@/lib/password-policy";

export default function ComptePage() {
  const { data: session, update } = useSession();
  const { success: toastSuccess, error: toastError } = useToast();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (session?.user?.name) setName(session.user.name);
  }, [session?.user?.name]);

  const dirty = session?.user?.name !== undefined && name.trim() !== session.user.name && name.trim().length > 0;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!dirty) return;
    setSaving(true);
    try {
      const res = await fetch("/api/me/profile", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error desant el nom");
      await update({ name: data.name });
      toastSuccess("Nom actualitzat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error desant el nom");
    } finally {
      setSaving(false);
    }
  }

  const isAdmin = session?.user?.role === "ADMIN";

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<string[]>([]);
  const [changingPassword, setChangingPassword] = useState(false);

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setPasswordErrors([]);
    if (newPassword !== confirmPassword) {
      setPasswordErrors(["Les contrasenyes noves no coincideixen"]);
      return;
    }
    setChangingPassword(true);
    try {
      const res = await fetch("/api/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasswordErrors(Array.isArray(data.errors) && data.errors.length ? data.errors : [data.error || "Error canviant la contrasenya"]);
        return;
      }
      toastSuccess("Contrasenya actualitzada. Torna a iniciar sessió.");
      await signOut({ redirect: false });
      window.location.href = "/login";
    } catch {
      setPasswordErrors(["Error de connexió"]);
    } finally {
      setChangingPassword(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-24">
      <div>
        <h1 className="text-page-title flex items-center gap-10">
          <UserCircle size={20} className="text-brand" />
          El meu compte
        </h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Informació del teu perfil a Clio.
        </p>
      </div>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Perfil</p>
        <Card>
          <form onSubmit={handleSave} className="space-y-16">
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={100}
                required
                className="w-full px-10 py-8 bg-background border border-border rounded-small text-[14px] outline-none focus:border-brand"
              />
            </div>

            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4 flex items-center gap-6">
                <Mail size={11} /> Email
              </label>
              <p className="text-[14px] text-text-secondary px-10 py-8 bg-background border border-border rounded-small">
                {session?.user?.email}
              </p>
              <p className="text-[11px] text-text-tertiary mt-4">
                L&apos;email no es pot canviar des d&apos;aquí. Contacta amb un administrador si cal modificar-lo.
              </p>
            </div>

            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4 flex items-center gap-6">
                <ShieldCheck size={11} /> Rol
              </label>
              <span className={`inline-block text-[11px] font-semibold px-8 py-2 rounded-pill border ${
                isAdmin ? "border-text-primary text-text-primary" : "border-border text-text-tertiary"
              }`}>
                {session?.user?.master ? "Master" : isAdmin ? "Administrador" : session?.user?.role === "COLLABORADOR" ? "Col·laborador" : "Assessor"}
              </span>
            </div>

            <Button type="submit" size="sm" loading={saving} disabled={!dirty}>
              <Check size={13} />
              Desar canvis
            </Button>
          </form>
        </Card>
      </section>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Seguretat</p>
        <div className="space-y-8">
          <Card>
            {showPasswordForm ? (
              <form onSubmit={handleChangePassword} className="space-y-16">
                <p className="text-[14px] font-medium text-text-primary flex items-center gap-8">
                  <Lock size={15} className="text-brand" /> Canviar contrasenya
                </p>
                <Input label="Contrasenya actual" type="password" value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)} required autoComplete="current-password" />
                <div>
                  <Input label="Contrasenya nova" type="password" value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)} required autoComplete="new-password" />
                  <p className="text-[11px] text-text-tertiary mt-4">{PASSWORD_POLICY_HINT}</p>
                </div>
                <Input label="Confirma la contrasenya nova" type="password" value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" />

                {passwordErrors.length > 0 && (
                  <div className="px-12 py-10 bg-red-50 border border-red-100 rounded-card space-y-2">
                    {passwordErrors.map((err, i) => <p key={i} className="text-[13px] text-red-600">{err}</p>)}
                  </div>
                )}

                <div className="flex gap-8">
                  <Button type="submit" size="sm" loading={changingPassword}>Actualitzar contrasenya</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setShowPasswordForm(false)}>Cancel·lar</Button>
                </div>
              </form>
            ) : (
              <div className="flex items-center justify-between gap-16">
                <div className="flex items-center gap-14 min-w-0">
                  <div className="w-[40px] h-[40px] rounded-full bg-brand-light flex items-center justify-center shrink-0">
                    <Lock size={18} className="text-brand" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-text-primary">Contrasenya</p>
                    <p className="text-[12px] text-text-secondary mt-2">Canvia la contrasenya del teu compte.</p>
                  </div>
                </div>
                <Button type="button" variant="secondary" size="sm" onClick={() => setShowPasswordForm(true)}>
                  Canviar
                </Button>
              </div>
            )}
          </Card>
          <Link href="/compte/seguretat">
            <Card hover className="flex items-center justify-between gap-16">
              <div className="flex items-center gap-14 min-w-0">
                <div className="w-[40px] h-[40px] rounded-full bg-brand-light flex items-center justify-center shrink-0">
                  <KeyRound size={18} className="text-brand" />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-text-primary">Verificació en dos passos</p>
                  <p className="text-[12px] text-text-secondary mt-2">
                    Activa TOTP o una clau d&apos;accés per protegir el teu compte.
                  </p>
                </div>
              </div>
              <ArrowRight size={16} className="text-text-tertiary shrink-0" />
            </Card>
          </Link>
          <Link href="/compte/sessions">
            <Card hover className="flex items-center justify-between gap-16">
              <div className="flex items-center gap-14 min-w-0">
                <div className="w-[40px] h-[40px] rounded-full bg-brand-light flex items-center justify-center shrink-0">
                  <Monitor size={18} className="text-brand" />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-medium text-text-primary">Sessions actives</p>
                  <p className="text-[12px] text-text-secondary mt-2">
                    Veu i tanca les sessions obertes als teus dispositius.
                  </p>
                </div>
              </div>
              <ArrowRight size={16} className="text-text-tertiary shrink-0" />
            </Card>
          </Link>
        </div>
      </section>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Integracions</p>
        <Link href="/compte/mcp">
          <Card hover className="flex items-center justify-between gap-16">
            <div className="flex items-center gap-14 min-w-0">
              <div className="w-[40px] h-[40px] rounded-full bg-brand-light flex items-center justify-center shrink-0">
                <Plug size={18} className="text-brand" />
              </div>
              <div className="min-w-0">
                <p className="text-[14px] font-medium text-text-primary">MCP — Accés extern per IA</p>
                <p className="text-[12px] text-text-secondary mt-2">
                  Connecta Claude (Desktop, Code o claude.ai web) al corpus d&apos;intervencions i a la
                  Base de Coneixement, en només lectura.
                </p>
              </div>
            </div>
            <ArrowRight size={16} className="text-text-tertiary shrink-0" />
          </Card>
        </Link>
      </section>
    </div>
  );
}
