"use client";

/**
 * Nou organigrama VINCULAT a l'Atles: un òrgan, l'organització d'un àmbit o l'estructura
 * del partit (un àmbit i els seus descendents fins a un nivell). L'Atles és la font de
 * veritat; l'organigrama en mostra una vista que es pot sincronitzar.
 */

import { useEffect, useState } from "react";
import { Loader2, MapPinned } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { SelectorAmbit } from "@/components/atles/fitxa/base/SelectorAmbit";
import { ATLES_API, type AtlesOrgansLlista } from "@/lib/atles-contracte";
import { ETIQUETA_NIVELL, type AbastOrganigramaAtles, type OrganigramaAtlesCrea } from "@/lib/atles-organigrama";
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT, Modal, Segmented } from "./editor/controls";

const NIVELLS = ["NACIONAL", "VEGUERIA", "COMARCA", "DISTRICTE", "LOCAL", "BARRI"] as const;

export function AtlesNouDialeg({
  onClose,
  onCreated,
  inicial,
}: {
  onClose: () => void;
  onCreated: (id: string) => void;
  /** Valors inicials (p. ex. des de la fitxa d'un àmbit de l'Atles) */
  inicial?: { abast?: AbastOrganigramaAtles; ambit?: { id: string; nom: string }; organId?: string };
}) {
  const toast = useToast();
  const [abast, setAbast] = useState<AbastOrganigramaAtles>(inicial?.abast ?? "ARBRE");
  const [ambit, setAmbit] = useState<{ id: string; nom: string } | null>(inicial?.ambit ?? { id: "CAT", nom: "Catalunya" });
  const [nivell, setNivell] = useState<(typeof NIVELLS)[number]>("COMARCA");
  const [organs, setOrgans] = useState<AtlesOrgansLlista["organs"] | null>(null);
  const [organId, setOrganId] = useState<string | null>(inicial?.organId ?? null);
  const [nom, setNom] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (abast !== "ORGAN" || !ambit) return;
    let viu = true;
    setOrgans(null);
    fetch(`${ATLES_API.organs}?ambit=${encodeURIComponent(ambit.id)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { organs: [] }))
      .then((b: AtlesOrgansLlista) => {
        if (!viu) return;
        const llista = b.organs.filter((o) => o.ambit.id === ambit.id);
        setOrgans(llista);
        setOrganId((cur) => (cur && llista.some((o) => o.id === cur) ? cur : llista[0]?.id ?? null));
      })
      .catch(() => viu && setOrgans([]));
    return () => {
      viu = false;
    };
  }, [abast, ambit]);

  const valid = abast === "ORGAN" ? !!organId : !!ambit;

  const crea = async () => {
    if (!valid) return;
    setBusy(true);
    const cos: OrganigramaAtlesCrea =
      abast === "ORGAN" ? { abast, organId: organId! } : { abast, ambitId: ambit!.id, ...(abast === "ARBRE" ? { nivell } : {}) };
    if (nom.trim()) cos.nom = nom.trim();
    try {
      const res = await fetch("/api/organigrama/atles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cos) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "No s'ha pogut crear l'organigrama");
      if (body.existent) toast.success("Aquest òrgan ja tenia un organigrama vinculat");
      onCreated(body.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Error");
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Nou organigrama des de l'Atles"
      onClose={onClose}
      width={620}
      footer={
        <>
          <button type="button" className={BTN_SECONDARY} onClick={onClose}>
            Cancel·la
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={crea} disabled={!valid || busy}>
            {busy && <Loader2 size={14} className="animate-spin" />} Crea i obre
          </button>
        </>
      }
    >
      <div className="space-y-16">
        <p className="text-[13px] text-text-secondary leading-relaxed">
          Els òrgans, càrrecs i persones es mantenen a l&apos;Atles: l&apos;organigrama en mostra una vista que podràs sincronitzar quan hi hagi canvis. Hi pots afegir
          nodes propis (secretaries, notes…), que es conserven en sincronitzar. Només hi entra el que és dins del teu abast territorial.
        </p>
        <Field label="Què vols representar?">
          <Segmented
            value={abast}
            onChange={setAbast}
            options={[
              { value: "ARBRE", label: "Estructura", title: "L'àmbit i els seus descendents (p. ex. tot el partit)" },
              { value: "AMBIT", label: "Òrgans d'un àmbit", title: "Comitè executiu, junta… d'un àmbit" },
              { value: "ORGAN", label: "Un òrgan", title: "Un òrgan amb un node per càrrec" },
            ]}
          />
        </Field>
        <SelectorAmbit
          valor={ambit}
          onTria={(a) => setAmbit(a ? { id: a.id, nom: a.nom } : null)}
          etiqueta={abast === "ARBRE" ? "Des de (àmbit arrel)" : "Àmbit"}
          placeholder="Catalunya, una vegueria, una comarca o un municipi…"
        />
        {abast === "ARBRE" && (
          <Field label="Fins al nivell">
            <select className={INPUT} value={nivell} onChange={(e) => setNivell(e.target.value as (typeof NIVELLS)[number])}>
              {NIVELLS.map((n) => (
                <option key={n} value={n}>
                  {ETIQUETA_NIVELL[n][0].toUpperCase() + ETIQUETA_NIVELL[n].slice(1)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {abast === "ORGAN" && ambit && (
          <Field label="Òrgan">
            {organs === null ? (
              <p className="flex items-center gap-6 text-[13px] text-text-secondary">
                <Loader2 size={13} className="animate-spin" /> Carregant els òrgans…
              </p>
            ) : organs.length === 0 ? (
              <p className="flex items-center gap-6 text-[13px] text-text-secondary">
                <MapPinned size={13} /> Aquest àmbit no té cap òrgan a l&apos;Atles (o és fora del teu abast).
              </p>
            ) : (
              <select className={INPUT} value={organId ?? ""} onChange={(e) => setOrganId(e.target.value)}>
                {organs.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.nom} ({o.membres} membres)
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        <Field label="Nom (opcional)">
          <input className={INPUT} value={nom} onChange={(e) => setNom(e.target.value)} maxLength={160} placeholder="Per defecte, el de l'àmbit o l'òrgan" />
        </Field>
      </div>
    </Modal>
  );
}
