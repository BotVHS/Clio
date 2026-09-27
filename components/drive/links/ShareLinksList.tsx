"use client";

import { Link2, User, Users, Copy, CalendarClock, Trash2, Folder, FileText, BarChart3 } from "lucide-react";
import type { ShareItem } from "./types";
import { TIPUS_LABEL, permisLabel, formatDate } from "./types";

interface Props {
  items: ShareItem[];
  showOwner: boolean;
  onCopy: (s: ShareItem) => void;
  onEditExpiry: (s: ShareItem) => void;
  onRevoke: (s: ShareItem) => void;
  /** Estadístiques de descàrrega (només enllaços públics de lectura) */
  onStats?: (s: ShareItem) => void;
}

function TipusIcon({ tipus }: { tipus: ShareItem["tipus"] }) {
  const Icon = tipus === "PUBLIC" ? Link2 : tipus === "USER" ? User : Users;
  const color = tipus === "PUBLIC" ? "text-amber-600 bg-amber-500/10" : tipus === "USER" ? "text-blue-600 bg-blue-500/10" : "text-purple-600 bg-purple-500/10";
  return (
    <span className={`inline-flex p-6 rounded-small ${color}`} aria-hidden>
      <Icon size={14} />
    </span>
  );
}

function StatusBadge({ s }: { s: ShareItem }) {
  if (s.node.eliminat) {
    return <span className="px-8 py-2 rounded-pill text-[11px] font-medium bg-background text-text-tertiary border border-border">A la paperera</span>;
  }
  if (s.expired) {
    return <span className="px-8 py-2 rounded-pill text-[11px] font-medium bg-red-50 text-red-600 border border-red-200">Caducat</span>;
  }
  return <span className="px-8 py-2 rounded-pill text-[11px] font-medium bg-green-50 text-green-700 border border-green-200">Actiu</span>;
}

function targetLabel(s: ShareItem): string {
  if (s.tipus === "PUBLIC") return "Qualsevol amb l'enllaç";
  return s.target?.nom ?? "—";
}

function Actions({ s, onCopy, onEditExpiry, onRevoke, onStats }: Omit<Props, "items" | "showOwner"> & { s: ShareItem }) {
  const btn = "p-6 rounded-small text-text-tertiary hover:text-text-primary hover:bg-background transition-colors disabled:opacity-40 disabled:pointer-events-none";
  return (
    <div className="flex items-center gap-2">
      {s.url && (
        <button type="button" className={btn} onClick={() => onCopy(s)} title="Copiar enllaç" aria-label="Copiar enllaç">
          <Copy size={15} />
        </button>
      )}
      {onStats && s.tipus === "PUBLIC" && s.permis !== "NOMES_PUJADA" && (
        <button type="button" className={btn} onClick={() => onStats(s)} title="Estadístiques" aria-label="Estadístiques">
          <BarChart3 size={15} />
        </button>
      )}
      <button type="button" className={btn} onClick={() => onEditExpiry(s)} title="Canviar caducitat" aria-label="Canviar caducitat">
        <CalendarClock size={15} />
      </button>
      <button
        type="button"
        className={`${btn} hover:!text-red-600 hover:!bg-red-50`}
        onClick={() => onRevoke(s)}
        title="Revocar"
        aria-label="Revocar"
      >
        <Trash2 size={15} />
      </button>
    </div>
  );
}

function NodeName({ s }: { s: ShareItem }) {
  const Icon = s.node.tipus === "CARPETA" ? Folder : FileText;
  return (
    <span className="flex items-center gap-6 min-w-0">
      <Icon size={14} className={s.node.tipus === "CARPETA" ? "text-amber-500 shrink-0" : "text-text-tertiary shrink-0"} />
      <span className="truncate text-[13px] font-medium text-text-primary" title={s.node.nom}>{s.node.nom}</span>
    </span>
  );
}

export function ShareLinksList({ items, showOwner, onCopy, onEditExpiry, onRevoke, onStats }: Props) {
  const actions = { onCopy, onEditExpiry, onRevoke, onStats };
  return (
    <>
      {/* Escriptori: taula */}
      <div className="hidden md:block bg-surface border border-border rounded-card overflow-hidden">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-border text-[11px] font-medium text-text-tertiary uppercase tracking-[0.7px]">
              <th className="px-16 py-10 font-medium">Element</th>
              <th className="px-12 py-10 font-medium">Tipus</th>
              <th className="px-12 py-10 font-medium">Amb</th>
              <th className="px-12 py-10 font-medium">Permís</th>
              <th className="px-12 py-10 font-medium">Caduca</th>
              <th className="px-12 py-10 font-medium">Estat</th>
              <th className="px-12 py-10 font-medium sr-only">Accions</th>
            </tr>
          </thead>
          <tbody>
            {items.map((s) => (
              <tr key={s.id} className="border-b border-border last:border-b-0 hover:bg-background/60">
                <td className="px-16 py-10 max-w-[260px]">
                  <NodeName s={s} />
                  {showOwner && s.owner && <p className="text-[11px] text-text-tertiary mt-2 truncate">de {s.owner.nom}</p>}
                </td>
                <td className="px-12 py-10">
                  <span className="flex items-center gap-6 text-[12px] text-text-secondary whitespace-nowrap">
                    <TipusIcon tipus={s.tipus} /> {TIPUS_LABEL[s.tipus]}
                  </span>
                </td>
                <td className="px-12 py-10 text-[12px] text-text-secondary max-w-[180px] truncate">{targetLabel(s)}</td>
                <td className="px-12 py-10 text-[12px] text-text-secondary">{permisLabel(s)}</td>
                <td className="px-12 py-10 text-[12px] text-text-secondary whitespace-nowrap">{s.expiresAt ? formatDate(s.expiresAt) : "Mai"}</td>
                <td className="px-12 py-10"><StatusBadge s={s} /></td>
                <td className="px-12 py-10"><div className="flex justify-end"><Actions s={s} {...actions} /></div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mòbil: targetes */}
      <ul className="md:hidden space-y-8">
        {items.map((s) => (
          <li key={s.id} className="bg-surface border border-border rounded-card p-14">
            <div className="flex items-start justify-between gap-8">
              <div className="min-w-0 flex-1">
                <NodeName s={s} />
                {showOwner && s.owner && <p className="text-[11px] text-text-tertiary mt-2 truncate">de {s.owner.nom}</p>}
              </div>
              <StatusBadge s={s} />
            </div>
            <div className="flex items-center gap-8 mt-10 text-[12px] text-text-secondary">
              <TipusIcon tipus={s.tipus} />
              <span className="truncate">{TIPUS_LABEL[s.tipus]} · {targetLabel(s)}</span>
            </div>
            <div className="flex items-center justify-between mt-10">
              <span className="text-[11px] text-text-tertiary">
                {permisLabel(s)} · Caduca: {s.expiresAt ? formatDate(s.expiresAt) : "mai"}
              </span>
              <Actions s={s} {...actions} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
