"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import {
  Upload,
  FileText,
  CheckCircle,
  XCircle,
  Download,
  ArrowLeft,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ImportType = "sessions" | "intervencions";
type FileFormat = "csv" | "json";

interface ImportRowError {
  row: number;
  message: string;
}
interface ImportResult {
  total: number;
  created: number;
  errors: ImportRowError[];
}

// ---------------------------------------------------------------------------
// CSV / JSON templates
// ---------------------------------------------------------------------------

const TEMPLATES: Record<ImportType, Record<FileFormat, string>> = {
  sessions: {
    csv: [
      "tipusSessio,comissio,data,hora,tipusPle,numero,descripcio",
      "PLE,,2026-04-10,10:00,ORDINARI,47/2026,Sessió ordinària de ple",
      "COMISSIO,Economia i Hisenda,2026-04-14,09:30,,14/2026,Reunió de comissió",
    ].join("\n"),
    json: JSON.stringify(
      [
        {
          tipusSessio: "PLE",
          comissio: "",
          data: "2026-04-10",
          hora: "10:00",
          tipusPle: "ORDINARI",
          numero: "47/2026",
          descripcio: "Sessió ordinària de ple",
        },
        {
          tipusSessio: "COMISSIO",
          comissio: "Economia i Hisenda",
          data: "2026-04-14",
          hora: "09:30",
          numero: "14/2026",
          descripcio: "Reunió de comissió",
        },
      ],
      null,
      2
    ),
  },
  intervencions: {
    csv: [
      "politic,grup,tipusIntervencio,data,comissio,sessioData,resum,temesPrincipals,tags,textComplet,votacio,tonalitat,ordre",
      'Pere Aragonès,Esquerra Republicana,POSICIONAMENT,2026-04-10,,"2026-04-10","Posicionament sobre els pressupostos","pressupostos,economia","macro,PIMES",,SENSE_VOTACIO,PROPOSITIVA,1',
      'Mònica Sales,Junts,PREGUNTA_PRESIDENT,2026-04-10,,,"Pregunta sobre inversions","inversions,infraestructura",,,,CRITICA,2',
    ].join("\n"),
    json: JSON.stringify(
      [
        {
          politic: "Pere Aragonès",
          grup: "Esquerra Republicana",
          tipusIntervencio: "POSICIONAMENT",
          data: "2026-04-10",
          comissio: "",
          sessioData: "2026-04-10",
          resum: "Posicionament sobre els pressupostos",
          temesPrincipals: "pressupostos,economia",
          tags: "macro,PIMES",
          votacio: "SENSE_VOTACIO",
          tonalitat: "PROPOSITIVA",
          ordre: 1,
        },
      ],
      null,
      2
    ),
  },
};

// ---------------------------------------------------------------------------
// Download helper
// ---------------------------------------------------------------------------

