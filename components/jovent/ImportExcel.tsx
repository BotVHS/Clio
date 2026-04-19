"use client";

import { useState, useCallback } from "react";
import { UploadCloud, CheckCircle2, Copy, AlertCircle, Info, ArrowLeft, Download } from "lucide-react";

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
  columnMapping?: Record<string, string>;
  aiMappingUsed?: boolean;
}

type Stage = "drop" | "uploading" | "review" | "done";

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
}

export function ImportExcel({ isAssessor, importLogs }: Props) {
  const [stage, setStage]   = useState<Stage>("drop");
  const [file, setFile]     = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError]   = useState<string | null>(null);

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

  const applyImport = async () => {
    if (!file) return;
    setStage("uploading");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dryRun", "false");
    const res = await fetch("/api/jovent/import", { method: "POST", body: fd });
    const data = await res.json();
    if (res.ok) { setResult(data); setStage("done"); }
    else { setError(data.error); setStage("review"); }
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

      {stage === "drop" && <DropStage onFile={handleFile} importLogs={importLogs} />}
      {stage === "uploading" && <UploadingStage file={file} />}
      {stage === "review" && result && (
        <ReviewStage result={result} onBack={() => setStage("drop")} onApply={applyImport} />
      )}
      {stage === "done" && result && <DoneStage result={result} onReset={() => { setStage("drop"); setResult(null); setFile(null); }} />}
    </div>
  );
}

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
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: "0 0 4px", color: "var(--text-primary,#0D1B2A)" }}>Arrossega un fitxer .xlsx o .csv</h3>
        <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: 0 }}>o fes clic per seleccionar-lo</p>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 20, padding: "7px 12px", background: "var(--background,#F5F7FA)", borderRadius: 6, fontSize: 11, color: "var(--text-secondary,#6B7A8D)", border: "1px solid var(--border,#E8EDF3)" }}>
          <Info size={12} /> Mida màxima 5 MB · La IA detecta automàticament les columnes (nom, data de naixement, municipi, comarca, territori)
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        {[
          { n: "1", icon: CheckCircle2, title: "Validació automàtica", desc: "Camps obligatoris, formats de data, edats coherents." },
          { n: "2", icon: Copy,         title: "Detecció de duplicats", desc: "Contrast per nom + data de naixement + municipi." },
          { n: "3", icon: CheckCircle2, title: "Historial complet", desc: "Cada canvi queda registrat amb data i responsable." },
        ].map(({ n, icon: Icon, title, desc }) => (
          <div key={n} style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <div style={{ width: 24, height: 24, borderRadius: 6, background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", fontSize: 10, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{n}</div>
              <Icon size={14} color="var(--text-tertiary,#9AAABB)" />
            </div>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 3 }}>{title}</div>
            <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", lineHeight: 1.5 }}>{desc}</div>
          </div>
        ))}
      </div>

      {importLogs.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 12 }}>Historial d&apos;importacions</div>
          {importLogs.slice(0, 5).map((log) => (
            <div key={log.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px solid var(--border,#E8EDF3)" }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{log.nomFitxer}</div>
                <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", marginTop: 2 }}>
                  {new Date(log.createdAt).toLocaleDateString("ca-ES")} · {log.autorNom} · <b style={{ color: "var(--text-primary,#0D1B2A)" }}>{log.totalRegistres} registres</b> ·{" "}
                  <span style={{ color: "#16A34A" }}>{log.nousRegistres} altes</span>
                  {log.errors > 0 && <span style={{ color: "#EF4444" }}> · {log.errors} errors</span>}
                </div>
              </div>
              <button
                title="Copiar resum"
                onClick={() => navigator.clipboard.writeText(
                  `Importació ${log.nomFitxer} · ${new Date(log.createdAt).toLocaleDateString("ca-ES")} · ${log.totalRegistres} registres · ${log.nousRegistres} altes · ${log.errors} errors`
                )}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: "var(--text-tertiary,#9AAABB)", display: "flex", alignItems: "center" }}>
                <Download size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function UploadingStage({ file }: { file: File | null }) {
  return (
    <div style={{ maxWidth: 600, margin: "40px auto", textAlign: "center" }}>
      <div style={{ width: 60, height: 60, margin: "0 auto 16px", borderRadius: "50%", background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ width: 24, height: 24, border: "2.5px solid var(--brand,#0F4C81)", borderTopColor: "transparent", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      </div>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 4px" }}>Validant fitxer…</h2>
      <p style={{ fontSize: 13, color: "var(--text-tertiary,#9AAABB)" }}>{file?.name}</p>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}

function ReviewStage({ result, onBack, onApply }: { result: ImportResult; onBack: () => void; onApply: () => void }) {
  const stats = [
    { label: "Llegits",        value: result.totalRegistres, color: "var(--text-primary,#0D1B2A)" },
    { label: "Altes noves",    value: result.nousRegistres,  color: "#16A34A" },
    { label: "Actualitzats",   value: result.actualitzats,   color: "#3B82F6" },
    { label: "Baixes",         value: result.baixes,         color: "#EAB308" },
    { label: "Errors",         value: result.errors,         color: "#EF4444" },
    { label: "Duplicats",      value: result.duplicats,      color: "#F97316" },
  ];
  return (
    <>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button onClick={onBack} style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", color: "var(--text-secondary,#6B7A8D)", fontSize: 12, fontWeight: 500, background: "none", border: "none", fontFamily: "inherit" }}>
            <ArrowLeft size={12} /> Tornar
          </button>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>Revisió de la importació</h1>
            <div style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", marginTop: 3 }}>{result.nomFitxer}</div>
          </div>
        </div>
        {result.aiMappingUsed && result.columnMapping && (
          <div style={{ padding: "8px 12px", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Info size={13} color="#1D4ED8" style={{ marginTop: 1, flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#1E40AF", marginBottom: 3 }}>La IA ha detectat les columnes automàticament</div>
              <div style={{ fontSize: 11, color: "#1D4ED8" }}>
                {Object.entries(result.columnMapping).map(([field, col]) => `${field} → "${col}"`).join(" · ")}
              </div>
            </div>
          </div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={onBack} style={{ padding: "8px 14px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "var(--text-primary,#0D1B2A)" }}>Cancel·lar</button>
          <button onClick={onApply} style={{ padding: "8px 14px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
            Aplicar canvis ({result.nousRegistres + result.actualitzats})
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

      {result.errorDetails.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <AlertCircle size={14} color="#EF4444" />
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "#EF4444" }}>Errors ({result.errorDetails.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {result.errorDetails.map((e, i) => (
              <div key={i} style={{ padding: 10, background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: "#7F1D1D", marginBottom: 2 }}>Fila {e.fila} · {e.nom}</div>
                <div style={{ fontSize: 11, color: "#B91C1C" }}>{e.error}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {result.duplicatDetails.length > 0 && (
        <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 12 }}>
            <Copy size={14} color="#F97316" />
            <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "#F97316" }}>Duplicats ({result.duplicatDetails.length})</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {result.duplicatDetails.map((d, i) => (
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

function DoneStage({ result, onReset }: { result: ImportResult; onReset: () => void }) {
  return (
    <div style={{ maxWidth: 600, margin: "40px auto", textAlign: "center" }}>
      <div style={{ width: 60, height: 60, margin: "0 auto 16px", borderRadius: "50%", background: "#F0FDF4", color: "#16A34A", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <CheckCircle2 size={28} />
      </div>
      <h2 style={{ fontSize: 20, fontWeight: 700, margin: "0 0 8px" }}>Importació completada</h2>
      <p style={{ fontSize: 13, color: "var(--text-secondary,#6B7A8D)", margin: "0 0 24px" }}>
        S&apos;han importat <b>{result.nousRegistres}</b> nous militants de <b>{result.nomFitxer}</b>.
      </p>
      <button onClick={onReset} style={{ padding: "10px 20px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
        Nova importació
      </button>
    </div>
  );
}
