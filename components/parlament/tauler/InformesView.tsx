"use client";

/**
 * Informes del tauler: burndown del sprint actiu, velocitat dels sprints
 * tancats i càrrega per persona. Gràfics SVG propis amb tooltip al passar
 * el ratolí, llegenda i vista de taula alternativa.
 * Paleta validada (scripts de dataviz): blau #2a78d6 / taronja #eb6834.
 */

import { createContext, useContext, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, CheckCircle2, Gauge, Table2, TrendingDown } from "lucide-react";
import {
  burndown,
  diesRestants,
  sprintStats,
  type ColumnaDTO,
  type MembreTauler,
  type SprintDTO,
  type SprintTancatDTO,
  type TascaDTO,
} from "@/lib/parlament-espai-tauler";
import { formatDia } from "./ui";

const BLAU = "#2a78d6";
const TARONJA = "#eb6834";
const GRID = "#E8EDF3";
const INK_2 = "#6B7A8D";

interface Props {
  columnes: ColumnaDTO[];
  sprintActiu: SprintDTO | null;
  sprintsTancats: SprintTancatDTO[];
  tasques: TascaDTO[];
  membres: MembreTauler[];
}

export function InformesView({ columnes, sprintActiu, sprintsTancats, tasques, membres }: Props) {
  const finals = useMemo(() => new Set(columnes.filter((c) => c.finalitza).map((c) => c.id)), [columnes]);
  const delSprint = sprintActiu ? tasques.filter((t) => t.sprintId === sprintActiu.id) : [];
  const stats = sprintStats(delSprint.map((t) => ({ punts: t.punts, completadaAt: t.completadaAt, finalitzada: finals.has(t.columnaId) })));
  const vencudes = delSprint.filter((t) => !finals.has(t.columnaId) && t.dataLimit && (diesRestants(t.dataLimit) ?? 0) < 0).length;
  const dies = sprintActiu ? diesRestants(sprintActiu.dataFi) : null;

  return (
    <div className="space-y-16 max-w-6xl">
      {/* Xifres clau */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-12">
        <Tile icon={CheckCircle2} label="Targetes fetes" value={sprintActiu ? `${stats.fetes}/${stats.total}` : "—"} hint={sprintActiu ? sprintActiu.nom : "Cap sprint actiu"} />
        <Tile icon={Gauge} label="Punts completats" value={sprintActiu ? `${stats.puntsFets}/${stats.punts}` : "—"} hint={sprintActiu && stats.punts ? `${Math.round(stats.progres * 100)}% del compromís` : "Sense punts"} />
        <Tile icon={CalendarClock} label="Dies restants" value={dies === null ? "—" : String(Math.max(0, dies))} hint={sprintActiu?.dataFi ? `Fins al ${formatDia(sprintActiu.dataFi, { day: "numeric", month: "long" })}` : "Sense data de fi"} />
        <Tile icon={AlertTriangle} label="Vençudes" value={String(vencudes)} hint="Targetes pendents fora de termini" alert={vencudes > 0} />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-16">
        <ChartCard
          title="Burndown del sprint"
          subtitle={sprintActiu ? `${sprintActiu.nom} · feina restant per dia` : undefined}
          icon={TrendingDown}
          empty={!sprintActiu || !sprintActiu.dataInici || !sprintActiu.dataFi ? "Inicia un sprint amb dates per veure'n el burndown." : delSprint.length === 0 ? "El sprint actiu no té targetes." : null}
        >
          {sprintActiu?.dataInici && sprintActiu.dataFi && (
            <Burndown
              data={burndown(
                delSprint.map((t) => ({ punts: t.punts, completadaAt: t.completadaAt, finalitzada: finals.has(t.columnaId) })),
                new Date(sprintActiu.dataInici),
                new Date(sprintActiu.dataFi)
              )}
            />
          )}
        </ChartCard>

        <ChartCard
          title="Velocitat"
          subtitle="Compromís i feina completada als darrers sprints tancats"
          icon={Gauge}
          empty={sprintsTancats.length === 0 ? "Encara no s'ha tancat cap sprint." : null}
        >
          <Velocitat sprints={[...sprintsTancats].reverse().slice(-8)} />
        </ChartCard>
      </div>

      <ChartCard
        title="Càrrega per persona"
        subtitle={sprintActiu ? "Targetes pendents del sprint actiu" : "Targetes pendents de tot el tauler"}
        icon={Gauge}
        empty={membres.length === 0 ? "Encara no hi ha membres." : null}
      >
        <Carrega
          tasques={(sprintActiu ? delSprint : tasques).filter((t) => !finals.has(t.columnaId))}
          membres={membres}
        />
      </ChartCard>
    </div>
  );
}

function Tile({ icon: Icon, label, value, hint, alert }: { icon: typeof Gauge; label: string; value: string; hint: string; alert?: boolean }) {
  return (
    <div className="rounded-[14px] bg-surface border border-border shadow-card p-14">
      <p className="flex items-center gap-6 text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">
        <Icon size={13} className={alert ? "text-rose-500" : ""} /> {label}
      </p>
      <p className="mt-6 text-[26px] font-bold leading-none tabular-nums text-text-primary">{value}</p>
      <p className={`mt-6 text-[11px] truncate ${alert ? "text-rose-600" : "text-text-secondary"}`}>{hint}</p>
    </div>
  );
}

function ChartCard({
  title, subtitle, icon: Icon, empty, children,
}: {
  title: string;
  subtitle?: string;
  icon: typeof Gauge;
  empty: string | null;
  children: React.ReactNode;
}) {
  const [taula, setTaula] = useState(false);
  return (
    <section className="rounded-[14px] bg-surface border border-border shadow-card p-16">
      <header className="flex items-start gap-10 mb-12">
        <span className="w-[28px] h-[28px] rounded-[8px] bg-brand-light text-brand flex items-center justify-center shrink-0"><Icon size={14} /></span>
        <div className="flex-1 min-w-0">
          <h3 className="text-[14px] font-bold text-text-primary">{title}</h3>
          {subtitle && <p className="text-[12px] text-text-secondary">{subtitle}</p>}
        </div>
        {!empty && (
          <button
            type="button"
            onClick={() => setTaula((t) => !t)}
            aria-pressed={taula}
            className={`flex items-center gap-4 text-[11px] font-semibold px-8 py-4 rounded-small border transition-colors ${taula ? "bg-brand-light text-brand border-brand/30" : "border-border text-text-secondary hover:border-slate-300 hover:text-text-primary"}`}
          >
            <Table2 size={12} /> Taula
          </button>
        )}
      </header>
      {empty ? (
        <p className="py-40 text-center text-[13px] text-text-secondary">{empty}</p>
      ) : (
        <TaulaContext.Provider value={taula}>{children}</TaulaContext.Provider>
      )}
    </section>
  );
}

/** Mode taula de la targeta de gràfic actual (alternativa accessible al gràfic). */
const TaulaContext = createContext(false);

function Llegenda({ items }: { items: Array<{ label: string; color: string; dashed?: boolean; box?: boolean }> }) {
  return (
    <div className="flex flex-wrap gap-14 mb-8 text-[11px] text-text-secondary">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-6">
          {i.box ? (
            <span className="w-[10px] h-[10px] rounded-[2px]" style={{ background: i.color }} />
          ) : (
            <svg width="18" height="6"><line x1="0" y1="3" x2="18" y2="3" stroke={i.color} strokeWidth="2" strokeDasharray={i.dashed ? "4 3" : undefined} /></svg>
          )}
          {i.label}
        </span>
      ))}
    </div>
  );
}

