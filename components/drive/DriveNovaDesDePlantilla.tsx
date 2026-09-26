"use client";

/**
 * Diàleg "Nou des de plantilla" (menú "Nou" del Drive).
 *
 * ## Plantilles de documents
 *
 * 1. Puja un .docx, .txt o .md i marca'l com a plantilla al panell de detalls
 *    ("Usar com a plantilla", secció Tràmit parlamentari). Opcionalment,
 *    afegeix-li un tràmit: el seu tipus serà el tipus per defecte dels documents
 *    creats. Qualsevol usuari que pugui veure la plantilla la podrà usar.
 * 2. Marcadors que es substitueixen en crear el document (no cal cap seed):
 *    - {{titol}}          títol introduït al formulari (també dona nom al fitxer)
 *    - {{diputat}}        nom del diputat triat (ParlamentPerson)
 *    - {{comissio}}       nom de la comissió triada
 *    - {{legislatura}}    legislatura (per defecte PARLAMENT_LEGISLATURA o 15)
 *    - {{data_llarga_ca}} data en català, p. ex. "25 de setembre de 2026"
 *    - {{num}}            número correlatiu per (tipus de tràmit, legislatura),
 *                         atòmic (taula ComptadorDocument); només es consumeix
 *                         si la plantilla conté {{num}}
 *    - {{grup}}           grup parlamentari (per defecte GRUP_PARLAMENTARI)
 *    Als .docx es respecta el format de la plantilla, encara que Word hagi
 *    partit el marcador en diverses "runs" (lib/drive-plantilles-core.ts).
 * 3. El document nou es crea a la carpeta actual amb un tràmit en ESBORRANY.
 */

import { useEffect, useState } from "react";
import { FileText, LayoutTemplate, Loader2, X } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { TRAMIT_TIPUS, TRAMIT_TIPUS_LABEL, type TramitTipus } from "@/lib/drive-tramit-core";
import { btn, inputClass } from "./preview/ui";

interface Plantilla {
  id: string;
  nom: string;
  esCompartit: boolean;
  tipusTramit: TramitTipus | null;
}

interface Dades {
  plantilles: Plantilla[];
  diputats: { codi: string; nom: string }[];
  comissions: { id: string; nom: string }[];
  legislatura: string;
  grup: string;
}

