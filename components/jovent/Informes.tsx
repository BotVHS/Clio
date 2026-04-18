"use client";

import { useState } from "react";
import { TrendingUp, BarChart3, Activity, Map, Download, FileSpreadsheet } from "lucide-react";
import { LineChart, BarChart, HBarList } from "./Charts";
import { ACTIVITAT_LABELS, ACTIVITAT_COLORS, TERRITORIS } from "@/lib/jovent-data";

interface InformesData {
  perTerritori: Array<{ id: string; nom: string; total: number; actius: number }>;
  evolution: Array<{ mes: string; altes: number; baixes: number; total: number }>;
  byActivitat: Record<string, number>;
  total: number;
}

interface Props {
  data: InformesData;
  userName: string;
  userTerritoriNom: string;
  isAssessor: boolean;
}

type TipusInforme = "evolucio" | "comparativa" | "activitat" | "mapa";
type Periode      = "3m" | "6m" | "12m" | "any" | "personalitzat";

const TEMPLATES = [
  { id: "evolucio",    icon: TrendingUp, nom: "Evolució del jovent",   desc: "Militants, altes i baixes en el període seleccionat." },
  { id: "comparativa", icon: BarChart3,  nom: "Comparativa territorial", desc: "Contrasta creixement entre territoris.", adminOnly: true },
  { id: "activitat",   icon: Activity,   nom: "Nivells d'activitat",    desc: "Distribució per nivell d'activitat i potencial." },
  { id: "mapa",        icon: Map,        nom: "Cobertura territorial",   desc: "Municipis amb/sense jovent per comarca." },
] as const;

const PERIODES: Array<{ id: Periode; label: string }> = [
  { id: "3m",  label: "3 mesos"   },
  { id: "6m",  label: "6 mesos"   },
  { id: "12m", label: "12 mesos"  },
  { id: "any", label: "Any natural" },
  { id: "personalitzat", label: "Personalitzat" },
];

