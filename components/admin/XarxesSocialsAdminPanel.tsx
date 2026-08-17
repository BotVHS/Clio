"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Twitter, MessageCircle, Send, CheckCircle2, XCircle, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { WhatsAppPanel } from "@/components/admin/WhatsAppPanel";

type Plataforma = "twitter" | "whatsapp" | "telegram";

interface CredencialEstat {
  configurat: boolean;
  actiu: boolean;
  verificatOk: boolean | null;
  verificatError: string | null;
  verificatAt: string | null;
  username: string | null;
}

interface CredencialsResponse {
  TWITTER: CredencialEstat;
  TELEGRAM: CredencialEstat;
}

const SUBTABS: { id: Plataforma; label: string; icon: React.ElementType }[] = [
  { id: "twitter", label: "X / Twitter", icon: Twitter },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "telegram", label: "Telegram", icon: Send },
];

export function XarxesSocialsAdminPanel() {
  const [tab, setTab] = useState<Plataforma>("twitter");

  return (
    <div className="space-y-20">
      <div className="flex items-center gap-6 border-b border-border pb-0">
        {SUBTABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center gap-6 px-14 py-10 text-[13px] font-medium transition-colors border-b-2 -mb-px ${
              tab === id
                ? "border-brand text-brand"
                : "border-transparent text-text-tertiary hover:text-text-secondary"
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>

      {tab === "twitter" && <TwitterCredentialsSection />}
      {tab === "whatsapp" && <WhatsAppPanel />}
      {tab === "telegram" && <TelegramCredentialsSection />}
    </div>
  );
}

// ─── Estat de verificació (compartit) ────────────────────────────────────────

function VerificacioBadge({ estat }: { estat: CredencialEstat | undefined }) {
  if (!estat?.configurat) return null;
  if (estat.verificatOk === true) {
    return (
      <span className="flex items-center gap-4 px-8 py-3 bg-green-50 text-green-700 text-[11px] font-semibold rounded-pill border border-green-200">
        <CheckCircle2 size={11} />
        Connexió verificada
      </span>
    );
  }
  if (estat.verificatOk === false) {
    return (
      <span className="flex items-center gap-4 px-8 py-3 bg-red-50 text-red-600 text-[11px] font-semibold rounded-pill border border-red-200">
        <XCircle size={11} />
        Error de connexió
      </span>
    );
  }
  return (
    <span className="flex items-center gap-4 px-8 py-3 bg-surface text-text-tertiary text-[11px] font-semibold rounded-pill border border-border">
      Sense verificar
    </span>
  );
}

// ─── X / Twitter ──────────────────────────────────────────────────────────────

function TwitterCredentialsSection() {
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");

  const { data, isLoading } = useQuery<CredencialsResponse>({
    queryKey: ["xarxes-socials-credencials"],
    queryFn: async () => {
      const r = await fetch("/api/admin/xarxes-socials/credencials");
      if (!r.ok) throw new Error("Error obtenint credencials");
      return r.json();
    },
  });

  const saveMut = useMutation({
    mutationFn: () =>
      fetch("/api/admin/xarxes-socials/credencials/twitter", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, email: email || undefined }),
      }).then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e)))),
    onSuccess: () => {
      toastSuccess("Credencials desades");
      setUsername("");
      setPassword("");
      setEmail("");
      qc.invalidateQueries({ queryKey: ["xarxes-socials-credencials"] });
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "Error desant credencials"),
  });

  const verifyMut = useMutation({
    mutationFn: () =>
      fetch("/api/admin/xarxes-socials/credencials/twitter/verificar", { method: "POST" }).then((r) => r.json()),
    onSuccess: (res: { ok: boolean; error?: string }) => {
      if (res.ok) toastSuccess("Connexió verificada correctament");
      else toastError(res.error || "Error verificant la connexió");
      qc.invalidateQueries({ queryKey: ["xarxes-socials-credencials"] });
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "Error verificant"),
  });

  const deactivateMut = useMutation({
    mutationFn: () => fetch("/api/admin/xarxes-socials/credencials/twitter", { method: "DELETE" }).then((r) => r.json()),
    onSuccess: () => {
      toastSuccess("Credencials desactivades");
      qc.invalidateQueries({ queryKey: ["xarxes-socials-credencials"] });
    },
  });

  const estat = data?.TWITTER;

  return (
    <div className="space-y-16">
      <div className="flex items-start gap-12 bg-amber-50 border border-amber-200 rounded-card p-14">
        <ShieldCheck size={16} className="text-amber-600 flex-shrink-0 mt-[2px]" />
        <div className="text-[12px] text-amber-800 leading-relaxed">
          <span className="font-semibold">Important:</span> aquesta integració no fa servir l&apos;API oficial de X — inicia
          sessió amb un compte real i llegeix el timeline com un navegador. Incompleix els Termes de Servei de X i té risc
          real de bloqueig del compte. Fes servir un <span className="font-semibold">compte dedicat</span>, mai el compte
          oficial del partit. Les credencials es guarden xifrades (AES-256-GCM).
        </div>
      </div>

      <Card className="space-y-12">
        <div className="flex items-center justify-between">
          <p className="text-section-label uppercase text-text-tertiary">Credencials del compte scraper</p>
          {!isLoading && <VerificacioBadge estat={estat} />}
        </div>

        {estat?.configurat && (
          <p className="text-[12px] text-text-secondary">
            Usuari actual: <span className="font-mono">{estat.username}</span>
            {estat.verificatError && (
              <span className="block text-red-600 mt-4">{estat.verificatError}</span>
            )}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Usuari</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="usuari_del_compte_dedicat"
              className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
            />
          </div>
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Contrasenya</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
            />
          </div>
        </div>
        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">
            Email <span className="font-normal normal-case">(opcional, sovint necessari per la verificació de login de X)</span>
          </label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="compte@exemple.com"
            className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
          />
        </div>

        <div className="flex items-center gap-10 pt-4">
          <Button
            size="sm"
            onClick={() => saveMut.mutate()}
            loading={saveMut.isPending}
            disabled={!username.trim() || !password.trim()}
          >
            Desar credencials
          </Button>
          {estat?.configurat && (
            <>
              <Button size="sm" variant="secondary" onClick={() => verifyMut.mutate()} loading={verifyMut.isPending}>
                <ShieldCheck size={13} />
                Verificar connexió
              </Button>
              <button
                onClick={() => deactivateMut.mutate()}
                disabled={deactivateMut.isPending}
                className="flex items-center gap-4 text-[12px] text-red-500 hover:text-red-600 ml-auto"
              >
                <Trash2 size={12} />
                Desactivar
              </button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}

// ─── Telegram ─────────────────────────────────────────────────────────────────

function TelegramCredentialsSection() {
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [token, setToken] = useState("");

  const { data, isLoading } = useQuery<CredencialsResponse>({
    queryKey: ["xarxes-socials-credencials"],
    queryFn: async () => {
      const r = await fetch("/api/admin/xarxes-socials/credencials");
      if (!r.ok) throw new Error("Error obtenint credencials");
      return r.json();
    },
  });

  const saveMut = useMutation({
    mutationFn: () =>
      fetch("/api/admin/xarxes-socials/credencials/telegram", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      }).then((r) => (r.ok ? r.json() : r.json().then((e) => Promise.reject(e)))),
    onSuccess: () => {
      toastSuccess("Token desat");
      setToken("");
      qc.invalidateQueries({ queryKey: ["xarxes-socials-credencials"] });
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "Error desant el token"),
  });

  const verifyMut = useMutation({
    mutationFn: () =>
      fetch("/api/admin/xarxes-socials/credencials/telegram/verificar", { method: "POST" }).then((r) => r.json()),
    onSuccess: (res: { ok: boolean; username?: string; error?: string }) => {
      if (res.ok) toastSuccess(`Bot verificat: @${res.username}`);
      else toastError(res.error || "Error verificant el bot");
      qc.invalidateQueries({ queryKey: ["xarxes-socials-credencials"] });
    },
    onError: (e) => toastError(e instanceof Error ? e.message : "Error verificant"),
  });

  const deactivateMut = useMutation({
    mutationFn: () => fetch("/api/admin/xarxes-socials/credencials/telegram", { method: "DELETE" }).then((r) => r.json()),
    onSuccess: () => {
      toastSuccess("Bot desactivat");
      qc.invalidateQueries({ queryKey: ["xarxes-socials-credencials"] });
    },
  });

  const estat = data?.TELEGRAM;

  return (
    <div className="space-y-16">
      <div className="flex items-start gap-12 bg-blue-50 border border-blue-200 rounded-card p-14">
        <Send size={16} className="text-blue-600 flex-shrink-0 mt-[2px]" />
        <div className="text-[12px] text-blue-800 leading-relaxed">
          Fes servir l&apos;API oficial de Telegram Bot: crea un bot amb{" "}
          <span className="font-semibold">@BotFather</span> a Telegram i enganxa aquí el token que et doni. No hi ha risc de
          ToS — és el mecanisme oficial per a bots.
        </div>
      </div>

      <Card className="space-y-12">
        <div className="flex items-center justify-between">
          <p className="text-section-label uppercase text-text-tertiary">Token del bot</p>
          {!isLoading && <VerificacioBadge estat={estat} />}
        </div>

        {estat?.configurat && estat.verificatError && (
          <p className="text-[12px] text-red-600">{estat.verificatError}</p>
        )}

        <div>
          <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">
            Token (BotFather)
          </label>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="123456789:AAExempleDeTokenDeBot"
            className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] font-mono outline-none focus:border-brand"
          />
        </div>

        <div className="flex items-center gap-10 pt-4">
          <Button size="sm" onClick={() => saveMut.mutate()} loading={saveMut.isPending} disabled={!token.trim()}>
            Desar token
          </Button>
          {estat?.configurat && (
            <>
              <Button size="sm" variant="secondary" onClick={() => verifyMut.mutate()} loading={verifyMut.isPending}>
                <ShieldCheck size={13} />
                Verificar connexió
              </Button>
              <button
                onClick={() => deactivateMut.mutate()}
                disabled={deactivateMut.isPending}
                className="flex items-center gap-4 text-[12px] text-red-500 hover:text-red-600 ml-auto"
              >
                <Trash2 size={12} />
                Desactivar
              </button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
