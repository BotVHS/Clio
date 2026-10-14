"use client";

import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Loader2, RotateCcw, ShieldCheck, Upload, UploadCloud } from "lucide-react";
import { DIAD_RUTES, type ImportResposta } from "@/lib/diad-contracte";
import { Button } from "@/components/ui/Button";
import { diadFetch, missatgeError } from "../api";
import { useDiaD } from "../DiaDContext";
import { fmtDataHora, fmtMida, fmtNum, plural } from "../format";
import { Avis, BarraProgres, CapcaleraPagina, ConfirmDialeg, Etiqueta, Panell, Segmentat, SensePermis, StatusPill } from "../ui";

type Tipus = "meses" | "persones" | "resultats";
type Fase = "tria" | "llegint" | "revisio" | "aplicant" | "fet";

const INFO: Record<Tipus, { titol: string; text: string; plantilla: string; nomPlantilla: string; columnes: string }> = {
  meses: {
    titol: "Col·legis i meses",
    text: "Fitxer oficial de meses electorals: s'actualitzen les existents (mateix codi) i se'n creen de noves. Els col·legis es creen a partir del nom i l'adreça.",
    plantilla: DIAD_RUTES.plantillaImportMeses,
    nomPlantilla: "Plantilla de meses (.xlsx)",
    columnes: "provincia, municipi_ine, municipi, districte, seccio, mesa, electors, colegi, adreca",
  },
  persones: {
    titol: "Interventors, apoderats i coordinadors",
    text: "Es deduplica pel DNI. DNI, telèfon i correu es xifren al servidor i mai es mostren en clar a la previsualització. Si el fitxer porta mesa o col·legi, també es crea l'assignació.",
    plantilla: DIAD_RUTES.plantillaImportPersones,
    nomPlantilla: "Plantilla de persones (.xlsx)",
    columnes: "nom, dni, telefon, email, rol, municipi_ine, colegi, mesa, torn",
  },
  resultats: {
    titol: "Resultats per mesa",
    text: "Resultats provisionals o oficials per comparar-los amb el recompte propi. Després d'importar-los es recalculen les discrepàncies de les actes afectades.",
    plantilla: DIAD_RUTES.plantillaImportResultats,
    nomPlantilla: "Plantilla de resultats (.csv)",
    columnes: "mesa (codi), electors, votants, nuls, blanc i una columna per candidatura (sigles)",
  },
};

const RUTA: Record<Tipus, (id: string) => string> = { meses: DIAD_RUTES.importMeses, persones: DIAD_RUTES.importPersones, resultats: DIAD_RUTES.importResultats };

interface Historial {
  tipus: Tipus;
  fitxer: string;
  at: string;
  resultat: NonNullable<ImportResposta["resultat"]>;
  errors: number;
}

/** Noms llegibles dels comptadors extra que retorna el servidor en importar. */
const ETIQUETES_DETALL: Record<string, string> = {
  colegisCreats: "Col·legis nous",
  colegisActualitzats: "Col·legis actualitzats",
  assignacions: "Assignacions creades",
};

