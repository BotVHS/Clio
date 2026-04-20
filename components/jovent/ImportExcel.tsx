"use client";

import { useState, useCallback } from "react";
import { UploadCloud, CheckCircle2, Copy, AlertCircle, Info, ArrowLeft, Download, UserMinus, MapPin } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface ImportResult {
  nomFitxer: string;
  midaBytes: number;
  totalRegistres: number;
  nousRegistres: number;
  actualitzats: number;
  baixes: number;
  errors: number;
  duplicats: number;
  errorDetails:    Array<{ fila: number; nom: string; error: string }>;
  duplicatDetails: Array<{ fila: number; nom: string; motiu: string }>;
  isDryRun: boolean;
  columnMapping?:    Record<string, string>;
  aiMappingUsed?:   boolean;
  potencialBaixes?: PotencialBaixa[];
  unresolvedComarques?: UnresolvedLoc[];
  unresolvedMunicipis?: UnresolvedLoc[];
}

interface PotencialBaixa {
  id: string;
  nom: string;
  dataNaix: string;
  municipi: string;
  comarca: string;
  territori: string;
  estat: string;
}

interface UnresolvedLoc {
  nomOriginal: string;
  comarcaOriginal?: string;
  fila: number;
}

interface ImportLog {
  id: string;
  nomFitxer: string;
  midaBytes: number;
  totalRegistres: number;
  nousRegistres: number;
  errors: number;
  duplicats: number;
  autorNom: string;
  createdAt: string;
}

interface Props {
  isAssessor: boolean;
  importLogs: ImportLog[];
  comarques: Array<{ id: string; nom: string; territori: string }>;
  municipis: Array<{ id: string; nom: string; comarcaId: string }>;
}

type Stage = "drop" | "uploading" | "review" | "resolve-missing" | "resolve-location" | "applying" | "done";

// ─── Main component ───────────────────────────────────────────────────────────

