"use client";

/**
 * Accions de triatge del coordinador sobre una incidència o sol·licitud (prendre, estat,
 * prioritat, gravetat, escalar, retornar, convertir, marques). Amb connexió van directes amb
 * `versio` (concurrència optimista: si algú altre l'ha canviat, es mostra la versió nova);
 * sense connexió, s'encuen sense versió.
 */

import { useCallback, useState } from "react";
import { ArrowDownCircle, ArrowUpCircle, CheckCircle2, Flag, Hand, Navigation, XCircle } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type AccioCuaResposta, type ConflicteError, type ElementCua, type EstatTriatge, type Gravetat, type Prioritat } from "@/lib/diad-contracte";
import type { AccioCua } from "@/lib/diad-schemas";
import { transicionsValides } from "@/lib/diad-core";
import { INCIDENCIES_RAPIDES } from "@/lib/diad-incidencies";
import { api, ErrorApi, missatgeError } from "../../api";
import { useCua } from "../../ContextCamp";
import { nouClientId } from "../../format";
import { BotoCamp, FullInferior, useAvisos } from "../../ui";

/** El triatge ha canviat de debò (estat, responsable, nivell, prioritat o gravetat)? */
function canviSubstancial(a: ElementCua, b: ElementCua): boolean {
  return a.estat !== b.estat || (a.assignadaA?.id ?? null) !== (b.assignadaA?.id ?? null) || a.nivellActual !== b.nivellActual || a.prioritat !== b.prioritat || a.gravetat !== b.gravetat;
}

const ENTITAT = (el: Pick<ElementCua, "kind">) => (el.kind === "INCIDENCIA" ? "incidencia" : "sollicitud") as "incidencia" | "sollicitud";

export function useAccioCoord(onActualitzat: (el: ElementCua) => void) {
  const { encua } = useCua();
  const { avisa } = useAvisos();
  const [enCurs, setEnCurs] = useState(false);

  const executa = useCallback(
    async (el0: ElementCua, accio: AccioCua, missatgeOk?: string): Promise<boolean> => {
      setEnCurs(true);
      let el = el0;
      let reintent = false;
      try {
        for (;;) {
          try {
            const r = await api<AccioCuaResposta>(DIAD_RUTES.public.coordElement(ENTITAT(el), el.id), { metode: "PATCH", cos: { ...accio, versio: el.versio } });
            onActualitzat(r.element);
            if (missatgeOk) avisa(missatgeOk, { to: "ok" });
            return true;
          } catch (e) {
            if (e instanceof ErrorApi && e.code === "CONFLICTE") {
              const c = e.cos as ConflicteError;
              // Un missatge nou al fil també canvia la versió: si res del que decideix el triatge ha
              // canviat, l'acció continua tenint sentit i es repeteix una vegada amb la versió nova.
              if (c?.element && !reintent && !canviSubstancial(el, c.element)) {
                el = c.element;
                reintent = true;
                continue;
              }
              if (c?.element) onActualitzat(c.element);
              avisa("Aquest element ha canviat mentrestant. Revisa'l i torna-ho a provar.", { to: "error", durada: 7000 });
              return false;
            }
            if (e instanceof ErrorApi && e.status === 0) {
              // Sense connexió: a la cua, sense versió (s'aplicarà sobre l'estat que hi hagi)
              const { versio: _v, ...sense } = accio as AccioCua & { versio?: string };
              void _v;
              await encua({ id: nouClientId("tri"), tipus: "triatge", etiqueta: `Triatge · ${el.titol.slice(0, 40)}`, metode: "PATCH", url: DIAD_RUTES.public.coordElement(ENTITAT(el), el.id), cos: sense, ref: { element: el.id } });
              avisa("Sense connexió: l'acció s'enviarà quan n'hi hagi.", { to: "local" });
              return true;
            }
            avisa(missatgeError(e), { to: "error", durada: 7000 });
            return false;
          }
        }
      } finally {
        setEnCurs(false);
      }
    },
    [avisa, encua, onActualitzat]
  );

  return { executa, enCurs };
}

const MOTIUS: { v: "DECISIO_SUPERIOR" | "JURIDIC" | "FORA_AMBIT" | "ALTRES"; t: string }[] = [
  { v: "DECISIO_SUPERIOR", t: "Necessito decisió superior" },
  { v: "JURIDIC", t: "Requereix assessor jurídic" },
  { v: "FORA_AMBIT", t: "Fora del meu àmbit" },
  { v: "ALTRES", t: "Altres" },
];

const ESTAT_TEXT: Record<EstatTriatge, string> = { OBERTA: "Torna a nova", PRESA: "Assignada", EN_CURS: "En gestió", RESOLTA: "Resol", CANCELLADA: "Cancel·la", DESCARTADA: "No es pot atendre" };

type Mode = null | "estat-nota" | "escala" | "retorna" | "converteix";

