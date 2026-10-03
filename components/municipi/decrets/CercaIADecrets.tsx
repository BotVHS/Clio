"use client";

/**
 * Cerca IA sobre els decrets: pregunta en llenguatge natural → passos en
 * directe (entendre, cercar, verificar, agregar, redactar), resposta amb cites
 * [REF:id] clicables, gràfic/taula de les xifres calculades i llista de decrets.
 */

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowUpRight, Check, Loader2, RotateCcw, Search, ShieldCheck, Sparkles, Target } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { PREGUNTES_EXEMPLE, type CercaDecretsEvent, type DecretHit, type EntesaConsulta, type EstadistiquesCerca, type PasCerca } from "@/lib/municipi-decrets-cerca";
import { categoriaInfo } from "@/lib/municipi-decrets-ia";
import { labelMes } from "@/lib/municipi-decrets-stats";
import { AlertesBadge, BarraProgres, BarresHoritzontals, CategoriaBadge, eurosCurts, formatDia, RellevanciaPips } from "./ui";

const PASSOS: { id: PasCerca; label: string }[] = [
  { id: "understanding", label: "Entendre" },
  { id: "searching", label: "Cercar" },
  { id: "verifying", label: "Verificar" },
  { id: "aggregating", label: "Agregar" },
  { id: "interpreting", label: "Redactar" },
];

const TIPUS_LABEL: Record<string, string> = {
  RECOMPTE: "Recompte",
  TENDENCIA: "Tendència",
  LLISTA: "Llista",
  IMPORT: "Import",
  RESPOSTA: "Resposta",
};

interface EstatCerca {
  estat: "inicial" | "cercant" | "fet" | "error";
  consulta: string;
  pas: PasCerca | null;
  pasMsg: string;
  progres: { fet: number; total: number } | null;
  entesa: EntesaConsulta | null;
  model: string;
  stats: EstadistiquesCerca | null;
  hits: DecretHit[];
  resposta: string | null;
  error: string | null;
  iniciatAt: number | null;
  acabatAt: number | null;
}

const INICIAL: EstatCerca = {
  estat: "inicial", consulta: "", pas: null, pasMsg: "", progres: null, entesa: null, model: "",
  stats: null, hits: [], resposta: null, error: null, iniciatAt: null, acabatAt: null,
};

function useCercaDecrets() {
  const { apiBase } = useMunicipi();
  const [st, setSt] = useState<EstatCerca>(INICIAL);
  const ctrl = useRef<AbortController | null>(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  const aplica = useCallback((ev: CercaDecretsEvent) => {
    setSt((s) => {
      switch (ev.type) {
        case "step":
          return { ...s, pas: ev.step, pasMsg: ev.msg, progres: ev.progres ?? (ev.step === s.pas ? s.progres : null) };
        case "understood":
          return { ...s, entesa: ev.entesa, model: ev.model };
        case "stats":
          return { ...s, stats: ev.stats };
        case "hits":
          return { ...s, hits: ev.hits };
        case "done":
          return { ...s, estat: "fet", pas: null, resposta: ev.answer, hits: ev.hits, stats: ev.stats ?? s.stats, acabatAt: Date.now() };
        case "error":
          return { ...s, estat: "error", pas: null, error: ev.msg, acabatAt: Date.now() };
        default:
          return s;
      }
    });
  }, []);

  const cerca = useCallback(
    async (query: string) => {
      const consulta = query.trim();
      if (consulta.length < 2) return;
      ctrl.current?.abort();
      const ac = new AbortController();
      ctrl.current = ac;
      setSt({ ...INICIAL, estat: "cercant", consulta, pas: "understanding", pasMsg: "Entenent la pregunta…", iniciatAt: Date.now() });
      try {
        const res = await fetch(`${apiBase}/decrets/cerca-ia`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: consulta }),
          signal: ac.signal,
        });
        if (!res.ok || !res.body) {
          const d = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(d.error || `Error ${res.status}`);
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = "";
        let acabat = false;
        const processa = (line: string) => {
          if (!line.trim()) return;
          try {
            const ev = JSON.parse(line) as CercaDecretsEvent;
            if (ev.type === "done" || ev.type === "error") acabat = true;
            aplica(ev);
          } catch {
            /* línia malformada */
          }
        };
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop() ?? "";
          lines.forEach(processa);
        }
        processa(buf + decoder.decode());
        if (!acabat && !ac.signal.aborted) aplica({ type: "error", msg: "La connexió s'ha tallat abans d'acabar la resposta." });
      } catch (e) {
        if (ac.signal.aborted) return;
        aplica({ type: "error", msg: e instanceof Error ? e.message : "Error de connexió" });
      } finally {
        if (ctrl.current === ac) ctrl.current = null;
      }
    },
    [apiBase, aplica]
  );

  const reinicia = useCallback(() => {
    ctrl.current?.abort();
    ctrl.current = null;
    setSt(INICIAL);
  }, []);

  return { ...st, cerca, reinicia };
}

