"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { KeyRound, Landmark, Lock } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

/** Només rutes internes relatives — mai una URL absoluta o protocol-relative (//host). */
function isSafeRelativeUrl(url: string | null): url is string {
  return !!url && url.startsWith("/") && !url.startsWith("//") && !url.startsWith("/\\");
}

/**
 * POST directe a l'endpoint intern de NextAuth (en lloc del helper `signIn()`)
 * amb redirect: 'manual' per evitar que el fetch segueixi el 302 cap a URLs
 * internes bloquejades per CSP darrere del reverse proxy del NAS.
 */
async function submitCredentials(params: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  const csrfRes = await fetch("/api/auth/csrf");
  if (!csrfRes.ok) return { ok: false, error: "Error de connexió" };
  const { csrfToken } = await csrfRes.json();

  const res = await fetch("/api/auth/callback/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    redirect: "manual",
    body: new URLSearchParams({ ...params, csrfToken, callbackUrl: "/", json: "true" }),
  });

  if (res.type === "opaqueredirect" || res.status === 302 || res.status === 200) {
    const location = res.headers.get("location") ?? "";
    if (location.includes("/login") || location.includes("error")) {
      return { ok: false, error: "Credencials incorrectes" };
    }
    return { ok: true };
  }
  return { ok: false, error: "Credencials incorrectes" };
}

export type LoginVariant =
  | { kind: "clio" }
  /** Login d'un espai municipal: `nom` null → login genèric de municipis */
  | { kind: "municipi"; nom: string | null };

/**
 * Formulari d'inici de sessió (credencials + segon factor) compartit pel login
 * de Clio (/login) i el dels espais municipals (/acces-municipi[/slug]).
 *
 * Al login municipal, el middleware serveix aquesta pantalla mantenint l'URL
 * que s'havia demanat ({slug}.domini/..., /municipi/...): un cop autenticat
 * n'hi ha prou de recarregar-la per entrar a l'espai.
 */
