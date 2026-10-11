"use client";

/**
 * Marca (/altaveu/marca): kits de marca (colors, fonts, plantilla de subtítols;
 * el logo i l'intro/outro es trien a l'editor, perquè són mitjans) i plantilles
 * de projecte. Globals amb `altaveu.marca`; d'un espai amb el municipal
 * `altaveu.marca`; pròpies amb `altaveu = EDIT`.
 */

import { useState } from "react";
import { Plus } from "lucide-react";
import { FONTS, PLANTILLES_SUBTITOLS, PLANTILLA_SUBTITOLS_LIST, type FontId, type PlantillaSubtitolsId } from "@/lib/altaveu/base";
import { marcaV2Defecte, type MarcaV2 } from "@/lib/altaveu/edicio";
import type { MarcaResum, PlantillaResum } from "@/lib/altaveu/api";
import { ActionButton, Modal, controlCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useAmbitAltaveu, usePotAltaveu } from "../AltaveuApp";
import { useMarcaMutacions, useMarques, usePlantillaMutacions, usePlantilles } from "../useAltaveu";
import { ConfirmaDialog, MenuFila, formatFa } from "../exportacions/comuns";
import { FontsMarca } from "../editor/grafics/FontsMarca";

export function PantallaMarca() {
  return (
    <div className="max-w-[960px] space-y-24">
      <SeccioMarques />
      <SeccioPlantilles />
    </div>
  );
}

function Capcalera({ titol, accio }: { titol: string; accio?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-12 mb-8">
      <h2 className="text-[14px] font-semibold text-text-primary">{titol}</h2>
      <div className="ml-auto">{accio}</div>
    </div>
  );
}

// ─── Marques ──────────────────────────────────────────────────────────────────

