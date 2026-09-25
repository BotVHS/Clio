"use client";

import { useEffect, useRef, useState } from "react";
import { Upload, X, FileText, Image, Film, Music, Archive, File, FolderUp, RotateCw } from "lucide-react";
import { UploadQueue, type UploadItem } from "@/lib/drive-upload-client";

interface UploadFileState {
  id: string;
  file: File;
  progress: number;
  status: "pending" | "uploading" | "done" | "error" | "cancelled";
  error?: string;
}

function toUploadState(i: UploadItem): UploadFileState {
  return { id: i.id, file: i.file, progress: i.progress, status: i.status, error: i.error };
}

/** Màxim de fitxers per als quals es comprova si són duplicats abans de pujar */
const MAX_HASH_CHECK_FILES = 50;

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

async function computeHash(file: File): Promise<string | null> {
  // Per sobre de 50 MB no es calcula (arrayBuffer carrega el fitxer sencer en memòria)
  if (file.size > 52_428_800 || file.size === 0) return null;
  try {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

export function DriveUploadZone({ parentId, esCompartit, onUploaded }: DriveUploadZoneProps) {
  const [dragging, setDragging] = useState(false);
  const [uploadStates, setUploadStates] = useState<UploadFileState[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [duplicateWarnings, setDuplicateWarnings] = useState<{ filename: string; existingNom: string }[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<UploadQueue | null>(null);
  const clearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onUploadedRef = useRef(onUploaded);
  onUploadedRef.current = onUploaded;

  // Cua de pujades per trossos: 3 fitxers en paral·lel, reintents i cancel·lació
  function getQueue(): UploadQueue {
    if (!queueRef.current) {
      queueRef.current = new UploadQueue({
        concurrency: 3,
        onChange: (items) => setUploadStates(items.map(toUploadState)),
        onIdle: ({ done, failed }) => {
          if (done > 0) onUploadedRef.current();
          // Si tot ha anat bé, amagar la llista al cap de 3 s
          if (failed === 0) {
            if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
            clearTimerRef.current = setTimeout(() => {
              if (!queueRef.current?.isBusy) queueRef.current?.clearFinished();
            }, 3000);
          }
        },
      });
    }
    return queueRef.current;
  }

  useEffect(() => {
    return () => {
      queueRef.current?.dispose();
      if (clearTimerRef.current) clearTimeout(clearTimerRef.current);
    };
  }, []);

  const isUploading = uploadStates.some((u) => u.status === "uploading" || u.status === "pending");
  const allDone = uploadStates.length > 0 && !isUploading;

  const totalBytes = uploadStates.reduce((acc, u) => acc + u.file.size, 0);

  function proceedUpload(files: File[]) {
    if (!files.length) return;
    if (clearTimerRef.current) { clearTimeout(clearTimerRef.current); clearTimerRef.current = null; }
    setPendingFiles([]);
    setDuplicateWarnings([]);
    getQueue().add(files, { parentId, esCompartit });
  }

  async function uploadFiles(files: FileList | File[]) {
    const fileArr = Array.from(files);
    if (!fileArr.length) return;

    setCheckingDuplicates(true);
    const warnings: { filename: string; existingNom: string }[] = [];

    // Comprovació de duplicats només per a fitxers petits (el hash es calcula en memòria)
    for (const file of fileArr.slice(0, MAX_HASH_CHECK_FILES)) {
      try {
        const hash = await computeHash(file);
        if (hash) {
          const res = await fetch("/api/drive/check-hash", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ hash, size: file.size }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data.duplicates?.length > 0) {
              warnings.push({
                filename: file.name,
                existingNom: data.duplicates[0].nom,
              });
            }
          }
        }
      } catch {
        // Continue even if hash check fails
      }
    }

    setCheckingDuplicates(false);

    if (warnings.length > 0) {
      setPendingFiles(fileArr);
      setDuplicateWarnings(warnings);
    } else {
      proceedUpload(fileArr);
    }
  }

  function cancelUpload() {
    queueRef.current?.cancelAll();
  }

  return (
    <div className="pb-12">
      {/* File inputs — hidden, triggered via <label> for mobile compatibility */}
      <input
        ref={inputRef}
        id="drive-upload-files"
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />
      <input
        ref={folderInputRef}
        id="drive-upload-folder"
        type="file"
        multiple
        // @ts-expect-error webkitdirectory is not in standard React types
        webkitdirectory=""
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />
      {/* Camera/gallery input for mobile */}
      <input
        ref={cameraInputRef}
        id="drive-upload-camera"
        type="file"
        multiple
        accept="image/*,video/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) uploadFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Drop zone — desktop drag & drop, mobile tap via label */}
      <label
        htmlFor={!isUploading && !checkingDuplicates ? "drive-upload-files" : undefined}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length && !isUploading && !checkingDuplicates) uploadFiles(e.dataTransfer.files);
        }}
        className={`block border-2 border-dashed rounded-card p-20 flex flex-col items-center gap-8 transition-colors ${
          isUploading || checkingDuplicates
            ? "border-brand/40 bg-brand/5 cursor-default"
            : dragging
            ? "border-brand bg-brand/8 cursor-copy"
            : "border-border hover:border-brand/50 hover:bg-brand/3 cursor-pointer"
        }`}
      >
        <Upload size={20} className={isUploading || checkingDuplicates ? "text-brand animate-bounce" : "text-text-tertiary"} />
        <p className="text-[13px] text-text-secondary text-center">
          {checkingDuplicates
            ? "Comprovant duplicats..."
            : isUploading
            ? "Pujant fitxers..."
            : "Arrossega fitxers aquí o toca per seleccionar"}
        </p>
        <p className="text-[11px] text-text-tertiary">Fins a 3 GB per fitxer</p>
      </label>

      {/* Duplicate warning */}
      {duplicateWarnings.length > 0 && (
        <div className="mt-8 p-8 bg-amber-50 border border-amber-200 rounded-small">
          <p className="text-[11px] text-amber-700 font-medium">Possible duplicat detectat:</p>
          {duplicateWarnings.map((w, i) => (
            <p key={i} className="text-[11px] text-amber-600">· {w.filename} → similar a &quot;{w.existingNom}&quot;</p>
          ))}
          <div className="flex gap-8 mt-8">
            <button
              onClick={() => { setDuplicateWarnings([]); proceedUpload(pendingFiles); }}
              className="text-[11px] text-amber-700 hover:underline"
            >
              Pujar igualment
            </button>
            <button
              onClick={() => { setDuplicateWarnings([]); setPendingFiles([]); }}
              className="text-[11px] text-text-tertiary hover:underline"
            >
              Cancel·lar
            </button>
          </div>
        </div>
      )}

      {/* Action buttons */}
      {!isUploading && !checkingDuplicates && uploadStates.length === 0 && duplicateWarnings.length === 0 && (
        <div className="mt-8 flex flex-wrap gap-8">
          <label
            htmlFor="drive-upload-files"
            className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-border text-text-secondary hover:text-text-primary hover:border-brand/40 transition-all cursor-pointer"
          >
            <Upload size={13} /> Pujar fitxers
          </label>
          <label
            htmlFor="drive-upload-folder"
            className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-border text-text-secondary hover:text-text-primary hover:border-brand/40 transition-all cursor-pointer"
          >
            <FolderUp size={13} /> Pujar carpeta
          </label>
          {/* Camera/gallery button — only useful on mobile, harmless on desktop */}
          <label
            htmlFor="drive-upload-camera"
            className="flex items-center gap-6 text-[12px] px-12 py-6 rounded-lg border border-border text-text-secondary hover:text-text-primary hover:border-brand/40 transition-all cursor-pointer md:hidden"
          >
            <Image size={13} /> Càmera / Galeria
          </label>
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
                onClick={() => queueRef.current?.clearFinished()}
                className="text-text-tertiary hover:text-text-secondary transition-colors"
                title="Tancar"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Per-file list with individual progress bars */}
          <div className="space-y-6 max-h-[300px] overflow-y-auto">
            {uploadStates.map((f) => (
              <div key={f.id} className="flex items-center gap-10">
                <div className="shrink-0">{getFileIcon(f.file)}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[12px] text-gray-700 truncate">{f.file.name}</span>
                    <span className="text-[11px] text-gray-400 shrink-0 ml-4">
                      {f.status === "done"
                        ? "✓"
                        : f.status === "error"
                        ? "✗"
                        : f.status === "cancelled"
                        ? "Cancel·lat"
                        : f.status === "pending"
                        ? "En cua"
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
                          : f.status === "cancelled"
                          ? "bg-gray-300"
                          : "bg-blue-500"
                      }`}
                      style={{ width: `${f.progress}%` }}
                    />
                  </div>
                  {f.status === "error" && f.error && (
                    <p className="text-[10px] text-red-500 mt-2 truncate" title={f.error}>{f.error}</p>
                  )}
                </div>
                {(f.status === "uploading" || f.status === "pending") && (
                  <button
                    onClick={() => queueRef.current?.cancel(f.id)}
                    className="shrink-0 text-text-tertiary hover:text-red-500 transition-colors"
                    title="Cancel·lar aquest fitxer"
                  >
                    <X size={12} />
                  </button>
                )}
                {(f.status === "error" || f.status === "cancelled") && (
                  <button
                    onClick={() => queueRef.current?.retry(f.id)}
                    className="shrink-0 text-text-tertiary hover:text-brand transition-colors"
                    title="Tornar-ho a provar"
                  >
                    <RotateCw size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
