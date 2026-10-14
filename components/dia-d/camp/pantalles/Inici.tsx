"use client";

/**
 * «La meva mesa» — pantalla d'inici de l'interventor/apoderat.
 */

import { useMemo } from "react";
import { Bell, BookOpen, Calculator, Camera, CheckCircle2, ChevronRight, Clock, HandHelping, Inbox, LogIn, Scale, Siren, UserX, Users, Vote } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_RUTES, type AvisCamp } from "@/lib/diad-contracte";
import { useCamp, useCua } from "../ContextCamp";
import { ContacteCoordinadors, useFaseActual, useItemsChecklist, useRellotge } from "../comuns";
import { fasesAmbCriticsPendents, progresPerFase, seguentPendent } from "../fases";
import { dataLlarga, dataLocal, fa, hora, nouClientId } from "../format";
import { EnllacCamp, navega } from "../navegacio";
import { Avis, BarraProgres, BotoCamp, BotoTargeta, Esquelet, EstatBuit, Etiqueta, Pill, Targeta, classeBoto } from "../ui";

export function Inici() {
  const { jo, assignacio, mesaIdx, triaMesa, checklist, mesaTreball, triaMesaTreball } = useCamp();
  const { items, encua } = useCua();
  const items_ = useItemsChecklist();
  const fase = useFaseActual();
  const ara = useRellotge();

  // Check-in: el del servidor o el darrer encuat
  const darrerCheckin = useMemo(() => {
    if (!assignacio) return null;
    const locals = items
      .filter((e) => e.tipus === "checkin" && e.ref?.assignacioId === assignacio.assignacioId)
      .map((e) => ({ tipus: (e.cos as { tipus: string }).tipus, at: (e.cos as { clientAt: string }).clientAt, pendent: e.estat !== "ENVIAT" }));
    const srv = assignacio.darrerCheckin ? [{ ...assignacio.darrerCheckin, pendent: false }] : [];
    return [...locals, ...srv].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0] ?? null;
  }, [assignacio, items]);

  const respostes = useMemo(() => Object.fromEntries(Object.entries(checklist).map(([k, v]) => [k, v.valor])), [checklist]);
  const progres = useMemo(() => progresPerFase(items_, respostes), [items_, respostes]);

  // Avisos sense confirmar (amaga els que ja s'han confirmat aquí)
  const confirmatsLocal = new Set(items.filter((e) => e.tipus === "avis-llegit" && (e.cos as { confirmat?: boolean })?.confirmat).map((e) => e.ref?.avisId));
  const avisosPendents = (jo?.avisos ?? []).filter((a) => !a.confirmatAt && !confirmatsLocal.has(a.id) && (a.requereixConfirmacio || a.tipus === "ALERTA"));

  if (!jo) return <EsqueletInici />;

  const eleccio = jo.eleccio;
  const confirmaAvis = (a: AvisCamp) =>
    void encua({ id: nouClientId("avis"), tipus: "avis-llegit", etiqueta: "Avís llegit", metode: "POST", url: DIAD_RUTES.public.avisLlegit(a.id), cos: { confirmat: true }, ref: { avisId: a.id }, fusio: `avis:${a.id}` });

  if (!jo.meses.length) {
    return (
      <div className="flex flex-col gap-16">
        <Capcalera />
        {jo.esCoordinador && (
          <BotoCamp ample icona={Inbox} onClick={() => navega("/coord")}>
            Obre la safata de coordinació
          </BotoCamp>
        )}
        <EstatBuit icona={UserX} titol="Encara no tens cap mesa assignada" text="Contacta amb el teu coordinador perquè t'assigni una mesa. Mentrestant, pots repassar la guia.">
          <EnllacCamp a="/guia" className={classeBoto("secundari", "lg", true)}>
            <BookOpen size={18} aria-hidden="true" />
            Què puc fer si…
          </EnllacCamp>
        </EstatBuit>
      </div>
    );
  }

  const a = assignacio!;
  const p = fase ? progres.find((x) => x.fase === fase) : null;
  const seguent = fase ? seguentPendent(items_, respostes, fase) : null;
  const endarrerides = fase ? fasesAmbCriticsPendents(progres, fase) : [];
  const dins = darrerCheckin && (darrerCheckin.tipus === "ARRIBADA" || darrerCheckin.tipus === "RELLEU");
  const diaD = eleccio.diesFins === 0;
  const horaControl = eleccio.horesAvanc.find((h) => !a.participacio.some((x) => x.hora === h) && dataLocal(ara) === eleccio.data.slice(0, 10) && h <= hora(ara)) ?? null;
  const ultimaParticipacio = a.participacio[a.participacio.length - 1];
  const actaEstat = a.actes[0]?.estat ?? null;

  return (
    <div className="flex flex-col gap-16">
      {/* Avisos de coordinació */}
      {avisosPendents.map((av) => (
        <div key={av.id} role={av.tipus === "ALERTA" ? "alert" : undefined} className={`rounded-card border p-14 ${av.tipus === "ALERTA" ? "border-red-200 bg-red-50" : "border-sky-200 bg-sky-50"}`}>
          <p className="flex items-center gap-6 text-[12px] font-bold uppercase tracking-[1px] text-text-secondary">
            <Bell size={14} aria-hidden="true" />
            {av.tipus === "ALERTA" ? "Alerta" : av.tipus === "INSTRUCCIO" ? "Instrucció" : "Avís"} · {fa(av.createdAt, ara)}
          </p>
          <p className="mt-6 whitespace-pre-line text-[15px] text-text-primary">{av.text}</p>
          <BotoCamp mida="lg" variant="secundari" className="mt-10" onClick={() => confirmaAvis(av)}>
            Entesos
          </BotoCamp>
        </div>
      ))}

      {/* Selector de mesa (si n'hi ha més d'una) */}
      {jo.meses.length > 1 && (
        <div role="tablist" aria-label="Les meves assignacions" className="flex gap-8 overflow-x-auto hide-scrollbar">
          {jo.meses.map((m, i) => (
            <button
              key={m.assignacioId}
              role="tab"
              aria-selected={i === mesaIdx}
              onClick={() => triaMesa(i)}
              className={`min-h-[44px] shrink-0 rounded-pill border-2 px-14 text-[14px] font-semibold ${i === mesaIdx ? "border-brand bg-brand-light text-brand" : "border-border bg-surface text-text-primary"}`}
            >
              {m.mesa ? `Mesa ${m.mesa.seccio}-${m.mesa.mesa}` : m.colegi?.nom ?? "Assignació"} · {DIAD_ETIQUETES.torn[m.torn]}
            </button>
          ))}
        </div>
      )}

      {/* Capçalera de la mesa */}
      <Targeta>
        <Etiqueta>
          {eleccio.nom} · {dataLlarga(`${eleccio.data}T12:00:00Z`)}
        </Etiqueta>
        <h1 className="mt-6 text-[20px] font-bold leading-tight text-text-primary">
          {a.colegi?.nom ?? a.mesa?.colegiNom ?? "Col·legi pendent"}
          {a.mesa ? ` · Mesa ${a.mesa.mesa}` : ""}
        </h1>
        <p className="mt-4 text-[14px] text-text-secondary">
          {[a.mesa?.municipiNom, a.mesa ? `Districte ${a.mesa.districte} · Secció ${a.mesa.seccio}` : null].filter(Boolean).join(" · ")}
        </p>
        {a.mesa && <p className="mt-2 font-mono text-[13px] text-text-secondary">{a.mesa.codi}</p>}
        {a.colegi?.adreca && <p className="mt-2 text-[13px] text-text-secondary">{a.colegi.adreca}</p>}
        <div className="mt-10 flex flex-wrap gap-6">
          <Pill to="marca">{DIAD_ETIQUETES.rol[a.rol]}</Pill>
          <Pill to="neutre" icona={Clock}>
            {DIAD_ETIQUETES.torn[a.torn]}
          </Pill>
          <Pill to={a.estatAcreditacio === "ACREDITADA" ? "ok" : a.estatAcreditacio === "REBUTJADA" || a.estatAcreditacio === "ANULLADA" ? "error" : "avis"}>
            {DIAD_ETIQUETES.estatAcreditacio[a.estatAcreditacio]}
          </Pill>
        </div>
      </Targeta>

      {a.elegibilitat?.avisos.length ? (
        <Avis titol="Revisa-ho abans del dia">
          <ul className="list-disc pl-16">
            {a.elegibilitat.avisos.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Avis>
      ) : null}

      {/* Apoderat: triar la mesa on actua */}
      {!a.mesa && a.mesesAccessibles.length > 0 && (
        <Targeta>
          <Etiqueta as="h2">Meses on pots actuar</Etiqueta>
          <p className="mt-4 text-[14px] text-text-secondary">Tria la mesa on ets ara: la checklist, l&apos;acta i les incidències s&apos;hi associaran.</p>
          <ul className="mt-10 grid grid-cols-2 gap-8">
            {a.mesesAccessibles.map((m) => {
              const sel = mesaTreball?.id === m.id;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    aria-pressed={sel}
                    onClick={() => triaMesaTreball(sel ? null : m.id)}
                    className={`flex min-h-[56px] w-full flex-col items-start justify-center rounded-small border-2 px-10 text-left ${sel ? "border-brand bg-brand-light" : "border-border bg-surface"}`}
                  >
                    <span className="font-mono text-[13px] font-semibold text-text-primary">{m.codi.split("-").slice(3).join("-")}</span>
                    <span className={`text-[12px] font-medium ${m.teInterventor ? "text-emerald-800" : "text-amber-800"}`}>{m.teInterventor ? "Amb interventor" : "Sense interventor"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Targeta>
      )}

      {/* Dia: abans, durant o després */}
      {eleccio.diesFins > 0 && (
        <Avis to="curs" icona={Clock} titol={eleccio.diesFins === 1 ? "Les eleccions són demà" : `Les eleccions són d'aquí a ${eleccio.diesFins} dies`}>
          Prepara&apos;t amb la checklist de preparació i repassa la guia. El dia de les eleccions arriba al col·legi a les 7:45.
        </Avis>
      )}

      {/* Check-in */}
      {(diaD || darrerCheckin) && (
        <Targeta className={dins ? "border-emerald-200" : ""}>
          {darrerCheckin ? (
            <div className="flex items-start gap-10">
              <CheckCircle2 size={22} className={dins ? "text-emerald-600" : "text-text-secondary"} aria-hidden="true" />
              <div className="flex-1">
                <p className="text-[16px] font-semibold text-text-primary">
                  {darrerCheckin.tipus === "SORTIDA" ? "Has marcat la sortida" : darrerCheckin.tipus === "ABSENT" ? "Has avisat que no hi pots anar" : "Ets a la mesa"} des de les {hora(darrerCheckin.at)}
                </p>
                {darrerCheckin.pendent && <p className="mt-2 text-[13px] font-medium text-indigo-800">Pendent d&apos;enviar</p>}
              </div>
              <EnllacCamp a="/checkin" className={classeBoto("fantasma", "md")}>
                Canvia
              </EnllacCamp>
            </div>
          ) : (
            <>
              <p className="text-[15px] text-text-primary">Quan arribis al col·legi, marca que hi ets: la coordinació sabrà que la mesa està coberta.</p>
              <BotoCamp ample icona={LogIn} className="mt-12" onClick={() => navega("/checkin")}>
                Fes el check-in
              </BotoCamp>
            </>
          )}
        </Targeta>
      )}

      {/* Fase actual i checklist */}
      {fase && (
        <Targeta>
          <Etiqueta as="h2">Fase actual · {DIAD_ETIQUETES.fase[fase]}</Etiqueta>
          {p ? (
            <>
              <div className="mt-10 flex items-center gap-10">
                <BarraProgres valor={p.percentatge} etiqueta={`Progrés de la fase ${DIAD_ETIQUETES.fase[fase]}`} className="flex-1" />
                <span className="text-[14px] font-semibold tabular-nums text-text-primary">
                  {p.fets} de {p.total}
                </span>
              </div>
              {p.no > 0 && <p className="mt-6 text-[13px] font-medium text-red-700">{p.no === 1 ? "1 punt marcat «No»" : `${p.no} punts marcats «No»`}</p>}
              {seguent && (
                <p className="mt-8 text-[14px] text-text-secondary">
                  <span className="font-semibold text-text-primary">Següent:</span> {seguent.text}
                </p>
              )}
            </>
          ) : (
            <p className="mt-6 text-[14px] text-text-secondary">Aquesta fase no té punts a revisar.</p>
          )}
          {endarrerides.length > 0 && (
            <p className="mt-8 text-[13px] font-medium text-amber-800">
              Queden punts crítics de: {endarrerides.map((x) => `${DIAD_ETIQUETES.fase[x.fase]} (${x.criticsPendents})`).join(", ")}
            </p>
          )}
          <BotoCamp ample className="mt-12" onClick={() => navega(`/checklist?fase=${fase}`)} disabled={!mesaTreball && fase !== "PREPARACIO"}>
            {p && p.fets > 0 ? "Continua la checklist" : "Obre la checklist"}
          </BotoCamp>
          {!mesaTreball && fase !== "PREPARACIO" && <p className="mt-6 text-[13px] text-amber-800">Tria primer la mesa on actues.</p>}
        </Targeta>
      )}

      {/* Accions ràpides */}
      <div className="grid grid-cols-2 gap-12">
        <BotoTargeta icona={Camera} onClick={() => navega("/acta")} detall={actaEstat ? `Acta: ${DIAD_ETIQUETES.estatActa[actaEstat]}` : "Foto i xifres de l'escrutini"}>
          Acta
        </BotoTargeta>
        <BotoTargeta icona={Siren} to="perill" onClick={() => navega("/incidencia/nova")} detall="Alguna cosa va malament a la mesa">
          Incidència
        </BotoTargeta>
        <BotoTargeta icona={HandHelping} to="marca" onClick={() => navega("/sollicitud/nova")} detall="Necessito algú o alguna cosa">
          Demana ajuda
        </BotoTargeta>
        <BotoTargeta
          icona={Inbox}
          onClick={() => navega("/sollicituds")}
          detall={
            jo.elements.respostesNoLlegides
              ? `${jo.elements.respostesNoLlegides} ${jo.elements.respostesNoLlegides === 1 ? "resposta nova" : "respostes noves"}`
              : `${jo.elements.sollicitudsObertes + jo.elements.incidenciesObertes} obertes`
          }
        >
          Les meves peticions
        </BotoTargeta>
      </div>

      {/* Participació i recompte */}
      {diaD && mesaTreball && (
        <Targeta>
          <div className="flex items-start gap-10">
            <Users size={20} className="mt-1 text-text-secondary" aria-hidden="true" />
            <div className="flex-1">
              <Etiqueta as="h2">Participació</Etiqueta>
              <p className="mt-4 text-[15px] text-text-primary">
                {horaControl ? `Toca enviar la participació de les ${horaControl}.` : ultimaParticipacio ? `Darrera: ${ultimaParticipacio.votants} votants a les ${ultimaParticipacio.hora}.` : "Enviaràs el nombre de votants a cada hora de control."}
              </p>
            </div>
          </div>
          <BotoCamp ample mida="lg" variant={horaControl ? "primari" : "secundari"} className="mt-10" onClick={() => navega("/participacio")}>
            {horaControl ? `Envia la participació de les ${horaControl}` : "Obre la participació"}
          </BotoCamp>
        </Targeta>
      )}
      {mesaTreball && (fase === "ESCRUTINI" || fase === "TANCAMENT" || fase === "ACTES") && (
        <BotoCamp ample variant="secundari" icona={Calculator} onClick={() => navega("/recompte")}>
          Recompte paral·lel (botonera)
        </BotoCamp>
      )}

      {/* Coordinació */}
      <Targeta>
        <Etiqueta as="h2" className="mb-10">
          Coordinació
        </Etiqueta>
        <ContacteCoordinadors coordinadors={a.coordinadors} missatge={mesaTreball ? `Mesa ${mesaTreball.codi}: ` : undefined} />
      </Targeta>

      {jo.esCoordinador && (
        <BotoCamp ample variant="secundari" icona={Inbox} onClick={() => navega("/coord")}>
          Safata de coordinació
        </BotoCamp>
      )}

      {/* Guia */}
      <nav aria-label="Ajuda legal" className="flex flex-col overflow-hidden rounded-card border border-border bg-surface">
        <EnllacCamp a="/guia" className="flex min-h-[56px] items-center gap-12 border-b border-border px-16 text-[15px] font-semibold text-text-primary hover:bg-background">
          <Scale size={20} className="text-text-secondary" aria-hidden="true" />
          <span className="flex-1">Què puc fer si…</span>
          <ChevronRight size={18} className="text-text-secondary" aria-hidden="true" />
        </EnllacCamp>
        <EnllacCamp a="/papereta" className="flex min-h-[56px] items-center gap-12 px-16 text-[15px] font-semibold text-text-primary hover:bg-background">
          <Vote size={20} className="text-text-secondary" aria-hidden="true" />
          <span className="flex-1">És vàlida aquesta papereta?</span>
          <ChevronRight size={18} className="text-text-secondary" aria-hidden="true" />
        </EnllacCamp>
      </nav>
    </div>
  );
}

function Capcalera() {
  const { jo } = useCamp();
  if (!jo) return null;
  return (
    <div>
      <Etiqueta>{jo.eleccio.nom}</Etiqueta>
      <h1 className="mt-4 text-[20px] font-bold text-text-primary">Hola, {jo.persona?.nom.split(" ")[0] ?? "coordinació"}</h1>
    </div>
  );
}

export function EsqueletInici() {
  return (
    <div aria-busy="true" aria-label="S'està carregant la teva mesa" className="flex flex-col gap-16">
      <div className="rounded-card border border-border bg-surface p-16">
        <Esquelet className="h-[12px] w-1/2" />
        <Esquelet className="mt-10 h-[24px] w-3/4" />
        <Esquelet className="mt-8 h-[14px] w-2/3" />
      </div>
      <div className="rounded-card border border-border bg-surface p-16">
        <Esquelet className="h-[12px] w-1/3" />
        <Esquelet className="mt-12 h-[10px] w-full" />
        <Esquelet className="mt-12 h-[56px] w-full" />
      </div>
      <div className="grid grid-cols-2 gap-12">
        <Esquelet className="h-[88px]" />
        <Esquelet className="h-[88px]" />
        <Esquelet className="h-[88px]" />
        <Esquelet className="h-[88px]" />
      </div>
    </div>
  );
}
