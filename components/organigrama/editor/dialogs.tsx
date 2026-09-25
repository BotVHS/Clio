"use client";

import { useMemo, useState } from "react";
import { useReactFlow } from "@xyflow/react";
import { AlertTriangle, FileJson, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { exportDiagram, type ExportFormat } from "@/lib/organigrama/export";
import {
  IMPORT_FIELDS,
  buildFromRows,
  guessMapping,
  readSheet,
  type ImportFieldKey,
  type ImportMapping,
  type ImportResult,
} from "@/lib/organigrama/import";
import { normalizeDocument, type OrgConfig, type OrgDocument, type OrgNode } from "@/lib/organigrama/types";
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT, Modal, Segmented, Toggle } from "./controls";

// ─── Exportar ────────────────────────────────────────────────────────────────

export function ExportDialog({
  onClose,
  getRoot,
  nodes,
  buildDoc,
  nom,
  canvas,
  hasSelection,
}: {
  onClose: () => void;
  getRoot: () => HTMLElement | null;
  nodes: OrgNode[];
  buildDoc: () => OrgDocument;
  nom: string;
  canvas: string;
  hasSelection: boolean;
}) {
  const toast = useToast();
  const rf = useReactFlow();
  const [format, setFormat] = useState<ExportFormat>("pdf");
  const [scale, setScale] = useState("2");
  const [fons, setFons] = useState<"blanc" | "tema" | "transparent">("blanc");
  const [pdfSize, setPdfSize] = useState<"a4" | "a3">("a4");
  const [header, setHeader] = useState(true);
  const [scope, setScope] = useState<"tot" | "seleccio">("tot");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    const root = getRoot();
    if (!root) return;
    setBusy(true);
    try {
      const subset = scope === "seleccio" ? nodes.filter((n) => n.selected) : nodes;
      await exportDiagram(format, root, subset, (ns) => rf.getNodesBounds(ns), buildDoc(), { nom }, {
        scale: Number(scale),
        padding: 40,
        background: fons === "transparent" && format !== "pdf" ? null : fons === "tema" ? canvas : "#FFFFFF",
        pdfSize,
        pdfHeader: header,
      });
      toast.success("Exportació llesta");
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? `No s'ha pogut exportar: ${e.message}` : "No s'ha pogut exportar. Prova amb escala 1x.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Exportar organigrama"
      onClose={onClose}
      width={480}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            Cancel·la
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={run} disabled={busy}>
            {busy && <Loader2 size={14} className="animate-spin" />} {busy ? "Exportant…" : "Exportar"}
          </button>
        </>
      }
    >
      <div className="space-y-14">
        <Field label="Format">
          <Segmented
            value={format}
            onChange={setFormat}
            options={[
              { value: "pdf", label: "PDF" },
              { value: "png", label: "PNG" },
              { value: "svg", label: "SVG" },
              { value: "xlsx", label: "Excel" },
              { value: "json", label: "JSON" },
            ]}
          />
        </Field>
        {format === "xlsx" && (
          <p className="text-[12px] text-text-secondary">
            Llistat de totes les persones i càrrecs (inclosos els membres dels òrgans) amb el seu superior, àmbit, territori, contacte i mandat.
          </p>
        )}
        {format !== "json" && format !== "xlsx" && (
          <>
            {hasSelection && (
              <Field label="Abast">
                <Segmented
                  value={scope}
                  onChange={setScope}
                  options={[
                    { value: "tot", label: "Tot el diagrama" },
                    { value: "seleccio", label: "Àrea de la selecció" },
                  ]}
                />
              </Field>
            )}
            <Field label="Fons">
              <Segmented
                value={fons}
                onChange={setFons}
                options={[
                  { value: "blanc", label: "Blanc" },
                  { value: "tema", label: "Del tema" },
                  ...(format === "pdf" ? [] : [{ value: "transparent" as const, label: "Transparent" }]),
                ]}
              />
            </Field>
            {format !== "svg" && (
              <Field label="Resolució">
                <Segmented
                  value={scale}
                  onChange={setScale}
                  options={[
                    { value: "1", label: "1x" },
                    { value: "2", label: "2x" },
                    { value: "3", label: "3x" },
                  ]}
                />
              </Field>
            )}
            {format === "pdf" && (
              <>
                <Field label="Mida del paper">
                  <Segmented
                    value={pdfSize}
                    onChange={setPdfSize}
                    options={[
                      { value: "a4", label: "A4" },
                      { value: "a3", label: "A3" },
                    ]}
                  />
                </Field>
                <Toggle label="Incloure títol i data" checked={header} onChange={setHeader} />
              </>
            )}
          </>
        )}
        {format === "json" && (
          <p className="text-[12px] text-text-secondary">
            Còpia completa del diagrama (estructura, dades i estil) per fer-ne una còpia de seguretat o importar-la en un altre organigrama.
          </p>
        )}
        <p className="flex gap-6 text-[11px] text-text-tertiary">
          <AlertTriangle size={12} className="shrink-0 mt-2" />
          L&apos;exportació pot contenir dades personals (noms, contactes). Tracta-la com a document intern.
        </p>
      </div>
    </Modal>
  );
}

// ─── Importar ────────────────────────────────────────────────────────────────

