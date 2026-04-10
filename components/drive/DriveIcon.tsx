"use client";

import {
  FileText, FileSpreadsheet, File, Folder, FolderOpen,
  Image, Video, Music, Archive, FileCode,
} from "lucide-react";

interface DriveIconProps {
  tipus: "FITXER" | "CARPETA";
  mimetype?: string | null;
  open?: boolean;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export function DriveIcon({ tipus, mimetype, open = false, size = 18, className = "", style }: DriveIconProps) {
  if (tipus === "CARPETA") {
    const Icon = open ? FolderOpen : Folder;
    return <Icon size={size} className={`text-yellow-500 ${className}`} style={style} />;
  }

  const mime = mimetype?.toLowerCase() ?? "";

  if (mime === "application/pdf") return <FileText size={size} className={`text-red-500 ${className}`} />;
  if (mime.includes("word") || mime.includes("document")) return <FileText size={size} className={`text-blue-500 ${className}`} />;
  if (mime.includes("excel") || mime.includes("spreadsheet")) return <FileSpreadsheet size={size} className={`text-green-600 ${className}`} />;
  if (mime.startsWith("image/")) return <Image size={size} className={`text-purple-500 ${className}`} />;
  if (mime.startsWith("video/")) return <Video size={size} className={`text-pink-500 ${className}`} />;
  if (mime.startsWith("audio/")) return <Music size={size} className={`text-orange-500 ${className}`} />;
  if (mime.includes("zip") || mime.includes("rar") || mime.includes("tar")) return <Archive size={size} className={`text-amber-600 ${className}`} />;
  if (mime.startsWith("text/") || mime.includes("json") || mime.includes("xml")) return <FileCode size={size} className={`text-text-secondary ${className}`} />;

  return <File size={size} className={`text-text-tertiary ${className}`} />;
}