function SeccioMarques() {
  const { data, isLoading, isError } = useMarques();
  const pot = usePotAltaveu();
  const [editant, setEditant] = useState<MarcaResum | "nova" | null>(null);
  const [eliminant, setEliminant] = useState<MarcaResum | null>(null);
  const { eliminar } = useMarcaMutacions();
  const { error: toastError } = useToast();
  const marques = data?.marques ?? [];

  return (
    <section aria-labelledby="titol-marques">
      <Capcalera
        titol="Marques"
        accio={
          pot.crear && (
            <ActionButton size="bar" variant="secondary" onClick={() => setEditant("nova")}>
              <Plus size={14} aria-hidden /> Nova marca
            </ActionButton>
          )
        }
      />
      <div className="bg-surface border border-border rounded-card">
        {isLoading ? (
          <p className="h-[48px] px-12 flex items-center text-[13px] text-text-tertiary">Carregant…</p>
        ) : isError ? (
          <p role="alert" className="h-[48px] px-12 flex items-center text-[13px] text-red-700">
            No s&apos;han pogut carregar les marques.
          </p>
        ) : !marques.length ? (
          <p className="h-[48px] px-12 flex items-center text-[13px] text-text-secondary">Encara no hi ha cap marca.</p>
        ) : (
          <ul className="divide-y divide-border">
            {marques.map((m) => (
              <li key={m.id} className="grid grid-cols-[56px_minmax(0,1fr)_56px_32px] items-center gap-12 h-[48px] px-12">
                <span className="flex gap-2" aria-hidden>
                  {[m.dades.colors.primari, m.dades.colors.secundari, m.dades.colors.text].map((c, i) => (
                    <span key={i} className="w-[14px] h-[14px] rounded-[2px] border border-black/10" style={{ background: c }} />
                  ))}
                </span>
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-text-primary truncate">{m.nom}</p>
                  <p className="text-[12px] text-text-tertiary truncate">{[m.ambit?.nom ?? (m.global ? "Organització" : "Pròpia"), FONTS[m.dades.fontTitols]?.label].filter(Boolean).join(" · ")}</p>
                </div>
                <span className="tabular-nums text-[12px] text-text-tertiary text-right whitespace-nowrap">{formatFa(m.updatedAt)}</span>
                <MenuFila
                  items={
                    m.editable
                      ? [
                          { label: "Edita", onClick: () => setEditant(m) },
                          { label: "Elimina", onClick: () => setEliminant(m), perill: true },
                        ]
                      : []
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      {editant && <EditorMarca marca={editant === "nova" ? null : editant} onClose={() => setEditant(null)} />}
      <ConfirmaDialog
        open={!!eliminant}
        title="Vols eliminar aquesta marca?"
        text="Els projectes que la fan servir quedaran sense marca."
        loading={eliminar.isPending}
        onConfirm={async () => {
          try {
            await eliminar.mutateAsync(eliminant!.id);
            setEliminant(null);
          } catch (err) {
            toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar");
          }
        }}
        onClose={() => setEliminant(null)}
      />
    </section>
  );
}

const etiqueta = "text-[12px] text-text-secondary";
const COLORS: Array<{ k: keyof MarcaV2["colors"]; label: string }> = [
  { k: "primari", label: "Primari" },
  { k: "secundari", label: "Secundari" },
  { k: "text", label: "Text" },
  { k: "fons", label: "Fons" },
];

function EditorMarca({ marca, onClose }: { marca: MarcaResum | null; onClose: () => void }) {
  const ambit = useAmbitAltaveu();
  const pot = usePotAltaveu();
  const { crear, desar } = useMarcaMutacions();
  const { error: toastError } = useToast();
  const [nom, setNom] = useState(marca?.nom ?? "");
  const [dades, setDades] = useState<MarcaV2>(() => marca?.dades ?? marcaV2Defecte());
  const [global, setGlobal] = useState(false);
  const pendent = crear.isPending || desar.isPending;

  async function desa() {
    try {
      if (marca) await desar.mutateAsync({ id: marca.id, nom: nom.trim(), dades });
      else await crear.mutateAsync({ nom: nom.trim(), dades, ...(ambit.espai ? {} : { espaiSlug: null, global }) });
      onClose();
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut desar");
    }
  }

  return (
    <Modal open onClose={onClose} title={marca ? "Edita la marca" : "Nova marca"} width={480}>
      <div className="grid grid-cols-[96px_1fr] items-center gap-x-12 gap-y-12">
        <label htmlFor="marca-nom" className={etiqueta}>
          Nom
        </label>
        <input id="marca-nom" className={controlCls} value={nom} maxLength={80} onChange={(ev) => setNom(ev.target.value)} />

        {COLORS.map(({ k, label }) => (
          <div key={k} className="contents">
            <label htmlFor={`marca-${k}`} className={etiqueta}>
              {label}
            </label>
            <span className="flex items-center gap-8">
              <input
                id={`marca-${k}`}
                type="color"
                value={dades.colors[k]}
                onChange={(ev) => setDades({ ...dades, colors: { ...dades.colors, [k]: ev.target.value.toUpperCase() } })}
                className="w-[32px] h-[28px] p-0 border border-border rounded-[4px] bg-surface"
              />
              <span className="font-mono text-[12px] text-text-secondary">{dades.colors[k]}</span>
            </span>
          </div>
        ))}

        <label htmlFor="marca-ft" className={etiqueta}>
          Font de títols
        </label>
        <select id="marca-ft" className={controlCls} value={dades.fontTitols} onChange={(ev) => setDades({ ...dades, fontTitols: ev.target.value as FontId })}>
          {Object.values(FONTS).map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>

        <label htmlFor="marca-fx" className={etiqueta}>
          Font de text
        </label>
        <select id="marca-fx" className={controlCls} value={dades.fontText} onChange={(ev) => setDades({ ...dades, fontText: ev.target.value as FontId })}>
          {Object.values(FONTS).map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </select>

        {/* v3 (P5, E11): fonts pujades del kit */}
        <span className={`${etiqueta} self-start pt-6`}>Fonts pròpies</span>
        <FontsMarca dades={dades} onChange={setDades} espaiSlug={marca?.ambit?.slug ?? ambit.espai?.slug ?? null} marcaId={marca?.id ?? null} />

        <label htmlFor="marca-sub" className={etiqueta}>
          Subtítols
        </label>
        <select id="marca-sub" className={controlCls} value={dades.plantillaSubtitols} onChange={(ev) => setDades({ ...dades, plantillaSubtitols: ev.target.value as PlantillaSubtitolsId })}>
          {PLANTILLA_SUBTITOLS_LIST.map((id) => (
            <option key={id} value={id}>
              {PLANTILLES_SUBTITOLS[id].label}
            </option>
          ))}
        </select>

        {!marca && !ambit.espai && pot.marca && (
          <>
            <span className={etiqueta}>Organització</span>
            <label className="inline-flex items-center gap-6 text-[13px] text-text-primary">
              <input type="checkbox" checked={global} onChange={(ev) => setGlobal(ev.target.checked)} className="accent-brand" />
              Visible per a tothom
            </label>
          </>
        )}
      </div>
      <div className="flex justify-end gap-8 mt-16">
        <ActionButton variant="secondary" size="bar" onClick={onClose}>
          Cancel·la
        </ActionButton>
        <ActionButton size="bar" loading={pendent} disabled={!nom.trim()} onClick={desa}>
          Desa
        </ActionButton>
      </div>
    </Modal>
  );
}

// ─── Plantilles ───────────────────────────────────────────────────────────────

function SeccioPlantilles() {
  const { data, isLoading, isError } = usePlantilles();
  const { eliminar } = usePlantillaMutacions();
  const { error: toastError } = useToast();
  const [eliminant, setEliminant] = useState<PlantillaResum | null>(null);
  const plantilles = data?.plantilles ?? [];

  return (
    <section aria-label="Plantilles">
      <Capcalera titol="Plantilles" />
      <div className="bg-surface border border-border rounded-card">
        {isLoading ? (
          <p className="h-[48px] px-12 flex items-center text-[13px] text-text-tertiary">Carregant…</p>
        ) : isError ? (
          <p role="alert" className="h-[48px] px-12 flex items-center text-[13px] text-red-700">
            No s&apos;han pogut carregar les plantilles.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {plantilles.map((p) => (
              <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_64px_56px_32px] items-center gap-12 min-h-[48px] py-6 px-12">
                <div className="min-w-0">
                  <p className="text-[13px] font-medium text-text-primary truncate" title={p.descripcio ?? undefined}>
                    {p.nom}
                  </p>
                  <p className="text-[12px] text-text-tertiary truncate">
                    {[p.sistema ? "Clio" : p.ambit?.nom ?? (p.global ? "Organització" : "Pròpia"), p.ranures.map((r) => r.nom).join(", ")].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className="font-mono text-[12px] text-text-secondary">{p.formatPrincipal}</span>
                <span className="tabular-nums text-[12px] text-text-tertiary text-right whitespace-nowrap">{p.updatedAt ? formatFa(p.updatedAt) : ""}</span>
                <MenuFila items={p.editable ? [{ label: "Elimina", onClick: () => setEliminant(p), perill: true }] : []} />
              </li>
            ))}
          </ul>
        )}
      </div>
      <ConfirmaDialog
        open={!!eliminant}
        title="Vols eliminar aquesta plantilla?"
        loading={eliminar.isPending}
        onConfirm={async () => {
          try {
            await eliminar.mutateAsync(eliminant!.id);
            setEliminant(null);
          } catch (err) {
            toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar");
          }
        }}
        onClose={() => setEliminant(null)}
      />
    </section>
  );
}