/** `consultaInicial`: pregunta enviada des del cercador global (`n` canvia a cada enviament). */
export function CercaIADecrets({ consultaInicial }: { consultaInicial?: { text: string; n: number } | null }) {
  const ia = useCercaDecrets();
  const [text, setText] = useState(consultaInicial?.text ?? "");
  const cercant = ia.estat === "cercant";

  const envia = (q: string) => {
    setText(q);
    void ia.cerca(q);
  };

  const { cerca } = ia;
  useEffect(() => {
    if (!consultaInicial?.text) return;
    setText(consultaInicial.text);
    void cerca(consultaInicial.text);
  }, [consultaInicial, cerca]);

  return (
    <div className="space-y-14">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          envia(text);
        }}
        className="rounded-card border border-border bg-surface shadow-card p-12 space-y-10"
      >
        <label htmlFor="decrets-cerca-ia" className="flex items-center gap-6 text-[12px] font-bold uppercase tracking-[1px] text-text-secondary">
          <Sparkles size={13} className="text-brand" aria-hidden /> Pregunta als decrets
        </label>
        <div className="flex flex-col sm:flex-row gap-8">
          <textarea
            id="decrets-cerca-ia"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                envia(text);
              }
            }}
            rows={2}
            maxLength={500}
            placeholder="P. ex.: quants decrets van sobre robatoris o furts amb violència?"
            className="flex-1 min-w-0 rounded-small border border-border bg-background px-10 py-8 text-[13px] leading-relaxed resize-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          />
          <ActionButton type="submit" disabled={text.trim().length < 2} loading={cercant} className="sm:self-stretch sm:h-auto">
            {!cercant && <Search size={14} aria-hidden />} Cerca
          </ActionButton>
        </div>
        {ia.estat === "inicial" && (
          <div className="flex flex-wrap gap-6">
            {PREGUNTES_EXEMPLE.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => envia(p)}
                className="text-left text-[12px] px-10 py-5 rounded-pill border border-border bg-background text-text-secondary hover:text-text-primary hover:border-slate-300 transition-colors"
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </form>

      {cercant && <Progres ia={ia} />}

      {ia.entesa && (
        <div className="flex flex-wrap items-center gap-x-8 gap-y-6 px-2 text-[12px] text-text-secondary">
          <Target size={13} className="text-text-tertiary shrink-0" aria-hidden />
          <span className="text-[11px] font-bold uppercase tracking-wide px-6 rounded-pill bg-slate-700 text-white">{TIPUS_LABEL[ia.entesa.tipus] ?? ia.entesa.tipus}</span>
          <span className="min-w-0">{ia.entesa.criteri}</span>
          {ia.entesa.categories.map((c) => <CategoriaBadge key={c} categoria={c} size="sm" />)}
          {(ia.entesa.desde || ia.entesa.fins) && (
            <span className="text-[11px] tabular-nums">
              {ia.entesa.desde ? formatDia(ia.entesa.desde) : "…"} – {ia.entesa.fins ? formatDia(ia.entesa.fins) : "avui"}
            </span>
          )}
        </div>
      )}

      {ia.estat === "error" && (
        <div role="alert" className="flex flex-col sm:flex-row sm:items-start gap-12 rounded-card border border-red-200 bg-red-50 p-14">
          <AlertTriangle size={18} className="text-red-600 shrink-0" aria-hidden />
          <div className="flex-1 min-w-0">
            <p className="text-[13px] font-semibold text-red-800">No s&apos;ha pogut completar la cerca IA</p>
            <p className="text-[12px] text-red-700 mt-2 break-words">{ia.error}</p>
          </div>
          <div className="flex gap-6 shrink-0">
            <ActionButton size="sm" variant="secondary" onClick={() => void ia.cerca(ia.consulta)}>
              <RotateCcw size={12} aria-hidden /> Torna-ho a provar
            </ActionButton>
          </div>
        </div>
      )}

      {ia.estat === "fet" && ia.resposta != null && (
        <Resposta ia={ia} onNova={() => { ia.reinicia(); setText(""); }} />
      )}

      {ia.stats && <XifresCerca stats={ia.stats} />}

      {ia.hits.length > 0 && <LlistaHits hits={ia.hits} stats={ia.stats} />}
    </div>
  );
}

