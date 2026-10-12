"use client";

/**
 * Diàleg per als editors ofimàtics (per sobre de l'editor a pantalla completa, z-300).
 * Embolcalla DriveSheet perquè tingui el mateix aspecte que la resta del Drive.
 */

import { useEffect, type ReactNode } from "react";
import { DriveSheet, btn } from "@/components/drive/preview/ui";

export function OfficeDialog({
  title, subtitle, icon, onClose, children, footer, width = "sm:max-w-[520px]", onSubmit, submitLabel = "D'acord", submitDisabled,
}: {
  title: string;
  subtitle?: ReactNode;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  /** Peu personalitzat; si no s'indica i hi ha onSubmit, es mostren Cancel·lar / D'acord */
  footer?: ReactNode;
  width?: string;
  onSubmit?: () => void;
  submitLabel?: string;
  submitDisabled?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <DriveSheet
      title={title}
      subtitle={subtitle}
      icon={icon}
      onClose={onClose}
      zClass="z-[450]"
      widthClass={width}
      footer={footer ?? (onSubmit ? (
        <div className="flex justify-end gap-8">
          <button type="button" className={btn.secondary} onClick={onClose}>Cancel·lar</button>
          <button type="button" className={btn.primary} onClick={onSubmit} disabled={submitDisabled}>{submitLabel}</button>
        </div>
      ) : undefined)}
    >
      <form
        className="p-16 sm:p-20 space-y-14"
        onSubmit={(e) => { e.preventDefault(); if (!submitDisabled) onSubmit?.(); }}
      >
        {children}
        {/* Intro dins un camp envia el formulari */}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </DriveSheet>
  );
}

/** Camp etiquetat dins un OfficeDialog. */
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="block text-[12px] font-medium text-text-secondary mb-5">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-text-tertiary mt-4">{hint}</span>}
    </label>
  );
}

export const fieldInput =
  "w-full h-[34px] px-10 bg-surface border border-border rounded-small text-[13px] text-text-primary outline-none hover:border-text-tertiary focus:border-brand focus:ring-2 focus:ring-brand/15";
