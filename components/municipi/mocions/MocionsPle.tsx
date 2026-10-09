"use client";

/**
 * Panell discret dins d'un projecte de preparació del ple: les mocions
 * pròpies vinculades a aquest ple i un enllaç per crear-ne una.
 */

import Link from "next/link";
import { Gavel, Plus } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useMocions } from "./useMocions";
import { EstatMocioXip, TerminiXip, terminiActiu } from "./ui";
import { ResultatXip } from "@/components/municipi/coneixement/ui";

export function MocionsPle({ preparacioId, potEditar }: { preparacioId: string; potEditar: boolean }) {
  const { basePath } = useMunicipi();
  const q = useMocions({ preparacioId });
  const items = q.data?.items ?? [];
  const novaHref = `${basePath}/preparacio/mocions?nova=1&preparacioId=${encodeURIComponent(preparacioId)}`;

  if (q.isLoading || q.isError) return null;

  return (
    <section aria-labelledby="mocions-ple-titol" className="rounded-card border border-border bg-surface shadow-card px-14 py-10">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
        <Gavel size={14} className="text-text-tertiary shrink-0" aria-hidden />
        <h3 id="mocions-ple-titol" className="text-[13px] font-semibold text-text-primary">
          Mocions pròpies d&apos;aquest ple
          {items.length > 0 && <span className="ml-6 text-[11px] font-bold text-text-secondary tabular-nums">{items.length}</span>}
        </h3>
        {items.length === 0 && <span className="text-[12px] text-text-tertiary">Cap encara.</span>}
        <span className="flex-1" />
        {potEditar && (
          <Link href={novaHref} className="inline-flex items-center gap-5 min-h-[32px] px-8 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <Plus size={13} aria-hidden /> Prepara&apos;n una
          </Link>
        )}
      </div>
      {items.length > 0 && (
        <ul className="mt-6 divide-y divide-border">
          {items.map((m) => (
            <li key={m.id}>
              <Link
                href={`${basePath}/preparacio/mocions/${encodeURIComponent(m.id)}`}
                className="flex flex-wrap items-center gap-x-8 gap-y-4 min-h-[40px] py-6 -mx-6 px-6 rounded-small hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                <span className="flex-1 min-w-[180px] text-[13px] font-medium text-text-primary truncate">{m.titol}</span>
                <EstatMocioXip estat={m.estat} size="xs" />
                {m.resultat && m.resultat !== "PENDENT" ? <ResultatXip resultat={m.resultat} size="xs" /> : <TerminiXip dataLimit={m.dataLimit} actiu={terminiActiu(m.estat)} compacte />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
