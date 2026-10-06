"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, ShieldAlert, Settings2, Building2, Plus } from "lucide-react";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { AlertCard, CountBadge, EmptyState, InstitucioCard, SectionCard, SectionLabel, Skeleton } from "@/components/institucions/ui";
import { useAlertes, useInstitucions, type InstitucioLlista } from "@/lib/institucions-hooks";
import { LABEL_REGLA, LABEL_TIPUS_INSTITUCIO, euro, haFa } from "@/components/institucions/format";

const EXEMPLES = ["neteja", "Plataforma per la Llengua", "emergència", "fundació", "publicitat institucional", "B17631698"];

function TargetaInstitucio({ i }: { i: InstitucioLlista }) {
  const c = i._count;
  const alertes = (i.alertes.ALTA ?? 0) + (i.alertes.MITJANA ?? 0);
  return (
    <InstitucioCard
      href={`/institucions/diputacions/${i.slug}`}
      institucio={{
        nom: i.nom,
        tipus: i.tipus,
        color: i.colorPrimari,
        ambit: [i.provincia, i.poblacio ? `${i.poblacio.toLocaleString("ca-ES")} hab.` : null, !i.actiu ? "no sincronitzada" : null].filter(Boolean).join(" · ") || null,
      }}
      xifres={[
        { label: "Contractes", value: c.licitacions.toLocaleString("ca-ES") },
        { label: "Subvencions", value: c.subvencions.toLocaleString("ca-ES") },
        { label: "Actes", value: c.actes.toLocaleString("ca-ES") },
      ]}
      alertes={alertes}
      detail={
        <>
          {i.fontsAmbError > 0 && <span className="text-amber-700 font-medium mr-6">{i.fontsAmbError === 1 ? "1 font amb error" : `${i.fontsAmbError} fonts amb error`} ·</span>}
          Sincronitzada {haFa(i.ultimaSync)}
        </>
      }
    />
  );
}

export default function InstitucionsHubPage() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [mostraTotes, setMostraTotes] = useState(false);
  const { data: inst, isLoading } = useInstitucions();
  const { data: alertes } = useAlertes("severitat=ALTA&ordre=creacio&limit=6");
  const items = inst?.items ?? [];
  const grups = (["DIPUTACIO", "AREA_METROPOLITANA", "CONSELL_COMARCAL", "COMARCA"] as const)
    .map((t) => ({ tipus: t, items: items.filter((i) => i.tipus === t && (mostraTotes || i.actiu || i._count.licitacions > 0)) }))
    .filter((g) => g.items.length);
  const inactives = items.filter((i) => !i.actiu && i._count.licitacions === 0).length;
  const darreres = alertes?.pages[0]?.items.slice(0, 6) ?? [];

  const cerca = (text: string) => {
    if (text.trim()) router.push(`/institucions/cerca?q=${encodeURIComponent(text.trim())}`);
  };

  return (
    <PaginaInstitucions
      titol="Institucions"
      descripcio="Diputacions, Àrea Metropolitana i consells comarcals: contractes, subvencions, convenis, pressupostos, retribucions, actes i agenda — amb cerca universal i alertes."
      accions={
        <Link href="/institucions/configuracio" className="inline-flex items-center gap-6 h-[32px] px-12 rounded-small border border-border bg-surface text-[12px] font-semibold text-text-primary shadow-sm hover:border-slate-300 hover:bg-slate-50 transition-colors">
          <Settings2 size={13} aria-hidden /> Configuració i sincronització
        </Link>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); cerca(q); }} role="search">
        <label className="flex items-center gap-10 rounded-card border border-border bg-surface px-16 h-[52px] shadow-card-md transition-[border-color,box-shadow] focus-within:border-brand/60 focus-within:ring-[3px] focus-within:ring-brand/15">
          <Search size={18} className="text-text-tertiary shrink-0" aria-hidden />
          <span className="sr-only">Cerca a totes les institucions</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cerca a totes les institucions: empresa, NIF, persona, tema, expedient…"
            className="flex-1 min-w-0 bg-transparent outline-none text-[15px] text-text-primary placeholder:text-text-tertiary"
          />
          <button type="submit" className="hidden sm:inline-flex items-center gap-6 h-[34px] px-12 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover transition-colors">
            Cerca <ArrowRight size={13} aria-hidden />
          </button>
        </label>
        <div className="flex items-center gap-6 mt-10 flex-wrap text-[11px] text-text-secondary">
          <span className="mr-2">Proves:</span>
          {EXEMPLES.map((e) => (
            <button type="button" key={e} onClick={() => cerca(e)} className="h-[26px] px-10 rounded-pill border border-border bg-surface text-text-secondary hover:text-text-primary hover:border-slate-300 transition-colors">{e}</button>
          ))}
        </div>
      </form>

      {darreres.length > 0 && (
        <SectionCard
          title="Alertes d'alta severitat"
          icon={<ShieldAlert size={15} />}
          description="Indicis automàtics per revisar, no conclusions."
          actions={
            <Link href="/institucions/alertes" className="inline-flex items-center gap-4 text-[12px] font-semibold text-brand hover:underline">
              Totes les alertes <ArrowRight size={12} aria-hidden />
            </Link>
          }
        >
          <div className="space-y-8">
            {darreres.map((a) => (
              <AlertCard
                key={a.id}
                compact
                alerta={{
                  id: a.id,
                  titol: a.titol,
                  severitat: a.severitat,
                  categoria: LABEL_REGLA[a.regla] ?? a.regla,
                  href: `/institucions/alertes?id=${a.id}`,
                  data: a.data ?? a.createdAt,
                  import: a.import ? euro(a.import, true) : null,
                  estat: a.estat,
                  institucio: { nom: a.diputacio.nom, color: a.diputacio.colorPrimari },
                }}
              />
            ))}
          </div>
        </SectionCard>
      )}

      {isLoading ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-10" aria-busy="true" aria-label="Carregant institucions">
          {Array.from({ length: 6 }, (_, k) => <Skeleton key={k} className="h-[150px] !rounded-card" />)}
        </div>
      ) : grups.length === 0 ? (
        <EmptyState
          icon={<Building2 size={18} />}
          title="Encara no hi ha cap institució sincronitzada"
          text="Activa les institucions que vulguis seguir i llança la primera sincronització."
          action={
            <Link href="/institucions/configuracio" className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover">
              <Plus size={13} aria-hidden /> Configura les fonts
            </Link>
          }
        />
      ) : (
        grups.map((g) => (
          <section key={g.tipus} className="space-y-10" aria-label={LABEL_TIPUS_INSTITUCIO[g.tipus]}>
            <SectionLabel>
              <Building2 size={12} aria-hidden /> {LABEL_TIPUS_INSTITUCIO[g.tipus]} <CountBadge value={g.items.length} />
            </SectionLabel>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-10">
              {g.items.map((i) => <TargetaInstitucio key={i.id} i={i} />)}
            </div>
          </section>
        ))
      )}
      {inactives > 0 && (
        <button type="button" onClick={() => setMostraTotes(!mostraTotes)} className="text-[12px] font-semibold text-brand hover:underline">
          {mostraTotes ? "Amaga les institucions sense dades" : `Mostra ${inactives} institucions més (no sincronitzades; s'activen a Configuració)`}
        </button>
      )}
    </PaginaInstitucions>
  );
}
