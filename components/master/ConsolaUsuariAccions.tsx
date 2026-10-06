"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CheckCircle, Eye } from "lucide-react";
import { etiquetaRol } from "@/lib/roles";

interface Props {
  usuari: { id: string; nom: string; role: string; active: boolean; municipiOnly: boolean };
  esJo: boolean;
}

/** Rols que es poden assignar des de la consola (PUT /api/users/[id]). */
const ROLS_ASSIGNABLES = ["MASTER", "ADMIN", "ASSESSOR"] as const;

/**
 * Accions ràpides d'un usuari a la Consola Master: impersonar, canviar el rol
 * (incl. concedir/retirar MASTER) i bloquejar/activar. Totes passen per l'API,
 * que fa les comprovacions de seguretat i l'auditoria.
 */
export function ConsolaUsuariAccions({ usuari, esJo }: Props) {
  const router = useRouter();
  const [ocupat, setOcupat] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esMasterDesti = usuari.role === "MASTER";
  const potImpersonar = !esJo && !esMasterDesti && usuari.active;
  // Els comptes exclusius de municipi es gestionen des d'Administració → Municipis
  const potGestionar = !esJo && !usuari.municipiOnly;

  async function crida(url: string, init: RequestInit): Promise<Record<string, unknown> | null> {
    setOcupat(true);
    setError(null);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "Error");
      return data;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
      return null;
    } finally {
      setOcupat(false);
    }
  }

  async function impersonar() {
    if (!confirm(`Veure Clio com a ${usuari.nom}?\n\nLa impersonació queda auditada, dura com a màxim 60 minuts i bloqueja les accions sensibles.`)) return;
    const data = await crida("/api/master/impersonacio", { method: "POST", body: JSON.stringify({ userId: usuari.id }) });
    if (data) window.location.href = typeof data.redirect === "string" ? data.redirect : "/";
  }

  async function canviaRol(role: string) {
    if (role === usuari.role) return;
    const avis = role === "MASTER"
      ? `Concedir la categoria MASTER a ${usuari.nom}? Tindrà accés a tot, inclosa la impersonació.`
      : `Canviar el rol de ${usuari.nom} a ${etiquetaRol(role)}?`;
    if (!confirm(avis)) return;
    if (await crida(`/api/users/${usuari.id}`, { method: "PUT", body: JSON.stringify({ role }) })) router.refresh();
  }

  async function alternaActiu() {
    if (usuari.active && !confirm(`Bloquejar ${usuari.nom}?`)) return;
    if (await crida(`/api/users/${usuari.id}`, { method: "PUT", body: JSON.stringify({ active: !usuari.active }) })) router.refresh();
  }

  return (
    <div className="flex items-center justify-end gap-6 flex-wrap">
      {potGestionar && (
        <select
          aria-label="Rol"
          value={usuari.role}
          disabled={ocupat}
          onChange={(e) => canviaRol(e.target.value)}
          className="rounded-small border border-border bg-surface px-6 py-4 text-[11px]"
        >
          {!ROLS_ASSIGNABLES.includes(usuari.role as (typeof ROLS_ASSIGNABLES)[number]) && (
            <option value={usuari.role} disabled>{etiquetaRol(usuari.role)}</option>
          )}
          {ROLS_ASSIGNABLES.map((r) => (
            <option key={r} value={r}>{etiquetaRol(r)}</option>
          ))}
        </select>
      )}
      {potGestionar && (
        <button
          type="button"
          onClick={alternaActiu}
          disabled={ocupat}
          title={usuari.active ? "Bloquejar" : "Activar"}
          className={`p-6 rounded-small border transition-colors ${
            usuari.active ? "border-border text-text-tertiary hover:text-red-500 hover:border-red-300" : "border-green-300 text-green-600"
          }`}
        >
          {usuari.active ? <Ban size={13} /> : <CheckCircle size={13} />}
        </button>
      )}
      <button
        type="button"
        onClick={impersonar}
        disabled={ocupat || !potImpersonar}
        title={potImpersonar ? `Veure Clio com a ${usuari.nom}` : esMasterDesti ? "No es pot impersonar un MASTER" : esJo ? "Ets tu" : "Compte bloquejat"}
        className="flex items-center gap-4 rounded-small bg-master text-master-accent px-8 py-4 text-[11px] font-semibold hover:bg-master-soft transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
      >
        <Eye size={12} />
        Impersonar
      </button>
      {error && <p className="basis-full text-right text-[11px] text-red-500">{error}</p>}
    </div>
  );
}
