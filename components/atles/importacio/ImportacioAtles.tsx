"use client";

/**
 * Importació de l'Atles en quatre passos: tipus i plantilla → fitxer → previsualització
 * amb diff (nous, actualitzacions, sense canvis, errors) → confirmació, aplicació amb
 * progrés i informe descarregable. POST /api/atles/importar (multipart; PREVISUALITZA o APLICA).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CheckCircle2, Download, FileSpreadsheet, FileUp, Map as MapIcon, RotateCcw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { ATLES_API, type AtlesImportFila, type AtlesImportResultat, type AtlesImportTipus } from "@/lib/atles-contracte";
import { baixaBlob, errorApi, descarrega, missatgeError } from "@/components/atles/fitxa/base/api";
import { eleccioActiva, useEleccions } from "@/components/atles/fitxa/base/configuracio";
import { Anunci, Avis, BarraProgres, Camp, CapcaleraPagina, Confirmacio, Panell, Pill, type To } from "@/components/atles/fitxa/base/ui";
import { IMPORT_TIPUS, nombre, relatiu } from "@/components/atles/fitxa/base/format";

type Pas = 1 | 2 | 3 | 4;
type FiltreFila = "TOTES" | AtlesImportFila["accio"];
const AMB_ELECCIO: AtlesImportTipus[] = ["RESULTATS", "CANDIDATS"];
const TO_ACCIO: Record<AtlesImportFila["accio"], To> = { NOU: "ok", ACTUALITZA: "avis", SENSE_CANVIS: "neutre", ERROR: "error" };
const TEXT_ACCIO: Record<AtlesImportFila["accio"], string> = { NOU: "Nou", ACTUALITZA: "Actualització", SENSE_CANVIS: "Sense canvis", ERROR: "Error" };

interface Feina {
  fase: string;
  pct: number | null;
  inici: number;
}

/** Envia el formulari amb XMLHttpRequest per tenir el progrés real de pujada. */
function enviaImportacio(form: FormData, onPujada: (pct: number) => void): Promise<AtlesImportResultat> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", ATLES_API.importar);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.upload.onprogress = (e) => e.lengthComputable && onPujada(Math.round((e.loaded / e.total) * 100));
    // Els fitxers petits poden no emetre cap «progress»: en acabar la pujada passa a la fase següent
    xhr.upload.onload = () => onPujada(100);
    xhr.onerror = () => reject(errorApi("No hi ha connexió amb el servidor.", 0, "XARXA", null));
    xhr.onload = () => {
      const cos = xhr.response as (AtlesImportResultat & { error?: string; code?: string }) | null;
      if (xhr.status >= 200 && xhr.status < 300 && cos) resolve(cos);
      else reject(errorApi(cos?.error ?? (xhr.status === 413 ? "El fitxer és massa gran (màxim 10 MB)." : xhr.status === 403 ? "No tens permís per importar aquest tipus de dades." : "No s'ha pogut processar el fitxer."), xhr.status, cos?.code ?? `HTTP_${xhr.status}`, cos));
    };
    xhr.send(form);
  });
}

