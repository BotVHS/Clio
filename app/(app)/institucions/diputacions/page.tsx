export const dynamic = "force-dynamic";

import Link from "next/link";
import { ArrowRight, Landmark } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { InstitucioCard } from "@/components/institucions/ui/identitat";
import { PageHeader, SectionCard, SectionLabel } from "@/components/parlament/ui/layout";
import { EmptyState } from "@/components/parlament/ui/states";
import { QUE_ES_UNA_DIPUTACIO, XIFRES_DIPUTACIO } from "@/lib/diputacions/educatiu";
import { asseguraCataleg } from "@/lib/diputacions/cataleg";

export default async function DiputacionsSelectorPage() {
  await asseguraCataleg().catch(() => null);
  const diputacions = await prisma.diputacio.findMany({ where: { tipus: "DIPUTACIO" }, orderBy: { nom: "asc" } });

  return (
    <div className="max-w-[1024px] mx-auto px-16 sm:px-28 py-20 sm:py-24 space-y-20">
      <PageHeader
        breadcrumb={[{ label: "Institucions", href: "/institucions" }, { label: "Diputacions" }]}
        icon={<Landmark size={18} />}
        title="Diputacions"
        subtitle="Composició, pressupostos, contractes, subvencions, convenis, retribucions, actes i agendes de les quatre diputacions catalanes."
        actions={
          <Link href="/institucions" className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary shadow-sm hover:border-slate-300 hover:bg-slate-50 transition-colors">
            Cerca universal i alertes <ArrowRight size={12} aria-hidden />
          </Link>
        }
      />

      <section className="space-y-10" aria-label="Tria una diputació">
        <SectionLabel>Tria una diputació</SectionLabel>
        {diputacions.length === 0 ? (
          <EmptyState
            icon={<Landmark size={18} />}
            title="Cap diputació trobada"
            text="El catàleg es crea automàticament; revisa la connexió a la base de dades."
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-12">
            {diputacions.map((d) => {
              const xifres = XIFRES_DIPUTACIO[d.slug] ?? [];
              return (
                <InstitucioCard
                  key={d.id}
                  href={`/institucions/diputacions/${d.slug}`}
                  institucio={{ nom: d.nom, tipus: "DIPUTACIO", color: d.colorPrimari, ambit: d.poblacio ? `${d.poblacio.toLocaleString("ca-ES")} habitants` : null }}
                  xifres={xifres.map((x) => ({ label: x.label, value: x.valor }))}
                />
              );
            })}
          </div>
        )}
      </section>

      <SectionCard tone="muted" title={QUE_ES_UNA_DIPUTACIO.titol}>
        <p className="text-[13px] text-text-secondary leading-relaxed max-w-[760px]">{QUE_ES_UNA_DIPUTACIO.resum}</p>
        <div className="grid sm:grid-cols-2 gap-10 mt-14">
          {QUE_ES_UNA_DIPUTACIO.punts.map((p) => (
            <div key={p.titol} className="bg-surface rounded-small border border-border px-12 py-10">
              <p className="text-[12.5px] font-semibold text-text-primary">{p.titol}</p>
              <p className="text-[12px] text-text-secondary mt-4 leading-relaxed">{p.text}</p>
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
