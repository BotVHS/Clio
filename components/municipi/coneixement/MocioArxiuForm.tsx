"use client";

/**
 * Alta i edició d'una moció de l'arxiu. Primer la font (fitxer o text
 * enganxat) amb «Omple amb IA», que proposa les metadades sense desar res;
 * després la fitxa completa: identificació, dates i tema, contingut,
 * resultat i votació, debat i seguiment.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Bot,
  CalendarDays,
  ClipboardPaste,
  FileText,
  Gavel,
  ListChecks,
  Loader2,
  MessagesSquare,
  Sparkles,
  Upload,
  Vote,
  Wand2,
  X,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import { Segmentat, midaFitxer } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import {
  COMPLIMENTS_MOCIO,
  COMPLIMENT_MOCIO_LABEL,
  ORIGENS_MOCIO,
  ORIGEN_MOCIO_LABEL,
  RESULTATS_MOCIO,
  RESULTAT_MOCIO_LABEL,
  TIPUS_MOCIO,
  TIPUS_MOCIO_LABEL,
  normalitzaEtiquetes,
  type ComplimentMocio,
  type EsmenaMocio,
  type ExtraccioMocio,
  type MocioArxiuDetall,
  type MocioArxiuInput,
  type OrigenMocio,
  type ResultatMocio,
  type TipusMocio,
  type VotGrup,
} from "@/lib/municipi-coneixement-api";
import { EsmenesEditor, LlistaEditor, PosicionsEditor, VotacioEditor, XipsInput, ZonaFitxers, omplVotacio } from "./editors";
import { nomGrup } from "./ui";
import { useCreaMocioArxiu, useExtreuMocio, useMocionsArxiu, usePatchMocioArxiu, validaFitxer } from "./useConeixement";

interface FormMocio {
  titol: string;
  presentant: string;
  grupId: string;
  tipus: TipusMocio;
  signants: string;
  adherits: string[];
  dataPresentacio: string;
  dataPle: string;
  tema: string;
  etiquetes: string[];
  origen: OrigenMocio;
  municipiOrigen: string;
  resultat: ResultatMocio;
  votacio: VotGrup[];
  votacioPerPunts: boolean;
  esmenes: EsmenaMocio[];
  resumDebat: string;
  posicionsGrups: Record<string, string>;
  compliment: ComplimentMocio;
  resum: string;
  acords: string[];
  enllac: string;
  notes: string;
  seguiment: string;
  text: string;
}

const BUIT: FormMocio = {
  titol: "",
  presentant: "",
  grupId: "",
  tipus: "ORDINARIA",
  signants: "",
  adherits: [],
  dataPresentacio: "",
  dataPle: "",
  tema: "",
  etiquetes: [],
  origen: "ALTRE_GRUP",
  municipiOrigen: "",
  resultat: "PENDENT",
  votacio: [],
  votacioPerPunts: false,
  esmenes: [],
  resumDebat: "",
  posicionsGrups: {},
  compliment: "NO_APLICA",
  resum: "",
  acords: [],
  enllac: "",
  notes: "",
  seguiment: "",
  text: "",
};

function deDetall(m: MocioArxiuDetall): FormMocio {
  return {
    titol: m.titol,
    presentant: m.presentant,
    grupId: m.grupId ?? "",
    tipus: m.tipus,
    signants: m.signants ?? "",
    adherits: m.adherits,
    dataPresentacio: m.dataPresentacio?.slice(0, 10) ?? "",
    dataPle: m.dataPle?.slice(0, 10) ?? "",
    tema: m.tema ?? "",
    etiquetes: m.etiquetes,
    origen: m.origen,
    municipiOrigen: m.municipiOrigen ?? "",
    resultat: m.resultat,
    votacio: m.votacio,
    votacioPerPunts: m.votacioPerPunts,
    esmenes: m.esmenes,
    resumDebat: m.resumDebat ?? "",
    posicionsGrups: m.posicionsGrups,
    compliment: m.compliment,
    resum: m.resum ?? "",
    acords: m.acords,
    enllac: m.enllac ?? "",
    notes: m.notes ?? "",
    seguiment: m.seguiment ?? "",
    text: m.text,
  };
}

/** Aplica la proposta de l'extracció al formulari (només els camps que hi vénen informats) */
function ambProposta(f: FormMocio, p: ExtraccioMocio["proposta"]): { f: FormMocio; n: number } {
  const out: FormMocio = { ...f };
  let n = 0;
  const str = (k: keyof FormMocio, v: string | null | undefined) => {
    if (v != null && v !== "") {
      (out[k] as string) = v.slice(0, k === "dataPle" || k === "dataPresentacio" ? 10 : undefined);
      n++;
    }
  };
  str("titol", p.titol);
  str("presentant", p.presentant);
  str("grupId", p.grupId);
  str("signants", p.signants);
  str("dataPresentacio", p.dataPresentacio);
  str("dataPle", p.dataPle);
  str("tema", p.tema);
  str("municipiOrigen", p.municipiOrigen);
  str("resum", p.resum);
  str("resumDebat", p.resumDebat);
  str("enllac", p.enllac);
  str("seguiment", p.seguiment);
  str("notes", p.notes);
  if (p.tipus) {
    out.tipus = p.tipus;
    n++;
  }
  if (p.origen) {
    out.origen = p.origen;
    n++;
  }
  if (p.resultat) {
    out.resultat = p.resultat;
    n++;
  }
  if (p.compliment) {
    out.compliment = p.compliment;
    n++;
  }
  if (p.adherits?.length) {
    out.adherits = p.adherits;
    n++;
  }
  if (p.etiquetes?.length) {
    out.etiquetes = normalitzaEtiquetes(p.etiquetes);
    n++;
  }
  if (p.acords?.length) {
    out.acords = p.acords;
    n++;
  }
  if (p.votacio?.length) {
    out.votacio = p.votacio;
    n++;
  }
  if (p.votacioPerPunts != null) out.votacioPerPunts = p.votacioPerPunts;
  if (p.esmenes?.length) {
    out.esmenes = p.esmenes;
    n++;
  }
  if (p.posicionsGrups && Object.keys(p.posicionsGrups).length) {
    out.posicionsGrups = p.posicionsGrups;
    n++;
  }
  if (p.text) out.text = p.text;
  return { f: out, n };
}