export function ImportAssistent() {
  const { eleccioId, can } = useDiaD();
  const qc = useQueryClient();
  const potPersones = can("diad.persones", "EDIT");
  const [tipus, setTipus] = useState<Tipus>("meses");
  const [font, setFont] = useState<"PROVISIONAL" | "OFICIAL">("PROVISIONAL");
  const [fase, setFase] = useState<Fase>("tria");
  const [fitxer, setFitxer] = useState<File | null>(null);
  const [prev, setPrev] = useState<ImportResposta | null>(null);
  const [final, setFinal] = useState<ImportResposta | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirma, setConfirma] = useState(false);
  const [arrossega, setArrossega] = useState(false);
  const [historial, setHistorial] = useState<Historial[]>([]);
  const input = useRef<HTMLInputElement>(null);

  if (!can("diad.import", "EDIT")) return <SensePermis text="Cal el permís «Importacions» per carregar fitxers al Dia D." />;

  const reinicia = () => {
    setFase("tria");
    setFitxer(null);
    setPrev(null);
    setFinal(null);
    setError(null);
    if (input.current) input.current.value = "";
  };

  const envia = async (f: File, mode: "previsualitza" | "confirma") => {
    const fd = new FormData();
    fd.set("fitxer", f);
    fd.set("mode", mode);
    if (tipus === "resultats") fd.set("font", font);
    return diadFetch<ImportResposta>(RUTA[tipus](eleccioId), { method: "POST", body: fd });
  };

  const tria = async (f: File | undefined | null) => {
    if (!f) return;
    if (!/\.(xlsx|xls|csv)$/i.test(f.name)) {
      setError(new Error("Format no admès: cal un fitxer .xlsx, .xls o .csv."));
      return;
    }
    if (f.size > 15 * 1024 * 1024) {
      setError(new Error("El fitxer és massa gran (màxim 15 MB)."));
      return;
    }
    setFitxer(f);
    setError(null);
    setFase("llegint");
    try {
      setPrev(await envia(f, "previsualitza"));
      setFase("revisio");
    } catch (err) {
      setError(err);
      setFase("tria");
    }
  };

  const aplica = async () => {
    if (!fitxer) return;
    setConfirma(false);
    setFase("aplicant");
    setError(null);
    try {
      const r = await envia(fitxer, "confirma");
      setFinal(r);
      setFase("fet");
      if (r.resultat) setHistorial((h) => [{ tipus, fitxer: fitxer.name, at: new Date().toISOString(), resultat: r.resultat!, errors: r.errors.length }, ...h]);
      qc.invalidateQueries({ queryKey: ["diad", eleccioId] });
    } catch (err) {
      setError(err);
      setFase("revisio");
    }
  };

  const info = INFO[tipus];
  const opcions: { valor: Tipus; text: string }[] = [
    { valor: "meses", text: "Col·legis i meses" },
    ...(potPersones ? [{ valor: "persones" as const, text: "Persones" }] : []),
    { valor: "resultats", text: "Resultats" },
  ];
  const PASSOS = ["Tria el fitxer", "Revisa", "Importa"];
  const pas = fase === "tria" || fase === "llegint" ? 0 : fase === "revisio" ? 1 : 2;

  return (
    <div className="space-y-16">
      <CapcaleraPagina titol="Importacions" icona={Upload} descripcio="Carrega fitxers XLSX o CSV. Sempre es fa primer una previsualització sense desar res; només s'importa quan ho confirmes." />

      <div className="flex flex-col gap-10 sm:flex-row sm:items-center sm:justify-between">
        <Segmentat<Tipus>
          etiqueta="Què vols importar"
          valor={tipus}
          onChange={(v) => {
            if (fase === "aplicant") return;
            setTipus(v);
            reinicia();
          }}
          opcions={opcions}
        />
        <ol className="flex items-center gap-6 text-[12px]" aria-label="Passos de la importació">
          {PASSOS.map((p, i) => (
            <li key={p} aria-current={i === pas ? "step" : undefined} className={`flex items-center gap-4 ${i === pas ? "text-brand font-semibold" : i < pas ? "text-emerald-800" : "text-text-secondary"}`}>
              <span className={`w-[20px] h-[20px] rounded-pill flex items-center justify-center text-[11px] font-bold border ${i === pas ? "border-brand bg-brand-light" : i < pas ? "border-emerald-200 bg-emerald-50" : "border-border bg-surface"}`}>
                {i < pas ? <CheckCircle2 size={12} aria-hidden="true" /> : i + 1}
              </span>
              {p}
              {i < PASSOS.length - 1 && <span className="w-[12px] h-[1px] bg-border" aria-hidden="true" />}
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-16 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-16 min-w-0">
          {(fase === "tria" || fase === "llegint") && (
            <Panell titol={info.titol} icona={FileSpreadsheet}>
              <p className="text-[13px] text-text-secondary leading-relaxed">{info.text}</p>
              {tipus === "resultats" && (
                <div className="mt-12">
                  <Etiqueta>Font dels resultats</Etiqueta>
                  <div className="mt-6">
                    <Segmentat<"PROVISIONAL" | "OFICIAL">
                      etiqueta="Font dels resultats"
                      valor={font}
                      onChange={setFont}
                      opcions={[
                        { valor: "PROVISIONAL", text: "Provisionals (nit electoral)" },
                        { valor: "OFICIAL", text: "Oficials (escrutini general)" },
                      ]}
                    />
                  </div>
                </div>
              )}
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
                className={`mt-14 rounded-card border-2 border-dashed px-16 py-28 text-center transition-colors ${arrossega ? "border-brand bg-brand-light" : "border-border bg-background"}`}
              >
                {fase === "llegint" ? (
                  <div aria-live="polite" className="flex flex-col items-center gap-8">
                    <Loader2 size={24} className="text-brand animate-spin motion-reduce:animate-none" aria-hidden="true" />
                    <p className="text-[13px] font-semibold text-text-primary">Llegint {fitxer?.name}…</p>
                    <p className="text-[12px] text-text-secondary">Es reconeixen les columnes i es validen les files. Encara no es desa res.</p>
                    <BarraProgres valor={60} etiqueta="Llegint el fitxer" textValor="En curs" className="max-w-[240px] animate-pulse motion-reduce:animate-none" />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-8">
                    <UploadCloud size={28} className="text-text-tertiary" aria-hidden="true" />
                    <p className="text-[13px] font-semibold text-text-primary">Arrossega el fitxer aquí</p>
                    <p className="text-[12px] text-text-secondary">o</p>
                    <Button onClick={() => input.current?.click()}>
                      <Upload size={14} aria-hidden="true" /> Tria un fitxer
                    </Button>
                    <p className="text-[11px] text-text-secondary">XLSX, XLS o CSV · màxim 15 MB · fins a 20.000 files</p>
                  </div>
                )}
                <input ref={input} type="file" accept=".xlsx,.xls,.csv" className="sr-only" aria-label="Fitxer a importar" onChange={(e) => tria(e.target.files?.[0])} />
              </div>
              {error !== null && (
                <div className="mt-12">
                  <Avis to="error" role="alert">{missatgeError(error)}</Avis>
                </div>
              )}
            </Panell>
          )}

          {(fase === "revisio" || fase === "aplicant") && prev && (
            <Revisio prev={prev} fitxer={fitxer} aplicant={fase === "aplicant"} error={error} onCancel={reinicia} onImporta={() => setConfirma(true)} />
          )}

          {fase === "fet" && final?.resultat && (
            <Panell titol="Importació feta" icona={CheckCircle2}>
              <div role="status" aria-live="polite" className="space-y-12">
                <p className="text-[14px] font-semibold text-emerald-800">S&apos;ha importat {fitxer?.name}.</p>
                <dl className="grid grid-cols-3 gap-8">
                  {(
                    [
                      ["Nous", final.resultat.creats, "ok"],
                      ["Actualitzats", final.resultat.actualitzats, "curs"],
                      ["Omesos", final.resultat.omesos, final.resultat.omesos ? "avis" : "neutre"],
                    ] as const
                  ).map(([k, v, to]) => (
                    <div key={k} className="rounded-small border border-border p-10">
                      <dt className="text-[11px] font-semibold text-text-secondary">{k}</dt>
                      <dd className="mt-2 text-[20px] font-bold tabular-nums text-text-primary">{fmtNum(v)}</dd>
                      <StatusPill to={to} petita senseIcona>
                        {k.toLowerCase()}
                      </StatusPill>
                    </div>
                  ))}
                </dl>
                {final.resultat.detall && Object.keys(final.resultat.detall).length > 0 && (
                  <ul className="flex flex-wrap gap-x-14 gap-y-4 text-[12px] text-text-secondary">
                    {Object.entries(final.resultat.detall).map(([k, v]) => (
                      <li key={k}>
                        {ETIQUETES_DETALL[k] ?? k}: <strong className="tabular-nums text-text-primary">{fmtNum(v)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
                {final.avisos.length > 0 && <LlistaProblemes titol="Avisos" items={final.avisos} to="avis" />}
                <Button variant="secondary" onClick={reinicia}>
                  <RotateCcw size={14} aria-hidden="true" /> Importa un altre fitxer
                </Button>
              </div>
            </Panell>
          )}
        </div>

        <div className="space-y-16">
          <Panell titol="Plantilles" icona={Download}>
            <p className="text-[12px] text-text-secondary leading-relaxed">Les capçaleres es reconeixen encara que no siguin exactes (majúscules, accents, ordre).</p>
            <ul className="mt-10 space-y-6">
              {(["meses", ...(potPersones ? (["persones"] as const) : []), "resultats"] as Tipus[]).map((t) => (
                <li key={t}>
                  <a href={INFO[t].plantilla} download className="inline-flex items-center gap-6 text-[13px] font-medium text-brand hover:underline">
                    <Download size={13} aria-hidden="true" /> {INFO[t].nomPlantilla}
                  </a>
                  <p className="text-[11px] text-text-secondary">{INFO[t].columnes}</p>
                </li>
              ))}
            </ul>
          </Panell>
          {tipus === "persones" && (
            <Panell titol="Protecció de dades" icona={ShieldCheck}>
              <p className="text-[12px] text-text-secondary leading-relaxed">
                Només cal el DNI per a les credencials i el telèfon per al contacte del dia. Confirma que tens el consentiment explícit de cada persona (art. 9.2 RGPD) abans d&apos;importar-les.
              </p>
            </Panell>
          )}
          {historial.length > 0 && (
            <Panell titol="En aquesta sessió" icona={FileSpreadsheet}>
              <ul className="space-y-8">
                {historial.map((h) => (
                  <li key={h.at} className="text-[12px]">
                    <p className="font-semibold text-text-primary truncate">{h.fitxer}</p>
                    <p className="text-text-secondary">
                      {INFO[h.tipus].titol} · {fmtDataHora(h.at)} · {fmtNum(h.resultat.creats)} nous, {fmtNum(h.resultat.actualitzats)} actualitzats
                      {h.errors ? `, ${plural(h.errors, "fila amb error", "files amb error")}` : ""}
                    </p>
                  </li>
                ))}
              </ul>
            </Panell>
          )}
        </div>
      </div>

      <ConfirmDialeg
        obert={confirma}
        onTanca={() => setConfirma(false)}
        titol={`Importar ${prev ? plural(prev.valides, "fila", "files") : ""}?`}
        text={
          prev && prev.errors.length > 0
            ? `Les ${fmtNum(prev.errors.length)} files amb errors s'ometran. Les dades existents amb el mateix codi s'actualitzaran.`
            : "Les dades existents amb el mateix codi s'actualitzaran. L'acció queda registrada a l'auditoria."
        }
        textConfirma="Importa"
        onConfirma={aplica}
      />
    </div>
  );
}

/** Noms llegibles de les claus internes de la mostra. */
const NOMS_COLUMNA: Record<string, string> = {
  fila: "Fila",
  provincia: "Província",
  municipiIne: "INE",
  municipiNom: "Municipi",
  municipi: "Municipi",
  districte: "Districte",
  seccio: "Secció",
  mesa: "Mesa",
  codi: "Codi",
  electors: "Electors",
  colegi: "Col·legi",
  adreca: "Adreça",
  prioritaria: "Prioritària",
  nom: "Nom",
  dni: "DNI",
  telefon: "Telèfon",
  email: "Correu",
  rol: "Rol",
  torn: "Torn",
  votants: "Votants",
  nuls: "Nuls",
  blanc: "Blancs",
  linies: "Candidatures",
};

function Revisio({ prev, fitxer, aplicant, error, onCancel, onImporta }: { prev: ImportResposta; fitxer: File | null; aplicant: boolean; error: unknown; onCancel: () => void; onImporta: () => void }) {
  const columnes = Object.entries(prev.columnes);
  const totes = prev.mostra[0] ? Object.keys(prev.mostra[0]) : [];
  // «fila» primer (és la referència per trobar-la al fitxer), la resta en l'ordre rebut
  const claus = [...totes.filter((c) => c === "fila"), ...totes.filter((c) => c !== "fila")].slice(0, 10);
  const pctValides = prev.files ? (prev.valides / prev.files) * 100 : 0;
  return (
    <Panell titol="Previsualització" icona={FileSpreadsheet} sub={fitxer ? `${fitxer.name} · ${fmtMida(fitxer.size)}` : undefined}>
      <div className="space-y-14">
        <div aria-live="polite">
          <p className="text-[14px] text-text-primary">
            <strong className="tabular-nums">{fmtNum(prev.valides)}</strong> de <strong className="tabular-nums">{fmtNum(prev.files)}</strong> files vàlides
            {prev.errors.length > 0 && <span className="text-red-700"> · {plural(prev.errors.length, "error", "errors")}</span>}
            {prev.avisos.length > 0 && <span className="text-amber-800"> · {plural(prev.avisos.length, "avís", "avisos")}</span>}
          </p>
          <BarraProgres valor={pctValides} etiqueta="Files vàlides" textValor={`${prev.valides} de ${prev.files}`} to={prev.errors.length ? "avis" : "ok"} className="mt-8" />
        </div>
        <div>
          <Etiqueta>Columnes reconegudes</Etiqueta>
          {columnes.length === 0 ? (
            <p className="mt-6 text-[12px] text-red-700">No s&apos;ha reconegut cap columna. Revisa les capçaleres o fes servir la plantilla.</p>
          ) : (
            <ul className="mt-6 flex flex-wrap gap-6">
              {columnes.map(([camp, cap]) => (
                <li key={camp} className="inline-flex items-center gap-4 rounded-pill border border-border bg-background px-8 py-[2px] text-[12px]">
                  <span className="font-semibold text-text-primary">{NOMS_COLUMNA[camp] ?? camp.replace(/^candidatura:/, "")}</span>
                  <span className="text-text-secondary">← «{cap}»</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        {prev.errors.length > 0 && <LlistaProblemes titol="Files amb errors (s'ometran)" items={prev.errors} to="error" />}
        {prev.avisos.length > 0 && <LlistaProblemes titol="Avisos" items={prev.avisos} to="avis" />}
        {prev.mostra.length > 0 && (
          <div>
            <Etiqueta>Mostra ({fmtNum(prev.mostra.length)} primeres files)</Etiqueta>
            <div className="mt-6 overflow-x-auto rounded-small border border-border max-h-[360px]">
              <table className="w-full text-[12px]">
                <caption className="sr-only">Mostra de les files interpretades</caption>
                <thead className="bg-background sticky top-0">
                  <tr>
                    {claus.map((c) => (
                      <th key={c} scope="col" className="px-8 py-6 text-left font-semibold text-text-secondary whitespace-nowrap">
                        {NOMS_COLUMNA[c] ?? c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {prev.mostra.map((f, i) => (
                    <tr key={i} className="border-t border-border">
                      {claus.map((c) => (
                        <td key={c} className="px-8 py-6 whitespace-nowrap tabular-nums text-text-primary">
                          {valorCel(f[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {error !== null && <Avis to="error" role="alert">{missatgeError(error)}</Avis>}
        {aplicant ? (
          <div role="status" aria-live="polite" className="rounded-card border border-sky-200 bg-sky-50 px-12 py-10 text-sky-800">
            <p className="flex items-center gap-8 text-[13px] font-semibold">
              <Loader2 size={15} className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> Important {plural(prev.valides, "fila", "files")}… no tanquis aquesta pàgina.
            </p>
            <BarraProgres valor={70} etiqueta="Important" textValor="En curs" to="curs" className="mt-8 animate-pulse motion-reduce:animate-none" />
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-8 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={onCancel}>
              Tria un altre fitxer
            </Button>
            <Button onClick={onImporta} disabled={prev.valides === 0}>
              <Upload size={14} aria-hidden="true" /> Importa {plural(prev.valides, "fila", "files")}
            </Button>
          </div>
        )}
      </div>
    </Panell>
  );
}

function valorCel(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function LlistaProblemes({ titol, items, to }: { titol: string; items: { fila: number; missatge: string }[]; to: "error" | "avis" }) {
  const [tots, setTots] = useState(false);
  const visibles = tots ? items : items.slice(0, 8);
  return (
    <div className={`rounded-small border ${to === "error" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"} px-12 py-10`}>
      <p className="flex items-center gap-6 text-[12px] font-semibold">
        <AlertCircle size={13} aria-hidden="true" /> {titol} ({fmtNum(items.length)})
      </p>
      <ul className="mt-6 space-y-2 text-[12px]">
        {visibles.map((e, i) => (
          <li key={`${e.fila}-${i}`}>
            <span className="font-semibold tabular-nums">Fila {e.fila}:</span> {e.missatge}
          </li>
        ))}
      </ul>
      {items.length > 8 && (
        <button type="button" onClick={() => setTots(!tots)} className="mt-6 text-[12px] font-semibold underline">
          {tots ? "Mostra'n menys" : `Mostra'ls tots (${fmtNum(items.length)})`}
        </button>
      )}
    </div>
  );
}
