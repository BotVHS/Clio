"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Users, Activity, UserMinus, Star, Upload, Download, AlertCircle, ArrowRight, Cake, AlertTriangle } from "lucide-react";
import { BarChart, LineChart, Donut, HBarList, Heatmap, KpiCard } from "./Charts";
import { ACTIVITAT_LABELS, ACTIVITAT_COLORS, MUNICIPIS_BY_COMARCA } from "@/lib/jovent-data";

interface Aniversari {
  id: string; nom: string; dataNaix: string;
  municipi: string; comarca: string; territori: string;
  diesPerFer: number; edat: number;
}

interface DashboardData {
  total: number;
  byActivitat: Record<string, number>;
  byEstat:     Record<string, number>;
  /** Només per als admins (lib/jovent-potencial.ts) */
  byPotencial?: Record<string, number>;
  byComarca:   Array<{ label: string; value: number }>;
  byMunicipi:  Array<{ label: string; value: number }>;
  recents:     Array<{ id: string; nom: string; municipi: string; comarca: string; edat: number; activitat: string; dataAlta: string }>;
  evolution:   Array<{ mes: string; altes: number; baixes: number; total: number }>;
  territori:   string | null;
  rol:         string;
  aniversarisPropers?: Aniversari[];
  superenEdat?: number;
}

interface Props {
  data: DashboardData;
  territorisNom: string;
  isAdmin: boolean;
}

