"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUp, Inbox, Keyboard, Search, Siren } from "lucide-react";
import { DIAD_ENUMS, type ElementCua, type Gravetat, type KindElement } from "@/lib/diad-contracte";
import { useDiaD } from "../DiaDContext";
import { E } from "../etiquetes";
import { fmtMinuts, fmtNum, plural } from "../format";
import { Avis, BarraProgres, CapcaleraPagina, Dialeg, EsqueletLlista, EstatBuit, EstatError, Segmentat, SensePermis, classeControl, useAra } from "../ui";
import { FilaElement, llocElement, useCua, type VistaCua } from "./comu";
import { DialegEscala, DialegResol } from "./dialegs";
import { Fitxa } from "./Fitxa";

type Vista = "totes" | "meves" | "sense-assignar" | "vencudes" | "escalades" | "resoltes";
type FiltreKind = "TOT" | KindElement;

export function Safata() {
  const { can, nomMunicipi } = useDiaD();
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const ara = useAra(30_000);
  const [vista, setVista] = useState<Vista>("totes");
  const [kind, setKind] = useState<FiltreKind>("TOT");
  const [gravetat, setGravetat] = useState<Gravetat | "">("");
  const [text, setText] = useState("");
  const [dialeg, setDialeg] = useState<{ tipus: "resol" | "escala"; el: ElementCua } | null>(null);
  const [ajuda, setAjuda] = useState(false);
  const permis = can("diad.incidencies") || can("diad.warroom");
  const vistaServidor: VistaCua = vista === "meves" ? "meves" : vista === "resoltes" ? "resoltes" : "totes";
  const qTotes = useCua("totes", { enabled: permis });
  const qVista = useCua(vistaServidor, { enabled: permis && vistaServidor !== "totes" });
  const q = vistaServidor === "totes" ? qTotes : qVista;

  // Selecció a la URL (?el=KIND:id) per poder-la enllaçar
  const sel = sp.get("el");
  const [selKind, selId] = sel ? (sel.split(":") as [KindElement, string]) : [null, null];
  const tria = useCallback(
    (el: { kind: KindElement; id: string } | null) => {
      const p = new URLSearchParams(sp.toString());
      if (el) p.set("el", `${el.kind}:${el.id}`);
      else p.delete("el");
      router.replace(`${pathname}${p.toString() ? `?${p}` : ""}`, { scroll: false });
    },
    [sp, router, pathname]
  );

  // Elements nous (ressalt 2 s) i anunci per a lectors de pantalla dels crítics/urgents
  const vistos = useRef<Set<string> | null>(null);
  const [nous, setNous] = useState<Set<string>>(new Set());
  const [anunci, setAnunci] = useState("");
  const [pendentsDalt, setPendentsDalt] = useState(0);
  const llistaRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const items = qTotes.data?.items;
    if (!items) return;
    if (!vistos.current) {
      vistos.current = new Set(items.map((i) => `${i.kind}:${i.id}`));
      return;
    }
    const arribats = items.filter((i) => !vistos.current!.has(`${i.kind}:${i.id}`));
    if (!arribats.length) return;
    arribats.forEach((i) => vistos.current!.add(`${i.kind}:${i.id}`));
    setNous(new Set(arribats.map((i) => `${i.kind}:${i.id}`)));
    const greus = arribats.filter((i) => i.gravetat === "CRITICA" || i.prioritat === "URGENT");
    if (greus.length) setAnunci(`${greus.length === 1 ? "Nou element" : `${greus.length} elements nous`} urgent: ${greus[0].titol} a ${nomMunicipi(greus[0].municipiIne)}`);
    if ((llistaRef.current?.scrollTop ?? 0) > 80) setPendentsDalt((n) => n + arribats.length);
    const t = window.setTimeout(() => setNous(new Set()), 2000);
    return () => window.clearTimeout(t);
  }, [qTotes.data, nomMunicipi]);

  const items = useMemo(() => {
    let l = q.data?.items ?? [];
    if (vista === "sense-assignar") l = l.filter((i) => !i.assignadaA);
    if (vista === "vencudes") l = l.filter((i) => i.sla.vencut);
    if (vista === "escalades") l = l.filter((i) => i.escalats > 0);
    if (kind !== "TOT") l = l.filter((i) => i.kind === kind);
    if (gravetat) l = l.filter((i) => i.gravetat === gravetat);
    const t = text.trim().toLowerCase();
    if (t) l = l.filter((i) => `${i.titol} ${llocElement(i, nomMunicipi)} ${i.creadaPer?.nom ?? ""} ${i.assignadaA?.nom ?? ""}`.toLowerCase().includes(t));
    return [...l].sort((a, b) => b.puntuacio - a.puntuacio);
  }, [q.data, vista, kind, gravetat, text, nomMunicipi]);

  // Dreceres: J/K moure, A assigna'm, R resol, E escala, ? ajuda
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const i = items.findIndex((x) => x.kind === selKind && x.id === selId);
      if (e.key === "j" || e.key === "k") {
        e.preventDefault();
        const n = e.key === "j" ? Math.min(i + 1, items.length - 1) : Math.max(i - 1, 0);
        if (items[n]) tria(items[n]);
      } else if (e.key === "?") setAjuda(true);
      else if (i >= 0 && (e.key === "r" || e.key === "e") && items[i].permisos.actuar) setDialeg({ tipus: e.key === "r" ? "resol" : "escala", el: items[i] });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selKind, selId, tria]);

  if (!permis) return <SensePermis text="Cal el permís «Incidències i sol·licituds» o «War room»." />;
  const resum = qTotes.data?.resum;
  const pctResoltes = resum ? (resum.resoltesAvui / Math.max(1, resum.resoltesAvui + resum.obertes)) * 100 : 0;

  return (
    <div className="space-y-14">
      <p className="sr-only" aria-live="polite">
        {anunci}
      </p>
      <CapcaleraPagina
        titol="Incidències i sol·licituds"
        icona={Siren}
        descripcio="Safata unificada ordenada per urgència i temps d'espera respecte del SLA. S'actualitza sola cada pocs segons."
        accions={
          <button type="button" onClick={() => setAjuda(true)} className="hidden lg:inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] text-text-secondary hover:text-text-primary">
            <Keyboard size={13} aria-hidden="true" /> Dreceres
          </button>
        }
      />

      {resum && (
        <dl className="grid grid-cols-3 md:grid-cols-5 gap-8 sm:gap-10">
          {(
            [
              ["Obertes", fmtNum(resum.obertes), null],
              ["Vençudes", fmtNum(resum.vencudes), resum.vencudes > 0 ? "text-red-700" : null],
              ["Sense assignar", fmtNum(resum.senseAssignar), resum.senseAssignar > 0 ? "text-amber-800" : null],
              ["1a resposta (mitjana)", resum.tempsMitjaPrimeraRespostaMin != null ? fmtMinuts(resum.tempsMitjaPrimeraRespostaMin) : "—", null],
            ] as const
          ).map(([k, v, c]) => (
            <div key={k} className="bg-surface border border-border rounded-card shadow-card px-12 py-10">
              <dt className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{k}</dt>
              <dd className={`mt-2 text-[22px] font-bold tabular-nums ${c ?? "text-text-primary"}`}>{v}</dd>
            </div>
          ))}
          <div className="bg-surface border border-border rounded-card shadow-card px-12 py-10 col-span-2 md:col-span-1">
            <dt className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">Resoltes avui</dt>
            <dd className="mt-2 text-[22px] font-bold tabular-nums text-text-primary">{fmtNum(resum.resoltesAvui)}</dd>
            <BarraProgres valor={pctResoltes} etiqueta="Proporció resolta avui" to="ok" alcada="h-[4px]" className="mt-4" />
          </div>
        </dl>
      )}

      <div className="flex flex-col gap-10">
        <div className="overflow-x-auto hide-scrollbar -mx-16 px-16 sm:mx-0 sm:px-0">
          <Segmentat<Vista>
            etiqueta="Vista"
            valor={vista}
            onChange={setVista}
            opcions={[
              { valor: "totes", text: "Totes", comptador: resum?.obertes ?? null },
              { valor: "meves", text: "Meves", comptador: resum?.meves ?? null },
              { valor: "sense-assignar", text: "Sense assignar", comptador: resum?.senseAssignar ?? null },
              { valor: "vencudes", text: "Vençudes", comptador: resum?.vencudes ?? null },
              { valor: "escalades", text: "Escalades", comptador: resum?.escalades ?? null },
              { valor: "resoltes", text: "Resoltes" },
            ]}
          />
        </div>
        <div className="flex flex-col gap-8 sm:flex-row sm:items-center">
          <Segmentat<FiltreKind>
            etiqueta="Tipus"
            valor={kind}
            onChange={setKind}
            mida="sm"
            opcions={[
              { valor: "TOT", text: "Tot" },
              { valor: "INCIDENCIA", text: "Incidències" },
              { valor: "SOLLICITUD", text: "Sol·licituds" },
            ]}
          />
          <label htmlFor="f-grav" className="sr-only">
            Gravetat
          </label>
          <select id="f-grav" value={gravetat} onChange={(e) => setGravetat(e.target.value as Gravetat | "")} className={`${classeControl} sm:w-[170px] h-[32px]`}>
            <option value="">Qualsevol gravetat</option>
            {DIAD_ENUMS.gravetat.map((g) => (
              <option key={g} value={g}>
                {E.gravetat[g]}
              </option>
            ))}
          </select>
          <div className="relative flex-1 max-w-[360px]">
            <Search size={14} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" aria-hidden="true" />
            <label htmlFor="f-safata" className="sr-only">
              Cerca
            </label>
            <input id="f-safata" value={text} onChange={(e) => setText(e.target.value)} placeholder="Mesa, municipi, persona…" className={`${classeControl} pl-28 h-[32px]`} />
          </div>
        </div>
      </div>

      {q.isError && q.data && (
        <Avis to="avis" role="status">
          No s&apos;ha pogut actualitzar la safata. Es mostren les dades anteriors.{" "}
          <button type="button" className="font-semibold underline" onClick={() => q.refetch()}>
            Torna-ho a provar
          </button>
        </Avis>
      )}

      <div className="grid gap-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] items-start">
        <div className="relative bg-surface border border-border rounded-card shadow-card overflow-hidden">
          {pendentsDalt > 0 && (
            <button
              type="button"
              onClick={() => {
                llistaRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                setPendentsDalt(0);
              }}
              className="absolute top-8 left-1/2 -translate-x-1/2 z-10 inline-flex items-center gap-6 rounded-pill bg-brand text-white px-12 py-[5px] text-[12px] font-semibold shadow-card-md"
            >
              <ArrowUp size={13} aria-hidden="true" /> {plural(pendentsDalt, "element nou", "elements nous")}
            </button>
          )}
          {q.isLoading ? (
            <div className="p-12">
              <EsqueletLlista files={6} alcada="h-[64px]" etiqueta="Carregant la safata…" />
            </div>
          ) : q.isError && !q.data ? (
            <div className="p-12">
              <EstatError error={q.error} onRetry={() => q.refetch()} titol="No s'ha pogut carregar la safata" />
            </div>
          ) : items.length === 0 ? (
            (q.data?.items.length ?? 0) > 0 ? (
              <EstatBuit icona={Search} titol="Cap element coincideix amb els filtres" accio={<button type="button" className="text-[13px] font-semibold text-brand underline" onClick={() => (setKind("TOT"), setGravetat(""), setText(""), setVista("totes"))}>Neteja els filtres</button>} />
            ) : (
              <EstatBuit icona={Inbox} titol={vista === "resoltes" ? "Encara no s'ha resolt res" : "Cap incidència ni sol·licitud oberta"} text={vista === "resoltes" ? undefined : "Tot sota control. Les noves apareixeran aquí automàticament."} />
            )
          ) : (
            <ul ref={llistaRef} role="list" aria-label="Elements de la safata" className="divide-y divide-border max-h-[calc(100dvh-260px)] min-h-[320px] overflow-y-auto" onScroll={(e) => (e.currentTarget.scrollTop < 40 ? setPendentsDalt(0) : null)}>
              {items.map((el) => (
                <li key={`${el.kind}:${el.id}`}>
                  <FilaElement
                    el={el}
                    ara={ara}
                    generatAt={q.data?.generatAt}
                    seleccionat={el.kind === selKind && el.id === selId}
                    nou={nous.has(`${el.kind}:${el.id}`)}
                    onObre={() => tria(el)}
                    onResol={() => setDialeg({ tipus: "resol", el })}
                    onEscala={() => setDialeg({ tipus: "escala", el })}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Fitxa: panell lateral a ≥1024 px; diàleg a pantalla completa en pantalles petites */}
        <div className="hidden lg:block bg-surface border border-border rounded-card shadow-card sticky top-[64px] max-h-[calc(100dvh-88px)] overflow-hidden">
          {selKind && selId ? (
            <Fitxa key={`${selKind}:${selId}`} kind={selKind} id={selId} onTanca={() => tria(null)} />
          ) : (
            <EstatBuit icona={Inbox} titol="Tria un element" text="Selecciona una incidència o sol·licitud per veure'n la fitxa, el fil i les accions. Dreceres: J/K per moure't, R resol, E escala." />
          )}
        </div>
      </div>
      <FitxaMobil kind={selKind} id={selId} onTanca={() => tria(null)} />

      {dialeg?.tipus === "resol" && <DialegResol el={dialeg.el} onTanca={() => setDialeg(null)} />}
      {dialeg?.tipus === "escala" && <DialegEscala el={dialeg.el} onTanca={() => setDialeg(null)} />}
      <Dialeg obert={ajuda} onTanca={() => setAjuda(false)} titol="Dreceres de teclat">
        <dl className="grid grid-cols-[64px_1fr] gap-y-6 text-[13px]">
          {[
            ["J / K", "Element següent / anterior"],
            ["R", "Resol l'element seleccionat"],
            ["E", "Escala l'element seleccionat"],
            ["?", "Mostra aquesta ajuda"],
            ["Ctrl+↵", "Envia la resposta"],
          ].map(([k, v]) => (
            <div key={k} className="contents">
              <dt>
                <kbd className="rounded-[4px] border border-border bg-background px-6 py-[1px] text-[12px] font-mono">{k}</kbd>
              </dt>
              <dd className="text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
      </Dialeg>
    </div>
  );
}

/** A pantalles petites la fitxa s'obre a pantalla completa. */
function FitxaMobil({ kind, id, onTanca }: { kind: KindElement | null; id: string | null; onTanca: () => void }) {
  const [petita, setPetita] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const f = () => setPetita(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  if (!petita || !kind || !id) return null;
  return (
    <Dialeg obert onTanca={onTanca} titol={kind === "INCIDENCIA" ? "Incidència" : "Sol·licitud"} amplada="max-w-[720px] h-[92dvh]">
      <div className="-mx-20 -my-16">
        <Fitxa kind={kind} id={id} />
      </div>
    </Dialeg>
  );
}
