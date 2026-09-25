"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { ShareItem } from "./types";
import { formatDate } from "./types";

function DialogShell({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[300] flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-16"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full sm:max-w-[420px] bg-surface rounded-t-card sm:rounded-card shadow-card-md border border-border p-20"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-12">
          <h2 className="text-[15px] font-semibold text-text-primary">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tancar"
            className="p-4 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Valor per a <input type="date"> (YYYY-MM-DD, hora local) */
function toDateInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const PRESETS = [
  { label: "+7 dies", days: 7 },
  { label: "+30 dies", days: 30 },
  { label: "+90 dies", days: 90 },
];

export function ExpiryDialog({
  share,
  onClose,
  onSave,
}: {
  share: ShareItem;
  onClose: () => void;
  onSave: (expiresAt: string | null) => Promise<boolean>;
}) {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const initial = share.expiresAt && !share.expired ? new Date(share.expiresAt) : null;
  const [never, setNever] = useState(!share.expiresAt);
  const [date, setDate] = useState(toDateInput(initial ?? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    let value: string | null = null;
    if (!never) {
      // Final del dia escollit (hora local)
      const d = new Date(`${date}T23:59:59`);
      if (isNaN(d.getTime())) { setError("Data invàlida"); return; }
      if (d.getTime() <= Date.now()) { setError("La data ha de ser futura"); return; }
      value = d.toISOString();
    }
    setSaving(true);
    const ok = await onSave(value);
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <DialogShell title="Canviar caducitat" onClose={onClose}>
      <p className="text-[12px] text-text-secondary mb-12">
        <span className="font-medium text-text-primary">{share.node.nom}</span>
        {" · "}caducitat actual: {share.expiresAt ? formatDate(share.expiresAt) : "mai"}
        {share.expired && <span className="text-red-600"> (caducat)</span>}
      </p>

      <label className="flex items-center gap-8 text-[13px] text-text-primary mb-12 cursor-pointer">
        <input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} />
        Sense caducitat
      </label>

      {!never && (
        <div className="space-y-10">
          <div className="flex flex-wrap gap-6">
            {PRESETS.map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => setDate(toDateInput(new Date(Date.now() + p.days * 24 * 60 * 60 * 1000)))}
                className="px-10 py-4 text-[12px] rounded-pill border border-border text-text-secondary hover:border-brand hover:text-brand"
              >
                {p.label}
              </button>
            ))}
          </div>
          <input
            type="date"
            value={date}
            min={toDateInput(tomorrow)}
            onChange={(e) => setDate(e.target.value)}
            className="w-full px-12 py-8 text-[13px] border border-border rounded-small bg-surface text-text-primary focus:outline-none focus:border-brand"
          />
        </div>
      )}

      {error && <p className="text-[12px] text-red-600 mt-10">{error}</p>}

      <div className="flex justify-end gap-8 mt-20">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={saving}>Cancel·lar</Button>
        <Button size="sm" onClick={submit} loading={saving}>Desar</Button>
      </div>
    </DialogShell>
  );
}

export function RevokeDialog({
  share,
  onClose,
  onConfirm,
}: {
  share: ShareItem;
  onClose: () => void;
  onConfirm: () => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const what =
    share.tipus === "PUBLIC"
      ? "L'enllaç públic deixarà de funcionar immediatament."
      : `${share.target?.nom ?? "El destinatari"} perdrà l'accés a aquest element.`;

  return (
    <DialogShell title="Revocar compartició" onClose={onClose}>
      <p className="text-[13px] text-text-secondary">
        Segur que vols revocar la compartició de{" "}
        <span className="font-medium text-text-primary">{share.node.nom}</span>? {what}
      </p>
      <div className="flex justify-end gap-8 mt-20">
        <Button variant="secondary" size="sm" onClick={onClose} disabled={busy}>Cancel·lar</Button>
        <Button
          variant="danger"
          size="sm"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            const ok = await onConfirm();
            setBusy(false);
            if (ok) onClose();
          }}
        >
          Revocar
        </Button>
      </div>
    </DialogShell>
  );
}
