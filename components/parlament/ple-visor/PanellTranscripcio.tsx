"use client";

/**
 * Pestanya «Transcripció»: blocs per intervenció amb foto, nom, grup, càrrec
 * i minut; el bloc que sona es ressalta. Separadors per punt de l'ordre del
 * dia, cerca amb navegació entre coincidències i enllaç a cada moment.
 */

import { memo, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Link2, MessageSquareText, UserPen } from "lucide-react";
import { IconButton, SearchInput } from "../ui";
import { VizEmptyState } from "../ui/viz";
import { coincidencies, etiquetaTemps, formatDur, plega } from "./logica";
import { OradorAvatar, OradorGrup } from "./Orador";
import type { VisorFont, VisorOrador, VisorSegment } from "./tipus";

export function PanellTranscripcio({
  segments,
  oradors,
  fonts,
  infoPunt,
  actiuId,
  destacatId,
  rellotge,
  filtres,
  buitAccio,
  onSalta,
  onCopia,
  onCercaActiva,
  desplaca,
  onMenu,
  onCanviaOrador,
}: {
  segments: VisorSegment[];
  oradors: Map<string, VisorOrador>;
  fonts: Map<string, VisorFont>;
  infoPunt: (clau: string) => { label: string; nom: string; titol: string } | null;
  actiuId: string | null;
  destacatId: string | null;
  rellotge: boolean;
  filtres: React.ReactNode;
  buitAccio?: React.ReactNode;
  onSalta: (s: VisorSegment) => void;
  onCopia: (s: VisorSegment) => void;
  onCercaActiva: (activa: boolean) => void;
  desplaca: (id: string) => void;
  /** Menú contextual (clic dret) d'una intervenció: accions d'Altaveu */
  onMenu?: (s: VisorSegment, e: React.MouseEvent) => void;
  /** Corregir l'orador d'una intervenció de la transcripció pròpia (si es pot) */
  onCanviaOrador?: (s: VisorSegment) => void;
}) {
  const [cerca, setCerca] = useState("");
  const [actual, setActual] = useState(0);
  const q = plega(cerca.trim());
  const qOk = q.length >= 2 ? q : "";

  const { inicis, total } = useMemo(() => {
    const inicis = new Map<string, { base: number; pos: number[] }>();
    let total = 0;
    if (qOk) {
      for (const s of segments) {
        const pos = coincidencies(s.text ?? "", qOk);
        if (pos.length) {
          inicis.set(s.id, { base: total, pos });
          total += pos.length;
        }
      }
    }
    return { inicis, total };
  }, [segments, qOk]);

  useEffect(() => setActual(0), [qOk, segments]);
  useEffect(() => onCercaActiva(!!qOk), [qOk, onCercaActiva]);
  useEffect(() => {
    if (total) desplaca(`visor-match-${actual}`);
  }, [actual, total, desplaca]);

  const mou = (d: number) => total && setActual((m) => (m + d + total) % total);

  return (
    <div>
      <div className="bg-surface border-b border-border px-12 sm:px-16 py-10 space-y-8">
        <div className="flex items-center gap-4">
          <SearchInput
            wrapperClassName="flex-1 min-w-0"
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                mou(e.shiftKey ? -1 : 1);
              } else if (e.key === "Escape") setCerca("");
            }}
            placeholder="Cerca a la transcripció…"
            aria-label="Cerca a la transcripció"
            aria-describedby="visor-cerca-recompte"
            data-visor-cerca
          />
          {qOk && (
            <>
              <span id="visor-cerca-recompte" className="text-[12px] tabular-nums text-text-secondary whitespace-nowrap min-w-[44px] text-center" aria-live="polite">
                {total ? `${actual + 1} / ${total}` : "Cap"}
              </span>
              <IconButton label="Coincidència anterior (Maj+Retorn)" onClick={() => mou(-1)} disabled={!total} size={32}>
                <ChevronUp size={15} />
              </IconButton>
              <IconButton label="Coincidència següent (Retorn)" onClick={() => mou(1)} disabled={!total} size={32}>
                <ChevronDown size={15} />
              </IconButton>
            </>
          )}
        </div>
        {filtres}
      </div>

      {segments.length === 0 ? (
        <VizEmptyState cas="cerca" compact bordered={false} title="Cap intervenció amb aquests filtres" action={buitAccio} />
      ) : (
        <ol aria-label="Transcripció per intervencions">
          {segments.map((s, i) => {
            const prev = segments[i - 1];
            const canviPunt = !!s.punt && (!prev || prev.punt !== s.punt);
            const m = inicis.get(s.id);
            return (
              <SegmentItem
                key={s.id}
                s={s}
                orador={oradors.get(s.oradorClau)}
                font={fonts.get(s.fontId)}
                separador={canviPunt ? infoPunt(s.punt as string) : null}
                actiu={s.id === actiuId}
                destacat={s.id === destacatId}
                rellotge={rellotge}
                q={qOk}
                matchBase={m?.base ?? -1}
                matchPos={m?.pos}
                matchActual={m && actual >= m.base && actual < m.base + m.pos.length ? actual : -1}
                onSalta={onSalta}
                onCopia={onCopia}
                onMenu={onMenu}
                onCanviaOrador={s.parlantIa ? onCanviaOrador : undefined}
              />
            );
          })}
        </ol>
      )}
    </div>
  );
}