export function ImportExcel({ isAssessor, importLogs, comarques, municipis }: Props) {
  const [stage, setStage]   = useState<Stage>("drop");
  const [file, setFile]     = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError]   = useState<string | null>(null);

  // Decisions accumulated across stages
  const [decisionsMissing,  setDecisionsMissing]  = useState<Record<string, "BAIXA" | "IGNORAR">>({});
  const [decisionsComarca,  setDecisionsComarca]  = useState<Record<string, string>>({});
  const [decisionsMunicipi, setDecisionsMunicipi] = useState<Record<string, string>>({});
  const [saveSinonims,      setSaveSinonims]      = useState(true);

  const resetAll = () => {
    setStage("drop"); setFile(null); setResult(null); setError(null);
    setDecisionsMissing({}); setDecisionsComarca({}); setDecisionsMunicipi({});
  };

  const handleFile = useCallback(async (f: File) => {
    setFile(f);
    setStage("uploading");
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("dryRun", "true");
      const res = await fetch("/api/jovent/import", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error desconegut"); setStage("drop"); return; }
      setResult(data);
      setStage("review");
    } catch {
      setError("Error pujant el fitxer");
      setStage("drop");
    }
  }, []);

  const goToResolveMissing = () => {
    if ((result?.potencialBaixes ?? []).length > 0) {
      setStage("resolve-missing");
    } else if ((result?.unresolvedComarques ?? []).length > 0 || (result?.unresolvedMunicipis ?? []).length > 0) {
      setStage("resolve-location");
    } else {
      applyImport();
    }
  };

  const goToResolveLocation = () => {
    if ((result?.unresolvedComarques ?? []).length > 0 || (result?.unresolvedMunicipis ?? []).length > 0) {
      setStage("resolve-location");
    } else {
      applyImport();
    }
  };

  const applyImport = async () => {
    if (!file) return;
    setStage("applying");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dryRun", "false");
    fd.append("decisionsMissing",  JSON.stringify(decisionsMissing));
    fd.append("decisionsComarca",  JSON.stringify(decisionsComarca));
    fd.append("decisionsMunicipi", JSON.stringify(decisionsMunicipi));
    fd.append("saveSinonims", saveSinonims ? "true" : "false");
    const res  = await fetch("/api/jovent/import", { method: "POST", body: fd });
    const data = await res.json();
    if (res.ok) { setResult(data); setStage("done"); }
    else { setError(data.error ?? "Error desconegut"); setStage("review"); }
  };

  if (!isAssessor) {
    return (
      <div style={{ maxWidth: 600, margin: "40px auto", textAlign: "center" }}>
        <div style={{ width: 60, height: 60, margin: "0 auto 16px", borderRadius: "50%", background: "#FEF2F2", color: "#EF4444", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <AlertCircle size={24} />
        </div>
        <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px" }}>Accés restringit</h2>
        <p style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)" }}>Només l&apos;assessor general pot importar fitxers de militants.</p>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", display: "flex", flexDirection: "column", gap: 16 }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Importació de militants</h1>
        <p style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)", margin: "6px 0 0" }}>
          Puja un fitxer Excel per actualitzar la base de dades de militants joves.
        </p>
      </div>

      {error && (
        <div style={{ padding: "12px 16px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, display: "flex", alignItems: "center", gap: 10 }}>
          <AlertCircle size={14} color="#B91C1C" />
          <span style={{ fontSize: 13, color: "#7F1D1D" }}>{error}</span>
        </div>
      )}

      {stage === "drop"             && <DropStage onFile={handleFile} importLogs={importLogs} />}
      {(stage === "uploading" || stage === "applying") && <UploadingStage file={file} applying={stage === "applying"} />}
      {stage === "review"           && result && (
        <ReviewStage
          result={result}
          onBack={resetAll}
          onContinue={goToResolveMissing}
        />
      )}
      {stage === "resolve-missing"  && result && (
        <ResolveMissingStage
          potencialBaixes={result.potencialBaixes ?? []}
          decisions={decisionsMissing}
          onChange={setDecisionsMissing}
          onBack={() => setStage("review")}
          onContinue={goToResolveLocation}
        />
      )}
      {stage === "resolve-location" && result && (
        <ResolveLocationStage
          unresolvedComarques={result.unresolvedComarques ?? []}
          unresolvedMunicipis={result.unresolvedMunicipis ?? []}
          comarques={comarques}
          municipis={municipis}
          decisionsComarca={decisionsComarca}
          decisionsMunicipi={decisionsMunicipi}
          saveSinonims={saveSinonims}
          onChangeComarca={setDecisionsComarca}
          onChangeMunicipi={setDecisionsMunicipi}
          onChangeSaveSinonims={setSaveSinonims}
          onBack={() => setStage(result.potencialBaixes?.length ? "resolve-missing" : "review")}
          onApply={applyImport}
        />
      )}
      {stage === "done"             && result && <DoneStage result={result} onReset={resetAll} />}
    </div>
  );
}

// ─── Drop stage ───────────────────────────────────────────────────────────────

function DropStage({ onFile, importLogs }: { onFile: (f: File) => void; importLogs: ImportLog[] }) {
  const [drag, setDrag] = useState(false);

  return (
    <>
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
        onClick={() => {
          const input = document.createElement("input");
          input.type = "file";
          input.accept = ".xlsx,.xls,.csv";
          input.onchange = () => { if (input.files?.[0]) onFile(input.files[0]); };
          input.click();
        }}
        style={{
          background: drag ? "var(--brand-light,#E6EFF7)" : "var(--surface,#fff)",
          border: `2px dashed ${drag ? "var(--brand,#0F4C81)" : "var(--border,#E8EDF3)"}`,
          borderRadius: 12, padding: "60px 24px", textAlign: "center", cursor: "pointer",
          transition: "all 150ms",
        }}>
        <div style={{ width: 56, height: 56, margin: "0 auto 14px", borderRadius: "50%", background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <UploadCloud size={24} />
        </div>
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 4px" }}>Arrossega un fitxer .xlsx o .csv</h3>
        <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: 0 }}>o fes clic per seleccionar-lo</p>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 20, padding: "7px 12px", background: "var(--background,#F5F7FA)", borderRadius: 6, fontSize: 11, color: "var(--text-secondary,#6B7A8D)", border: "1px solid var(--border,#E8EDF3)" }}>
          <Info size={12} /> Mida màxima 5 MB · La IA detecta automàticament les columnes · Suport DD/MM/YYYY
        </div>
      </div>

      {importLogs.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 12 }}>Historial d&apos;importacions</div>
          {importLogs.slice(0, 5).map((log) => (
            <div key={log.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid var(--border,#E8EDF3)" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{log.nomFitxer}</div>
                <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", marginTop: 2 }}>
                  {new Date(log.createdAt).toLocaleDateString("ca-ES")} · {log.autorNom} ·{" "}
                  <b>{log.totalRegistres} registres</b> · <span style={{ color: "#16A34A" }}>{log.nousRegistres} altes</span>
                  {log.errors > 0 && <span style={{ color: "#EF4444" }}> · {log.errors} errors</span>}
                </div>
              </div>
              <button
                title="Copiar resum"
                onClick={() => navigator.clipboard.writeText(`${log.nomFitxer} · ${log.totalRegistres} reg · ${log.nousRegistres} altes · ${log.errors} errors`)}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "var(--text-tertiary,#9AAABB)" }}>
                <Download size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ─── Uploading stage ──────────────────────────────────────────────────────────

function UploadingStage({ file, applying }: { file: File | null; applying: boolean }) {
  return (
    <div style={{ maxWidth: 600, margin: "40px auto", textAlign: "center" }}>
      <div style={{ width: 60, height: 60, margin: "0 auto 16px", borderRadius: "50%", background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 24, height: 24, border: "2.5px solid var(--brand,#0F4C81)", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      </div>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>{applying ? "Aplicant canvis…" : "Validant fitxer…"}</h2>
      <p style={{ fontSize: 13, color: "var(--text-tertiary,#9AAABB)" }}>{file?.name}</p>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

// ─── Review stage ─────────────────────────────────────────────────────────────

function ReviewStage({ result, onBack, onContinue }: { result: ImportResult; onBack: () => void; onContinue: () => void }) {
  const hasMissing  = (result.potencialBaixes ?? []).length > 0;
  const hasUnresolvedLoc = (result.unresolvedComarques ?? []).length + (result.unresolvedMunicipis ?? []).length > 0;

  const stats = [
    { label: "Llegits",     value: result.totalRegistres, color: "var(--text-primary,#0D1B2A)" },
    { label: "Nous",        value: result.nousRegistres,  color: "#16A34A" },
    { label: "Duplicats",   value: result.duplicats,      color: "#F97316" },
    { label: "Errors",      value: result.errors,         color: "#EF4444" },
    { label: "Desapareguts DB", value: (result.potencialBaixes ?? []).length, color: "#8B5CF6" },
    { label: "Loc. no resoltes", value: (result.unresolvedComarques ?? []).length + (result.unresolvedMunicipis ?? []).length, color: "#EAB308" },
  ];

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", color: "var(--text-secondary,#6B7A8D)", fontSize: 12, fontWeight: 500, background: "none", border: "none", fontFamily: "inherit" }}>
            <ArrowLeft size={12} /> Tornar
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Revisió de la importació</h1>
            <div style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", marginTop: 3 }}>{result.nomFitxer}</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={onBack} style={{ padding: "8px 14px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>Cancel·lar</button>
          <button onClick={onContinue} style={{ padding: "8px 14px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            {hasMissing || hasUnresolvedLoc ? "Continuar →" : `Aplicar (${result.nousRegistres})`}
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(6,1fr)", gap: 10 }}>
        {stats.map((s) => (
          <div key={s.label} style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 14 }}>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 6 }}>{s.label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, color: s.color }}>{s.value}</div>
          </div>
        ))}
      </div>

      {result.aiMappingUsed && result.columnMapping && (
        <div style={{ padding: "10px 14px", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
          <Info size={13} color="#1D4ED8" style={{ marginTop: 1, flexShrink: 0 }} />
          <div style={{ fontSize: 12, color: "#1E40AF" }}>
            <b>IA ha detectat les columnes:</b>{" "}
            {Object.entries(result.columnMapping).map(([f, c]) => `${f} → "${c}"`).join(" · ")}
          </div>
        </div>
      )}

      {result.errorDetails.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <AlertCircle size={14} color="#EF4444" />
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "#EF4444" }}>Errors ({result.errorDetails.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {result.errorDetails.slice(0, 20).map((e, i) => (
              <div key={i} style={{ padding: 10, background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#7F1D1D", marginBottom: 2 }}>Fila {e.fila} · {e.nom}</div>
                <div style={{ fontSize: 11, color: "#B91C1C" }}>{e.error}</div>
              </div>
            ))}
            {result.errorDetails.length > 20 && <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", textAlign: "center" }}>+{result.errorDetails.length - 20} errors més</div>}
          </div>
        </div>
      )}

      {result.duplicatDetails.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <Copy size={14} color="#F97316" />
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "#F97316" }}>Duplicats exactes — omesos ({result.duplicatDetails.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {result.duplicatDetails.slice(0, 10).map((d, i) => (
              <div key={i} style={{ padding: 10, background: "#FFF7ED", border: "1px solid #FED7AA", borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#9A3412", marginBottom: 2 }}>Fila {d.fila} · {d.nom}</div>
                <div style={{ fontSize: 11, color: "#C2410C" }}>{d.motiu}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ─── Resolve Missing stage ────────────────────────────────────────────────────

function ResolveMissingStage({
  potencialBaixes, decisions, onChange, onBack, onContinue,
}: {
  potencialBaixes: PotencialBaixa[];
  decisions: Record<string, "BAIXA" | "IGNORAR">;
  onChange: (d: Record<string, "BAIXA" | "IGNORAR">) => void;
  onBack: () => void;
  onContinue: () => void;
}) {
  const EDAT_MAX = 36;
  const avui = new Date();
  const majors = potencialBaixes.filter(m => {
    const born = new Date(m.dataNaix);
    return (avui.getFullYear() - born.getFullYear()) > EDAT_MAX ||
      ((avui.getFullYear() - born.getFullYear()) === EDAT_MAX &&
        new Date(avui.getFullYear(), born.getMonth(), born.getDate()) <= avui);
  });

  const [autoBaixa, setAutoBaixa] = useState(false);

  const handleAutoBaixa = (checked: boolean) => {
    setAutoBaixa(checked);
    if (checked) {
      const next = { ...decisions };
      majors.forEach(m => { next[m.id] = "BAIXA"; });
      onChange(next);
    } else {
      const next = { ...decisions };
      majors.forEach(m => { if (next[m.id] === "BAIXA") delete next[m.id]; });
      onChange(next);
    }
  };

  const setAll = (action: "BAIXA" | "IGNORAR") => {
    const next: Record<string, "BAIXA" | "IGNORAR"> = {};
    potencialBaixes.forEach((m) => { next[m.id] = action; });
    onChange(next);
  };

  const allDecided = potencialBaixes.every((m) => decisions[m.id]);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", color: "var(--text-secondary,#6B7A8D)", fontSize: 12, fontWeight: 500, background: "none", border: "none", fontFamily: "inherit" }}>
            <ArrowLeft size={12} /> Tornar
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Militants no presents al fitxer</h1>
            <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>
              {potencialBaixes.length} militants actius a la DB no apareixen al fitxer importat. Decideix que fer amb cadascun.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {majors.length > 0 && (
            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", padding: "6px 10px", background: "#FFF7ED", border: "1px solid #FED7AA", borderRadius: 6, color: "#92400E", fontWeight: 600 }}>
              <input type="checkbox" checked={autoBaixa} onChange={e => handleAutoBaixa(e.target.checked)} />
              Baixa automàtica &gt;{EDAT_MAX} anys ({majors.length})
            </label>
          )}
          <button onClick={() => setAll("IGNORAR")} style={{ padding: "6px 12px", borderRadius: 6, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 12, cursor: "pointer" }}>Ignorar tots</button>
          <button onClick={() => setAll("BAIXA")} style={{ padding: "6px 12px", borderRadius: 6, background: "#FEF2F2", border: "1px solid #FECACA", fontSize: 12, cursor: "pointer", color: "#B91C1C" }}>Baixa tots</button>
          <button onClick={onContinue} disabled={!allDecided} style={{ padding: "8px 14px", borderRadius: 8, background: allDecided ? "var(--brand,#0F4C81)" : "#ccc", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: allDecided ? "pointer" : "not-allowed" }}>
            Continuar →
          </button>
        </div>
      </div>

      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 120px 180px", padding: "10px 16px", background: "var(--background,#F5F7FA)", fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", gap: 8 }}>
          <span>Militant</span><span>Territori</span><span>Comarca</span><span>Decisió</span>
        </div>
        {potencialBaixes.map((m) => (
          <div key={m.id} style={{ display: "grid", gridTemplateColumns: "1fr 120px 120px 180px", padding: "12px 16px", borderTop: "1px solid var(--border,#E8EDF3)", alignItems: "center", gap: 8, background: decisions[m.id] === "BAIXA" ? "#FFF5F5" : undefined }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600 }}>{m.nom}</div>
              <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{m.dataNaix} · {m.municipi}</div>
            </div>
            <span style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)" }}>{m.territori}</span>
            <span style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)" }}>{m.comarca}</span>
            <div style={{ display: "flex", gap: 6 }}>
              {(["IGNORAR", "BAIXA"] as const).map((action) => (
                <button
                  key={action}
                  onClick={() => onChange({ ...decisions, [m.id]: action })}
                  style={{
                    padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer",
                    background: decisions[m.id] === action ? (action === "BAIXA" ? "#EF4444" : "#0F4C81") : "var(--surface,#fff)",
                    color: decisions[m.id] === action ? "#fff" : "var(--text-secondary,#6B7A8D)",
                    border: `1px solid ${decisions[m.id] === action ? "transparent" : "var(--border,#E8EDF3)"}`,
                  }}>
                  {action === "BAIXA" ? <><UserMinus size={10} style={{ marginRight: 3 }} />Baixa</> : "Ignorar"}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ─── Resolve Location stage ───────────────────────────────────────────────────

function ResolveLocationStage({
  unresolvedComarques, unresolvedMunicipis, comarques, municipis,
  decisionsComarca, decisionsMunicipi, saveSinonims,
  onChangeComarca, onChangeMunicipi, onChangeSaveSinonims,
  onBack, onApply,
}: {
  unresolvedComarques: UnresolvedLoc[];
  unresolvedMunicipis: UnresolvedLoc[];
  comarques: Array<{ id: string; nom: string; territori: string }>;
  municipis: Array<{ id: string; nom: string; comarcaId: string }>;
  decisionsComarca: Record<string, string>;
  decisionsMunicipi: Record<string, string>;
  saveSinonims: boolean;
  onChangeComarca:  (d: Record<string, string>) => void;
  onChangeMunicipi: (d: Record<string, string>) => void;
  onChangeSaveSinonims: (v: boolean) => void;
  onBack: () => void;
  onApply: () => void;
}) {
  const allResolved =
    unresolvedComarques.every((u) => decisionsComarca[u.nomOriginal]) &&
    unresolvedMunicipis.every((u) => decisionsMunicipi[u.nomOriginal]);

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", color: "var(--text-secondary,#6B7A8D)", fontSize: 12, fontWeight: 500, background: "none", border: "none", fontFamily: "inherit" }}>
            <ArrowLeft size={12} /> Tornar
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Resolució de localitats</h1>
            <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>
              Associa les localitats del fitxer amb les de la DB.
            </p>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
            <input type="checkbox" checked={saveSinonims} onChange={(e) => onChangeSaveSinonims(e.target.checked)} />
            Desar com a sinònim per futures importacions
          </label>
          <button onClick={onApply} disabled={!allResolved} style={{ padding: "8px 14px", borderRadius: 8, background: allResolved ? "var(--brand,#0F4C81)" : "#ccc", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: allResolved ? "pointer" : "not-allowed" }}>
            Aplicar importació
          </button>
        </div>
      </div>

      {unresolvedComarques.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <MapPin size={14} color="#EAB308" />
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "#EAB308" }}>Comarques no reconegudes ({unresolvedComarques.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {unresolvedComarques.map((u) => (
              <div key={u.nomOriginal} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "center", padding: "10px 12px", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "#92400E" }}>Fitxer: &quot;{u.nomOriginal}&quot;</div>
                  <div style={{ fontSize: 11, color: "#B45309" }}>Fila {u.fila}</div>
                </div>
                <select
                  value={decisionsComarca[u.nomOriginal] ?? ""}
                  onChange={(e) => onChangeComarca({ ...decisionsComarca, [u.nomOriginal]: e.target.value })}
                  style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid var(--border,#E8EDF3)", fontSize: 12, background: "var(--surface,#fff)" }}>
                  <option value="">— Selecciona comarca —</option>
                  {comarques.map((c) => (
                    <option key={c.id} value={c.nom}>{c.nom} ({c.territori})</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>
      )}

      {unresolvedMunicipis.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <MapPin size={14} color="#3B82F6" />
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "#3B82F6" }}>Municipis no reconeguts ({unresolvedMunicipis.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {unresolvedMunicipis.map((u) => {
              const comarcaResolta = decisionsComarca[u.comarcaOriginal ?? ""] ?? u.comarcaOriginal;
              const comarcaObj = comarques.find((c) => c.nom === comarcaResolta);
              const munsFiltered = comarcaObj
                ? municipis.filter((m) => m.comarcaId === comarcaObj.id)
                : municipis;
              return (
                <div key={u.nomOriginal} style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, alignItems: "center", padding: "10px 12px", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 8 }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: "#1E40AF" }}>Fitxer: &quot;{u.nomOriginal}&quot;</div>
                    <div style={{ fontSize: 11, color: "#2563EB" }}>Fila {u.fila}{u.comarcaOriginal ? ` · Comarca: ${u.comarcaOriginal}` : ""}</div>
                  </div>
                  <select
                    value={decisionsMunicipi[u.nomOriginal] ?? ""}
                    onChange={(e) => onChangeMunicipi({ ...decisionsMunicipi, [u.nomOriginal]: e.target.value })}
                    style={{ width: "100%", padding: "6px 8px", borderRadius: 6, border: "1px solid var(--border,#E8EDF3)", fontSize: 12, background: "var(--surface,#fff)" }}>
                    <option value="">— Selecciona municipi —</option>
                    {munsFiltered.slice(0, 200).map((m) => (
                      <option key={m.id} value={m.nom}>{m.nom}</option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

// ─── Done stage ───────────────────────────────────────────────────────────────

function DoneStage({ result, onReset }: { result: ImportResult; onReset: () => void }) {
  return (
    <div style={{ maxWidth: 600, margin: "40px auto", textAlign: "center" }}>
      <div style={{ width: 60, height: 60, margin: "0 auto 16px", borderRadius: "50%", background: "#F0FDF4", color: "#16A34A", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <CheckCircle2 size={28} />
      </div>
      <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 8px" }}>Importació completada</h2>
      <p style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)", margin: "0 0 12px" }}>
        <b>{result.nousRegistres}</b> nous militants importats de <b>{result.nomFitxer}</b>.
        {result.baixes > 0 && <> · <b>{result.baixes}</b> militants marcats com a baixa.</>}
      </p>
      <button onClick={onReset} style={{ padding: "10px 20px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
        Nova importació
      </button>
    </div>
  );
}
