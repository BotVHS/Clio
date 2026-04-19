"use client";

import { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, AlertCircle, MapPin, TrendingUp } from "lucide-react";
import { HBarList } from "./Charts";
import { MUNICIPIS_BY_COMARCA } from "@/lib/jovent-data";

interface TerritorialData {
  munCounts: Record<string, number>;
  comarcaCounts: Record<string, number>;
  byTerritori: Record<string, number>;
  uniqueMunicipis: string[];
  ambMilitants: string[];
  senseMilitants: string[];
  comarquesDetail: Array<{
    comarca: string;
    territori: string;
    territoriId: string;
    total: number;
    municipis: Array<{ nom: string; count: number }>;
  }>;
}

type ViewMode = "map" | "list" | "grid";

interface Props {
  data: TerritorialData;
  initialView?: ViewMode;
}

export function TerritoriAnalisi({ data, initialView = "map" }: Props) {
  const router = useRouter();
  const [viewMode, setViewMode] = useState<ViewMode>(initialView);
  const [selected, setSelected] = useState<string | null>(null);

  const { munCounts, ambMilitants, senseMilitants, uniqueMunicipis, comarquesDetail } = data;

  const comarcaRanking = useMemo(
    () =>
      Object.entries(data.comarcaCounts)
        .map(([label, value]) => ({
          label, value,
          sub: `+${Math.max(1, Math.round(value * 0.08))} mes`,
        }))
        .sort((a, b) => b.value - a.value)
        .slice(0, 8),
    [data.comarcaCounts]
  );

  const coverage = uniqueMunicipis.length > 0
    ? Math.round((ambMilitants.length / uniqueMunicipis.length) * 100)
    : 0;

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Anàlisi territorial</h1>
          <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>
            <b style={{ color: "#16A34A" }}>{ambMilitants.length}</b> municipis amb jovent ·{" "}
            <b style={{ color: "var(--brand,#0F4C81)" }}>{senseMilitants.length}</b> sense jovent ·{" "}
            <b style={{ color: "var(--text-primary,#0D1B2A)" }}>{comarquesDetail.length}</b> comarques
          </p>
        </div>
        {/* View toggle */}
        <div style={{ display: "flex", gap: 4, background: "var(--background,#F5F7FA)", borderRadius: 8, padding: 3 }}>
          {(["map", "list", "grid"] as ViewMode[]).map((v) => (
            <button key={v} onClick={() => setViewMode(v)}
              style={{
                padding: "6px 12px", fontSize: 11, fontWeight: 600, borderRadius: 6,
                background: viewMode === v ? "var(--surface,#fff)" : "transparent",
                color: viewMode === v ? "var(--text-primary,#0D1B2A)" : "var(--text-tertiary,#9AAABB)",
                border: viewMode === v ? "1px solid var(--border,#E8EDF3)" : "1px solid transparent",
                cursor: "pointer", fontFamily: "inherit",
              }}>
              {v === "map" ? "Mapa" : v === "list" ? "Llistat" : "Grid"}
            </button>
          ))}
        </div>
      </div>

      {/* Summary pills */}
      <div className="jv-kpi-grid">
        <SummaryPill label="Municipis amb jovent"  value={ambMilitants.length}  color="#16A34A" icon="check" />
        <SummaryPill label="Sense jovent"           value={senseMilitants.length} color="var(--brand,#0F4C81)" icon="alert" />
        <SummaryPill label="Municipis totals"       value={uniqueMunicipis.length} color="var(--text-primary,#0D1B2A)" icon="pin" />
        <SummaryPill label="Cobertura"              value={`${coverage}%`}       color="var(--brand,#0F4C81)" icon="trend" />
      </div>

      <div className="jv-two-col">
        {/* Main visualization */}
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--border,#E8EDF3)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>
              VISUALITZACIÓ · {viewMode === "map" ? "MAPA" : viewMode === "list" ? "LLISTAT" : "GRID"}
            </span>
          </div>
          {viewMode === "map"  && <ComarcaMapView comarquesDetail={comarquesDetail} selected={selected} onSelect={setSelected} />}
          {viewMode === "grid" && <GridView uniqueMunicipis={uniqueMunicipis} munCounts={munCounts} onSelect={setSelected} />}
          {viewMode === "list" && <ListView comarquesDetail={comarquesDetail} />}
        </div>

        {/* Sidebar */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--brand,#0F4C81)", marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
              <AlertCircle size={11} /> MUNICIPIS SENSE JOVENT
            </div>
            <div style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)", marginBottom: 10 }}>
              Oportunitats de creixement. Prioritzar per mida del municipi.
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, maxHeight: 200, overflow: "auto" }}>
              {senseMilitants.map((m) => (
                <span key={m} style={{ fontSize: 11, padding: "4px 9px", borderRadius: 20, background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", border: "1px solid #C3D9EE" }}>{m}</span>
              ))}
            </div>
          </div>
          <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 12 }}>TOP COMARQUES · CREIXEMENT</div>
            <HBarList items={comarcaRanking} />
          </div>
        </div>
      </div>

      {selected && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>Selecció</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary,#0D1B2A)", marginTop: 3 }}>{selected}</div>
              <div style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>
                {munCounts[selected] ?? 0} militants joves en aquest municipi/comarca
              </div>
            </div>
            <button
              onClick={() => router.push(`/jovent/militants?comarca=${encodeURIComponent(selected ?? "")}`)}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 12, fontWeight: 600, cursor: "pointer", color: "var(--text-primary,#0D1B2A)" }}>
              Veure militants
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryPill({ label, value, color, icon }: { label: string; value: number | string; color: string; icon: string }) {
  const Icon = icon === "check" ? CheckCircle2 : icon === "alert" ? AlertCircle : icon === "pin" ? MapPin : TrendingUp;
  return (
    <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: "14px 16px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ width: 32, height: 32, borderRadius: 8, background: `${color}15`, color, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Icon size={15} />
        </div>
        <div>
          <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>{label}</div>
          <div style={{ fontSize: 20, fontWeight: 700, color, letterSpacing: "-0.3px", marginTop: 2, lineHeight: 1 }}>{value}</div>
        </div>
      </div>
    </div>
  );
}

