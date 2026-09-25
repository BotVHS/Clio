import {
  FileText, FileSpreadsheet, File, Folder, FolderOpen,
  Image, Video, Music, Archive, FileCode, Presentation, FileType,
} from "lucide-react";
import { resolveMimeType, getPreviewCategory } from "@/lib/drive-file-types";

interface DriveIconProps {
  tipus: "FITXER" | "CARPETA";
  mimetype?: string | null;
  /** Nom del fitxer: permet deduir el tipus per extensió quan el mimetype és genèric */
  nom?: string | null;
  open?: boolean;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function DriveIcon({ tipus, mimetype, nom, open = false, size = 18, className = "", style }: DriveIconProps) {
  if (tipus === "CARPETA") {
    const Icon = open ? FolderOpen : Folder;
    return <Icon size={size} className={`text-yellow-500 ${className}`} style={style} aria-hidden />;
  }

  const mime = resolveMimeType(mimetype, nom);
  const cat = getPreviewCategory(mime, nom);
  const props = { size, style, "aria-hidden": true as const };

  // Ordre important: els mimetypes OOXML contenen "officedocument" (XLSX i PPTX també),
  // així que cal distingir-los ABANS de comprovar "document"/"word".
  if (cat === "pdf") return <FileText {...props} className={`text-red-500 ${className}`} />;
  if (cat === "xlsx" || cat === "csv") return <FileSpreadsheet {...props} className={`text-green-600 ${className}`} />;
  if (cat === "pptx" || mime.includes("presentation") || mime.includes("powerpoint")) return <Presentation {...props} className={`text-orange-600 ${className}`} />;
  if (cat === "docx" || cat === "legacy-doc" || mime === "application/rtf") return <FileText {...props} className={`text-blue-500 ${className}`} />;
  if (cat === "image") return <Image {...props} className={`text-purple-500 ${className}`} />;
  if (cat === "video") return <Video {...props} className={`text-pink-500 ${className}`} />;
  if (cat === "audio") return <Music {...props} className={`text-orange-500 ${className}`} />;
  if (cat === "zip" || /zip|rar|tar|7z|gzip|compressed/.test(mime)) return <Archive {...props} className={`text-amber-600 ${className}`} />;
  if (cat === "code") return <FileCode {...props} className={`text-text-secondary ${className}`} />;
  if (cat === "markdown" || cat === "text") return <FileType {...props} className={`text-text-secondary ${className}`} />;

  return <File {...props} className={`text-text-tertiary ${className}`} />;
}
