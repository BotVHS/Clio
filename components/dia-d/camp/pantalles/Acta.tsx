"use client";

/**
 * Acta d'escrutini: (1) fotos amb compressió i avís de qualitat, (2) xifres a mà amb suma en
 * viu i validació aritmètica (lib/diad-core.ts › validaAritmetica), (3) revisió i enviament,
 * (4) estat i discrepàncies que torni el servidor. Tot es desa com a esborrany al mòbil i
 * s'envia per la cua (primer les xifres, després cada foto). La veritat és el paper: si l'acta
 * no quadra, es pot enviar igualment amb avís.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertOctagon, AlertTriangle, Camera, CheckCircle2, ClipboardList, Copy, FilePlus2, ImagePlus, MessageSquareText, Send, Trash2 } from "lucide-react";
import { DIAD_ETIQUETES, DIAD_FOTOS, DIAD_RUTES, type ActaPujadaResposta, type Candidatura, type ProblemaActa, type ResultatValidacio } from "@/lib/diad-contracte";
import { validaAritmetica, type ValorsActa } from "@/lib/diad-core";
import { useCamp, useCua } from "../ContextCamp";
import { PillSortida, useFaseActual } from "../comuns";
import { comprimeixFoto } from "../comprimeixFoto";
import { enllacosTelefon, fa, hora, mida, nombre, nouClientId, percentatge } from "../format";
import { desaDadaAmbRetard, llegeixDada, desaDada } from "../magatzem";
import { missatgeCurt } from "../missatgeCurt";
import { navega } from "../navegacio";
import { Avis, BarraIndeterminada, BarraProgres, BotoCamp, CapcaleraPantalla, DialegConfirmacio, Esquelet, EstatBuit, Etiqueta, Targeta, classeBoto, useAvisos } from "../ui";

export interface FotoEsborrany {
  id: string;
  blob: Blob;
  sha256: string;
  capturatAt: string;
  avisos: string[];
}

export interface XifresEsborrany {
  electors: string;
  certificacions: string;
  votants: string;
  nuls: string;
  blanc: string;
  linies: Record<string, string>;
}

export interface EsborranyActa {
  clientId: string;
  pas: 1 | 2 | 3 | 4;
  fotos: FotoEsborrany[];
  xifres: XifresEsborrany;
  enviadaAt: string | null;
  /** Ids dels elements de la cua d'aquest enviament */
  cua: string[];
  ambAvis: boolean;
}

const XIFRES_BUIDES: XifresEsborrany = { electors: "", certificacions: "", votants: "", nuls: "", blanc: "", linies: {} };

export const clauEsborrany = (mesaId: string) => `acta:${mesaId}`;

function nouEsborrany(): EsborranyActa {
  return { clientId: nouClientId("acta"), pas: 1, fotos: [], xifres: XIFRES_BUIDES, enviadaAt: null, cua: [], ambAvis: false };
}

const n = (s: string): number | null => (s.trim() === "" ? null : Number(s));

export function valorsDe(x: XifresEsborrany, cands: Candidatura[]): ValorsActa {
  return {
    electors: n(x.electors),
    certificacions: n(x.certificacions),
    votants: n(x.votants),
    nuls: n(x.nuls),
    blanc: n(x.blanc),
    linies: cands.map((c) => ({ candidaturaId: c.id, sigles: c.sigles, vots: n(x.linies[c.id] ?? "") })),
  };
}