export function ImportDialog({
  onClose,
  config,
  onImport,
}: {
  onClose: () => void;
  config: OrgConfig;
  onImport: (doc: Pick<OrgDocument, "nodes" | "edges">, mode: "append" | "replace") => void;
}) {
  const [tab, setTab] = useState<"full" | "json">("full");
  const [mode, setMode] = useState<"append" | "replace">("append");
  const [sheet, setSheet] = useState<{ name: string; headers: string[]; rows: Record<string, string>[] } | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [jsonDoc, setJsonDoc] = useState<OrgDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const preview: ImportResult | null = useMemo(
    () => (sheet && (mapping.nom || mapping.carrec) ? buildFromRows(sheet.rows, mapping, config) : null),
    [sheet, mapping, config],
  );

  const onFile = async (f: File) => {
    setError(null);
    setLoading(true);
    try {
      if (tab === "json") {
        if (f.size > 3 * 1024 * 1024) throw new Error("El fitxer és massa gran (màxim 3 MB)");
        const parsed = JSON.parse(await f.text());
        const doc = normalizeDocument(parsed);
        if (!doc.nodes.length) throw new Error("El fitxer no conté cap element d'organigrama");
        setJsonDoc(doc);
      } else {
        if (f.size > 5 * 1024 * 1024) throw new Error("El fitxer és massa gran (màxim 5 MB)");
        const { headers, rows } = await readSheet(f);
        if (!headers.length) throw new Error("No s'ha trobat cap fila amb capçaleres");
        setSheet({ name: f.name, headers, rows });
        setMapping(guessMapping(headers));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s'ha pogut llegir el fitxer");
    } finally {
      setLoading(false);
    }
  };

  const canImport = tab === "json" ? !!jsonDoc : !!preview?.nodes.length;
  const doImport = () => {
    if (tab === "json" && jsonDoc) onImport(jsonDoc, mode);
    else if (preview) onImport(preview, mode);
    onClose();
  };

  return (
    <Modal
      title="Importar"
      onClose={onClose}
      width={620}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            Cancel·la
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={doImport} disabled={!canImport}>
            {mode === "replace" ? "Substituir el contingut" : "Afegir al diagrama"}
          </button>
        </>
      }
    >
      <div className="space-y-14">
        <Segmented
          value={tab}
          onChange={(t) => {
            setTab(t);
            setError(null);
          }}
          options={[
            { value: "full", label: <><FileSpreadsheet size={13} /> Excel / CSV</> },
            { value: "json", label: <><FileJson size={13} /> JSON de Clio</> },
          ]}
        />
        <label className="flex flex-col items-center justify-center gap-6 h-[96px] rounded-card border-2 border-dashed border-border hover:border-brand/40 cursor-pointer text-center px-12">
          {loading ? <Loader2 size={18} className="animate-spin text-text-tertiary" /> : <Upload size={18} className="text-text-tertiary" />}
          <span className="text-[13px] text-text-primary">
            {tab === "json" ? jsonDoc ? `${jsonDoc.nodes.length} elements llegits` : "Tria un fitxer .json exportat de Clio" : sheet ? sheet.name : "Tria un fitxer .xlsx, .xls o .csv"}
          </span>
          <span className="text-[11px] text-text-tertiary">
            {tab === "full" ? "Una fila per persona. La columna «Superior» (nom o identificador) crea la jerarquia." : "El fitxer es llegeix al navegador."}
          </span>
          <input
            type="file"
            className="hidden"
            accept={tab === "json" ? "application/json,.json" : ".xlsx,.xls,.csv"}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onFile(f);
            }}
          />
        </label>
        {error && <p className="text-[12px] text-red-600">{error}</p>}

        {tab === "full" && sheet && (
          <div>
            <p className="text-section-label uppercase text-text-tertiary mb-8">Correspondència de columnes</p>
            <div className="grid grid-cols-2 gap-8">
              {IMPORT_FIELDS.map((f) => (
                <Field key={f.key} label={f.label} inline>
                  <select
                    className={INPUT}
                    value={mapping[f.key] ?? ""}
                    onChange={(e) => setMapping((m) => ({ ...m, [f.key as ImportFieldKey]: e.target.value || undefined }))}
                  >
                    <option value="">— (cap)</option>
                    {sheet.headers.map((h) => (
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            {preview && (
              <div className="mt-12 rounded-small bg-background p-10 text-[12px] text-text-secondary">
                <p>
                  <strong className="text-text-primary">{preview.nodes.length}</strong> persones ·{" "}
                  <strong className="text-text-primary">{preview.edges.length}</strong> relacions jeràrquiques
                  {sheet.rows.length >= 2000 && " · només s'han llegit les 2.000 primeres files"}
                </p>
                {preview.issues.length > 0 && (
                  <details className="mt-6">
                    <summary className="cursor-pointer text-amber-700">{preview.issues.length} avisos</summary>
                    <ul className="mt-4 max-h-[120px] overflow-y-auto space-y-2">
                      {preview.issues.slice(0, 100).map((i, k) => (
                        <li key={k}>Fila {i.row}: {i.message}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            )}
          </div>
        )}

        {canImport && (
          <Field label="Com s'importa">
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: "append", label: "Afegir al costat" },
                { value: "replace", label: "Substituir-ho tot" },
              ]}
            />
          </Field>
        )}
      </div>
    </Modal>
  );
}
