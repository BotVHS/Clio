"use client";

import { useEffect, useState, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  MessageCircle, QrCode, Power, PowerOff, Loader2, CheckCircle2, XCircle, Clock,
  Plus, Trash2, Edit2, Send, ArrowDown, ArrowUp, AlertTriangle, RefreshCw, Phone,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";

interface WAStatus {
  state: "DISCONNECTED" | "CONNECTING" | "QR" | "CONNECTED";
  qrDataUrl: string | null;
  botJid: string | null;
  botName: string | null;
  lastError: string | null;
  startedAt: string | null;
}

interface WAContact {
  id: string;
  jid: string;
  nom: string;
  notes: string | null;
  autoritzat: boolean;
  createdAt: string;
}

interface WAMessage {
  id: string;
  jid: string;
  contactName: string | null;
  direccio: "INCOMING" | "OUTGOING";
  text: string;
  mode: string | null;
  createdAt: string;
}

const STATE_CFG: Record<WAStatus["state"], { label: string; color: string; icon: React.ElementType }> = {
  DISCONNECTED: { label: "Desconnectat", color: "text-text-tertiary bg-background border-border", icon: PowerOff },
  CONNECTING:   { label: "Connectant...", color: "text-amber-600 bg-amber-50 border-amber-200", icon: Loader2 },
  QR:           { label: "Esperant QR", color: "text-blue-600 bg-blue-50 border-blue-200", icon: QrCode },
  CONNECTED:    { label: "Connectat", color: "text-green-600 bg-green-50 border-green-200", icon: CheckCircle2 },
};

const MODE_LABELS: Record<string, { label: string; color: string }> = {
  cerca_ia: { label: "Cerca IA", color: "bg-brand-light text-brand border-brand/30" },
  classificacio_no_pregunta: { label: "Salutació", color: "bg-blue-50 text-blue-700 border-blue-200" },
  rebuig_no_autoritzat: { label: "No autoritzat", color: "bg-red-50 text-red-700 border-red-200" },
  error: { label: "Error", color: "bg-red-50 text-red-700 border-red-200" },
};

export function WhatsAppPanel() {
  return (
    <div className="space-y-24">
      <ConnectionSection />
      <ContactsSection />
      <MessagesSection />
    </div>
  );
}

// ─── Secció de connexió ───────────────────────────────────────────────────────

function ConnectionSection() {
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();

  // Poll status: 2s if connecting/QR, 10s si connectat o desconnectat
  const [pollInterval, setPollInterval] = useState(2000);
  const { data: status, isLoading, refetch } = useQuery<WAStatus>({
    queryKey: ["wa-status"],
    queryFn: async () => {
      const r = await fetch("/api/whatsapp/status");
      if (!r.ok) throw new Error("Error obtenint estat");
      return r.json();
    },
    refetchInterval: pollInterval,
  });

  useEffect(() => {
    if (!status) return;
    setPollInterval(status.state === "QR" || status.state === "CONNECTING" ? 2000 : 10000);
  }, [status?.state]);

  const connectMut = useMutation({
    mutationFn: () => fetch("/api/whatsapp/connect", { method: "POST" }).then((r) => r.json()),
    onSuccess: () => { toastSuccess("Connexió iniciada"); refetch(); },
    onError: (e) => toastError(e instanceof Error ? e.message : "Error"),
  });

  const disconnectMut = useMutation({
    mutationFn: () => fetch("/api/whatsapp/disconnect", { method: "POST" }).then((r) => r.json()),
    onSuccess: () => { toastSuccess("Desconnectat"); qc.invalidateQueries({ queryKey: ["wa-status"] }); refetch(); },
    onError: (e) => toastError(e instanceof Error ? e.message : "Error"),
  });

  const cfg = status ? STATE_CFG[status.state] : null;
  const StateIcon = cfg?.icon ?? Loader2;

  return (
    <section className="space-y-12">
      {/* Header amb estat */}
      <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-green-500 via-emerald-600 to-teal-700 px-24 py-18 shadow-card-md">
        <div className="absolute -top-12 -right-12 w-[140px] h-[140px] rounded-full bg-white/5 pointer-events-none" />
        <div className="relative flex items-center gap-14">
          <div className="w-[44px] h-[44px] rounded-card bg-white/15 backdrop-blur-sm flex items-center justify-center">
            <MessageCircle size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-[18px] font-bold text-white leading-tight">Bot de WhatsApp</h2>
            <p className="text-[12px] text-white/70 mt-2">Assistent IA per a consultes via WhatsApp</p>
          </div>
          {cfg && (
            <span className={`flex items-center gap-6 px-12 py-[5px] rounded-pill text-[12px] font-semibold border ${cfg.color}`}>
              <StateIcon size={12} className={status?.state === "CONNECTING" ? "animate-spin" : ""} />
              {cfg.label}
            </span>
          )}
        </div>
      </div>

      {/* Avís número dedicat */}
      <div className="flex items-start gap-12 bg-amber-50 border border-amber-200 rounded-card p-14">
        <AlertTriangle size={16} className="text-amber-600 flex-shrink-0 mt-[2px]" />
        <div className="text-[12px] text-amber-800 leading-relaxed">
          <span className="font-semibold">Important:</span> WhatsApp pot bloquejar números que detecti com a bots no oficials.
          Usa un <span className="font-semibold">número dedicat</span> (no el teu personal). El bot només respon a contactes de la
          whitelist en xats directes (no grups).
        </div>
      </div>

      {/* Info bot connectat */}
      {status?.state === "CONNECTED" && (
        <Card>
          <p className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary mb-8">Bot Actiu</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-12 text-[13px]">
            <div>
              <p className="text-[10px] uppercase tracking-wider font-semibold text-text-tertiary">Nom</p>
              <p className="text-text-primary mt-2">{status.botName || "—"}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-wider font-semibold text-text-tertiary">JID</p>
              <p className="text-text-primary mt-2 font-mono text-[12px]">{status.botJid || "—"}</p>
            </div>
          </div>
        </Card>
      )}

      {/* QR display */}
      {status?.state === "QR" && status.qrDataUrl && (
        <Card>
          <div className="flex flex-col items-center gap-12 py-8">
            <p className="text-[13px] font-medium text-text-primary text-center max-w-md">
              Obre <span className="font-semibold">WhatsApp → Configuració → Dispositius vinculats → Vincular un dispositiu</span> i escaneja aquest codi:
            </p>
            <div className="bg-white p-12 rounded-card border border-border shadow-card">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={status.qrDataUrl} alt="WhatsApp QR" className="w-[260px] h-[260px]" />
            </div>
            <p className="text-[11px] text-text-tertiary">El QR es regenera automàticament. Si caduca, reinicia la connexió.</p>
          </div>
        </Card>
      )}

      {/* Error */}
      {status?.lastError && (
        <div className="flex items-start gap-12 bg-red-50 border border-red-200 rounded-card p-14">
          <XCircle size={14} className="text-red-500 mt-[2px] flex-shrink-0" />
          <p className="text-[12px] text-red-700">{status.lastError}</p>
        </div>
      )}

      {/* Botons */}
      <div className="flex items-center gap-10 flex-wrap">
        {status?.state !== "CONNECTED" && status?.state !== "CONNECTING" && status?.state !== "QR" && (
          <Button size="sm" onClick={() => connectMut.mutate()} loading={connectMut.isPending}>
            <Power size={13} />
            Connectar (generar QR)
          </Button>
        )}
        {(status?.state === "CONNECTED" || status?.state === "QR" || status?.state === "CONNECTING") && (
          <Button size="sm" variant="secondary" onClick={() => disconnectMut.mutate()} loading={disconnectMut.isPending}>
            <PowerOff size={13} />
            Desconnectar
          </Button>
        )}
        <button onClick={() => refetch()} disabled={isLoading} className="flex items-center gap-6 text-[12px] text-text-secondary hover:text-text-primary px-10 py-6 rounded-small border border-border bg-surface hover:bg-background transition-colors disabled:opacity-50">
          <RefreshCw size={11} className={isLoading ? "animate-spin" : ""} />
          Refrescar
        </button>
      </div>
    </section>
  );
}

// ─── Contactes (whitelist) ────────────────────────────────────────────────────

function ContactsSection() {
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const [showForm, setShowForm] = useState(false);
  const [phone, setPhone] = useState("");
  const [nom, setNom] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ items: WAContact[] }>({
    queryKey: ["wa-contacts"],
    queryFn: async () => {
      const r = await fetch("/api/whatsapp/contacts");
      if (!r.ok) throw new Error("Error");
      return r.json();
    },
  });

  const createMut = useMutation({
    mutationFn: (body: { phone: string; nom: string; notes: string }) =>
      fetch("/api/whatsapp/contacts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.ok ? r.json() : Promise.reject(r.json())),
    onSuccess: () => { toastSuccess("Contacte afegit"); setPhone(""); setNom(""); setNotes(""); setShowForm(false); qc.invalidateQueries({ queryKey: ["wa-contacts"] }); },
    onError: () => toastError("Error afegint contacte"),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, autoritzat }: { id: string; autoritzat: boolean }) =>
      fetch(`/api/whatsapp/contacts/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ autoritzat }) }).then((r) => r.json()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["wa-contacts"] }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => fetch(`/api/whatsapp/contacts/${id}`, { method: "DELETE" }).then((r) => r.json()),
    onSuccess: () => { toastSuccess("Contacte eliminat"); setConfirmDelete(null); qc.invalidateQueries({ queryKey: ["wa-contacts"] }); },
  });

  return (
    <section>
      <div className="flex items-center justify-between mb-12">
        <div>
          <p className="text-section-label uppercase text-text-tertiary">Whitelist de contactes</p>
          <p className="text-[12px] text-text-secondary mt-2">Només aquests números rebran resposta del bot.</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setShowForm(!showForm)}>
          <Plus size={12} />
          Afegir
        </Button>
      </div>

      {showForm && (
        <Card className="mb-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-10">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Telèfon (amb prefix internacional)</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+34666123456"
                className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
              />
              <p className="text-[10px] text-text-tertiary mt-3">Sense espais ni guions. S&apos;hi afegirà el sufix @s.whatsapp.net automàticament.</p>
            </div>
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Nom</label>
              <input
                type="text"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Joan Pou"
                className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
              />
            </div>
          </div>
          <div className="mt-10">
            <label className="text-[10px] font-bold uppercase tracking-wider text-text-tertiary block mb-4">Notes (opcional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Càrrec, vinculació, etc."
              className="w-full px-10 py-7 bg-background border border-border rounded-small text-[13px] outline-none focus:border-brand"
            />
          </div>
          <div className="flex items-center gap-8 mt-12">
            <Button size="sm" onClick={() => createMut.mutate({ phone, nom, notes })} loading={createMut.isPending} disabled={!phone.trim() || !nom.trim()}>
              Crear
            </Button>
            <button onClick={() => { setShowForm(false); setPhone(""); setNom(""); setNotes(""); }} className="text-[12px] text-text-secondary hover:text-text-primary">
              Cancel·lar
            </button>
          </div>
        </Card>
      )}

      {isLoading ? (
        <p className="text-[13px] text-text-tertiary">Carregant...</p>
      ) : !data?.items?.length ? (
        <Card>
          <p className="text-[13px] text-text-tertiary text-center py-16">
            Cap contacte autoritzat. Afegeix números per permetre que el bot els respongui.
          </p>
        </Card>
      ) : (
        <div className="space-y-6">
          {data.items.map((c) => (
            <div key={c.id} className="flex items-center gap-12 px-12 py-10 bg-surface border border-border rounded-card">
              <div className={`w-[32px] h-[32px] rounded-card flex items-center justify-center flex-shrink-0 ${c.autoritzat ? "bg-green-50 text-green-600" : "bg-background text-text-tertiary"}`}>
                <Phone size={13} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-text-primary">{c.nom}</p>
                <p className="text-[11px] text-text-tertiary font-mono truncate">{c.jid.replace("@s.whatsapp.net", "")}</p>
                {c.notes && <p className="text-[11px] text-text-secondary mt-2">{c.notes}</p>}
              </div>
              <button
                onClick={() => toggleMut.mutate({ id: c.id, autoritzat: !c.autoritzat })}
                className={`text-[10px] px-8 py-[3px] rounded-pill font-semibold border transition-colors ${
                  c.autoritzat ? "border-green-200 text-green-700 bg-green-50 hover:bg-green-100" : "border-border text-text-tertiary bg-background hover:bg-surface"
                }`}
              >
                {c.autoritzat ? "Autoritzat" : "Bloquejat"}
              </button>
              {confirmDelete === c.id ? (
                <div className="flex items-center gap-4">
                  <button onClick={() => deleteMut.mutate(c.id)} disabled={deleteMut.isPending} className="text-[11px] px-8 py-[3px] rounded-pill bg-red-500 text-white font-medium">Sí</button>
                  <button onClick={() => setConfirmDelete(null)} className="text-[11px] px-8 py-[3px] text-text-secondary">No</button>
                </div>
              ) : (
                <button onClick={() => setConfirmDelete(c.id)} className="text-red-400 hover:text-red-600">
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Historial de missatges ───────────────────────────────────────────────────

function MessagesSection() {
  const [filter, setFilter] = useState<"all" | "INCOMING" | "OUTGOING">("all");

  const { data, isLoading, refetch, isFetching } = useQuery<{ items: WAMessage[] }>({
    queryKey: ["wa-messages"],
    queryFn: async () => {
      const r = await fetch("/api/whatsapp/messages?limit=100");
      if (!r.ok) throw new Error("Error");
      return r.json();
    },
    refetchInterval: 15000,
  });

  const items = (data?.items || []).filter((m) => filter === "all" || m.direccio === filter);

  return (
    <section>
      <div className="flex items-center justify-between mb-12">
        <div>
          <p className="text-section-label uppercase text-text-tertiary">Historial de missatges</p>
          <p className="text-[12px] text-text-secondary mt-2">Últims 100 missatges (entrants i sortints).</p>
        </div>
        <button onClick={() => refetch()} disabled={isFetching} className="flex items-center gap-4 text-[11px] text-text-tertiary hover:text-text-primary px-8 py-4 rounded-small border border-border bg-surface disabled:opacity-50">
          <RefreshCw size={10} className={isFetching ? "animate-spin" : ""} />
          Refrescar
        </button>
      </div>

      <div className="flex gap-6 mb-12">
        {[
          { v: "all", label: "Tots" },
          { v: "INCOMING", label: "Entrants" },
          { v: "OUTGOING", label: "Sortints" },
        ].map((o) => (
          <button
            key={o.v}
            onClick={() => setFilter(o.v as "all" | "INCOMING" | "OUTGOING")}
            className={`px-10 py-4 rounded-pill text-[11px] font-medium border transition-all ${
              filter === o.v ? "bg-brand text-white border-brand" : "bg-surface border-border text-text-secondary hover:border-text-tertiary"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p className="text-[13px] text-text-tertiary">Carregant...</p>
      ) : items.length === 0 ? (
        <Card>
          <p className="text-[13px] text-text-tertiary text-center py-16">Cap missatge encara.</p>
        </Card>
      ) : (
        <div className="space-y-8">
          {items.map((m) => {
            const isIn = m.direccio === "INCOMING";
            const modeCfg = m.mode ? MODE_LABELS[m.mode] : null;
            return (
              <div key={m.id} className={`px-12 py-10 rounded-card border ${isIn ? "bg-surface border-border" : "bg-brand-light/30 border-brand/20"}`}>
                <div className="flex items-center gap-6 mb-6 flex-wrap">
                  {isIn ? (
                    <ArrowDown size={11} className="text-blue-500 flex-shrink-0" />
                  ) : (
                    <ArrowUp size={11} className="text-brand flex-shrink-0" />
                  )}
                  <span className="text-[12px] font-semibold text-text-primary">{m.contactName || m.jid.replace("@s.whatsapp.net", "")}</span>
                  <span className="text-[10px] text-text-tertiary font-mono">{m.jid.replace("@s.whatsapp.net", "")}</span>
                  {modeCfg && (
                    <span className={`text-[10px] font-semibold px-7 py-[2px] rounded-pill border ${modeCfg.color}`}>
                      {modeCfg.label}
                    </span>
                  )}
                  <span className="text-[10px] text-text-tertiary ml-auto">
                    {new Date(m.createdAt).toLocaleString("ca-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <p className="text-[13px] text-text-primary whitespace-pre-wrap leading-relaxed">{m.text}</p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
