"use client";

/**
 * Simulador i editor de la llista municipal: reordena titulars i suplents (arrossegant o
 * amb els botons, també amb teclat) i mostra en viu la mida del ple, els llocs buits, la
 * paritat (amb les posicions en conflicte) i els suplents. Permet afegir candidats
 * hipotètics (només sexe) per simular, i proposar un ordre paritari.
 * Desa amb PUT /candidats (revisió → 409).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  FileCheck2,
  GripVertical,
  RotateCcw,
  Save,
  Shuffle,
  ShieldCheck,
  UserPlus,
  UserRoundPlus,
  Trash2,
  ArrowRightLeft,
  AlertTriangle,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import { reglaParitat as normalitzaRegla, type ReglaParitat } from "@/lib/atles-candidatura";
import { ATLES_API, type AtlesCandidatEstat, type AtlesCandidaturaDetall, type AtlesSexe } from "@/lib/atles-contracte";
import { atlesFetch, esConflicte, missatgeError } from "@/components/atles/fitxa/base/api";
import { CercadorPersona } from "@/components/atles/fitxa/base/CercadorPersona";
import { Anunci, Avis, BarraProgres, Camp, Confirmacio, Dialeg, Panell, Pill } from "@/components/atles/fitxa/base/ui";
import { ESTAT_CANDIDAT, SEXE, SEXE_CURT } from "@/components/atles/fitxa/base/format";
import { afegeix, aPut, canviaGrup, clausConflicte, colloca, deCandidats, iguals, mou, normalitzaOrdre, proposaParitari, suplents, titulars, treu, valida, type ElementLlista } from "./simulador";

const MODE_PARITAT = { EXEMPTA: "Exempta", BANDA: "Banda 40-60 %", CREMALLERA: "Cremallera (alternança)" } as const;

export function SimuladorLlista({
  candidatura,
  poblacio,
  ambitId,
  regla,
  taulaSuplents,
  potEditar,
  onDesat,
  onConflicte,
}: {
  candidatura: AtlesCandidaturaDetall;
  poblacio: number | null;
  ambitId: string;
  regla: ReglaParitat | null;
  taulaSuplents?: Readonly<Record<string, number>>;
  potEditar: boolean;
  onDesat: (c: AtlesCandidaturaDetall) => void;
  onConflicte: () => void;
}) {
  const toast = useToast();
  const original = useMemo(() => deCandidats(candidatura.candidats), [candidatura.candidats]);
  const [llista, setLlista] = useState<ElementLlista[]>(original);
  const [afegint, setAfegint] = useState(false);
  const [hipotetic, setHipotetic] = useState(false);
  const [desant, setDesant] = useState(false);
  const [confirmaInvalida, setConfirmaInvalida] = useState(false);
  const [error, setError] = useState<{ text: string; conflicte: boolean } | null>(null);
  const [arrossegant, setArrossegant] = useState<string | null>(null);
  const [sobre, setSobre] = useState<{ suplent: boolean; index: number } | null>(null);
  const [mostraBuits, setMostraBuits] = useState(false);
  const comptador = useRef(0);

  useEffect(() => setLlista(original), [original]);

  const reglaEf = useMemo(() => regla ?? normalitzaRegla(null), [regla]);
  const v = useMemo(() => valida(llista, poblacio, { regla: reglaEf, taulaSuplents }), [llista, poblacio, reglaEf, taulaSuplents]);
  const conflictes = useMemo(() => clausConflicte(llista, v, reglaEf.comptarSuplents), [llista, v, reglaEf.comptarSuplents]);
  const tit = titulars(llista);
  const sup = suplents(llista);
  const ple = v.mida.ple;
  const canviat = !iguals(llista, original);
  const hipotetics = llista.filter((x) => !x.personaId).length;

  const actualitza = (f: (l: ElementLlista[]) => ElementLlista[]) => setLlista((l) => f(normalitzaOrdre(l)));

  const desa = async (forca = false) => {
    if (hipotetics) return;
    if (!v.valida && !forca) {
      setConfirmaInvalida(true);
      return;
    }
    setDesant(true);
    setError(null);
    try {
      const r = await atlesFetch<AtlesCandidaturaDetall>(ATLES_API.candidats(candidatura.id), { method: "PUT", json: { revisio: candidatura.revisio, candidats: aPut(llista), permetreInvalida: true } });
      toast.success(v.valida ? "Llista desada" : "Llista desada com a esborrany (encara no és vàlida)");
      onDesat(r);
    } catch (e) {
      setError({ text: missatgeError(e, "No s'ha pogut desar la llista"), conflicte: esConflicte(e) });
    } finally {
      setDesant(false);
    }
  };

  const onDrop = (suplent: boolean, index: number) => {
    if (arrossegant) actualitza((l) => colloca(l, arrossegant, suplent, index));
    setArrossegant(null);
    setSobre(null);
  };

  const anunci = `${tit.length} de ${ple} titulars, ${sup.length} suplents. Paritat ${v.paritat.ok ? "correcta" : "amb errors"}. ${v.buitsTitulars.length ? `${v.buitsTitulars.length} llocs buits.` : "Sense llocs buits."}`;

  const fila = (x: ElementLlista, posicio: number) => {
    const conflicte = conflictes.has(x.key);
    const grup = x.suplent ? sup : tit;
    const j = grup.indexOf(x);
    const items: ItemMenu[] = [
      { id: "grup", label: x.suplent ? "Passa a titular" : "Passa a suplent", icon: <ArrowRightLeft size={14} />, onSelect: () => actualitza((l) => canviaGrup(l, x.key)) },
      ...(x.personaId
        ? ([
            { id: "acc", label: x.acceptacioSignada ? "Treu l'acceptació signada" : "Marca l'acceptació com a signada", icon: <FileCheck2 size={14} />, onSelect: () => actualitza((l) => l.map((y) => (y.key === x.key ? { ...y, acceptacioSignada: !y.acceptacioSignada } : y))) },
            { id: "eleg", label: x.elegibilitatVerificada ? "Treu l'elegibilitat verificada" : "Marca l'elegibilitat com a verificada", icon: <ShieldCheck size={14} />, onSelect: () => actualitza((l) => l.map((y) => (y.key === x.key ? { ...y, elegibilitatVerificada: !y.elegibilitatVerificada } : y))) },
            ...(["PROPOSAT", "CONFIRMAT", "RENUNCIA"] as AtlesCandidatEstat[])
              .filter((e) => e !== x.estat)
              .map((e) => ({ id: `estat-${e}`, label: `Estat: ${ESTAT_CANDIDAT[e]}`, onSelect: () => actualitza((l) => l.map((y) => (y.key === x.key ? { ...y, estat: e } : y))) })),
          ] as ItemMenu[])
        : []),
      { id: "treu", label: "Treu de la llista", icon: <Trash2 size={14} />, tone: "danger", separat: true, onSelect: () => actualitza((l) => treu(l, x.key)) },
    ];
    return (
      <li
        key={x.key}
        draggable
        onDragStart={(e) => {
          setArrossegant(x.key);
          e.dataTransfer.effectAllowed = "move";
        }}
        onDragEnd={() => {
          setArrossegant(null);
          setSobre(null);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setSobre({ suplent: x.suplent, index: j });
        }}
        onDrop={(e) => {
          e.preventDefault();
          onDrop(x.suplent, j);
        }}
        className={`group flex items-center gap-6 rounded-small border px-6 py-6 min-h-[48px] transition-colors motion-reduce:transition-none ${
          conflicte ? "border-red-300 bg-red-50" : x.estat === "RENUNCIA" ? "border-border bg-background opacity-70" : "border-border bg-surface"
        } ${arrossegant === x.key ? "opacity-40" : ""} ${sobre && sobre.suplent === x.suplent && sobre.index === j && arrossegant !== x.key ? "ring-2 ring-brand/40" : ""}`}
      >
        <GripVertical size={14} className="shrink-0 text-text-tertiary cursor-grab hidden sm:block" aria-hidden="true" />
        <span className={`w-[28px] shrink-0 text-center text-[13px] font-bold tabular-nums ${x.suplent ? "text-text-secondary" : "text-brand"}`}>{x.suplent ? `S${posicio}` : posicio}</span>
        <span
          className={`inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${x.sexe === "D" ? "bg-violet-100 text-violet-800" : x.sexe === "H" ? "bg-sky-100 text-sky-800" : x.sexe === "X" ? "bg-slate-200 text-slate-700" : "bg-amber-100 text-amber-800"}`}
          title={x.sexe ? SEXE[x.sexe] : "Sexe no informat"}
          aria-label={x.sexe ? SEXE[x.sexe] : "Sexe no informat"}
        >
          {x.sexe ? SEXE_CURT[x.sexe] : "?"}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text-primary truncate">
            {x.nom}
            {!x.personaId && <span className="ml-6 text-[11px] font-semibold text-amber-800">Hipotètic</span>}
          </p>
          <p className="text-[11px] text-text-tertiary truncate">
            {[ESTAT_CANDIDAT[x.estat], x.acceptacioSignada ? "acceptació signada" : null, x.elegibilitatVerificada ? "elegibilitat verificada" : null, conflicte ? "trenca l'alternança" : null].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex items-center shrink-0">
          <button type="button" onClick={() => actualitza((l) => mou(l, x.key, -1))} disabled={!x.suplent && j === 0} aria-label={`Puja ${x.nom}`} className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <ArrowUp size={14} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => actualitza((l) => mou(l, x.key, 1))} disabled={x.suplent && j === sup.length - 1} aria-label={`Baixa ${x.nom}`} className="inline-flex h-[32px] w-[32px] items-center justify-center rounded-small text-text-tertiary hover:text-text-primary hover:bg-background disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <ArrowDown size={14} aria-hidden="true" />
          </button>
          <MenuAccions label={`Accions de ${x.nom}`} items={items} />
        </div>
      </li>
    );
  };

  const buit = (posicio: number, index: number) => (
    <li
      key={`buit-${posicio}`}
      onDragOver={(e) => {
        e.preventDefault();
        setSobre({ suplent: false, index });
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop(false, index);
      }}
      className={`flex items-center gap-6 rounded-small border border-dashed px-6 py-6 min-h-[48px] ${sobre && !sobre.suplent && sobre.index === index ? "border-brand bg-brand-light" : "border-amber-300 bg-amber-50/50"}`}
    >
      <span className="hidden sm:block w-[14px]" aria-hidden="true" />
      <span className="w-[28px] shrink-0 text-center text-[13px] font-bold tabular-nums text-amber-800">{posicio}</span>
      <span className="text-[12px] text-amber-800">Lloc buit</span>
      <button type="button" onClick={() => setAfegint(true)} className="ml-auto inline-flex items-center gap-4 min-h-[32px] px-8 text-[12px] font-semibold text-brand hover:underline">
        <UserPlus size={12} aria-hidden="true" />
        Omple
      </button>
    </li>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-16">
      <Anunci text={anunci} />
      <div className="lg:col-span-2 space-y-16 min-w-0">
        <Panell
          titol={`Titulars (${tit.length} de ${ple})`}
          sub={v.mida.llistesObertes ? "Llistes obertes (fins a 250 habitants): no cal omplir tots els llocs i no hi ha suplents." : "Arrossega les files o fes servir les fletxes per reordenar. Els canvis no es desen fins que premis «Desa la llista»."}
          accions={
            <>
              <Button size="sm" variant="secondary" onClick={() => setAfegint(true)} className="min-h-[32px]">
                <UserPlus size={12} aria-hidden="true" />
                Afegeix un candidat
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setHipotetic(true)} className="min-h-[32px]">
                <UserRoundPlus size={12} aria-hidden="true" />
                Hipotètic
              </Button>
            </>
          }
        >
          <ol className="space-y-6" aria-label="Titulars">
            {tit.map((x, i) => fila(x, i + 1))}
            {(() => {
              const buits = Math.max(0, ple - tit.length);
              if (buits === 0) return null;
              const visibles = mostraBuits || buits <= 3 ? buits : 1;
              return (
                <>
                  {Array.from({ length: visibles }, (_, k) => buit(tit.length + k + 1, tit.length + k))}
                  {visibles < buits && (
                    <li>
                      <button type="button" onClick={() => setMostraBuits(true)} className="w-full min-h-[40px] rounded-small border border-dashed border-amber-300 bg-amber-50/40 px-12 text-left text-[12px] text-amber-800 hover:bg-amber-50">
                        Llocs {tit.length + 2}–{ple} també buits ({buits - 1}) · <span className="font-semibold underline">Mostra&apos;ls</span>
                      </button>
                    </li>
                  )}
                </>
              );
            })()}
          </ol>
        </Panell>

        {!v.mida.llistesObertes && (
          <Panell titol={`Suplents (${sup.length} · recomanats ${v.mida.suplentsRecomanats}, màxim ${v.mida.suplentsMax})`}>
            {sup.length === 0 ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setSobre({ suplent: true, index: 0 });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  onDrop(true, 0);
                }}
                className={`rounded-small border border-dashed px-12 py-12 text-center text-[12px] ${sobre?.suplent ? "border-brand bg-brand-light" : "border-border text-text-secondary"}`}
              >
                Encara no hi ha suplents. Arrossega-hi un titular o afegeix-ne quan el ple sigui complet.
              </div>
            ) : (
              <ol className="space-y-6" aria-label="Suplents">
                {sup.map((x, i) => fila(x, i + 1))}
              </ol>
            )}
          </Panell>
        )}
      </div>

      <aside className="space-y-16 min-w-0 lg:sticky lg:top-[72px] lg:self-start" aria-label="Validació en viu">
        <Panell titol="Validació en viu">
          <div className="space-y-12">
            <div>
              <div className="flex items-baseline justify-between text-[12px]">
                <span className="font-medium text-text-primary">Completesa</span>
                <span className="tabular-nums text-text-secondary">{v.pctCompletesa} %</span>
              </div>
              <BarraProgres valor={v.pctCompletesa} to={v.completa ? "ok" : "marca"} etiqueta="Completesa de la llista" textValor={`${tit.length} de ${ple} titulars`} className="mt-6" />
            </div>
            <dl className="grid grid-cols-2 gap-x-12 gap-y-8 text-[12px]">
              <div>
                <dt className="text-text-tertiary">Ple</dt>
                <dd className="font-semibold text-text-primary tabular-nums">{ple} regidors</dd>
              </div>
              <div>
                <dt className="text-text-tertiary">Majoria</dt>
                <dd className="font-semibold text-text-primary tabular-nums">{v.mida.majoria}</dd>
              </div>
              <div>
                <dt className="text-text-tertiary">Mínim legal</dt>
                <dd className="font-semibold text-text-primary tabular-nums">{v.mida.titularsMinimLegal} titulars</dd>
              </div>
              <div>
                <dt className="text-text-tertiary">Llocs buits</dt>
                <dd className={`font-semibold tabular-nums ${v.buitsTitulars.length ? "text-amber-800" : "text-emerald-700"}`}>{v.buitsTitulars.length}</dd>
              </div>
            </dl>
            <div className="rounded-small border border-border px-10 py-8">
              <div className="flex items-center justify-between gap-8">
                <span className="text-[12px] font-semibold text-text-primary">Paritat</span>
                <Pill to={v.paritat.ok ? "ok" : "error"}>{v.paritat.ok ? "Correcta" : "Incorrecta"}</Pill>
              </div>
              <p className="mt-4 text-[12px] text-text-secondary">{MODE_PARITAT[v.paritat.mode]}</p>
              <p className="mt-4 text-[12px] tabular-nums text-text-secondary">
                {v.paritat.dones} dones · {v.paritat.homes} homes{v.paritat.altres ? ` · ${v.paritat.altres} no binàries` : ""}
                {v.paritat.senseSexe ? ` · ${v.paritat.senseSexe} sense informar` : ""}
              </p>
            </div>
            {v.errors.length > 0 && (
              <ul className="space-y-4" aria-label="Errors">
                {v.errors.map((e) => (
                  <li key={e} className="flex gap-6 text-[12px] text-red-800">
                    <AlertTriangle size={13} className="shrink-0 mt-[1px]" aria-hidden="true" />
                    {e}
                  </li>
                ))}
              </ul>
            )}
            {v.avisos.length > 0 && (
              <ul className="space-y-4" aria-label="Avisos">
                {v.avisos.map((e) => (
                  <li key={e} className="text-[12px] text-amber-800">
                    · {e}
                  </li>
                ))}
              </ul>
            )}
            {v.completa && v.errors.length === 0 && (
              <p className="flex items-center gap-6 text-[12px] font-semibold text-emerald-800">
                <CheckCircle2 size={14} aria-hidden="true" />
                Llista completa i admissible.
              </p>
            )}
            <Button variant="secondary" size="sm" onClick={() => actualitza(proposaParitari)} disabled={llista.length < 2 || v.paritat.mode === "EXEMPTA"} className="w-full min-h-[36px]">
              <Shuffle size={12} aria-hidden="true" />
              Proposa un ordre paritari
            </Button>
            <p className="text-[11px] text-text-tertiary">Manté el número 1 i l&apos;ordre relatiu de cada sexe. La regla de paritat és configurable a l&apos;elecció (cal validar-la amb els serveis jurídics).</p>
          </div>
        </Panell>

        <div className="space-y-8">
          {hipotetics > 0 && <Avis to="avis">{hipotetics === 1 ? "Hi ha 1 candidat hipotètic: treu-lo o substitueix-lo" : `Hi ha ${hipotetics} candidats hipotètics: treu-los o substitueix-los`} per persones reals per poder desar.</Avis>}
          {error && (
            <Avis
              to="error"
              accio={
                error.conflicte ? (
                  <Button size="sm" variant="secondary" onClick={onConflicte}>
                    Torna a carregar
                  </Button>
                ) : undefined
              }
            >
              {error.text}
            </Avis>
          )}
          {potEditar ? (
            <div className="flex gap-8">
              <Button variant="secondary" onClick={() => setLlista(original)} disabled={!canviat || desant} className="flex-1 min-h-[40px]">
                <RotateCcw size={13} aria-hidden="true" />
                Desfés
              </Button>
              <Button onClick={() => desa()} loading={desant} disabled={!canviat || hipotetics > 0} className="flex-1 min-h-[40px]">
                <Save size={13} aria-hidden="true" />
                Desa la llista
              </Button>
            </div>
          ) : (
            <p className="text-[12px] text-text-secondary">Pots simular canvis, però no tens permís per desar la llista.</p>
          )}
          {canviat && <p className="text-[11px] text-amber-800">Hi ha canvis sense desar.</p>}
        </div>
      </aside>

      <Dialeg obert={afegint} onTanca={() => setAfegint(false)} titol="Afegeix un candidat" descripcio={tit.length < ple ? "S'afegirà al primer lloc de titular lliure." : "El ple és complet: s'afegirà com a suplent."}>
        <CercadorPersona
          ambitId={ambitId}
          excloure={llista.map((x) => x.personaId).filter((x): x is string => !!x)}
          onTria={(p) => {
            actualitza((l) => afegeix(l, { key: `nou-${p.id}`, personaId: p.id, nom: p.nom, sexe: p.sexe, estat: "PROPOSAT", acceptacioSignada: false, elegibilitatVerificada: false, excepcioMilitancia: false, notes: null }, ple));
            setAfegint(false);
          }}
        />
      </Dialeg>
      <NouHipotetic
        obert={hipotetic}
        onTanca={() => setHipotetic(false)}
        onAfegeix={(sexe) => {
          comptador.current += 1;
          actualitza((l) => afegeix(l, { key: `hip-${Date.now()}-${comptador.current}`, personaId: null, nom: `Candidat/a hipotètic/a ${comptador.current}`, sexe, estat: "PROPOSAT", acceptacioSignada: false, elegibilitatVerificada: false, excepcioMilitancia: false, notes: null }, ple));
        }}
      />
      <Confirmacio
        obert={confirmaInvalida}
        onTanca={() => setConfirmaInvalida(false)}
        titol="La llista encara no és vàlida"
        text={`Es desarà com a esborrany. Pendent: ${v.errors.join("; ")}.`}
        textBoto="Desa igualment"
        onConfirma={() => desa(true)}
      />
    </div>
  );
}

function NouHipotetic({ obert, onTanca, onAfegeix }: { obert: boolean; onTanca: () => void; onAfegeix: (s: AtlesSexe | null) => void }) {
  const [sexe, setSexe] = useState<AtlesSexe | "">("D");
  return (
    <Dialeg
      obert={obert}
      onTanca={onTanca}
      titol="Afegeix un candidat hipotètic"
      descripcio="Serveix per planificar quantes persones falten i de quin sexe. No es pot desar."
      peu={
        <>
          <Button variant="secondary" onClick={onTanca}>
            Tanca
          </Button>
          <Button
            onClick={() => {
              onAfegeix(sexe || null);
              onTanca();
            }}
          >
            Afegeix
          </Button>
        </>
      }
    >
      <Camp etiqueta="Sexe">
        {(p) => (
          <select {...p} value={sexe} onChange={(e) => setSexe(e.target.value as AtlesSexe | "")}>
            {(Object.keys(SEXE) as AtlesSexe[]).map((s) => (
              <option key={s} value={s}>
                {SEXE[s]}
              </option>
            ))}
            <option value="">Sense informar</option>
          </select>
        )}
      </Camp>
    </Dialeg>
  );
}