export function DriveNovaDesDePlantilla({
  parentId, esCompartit, onClose, onCreated,
}: {
  parentId: string | null;
  esCompartit: boolean;
  onClose: () => void;
  onCreated: (node: { id: string; nom: string }) => void;
}) {
  const { toast } = useToast();
  const [dades, setDades] = useState<Dades | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [plantillaId, setPlantillaId] = useState("");
  const [tipus, setTipus] = useState<TramitTipus>("ALTRE");
  const [titol, setTitol] = useState("");
  const [diputatCodi, setDiputatCodi] = useState("");
  const [comissioId, setComissioId] = useState("");
  const [legislatura, setLegislatura] = useState("");
  const [grup, setGrup] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/drive/plantilles")
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const d = (await r.json()) as Dades;
        setDades(d);
        setLegislatura(d.legislatura);
        setGrup(d.grup);
        if (d.plantilles[0]) {
          setPlantillaId(d.plantilles[0].id);
          setTipus(d.plantilles[0].tipusTramit ?? "ALTRE");
        }
      })
      .catch(() => setError("No s'han pogut carregar les plantilles"));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function pickPlantilla(id: string) {
    setPlantillaId(id);
    const p = dades?.plantilles.find((x) => x.id === id);
    if (p?.tipusTramit) setTipus(p.tipusTramit);
  }

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    if (!plantillaId) return;
    setBusy(true);
    try {
      const res = await fetch("/api/drive/plantilles/crear", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plantillaId, parentId, esCompartit, tipus,
          valors: {
            titol: titol.trim() || null,
            diputatCodi: diputatCodi || null,
            comissioId: comissioId || null,
            legislatura: legislatura.trim() || null,
            grup: grup.trim() || null,
          },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) { toast(data?.error ?? "No s'ha pogut crear el document", "error"); return; }
      toast(`Document creat: ${data.nom}`, "success");
      onCreated({ id: data.id, nom: data.nom });
    } finally {
      setBusy(false);
    }
  }

  const field = "!min-h-[36px] !text-[13px]";

  return (
    <div className="fixed inset-0 z-[1100] flex items-end sm:items-center justify-center sm:p-16 bg-black/40 backdrop-blur-[2px]" onClick={onClose}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="nova-plantilla-titol"
        onClick={(e) => e.stopPropagation()}
        onSubmit={crear}
        className="w-full sm:max-w-[480px] max-h-[90vh] overflow-y-auto bg-surface rounded-t-card sm:rounded-card shadow-2xl p-16 space-y-12"
      >
        <div className="flex items-center gap-8">
          <LayoutTemplate size={18} className="text-brand" aria-hidden />
          <h2 id="nova-plantilla-titol" className="flex-1 text-[15px] font-semibold text-text-primary">Nou des de plantilla</h2>
          <button type="button" onClick={onClose} aria-label="Tancar" className={btn.icon}><X size={16} /></button>
        </div>

        {error ? (
          <p className="text-[13px] text-red-600">{error}</p>
        ) : !dades ? (
          <p className="text-[13px] text-text-tertiary inline-flex items-center gap-6"><Loader2 size={14} className="animate-spin" /> Carregant…</p>
        ) : dades.plantilles.length === 0 ? (
          <p className="text-[13px] text-text-secondary">
            No hi ha cap plantilla disponible. Marca un .docx, .txt o .md com a plantilla des del panell de detalls
            (&laquo;Usar com a plantilla&raquo;).
          </p>
        ) : (
          <>
            <div>
              <p className="text-[12px] font-medium text-text-secondary mb-4">Plantilla</p>
              <ul className="max-h-[180px] overflow-y-auto space-y-2 rounded-small border border-border p-4" role="listbox" aria-label="Plantilles">
                {dades.plantilles.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={p.id === plantillaId}
                      onClick={() => pickPlantilla(p.id)}
                      className={`w-full text-left flex items-center gap-8 px-8 py-6 rounded-small text-[13px] ${p.id === plantillaId ? "bg-brand-light text-brand font-medium" : "hover:bg-background text-text-primary"}`}
                    >
                      <FileText size={14} className="shrink-0" aria-hidden />
                      <span className="flex-1 truncate">{p.nom}</span>
                      {p.esCompartit && <span className="text-[10px] text-text-tertiary">Comú</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <label className="block">
              <span className="text-[12px] font-medium text-text-secondary">Títol</span>
              <input value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={200} placeholder="Moció sobre…" className={`${inputClass} ${field} mt-4`} autoFocus />
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-text-secondary">Tipus de tràmit</span>
              <select value={tipus} onChange={(e) => setTipus(e.target.value as TramitTipus)} className={`${inputClass} ${field} mt-4`}>
                {TRAMIT_TIPUS.map((k) => <option key={k} value={k}>{TRAMIT_TIPUS_LABEL[k]}</option>)}
              </select>
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-text-secondary">Diputat/ada</span>
              <select value={diputatCodi} onChange={(e) => setDiputatCodi(e.target.value)} className={`${inputClass} ${field} mt-4`}>
                <option value="">—</option>
                {dades.diputats.map((d) => <option key={d.codi} value={d.codi}>{d.nom}</option>)}
              </select>
            </label>

            <label className="block">
              <span className="text-[12px] font-medium text-text-secondary">Comissió</span>
              <select value={comissioId} onChange={(e) => setComissioId(e.target.value)} className={`${inputClass} ${field} mt-4`}>
                <option value="">—</option>
                {dades.comissions.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </label>

            <div className="flex gap-8">
              <label className="block w-[110px]">
                <span className="text-[12px] font-medium text-text-secondary">Legislatura</span>
                <input value={legislatura} onChange={(e) => setLegislatura(e.target.value)} maxLength={6} className={`${inputClass} ${field} mt-4`} />
              </label>
              <label className="block flex-1 min-w-0">
                <span className="text-[12px] font-medium text-text-secondary">Grup</span>
                <input value={grup} onChange={(e) => setGrup(e.target.value)} maxLength={120} className={`${inputClass} ${field} mt-4`} />
              </label>
            </div>
          </>
        )}

        <div className="flex justify-end gap-8 pt-4">
          <button type="button" onClick={onClose} className={btn.ghost}>Cancel·lar</button>
          <button type="submit" disabled={busy || !plantillaId} className={btn.primary}>
            {busy && <Loader2 size={14} className="animate-spin" />} Crear
          </button>
        </div>
      </form>
    </div>
  );
}
