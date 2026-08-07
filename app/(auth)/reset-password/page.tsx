"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { KeyRound, ArrowLeft, CheckCircle2 } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError([]);
    if (password !== confirm) {
      setError(["Les contrasenyes no coincideixen"]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(Array.isArray(data.errors) && data.errors.length ? data.errors : [data.error || "Error restablint la contrasenya"]);
        return;
      }
      setDone(true);
    } catch {
      setError(["Error de connexió"]);
    } finally {
      setLoading(false);
    }
  }

  if (!token) {
    return (
      <div className="space-y-16">
        <p className="text-[13px] text-red-600">Aquest enllaç no és vàlid. Torna a demanar-ne un.</p>
        <Link href="/oblidat-contrasenya" className="text-[13px] text-brand hover:underline">
          Demanar un enllaç nou
        </Link>
      </div>
    );
  }

  if (done) {
    return (
      <div className="space-y-16">
        <div className="flex items-center gap-10 px-14 py-12 bg-green-50 border border-green-100 rounded-card">
          <CheckCircle2 size={18} className="text-green-600 shrink-0" />
          <p className="text-[13px] text-green-700">
            Contrasenya actualitzada. S&apos;han tancat totes les sessions obertes per seguretat.
          </p>
        </div>
        <Link href="/login">
          <Button type="button" className="w-full" size="lg">Anar a l&apos;inici de sessió</Button>
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-16">
      <Input label="Nova contrasenya" type="password" value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="••••••••" required autoComplete="new-password" autoFocus />
      <Input label="Confirma la nova contrasenya" type="password" value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        placeholder="••••••••" required autoComplete="new-password" />

      {error.length > 0 && (
        <div className="px-12 py-10 bg-red-50 border border-red-100 rounded-card space-y-2">
          {error.map((e, i) => <p key={i} className="text-[13px] text-red-600">{e}</p>)}
        </div>
      )}

      <Button type="submit" loading={loading} className="w-full" size="lg">
        Restablir contrasenya
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-24 py-48">
      <div className="w-full max-w-[380px]">
        <div className="mb-32">
          <p className="text-[10px] font-bold tracking-[2px] uppercase text-brand mb-6">Aliança Catalana</p>
          <h1 className="text-[22px] font-bold text-text-primary leading-tight flex items-center gap-8">
            <KeyRound size={20} className="text-brand" /> Nova contrasenya
          </h1>
        </div>

        <Suspense fallback={null}>
          <ResetPasswordForm />
        </Suspense>

        <Link href="/login" className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-secondary transition-colors mt-24">
          <ArrowLeft size={13} /> Torna a l&apos;inici de sessió
        </Link>
      </div>
    </div>
  );
}
