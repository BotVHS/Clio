"use client";

/**
 * Botó "Desa a Drive" d'una notícia de premsa: crea un PDF del retall a
 * "Premsa/AAAA-MM" de l'espai personal (POST /api/premsa/noticies/[id]/guardar-drive)
 * i ofereix obrir-lo. Si ja s'havia desat, obre l'existent.
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { HardDriveDownload, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";

export function PremsaDesaDriveButton({ noticiaId }: { noticiaId: string }) {
  const router = useRouter();
  const { success, error } = useToast();
  const [busy, setBusy] = useState(false);

  async function desa() {
    setBusy(true);
    try {
      const res = await fetch(`/api/premsa/noticies/${encodeURIComponent(noticiaId)}/guardar-drive`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "No s'ha pogut desar al Drive");
      const obre = { label: "Obrir", onClick: () => router.push(`/arxius?obrir=${encodeURIComponent(data.id)}`) };
      success(data.jaDesada ? "Aquesta notícia ja és al Drive" : "Retall desat a Premsa al Drive", { action: obre });
    } catch (e) {
      error(e instanceof Error ? e.message : "Error de connexió");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={desa}
      disabled={busy}
      title="Desa el retall (PDF) al Drive"
      className="inline-flex items-center gap-4 text-[12px] font-medium text-text-tertiary hover:text-brand disabled:opacity-50 transition-colors"
    >
      {busy ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <HardDriveDownload size={13} aria-hidden />}
      Desa a Drive
    </button>
  );
}
