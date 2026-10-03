"use client";

/**
 * Detall d'una sessió de la Junta de Govern Local: capçalera (assistents,
 * excusats, durada), resum IA i tots els acords amb el text íntegre
 * desplegable. ?acord=<id> obre i porta a un acord concret (cercador).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, ChevronDown, Clock, Download, FileText, Gavel, Loader2, MapPin, RefreshCw, Sparkles, Trash2, UserX, Users } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useToast } from "@/components/ui/Toast";
import { CATEGORIES_ACORD, fmtEur, refluirText, TIPUS_ALERTA_ACORD_LABEL, type AcordJunta, type JuntaDetall as Junta } from "@/lib/municipi-juntes";
import { ChipCategoria, EstatIaJunta, Rellevancia } from "./ui";

export function JuntaDetall({ id }: { id: string }) {
  const { apiBase, basePath, can } = useMunicipi();
  const { toast } = useToast();
  const router = useRouter();
  const sp = useSearchParams();
  const acordInicial = sp.get("acord");
  const [j, setJ] = useState<Junta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [obert, setObert] = useState<Set<string>>(() => new Set(acordInicial ? [acordInicial] : []));
  const [categoria, setCategoria] = useState<string | null>(null);
  const [nomesAlertes, setNomesAlertes] = useState(false);

  const carrega = useCallback(async () => {
    try {
      const r = await fetch(`${apiBase}/juntes/${id}`, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 404 ? "Aquesta sessió no existeix o s'ha esborrat" : `Error ${r.status}`);
      setJ(await r.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut carregar");
    }
  }, [apiBase, id]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  useEffect(() => {
    if (!j || (j.iaEstat !== "PENDENT" && j.iaEstat !== "PROCESSANT")) return;
    const t = setInterval(() => void carrega(), 6000);
    return () => clearInterval(t);
  }, [j, carrega]);

  useEffect(() => {
    if (j && acordInicial) document.getElementById(`acord-${acordInicial}`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [j, acordInicial]);

  const categories = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of j?.acords ?? []) m[a.categoria ?? "ALTRE"] = (m[a.categoria ?? "ALTRE"] ?? 0) + 1;
    return m;
  }, [j]);

  if (error) return <p role="alert" className="max-w-5xl rounded-card border border-red-200 bg-red-50 p-12 text-[13px] text-red-800">{error}</p>;
  if (!j) return <div className="max-w-5xl h-[260px] rounded-[16px] bg-slate-200/70 animate-pulse" aria-busy="true" />;

  const reanalitza = async () => {
    const r = await fetch(`${apiBase}/juntes/${id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accio: "analitzar" }) });
    const d = await r.json().catch(() => null);
    if (!r.ok) return toast(d?.error ?? "No s'ha pogut encuar", "error");
    toast("Anàlisi IA encuada", "success");
    void carrega();
  };
  const esborra = async () => {
    if (!confirm(`Segur que vols esborrar la sessió ${j.numero ?? ""} i els seus ${j.numAcords} acords?`)) return;
    const r = await fetch(`${apiBase}/juntes/${id}`, { method: "DELETE" });
    if (!r.ok) return toast("No s'ha pogut esborrar", "error");
    toast("Sessió esborrada", "success");
    router.push(`${basePath}/juntes`);
  };

  const acords = j.acords.filter((a) => (!categoria || (a.categoria ?? "ALTRE") === categoria) && (!nomesAlertes || a.alertes.length > 0));
  const seccions: Array<{ clau: string; titol: string; acords: AcordJunta[] }> = [];
  for (const a of acords) {
    const clau = a.seccio ?? "—";
    let s = seccions.find((x) => x.clau === clau);
    if (!s) seccions.push((s = { clau, titol: a.seccioTitol ?? "Acords", acords: [] }));
    s.acords.push(a);
  }
  const ambAlertes = j.acords.filter((a) => a.alertes.length).length;

  return (
    <div className="max-w-5xl space-y-14">
      <Link href={`${basePath}/juntes`} className="inline-flex items-center gap-5 text-[12px] text-text-secondary hover:text-text-primary">
        <ArrowLeft size={13} /> Totes les sessions
      </Link>

      <header className="rounded-[16px] border border-border bg-surface shadow-card p-16 sm:p-20 space-y-14">
        <div className="flex flex-wrap items-start gap-12">
          <span className="w-[48px] h-[48px] rounded-card bg-gradient-to-br from-emerald-500 to-emerald-700 text-white flex items-center justify-center shrink-0 shadow-card"><Gavel size={20} aria-hidden /></span>
          <div className="flex-1 min-w-[200px]">
            <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Junta de Govern Local · {j.tipusConvocatoria ?? "Sessió"}</p>
            <h2 className="text-[20px] font-bold text-text-primary leading-tight">{j.numero ?? "Sessió"}</h2>
            <p className="text-[13px] text-text-secondary">{new Date(j.data).toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <EstatIaJunta estat={j.iaEstat} />
            {j.teFitxer && (
              <a href={`${apiBase}/juntes/${id}/fitxer?inline=1`} target="_blank" rel="noopener" className="inline-flex items-center gap-5 h-[30px] px-10 rounded-small border border-border bg-white text-[12px] font-medium text-text-primary hover:border-slate-300">
                <FileText size={13} /> Acta
              </a>
            )}
            {j.teFitxer && (
              <a href={`${apiBase}/juntes/${id}/fitxer`} className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-small border border-border bg-white text-text-secondary hover:text-text-primary" aria-label="Descarrega l'acta">
                <Download size={13} />
              </a>
            )}
            {can("juntes", "EDIT") && (
              <button type="button" onClick={() => void reanalitza()} disabled={j.iaEstat === "PROCESSANT" || j.iaEstat === "PENDENT"} className="inline-flex items-center gap-5 h-[30px] px-10 rounded-small border border-border bg-white text-[12px] font-medium text-text-primary hover:border-slate-300 disabled:opacity-50">
                {j.iaEstat === "PROCESSANT" ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Analitza amb IA
              </button>
            )}
            {can("juntes.eliminar", "EDIT") && (
              <button type="button" onClick={() => void esborra()} className="inline-flex items-center justify-center w-[30px] h-[30px] rounded-small border border-red-200 bg-white text-red-600 hover:bg-red-50" aria-label="Esborra la sessió">
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-10 text-[12px]">
          <Dada icon={<Gavel size={13} />} label="Acords" valor={String(j.numAcords)} />
          <Dada icon={<Sparkles size={13} />} label="Import detectat" valor={fmtEur(j.importTotal)} />
          <Dada icon={<Clock size={13} />} label="Durada" valor={j.durada ?? "—"} />
          <Dada icon={<MapPin size={13} />} label="Lloc" valor={j.lloc ?? "—"} />
        </dl>

        {(j.assistents.length > 0 || j.excusats.length > 0) && (
          <details className="group rounded-card bg-slate-50 border border-border">
            <summary className="flex items-center gap-6 px-12 py-8 cursor-pointer text-[12px] font-semibold text-text-primary list-none">
              <Users size={13} className="text-text-tertiary" /> {j.assistents.length} assistents{j.excusats.length ? ` · ${j.excusats.length} excusats` : ""}
              <ChevronDown size={13} className="ml-auto transition-transform group-open:rotate-180" />
            </summary>
            <ul className="px-12 pb-10 grid sm:grid-cols-2 gap-x-16 gap-y-4 text-[12px]">
              {j.assistents.map((p, i) => (
                <li key={i} className="text-text-primary">
                  {p.nom} <span className="text-text-secondary">· {[p.carrec, p.grup].filter(Boolean).join(", ")}</span>
                </li>
              ))}
              {j.excusats.map((p, i) => (
                <li key={`e${i}`} className="text-text-secondary inline-flex items-center gap-4">
                  <UserX size={11} aria-hidden /> {p.nom} (excusa l&apos;assistència)
                </li>
              ))}
            </ul>
          </details>
        )}

        {j.resum && (
          <div className="rounded-card border border-brand/20 bg-brand-light/40 p-12">
            <p className="text-[10px] font-bold uppercase tracking-[1.2px] text-brand mb-4 inline-flex items-center gap-4"><Sparkles size={11} /> Resum IA</p>
            <p className="text-[13px] text-text-primary leading-relaxed">{j.resum}</p>
          </div>
        )}
        {j.iaEstat === "ERROR" && j.iaError && (
          <p className="text-[12px] text-red-700 bg-red-50 border border-red-200 rounded-card px-12 py-8">L&apos;anàlisi IA ha fallat: {j.iaError}</p>
        )}
      </header>

      <div className="flex flex-wrap items-center gap-6">
        <button type="button" onClick={() => setCategoria(null)} aria-pressed={!categoria} className={`h-[26px] px-10 rounded-pill text-[12px] font-semibold border ${!categoria ? "bg-slate-800 text-white border-slate-800" : "bg-white text-text-secondary border-border"}`}>
          Tots · {j.acords.length}
        </button>
        {CATEGORIES_ACORD.filter((c) => categories[c.id]).map((c) => (
          <button key={c.id} type="button" onClick={() => setCategoria(categoria === c.id ? null : c.id)} aria-pressed={categoria === c.id} className="rounded-pill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <ChipCategoria id={c.id} n={categories[c.id]} actiu={categoria === c.id} />
          </button>
        ))}
        {ambAlertes > 0 && (
          <button type="button" onClick={() => setNomesAlertes((v) => !v)} aria-pressed={nomesAlertes} className={`ml-auto inline-flex items-center gap-5 h-[26px] px-10 rounded-pill text-[12px] font-semibold border ${nomesAlertes ? "bg-amber-100 text-amber-900 border-amber-300" : "bg-white text-amber-800 border-amber-200"}`}>
            <AlertTriangle size={12} /> Amb alertes · {ambAlertes}
          </button>
        )}
      </div>

      {seccions.map((s) => (
        <section key={s.clau} className="space-y-8">
          <h3 className="text-[11px] font-bold uppercase tracking-[1.2px] text-text-secondary">{s.clau !== "—" ? `${s.clau}) ` : ""}{s.titol}</h3>
          <ol className="space-y-8">
            {s.acords.map((a) => (
              <li key={a.id} id={`acord-${a.id}`} className="scroll-mt-16">
                <Acord
                  a={a}
                  obert={obert.has(a.id)}
                  destacat={a.id === acordInicial}
                  onToggle={() => setObert((o) => { const n = new Set(o); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); return n; })}
                />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

function Dada({ icon, label, valor }: { icon: React.ReactNode; label: string; valor: string }) {
  return (
    <div className="rounded-card bg-slate-50 border border-border px-10 py-8">
      <dt className="flex items-center gap-4 text-[10px] font-bold uppercase tracking-[1px] text-text-secondary">{icon}{label}</dt>
      <dd className="mt-2 text-[13px] font-semibold text-text-primary truncate" title={valor}>{valor}</dd>
    </div>
  );
}

function Acord({ a, obert, destacat, onToggle }: { a: AcordJunta; obert: boolean; destacat: boolean; onToggle: () => void }) {
  return (
    <article className={`rounded-card border bg-surface shadow-card ${destacat ? "border-brand ring-2 ring-brand/20" : "border-border"}`}>
      <button type="button" onClick={onToggle} aria-expanded={obert} className="w-full text-left p-12 sm:p-14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-card">
        <div className="flex flex-wrap items-center gap-6 mb-6">
          <span className="text-[11px] font-bold text-text-tertiary tabular-nums">#{a.ordre}</span>
          {a.expedient && <span className="text-[11px] font-semibold text-text-secondary">Exp. {a.expedient}</span>}
          <ChipCategoria id={a.categoria} petit />
          {a.resultat && (
            <span className={`text-[10px] font-semibold px-6 py-[1px] rounded-pill ${/desfav|denega|rebutj/i.test(a.resultat) ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>
              {a.resultat}{a.tipusMajoria ? ` · ${a.tipusMajoria}` : ""}
            </span>
          )}
          {a.vots && <span className="text-[10px] text-text-tertiary tabular-nums">{a.vots.aFavor}–{a.vots.enContra}–{a.vots.abstencions}</span>}
          <Rellevancia valor={a.rellevancia} />
          {a.importTotal != null && a.importTotal > 0 && <span className="ml-auto text-[13px] font-bold text-text-primary tabular-nums">{fmtEur(a.importTotal)}</span>}
        </div>
        <p className="text-[13px] font-semibold text-text-primary leading-snug">{a.titol}</p>
        {a.resum && <p className="mt-4 text-[12px] text-text-secondary leading-relaxed">{a.resum}</p>}
        {a.alertes.length > 0 && (
          <ul className="mt-8 space-y-4">
            {a.alertes.map((al, i) => (
              <li key={i} className="flex items-start gap-6 text-[12px] text-amber-900 bg-amber-50 border border-amber-200 rounded-small px-8 py-5">
                <AlertTriangle size={12} className="mt-[2px] shrink-0" aria-hidden />
                <span><strong>{TIPUS_ALERTA_ACORD_LABEL[al.tipus as keyof typeof TIPUS_ALERTA_ACORD_LABEL] ?? al.tipus}:</strong> {al.text}</span>
              </li>
            ))}
          </ul>
        )}
        <span className="mt-6 inline-flex items-center gap-4 text-[11px] font-semibold text-brand">
          {obert ? "Amaga el text" : "Mostra el text íntegre"} <ChevronDown size={12} className={`transition-transform ${obert ? "rotate-180" : ""}`} />
        </span>
      </button>
      {obert && (
        <div className="border-t border-border px-12 sm:px-14 py-12 space-y-10">
          {a.beneficiaris.length > 0 && (
            <p className="text-[12px] text-text-secondary"><strong className="text-text-primary">Beneficiaris:</strong> {a.beneficiaris.join(" · ")}</p>
          )}
          {a.resolucio && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-secondary mb-4">Resolució</p>
              <p className="text-[12px] text-text-primary leading-relaxed whitespace-pre-line">{refluirText(a.resolucio)}</p>
            </div>
          )}
          <details>
            <summary className="cursor-pointer text-[11px] font-semibold text-text-secondary">Fets i fonaments de dret</summary>
            <p className="mt-6 text-[12px] text-text-secondary leading-relaxed whitespace-pre-line">{refluirText(a.text)}</p>
          </details>
        </div>
      )}
    </article>
  );
}