function downloadTemplate(type: ImportType, format: FileFormat) {
  const content = TEMPLATES[type][format];
  const mime = format === "json" ? "application/json" : "text/csv";
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `plantilla_${type}.${format}`;
  a.click();
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Preview parser (client-side, simplified)
// ---------------------------------------------------------------------------

function parsePreview(text: string, format: FileFormat): Record<string, string>[] {
  try {
    if (format === "json") {
      const parsed = JSON.parse(text);
      return (Array.isArray(parsed) ? parsed : [parsed]).slice(0, 5);
    }
    // CSV
    const content = text.replace(/^\uFEFF/, "");
    const lines = content.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) return [];
    const headers = lines[0].split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    return lines.slice(1, 6).map((line) => {
      const vals = line.split(",").map((v) => v.trim().replace(/^"|"$/g, ""));
      const row: Record<string, string> = {};
      headers.forEach((h, i) => (row[h] = vals[i] ?? ""));
      return row;
    });
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export default function ImportPage() {
  const { data: authSession } = useSession();
  const router = useRouter();
  const { success: toastSuccess, error: toastError } = useToast();

  const [importType, setImportType] = useState<ImportType>("sessions");
  const [format, setFormat] = useState<FileFormat>("csv");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Record<string, string>[]>([]);
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  // Redirect non-admins (efecte; el retorn anticipat va després de tots els hooks)
  const noAdmin = !!authSession && authSession.user.role !== "ADMIN";
  useEffect(() => {
    if (noAdmin) router.replace("/");
  }, [noAdmin, router]);

  function handleFileSelect(selected: File) {
    setFile(selected);
    setResult(null);
    const ext = selected.name.toLowerCase().endsWith(".json") ? "json" : "csv";
    setFormat(ext);
    selected.text().then((text) => setPreview(parsePreview(text, ext)));
  }

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const dropped = e.dataTransfer.files[0];
      if (dropped) handleFileSelect(dropped);
    },
    [] // eslint-disable-line react-hooks/exhaustive-deps
  );

  async function handleImport() {
    if (!file) return;
    setLoading(true);
    setResult(null);

    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch(`/api/import/${importType}`, { method: "POST", body: fd });
      const data: ImportResult = await res.json();
      setResult(data);
      setShowErrors(data.errors.length > 0);

      if (data.created > 0) {
        toastSuccess(`${data.created} ${importType === "sessions" ? "sessions" : "intervencions"} importades correctament`);
      }
      if (data.errors.length > 0) {
        toastError(`${data.errors.length} fila${data.errors.length > 1 ? "es" : ""} amb errors`);
      }
    } catch {
      toastError("Error de xarxa durant la importació");
    } finally {
      setLoading(false);
    }
  }

  const previewHeaders = preview.length > 0 ? Object.keys(preview[0]) : [];

  if (noAdmin) return null;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => router.push("/admin")}
          className="text-sm text-gray-500 hover:text-gray-800 flex items-center gap-1"
        >
          <ArrowLeft size={16} />
          Tornar a Admin
        </button>
      </div>

      <div>
        <h1 className="text-2xl font-bold">Importació de dades</h1>
        <p className="text-sm text-gray-500 mt-1">
          Importa sessions o intervencions des d&apos;un fitxer CSV o JSON.
        </p>
      </div>

      {/* Step 1: Type + format */}
      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-gray-800">1. Què vols importar?</h2>

        <div className="flex gap-3">
          {(["sessions", "intervencions"] as ImportType[]).map((t) => (
            <button
              key={t}
              onClick={() => { setImportType(t); setFile(null); setPreview([]); setResult(null); }}
              className={`flex-1 py-2 rounded-lg border text-sm font-medium transition-colors ${
                importType === t
                  ? "bg-gray-900 text-white border-gray-900"
                  : "bg-white text-gray-700 border-gray-300 hover:border-gray-500"
              }`}
            >
              {t === "sessions" ? "Sessions" : "Intervencions"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-4 pt-1">
          <span className="text-sm text-gray-500">Format:</span>
          {(["csv", "json"] as FileFormat[]).map((f) => (
            <label key={f} className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="radio"
                name="format"
                value={f}
                checked={format === f}
                onChange={() => setFormat(f)}
                className="accent-gray-900"
              />
              <span className="text-sm font-medium uppercase">{f}</span>
            </label>
          ))}
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => downloadTemplate(importType, format)}
              className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 border border-blue-200 hover:border-blue-400 rounded px-2.5 py-1.5 transition-colors"
            >
              <Download size={13} />
              Descarregar plantilla {format.toUpperCase()}
            </button>
          </div>
        </div>
      </Card>

      {/* Step 2: Upload */}
      <Card className="p-5 space-y-4">
        <h2 className="font-semibold text-gray-800">2. Selecciona el fitxer</h2>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileRef.current?.click()}
          className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
            dragging
              ? "border-gray-500 bg-gray-50"
              : file
              ? "border-green-400 bg-green-50"
              : "border-gray-300 hover:border-gray-400 hover:bg-gray-50"
          }`}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.json"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f); }}
          />
          {file ? (
            <div className="space-y-1">
              <FileText size={32} className="mx-auto text-green-500" />
              <p className="font-medium text-green-700">{file.name}</p>
              <p className="text-xs text-green-600">{(file.size / 1024).toFixed(1)} KB · {format.toUpperCase()}</p>
              <p className="text-xs text-gray-400 mt-2">Fes clic per canviar el fitxer</p>
            </div>
          ) : (
            <div className="space-y-2">
              <Upload size={32} className="mx-auto text-gray-400" />
              <p className="text-sm text-gray-600">Arrossega aquí el fitxer o fes clic per seleccionar</p>
              <p className="text-xs text-gray-400">CSV o JSON · Màxim 10 MB</p>
            </div>
          )}
        </div>
      </Card>

      {/* Preview */}
      {preview.length > 0 && (
        <Card className="p-5 space-y-3">
          <h2 className="font-semibold text-gray-800">Vista prèvia <span className="text-gray-400 font-normal text-sm">(primeres {preview.length} files)</span></h2>
          <div className="overflow-x-auto">
            <table className="text-xs w-full border-collapse">
              <thead>
                <tr className="bg-gray-50">
                  {previewHeaders.map((h) => (
                    <th key={h} className="border border-gray-200 px-2 py-1.5 text-left font-semibold text-gray-600 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.map((row, i) => (
                  <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-gray-50"}>
                    {previewHeaders.map((h) => (
                      <td key={h} className="border border-gray-200 px-2 py-1 text-gray-700 max-w-[160px] truncate">
                        {row[h] ?? ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Step 3: Import */}
      {file && (
        <Card className="p-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-gray-800">3. Importar</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                Es crearan les {importType} del fitxer. L&apos;operació no es pot desfer automàticament.
              </p>
            </div>
            <Button onClick={handleImport} disabled={loading} className="shrink-0">
              {loading ? "Important…" : `Importar ${importType}`}
            </Button>
          </div>
        </Card>
      )}

      {/* Results */}
      {result && (
        <Card className="p-5 space-y-4">
          <h2 className="font-semibold text-gray-800">Resultat de la importació</h2>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-lg bg-gray-50 border border-gray-200 p-3 text-center">
              <div className="text-2xl font-bold text-gray-800">{result.total}</div>
              <div className="text-xs text-gray-500 mt-0.5">Total</div>
            </div>
            <div className="rounded-lg bg-green-50 border border-green-200 p-3 text-center">
              <div className="text-2xl font-bold text-green-700">{result.created}</div>
              <div className="text-xs text-green-600 mt-0.5 flex items-center justify-center gap-1">
                <CheckCircle size={11} /> Creades
              </div>
            </div>
            <div className={`rounded-lg p-3 text-center ${result.errors.length > 0 ? "bg-red-50 border border-red-200" : "bg-gray-50 border border-gray-200"}`}>
              <div className={`text-2xl font-bold ${result.errors.length > 0 ? "text-red-700" : "text-gray-400"}`}>
                {result.errors.length}
              </div>
              <div className={`text-xs mt-0.5 flex items-center justify-center gap-1 ${result.errors.length > 0 ? "text-red-600" : "text-gray-400"}`}>
                <XCircle size={11} /> Errors
              </div>
            </div>
          </div>

          {result.errors.length > 0 && (
            <div className="border border-red-200 rounded-lg overflow-hidden">
              <button
                onClick={() => setShowErrors(!showErrors)}
                className="w-full flex items-center justify-between px-4 py-3 bg-red-50 hover:bg-red-100 transition-colors text-sm font-medium text-red-700"
              >
                <span className="flex items-center gap-2">
                  <AlertTriangle size={15} />
                  Veure detall d&apos;errors ({result.errors.length})
                </span>
                {showErrors ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              </button>
              {showErrors && (
                <div className="divide-y divide-red-100 max-h-64 overflow-y-auto">
                  {result.errors.map((err, i) => (
                    <div key={i} className="px-4 py-2.5 text-xs flex gap-3 bg-white">
                      <span className="font-mono font-semibold text-red-500 shrink-0">Fila {err.row}</span>
                      <span className="text-gray-700">{err.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {result.created > 0 && result.errors.length === 0 && (
            <div className="flex items-center gap-2 text-green-700 text-sm bg-green-50 rounded-lg px-4 py-3 border border-green-200">
              <CheckCircle size={16} />
              Importació completada sense errors!
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
