"use client";

import { useEffect, useMemo, useRef } from "react";
import { ChevronDown, ChevronUp, Mail, MapPin, Phone, Search, X } from "lucide-react";
import { computeStats } from "@/lib/organigrama/layout";
import { AMBIT_LABELS, ESTAT_LABELS, NODE_KIND_LABELS, type Ambit, type OrgEdge, type OrgNode, type OrgNodeKind } from "@/lib/organigrama/types";
import type { OrgFilter } from "./focus";
import { Modal } from "./controls";

export function SearchBar({
  query,
  setQuery,
  total,
  index,
  onNext,
  onClose,
  filter,
  setFilter,
}: {
  query: string;
  setQuery: (q: string) => void;
  total: number;
  index: number;
  onNext: (dir: 1 | -1) => void;
  onClose: () => void;
  filter: OrgFilter | null;
  setFilter: (f: OrgFilter | null) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const chip = (active: boolean) =>
    `h-[24px] px-8 rounded-pill text-[11px] font-medium border transition-colors ${
      active ? "bg-brand text-white border-brand" : "bg-surface text-text-secondary border-border hover:border-brand/40"
    }`;
  const toggle = (f: OrgFilter) => setFilter(filter && JSON.stringify(filter) === JSON.stringify(f) ? null : f);
  return (
    <div className="org-no-export absolute top-12 left-1/2 -translate-x-1/2 z-20 w-[min(460px,calc(100%-24px))] flex flex-col items-center gap-6">
    <div className="w-full h-[40px] rounded-card bg-surface border border-border shadow-card-hover flex items-center gap-8 px-12">
      <Search size={15} className="text-text-tertiary shrink-0" />
      <input
        ref={ref}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onNext(e.shiftKey ? -1 : 1);
          } else if (e.key === "Escape") {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder="Cerca persones, càrrecs, territoris…"
        className="flex-1 bg-transparent outline-none text-[13px] min-w-0"
        aria-label="Cerca dins l'organigrama"
      />
      {query && (
        <span className="text-[11px] tabular-nums text-text-tertiary shrink-0" aria-live="polite">
          {total ? `${index + 1} de ${total}` : "Cap resultat"}
        </span>
      )}
      <button type="button" onClick={() => onNext(-1)} disabled={!total} className="w-[24px] h-[24px] rounded flex items-center justify-center text-text-secondary hover:bg-background disabled:opacity-30" aria-label="Anterior">
        <ChevronUp size={14} />
      </button>
      <button type="button" onClick={() => onNext(1)} disabled={!total} className="w-[24px] h-[24px] rounded flex items-center justify-center text-text-secondary hover:bg-background disabled:opacity-30" aria-label="Següent">
        <ChevronDown size={14} />
      </button>
      <button type="button" onClick={onClose} className="w-[24px] h-[24px] rounded flex items-center justify-center text-text-secondary hover:bg-background" aria-label="Tancar la cerca">
        <X size={14} />
      </button>
    </div>
    <div className="flex flex-wrap justify-center gap-4" role="group" aria-label="Filtres">
      <button type="button" className={chip(filter?.kind === "vacants")} onClick={() => toggle({ kind: "vacants" })}>
        Vacants
      </button>
      <button type="button" className={chip(filter?.kind === "interins")} onClick={() => toggle({ kind: "interins" })}>
        Interins / en funcions
      </button>
      <button type="button" className={chip(filter?.kind === "mandats")} onClick={() => toggle({ kind: "mandats" })}>
        Mandats &lt; 90 dies
      </button>
      <select
        value={filter?.kind === "ambit" ? filter.ambit : ""}
        onChange={(e) => setFilter(e.target.value ? { kind: "ambit", ambit: e.target.value as Ambit } : null)}
        className={`${chip(filter?.kind === "ambit")} pr-4 outline-none`}
        aria-label="Filtrar per àmbit"
      >
        <option value="">Àmbit…</option>
        {(Object.keys(AMBIT_LABELS) as Ambit[]).map((a) => (
          <option key={a} value={a}>{AMBIT_LABELS[a]}</option>
        ))}
      </select>
    </div>
    </div>
  );
}

export function StatusBar({
  nodes,
  edges,
  selectionCount,
  onSelect,
  readOnly,
}: {
  nodes: OrgNode[];
  edges: OrgEdge[];
  selectionCount: number;
  onSelect: (ids: string[]) => void;
  readOnly: boolean;
}) {
  const stats = useMemo(() => computeStats(nodes, edges), [nodes, edges]);
  const vacantIds = useMemo(() => nodes.filter((n) => n.type === "persona" && n.data.estat === "VACANT").map((n) => n.id), [nodes]);
  return (
    <footer className="h-[28px] shrink-0 px-12 hidden lg:flex items-center gap-16 bg-surface border-t border-border text-[11px] text-text-tertiary tabular-nums">
      <span>
        {stats.persones} persones · {stats.organs} òrgans · {stats.secretaries} secretaries ·{" "}
        {stats.vacants > 0 ? (
          <button type="button" className="text-amber-700 hover:underline" onClick={() => onSelect(vacantIds)} title="Selecciona els càrrecs vacants">
            {stats.vacants} vacants
          </button>
        ) : (
          "0 vacants"
        )}
      </span>
      <span className="ml-auto">
        {selectionCount > 0 && `${selectionCount} seleccionats · `}
        {readOnly ? "Només lectura" : "Prem ? per veure les dreceres"}
      </span>
    </footer>
  );
}

const SHORTCUTS: { group: string; items: [string, string][] }[] = [
  {
    group: "Construir",
    items: [
      ["Tab", "Afegir subordinat al node seleccionat"],
      ["Enter", "Afegir germà"],
      ["Maj+Tab", "Pujar un nivell"],
      ["F2 / doble clic", "Editar el nom"],
      ["Doble clic al llenç", "Nova persona"],
      ["Arrossegar sobre un node", "Canviar-ne el superior (Alt: moure sense canviar)"],
      ["Alt + connectar", "Crear connexió de coordinació"],
      ["Arrossegar (mapa mental)", "Mou el node amb tota la branca (Alt: només el node)"],
    ],
  },
  {
    group: "Edició",
    items: [
      ["Ctrl+Z / Ctrl+Maj+Z", "Desfer / refer"],
      ["Ctrl+C / X / V", "Copiar / retallar / enganxar"],
      ["Ctrl+D", "Duplicar (Maj: amb la branca)"],
      ["Supr", "Eliminar (els subordinats pugen un nivell)"],
      ["Ctrl+Supr", "Eliminar amb tota la branca"],
      ["Ctrl+A", "Seleccionar-ho tot"],
      ["Ctrl+L", "Bloquejar / desbloquejar"],
      ["Ctrl+S", "Desar ara"],
    ],
  },
  {
    group: "Disposició",
    items: [
      ["Ctrl+Maj+L", "Reorganitzar automàticament"],
      [".", "Plegar / desplegar la branca"],
      ["Maj+.", "Desplegar-ho tot"],
      ["Fletxes", "Navegar entre nodes (mode manual o Alt: moure)"],
      ["Maj+fletxes", "Moure 10 px (mode manual)"],
    ],
  },
  {
    group: "Vista",
    items: [
      ["M", "Canviar entre organigrama i mapa mental"],
      ["F", "Mode focus a la branca seleccionada"],
      ["Ctrl+F o /", "Cercar i filtrar"],
      ["Maj+1", "Ajustar a la pantalla"],
      ["Maj+2", "Ajustar a la selecció"],
      ["Ctrl+0", "Zoom 100%"],
      ["+ / -", "Apropar / allunyar"],
      ["Espai + arrossegar", "Desplaçar el llenç"],
      ["Ctrl+Maj+E", "Exportar"],
      ["?", "Aquesta ajuda"],
    ],
  },
];

export function ShortcutsHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Dreceres de teclat" onClose={onClose} width={720}>
      <div className="grid sm:grid-cols-2 gap-x-24 gap-y-16">
        {SHORTCUTS.map((g) => (
          <div key={g.group}>
            <p className="text-section-label uppercase text-text-tertiary mb-6">{g.group}</p>
            <div className="space-y-4">
              {g.items.map(([k, v]) => (
                <div key={k} className="flex items-baseline gap-8 text-[12px]">
                  <kbd className="shrink-0 min-w-[92px] font-sans text-[11px] font-semibold text-text-primary bg-background border border-border rounded-[4px] px-6 py-2">{k}</kbd>
                  <span className="text-text-secondary">{v}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

export function Legend() {
  const rows = [
    { label: "Jerarquia", dash: undefined, arrow: false },
    { label: "Dependència funcional", dash: "6 4", arrow: true },
    { label: "Coordinació", dash: "1.5 4", arrow: false },
  ];
  return (
    <div className="rounded-small bg-[var(--org-node-bg)] border border-[var(--org-node-border)] p-10 space-y-4 shadow-card">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-8 text-[11px]" style={{ color: "var(--org-text2)" }}>
          <svg width="28" height="8" aria-hidden>
            <line x1="1" y1="4" x2={r.arrow ? 22 : 27} y2="4" stroke="var(--org-edge)" strokeWidth="1.5" strokeDasharray={r.dash} strokeLinecap="round" />
            {r.arrow && <polygon points="22,1 27,4 22,7" fill="var(--org-edge)" />}
          </svg>
          {r.label}
        </div>
      ))}
    </div>
  );
}

/** Fitxa inferior (mòbil) amb el detall del node tocat. */
export function NodeSheet({ node, onClose }: { node: OrgNode; onClose: () => void }) {
  const d = node.data;
  return (
    <div className="org-no-export absolute inset-x-0 bottom-0 z-20 rounded-t-[16px] bg-surface shadow-card-hover p-16 pb-[calc(16px+env(safe-area-inset-bottom))] max-h-[60%] overflow-y-auto">
      <div className="w-[36px] h-[4px] bg-border rounded-pill mx-auto mb-12" />
      <div className="flex items-start gap-12">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] text-text-tertiary uppercase tracking-[0.6px]">{NODE_KIND_LABELS[node.type as OrgNodeKind]}</p>
          <p className="text-[16px] font-semibold text-text-primary">{d.nom || (d.estat === "VACANT" ? "Vacant" : d.text || "—")}</p>
          {d.carrec && <p className="text-[13px] text-text-secondary">{d.carrec}</p>}
        </div>
        <button type="button" onClick={onClose} className="w-[32px] h-[32px] flex items-center justify-center rounded-small hover:bg-background" aria-label="Tancar">
          <X size={16} />
        </button>
      </div>
      <div className="mt-12 space-y-6 text-[13px] text-text-secondary">
        {d.estat && d.estat !== "OCUPAT" && <p>Estat: {ESTAT_LABELS[d.estat]}</p>}
        {(d.territori || d.ambit) && (
          <p className="flex items-center gap-6">
            <MapPin size={13} /> {[d.ambit ? AMBIT_LABELS[d.ambit] : null, d.territori].filter(Boolean).join(" · ")}
          </p>
        )}
        {d.email && (
          <a href={`mailto:${d.email}`} className="flex items-center gap-6 text-brand">
            <Mail size={13} /> {d.email}
          </a>
        )}
        {d.telefon && (
          <a href={`tel:${d.telefon}`} className="flex items-center gap-6 text-brand">
            <Phone size={13} /> {d.telefon}
          </a>
        )}
        {d.membres && d.membres.length > 0 && (
          <div className="pt-4">
            <p className="text-[11px] uppercase tracking-[0.6px] text-text-tertiary mb-4">Membres</p>
            {d.membres.map((m) => (
              <p key={m.id}>
                {m.vacant ? <i>Vacant</i> : m.nom} {m.carrec && <span className="text-text-tertiary">· {m.carrec}</span>}
              </p>
            ))}
          </div>
        )}
        {d.notes && <p className="whitespace-pre-wrap">{d.notes}</p>}
      </div>
    </div>
  );
}
