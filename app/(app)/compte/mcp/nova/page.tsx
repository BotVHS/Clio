"use client";

/**
 * Crear una clau MCP pas a pas: nom i caducitat, PERMISOS (àmbits, nivell,
 * municipis) i, un cop creada, la clau (es mostra una sola vegada) amb les
 * instruccions de connexió.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Copy, Check, AlertTriangle, ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { SelectorPermisosMcp, ajustarAlCataleg, validarSeleccio } from "@/components/mcp/SelectorPermisosMcp";
import { useCatalegMcp } from "@/components/mcp/useCatalegMcp";
import { InstruccionsConnexio } from "@/components/mcp/InstruccionsConnexio";
import { CADUCITATS } from "@/components/mcp/caducitats";
import type { PermisosMcp } from "@/lib/mcp-permisos";

const INPUT = "w-full px-10 min-h-[36px] bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary focus-visible:ring-2 focus-visible:ring-brand/30";

export default function NovaClauMcpPage() {
  const router = useRouter();
  const { error: toastError, success: toastSuccess } = useToast();
  const { cataleg, error } = useCatalegMcp();
  const [nom, setNom] = useState("");
  const [caducitat, setCaducitat] = useState(90);
  const [permisos, setPermisos] = useState<PermisosMcp | null>(null);
  const [creant, setCreant] = useState(false);
  const [creada, setCreada] = useState<{ key: string; name: string; resum: string } | null>(null);
  const [copiat, setCopiat] = useState(false);

  // Per defecte, només lectura: el més segur
  useEffect(() => {
    if (cataleg && !permisos) setPermisos(ajustarAlCataleg(cataleg.plantilles.find((p) => p.id === "lectura")!.permisos, cataleg));
  }, [cataleg, permisos]);

  const errorSeleccio = permisos ? validarSeleccio(permisos) : null;

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!permisos || errorSeleccio || !nom.trim()) return;
    setCreant(true);
    try {
      const res = await fetch("/api/me/mcp-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nom.trim(), permisos, caducitatDies: caducitat || null }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Error creant la clau");
      setCreada({ key: d.key, name: d.name, resum: d.resum });
      toastSuccess("Clau creada");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toastError(err instanceof Error ? err.message : "Error creant la clau");
    } finally {
      setCreant(false);
    }
  }

  function copia() {
    if (!creada) return;
    navigator.clipboard.writeText(creada.key).then(() => {
      setCopiat(true);
      setTimeout(() => setCopiat(false), 2000);
    });
  }

  if (creada) {
    return (
      <div className="max-w-3xl space-y-20">
        <Link href="/compte/mcp" className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary">
          <ArrowLeft size={14} aria-hidden /> Claus i accessos MCP
        </Link>
        <Card className="border-amber-300 bg-amber-50">
          <div className="flex items-start gap-10">
            <AlertTriangle size={16} className="text-amber-600 mt-2 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-semibold text-amber-900">«{creada.name}» creada. Copia la clau ara: no la tornaràs a veure</p>
              <p className="text-[12px] text-amber-800 mt-2">Permisos: {creada.resum}</p>
              <div className="mt-10 flex items-center gap-8">
                <code className="flex-1 min-w-0 truncate text-[12px] bg-white border border-amber-200 rounded-small px-10 py-8 font-mono">{creada.key}</code>
                <Button size="sm" variant="secondary" onClick={copia}>
                  {copiat ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
                  {copiat ? "Copiada" : "Copiar"}
                </Button>
              </div>
            </div>
          </div>
        </Card>
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">Connectar a Claude</p>
          <Card>
            <InstruccionsConnexio clau={creada.key} />
          </Card>
        </section>
        <div className="flex gap-8">
          <Button onClick={() => router.push("/compte/mcp")}>Fet</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={crear} className="max-w-3xl space-y-24">
      <div>
        <Link href="/compte/mcp" className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary">
          <ArrowLeft size={14} aria-hidden /> Claus i accessos MCP
        </Link>
        <h1 className="text-page-title flex items-center gap-10 mt-6">
          <KeyRound size={20} className="text-brand" aria-hidden />
          Nova clau MCP
        </h1>
        <p className="text-[13px] text-text-secondary mt-6">
          Tria exactament què podrà fer la IA amb aquesta clau. Mai podrà fer més del que tu pots fer a Clio, i cada crida queda a l&apos;auditoria.
        </p>
      </div>

      <section className="space-y-12">
        <p className="text-section-label uppercase text-text-tertiary">1 · Identificació</p>
        <Card className="grid gap-12 sm:grid-cols-[1fr_200px]">
          <div>
            <label htmlFor="mcp-nom" className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
            <input id="mcp-nom" type="text" value={nom} onChange={(e) => setNom(e.target.value)} placeholder="p. ex. Claude Desktop — decrets de Vic" required maxLength={100} className={INPUT} />
          </div>
          <div>
            <label htmlFor="mcp-caducitat" className="text-section-label uppercase text-text-tertiary block mb-4">Caducitat</label>
            <select id="mcp-caducitat" value={caducitat} onChange={(e) => setCaducitat(Number(e.target.value))} className={INPUT}>
              {CADUCITATS.map((c) => (
                <option key={c.dies} value={c.dies}>{c.label}</option>
              ))}
            </select>
          </div>
        </Card>
      </section>

      <section className="space-y-12">
        <p className="text-section-label uppercase text-text-tertiary">2 · Permisos</p>
        {error ? (
          <Card><p className="text-[13px] text-red-600">{error}</p></Card>
        ) : !cataleg || !permisos ? (
          <div className="space-y-8" aria-busy="true">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-[52px] bg-surface border border-border rounded-card animate-pulse" />)}
          </div>
        ) : (
          <SelectorPermisosMcp cataleg={cataleg} value={permisos} onChange={setPermisos} />
        )}
      </section>

      <div className="flex flex-wrap items-center gap-10 border-t border-border pt-16">
        <Button type="submit" loading={creant} disabled={!nom.trim() || !permisos || !!errorSeleccio}>
          <ShieldCheck size={14} aria-hidden /> Crear la clau
        </Button>
        <Link href="/compte/mcp" className="text-[13px] text-text-secondary hover:text-text-primary px-8">Cancel·lar</Link>
        {errorSeleccio && <p className="text-[12px] text-amber-800" role="alert">{errorSeleccio}</p>}
      </div>
    </form>
  );
}
