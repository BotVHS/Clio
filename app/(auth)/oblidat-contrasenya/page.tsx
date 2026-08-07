"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail, ArrowLeft } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function OblidatContrasenyaPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);

  async function requestReset(e?: React.FormEvent) {
    e?.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Error de connexió");
      setSent(true);
      setCooldown(30);
      const t = setInterval(() => {
        setCooldown((c) => {
          if (c <= 1) { clearInterval(t); return 0; }
          return c - 1;
        });
      }, 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de connexió");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-24 py-48">
      <div className="w-full max-w-[380px]">
        <div className="mb-32">
          <p className="text-[10px] font-bold tracking-[2px] uppercase text-brand mb-6">Aliança Catalana</p>
          <h1 className="text-[22px] font-bold text-text-primary leading-tight flex items-center gap-8">
            <Mail size={20} className="text-brand" /> Recuperar contrasenya
          </h1>
          <p className="text-[14px] text-text-secondary mt-4">
            Introdueix el teu email i t&apos;enviarem instruccions per restablir-la.
          </p>
        </div>

        {!sent ? (
          <form onSubmit={requestReset} className="space-y-16">
            <Input label="Email" type="email" value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@exemple.cat" required autoComplete="email" autoFocus />

            {error && (
              <div className="flex items-center gap-8 px-12 py-10 bg-red-50 border border-red-100 rounded-card">
                <span className="w-6 h-6 rounded-full bg-red-400 shrink-0" />
                <p className="text-[13px] text-red-600">{error}</p>
              </div>
            )}

            <Button type="submit" loading={loading} className="w-full" size="lg">
              Envia&apos;m les instruccions
            </Button>
          </form>
        ) : (
          <div className="space-y-16">
            <div className="px-14 py-12 bg-green-50 border border-green-100 rounded-card">
              <p className="text-[13px] text-green-700">
                Si l&apos;adreça existeix al sistema, rebràs un correu amb les instruccions en pocs minuts.
                Revisa també la carpeta de spam.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              className="w-full"
              disabled={cooldown > 0}
              onClick={() => requestReset()}
              loading={loading}
            >
              {cooldown > 0 ? `Reenviar (${cooldown}s)` : "Reenviar correu"}
            </Button>
          </div>
        )}

        <Link href="/login" className="flex items-center gap-6 text-[12px] text-text-tertiary hover:text-text-secondary transition-colors mt-24">
          <ArrowLeft size={13} /> Torna a l&apos;inici de sessió
        </Link>
      </div>
    </div>
  );
}
