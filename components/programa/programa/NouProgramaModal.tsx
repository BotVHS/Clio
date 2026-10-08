"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Square, Layers } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { useCrearPrograma, type CrearProgramaBody } from "@/lib/hooks-programa";
import { EIXOS_PER_DEFECTE } from "@/lib/programa/constants";
import type { ProgramaResum } from "@/lib/programa/types";
import { EixDot, Modal, Segmented } from "../ui";
import { INPUT, LABEL, dataEleccionsMunicipals, missatgeError, properesEleccions, useRutesPrograma } from "./shared";

type ModeEixos = "PER_DEFECTE" | "BUIT" | "ANTERIOR";

/**
 * Nou programa electoral de l'espai municipal actual. El municipi és el de
 * l'espai; `anteriors` són els programes existents de l'espai, que es poden
 * fer servir com a punt de partida (eixos i punts).
 */
export function NouProgramaModal({ open, onClose, anteriors }: { open: boolean; onClose: () => void; anteriors: ProgramaResum[] }) {
  const router = useRouter();
  const toast = useToast();
  const { nom: nomEspai } = useMunicipi();
  const rutes = useRutesPrograma();
  const crear = useCrearPrograma();
  const anyDefecte = useMemo(() => properesEleccions(), []);

  const [any, setAny] = useState(anyDefecte);
  const [dataEl, setDataEl] = useState(dataEleccionsMunicipals(anyDefecte));
  const [dataTocada, setDataTocada] = useState(false);
  const [titol, setTitol] = useState("");
  const [titolTocat, setTitolTocat] = useState(false);
  const [lema, setLema] = useState("");
  const [capLlista, setCapLlista] = useState("");
  const [modeEixos, setModeEixos] = useState<ModeEixos>("PER_DEFECTE");
  const [basatEnId, setBasatEnId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const obertAbans = useRef(false);

  // Reinicia el formulari cada cop que s'obre
  useEffect(() => {
    if (open && !obertAbans.current) {
      setAny(anyDefecte); setDataEl(dataEleccionsMunicipals(anyDefecte)); setDataTocada(false);
      setTitol(""); setTitolTocat(false); setLema(""); setCapLlista(""); setModeEixos("PER_DEFECTE"); setBasatEnId(""); setError(null);
    }
    obertAbans.current = open;
  }, [open, anyDefecte]);

  const titolAuto = `Programa electoral ${nomEspai} ${any}`;
  const titolFinal = titolTocat ? titol : titolAuto;

  useEffect(() => {
    if (!dataTocada && any >= 2000 && any <= 2100) setDataEl(dataEleccionsMunicipals(any));
  }, [any, dataTocada]);

  const valid = titolFinal.trim().length >= 3 && any >= 2000 && any <= 2100 && (modeEixos !== "ANTERIOR" || !!basatEnId);

  const submit = async () => {
    if (!valid) return;
    setError(null);
    const body: CrearProgramaBody = {
      eleccioAny: any,
      titol: titolFinal.trim(),
      lema: lema.trim() || null,
      capLlistaNom: capLlista.trim() || null,
      dataEleccions: dataEl || null,
      eixos: modeEixos === "BUIT" ? "BUIT" : "PER_DEFECTE",
      basatEnId: modeEixos === "ANTERIOR" ? basatEnId : null,
    };
    try {
      const p = await crear.mutateAsync(body);
      toast.success("Programa creat. Ja pots començar a treballar-hi");
      onClose();
      router.push(rutes.programa(p.id));
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut crear el programa"));
    }
  };

  const anteriorSel = anteriors.find((p) => p.id === basatEnId);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nou programa electoral"
      subtitle={`${nomEspai} · hi treballaran els membres de l'espai amb el permís «Programa electoral»`}
      width={620}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
          <Button size="sm" onClick={submit} loading={crear.isPending} disabled={!valid}>
            Crear el programa
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-16">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <div>
            <label htmlFor="np-any" className={LABEL}>Eleccions (any) *</label>
            <input id="np-any" type="number" inputMode="numeric" min={2000} max={2100} className={INPUT} value={any} onChange={(e) => setAny(Number(e.target.value) || 0)} />
          </div>
          <div>
            <label htmlFor="np-data" className={LABEL}>Data de les eleccions</label>
            <input id="np-data" type="date" className={INPUT} value={dataEl} onChange={(e) => { setDataEl(e.target.value); setDataTocada(true); }} />
            {!dataTocada && <p className="text-[11px] text-text-tertiary mt-3">Quart diumenge de maig (calculada automàticament)</p>}
          </div>
        </div>

        <div>
          <label htmlFor="np-titol" className={LABEL}>Títol *</label>
          <input
            id="np-titol"
            className={INPUT}
            value={titolFinal}
            maxLength={200}
            placeholder={`Programa electoral ${nomEspai} …`}
            onChange={(e) => { setTitol(e.target.value); setTitolTocat(true); }}
          />
          {titolTocat && titol !== titolAuto && (
            <button type="button" className="text-[11px] text-brand hover:underline mt-3" onClick={() => { setTitolTocat(false); setTitol(""); }}>
              Restablir el títol automàtic
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <div>
            <label htmlFor="np-lema" className={LABEL}>Lema de campanya</label>
            <input id="np-lema" className={INPUT} value={lema} maxLength={300} onChange={(e) => setLema(e.target.value)} placeholder="Opcional" />
          </div>
          <div>
            <label htmlFor="np-cap" className={LABEL}>Cap de llista</label>
            <input id="np-cap" className={INPUT} value={capLlista} maxLength={200} onChange={(e) => setCapLlista(e.target.value)} placeholder="Nom i cognoms" />
          </div>
        </div>

        <div className="space-y-10">
          <p className={LABEL}>Estructura inicial</p>
          <Segmented<ModeEixos>
            value={modeEixos}
            onChange={setModeEixos}
            options={[
              { key: "PER_DEFECTE", label: "Eixos per defecte", icon: Layers },
              { key: "BUIT", label: "Començar en blanc", icon: Square },
              ...(anteriors.length ? [{ key: "ANTERIOR" as const, label: "Basat en un programa anterior", icon: Copy }] : []),
            ]}
          />
          {modeEixos === "PER_DEFECTE" && (
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              {EIXOS_PER_DEFECTE.map((e) => (
                <li key={e.nom} className="flex items-start gap-8 text-[12px] text-text-secondary">
                  <span className="mt-[4px]"><EixDot color={e.color} /></span>
                  <span><span className="font-medium text-text-primary">{e.nom}</span></span>
                </li>
              ))}
            </ul>
          )}
          {modeEixos === "BUIT" && <p className="text-[12px] text-text-secondary">Crearàs els eixos més endavant des de Configuració.</p>}
          {modeEixos === "ANTERIOR" && (
            <div className="space-y-6">
              <label htmlFor="np-anterior" className="sr-only">Programa anterior</label>
              <select id="np-anterior" className={INPUT} value={basatEnId} onChange={(e) => setBasatEnId(e.target.value)}>
                <option value="">Tria un programa…</option>
                {anteriors.map((p) => <option key={p.id} value={p.id}>{p.titol} · {p.eleccioAny}</option>)}
              </select>
              {anteriorSel && (
                <p className="text-[12px] text-text-secondary">
                  Es copiaran els eixos i els {anteriorSel.totalPunts} punts del programa, en estat d&apos;esborrany.
                </p>
              )}
            </div>
          )}
        </div>

        {error && <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-small px-10 py-8" role="alert">{error}</p>}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
