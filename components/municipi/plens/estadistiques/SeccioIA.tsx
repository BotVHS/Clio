"use client";

/**
 * Anàlisi amb IA (votacions, acords, temes). El backend encara no omple
 * `analisi`: mentre sigui null es mostra el que vindrà; quan arribi, es
 * pinten les agregacions d'`agregarVotacions`.
 */

import { useMemo } from "react";
import { FileCheck2, ListChecks, Sparkles, Tags, Vote } from "lucide-react";
import { SENTITS_VOT, agregarVotacions, formatNum, formatPct, pct, type SentitVot } from "@/lib/municipi-plens-stats";
import { Barra100, Llegenda, Panell, PuntColor } from "./charts";
import type { SeccioProps } from "./comu";

const COLOR_VOT: Record<SentitVot, string> = { FAVOR: "#15803d", CONTRA: "#b91c1c", ABSTENCIO: "#a16207", ABSENT: "#94a3b8" };
const LABEL_VOT: Record<SentitVot, string> = { FAVOR: "A favor", CONTRA: "En contra", ABSTENCIO: "Abstenció", ABSENT: "Absent" };

export function SeccioIA({ st, dataset }: SeccioProps) {
  const plens = useMemo(() => st.plens.map((p) => p.ple), [st.plens]);
  const v = useMemo(() => agregarVotacions(plens, dataset.grups), [plens, dataset.grups]);

  if (v.plensAmbAnalisi === 0) return <Properament />;

  const grups = st.ctx.grups.filter((g) => g.real && v.perGrup[g.clau]);
  return (
    <div className="space-y-16">
      <p className="text-[12px] text-text-secondary">
        Anàlisi automàtica disponible per a {v.plensAmbAnalisi} de {st.plens.length} plens · {formatNum(v.votacions)} votacions · {formatNum(v.acords)} acords.
        Generat amb IA: revisa-ho abans de citar-ho.
      </p>
      <Panell titol="Com vota cada grup?" subtitol={`Sentit del vot per grup · ${v.votacions} votacions`}>
        <ul className="space-y-10">
          {grups.map((g) => {
            const c = v.perGrup[g.clau];
            const s = v.sintoniaGovern[g.clau];
            return (
              <li key={g.clau} className="grid grid-cols-1 sm:grid-cols-[120px_1fr_140px] gap-x-10 gap-y-2 items-center">
                <span className="inline-flex items-center gap-6 text-[12px] font-medium"><PuntColor color={g.color} />{g.sigles || g.nom}</span>
                <Barra100 height={16} ariaLabel={`Vots de ${g.nom}`} segments={SENTITS_VOT.map((k) => ({ key: k, label: LABEL_VOT[k], value: c[k], color: COLOR_VOT[k], ratllat: k === "ABSENT" }))} />
                <span className="text-[11px] text-text-secondary sm:text-right">{s !== null && s !== undefined ? `${formatPct(s)} amb el govern` : "—"}</span>
              </li>
            );
          })}
        </ul>
        <Llegenda className="mt-10" items={SENTITS_VOT.map((k) => ({ key: k, label: LABEL_VOT[k], color: COLOR_VOT[k], ratllat: k === "ABSENT" }))} />
      </Panell>
      <div className="grid md:grid-cols-2 gap-16">
        <Panell titol="Resultat de les votacions" subtitol={`${v.votacions} punts votats`}>
          <ul className="space-y-4 text-[12px]">
            {Object.entries(v.resultats).map(([k, n]) => (
              <li key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{n} ({formatPct(pct(n, v.votacions))})</span></li>
            ))}
          </ul>
        </Panell>
        <Panell titol="Temes més tractats" subtitol={`${v.temes.length} temes diferents`}>
          <ul className="flex flex-wrap gap-6">
            {v.temes.slice(0, 30).map((t) => (
              <li key={t.titol} className="h-[24px] px-8 inline-flex items-center rounded-pill bg-background border border-border text-[11px]">{t.titol} <span className="ml-4 text-text-tertiary">{t.n}</span></li>
            ))}
          </ul>
        </Panell>
      </div>
    </div>
  );
}

function Properament() {
  const items = [
    { icon: <Vote size={16} />, titol: "Votacions", text: "Resultat de cada punt i sentit del vot de cada grup (a favor, en contra, abstenció), sintonia de cada grup amb el govern i matriu de coincidències." },
    { icon: <FileCheck2 size={16} />, titol: "Acords", text: "Llista dels acords adoptats a cada ple, enllaçats al moment exacte del vídeo." },
    { icon: <Tags size={16} />, titol: "Temes", text: "Temes tractats (pressupost, urbanisme, mobilitat...) i quin grup en parla més." },
    { icon: <ListChecks size={16} />, titol: "Resum del ple", text: "Resum automàtic de cada sessió per consultar-la sense mirar tot el vídeo." },
  ];
  return (
    <section aria-labelledby="ia-titol" className="rounded-card border border-dashed border-brand/30 bg-brand-light/40 px-16 py-16">
      <div className="flex items-center gap-8">
        <Sparkles size={16} className="text-brand" aria-hidden />
        <h3 id="ia-titol" className="text-[14px] font-semibold text-text-primary">Anàlisi amb IA</h3>
        <span className="text-[10px] font-bold uppercase tracking-[0.8px] text-brand bg-surface border border-brand/20 rounded-pill px-8 py-[2px]">Properament</span>
      </div>
      <p className="text-[12px] text-text-secondary mt-4">Quan s&apos;activi l&apos;anàlisi automàtica de les transcripcions, aquí apareixeran:</p>
      <ul className="grid sm:grid-cols-2 gap-10 mt-12">
        {items.map((i) => (
          <li key={i.titol} className="flex gap-10 rounded-small bg-surface border border-border px-12 py-10">
            <span className="w-[30px] h-[30px] rounded-small bg-brand-light text-brand flex items-center justify-center shrink-0" aria-hidden>{i.icon}</span>
            <span>
              <span className="block text-[12px] font-semibold text-text-primary">{i.titol}</span>
              <span className="block text-[11px] text-text-secondary leading-relaxed mt-2">{i.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