export function ImportacioAtles() {
  const toast = useToast();
  const { dades: eleccions } = useEleccions();
  const [pas, setPas] = useState<Pas>(1);
  const [tipus, setTipus] = useState<AtlesImportTipus>("ESTATS");
  const [eleccioId, setEleccioId] = useState("");
  const [fitxer, setFitxer] = useState<File | null>(null);
  const [previ, setPrevi] = useState<AtlesImportResultat | null>(null);
  const [aplicat, setAplicat] = useState<AtlesImportResultat | null>(null);
  const [feina, setFeina] = useState<Feina | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtre, setFiltre] = useState<FiltreFila>("TOTES");
  const [confirma, setConfirma] = useState(false);
  const [arrossega, setArrossega] = useState(false);
  const [n, setN] = useState(100);
  const [, setTic] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (eleccions && !eleccioId) setEleccioId(eleccioActiva(eleccions)?.id ?? eleccions[0]?.id ?? "");
  }, [eleccions, eleccioId]);
  // Temps relatiu de la feina en curs
  useEffect(() => {
    if (!feina) return;
    const t = setInterval(() => setTic((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [feina]);

  const calEleccio = AMB_ELECCIO.includes(tipus);

  const executa = async (mode: "PREVISUALITZA" | "APLICA") => {
    if (!fitxer) return;
    const form = new FormData();
    form.set("fitxer", fitxer);
    form.set("tipus", tipus);
    form.set("mode", mode);
    if (calEleccio && eleccioId) form.set("eleccioId", eleccioId);
    setError(null);
    const inici = Date.now();
    setFeina({ fase: "Pujant el fitxer", pct: 0, inici });
    try {
      const r = await enviaImportacio(form, (p) => setFeina({ fase: p < 100 ? "Pujant el fitxer" : mode === "APLICA" ? "Aplicant els canvis" : "Validant les files", pct: p < 100 ? p : null, inici }));
      if (mode === "PREVISUALITZA") {
        setPrevi(r);
        setFiltre(r.totals.errors && !r.totals.nous && !r.totals.actualitzacions ? "ERROR" : "TOTES");
        setN(100);
        setPas(3);
      } else {
        setAplicat(r);
        setPas(4);
        toast.success(`Importació aplicada: ${r.totals.nous + r.totals.actualitzacions} canvis`);
      }
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut processar el fitxer"));
    } finally {
      setFeina(null);
    }
  };

  const reinicia = () => {
    setPas(1);
    setFitxer(null);
    setPrevi(null);
    setAplicat(null);
    setError(null);
  };

  const plantilla = async (format: "csv" | "xlsx") => {
    try {
      await descarrega(`${ATLES_API.importarPlantilla}?tipus=${tipus}&format=${format}`, `atles-plantilla-${tipus.toLowerCase()}.${format}`);
    } catch (e) {
      toast.error(missatgeError(e, "No s'ha pogut descarregar la plantilla"));
    }
  };

  const tria = (f: File | null | undefined) => {
    if (!f) return;
    if (!/\.(csv|txt|xlsx)$/i.test(f.name)) return setError("Format no admès: puja un fitxer CSV o XLSX.");
    if (f.size > 10 * 1024 * 1024) return setError("El fitxer és massa gran (màxim 10 MB).");
    setError(null);
    setFitxer(f);
  };

  const passos: Array<{ n: Pas; t: string }> = [
    { n: 1, t: "Tipus i plantilla" },
    { n: 2, t: "Fitxer" },
    { n: 3, t: "Previsualització" },
    { n: 4, t: "Informe" },
  ];
  const canvis = previ ? previ.totals.nous + previ.totals.actualitzacions : 0;

  return (
    <div className="max-w-[1100px] w-full mx-auto space-y-16 pb-40">
      <CapcaleraPagina titol="Importació" descripcio="Carrega dades massives a l'Atles. Primer veuràs què canviarà; res no s'escriu fins que ho confirmis. Les files es casen pel codi INE o pel nom del municipi (sense accents ni articles)." />

      <ol className="flex flex-wrap items-center gap-6" aria-label="Passos de la importació">
        {passos.map((p, i) => (
          <li key={p.n} className="flex items-center gap-6" aria-current={pas === p.n ? "step" : undefined}>
            <span className={`inline-flex items-center gap-6 rounded-pill border px-10 py-4 text-[12px] ${pas === p.n ? "border-brand bg-brand text-white font-semibold" : pas > p.n ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-border bg-surface text-text-secondary"}`}>
              {pas > p.n ? <Check size={12} aria-hidden="true" /> : <span className="tabular-nums">{p.n}</span>}
              {p.t}
            </span>
            {i < passos.length - 1 && <ArrowRight size={12} className="text-text-tertiary" aria-hidden="true" />}
          </li>
        ))}
      </ol>

      {feina && <ProgresFeina feina={feina} />}
      {error && (
        <Avis to="error" titol="No s'ha pogut completar" accio={<Button size="sm" variant="secondary" onClick={() => setError(null)} aria-label="Tanca l'avís"><X size={12} aria-hidden="true" /></Button>}>
          {error}
        </Avis>
      )}

      {pas === 1 && (
        <Panell titol="1. Què vols importar?">
          <fieldset>
            <legend className="sr-only">Tipus de dades</legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
              {(Object.keys(IMPORT_TIPUS) as AtlesImportTipus[]).map((t) => (
                <label key={t} className={`flex items-start gap-10 rounded-card border px-12 py-10 cursor-pointer min-h-[72px] transition-colors ${tipus === t ? "border-brand bg-brand-light" : "border-border hover:bg-background"}`}>
                  <input type="radio" name="tipus-import" value={t} checked={tipus === t} onChange={() => setTipus(t)} className="mt-2 accent-[#0f4c81]" />
                  <span>
                    <span className="block text-[13px] font-semibold text-text-primary">{IMPORT_TIPUS[t].nom}</span>
                    <span className="block text-[12px] text-text-secondary leading-snug">{IMPORT_TIPUS[t].descripcio}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          {calEleccio && (
            <div className="mt-14 max-w-[360px]">
              <Camp etiqueta="Elecció" obligatori ajuda="Els resultats i els candidats van lligats a una elecció.">
                {(p) => (
                  <select {...p} value={eleccioId} onChange={(e) => setEleccioId(e.target.value)}>
                    {(eleccions ?? []).map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nom}
                      </option>
                    ))}
                  </select>
                )}
              </Camp>
            </div>
          )}
          <div className="mt-16 flex flex-col sm:flex-row sm:items-center justify-between gap-12 rounded-small bg-background border border-border px-12 py-10">
            <p className="text-[12px] text-text-secondary">Fes servir la plantilla: té les columnes esperades i una fila d&apos;exemple (sense dades reals).</p>
            <div className="flex gap-8 shrink-0">
              <Button variant="secondary" size="sm" onClick={() => plantilla("xlsx")} className="min-h-[32px]">
                <Download size={12} aria-hidden="true" />
                Plantilla XLSX
              </Button>
              <Button variant="secondary" size="sm" onClick={() => plantilla("csv")} className="min-h-[32px]">
                <Download size={12} aria-hidden="true" />
                CSV
              </Button>
            </div>
          </div>
          <div className="mt-16 flex justify-end">
            <Button onClick={() => setPas(2)} disabled={calEleccio && !eleccioId}>
              Continua
              <ArrowRight size={14} aria-hidden="true" />
            </Button>
          </div>
        </Panell>
      )}

      {pas === 2 && (
        <Panell titol={`2. Fitxer · ${IMPORT_TIPUS[tipus].nom}`}>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setArrossega(true);
            }}
            onDragLeave={() => setArrossega(false)}
            onDrop={(e) => {
              e.preventDefault();
              setArrossega(false);
              tria(e.dataTransfer.files?.[0]);
            }}
            className={`flex flex-col items-center justify-center gap-8 rounded-card border-2 border-dashed px-16 py-32 text-center transition-colors ${arrossega ? "border-brand bg-brand-light" : "border-border bg-background/60"}`}
          >
            <FileUp size={24} className="text-text-tertiary" aria-hidden="true" />
            {fitxer ? (
              <>
                <p className="text-[14px] font-semibold text-text-primary flex items-center gap-6">
                  <FileSpreadsheet size={16} className="text-emerald-700" aria-hidden="true" />
                  {fitxer.name}
                </p>
                <p className="text-[12px] text-text-secondary">{fitxer.size < 1024 ? `${fitxer.size} bytes` : `${(fitxer.size / 1024).toLocaleString("ca-ES", { maximumFractionDigits: 0 })} kB`}</p>
                <Button variant="ghost" size="sm" onClick={() => input.current?.click()}>
                  Tria un altre fitxer
                </Button>
              </>
            ) : (
              <>
                <p className="text-[13px] font-semibold text-text-primary">Arrossega aquí el fitxer CSV o XLSX</p>
                <p className="text-[12px] text-text-secondary">o</p>
                <Button variant="secondary" onClick={() => input.current?.click()}>
                  <Upload size={13} aria-hidden="true" />
                  Tria un fitxer
                </Button>
                <p className="text-[11px] text-text-tertiary">Màxim 10 MB. Separador «;» o «,», UTF-8.</p>
              </>
            )}
            <input ref={input} type="file" accept=".csv,.txt,.xlsx" className="sr-only" aria-label="Fitxer a importar" onChange={(e) => tria(e.target.files?.[0])} />
          </div>
          <div className="mt-16 flex justify-between gap-8">
            <Button variant="secondary" onClick={() => setPas(1)} disabled={!!feina}>
              Enrere
            </Button>
            <Button onClick={() => executa("PREVISUALITZA")} disabled={!fitxer} loading={!!feina}>
              Previsualitza
            </Button>
          </div>
        </Panell>
      )}

      {pas === 3 && previ && (
        <Previsualitzacio
          previ={previ}
          filtre={filtre}
          setFiltre={(f) => {
            setFiltre(f);
            setN(100);
          }}
          n={n}
          mesFiles={() => setN((x) => x + 100)}
          peu={
            <div className="flex flex-col-reverse sm:flex-row justify-between gap-8">
              <Button variant="secondary" onClick={() => setPas(2)} disabled={!!feina}>
                <RotateCcw size={13} aria-hidden="true" />
                Canvia el fitxer
              </Button>
              <Button onClick={() => setConfirma(true)} disabled={canvis === 0 || !!feina} loading={!!feina}>
                {canvis === 0 ? "No hi ha res a aplicar" : `Aplica ${nombre(canvis)} ${canvis === 1 ? "canvi" : "canvis"}`}
              </Button>
            </div>
          }
        />
      )}

      {pas === 4 && aplicat && (
        <Panell titol="4. Informe de la importació" icona={CheckCircle2}>
          <Anunci text={`Importació aplicada: ${aplicat.totals.nous} nous, ${aplicat.totals.actualitzacions} actualitzacions, ${aplicat.totals.errors} errors.`} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-10">
            <Total etiqueta="Nous" valor={aplicat.totals.nous} to="ok" />
            <Total etiqueta="Actualitzats" valor={aplicat.totals.actualitzacions} to="avis" />
            <Total etiqueta="Sense canvis" valor={aplicat.totals.senseCanvis} to="neutre" />
            <Total etiqueta="Files amb error (no aplicades)" valor={aplicat.totals.errors} to="error" />
          </div>
          <p className="mt-12 text-[12px] text-text-secondary">La importació ha quedat registrada a l&apos;auditoria. Els estats i les alertes s&apos;han recalculat.</p>
          <div className="mt-16 flex flex-wrap gap-8">
            <Button variant="secondary" onClick={() => baixaBlob(informeCsv(aplicat), `informe-importacio-${tipus.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`)}>
              <Download size={13} aria-hidden="true" />
              Descarrega l&apos;informe (CSV)
            </Button>
            <Link href="/atles" className="inline-flex items-center gap-6 min-h-[36px] px-14 rounded-small border border-border bg-surface text-[13px] font-medium text-text-primary shadow-card hover:bg-background">
              <MapIcon size={13} aria-hidden="true" />
              Veure al mapa
            </Link>
            <Button onClick={reinicia}>Importa un altre fitxer</Button>
          </div>
        </Panell>
      )}

      <Confirmacio
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol={`Aplica ${nombre(canvis)} ${canvis === 1 ? "canvi" : "canvis"}`}
        text={
          <>
            S&apos;escriuran {nombre(previ?.totals.nous ?? 0)} registres nous i {nombre(previ?.totals.actualitzacions ?? 0)} actualitzacions.
            {previ?.totals.errors ? ` Les ${nombre(previ.totals.errors)} files amb error no s'aplicaran.` : ""} L&apos;operació queda a l&apos;auditoria.
          </>
        }
        textBoto="Aplica"
        onConfirma={() => {
          void executa("APLICA");
        }}
      />
    </div>
  );
}

function ProgresFeina({ feina }: { feina: Feina }) {
  return (
    <div role="status" aria-live="polite" className="rounded-card border border-sky-200 bg-sky-50 px-14 py-12">
      <div className="flex items-baseline justify-between gap-8 text-[13px]">
        <span className="font-semibold text-sky-900">
          {feina.fase}…{feina.pct !== null ? ` ${feina.pct} %` : ""}
        </span>
        <span className="text-[12px] text-sky-800">començat {relatiu(new Date(feina.inici))}</span>
      </div>
      {feina.pct !== null ? (
        <BarraProgres valor={feina.pct} to="curs" etiqueta={feina.fase} textValor={`${feina.pct} %`} className="mt-8" />
      ) : (
        <div role="progressbar" aria-label={feina.fase} aria-valuetext="En curs" className="mt-8 h-[8px] w-full rounded-pill bg-sky-100 overflow-hidden">
          <div className="h-full w-1/3 rounded-pill bg-sky-600 animate-pulse motion-reduce:animate-none" />
        </div>
      )}
    </div>
  );
}

function Total({ etiqueta, valor, to, actiu, onClick }: { etiqueta: string; valor: number; to: To; actiu?: boolean; onClick?: () => void }) {
  const cls = { ok: "text-emerald-700", avis: "text-amber-800", neutre: "text-text-primary", error: "text-red-700", curs: "text-sky-800", marca: "text-brand" }[to];
  const contingut = (
    <>
      <span className={`block text-[22px] font-bold tabular-nums ${cls}`}>{nombre(valor)}</span>
      <span className="block text-[12px] text-text-secondary">{etiqueta}</span>
    </>
  );
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={actiu} className={`text-left rounded-card border px-12 py-10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${actiu ? "border-brand bg-brand-light" : "border-border bg-surface hover:bg-background"}`}>
      {contingut}
    </button>
  ) : (
    <div className="rounded-card border border-border bg-surface px-12 py-10">{contingut}</div>
  );
}

