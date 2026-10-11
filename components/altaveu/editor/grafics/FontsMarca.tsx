"use client";

/**
 * E11: fonts pujades del kit de marca (TTF, OTF o WOFF2, validades al
 * servidor). Es desen com a actius FONT i el kit en guarda els ids
 * (`MarcaV2.fontsActius`); l'editor les ofereix als textos i el render les
 * passa a libass (fontsdir) i al pintor per CPU.
 */

import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Upload, X } from "lucide-react";
import type { ActiuResum } from "@/lib/altaveu/api";
import type { MarcaV2 } from "@/lib/altaveu/edicio";
import { altaveuFetch } from "../../useAltaveu";

export function FontsMarca({ dades, onChange, espaiSlug, marcaId }: { dades: MarcaV2; onChange: (d: MarcaV2) => void; espaiSlug: string | null; marcaId: string | null }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [pujant, setPujant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fonts = useQuery({ queryKey: ["altaveu", "actius", "FONT"], queryFn: () => altaveuFetch<{ actius: ActiuResum[] }>("/api/altaveu/actius?tipus=FONT").then((r) => r.actius) });
  const ids = dades.fontsActius ?? [];
  const perId = new Map((fonts.data ?? []).map((f) => [f.id, f]));

  async function puja(f: File) {
    setPujant(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.set("fitxer", f);
      fd.set("tipus", "FONT");
      fd.set("nom", f.name.replace(/\.(ttf|otf|woff2)$/i, ""));
      if (espaiSlug) fd.set("espaiSlug", espaiSlug);
      if (marcaId) fd.set("marcaId", marcaId);
      const r = await fetch("/api/altaveu/actius", { method: "POST", body: fd });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(typeof j?.error === "string" ? j.error : "No s'ha pogut pujar la font");
      await qc.invalidateQueries({ queryKey: ["altaveu", "actius", "FONT"] });
      onChange({ ...dades, fontsActius: [...ids, j.actiu.id].slice(0, 20) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No s'ha pogut pujar la font");
    } finally {
      setPujant(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="space-y-6">
      {ids.length > 0 && (
        <ul className="divide-y divide-border border border-border rounded-[4px]">
          {ids.map((id) => {
            const f = perId.get(id);
            const fam = (f?.dades?.familia as string | undefined) ?? "";
            const fmt = (f?.dades?.format as string | undefined) ?? "";
            return (
              <li key={id} className="h-[32px] px-8 flex items-center gap-8">
                <span className="flex-1 min-w-0 truncate text-[13px] text-text-primary">{f?.nom ?? id}</span>
                <span className="font-mono text-[11px] text-text-tertiary uppercase" title={fmt === "woff2" ? "Els subtítols fan servir la font de reserva amb WOFF2" : undefined}>
                  {[fam, fmt].filter(Boolean).join(" · ")}
                </span>
                <button type="button" aria-label={`Treu ${f?.nom ?? "la font"} del kit`} onClick={() => onChange({ ...dades, fontsActius: ids.filter((x) => x !== id) })} className="text-text-tertiary hover:text-text-primary">
                  <X size={14} aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <input ref={input} type="file" accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2" className="sr-only" onChange={(ev) => ev.target.files?.[0] && puja(ev.target.files[0])} />
      <button type="button" onClick={() => input.current?.click()} disabled={pujant || ids.length >= 20} className="inline-flex items-center gap-6 h-[28px] px-10 text-[13px] text-text-primary border border-border rounded-[4px] hover:bg-background disabled:opacity-50">
        <Upload size={14} aria-hidden /> {pujant ? "Pujant…" : "Puja una font"}
      </button>
      {error && (
        <p role="alert" className="text-[12px] text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
