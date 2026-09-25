"use client";

import { useEffect, useState } from "react";
import { Plug, Plus, Trash2, Copy, Check, AlertTriangle, KeyRound, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

interface McpKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

interface OAuthGrant {
  id: string;
  createdAt: string;
  accessTokenExpiresAt: string;
  refreshTokenExpiresAt: string | null;
  client: { id: string; clientName: string | null };
}

function formatDate(iso: string | null): string {
  if (!iso) return "Mai";
  return new Date(iso).toLocaleString("ca-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function ComptesMcpPage() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [keys, setKeys] = useState<McpKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [mcpUrl, setMcpUrl] = useState("");
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(true);
  const [confirmRevokeGrant, setConfirmRevokeGrant] = useState<string | null>(null);

  useEffect(() => {
    setMcpUrl(`${window.location.origin}/api/mcp`);
    loadKeys();
    loadGrants();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadKeys() {
    setLoading(true);
    try {
      const res = await fetch("/api/me/mcp-keys");
      if (res.ok) setKeys(await res.json());
    } catch {
      toastError("Error carregant les claus");
    } finally {
      setLoading(false);
    }
  }

  async function loadGrants() {
    setGrantsLoading(true);
    try {
      const res = await fetch("/api/me/mcp-oauth-grants");
      if (res.ok) setGrants(await res.json());
    } catch {
      toastError("Error carregant les aplicacions autoritzades");
    } finally {
      setGrantsLoading(false);
    }
  }

  async function handleRevokeGrant(id: string) {
    try {
      const res = await fetch(`/api/me/mcp-oauth-grants/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error revocant l'accés");
      setConfirmRevokeGrant(null);
      await loadGrants();
      toastSuccess("Accés revocat");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error revocant l'accés");
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setNewKey(null);
    try {
      const res = await fetch("/api/me/mcp-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error creant la clau");
      setNewKey(data.key);
      setName("");
      await loadKeys();
      toastSuccess("Clau creada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error creant la clau");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(id: string) {
    try {
      const res = await fetch(`/api/me/mcp-keys/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Error revocant la clau");
      setConfirmRevoke(null);
      await loadKeys();
      toastSuccess("Clau revocada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error revocant la clau");
    }
  }

  function copyKey() {
    if (!newKey) return;
    navigator.clipboard.writeText(newKey).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  const activeKeys = keys.filter((k) => !k.revokedAt);
  const revokedKeys = keys.filter((k) => k.revokedAt);

  return (
    <div className="max-w-2xl space-y-24">
      <div>
        <h1 className="text-page-title flex items-center gap-10">
          <Plug size={20} className="text-brand" />
          MCP — Accés extern per IA
        </h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Connecta Claude (Desktop o Code) directament al corpus d&apos;intervencions i propostes de
          resolució. Les claus generades aquí actuen en només lectura, en el teu nom, i queden registrades
          a l&apos;auditoria de Clio.
        </p>
      </div>

      {/* Clau acabada de crear */}
      {newKey && (
        <Card className="border-amber-300 bg-amber-50">
          <div className="flex items-start gap-10">
            <AlertTriangle size={16} className="text-amber-600 mt-2 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-amber-800">
                Copia la clau ara — no la tornaràs a veure
              </p>
              <div className="mt-8 flex items-center gap-8">
                <code className="flex-1 min-w-0 truncate text-[12px] bg-white border border-amber-200 rounded-small px-10 py-8 font-mono">
                  {newKey}
                </code>
                <Button size="sm" variant="secondary" onClick={copyKey}>
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                  {copied ? "Copiat" : "Copiar"}
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Crear nova clau */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Nova clau</p>
        <Card>
          <form onSubmit={handleCreate} className="flex items-end gap-10">
            <div className="flex-1">
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="p.ex. Claude Desktop — programa electoral"
                required
                maxLength={100}
                className="w-full px-8 py-6 bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary"
              />
            </div>
            <Button type="submit" size="sm" loading={creating} disabled={!name.trim()}>
              <Plus size={13} />
              Crear clau
            </Button>
          </form>
        </Card>
      </section>

      {/* Llista de claus */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Claus actives</p>
        {loading ? (
          <div className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />
        ) : activeKeys.length === 0 ? (
          <p className="text-[13px] text-text-tertiary">Encara no tens cap clau activa.</p>
        ) : (
          <div className="space-y-8">
            {activeKeys.map((k) => (
              <Card key={k.id}>
                <div className="flex items-center justify-between gap-12">
                  <div className="flex items-center gap-12 min-w-0">
                    <div className="w-[32px] h-[32px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                      <KeyRound size={15} className="text-text-tertiary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-text-primary truncate">{k.name}</p>
                      <p className="text-[11px] text-text-tertiary font-mono">
                        {k.keyPrefix}… · creada {formatDate(k.createdAt)} · últim ús: {formatDate(k.lastUsedAt)}
                      </p>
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

        {revokedKeys.length > 0 && (
          <div className="mt-12 space-y-8">
            <p className="text-[11px] text-text-tertiary uppercase tracking-wide">Revocades</p>
            {revokedKeys.map((k) => (
              <div key={k.id} className="text-[12px] text-text-tertiary px-4 py-2 opacity-60">
                {k.name} — revocada {formatDate(k.revokedAt)}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Aplicacions autoritzades via OAuth (claude.ai web, etc.) */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Aplicacions autoritzades (OAuth)</p>
        {grantsLoading ? (
          <div className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />
        ) : grants.length === 0 ? (
          <p className="text-[13px] text-text-tertiary">Cap aplicació autoritzada per OAuth (p.ex. claude.ai web).</p>
        ) : (
          <div className="space-y-8">
            {grants.map((g) => (
              <Card key={g.id}>
                <div className="flex items-center justify-between gap-12">
                  <div className="flex items-center gap-12 min-w-0">
                    <div className="w-[32px] h-[32px] rounded-full bg-background border border-border flex items-center justify-center shrink-0">
                      <ShieldCheck size={15} className="text-text-tertiary" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-text-primary truncate">{g.client.clientName || "Aplicació OAuth"}</p>
                      <p className="text-[11px] text-text-tertiary font-mono">
                        autoritzada {formatDate(g.createdAt)}
                      </p>
                    </div>
                  </div>
                  {confirmRevokeGrant === g.id ? (
                    <div className="flex items-center gap-6 shrink-0">
                      <button onClick={() => handleRevokeGrant(g.id)} className="text-[12px] text-red-500 font-medium hover:text-red-600 px-10 py-6 rounded-small border border-red-200">
                        Confirmar
                      </button>
                      <button onClick={() => setConfirmRevokeGrant(null)} className="text-[12px] text-text-tertiary px-10 py-6">
                        Cancel·lar
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setConfirmRevokeGrant(g.id)}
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

      {/* Instruccions de connexió */}
      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Connectar a Claude</p>
        <Card>
          <p className="text-[13px] text-text-secondary mb-10">
            Aquest MCP és de només lectura: permet cercar i llegir intervencions, propostes i la
            Base de Coneixement, mai escriure-hi.
          </p>

          <p className="text-[12px] font-semibold text-text-primary mb-4">Claude Code (recomanat)</p>
          <pre className="text-[11px] bg-background border border-border rounded-small p-12 overflow-x-auto font-mono mb-12">
{`claude mcp add --transport http clio \\
  ${mcpUrl} \\
  --header "Authorization: Bearer <LA_TEVA_CLAU>"`}
          </pre>

          <p className="text-[12px] font-semibold text-text-primary mb-4">Claude Desktop</p>
          <p className="text-[12px] text-text-secondary mb-6">
            Afegeix-ho a la configuració amb el pont{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">mcp-remote</code>:
          </p>
          <pre className="text-[11px] bg-background border border-border rounded-small p-12 overflow-x-auto font-mono">
{`{
  "mcpServers": {
    "clio": {
      "command": "npx",
      "args": [
        "mcp-remote",
        "${mcpUrl}",
        "--header",
        "Authorization: Bearer <LA_TEVA_CLAU>"
      ]
    }
  }
}`}
          </pre>

          <p className="text-[12px] text-text-tertiary mt-10">
            Substitueix <code className="bg-background border border-border rounded-small px-4 py-1">&lt;LA_TEVA_CLAU&gt;</code> per
            la clau que has copiat en crear-la. Un cop connectat, Claude tindrà les eines{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">cerca_intervencions</code>,{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">cerca_base_coneixement</code>,{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">obtenir_document</code> i{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">llistar_temes</code> per
            treballar sobre el corpus del partit. Amb el permís de Drive, també té{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">cerca_arxius</code> (cerca de fitxers per paraula exacta i per significat),{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">llistar_carpeta</code> (navegar per carpetes: Drive propi, Espai Comú i compartits amb tu) i{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">obtenir_document</code> amb docType{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">drive_node</code> per llegir el text d&apos;un fitxer per pàgines
            (paràmetre <code className="bg-background border border-border rounded-small px-4 py-1">offset</code>). Només veu els fitxers als quals tens accés.
          </p>

          <p className="text-[12px] font-semibold text-text-primary mb-4 mt-12">claude.ai (navegador)</p>
          <p className="text-[12px] text-text-secondary">
            A Configuració → Connectors, afegeix un connector personalitzat amb la URL{" "}
            <code className="bg-background border border-border rounded-small px-4 py-1">{mcpUrl}</code>.
            El descobriment, registre i inici de sessió OAuth són automàtics — claude.ai et
            redirigirà a Clio per iniciar sessió (si cal) i confirmar l&apos;autorització. No cal
            cap clau manual; l&apos;aplicació autoritzada apareixerà a la secció de dalt, des d&apos;on
            la pots revocar en qualsevol moment.
          </p>
        </Card>
      </section>
    </div>
  );
}
