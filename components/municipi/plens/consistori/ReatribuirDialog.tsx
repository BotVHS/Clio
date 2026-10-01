"use client";

/**
 * «Corregeix atribucions»: passa a un regidor els torns dels plens anteriors a
 * una data que ara consten a nom d'un altre. Pensat per al cas en què, abans
 * de poder registrar un relleu, s'havien atribuït plens antics al substitut.
 */

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Check, Wand2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, Field, Modal, controlCls } from "@/components/municipi/tauler/ui";
import type { Regidor } from "@/lib/municipi-grups";
import { useGrupsMutacions, type GrupsIndex } from "../useGrups";
import { ambArticle, diaDe, esDiaValid } from "./model";
import { AvisError, AvisFet, RegidorSelect, msgError, textReatribuits } from "./ui";

/** Proposta inicial a partir del regidor des del qual s'obre. */
function proposta(r: Regidor | null, regidors: Regidor[]): { a: string; de: string; data: string } {
  if (!r) return { a: "", de: "", data: "" };
  if (r.substitueixId) return { a: r.substitueixId, de: r.id, data: diaDe(r.dataAlta) };
  const entrant = regidors.find((x) => x.substitueixId === r.id);
  if (entrant) return { a: r.id, de: entrant.id, data: diaDe(entrant.dataAlta) || diaDe(r.dataBaixa) };
  return { a: r.id, de: "", data: diaDe(r.dataBaixa) };
}

export function ReatribuirDialog({ open, onClose, regidor, index }: { open: boolean; onClose: () => void; regidor: Regidor | null; index: GrupsIndex }) {
  const { success: toastOk } = useToast();
  const { reatribuir } = useGrupsMutacions();
  const [de, setDe] = useState("");
  const [a, setA] = useState("");
  const [data, setData] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resultat, setResultat] = useState<string | null>(null);

  const ref = useRef({ regidor, regidors: index.regidors });
  ref.current = { regidor, regidors: index.regidors };
  useEffect(() => {
    if (!open) return;
    const p = proposta(ref.current.regidor, ref.current.regidors);
    setDe(p.de);
    setA(p.a);
    setData(p.data);
    setError(null);
    setResultat(null);
  }, [open]);

  const rDe = de ? index.regidorPerId.get(de) : undefined;
  const rA = a ? index.regidorPerId.get(a) : undefined;
  const mateix = !!de && de === a;
  const pot = !!rDe && !!rA && !mateix && esDiaValid(data);

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    if (!pot || !rDe || !rA) return;
    if (!window.confirm(`Es passaran a ${rA.nom} tots els torns atribuïts a ${rDe.nom} en els plens anteriors ${ambArticle("a", data)}. Vols continuar?`)) return;
    setError(null);
    try {
      const r = await reatribuir.mutateAsync({ id: rA.id, desDe: rDe.id, finsData: data });
      setResultat(textReatribuits(r, rA.nom, rDe.nom));
      if (r.plens) toastOk(`Atribucions corregides en ${r.plens === 1 ? "1 ple" : `${r.plens} plens`}`);
    } catch (err) {
      setError(msgError(err, "No s'han pogut corregir les atribucions"));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Corregeix atribucions" subtitle="Passa a una altra persona els torns que ara consten a nom d'algú en plens anteriors a una data." width={520}>
      {resultat ? (
        <div className="space-y-14">
          <AvisFet titol="Atribucions revisades">{resultat}</AvisFet>
          <div className="flex justify-end gap-8 pt-12 border-t border-border">
            <ActionButton variant="ghost" size="bar" onClick={() => setResultat(null)}>
              Corregeix-ne més
            </ActionButton>
            <ActionButton size="bar" onClick={onClose}>
              <Check size={14} aria-hidden /> Fet
            </ActionButton>
          </div>
        </div>
      ) : (
        <form onSubmit={desa} className="space-y-12">
          <Field label="Torns atribuïts ara a *">
            <RegidorSelect value={de} onChange={setDe} index={index} required />
          </Field>
          <div className="flex justify-center text-text-tertiary" aria-hidden>
            <ArrowDown size={16} />
          </div>
          <Field label="Passa'ls a *" hint={mateix ? <span className="text-red-700">Tria dues persones diferents.</span> : undefined}>
            <RegidorSelect value={a} onChange={setA} index={index} required aria-invalid={mateix} />
          </Field>
          <Field label="Només plens anteriors al dia *" hint="Exclòs. Normalment, la data del relleu (presa de possessió del substitut).">
            <input type="date" required value={data} onChange={(e) => setData(e.target.value)} className={controlCls} />
          </Field>

          <p className="text-[12px] text-text-secondary leading-relaxed rounded-small bg-background border border-border px-10 py-8">
            Es canvien les assignacions de parlants i les correccions de torns concrets. Els plens d&apos;aquesta data endavant no es toquen.
          </p>

          <AvisError>{error}</AvisError>

          <div className="flex flex-wrap justify-end gap-8 pt-12 border-t border-border">
            <ActionButton variant="ghost" size="bar" onClick={onClose}>
              Cancel·la
            </ActionButton>
            <ActionButton type="submit" size="bar" loading={reatribuir.isPending} disabled={!pot}>
              <Wand2 size={14} aria-hidden /> Passa els torns
            </ActionButton>
          </div>
        </form>
      )}
    </Modal>
  );
}