function Taula({ head, rows }: { head: string[]; rows: Array<Array<string | number>> }) {
  return (
    <div className="overflow-x-auto max-h-[260px] overflow-y-auto">
      <table className="w-full text-[12px]">
        <thead className="sticky top-0 bg-surface">
          <tr>{head.map((h, i) => <th key={h} className={`py-6 px-8 font-semibold text-text-secondary border-b border-border ${i ? "text-right" : "text-left"}`}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, k) => (
            <tr key={k} className="border-b border-border/60">
              {r.map((c, i) => <td key={i} className={`py-5 px-8 tabular-nums ${i ? "text-right text-text-primary" : "text-text-secondary"}`}>{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Burndown ────────────────────────────────────────────────────────────────

const W = 640;
const H = 240;
const PAD = { l: 36, r: 12, t: 12, b: 28 };

function Burndown({ data }: { data: ReturnType<typeof burndown> }) {
  const taula = useContext(TaulaContext);
  const [hover, setHover] = useState<number | null>(null);
  const pts = data.punts;
  const max = Math.max(1, ...pts.map((p) => Math.max(p.ideal, p.real ?? 0)));
  const x = (i: number) => PAD.l + (i * (W - PAD.l - PAD.r)) / Math.max(1, pts.length - 1);
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const ticks = niceTicks(max);
  const reals = pts.map((p, i) => (p.real === null ? null : [x(i), y(p.real)] as const)).filter(Boolean) as Array<readonly [number, number]>;
  const unitat = data.unitat === "punts" ? "punts" : "targetes";

  if (taula) {
    return <Taula head={["Dia", `Ideal (${unitat})`, `Restant (${unitat})`]} rows={pts.map((p) => [formatDia(p.dia), p.ideal, p.real ?? "—"])} />;
  }

  const every = Math.ceil(pts.length / 7);
  return (
    <div>
      <Llegenda items={[{ label: `Restant (${unitat})`, color: BLAU }, { label: "Ideal", color: TARONJA, dashed: true }]} />
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Gràfic de burndown"
          onPointerMove={(e) => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const px = ((e.clientX - r.left) / r.width) * W;
            const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (pts.length - 1));
            setHover(Math.max(0, Math.min(pts.length - 1, i)));
          }}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill={INK_2}>{t}</text>
            </g>
          ))}
          {pts.map((p, i) => i % every === 0 && (
            <text key={p.dia} x={x(i)} y={H - 8} textAnchor="middle" fontSize="10" fill={INK_2}>{formatDia(p.dia)}</text>
          ))}
          <polyline fill="none" stroke={TARONJA} strokeWidth={2} strokeDasharray="6 4" points={pts.map((p, i) => `${x(i)},${y(p.ideal)}`).join(" ")} />
          {reals.length > 0 && (
            <>
              <path d={`M${reals[0][0]},${y(0)} ${reals.map(([a, b]) => `L${a},${b}`).join(" ")} L${reals[reals.length - 1][0]},${y(0)} Z`} fill={BLAU} fillOpacity={0.08} />
              <polyline fill="none" stroke={BLAU} strokeWidth={2} strokeLinejoin="round" points={reals.map(([a, b]) => `${a},${b}`).join(" ")} />
              <circle cx={reals[reals.length - 1][0]} cy={reals[reals.length - 1][1]} r={4} fill={BLAU} stroke="#fff" strokeWidth={2} />
            </>
          )}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} stroke={INK_2} strokeWidth={1} strokeOpacity={0.5} />
              {pts[hover].real !== null && <circle cx={x(hover)} cy={y(pts[hover].real as number)} r={4} fill={BLAU} stroke="#fff" strokeWidth={2} />}
              <circle cx={x(hover)} cy={y(pts[hover].ideal)} r={3.5} fill={TARONJA} stroke="#fff" strokeWidth={2} />
            </g>
          )}
        </svg>
        {hover !== null && (
          <Tooltip xPct={(x(hover) / W) * 100} title={formatDia(pts[hover].dia, { weekday: "short", day: "numeric", month: "short" })}
            rows={[
              { label: "Restant", value: pts[hover].real ?? "—", color: BLAU },
              { label: "Ideal", value: pts[hover].ideal, color: TARONJA, dashed: true },
            ]}
          />
        )}
      </div>
    </div>
  );
}

