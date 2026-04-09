"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { useCreateCompteSocial } from "@/lib/hooks";
import { useToast } from "@/components/ui/Toast";
import { BackButton } from "@/components/ui/BackButton";
import { Music2, Twitter, Instagram, Plus } from "lucide-react";
import type { PlataformaSocial } from "@/lib/types";

const PLATAFORMES: { value: PlataformaSocial; label: string; icon: React.ElementType; color: string }[] = [
  { value: "TIKTOK", label: "TikTok", icon: Music2, color: "#010101" },
  { value: "TWITTER", label: "Twitter / X", icon: Twitter, color: "#1DA1F2" },
  { value: "INSTAGRAM", label: "Instagram", icon: Instagram, color: "#E1306C" },
];

export default function NouCompteSocialPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { toast } = useToast();
  const createMutation = useCreateCompteSocial();

  const [nom, setNom] = useState("");
  const [plataforma, setPlataforma] = useState<PlataformaSocial>("TWITTER");
  const [handle, setHandle] = useState("");
  const [urlPerfil, setUrlPerfil] = useState("");

  if (session?.user?.role !== "ADMIN") {
    return (
      <div className="text-center py-60">
        <p className="text-text-secondary text-[14px]">Només els administradors poden afegir comptes.</p>
      </div>
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createMutation.mutateAsync({
        nom: nom.trim(),
        plataforma,
        handle: handle.trim().replace(/^@/, ""),
        urlPerfil: urlPerfil.trim() || undefined,
      });
      toast("Compte afegit correctament", "success");
      router.push("/xarxes-socials");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Error creant el compte", "error");
    }
  }

  const inputClass =
    "w-full px-12 py-10 bg-surface border border-border rounded-card text-[14px] text-text-primary placeholder:text-text-tertiary outline-none focus:border-brand transition-all shadow-card focus:shadow-card-hover";
  const labelClass = "block text-[12px] font-semibold text-text-secondary uppercase tracking-[0.8px] mb-6";

  return (
    <div className="max-w-lg space-y-24">
      <div className="flex items-center gap-12">
        <BackButton href="/xarxes-socials" />
        <div>
          <h1 className="text-[20px] font-bold text-text-primary">Nou compte</h1>
          <p className="text-[13px] text-text-secondary mt-1">Afegeix un compte de xarxa social a monitorar</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-20">
        {/* Nom descriptiu */}
        <div>
          <label className={labelClass}>Nom descriptiu *</label>
          <input
            type="text"
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            placeholder="P. ex. Aliança Catalana Vic"
            className={inputClass}
            required
            maxLength={120}
          />
        </div>

        {/* Plataforma */}
        <div>
          <label className={labelClass}>Plataforma *</label>
          <div className="flex gap-8">
            {PLATAFORMES.map(({ value, label, icon: Icon, color }) => (
              <button
                key={value}
                type="button"
                onClick={() => setPlataforma(value)}
                className={`flex-1 flex flex-col items-center gap-6 py-14 rounded-card border transition-all ${
                  plataforma === value
                    ? "border-brand bg-brand-light text-brand"
                    : "border-border bg-surface text-text-secondary hover:border-text-tertiary"
                }`}
              >
                <Icon size={22} style={{ color: plataforma === value ? undefined : color }} strokeWidth={1.8} />
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Handle */}
        <div>
          <label className={labelClass}>Handle / Usuari *</label>
          <div className="relative">
            <span className="absolute left-12 top-1/2 -translate-y-1/2 text-text-tertiary text-[14px] select-none">@</span>
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value.replace(/^@/, ""))}
              placeholder="aliacatalana_vic"
              className={`${inputClass} pl-28`}
              required
              maxLength={100}
              pattern="[a-zA-Z0-9._\-]+"
              title="Només lletres, números, punts, guions i guions baixos"
            />
          </div>
        </div>

        {/* URL perfil */}
        <div>
          <label className={labelClass}>URL del perfil <span className="text-text-tertiary font-normal normal-case tracking-normal">(opcional)</span></label>
          <input
            type="url"
            value={urlPerfil}
            onChange={(e) => setUrlPerfil(e.target.value)}
            placeholder="https://www.tiktok.com/@aliacatalana_vic"
            className={inputClass}
          />
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={createMutation.isPending || !nom.trim() || !handle.trim()}
          className="flex items-center gap-8 px-20 py-10 bg-brand text-white text-[14px] font-medium rounded-card hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed transition-colors shadow-card"
        >
          <Plus size={16} />
          {createMutation.isPending ? "Afegint..." : "Afegir compte"}
        </button>
      </form>
    </div>
  );
}