export function Acta() {
  const { jo, assignacio, mesaTreball } = useCamp();
  const [esb, setEsb] = useState<EsborranyActa | null>(null);
  const [desat, setDesat] = useState<number | null>(null);
  const mesaId = mesaTreball?.id ?? null;

  useEffect(() => {
    if (!mesaId) return;
    let viu = true;
    void llegeixDada<EsborranyActa>(clauEsborrany(mesaId)).then((d) => viu && setEsb(d ?? nouEsborrany()));
    return () => {
      viu = false;
    };
  }, [mesaId]);

  const actualitza = useCallback(
    (fn: (e: EsborranyActa) => EsborranyActa, immediat = false) => {
      setEsb((e) => {
        if (!e || !mesaId) return e;
        const nou = fn(e);
        if (immediat) void desaDada(clauEsborrany(mesaId), nou).then(() => setDesat(Date.now()));
        else void desaDadaAmbRetard(clauEsborrany(mesaId), nou).then(() => setDesat(Date.now()));
        return nou;
      });
    },
    [mesaId]
  );

  if (!jo || !assignacio) return null;
  if (!mesaTreball) return <EstatBuit icona={ClipboardList} titol="Tria primer la mesa" text="L'acta s'associa a una mesa concreta." />;
  if (!esb) return <Esquelet className="h-[320px]" />;

  const passos = ["Fotos", "Xifres", "Revisa", "Enviada"];
  return (
    <>
      <CapcaleraPantalla
        titol="Acta d'escrutini"
        subtitol={
          <>
            Mesa {mesaTreball.codi}
            {desat && esb.pas < 4 ? <span className="ml-6 text-emerald-800">· Esborrany desat</span> : null}
          </>
        }
        accions={
          <BotoCamp mida="md" variant="fantasma" onClick={() => navega("/recompte")}>
            Recompte
          </BotoCamp>
        }
      />
      <ol className="mb-16 grid grid-cols-4 gap-4" aria-label="Passos">
        {passos.map((p, i) => {
          const num = (i + 1) as EsborranyActa["pas"];
          const actiu = esb.pas === num;
          const fet = esb.pas > num;
          const potAnar = esb.pas < 4 && num < 4;
          return (
            <li key={p} aria-current={actiu ? "step" : undefined}>
              <button
                type="button"
                disabled={!potAnar}
                onClick={() => actualitza((e) => ({ ...e, pas: num }), true)}
                className={`flex min-h-[44px] w-full flex-col items-center justify-center rounded-small border-b-4 text-[12px] font-semibold ${actiu ? "border-brand text-brand" : fet ? "border-emerald-500 text-text-primary" : "border-border text-text-secondary"}`}
              >
                <span className="tabular-nums">{i + 1}</span>
                {p}
              </button>
            </li>
          );
        })}
      </ol>
      {esb.pas === 1 && <PasFotos esb={esb} actualitza={actualitza} />}
      {esb.pas === 2 && <PasXifres esb={esb} actualitza={actualitza} />}
      {esb.pas === 3 && <PasRevisa esb={esb} actualitza={actualitza} />}
      {esb.pas === 4 && <PasEnviada esb={esb} actualitza={actualitza} />}
    </>
  );
}

type PropsPas = { esb: EsborranyActa; actualitza: (fn: (e: EsborranyActa) => EsborranyActa, immediat?: boolean) => void };

// ── 1. Fotos ─────────────────────────────────────────────────────────────

