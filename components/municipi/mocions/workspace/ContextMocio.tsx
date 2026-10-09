"use client";

/**
 * Context de la moció: adjunts propis (fitxer o text enganxat), textos i
 * mocions de la Base de Coneixement vinculats (amb cercador), suggeriments
 * automàtics amb un clic per vincular, i resultats del cercador municipal.
 */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookOpen,
  ClipboardPaste,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  Gavel,
  Link2,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Unlink,
  X,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, IconButton, Modal, SearchInput, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { Seccio } from "@/components/municipi/decrets/detall/comu";
import { useToast } from "@/components/ui/Toast";
import { Confirmacio, Segmentat, dataCurta } from "@/components/municipi/preparacio/ui";
import { errorText } from "@/components/municipi/preparacio/usePreparacio";
import { TIPUS_TEXT_CONEIXEMENT_LABEL, type TipusTextConeixement } from "@/lib/municipi-coneixement-api";
import { TIPUS_ADJUNT_MOCIO, TIPUS_ADJUNT_MOCIO_LABEL, type AdjuntMocio } from "@/lib/municipi-mocions-api";
import { ZonaFitxers } from "@/components/municipi/coneixement/editors";
import { ResultatXip, descarregaFitxer } from "@/components/municipi/coneixement/ui";
import { useMocionsArxiu, useTextos, validaFitxer } from "@/components/municipi/coneixement/useConeixement";
import { useAfegeixAdjunt, useEsborraAdjunt, useSuggeriments, urlAdjunt } from "../useMocions";
import { useMocioCtx } from "./context";
import { DossierModal } from "./DossierModal";

type TipusAdjunt = (typeof TIPUS_ADJUNT_MOCIO)[number];

function etiquetaTipusText(t: string): string {
  return TIPUS_TEXT_CONEIXEMENT_LABEL[t as TipusTextConeixement] ?? t;
}
function etiquetaTipusAdjunt(t: string): string {
  return TIPUS_ADJUNT_MOCIO_LABEL[t as TipusAdjunt] ?? t;
}

export function ContextMocio() {
  const { m } = useMocioCtx();
  const [dossier, setDossier] = useState(false);
  const total = m.adjunts.length + m.context.textos.length + m.context.mocions.length;
  return (
    <div className="space-y-16 min-w-0">
      <div className="rounded-card border border-border bg-surface shadow-card px-14 py-10 flex flex-wrap items-center gap-x-12 gap-y-6">
        <BookOpen size={14} className="text-text-tertiary" aria-hidden />
        <p className="flex-1 min-w-[200px] text-[12px] text-text-secondary">
          La IA rebrà <strong className="text-text-primary">{total}</strong> {total === 1 ? "font de context pròpia" : "fonts de context pròpies"}
          {m.preparacioId ? ", el dossier del ple vinculat" : ""}, el cercador municipal{m.potCorpus ? " i el corpus del partit" : ""}.
        </p>
        <button
          type="button"
          onClick={() => setDossier(true)}
          className="inline-flex items-center gap-5 min-h-[32px] px-8 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          <FileJson size={13} aria-hidden /> Veure el dossier que rep la IA
        </button>
      </div>
      <Adjunts />
      <ConeixementVinculat />
      <Suggeriments />
      <DossierModal id={m.id} open={dossier} onClose={() => setDossier(false)} />
    </div>
  );
}

// ─── Adjunts ─────────────────────────────────────────────────────────────────

interface Pujada {
  clau: string;
  nom: string;
  estat: "pujant" | "error";
  error?: string;
}

