"use client";

/**
 * "Genera argumentari": diàleg que demana el tema i crida POST /api/drive/argumentari
 * amb la selecció (nodeIds) o la carpeta actual (carpetaId). Mostra les quatre
 * seccions amb les cites [n] i les fonts, i enllaça el DOCX desat al Drive.
 * `DriveArgumentariButton` és el botó autocontingut per a la barra de selecció
 * i la barra d'eines de carpeta.
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ExternalLink, FileText, Loader2, Megaphone } from "lucide-react";
import { DriveSheet, btn, inputClass } from "./preview/ui";
import { ETIQUETA_SECCIO, MAX_TEMA, SECCIONS, type ArgumentariSeccions } from "@/lib/drive-argumentari-core";

interface Resultat {
  node: { id: string; nom: string; parentId: string | null };
  tema: string;
  seccions: ArgumentariSeccions;
  descartats: number;
  fonts: Array<{ n: number; nom: string; tipus: string; nodeId?: string; url?: string }>;
}

interface DialogProps {
  nodeIds?: string[];
  carpetaId?: string | null;
  onClose: () => void;
}

export function DriveArgumentariDialog({ nodeIds, carpetaId, onClose }: DialogProps) {
  const [tema, setTema] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [r, setR] = useState<Resultat | null>(null);

  async function genera(e?: React.FormEvent) {
    e?.preventDefault();
    if (!tema.trim() || busy) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch("/api/drive/argumentari", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tema: tema.trim(), ...(carpetaId ? { carpetaId } : {}), ...(nodeIds?.length ? { nodeIds } : {}) }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error ?? "No s'ha pogut generar l'argumentari");
      setR(data as Resultat);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de connexió");
    } finally {
      setBusy(false);
    }
  }

  const citades = r ? new Set(SECCIONS.flatMap((s) => r.seccions[s].flatMap((p) => p.cites))) : new Set<number>();

  return (
    <DriveSheet
      onClose={() => { if (!busy) onClose(); }}
      locked={busy}
      title="Genera argumentari"
      subtitle={carpetaId && !nodeIds?.length ? "A partir de la carpeta actual" : `A partir de ${nodeIds?.length ?? 0} element${nodeIds?.length === 1 ? "" : "s"}`}
      icon={<Megaphone size={18} />}
      widthClass="sm:max-w-[640px]"
      footer={
        r ? (
          <div className="flex justify-end gap-8">
            <button type="button" className={btn.secondary} onClick={() => { setR(null); }}>Un altre tema</button>
            <Link href={`/arxius?obrir=${encodeURIComponent(r.node.id)}`} className={btn.primary} onClick={onClose}>
              <FileText size={15} aria-hidden /> Obre el document
            </Link>
          </div>
        ) : (
          <div className="flex justify-end gap-8">
            <button type="button" className={btn.ghost} onClick={onClose} disabled={busy}>Cancel·la</button>
            <button type="button" className={btn.primary} onClick={() => void genera()} disabled={busy || !tema.trim()}>
              {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Megaphone size={15} aria-hidden />}
              {busy ? "Generant…" : "Genera"}
            </button>
          </div>
        )
      }
    >
      {!r ? (
        <form onSubmit={genera} className="space-y-8">
          <label htmlFor="argumentari-tema" className="block text-[13px] font-medium text-text-primary">Tema</label>
          <textarea
            id="argumentari-tema"
            data-autofocus
            rows={3}
            maxLength={MAX_TEMA}
            value={tema}
            onChange={(e) => setTema(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void genera(); }}
            placeholder="p. ex. La retallada del pressupost d'educació"
            className={`${inputClass} w-full resize-y`}
            disabled={busy}
          />
          <p className="text-[12px] text-text-tertiary">
            Es generen missatges clau, dades i xifres, atacs previsibles amb respostes i què no dir, amb cites a les fonts.
            El document (.docx) es desa al costat de les fonts.
          </p>
          {error && <p role="alert" className="text-[12px] text-red-600">{error}</p>}
        </form>
      ) : (
        <div className="space-y-16 text-[13px]">
          <p className="text-[12px] text-text-secondary">
            Desat com a <strong className="text-text-primary">{r.node.nom}</strong>.
            {r.descartats > 0 && <> S&apos;han descartat {r.descartats} punts sense cita.</>}
          </p>
          {SECCIONS.filter((s) => r.seccions[s].length).map((s) => (
            <section key={s}>
              <h3 className="text-[12px] font-semibold uppercase tracking-wide text-text-tertiary mb-6">{ETIQUETA_SECCIO[s]}</h3>
              <ul className="space-y-6 list-disc pl-16">
                {r.seccions[s].map((p, i) => (
                  <li key={i} className="text-text-primary leading-relaxed">
                    {s === "atacsRespostes" ? (
                      <>
                        <span className="font-semibold text-red-700">Atac: </span>{p.text}
                        <br />
                        <span className="font-semibold text-green-700">Resposta: </span>{p.resposta}
                      </>
                    ) : p.text}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <section>
            <h3 className="text-[12px] font-semibold uppercase tracking-wide text-text-tertiary mb-6">Fonts</h3>
            <ol className="space-y-4">
              {r.fonts.filter((f) => citades.has(f.n)).map((f) => {
                const href = f.nodeId ? `/arxius?obrir=${encodeURIComponent(f.nodeId)}` : f.url;
                return (
                  <li key={f.n} className="text-[12px] text-text-secondary flex gap-6">
                    <span className="font-semibold tabular-nums">[{f.n}]</span>
                    {href ? (
                      <Link href={href} className="hover:text-brand inline-flex items-center gap-4 min-w-0" onClick={onClose}>
                        <span className="truncate">{f.nom}</span> <ExternalLink size={11} aria-hidden className="shrink-0" />
                      </Link>
                    ) : <span className="truncate">{f.nom}</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
    </DriveSheet>
  );
}

interface ButtonProps {
  nodeIds?: string[];
  carpetaId?: string | null;
  className: string;
  /** Amaga el text a pantalles petites (barra d'eines) */
  label?: string;
}

/** Botó + diàleg (portal: la barra de selecció té transform i trencaria el position: fixed). */
export function DriveArgumentariButton({ nodeIds, carpetaId, className, label = "Genera argumentari" }: ButtonProps) {
  const [open, setOpen] = useState(false);
  if (!carpetaId && !nodeIds?.length) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className} title={label} aria-label={label}>
        <Megaphone size={16} aria-hidden /> <span className="hidden xl:inline">{label}</span>
      </button>
      {open && createPortal(<DriveArgumentariDialog nodeIds={nodeIds} carpetaId={carpetaId} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