const SegmentItem = memo(function SegmentItem({
  s,
  orador,
  font,
  separador,
  actiu,
  destacat,
  rellotge,
  q,
  matchBase,
  matchPos,
  matchActual,
  onSalta,
  onCopia,
  onMenu,
  onCanviaOrador,
}: {
  s: VisorSegment;
  orador: VisorOrador | undefined;
  font: VisorFont | undefined;
  separador: { label: string; nom: string; titol: string } | null;
  actiu: boolean;
  destacat: boolean;
  rellotge: boolean;
  q: string;
  matchBase: number;
  matchPos?: number[];
  matchActual: number;
  onSalta: (s: VisorSegment) => void;
  onCopia: (s: VisorSegment) => void;
  onMenu?: (s: VisorSegment, e: React.MouseEvent) => void;
  onCanviaOrador?: (s: VisorSegment) => void;
}) {
  const nom = orador?.nom ?? s.oradorClau;
  const hora = etiquetaTemps(font, s.inici, rellotge);
  const subtitol = [orador?.carrec, s.actuacio].filter(Boolean).join(" · ");

  function onClick(e: React.MouseEvent<HTMLElement>) {
    if ((e.target as HTMLElement).closest("button, a, input")) return;
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed && sel.toString().trim() && e.currentTarget.contains(sel.anchorNode)) return; // està copiant text
    onSalta(s);
  }

  return (
    <li className="list-none">
      {separador && (
        <div className="flex items-center gap-8 px-14 sm:px-16 pt-14 pb-6 bg-background/70 border-y border-border" role="separator" aria-label={separador.nom}>
          <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-4 rounded-full bg-slate-200 text-[11px] font-bold text-text-secondary tabular-nums" aria-hidden>{separador.label}</span>
          <span className="text-[11px] font-semibold text-text-secondary leading-snug line-clamp-2">{separador.titol}</span>
        </div>
      )}
      <article
        id={`visor-seg-${s.id}`}
        onClick={onClick}
        onContextMenu={onMenu ? (e) => onMenu(s, e) : undefined}
        aria-current={actiu ? "true" : undefined}
        aria-label={`${nom}, ${hora}`}
        className={`group relative flex gap-10 sm:gap-12 px-14 sm:px-16 py-12 border-b border-border/70 cursor-pointer scroll-mt-[340px] lg:scroll-mt-[120px] transition-colors motion-reduce:transition-none ${
          destacat ? "bg-amber-50 ring-2 ring-inset ring-amber-300" : actiu ? "bg-brand-light/60" : "hover:bg-background/70"
        }`}
      >
        {actiu && <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-brand" aria-hidden />}
        {!actiu && orador?.propi && <span className="absolute left-0 top-12 bottom-12 w-[3px] rounded-r-full bg-amber-400" aria-hidden />}
        <span className="pt-[2px]">
          <OradorAvatar orador={orador} size={36} />
        </span>
        <div className="flex-1 min-w-0">
          <div className="flex items-start gap-8">
            <div className="flex-1 min-w-0">
              <p className="flex flex-wrap items-center gap-x-6 gap-y-3">
                <span className="text-[13px] font-semibold text-text-primary">{nom}</span>
                <OradorGrup orador={orador} />
                {orador?.propi && <span className="text-[10px] font-bold uppercase tracking-[0.8px] text-amber-800">Nostre</span>}
              </p>
              {subtitol && <p className="text-[11.5px] text-text-secondary mt-2 truncate">{subtitol}</p>}
            </div>
            <span className="flex items-center gap-2 shrink-0 -mr-6 -mt-4">
              {onCanviaOrador && (
                <IconButton
                  label={`Canvia l'orador d'aquesta intervenció (${nom})`}
                  onClick={() => onCanviaOrador(s)}
                  size={32}
                  className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <UserPen size={14} />
                </IconButton>
              )}
              <IconButton
                label={`Copia l'enllaç a aquest moment (${hora})`}
                onClick={() => onCopia(s)}
                size={32}
                className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100"
              >
                <Link2 size={14} />
              </IconButton>
              <button
                type="button"
                onClick={() => onSalta(s)}
                className={`inline-flex items-center h-[26px] px-8 rounded-[6px] text-[11.5px] font-semibold tabular-nums transition-colors ${
                  actiu ? "bg-brand text-white" : "text-text-secondary bg-background hover:bg-brand-light hover:text-brand"
                }`}
                aria-label={`Reprodueix des de ${hora} (${formatDur(s.fi - s.inici)})`}
              >
                {hora}
              </button>
            </span>
          </div>
          {s.text?.trim() ? (
            <div className="mt-6 space-y-6 text-[14px] leading-[1.65] text-text-primary break-words">
              <TextRessaltat text={s.text} q={q} pos={matchPos} base={matchBase} actual={matchActual} />
            </div>
          ) : (
            <p className="mt-6 inline-flex items-center gap-6 text-[12px] italic text-text-tertiary">
              <MessageSquareText size={12} aria-hidden /> Sense transcripció per a aquesta intervenció · {formatDur(s.fi - s.inici)}
            </p>
          )}
        </div>
      </article>
    </li>
  );
});

/** Text amb paràgrafs i coincidències ressaltades (ids globals per navegar-hi). */
function TextRessaltat({ text, q, pos, base, actual }: { text: string; q: string; pos?: number[]; base: number; actual: number }) {
  // Es treballa sobre el text sencer perquè les posicions de coincidència hi corresponen
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  (q && pos ? pos : []).forEach((p, i) => {
    if (p > cursor) nodes.push(text.slice(cursor, p));
    const g = base + i;
    nodes.push(
      <mark
        key={`m${g}`}
        id={`visor-match-${g}`}
        className={`rounded-[3px] px-[1px] scroll-mt-[340px] lg:scroll-mt-[140px] ${g === actual ? "bg-amber-300 text-text-primary ring-2 ring-amber-400" : "bg-amber-100 text-text-primary"}`}
      >
        {text.slice(p, p + q.length)}
      </mark>,
    );
    cursor = p + q.length;
  });
  if (cursor < text.length) nodes.push(text.slice(cursor));
  // Paràgrafs: «whitespace-pre-line» manté els salts sense trencar les posicions
  return <p className="whitespace-pre-line">{nodes}</p>;
}
