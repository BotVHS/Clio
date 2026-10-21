"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, ExternalLink, Loader2, Route, Download, EyeOff, User, Waypoints, X, FileText, ChevronDown } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, ICON_BTN, Section, TEXTAREA } from "@/components/organigrama/editor/controls";
import { useToast } from "@/components/ui/Toast";
import type { Graf, NodeGraf } from "@/lib/investigacio/graf";
import { api } from "./api";

interface CarrecDetall {
  carrec: string;
  categoria: string;
  actiu: boolean;
  desde: string | null;
  fins: string | null;
  mandats: { desde: string | null; fins: string | null }[];
  entitat: { id: string; slug: string; nom: string; tipus: "EMPRESA" | "PERSONA"; estatEmpresa?: string | null };
}

interface Detall {
  id: string;
  slug: string;
  nom: string;
  tipus: "EMPRESA" | "PERSONA";
  url: string;
  cif: string | null;
  adreca: string | null;
  codiPostal: string | null;
  municipi: string | null;
  provincia: string | null;
  capitalSocial: string | null;
  telefon: string | null;
  objecteSocial: string | null;
  formaJuridica: string | null;
  estatEmpresa: string | null;
  robinson: boolean;
  fitxaAt: string | null;
  dades: { organAdministracio?: string | null; comptadors?: Record<string, number> } | null;
  identitat: { id: string; nomCanonic: string; metode: string; entitats: { id: string; slug: string; nom: string; url: string }[] } | null;
  carrecs: CarrecDetall[];
  titulars: CarrecDetall[];
  actes: { id: string; data: string | null; tipus: string; detall: { carrecs?: { carrec: string; titulars: { nom: string }[] }[]; linies?: string[] }; cve: string | null; pdfUrl: string | null }[];
  marques: { id: string; tipus: string; nota: string | null; investigacioId: string | null; createdAt: string }[];
  suggerimentsFusio: { id: string; puntuacio: number; motius: string[]; amb: { id: string; nom: string; slug: string } | null }[];
}

const MARQUES = [
  ["SOSPITOS", "Sospitós", "bg-red-50 text-red-700 border-red-200"],
  ["CONTRINCANT", "Contrincant", "bg-indigo-50 text-indigo-700 border-indigo-200"],
  ["CARREC_PUBLIC", "Càrrec públic", "bg-emerald-50 text-emerald-700 border-emerald-200"],
  ["ADJUDICATARI", "Adjudicatari", "bg-amber-50 text-amber-800 border-amber-200"],
  ["INTERES", "D'interès", "bg-sky-50 text-sky-700 border-sky-200"],
  ["DESCARTAT", "Descartat", "bg-background text-text-secondary border-border"],
  ["FIXAT", "Fixat", "bg-background text-text-secondary border-border"],
] as const;

function periode(c: { actiu: boolean; desde: string | null; fins: string | null }) {
  const any = (d: string | null) => d?.match(/(\d{4})/)?.[1] ?? null;
  if (c.actiu) return c.desde ? `des de ${c.desde}` : "vigent";
  return `${c.desde ? any(c.desde) : "?"} – ${c.fins ?? "?"}`;
}