function Adjunts() {
  const { m, potEditar } = useMocioCtx();
  const { apiBase } = useMunicipi();
  const toast = useToast();
  const afegeix = useAfegeixAdjunt(m.id);
  const esborra = useEsborraAdjunt(m.id);
  const [tipus, setTipus] = useState<TipusAdjunt>("CONTEXT");
  const [pujades, setPujades] = useState<Pujada[]>([]);
  const [enganxa, setEnganxa] = useState(false);
  const [confirma, setConfirma] = useState<AdjuntMocio | null>(null);

  const puja = async (files: File[]) => {
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const clau = `${Date.now()}-${i}`;
      const err = validaFitxer(f);
      if (err) {
        setPujades((p) => [...p, { clau, nom: f.name, estat: "error", error: err }]);
        continue;
      }
      setPujades((p) => [...p, { clau, nom: f.name, estat: "pujant" }]);
      try {
        await afegeix.mutateAsync({ file: f, tipus });
        setPujades((p) => p.filter((u) => u.clau !== clau));
        toast.success(`«${f.name}» afegit al context`);
      } catch (e) {
        setPujades((p) => p.map((u) => (u.clau === clau ? { ...u, estat: "error", error: errorText(e) } : u)));
      }
    }
  };

  return (
    <Seccio
      id="context-adjunts"
      titol="Documents propis"
      icon={<Paperclip size={14} />}
      n={m.adjunts.length}
      subtitol="Dades, informes, notícies o mocions de referència només per a aquesta moció."
      dreta={
        potEditar ? (
          <ActionButton size="sm" variant="secondary" onClick={() => setEnganxa(true)}>
            <ClipboardPaste size={12} aria-hidden /> Enganxa
          </ActionButton>
        ) : undefined
      }
    >
      {potEditar && (
        <div className="space-y-8 mb-12">
          <label className="flex flex-wrap items-center gap-8">
            <span className="text-[12px] text-text-secondary">Tipus dels fitxers</span>
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusAdjunt)} className={`${controlCls} h-[32px] w-auto text-[12px] pr-28`}>
              {TIPUS_ADJUNT_MOCIO.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_ADJUNT_MOCIO_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          <ZonaFitxers multiple compacte onFitxers={(f) => void puja(f)} />
          {pujades.length > 0 && (
            <ul aria-live="polite" className="space-y-4">
              {pujades.map((u) => (
                <li
                  key={u.clau}
                  className={`flex items-center gap-8 rounded-small border px-10 py-6 text-[12px] ${u.estat === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-indigo-200 bg-indigo-50 text-indigo-800"}`}
                >
                  {u.estat === "error" ? <AlertCircle size={13} className="shrink-0" aria-hidden /> : <Loader2 size={13} className="shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
                  <span className="flex-1 min-w-0 truncate font-medium">{u.nom}</span>
                  <span className="shrink-0 hidden sm:inline">{u.estat === "error" ? u.error : "Pujant i extraient el text…"}</span>
                  {u.estat === "error" && (
                    <IconButton label="Treu l'avís" size={28} onClick={() => setPujades((p) => p.filter((x) => x.clau !== u.clau))}>
                      <X size={12} />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {m.adjunts.length === 0 ? (
        <p className="text-[12px] text-text-tertiary">Cap document propi.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border -mx-14 sm:-mx-16">
          {m.adjunts.map((a) => (
            <li key={a.id} className="flex items-center gap-8 px-14 sm:px-16 py-8">
              <FileText size={14} className="text-text-tertiary shrink-0" aria-hidden />
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-text-primary truncate">{a.nom}</p>
                <p className="text-[11px] text-text-tertiary">
                  {etiquetaTipusAdjunt(a.tipus)} · {a.caracters.toLocaleString("ca-ES")} caràcters{a.teFitxer ? "" : " · text enganxat"}
                </p>
              </div>
              {a.teFitxer && (
                <IconButton
                  label={`Descarrega «${a.nom}»`}
                  size={32}
                  onClick={() => descarregaFitxer(urlAdjunt(apiBase, m.id, a.id), a.nom).catch((e: unknown) => toast.error(errorText(e)))}
                >
                  <Download size={14} />
                </IconButton>
              )}
              {potEditar && (
                <IconButton label={`Elimina «${a.nom}»`} tone="danger" size={32} onClick={() => setConfirma(a)}>
                  <Trash2 size={14} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      <Confirmacio
        open={!!confirma}
        onClose={() => setConfirma(null)}
        titol="Eliminar el document?"
        text={<>La IA deixarà de tenir en compte «{confirma?.nom}».</>}
        accio="Elimina"
        loading={esborra.isPending}
        onConfirm={() =>
          confirma &&
          esborra.mutate(confirma.id, {
            onSuccess: () => {
              setConfirma(null);
              toast.success("Document eliminat");
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
      {potEditar && <EnganxaAdjunt open={enganxa} onClose={() => setEnganxa(false)} />}
    </Seccio>
  );
}

function EnganxaAdjunt({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { m } = useMocioCtx();
  const toast = useToast();
  const afegeix = useAfegeixAdjunt(m.id);
  const [nom, setNom] = useState("");
  const [tipus, setTipus] = useState<TipusAdjunt>("CONTEXT");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return setError("Enganxa-hi el text.");
    setError(null);
    afegeix.mutate(
      { nom: nom.trim() || TIPUS_ADJUNT_MOCIO_LABEL[tipus], text, tipus },
      {
        onSuccess: () => {
          toast.success("Text afegit al context");
          setNom("");
          setText("");
          onClose();
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };
  return (
    <Modal open={open} onClose={() => !afegeix.isPending && onClose()} title="Enganxa un text de context" width={620}>
      <form onSubmit={envia} className="space-y-12" noValidate>
        <div className="grid gap-10 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field label="Nom">
            <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} autoFocus className={controlCls} placeholder="P. ex. Dades d'incidències 2025" />
          </Field>
          <Field label="Tipus">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusAdjunt)} className={controlCls}>
              {TIPUS_ADJUNT_MOCIO.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_ADJUNT_MOCIO_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Text" hint={text ? `${text.length.toLocaleString("ca-ES")} caràcters` : undefined}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={10} maxLength={400_000} className={`${textareaCls} resize-y`} />
        </Field>
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8">
          <ActionButton variant="secondary" onClick={onClose} disabled={afegeix.isPending}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={afegeix.isPending}>
            Afegeix
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}

// ─── Base de Coneixement vinculada ───────────────────────────────────────────

function ConeixementVinculat() {
  const { m, potEditar, desa } = useMocioCtx();
  const { basePath, can } = useMunicipi();
  const [selector, setSelector] = useState(false);
  const textIds = m.context.textos.map((t) => t.id);
  const mocioIds = m.context.mocions.map((x) => x.id);
  const n = textIds.length + mocioIds.length;
  const potCercar = can("coneixement");

  return (
    <Seccio
      id="context-coneixement"
      titol="De la Base de Coneixement"
      icon={<BookOpen size={14} />}
      n={n}
      subtitol="Textos de referència i mocions de l'arxiu que la IA ha de llegir."
      dreta={
        potEditar && potCercar ? (
          <ActionButton size="sm" variant="secondary" onClick={() => setSelector(true)}>
            <Plus size={12} aria-hidden /> Afegeix
          </ActionButton>
        ) : undefined
      }
    >
      {n === 0 ? (
        <p className="text-[12px] text-text-tertiary">
          Res vinculat encara.{" "}
          {potEditar && (potCercar ? "Cerca-hi textos i mocions o fes servir els suggeriments de sota." : "Pots vincular els suggeriments de sota.")}
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border -mx-14 sm:-mx-16">
          {m.context.textos.map((t) => (
            <li key={`t-${t.id}`} className="flex items-center gap-8 px-14 sm:px-16 py-8">
              <FileText size={14} className="text-text-tertiary shrink-0" aria-hidden />
              <div className="flex-1 min-w-0">
                {potCercar ? (
                  <Link href={`${basePath}/coneixement/textos/${encodeURIComponent(t.id)}`} className="block text-[13px] font-medium text-text-primary hover:text-brand truncate">
                    {t.titol}
                  </Link>
                ) : (
                  <p className="text-[13px] font-medium text-text-primary truncate">{t.titol}</p>
                )}
                <p className="text-[11px] text-text-tertiary">
                  {etiquetaTipusText(t.tipus)} · {t.caracters.toLocaleString("ca-ES")} caràcters
                </p>
              </div>
              {potEditar && (
                <IconButton label={`Desvincula «${t.titol}»`} size={32} onClick={() => void desa({ contextTextIds: textIds.filter((x) => x !== t.id) }, "Desvinculat")}>
                  <Unlink size={14} />
                </IconButton>
              )}
            </li>
          ))}
          {m.context.mocions.map((x) => (
            <li key={`m-${x.id}`} className="flex items-center gap-8 px-14 sm:px-16 py-8">
              <Gavel size={14} className="text-text-tertiary shrink-0" aria-hidden />
              <div className="flex-1 min-w-0">
                {potCercar ? (
                  <Link href={`${basePath}/coneixement/mocions/${encodeURIComponent(x.id)}`} className="block text-[13px] font-medium text-text-primary hover:text-brand truncate">
                    {x.titol}
                  </Link>
                ) : (
                  <p className="text-[13px] font-medium text-text-primary truncate">{x.titol}</p>
                )}
                <p className="text-[11px] text-text-tertiary">
                  {x.presentant}
                  {x.dataPle ? ` · ${dataCurta(x.dataPle)}` : ""}
                </p>
              </div>
              <ResultatXip resultat={x.resultat} size="xs" />
              {potEditar && (
                <IconButton label={`Desvincula «${x.titol}»`} size={32} onClick={() => void desa({ contextMocioIds: mocioIds.filter((y) => y !== x.id) }, "Desvinculada")}>
                  <Unlink size={14} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}
      {potEditar && potCercar && <SelectorConeixement open={selector} onClose={() => setSelector(false)} />}
    </Seccio>
  );
}

function SelectorConeixement({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { m, desa, desant } = useMocioCtx();
  const [seccio, setSeccio] = useState<"textos" | "mocions">("textos");
  const [q, setQ] = useState("");
  const [qd, setQd] = useState("");
  const [textIds, setTextIds] = useState<string[]>([]);
  const [mocioIds, setMocioIds] = useState<string[]>([]);
  useEffect(() => {
    if (open) {
      setTextIds(m.context.textos.map((t) => t.id));
      setMocioIds(m.context.mocions.map((x) => x.id));
      setQ("");
      setQd("");
    }
  }, [open, m.context]);
  useEffect(() => {
    const t = window.setTimeout(() => setQd(q), 300);
    return () => window.clearTimeout(t);
  }, [q]);
  const textos = useTextos({ q: qd || undefined }, open && seccio === "textos");
  const mocions = useMocionsArxiu({ q: qd || undefined }, open && seccio === "mocions");
  const consulta = seccio === "textos" ? textos : mocions;
  const toggle = (llista: string[], set: (v: string[]) => void, id: string) => set(llista.includes(id) ? llista.filter((x) => x !== id) : [...llista, id]);
  const canvis = useMemo(() => {
    const a = new Set(m.context.textos.map((t) => t.id));
    const b = new Set(m.context.mocions.map((x) => x.id));
    return textIds.length !== a.size || textIds.some((x) => !a.has(x)) || mocioIds.length !== b.size || mocioIds.some((x) => !b.has(x));
  }, [textIds, mocioIds, m.context]);

  return (
    <Modal open={open} onClose={() => !desant && onClose()} title="Afegeix context de la Base de Coneixement" subtitle="Marca els textos i les mocions de l'arxiu que la IA ha de llegir." width={680}>
      <div className="space-y-10">
        <div className="flex flex-wrap items-center gap-8">
          <Segmentat<"textos" | "mocions">
            label="Tipus de material"
            valor={seccio}
            onChange={setSeccio}
            opcions={[
              { id: "textos", label: "Textos", icon: FileText, n: textIds.length || undefined },
              { id: "mocions", label: "Mocions", icon: Gavel, n: mocioIds.length || undefined },
            ]}
          />
          <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca…" aria-label="Cerca a la Base de Coneixement" wrapperClassName="flex-1 min-w-[180px]" autoFocus />
        </div>
        <div className="min-h-[200px] max-h-[50vh] overflow-y-auto rounded-small border border-border" aria-busy={consulta.isFetching}>
          {consulta.isLoading ? (
            <p className="flex items-center gap-6 p-12 text-[12px] text-text-tertiary">
              <Loader2 size={12} className="animate-spin motion-reduce:animate-none" aria-hidden /> Cercant…
            </p>
          ) : consulta.isError ? (
            <p className="p-12 text-[12px] text-red-700">{errorText(consulta.error)}</p>
          ) : seccio === "textos" ? (
            (textos.data?.items.length ?? 0) === 0 ? (
              <p className="p-12 text-[12px] text-text-tertiary">{qd ? "Cap text coincideix." : "No hi ha textos a la Base de Coneixement."}</p>
            ) : (
              <ul className="divide-y divide-border">
                {textos.data!.items.map((t) => (
                  <li key={t.id}>
                    <label className="flex items-start gap-10 px-10 py-8 cursor-pointer hover:bg-background">
                      <input type="checkbox" checked={textIds.includes(t.id)} onChange={() => toggle(textIds, setTextIds, t.id)} className="mt-[3px] w-[16px] h-[16px] accent-[#0f4c81]" />
                      <span className="min-w-0">
                        <span className="block text-[13px] font-medium text-text-primary">{t.titol}</span>
                        <span className="block text-[11px] text-text-tertiary">
                          {TIPUS_TEXT_CONEIXEMENT_LABEL[t.tipus]}
                          {t.tema ? ` · ${t.tema}` : ""} · {t.caracters.toLocaleString("ca-ES")} caràcters
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )
          ) : (mocions.data?.items.length ?? 0) === 0 ? (
            <p className="p-12 text-[12px] text-text-tertiary">{qd ? "Cap moció coincideix." : "L'arxiu de mocions és buit."}</p>
          ) : (
            <ul className="divide-y divide-border">
              {mocions.data!.items.map((x) => (
                <li key={x.id}>
                  <label className="flex items-start gap-10 px-10 py-8 cursor-pointer hover:bg-background">
                    <input type="checkbox" checked={mocioIds.includes(x.id)} onChange={() => toggle(mocioIds, setMocioIds, x.id)} className="mt-[3px] w-[16px] h-[16px] accent-[#0f4c81]" />
                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-medium text-text-primary">{x.titol}</span>
                      <span className="block text-[11px] text-text-tertiary">
                        {x.presentant}
                        {x.municipiOrigen ? ` · ${x.municipiOrigen}` : ""}
                        {x.dataPle ? ` · ${dataCurta(x.dataPle)}` : ""}
                      </span>
                    </span>
                    <ResultatXip resultat={x.resultat} size="xs" />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-8">
          <p className="sm:flex-1 text-[12px] text-text-secondary">
            {textIds.length} {textIds.length === 1 ? "text" : "textos"} i {mocioIds.length} {mocioIds.length === 1 ? "moció" : "mocions"} seleccionats
          </p>
          <ActionButton variant="secondary" onClick={onClose} disabled={desant}>
            Cancel·la
          </ActionButton>
          <ActionButton
            disabled={!canvis}
            loading={desant}
            onClick={async () => {
              if (await desa({ contextTextIds: textIds, contextMocioIds: mocioIds }, "Context actualitzat")) onClose();
            }}
          >
            Desa la selecció
          </ActionButton>
        </div>
      </div>
    </Modal>
  );
}

// ─── Suggeriments ────────────────────────────────────────────────────────────

function Suggeriments() {
  const { m, potEditar, desa } = useMocioCtx();
  const { basePath } = useMunicipi();
  const s = useSuggeriments(m.id, true);
  const [vinculant, setVinculant] = useState<string | null>(null);
  const textIds = m.context.textos.map((t) => t.id);
  const mocioIds = m.context.mocions.map((x) => x.id);

  const vincula = async (tipus: "text" | "mocio", id: string) => {
    setVinculant(`${tipus}-${id}`);
    const ok = await desa(tipus === "text" ? { contextTextIds: [...textIds, id] } : { contextMocioIds: [...mocioIds, id] }, "Afegit al context");
    setVinculant(null);
    if (ok) void s.refetch();
  };

  const d = s.data;
  const mocions = d?.mocions.filter((x) => !x.vinculada && !mocioIds.includes(x.id)) ?? [];
  const textos = d?.textos.filter((x) => !x.vinculat && !textIds.includes(x.id)) ?? [];
  const municipal = d?.municipal ?? [];
  const buit = d && mocions.length + textos.length + municipal.length === 0;

  const hrefMunicipal = (u: string | null): { href: string; extern: boolean } | null => {
    if (!u) return null;
    if (/^https?:\/\//i.test(u)) return { href: u, extern: true };
    if (u.startsWith("/")) return { href: u.startsWith("/municipi/") || u.startsWith("/api/") || !basePath ? u : `${basePath}${u}`, extern: false };
    return null;
  };

  return (
    <Seccio
      id="context-suggeriments"
      titol="Suggeriments"
      icon={<Sparkles size={14} />}
      subtitol="Material relacionat que Clio ha trobat a la Base de Coneixement i als plens, decrets i JGL."
      dreta={
        <IconButton label="Torna a cercar suggeriments" size={30} onClick={() => void s.refetch()} disabled={s.isFetching}>
          {s.isFetching ? <Loader2 size={14} className="animate-spin motion-reduce:animate-none" /> : <RotateCcw size={14} />}
        </IconButton>
      }
    >
      {s.isLoading ? (
        <p className="flex items-center gap-6 text-[12px] text-text-tertiary" aria-live="polite">
          <Search size={12} aria-hidden /> Cercant material relacionat…
        </p>
      ) : s.isError ? (
        <p className="text-[12px] text-red-700">
          No s&apos;han pogut obtenir els suggeriments: {errorText(s.error)}{" "}
          <button type="button" className="font-semibold underline" onClick={() => void s.refetch()}>
            Torna-ho a provar
          </button>
        </p>
      ) : buit ? (
        <p className="text-[12px] text-text-tertiary">Cap suggeriment nou. Afegeix un objectiu o un tema més concret per trobar-ne.</p>
      ) : (
        <div className="space-y-12">
          {(mocions.length > 0 || textos.length > 0) && (
            <ul className="space-y-6">
              {mocions.map((x) => (
                <li key={`m-${x.id}`} className="flex items-center gap-8 rounded-small border border-border bg-background/50 px-10 py-6">
                  <Gavel size={13} className="text-text-tertiary shrink-0" aria-hidden />
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-medium text-text-primary truncate" title={x.titol}>
                      {x.titol}
                    </p>
                    <p className="text-[11px] text-text-tertiary truncate">
                      Moció · {x.presentant}
                      {x.dataPle ? ` · ${dataCurta(x.dataPle)}` : ""}
                      {x.tema ? ` · ${x.tema}` : ""}
                    </p>
                  </div>
                  <ResultatXip resultat={x.resultat} size="xs" />
                  {potEditar && (
                    <ActionButton size="sm" variant="ghost" onClick={() => void vincula("mocio", x.id)} loading={vinculant === `mocio-${x.id}`} aria-label={`Vincula «${x.titol}»`}>
                      {vinculant !== `mocio-${x.id}` && <Link2 size={12} aria-hidden />} Vincula
                    </ActionButton>
                  )}
                </li>
              ))}
              {textos.map((t) => (
                <li key={`t-${t.id}`} className="flex items-center gap-8 rounded-small border border-border bg-background/50 px-10 py-6">
                  <FileText size={13} className="text-text-tertiary shrink-0" aria-hidden />
                  <div className="flex-1 min-w-0">
                    <p className="text-[12px] font-medium text-text-primary truncate" title={t.titol}>
                      {t.titol}
                    </p>
                    <p className="text-[11px] text-text-tertiary truncate">
                      {etiquetaTipusText(t.tipus)}
                      {t.tema ? ` · ${t.tema}` : ""}
                    </p>
                  </div>
                  {potEditar && (
                    <ActionButton size="sm" variant="ghost" onClick={() => void vincula("text", t.id)} loading={vinculant === `text-${t.id}`} aria-label={`Vincula «${t.titol}»`}>
                      {vinculant !== `text-${t.id}` && <Link2 size={12} aria-hidden />} Vincula
                    </ActionButton>
                  )}
                </li>
              ))}
            </ul>
          )}
          {municipal.length > 0 && (
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-6">Al municipi</p>
              <ul className="space-y-6">
                {municipal.map((r) => {
                  const h = hrefMunicipal(r.url);
                  const cos = (
                    <>
                      <span className="flex items-center gap-6 text-[12px] font-medium text-text-primary">
                        <span className="text-[9px] font-bold uppercase tracking-wide text-text-tertiary shrink-0">{r.font}</span>
                        <span className="truncate">{r.titol}</span>
                        {h?.extern && <ExternalLink size={11} className="shrink-0 text-text-tertiary" aria-hidden />}
                      </span>
                      {r.extracte && <span className="block mt-2 text-[11px] text-text-secondary line-clamp-2">{r.extracte}</span>}
                      {r.data && <span className="block mt-1 text-[10px] text-text-tertiary">{dataCurta(r.data)}</span>}
                    </>
                  );
                  return (
                    <li key={`${r.font}-${r.id}`}>
                      {h ? (
                        h.extern ? (
                          <a href={h.href} target="_blank" rel="noopener noreferrer" className="block rounded-small border border-border px-10 py-6 hover:border-brand/40 hover:bg-brand-light/40">
                            {cos}
                          </a>
                        ) : (
                          <Link href={h.href} className="block rounded-small border border-border px-10 py-6 hover:border-brand/40 hover:bg-brand-light/40">
                            {cos}
                          </Link>
                        )
                      ) : (
                        <div className="rounded-small border border-border px-10 py-6">{cos}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-6 text-[11px] text-text-tertiary">La IA ja consulta el cercador municipal: no cal vincular-ho.</p>
            </div>
          )}
        </div>
      )}
    </Seccio>
  );
}
