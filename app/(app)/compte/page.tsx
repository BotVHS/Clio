"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { UserCircle, Mail, ShieldCheck, Plug, ArrowRight, Check, KeyRound, Monitor } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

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
                {isAdmin ? "Administrador" : session?.user?.role === "COLLABORADOR" ? "Col·laborador" : "Assessor"}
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