export function LoginForm({ variant = { kind: "clio" } }: { variant?: LoginVariant }) {
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get("callbackUrl");
  const isMunicipi = variant.kind === "municipi";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Segon pas — 2FA
  const [step, setStep] = useState<"credentials" | "twofactor">("credentials");
  const [ticket, setTicket] = useState("");
  const [methods, setMethods] = useState<string[]>([]);
  const [totpCode, setTotpCode] = useState("");
  const [webauthnBusy, setWebauthnBusy] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(false);

  function goTo(url: string | null) {
    if (isMunicipi) {
      window.location.reload();
      return;
    }
    window.location.href = isSafeRelativeUrl(url) ? url : "/";
  }

  /** Un cop el segon factor és correcte: marca el dispositiu si cal i redirigeix. */
  async function finishTwoFactorLogin() {
    if (rememberDevice) {
      await fetch("/api/auth/2fa/remember-device", { method: "POST" }).catch(() => null);
    }
    goTo(callbackUrl);
  }

  async function handleCredentialsSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const precheckRes = await fetch("/api/auth/2fa/precheck", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const precheck = await precheckRes.json().catch(() => null);

      if (precheckRes.status === 429) {
        setError(precheck?.error || "Massa intents. Torna-ho a provar més tard.");
        return;
      }
      if (!precheck?.credentialsValid) {
        setError("Credencials incorrectes");
        return;
      }
      if (precheck.requires2FA) {
        setTicket(precheck.ticket);
        setMethods(precheck.methods ?? []);
        setStep("twofactor");
        return;
      }

      const result = await submitCredentials({ email, password });
      if (!result.ok) {
        setError(result.error ?? "Credencials incorrectes");
        return;
      }
      goTo(callbackUrl);
    } catch {
      setError("Error de connexió");
    } finally {
      setLoading(false);
    }
  }

  async function handleTotpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const result = await submitCredentials({ email, ticket, totp: totpCode });
      if (!result.ok) {
        setError(result.error ?? "Codi incorrecte");
        return;
      }
      await finishTwoFactorLogin();
    } catch {
      setError("Error de connexió");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasskeyLogin() {
    setError("");
    setWebauthnBusy(true);
    try {
      const { startAuthentication } = await import("@simplewebauthn/browser");
      const optsRes = await fetch("/api/auth/webauthn/authenticate-options", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket }),
      });
      const options = await optsRes.json();
      if (!optsRes.ok) throw new Error(options.error || "Error preparant la clau d'accés");

      const response = await startAuthentication(options);
      const result = await submitCredentials({ email, ticket, webauthnResponse: JSON.stringify(response) });
      if (!result.ok) {
        setError(result.error ?? "No s'ha pogut verificar la clau d'accés");
        return;
      }
      await finishTwoFactorLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut usar la clau d'accés");
    } finally {
      setWebauthnBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex">
      {/* Left panel — branding */}
      {isMunicipi ? (
        <div className="hidden lg:flex lg:w-[45%] bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 flex-col justify-between p-48 relative overflow-hidden">
          <div className="absolute -bottom-32 -left-32 w-[280px] h-[280px] rounded-full bg-white/5 pointer-events-none" />
          <div className="absolute top-24 right-[-60px] w-[200px] h-[200px] rounded-full bg-white/5 pointer-events-none" />

          <div className="flex items-center gap-10">
            <div className="w-[36px] h-[36px] rounded-card bg-white/15 flex items-center justify-center">
              <Landmark size={18} className="text-white" />
            </div>
            <p className="text-[10px] font-bold tracking-[2.5px] uppercase text-white/60">Espai municipal</p>
          </div>

          <div className="space-y-16">
            <h2 className="text-[30px] font-bold text-white leading-tight">
              {variant.nom ?? "Accés als municipis"}
            </h2>
            <p className="text-[15px] text-white/70 leading-relaxed max-w-[320px]">
              {variant.nom
                ? "Espai de treball restringit. Només hi poden entrar els usuaris autoritzats expressament per a aquest municipi."
                : "Espais de treball restringits. Només hi poden entrar els usuaris autoritzats expressament per a cada municipi."}
            </p>
            <p className="inline-flex items-center gap-8 text-[12px] font-medium text-white/80 px-12 py-6 rounded-pill bg-white/10 ring-1 ring-inset ring-white/15">
              <Lock size={13} /> Accés restringit
            </p>
          </div>

          <p className="text-[12px] text-white/50">© {new Date().getFullYear()} Aliança Catalana</p>
        </div>
      ) : (
        <div className="hidden lg:flex lg:w-[45%] bg-brand flex-col justify-between p-48 relative overflow-hidden">
          <div className="absolute -bottom-32 -left-32 w-[280px] h-[280px] rounded-full bg-white/5 pointer-events-none" />
          <div className="absolute top-24 right-[-60px] w-[200px] h-[200px] rounded-full bg-white/5 pointer-events-none" />

          <div>
            <p className="text-[10px] font-bold tracking-[2.5px] uppercase text-white/50">Aliança Catalana</p>
            <p className="text-[32px] font-bold tracking-tight text-white mt-6 leading-none">Clio</p>
          </div>

          <div className="space-y-16">
            <h2 className="text-[28px] font-bold text-white leading-tight">
              La plataforma de gestió interna d&apos;Aliança Catalana
            </h2>
            <p className="text-[15px] text-white/60 leading-relaxed max-w-[280px]">
              Intervencions parlamentàries, arxius, premsa, xarxes socials i molt més. Tot centralitzat en un sol lloc.
            </p>
          </div>

          <p className="text-[12px] text-white/30">© {new Date().getFullYear()} Aliança Catalana</p>
        </div>
      )}

      {/* Right panel — form */}
      <div className="flex-1 flex items-center justify-center px-24 py-48 bg-background">
        <div className="w-full max-w-[360px]">
          <div className="lg:hidden flex flex-col items-center text-center mb-40">
            {isMunicipi ? (
              <>
                <span className="mx-auto mb-12 w-[48px] h-[48px] rounded-card bg-gradient-to-br from-slate-600 to-slate-900 shadow-card-md flex items-center justify-center">
                  <Landmark size={22} className="text-white" />
                </span>
                <p className="text-[10px] font-bold tracking-[2px] uppercase text-slate-500 mb-6">Espai municipal</p>
                <h1 className="text-[26px] font-bold tracking-tight text-text-primary">{variant.nom ?? "Municipis"}</h1>
              </>
            ) : (
              <>
                <p className="text-[10px] font-bold tracking-[2px] uppercase text-brand mb-6">Aliança Catalana</p>
                <h1 className="text-[32px] font-bold tracking-tight text-text-primary">Clio</h1>
              </>
            )}
          </div>

          {step === "credentials" ? (
            <>
              <div className="mb-32">
                <h1 className="text-[22px] font-bold text-text-primary leading-tight">Benvingut</h1>
                <p className="text-[14px] text-text-secondary mt-4">
                  {isMunicipi
                    ? variant.nom
                      ? `Accedeix a l'espai de ${variant.nom}`
                      : "Accedeix als teus municipis"
                    : "Accedeix al teu compte"}
                </p>
              </div>

              <form onSubmit={handleCredentialsSubmit} className="space-y-16">
                <Input label="Email" type="email" value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@exemple.cat" required autoComplete="email" />

                <div className="space-y-6">
                  <Input label="Contrasenya" type="password" value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••" required autoComplete="current-password" />
                  <div className="text-right">
                    <a href="/oblidat-contrasenya" className="text-[12px] text-text-tertiary hover:text-brand transition-colors">
                      Has oblidat la contrasenya?
                    </a>
                  </div>
                </div>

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
            </>
          ) : (
            <>
              <div className="mb-32">
                <h1 className="text-[22px] font-bold text-text-primary leading-tight flex items-center gap-8">
                  <KeyRound size={20} className="text-brand" /> Verificació en dos passos
                </h1>
                <p className="text-[14px] text-text-secondary mt-4">
                  Introdueix el codi de la teva app d&apos;autenticació o d&apos;un codi de recuperació.
                </p>
              </div>

              <form onSubmit={handleTotpSubmit} className="space-y-16">
                <Input
                  label="Codi de verificació"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="000000 o XXXXX-XXXXX"
                  autoFocus
                  autoComplete="one-time-code"
                  required
                />

                <label className="flex items-center gap-8 text-[13px] text-text-secondary select-none">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="w-14 h-14 rounded-small border-border accent-brand"
                  />
                  Recorda aquest dispositiu durant 30 dies
                </label>

                {error && (
                  <div className="flex items-center gap-8 px-12 py-10 bg-red-50 border border-red-100 rounded-card">
                    <span className="w-6 h-6 rounded-full bg-red-400 shrink-0" />
                    <p className="text-[13px] text-red-600">{error}</p>
                  </div>
                )}

                <Button type="submit" loading={loading} className="w-full" size="lg">
                  Verificar
                </Button>

                {methods.includes("WEBAUTHN") && (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    size="lg"
                    loading={webauthnBusy}
                    onClick={handlePasskeyLogin}
                  >
                    <KeyRound size={14} /> Usar una clau d&apos;accés
                  </Button>
                )}

                <button
                  type="button"
                  onClick={() => { setStep("credentials"); setError(""); setTotpCode(""); }}
                  className="w-full text-[12px] text-text-tertiary hover:text-text-secondary transition-colors"
                >
                  Torna a l&apos;inici de sessió
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
