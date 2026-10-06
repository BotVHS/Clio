import Link from "next/link";
import { Building2, ArrowRight, MapPin, Users } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Card } from "@/components/ui/Card";
import { QUE_ES_UNA_DIPUTACIO, XIFRES_DIPUTACIO } from "@/lib/diputacions/educatiu";
import { asseguraCataleg } from "@/lib/diputacions/cataleg";

export default async function DiputacionsSelectorPage() {
  await asseguraCataleg().catch(() => null);
  const diputacions = await prisma.diputacio.findMany({ where: { tipus: "DIPUTACIO" }, orderBy: { nom: "asc" } });

  return (
    <div className="max-w-3xl mx-auto p-20 space-y-20">
      {/* ─── Hero ────────────────────────────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-card bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 px-24 py-20 shadow-card-md">
        <div className="absolute -top-12 -right-12 w-[140px] h-[140px] rounded-full bg-white/5 pointer-events-none" />
        <div className="relative flex items-center gap-14">
          <div className="w-[44px] h-[44px] rounded-card bg-white/15 backdrop-blur-sm flex items-center justify-center flex-shrink-0">
            <Building2 size={20} className="text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-[20px] font-bold text-white leading-tight">Diputacions</h1>
            <p className="text-[12px] text-white/70 mt-3">Composició, pressupostos, contractes, subvencions, convenis, retribucions, actes i agendes de les 4 diputacions catalanes</p>
            <Link href="/institucions" className="text-[11px] text-white/80 underline mt-4 inline-block">Totes les institucions, cerca universal i alertes →</Link>
          </div>
        </div>
      </div>

      {/* ─── Contingut educatiu ─────────────────────────────────────────────── */}
      <Card className="!bg-slate-50 !border-slate-200">
        <h2 className="text-[15px] font-bold text-text-primary">{QUE_ES_UNA_DIPUTACIO.titol}</h2>
        <p className="text-[13px] text-text-secondary mt-6 leading-relaxed">{QUE_ES_UNA_DIPUTACIO.resum}</p>
        <div className="grid sm:grid-cols-2 gap-12 mt-16">
          {QUE_ES_UNA_DIPUTACIO.punts.map((p) => (
            <div key={p.titol} className="bg-white rounded-card border border-slate-200 p-12">
              <p className="text-[12px] font-bold text-text-primary">{p.titol}</p>
              <p className="text-[12px] text-text-secondary mt-4 leading-relaxed">{p.text}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* ─── Selector ───────────────────────────────────────────────────────── */}
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-10">
          Tria una diputació
        </p>
        <div className="grid sm:grid-cols-2 gap-12">
          {diputacions.map((d) => {
            const xifres = XIFRES_DIPUTACIO[d.slug] ?? [];
            return (
              <Link key={d.id} href={`/institucions/diputacions/${d.slug}`}>
                <Card hover className="h-full border-l-[3px]" style={{ borderLeftColor: d.colorPrimari || "#B0001A" }}>
                  <div className="flex items-center justify-between">
                    <p className="text-[15px] font-bold text-text-primary">{d.nom}</p>
                    <ArrowRight size={15} className="text-text-tertiary" />
                  </div>
                  {d.poblacio && (
                    <p className="text-[12px] text-text-tertiary mt-3 flex items-center gap-4">
                      <MapPin size={11} /> {d.poblacio.toLocaleString("ca-ES")} habitants
                    </p>
                  )}
                  <div className="flex gap-14 mt-10">
                    {xifres.map((x) => (
                      <div key={x.label}>
                        <p className="text-[16px] font-bold text-text-primary tabular-nums">{x.valor}</p>
                        <p className="text-[10px] text-text-tertiary uppercase tracking-wide flex items-center gap-2">
                          <Users size={9} /> {x.label}
                        </p>
                      </div>
                    ))}
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
        {diputacions.length === 0 && (
          <div className="text-center py-30 text-[13px] text-text-tertiary border border-dashed border-border rounded-card">
            Cap diputació trobada (el catàleg es crea automàticament; revisa la connexió a la base de dades).
          </div>
        )}
      </div>
    </div>
  );
}