export function Informes({ data, userName, userTerritoriNom, isAssessor }: Props) {
  const [tipus,   setTipus]   = useState<TipusInforme>("evolucio");
  const [periode, setPeriode] = useState<Periode>("12m");

  const sliceMonths = periode === "3m" ? 3 : periode === "6m" ? 6 : 12;
  const evo = data.evolution.slice(-sliceMonths);

  const totalAltes  = evo.reduce((s, e) => s + e.altes,  0);
  const totalBaixes = evo.reduce((s, e) => s + e.baixes, 0);
  const netGrowth   = totalAltes - totalBaixes;

  const territoriNom = isAssessor ? "Tota Catalunya" : userTerritoriNom;

  const templates = TEMPLATES.filter((t) => !("adminOnly" in t && t.adminOnly) || isAssessor);

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Informes i comparatives</h1>
          <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>Genera informes exportables del jovent per al seguiment intern.</p>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--text-primary,#0D1B2A)" }}>
            <FileSpreadsheet size={14} /> Exportar Excel
          </button>
          <button style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            <Download size={14} /> Exportar PDF
          </button>
        </div>
      </div>

      {/* Template picker */}
      <div className="jv-tmpl-grid">
        {templates.map((t) => (
          <button key={t.id} onClick={() => setTipus(t.id as TipusInforme)}
            style={{
              background: tipus === t.id ? "var(--brand-light,#E6EFF7)" : "var(--surface,#fff)",
              border: `1px solid ${tipus === t.id ? "var(--brand,#0F4C81)" : "var(--border,#E8EDF3)"}`,
              borderRadius: 12, padding: 14, cursor: "pointer", transition: "all 150ms",
              boxShadow: tipus === t.id ? "0 4px 14px rgba(13,27,42,0.10)" : "0 1px 3px rgba(13,27,42,0.07)",
              textAlign: "left", fontFamily: "inherit",
            }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <div style={{ width: 26, height: 26, borderRadius: 6, background: tipus === t.id ? "var(--brand,#0F4C81)" : "var(--background,#F5F7FA)", color: tipus === t.id ? "#fff" : "var(--brand,#0F4C81)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <t.icon size={13} />
              </div>
              {tipus === t.id && <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1px", padding: "1px 6px", borderRadius: 10, background: "var(--brand,#0F4C81)", color: "#fff" }}>Seleccionat</span>}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, color: tipus === t.id ? "var(--brand,#0F4C81)" : "var(--text-primary,#0D1B2A)", marginBottom: 4 }}>{t.nom}</div>
            <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", lineHeight: 1.4 }}>{t.desc}</div>
          </button>
        ))}
      </div>

      {/* Period selector */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>Període</span>
        {PERIODES.map((p) => (
          <button key={p.id} onClick={() => setPeriode(p.id)}
            style={{
              padding: "6px 12px", fontSize: 11, fontWeight: 600,
              background: periode === p.id ? "var(--brand,#0F4C81)" : "var(--surface,#fff)",
              color: periode === p.id ? "#fff" : "var(--text-secondary,#6B7A8D)",
              border: `1px solid ${periode === p.id ? "var(--brand,#0F4C81)" : "var(--border,#E8EDF3)"}`,
              borderRadius: 6, cursor: "pointer", fontFamily: "inherit",
            }}>
            {p.label}
          </button>
        ))}
      </div>

      {/* Report preview */}
      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 24 }}>
        {/* Report header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18, paddingBottom: 14, borderBottom: "1px solid var(--border,#E8EDF3)" }}>
          <div>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "2px", textTransform: "uppercase", color: "var(--brand,#0F4C81)", marginBottom: 4 }}>ALIANÇA CATALANA · CLIO JOVENT</div>
            <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>
              {TEMPLATES.find((t) => t.id === tipus)?.nom}
            </h2>
            <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "4px 0 0" }}>
              Període: {PERIODES.find((p) => p.id === periode)?.label} · Àmbit: {territoriNom}
            </p>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 10, color: "var(--text-tertiary,#9AAABB)" }}>Generat per</div>
            <div style={{ fontSize: 12, fontWeight: 600 }}>{userName}</div>
            <div style={{ fontSize: 10, color: "var(--text-tertiary,#9AAABB)" }}>{new Date().toLocaleDateString("ca-ES")}</div>
          </div>
        </div>

        {/* Evolució */}
        {tipus === "evolucio" && (
          <>
            <div className="jv-kpi-grid" style={{ marginBottom: 20 }}>
              {[
                { label: "Total al final",    value: data.total,  color: "var(--text-primary,#0D1B2A)" },
                { label: "Altes del període", value: totalAltes,  color: "#16A34A" },
                { label: "Baixes del període", value: totalBaixes, color: "var(--brand,#0F4C81)" },
                { label: "Creixement net",    value: `${netGrowth >= 0 ? "+" : ""}${netGrowth}`, color: "var(--brand,#0F4C81)" },
              ].map((s) => (
                <div key={s.label} style={{ padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8 }}>
                  <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 5 }}>{s.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: s.color, letterSpacing: "-0.3px" }}>{s.value}</div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Evolució mensual</div>
            <LineChart data={evo.map((e) => ({ label: e.mes, value: e.total }))} height={200} />
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", margin: "24px 0 10px" }}>Altes per mes</div>
            <BarChart data={evo.map((e) => ({ label: e.mes, value: e.altes }))} height={130} />
          </>
        )}

        {/* Comparativa territorial */}
        {tipus === "comparativa" && (
          <>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Militants per territori</div>
            <HBarList items={data.perTerritori.map((t) => ({ label: t.nom, value: t.total }))} />
            <div className="jv-two-col-eq" style={{ marginTop: 24 }}>
              <div style={{ padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", color: "#16A34A", textTransform: "uppercase", marginBottom: 4 }}>Territori amb més creixement</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {data.perTerritori.sort((a, b) => b.total - a.total)[0]?.nom ?? "—"}
                </div>
              </div>
              <div style={{ padding: 14, background: "var(--background,#F5F7FA)", borderRadius: 8 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", color: "var(--brand,#0F4C81)", textTransform: "uppercase", marginBottom: 4 }}>Territori amb menys militants</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>
                  {data.perTerritori.sort((a, b) => a.total - b.total)[0]?.nom ?? "—"}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Activitat */}
        {tipus === "activitat" && (
          <HBarList items={Object.entries(ACTIVITAT_LABELS).map(([k, label]) => ({
            label, value: data.byActivitat[k] ?? 0, color: ACTIVITAT_COLORS[k],
          }))} />
        )}

        {/* Mapa */}
        {tipus === "mapa" && (
          <div style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)" }}>
            Informe de cobertura territorial. Veure la pestanya <b>Territori</b> per la visualització interactiva.
          </div>
        )}
      </div>
    </div>
  );
}
