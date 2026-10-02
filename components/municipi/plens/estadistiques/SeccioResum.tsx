"use client";

import Link from "next/link";
import { AlertTriangle, Clock, Gavel, Hash, MessageSquare, Mic, Timer, Type, Users } from "lucide-react";
import { CLAU_NO_ID, COLOR_NO_ADSCRIT, COLOR_NO_ID, MIN_PLENS_COMPARACIO, formatDurada, formatEscons, formatHores, formatNum, formatPct, pct } from "@/lib/municipi-plens-stats";
import { REGIDOR_ROL_LABEL } from "@/lib/municipi-grups";
import { BarresH, Barra100, Kpi, Llegenda, Panell, type ItemBarra } from "./charts";
import { etiquetaTrajectoria, infoGrup, segmentsGrups, type SeccioProps } from "./comu";

export function AvisDadesParcials({ st, onVeureDades }: Pick<SeccioProps, "st"> & { onVeureDades: () => void }) {
  const q = st.qualitat;
  if (st.kpis.segonsParlats === 0 || q.pctNoIdentificat < 20) return null;
  const parlants = q.plensAmbPendents.reduce((a, p) => a + p.parlantsSenseAssignar, 0);
  return (
    <div role="note" className="flex items-start gap-10 rounded-card border border-amber-200 bg-amber-50 px-14 py-12">
      <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-[1px]" aria-hidden />
      <div className="text-[12px] text-amber-900 leading-relaxed">
        <p className="font-semibold text-[13px]">Dades parcials: el {formatPct(q.pctNoIdentificat)} del temps de paraula no està identificat</p>
        <p className="mt-2">
          {parlants > 0 ? `Hi ha ${parlants} parlants sense regidor assignat en ${q.plensAmbPendents.filter((p) => p.parlantsSenseAssignar > 0).length} plens. ` : ""}
          Assigna&apos;ls per millorar les estadístiques per regidor i grup.{" "}
          <button type="button" onClick={onVeureDades} className="font-semibold underline underline-offset-2">Veure quins plens</button>
        </p>
      </div>
    </div>
  );
}

