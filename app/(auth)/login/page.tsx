"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

/** Només rutes internes relatives — mai una URL absoluta o protocol-relative (//host). */
function isSafeRelativeUrl(url: string | null): url is string {
  return !!url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\");
}

function LoginForm() {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      // Obtenir el CSRF token de NextAuth
      const csrfRes = await fetch("/api/auth/csrf");
      if (!csrfRes.ok) throw new Error("csrf");
      const { csrfToken } = await csrfRes.json();

      // Enviar credencials — redirect: 'manual' per evitar que el fetch segueixi
      // el 302 cap a URLs internes (Docker/reverse proxy) bloquejades per CSP
      const res = await fetch("/api/auth/callback/credentials", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        redirect: "manual",
        body: new URLSearchParams({
          email,
          password,
          csrfToken,
          callbackUrl: "/",
          json: "true",
        }),
      });

      // status 0 = opaque redirect (manual) → èxit
      // status 302 = redirect → èxit
      // status 200 amb URL de login = error de credencials
      if (res.type === "opaqueredirect" || res.status === 302 || res.status === 200) {
        // Comprova si el Location apunta a login (credencials incorrectes)
        const location = res.headers.get("location") ?? "";
        if (location.includes("/login") || location.includes("error")) {
          setError("Credencials incorrectes");
          return;
        }
      } else if (!res.ok) {
        setError("Credencials incorrectes");
        return;
      }

      // Redirecció manual sempre relativa — no seguim el Location de NextAuth
      window.location.href = isSafeRelativeUrl(callbackUrl) ? callbackUrl : "/";
    } catch {
      setError("Error de connexió");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex">
      {/* Left panel — branding */}
      <div className="hidden lg:flex lg:w-[45%] bg-brand flex-col justify-between p-48 relative overflow-hidden">
        {/* Decorative shapes */}
        <div className="absolute -bottom-32 -left-32 w-[280px] h-[280px] rounded-full bg-white/5 pointer-events-none" />
        <div className="absolute top-24 right-[-60px] w-[200px] h-[200px] rounded-full bg-white/5 pointer-events-none" />

        {/* Top logo */}
        <div>
          <p className="text-[10px] font-bold tracking-[2.5px] uppercase text-white/50">Aliança Catalana</p>
          <p className="text-[32px] font-bold tracking-tight text-white mt-6 leading-none">Clio</p>
        </div>

        {/* Center copy */}
        <div className="space-y-16">
          <h2 className="text-[28px] font-bold text-white leading-tight">
            La plataforma de gestió interna d&apos;Aliança Catalana
          </h2>
          <p className="text-[15px] text-white/60 leading-relaxed max-w-[280px]">
            Intervencions parlamentàries, arxius, premsa, xarxes socials i molt més. Tot centralitzat en un sol lloc.
          </p>
        </div>

        {/* Bottom year */}
        <p className="text-[12px] text-white/30">© {new Date().getFullYear()} Aliança Catalana</p>
      </div>

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center px-24 py-48 bg-background">
        <div className="w-full max-w-[360px]">
          {/* Mobile logo */}
          <div className="lg:hidden text-center mb-40">
            <p className="text-[10px] font-bold tracking-[2px] uppercase text-brand mb-6">Aliança Catalana</p>
            <h1 className="text-[32px] font-bold tracking-tight text-text-primary">Clio</h1>
          </div>

          <div className="mb-32">
            <h1 className="text-[22px] font-bold text-text-primary leading-tight">Benvingut</h1>
            <p className="text-[14px] text-text-secondary mt-4">Accedeix al teu compte</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-16">
            <Input label="Email" type="email" value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@exemple.cat" required autoComplete="email" />

            <Input label="Contrasenya" type="password" value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••" required autoComplete="current-password" />

            {error && (
              <div className="flex items-center gap-8 px-12 py-10 bg-red-50 border border-red-100 rounded-card">
                <span className="w-6 h-6 rounded-full bg-red-400 shrink-0" />
                <p className="text-[13px] text-red-600">{error}</p>
              </div>
            )}

            <Button type="submit" loading={loading} className="w-full" size="lg">
              Entrar
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
