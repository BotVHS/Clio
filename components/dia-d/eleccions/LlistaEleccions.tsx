"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, ClipboardCheck, Clock, Plus, ShieldCheck } from "lucide-react";
import { DIAD_ENUMS, DIAD_RUTES, type EleccioDetall, type EleccioResum, type EleccionsResposta, type TipusEleccio } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { diadFetch, missatgeError } from "../api";
import { E, TO_ELECCIO } from "../etiquetes";
import { diesFins, fmtDataLlarga, textDiesFins } from "../format";
import { Camp, Dialeg, InputHora, EsqueletLlista, EstatBuit, EstatError, Etiqueta, Interruptor, StatusPill } from "../ui";

const CLAU = ["diad", "eleccions"] as const;

export function LlistaEleccions({ potCrear }: { potCrear: boolean }) {
  const q = useQuery({ queryKey: CLAU, queryFn: () => diadFetch<EleccionsResposta>(DIAD_RUTES.eleccions) });
  const [nova, setNova] = useState(false);
  const items = q.data?.items ?? [];
  const actuals = items.filter((e) => e.estat !== "TANCADA" && e.estat !== "ARXIVADA");
  const anteriors = items.filter((e) => e.estat === "TANCADA" || e.estat === "ARXIVADA");

  return (
    <div className="space-y-20">
      <div className="flex flex-col gap-12 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-12 min-w-0">
          <div className="w-[40px] h-[40px] rounded-card bg-brand shadow-card flex items-center justify-center shrink-0" aria-hidden="true">
            <ClipboardCheck size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <p className="text-[10px] font-bold tracking-[1.5px] uppercase text-text-secondary">Interventors i apoderats</p>
            <h1 className="text-[20px] font-bold tracking-tight text-text-primary leading-tight">Dia D</h1>
          </div>
        </div>
        {potCrear && (
          <Button onClick={() => setNova(true)}>
            <Plus size={15} aria-hidden="true" /> Nova elecció
          </Button>
        )}
      </div>

      <p className="text-[13px] text-text-secondary max-w-[760px] leading-relaxed">
        Prepara la cobertura de les meses (col·legis, persones, coordinadors i acreditacions) i segueix la jornada electoral des del war room: incidències, actes,
        recompte paral·lel i resultats. Les dades personals es tracten com a categoria especial (art. 9 RGPD): només les imprescindibles i amb accés restringit.
      </p>

      {q.isLoading ? (
        <EsqueletLlista files={3} alcada="h-[88px]" etiqueta="Carregant les eleccions…" />
      ) : q.isError ? (
        <EstatError error={q.error} onRetry={() => q.refetch()} />
      ) : items.length === 0 ? (
        <div className="bg-surface border border-border rounded-card shadow-card">
          <EstatBuit
            icona={CalendarDays}
            titol="Encara no hi ha cap elecció configurada"
            text={potCrear ? "Crea la primera elecció per començar a preparar el Dia D: després podràs importar col·legis, meses i persones." : "Quan algú amb permís de configuració creï una elecció, apareixerà aquí."}
            accio={
              potCrear ? (
                <Button onClick={() => setNova(true)}>
                  <Plus size={15} aria-hidden="true" /> Crea la primera elecció
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-20">
          {actuals.length > 0 && <Grup titol="En preparació i en curs" items={actuals} />}
          {anteriors.length > 0 && <Grup titol="Anteriors" items={anteriors} />}
        </div>
      )}

      {potCrear && <FormNovaEleccio obert={nova} onTanca={() => setNova(false)} />}
    </div>
  );
}

function Grup({ titol, items }: { titol: string; items: EleccioResum[] }) {
  return (
    <section className="space-y-8">
      <Etiqueta as="h2">{titol}</Etiqueta>
      <ul className="grid gap-10 md:grid-cols-2 xl:grid-cols-3">
        {items.map((e) => (
          <li key={e.id}>
            <TargetaEleccio e={e} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function TargetaEleccio({ e }: { e: EleccioResum }) {
  const dies = diesFins(e.data);
  const directe = e.estat === "ACTIVA" || e.estat === "ESCRUTINI";
  const desti = directe ? `/dia-d/${e.id}/war-room` : `/dia-d/${e.id}`;
  return (
    <Link
      href={desti}
      className="group flex flex-col gap-10 h-full bg-surface border border-border rounded-card p-16 shadow-card transition-all hover:border-text-tertiary hover:shadow-card-hover"
    >
      <div className="flex items-start justify-between gap-8">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-text-secondary">{E.tipusEleccio[e.tipus]}</p>
          <p className="text-[15px] font-semibold text-text-primary leading-snug">{e.nom}</p>
        </div>
        <ChevronRight size={16} className="text-text-tertiary group-hover:text-text-primary shrink-0 mt-2" aria-hidden="true" />
      </div>
      <p className="text-[12px] text-text-secondary first-letter:uppercase">
        {fmtDataLlarga(e.data)}
        {e.ambitDescripcio ? ` · ${e.ambitDescripcio}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-6 mt-auto">
        <StatusPill to={TO_ELECCIO[e.estat]}>{E.estatEleccio[e.estat]}</StatusPill>
        {e.estat === "PREPARACIO" && (
          <StatusPill to={dies >= 0 && dies <= 3 ? "avis" : "neutre"} icona={Clock}>
            {textDiesFins(dies)}
          </StatusPill>
        )}
        <span className="text-[11px] text-text-secondary tabular-nums">
          Meses obertes {e.horaObertura}–{e.horaTancament}
        </span>
      </div>
    </Link>
  );
}

const HORES = /^([01]\d|2[0-3]):[0-5]\d$/;

function FormNovaEleccio({ obert, onTanca }: { obert: boolean; onTanca: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [tipus, setTipus] = useState<TipusEleccio>("MUNICIPALS");
  const [nom, setNom] = useState("");
  const [data, setData] = useState("");
  const [ambit, setAmbit] = useState("");
  const [obertura, setObertura] = useState("09:00");
  const [tancament, setTancament] = useState("20:00");
  const [iaExterna, setIaExterna] = useState(false);
  const [intent, setIntent] = useState(false);

  const nomSuggerit = `${E.tipusEleccio[tipus]}${data ? ` ${data.slice(0, 4)}` : ""}`;
  const errors = {
    data: !data ? "Indica la data de la votació" : null,
    obertura: !HORES.test(obertura) ? "Hora de 24 h (p. ex. 09:00)" : null,
    tancament: !HORES.test(tancament) ? "Hora de 24 h (p. ex. 09:00)" : tancament <= obertura ? "Ha de ser posterior a l'obertura" : null,
  };
  const valid = !Object.values(errors).some(Boolean);

  const m = useMutation({
    mutationFn: () =>
      diadFetch<EleccioDetall>(DIAD_RUTES.eleccions, {
        method: "POST",
        json: { nom: nom.trim() || nomSuggerit, tipus, data, ambitDescripcio: ambit.trim() || null, horaObertura: obertura, horaTancament: tancament, iaPermetExterna: iaExterna },
      }),
    onSuccess: (e) => {
      qc.invalidateQueries({ queryKey: CLAU });
      onTanca();
      router.push(`/dia-d/${e.id}`);
    },
  });

  const envia = () => {
    setIntent(true);
    if (valid) m.mutate();
  };

  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Nova elecció"
      descripcio="El calendari legal (terminis de nomenament, T-3, escrutini general) es calcula automàticament a partir de la data i del tipus."
      peu={
        <>
          <Button variant="secondary" onClick={onTanca} disabled={m.isPending}>
            Cancel·la
          </Button>
          <Button onClick={envia} loading={m.isPending}>
            Crea l&apos;elecció
          </Button>
        </>
      }
    >
      <form
        className="space-y-14"
        onSubmit={(ev) => {
          ev.preventDefault();
          envia();
        }}
      >
        <Camp etiqueta="Tipus d'elecció" obligatori>
          {(p) => (
            <select {...p} value={tipus} onChange={(e) => setTipus(e.target.value as TipusEleccio)} data-autofocus>
              {DIAD_ENUMS.tipusEleccio.map((t) => (
                <option key={t} value={t}>
                  {E.tipusEleccio[t]}
                </option>
              ))}
            </select>
          )}
        </Camp>
        <Camp etiqueta="Data de la votació" obligatori error={intent ? errors.data : null} ajuda={data ? fmtDataLlarga(data) : undefined}>
          {(p) => <input {...p} type="date" value={data} onChange={(e) => setData(e.target.value)} />}
        </Camp>
        <Camp etiqueta="Nom" ajuda={`Si el deixes buit: «${nomSuggerit}»`}>
          {(p) => <input {...p} value={nom} maxLength={160} onChange={(e) => setNom(e.target.value)} placeholder={nomSuggerit} />}
        </Camp>
        <Camp etiqueta="Àmbit" ajuda="Opcional. Per exemple: «Tot Catalunya» o «Vallès Occidental».">
          {(p) => <input {...p} value={ambit} maxLength={300} onChange={(e) => setAmbit(e.target.value)} />}
        </Camp>
        <div className="grid grid-cols-2 gap-12">
          <Camp etiqueta="Obertura" error={intent ? errors.obertura : null}>
            {(p) => <InputHora {...p} value={obertura} onChange={setObertura} />}
          </Camp>
          <Camp etiqueta="Tancament" error={intent ? errors.tancament : null}>
            {(p) => <InputHora {...p} value={tancament} onChange={setTancament} />}
          </Camp>
        </div>
        <div className="rounded-small border border-border p-12">
          <Interruptor
            actiu={iaExterna}
            onChange={setIaExterna}
            etiqueta="Permetre IA externa per llegir les actes"
            descripcio="Per defecte la lectura de les actes es fa amb el model local. Activar-ho envia les fotos a un proveïdor extern: queda auditat i es pot canviar més endavant."
          />
        </div>
        <p className="flex items-start gap-6 text-[12px] text-text-secondary">
          <ShieldCheck size={13} className="shrink-0 mt-[2px] text-text-tertiary" aria-hidden="true" />
          Les dades personals es purgaran per defecte 90 dies després de la votació (configurable).
        </p>
        {m.isError && <p role="alert" className="text-[12px] font-medium text-red-700">{missatgeError(m.error)}</p>}
        <button type="submit" className="sr-only">
          Crea l&apos;elecció
        </button>
      </form>
    </Dialeg>
  );
}
