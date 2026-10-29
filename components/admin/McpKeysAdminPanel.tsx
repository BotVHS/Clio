"use client";

import { useEffect, useState } from "react";
import { KeyRound, Trash2, ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";

interface AdminMcpKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  resum: string;
  user: { id: string; name: string; email: string };
}

function formatDate(iso: string | null): string {
  if (!iso) return "Mai";
  return new Date(iso).toLocaleString("ca-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function McpKeysAdminPanel() {
  const [keys, setKeys] = useState<AdminMcpKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/mcp-keys");
      if (res.ok) setKeys(await res.json());
    } catch {
      setError("Error carregant les claus MCP");
    } finally {
      setLoading(false);
    }
  }

  async function handleRevoke(id: string) {
    try {
      const res = await fetch(`/api/admin/mcp-keys/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error revocant");
      setConfirmRevoke(null);
      await load();
    } catch {
      setError("Error revocant la clau");
    }
  }

  const active = keys.filter((k) => !k.revokedAt);

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-4 flex items-center gap-6">
        <ShieldAlert size={12} /> SUPERVISIÓ DE CLAUS MCP
      </p>
      <p className="text-[13px] text-text-secondary mb-12">
        Totes les claus API que permeten a clients externs (Claude Desktop/Code) consultar el corpus
        d&apos;intervencions i propostes en només lectura, en nom de cada usuari.
      </p>

      {error && <p className="text-[12px] text-red-500 mb-8">{error}</p>}

      {loading ? (
        <div className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />
      ) : active.length === 0 ? (
        <p className="text-[13px] text-text-tertiary">Cap clau activa a tot el sistema.</p>
      ) : (
        <div className="space-y-8">
          {active.map((k) => (
            <Card key={k.id}>
              <div className="flex items-center justify-between gap-12">
                <div className="flex items-center gap-12 min-w-0">
                  <div className="w-[32px] h-[32px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                    <KeyRound size={15} className="text-text-tertiary" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-text-primary truncate">
                      {k.name} <span className="text-text-tertiary font-normal">— {k.user.name}</span>
                    </p>
                    <p className="text-[11px] text-text-tertiary font-mono truncate">
                      {k.user.email} · {k.keyPrefix}… · creada {formatDate(k.createdAt)} · últim ús: {formatDate(k.lastUsedAt)}
                      {k.expiresAt ? ` · caduca ${formatDate(k.expiresAt)}` : ""}
                    </p>
                    <p className="text-[11px] text-text-secondary truncate">Permisos: {k.resum}</p>
                  </div>
                </div>
                {confirmRevoke === k.id ? (
                  <div className="flex items-center gap-6 shrink-0">
                    <button onClick={() => handleRevoke(k.id)} className="text-[12px] text-red-500 font-medium hover:text-red-600 px-10 py-6 rounded-small border border-red-200">
                      Confirmar
                    </button>
                    <button onClick={() => setConfirmRevoke(null)} className="text-[12px] text-text-tertiary px-10 py-6">
                      Cancel·lar
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmRevoke(k.id)}
                    className="flex items-center gap-6 text-[12px] px-10 py-6 rounded-small border border-border text-text-secondary hover:text-red-500 hover:border-red-300 transition-colors shrink-0"
                  >
                    <Trash2 size={13} /> Revocar
                  </button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
