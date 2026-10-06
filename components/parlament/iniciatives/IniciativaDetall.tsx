"use client";

/**
 * Fitxa d'una iniciativa: dades del SIAP, cronologia de la tramitació (tràmits
 * amb terminis i publicacions), terminis a l'agenda, enllaços a parlament.cat i
 * als PDF, elements relacionats de Clio, notes de l'equip i «Seguir».
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpenText, CalendarClock, ExternalLink, FileText, FolderOpen, Link2, Mic, RefreshCw, ScrollText, Star, StickyNote } from "lucide-react";
import { DeadlineChip, TipologiaBadge, TramitacioStepper, TramitsTimeline, VizEmptyState, type TramitInput } from "../ui/viz";
import { useToast } from "@/components/ui/Toast";
import { TERMINI_TIPUS_INFO, type TerminiTipusKey } from "@/lib/terminis-core";
import type { IniciativaDetallDTO } from "@/lib/parlament-iniciatives-server";
import { useParlament } from "../ParlamentContext";
import { formatDia } from "../tauler/ui";
import { EstatBadge } from "./IniciativesApp";
import { IniciativaVideos } from "./IniciativaVideos";
import { ContingutIniciativa, type TextFont } from "../ui/contingut";
import {
  ActionButton, DescriptionList, ErrorState, GrupChip, PageHeader, SectionCard, SkeletonRows, StatusBadge, textareaCls,
} from "../ui";

/**
 * Textos del BOPC de la iniciativa (text presentat, resposta del Govern). El
 * servidor encara no sempre els envia: sense `textos`, el contingut es dedueix
 * del títol i la resposta s'enllaça des dels tràmits.
 */
type DetallAmbTextos = IniciativaDetallDTO & { textos?: TextFont[] | null };

