"use client";

/**
 * «Nou projecte»: buit · des de plantilla · enllaç de YouTube (amb
 * `altaveu.youtube`). Pujar fitxers porta a Mitjans (paquet D). Al muntatge
 * acotat, el projecte es crea sempre a l'espai.
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FORMAT_LIST, FORMATS, type FormatClip, type VisibilitatAltaveu } from "@/lib/altaveu/base";
import type { CrearRecursResponse } from "@/lib/altaveu/api";
import { ActionButton, Modal, controlCls } from "@/components/municipi/tauler/ui";
import { useAmbitAltaveu, usePotAltaveu, useRutaAltaveu } from "../AltaveuApp";
import { altaveuFetch, usePlantilles, useProjecteMutacions } from "../useAltaveu";

type Mode = "buit" | "plantilla" | "youtube";

const fila = "grid grid-cols-[88px_1fr] items-center gap-x-12 gap-y-12";
const etiqueta = "text-[12px] text-text-secondary";

export function NouProjecte({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const ruta = useRutaAltaveu();
  const ambit = useAmbitAltaveu();
  const pot = usePotAltaveu();
  const { crear } = useProjecteMutacions();
  const [mode, setMode] = useState<Mode>("buit");
  const [titol, setTitol] = useState("");
  const [format, setFormat] = useState<FormatClip>("9:16");
  const [plantillaId, setPlantillaId] = useState("");
  const [url, setUrl] = useState("");
  const [visibilitat, setVisibilitat] = useState<VisibilitatAltaveu>(ambit.espai ? "ESPAI" : "PRIVAT");
  const [error, setError] = useState<string | null>(null);
  const [enviant, setEnviant] = useState(false);
  const plantilles = usePlantilles();

  const modes: Array<{ id: Mode; label: string }> = [
    { id: "buit", label: "Buit" },
    { id: "plantilla", label: "Plantilla" },
    ...(pot.youtube ? [{ id: "youtube" as const, label: "YouTube" }] : []),
  ];

  async function envia() {
    setError(null);
    setEnviant(true);
    try {
      let recursos: string[] | undefined;
      if (mode === "youtube") {
        if (!/^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\//.test(url.trim())) throw new Error("Enganxa un enllaç de YouTube");
        const r = await altaveuFetch<CrearRecursResponse>("/api/altaveu/recursos", {
          method: "POST",
          body: JSON.stringify({ origen: { tipus: "YOUTUBE", url: url.trim() }, ...(ambit.espai ? { espaiSlug: ambit.espai.slug } : {}) }),
        });
        recursos = [r.recurs.id];
      }
      const { projecte } = await crear.mutateAsync({
        titol: titol.trim() || undefined,
        formatPrincipal: format,
        visibilitat,
        ...(mode === "plantilla" && plantillaId ? { plantillaId } : {}),
        ...(recursos ? { des: { recursos } } : {}),
      });
      onClose();
      router.push(ruta(`/p/${encodeURIComponent(projecte.id)}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut crear el projecte");
    } finally {
      setEnviant(false);
    }
  }

  const llista = plantilles.data?.plantilles ?? [];
  return (
    <Modal open={open} onClose={onClose} title="Nou projecte" width={520}>
      <div className="space-y-16">
        <div role="tablist" aria-label="Tipus de projecte" className="inline-flex border border-border rounded-small overflow-hidden">
          {modes.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`h-[28px] px-12 text-[12px] border-r border-border last:border-r-0 ${mode === m.id ? "bg-background font-semibold text-text-primary" : "text-text-secondary hover:text-text-primary"}`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className={fila}>
          <label htmlFor="nou-titol" className={etiqueta}>
            Títol
          </label>
          <input id="nou-titol" className={controlCls} placeholder="Opcional" value={titol} maxLength={200} onChange={(ev) => setTitol(ev.target.value)} />

          <span className={etiqueta}>Format</span>
          <div className="inline-flex border border-border rounded-small overflow-hidden w-fit">
            {FORMAT_LIST.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                title={`${FORMATS[f].label} · ${FORMATS[f].us}`}
                onClick={() => setFormat(f)}
                className={`h-[28px] px-10 font-mono text-[12px] border-r border-border last:border-r-0 ${format === f ? "bg-background font-semibold text-text-primary" : "text-text-secondary hover:text-text-primary"}`}
              >
                {f}
              </button>
            ))}
          </div>

          {mode === "plantilla" && (
            <>
              <label htmlFor="nou-plantilla" className={etiqueta}>
                Plantilla
              </label>
              <select id="nou-plantilla" className={controlCls} value={plantillaId} onChange={(ev) => setPlantillaId(ev.target.value)}>
                <option value="">Tria una plantilla</option>
                {llista.map((p) => (
                  <option key={p.id} value={p.id} title={p.descripcio ?? undefined}>
                    {p.nom}
                    {p.ambit ? ` · ${p.ambit.nom}` : ""}
                  </option>
                ))}
              </select>
            </>
          )}

          {mode === "youtube" && (
            <>
              <label htmlFor="nou-url" className={etiqueta}>
                Enllaç
              </label>
              <input id="nou-url" className={controlCls} placeholder="https://www.youtube.com/watch?v=…" value={url} onChange={(ev) => setUrl(ev.target.value)} inputMode="url" />
            </>
          )}

          <label htmlFor="nou-vis" className={etiqueta}>
            Visibilitat
          </label>
          <select id="nou-vis" className={controlCls} value={visibilitat} onChange={(ev) => setVisibilitat(ev.target.value as VisibilitatAltaveu)}>
            {ambit.espai ? (
              <>
                <option value="ESPAI">{ambit.espai.nom}</option>
                <option value="PRIVAT">Privat</option>
              </>
            ) : (
              <>
                <option value="PRIVAT">Privat</option>
                <option value="ORGANITZACIO">Organització</option>
              </>
            )}
          </select>
        </div>

        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-8 pt-4">
          <Link href={ruta("/mitjans")} onClick={onClose} className="text-[12px] font-medium text-brand hover:underline">
            Puja fitxers
          </Link>
          <div className="flex gap-8">
            <ActionButton variant="secondary" size="bar" onClick={onClose}>
              Cancel·la
            </ActionButton>
            <ActionButton size="bar" loading={enviant} disabled={(mode === "plantilla" && !plantillaId) || (mode === "youtube" && !url.trim())} onClick={envia}>
              Crea
            </ActionButton>
          </div>
        </div>
      </div>
    </Modal>
  );
}
