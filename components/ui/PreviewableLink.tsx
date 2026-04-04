"use client";

import Link from "next/link";
import { useInterventionPreview } from "@/contexts/InterventionPreviewContext";

interface Props {
  id: string;
  href: string;
  children: React.ReactNode;
  className?: string;
}

/** On desktop (≥1024px): intercepts click and opens the preview panel.
 *  On mobile: behaves as a normal Link. */
export function PreviewableLink({ id, href, children, className }: Props) {
  const { setPreviewId, previewId } = useInterventionPreview();
  const isSelected = previewId === id;

  return (
    <Link
      href={href}
      className={`block transition-all duration-150 ${isSelected ? "ring-2 ring-brand ring-offset-2 rounded-card" : ""} ${className ?? ""}`}
      onClick={(e) => {
        if (typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
          e.preventDefault();
          setPreviewId(isSelected ? null : id);
        }
      }}
    >
      {children}
    </Link>
  );
}