export function Inspector({
  investigacioId, node, canEdit, graf, onTanca, onEnfoca, onExpandeix, onCanvi, onAmaga, onCami,
}: {
  investigacioId: string;
  node: NodeGraf | null;
  canEdit: boolean;
  graf: Graf | null;
  onTanca: () => void;
  onEnfoca: (entitatId: string) => void;
  onExpandeix: (n: NodeGraf, profunditat: number | null) => void;
  onCanvi: () => Promise<unknown>;
  onAmaga: (n: NodeGraf) => void;
  onCami: (n: NodeGraf) => void;
}) {
  const toast = useToast();
  const [d, setD] = useState<Detall | null>(null);
  const [carregant, setCarregant] = useState(false);
  const [nota, setNota] = useState("");
  const [enriquint, setEnriquint] = useState(false);
  const [prof, setProf] = useState<number | null>(1);
  const [totsCarrecs, setTotsCarrecs] = useState(false);
  const entitatId = node?.entitatIds[0] ?? null;

  const carrega = useCallback(async () => {
    if (!entitatId) return;
    setCarregant(true);
    try {
      setD(await api<Detall>(`/entitats/${entitatId}?investigacio=${investigacioId}`));
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setCarregant(false);
    }
  }, [entitatId, investigacioId, toast]);

  useEffect(() => {
    setD(null);
    setTotsCarrecs(false);
    carrega();
  }, [carrega]);

  if (!node) {
    const n = graf?.nodes.length ?? 0;
    return (
      <div className="p-16 space-y-12">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-text-primary">Fitxa</h2>
          <button type="button" className={ICON_BTN} onClick={onTanca} aria-label="Tanca"><X size={16} /></button>
        </div>
        <p className="text-[13px] text-text-secondary">Selecciona un node per veure&apos;n el detall. Clic dret per expandir, marcar o buscar camins.</p>
        {graf && (
          <div className="grid grid-cols-2 gap-8 text-[12px]">
            <Stat label="Nodes" v={n} />
            <Stat label="Vincles" v={graf.arestes.length} />
            <Stat label="Empreses" v={graf.nodes.filter((x) => x.tipus === "EMPRESA").length} />
            <Stat label="Persones" v={graf.nodes.filter((x) => x.tipus === "PERSONA").length} />
            <Stat label="Identitats fusionades" v={graf.nodes.filter((x) => x.variants.length > 1).length} />
            <Stat label="Marcats" v={graf.nodes.filter((x) => x.marques.length).length} />
          </div>
        )}
      </div>
    );
  }

  const marques = new Set(d?.marques.filter((m) => m.tipus !== "NOTA").map((m) => m.tipus) ?? node.marques);
  const commutaMarca = async (tipus: string) => {
    const te = marques.has(tipus);
    await api(`/${investigacioId}/marques`, { method: te ? "DELETE" : "POST", body: { entitatIds: node.entitatIds, tipus } });
    await Promise.all([carrega(), onCanvi()]);
  };
  const vincles = d ? (d.tipus === "EMPRESA" ? d.titulars : d.carrecs) : [];
  const altres = d && d.tipus === "EMPRESA" ? d.carrecs : [];
  const vigents = vincles.filter((c) => c.actiu).length;
  const color = node.origen ? "#dc2626" : node.tipus === "EMPRESA" ? "#f59e0b" : "#0f4c81";

  return (
    <div className="pb-24">
      <div className="p-16 flex items-start gap-10 border-b border-border">
        <span className="w-[32px] h-[32px] rounded-full flex items-center justify-center shrink-0" style={{ background: color }}>
          {node.tipus === "EMPRESA" ? <Building2 size={16} className="text-white" /> : <User size={16} className="text-white" />}
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-[15px] font-semibold text-text-primary leading-snug break-words">{node.nom}</h2>
          <div className="flex flex-wrap gap-4 mt-4">
            <span className="h-[18px] px-6 rounded-pill bg-background text-[10px] font-semibold uppercase text-text-secondary flex items-center">{node.tipus === "EMPRESA" ? "Empresa" : "Persona"}</span>
            {node.origen && <span className="h-[18px] px-6 rounded-pill bg-red-50 text-red-700 text-[10px] font-semibold uppercase flex items-center">Origen</span>}
            {d?.estatEmpresa && !/activ/i.test(d.estatEmpresa) && <span className="h-[18px] px-6 rounded-pill bg-background text-text-tertiary text-[10px] font-semibold uppercase flex items-center">{d.estatEmpresa}</span>}
            {node.robinson && <span className="h-[18px] px-6 rounded-pill bg-slate-100 text-slate-600 text-[10px] font-semibold uppercase flex items-center">Robinson</span>}
            <span className="text-[11px] text-text-tertiary">nivell {node.nivell} · {node.grau} vincles</span>
          </div>
        </div>
        <button type="button" className={ICON_BTN} onClick={onTanca} aria-label="Tanca"><X size={16} /></button>
      </div>

      {canEdit && (
        <div className="px-16 py-12 border-b border-border space-y-8">
          <div className="flex gap-6">
            <button type="button" className={`${BTN_PRIMARY} flex-1`} onClick={() => onExpandeix(node, prof)}><Waypoints size={14} /> Expandeix des d&apos;aquí</button>
            <select className="h-[32px] rounded-small border border-border bg-surface px-6 text-[12px]" value={prof === null ? "inf" : String(prof)} onChange={(e) => setProf(e.target.value === "inf" ? null : Number(e.target.value))} aria-label="Nivells a expandir">
              {[1, 2, 3, 4, 6].map((n) => <option key={n} value={n}>{n} {n === 1 ? "nivell" : "nivells"}</option>)}
              <option value="inf">Sense límit</option>
            </select>
          </div>
          <div className="flex flex-wrap gap-6">
            <button type="button" className={`${BTN_SECONDARY} h-[28px] text-[12px]`} disabled={enriquint} onClick={async () => {
              setEnriquint(true);
              try {
                const r = await api<{ carrecs: number; actes: number }>(`/entitats/${entitatId}`, { body: {} });
                toast.success(`Fitxa actualitzada: ${r.carrecs} càrrecs, ${r.actes} actes`);
                await Promise.all([carrega(), onCanvi()]);
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                setEnriquint(false);
              }
            }}>{enriquint ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />} Fitxa completa</button>
            <button type="button" className={`${BTN_SECONDARY} h-[28px] text-[12px]`} onClick={() => onCami(node)}><Route size={12} /> Camí fins a…</button>
            <button type="button" className={`${BTN_SECONDARY} h-[28px] text-[12px]`} onClick={() => onAmaga(node)}><EyeOff size={12} /> Amaga</button>
          </div>
        </div>
      )}

      {carregant && !d && <div className="p-16"><Loader2 size={16} className="animate-spin text-text-tertiary" /></div>}

      {d && (
        <>
          <Section title="Marques">
            <div className="flex flex-wrap gap-6">
              {MARQUES.map(([t, label, cls]) => (
                <button key={t} type="button" disabled={!canEdit} onClick={() => commutaMarca(t)} aria-pressed={marques.has(t)}
                  className={`h-[26px] px-10 rounded-pill border text-[12px] font-medium transition-colors ${marques.has(t) ? cls : "border-border text-text-tertiary hover:text-text-primary"}`}>
                  {label}
                </button>
              ))}
            </div>
            {d.marques.filter((m) => m.tipus === "NOTA" || m.nota).map((m) => (
              <div key={m.id} className="text-[12px] text-text-secondary bg-background rounded-small px-10 py-6 flex gap-6">
                <span className="flex-1 whitespace-pre-wrap">{m.nota}</span>
                {canEdit && m.tipus === "NOTA" && <button type="button" className="text-text-tertiary hover:text-red-600" aria-label="Esborra la nota" onClick={async () => { await api(`/${investigacioId}/marques`, { method: "DELETE", body: { id: m.id } }); carrega(); }}><X size={12} /></button>}
              </div>
            ))}
            {canEdit && (
              <div className="flex gap-6">
                <textarea className={`${TEXTAREA} min-h-[40px] text-[12px]`} placeholder="Afegeix una nota…" value={nota} onChange={(e) => setNota(e.target.value)} />
                <button type="button" className={`${BTN_SECONDARY} self-end`} disabled={!nota.trim()} onClick={async () => {
                  await api(`/${investigacioId}/marques`, { body: { entitatIds: [node.entitatIds[0]], tipus: "NOTA", nota } });
                  setNota("");
                  carrega();
                }}>Desa</button>
              </div>
            )}
          </Section>

          {(d.identitat || d.suggerimentsFusio.length > 0) && (
            <Section title="Identitat">
              {d.identitat && (
                <div className="space-y-6">
                  <p className="text-[12px] text-text-secondary">Aquesta {d.tipus === "PERSONA" ? "persona" : "empresa"} apareix a datoscif amb {d.identitat.entitats.length} fitxes diferents ({d.identitat.metode === "MANUAL" ? "fusió manual" : "fusió automàtica"}):</p>
                  {d.identitat.entitats.map((e) => (
                    <div key={e.id} className="flex items-center gap-6 text-[12px]">
                      <a href={e.url} target="_blank" rel="noopener noreferrer" className="flex-1 truncate text-brand hover:underline">{e.nom}</a>
                      {canEdit && <button type="button" className="text-[11px] text-text-tertiary hover:text-red-600" onClick={async () => {
                        await api(`/${investigacioId}/duplicats`, { body: { accio: "separa", entitatId: e.id } });
                        toast.success(`«${e.nom}» separada`);
                        await Promise.all([carrega(), onCanvi()]);
                      }}>Separa</button>}
                    </div>
                  ))}
                </div>
              )}
              {d.suggerimentsFusio.map((s) => s.amb && (
                <div key={s.id} className="rounded-small border border-amber-200 bg-amber-50 p-8 space-y-6">
                  <p className="text-[12px] text-amber-900">Possible duplicat: <strong>{s.amb.nom}</strong> ({Math.round(s.puntuacio * 100)} %)</p>
                  <p className="text-[11px] text-amber-800">{s.motius.join(" · ")}</p>
                  {canEdit && (
                    <div className="flex gap-6">
                      <button type="button" className={`${BTN_PRIMARY} h-[26px] text-[12px]`} onClick={async () => {
                        await api(`/${investigacioId}/duplicats`, { body: { accio: "fusiona", entitatIds: [d.id, s.amb!.id] } });
                        await Promise.all([carrega(), onCanvi()]);
                      }}>Fusiona</button>
                      <button type="button" className={`${BTN_SECONDARY} h-[26px] text-[12px]`} onClick={async () => {
                        await api(`/${investigacioId}/duplicats`, { body: { accio: "rebutja", suggerimentId: s.id } });
                        carrega();
                      }}>No és la mateixa</button>
                    </div>
                  )}
                </div>
              ))}
            </Section>
          )}

          {d.tipus === "EMPRESA" && (
            <Section title="Dades">
              {!d.fitxaAt && <p className="text-[12px] text-text-tertiary">Encara no s&apos;ha descarregat la fitxa d&apos;aquesta empresa.</p>}
              <dl className="space-y-6">
                <Dada k="CIF" v={d.cif} />
                <Dada k="Forma jurídica" v={d.formaJuridica} />
                <Dada k="Domicili" v={[d.adreca, [d.codiPostal, d.municipi].filter(Boolean).join(" "), d.provincia].filter(Boolean).join(", ") || null} />
                <Dada k="Capital social" v={d.capitalSocial} />
                <Dada k="Telèfon" v={d.telefon} />
                <Dada k="Òrgan d'administració" v={d.dades?.organAdministracio ?? null} />
                <Dada k="Objecte social" v={d.objecteSocial} llarg />
              </dl>
              {d.dades?.comptadors && Object.keys(d.dades.comptadors).some((k) => k.startsWith("càrrecs")) && (
                <p className="text-[11px] text-text-tertiary">
                  {Object.entries(d.dades.comptadors).filter(([k]) => k.startsWith("càrrecs")).map(([k, v]) => `${k.replace("càrrecs ", "")}: ${v}`).join(" · ")} (càrrecs a datoscif)
                </p>
              )}
            </Section>
          )}

          <Section title={`${d.tipus === "EMPRESA" ? "Càrrecs a l'empresa" : "Càrrecs que ocupa"} (${vigents} vigents de ${vincles.length})`}>
            {!vincles.length && <p className="text-[12px] text-text-tertiary">Sense càrrecs descarregats.</p>}
            <ul className="space-y-2">
              {(totsCarrecs ? vincles : vincles.slice(0, 25)).map((c, i) => (
                <li key={`${c.entitat.id}-${c.carrec}-${i}`} className={`flex items-start gap-8 py-4 pl-8 border-l-2 ${c.actiu ? "border-brand/40" : "border-dashed border-border"}`}>
                  <div className="flex-1 min-w-0">
                    <button type="button" className={`text-[12px] text-left hover:underline truncate block max-w-full ${c.actiu ? "text-text-primary" : "text-text-tertiary"}`} onClick={() => onEnfoca(c.entitat.id)}>{c.entitat.nom}</button>
                    <p className="text-[11px] text-text-secondary"><span className="font-medium">{c.carrec}</span> · {periode(c)}{c.mandats.length > 1 ? ` · ${c.mandats.length} mandats` : ""}</p>
                  </div>
                </li>
              ))}
            </ul>
            {vincles.length > 25 && !totsCarrecs && <button type="button" className="text-[12px] text-brand" onClick={() => setTotsCarrecs(true)}>Mostra&apos;ls tots ({vincles.length})</button>}
            {altres.length > 0 && (
              <div className="pt-8">
                <p className="text-[11px] font-semibold uppercase text-text-tertiary mb-4">Aquesta empresa té càrrecs a</p>
                {altres.map((c, i) => (
                  <p key={i} className="text-[12px] text-text-secondary"><button type="button" className="hover:underline" onClick={() => onEnfoca(c.entitat.id)}>{c.entitat.nom}</button> · {c.carrec} · {periode(c)}</p>
                ))}
              </div>
            )}
          </Section>

          {d.actes.length > 0 && (
            <Section title={`Actes del BORME (${d.actes.length})`} defaultOpen={false}>
              <ul className="space-y-10">
                {d.actes.slice(0, 60).map((a) => <Acte key={a.id} a={a} />)}
              </ul>
            </Section>
          )}

          <div className="px-16 pt-12">
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] text-brand hover:underline">Obre a datoscif <ExternalLink size={12} /></a>
          </div>
        </>
      )}
    </div>
  );
}

