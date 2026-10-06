"use client";

/**
 * Fitxa lateral d'un diputat/da: capçalera amb foto i grup, dades clau,
 * contacte i xarxes, càrrecs (vigents i anteriors), biografia i, amb permís
 * d'edició, la marca de grup propi i les notes internes.
 */

import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Globe, Landmark, Mail, Star, UserRound } from "lucide-react";
import { ActionButton, DescriptionList, Drawer, GrupChip, PersonAvatar, SectionLabel, StatusBadge, textareaCls } from "../ui";
import { TrajectoriaDiputat } from "./TrajectoriaDiputat";
import { XARXA_LABELS, etiquetaGrup, formatData, urlFitxaDiputat, urlXarxa, type DiputatRow, type GrupRow } from "./tipus";

export function DiputatDrawer({
  diputat,
  grup,
  color,
  canEdit,
  grupPropiEspai,
  onClose,
  onPatch,
}: {
  diputat: DiputatRow | null;
  grup: GrupRow | null;
  color: string;
  canEdit: boolean;
  grupPropiEspai: string | null;
  onClose: () => void;
  onPatch: (body: Record<string, unknown>, ok?: string) => Promise<void>;
}) {
  return (
    <Drawer open={!!diputat} onClose={onClose} label={diputat ? `Fitxa de ${diputat.nomComplet}` : "Fitxa del diputat"} width={480} header={diputat && <Capcalera d={diputat} grup={grup} color={color} />}>
      {diputat && <Cos d={diputat} grup={grup} canEdit={canEdit} grupPropiEspai={grupPropiEspai} onPatch={onPatch} />}
    </Drawer>
  );
}

function Capcalera({ d, grup, color }: { d: DiputatRow; grup: GrupRow | null; color: string }) {
  return (
    <div className="relative">
      <div className="h-[6px]" style={{ background: color }} aria-hidden />
      <div className="flex items-start gap-16 px-20 pt-20 pb-16 pr-56">
        <PersonAvatar nom={d.nomComplet} foto={d.foto} color={color} size={72} />
        <div className="min-w-0 pt-2">
          <p className="text-[11px] font-medium text-text-tertiary">Diputat/da · codi {d.codi}</p>
          <h2 className="text-[18px] font-semibold text-text-primary leading-snug mt-2">{d.nomComplet}</h2>
          <div className="flex flex-wrap items-center gap-6 mt-8">
            {grup ? <GrupChip label={etiquetaGrup(grup)} color={color} title={grup.nom} variant="solid" /> : <StatusBadge size="sm">Sense grup</StatusBadge>}
            {d.propi && <StatusBadge tone="warning" icon={<Star size={10} className="fill-current" aria-hidden />}>Grup propi</StatusBadge>}
            {d.actiu ? <StatusBadge tone="success" dot>Actiu</StatusBadge> : <StatusBadge>Baixa</StatusBadge>}
          </div>
          {d.carrecGrup && <p className="text-[12px] text-text-secondary mt-8">{d.carrecGrup}{grup ? ` · ${etiquetaGrup(grup)}` : ""}</p>}
        </div>
      </div>
    </div>
  );
}

