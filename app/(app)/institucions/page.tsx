"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search, ArrowRight, ShieldAlert, Settings2, Building2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { PaginaInstitucions } from "@/components/institucions/PaginaInstitucions";
import { useAlertes, useInstitucions, type InstitucioLlista } from "@/lib/institucions-hooks";
import { COLOR_SEVERITAT, LABEL_REGLA, LABEL_TIPUS_INSTITUCIO, data, euro, haFa } from "@/components/institucions/format";

const EXEMPLES = ["neteja", "Plataforma per la Llengua", "emergència", "fundació", "publicitat institucional", "B17631698"];

function TargetaInstitucio({ i }: { i: InstitucioLlista }) {
  const c = i._count;
  const alertes = (i.alertes.ALTA ?? 0) + (i.alertes.MITJANA ?? 0);
  return (
    <Link href={`/institucions/diputacions/${i.slug}`}>
      <Card hover className="h-full border-l-[3px]" style={{ borderLeftColor: i.colorPrimari || "#4B5563" }}>
        <div className="flex items-start justify-between gap-8">
          <p className="text-[14px] font-bold text-text-primary leading-snug">{i.nom}</p>
          <ArrowRight size={14} className="text-text-tertiary flex-shrink-0 mt-2" />
        </div>
        <p className="text-[11px] text-text-tertiary mt-2">
          {i.provincia ?? ""}{i.poblacio ? ` · ${i.poblacio.toLocaleString("ca-ES")} hab.` : ""}{!i.actiu ? " · no sincronitzada" : ""}
        </p>
        <div className="grid grid-cols-3 gap-8 mt-10 text-[11px] text-text-secondary">
          <span><b className="text-text-primary tabular-nums">{c.licitacions.toLocaleString("ca-ES")}</b> contractes</span>
          <span><b className="text-text-primary tabular-nums">{c.subvencions.toLocaleString("ca-ES")}</b> subvencions</span>
          <span><b className="text-text-primary tabular-nums">{c.actes.toLocaleString("ca-ES")}</b> actes</span>
        </div>
        <div className="flex items-center gap-6 mt-10 flex-wrap">
          {alertes > 0 && <Badge label={`${alertes} alertes`} size="sm" color={COLOR_SEVERITAT.ALTA} />}
          {i.fontsAmbError > 0 && <Badge label={`${i.fontsAmbError} fonts amb error`} size="sm" color="#B45309" />}
          <span className="text-[10px] text-text-tertiary ml-auto">Sync {haFa(i.ultimaSync)}</span>
        </div>
      </Card>
    </Link>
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
        <Link href="/institucions/configuracio" className="inline-flex items-center gap-6 text-[12px] text-text-secondary hover:text-text-primary">
          <Settings2 size={13} /> Configuració i sincronització
        </Link>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); cerca(q); }}>
        <div className="flex items-center gap-10 rounded-card border border-border bg-surface px-14 py-10 shadow-card focus-within:border-brand">
          <Search size={18} className="text-text-tertiary" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cerca a totes les institucions: empresa, NIF, persona, tema, expedient…"
            className="flex-1 bg-transparent outline-none text-[15px] text-text-primary placeholder:text-text-tertiary"
          />
        </div>
        <div className="flex items-center gap-6 mt-8 flex-wrap text-[11px] text-text-tertiary">
          Proves:
          {EXEMPLES.map((e) => (
            <button type="button" key={e} onClick={() => cerca(e)} className="px-8 py-2 rounded-pill border border-border hover:border-text-tertiary">{e}</button>
          ))}
        </div>
      </form>

      {darreres.length > 0 && (
        <Card>
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-bold flex items-center gap-6"><ShieldAlert size={14} className="text-red-700" /> Alertes d&apos;alta severitat</p>
            <Link href="/institucions/alertes" className="text-[12px] text-text-tertiary hover:text-text-primary">Totes →</Link>
          </div>
          <div className="mt-10 divide-y divide-border">
            {darreres.map((a) => (
              <Link key={a.id} href={`/institucions/alertes?id=${a.id}`} className="flex items-center gap-8 py-8 text-[12px] hover:bg-slate-50 -mx-6 px-6 rounded">
                <Badge label={LABEL_REGLA[a.regla] ?? a.regla} size="sm" />
                <span className="flex-1 text-text-primary truncate">{a.titol}</span>
                <span className="text-text-tertiary hidden sm:inline">{a.diputacio.nom}</span>
                <span className="font-semibold tabular-nums">{euro(a.import, true)}</span>
                <span className="text-text-tertiary w-[80px] text-right">{data(a.data)}</span>
              </Link>
            ))}
          </div>
        </Card>
      )}

      {isLoading ? (
        <Card>Carregant institucions…</Card>
      ) : (
        grups.map((g) => (
          <div key={g.tipus}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-text-tertiary mb-8 flex items-center gap-6">
              <Building2 size={12} /> {LABEL_TIPUS_INSTITUCIO[g.tipus]} ({g.items.length})
            </p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-10">
              {g.items.map((i) => <TargetaInstitucio key={i.id} i={i} />)}
            </div>
          </div>
        ))
      )}
      {inactives > 0 && (
        <button onClick={() => setMostraTotes(!mostraTotes)} className="text-[12px] text-text-tertiary hover:text-text-primary">
          {mostraTotes ? "Amaga les institucions sense dades" : `Mostra ${inactives} institucions més (no sincronitzades; s'activen a Configuració)`}
        </button>
      )}
    </PaginaInstitucions>
  );
}