function aInput(f: FormMocio): MocioArxiuInput {
  const n = (s: string) => s.trim() || null;
  return {
    titol: f.titol.trim(),
    presentant: f.presentant.trim(),
    grupId: f.grupId || null,
    tipus: f.tipus,
    signants: n(f.signants),
    adherits: f.adherits,
    dataPresentacio: f.dataPresentacio || null,
    dataPle: f.dataPle || null,
    tema: n(f.tema),
    etiquetes: normalitzaEtiquetes(f.etiquetes),
    origen: f.origen,
    municipiOrigen: f.origen === "ALTRE_MUNICIPI" ? n(f.municipiOrigen) : null,
    resultat: f.resultat,
    votacio: f.votacio.filter((v) => v.grup.trim()),
    votacioPerPunts: f.votacioPerPunts,
    esmenes: f.esmenes.filter((e) => e.text.trim() || e.grup.trim()),
    resumDebat: n(f.resumDebat),
    posicionsGrups: Object.fromEntries(Object.entries(f.posicionsGrups).filter(([g, t]) => g.trim() && t.trim())),
    compliment: f.compliment,
    resum: n(f.resum),
    acords: f.acords.map((a) => a.trim()).filter(Boolean),
    enllac: n(f.enllac),
    notes: n(f.notes),
    seguiment: n(f.seguiment),
  };
}

const VOTADA: ResultatMocio[] = ["APROVADA", "APROVADA_ESMENADA", "REBUTJADA"];

