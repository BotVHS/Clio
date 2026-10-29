"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plug, Plus, KeyRound, ShieldCheck, ChevronRight, Clock, Pencil, Eye } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { InstruccionsConnexio } from "@/components/mcp/InstruccionsConnexio";
import type { PermisosMcp } from "@/lib/mcp-permisos";

interface McpKey {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  caducada: boolean;
  permisos: PermisosMcp;
  complet: boolean;
  anterior: boolean;
  resum: string;
}

interface OAuthGrant {
  id: string;
  createdAt: string;
  client: { id: string; clientName: string | null };
  permisos: PermisosMcp;
  complet: boolean;
  resum: string;
}

function formatDate(iso: string | null): string {
  if (!iso) return "mai";
  return new Date(iso).toLocaleString("ca-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function Etiqueta({ children, to }: { children: React.ReactNode; to: "escriptura" | "lectura" | "avis" | "neutre" }) {
  const cls = {
    escriptura: "bg-amber-50 text-amber-800",
    lectura: "bg-brand-light text-brand",
    avis: "bg-red-50 text-red-700",
    neutre: "bg-background text-text-secondary border border-border",
  }[to];
  return <span className={`inline-flex items-center gap-4 rounded-pill px-8 py-[2px] text-[10px] font-semibold ${cls}`}>{children}</span>;
}

function EtiquetesPermisos({ p, complet }: { p: PermisosMcp; complet: boolean }) {
  const escriu = Object.values(p.ambits).includes("ESCRIPTURA");
  return (
    <span className="flex flex-wrap gap-4">
      {complet ? <Etiqueta to="escriptura"><Pencil size={9} aria-hidden /> Accés complet</Etiqueta> : escriu ? <Etiqueta to="escriptura"><Pencil size={9} aria-hidden /> Amb escriptura</Etiqueta> : <Etiqueta to="lectura"><Eye size={9} aria-hidden /> Només lectura</Etiqueta>}
      {p.municipis && <Etiqueta to="neutre">{p.municipis.length === 1 ? p.municipis[0] : `${p.municipis.length} municipis`}</Etiqueta>}
    </span>
  );
}

function FilaEnllac({ href, icona, titol, detall, etiquetes }: { href: string; icona: React.ReactNode; titol: string; detall: string; etiquetes: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-12 bg-surface border border-border rounded-card px-14 py-12 shadow-card hover:border-text-tertiary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
    >
      <span className="w-[32px] h-[32px] rounded-full bg-background border border-border flex items-center justify-center shrink-0" aria-hidden>
        {icona}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-6">
          <span className="text-[13px] font-medium text-text-primary truncate">{titol}</span>
          {etiquetes}
        </span>
        <span className="block text-[11px] text-text-tertiary mt-2 truncate">{detall}</span>
      </span>
      <span className="hidden sm:inline text-[12px] text-text-secondary">Permisos</span>
      <ChevronRight size={15} className="text-text-tertiary shrink-0" aria-hidden />
    </Link>
  );
}

export default function ComptesMcpPage() {
  const { error: toastError } = useToast();
  const [keys, setKeys] = useState<McpKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [grantsLoading, setGrantsLoading] = useState(true);

  useEffect(() => {
    fetch("/api/me/mcp-keys")
      .then((r) => (r.ok ? r.json() : []))
      .then(setKeys)
      .catch(() => toastError("Error carregant les claus"))
      .finally(() => setLoading(false));
    fetch("/api/me/mcp-oauth-grants")
      .then((r) => (r.ok ? r.json() : []))
      .then(setGrants)
      .catch(() => toastError("Error carregant les aplicacions autoritzades"))
      .finally(() => setGrantsLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const actives = keys.filter((k) => !k.revokedAt);
  const revocades = keys.filter((k) => k.revokedAt);

  return (
    <div className="max-w-2xl space-y-24">
      <div className="flex flex-col sm:flex-row sm:items-start gap-12">
        <div className="flex-1">
          <h1 className="text-page-title flex items-center gap-10">
            <Plug size={20} className="text-brand" aria-hidden />
            MCP — Accés extern per IA
          </h1>
          <p className="text-[13px] text-text-secondary mt-6">
            Connecta Claude (Code, Desktop o claude.ai) a Clio. Cada clau i cada aplicació autoritzada té els seus PERMISOS: quins àmbits pot
            llegir o modificar i de quins municipis. Mai poden fer més del que tu pots fer, i cada crida queda a l&apos;auditoria.
          </p>
        </div>
        <Link
          href="/compte/mcp/nova"
          className="inline-flex items-center justify-center gap-6 shrink-0 bg-brand text-white font-medium text-[13px] rounded-small px-14 min-h-[36px] hover:bg-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <Plus size={14} aria-hidden /> Nova clau
        </Link>
      </div>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Claus actives</p>
        {loading ? (
          <div className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />
        ) : actives.length === 0 ? (
          <Card>
            <p className="text-[13px] text-text-secondary">Encara no tens cap clau activa.</p>
            <Link href="/compte/mcp/nova" className="inline-flex items-center gap-4 mt-6 text-[13px] font-medium text-brand hover:underline">
              <Plus size={13} aria-hidden /> Crea&apos;n una i tria&apos;n els permisos
            </Link>
          </Card>
        ) : (
          <div className="space-y-8">
            {actives.map((k) => (
              <FilaEnllac
                key={k.id}
                href={`/compte/mcp/claus/${k.id}`}
                icona={<KeyRound size={15} className="text-text-tertiary" />}
                titol={k.name}
                detall={`${k.keyPrefix}… · ${k.resum} · últim ús ${formatDate(k.lastUsedAt)}${k.expiresAt ? ` · ${k.caducada ? "caducada" : `caduca ${formatDate(k.expiresAt)}`}` : ""}`}
                etiquetes={
                  <>
                    <EtiquetesPermisos p={k.permisos} complet={k.complet} />
                    {k.caducada && <Etiqueta to="avis"><Clock size={9} aria-hidden /> Caducada</Etiqueta>}
                    {k.anterior && <Etiqueta to="neutre">Sense restringir</Etiqueta>}
                  </>
                }
              />
            ))}
          </div>
        )}
        {revocades.length > 0 && (
          <details className="mt-12">
            <summary className="text-[11px] text-text-tertiary uppercase tracking-wide cursor-pointer">Revocades ({revocades.length})</summary>
            <ul className="mt-6 space-y-2">
              {revocades.map((k) => (
                <li key={k.id} className="text-[12px] text-text-tertiary px-4">{k.name} — revocada {formatDate(k.revokedAt)}</li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Aplicacions autoritzades (OAuth)</p>
        {grantsLoading ? (
          <div className="h-[64px] bg-surface border border-border rounded-card animate-pulse" />
        ) : grants.length === 0 ? (
          <p className="text-[13px] text-text-tertiary">Cap aplicació autoritzada per OAuth (p. ex. claude.ai web).</p>
        ) : (
          <div className="space-y-8">
            {grants.map((g) => (
              <FilaEnllac
                key={g.id}
                href={`/compte/mcp/oauth/${g.id}`}
                icona={<ShieldCheck size={15} className="text-text-tertiary" />}
                titol={g.client.clientName || "Aplicació OAuth"}
                detall={`${g.resum} · autoritzada ${formatDate(g.createdAt)}`}
                etiquetes={<EtiquetesPermisos p={g.permisos} complet={g.complet} />}
              />
            ))}
          </div>
        )}
      </section>

      <section>
        <p className="text-section-label uppercase text-text-tertiary mb-12">Connectar a Claude</p>
        <Card>
          <InstruccionsConnexio />
        </Card>
      </section>
    </div>
  );
}
