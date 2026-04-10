"use client";

import { useRef, useState } from "react";
import { Upload, X, FileText, Image, Film, Music, Archive, File, FolderUp } from "lucide-react";

interface UploadFileState {
  file: File;
  progress: number;
  status: "pending" | "uploading" | "done" | "error";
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

function getFileIcon(file: File) {
  const mime = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  if (mime.startsWith("image/")) return <Image size={14} className="text-blue-400 shrink-0" />;
  if (mime.startsWith("video/")) return <Film size={14} className="text-purple-400 shrink-0" />;
  if (mime.startsWith("audio/")) return <Music size={14} className="text-pink-400 shrink-0" />;
  if (mime.includes("pdf") || name.endsWith(".pdf")) return <FileText size={14} className="text-red-400 shrink-0" />;
  if (name.endsWith(".zip") || name.endsWith(".rar") || name.endsWith(".tar") || name.endsWith(".gz")) {
    return <Archive size={14} className="text-amber-400 shrink-0" />;
  }
  return <File size={14} className="text-gray-400 shrink-0" />;
}

export function DriveUploadZone({ parentId, esCompartit, onUploaded }: DriveUploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [uploadStates, setUploadStates] = useState<UploadFileState[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  const isUploading = uploadStates.some((u) => u.status === "uploading");
  const allDone = uploadStates.length > 0 && uploadStates.every((u) => u.status === "done");

  const totalBytes = uploadStates.reduce((acc, u) => acc + u.file.size, 0);

  function uploadFiles(files: FileList | File[]) {
    const fileArr = Array.from(files).slice(0, 20);
    if (!fileArr.length) return;

    const initial: UploadFileState[] = fileArr.map((f) => ({
      file: f,
      progress: 0,
      status: "uploading",
    }));
    setUploadStates(initial);

    const fd = new FormData();
    for (const f of fileArr) fd.append("files", f);
    if (parentId) fd.append("parentId", parentId);
    if (esCompartit) fd.append("esCompartit", "true");

    const xhr = new XMLHttpRequest();
    xhrRef.current = xhr;

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        setUploadStates((prev) =>
          prev.map((u) => ({ ...u, progress: pct, status: "uploading" as const }))
        );
      }
    });

    xhr.addEventListener("load", () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        setUploadStates((prev) =>
          prev.map((u) => ({ ...u, status: "done" as const, progress: 100 }))
        );
        onUploaded();
        setTimeout(() => setUploadStates([]), 3000);
      } else {
        let errorMsg = "Error pujant";
        try { errorMsg = JSON.parse(xhr.responseText).error ?? errorMsg; } catch {}
        setUploadStates((prev) =>
          prev.map((u) => ({ ...u, status: "error" as const, error: errorMsg }))
        );
      }
    });

    xhr.addEventListener("error", () => {
      setUploadStates((prev) =>
        prev.map((u) => ({ ...u, status: "error" as const, error: "Error de xarxa" }))
      );
    });

    xhr.open("POST", "/api/drive/upload");
    xhr.send(fd);
  }

  function cancelUpload() {
    xhrRef.current?.abort();
    setUploadStates([]);
  }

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

      {/* File input (regular files) */}
      <input
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Folder input */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        // @ts-expect-error webkitdirectory is not in standard React types
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            // Flatten all files from the folder, ignore subfolder structure
            uploadFiles(e.target.files);
          }
          e.target.value = "";
        }}
      />

      {/* Action buttons */}
      {!isUploading && uploadStates.length === 0 && (
        <div className="mt-8 flex gap-8">
          <button
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-border text-text-secondary hover:text-text-primary hover:border-brand/40 transition-all"
          >
            <Upload size={13} /> Pujar fitxers
          </button>
          <button
            onClick={() => folderInputRef.current?.click()}
            className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-border text-text-secondary hover:text-text-primary hover:border-brand/40 transition-all"
          >
            <FolderUp size={13} /> Pujar carpeta
          </button>
        </div>
      )}

      {/* Upload list */}
      {uploadStates.length > 0 && (
        <div className="mt-12 space-y-8">
          {/* Header: count + total size + cancel */}
          <div className="flex items-center justify-between">
            <span className="text-[12px] text-text-secondary">
              {uploadStates.length} fitxer{uploadStates.length !== 1 ? "s" : ""} · {formatSize(totalBytes)}
            </span>
            {isUploading && (
              <button
                onClick={cancelUpload}
                className="text-text-tertiary hover:text-red-500 transition-colors"
                title="Cancel·lar"
              >
                <X size={14} />
              </button>
            )}
            {allDone && (
              <button
                onClick={() => setUploadStates([])}
                className="text-text-tertiary hover:text-text-secondary transition-colors"
                title="Tancar"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Per-file list with individual progress bars */}
          <div className="space-y-6 max-h-[300px] overflow-y-auto">
            {uploadStates.map((f, i) => (
              <div key={i} className="flex items-center gap-10">
                <div className="shrink-0">{getFileIcon(f.file)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[12px] text-gray-700 truncate">{f.file.name}</span>
                    <span className="text-[11px] text-gray-400 shrink-0 ml-4">
                      {f.status === "done"
                        ? "✓"
                        : f.status === "error"
                        ? "✗"
                        : `${f.progress}%`}
                    </span>
                  </div>
                  <div className="h-[3px] bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        f.status === "error"
                          ? "bg-red-400"
                          : f.status === "done"
                          ? "bg-green-400"
                          : "bg-blue-500"
                      }`}
                      style={{ width: `${f.progress}%` }}
                    />
                  </div>
                  {f.status === "error" && f.error && (
                    <p className="text-[10px] text-red-500 mt-2 truncate">{f.error}</p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
