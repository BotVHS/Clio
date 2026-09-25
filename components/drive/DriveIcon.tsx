import {
  FileText, FileSpreadsheet, File, Folder, FolderOpen,
  Image, Video, Music, Archive, FileCode, Presentation, FileType,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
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

/** Aparença d'un tipus de fitxer: icona, color de la icona i fons tintat per a les rajoles */
export interface DriveTypeVisual {
  Icon: LucideIcon;
  /** Classe de color del traç (text-*) */
  text: string;
  /** Classe de fons suau per a rajoles (bg-*) */
  bg: string;
  /** Nom curt del tipus ("PDF", "Imatge"…) */
  label: string;
}

const FOLDER_VISUAL: DriveTypeVisual = { Icon: Folder, text: "text-amber-500", bg: "bg-amber-50", label: "Carpeta" };

/** Resol l'aparença (icona + colors) d'un element del Drive */
export function getDriveTypeVisual(tipus: "FITXER" | "CARPETA", mimetype?: string | null, nom?: string | null): DriveTypeVisual {
  if (tipus === "CARPETA") return FOLDER_VISUAL;

  const mime = resolveMimeType(mimetype, nom);
  const cat = getPreviewCategory(mime, nom);

  // Ordre important: els mimetypes OOXML contenen "officedocument" (XLSX i PPTX també),
  // així que cal distingir-los ABANS de comprovar "document"/"word".
  if (cat === "pdf") return { Icon: FileText, text: "text-red-500", bg: "bg-red-50", label: "PDF" };
  if (cat === "xlsx" || cat === "csv") return { Icon: FileSpreadsheet, text: "text-green-600", bg: "bg-green-50", label: "Full de càlcul" };
  if (cat === "pptx" || mime.includes("presentation") || mime.includes("powerpoint")) return { Icon: Presentation, text: "text-orange-600", bg: "bg-orange-50", label: "Presentació" };
  if (cat === "docx" || cat === "legacy-doc" || mime === "application/rtf") return { Icon: FileText, text: "text-blue-500", bg: "bg-blue-50", label: "Document" };
  if (cat === "image") return { Icon: Image, text: "text-purple-500", bg: "bg-purple-50", label: "Imatge" };
  if (cat === "video") return { Icon: Video, text: "text-pink-500", bg: "bg-pink-50", label: "Vídeo" };
  if (cat === "audio") return { Icon: Music, text: "text-orange-500", bg: "bg-orange-50", label: "Àudio" };
  if (cat === "zip" || /zip|rar|tar|7z|gzip|compressed/.test(mime)) return { Icon: Archive, text: "text-amber-600", bg: "bg-amber-50", label: "Arxiu comprimit" };
  if (cat === "code") return { Icon: FileCode, text: "text-slate-600", bg: "bg-slate-100", label: "Codi" };
  if (cat === "markdown" || cat === "text") return { Icon: FileType, text: "text-slate-500", bg: "bg-slate-100", label: "Text" };

  return { Icon: File, text: "text-text-tertiary", bg: "bg-background", label: "Fitxer" };
}

export function DriveIcon({ tipus, mimetype, nom, open = false, size = 18, className = "", style }: DriveIconProps) {
  if (tipus === "CARPETA") {
    const Icon = open ? FolderOpen : Folder;
    return <Icon size={size} className={`text-yellow-500 ${className}`} style={style} aria-hidden />;
  }
  const { Icon, text } = getDriveTypeVisual(tipus, mimetype, nom);
  return <Icon size={size} style={style} aria-hidden className={`${text} ${className}`} />;
}

interface DriveTypeTileProps {
  tipus: "FITXER" | "CARPETA";
  mimetype?: string | null;
  nom?: string | null;
  /** Color personalitzat de carpeta */
  color?: string | null;
  /** Costat de la rajola en px */
  size?: number;
  className?: string;
}

/** Rajola quadrada amb fons tintat i la icona del tipus (llistes, pujades, menús) */
export function DriveTypeTile({ tipus, mimetype, nom, color, size = 32, className = "" }: DriveTypeTileProps) {
  const v = getDriveTypeVisual(tipus, mimetype, nom);
  const folderColor = tipus === "CARPETA" && color ? color : undefined;
  const iconSize = Math.round(size * 0.55);
  return (
    <span
      aria-hidden
      className={`inline-flex items-center justify-center shrink-0 rounded-small ${folderColor ? "" : v.bg} ${className}`}
      style={{ width: size, height: size, ...(folderColor ? { backgroundColor: `${folderColor}1f` } : {}) }}
    >
      <v.Icon
        size={iconSize}
        className={folderColor ? "" : v.text}
        style={folderColor ? { color: folderColor } : undefined}
        fill={tipus === "CARPETA" ? "currentColor" : "none"}
        fillOpacity={tipus === "CARPETA" ? 0.18 : undefined}
      />
    </span>
  );
}