function PasFotos({ esb, actualitza }: PropsPas) {
  const { avisa } = useAvisos();
  const { jo } = useCamp();
  const fase = useFaseActual();
  const [processant, setProcessant] = useState(false);
  const [esborrar, setEsborrar] = useState<string | null>(null);
  const urls = useMemo(() => Object.fromEntries(esb.fotos.map((f) => [f.id, URL.createObjectURL(f.blob)])), [esb.fotos]);
  useEffect(() => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const afegeix = async (llista: FileList | null) => {
    if (!llista?.length) return;
    const lliures = DIAD_FOTOS.maxPerPeticio - esb.fotos.length;
    if (lliures <= 0) return avisa(`Màxim ${DIAD_FOTOS.maxPerPeticio} fotos per acta.`, { to: "error" });
    setProcessant(true);
    try {
      const noves: FotoEsborrany[] = [];
      for (const f of Array.from(llista).slice(0, lliures)) {
        const c = await comprimeixFoto(f);
        URL.revokeObjectURL(c.url);
        noves.push({ id: nouClientId("foto"), blob: c.blob, sha256: c.sha256, capturatAt: c.capturatAt, avisos: c.qualitat.avisos });
      }
      actualitza((e) => ({ ...e, fotos: [...e.fotos, ...noves] }), true);
    } catch {
      avisa("No s'ha pogut processar la foto. Torna-la a fer.", { to: "error" });
    } finally {
      setProcessant(false);
    }
  };

  return (
    <div className="flex flex-col gap-16">
      {fase && !["TANCAMENT", "ESCRUTINI", "ACTES", "LLIURAMENT", "POSTERIOR", "VOT_CORREU"].includes(fase) && (
        <Avis to="curs" titol="L'acta d'escrutini es fa al final">
          Es redacta quan acaba l&apos;escrutini, després de les {jo?.eleccio.horaTancament ?? "20:00"}. Pots preparar-te mirant els passos.
        </Avis>
      )}
      <Targeta>
        <p className="text-[15px] text-text-primary">Fes una foto de cada pàgina de l&apos;acta, sencera i ben il·luminada. Evita reflexos i ombres.</p>
        <label className={`${classeBoto("primari", "xl", true)} mt-12 cursor-pointer ${processant ? "opacity-60" : ""}`}>
          <Camera size={22} aria-hidden="true" />
          {processant ? "S'està preparant la foto…" : esb.fotos.length ? "Fes una altra foto" : "Fes la foto"}
          <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={processant} onChange={(e) => void afegeix(e.target.files).then(() => (e.target.value = ""))} />
        </label>
        <label className={`${classeBoto("fantasma", "md", true)} mt-8 cursor-pointer`}>
          <ImagePlus size={18} aria-hidden="true" />
          Tria de la galeria
          <input type="file" accept="image/*" multiple className="sr-only" disabled={processant} onChange={(e) => void afegeix(e.target.files).then(() => (e.target.value = ""))} />
        </label>
        {processant && (
          <div className="mt-10">
            <BarraIndeterminada etiqueta="S'està comprimint la foto" />
          </div>
        )}
      </Targeta>

      {esb.fotos.length > 0 && (
        <ul className="flex flex-col gap-12" aria-label="Fotos de l'acta">
          {esb.fotos.map((f, i) => (
            <li key={f.id} className="flex gap-12 rounded-card border border-border bg-surface p-10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urls[f.id]} alt={`Pàgina ${i + 1} de l'acta`} className="h-[96px] w-[72px] shrink-0 rounded-small border border-border object-cover" />
              <div className="flex min-w-0 flex-1 flex-col gap-4">
                <p className="text-[15px] font-semibold text-text-primary">Pàgina {i + 1}</p>
                <p className="text-[12px] text-text-secondary">
                  {mida(f.blob.size)} · {hora(f.capturatAt)}
                </p>
                {f.avisos.map((a) => (
                  <p key={a} className="flex items-start gap-4 text-[13px] font-medium text-amber-800">
                    <AlertTriangle size={14} className="mt-2 shrink-0" aria-hidden="true" />
                    {a}
                  </p>
                ))}
              </div>
              <button type="button" onClick={() => setEsborrar(f.id)} aria-label={`Esborra la pàgina ${i + 1}`} className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-small text-red-700 hover:bg-red-50">
                <Trash2 size={20} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <BotoCamp ample onClick={() => actualitza((e) => ({ ...e, pas: 2 }), true)}>
        {esb.fotos.length ? "Continua amb les xifres" : "Continua sense foto"}
      </BotoCamp>
      {!esb.fotos.length && <p className="-mt-8 text-center text-[13px] text-text-secondary">Pots enviar primer les xifres i afegir la foto després.</p>}

      <DialegConfirmacio
        obert={!!esborrar}
        titol="Esborrar aquesta foto?"
        confirma="Esborra-la"
        perill
        onCancella={() => setEsborrar(null)}
        onConfirma={() => {
          const id = esborrar;
          setEsborrar(null);
          actualitza((e) => ({ ...e, fotos: e.fotos.filter((x) => x.id !== id) }), true);
        }}
      >
        Encara no s&apos;ha enviat. Si l&apos;esborres, l&apos;hauràs de tornar a fer.
      </DialegConfirmacio>
    </div>
  );
}

// ── 2. Xifres ────────────────────────────────────────────────────────────

function problemesDeCamp(v: ResultatValidacio, camp: string): ProblemaActa[] {
  return [...v.errors, ...v.avisos].filter((p) => p.camp?.split(",").includes(camp));
}

function CampXifra({ id, etiqueta, ajuda, valor, onCanvi, problemes, auto }: { id: string; etiqueta: string; ajuda?: string; valor: string; onCanvi: (v: string) => void; problemes: ProblemaActa[]; auto?: boolean }) {
  const error = problemes.some((p) => p.nivell === "ERROR");
  const avis = !error && problemes.length > 0;
  const ple = valor.trim() !== "";
  return (
    <div className="flex flex-col gap-4 border-b border-border py-10 last:border-b-0">
      <div className="flex items-center gap-12">
        <label htmlFor={id} className="min-w-0 flex-1">
          <span className="block text-[15px] font-semibold text-text-primary">{etiqueta}</span>
          {ajuda && <span className="block text-[12px] text-text-secondary">{ajuda}</span>}
        </label>
        <input
          id={id}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          enterKeyHint="next"
          value={valor}
          onChange={(e) => onCanvi(e.target.value.replace(/\D/g, "").slice(0, 7))}
          aria-invalid={error || undefined}
          aria-describedby={problemes.length ? `${id}-p` : undefined}
          placeholder="—"
          className={`h-[56px] w-[120px] rounded-small border-2 px-10 text-right text-[22px] font-bold tabular-nums focus:outline-none focus:ring-4 focus:ring-brand/30 ${
            error ? "border-red-500 bg-red-50 text-red-800" : avis ? "border-amber-400 bg-amber-50" : ple && !auto ? "border-emerald-500 bg-surface" : "border-text-secondary/40 bg-surface focus:border-brand"
          }`}
        />
      </div>
      {problemes.length > 0 && (
        <ul id={`${id}-p`} className="flex flex-col gap-2">
          {problemes.map((p) => (
            <li key={p.id} className={`flex items-start gap-4 text-[13px] font-medium ${p.nivell === "ERROR" ? "text-red-700" : "text-amber-800"}`}>
              {p.nivell === "ERROR" ? <AlertOctagon size={14} className="mt-2 shrink-0" aria-hidden="true" /> : <AlertTriangle size={14} className="mt-2 shrink-0" aria-hidden="true" />}
              {p.missatge}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FilaTotal({ etiqueta, valor, ok, detall }: { etiqueta: string; valor: number; ok: boolean | null; detall?: string }) {
  return (
    <div className="flex items-center gap-12 py-8">
      <span className="flex-1 text-[14px] text-text-secondary">{etiqueta}</span>
      {ok === true && <CheckCircle2 size={16} className="text-emerald-600" aria-label="Quadra" />}
      {ok === false && <AlertOctagon size={16} className="text-red-700" aria-label="No quadra" />}
      <span className={`w-[120px] pr-12 text-right text-[18px] font-bold tabular-nums ${ok === false ? "text-red-700" : "text-text-primary"}`}>{nombre(valor)}</span>
      {detall && <span className="sr-only">{detall}</span>}
    </div>
  );
}

function useValidacio(x: XifresEsborrany) {
  const { jo, assignacio, mesaTreball } = useCamp();
  const cands = useMemo(() => assignacio?.candidatures ?? [], [assignacio]);
  const valors = useMemo(() => valorsDe(x, cands), [x, cands]);
  const v = useMemo(() => validaAritmetica(valors, { tipus: jo?.eleccio.tipus, candidatures: cands, electorsOficial: mesaTreball?.electors ?? null }), [valors, jo, cands, mesaTreball]);
  return { valors, v, cands };
}

function PasXifres({ esb, actualitza }: PropsPas) {
  const { mesaTreball } = useCamp();
  const x = esb.xifres;
  const { v, cands } = useValidacio(x);
  const set = (k: keyof Omit<XifresEsborrany, "linies">) => (val: string) => actualitza((e) => ({ ...e, xifres: { ...e.xifres, [k]: val } }));
  const setLinia = (id: string) => (val: string) => actualitza((e) => ({ ...e, xifres: { ...e.xifres, linies: { ...e.xifres.linies, [id]: val } } }));
  const [recompte, setRecompte] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (mesaTreball) void llegeixDada<{ comptes: Record<string, number> }>(`recompte:${mesaTreball.id}`).then((r) => setRecompte(r?.comptes ?? null));
  }, [mesaTreball]);

  const buits = [x.votants, x.nuls, x.blanc, ...cands.map((c) => x.linies[c.id] ?? "")].filter((s) => s.trim() === "").length;
  const errors = v.errors.filter((e) => e.id !== "V-01");
  const votants = n(x.votants);
  const quadra = votants == null ? null : v.suma.total === votants;

  const omplRecompte = () => {
    if (!recompte) return;
    actualitza((e) => ({
      ...e,
      xifres: {
        ...e.xifres,
        blanc: String(recompte.BLANC ?? e.xifres.blanc),
        nuls: String(recompte.NUL ?? e.xifres.nuls),
        linies: Object.fromEntries(cands.map((c) => [c.id, recompte[c.id] != null ? String(recompte[c.id]) : e.xifres.linies[c.id] ?? ""])),
      },
    }));
  };

  return (
    <div className="flex flex-col gap-16">
      <div role="status" aria-live="polite" className={`sticky top-[92px] z-10 rounded-small border px-12 py-8 text-[14px] font-semibold shadow-card ${errors.length ? "border-red-200 bg-red-50 text-red-800" : buits ? "border-border bg-surface text-text-primary" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
        {errors.length ? `${errors.length === 1 ? "1 comprovació falla" : `${errors.length} comprovacions fallen`}` : buits ? `Falten ${buits} ${buits === 1 ? "xifra" : "xifres"}` : "Totes les comprovacions quadren"}
        {v.avisos.length > 0 && <span className="font-medium"> · {v.avisos.length === 1 ? "1 avís" : `${v.avisos.length} avisos`}</span>}
      </div>

      {recompte && (
        <BotoCamp mida="lg" variant="secundari" onClick={omplRecompte}>
          Omple amb el meu recompte paral·lel
        </BotoCamp>
      )}

      <section aria-labelledby="sec-mesa">
        <Etiqueta as="h2">
          <span id="sec-mesa">Dades de la mesa</span>
        </Etiqueta>
        <div className="mt-6 rounded-card border border-border bg-surface px-12">
          <CampXifra id="x-electors" etiqueta="Electors (cens)" ajuda={mesaTreball?.electors ? `Cens oficial: ${nombre(mesaTreball.electors)}` : "Tal com diu l'acta"} valor={x.electors} onCanvi={set("electors")} problemes={problemesDeCamp(v, "electors")} />
          <CampXifra id="x-cert" etiqueta="Certificacions censals" ajuda="Si l'acta en porta (si no, deixa-ho buit)" valor={x.certificacions} onCanvi={set("certificacions")} problemes={problemesDeCamp(v, "certificacions")} />
          <CampXifra id="x-votants" etiqueta="Votants" valor={x.votants} onCanvi={set("votants")} problemes={problemesDeCamp(v, "votants")} />
          {v.participacio != null && <p className="pb-8 text-right text-[13px] text-text-secondary">Participació: {percentatge(v.participacio)}</p>}
        </div>
      </section>

      <section aria-labelledby="sec-vots">
        <Etiqueta as="h2">
          <span id="sec-vots">Vots</span>
        </Etiqueta>
        <div className="mt-6 rounded-card border border-border bg-surface px-12">
          <CampXifra id="x-nuls" etiqueta="Vots nuls" valor={x.nuls} onCanvi={set("nuls")} problemes={problemesDeCamp(v, "nuls")} />
          <CampXifra id="x-blanc" etiqueta="Vots en blanc" valor={x.blanc} onCanvi={set("blanc")} problemes={problemesDeCamp(v, "blanc")} />
        </div>
      </section>

      <section aria-labelledby="sec-cand">
        <Etiqueta as="h2">
          <span id="sec-cand">Candidatures</span>
        </Etiqueta>
        {cands.length === 0 ? (
          <Avis to="error">No hi ha candidatures carregades per a aquesta mesa. Avisa la coordinació i envia la foto.</Avis>
        ) : (
          <div className="mt-6 rounded-card border border-border bg-surface px-12">
            {cands.map((c) => (
              <CampXifra key={c.id} id={`x-c-${c.id}`} etiqueta={c.sigles} ajuda={c.nom !== c.sigles ? c.nom : undefined} valor={x.linies[c.id] ?? ""} onCanvi={setLinia(c.id)} problemes={problemesDeCamp(v, `candidatura:${c.id}`)} />
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="sec-sumes" className="rounded-card border-2 border-border bg-surface px-12 py-4">
        <h2 id="sec-sumes" className="sr-only">
          Sumes automàtiques
        </h2>
        <FilaTotal etiqueta="Suma de candidatures" valor={v.suma.candidatures} ok={null} />
        <FilaTotal etiqueta="Vàlids (candidatures + blanc)" valor={v.suma.valids} ok={null} />
        <FilaTotal etiqueta="Total (vàlids + nuls)" valor={v.suma.total} ok={quadra} />
        {quadra === false && votants != null && (
          <p role="alert" className="pb-8 text-[14px] font-semibold text-red-700">
            La suma no quadra: {nombre(v.suma.total)} vots, però l&apos;acta indica {nombre(votants)} votants. Diferència: {v.suma.total - votants > 0 ? "+" : ""}
            {nombre(v.suma.total - votants)}.
          </p>
        )}
      </section>

      {[...errors.filter((e) => !e.camp || e.camp === "linies" || e.id === "V-09"), ...v.avisos.filter((a) => !a.camp)].map((p) => (
        <Avis key={p.id} to={p.nivell === "ERROR" ? "error" : "avis"}>
          {p.missatge}
        </Avis>
      ))}

      <BotoCamp ample onClick={() => actualitza((e) => ({ ...e, pas: 3 }), true)} disabled={buits > 0 && esb.fotos.length === 0}>
        Revisa i envia
      </BotoCamp>
      {buits > 0 && <p className="-mt-8 text-center text-[13px] text-text-secondary">{esb.fotos.length ? "Pots enviar només la foto i completar les xifres després." : "Omple totes les xifres (o afegeix la foto)."}</p>}
    </div>
  );
}

// ── 3. Revisa i envia ────────────────────────────────────────────────────

function PasRevisa({ esb, actualitza }: PropsPas) {
  const { mesaTreball } = useCamp();
  const { encua } = useCua();
  const { valors, v, cands } = useValidacio(esb.xifres);
  const [confirmat, setConfirmat] = useState(false);
  const [dialeg, setDialeg] = useState(false);
  const [enviant, setEnviant] = useState(false);
  const completes = [valors.votants, valors.nuls, valors.blanc, ...valors.linies.map((l) => l.vots)].every((x) => x != null);
  const errors = v.errors.filter((e) => e.id !== "V-01");

  if (!mesaTreball) return null;

  const envia = async () => {
    setEnviant(true);
    setDialeg(false);
    const ids: string[] = [];
    const base: [string, string][] = [
      ["clientId", esb.clientId],
      ["mesaId", mesaTreball.id],
      ["tipusDocument", "ESCRUTINI"],
    ];
    const fotos = [...esb.fotos];
    // 1) Les xifres (lleuger: arriba primer encara que la cobertura sigui dolenta)
    let pare: string | undefined;
    if (completes) {
      const id = nouClientId("actax");
      await encua({
        id,
        tipus: "acta",
        etiqueta: `Acta ${mesaTreball.codi} · xifres`,
        metode: "POST",
        url: DIAD_RUTES.public.actes,
        multipart: { camps: [...base, ["valors", JSON.stringify({ electors: valors.electors ?? null, certificacions: valors.certificacions ?? null, votants: valors.votants, nuls: valors.nuls, blanc: valors.blanc, linies: valors.linies.map((l) => ({ candidaturaId: l.candidaturaId, vots: l.vots })) })]], fitxers: [] },
        ref: { mesaId: mesaTreball.id, acta: esb.clientId },
      });
      ids.push(id);
      pare = id;
    }
    // 2) Cada foto per separat (si una falla, les altres no es perden)
    for (const [i, f] of fotos.entries()) {
      const id = nouClientId("actaf");
      await encua({
        id,
        tipus: i === 0 && !pare ? "acta" : "acta-foto",
        etiqueta: `Acta ${mesaTreball.codi} · foto ${i + 1} (${mida(f.blob.size)})`,
        metode: "POST",
        url: DIAD_RUTES.public.actes,
        multipart: { camps: [...base, ["capturatAt", f.capturatAt], ["sha256", f.sha256]], fitxers: [{ camp: "fotos", blob: f.blob, nom: `acta-${i + 1}.jpg` }] },
        dependeixDe: pare,
        ref: { mesaId: mesaTreball.id, acta: esb.clientId },
      });
      ids.push(id);
      if (!pare) pare = id;
    }
    actualitza((e) => ({ ...e, pas: 4, enviadaAt: new Date().toISOString(), cua: [...e.cua, ...ids], ambAvis: errors.length > 0, fotos: [] }), true);
    setEnviant(false);
  };

  return (
    <div className="flex flex-col gap-16">
      <Targeta>
        <Etiqueta as="h2">Resum</Etiqueta>
        <dl className="mt-8 grid grid-cols-[1fr_auto] gap-x-12 gap-y-6 text-[15px]">
          <dt className="text-text-secondary">Fotos</dt>
          <dd className="text-right font-semibold">{esb.fotos.length}</dd>
          {(
            [
              ["Electors", valors.electors],
              ["Votants", valors.votants],
              ["Nuls", valors.nuls],
              ["Blanc", valors.blanc],
            ] as const
          ).map(([k, val]) => (
            <div key={k} className="contents">
              <dt className="text-text-secondary">{k}</dt>
              <dd className="text-right font-semibold tabular-nums">{nombre(val ?? null)}</dd>
            </div>
          ))}
          {cands.map((c) => (
            <div key={c.id} className="contents">
              <dt className={c.propia ? "font-semibold text-brand" : "text-text-secondary"}>{c.sigles}</dt>
              <dd className="text-right font-semibold tabular-nums">{nombre(valors.linies.find((l) => l.candidaturaId === c.id)?.vots ?? null)}</dd>
            </div>
          ))}
        </dl>
      </Targeta>

      {errors.length > 0 && (
        <Avis to="error" titol="L'acta no quadra">
          <ul className="list-disc pl-16">
            {errors.map((e) => (
              <li key={e.id}>{e.missatge}</li>
            ))}
          </ul>
          <p className="mt-6">Si el paper diu això, envia-la tal com és: la coordinació la revisarà com a discrepància de la mesa.</p>
        </Avis>
      )}
      {!completes && <Avis to="avis">Les xifres no són completes: només s&apos;enviaran les fotos.</Avis>}

      <label className="flex min-h-[56px] cursor-pointer items-start gap-12 rounded-small border-2 border-text-secondary/40 bg-surface p-12">
        <input type="checkbox" checked={confirmat} onChange={(e) => setConfirmat(e.target.checked)} className="mt-2 h-[24px] w-[24px] shrink-0 accent-[#0f4c81]" />
        <span className="text-[15px] font-medium text-text-primary">Confirmo que les xifres coincideixen amb l&apos;acta signada</span>
      </label>

      <BotoCamp ample icona={Send} carregant={enviant} disabled={!confirmat || (!completes && esb.fotos.length === 0)} onClick={() => (errors.length ? setDialeg(true) : void envia())}>
        Envia l&apos;acta
      </BotoCamp>
      <BotoCamp ample mida="lg" variant="secundari" onClick={() => actualitza((e) => ({ ...e, pas: 2 }), true)}>
        Torna a revisar les xifres
      </BotoCamp>

      <DialegConfirmacio obert={dialeg} titol="L'acta no quadra" confirma="Envia amb avís" cancella="Torna a revisar" perill onCancella={() => setDialeg(false)} onConfirma={() => void envia()}>
        {errors.map((e) => (
          <p key={e.id}>{e.missatge}</p>
        ))}
        <p className="mt-8">Si l&apos;acta en paper diu això, envia-la tal com és i marca-ho com a discrepància de la mesa. Mai corregeixis les xifres perquè quadrin.</p>
      </DialegConfirmacio>
    </div>
  );
}

// ── 4. Enviada: estat i discrepàncies ────────────────────────────────────

function PasEnviada({ esb, actualitza }: PropsPas) {
  const { assignacio, mesaTreball } = useCamp();
  const { items, reintenta } = useCua();
  const [nova, setNova] = useState(false);
  const elements = items.filter((e) => esb.cua.includes(e.id));
  const enviats = elements.filter((e) => e.estat === "ENVIAT").length;
  const total = esb.cua.length;
  const resposta = elements.map((e) => e.resposta as ActaPujadaResposta | undefined).find((r) => r?.validacio);
  // Problemes que torna el servidor: aritmètica i comparació amb el recompte paral·lel de l'interventor
  const problemesSrv = resposta?.validacio ? [...resposta.validacio.errors, ...resposta.validacio.avisos, ...(resposta.comparacions ?? []).flatMap((c) => c.problemes)] : [];
  const actaId = elements.map((e) => (e.resposta as ActaPujadaResposta | undefined)?.actaId).find(Boolean);
  const actaSrv = assignacio?.actes.find((a) => a.id === actaId) ?? null;
  const valorsLocal = useRef(valorsDe(esb.xifres, assignacio?.candidatures ?? []));
  const coord = assignacio?.coordinadors.find((c) => c.telefon);
  const tel = enllacosTelefon(coord?.telefon);
  const sms = mesaTreball ? missatgeCurt(mesaTreball.codi, { ...valorsLocal.current, linies: valorsLocal.current.linies.map((l) => ({ sigles: l.sigles ?? "", vots: l.vots })) }) : "";
  const pendents = total - enviats;
  const { avisa } = useAvisos();

  return (
    <div className="flex flex-col gap-16">
      <Targeta className={pendents ? "" : "border-emerald-200"}>
        <div className="flex items-start gap-10">
          {pendents ? <Send size={22} className="mt-1 text-indigo-700" aria-hidden="true" /> : <CheckCircle2 size={22} className="mt-1 text-emerald-600" aria-hidden="true" />}
          <div className="flex-1" role="status" aria-live="polite">
            <p className="text-[17px] font-bold text-text-primary">{pendents ? "S'està enviant l'acta" : `Acta enviada${esb.enviadaAt ? ` a les ${hora(esb.enviadaAt)}` : ""}`}</p>
            <p className="mt-2 text-[14px] text-text-secondary">
              {enviats} de {total} {total === 1 ? "part enviada" : "parts enviades"}
              {esb.enviadaAt ? ` · ${fa(esb.enviadaAt)}` : ""}
            </p>
          </div>
        </div>
        <BarraProgres valor={total ? (enviats / total) * 100 : 100} etiqueta="Progrés de l'enviament de l'acta" to={pendents ? "curs" : "ok"} className="mt-12" />
        <ul className="mt-12 flex flex-col gap-6">
          {elements.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-8 text-[14px]">
              <span className="min-w-0 flex-1 truncate">{e.etiqueta.replace(/^Acta [^·]+· /, "")}</span>
              <PillSortida e={e} />
            </li>
          ))}
        </ul>
        {elements.some((e) => e.estat === "ERROR") && (
          <BotoCamp mida="lg" variant="secundari" className="mt-10" onClick={() => void reintenta()}>
            Torna-ho a provar
          </BotoCamp>
        )}
        {actaSrv && (
          <p className="mt-10 text-[14px] font-semibold text-text-primary">
            Estat a la coordinació: <span className={actaSrv.estat === "VALIDADA" ? "text-emerald-800" : actaSrv.estat === "AMB_DISCREPANCIES" || actaSrv.estat === "REBUTJADA" ? "text-red-700" : "text-sky-800"}>{DIAD_ETIQUETES.estatActa[actaSrv.estat]}</span>
          </p>
        )}
      </Targeta>

      {problemesSrv.length > 0 && (
        <Targeta className="border-red-200">
          <Etiqueta as="h2">El servidor ha detectat</Etiqueta>
          <ul className="mt-8 flex flex-col gap-6">
            {problemesSrv.map((p) => (
              <li key={p.id + (p.camp ?? "") + (p.candidaturaId ?? "")} className={`flex items-start gap-6 text-[14px] ${p.nivell === "ERROR" ? "font-semibold text-red-700" : "text-amber-800"}`}>
                {p.nivell === "ERROR" ? <AlertOctagon size={16} className="mt-2 shrink-0" aria-hidden="true" /> : <AlertTriangle size={16} className="mt-2 shrink-0" aria-hidden="true" />}
                {p.missatge}
              </li>
            ))}
          </ul>
          <p className="mt-10 text-[14px] text-text-primary">Comprova-ho amb l&apos;acta en paper abans que es destrueixin les paperetes. Si hi ha un error material, demana a la mesa que el corregeixi i que consti a l&apos;acta de sessió.</p>
        </Targeta>
      )}
      {resposta?.validacio?.ok && problemesSrv.length === 0 && <Avis to="ok">El servidor confirma que les xifres quadren.</Avis>}

      {pendents > 0 && sms && (
        <Targeta>
          <Etiqueta as="h2">Sense dades mòbils? Pla C</Etiqueta>
          <p className="mt-6 text-[14px] text-text-secondary">Envia les xifres per SMS o WhatsApp al coordinador. L&apos;acta i les fotos s&apos;enviaran igualment quan hi hagi connexió.</p>
          <pre className="mt-8 whitespace-pre-wrap break-all rounded-small bg-background p-10 font-mono text-[14px]">{sms}</pre>
          <div className="mt-10 grid grid-cols-2 gap-8">
            {tel && (
              <a href={tel.sms(sms)} className={classeBoto("primari", "lg")}>
                <MessageSquareText size={18} aria-hidden="true" />
                SMS
              </a>
            )}
            <BotoCamp
              mida="lg"
              variant="secundari"
              icona={Copy}
              onClick={() =>
                void navigator.clipboard
                  .writeText(sms)
                  .then(() => avisa("Missatge copiat", { to: "ok" }))
                  .catch(() => avisa("No s'ha pogut copiar", { to: "error" }))
              }
            >
              Copia
            </BotoCamp>
          </div>
        </Targeta>
      )}

      <BotoCamp ample mida="lg" variant="secundari" icona={FilePlus2} onClick={() => setNova(true)}>
        Envia una altra acta o una correcció
      </BotoCamp>
      <DialegConfirmacio
        obert={nova}
        titol="Començar una acta nova?"
        confirma="Comença"
        onCancella={() => setNova(false)}
        onConfirma={() => {
          setNova(false);
          actualitza(() => nouEsborrany(), true);
        }}
      >
        L&apos;acta enviada no es modifica: la nova arribarà a la coordinació com un altre enviament.
      </DialegConfirmacio>
    </div>
  );
}
