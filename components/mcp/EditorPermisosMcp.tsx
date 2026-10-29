"use client";

/**
 * Edició dels permisos d'una clau MCP (`tipus: "clau"`: també nom i caducitat)
 * o d'un accés OAuth (`tipus: "oauth"`). Els canvis s'apliquen a la següent
 * petició de la IA.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, ShieldCheck, Trash2, Info } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { SelectorPermisosMcp, ajustarAlCataleg, validarSeleccio } from "./SelectorPermisosMcp";
import { useCatalegMcp } from "./useCatalegMcp";
import { CADUCITATS } from "./caducitats";
import type { PermisosMcp } from "@/lib/mcp-permisos";

interface Clau {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  expiresAt: string | null;
  caducada: boolean;
  permisos: PermisosMcp;
  anterior: boolean;
  resum: string;
}

interface AccesOAuth {
  id: string;
  createdAt: string;
  client: { clientName: string | null };
  permisos: PermisosMcp;
  resum: string;
}

const INPUT = "w-full px-10 min-h-[36px] bg-background border border-border rounded-small text-[13px] outline-none focus:border-text-primary focus-visible:ring-2 focus-visible:ring-brand/30";

const data = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("ca-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Mai";

export function EditorPermisosMcp({ tipus, id }: { tipus: "clau" | "oauth"; id: string }) {
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();
  const { cataleg, error: errorCataleg } = useCatalegMcp();
  const [element, setElement] = useState<Clau | AccesOAuth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nom, setNom] = useState("");
  const [caducitat, setCaducitat] = useState<number | null>(null);
  const [permisos, setPermisos] = useState<PermisosMcp | null>(null);
  const [desant, setDesant] = useState(false);
  const [confirmaRevocar, setConfirmaRevocar] = useState(false);

  const base = tipus === "clau" ? "/api/me/mcp-keys" : "/api/me/mcp-oauth-grants";

  useEffect(() => {
    let viu = true;
    const url = tipus === "clau" ? `${base}/${encodeURIComponent(id)}` : base;
    fetch(url)
      .then(async (r) => {
        const d = await r.json().catch(() => null);
        if (!r.ok) throw new Error(d?.error || "No s'ha trobat");
        const x = tipus === "clau" ? (d as Clau) : (d as AccesOAuth[]).find((g) => g.id === id);
        if (!x) throw new Error("Aquest accés ja no existeix o s'ha revocat");
        return x;
      })
      .then((x) => {
        if (!viu) return;
        setElement(x);
        if (tipus === "clau") setNom((x as Clau).name);
      })
      .catch((e: unknown) => viu && setError(e instanceof Error ? e.message : "Error"));
    return () => {
      viu = false;
    };
  }, [tipus, id, base]);

  useEffect(() => {
    if (cataleg && element && !permisos) setPermisos(ajustarAlCataleg(element.permisos, cataleg));
  }, [cataleg, element, permisos]);

  const clau = tipus === "clau" ? (element as Clau | null) : null;
  const errorSeleccio = permisos ? validarSeleccio(permisos) : null;
  const canvis = useMemo(() => {
    if (!element || !permisos) return false;
    const clauP = (p: PermisosMcp) => JSON.stringify({ a: Object.entries(p.ambits).sort(), m: p.municipis ? [...p.municipis].sort() : null });
    return clauP(permisos) !== clauP(element.permisos) || (clau && nom.trim() !== clau.name) || caducitat !== null;
  }, [element, permisos, clau, nom, caducitat]);

  async function desa() {
    if (!permisos || errorSeleccio) return;
    setDesant(true);
    try {
      const body: Record<string, unknown> = { permisos };
      if (clau) {
        if (nom.trim() !== clau.name) body.name = nom.trim();
        if (caducitat !== null) body.caducitatDies = caducitat || null;
      }
      const res = await fetch(`${base}/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Error desant els permisos");
      setElement(d);
      setPermisos(null);
      setCaducitat(null);
      toastSuccess("Permisos desats: s'apliquen a la següent petició de la IA");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error desant els permisos");
    } finally {
      setDesant(false);
    }
  }

  async function revoca() {
    try {
      const res = await fetch(`${base}/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("No s'ha pogut revocar");
      toastSuccess(tipus === "clau" ? "Clau revocada" : "Accés revocat");
      router.push("/compte/mcp");
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut revocar");
    }
  }

  const tornar = (
    <Link href="/compte/mcp" className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary">
      <ArrowLeft size={14} aria-hidden /> Claus i accessos MCP
    </Link>
  );

  if (error) {
    return (
      <div className="max-w-3xl space-y-12">
        {tornar}
        <Card><p className="text-[13px] text-red-600">{error}</p></Card>
      </div>
    );
  }

  const revocada = !!clau?.revokedAt;

  return (
    <div className="max-w-3xl space-y-24">
      <div>
        {tornar}
        <h1 className="text-page-title flex items-center gap-10 mt-6">
          {tipus === "clau" ? <KeyRound size={20} className="text-brand" aria-hidden /> : <ShieldCheck size={20} className="text-brand" aria-hidden />}
          {element ? (tipus === "clau" ? (element as Clau).name : (element as AccesOAuth).client.clientName || "Aplicació OAuth") : "…"}
        </h1>
        {element && (
          <p className="text-[12px] text-text-tertiary mt-4 font-mono">
            {clau ? `${clau.keyPrefix}… · creada ${data(clau.createdAt)} · últim ús ${data(clau.lastUsedAt)}` : `autoritzada ${data(element.createdAt)}`}
          </p>
        )}
        {clau?.anterior && (
          <p className="mt-10 flex items-start gap-6 text-[12px] text-text-secondary bg-background border border-border rounded-small px-10 py-8">
            <Info size={13} className="mt-1 shrink-0 text-text-tertiary" aria-hidden />
            Aquesta clau és anterior als permisos per clau i té accés complet. Pots restringir-la aquí sense haver-la de tornar a crear.
          </p>
        )}
        {revocada && <p className="mt-10 text-[12px] text-red-600">Aquesta clau està revocada: ja no funciona.</p>}
        {clau?.caducada && !revocada && <p className="mt-10 text-[12px] text-amber-800">Aquesta clau ha caducat: canvia&apos;n la caducitat perquè torni a funcionar.</p>}
      </div>

      {clau && !revocada && (
        <section className="space-y-12">
          <p className="text-section-label uppercase text-text-tertiary">Identificació</p>
          <Card className="grid gap-12 sm:grid-cols-[1fr_220px]">
            <div>
              <label htmlFor="mcp-nom" className="text-section-label uppercase text-text-tertiary block mb-4">Nom</label>
              <input id="mcp-nom" type="text" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={100} className={INPUT} />
            </div>
            <div>
              <label htmlFor="mcp-caducitat" className="text-section-label uppercase text-text-tertiary block mb-4">Caducitat</label>
              <select id="mcp-caducitat" value={caducitat ?? -1} onChange={(e) => setCaducitat(Number(e.target.value) < 0 ? null : Number(e.target.value))} className={INPUT}>
                <option value={-1}>{clau.expiresAt ? `Fins al ${data(clau.expiresAt)}` : "Sense caducitat"} (sense canvis)</option>
                {CADUCITATS.map((c) => (
                  <option key={c.dies} value={c.dies}>{c.dies ? `${c.label} des d'avui` : c.label}</option>
                ))}
              </select>
            </div>
          </Card>
        </section>
      )}

      {!revocada && (
        <section className="space-y-12">
          <p className="text-section-label uppercase text-text-tertiary">Permisos</p>
          {errorCataleg ? (
            <Card><p className="text-[13px] text-red-600">{errorCataleg}</p></Card>
          ) : !cataleg || !permisos ? (
            <div className="space-y-8" aria-busy="true">
              {[1, 2, 3, 4].map((i) => <div key={i} className="h-[52px] bg-surface border border-border rounded-card animate-pulse" />)}
            </div>
          ) : (
            <SelectorPermisosMcp cataleg={cataleg} value={permisos} onChange={setPermisos} />
          )}
        </section>
      )}

      {!revocada && (
        <div className="flex flex-wrap items-center gap-10 border-t border-border pt-16">
          <Button onClick={desa} loading={desant} disabled={!canvis || !!errorSeleccio}>Desar els canvis</Button>
          <span className="flex-1" />
          {confirmaRevocar ? (
            <span className="flex items-center gap-6">
              <Button variant="danger" size="sm" onClick={revoca}>Confirmar la revocació</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmaRevocar(false)}>Cancel·lar</Button>
            </span>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirmaRevocar(true)} className="text-red-600 hover:text-red-700">
              <Trash2 size={13} aria-hidden /> {tipus === "clau" ? "Revocar la clau" : "Revocar l'accés"}
            </Button>
          )}
          {errorSeleccio && <p className="w-full text-[12px] text-amber-800" role="alert">{errorSeleccio}</p>}
        </div>
      )}
    </div>
  );
}
