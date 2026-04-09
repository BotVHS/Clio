"use client";

import { useRef, useState } from "react";
import { Upload, CheckCircle, AlertCircle, X } from "lucide-react";

interface FileUpload {
  name: string;
  size: number;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  error?: string;
}

interface DriveUploadZoneProps {
  parentId: string | null;
  esCompartit: boolean;
  onUploaded: () => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

export function DriveUploadZone({ parentId, esCompartit, onUploaded }: DriveUploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<FileUpload[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  function uploadFiles(files: FileList | File[]) {
    const fileArr = Array.from(files).slice(0, 20);
    if (!fileArr.length) return;

    const initial: FileUpload[] = fileArr.map((f) => ({
      name: f.name,
      size: f.size,
      status: "uploading",
      progress: 0,
    }));
    setUploads(initial);

    const fd = new FormData();
    for (const f of fileArr) fd.append("files", f);
    if (parentId) fd.append("parentId", parentId);
    if (esCompartit) fd.append("esCompartit", "true");

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        setUploads((prev) => prev.map((u) => ({ ...u, progress: pct, status: "uploading" })));
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploads((prev) => prev.map((u) => ({ ...u, status: "done", progress: 100 })));
        onUploaded();
        setTimeout(() => setUploads([]), 3000);
      } else {
        let errorMsg = "Error pujant";
        try { errorMsg = JSON.parse(xhr.responseText).error ?? errorMsg; } catch {}
        setUploads((prev) => prev.map((u) => ({ ...u, status: "error", error: errorMsg })));
      }
    });

    xhr.addEventListener("error", () => {
      setUploads((prev) => prev.map((u) => ({ ...u, status: "error", error: "Error de xarxa" })));
    });

    xhr.open("POST", "/api/drive/upload");
    xhr.send(fd);
  }

  function cancelUpload() {
    xhrRef.current?.abort();
    setUploads([]);
  }

  const totalProgress = uploads.length
    ? Math.round(uploads.reduce((acc, u) => acc + u.progress, 0) / uploads.length)
    : 0;
  const isUploading = uploads.some((u) => u.status === "uploading");
  const hasError = uploads.some((u) => u.status === "error");
  const allDone = uploads.length > 0 && uploads.every((u) => u.status === "done");

  return (
    <div className="pb-12">
      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length && !isUploading) uploadFiles(e.dataTransfer.files);
        }}
        onClick={() => !isUploading && inputRef.current?.click()}
        className={`border-2 border-dashed rounded-card p-20 flex flex-col items-center gap-8 transition-colors ${
          isUploading
            ? "border-brand/40 bg-brand/5 cursor-default"
            : dragging
            ? "border-brand bg-brand/8 cursor-copy"
            : "border-border hover:border-brand/50 hover:bg-brand/3 cursor-pointer"
        }`}
      >
        <Upload size={20} className={isUploading ? "text-brand animate-bounce" : "text-text-tertiary"} />
        <p className="text-[13px] text-text-secondary text-center">
          {isUploading ? "Pujant fitxers..." : "Arrossega fitxers aquí o fes clic per seleccionar"}
        </p>
        <p className="text-[11px] text-text-tertiary">Màxim 20 fitxers per pujada</p>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => { if (e.target.files?.length) uploadFiles(e.target.files); }}
      />

      {/* Upload list */}
      {uploads.length > 0 && (
        <div className="mt-12 space-y-8">
          {/* Global progress bar */}
          {isUploading && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[12px] text-text-secondary">Pujant {uploads.length} fitxer{uploads.length !== 1 ? "s" : ""}...</span>
                <div className="flex items-center gap-8">
                  <span className="text-[12px] font-medium text-brand">{totalProgress}%</span>
                  <button onClick={cancelUpload} className="text-text-tertiary hover:text-red-500 transition-colors">
                    <X size={14} />
                  </button>
                </div>
              </div>
              <div className="w-full h-[6px] bg-surface border border-border rounded-full overflow-hidden">
                <div
                  className="h-full bg-brand rounded-full transition-all duration-300"
                  style={{ width: `${totalProgress}%` }}
                />
              </div>
            </div>
          )}

          {allDone && (
            <div className="flex items-center gap-8 py-6 px-10 bg-green-50 border border-green-100 rounded-card">
              <CheckCircle size={14} className="text-green-500 shrink-0" />
              <span className="text-[12px] text-green-700">{uploads.length} fitxer{uploads.length !== 1 ? "s" : ""} pujat{uploads.length !== 1 ? "s" : ""} correctament</span>
            </div>
          )}

          {hasError && (
            <div className="space-y-4">
              {uploads.filter((u) => u.status === "error").map((u, i) => (
                <div key={i} className="flex items-center gap-8 py-6 px-10 bg-red-50 border border-red-100 rounded-card">
                  <AlertCircle size={14} className="text-red-500 shrink-0" />
                  <span className="text-[12px] text-red-700 truncate">{u.name}: {u.error}</span>
                </div>
              ))}
            </div>
          )}

          {/* Per-file list */}
          <div className="space-y-4 max-h-[200px] overflow-y-auto">
            {uploads.map((u, i) => (
              <div key={i} className="flex items-center gap-8">
                {u.status === "uploading" && (
                  <div className="w-[10px] h-[10px] border-2 border-brand border-t-transparent rounded-full animate-spin shrink-0" />
                )}
                {u.status === "done" && <CheckCircle size={12} className="text-green-500 shrink-0" />}
                {u.status === "error" && <AlertCircle size={12} className="text-red-500 shrink-0" />}
                <span className="flex-1 truncate text-[12px] text-text-secondary">{u.name}</span>
                <span className="text-[10px] text-text-tertiary shrink-0">{formatSize(u.size)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