// ─── Progrés ─────────────────────────────────────────────────────────────────

function Progres({ ia }: { ia: EstatCerca }) {
  const [ara, setAra] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAra(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const idx = Math.max(0, PASSOS.findIndex((p) => p.id === ia.pas));
  const dins = ia.progres && ia.progres.total ? ia.progres.fet / ia.progres.total : 0.5;
  const pct = ((idx + dins) / PASSOS.length) * 100;
  const segons = ia.iniciatAt ? Math.max(0, Math.round((ara - ia.iniciatAt) / 1000)) : 0;

  return (
    <div className="rounded-card border border-border bg-surface shadow-card overflow-hidden">
      <div className="flex items-center gap-10 px-16 py-10 bg-brand-light border-b border-brand/15">
        <Loader2 size={14} className="text-brand animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="flex-1 min-w-0 text-[13px] font-semibold text-brand truncate" aria-live="polite">{ia.pasMsg}</p>
        <span className="text-[11px] text-brand/70 tabular-nums shrink-0">{segons} s</span>
      </div>
      <div className="px-16 pt-12 pb-14 space-y-10">
        <BarraProgres value={pct} label="Progrés de la cerca IA" barCls="bg-brand" height={4} />
        <ol className="flex flex-wrap items-center gap-y-6">
          {PASSOS.map((p, i) => {
            const fet = i < idx;
            const actiu = i === idx;
            return (
              <li key={p.id} className="flex items-center">
                <span
                  aria-current={actiu ? "step" : undefined}
                  className={`inline-flex items-center gap-4 px-8 py-4 rounded-pill text-[11px] font-semibold border ${
                    fet ? "border-emerald-200 text-emerald-700 bg-emerald-50" : actiu ? "border-brand/40 text-brand bg-brand-light" : "border-border text-text-tertiary bg-background"
                  }`}
                >
                  {fet ? <Check size={10} aria-hidden /> : actiu ? <Loader2 size={10} className="animate-spin motion-reduce:animate-none" aria-hidden /> : null}
                  {p.label}
                </span>
                {i < PASSOS.length - 1 && <span className={`w-[12px] h-[1px] mx-2 ${fet ? "bg-emerald-300" : "bg-border"}`} aria-hidden />}
              </li>
            );
          })}
        </ol>
        {segons > 20 && ia.pas === "understanding" && (
          <p className="text-[11px] text-text-tertiary">Si el model estava aturat, la primera consulta espera que la GPU arrenqui (1-3 minuts).</p>
        )}
      </div>
    </div>
  );
}

// ─── Resposta amb cites ──────────────────────────────────────────────────────

const REF_RE = /(\[REF:[^\]]+\])/g;

function idsDeCita(part: string): string[] | null {
  const m = part.match(/^\[REF:([^\]]+)\]$/);
  if (!m) return null;
  return m[1].split(/[,;]\s*/).map((s) => s.replace(/^REF:/, "").trim()).filter(Boolean);
}

function markdownLinia(text: string, key: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((p, i) => {
    const k = `${key}-${i}`;
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={k} className="font-semibold text-text-primary">{p.slice(2, -2)}</strong>;
    if (/^\*[^*\n]+\*$/.test(p)) return <em key={k}>{p.slice(1, -1)}</em>;
    return <Fragment key={k}>{p}</Fragment>;
  });
}