export function MocioArxiuForm({ mocio, onDesat, onCancel }: { mocio?: MocioArxiuDetall | null; onDesat: (id: string) => void; onCancel: () => void }) {
  const { basePath } = useMunicipi();
  const toast = useToast();
  const edicio = !!mocio;
  const base = useMocionsArxiu({});
  const grups = useMemo(() => base.data?.grups ?? [], [base.data]);
  const facetes = base.data?.facetes;
  const crea = useCreaMocioArxiu();
  const patch = usePatchMocioArxiu(mocio?.id ?? "");
  const extreu = useExtreuMocio();

  const [f, setF] = useState<FormMocio>(() => (mocio ? deDetall(mocio) : BUIT));
  const [brut, setBrut] = useState(false);
  const [mode, setMode] = useState<"fitxer" | "text">("fitxer");
  const [fitxer, setFitxer] = useState<File | null>(null);
  const [extraccio, setExtraccio] = useState<(ExtraccioMocio & { n: number }) | null>(null);
  const [errors, setErrors] = useState<{ titol?: string; presentant?: string; text?: string; general?: string }>({});
  const titolRef = useRef<HTMLInputElement>(null);

  const canvia = (c: Partial<FormMocio>) => {
    setF((x) => ({ ...x, ...c }));
    setBrut(true);
  };

  // Avisa abans de sortir amb canvis sense desar
  useEffect(() => {
    if (!brut) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [brut]);

  // Grup propi per defecte quan l'origen és «nostra»
  const grupPropi = grups.find((g) => g.propi);
  const presentants = useMemo(() => {
    const s = new Set<string>(grups.map((g) => nomGrup(g)));
    for (const p of facetes?.presentants ?? []) s.add(p);
    return Array.from(s);
  }, [grups, facetes]);

  const triaFitxer = (files: File[]) => {
    const fx = files[0];
    if (!fx) return;
    const err = validaFitxer(fx);
    if (err) {
      setErrors((e) => ({ ...e, text: `${fx.name}: ${err}` }));
      return;
    }
    setErrors((e) => ({ ...e, text: undefined }));
    setFitxer(fx);
    setExtraccio(null);
    setBrut(true);
    if (!f.titol) canvia({ titol: fx.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() });
  };

  const ompleIA = () => {
    const entrada = mode === "fitxer" && fitxer ? { file: fitxer } : f.text.trim() ? { text: f.text } : null;
    if (!entrada) {
      setErrors((e) => ({ ...e, text: mode === "fitxer" ? "Tria primer un fitxer." : "Enganxa primer el text de la moció." }));
      return;
    }
    extreu.mutate(entrada, {
      onSuccess: (r) => {
        const { f: nou, n } = ambProposta(f, r.proposta);
        // En mode fitxer, el text extret queda com a vista prèvia (s'envia el fitxer)
        setF(nou);
        setBrut(true);
        setExtraccio({ ...r, n });
        toast.success(n ? `S'han omplert ${n} camps: revisa'ls abans de desar` : "No s'han pogut deduir dades del text");
      },
      onError: (e) => toast.error(`No s'ha pogut analitzar: ${errorText(e)}`),
    });
  };

  const desa = (e: React.FormEvent) => {
    e.preventDefault();
    const err: typeof errors = {};
    if (!f.titol.trim()) err.titol = "El títol és obligatori.";
    if (!f.presentant.trim()) err.presentant = "Indica qui la presenta.";
    if (!edicio && !(mode === "fitxer" && fitxer) && !f.text.trim()) err.text = "Puja el fitxer o enganxa el text de la moció.";
    setErrors(err);
    if (Object.keys(err).length) {
      if (err.titol || err.presentant) titolRef.current?.focus();
      return;
    }
    const dades = aInput(f);
    const fet = (id: string, missatge: string) => {
      setBrut(false);
      toast.success(missatge);
      onDesat(id);
    };
    if (edicio && mocio) {
      patch.mutate(
        { ...dades, ...(f.text !== mocio.text ? { text: f.text } : {}) },
        { onSuccess: (m) => fet(m.id, "Moció actualitzada"), onError: (x) => setErrors({ general: errorText(x) }) }
      );
    } else {
      const usaFitxer = mode === "fitxer" && fitxer;
      crea.mutate(
        { file: usaFitxer ? fitxer : null, dades: { ...dades, text: usaFitxer ? undefined : f.text } },
        { onSuccess: (m) => fet(m.id, "Moció afegida a l'arxiu"), onError: (x) => setErrors({ general: errorText(x) }) }
      );
    }
  };

  const pendent = crea.isPending || patch.isPending;
  const grupSel = grups.find((g) => g.id === f.grupId);

  return (
    <form onSubmit={desa} noValidate className="max-w-4xl space-y-14">
      <Link
        href={mocio ? `${basePath}/coneixement/mocions/${encodeURIComponent(mocio.id)}` : `${basePath}/coneixement`}
        className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary rounded-small focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <ArrowLeft size={14} aria-hidden /> {mocio ? "Torna a la moció" : "Arxiu de mocions"}
      </Link>
      <div>
        <h2 className="text-[20px] font-bold text-text-primary leading-tight">{edicio ? "Edita la moció" : "Afegeix una moció a l'arxiu"}</h2>
        <p className="text-[13px] text-text-secondary mt-3">
          {edicio ? "Completa el resultat, la votació i el seguiment quan es conegui." : "Puja el document o enganxa'n el text i deixa que la IA t'ompli la fitxa. Després revisa-la i completa el que falti."}
        </p>
      </div>

      {/* ── Font ── */}
      <Seccio id="mocio-font" titol={edicio ? "Text de la moció" : "1. Document"} icon={<FileText size={14} />}>
        {!edicio && (
          <div className="space-y-10">
            <Segmentat<"fitxer" | "text">
              label="Com vols afegir la moció"
              valor={mode}
              onChange={(m) => {
                setMode(m);
                setExtraccio(null);
              }}
              opcions={[
                { id: "fitxer", label: "Puja un fitxer", icon: Upload },
                { id: "text", label: "Enganxa el text", icon: ClipboardPaste },
              ]}
            />
            {mode === "fitxer" ? (
              fitxer ? (
                <div className="flex items-center gap-10 rounded-small border border-border bg-background px-12 py-10">
                  <FileText size={16} className="text-text-tertiary shrink-0" aria-hidden />
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] font-semibold text-text-primary truncate">{fitxer.name}</span>
                    <span className="block text-[11px] text-text-tertiary">{midaFitxer(fitxer.size)}</span>
                  </span>
                  <IconButton label="Treu el fitxer" size={32} onClick={() => setFitxer(null)}>
                    <X size={14} />
                  </IconButton>
                </div>
              ) : (
                <ZonaFitxers onFitxers={triaFitxer} />
              )
            ) : (
              <textarea
                aria-label="Text de la moció"
                value={f.text}
                onChange={(e) => canvia({ text: e.target.value })}
                rows={10}
                maxLength={1_000_000}
                className={`${textareaCls} resize-y`}
                placeholder="Enganxa aquí el text complet de la moció (exposició de motius i acords)…"
              />
            )}
          </div>
        )}
        {edicio && (
          <Field label="Text complet" hint={`${f.text.length.toLocaleString("ca-ES")} caràcters`}>
            <textarea value={f.text} onChange={(e) => canvia({ text: e.target.value })} rows={8} className={`${textareaCls} resize-y`} />
          </Field>
        )}
        {errors.text && (
          <p role="alert" className="mt-6 text-[12px] text-red-700">
            {errors.text}
          </p>
        )}
        <div className="mt-12 flex flex-col sm:flex-row sm:items-center gap-8">
          <ActionButton variant="secondary" onClick={ompleIA} loading={extreu.isPending} disabled={edicio ? !f.text.trim() : mode === "fitxer" ? !fitxer : !f.text.trim()}>
            {!extreu.isPending && <Wand2 size={14} aria-hidden />}
            {extreu.isPending ? "Llegint la moció…" : "Omple amb IA"}
          </ActionButton>
          <p className="text-[11px] text-text-tertiary">Proposa el títol, el presentant, les dates, els acords i el resultat. No desa res fins que no premis «Desa».</p>
        </div>
        {extraccio && (
          <div role="status" className={`mt-10 rounded-small border px-12 py-10 ${extraccio.metode === "IA" ? "border-indigo-200 bg-indigo-50" : "border-amber-200 bg-amber-50"}`}>
            <p className={`flex flex-wrap items-center gap-6 text-[12px] font-semibold ${extraccio.metode === "IA" ? "text-indigo-900" : "text-amber-900"}`}>
              {extraccio.metode === "IA" ? <Sparkles size={13} aria-hidden /> : <Bot size={13} aria-hidden />}
              {extraccio.metode === "IA" ? `Omplert amb IA${extraccio.model ? ` (${extraccio.model.split("/").pop()})` : ""}` : "Omplert amb una lectura automàtica sense IA"}
              <span className="font-normal">· {extraccio.n} camps proposats</span>
            </p>
            {extraccio.metode === "HEURISTICA" && (
              <p className="text-[11px] text-amber-900 mt-2">No hi ha cap model d&apos;IA configurat o ha fallat: la proposta és menys precisa. Revisa-la amb cura.</p>
            )}
            {extraccio.avisos.length > 0 && (
              <ul className="mt-6 space-y-2 text-[12px] text-text-primary list-disc pl-18">
                {extraccio.avisos.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
            {mode === "fitxer" && extraccio.proposta.text && (
              <details className="mt-6">
                <summary className="text-[12px] font-medium text-text-secondary cursor-pointer min-h-[28px] flex items-center">Veure el text extret del fitxer</summary>
                <p className="mt-6 max-h-[220px] overflow-y-auto whitespace-pre-wrap text-[12px] text-text-secondary bg-surface rounded-small border border-border p-10">{extraccio.proposta.text}</p>
              </details>
            )}
          </div>
        )}
      </Seccio>

      {/* ── Identificació ── */}
      <Seccio id="mocio-identificacio" titol={edicio ? "Identificació" : "2. Identificació"} icon={<Gavel size={14} />}>
        <div className="space-y-12">
          <Field label="Títol *">
            <input
              ref={titolRef}
              value={f.titol}
              onChange={(e) => canvia({ titol: e.target.value })}
              maxLength={400}
              aria-invalid={!!errors.titol}
              className={`${controlCls} ${errors.titol ? "border-red-400" : ""}`}
              placeholder="P. ex. Moció per a la millora de la seguretat al barri vell"
            />
            {errors.titol && <span className="block mt-4 text-[12px] text-red-700">{errors.titol}</span>}
          </Field>
          <div className="grid gap-10 sm:grid-cols-2">
            <Field label="Origen">
              <select
                value={f.origen}
                onChange={(e) => {
                  const origen = e.target.value as OrigenMocio;
                  canvia(origen === "PROPIA" && grupPropi && !f.grupId ? { origen, grupId: grupPropi.id, presentant: f.presentant || nomGrup(grupPropi) } : { origen });
                }}
                className={controlCls}
              >
                {ORIGENS_MOCIO.map((o) => (
                  <option key={o} value={o}>
                    {ORIGEN_MOCIO_LABEL[o]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Tipus">
              <select value={f.tipus} onChange={(e) => canvia({ tipus: e.target.value as TipusMocio })} className={controlCls}>
                {TIPUS_MOCIO.map((t) => (
                  <option key={t} value={t}>
                    {TIPUS_MOCIO_LABEL[t]}
                  </option>
                ))}
              </select>
            </Field>
            {f.origen === "ALTRE_MUNICIPI" && (
              <Field label="Municipi d'origen" className="sm:col-span-2">
                <input value={f.municipiOrigen} onChange={(e) => canvia({ municipiOrigen: e.target.value })} maxLength={120} className={controlCls} placeholder="P. ex. Ripoll" />
              </Field>
            )}
            <Field label="Presentada per *" hint="Grup o partit, tal com consta">
              <input
                value={f.presentant}
                list="mocio-presentants"
                onChange={(e) => {
                  const v = e.target.value;
                  const g = grups.find((x) => nomGrup(x) === v || x.nom === v);
                  canvia(g ? { presentant: v, grupId: g.id } : { presentant: v });
                }}
                maxLength={200}
                aria-invalid={!!errors.presentant}
                className={`${controlCls} ${errors.presentant ? "border-red-400" : ""}`}
              />
              <datalist id="mocio-presentants">
                {presentants.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {errors.presentant && <span className="block mt-4 text-[12px] text-red-700">{errors.presentant}</span>}
            </Field>
            <Field label="Grup del municipi" hint="Si el presentant és un grup d'aquest ple">
              <span className="relative block">
                <span className="absolute left-10 top-1/2 -translate-y-1/2 w-[10px] h-[10px] rounded-[2px] pointer-events-none" style={{ backgroundColor: grupSel?.color ?? "#cbd5e1" }} aria-hidden />
                <select
                  value={f.grupId}
                  onChange={(e) => {
                    const g = grups.find((x) => x.id === e.target.value);
                    canvia({ grupId: e.target.value, ...(g && !f.presentant.trim() ? { presentant: nomGrup(g) } : {}) });
                  }}
                  className={`${controlCls} pl-28`}
                >
                  <option value="">Cap / d&apos;un altre lloc</option>
                  {grups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.sigles ? `${g.sigles} — ${g.nom}` : g.nom}
                      {g.propi ? " (nostre)" : g.govern ? " (govern)" : ""}
                      {!g.actiu ? " (antic)" : ""}
                    </option>
                  ))}
                </select>
              </span>
            </Field>
            <Field label="Signants / qui la defensa">
              <input value={f.signants} onChange={(e) => canvia({ signants: e.target.value })} maxLength={300} className={controlCls} />
            </Field>
            <XipsInput label="Grups adherits" valor={f.adherits} onChange={(adherits) => canvia({ adherits })} suggeriments={grups.map(nomGrup)} placeholder="Afegeix un grup" />
          </div>
        </div>
      </Seccio>

      {/* ── Dates i tema ── */}
      <Seccio id="mocio-dates" titol={edicio ? "Dates i tema" : "3. Dates i tema"} icon={<CalendarDays size={14} />}>
        <div className="grid gap-10 sm:grid-cols-2">
          <Field label="Data de presentació">
            <input type="date" value={f.dataPresentacio} onChange={(e) => canvia({ dataPresentacio: e.target.value })} className={controlCls} />
          </Field>
          <Field label="Data del ple">
            <input type="date" value={f.dataPle} onChange={(e) => canvia({ dataPle: e.target.value })} className={controlCls} />
          </Field>
          <Field label="Tema">
            <input value={f.tema} onChange={(e) => canvia({ tema: e.target.value })} list="mocio-temes" maxLength={80} className={controlCls} placeholder="P. ex. Habitatge" />
            <datalist id="mocio-temes">
              {(facetes?.temes ?? []).map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <XipsInput label="Etiquetes" valor={f.etiquetes} onChange={(etiquetes) => canvia({ etiquetes })} suggeriments={facetes?.etiquetes} normalitza={(s) => s.trim().toLowerCase()} />
        </div>
      </Seccio>

      {/* ── Contingut ── */}
      <Seccio id="mocio-contingut" titol={edicio ? "Contingut" : "4. Contingut"} icon={<ListChecks size={14} />} subtitol="Un resum breu i els punts d'acord tal com es van votar.">
        <div className="space-y-12">
          <Field label="Resum">
            <textarea value={f.resum} onChange={(e) => canvia({ resum: e.target.value })} rows={3} maxLength={3000} className={`${textareaCls} resize-y`} />
          </Field>
          <LlistaEditor label="Acords" valor={f.acords} onChange={(acords) => canvia({ acords })} afegeixLabel="Afegeix un acord" buit="Sense acords: afegeix-los o fes servir «Omple amb IA»." />
        </div>
      </Seccio>

      {/* ── Resultat ── */}
      <Seccio id="mocio-resultat" titol={edicio ? "Resultat i votació" : "5. Resultat i votació"} icon={<Vote size={14} />}>
        <div className="space-y-12">
          <div className="grid gap-10 sm:grid-cols-2">
            <Field label="Resultat">
              <select
                value={f.resultat}
                onChange={(e) => {
                  const resultat = e.target.value as ResultatMocio;
                  // En marcar-la com a votada, prepara una fila per grup perquè només calgui ajustar el sentit
                  const prefarcit = VOTADA.includes(resultat) && f.votacio.length === 0 && grups.length ? omplVotacio(grups, resultat === "REBUTJADA" ? "CONTRA" : "FAVOR") : null;
                  canvia(prefarcit ? { resultat, votacio: prefarcit } : { resultat });
                }}
                className={controlCls}
              >
                {RESULTATS_MOCIO.map((r) => (
                  <option key={r} value={r}>
                    {RESULTAT_MOCIO_LABEL[r]}
                  </option>
                ))}
              </select>
            </Field>
            <label className="flex items-center gap-8 min-h-[38px] sm:mt-[22px] text-[13px] text-text-primary">
              <input type="checkbox" checked={f.votacioPerPunts} onChange={(e) => canvia({ votacioPerPunts: e.target.checked })} className="w-[16px] h-[16px] accent-[#0f4c81]" />
              Es va votar per punts
            </label>
          </div>
          <VotacioEditor valor={f.votacio} onChange={(votacio) => canvia({ votacio })} grups={grups} />
          {f.votacioPerPunts && <p className="text-[11px] text-text-tertiary">Detalla el vot de cada punt al resum del debat.</p>}
          <EsmenesEditor valor={f.esmenes} onChange={(esmenes) => canvia({ esmenes })} grups={grups} />
        </div>
      </Seccio>

      {/* ── Debat i seguiment ── */}
      <Seccio id="mocio-debat" titol={edicio ? "Debat i seguiment" : "6. Debat i seguiment"} icon={<MessagesSquare size={14} />}>
        <div className="space-y-12">
          <Field label="Resum del debat">
            <textarea value={f.resumDebat} onChange={(e) => canvia({ resumDebat: e.target.value })} rows={4} maxLength={10_000} className={`${textareaCls} resize-y`} />
          </Field>
          <PosicionsEditor valor={f.posicionsGrups} onChange={(posicionsGrups) => canvia({ posicionsGrups })} grups={grups} />
          <div className="grid gap-10 sm:grid-cols-2">
            <Field label="Compliment dels acords">
              <select value={f.compliment} onChange={(e) => canvia({ compliment: e.target.value as ComplimentMocio })} className={controlCls}>
                {COMPLIMENTS_MOCIO.map((c) => (
                  <option key={c} value={c}>
                    {COMPLIMENT_MOCIO_LABEL[c]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Enllaç" hint="Acta, vídeo del ple, notícia…">
              <input type="url" value={f.enllac} onChange={(e) => canvia({ enllac: e.target.value })} maxLength={1000} className={controlCls} placeholder="https://" />
            </Field>
          </div>
          {f.compliment !== "NO_APLICA" && (
            <Field label="Seguiment del compliment">
              <textarea value={f.seguiment} onChange={(e) => canvia({ seguiment: e.target.value })} rows={3} maxLength={5000} className={`${textareaCls} resize-y`} />
            </Field>
          )}
          <Field label="Notes internes">
            <textarea value={f.notes} onChange={(e) => canvia({ notes: e.target.value })} rows={3} maxLength={5000} className={`${textareaCls} resize-y`} />
          </Field>
        </div>
      </Seccio>

      {/* ── Barra d'accions ── */}
      <div className="sticky bottom-[calc(56px+env(safe-area-inset-bottom))] lg:bottom-0 z-[40] rounded-card border border-border bg-surface/95 backdrop-blur-sm shadow-card-md print:hidden">
        <div className="flex flex-wrap items-center gap-8 px-14 py-10">
          {errors.general ? (
            <p role="alert" className="flex-1 min-w-[200px] text-[12px] text-red-700">
              {errors.general}
            </p>
          ) : (
            <p className="flex-1 min-w-[160px] text-[12px] text-text-tertiary" aria-live="polite">
              {pendent ? (
                <span className="inline-flex items-center gap-6">
                  <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> {fitxer && !edicio ? "Pujant i desant…" : "Desant…"}
                </span>
              ) : brut ? (
                "Hi ha canvis sense desar"
              ) : (
                ""
              )}
            </p>
          )}
          <ActionButton variant="secondary" onClick={onCancel} disabled={pendent}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={pendent}>
            {edicio ? "Desa els canvis" : "Desa a l'arxiu"}
          </ActionButton>
        </div>
      </div>
    </form>
  );
}