function Tooltip({ xPct, title, rows }: { xPct: number; title: string; rows: Array<{ label: string; value: string | number; color: string; dashed?: boolean }> }) {
  const right = xPct > 60;
  return (
    <div
      className="pointer-events-none absolute top-8 z-10 min-w-[140px] rounded-small bg-surface border border-border shadow-card-hover px-10 py-8"
      style={right ? { right: `${100 - xPct + 2}%` } : { left: `${xPct + 2}%` }}
    >
      <p className="text-[11px] text-text-tertiary mb-4">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-6 text-[12px]">
          <svg width="12" height="6"><line x1="0" y1="3" x2="12" y2="3" stroke={r.color} strokeWidth="2" strokeDasharray={r.dashed ? "3 2" : undefined} /></svg>
          <span className="font-bold text-text-primary tabular-nums">{r.value}</span>
          <span className="text-text-secondary">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

function niceTicks(max: number): number[] {
  const step = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10;
  const out: number[] = [];
  for (let v = 0; v <= max; v += step) out.push(v);
  return out;
}

// ─── Velocitat ───────────────────────────────────────────────────────────────

function Velocitat({ sprints }: { sprints: SprintTancatDTO[] }) {
  const taula = useContext(TaulaContext);
  const [hover, setHover] = useState<number | null>(null);
  const perPunts = sprints.some((s) => s.stats.punts > 0);
  const vals = sprints.map((s) => ({
    nom: s.nom,
    compromes: perPunts ? s.stats.punts : s.stats.total,
    fet: perPunts ? s.stats.puntsFets : s.stats.fetes,
  }));
  const unitat = perPunts ? "punts" : "targetes";
  const mitjana = vals.length ? Math.round((vals.reduce((a, v) => a + v.fet, 0) / vals.length) * 10) / 10 : 0;

  if (taula) return <Taula head={["Sprint", `Compromès (${unitat})`, `Completat (${unitat})`]} rows={vals.map((v) => [v.nom, v.compromes, v.fet])} />;

  const max = Math.max(1, ...vals.map((v) => Math.max(v.compromes, v.fet)));
  const ticks = niceTicks(max);
  const y = (v: number) => PAD.t + (1 - v / max) * (H - PAD.t - PAD.b);
  const slot = (W - PAD.l - PAD.r) / vals.length;
  const bw = Math.min(28, (slot - 16) / 2);

  return (
    <div>
      <div className="flex items-center justify-between">
        <Llegenda items={[{ label: "Compromès", color: TARONJA, box: true }, { label: "Completat", color: BLAU, box: true }]} />
        <p className="text-[11px] text-text-secondary mb-8">Mitjana: <span className="font-bold text-text-primary tabular-nums">{mitjana}</span> {unitat}/sprint</p>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Gràfic de velocitat" onPointerLeave={() => setHover(null)}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={PAD.l - 6} y={y(t) + 4} textAnchor="end" fontSize="10" fill={INK_2}>{t}</text>
            </g>
          ))}
          {vals.map((v, i) => {
            const cx = PAD.l + slot * i + slot / 2;
            return (
              <g key={i} onPointerEnter={() => setHover(i)}>
                <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={H - PAD.t - PAD.b} fill="transparent" />
                {hover === i && <rect x={PAD.l + slot * i + 4} y={PAD.t} width={slot - 8} height={H - PAD.t - PAD.b} fill="#0D1B2A" fillOpacity={0.03} rx={6} />}
                <Bar x={cx - bw - 1} w={bw} y0={y(0)} y1={y(v.compromes)} color={TARONJA} />
                <Bar x={cx + 1} w={bw} y0={y(0)} y1={y(v.fet)} color={BLAU} />
                <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill={INK_2}>{v.nom.length > 12 ? `${v.nom.slice(0, 11)}…` : v.nom}</text>
              </g>
            );
          })}
        </svg>
        {hover !== null && (
          <Tooltip xPct={((PAD.l + slot * hover + slot / 2) / W) * 100} title={vals[hover].nom}
            rows={[{ label: "Completat", value: vals[hover].fet, color: BLAU }, { label: "Compromès", value: vals[hover].compromes, color: TARONJA }]}
          />
        )}
      </div>
    </div>
  );
}