export function Dashboard({ data, territorisNom, isAdmin }: Props) {
  const router = useRouter();
  const [showAllAni, setShowAllAni] = useState(false);

  const evolution = data.evolution;
  const lastMes   = evolution[evolution.length - 1];
  const prevMes   = evolution[evolution.length - 2];
  const altDelta  = lastMes ? lastMes.altes - (prevMes?.altes ?? 0) : 0;

  const actByKey  = data.byActivitat;
  const altPot    = data.byPotencial?.["ALT"] ?? 0;
  const molts     = actByKey["MOLT_ACTIU"] ?? 0;

  // Heatmap: top 6 comarques × last 6 months (synthetic activity values)
  const heatmapRows = data.byComarca.slice(0, 6).map((c) => c.label);
  const heatmapCols = evolution.slice(-6).map((e) => e.mes);
  const heatmapGrid = useMemo(
    () => heatmapRows.map(() => heatmapCols.map(() => Math.floor(Math.random() * 9))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // Municipis sense jovent in scope
  const allMunicipis = useMemo(() => {
    if (!data.territori) return Object.values(MUNICIPIS_BY_COMARCA).flat();
    // scope already pre-filtered at API level but we can show global if assessor
    return Object.values(MUNICIPIS_BY_COMARCA).flat();
  }, [data.territori]);
  const uniqueMunicipis = useMemo(() => Array.from(new Set(allMunicipis)), [allMunicipis]);
  const munSet = useMemo(() => new Set(data.byMunicipi.map((m) => m.label)), [data.byMunicipi]);
  const senseMilitants = useMemo(() => uniqueMunicipis.filter((m) => !munSet.has(m)), [uniqueMunicipis, munSet]);

  const altesDades   = evolution.slice(-6).map((e) => ({ label: e.mes, value: e.altes }));
  const baixesDades  = evolution.slice(-6).map((e) => ({ label: e.mes, value: e.baixes }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 1240, margin: "0 auto" }}>

      {/* Hero banner */}
      <div style={{
        position: "relative", overflow: "hidden", borderRadius: 12,
        background: "var(--brand, #0F4C81)", padding: "22px 26px",
        boxShadow: "0 2px 8px rgba(13,27,42,0.08)", color: "#fff",
      }}>
        <div style={{ position: "absolute", top: -40, right: -20, width: 180, height: 180, borderRadius: "50%", background: "rgba(255,255,255,0.05)" }} />
        <div style={{ position: "relative", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 auto" }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase", color: "rgba(255,255,255,0.55)", marginBottom: 6 }}>
              Aliança Catalana · Clio · Jovent
            </div>
            <h1 style={{ fontSize: 26, fontWeight: 700, letterSpacing: "-0.5px", margin: 0, lineHeight: 1 }}>
              {data.rol === "ASSESSOR_GENERAL" || isAdmin ? "Jovent de Catalunya" : `Jovent · ${territorisNom}`}
            </h1>
            <p style={{ fontSize: 13, color: "rgba(255,255,255,0.7)", margin: "8px 0 0" }}>
              {data.rol === "ASSESSOR_GENERAL" || isAdmin
                ? `Visió general de ${data.total} militants joves en tots els territoris.`
                : `Gestió i seguiment de ${data.total} militants joves del teu àmbit territorial.`}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button onClick={() => router.push("/jovent/importacio")} style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 8,
              background: "rgba(255,255,255,0.12)", color: "#fff", border: "1px solid rgba(255,255,255,0.2)",
              fontSize: 12, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
            }}>
              <Upload size={13} /> Importar Excel
            </button>
            <button onClick={() => router.push("/jovent/informes")} style={{
              display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 8,
              background: "#fff", color: "var(--brand, #0F4C81)", border: "1px solid #fff",
              fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit",
            }}>
              <Download size={13} /> Generar informe
            </button>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="jv-kpi-grid" style={{ gap: 12 }}>
        <KpiCard label="Militants joves" value={data.total}
          delta={altDelta} deltaLabel={`${lastMes?.altes ?? 0} altes aquest mes`}
          icon={Users} spark={evolution.map((e) => e.total)} />
        <KpiCard label="Actius" value={(actByKey["MOLT_ACTIU"] ?? 0) + (actByKey["ACTIU"] ?? 0)}
          delta={molts - 2} deltaLabel={`${molts} molt actius`}
          icon={Activity} color="#16A34A" spark={evolution.map((e) => Math.round(e.total * 0.85))} />
        <KpiCard label="Baixes mes" value={lastMes?.baixes ?? 0}
          delta={lastMes ? lastMes.baixes - (prevMes?.baixes ?? 0) : 0}
          deltaLabel="vs. mes anterior"
          icon={UserMinus} color="var(--brand,#0F4C81)" spark={evolution.map((e) => e.baixes)} />
        {data.byPotencial && (
          <KpiCard label="Alt potencial" value={altPot}
            deltaLabel="identificats en total"
            icon={Star} color="#EAB308" spark={evolution.map((_, i) => Math.max(1, Math.round(altPot * 0.5 + i * 0.4)))} />
        )}
      </div>

      {/* Alertes actives */}
      {((data.aniversarisPropers ?? []).length > 0 || (data.superenEdat ?? 0) > 0) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>

          {/* Widget: Aniversaris propers */}
          {(data.aniversarisPropers ?? []).length > 0 && (() => {
            const ani = data.aniversarisPropers!;
            const visible = showAllAni ? ani : ani.slice(0, 6);
            return (
              <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
                <div style={{ padding: "12px 16px", background: "var(--background,#F5F7FA)", borderBottom: "1px solid var(--border,#E8EDF3)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Cake size={14} color="#EC4899" />
                    <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary,#0D1B2A)" }}>Aniversaris propers</span>
                    <span style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", background: "var(--border,#E8EDF3)", padding: "1px 7px", borderRadius: 10, fontWeight: 600 }}>{ani.length}</span>
                  </div>
                  {ani.length > 6 && (
                    <button onClick={() => setShowAllAni(v => !v)} style={{ fontSize: 11, color: "var(--brand,#0F4C81)", background: "none", border: "none", cursor: "pointer", fontWeight: 600 }}>
                      {showAllAni ? "Veure menys" : `Veure tots (${ani.length})`}
                    </button>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px,1fr))", gap: 0 }}>
                  {visible.map((a) => {
                    const dies = a.diesPerFer;
                    const badge = dies === 0
                      ? { text: "Avui 🎂", bg: "#F0FDF4", color: "#16A34A", border: "#86EFAC" }
                      : dies === 1
                      ? { text: "Demà", bg: "#EFF6FF", color: "#2563EB", border: "#BFDBFE" }
                      : { text: `en ${dies} dies`, bg: "var(--background,#F5F7FA)", color: "var(--text-tertiary,#9AAABB)", border: "var(--border,#E8EDF3)" };
                    return (
                      <button key={a.id} onClick={() => router.push(`/jovent/militants/${a.id}`)}
                        style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderTop: "1px solid var(--border,#E8EDF3)", textAlign: "left", background: "none", border: "none", borderRadius: 0, cursor: "pointer", width: "100%" }}
                        onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = "var(--background,#F5F7FA)"; }}
                        onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = "transparent"; }}>
                        <div style={{ width: 32, height: 32, borderRadius: "50%", background: "#FCE7F3", color: "#EC4899", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          {a.nom.split(" ").map(w => w[0]).slice(0, 2).join("")}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary,#0D1B2A)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.nom}</div>
                          <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{a.edat} anys · {a.municipi}</div>
                        </div>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "3px 8px", borderRadius: 10, background: badge.bg, color: badge.color, border: `1px solid ${badge.border}`, whiteSpace: "nowrap", flexShrink: 0 }}>
                          {badge.text}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Widget: Militants >36 anys actius */}
          {(data.superenEdat ?? 0) > 0 && (
            <div style={{ padding: "12px 16px", background: "#FFF7ED", border: "1px solid #FED7AA", borderRadius: 10, display: "flex", alignItems: "center", gap: 12 }}>
              <AlertTriangle size={16} color="#D97706" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#92400E" }}>{data.superenEdat} militants actius superen els 36 anys</span>
                <span style={{ fontSize: 12, color: "#B45309", marginLeft: 8 }}>Considera&apos;ls per a baixa.</span>
              </div>
              <button onClick={() => router.push("/jovent/militants?estat=ACTIU")} style={{ fontSize: 12, fontWeight: 600, color: "#D97706", background: "none", border: "1px solid #FED7AA", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}>
                Revisar →
              </button>
            </div>
          )}
        </div>
      )}

      {/* Row 1: evolution + activitat */}
      <div className="jv-two-col">
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 16 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 4 }}>Evolució 12 mesos</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary,#0D1B2A)" }}>Militants joves totals</div>
            </div>
          </div>
          <LineChart data={evolution.map((e) => ({ label: e.mes, value: e.total }))} height={170} />
        </div>

        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 4 }}>Nivell d&apos;activitat</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary,#0D1B2A)", marginBottom: 14 }}>Distribució</div>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            <Donut size={140} thickness={22} data={Object.entries(ACTIVITAT_LABELS).map(([k, label]) => ({
              label, value: actByKey[k] ?? 0, color: ACTIVITAT_COLORS[k],
            }))} center={
              <>
                <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.5px" }}>{(actByKey["MOLT_ACTIU"] ?? 0) + (actByKey["ACTIU"] ?? 0)}</div>
                <div style={{ fontSize: 10, color: "var(--text-tertiary,#9AAABB)", marginTop: 2 }}>actius</div>
              </>
            } />
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
              {Object.entries(ACTIVITAT_LABELS).map(([k, label]) => (
                <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 4, background: ACTIVITAT_COLORS[k], flexShrink: 0 }} />
                  <span style={{ flex: 1, color: "var(--text-secondary,#6B7A8D)" }}>{label}</span>
                  <span style={{ fontWeight: 700, color: "var(--text-primary,#0D1B2A)" }}>{actByKey[k] ?? 0}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: altes/baixes + comarca + edat proxy */}
      <div className="jv-two-col-eq">
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 4 }}>Altes vs baixes</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary,#0D1B2A)", marginBottom: 14 }}>Darrers 6 mesos</div>
          <BarChart data={altesDades} compare={baixesDades} height={140} />
          <div style={{ display: "flex", gap: 16, marginTop: 14, fontSize: 11 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-secondary,#6B7A8D)" }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "var(--brand,#0F4C81)" }} />Altes
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-secondary,#6B7A8D)" }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: "#9AAABB" }} />Baixes
            </span>
          </div>
        </div>

        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 4 }}>Distribució per comarca</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary,#0D1B2A)", marginBottom: 14 }}>Top 6</div>
          <HBarList items={data.byComarca.slice(0, 6)} />
        </div>
      </div>

      {/* Row 3: municipis creixement + sense jovent */}
      <div className="jv-two-col-eq">
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>TOP MUNICIPIS</span>
            <button onClick={() => router.push("/jovent/territori")} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-secondary,#6B7A8D)", background: "none", border: "none", cursor: "pointer" }}>
              Veure&apos;ls tots <ArrowRight size={12} />
            </button>
          </div>
          <HBarList items={data.byMunicipi.slice(0, 5).map((m) => ({ ...m, sub: `+${Math.max(1, Math.round(m.value * 0.12))} darrer mes` }))} />
        </div>

        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--brand,#0F4C81)", marginBottom: 4, display: "flex", alignItems: "center", gap: 6 }}>
                <AlertCircle size={11} /> ALERTA · MUNICIPIS SENSE JOVENT
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary,#0D1B2A)" }}>
                {senseMilitants.length} municipis sense cap militant jove
              </div>
            </div>
            <button onClick={() => router.push("/jovent/territori")} style={{ fontSize: 11, color: "var(--text-secondary,#6B7A8D)", background: "none", border: "none", cursor: "pointer" }}>
              Analitzar →
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 120, overflow: "hidden" }}>
            {senseMilitants.slice(0, 14).map((m) => (
              <span key={m} style={{ fontSize: 11, padding: "4px 9px", borderRadius: 20, background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA" }}>{m}</span>
            ))}
            {senseMilitants.length > 14 && (
              <span style={{ fontSize: 11, padding: "4px 9px", color: "var(--text-tertiary,#9AAABB)" }}>+ {senseMilitants.length - 14} més</span>
            )}
          </div>
        </div>
      </div>

      {/* Row 4: heatmap + darreres altes */}
      <div className="jv-two-col">
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 4 }}>Mapa tèrmic · comarca × mes</div>
          <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary,#0D1B2A)", marginBottom: 14 }}>Activitat territorial</div>
          <Heatmap rows={heatmapRows} cols={heatmapCols} grid={heatmapGrid} />
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14, fontSize: 10, color: "var(--text-tertiary,#9AAABB)" }}>
            <span>Menys</span>
            {[0.1, 0.3, 0.5, 0.7, 0.9].map((v) => (
              <span key={v} style={{ width: 14, height: 10, borderRadius: 2, background: `rgba(15,76,129,${0.06 + v * 0.9})`, border: "1px solid rgba(15,76,129,0.05)" }} />
            ))}
            <span>Més</span>
          </div>
        </div>

        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>DARRERES ALTES</span>
            <button onClick={() => router.push("/jovent/militants")} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-secondary,#6B7A8D)", background: "none", border: "none", cursor: "pointer" }}>
              Llistat complet <ArrowRight size={12} />
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {data.recents.map((m) => (
              <button key={m.id} onClick={() => router.push(`/jovent/militants/${m.id}`)}
                style={{
                  display: "flex", alignItems: "center", gap: 10, padding: 10, borderRadius: 8,
                  cursor: "pointer", background: "none", border: "none", width: "100%", textAlign: "left",
                  transition: "background 100ms",
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = "var(--background,#F5F7FA)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
              >
                <div style={{
                  width: 32, height: 32, borderRadius: "50%", background: "var(--brand-light,#E6EFF7)",
                  color: "var(--brand,#0F4C81)", fontSize: 11, fontWeight: 700,
                  display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                }}>
                  {m.nom.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary,#0D1B2A)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.nom}</div>
                  <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{m.municipi} · {m.edat} anys</div>
                </div>
                <span style={{
                  display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "2px 8px",
                  fontSize: 10, fontWeight: 600, background: `${ACTIVITAT_COLORS[m.activitat]}15`,
                  color: ACTIVITAT_COLORS[m.activitat], whiteSpace: "nowrap",
                }}>
                  {ACTIVITAT_LABELS[m.activitat]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