/** Com s'ha casat la fila amb un àmbit (codi del servidor → text per a l'usuari). */
const TEXT_RESOLUCIO: Record<string, string> = {
  AMBIT: "per identificador d'àmbit",
  INE: "per codi INE",
  EXACTE: "pel nom exacte",
  SINONIM: "per un nom alternatiu",
  PREFIX: "per l'inici del nom",
  SIMILAR: "per un nom semblant: revisa-ho",
  CAP: "sense coincidència",
};

/** Etiquetes llegibles dels camps habituals del diff. */
const NOM_CAMP: Record<string, string> = {
  estat: "Estat",
  estatManual: "Estat fixat",
  motiu: "Motiu",
  prioritat: "Prioritat",
  etiquetes: "Etiquetes",
  resum: "Resum",
  vots: "Vots",
  percentatge: "Percentatge",
  regidors: "Regidors",
  nom: "Nom",
  sexe: "Sexe",
  ordre: "Ordre",
  suplent: "Suplent",
};

const VALORS: Record<string, string> = { ALTA: "Alta", MITJANA: "Mitjana", BAIXA: "Baixa", D: "Dona", H: "Home", X: "No binari" };

function valorText(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "string" && VALORS[v]) return VALORS[v];
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Sí" : "No";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function Previsualitzacio({ previ, filtre, setFiltre, n, mesFiles, peu }: { previ: AtlesImportResultat; filtre: FiltreFila; setFiltre: (f: FiltreFila) => void; n: number; mesFiles: () => void; peu: React.ReactNode }) {
  const files = useMemo(() => previ.files.filter((f) => filtre === "TOTES" || f.accio === filtre), [previ, filtre]);
  const t = previ.totals;
  const columnes = Object.entries(previ.columnes);
  return (
    <Panell titol={`3. Previsualització · ${nombre(t.files)} files`}>
      <Anunci text={`${t.senseCanvis} sense canvis, ${t.actualitzacions} actualitzacions, ${t.nous} nous i ${t.errors} errors`} />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-10">
        <Total etiqueta="Totes" valor={t.files} to="neutre" actiu={filtre === "TOTES"} onClick={() => setFiltre("TOTES")} />
        <Total etiqueta="Nous" valor={t.nous} to="ok" actiu={filtre === "NOU"} onClick={() => setFiltre("NOU")} />
        <Total etiqueta="Actualitzacions" valor={t.actualitzacions} to="avis" actiu={filtre === "ACTUALITZA"} onClick={() => setFiltre("ACTUALITZA")} />
        <Total etiqueta="Sense canvis" valor={t.senseCanvis} to="neutre" actiu={filtre === "SENSE_CANVIS"} onClick={() => setFiltre("SENSE_CANVIS")} />
        <Total etiqueta="Errors" valor={t.errors} to="error" actiu={filtre === "ERROR"} onClick={() => setFiltre("ERROR")} />
      </div>
      {columnes.length > 0 && (
        <details className="mt-12">
          <summary className="cursor-pointer text-[12px] font-semibold text-text-secondary hover:text-text-primary min-h-[32px] flex items-center">Columnes reconegudes ({columnes.length})</summary>
          <ul className="mt-6 flex flex-wrap gap-6">
            {columnes.map(([c, camp]) => (
              <li key={c}>
                <Pill to="neutre">
                  {c} → {camp}
                </Pill>
              </li>
            ))}
          </ul>
        </details>
      )}
      {t.errors > 0 && <div className="mt-12"><Avis to="avis">Les files amb error no s&apos;aplicaran. Corregeix-les al fitxer i torna&apos;l a pujar si les necessites.</Avis></div>}

      <ul className="mt-14 space-y-8">
        {files.slice(0, n).map((f) => (
          <li key={f.fila} className={`rounded-small border px-12 py-10 ${f.accio === "ERROR" ? "border-red-200" : "border-border"}`}>
            <div className="flex flex-wrap items-center gap-8">
              <span className="text-[11px] tabular-nums text-text-tertiary">Fila {f.fila}</span>
              <Pill to={TO_ACCIO[f.accio]}>{TEXT_ACCIO[f.accio]}</Pill>
              <span className="text-[13px] font-semibold text-text-primary">{f.ambitNom ?? "Àmbit no resolt"}</span>
              {f.resolucio && <span className="text-[11px] text-text-tertiary">({TEXT_RESOLUCIO[f.resolucio] ?? f.resolucio.toLowerCase()})</span>}
            </div>
            {Object.keys(f.canvis).length > 0 && (
              <dl className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-x-16 gap-y-4">
                {Object.entries(f.canvis).map(([camp, c]) => (
                  <div key={camp} className="flex flex-wrap items-baseline gap-6 text-[12px] min-w-0">
                    <dt className="font-medium text-text-secondary">{NOM_CAMP[camp] ?? camp}:</dt>
                    <dd className="flex flex-wrap items-baseline gap-4 min-w-0">
                      {f.accio !== "NOU" && (
                        <>
                          <del className="text-text-tertiary">{valorText(c.abans)}</del>
                          <ArrowRight size={11} className="text-text-tertiary" aria-label="passa a" />
                        </>
                      )}
                      <ins className="no-underline rounded-[4px] bg-amber-50 px-4 text-amber-900 font-medium">{valorText(c.despres)}</ins>
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {f.errors.length > 0 && (
              <ul className="mt-6 space-y-2">
                {f.errors.map((e) => (
                  <li key={e} className="text-[12px] text-red-700">
                    · {e}
                  </li>
                ))}
              </ul>
            )}
            {f.candidats.length > 0 && (
              <p className="mt-6 text-[12px] text-text-secondary">
                Potser volies dir: {f.candidats.map((c) => `${c.nom} (${c.ine})`).join(", ")}. Posa el codi INE al fitxer per assegurar-ho.
              </p>
            )}
          </li>
        ))}
      </ul>
      {files.length === 0 && <p className="mt-12 text-[12px] text-text-secondary">Cap fila en aquesta categoria.</p>}
      {files.length > n && (
        <div className="mt-10 text-center">
          <Button variant="secondary" size="sm" onClick={mesFiles}>
            Mostra&apos;n més ({nombre(files.length - n)} restants)
          </Button>
        </div>
      )}
      <div className="mt-16 pt-12 border-t border-border">{peu}</div>
    </Panell>
  );
}

/** Informe CSV (separador ;, BOM per a Excel). */
function informeCsv(r: AtlesImportResultat): Blob {
  const cel = (s: unknown) => `"${valorText(s).replace(/"/g, '""')}"`;
  const linies = [["Fila", "Resultat", "Àmbit", "Id", "Resolució", "Canvis", "Errors"].map(cel).join(";")];
  for (const f of r.files) {
    const canvis = Object.entries(f.canvis)
      .map(([k, c]) => `${k}: ${valorText(c.abans)} → ${valorText(c.despres)}`)
      .join(" | ");
    linies.push([f.fila, TEXT_ACCIO[f.accio], f.ambitNom ?? "", f.ambitId ?? "", f.resolucio ?? "", canvis, f.errors.join(" | ")].map(cel).join(";"));
  }
  return new Blob(["﻿" + linies.join("\r\n")], { type: "text/csv;charset=utf-8" });
}
