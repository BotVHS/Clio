"use client";

import { useState } from "react";
import { Save, Target, Check, AlertCircle } from "lucide-react";

const TERRITORI_LABELS: Record<string, string> = {
  BCN:       "Barcelona",
  CENTRAL:   "Central",
  GIRONA:    "Girona",
  TARRAGONA: "Tarragona",
  EBRE:      "Ebre",
  PONENT:    "Ponent",
  PIRINEU:   "Pirineu i Aran",
};

const TERRITORI_COLORS: Record<string, string> = {
  BCN:       "#0F4C81",
  CENTRAL:   "#7C3AED",
  GIRONA:    "#0891B2",
  TARRAGONA: "#D97706",
  EBRE:      "#16A34A",
  PONENT:    "#DC2626",
  PIRINEU:   "#9333EA",
};

export interface Objectiu {
  id:             string;
  territori:      string | null;
  totalActius:    number;
  moltActius:     number;
  altesPerMes:    number;
  maxSuperenEdat: number;
}

interface Props {
  initialObjectius: Objectiu[];
}

type SaveState = "idle" | "saving" | "saved" | "error";

export function ObjectiusConfig({ initialObjectius }: Props) {
  const [objectius, setObjectius] = useState<Objectiu[]>(initialObjectius);
  const [saveState, setSaveState] = useState<Record<string, SaveState>>({});

  const updateField = (id: string, field: keyof Omit<Objectiu, "id" | "territori">, raw: string) => {
    const val = parseInt(raw, 10);
    if (isNaN(val) || val < 0) return;
    setObjectius((prev) => prev.map((o) => o.id === id ? { ...o, [field]: val } : o));
  };

  const save = async (objectiu: Objectiu) => {
    setSaveState((s) => ({ ...s, [objectiu.id]: "saving" }));
    try {
      const res = await fetch("/api/jovent/objectius", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          territori:      objectiu.territori,
          totalActius:    objectiu.totalActius,
          moltActius:     objectiu.moltActius,
          altesPerMes:    objectiu.altesPerMes,
          maxSuperenEdat: objectiu.maxSuperenEdat,
        }),
      });
      setSaveState((s) => ({ ...s, [objectiu.id]: res.ok ? "saved" : "error" }));
      if (res.ok) {
        setTimeout(() => setSaveState((s) => ({ ...s, [objectiu.id]: "idle" })), 2000);
      }
    } catch {
      setSaveState((s) => ({ ...s, [objectiu.id]: "error" }));
    }
  };

  // Sort: global first, then alphabetically
  const sorted = [...objectius].sort((a, b) => {
    if (!a.territori) return -1;
    if (!b.territori) return 1;
    return a.territori.localeCompare(b.territori);
  });

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Header */}
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px", display: "flex", alignItems: "center", gap: 8 }}>
          <Target size={20} style={{ color: "var(--brand,#0F4C81)" }} />
          Objectius per territori
        </h1>
        <p style={{ fontSize: 13, color: "var(--text-tertiary,#9AAABB)", margin: "4px 0 0" }}>
          Configura els objectius numèrics de cada territori. Es mostren als informes de la secció corresponent.
        </p>
      </div>

      {/* Cards grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(380px, 1fr))", gap: 14 }}>
        {sorted.map((obj) => {
          const isGlobal = !obj.territori;
          const color    = obj.territori ? (TERRITORI_COLORS[obj.territori] ?? "#0F4C81") : "#0F4C81";
          const label    = isGlobal ? "Catalunya (global)" : (TERRITORI_LABELS[obj.territori!] ?? obj.territori);
          const state    = saveState[obj.id] ?? "idle";

          return (
            <div
              key={obj.id}
              style={{
                background: "var(--surface,#fff)",
                border: `1px solid ${isGlobal ? color + "40" : "var(--border,#E8EDF3)"}`,
                borderRadius: 12,
                overflow: "hidden",
                boxShadow: isGlobal ? `0 0 0 2px ${color}20` : "none",
              }}
            >
              {/* Card header */}
              <div style={{
                padding: "12px 16px",
                borderBottom: "1px solid var(--border,#E8EDF3)",
                display: "flex", alignItems: "center", justifyContent: "space-between",
                background: `${color}08`,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: "50%",
                    background: color, flexShrink: 0,
                  }} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary,#0D1B2A)" }}>
                    {label}
                  </span>
                  {isGlobal && (
                    <span style={{ fontSize: 10, fontWeight: 600, padding: "1px 6px", borderRadius: 10, background: `${color}15`, color }}>
                      Global
                    </span>
                  )}
                </div>
              </div>

              {/* Fields */}
              <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                <ObjectiuField
                  label="Militants actius objectiu"
                  hint="Total militants amb estat ACTIU"
                  value={obj.totalActius}
                  onChange={(v) => updateField(obj.id, "totalActius", v)}
                  color={color}
                />
                <ObjectiuField
                  label="Molt actius objectiu"
                  hint="Militants amb activitat MOLT_ACTIU"
                  value={obj.moltActius}
                  onChange={(v) => updateField(obj.id, "moltActius", v)}
                  color={color}
                />
                <ObjectiuField
                  label="Altes mensuals objectiu"
                  hint="Nous militants per mes"
                  value={obj.altesPerMes}
                  onChange={(v) => updateField(obj.id, "altesPerMes", v)}
                  color={color}
                />
                <ObjectiuField
                  label="Màx. militants >36 anys"
                  hint="Límit de militants actius per sobre l'edat màxima"
                  value={obj.maxSuperenEdat}
                  onChange={(v) => updateField(obj.id, "maxSuperenEdat", v)}
                  color="#D97706"
                />

                {/* Save button */}
                <button
                  onClick={() => save(obj)}
                  disabled={state === "saving"}
                  style={{
                    marginTop: 4,
                    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6,
                    padding: "8px 14px", borderRadius: 8,
                    background: state === "saved" ? "#16A34A" : state === "error" ? "#DC2626" : color,
                    color: "#fff", border: "none", fontSize: 12, fontWeight: 600,
                    cursor: state === "saving" ? "not-allowed" : "pointer",
                    opacity: state === "saving" ? 0.7 : 1,
                    transition: "background 200ms",
                    width: "100%",
                  }}
                >
                  {state === "saving" && "Desant…"}
                  {state === "saved"  && <><Check size={13} /> Desat</>}
                  {state === "error"  && <><AlertCircle size={13} /> Error — torna-ho a intentar</>}
                  {state === "idle"   && <><Save size={13} /> Desar objectius</>}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ObjectiuField({
  label, hint, value, onChange, color,
}: {
  label: string; hint: string; value: number; onChange: (v: string) => void; color: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{label}</div>
        <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{hint}</div>
      </div>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          width: 80, padding: "6px 10px", borderRadius: 7, textAlign: "right",
          border: `1.5px solid ${color}40`,
          fontSize: 14, fontWeight: 700, fontFamily: "inherit",
          color: "var(--text-primary,#0D1B2A)",
          background: "var(--background,#F5F7FA)",
          outline: "none", flexShrink: 0,
        }}
        onFocus={(e) => { e.target.style.borderColor = color; e.target.style.boxShadow = `0 0 0 3px ${color}15`; }}
        onBlur={(e)  => { e.target.style.borderColor = `${color}40`; e.target.style.boxShadow = "none"; }}
      />
    </div>
  );
}
