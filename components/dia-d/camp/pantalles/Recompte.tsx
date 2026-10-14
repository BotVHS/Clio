"use client";

/**
 * Recompte paral·lel de l'escrutini: botonera gran (+1 per candidatura, blanc i nul), desfer,
 * totals en viu i enviament com a recompte de l'interventor (contrast amb l'acta).
 * Es desa al mòbil a cada toc.
 */

import { useEffect, useMemo, useState } from "react";
import { Minus, RotateCcw, Send, Undo2 } from "lucide-react";
import { DIAD_RUTES, type RecompteResposta } from "@/lib/diad-contracte";
import { useCamp, useCua } from "../ContextCamp";
import { nombre, nouClientId } from "../format";
import { desaDada, llegeixDada } from "../magatzem";
import { navega } from "../navegacio";
import { Avis, BotoCamp, CapcaleraPantalla, DialegConfirmacio, Esquelet, EstatBuit, useAvisos } from "../ui";

interface EstatRecompte {
  comptes: Record<string, number>;
  historial: string[];
  dubtoses: number;
}

const BUIT: EstatRecompte = { comptes: {}, historial: [], dubtoses: 0 };

export function Recompte() {
  const { assignacio, mesaTreball } = useCamp();
  const { encua, espera } = useCua();
  const { avisa } = useAvisos();
  const [r, setR] = useState<EstatRecompte | null>(null);
  const [reinicia, setReinicia] = useState(false);
  const [resultat, setResultat] = useState<RecompteResposta | null>(null);
  const [enviant, setEnviant] = useState(false);
  const clau = mesaTreball ? `recompte:${mesaTreball.id}` : null;

  useEffect(() => {
    if (!clau) return;
    void llegeixDada<EstatRecompte>(clau).then((d) => setR(d ?? BUIT));
  }, [clau]);

  const cands = useMemo(() => assignacio?.candidatures ?? [], [assignacio]);
  if (!assignacio) return null;
  if (!mesaTreball || !clau) return <EstatBuit icona={Minus} titol="Tria primer la mesa" />;
  if (!r) return <Esquelet className="h-[320px]" />;

  const desa = (nou: EstatRecompte) => {
    setR(nou);
    setResultat(null);
    void desaDada(clau, nou);
  };
  const suma = (k: string, d: number) => {
    const actual = r.comptes[k] ?? 0;
    if (actual + d < 0) return;
    desa({ ...r, comptes: { ...r.comptes, [k]: actual + d }, historial: d > 0 ? [...r.historial, k].slice(-500) : r.historial });
    if (d > 0 && "vibrate" in navigator) navigator.vibrate?.(10);
  };
  const desfes = () => {
    const k = r.historial[r.historial.length - 1];
    if (!k) return;
    desa({ ...r, comptes: { ...r.comptes, [k]: Math.max(0, (r.comptes[k] ?? 0) - 1) }, historial: r.historial.slice(0, -1) });
  };

  const sumaCand = cands.reduce((a, c) => a + (r.comptes[c.id] ?? 0), 0);
  const blanc = r.comptes.BLANC ?? 0;
  const nuls = r.comptes.NUL ?? 0;
  const total = sumaCand + blanc + nuls;
  const etiqueta = (k: string) => (k === "BLANC" ? "blanc" : k === "NUL" ? "nul" : cands.find((c) => c.id === k)?.sigles ?? "?");

  const envia = async () => {
    setEnviant(true);
    const id = nouClientId("rec");
    await encua({
      id,
      tipus: "recompte",
      etiqueta: `Recompte paral·lel · ${nombre(total)} vots`,
      metode: "PUT",
      url: DIAD_RUTES.public.recompte,
      cos: { mesaId: mesaTreball.id, clientId: id, votants: total, nuls, blanc, linies: cands.map((c) => ({ candidaturaId: c.id, vots: r.comptes[c.id] ?? 0 })) },
      fusio: `recompte:${mesaTreball.id}`,
      ref: { mesaId: mesaTreball.id },
    });
    const e = await espera(id, 6000);
    setEnviant(false);
    if (e?.estat === "ENVIAT") {
      setResultat(e.resposta as RecompteResposta);
      avisa("Recompte enviat", { to: "ok" });
    } else avisa("Recompte desat. S'enviarà quan hi hagi connexió.", { to: "local" });
  };

  const fila = (k: string, nom: string, propia?: boolean) => (
    <li key={k} className={`flex items-center gap-8 border-b border-border px-12 py-8 last:border-b-0 ${propia ? "bg-brand-light/50" : ""}`}>
      <span className={`min-w-0 flex-1 truncate text-[16px] font-semibold ${propia ? "text-brand" : "text-text-primary"}`}>{nom}</span>
      <span className="w-[56px] text-right text-[24px] font-bold tabular-nums text-text-primary" aria-live="off">
        {r.comptes[k] ?? 0}
      </span>
      <button type="button" onClick={() => suma(k, -1)} aria-label={`Resta un vot a ${nom}`} className="flex h-[44px] w-[44px] items-center justify-center rounded-small border-2 border-border text-text-secondary">
        <Minus size={18} aria-hidden="true" />
      </button>
      <button type="button" onClick={() => suma(k, 1)} aria-label={`Suma un vot a ${nom}`} className="h-[56px] w-[72px] rounded-small bg-brand text-[20px] font-bold text-white active:bg-brand-hover">
        +1
      </button>
    </li>
  );

  return (
    <>
      <CapcaleraPantalla titol="Recompte paral·lel" subtitol={`Mesa ${mesaTreball.codi}`} enrere="/acta" />
      <div className="sticky top-[92px] z-10 mb-12 flex items-center gap-12 rounded-small border border-border bg-surface px-12 py-8 shadow-card" role="status" aria-live="polite">
        <span className="flex-1 text-[14px] text-text-secondary">
          Total: <strong className="text-[18px] tabular-nums text-text-primary">{nombre(total)}</strong>
        </span>
        <BotoCamp mida="md" variant="secundari" icona={Undo2} onClick={desfes} disabled={!r.historial.length} aria-label={r.historial.length ? `Desfés l'últim (${etiqueta(r.historial[r.historial.length - 1])})` : "Desfés"}>
          Desfés
        </BotoCamp>
      </div>
      {cands.length === 0 && <Avis to="error">No hi ha candidatures carregades per a aquesta mesa.</Avis>}
      <ul className="overflow-hidden rounded-card border border-border bg-surface">
        {cands.map((c) => fila(c.id, c.sigles, c.propia))}
        {fila("BLANC", "En blanc")}
        {fila("NUL", "Nuls")}
      </ul>
      <div className="mt-12 flex items-center justify-between gap-8 rounded-small bg-surface px-12 py-8 text-[14px]">
        <span>Paperetes dubtoses o reclamades (només per a tu)</span>
        <div className="flex items-center gap-8">
          <button type="button" aria-label="Resta una dubtosa" onClick={() => desa({ ...r, dubtoses: Math.max(0, r.dubtoses - 1) })} className="flex h-[44px] w-[44px] items-center justify-center rounded-small border-2 border-border">
            <Minus size={16} aria-hidden="true" />
          </button>
          <span className="w-[32px] text-center text-[18px] font-bold tabular-nums">{r.dubtoses}</span>
          <button type="button" aria-label="Suma una dubtosa" onClick={() => desa({ ...r, dubtoses: r.dubtoses + 1 })} className="h-[44px] w-[52px] rounded-small border-2 border-brand text-[16px] font-bold text-brand">
            +1
          </button>
        </div>
      </div>
      {r.dubtoses > 0 && (
        <p className="mt-6 text-[13px] text-text-secondary">
          Recorda: les paperetes reclamades es conserven i s&apos;adjunten a l&apos;acta. <button type="button" className="font-semibold text-brand underline" onClick={() => navega("/papereta")}>És vàlida aquesta papereta?</button>
        </p>
      )}

      {resultat && (
        <div className="mt-12">
          {resultat.validacio.errors.length ? (
            <Avis to="avis" titol="Recompte desat amb observacions">
              {resultat.validacio.errors.map((e) => (
                <p key={e.id}>{e.missatge}</p>
              ))}
            </Avis>
          ) : (
            <Avis to="ok">Recompte desat a la coordinació.</Avis>
          )}
        </div>
      )}

      <div className="mt-16 flex flex-col gap-12">
        <BotoCamp ample icona={Send} carregant={enviant} disabled={total === 0} onClick={() => void envia()}>
          Envia el recompte
        </BotoCamp>
        <BotoCamp ample mida="lg" variant="secundari" onClick={() => navega("/acta")}>
          Passa a l&apos;acta
        </BotoCamp>
        <BotoCamp ample mida="md" variant="fantasma" icona={RotateCcw} onClick={() => setReinicia(true)} disabled={total === 0 && r.dubtoses === 0}>
          Torna a començar
        </BotoCamp>
      </div>
      <DialegConfirmacio obert={reinicia} titol="Esborrar el recompte?" confirma="Esborra'l" perill onCancella={() => setReinicia(false)} onConfirma={() => (setReinicia(false), desa(BUIT))}>
        Es posaran tots els comptadors a zero en aquest mòbil. El que ja hagis enviat no s&apos;esborra.
      </DialegConfirmacio>
    </>
  );
}