/** Barra amb l'extrem de dades arrodonit (4px) i ancorada a la línia base. */
function Bar({ x, w, y0, y1, color }: { x: number; w: number; y0: number; y1: number; color: string }) {
  const h = Math.max(0, y0 - y1);
  if (h === 0) return null;
  const r = Math.min(4, h, w / 2);
  return <path d={`M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`} fill={color} />;
}

// ─── Càrrega per persona ─────────────────────────────────────────────────────

function Carrega({ tasques, membres }: { tasques: TascaDTO[]; membres: MembreTauler[] }) {
  const taula = useContext(TaulaContext);
  const [hover, setHover] = useState<string | null>(null);
  const files = [
    ...membres.map((m) => {
      const ts = tasques.filter((t) => t.assignats.some((a) => a.id === m.id));
      return { id: m.id, nom: m.name, n: ts.length, punts: ts.reduce((a, t) => a + (t.punts ?? 0), 0) };
    }),
    (() => {
      const ts = tasques.filter((t) => t.assignats.length === 0);
      return { id: "_", nom: "Sense assignar", n: ts.length, punts: ts.reduce((a, t) => a + (t.punts ?? 0), 0) };
    })(),
  ].sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...files.map((f) => f.n));

  if (taula) return <Taula head={["Persona", "Targetes", "Punts"]} rows={files.map((f) => [f.nom, f.n, f.punts])} />;

  return (
    <div className="space-y-8">
      {files.map((f) => (
        <div key={f.id} className="grid grid-cols-[140px_1fr_64px] items-center gap-10" onPointerEnter={() => setHover(f.id)} onPointerLeave={() => setHover(null)}>
          <span className={`text-[12px] truncate ${f.id === "_" ? "text-text-tertiary italic" : "text-text-secondary"}`}>{f.nom}</span>
          <span className="relative h-[16px] rounded-[4px] bg-background">
            <span
              className="absolute left-0 top-0 bottom-0 rounded-r-[4px] transition-all duration-500"
              style={{ width: `${(f.n / max) * 100}%`, background: BLAU, opacity: hover && hover !== f.id ? 0.55 : 1 }}
            />
          </span>
          <span className="text-[12px] text-right tabular-nums">
            <span className="font-bold text-text-primary">{f.n}</span>
            {f.punts > 0 && <span className="text-text-tertiary"> · {f.punts}p</span>}
          </span>
        </div>
      ))}
    </div>
  );
}
