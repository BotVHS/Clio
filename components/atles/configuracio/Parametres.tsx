"use client";

/** Paràmetres generals de l'Atles (llindars, regla de paritat, suplents, radar…), amb editor tipat. */

import { useEffect, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesCatalegResposta, type AtlesConfiguracio, type AtlesParametre } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError } from "@/components/atles/fitxa/base/api";
import { invalidaConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { CLASSE_CAMP, Interruptor, Panell } from "@/components/atles/fitxa/base/ui";
import { relatiu } from "@/components/atles/fitxa/base/format";

const NOMS: Record<string, string> = {
  "privacitat.llindarComptadors": "Llindar d'emmascarament dels comptadors",
  "estat.comptarJovesComAfiliats": "Els militants joves compten com a afiliats",
  "kpi.estatPoblacioCoberta": "Estat mínim per considerar la població coberta",
  "llista.suplentsRecomanats": "Suplents recomanats segons la mida del ple",
  "llista.poblacioLegal": "Població legal per a la LOREG (mida del ple)",
  "paritat.regla": "Regla de paritat per defecte",
  "radar.pesos": "Pesos del radar d'oportunitat",
  "radar.radiKm": "Radi de veïnatge del radar (km)",
  "escenaris.nPartits": "Candidatures rivals per defecte als escenaris",
  "calendari.diesConvocatoria": "Dies entre la convocatòria i les eleccions",
  "territori.joventPerVegueria": "Territori del Jovent per vegueria",
};

const SUBCLAUS: Record<string, string> = {
  exempcioFinsA: "Exempta fins a (hab.)",
  bandaFinsA: "Banda fins a (hab.)",
  bandaMinPct: "Mínim de cada sexe (%)",
  bandaTram: "Tram de la banda (llocs)",
  cremallera: "Cremallera per sobre",
  comptarSuplents: "Compten els suplents",
  poblacio: "Població",
  vot: "Vot",
  veins: "Veïns",
  militancia: "Militància",
  presencia: "Presència",
};

export function Parametres({ config, potEditar, onConfig }: { config: AtlesConfiguracio; potEditar: boolean; onConfig: (c: AtlesConfiguracio) => void }) {
  return (
    <Panell titol="Paràmetres" icona={SlidersHorizontal} sub="Valors generals que fan servir els càlculs. La regla de paritat cal validar-la amb els serveis jurídics (LO 2/2024)." padding="p-0">
      <ul className="divide-y divide-border">
        {config.parametres.map((p) => (
          <Parametre key={p.clau} p={p} potEditar={potEditar} onConfig={onConfig} estats={config.estatsImplantacio.map((e) => ({ clau: e.clau, nom: e.nom }))} />
        ))}
      </ul>
    </Panell>
  );
}

function Parametre({ p, potEditar, onConfig, estats }: { p: AtlesParametre; potEditar: boolean; onConfig: (c: AtlesConfiguracio) => void; estats: Array<{ clau: string; nom: string }> }) {
  const toast = useToast();
  const [v, setV] = useState<unknown>(p.valor);
  const [json, setJson] = useState(JSON.stringify(p.valor, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [desant, setDesant] = useState(false);
  useEffect(() => {
    setV(p.valor);
    setJson(JSON.stringify(p.valor, null, 2));
  }, [p.valor]);

  const esObjecte = p.valor !== null && typeof p.valor === "object" && !Array.isArray(p.valor);
  const pla = esObjecte && Object.values(p.valor as object).every((x) => typeof x === "number" || typeof x === "boolean" || x === null);
  const textual = esObjecte && !pla;
  const canviat = textual ? json !== JSON.stringify(p.valor, null, 2) : JSON.stringify(v) !== JSON.stringify(p.valor);

  const desa = async () => {
    let valor = v;
    if (textual) {
      try {
        valor = JSON.parse(json);
      } catch {
        return setError("JSON no vàlid.");
      }
    }
    setError(null);
    setDesant(true);
    try {
      const r = await atlesFetch<AtlesCatalegResposta>(ATLES_API.catalegElement("parametres", p.clau), { method: "PATCH", json: { valor } });
      invalidaConfiguracio(r.configuracio);
      onConfig(r.configuracio);
      toast.success("Paràmetre desat");
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut desar"));
    } finally {
      setDesant(false);
    }
  };

  return (
    <li className="px-14 py-12">
      <div className="flex flex-col md:flex-row md:items-start gap-10">
        <div className="min-w-0 md:w-[42%]">
          <p className="text-[13px] font-semibold text-text-primary">{NOMS[p.clau] ?? p.clau}</p>
          <p className="font-mono text-[10px] text-text-tertiary">{p.clau}</p>
          {p.descripcio && <p className="mt-4 text-[12px] text-text-secondary leading-snug">{p.descripcio}</p>}
          <p className="mt-4 text-[11px] text-text-tertiary">Actualitzat {relatiu(p.updatedAt)}</p>
        </div>
        <div className="flex-1 min-w-0">
          {typeof p.valor === "boolean" ? (
            <Interruptor actiu={!!v} disabled={!potEditar} onChange={setV} etiqueta={v ? "Sí" : "No"} descripcio="" />
          ) : typeof p.valor === "number" ? (
            <input type="number" aria-label={NOMS[p.clau] ?? p.clau} disabled={!potEditar} value={String(v ?? "")} onChange={(e) => setV(Number(e.target.value))} className={`${CLASSE_CAMP} w-[140px]`} />
          ) : p.clau === "kpi.estatPoblacioCoberta" ? (
            <select aria-label={NOMS[p.clau]} disabled={!potEditar} value={String(v ?? "")} onChange={(e) => setV(e.target.value)} className={`${CLASSE_CAMP} max-w-[320px]`}>
              {estats.map((e) => (
                <option key={e.clau} value={e.clau}>
                  {e.nom}
                </option>
              ))}
            </select>
          ) : typeof p.valor === "string" ? (
            <input aria-label={NOMS[p.clau] ?? p.clau} disabled={!potEditar} value={String(v ?? "")} onChange={(e) => setV(e.target.value)} className={`${CLASSE_CAMP} max-w-[320px]`} />
          ) : pla ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-8">
              {Object.entries(v as Record<string, number | boolean | null>).map(([k, x]) =>
                typeof x === "boolean" ? (
                  <Interruptor key={k} actiu={x} disabled={!potEditar} onChange={(b) => setV({ ...(v as object), [k]: b })} etiqueta={SUBCLAUS[k] ?? k} descripcio="" />
                ) : (
                  <label key={k} className="flex flex-col gap-4 text-[11px] text-text-secondary">
                    {SUBCLAUS[k] ?? (p.clau === "llista.suplentsRecomanats" ? `Ple de ${k}` : k)}
                    <input
                      type="number"
                      step="any"
                      disabled={!potEditar}
                      value={x === null ? "" : String(x)}
                      onChange={(e) => setV({ ...(v as object), [k]: e.target.value === "" ? null : Number(e.target.value) })}
                      className={CLASSE_CAMP}
                    />
                  </label>
                )
              )}
            </div>
          ) : (
            <textarea aria-label={NOMS[p.clau] ?? p.clau} disabled={!potEditar} rows={Math.min(10, json.split("\n").length)} value={json} onChange={(e) => setJson(e.target.value)} className={`${CLASSE_CAMP} font-mono text-[12px]`} />
          )}
          {error && <p role="alert" className="mt-6 text-[12px] text-red-700">{error}</p>}
          {potEditar && canviat && (
            <div className="mt-8 flex gap-6">
              <Button size="sm" variant="secondary" onClick={() => { setV(p.valor); setJson(JSON.stringify(p.valor, null, 2)); setError(null); }} disabled={desant}>
                Desfés
              </Button>
              <Button size="sm" onClick={desa} loading={desant}>
                Desa
              </Button>
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
