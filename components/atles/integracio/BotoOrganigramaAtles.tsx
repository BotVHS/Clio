"use client";

/**
 * Botó «Veure a l'Organigrama» / «Crea organigrama» per a un àmbit de l'Atles. Si ja hi
 * ha un organigrama vinculat a l'àmbit, l'obre; si no, porta al diàleg de creació
 * vinculada del mòdul Organigrama (estructura per a Catalunya, vegueries i comarques;
 * òrgans de l'àmbit per a la resta). No es mostra a qui no té accés a l'Organigrama.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { GitFork } from "lucide-react";
import type { OrganigramaAtlesLlista } from "@/lib/atles-organigrama";

const ESTRUCTURA = new Set(["CATALUNYA", "VEGUERIA", "DEMARCACIO"]);

export function BotoOrganigramaAtles({ ambit, className = "" }: { ambit: { id: string; nom: string; tipus: string }; className?: string }) {
  const [llista, setLlista] = useState<OrganigramaAtlesLlista | null>(null);

  useEffect(() => {
    let viu = true;
    fetch(`/api/organigrama/atles?ambit=${encodeURIComponent(ambit.id)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((b: OrganigramaAtlesLlista | null) => viu && setLlista(b))
      .catch(() => viu && setLlista(null));
    return () => {
      viu = false;
    };
  }, [ambit.id]);

  if (!llista) return null;
  const cls = `inline-flex items-center gap-6 min-h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary shadow-card hover:bg-background ${className}`;
  const existent = llista.organigrames.find((o) => o.abast !== "ORGAN") ?? null;
  if (existent) {
    return (
      <Link href={`/organigrama/${existent.id}`} className={cls} title={existent.nom}>
        <GitFork size={13} aria-hidden="true" /> Veure a l&apos;Organigrama
      </Link>
    );
  }
  if (!llista.potCrear) return null;
  const abast = ESTRUCTURA.has(ambit.tipus) ? "ARBRE" : "AMBIT";
  const q = new URLSearchParams({ atles: "1", ambit: ambit.id, nom: ambit.nom, abast });
  return (
    <Link href={`/organigrama?${q.toString()}`} className={cls}>
      <GitFork size={13} aria-hidden="true" /> Crea l&apos;organigrama
    </Link>
  );
}
