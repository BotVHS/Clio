"use client";

import { useState } from "react";
import { type ElementCua, type NivellAmbit } from "@/lib/diad-contracte";
import { ORDRE_NIVELLS, transicionsValides } from "@/lib/diad-core";
import { Button } from "@/components/ui/Button";
import { E } from "../etiquetes";
import { Camp, Dialeg, Segmentat } from "../ui";
import { useAccioElement } from "./comu";

const MOTIUS = [
  { valor: "DECISIO_SUPERIOR", text: "Necessito decisió superior" },
  { valor: "JURIDIC", text: "Requereix assessor jurídic" },
  { valor: "FORA_AMBIT", text: "Fora del meu àmbit" },
  { valor: "ALTRES", text: "Altres" },
] as const;

type Motiu = (typeof MOTIUS)[number]["valor"];

function nivellSuperior(n: NivellAmbit): NivellAmbit | null {
  const i = ORDRE_NIVELLS.indexOf(n);
  return i >= 0 && i < ORDRE_NIVELLS.length - 1 ? ORDRE_NIVELLS[i + 1] : null;
}

export function DialegEscala({ el, onTanca }: { el: ElementCua; onTanca: () => void }) {
  const accio = useAccioElement();
  const [motiu, setMotiu] = useState<Motiu>("DECISIO_SUPERIOR");
  const [nota, setNota] = useState("");
  const sup = nivellSuperior(el.nivellActual);
  const tipus = el.kind === "INCIDENCIA" ? "incidència" : "sol·licitud";
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol={`Escala aquesta ${tipus}`}
      descripcio={
        sup
          ? `Ara és al nivell «${E.nivell[el.nivellActual]}». Pujarà al següent nivell amb coordinador de guàrdia (normalment «${E.nivell[sup]}»). Continuaràs veient-la i quedarà a l'historial.`
          : "Ja és al nivell nacional: s'escalarà al gabinet jurídic."
      }
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={accio.isPending}>
            Cancel·la
          </Button>
          <Button
            loading={accio.isPending}
            onClick={() => accio.mutate({ el, cos: { accio: "escalar", motiu, nota: nota.trim() || undefined }, missatgeOk: "Escalada al nivell superior" }, { onSuccess: onTanca })}
          >
            Escala
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        <div>
          <p className="text-[12px] font-semibold text-text-primary mb-6">Motiu</p>
          <Segmentat<Motiu> etiqueta="Motiu de l'escalada" valor={motiu} onChange={setMotiu} opcions={MOTIUS.map((m) => ({ valor: m.valor, text: m.text }))} mida="sm" />
        </div>
        <Camp etiqueta="Nota (opcional)" ajuda="Visible només per als coordinadors.">
          {(p) => <textarea {...p} rows={3} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} className={`${p.className} h-auto py-8`} />}
        </Camp>
      </div>
    </Dialeg>
  );
}

export function DialegResol({ el, onTanca }: { el: ElementCua; onTanca: () => void }) {
  const accio = useAccioElement();
  const possibles = transicionsValides(el.estat);
  const [desti, setDesti] = useState<"RESOLTA" | "DESCARTADA">(possibles.includes("RESOLTA") ? "RESOLTA" : "DESCARTADA");
  const [nota, setNota] = useState("");
  const tipus = el.kind === "INCIDENCIA" ? "incidència" : "sol·licitud";
  const falta = !nota.trim();
  return (
    <Dialeg
      obert
      onTanca={onTanca}
      titol={desti === "RESOLTA" ? `Marcar la ${tipus} com a resolta?` : el.kind === "SOLLICITUD" ? "No es pot atendre" : "Descartar la incidència?"}
      descripcio={el.creadaPer ? `${el.creadaPer.nom} rebrà la teva nota.` : "La nota quedarà a l'historial."}
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={accio.isPending}>
            Cancel·la
          </Button>
          <Button
            loading={accio.isPending}
            disabled={falta}
            variant={desti === "RESOLTA" ? "primary" : "danger"}
            onClick={() =>
              accio.mutate(
                { el, cos: { accio: "estat", estat: desti, nota: nota.trim() }, missatgeOk: desti === "RESOLTA" ? "Marcada com a resolta" : "Tancada sense atendre" },
                { onSuccess: onTanca }
              )
            }
          >
            {desti === "RESOLTA" ? "Resol" : el.kind === "SOLLICITUD" ? "No es pot atendre" : "Descarta"}
          </Button>
        </>
      }
    >
      <div className="space-y-12">
        {possibles.includes("RESOLTA") && possibles.includes("DESCARTADA") && (
          <Segmentat<"RESOLTA" | "DESCARTADA">
            etiqueta="Resultat"
            valor={desti}
            onChange={setDesti}
            opcions={[
              { valor: "RESOLTA", text: "Resolta" },
              { valor: "DESCARTADA", text: el.kind === "SOLLICITUD" ? "No es pot atendre" : "Falsa alarma / descartada" },
            ]}
          />
        )}
        <Camp etiqueta={desti === "RESOLTA" ? "Què s'ha fet?" : "Per què?"} obligatori>
          {(p) => <textarea {...p} data-autofocus rows={3} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} className={`${p.className} h-auto py-8`} />}
        </Camp>
      </div>
    </Dialeg>
  );
}