function Resposta({ ia, onNova }: { ia: EstatCerca; onNova: () => void }) {
  const numeros = useMemo(() => new Map(ia.hits.map((h, i) => [h.id, i + 1])), [ia.hits]);

  const veesCita = (id: string) => {
    const el = document.getElementById(`decret-hit-${id}`);
    if (!el) return;
    const redueix = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: redueix ? "auto" : "smooth", block: "center" });
    el.focus({ preventScroll: true });
  };

  const linies = (ia.resposta ?? "").split("\n");
  return (
    <section aria-labelledby="decrets-ia-resposta" className="rounded-card border border-brand/20 bg-surface shadow-card overflow-hidden">
      <div className="flex flex-wrap items-center gap-8 px-16 py-10 bg-brand-light border-b border-brand/15">
        <Sparkles size={13} className="text-brand" aria-hidden />
        <h3 id="decrets-ia-resposta" className="text-[11px] font-bold uppercase tracking-[1.5px] text-brand">Resposta</h3>
        {ia.iniciatAt && ia.acabatAt && <span className="text-[11px] text-brand/70 tabular-nums">· {Math.max(1, Math.round((ia.acabatAt - ia.iniciatAt) / 1000))} s</span>}
        {ia.model && <span className="text-[11px] text-brand/70 truncate">· {ia.model.split("/").pop()}</span>}
        <ActionButton size="sm" variant="ghost" onClick={onNova} className="ml-auto -my-4 text-brand hover:bg-white/60">
          <RotateCcw size={12} aria-hidden /> Nova cerca
        </ActionButton>
      </div>
      <div className="px-16 py-14 space-y-6 text-[13px] leading-relaxed text-text-primary">
        {linies.map((linia, li) => {
          if (!linia.trim()) return null;
          const vinyeta = /^\s*[-•*]\s+/.test(linia);
          const cos = linia.replace(/^\s*[-•*]\s+/, "").replace(/^#+\s*/, "");
          const parts = cos.split(REF_RE).map((p, pi) => {
            const ids = idsDeCita(p);
            if (!ids) return <Fragment key={pi}>{markdownLinia(p, `${li}-${pi}`)}</Fragment>;
            return (
              <Fragment key={pi}>
                {ids.map((id) =>
                  numeros.has(id) ? (
                    <button
                      key={id}
                      type="button"
                      onClick={() => veesCita(id)}
                      className="inline-flex items-center justify-center min-w-[18px] h-[16px] px-3 mx-[1px] rounded-[4px] bg-brand-light text-brand text-[10px] font-bold align-text-top hover:bg-brand hover:text-white"
                      aria-label={`Veure el decret citat ${numeros.get(id)}`}
                    >
                      {numeros.get(id)}
                    </button>
                  ) : null
                )}
              </Fragment>
            );
          });
          return vinyeta ? (
            <p key={li} className="pl-14 relative">
              <span className="absolute left-2 text-text-tertiary" aria-hidden>•</span>
              {parts}
            </p>
          ) : (
            <p key={li}>{parts}</p>
          );
        })}
      </div>
    </section>
  );
}

// ─── Xifres calculades ───────────────────────────────────────────────────────

