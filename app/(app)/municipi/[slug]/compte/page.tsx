"use client";

import { useState } from "react";
import { signOut } from "next-auth/react";
import { KeyRound } from "lucide-react";
import { ActionButton, Field, controlCls } from "@/components/municipi/tauler/ui";

/**
 * Canvi de contrasenya per als comptes exclusius de municipi (no tenen accés a
 * /compte de Clio). Usa /api/me/password, que tanca totes les sessions: en
 * acabar cal tornar a entrar.
 */
export default function MunicipiCompteContrasenyaPage() {
  const [actual, setActual] = useState("");
  const [nova, setNova] = useState("");
  const [repetida, setRepetida] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors([]);
    if (nova !== repetida) {
      setErrors(["Les contrasenyes noves no coincideixen"]);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/me/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: actual, newPassword: nova }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrors(Array.isArray(data.errors) && data.errors.length ? data.errors : [data.error || "No s'ha pogut canviar la contrasenya"]);
        return;
      }
      // Totes les sessions queden tancades: es torna al login del municipi
      await signOut({ redirect: false });
      window.location.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-md">
      <div className="rounded-card border border-border bg-surface shadow-card p-20 space-y-16">
        <div className="flex items-center gap-10">
          <span className="w-[32px] h-[32px] rounded-small bg-brand-light text-brand flex items-center justify-center">
            <KeyRound size={16} />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-text-primary">Canvia la contrasenya</h2>
            <p className="text-[12px] text-text-tertiary">En desar-la es tancaran totes les teves sessions obertes.</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-12">
          <Field label="Contrasenya actual">
            <input type="password" className={controlCls} value={actual} onChange={(e) => setActual(e.target.value)} required autoComplete="current-password" />
          </Field>
          <Field label="Contrasenya nova">
            <input type="password" className={controlCls} value={nova} onChange={(e) => setNova(e.target.value)} required autoComplete="new-password" />
          </Field>
          <Field label="Repeteix la contrasenya nova">
            <input type="password" className={controlCls} value={repetida} onChange={(e) => setRepetida(e.target.value)} required autoComplete="new-password" />
          </Field>
          {errors.length > 0 && (
            <ul className="text-[12px] text-rose-700 bg-rose-50 border border-rose-100 rounded-small px-12 py-8 space-y-2" role="alert">
              {errors.map((e) => <li key={e}>{e}</li>)}
            </ul>
          )}
          <ActionButton type="submit" loading={busy} className="w-full">Desar la contrasenya</ActionButton>
        </form>
      </div>
    </div>
  );
}