const dataCurta = (d: string | null) => (d ? formatDia(d, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");

export function IniciativaDetall({ tramSlug }: { tramSlug: string }) {
  const { apiBase, basePath, can, nom } = useParlament();
  const sp = useSearchParams();
  const qc = useQueryClient();
  const { success: toastSuccess, error: toastError } = useToast();
  const potEditar = can("iniciatives", "EDIT");
  const [desant, setDesant] = useState<"seguir" | "notes" | "actualitzar" | null>(null);
  const [notes, setNotes] = useState<string | null>(null);

  const key = ["parlament-iniciativa", apiBase, tramSlug];
  const q = useQuery({
    queryKey: key,
    queryFn: async (): Promise<IniciativaDetallDTO> => {
      const r = await fetch(`${apiBase}/iniciatives/${tramSlug}`, { cache: "no-store" });
      if (!r.ok) throw new Error(r.status === 404 ? "Aquesta iniciativa no és al radar de l'espai" : (await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      return r.json();
    },
  });
  const ini = q.data;
  useEffect(() => {
    if (ini && notes === null) setNotes(ini.notes ?? "");
  }, [ini, notes]);

  const tornar = sp.get("tornar");
  const llistat = `${basePath}/iniciatives${tornar ? `?${tornar}` : ""}`;

  async function crida(tipus: "seguir" | "notes" | "actualitzar", init: RequestInit, ok: string) {
    setDesant(tipus);
    try {
      const r = await fetch(`${apiBase}/iniciatives/${tramSlug}`, { headers: { "Content-Type": "application/json" }, ...init });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? `Error ${r.status}`);
      toastSuccess(ok);
      await qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["parlament-iniciatives", apiBase] });
    } catch (e) {
      toastError(e instanceof Error ? e.message : "No s'ha pogut desar");
    } finally {
      setDesant(null);
    }
  }

  if (q.isError) {
    return (
      <div className="max-w-[1100px] space-y-16">
        <PageHeader title="Iniciativa" breadcrumb={[{ label: nom, href: basePath }, { label: "Iniciatives", href: llistat }, { label: tramSlug }]} />
        <ErrorState title="No s'ha pogut carregar la iniciativa" message={(q.error as Error).message} onRetry={() => q.refetch()} />
      </div>
    );
  }
  if (!ini) return <div className="max-w-[1100px]"><SkeletonRows rows={6} avatar={false} /></div>;

  const terminiProper = ini.terminis.find((t) => new Date(t.data) >= new Date());
  const tramits: TramitInput[] = ini.tramits.map((t) => ({
    data: t.data ?? "",
    descripcio: t.descripcio,
    organ: t.organ,
    sessio: t.numSessio,
    publicacio: t.publicacio,
    observacions: t.observacions,
    terminiInici: t.terminiInici,
    terminiFi: t.terminiFi,
    href: t.documentUrl,
  }));

  return (
    <div className="max-w-[1100px] space-y-16">
      <PageHeader
        breadcrumb={[{ label: nom, href: basePath }, { label: "Iniciatives", href: llistat }, { label: ini.numTram }]}
        eyebrow={`${ini.numTram} · ${ini.tipologiaNom}`}
        title={ini.titol}
        meta={
          <>
            <TipologiaBadge valor={ini.tipologia} />
            <EstatBadge estat={ini.estat} />
            {terminiProper && <DeadlineChip fi={terminiProper.data} label={TERMINI_TIPUS_INFO[terminiProper.tipus as TerminiTipusKey]?.label} />}
            {ini.propia && <StatusBadge tone="brand">Pròpia</StatusBadge>}
            {ini.seguida && <StatusBadge tone="warning" icon={<Star size={10} aria-hidden />}>Seguida{ini.seguidaPer ? ` per ${ini.seguidaPer.nom}` : ""}</StatusBadge>}
            {ini.numDefinitiu && <StatusBadge tone="success">{ini.numDefinitiu}</StatusBadge>}
          </>
        }
        actions={
          <>
            {ini.url && (
              <a href={ini.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small border border-border bg-surface text-[13px] font-semibold text-text-primary hover:border-slate-300 hover:bg-slate-50">
                <ExternalLink size={14} aria-hidden /> parlament.cat
              </a>
            )}
            {potEditar && (
              <ActionButton variant="secondary" loading={desant === "actualitzar"} onClick={() => crida("actualitzar", { method: "POST" }, "Iniciativa actualitzada des de parlament.cat")}>
                <RefreshCw size={14} aria-hidden /> Actualitza
              </ActionButton>
            )}
            {potEditar && (
              <ActionButton
                variant={ini.seguida ? "secondary" : "primary"}
                loading={desant === "seguir"}
                onClick={() => crida("seguir", { method: "PATCH", body: JSON.stringify({ seguida: !ini.seguida }) }, ini.seguida ? "Has deixat de seguir la iniciativa" : "Segueixes la iniciativa: els seus terminis aniran a l'agenda")}
              >
                <Star size={14} className={ini.seguida ? "fill-amber-400 text-amber-500" : ""} aria-hidden /> {ini.seguida ? "Seguida" : "Seguir"}
              </ActionButton>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 gap-16 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] items-start">
        <div className="space-y-16 min-w-0">
          <SectionCard
            title="Contingut"
            icon={<BookOpenText size={15} />}
            description={ini.proponents ? `Proposat per ${ini.proponents}` : undefined}
          >
            <ContingutIniciativa
              numTram={ini.numTram}
              tipologia={ini.tipologia}
              titol={ini.titol}
              textos={(ini as DetallAmbTextos).textos}
              tramits={ini.tramits}
            />
          </SectionCard>

          <SectionCard title="Tramitació" icon={<ScrollText size={15} />} description={ini.tramitsAt ? `Consultada el ${formatDia(ini.tramitsAt, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : undefined}>
            {ini.tramits.length === 0 ? (
              <VizEmptyState
                cas="tramits"
                compact
                bordered={false}
                title="Encara no s'ha consultat la tramitació"
                text={potEditar ? "Segueix la iniciativa (s'actualitzarà cada hora) o actualitza-la ara." : "S'actualitza automàticament per a les iniciatives pròpies i seguides."}
              />
            ) : (
              <>
                <div className="py-6">
                  <TramitacioStepper tramits={tramits} tipologia={ini.tipologia} />
                </div>
                <div className="mt-16 pt-12 border-t border-border">
                  <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-4">Historial de tràmits</p>
                  <TramitsTimeline tramits={tramits} tipologia={ini.tipologia} limit={8} />
                </div>
              </>
            )}
          </SectionCard>

          <IniciativaVideos tramSlug={tramSlug} />

          <SectionCard title="Dades de l'expedient" icon={<FileText size={15} />}>
            <DescriptionList
              items={[
                { label: "Número de tramitació", value: ini.numTram },
                { label: "Tipologia", value: `${ini.tipologia} · ${ini.tipologiaNom}` },
                { label: "Data d'obertura", value: dataCurta(ini.dataObertura) },
                { label: "Núm. d'entrada", value: ini.numEntrada },
                { label: "Comissió tramitadora", value: ini.organNom ?? ini.organ },
                { label: "Procediment", value: ini.procediment },
                { label: "Situació", value: ini.situacio },
                { label: "Tipus de cloenda", value: ini.cloenda },
                { label: "Data de cloenda", value: ini.dataCloenda ? dataCurta(ini.dataCloenda) : null },
                ini.titolDefinitiu && ini.titolDefinitiu !== ini.titol ? { label: "Títol definitiu", value: ini.titolDefinitiu, full: true } : null,
                {
                  label: "Proponents",
                  full: true,
                  value: (
                    <span className="flex flex-wrap items-center gap-6">
                      {ini.proponentsResolts.grups.map((g) => <GrupChip key={g.codi} label={g.sigles ?? g.nom} title={g.nom} color={g.color ?? "#94a3b8"} />)}
                      <span>{ini.proponents ?? "—"}</span>
                      {ini.proponentsResolts.diputats.map((d) => (
                        <a
                          key={d.codi}
                          href={`https://www.parlament.cat/web/composicio/diputats-fitxa/index.html?p_codi=${encodeURIComponent(d.codi)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-4 h-[22px] px-8 rounded-full border border-border text-[11px] font-medium text-text-primary hover:bg-slate-50"
                          title={`Fitxa de ${d.nomComplet} a parlament.cat`}
                        >
                          {d.nomComplet} <ExternalLink size={10} aria-hidden />
                        </a>
                      ))}
                    </span>
                  ),
                },
                ini.descriptors.length ? { label: "Descriptors", value: ini.descriptors.join(" · "), full: true } : null,
              ]}
            />
            {!ini.detallAt && <p className="text-[12px] text-text-tertiary mt-12">Dades del cercador; la fitxa completa s&apos;obté en la propera sincronització o amb «Actualitza».</p>}
          </SectionCard>
        </div>

        <div className="space-y-16 min-w-0">
          <SectionCard title="Terminis a l'agenda" icon={<CalendarClock size={15} />} actions={<Link href="/agenda" className="text-[12px] font-medium text-brand hover:underline">Agenda</Link>}>
            {ini.terminis.length === 0 ? (
              <p className="text-[12px] text-text-secondary">
                {ini.propia || ini.seguida ? "Cap termini detectat a la tramitació." : "Els terminis es creen automàticament per a les iniciatives pròpies i seguides."}
              </p>
            ) : (
              <ul className="space-y-8">
                {ini.terminis.map((t) => {
                  const info = TERMINI_TIPUS_INFO[t.tipus as TerminiTipusKey];
                  const passat = new Date(t.data) < new Date();
                  return (
                    <li key={t.id} className={`flex items-start gap-8 ${passat ? "opacity-60" : ""}`}>
                      <span className={`mt-[2px] text-[11px] font-semibold tabular-nums whitespace-nowrap ${t.id === terminiProper?.id ? "text-amber-700" : "text-text-secondary"}`}>{dataCurta(t.data)}</span>
                      <span className="min-w-0 text-[12px] text-text-primary">
                        <span className="font-medium">{info?.label ?? t.tipus}</span>
                        <span className="block text-text-tertiary truncate" title={t.titol}>{t.titol}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          {ini.publicacions.length > 0 && (
            <SectionCard title="Publicacions" icon={<Link2 size={15} />}>
              <ul className="space-y-6">
                {ini.publicacions.map((p) => (
                  <li key={`${p.text}-${p.url}`} className="flex items-center gap-8 text-[12px]">
                    <span className="text-text-tertiary tabular-nums w-[74px] shrink-0">{dataCurta(p.data)}</span>
                    {p.url ? (
                      <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-4 text-brand hover:underline font-medium">
                        {p.text} <ExternalLink size={11} aria-hidden />
                      </a>
                    ) : (
                      <span>{p.text}</span>
                    )}
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          <SectionCard title="Relacionat a Clio" icon={<FolderOpen size={15} />}>
            <Relacionats ini={ini} />
          </SectionCard>

          <SectionCard title="Notes de l'equip" icon={<StickyNote size={15} />}>
            {potEditar ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  crida("notes", { method: "PATCH", body: JSON.stringify({ notes }) }, "Notes desades");
                }}
                className="space-y-8"
              >
                <textarea
                  value={notes ?? ""}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={4}
                  maxLength={10_000}
                  className={textareaCls}
                  aria-label="Notes internes de l'equip sobre la iniciativa"
                  placeholder="Posició del grup, persona responsable, idees d'esmenes…"
                />
                <div className="flex justify-end">
                  <ActionButton type="submit" size="sm" loading={desant === "notes"} disabled={(notes ?? "") === (ini.notes ?? "")}>Desa</ActionButton>
                </div>
              </form>
            ) : (
              <p className="text-[13px] text-text-secondary whitespace-pre-wrap">{ini.notes || "Sense notes."}</p>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

function Relacionats({ ini }: { ini: IniciativaDetallDTO }) {
  const r = ini.relacionats;
  const buit = !r.documents.length && !r.documentsOcults && !r.propostes?.length && !r.intervencions?.length;
  if (buit) return <p className="text-[12px] text-text-secondary">Cap document, proposta ni intervenció de Clio amb el número {ini.numTram}.</p>;
  return (
    <div className="space-y-12 text-[12px]">
      {(r.documents.length > 0 || r.documentsOcults > 0) && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-4">Documents del Drive</p>
          <ul className="space-y-4">
            {r.documents.map((d) => (
              <li key={d.id}>
                <Link href={`/arxius?obrir=${encodeURIComponent(d.id)}`} className="inline-flex items-center gap-4 text-brand hover:underline">
                  <FileText size={12} aria-hidden /> {d.nom}
                </Link>
                <span className="text-text-tertiary"> · {d.estat.toLowerCase()}</span>
              </li>
            ))}
          </ul>
          {r.documentsOcults > 0 && <p className="text-text-tertiary mt-2">{r.documentsOcults} document{r.documentsOcults === 1 ? "" : "s"} més sense accés.</p>}
        </div>
      )}
      {r.propostes && r.propostes.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-4">Propostes de resolució</p>
          <ul className="space-y-4">
            {r.propostes.map((p) => (
              <li key={p.id}>
                <Link href={`/propostes-resolucio/${p.id}`} className="text-brand hover:underline">{p.titol}</Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.intervencions && r.intervencions.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-4">Intervencions</p>
          <ul className="space-y-4">
            {r.intervencions.map((i) => (
              <li key={i.id}>
                <Link href={`/intervencio/${i.id}`} className="inline-flex items-center gap-4 text-brand hover:underline">
                  <Mic size={12} aria-hidden /> {i.politic}
                </Link>
                <span className="text-text-tertiary"> · {dataCurta(i.data)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

