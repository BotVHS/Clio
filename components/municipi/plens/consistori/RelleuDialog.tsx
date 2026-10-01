"use client";

/**
 * «Deixa l'acta / relleu»: el regidor deixa l'acta en una data i l'agafa una
 * persona nova o una que ja és a Clio. Opcionalment, els torns dels plens
 * anteriors que s'havien atribuït al substitut tornen al regidor sortint (el
 * cas habitual quan el relleu no es podia representar i s'atribuïen els plens
 * antics a la persona nova).
 */

import { useEffect, useId, useRef, useState } from "react";
import { Check, UserPlus, UserRoundCheck } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, Field, Modal, controlCls, labelCls } from "@/components/municipi/tauler/ui";
import { GRUP_NO_ADSCRIT, REGIDOR_ROLS, REGIDOR_ROL_LABEL, type Regidor, type RegidorRol, type RelleuResponse } from "@/lib/municipi-grups";
import { useGrupsMutacions, type GrupsIndex } from "../useGrups";
import { AvatarRegidor } from "../regidors-ui";
import { ambArticle, avuiDia, clauGrupEnDia, diaAnterior, diaDe, elDia, esDiaValid, formatDia, infoClau, MOTIUS_BAIXA, type ClauGrup } from "./model";
import { AvisError, AvisFet, GrupSelect, RegidorSelect, checkCls, msgError, textONull, textReatribuits } from "./ui";

type Mode = "nou" | "existent";

