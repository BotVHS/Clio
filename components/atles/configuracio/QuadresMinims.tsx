"use client";

/** Quadres mínims: càrrecs (obligatoris o no) que ha de tenir cada tipus d'òrgan. */

import { useEffect, useMemo, useState } from "react";
import { LayoutList, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesCatalegEliminat, type AtlesCatalegResposta, type AtlesConfiguracio, type AtlesQuadreMinim } from "@/lib/atles-contracte";
import { atlesFetch, missatgeError } from "@/components/atles/fitxa/base/api";
import { invalidaConfiguracio } from "@/components/atles/fitxa/base/configuracio";
import { CLASSE_CAMP, Camp, Confirmacio, EstatBuit, Interruptor, Panell } from "@/components/atles/fitxa/base/ui";
import { NIVELL } from "@/components/atles/fitxa/base/format";

export function QuadresMinims({ config, potEditar, onConfig }: { config: AtlesConfiguracio; potEditar: boolean; onConfig: (c: AtlesConfiguracio) => void }) {
  const toast = useToast();
  const tipus = useMemo(() => [...config.tipusOrgan].sort((a, b) => a.ordre - b.ordre), [config.tipusOrgan]);
  const [organ, setOrgan] = useState<string>(() => tipus.find((t) => t.clau === "COMITE_EXECUTIU_LOCAL")?.id ?? tipus[0]?.id ?? "");
  const [nouCarrec, setNouCarrec] = useState("");
  const [esborra, setEsborra] = useState<AtlesQuadreMinim | null>(null);
  const nomCarrec = useMemo(() => new Map(config.tipusCarrec.map((t) => [t.id, t.nom])), [config.tipusCarrec]);
  const files = config.quadreMinim.filter((q) => q.tipusOrganId === organ).sort((a, b) => a.ordre - b.ordre);
  const disponibles = config.tipusCarrec.filter((t) => t.actiu && !files.some((f) => f.tipusCarrecId === t.id)).sort((a, b) => a.ordre - b.ordre);
  const t = tipus.find((x) => x.id === organ);

  const aplica = (c: AtlesConfiguracio) => {
    invalidaConfiguracio(c);
    onConfig(c);
  };
  const patch = async (q: AtlesQuadreMinim, cos: Partial<AtlesQuadreMinim>) => {
    try {
      const r = await atlesFetch<AtlesCatalegResposta>(ATLES_API.catalegElement("quadre-minim", q.id), { method: "PATCH", json: cos });
      aplica(r.configuracio);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut desar"));
    }
  };
  const afegeix = async () => {
    if (!nouCarrec) return;
    try {
      const r = await atlesFetch<AtlesCatalegResposta>(ATLES_API.cataleg("quadre-minim"), { method: "POST", json: { tipusOrganId: organ, tipusCarrecId: nouCarrec, obligatori: false, minim: 1, ordre: files.length } });
      aplica(r.configuracio);
      setNouCarrec("");
      toast.success("Càrrec afegit al quadre");
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut afegir"));
    }
  };

  return (
    <Panell titol="Quadres mínims" icona={LayoutList} sub="Els càrrecs obligatoris generen alertes si estan vacants (Estatuts art. 23.2: President/a i Secretari/ària).">
      <div className="max-w-[420px]">
        <Camp etiqueta="Tipus d'òrgan">
          {(p) => (
            <select {...p} value={organ} onChange={(e) => setOrgan(e.target.value)}>
              {tipus.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nom} ({NIVELL[x.nivell].toLowerCase()}){x.actiu ? "" : " · desactivat"}
                </option>
              ))}
            </select>
          )}
        </Camp>
      </div>
      {t && (
        <p className="mt-8 text-[12px] text-text-secondary">
          {[t.minMembres ? `Mínim ${t.minMembres} membres` : null, t.membresImparell ? "nombre imparell" : null, t.maxMembres ? `màxim ${t.maxMembres}` : null].filter(Boolean).join(" · ") || "Sense restriccions de nombre"}
          {t.refEstatuts && ` (${t.refEstatuts})`}. Es canvia a «Tipus d&apos;òrgan».
        </p>
      )}
      <div className="mt-14">
        {files.length === 0 ? (
          <EstatBuit compacte titol="Aquest tipus d'òrgan no té quadre mínim" text="Afegeix-hi els càrrecs que ha de tenir." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-background text-[11px] uppercase tracking-[0.5px] text-text-secondary">
                <tr>
                  <th scope="col" className="px-10 py-8 text-left font-semibold">Càrrec</th>
                  <th scope="col" className="px-10 py-8 text-left font-semibold">Obligatori</th>
                  <th scope="col" className="px-10 py-8 text-left font-semibold">Mínim</th>
                  <th scope="col" className="px-10 py-8 text-left font-semibold">Màxim</th>
                  <th scope="col" className="px-10 py-8 text-left font-semibold">Actiu</th>
                  <th scope="col" className="px-10 py-8"><span className="sr-only">Accions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {files.map((q) => (
                  <FilaQuadre key={q.id} q={q} nom={nomCarrec.get(q.tipusCarrecId) ?? "?"} potEditar={potEditar} onPatch={(cos) => patch(q, cos)} onEsborra={() => setEsborra(q)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {potEditar && (
        <div className="mt-12 flex flex-col sm:flex-row gap-8 sm:items-end">
          <div className="flex-1 max-w-[360px]">
            <Camp etiqueta="Afegeix un càrrec al quadre">
              {(p) => (
                <select {...p} value={nouCarrec} onChange={(e) => setNouCarrec(e.target.value)}>
                  <option value="">Tria un càrrec…</option>
                  {disponibles.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nom}
                    </option>
                  ))}
                </select>
              )}
            </Camp>
          </div>
          <Button onClick={afegeix} disabled={!nouCarrec}>
            <Plus size={13} aria-hidden="true" />
            Afegeix
          </Button>
        </div>
      )}
      <Confirmacio
        obert={!!esborra}
        onTanca={() => setEsborra(null)}
        titol="Treu el càrrec del quadre"
        text={`«${esborra ? nomCarrec.get(esborra.tipusCarrecId) : ""}» deixarà de formar part del quadre mínim d'aquest tipus d'òrgan.`}
        textBoto="Treu-lo"
        perillos
        onConfirma={async () => {
          if (!esborra) return;
          const r = await atlesFetch<AtlesCatalegEliminat>(ATLES_API.catalegElement("quadre-minim", esborra.id), { method: "DELETE" });
          aplica(r.configuracio);
          toast.success(r.resultat === "ESBORRAT" ? "Tret del quadre" : "Desactivat");
        }}
      />
    </Panell>
  );
}

function FilaQuadre({ q, nom, potEditar, onPatch, onEsborra }: { q: AtlesQuadreMinim; nom: string; potEditar: boolean; onPatch: (c: Partial<AtlesQuadreMinim>) => void; onEsborra: () => void }) {
  const [minim, setMinim] = useState(String(q.minim));
  const [maxim, setMaxim] = useState(q.maxim === null ? "" : String(q.maxim));
  useEffect(() => {
    setMinim(String(q.minim));
    setMaxim(q.maxim === null ? "" : String(q.maxim));
  }, [q.minim, q.maxim]);
  return (
    <tr className={q.actiu ? "" : "opacity-60"}>
      <th scope="row" className="px-10 py-6 text-left font-medium text-text-primary">{nom}</th>
      <td className="px-10 py-6">
        <Interruptor actiu={q.obligatori} disabled={!potEditar} onChange={(v) => onPatch({ obligatori: v })} etiqueta={`Obligatori: ${nom}`} />
      </td>
      <td className="px-10 py-6">
        <input type="number" min={0} aria-label={`Mínim de ${nom}`} disabled={!potEditar} value={minim} onChange={(e) => setMinim(e.target.value)} onBlur={() => Number(minim) !== q.minim && onPatch({ minim: Number(minim) })} className={`${CLASSE_CAMP} w-[72px]`} />
      </td>
      <td className="px-10 py-6">
        <input type="number" min={0} aria-label={`Màxim de ${nom}`} placeholder="—" disabled={!potEditar} value={maxim} onChange={(e) => setMaxim(e.target.value)} onBlur={() => (maxim === "" ? null : Number(maxim)) !== q.maxim && onPatch({ maxim: maxim === "" ? null : Number(maxim) })} className={`${CLASSE_CAMP} w-[72px]`} />
      </td>
      <td className="px-10 py-6">
        <Interruptor actiu={q.actiu} disabled={!potEditar} onChange={(v) => onPatch({ actiu: v })} etiqueta={`Actiu: ${nom}`} />
      </td>
      <td className="px-10 py-6 text-right">
        {potEditar && (
          <button type="button" onClick={onEsborra} aria-label={`Treu ${nom} del quadre`} className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-red-700 hover:bg-red-50">
            <Trash2 size={13} aria-hidden="true" />
          </button>
        )}
      </td>
    </tr>
  );
}