export function SeccioResum({ st, basePath, onVeureDades }: SeccioProps & { onVeureDades: () => void }) {
  const k = st.kpis;
  const ctx = st.ctx;
  const perGrup: Record<string, number> = {};
  for (const g of st.grups) perGrup[g.info.clau] = g.segons;
  if (st.noIdentificat.segons > 0) perGrup[CLAU_NO_ID] = st.noIdentificat.segons;
  const segs = segmentsGrups(ctx, perGrup);
  const go = st.governOposicio;
  const ritmeGlobal = k.segonsConsiderats - st.noIdentificat.segons >= 60
    ? (k.paraules - st.noIdentificat.paraules) / ((k.segonsConsiderats - st.noIdentificat.segons) / 60)
    : null;

  const parlen = st.regidors.filter((r) => r.torns > 0);
  const top: ItemBarra[] = parlen.slice(0, 8).map((r) => {
    const g = infoGrup(ctx, r.clauGrup);
    return {
      key: r.regidor.id,
      label: r.regidor.nom,
      labelText: r.regidor.nom,
      sublabel: `${etiquetaTrajectoria(ctx, r.trajectoria.length ? r.trajectoria : [r.clauGrup])} · ${r.torns} torns`,
      value: r.segons,
      valorText: formatDurada(r.segons),
      color: g.color,
    };
  });
  // Per temps per ple del seu mandat: un substitut amb pocs plens no surt "callat" només per haver-hi estat menys temps
  const menys = [...st.regidors]
    .filter((r) => r.regidor.rol !== "ALTRES" && r.plensMandat > 0)
    .sort((a, b) => a.segonsPerPle - b.segonsPerPle || a.segons - b.segons)
    .slice(0, 6);
  const p = st.presidencia;

  return (
    <div className="space-y-16">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
        <Kpi icon={<Gavel size={12} />} label="Plens analitzats" valor={formatNum(k.plens)} detall={st.qualitat.plensSenseTorns.length ? `${st.qualitat.plensSenseTorns.length} sense torns` : "amb transcripció completada"} />
        <Kpi icon={<Clock size={12} />} label="Hores de ple" valor={`${formatHores(k.segonsPlens)} h`} detall={`${formatHores(k.segonsParlats)} h amb veu transcrita`} />
        <Kpi
          icon={<Mic size={12} />}
          label="Temps identificat"
          valor={formatPct(k.cobertura)}
          detall={`${formatDurada(k.segonsIdentificats)} atribuït a regidors`}
          avis={k.segonsParlats > 0 && k.cobertura < 80}
        />
        <Kpi icon={<Timer size={12} />} label="Durada mitjana" valor={formatDurada(k.mitjanaDuradaPle)} detall={`per ple (n = ${k.plens})`} />
        <Kpi icon={<Hash size={12} />} label="Torns" valor={formatNum(k.torns)} detall={`${formatNum(k.intervencions)} intervencions ≥ ${st.filtre.llindarIntervencio} s`} />
        <Kpi icon={<Type size={12} />} label="Paraules" valor={formatNum(k.paraules)} detall={ritmeGlobal ? `${formatNum(ritmeGlobal)} paraules/min (identificats)` : "ritme: mostra insuficient"} />
        <Kpi icon={<Users size={12} />} label="Regidors amb paraula" valor={`${k.regidorsAmbParaula}`} detall={`de ${k.regidorsConsiderats} considerats`} />
        <Kpi
          icon={<MessageSquare size={12} />}
          label="Torns per ple"
          valor={k.plens ? formatNum(k.torns / k.plens) : "—"}
          detall={k.plens ? `${formatDurada(k.torns ? k.segonsConsiderats / k.torns : 0)} de torn mitjà` : undefined}
        />
      </div>

      <AvisDadesParcials st={st} onVeureDades={onVeureDades} />

      <Panell
        titol="Qui ocupa el temps de paraula?"
        subtitol={`Repartiment del temps de paraula per grup · ${formatDurada(k.segonsConsiderats)} en ${k.plens} plens`}
        nota={st.noIdentificat.segons > 0 ? "La franja ratllada és temps no identificat: no s'ha d'interpretar com a temps de cap grup." : undefined}
      >
        <Barra100 segments={segs} ariaLabel="Temps de paraula per grup" height={32} format={(p, v) => `${Math.round(p)} % (${formatDurada(v)})`} />
        <Llegenda className="mt-10" items={segs.map((s) => ({ key: s.key, label: `${s.label} · ${formatPct(pct(s.value, k.segonsConsiderats))}`, color: s.color, ratllat: s.ratllat }))} />
        {go.govern.segons + go.oposicio.segons > 0 && (
          <div className="mt-16 pt-12 border-t border-border">
            <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-6">Govern vs oposició</p>
            <Barra100
              height={22}
              ariaLabel="Temps de paraula, govern i oposició"
              format={(p, v) => `${Math.round(p)} % (${formatDurada(v)})`}
              segments={[
                { key: "gov", label: "Govern", value: go.govern.segons, color: "#15803d" },
                { key: "opo", label: "Oposició", value: go.oposicio.segons, color: "#c2410c" },
                { key: "na", label: "No adscrits", value: go.noAdscrits.segons, color: COLOR_NO_ADSCRIT },
                { key: "alt", label: "Altres/sense grup", value: go.altres.segons, color: "#a8a29e" },
                { key: "noid", label: "No identificat", value: go.noIdentificat.segons, color: COLOR_NO_ID, ratllat: true },
              ]}
            />
            <p className="mt-6 text-[11px] text-text-secondary">
              Govern {formatDurada(go.govern.segons)} ({formatEscons(go.govern.escons)} escons) · Oposició {formatDurada(go.oposicio.segons)} ({formatEscons(go.oposicio.escons)} escons)
              {go.noAdscrits.segons + go.noAdscrits.escons > 0 ? ` · No adscrits ${formatDurada(go.noAdscrits.segons)} (${formatEscons(go.noAdscrits.escons)} escons)` : ""}
              {" "}· escons mitjans segons la composició del dia de cada ple
            </p>
          </div>
        )}
      </Panell>

      <div className="grid md:grid-cols-2 gap-16">
        <Panell titol="Qui parla més?" subtitol={`Temps de paraula total · ${parlen.length} regidors amb algun torn`}>
          <BarresH items={top} ariaLabel="Regidors amb més temps de paraula" amplada={140} />
        </Panell>
        <Panell titol="Qui parla menys?" subtitol="Menys temps de paraula per ple del seu mandat (sense rol Altres), inclosos els que no han parlat mai">
          <ul className="divide-y divide-border">
            {menys.map((r) => (
              <li key={r.regidor.id} className="flex items-center gap-8 py-6 text-[12px]">
                <span aria-hidden className="w-[8px] h-[8px] rounded-full shrink-0" style={{ backgroundColor: infoGrup(ctx, r.clauGrup).color }} />
                <span className="min-w-0 flex-1 truncate text-text-primary">{r.regidor.nom}</span>
                <span className="text-[10px] text-text-tertiary truncate max-w-[110px]">{etiquetaTrajectoria(ctx, r.trajectoria.length ? r.trajectoria : [r.clauGrup])}</span>
                <span
                  className={`tabular-nums w-[110px] text-right ${r.segons === 0 ? "text-rose-700 font-semibold" : "text-text-secondary"}`}
                  title={`${r.plensMandat} plens del seu mandat${r.plensMandat < MIN_PLENS_COMPARACIO ? " (mostra petita)" : ""}`}
                >
                  {r.segons === 0 ? "Mai" : `${formatDurada(r.segonsPerPle)}/ple`}
                  <span className="block text-[9px] font-normal text-text-tertiary">
                    {r.plensMandat} {r.plensMandat === 1 ? "ple" : "plens"}
                    {r.plensMandat < MIN_PLENS_COMPARACIO ? "*" : ""}
                  </span>
                </span>
              </li>
            ))}
            {menys.length === 0 && <li className="py-8 text-[12px] text-text-tertiary">Sense regidors</li>}
          </ul>
        </Panell>
      </div>

      {p && (
        <Panell
          titol="Quant pesa la presidència del ple?"
          subtitol={`${p.regidors.map((r) => r.nom).join(", ")} · ${REGIDOR_ROL_LABEL.ALCALDE}`}
          nota="Molts torns curts de la presidència solen ser moderació (donar la paraula, ordenar el debat)."
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-10">
            <Mini label="Temps de paraula" valor={formatDurada(p.segons)} detall={`${formatPct(p.pctTemps)} del total`} />
            <Mini label="Torns" valor={formatNum(p.torns)} detall={`${formatNum(p.tornsPerPle, 1)} per ple · ${formatPct(p.pctTorns)} dels torns`} />
            <Mini label="Moderació" valor={formatPct(p.pctModeracio)} detall={`torns < ${st.filtre.llindarIntervencio} s (${p.interjeccions})`} />
            <Mini label="Ràtio vs resta" valor={p.ratioResta !== null ? `${formatNum(p.ratioResta, 2)}×` : "—"} detall="temps presidència / resta de regidors identificats" />
          </div>
        </Panell>
      )}

      <p className="text-[11px] text-text-tertiary">
        Vols detall? Mira les pestanyes Regidors, Grups o Evolució. Per corregir atribucions, obre un ple des de{" "}
        <Link href={`${basePath}/plens/llista`} className="text-brand hover:underline">la llista de plens</Link>.
      </p>
    </div>
  );
}

export function Mini({ label, valor, detall }: { label: string; valor: React.ReactNode; detall?: React.ReactNode }) {
  return (
    <div className="rounded-small bg-background px-12 py-10 min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.6px] text-text-secondary truncate">{label}</p>
      <p className="text-[18px] font-bold tabular-nums text-text-primary leading-tight mt-2">{valor}</p>
      {detall && <p className="text-[10px] text-text-secondary mt-2 leading-snug">{detall}</p>}
    </div>
  );
}