/** Full d'accions (⋯) d'un element. */
export function FullAccions({ el, obert, onTanca, onActualitzat }: { el: ElementCua; obert: boolean; onTanca: () => void; onActualitzat: (el: ElementCua) => void }) {
  const { executa, enCurs } = useAccioCoord(onActualitzat);
  const [mode, setMode] = useState<Mode>(null);
  const [estatDesti, setEstatDesti] = useState<EstatTriatge | null>(null);
  const [nota, setNota] = useState("");
  const [motiu, setMotiu] = useState<(typeof MOTIUS)[number]["v"] | null>(null);
  const tanca = () => {
    setMode(null);
    setNota("");
    setMotiu(null);
    setEstatDesti(null);
    onTanca();
  };
  const fes = async (a: AccioCua, ok: string) => {
    if (await executa(el, a, ok)) tanca();
  };
  const estats = transicionsValides(el.estat).filter((e) => e !== el.estat && e !== "CANCELLADA");

  return (
    <FullInferior obert={obert} onTanca={tanca} titol={mode === "escala" ? "Escala" : mode === "estat-nota" ? (estatDesti === "RESOLTA" ? "Resol" : "No es pot atendre") : mode === "retorna" ? "Retorna" : mode === "converteix" ? "Converteix en incidència" : "Accions"}>
      {!el.permisos.actuar && <p className="mb-12 text-[14px] text-amber-800">Aquest element és fora del teu nivell: només pots respondre.</p>}
      {mode === null && el.permisos.actuar && (
        <div className="flex flex-col gap-16">
          {!el.assignadaA && (
            <BotoCamp ample icona={Hand} carregant={enCurs} onClick={() => void fes({ accio: "prendre" }, "Te l'has assignat")}>
              Assigna&apos;m
            </BotoCamp>
          )}
          {estats.length > 0 && (
            <section>
              <p className="mb-8 text-[14px] font-semibold text-text-primary">Estat</p>
              <div className="grid grid-cols-2 gap-8">
                {estats.map((e) => (
                  <BotoCamp
                    key={e}
                    mida="lg"
                    variant={e === "RESOLTA" ? "exit" : e === "DESCARTADA" ? "perillSuau" : "secundari"}
                    icona={e === "RESOLTA" ? CheckCircle2 : e === "DESCARTADA" ? XCircle : e === "EN_CURS" ? Navigation : undefined}
                    onClick={() => {
                      if (e === "RESOLTA" || e === "DESCARTADA") {
                        setEstatDesti(e);
                        setMode("estat-nota");
                      } else void fes({ accio: "estat", estat: e }, `Estat: ${DIAD_ETIQUETES.estatTriatge[e]}`);
                    }}
                  >
                    {ESTAT_TEXT[e]}
                  </BotoCamp>
                ))}
              </div>
            </section>
          )}
          <section>
            <p className="mb-8 text-[14px] font-semibold text-text-primary">Prioritat</p>
            <div className="grid grid-cols-4 gap-6">
              {(["BAIXA", "NORMAL", "ALTA", "URGENT"] as Prioritat[]).map((p) => (
                <button key={p} type="button" aria-pressed={el.prioritat === p} disabled={enCurs} onClick={() => el.prioritat !== p && void fes({ accio: "prioritat", prioritat: p }, `Prioritat: ${DIAD_ETIQUETES.prioritat[p]}`)} className={`min-h-[44px] rounded-small border-2 text-[13px] font-semibold ${el.prioritat === p ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                  {DIAD_ETIQUETES.prioritat[p]}
                </button>
              ))}
            </div>
          </section>
          {el.kind === "INCIDENCIA" && (
            <>
              <section>
                <p className="mb-8 text-[14px] font-semibold text-text-primary">Gravetat</p>
                <div className="grid grid-cols-2 gap-6 min-[420px]:grid-cols-4">
                  {(["BAIXA", "MITJANA", "ALTA", "CRITICA"] as Gravetat[]).map((g) => (
                    <button key={g} type="button" aria-pressed={el.gravetat === g} disabled={enCurs} onClick={() => el.gravetat !== g && void fes({ accio: "gravetat", gravetat: g }, `Gravetat: ${DIAD_ETIQUETES.gravetat[g]}`)} className={`min-h-[44px] rounded-small border-2 text-[13px] font-semibold ${el.gravetat === g ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                      {DIAD_ETIQUETES.gravetat[g]}
                    </button>
                  ))}
                </div>
              </section>
              <section>
                <p className="mb-8 text-[14px] font-semibold text-text-primary">Constància</p>
                <div className="flex flex-col gap-6">
                  {(
                    [
                      ["protestaFormulada", "Protesta formulada"],
                      ["consignadaActa", "Consta a l'acta de sessió"],
                      ["reclamacioJE", "Reclamació a la Junta Electoral"],
                    ] as const
                  ).map(([k, t]) => (
                    <label key={k} className="flex min-h-[48px] items-center gap-12 rounded-small border-2 border-border px-12">
                      <input type="checkbox" checked={!!el[k]} disabled={enCurs} onChange={(e) => void executa(el, { accio: "marques", [k]: e.target.checked }, "Desat")} className="h-[22px] w-[22px] accent-[#0f4c81]" />
                      <span className="text-[15px]">{t}</span>
                    </label>
                  ))}
                </div>
              </section>
            </>
          )}
          <div className="grid grid-cols-2 gap-8">
            <BotoCamp mida="lg" variant="secundari" icona={ArrowUpCircle} onClick={() => setMode("escala")}>
              Escala
            </BotoCamp>
            {el.permisos.retornar && (
              <BotoCamp mida="lg" variant="secundari" icona={ArrowDownCircle} onClick={() => setMode("retorna")}>
                Retorna avall
              </BotoCamp>
            )}
            {el.kind === "SOLLICITUD" && !el.incidenciaId && (
              <BotoCamp mida="lg" variant="secundari" icona={Flag} onClick={() => setMode("converteix")}>
                En incidència
              </BotoCamp>
            )}
          </div>
        </div>
      )}

      {mode === "estat-nota" && estatDesti && (
        <form
          className="flex flex-col gap-12"
          onSubmit={(e) => {
            e.preventDefault();
            if (nota.trim()) void fes({ accio: "estat", estat: estatDesti, nota: nota.trim() }, estatDesti === "RESOLTA" ? "Marcada com a resolta" : "Marcada com a no atesa");
          }}
        >
          <label htmlFor="nota-estat" className="text-[15px] font-semibold text-text-primary">
            {estatDesti === "RESOLTA" ? "Què s'ha fet?" : "Per què no es pot atendre?"}
          </label>
          <p className="-mt-8 text-[13px] text-text-secondary">L&apos;interventor rebrà aquesta nota.</p>
          <textarea id="nota-estat" data-autofocus value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={1000} className="rounded-small border-2 border-text-secondary/40 p-10 text-[16px] focus:border-brand focus:outline-none" />
          <BotoCamp type="submit" ample variant={estatDesti === "RESOLTA" ? "exit" : "perill"} carregant={enCurs} disabled={!nota.trim()}>
            {estatDesti === "RESOLTA" ? "Marca-la com a resolta" : "Marca-la com a no atesa"}
          </BotoCamp>
          <BotoCamp mida="lg" variant="fantasma" onClick={() => setMode(null)}>
            Torna
          </BotoCamp>
        </form>
      )}

      {(mode === "escala" || mode === "retorna") && (
        <form
          className="flex flex-col gap-12"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "escala" && motiu) void fes({ accio: "escalar", motiu, ...(nota.trim() ? { nota: nota.trim() } : {}) }, "Escalada al nivell superior");
            if (mode === "retorna") void fes({ accio: "retornar", ...(nota.trim() ? { nota: nota.trim() } : {}) }, "Retornada al nivell inferior");
          }}
        >
          <p className="text-[15px] text-text-primary">
            {mode === "escala"
              ? `S'escalarà des de ${DIAD_ETIQUETES.nivell[el.nivellActual].toLowerCase()} al nivell superior de coordinació. Continuaràs veient-la.`
              : `Tornarà al nivell inferior perquè la gestionin més a prop.`}
          </p>
          {mode === "escala" && (
            <fieldset>
              <legend className="mb-8 text-[14px] font-semibold text-text-primary">Motiu</legend>
              <div className="flex flex-col gap-8">
                {MOTIUS.map((m) => (
                  <button key={m.v} type="button" aria-pressed={motiu === m.v} onClick={() => setMotiu(m.v)} className={`min-h-[48px] rounded-small border-2 px-12 text-left text-[15px] font-medium ${motiu === m.v ? "border-brand bg-brand-light text-brand" : "border-border bg-surface"}`}>
                    {m.t}
                  </button>
                ))}
              </div>
            </fieldset>
          )}
          <label htmlFor="nota-esc" className="text-[14px] font-semibold text-text-primary">
            Nota interna (opcional)
          </label>
          <textarea id="nota-esc" value={nota} onChange={(e) => setNota(e.target.value)} rows={2} maxLength={1000} className="rounded-small border-2 border-text-secondary/40 p-10 text-[16px] focus:border-brand focus:outline-none" />
          <BotoCamp type="submit" ample carregant={enCurs} disabled={mode === "escala" && !motiu}>
            {mode === "escala" ? "Escala-la" : "Retorna-la"}
          </BotoCamp>
          <BotoCamp mida="lg" variant="fantasma" onClick={() => setMode(null)}>
            Torna
          </BotoCamp>
        </form>
      )}

      {mode === "converteix" && (
        <div className="flex flex-col gap-8">
          <p className="text-[14px] text-text-secondary">La sol·licitud es tancarà i es crearà una incidència amb el mateix lloc i descripció.</p>
          {INCIDENCIES_RAPIDES.map((r) => (
            <BotoCamp key={r.codi} mida="lg" variant="secundari" className="justify-start text-left" carregant={enCurs} onClick={() => void fes({ accio: "convertir", codi: r.codi }, "Convertida en incidència")}>
              {r.etiqueta}
            </BotoCamp>
          ))}
          <BotoCamp mida="lg" variant="fantasma" onClick={() => setMode(null)}>
            Torna
          </BotoCamp>
        </div>
      )}
    </FullInferior>
  );
}
