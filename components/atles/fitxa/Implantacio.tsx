"use client";

/**
 * Estat d'implantació d'un àmbit: estat efectiu, calculat i fixat a mà (override amb
 * motiu obligatori), suggeriment, prioritat, etiquetes, resum de context i els
 * indicadors que expliquen el càlcul. L'estat i la prioritat es canvien amb el diàleg
 * comú (CanviEstatDialeg, el mateix del mapa i la taula); etiquetes i resum, amb un
 * diàleg propi. Desa amb PATCH /implantacio (revisió → 409).
 */

import { useEffect, useState } from "react";
import { Check, Gauge, Minus, Pencil, RotateCcw, Sparkles, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesFitxaAmbit, type AtlesImplantacio, type AtlesImplantacioPatch } from "@/lib/atles-contracte";
import { CanviEstatDialeg } from "@/components/atles/comu/CanviEstatDialeg";
import { atlesFetch, esConflicte, missatgeError } from "./base/api";
import { useConfiguracio } from "./base/configuracio";
import { Avis, Camp, Dialeg, EstatBadge, Panell, Pill } from "./base/ui";
import { PRIORITAT, comptador, dies, relatiu } from "./base/format";

export function ImplantacioPanell({ fitxa, recarrega }: { fitxa: AtlesFitxaAmbit; recarrega: () => void }) {
  const imp = fitxa.implantacio;
  const [editant, setEditant] = useState(false);
  const [canviantEstat, setCanviantEstat] = useState(false);
  const { dades: config } = useConfiguracio(canviantEstat);
  if (!imp) return null;
  const ind = imp.indicadors;
  const criteris: Array<{ etiqueta: string; ok: boolean; valor?: string }> = [
    { etiqueta: "Contactes identificats", ok: typeof ind.contactes === "string" || ind.contactes > 0, valor: comptador(ind.contactes) },
    { etiqueta: "Afiliats", ok: typeof ind.afiliats === "string" || ind.afiliats > 0, valor: comptador(ind.afiliats) },
    { etiqueta: "Militants joves", ok: typeof ind.militantsJoves === "string" || ind.militantsJoves > 0, valor: comptador(ind.militantsJoves) },
    { etiqueta: "Responsable local", ok: ind.responsable },
    { etiqueta: "Activitat recent", ok: ind.diesActivitat !== null && ind.diesActivitat <= 365, valor: ind.diesActivitat === null ? "Cap" : dies(-ind.diesActivitat) },
    { etiqueta: "Òrgan constituït", ok: ind.organConstituit },
    { etiqueta: "Quadre mínim complet", ok: ind.quadreComplet },
    { etiqueta: "Cap de llista", ok: ind.capDeLlista, valor: ind.capDeLlista ? (ind.capConfirmat ? "Confirmat" : "Provisional") : undefined },
    { etiqueta: "Llista completa", ok: ind.llistaCompleta },
    { etiqueta: "Regidors", ok: ind.regidors > 0, valor: String(ind.regidors) + (ind.alcaldia ? " · alcaldia" : ind.govern ? " · govern" : "") },
  ];

  return (
    <Panell
      titol="Implantació"
      icona={Gauge}
      accions={
        fitxa.potEditar && (
          <div className="flex flex-wrap items-center gap-6">
            <Button variant="secondary" size="sm" onClick={() => setEditant(true)} className="min-h-[32px]" aria-label="Edita les etiquetes i el resum de context">
              <Pencil size={12} aria-hidden="true" />
              Context
            </Button>
            <Button size="sm" onClick={() => setCanviantEstat(true)} className="min-h-[32px]">
              <SlidersHorizontal size={12} aria-hidden="true" />
              Canvia l&apos;estat
            </Button>
          </div>
        )
      }
    >
      <div className="space-y-14">
        <div className="flex flex-wrap items-center gap-8">
          {imp.estat ? <EstatBadge nom={imp.estat.nom} color={imp.estat.color} /> : <Pill>Sense estat</Pill>}
          {imp.manual ? (
            <span className="text-[12px] text-text-secondary">
              Fixat a mà{imp.estatCalculat && <> · el càlcul diria <strong className="font-semibold text-text-primary">{imp.estatCalculat.nom}</strong></>}
            </span>
          ) : (
            <span className="text-[12px] text-text-secondary">Calculat automàticament a partir dels indicadors</span>
          )}
        </div>
        {imp.manual && imp.motiuManual && (
          <p className="text-[12px] text-text-secondary border-l-2 border-amber-300 pl-10">
            <span className="font-semibold text-text-primary">Motiu: </span>
            {imp.motiuManual}
          </p>
        )}
        {imp.suggeriment && (
          <Avis to="curs" icona={Sparkles} titol="Suggeriment">
            {imp.suggeriment}
          </Avis>
        )}

        <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-12 gap-y-10 text-[13px]">
          <div>
            <dt className="text-[11px] text-text-tertiary">Prioritat</dt>
            <dd className="font-medium text-text-primary">{imp.prioritat ? PRIORITAT[imp.prioritat] : "Sense prioritat"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-text-tertiary">Cobert per</dt>
            <dd className="font-medium text-text-primary">{imp.cobertPer?.nom ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-text-tertiary">Última actualització</dt>
            <dd className="font-medium text-text-primary">{imp.actualitzat ? relatiu(imp.actualitzat) : "Mai"}</dd>
          </div>
        </dl>
        {imp.etiquetes.length > 0 && (
          <ul className="flex flex-wrap gap-6" aria-label="Etiquetes">
            {imp.etiquetes.map((e) => (
              <li key={e}>
                <Pill to="marca">{e}</Pill>
              </li>
            ))}
          </ul>
        )}
        {imp.resum && <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{imp.resum}</p>}

        <details className="group rounded-small border border-border">
          <summary className="cursor-pointer list-none px-12 py-8 text-[12px] font-semibold text-text-secondary hover:text-text-primary flex items-center justify-between min-h-[36px]">
            Com es calcula l&apos;estat
            <span className="text-[11px] font-normal text-text-tertiary group-open:hidden">Mostra els indicadors</span>
          </summary>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-6 px-12 pb-12 pt-4">
            {criteris.map((c) => (
              <li key={c.etiqueta} className="flex items-center gap-8 text-[12px]">
                {c.ok ? <Check size={13} className="text-emerald-700 shrink-0" aria-label="Sí" /> : <Minus size={13} className="text-text-tertiary shrink-0" aria-label="No" />}
                <span className={c.ok ? "text-text-primary" : "text-text-secondary"}>{c.etiqueta}</span>
                {c.valor && <span className="ml-auto tabular-nums text-text-tertiary">{c.valor}</span>}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <EditaContext obert={editant} onTanca={() => setEditant(false)} ambitId={fitxa.ambit.id} imp={imp} onDesat={recarrega} />
      {canviantEstat && (
        <CanviEstatDialeg
          obert
          onTanca={() => setCanviantEstat(false)}
          ambitId={fitxa.ambit.id}
          nom={fitxa.ambit.nom}
          estats={(config?.estatsImplantacio ?? []).filter((e) => e.actiu).sort((a, b) => a.ordre - b.ordre)}
        />
      )}
    </Panell>
  );
}

/** Etiquetes i resum de context (l'estat i la prioritat van pel diàleg comú). */
function EditaContext({ obert, onTanca, ambitId, imp, onDesat }: { obert: boolean; onTanca: () => void; ambitId: string; imp: AtlesImplantacio; onDesat: () => void }) {
  const toast = useToast();
  const [etiquetes, setEtiquetes] = useState(imp.etiquetes.join(", "));
  const [resum, setResum] = useState(imp.resum ?? "");
  const [enviant, setEnviant] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflicte, setConflicte] = useState(false);

  useEffect(() => {
    if (!obert) return;
    setEtiquetes(imp.etiquetes.join(", "));
    setResum(imp.resum ?? "");
    setError(null);
    setConflicte(false);
  }, [obert, imp]);

  const desa = async () => {
    const cos: AtlesImplantacioPatch = {
      revisio: imp.revisio,
      etiquetes: etiquetes.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20),
      resum: resum.trim() || null,
    };
    setEnviant(true);
    setError(null);
    try {
      await atlesFetch<AtlesImplantacio>(ATLES_API.implantacio(ambitId), { method: "PATCH", json: cos });
      toast.success("Context desat");
      onDesat();
      onTanca();
    } catch (e) {
      setConflicte(esConflicte(e));
      setError(missatgeError(e, "No s'ha pogut desar."));
    } finally {
      setEnviant(false);
    }
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Context de l'àmbit"
      descripcio="Etiquetes per agrupar i filtrar, i un resum de la situació visible per a tot l'equip amb accés a l'Atles."
      ample="max-w-[560px]"
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={enviant}>
            Cancel·la
          </Button>
          <Button onClick={desa} loading={enviant}>
            Desa
          </Button>
        </>
      }
    >
      <div className="space-y-14">
        <Camp etiqueta="Etiquetes" ajuda="Separades per comes (fins a 20)">
          {(p) => <input {...p} value={etiquetes} onChange={(e) => setEtiquetes(e.target.value)} placeholder="capital, costa…" />}
        </Camp>
        <Camp etiqueta="Resum de context" ajuda="Situació, persones clau, riscos. No hi posis dades personals sensibles.">
          {(p) => <textarea {...p} rows={5} value={resum} onChange={(e) => setResum(e.target.value)} maxLength={2000} />}
        </Camp>
        {error && (
          <Avis
            to="error"
            accio={
              conflicte ? (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    onDesat();
                    onTanca();
                  }}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  Torna a carregar
                </Button>
              ) : undefined
            }
          >
            {error}
          </Avis>
        )}
      </div>
    </Dialeg>
  );
}
