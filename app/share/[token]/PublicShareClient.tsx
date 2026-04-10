"use client";

import { Download, File, FileText, Image, Film, Music, Table } from "lucide-react";

interface Props {
  nodeId: string;
  nom: string;
  mimetype?: string | null;
  mida?: number | null;
  tipus: string;
}

function formatSize(bytes: number | null | undefined): string {
  if (!bytes) return "";
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

function getIcon(mimetype?: string | null) {
  if (!mimetype) return File;
  const m = mimetype.toLowerCase();
  if (m.startsWith("image/")) return Image;
  if (m.startsWith("video/")) return Film;
  if (m.startsWith("audio/")) return Music;
  if (m.startsWith("text/") || m.includes("json") || m.includes("xml")) return FileText;
  if (m.includes("spreadsheetml") || m.includes("excel") || m.includes("csv")) return Table;
  return File;
}

function canPreviewInline(mimetype?: string | null): boolean {
  if (!mimetype) return false;
  const m = mimetype.toLowerCase();
  return m.startsWith("image/") || m === "application/pdf" || m.startsWith("video/") || m.startsWith("audio/");
}

export function PublicShareClient({ nodeId, nom, mimetype, mida, tipus }: Props) {
  const Icon = getIcon(mimetype);
  const downloadUrl = `/api/share/${nodeId}/download`;
  const previewUrl = `/api/share/${nodeId}/preview`;
  const showPreview = canPreviewInline(mimetype);
  const mime = mimetype?.toLowerCase() ?? "";

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-16">
      {/* Card */}
      <div className="w-full max-w-[560px] bg-white rounded-2xl shadow-xl overflow-hidden">
        {/* Preview */}
        {showPreview && (
          <div className="w-full bg-gray-900 flex items-center justify-center" style={{ minHeight: 280, maxHeight: 420 }}>
            {mime.startsWith("image/") ? (
              <img src={previewUrl} alt={nom} className="max-w-full max-h-[420px] object-contain" />
            ) : mime === "application/pdf" ? (
              <object
                data={previewUrl}
                type="application/pdf"
                className="w-full"
                style={{ height: 420, border: "none" }}
              >
                <div className="flex flex-col items-center justify-center h-full gap-12 text-white/60 p-24">
                  <p className="text-[13px]">El teu navegador no pot mostrar PDFs directament.</p>
                  <a href={previewUrl} target="_blank" rel="noopener noreferrer" className="text-[13px] underline text-white/80 hover:text-white">Obrir PDF en nova pestanya</a>
                </div>
              </object>
            ) : mime.startsWith("video/") ? (
              <video src={previewUrl} controls preload="metadata" className="w-full max-h-[420px]" />
            ) : mime.startsWith("audio/") ? (
              <div className="flex flex-col items-center gap-16 p-32">
                <div className="w-[72px] h-[72px] rounded-full bg-white/10 flex items-center justify-center">
                  <Music size={28} className="text-white/60" />
                </div>
                <audio src={previewUrl} controls preload="metadata" className="w-[280px] max-w-full" />
              </div>
            ) : null}
          </div>
        )}

        {/* Info + actions */}
        <div className="px-28 py-24">
          <div className="flex items-start gap-14">
            <div className="w-[48px] h-[48px] rounded-xl bg-gray-100 flex items-center justify-center shrink-0">
              <Icon size={22} className="text-gray-500" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-[18px] font-semibold text-gray-900 truncate">{nom}</h1>
              <div className="flex items-center gap-8 mt-4">
                {mimetype && (
                  <span className="text-[12px] text-gray-400">{mimetype.split("/")[1] ?? mimetype}</span>
                )}
                {mida && (
                  <span className="text-[12px] text-gray-400">· {formatSize(mida)}</span>
                )}
              </div>
            </div>
          </div>

          <a
            href={downloadUrl}
            className="mt-20 flex items-center justify-center gap-10 w-full py-12 bg-blue-600 text-white text-[14px] font-medium rounded-xl hover:bg-blue-700 transition-colors"
          >
            <Download size={16} />
            Descarregar {nom}
          </a>

          <p className="mt-16 text-center text-[11px] text-gray-400">
            Compartit via <span className="font-medium">Clio</span>
          </p>
        </div>
      </div>
    </div>
  );
}