function Acte({ a }: { a: Detall["actes"][number] }) {
  const [obert, setObert] = useState(false);
  const resum = [...(a.detall.carrecs ?? []).map((c) => `${c.carrec}: ${c.titulars.map((t) => t.nom).join(", ")}`), ...(a.detall.linies ?? [])];
  return (
    <li className="text-[12px]">
      <button type="button" className="w-full flex items-center gap-6 text-left" onClick={() => setObert((o) => !o)} aria-expanded={obert}>
        <FileText size={12} className="text-text-tertiary shrink-0" />
        <span className="tabular-nums text-text-tertiary w-[72px] shrink-0">{a.data}</span>
        <span className="font-medium text-text-primary flex-1 truncate">{a.tipus}</span>
        <ChevronDown size={12} className={`text-text-tertiary transition-transform ${obert ? "" : "-rotate-90"}`} />
      </button>
      {obert && (
        <div className="pl-18 pt-4 space-y-2 text-text-secondary">
          {resum.map((r, i) => <p key={i}>{r}</p>)}
          {a.pdfUrl && <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-brand hover:underline">{a.cve ?? "BORME"} ↗</a>}
        </div>
      )}
    </li>
  );
}

function Dada({ k, v, llarg }: { k: string; v: string | null; llarg?: boolean }) {
  const [obert, setObert] = useState(false);
  if (!v) return null;
  const tallat = llarg && v.length > 180 && !obert;
  return (
    <div>
      <dt className="text-[11px] text-text-tertiary">{k}</dt>
      <dd className="text-[13px] text-text-primary break-words">
        {tallat ? `${v.slice(0, 180)}…` : v}
        {llarg && v.length > 180 && <button type="button" className="ml-4 text-[11px] text-brand" onClick={() => setObert((o) => !o)}>{obert ? "menys" : "més"}</button>}
      </dd>
    </div>
  );
}

function Stat({ label, v }: { label: string; v: number }) {
  return (
    <div className="rounded-small bg-background px-10 py-8">
      <p className="text-[16px] font-semibold text-text-primary tabular-nums">{v.toLocaleString("ca-ES")}</p>
      <p className="text-[11px] text-text-tertiary">{label}</p>
    </div>
  );
}