function ComarcaMapView({ comarquesDetail, selected, onSelect }: {
  comarquesDetail: TerritorialData["comarquesDetail"];
  selected: string | null;
  onSelect: (s: string) => void;
}) {
  const max = Math.max(...comarquesDetail.map((c) => c.total), 1);
  return (
    <div style={{ padding: 20 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {comarquesDetail.map((c) => {
          const intensity = c.total === 0 ? 0 : 0.2 + (c.total / max) * 0.7;
          const isSel = selected === c.comarca;
          return (
            <button key={c.comarca} onClick={() => onSelect(c.comarca)}
              style={{
                cursor: "pointer", padding: "8px 10px",
                background: c.total === 0 ? "#FEF2F2" : `rgba(15,76,129,${intensity})`,
                color: c.total === 0 ? "#B91C1C" : (intensity > 0.5 ? "#fff" : "var(--text-primary,#0D1B2A)"),
                border: isSel ? "2px solid var(--brand,#0F4C81)" : c.total === 0 ? "1px solid #FECACA" : "1px solid rgba(15,76,129,0.1)",
                borderRadius: 8, fontSize: 11, fontWeight: 600,
                display: "flex", alignItems: "center", gap: 6,
                transition: "all 150ms", fontFamily: "inherit",
              }}>
              {c.total === 0 && <AlertCircle size={10} />}
              <span>{c.comarca}</span>
              <span style={{
                fontSize: 10, fontWeight: 700, padding: "1px 5px", borderRadius: 10,
                background: c.total === 0 ? "#FECACA" : "rgba(255,255,255,0.25)",
                color: c.total === 0 ? "#B91C1C" : (intensity > 0.5 ? "#fff" : "var(--brand,#0F4C81)"),
              }}>{c.total}</span>
            </button>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 12, fontSize: 10, color: "var(--text-tertiary,#9AAABB)" }}>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 14, height: 14, background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 3 }} /> Sense jovent</span>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 14, height: 14, background: "rgba(15,76,129,0.2)", borderRadius: 3 }} /> Poc</span>
        <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 14, height: 14, background: "rgba(15,76,129,0.6)", borderRadius: 3 }} /> Molts</span>
      </div>
    </div>
  );
}

function GridView({ uniqueMunicipis, munCounts, onSelect }: {
  uniqueMunicipis: string[]; munCounts: Record<string, number>; onSelect: (s: string) => void;
}) {
  const sorted = [...uniqueMunicipis].sort((a, b) => (munCounts[b] ?? 0) - (munCounts[a] ?? 0));
  return (
    <div style={{ padding: 14, display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 6 }}>
      {sorted.map((m) => {
        const c = munCounts[m] ?? 0;
        return (
          <button key={m} onClick={() => onSelect(m)}
            style={{
              padding: "10px", borderRadius: 8, cursor: "pointer",
              background: c === 0 ? "#FEF2F2" : "var(--surface,#fff)",
              border: c === 0 ? "1px solid #C3D9EE" : "1px solid var(--border,#E8EDF3)",
              textAlign: "left", fontFamily: "inherit",
            }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: c === 0 ? "var(--brand,#0F4C81)" : "var(--text-primary,#0D1B2A)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m}</div>
            <div style={{ fontSize: 11, color: c === 0 ? "var(--brand,#0F4C81)" : "var(--text-tertiary,#9AAABB)", marginTop: 3 }}>
              {c} {c === 1 ? "militant" : "militants"}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function ListView({ comarquesDetail }: { comarquesDetail: TerritorialData["comarquesDetail"] }) {
  return (
    <div>
      {comarquesDetail.map((c) => (
        <div key={c.comarca} style={{ padding: "14px 16px", borderBottom: "1px solid var(--border,#E8EDF3)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary,#0D1B2A)" }}>{c.comarca}</div>
              <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{c.territori}</div>
            </div>
            <div style={{ fontSize: 15, fontWeight: 700, color: "var(--brand,#0F4C81)" }}>{c.total}</div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            {c.municipis.map((m) => (
              <span key={m.nom} style={{
                fontSize: 10, padding: "3px 8px", borderRadius: 10,
                background: m.count === 0 ? "#FEF2F2" : "var(--brand-light,#E6EFF7)",
                color: m.count === 0 ? "#B91C1C" : "var(--brand,#0F4C81)",
                border: m.count === 0 ? "1px solid #FECACA" : "1px solid transparent", fontWeight: 500,
              }}>
                {m.nom} {m.count > 0 && <b>· {m.count}</b>}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
