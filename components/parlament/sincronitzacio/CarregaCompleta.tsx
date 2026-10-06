"use client";

/**
 * «Càrrega completa»: carrega tota la legislatura amb totes les fonts, en
 * paral·lel i contínuament, fins que les cues queden buides
 * (lib/parlament-sync-carrega.ts). Mostra el progrés, l'ETA, l'estat de cada
 * carril i el ritme de peticions a parlament.cat.
 */

import { useState } from "react";
import { DatabaseZap, Square } from "lucide-react";
import type { CarregaDTO, EstatCarril } from "@/lib/parlament-sync-carrega-core";
import { ActionButton, ConfirmDialog, Meter, SectionCard, StatGrid, StatTile, StatusBadge, type Tone } from "../ui";
import { formatDia } from "../tauler/ui";

const ESTAT_CARRIL: Record<EstatCarril, { label: string; tone: Tone }> = {
  PENDENT: { label: "Pendent", tone: "neutral" },
  EN_CURS: { label: "En curs", tone: "progress" },
  COMPLET: { label: "Complet", tone: "success" },
  AMB_PENDENTS: { label: "Amb pendents", tone: "warning" },
  ERROR: { label: "Error", tone: "danger" },
  ATURAT: { label: "Aturat", tone: "neutral" },
};

function durada(ms: number): string {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function CarregaCompleta({
  carrega,
  potExecutar,
  desactivat,
  fent,
  onInicia,
  onAtura,
}: {
  carrega: CarregaDTO | null;
  potExecutar: boolean;
  desactivat: boolean;
  fent: boolean;
  onInicia: () => void;
  onAtura: () => void;
}) {
  const [confirma, setConfirma] = useState(false);
  const c = carrega;
  const actiu = !!c?.actiu;
  const p = c?.progres;
  const etaMin = p?.eta ? Math.max(0, Math.round((new Date(p.eta).getTime() - Date.now()) / 60_000)) : null;

  return (
    <SectionCard
      title="Càrrega completa"
      icon={<DatabaseZap size={15} />}
      description="Carrega tota la legislatura (sessions, ordres del dia, acords, vídeos i intervencions, iniciatives, documents i composició) amb totes les fonts en paral·lel, sense esperar el cron, fins que no queda res pendent. Es repren sola si el servidor es reinicia."
      actions={
        potExecutar ? (
          actiu ? (
            <ActionButton variant="secondary" size="sm" disabled={fent} onClick={onAtura}>
              <Square size={13} aria-hidden /> Atura
            </ActionButton>
          ) : (
            <ActionButton size="sm" disabled={fent || desactivat} onClick={() => setConfirma(true)}>
              <DatabaseZap size={14} aria-hidden /> Càrrega completa
            </ActionButton>
          )
        ) : undefined
      }
    >
      {!c ? (
        <p className="text-[13px] text-text-secondary">Encara no s&apos;ha fet cap càrrega completa en aquest espai.</p>
      ) : (
        <div className="space-y-14">
          <div className="flex flex-wrap items-center gap-8 text-[12px] text-text-secondary">
            <StatusBadge tone={actiu ? "progress" : "success"} dot={actiu}>{actiu ? "En curs" : "Acabada"}</StatusBadge>
            <span>
              Iniciada {formatDia(c.inici, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              {c.motiu === "ESPAI_NOU" ? " (espai nou)" : c.motiu === "REPRESA" ? " (automàtica)" : ""} · {durada(c.durada)}
            </span>
          </div>
          {p?.percent !== null && p?.percent !== undefined && (
            <Meter value={p.percent} label="Progrés de la càrrega completa" height={8} />
          )}
          <StatGrid cols={4}>
            <StatTile label="Fet" value={p?.percent !== null && p?.percent !== undefined ? `${p.percent.toLocaleString("ca-ES")} %` : "—"} detail={p?.fets !== null && p?.fets !== undefined ? `${p.fets.toLocaleString("ca-ES")} elements` : undefined} />
            <StatTile label="Pendents" value={p?.pendents !== null && p?.pendents !== undefined ? p.pendents.toLocaleString("ca-ES") : "—"} />
            <StatTile
              label="Temps restant"
              value={!actiu ? "—" : etaMin !== null ? durada(etaMin * 60_000) : "calculant…"}
              detail={p?.ritme ? `${p.ritme.toLocaleString("ca-ES")} elements/min` : undefined}
            />
            <StatTile
              label="Peticions/min"
              value={actiu ? c.xarxa.perMinut.toLocaleString("ca-ES") : "—"}
              detail={actiu ? `${c.xarxa.enCurs} en curs${c.xarxa.canals.some((x) => x.frenat) ? " · frenant (el servidor va carregat)" : ""}` : undefined}
              tone={actiu && c.xarxa.canals.some((x) => x.frenat) ? "warning" : "default"}
            />
          </StatGrid>
          <ul className="divide-y divide-border border border-border rounded-card">
            {c.carrils.map((k) => {
              const e = ESTAT_CARRIL[k.estat] ?? ESTAT_CARRIL.PENDENT;
              return (
                <li key={k.clau} className="flex flex-wrap items-center gap-8 px-12 py-8 text-[13px]">
                  <span className="flex-1 min-w-[180px] text-text-primary">
                    {k.titol}
                    {k.opcional && <span className="ml-6 text-[11px] text-text-tertiary">opcional</span>}
                  </span>
                  <span className="text-[12px] text-text-secondary tabular-nums">
                    {k.execucions > 0 && `${k.execucions} exec.`}
                    {k.pendents !== null && k.pendents > 0 && ` · ${k.pendents.toLocaleString("ca-ES")} pendents`}
                  </span>
                  <StatusBadge tone={e.tone} dot={k.estat === "EN_CURS"}>{e.label}</StatusBadge>
                  {k.error && <span className="basis-full text-[11px] text-amber-800 break-words">{k.error}</span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <ConfirmDialog
        open={confirma}
        onClose={() => setConfirma(false)}
        onConfirm={() => {
          setConfirma(false);
          onInicia();
        }}
        title="Càrrega completa"
        confirmLabel="Comença la càrrega"
        confirmIcon={<DatabaseZap size={14} />}
        tone="primary"
      >
        <p className="text-[13px] text-text-secondary">
          Es carregarà tota la legislatura amb totes les fonts alhora. Pot trigar una o dues hores; mentrestant l&apos;espai es pot fer servir
          i les dades van apareixent. Les peticions a parlament.cat es limiten i es frenen soles si el servidor va carregat.
        </p>
      </ConfirmDialog>
    </SectionCard>
  );
}
