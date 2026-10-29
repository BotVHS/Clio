"use client";

/**
 * Recursos d'una reunió. Dues fases: PREPARACIÓ (documents, textos, decrets,
 * acords, Base de Coneixement, plens i reunions anteriors) i RESULTAT (acta i
 * notes de la reunió). Pujada per arrossegar o triar (PDF, DOCX, TXT, MD, CSV),
 * enganxar un text, afegir un enllaç o referències, l'interruptor «Per a la
 * IA», descàrrega de l'original i eliminació amb confirmació.
 *
 * `mode="resultat"` en mostra només la part d'acta i notes (pestanya «Reunió»).
 */

import { useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Circle,
  ClipboardPaste,
  Download,
  FileText,
  Gavel,
  Link2,
  Loader2,
  MessagesSquare,
  Mic,
  MoreHorizontal,
  NotebookPen,
  ScrollText,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, MenuItem, Modal, Popover, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { Confirmacio } from "@/components/municipi/preparacio/ui";
import { useToast } from "@/components/ui/Toast";
import { TIPUS_RECURS_LABEL, type FaseRecurs, type RecursReunio, type ReunioDetall, type TipusRecurs } from "@/lib/municipi-reunions";
import { SelectorReferencies, type TipusRef } from "./SelectorReferencies";
import { errorText, urlRecurs, useApiReunio, useRecursosMutacions } from "./useReunions";
import { TextAutodesat, plural } from "./ui";

const ACCEPT_DOCS = ".pdf,.docx,.txt,.md,.csv,application/pdf,text/plain,text/markdown,text/csv,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_MB = 40;

const ICONA: Record<TipusRecurs, typeof FileText> = {
  FITXER: FileText,
  TEXT: ClipboardPaste,
  ACTA: NotebookPen,
  NOTES: NotebookPen,
  ENLLAC: Link2,
  DECRET: ScrollText,
  JUNTA_ACORD: Gavel,
  CONEIXEMENT: BookOpen,
  PLE: Mic,
  REUNIO: MessagesSquare,
};

const GRUPS_PREP: Array<{ clau: string; titol: string; tipus: TipusRecurs[] }> = [
  { clau: "docs", titol: "Documents", tipus: ["FITXER"] },
  { clau: "textos", titol: "Textos i enllaços", tipus: ["TEXT", "ENLLAC", "NOTES", "ACTA"] },
  { clau: "decrets", titol: "Decrets", tipus: ["DECRET"] },
  { clau: "acords", titol: "Acords de JGL", tipus: ["JUNTA_ACORD"] },
  { clau: "coneixement", titol: "Base de Coneixement", tipus: ["CONEIXEMENT"] },
  { clau: "plens", titol: "Plens", tipus: ["PLE"] },
  { clau: "reunions", titol: "Reunions anteriors", tipus: ["REUNIO"] },
];

interface Pujada {
  clau: string;
  nom: string;
  estat: "pujant" | "fet" | "error";
  error?: string;
}

export function RecursosPanel({ r, potEditar, mode = "complet" }: { r: ReunioDetall; potEditar: boolean; mode?: "complet" | "resultat" }) {
  const { can } = useMunicipi();
  const m = useRecursosMutacions(r.id);
  const [selector, setSelector] = useState<TipusRef | null>(null);
  const [text, setText] = useState<{ fase: FaseRecurs; tipus: "TEXT" | "ACTA" | "NOTES" | "ENLLAC" } | null>(null);
  const [pujades, setPujades] = useState<Pujada[]>([]);

  const prep = r.recursos.filter((x) => x.fase === "PREPARACIO");
  const result = r.recursos.filter((x) => x.fase === "RESULTAT");

  const puja = async (files: FileList | File[], fase: FaseRecurs, tipus: "FITXER" | "ACTA" | "NOTES") => {
    for (const f of Array.from(files)) {
      const clau = `${f.name}-${f.size}-${Date.now()}`;
      if (f.size > MAX_MB * 1024 * 1024) {
        setPujades((p) => [...p, { clau, nom: f.name, estat: "error", error: `Supera els ${MAX_MB} MB` }]);
        continue;
      }
      if (!/\.(pdf|docx|txt|md|csv)$/i.test(f.name)) {
        setPujades((p) => [...p, { clau, nom: f.name, estat: "error", error: "Format no admès (PDF, DOCX, TXT, MD o CSV)" }]);
        continue;
      }
      setPujades((p) => [...p, { clau, nom: f.name, estat: "pujant" }]);
      try {
        const res = await m.puja.mutateAsync({ fitxer: f, tipus, fase });
        if (!res.afegits.length) throw new Error(res.omesos.join(" · ") || "No s'ha pogut afegir");
        setPujades((p) => p.map((x) => (x.clau === clau ? { ...x, estat: "fet" } : x)));
        window.setTimeout(() => setPujades((p) => p.filter((x) => x.clau !== clau)), 4000);
      } catch (e) {
        setPujades((p) => p.map((x) => (x.clau === clau ? { ...x, estat: "error", error: errorText(e) } : x)));
      }
    }
  };

  const resultat = (
    <Seccio
      id="recursos-resultat"
      titol="Acta i notes de la reunió"
      icon={<NotebookPen size={14} />}
      n={result.length}
      subtitol="El que ha passat: l'acta oficial, les notes de l'equip o altres documents posteriors."
    >
      {potEditar && (
        <>
          <ZonaArrossegar
            id="drop-resultat"
            text="Arrossega-hi l'acta o les notes, o tria els fitxers"
            onFitxers={(f, tipus) => puja(f, "RESULTAT", tipus)}
            tipusPerDefecte="ACTA"
            ambTipus
          />
          <div className="flex flex-wrap gap-6 mt-10">
            <ActionButton size="sm" variant="secondary" onClick={() => setText({ fase: "RESULTAT", tipus: "ACTA" })}>
              <ClipboardPaste size={12} aria-hidden /> Enganxa l&apos;acta o les notes
            </ActionButton>
          </div>
        </>
      )}
      <Cua pujades={pujades} onTreu={(c) => setPujades((p) => p.filter((x) => x.clau !== c))} />
      {result.length > 0 ? (
        <ul className="mt-12 divide-y divide-border rounded-small border border-border">
          {result.map((x) => (
            <FilaRecurs key={x.id} r={r} rec={x} potEditar={potEditar} />
          ))}
        </ul>
      ) : (
        !potEditar && <p className="text-[12px] text-text-secondary">Encara no s&apos;hi ha adjuntat res.</p>
      )}
    </Seccio>
  );

  const dialegs = (
    <>
      <SelectorReferencies r={r} tipus={selector} open={!!selector} onClose={() => setSelector(null)} />
      <DialegText r={r} cfg={text} onClose={() => setText(null)} />
    </>
  );

  if (mode === "resultat") {
    return (
      <>
        {resultat}
        {dialegs}
      </>
    );
  }

  const perIA = prep.filter((x) => x.incloure);
  const resum = GRUPS_PREP.map((g) => ({ ...g, n: perIA.filter((x) => g.tipus.includes(x.tipus)).length }));
  const botons: Array<{ tipus: TipusRef; label: string; icon: typeof FileText; perm: string }> = [
    { tipus: "DECRET", label: "Decrets", icon: ScrollText, perm: "decrets" },
    { tipus: "JUNTA_ACORD", label: "Acords de JGL", icon: Gavel, perm: "juntes" },
    { tipus: "CONEIXEMENT", label: "Base de Coneixement", icon: BookOpen, perm: "coneixement" },
    { tipus: "PLE", label: "Plens anteriors", icon: Mic, perm: "plens" },
    { tipus: "REUNIO", label: "Reunions anteriors", icon: MessagesSquare, perm: "reunions" },
  ];

  return (
    <div className="space-y-16">
      <nav aria-label="Què rebrà la IA" className="rounded-card border border-border bg-surface shadow-card p-14">
        <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-8">Què rebrà la IA per preparar la reunió</p>
        <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-6">
          {resum.map((g) => (
            <li key={g.clau}>
              <a
                href={`#recursos-${g.clau}`}
                className="flex items-start gap-6 rounded-small px-8 py-6 hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
              >
                {g.n ? (
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-1" aria-hidden />
                ) : (
                  <Circle size={14} className="text-slate-300 shrink-0 mt-1" aria-hidden />
                )}
                <span className="min-w-0">
                  <span className="block text-[12px] font-semibold text-text-primary leading-snug">{g.titol}</span>
                  <span className="block text-[11px] text-text-secondary">{g.n ? plural(g.n, "element", "elements") : "Cap encara"}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Seccio
        id="recursos-preparacio"
        titol="Recursos per preparar la reunió"
        icon={<FileText size={14} />}
        n={prep.length}
        subtitol="Documents i antecedents que la IA farà servir per a l'anàlisi prèvia (i per comparar a les conclusions)."
      >
        {potEditar && (
          <>
            <div className="flex flex-wrap gap-6 mb-10">
              <ActionButton size="sm" variant="secondary" onClick={() => setText({ fase: "PREPARACIO", tipus: "TEXT" })}>
                <ClipboardPaste size={12} aria-hidden /> Enganxa un text
              </ActionButton>
              <ActionButton size="sm" variant="secondary" onClick={() => setText({ fase: "PREPARACIO", tipus: "ENLLAC" })}>
                <Link2 size={12} aria-hidden /> Enllaç
              </ActionButton>
              {botons
                .filter((b) => can(b.perm))
                .map(({ tipus, label, icon: Icon }) => (
                  <ActionButton key={tipus} size="sm" variant="secondary" onClick={() => setSelector(tipus)}>
                    <Icon size={12} aria-hidden /> {label}
                  </ActionButton>
                ))}
            </div>
            <ZonaArrossegar id="drop-preparacio" text="Arrossega-hi documents o tria els fitxers" onFitxers={(f) => puja(f, "PREPARACIO", "FITXER")} />
          </>
        )}
        <Cua pujades={pujades} onTreu={(c) => setPujades((p) => p.filter((x) => x.clau !== c))} />
        {prep.length === 0 ? (
          <p className="mt-12 text-[12px] text-text-secondary">
            {potEditar ? "Encara no hi ha recursos. Com més context tingui la IA, millor serà l'anàlisi." : "Encara no hi ha recursos."}
          </p>
        ) : (
          <div className="mt-14 space-y-14">
            {GRUPS_PREP.map((g) => {
              const items = prep.filter((x) => g.tipus.includes(x.tipus));
              if (!items.length) return null;
              return (
                <div key={g.clau} id={`recursos-${g.clau}`} className="scroll-mt-[120px]">
                  <p className="mb-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                    {g.titol} · {items.length}
                  </p>
                  <ul className="divide-y divide-border rounded-small border border-border">
                    {items.map((x) => (
                      <FilaRecurs key={x.id} r={r} rec={x} potEditar={potEditar} />
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </Seccio>

      {resultat}

      <Seccio id="recursos-instruccions" titol="Instruccions per a la IA" icon={<FileText size={14} />} subtitol="Com ha de fer servir aquest material.">
        <TextAutodesat
          reunioId={r.id}
          camp="instruccionsIA"
          valor={r.instruccionsIA}
          potEditar={potEditar}
          files={3}
          label="Instruccions per a la IA"
          placeholder="P. ex. La regidora és nova al càrrec i és tècnica, no política. No volem trencar la negociació de les esmenes: to constructiu."
        />
      </Seccio>

      {dialegs}
    </div>
  );
}

// ─── Zona d'arrossegar ───────────────────────────────────────────────────────

function ZonaArrossegar({
  id,
  text,
  onFitxers,
  ambTipus = false,
  tipusPerDefecte = "FITXER",
}: {
  id: string;
  text: string;
  onFitxers: (f: File[], tipus: "FITXER" | "ACTA" | "NOTES") => void;
  ambTipus?: boolean;
  tipusPerDefecte?: "FITXER" | "ACTA" | "NOTES";
}) {
  const [sobre, setSobre] = useState(false);
  const [tipus, setTipus] = useState<"FITXER" | "ACTA" | "NOTES">(tipusPerDefecte);
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-8">
      {ambTipus && (
        <div role="radiogroup" aria-label="Què hi adjuntes" className="flex flex-wrap gap-6">
          {(
            [
              ["ACTA", "Acta"],
              ["NOTES", "Notes de l'equip"],
              ["FITXER", "Altres"],
            ] as const
          ).map(([v, l]) => (
            <label
              key={v}
              className={`inline-flex items-center h-[32px] px-10 rounded-pill border text-[12px] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                tipus === v ? "border-brand/40 bg-brand-light text-brand font-semibold" : "border-border bg-surface text-text-secondary"
              }`}
            >
              <input type="radio" name={`${id}-tipus`} className="sr-only" checked={tipus === v} onChange={() => setTipus(v)} />
              {l}
            </label>
          ))}
        </div>
      )}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setSobre(true);
        }}
        onDragLeave={() => setSobre(false)}
        onDrop={(e) => {
          e.preventDefault();
          setSobre(false);
          if (e.dataTransfer.files.length) onFitxers(Array.from(e.dataTransfer.files), tipus);
        }}
        className={`flex flex-col sm:flex-row items-center justify-center gap-10 rounded-card border-2 border-dashed px-16 py-16 text-center transition-colors motion-reduce:transition-none ${
          sobre ? "border-brand bg-brand-light/60" : "border-slate-300 bg-background/60"
        }`}
      >
        <Upload size={18} className="text-text-tertiary" aria-hidden />
        <div>
          <p className="text-[13px] font-semibold text-text-primary">{text}</p>
          <p className="text-[11px] text-text-secondary">PDF, DOCX, TXT, MD o CSV · màxim {MAX_MB} MB per fitxer</p>
        </div>
        <ActionButton size="sm" variant="secondary" onClick={() => input.current?.click()} className="h-[36px] sm:h-[28px]">
          Tria els fitxers
        </ActionButton>
        <input
          ref={input}
          id={id}
          type="file"
          multiple
          accept={ACCEPT_DOCS}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            if (e.target.files?.length) onFitxers(Array.from(e.target.files), tipus);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}

function Cua({ pujades, onTreu }: { pujades: Pujada[]; onTreu: (clau: string) => void }) {
  return (
    <ul aria-live="polite" className="mt-8 space-y-4 empty:hidden">
      {pujades.map((p) => (
        <li
          key={p.clau}
          className={`flex items-center gap-8 rounded-small border px-10 py-6 text-[12px] ${
            p.estat === "error" ? "border-red-200 bg-red-50 text-red-800" : p.estat === "fet" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-border bg-surface text-text-secondary"
          }`}
        >
          {p.estat === "pujant" ? (
            <Loader2 size={13} className="animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
          ) : p.estat === "fet" ? (
            <CheckCircle2 size={13} className="shrink-0" aria-hidden />
          ) : (
            <AlertTriangle size={13} className="shrink-0" aria-hidden />
          )}
          <span className="flex-1 min-w-0 truncate">
            {p.nom}
            {p.estat === "pujant" ? " · pujant i extraient el text…" : p.estat === "fet" ? " · afegit" : ` · ${p.error}`}
          </span>
          {p.estat === "error" && (
            <IconButton label={`Treu l'avís de ${p.nom}`} size={28} onClick={() => onTreu(p.clau)}>
              <X size={12} />
            </IconButton>
          )}
        </li>
      ))}
    </ul>
  );
}

// ─── Fila d'un recurs ────────────────────────────────────────────────────────

function fmtSegons(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(ss).padStart(2, "0")}`;
}

function FilaRecurs({ r, rec, potEditar }: { r: ReunioDetall; rec: RecursReunio; potEditar: boolean }) {
  const { basePath } = useMunicipi();
  const api = useApiReunio(r.id);
  const toast = useToast();
  const m = useRecursosMutacions(r.id);
  const [confirma, setConfirma] = useState(false);
  const Icon = ICONA[rec.tipus];

  const href =
    rec.tipus === "ENLLAC" && rec.url && /^https?:\/\//i.test(rec.url)
      ? rec.url
      : rec.refId && !rec.noDisponible
        ? rec.tipus === "DECRET"
          ? `${basePath}/decrets/${encodeURIComponent(rec.refId)}`
          : rec.tipus === "PLE"
            ? `${basePath}/plens/${encodeURIComponent(rec.refId)}${rec.refRang?.inici != null ? `?t=${Math.floor(rec.refRang.inici)}` : ""}`
            : rec.tipus === "REUNIO"
              ? `${basePath}/reunions/${encodeURIComponent(rec.refId)}`
              : rec.tipus === "CONEIXEMENT"
                ? `${basePath}/coneixement/textos/${encodeURIComponent(rec.refId)}`
                : null
        : null;
  const extern = rec.tipus === "ENLLAC";
  const meta = [
    TIPUS_RECURS_LABEL[rec.tipus],
    rec.descripcio && /^\d{4}-\d{2}-\d{2}$/.test(rec.descripcio) ? new Date(`${rec.descripcio}T00:00:00`).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" }) : null,
    rec.mida ? `${(rec.mida / 1024 / 1024).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} MB` : null,
    rec.pagines ? `${rec.pagines} pàg.` : null,
    rec.caracters ? `${rec.caracters.toLocaleString("ca-ES")} caràcters` : null,
    rec.tipus === "PLE" && rec.refRang
      ? rec.refRang.regidorId
        ? `Només les intervencions de ${r.participants.find((p) => p.regidorId === rec.refRang?.regidorId)?.nom ?? "un regidor"}`
        : `${fmtSegons(rec.refRang.inici ?? 0)}–${rec.refRang.fi != null ? fmtSegons(rec.refRang.fi) : "final"}`
      : null,
  ].filter(Boolean);

  const canviaIA = () =>
    m.actualitza.mutate({ rid: rec.id, incloure: !rec.incloure }, { onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) });

  return (
    <li className="flex items-center gap-10 px-10 py-8 min-h-[48px]">
      <Icon size={14} className="text-text-tertiary shrink-0" aria-hidden />
      <div className="flex-1 min-w-0">
        {href ? (
          extern ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="block text-[13px] font-medium text-brand hover:underline truncate">
              {rec.nom}
            </a>
          ) : (
            <Link href={href} className="block text-[13px] font-medium text-brand hover:underline truncate">
              {rec.nom}
            </Link>
          )
        ) : (
          <p className="text-[13px] font-medium text-text-primary truncate">{rec.nom}</p>
        )}
        <p className="text-[11px] text-text-secondary truncate">{meta.join(" · ")}</p>
        {rec.noDisponible && (
          <p className="flex items-center gap-4 text-[11px] text-amber-800">
            <AlertTriangle size={11} aria-hidden /> La font ja no existeix o no hi tens accés
          </p>
        )}
      </div>
      <label className="inline-flex items-center gap-6 shrink-0 cursor-pointer">
        <span className="hidden sm:inline text-[11px] text-text-secondary">Per a la IA</span>
        <button
          type="button"
          role="switch"
          aria-checked={rec.incloure}
          aria-label={`Inclou «${rec.nom}» per a la IA`}
          disabled={!potEditar}
          onClick={canviaIA}
          className={`relative w-[32px] h-[20px] rounded-full transition-colors motion-reduce:transition-none disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
            rec.incloure ? "bg-brand" : "bg-slate-300"
          }`}
        >
          <span className={`absolute top-[2px] w-[16px] h-[16px] rounded-full bg-white shadow transition-all motion-reduce:transition-none ${rec.incloure ? "left-[14px]" : "left-[2px]"}`} />
        </button>
      </label>
      {(rec.teFitxer || potEditar) && (
        <Popover
          align="right"
          width={230}
          trigger={(o, toggle) => (
            <IconButton label={`Accions de «${rec.nom}»`} size={32} onClick={toggle} aria-expanded={o} aria-haspopup="menu">
              <MoreHorizontal size={15} />
            </IconButton>
          )}
        >
          {(close) => (
            <div role="menu">
              {rec.teFitxer && (
                <a
                  role="menuitem"
                  href={urlRecurs(api, rec.id)}
                  download
                  onClick={close}
                  className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] text-text-primary hover:bg-background"
                >
                  <Download size={14} className="text-text-tertiary" aria-hidden /> Descarrega l&apos;original
                </a>
              )}
              {potEditar && (
                <MenuItem
                  role="menuitem"
                  onClick={() => {
                    close();
                    m.actualitza.mutate(
                      { rid: rec.id, fase: rec.fase === "PREPARACIO" ? "RESULTAT" : "PREPARACIO" },
                      { onError: (e) => toast.error(`No s'ha pogut moure: ${errorText(e)}`) }
                    );
                  }}
                >
                  <NotebookPen size={14} className="text-text-tertiary" aria-hidden />
                  {rec.fase === "PREPARACIO" ? "Mou-lo al resultat de la reunió" : "Mou-lo a la preparació"}
                </MenuItem>
              )}
              {potEditar && (
                <MenuItem
                  role="menuitem"
                  tone="danger"
                  onClick={() => {
                    close();
                    setConfirma(true);
                  }}
                >
                  <Trash2 size={14} aria-hidden /> Treu-lo
                </MenuItem>
              )}
            </div>
          )}
        </Popover>
      )}
      <Confirmacio
        open={confirma}
        onClose={() => setConfirma(false)}
        titol="Treure el recurs?"
        text={
          rec.teFitxer || ["TEXT", "ACTA", "NOTES"].includes(rec.tipus) ? (
            <>
              S&apos;esborrarà «{rec.nom}» d&apos;aquesta reunió, amb el fitxer i el text. <strong>No es pot desfer.</strong>
            </>
          ) : (
            <>Es traurà «{rec.nom}» dels recursos de la reunió. L&apos;original no s&apos;esborra de Clio.</>
          )
        }
        accio="Treu-lo"
        loading={m.elimina.isPending}
        onConfirm={() =>
          m.elimina.mutate(rec.id, {
            onSuccess: () => {
              setConfirma(false);
              toast.success("Recurs tret");
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </li>
  );
}

// ─── Enganxar un text o un enllaç ────────────────────────────────────────────

function DialegText({ r, cfg, onClose }: { r: ReunioDetall; cfg: { fase: FaseRecurs; tipus: "TEXT" | "ACTA" | "NOTES" | "ENLLAC" } | null; onClose: () => void }) {
  const toast = useToast();
  const m = useRecursosMutacions(r.id);
  const [tipus, setTipus] = useState<"TEXT" | "ACTA" | "NOTES" | "ENLLAC">("TEXT");
  const [nom, setNom] = useState("");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [obertPer, setObertPer] = useState<typeof cfg>(null);

  // En obrir-se, adopta el tipus demanat
  if (cfg && cfg !== obertPer) {
    setObertPer(cfg);
    setTipus(cfg.tipus);
    setNom("");
    setText("");
    setUrl("");
    setError(null);
  }
  if (!cfg) return null;
  const enllac = tipus === "ENLLAC";
  const resultat = cfg.fase === "RESULTAT";

  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    const n = nom.trim() || (tipus === "ACTA" ? "Acta de la reunió" : tipus === "NOTES" ? "Notes de l'equip" : "");
    if (!n) return setError("Posa-hi un nom.");
    if (enllac && !/^https?:\/\/\S+$/i.test(url.trim())) return setError("Escriu una adreça que comenci per http:// o https://.");
    if (!enllac && !text.trim()) return setError("Enganxa-hi el text.");
    m.afegeixText.mutate(
      { tipus, nom: n.slice(0, 200), text: enllac ? null : text, url: enllac ? url.trim() : null, fase: cfg.fase },
      {
        onSuccess: () => {
          toast.success(enllac ? "Enllaç afegit" : "Text afegit");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal open={!!cfg} onClose={onClose} title={enllac ? "Afegeix un enllaç" : resultat ? "Enganxa l'acta o les notes" : "Enganxa un text"} width={600}>
      <form onSubmit={envia} className="space-y-12" noValidate>
        {resultat && (
          <div role="radiogroup" aria-label="Tipus de text" className="flex flex-wrap gap-6">
            {(
              [
                ["ACTA", "Acta"],
                ["NOTES", "Notes de l'equip"],
                ["TEXT", "Altres"],
              ] as const
            ).map(([v, l]) => (
              <label
                key={v}
                className={`inline-flex items-center h-[32px] px-10 rounded-pill border text-[12px] cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                  tipus === v ? "border-brand/40 bg-brand-light text-brand font-semibold" : "border-border bg-surface text-text-secondary"
                }`}
              >
                <input type="radio" name="tipus-text-recurs" className="sr-only" checked={tipus === v} onChange={() => setTipus(v)} />
                {l}
              </label>
            ))}
          </div>
        )}
        <Field label="Nom">
          <input
            autoFocus
            value={nom}
            onChange={(e) => setNom(e.target.value)}
            maxLength={200}
            placeholder={enllac ? "P. ex. Pressupost 2027 al portal de transparència" : tipus === "ACTA" ? "Acta de la reunió" : "P. ex. Correu de la regidora del 3 de novembre"}
            className={controlCls}
          />
        </Field>
        {enllac ? (
          <Field label="Adreça" hint="La IA no visita l'enllaç: en rebrà el nom i l'adreça com a referència.">
            <input value={url} onChange={(e) => setUrl(e.target.value)} type="url" maxLength={600} placeholder="https://" className={controlCls} />
          </Field>
        ) : (
          <Field label="Text">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} className={`${textareaCls} resize-y text-[13px]`} />
          </Field>
        )}
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <ActionButton variant="secondary" onClick={onClose}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={m.afegeixText.isPending}>
            Afegeix-lo
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