function Cos({
  d, grup, canEdit, grupPropiEspai, onPatch,
}: {
  d: DiputatRow;
  grup: GrupRow | null;
  canEdit: boolean;
  grupPropiEspai: string | null;
  onPatch: (body: Record<string, unknown>, ok?: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState(d.notes ?? "");
  const [desant, setDesant] = useState(false);
  useEffect(() => setNotes(d.notes ?? ""), [d.id, d.notes]);

  const fitxa = urlFitxaDiputat(d);
  const xarxes = Object.entries(d.xarxes ?? {}).filter(([, v]) => !!v) as Array<[string, string]>;
  const { vigents, anteriors } = useMemo(() => {
    const llista = d.carrecs ?? [];
    return { vigents: llista.filter((c) => !c.fins), anteriors: llista.filter((c) => !!c.fins) };
  }, [d.carrecs]);
  const [veureAnteriors, setVeureAnteriors] = useState(false);

  return (
    <div className="px-20 py-18 space-y-24">
      <DescriptionList
        items={[
          { label: "Circumscripció", value: d.circumscripcio },
          { label: "Candidatura / partit", value: d.partit },
          { label: "Alta", value: formatData(d.dataAlta) },
          { label: "Baixa", value: formatData(d.dataBaixa) },
          grup && { label: "Grup parlamentari", value: grup.nom, full: true },
        ]}
      />

      {(d.email || d.web || xarxes.length > 0 || fitxa) && (
        <section className="space-y-8" aria-label="Contacte i xarxes">
          <SectionLabel>Contacte i xarxes</SectionLabel>
          <div className="flex flex-wrap gap-6">
            {fitxa && <Enllac href={fitxa} icon={<Landmark size={13} />}>Fitxa a parlament.cat</Enllac>}
            {d.email && <Enllac href={`mailto:${d.email}`} icon={<Mail size={13} />}>{d.email}</Enllac>}
            {d.web && <Enllac href={d.web} icon={<Globe size={13} />}>Web</Enllac>}
            {xarxes.map(([k, v]) => <Enllac key={k} href={urlXarxa(k, v)} icon={<ExternalLink size={13} />}>{XARXA_LABELS[k] ?? k}</Enllac>)}
          </div>
        </section>
      )}

      {(vigents.length > 0 || anteriors.length > 0) && (
        <section className="space-y-8" aria-label="Càrrecs">
          <SectionLabel right={<span className="text-[11px] text-text-tertiary tabular-nums">{vigents.length} vigents</span>}>Càrrecs</SectionLabel>
          {vigents.length > 0 && <LlistaCarrecs carrecs={vigents} />}
          {anteriors.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setVeureAnteriors((v) => !v)}
                aria-expanded={veureAnteriors}
                className="text-[12px] font-medium text-brand hover:underline underline-offset-2 rounded-[4px]"
              >
                {veureAnteriors ? "Amagar els càrrecs anteriors" : `Veure ${anteriors.length} càrrecs anteriors`}
              </button>
              {veureAnteriors && <LlistaCarrecs carrecs={anteriors} anteriors />}
            </>
          )}
        </section>
      )}

      <TrajectoriaDiputat codi={d.codi} />

      {d.biografia && (
        <section className="space-y-8" aria-label="Biografia">
          <SectionLabel>Biografia</SectionLabel>
          <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line">{d.biografia}</p>
        </section>
      )}

      {canEdit ? (
        <section className="space-y-12 pt-16 border-t border-border" aria-label="Dades internes">
          <SectionLabel>Dades internes de l&apos;espai</SectionLabel>
          <label className="flex items-start gap-10 text-[13px] cursor-pointer select-none rounded-small border border-border px-12 py-10 hover:bg-slate-50 transition-colors">
            <input
              type="checkbox"
              checked={d.propi}
              onChange={(e) => onPatch({ propi: e.target.checked }, e.target.checked ? "Marcat com a diputat del grup propi" : "Desmarcat del grup propi")}
              className="mt-[3px] accent-brand w-[15px] h-[15px]"
            />
            <span>
              <span className="font-medium text-text-primary">Diputat/da del grup propi</span>
              {grupPropiEspai && <span className="block text-[12px] text-text-secondary mt-2">Grup propi de l&apos;espai: {grupPropiEspai}</span>}
            </span>
          </label>
          <label className="block">
            <span className="block text-[12px] font-medium text-text-secondary mb-6">Notes internes</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={5000} className={textareaCls} placeholder="Només visibles dins de l'espai" />
          </label>
          <div className="flex items-center justify-end gap-8">
            {notes !== (d.notes ?? "") && <span className="text-[11px] text-amber-700 mr-auto">Canvis sense desar</span>}
            <ActionButton
              size="sm"
              disabled={notes === (d.notes ?? "")}
              loading={desant}
              onClick={async () => { setDesant(true); await onPatch({ notes }, "Notes desades"); setDesant(false); }}
            >
              Desar les notes
            </ActionButton>
          </div>
        </section>
      ) : (
        d.notes && (
          <section className="space-y-8" aria-label="Notes internes">
            <SectionLabel>Notes internes</SectionLabel>
            <p className="text-[13px] text-text-primary whitespace-pre-line rounded-small bg-background border border-border px-12 py-10">{d.notes}</p>
          </section>
        )
      )}
      {!d.biografia && (d.carrecs ?? []).length === 0 && !canEdit && (
        <p className="flex items-center gap-6 text-[12px] text-text-tertiary"><UserRound size={13} aria-hidden /> Sense més dades a la composició importada.</p>
      )}
    </div>
  );
}

function LlistaCarrecs({ carrecs, anteriors }: { carrecs: NonNullable<DiputatRow["carrecs"]>; anteriors?: boolean }) {
  return (
    <ol className="relative space-y-12 pl-16 before:absolute before:left-[4px] before:top-[6px] before:bottom-[6px] before:w-px before:bg-border">
      {carrecs.map((c, i) => (
        <li key={i} className="relative">
          <span className={`absolute -left-[16px] top-[5px] w-[9px] h-[9px] rounded-full border-2 border-surface ${anteriors ? "bg-slate-300" : "bg-brand"}`} aria-hidden />
          <p className={`text-[13px] font-medium ${anteriors ? "text-text-secondary" : "text-text-primary"}`}>{c.carrec}</p>
          {c.organ && <p className="text-[12px] text-text-secondary">{c.organ}</p>}
          {(c.desde || c.fins) && (
            <p className="text-[11px] text-text-tertiary tabular-nums mt-2">{[formatData(c.desde ?? null) ?? "…", formatData(c.fins ?? null) ?? "actualitat"].join(" – ")}</p>
          )}
        </li>
      ))}
    </ol>
  );
}

function Enllac({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target={href.startsWith("mailto:") ? undefined : "_blank"}
      rel="noopener noreferrer"
      className="inline-flex items-center gap-6 h-[32px] px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:border-slate-300 hover:bg-slate-50 transition-colors max-w-full"
    >
      <span className="text-text-tertiary" aria-hidden>{icon}</span>
      <span className="truncate">{children}</span>
    </a>
  );
}
