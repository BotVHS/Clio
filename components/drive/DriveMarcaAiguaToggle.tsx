"use client";

/**
 * Interruptor "Marca d'aigua" del panell de detalls del Drive. Quan és actiu
 * (al node o heretat d'una carpeta), cada descàrrega o previsualització de PDF i
 * imatges és una còpia amb marca d'aigua i un identificador de traça únic.
 * Només el propietari o un administrador el poden canviar.
 * API: /api/drive/nodes/[id]/marca-aigua
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Droplets, FileSearch, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { useMyPermissions } from "@/lib/hooks";

interface Estat {
  actiu: boolean;
  propi: boolean;
  heretatDe: { id: string; nom: string } | null;
  publicShares: boolean;
  potGestionar: boolean;
}

export function DriveMarcaAiguaToggle({ nodeId, onChange }: { nodeId: string; onChange?: (actiu: boolean) => void }) {
  const { toast } = useToast();
  const { data: perms } = useMyPermissions();
  const [estat, setEstat] = useState<Estat | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/marca-aigua`);
      setEstat(res.ok ? await res.json() : null);
    } catch {
      setEstat(null);
    }
  }, [nodeId]);

  useEffect(() => { setEstat(null); load(); }, [load]);

  const toggle = async () => {
    if (!estat || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drive/nodes/${nodeId}/marca-aigua`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actiu: !estat.propi }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "No s'ha pogut canviar la marca d'aigua");
      setEstat(data);
      onChange?.(data.propi);
      toast(data.propi ? "Marca d'aigua activada" : "Marca d'aigua desactivada", "success");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setBusy(false);
    }
  };

  if (!estat) return null;
  const isAdmin = perms?.role === "ADMIN";
  // Sense marca i sense permís per activar-la: res a mostrar
  if (!estat.actiu && !estat.potGestionar) return null;

  return (
    <div className="pt-4 border-t border-border">
      <div className="flex items-center justify-between gap-8 py-4">
        <span className="flex items-center gap-6 text-[12px] text-text-primary">
          <Droplets size={14} className={estat.actiu ? "text-brand" : "text-text-tertiary"} />
          Marca d&apos;aigua
        </span>
        {estat.potGestionar ? (
          <button
            type="button"
            role="switch"
            aria-checked={estat.propi}
            aria-label="Marca d'aigua"
            onClick={toggle}
            disabled={busy}
            className={`relative inline-flex h-[20px] w-[36px] shrink-0 items-center rounded-pill transition-colors disabled:opacity-50 ${
              estat.propi ? "bg-brand" : "bg-border"
            }`}
          >
            {busy ? (
              <Loader2 size={12} className="mx-auto animate-spin text-white" />
            ) : (
              <span className={`inline-block h-[16px] w-[16px] rounded-full bg-white shadow transition-transform ${estat.propi ? "translate-x-[18px]" : "translate-x-[2px]"}`} />
            )}
          </button>
        ) : (
          <span className="text-[11px] text-brand font-medium">Activa</span>
        )}
      </div>
      <p className="text-[11px] text-text-tertiary leading-snug">
        {estat.heretatDe
          ? `Heretada de «${estat.heretatDe.nom}». `
          : ""}
        {estat.actiu
          ? "Els PDF i les imatges es lliuren amb el nom de qui els obre i un identificador de traça."
          : "Actívala perquè cada còpia (PDF i imatges) porti el nom del destinatari i un identificador de traça."}
      </p>
      {isAdmin && (
        <Link href="/arxius/traca" className="inline-flex items-center gap-4 mt-4 text-[11px] text-brand hover:underline">
          <FileSearch size={12} /> Traça de filtracions
        </Link>
      )}
    </div>
  );
}