export function RelleuDialog({ open, onClose, regidor, index }: { open: boolean; onClose: () => void; regidor: Regidor | null; index: GrupsIndex }) {
  const { success: toastOk } = useToast();
  const { relleu } = useGrupsMutacions();
  const uid = useId();
  const [data, setData] = useState("");
  const [motiu, setMotiu] = useState<string>(MOTIUS_BAIXA[0]);
  const [motiuAltres, setMotiuAltres] = useState("");
  const [mode, setMode] = useState<Mode>("nou");
  const [nom, setNom] = useState("");
  const [carrec, setCarrec] = useState("");
  const [grup, setGrup] = useState<ClauGrup>("");
  const [grupTocat, setGrupTocat] = useState(false);
  const [rol, setRol] = useState<RegidorRol>("REGIDOR");
  const [existentId, setExistentId] = useState("");
  const [reatribuir, setReatribuir] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resultat, setResultat] = useState<RelleuResponse | null>(null);

  const regidorRef = useRef(regidor);
  regidorRef.current = regidor;
  useEffect(() => {
    if (!open) return;
    const r = regidorRef.current;
    setData(avuiDia());
    setMotiu(MOTIUS_BAIXA[0]);
    setMotiuAltres("");
    setMode("nou");
    setNom("");
    setCarrec("");
    setGrupTocat(false);
    setRol(r?.rol === "ALTRES" ? "ALTRES" : "REGIDOR");
    setExistentId("");
    setReatribuir(true);
    setError(null);
    setResultat(null);
  }, [open]);

  // Grup per defecte del substitut: el del regidor sortint el seu darrer dia (l'acta és de la llista)
  const grupSortint = regidor && esDiaValid(data) ? clauGrupEnDia(regidor, diaAnterior(data), index.grupPerId) : "";
  useEffect(() => {
    if (!grupTocat) setGrup(grupSortint === GRUP_NO_ADSCRIT ? "" : grupSortint);
  }, [grupSortint, grupTocat]);

  if (!regidor) return null;
  const alta = diaDe(regidor.dataAlta);
  const dataInvalida = !esDiaValid(data) ? "Indica la data del relleu." : alta && data <= alta ? `Ha de ser posterior a la presa de possessió (${formatDia(alta)}).` : null;
  const existent = existentId ? index.regidorPerId.get(existentId) : null;
  const motiuFinal = motiu === "Altres" ? textONull(motiuAltres) ?? "Altres" : motiu;
  const pot = !dataInvalida && (mode === "nou" ? !!nom.trim() : !!existentId);
  const nomEntrant = mode === "nou" ? nom.trim() || "el substitut" : existent?.nom ?? "el substitut";

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    if (!regidor || !pot) return;
    setError(null);
    try {
      const r = await relleu.mutateAsync({
        id: regidor.id,
        data,
        motiu: motiuFinal,
        ...(mode === "nou"
          ? { substitut: { nom: nom.trim(), carrec: textONull(carrec), grupId: grup || null, rol } }
          : { substitutId: existentId }),
        reatribuirAnteriors: mode === "existent" ? reatribuir : false,
      });
      setResultat(r);
      toastOk(`Relleu desat: ${r.entrant?.nom ?? nomEntrant} substitueix ${regidor.nom}`);
    } catch (err) {
      setError(msgError(err, "No s'ha pogut desar el relleu"));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={`Relleu de ${regidor.nom}`} subtitle="Deixa l'acta i la persona que l'agafa. L'historial es conserva: els plens antics continuaran a nom seu." width={580}>
      {resultat ? (
        <div className="space-y-14">
          <AvisFet titol="Relleu desat">
            <p>
              {resultat.sortint.nom} va ser regidor/a fins {ambArticle("a", diaAnterior(data))}.{" "}
              {resultat.entrant ? `${resultat.entrant.nom} té l'acta des ${ambArticle("de", data)}.` : ""}
            </p>
            {mode === "existent" && reatribuir && resultat.entrant && (
              <p className="mt-6 font-medium">{textReatribuits(resultat.reatribuits, resultat.sortint.nom, resultat.entrant.nom)}</p>
            )}
          </AvisFet>
          <div className="flex justify-end pt-12 border-t border-border">
            <ActionButton size="bar" onClick={onClose}>
              <Check size={14} aria-hidden /> Fet
            </ActionButton>
          </div>
        </div>
      ) : (
        <form onSubmit={desa} className="space-y-16">
          <div className="flex items-center gap-10 rounded-small bg-background border border-border px-10 py-8">
            <AvatarRegidor regidor={regidor} grup={infoClau(grupSortint, index.grupPerId).grup} size={32} />
            <div className="min-w-0 text-[12px] text-text-secondary">
              <p className="text-[13px] font-semibold text-text-primary truncate">{regidor.nom}</p>
              <p className="truncate">
                {infoClau(grupSortint, index.grupPerId).nom}
                {alta ? ` · des ${ambArticle("de", alta, false)}` : ""}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
            <Field label="Data del relleu *" hint={dataInvalida ? <span className="text-red-700">{dataInvalida}</span> : `Primer dia del substitut. L'últim dia de ${regidor.nom.split(" ")[0]} és el dia anterior.`}>
              <input type="date" required value={data} min={alta || undefined} onChange={(e) => setData(e.target.value)} className={controlCls} aria-invalid={!!dataInvalida} />
            </Field>
            <Field label="Motiu">
              <select value={motiu} onChange={(e) => setMotiu(e.target.value)} className={controlCls}>
                {MOTIUS_BAIXA.map((m) => (
                  <option key={m} value={m}>
                    {m === "Renúncia" ? "Renúncia a l'acta" : m}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {motiu === "Altres" && (
            <Field label="Explica el motiu">
              <input maxLength={500} value={motiuAltres} onChange={(e) => setMotiuAltres(e.target.value)} className={controlCls} placeholder="p. ex. Trasllat de residència" />
            </Field>
          )}

          <fieldset className="space-y-10">
            <legend className={labelCls}>Qui agafa l&apos;acta</legend>
            <div role="radiogroup" aria-label="Substitut" className="grid grid-cols-1 sm:grid-cols-2 gap-8">
              {(
                [
                  { v: "nou", icon: UserPlus, titol: "Una persona nova", text: "La dones d'alta ara." },
                  { v: "existent", icon: UserRoundCheck, titol: "Algú que ja és a Clio", text: "Si ja l'havies afegit com a regidor/a." },
                ] as const
              ).map((o) => {
                const on = mode === o.v;
                return (
                  <button
                    key={o.v}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setMode(o.v)}
                    className={`flex items-start gap-10 text-left rounded-small border px-10 py-10 min-h-[56px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                      on ? "border-brand bg-brand-light" : "border-border bg-surface hover:border-slate-300"
                    }`}
                  >
                    <o.icon size={16} aria-hidden className={`shrink-0 mt-[1px] ${on ? "text-brand" : "text-text-tertiary"}`} />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-semibold text-text-primary">{o.titol}</span>
                      <span className="block text-[11px] text-text-secondary">{o.text}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            {mode === "nou" ? (
              <div className="space-y-12 rounded-small border border-border px-12 py-12">
                <Field label="Nom i cognoms *">
                  <input required maxLength={150} value={nom} onChange={(e) => setNom(e.target.value)} className={controlCls} placeholder="p. ex. Jordi Vila i Mas" autoComplete="off" />
                </Field>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
                  <Field
                    label="Grup municipal"
                    hint={grupSortint === GRUP_NO_ADSCRIT && !grupTocat ? "El regidor sortint era no adscrit: tria el grup de la llista per la qual entra." : "Per defecte, el del regidor sortint."}
                  >
                    <GrupSelect
                      value={grup}
                      onChange={(v) => {
                        setGrup(v);
                        setGrupTocat(true);
                      }}
                      index={index}
                      senseNoAdscrit
                    />
                  </Field>
                  <Field label="Rol">
                    <select value={rol} onChange={(e) => setRol(e.target.value as RegidorRol)} className={controlCls}>
                      {REGIDOR_ROLS.map((r) => (
                        <option key={r} value={r}>
                          {REGIDOR_ROL_LABEL[r]}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Field label="Càrrec">
                  <input maxLength={200} value={carrec} onChange={(e) => setCarrec(e.target.value)} className={controlCls} placeholder="p. ex. Regidora de Cultura" />
                </Field>
              </div>
            ) : (
              <div className="space-y-12 rounded-small border border-border px-12 py-12">
                <Field label="Substitut *" hint="La seva presa de possessió serà la data del relleu (si no en tenia cap).">
                  <RegidorSelect value={existentId} onChange={setExistentId} index={index} excloure={[regidor.id]} required />
                </Field>
                <label htmlFor={`${uid}-reat`} className="flex items-start gap-8 cursor-pointer">
                  <input id={`${uid}-reat`} type="checkbox" checked={reatribuir} onChange={(e) => setReatribuir(e.target.checked)} className={`${checkCls} mt-[2px]`} />
                  <span className="text-[13px] text-text-primary leading-snug">
                    Passa al regidor sortint els torns dels plens anteriors a aquesta data que s&apos;hagin atribuït al substitut
                    <span className="block text-[12px] text-text-secondary mt-3 leading-relaxed">
                      Corregeix el cas habitual: si, com que no es podia representar el relleu, havies atribuït a {nomEntrant} intervencions de plens anteriors{" "}
                      {esDiaValid(data) ? ambArticle("a", data, false) : "al relleu"} que en realitat eren de {regidor.nom}, tornaran a {regidor.nom}. Els plens posteriors no es toquen.
                    </span>
                  </span>
                </label>
              </div>
            )}
          </fieldset>

          <AvisError>{error}</AvisError>

          <p className="text-[12px] text-text-secondary leading-relaxed">
            {regidor.nom} deixarà de comptar al consistori {esDiaValid(data) ? elDia(data) : "a partir de la data del relleu"} i passarà a «Antics regidors». Les estadístiques dels plens anteriors
            continuaran atribuint-li les seves intervencions.
          </p>

          <div className="flex flex-wrap justify-end gap-8 pt-12 border-t border-border">
            <ActionButton variant="ghost" size="bar" onClick={onClose}>
              Cancel·la
            </ActionButton>
            <ActionButton type="submit" size="bar" loading={relleu.isPending} disabled={!pot}>
              <Check size={14} aria-hidden /> Desa el relleu
            </ActionButton>
          </div>
        </form>
      )}
    </Modal>
  );
}