function XifresCerca({ stats }: { stats: EstadistiquesCerca }) {
  const grups = stats.grups.slice(-24);
  const esPeriode = stats.agruparPer === "mes" || stats.agruparPer === "trimestre" || stats.agruparPer === "any";
  return (
    <section aria-label="Xifres calculades" className="rounded-card border border-border bg-surface shadow-card p-14 space-y-14">
      <div className="flex flex-wrap gap-x-24 gap-y-8 items-end">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary">Decrets</p>
          <p className="text-[24px] font-bold tabular-nums leading-tight">{stats.total.toLocaleString("ca-ES")}</p>
        </div>
        {stats.euros > 0 && (
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[1px] text-text-tertiary">Import</p>
            <p className="text-[24px] font-bold tabular-nums leading-tight">{eurosCurts(stats.euros)}</p>
          </div>
        )}
        <p className="flex items-center gap-6 text-[11px] text-text-secondary flex-1 min-w-[200px]">
          {stats.verificat ? (
            <>
              <ShieldCheck size={13} className="text-emerald-600 shrink-0" aria-hidden />
              Recompte verificat decret a decret ({stats.revisats.toLocaleString("ca-ES")} candidats revisats d&apos;un total de {stats.universe.toLocaleString("ca-ES")} decrets)
            </>
          ) : stats.candidats ? (
            <>Estimació: {stats.candidats} candidats per similitud (sense verificació completa)</>
          ) : (
            <>Calculat sobre {stats.universe.toLocaleString("ca-ES")} decrets analitzats</>
          )}
        </p>
      </div>

      {grups.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary mb-8">Per {stats.agruparPer}</p>
          <BarresHoritzontals
            max={24}
            files={grups.map((g) => ({
              clau: g.clau,
              label: esPeriode && stats.agruparPer === "mes" ? labelMes(g.clau) : g.label,
              valor: g.n,
              detall: g.euros ? eurosCurts(g.euros) : undefined,
              color: stats.agruparPer === "categoria" ? categoriaInfo(g.clau).color : undefined,
            }))}
          />
        </div>
      )}

      {stats.topBeneficiaris.length > 0 && stats.agruparPer !== "beneficiari" && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary mb-8">Beneficiaris</p>
          <BarresHoritzontals
            max={8}
            files={stats.topBeneficiaris.map((b) => ({
              clau: b.clau,
              label: b.nom,
              valor: b.n,
              detall: b.euros ? eurosCurts(b.euros) : undefined,
              avis: b.riscFraccionament ? <AlertTriangle size={12} className="text-red-600" aria-label="Risc de fraccionament" /> : undefined,
            }))}
          />
        </div>
      )}

      {stats.tendencies.length > 0 && (
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-text-secondary mb-8">
            Tendències{stats.finestres ? ` (${labelMes(stats.finestres.recent[0])}–${labelMes(stats.finestres.recent[1])} vs. 3 mesos anteriors)` : ""}
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-4">
            {stats.tendencies.slice(0, 10).map((t) => (
              <li key={`${t.dimensio}:${t.clau}`} className="flex items-center gap-8 text-[12px]">
                <ArrowUpRight size={12} className={t.delta > 0 ? "text-red-600" : "text-emerald-600 rotate-90"} aria-hidden />
                <span className="flex-1 min-w-0 truncate">{t.label}</span>
                <span className="tabular-nums text-text-secondary">{t.anterior} → <b className="text-text-primary">{t.recent}</b></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ─── Decrets trobats ─────────────────────────────────────────────────────────

function LlistaHits({ hits, stats }: { hits: DecretHit[]; stats: EstadistiquesCerca | null }) {
  const { basePath } = useMunicipi();
  return (
    <section aria-labelledby="decrets-ia-hits" className="space-y-8">
      <h3 id="decrets-ia-hits" className="flex items-baseline gap-8 px-2 text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
        Decrets
        <span className="text-[11px] font-medium normal-case tracking-normal text-text-tertiary tabular-nums">
          {stats && stats.total > hits.length ? `${hits.length} de ${stats.total}` : hits.length}
        </span>
      </h3>
      <ol className="space-y-8">
        {hits.map((h, i) => (
          <li key={h.id}>
            <Link
              id={`decret-hit-${h.id}`}
              href={`${basePath}/decrets/${h.id}`}
              className="group flex gap-10 rounded-card border border-border bg-surface p-12 hover:border-slate-300 hover:shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 transition-all"
            >
              <span className="w-[22px] h-[22px] rounded-full bg-background border border-border text-[10px] font-bold text-text-secondary flex items-center justify-center shrink-0">{i + 1}</span>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-6 flex-wrap mb-4">
                  <CategoriaBadge categoria={h.categoria} size="sm" />
                  {h.numero && <span className="text-[11px] text-text-secondary tabular-nums">{h.numero}</span>}
                  <AlertesBadge n={h.numAlertes} />
                  {h.verificat && <span className="inline-flex items-center gap-3 text-[10px] font-semibold text-emerald-700"><ShieldCheck size={10} aria-hidden />Verificat</span>}
                  <span className="text-[11px] text-text-tertiary ml-auto tabular-nums">{formatDia(h.data)}</span>
                </div>
                <p className="text-[13px] font-semibold text-text-primary group-hover:text-brand leading-snug">{h.titol}</p>
                {h.resum && <p className="text-[12px] text-text-secondary mt-3 line-clamp-2">{h.resum}</p>}
                <div className="flex items-center gap-10 mt-4 text-[12px]">
                  {h.importTotal != null && <span className="font-semibold tabular-nums">{eurosCurts(h.importTotal)}</span>}
                  <RellevanciaPips valor={h.rellevancia} />
                </div>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
