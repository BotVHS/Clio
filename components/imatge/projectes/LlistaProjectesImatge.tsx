"use client";

/**
 * Llista de projectes d'imatge (/altaveu/imatge): files de 48 px dins d'un sol
 * contenidor, com la llista de vídeo (docs/altaveu/revisio-ui.md §3.3). F1.17
 * l'amplia (filtres, menú de fila, compartir, plantilles).
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { usePotAltaveu, useRutaAltaveu } from "@/components/altaveu/AltaveuApp";
import { useCreaProjecteImatge, useProjectesImatge } from "../useImatge";

function formatData(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
}

export function LlistaProjectesImatge() {
  const pot = usePotAltaveu();
  const ruta = useRutaAltaveu();
  const router = useRouter();
  const [q, setQ] = useState("");
  const { data, isLoading, isError } = useProjectesImatge({ q: q.trim() || undefined });
  const crea = useCreaProjecteImatge();
  const projectes = data?.projectes ?? [];

  const nou = () =>
    crea.mutate({ nou: { amplada: 1080, alcada: 1080 } }, { onSuccess: (p) => router.push(ruta(`/imatge/p/${p.id}`)) });

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-center gap-8">
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cerca imatges"
          aria-label="Cerca imatges"
          className="h-[32px] w-full max-w-[280px] rounded-small border border-border bg-surface px-10 text-[13px] text-text-primary focus:border-brand/60 focus:outline-none"
        />
        <div className="flex-1" />
        {pot.crear && (
          <button
            type="button"
            onClick={nou}
            disabled={crea.isPending}
            className="inline-flex h-[32px] items-center gap-6 rounded-small bg-brand px-12 text-[13px] font-medium text-white hover:bg-brand-hover disabled:opacity-60"
          >
            <Plus size={14} aria-hidden />
            Nova imatge
          </button>
        )}
      </div>
      <div className="overflow-hidden rounded-card border border-border bg-surface">
        {isLoading ? (
          <p className="p-16 text-[13px] text-text-secondary">Carregant…</p>
        ) : isError ? (
          <p className="p-16 text-[13px] text-text-secondary">No s&apos;han pogut carregar les imatges.</p>
        ) : projectes.length === 0 ? (
          <p className="p-16 text-[13px] text-text-secondary">Encara no hi ha cap imatge.</p>
        ) : (
          <ul role="list" className="divide-y divide-border">
            {projectes.map((p) => (
              <li key={p.id}>
                <Link href={ruta(`/imatge/p/${p.id}`)} className="flex h-[48px] items-center gap-12 px-12 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-text-primary">{p.titol}</span>
                  <span className="hidden font-mono text-[12px] tabular-nums text-text-tertiary sm:inline">
                    {p.amplada}×{p.alcada}
                  </span>
                  {p.ambit && <span className="hidden text-[12px] text-text-secondary md:inline">{p.ambit.nom}</span>}
                  <span className="text-[12px] text-text-tertiary">{formatData(p.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
