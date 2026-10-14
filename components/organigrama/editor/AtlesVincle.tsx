"use client";

/**
 * Franja d'un organigrama vinculat a l'Atles: d'on ve, si està desactualitzat i el botó
 * «Sincronitza amb l'Atles» (desa l'estat anterior a l'historial de versions; els nodes
 * propis es conserven). Els nodes de l'Atles porten la insígnia «Atles» i els seus noms,
 * càrrecs i membres es mantenen a l'Atles.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2, Network, RefreshCw } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ETIQUETA_NIVELL, type OrganigramaAtlesEstat, type OrganigramaAtlesSincronitzacio, type OrganigramaAtlesVincle } from "@/lib/atles-organigrama";
import { BTN_SECONDARY } from "./controls";

function quan(iso: string | null): string {
  if (!iso) return "mai";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "ara mateix";
  if (min < 60) return `fa ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `fa ${h} h`;
  return new Date(iso).toLocaleDateString("ca-ES");
}

function descripcio(v: OrganigramaAtlesVincle): string {
  if (v.abast === "ORGAN") return v.organNom ?? "Òrgan de l'Atles";
  if (v.abast === "AMBIT") return `Òrgans de ${v.ambitNom ?? v.ambitId}`;
  return `Estructura des de ${v.ambitNom ?? v.ambitId}${v.nivell ? ` fins a ${ETIQUETA_NIVELL[v.nivell] ?? v.nivell}` : ""}`;
}

export function AtlesVincleFranja({
  organigramaId,
  vincle,
  readOnly,
  abansDeSincronitzar,
  revisio,
  onSincronitzat,
}: {
  organigramaId: string;
  vincle: OrganigramaAtlesVincle;
  readOnly: boolean;
  /** Desa els canvis pendents abans de sincronitzar */
  abansDeSincronitzar: () => Promise<void>;
  revisio: () => number;
  onSincronitzat: () => void;
}) {
  const toast = useToast();
  const [estat, setEstat] = useState<OrganigramaAtlesEstat | null>(null);
  const [busy, setBusy] = useState(false);

  const carrega = useCallback(async () => {
    try {
      const r = await fetch(`/api/organigrama/${organigramaId}/atles`, { cache: "no-store" });
      if (r.ok) setEstat(await r.json());
    } catch {
      /* la franja funciona sense l'estat */
    }
  }, [organigramaId]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  const sincronitza = async () => {
    setBusy(true);
    try {
      await abansDeSincronitzar();
      const r = await fetch(`/api/organigrama/${organigramaId}/atles`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revisio: revisio() }),
      });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(b.error || "No s'ha pogut sincronitzar");
      const s = (b as OrganigramaAtlesSincronitzacio).resum;
      const canvis = s.afegits + s.actualitzats + s.eliminats;
      toast.success(
        canvis
          ? `Sincronitzat: ${s.afegits} nous, ${s.actualitzats} actualitzats, ${s.eliminats} retirats. L'estat anterior és a l'historial de versions.`
          : "Ja estava al dia amb l'Atles"
      );
      onSincronitzat();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      setBusy(false);
    }
  };

  const hrefAtles = vincle.ambitId ? `/atles/ambit/${encodeURIComponent(vincle.ambitId)}${vincle.abast === "ARBRE" ? "" : "?pestanya=organs"}` : null;
  const desactualitzat = !!estat?.desactualitzat;
  return (
    <div
      className={`shrink-0 px-16 py-6 border-b flex flex-wrap items-center gap-x-12 gap-y-6 text-[12px] ${desactualitzat ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-brand-light/40 border-border text-text-secondary"}`}
      role="status"
    >
      <Network size={14} className={desactualitzat ? "text-amber-700 shrink-0" : "text-brand shrink-0"} aria-hidden="true" />
      <span className="min-w-0">
        <strong className="font-semibold text-text-primary">Vinculat a l&apos;Atles</strong> · {descripcio(vincle)} · sincronitzat {quan(vincle.sincronitzatAt)}
        {desactualitzat && <span className="ml-6 font-semibold">· Hi ha canvis a l&apos;Atles</span>}
      </span>
      <span className="flex-1" />
      {estat?.potVeureAtles && hrefAtles && (
        <Link href={hrefAtles} className="inline-flex items-center gap-4 font-medium text-brand hover:underline">
          <ExternalLink size={12} aria-hidden="true" /> Obre a l&apos;Atles
        </Link>
      )}
      {!readOnly && estat?.potSincronitzar && (
        <button type="button" className={`${BTN_SECONDARY} !h-[28px]`} onClick={sincronitza} disabled={busy}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Sincronitza amb l&apos;Atles
        </button>
      )}
    </div>
  );
}
