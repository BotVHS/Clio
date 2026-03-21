"use client";

import { useState } from "react";
import { signIn } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signIn("credentials", {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        setError("Credencials incorrectes");
      } else {
        router.push("/");
        router.refresh();
      }
    } catch {
      setError("Error de connexió");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-24">
      <div className="w-full max-w-[320px]">
        <div className="text-center mb-40">
          <p className="text-[11px] font-bold tracking-[1.5px] uppercase text-brand mb-8">Aliança Catalana</p>
          <h1 className="text-page-title">Clio</h1>
          <p className="text-text-secondary text-[14px] mt-8">
            Gestió d&apos;intervencions
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-16">
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@exemple.cat"
            required
            autoComplete="email"
          />

          <Input
            label="Contrasenya"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            required
            autoComplete="current-password"
          />

          {error && (
            <p className="text-[13px] text-red-500 text-center">{error}</p>
          )}

          <Button
            type="submit"
            loading={loading}
            className="w-full"
            size="lg"
          >
            Entrar
          </Button>
        </form>
      </div>
    </div>
  );
}
