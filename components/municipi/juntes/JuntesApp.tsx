"use client";

/**
 * Pestanya «Junta de Govern»: actes de la Junta de Govern Local importades
 * (PDF d'esPublico Gestiona i similars), descompostes en acords. Importació
 * amb arrossegar i deixar anar, xifres del període i llista de sessions.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileUp, Gavel, Loader2, Search, Sparkles, UploadCloud } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { HeroCard } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { CATEGORIES_ACORD, categoriaAcordInfo, fmtEur, type JuntaLlista, type ResultatImportJunta } from "@/lib/municipi-juntes";
import { ChipCategoria, EstatIaJunta } from "./ui";

function fmtData(iso: string): string {
  return new Date(iso).toLocaleDateString("ca-ES", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
}

export function JuntesApp() {
  const { apiBase, basePath, can } = useMunicipi();
  const { toast } = useToast();
  const [items, setItems] = useState<JuntaLlista[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtre, setFiltre] = useState("");
  const [categoria, setCategoria] = useState<string | null>(null);
  const potEditar = can("juntes", "EDIT");

  const carrega = useCallback(async () => {
    try {
      const r = await fetch(`${apiBase}/juntes`, { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      setItems((await r.json()).items);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'han pogut carregar les juntes");
    }
  }, [apiBase]);

  useEffect(() => {
    void carrega();
  }, [carrega]);

  // Mentre hi ha sessions en anàlisi, es refresca la llista
  const enCurs = items?.some((j) => j.iaEstat === "PENDENT" || j.iaEstat === "PROCESSANT");
  useEffect(() => {
    if (!enCurs) return;
    const t = setInterval(() => void carrega(), 8000);
    return () => clearInterval(t);
  }, [enCurs, carrega]);

  const totals = useMemo(() => {
    const t = { sessions: 0, acords: 0, import: 0, perCat: {} as Record<string, number> };
    for (const j of items ?? []) {
      t.sessions++;
      t.acords += j.numAcords;
      t.import += j.importTotal ?? 0;
      for (const [k, v] of Object.entries(j.categories)) t.perCat[k] = (t.perCat[k] ?? 0) + v;
    }
    return t;
  }, [items]);

  const visibles = (items ?? []).filter((j) => {
    if (categoria && !j.categories[categoria]) return false;
    if (!filtre.trim()) return true;
    const f = filtre.toLowerCase();
    return (j.numero ?? "").toLowerCase().includes(f) || (j.resum ?? "").toLowerCase().includes(f) || (j.fitxerNom ?? "").toLowerCase().includes(f);
  });

  return (
    <div className="max-w-5xl space-y-16">
      <HeroCard
        titleAs="h2"
        icon={<Gavel size={20} />}
        eyebrow="Junta de Govern Local"
        title="Acords de la Junta de Govern"
        subtitle="Importa les actes de la JGL: Clio en separa cada acord (expedient, votació, resolució, imports i beneficiaris) i la IA en destaca el que és rellevant per fiscalitzar."
        right={
          items && items.length > 0 ? (
            <Link href={`${basePath}/cerca?fonts=JUNTA`} className="inline-flex items-center gap-6 h-[34px] px-12 rounded-small bg-white/15 text-white text-[12px] font-semibold ring-1 ring-inset ring-white/20 hover:bg-white/25">
              <Search size={13} /> Cerca als acords
            </Link>
          ) : null
        }
      />

      {potEditar && <Importador onImportat={() => void carrega()} toast={toast} apiBase={apiBase} />}

      {error && <p role="alert" className="rounded-card border border-red-200 bg-red-50 p-12 text-[13px] text-red-800">{error}</p>}

      {!items && !error && <div className="h-[200px] rounded-[16px] bg-slate-200/70 animate-pulse" aria-busy="true" />}

      {items && items.length > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-10">
            <Xifra label="Sessions" valor={totals.sessions.toLocaleString("ca-ES")} />
            <Xifra label="Acords" valor={totals.acords.toLocaleString("ca-ES")} />
            <Xifra label="Import detectat" valor={fmtEur(totals.import)} />
            <Xifra label="Mitjana d'acords" valor={(totals.acords / Math.max(1, totals.sessions)).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} />
          </div>

          <div className="rounded-[16px] border border-border bg-surface shadow-card p-12 sm:p-16 space-y-10">
            <p className="text-[11px] font-bold uppercase tracking-[1.2px] text-text-secondary">Acords per categoria</p>
            <div className="flex flex-wrap gap-6">
              {CATEGORIES_ACORD.filter((c) => totals.perCat[c.id]).sort((a, b) => (totals.perCat[b.id] ?? 0) - (totals.perCat[a.id] ?? 0)).map((c) => (
                <button key={c.id} type="button" onClick={() => setCategoria(categoria === c.id ? null : c.id)} aria-pressed={categoria === c.id} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-pill">
                  <ChipCategoria id={c.id} actiu={categoria === c.id} n={totals.perCat[c.id]} />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-8">
            <div className="relative flex-1 max-w-[360px]">
              <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden />
              <input value={filtre} onChange={(e) => setFiltre(e.target.value)} placeholder="Filtra per número o resum" aria-label="Filtra les sessions" className="w-full h-[34px] pl-30 pr-10 rounded-small border border-border bg-white text-[13px] focus:outline-none focus:ring-2 focus:ring-brand/30" />
            </div>
            {categoria && (
              <button type="button" onClick={() => setCategoria(null)} className="text-[12px] text-brand font-semibold">
                Treu «{categoriaAcordInfo(categoria).label}»
              </button>
            )}
          </div>

          <ul className="space-y-8">
            {visibles.map((j) => (
              <li key={j.id}>
                <Link href={`${basePath}/juntes/${j.id}`} className="group block rounded-card border border-border bg-surface p-14 shadow-card hover:border-brand/40 hover:shadow-card-md transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
                  <div className="flex flex-wrap items-center gap-8">
                    <span className="w-[40px] h-[40px] rounded-card bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0"><Gavel size={17} aria-hidden /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-text-primary group-hover:text-brand">{j.numero ?? "Sessió sense número"} <span className="font-normal text-text-secondary">· {j.tipusConvocatoria ?? "Sessió"}</span></p>
                      <p className="text-[12px] text-text-secondary">{fmtData(j.data)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[13px] font-semibold text-text-primary">{j.numAcords} acords</p>
                      {j.importTotal ? <p className="text-[11px] text-text-secondary">{fmtEur(j.importTotal)}</p> : null}
                    </div>
                    <EstatIaJunta estat={j.iaEstat} />
                  </div>
                  {j.resum && <p className="mt-8 text-[12px] text-text-secondary leading-relaxed line-clamp-2">{j.resum}</p>}
                  <div className="mt-8 flex flex-wrap gap-4">
                    {Object.entries(j.categories).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => <ChipCategoria key={k} id={k} n={n} petit />)}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}

      {items && items.length === 0 && (
        <div className="rounded-[16px] border border-dashed border-border bg-surface/60 p-24 text-center space-y-8">
          <Gavel size={22} className="mx-auto text-text-tertiary" aria-hidden />
          <p className="text-[14px] font-semibold text-text-primary">Encara no hi ha cap acta de la Junta de Govern</p>
          <p className="text-[12px] text-text-secondary max-w-[460px] mx-auto">
            {potEditar ? "Arrossega les actes en PDF a dalt. Es detecten els duplicats i cada acord queda cercable des del cercador universal i seleccionable per preparar el ple." : "Quan algú amb permís n'importi, les veuràs aquí."}
          </p>
        </div>
      )}
    </div>
  );
}

function Xifra({ label, valor }: { label: string; valor: string }) {
  return (
    <div className="rounded-card border border-border bg-surface shadow-card px-14 py-12">
      <p className="text-[10px] font-bold uppercase tracking-[1.2px] text-text-secondary">{label}</p>
      <p className="mt-2 text-[20px] font-bold text-text-primary tabular-nums">{valor}</p>
    </div>
  );
}

function Importador({ apiBase, onImportat, toast }: { apiBase: string; onImportat: () => void; toast: (m: string, t?: "success" | "error" | "info") => void }) {
  const [sobre, setSobre] = useState(false);
  const [pujant, setPujant] = useState(false);
  const [resultats, setResultats] = useState<ResultatImportJunta[] | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const puja = async (files: File[]) => {
    const valids = files.filter((f) => /\.(pdf|docx|txt)$/i.test(f.name));
    if (!valids.length) {
      toast("Només s'accepten actes en PDF, DOCX o TXT", "error");
      return;
    }
    setPujant(true);
    setResultats(null);
    try {
      const fd = new FormData();
      for (const f of valids.slice(0, 20)) fd.append("files", f);
      const r = await fetch(`${apiBase}/juntes/import`, { method: "POST", body: fd });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error ?? `Error ${r.status}`);
      setResultats(j.results);
      if (j.creades) toast(`${j.creades} ${j.creades === 1 ? "acta importada" : "actes importades"}${j.encuatsIa ? " · analitzant amb IA" : ""}`, "success");
      onImportat();
    } catch (e) {
      toast(e instanceof Error ? e.message : "No s'ha pogut importar", "error");
    } finally {
      setPujant(false);
    }
  };

  return (
    <div className="space-y-8">
      <div
        onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => { e.preventDefault(); setSobre(false); void puja(Array.from(e.dataTransfer.files)); }}
        className={`rounded-[16px] border-2 border-dashed p-16 sm:p-20 flex flex-col sm:flex-row items-center gap-12 transition-colors ${sobre ? "border-brand bg-brand-light/40" : "border-border bg-surface"}`}
      >
        <span className="w-[44px] h-[44px] rounded-card bg-slate-100 text-text-secondary flex items-center justify-center shrink-0">
          {pujant ? <Loader2 size={20} className="animate-spin" /> : <UploadCloud size={20} aria-hidden />}
        </span>
        <div className="flex-1 text-center sm:text-left">
          <p className="text-[13px] font-semibold text-text-primary">{pujant ? "Llegint les actes…" : "Arrossega aquí les actes de la Junta de Govern"}</p>
          <p className="text-[12px] text-text-secondary">PDF, DOCX o TXT · fins a 20 fitxers de 25 MB · els duplicats es detecten sols</p>
        </div>
        <button type="button" disabled={pujant} onClick={() => input.current?.click()} className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold hover:bg-brand-hover shadow-sm disabled:opacity-60">
          <FileUp size={14} /> Tria fitxers
        </button>
        <input ref={input} type="file" multiple accept=".pdf,.docx,.txt" className="sr-only" onChange={(e) => { void puja(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      </div>
      {resultats && (
        <ul className="rounded-card border border-border bg-surface divide-y divide-border text-[12px]" aria-label="Resultat de la importació">
          {resultats.map((r, i) => (
            <li key={i} className="flex items-center gap-8 px-12 py-8">
              {r.ok ? <CheckCircle2 size={14} className="text-emerald-600 shrink-0" /> : <AlertTriangle size={14} className={`${r.duplicat ? "text-amber-600" : "text-red-600"} shrink-0`} />}
              <span className="truncate flex-1 text-text-primary">{r.filename}</span>
              <span className="text-text-secondary shrink-0">
                {r.ok ? (
                  <>
                    {r.numero ?? "Sessió"} · {r.acords} acords <Sparkles size={11} className="inline text-brand" aria-hidden />
                  </>
                ) : (
                  r.error
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
