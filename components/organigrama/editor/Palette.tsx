"use client";

import { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, LayoutTemplate, Plus, Search, Shapes, Users } from "lucide-react";
import type { XYPosition } from "@xyflow/react";
import { TEMPLATES } from "@/lib/organigrama/templates";
import {
  ACCENTS,
  CATEGORIES,
  getCategoria,
  newId,
  type CategoriaId,
  type FormaShape,
  type OrgNode,
  type OrgNodeKind,
  type TextPreset,
} from "@/lib/organigrama/types";
import type { EditorActions } from "./OrganigramaEditor";
import { Segmented } from "./controls";

export const PALETTE_MIME = "application/x-clio-organigrama";

export interface PaletteItem {
  kind: OrgNodeKind;
  variant?: string;
  /** Dades inicials del node (p.ex. en reutilitzar una persona del directori) */
  data?: Partial<import("@/lib/organigrama/types").OrgNodeData>;
}

/** Crea un node nou amb les dades per defecte segons l'element de la paleta. */
export function makeNode(item: PaletteItem, position: XYPosition): OrgNode {
  const id = newId();
  const base = { id, position: { x: Math.round(position.x), y: Math.round(position.y) } };
  switch (item.kind) {
    case "persona":
      return item.variant === "vacant"
        ? { ...base, type: "persona", data: { nom: "", carrec: "Càrrec vacant", estat: "VACANT" } }
        : { ...base, type: "persona", data: { nom: "", carrec: "", estat: "OCUPAT", ...item.data } };
    case "organ":
      return { ...base, type: "organ", data: { nom: "Nou òrgan", tipusOrgan: "EXECUTIU", membres: [] } };
    case "secretaria": {
      const cat = getCategoria(item.variant as CategoriaId | undefined);
      const nom = item.variant && item.variant !== "secretaria" ? `Nova ${cat.nom.toLowerCase()}` : "Secretaria de…";
      return { ...base, type: "secretaria", data: { nom, categoria: item.variant as CategoriaId | undefined, icona: cat.icona, color: cat.color, ...item.data } };
    }
    case "empresa":
      return { ...base, type: "empresa", data: { nom: "Nova empresa", ...item.data } };
    case "grup":
      return { ...base, type: "grup", width: 480, height: 280, data: { nom: "Grup", color: "pissarra", vora: "dashed" } };
    case "text": {
      const preset = (item.variant as TextPreset) ?? "cos";
      const size = preset === "titol" ? { width: 320, height: 44 } : preset === "subtitol" ? { width: 260, height: 32 } : { width: 220, height: 40 };
      return {
        ...base, type: "text", ...size,
        data: { text: preset === "titol" ? "Títol" : preset === "subtitol" ? "Subtítol" : preset === "nota" ? "Nota" : "Text", preset },
      };
    }
    case "forma": {
      const shape = (item.variant as FormaShape) ?? "rounded";
      const size = shape === "diamond" ? { width: 120, height: 120 } : shape === "ellipse" ? { width: 140, height: 80 } : { width: 160, height: 80 };
      return { ...base, type: "forma", ...size, data: { nom: "", shape, color: "pissarra", fons: "tint" } };
    }
  }
}

const ITEMS: { group: string; items: (PaletteItem & { label: string; preview: React.ReactNode })[] }[] = [
  {
    group: "Organització",
    items: [
      {
        kind: "persona", label: "Persona",
        preview: (
          <div className="w-[40px] h-[22px] rounded-[4px] border border-border bg-surface flex items-center gap-2 px-2">
            <span className="w-[10px] h-[10px] rounded-full bg-brand-light" />
            <span className="flex-1 space-y-[2px]"><span className="block h-[2px] bg-text-secondary/60 rounded" /><span className="block h-[2px] w-2/3 bg-text-tertiary/60 rounded" /></span>
          </div>
        ),
      },
      {
        kind: "persona", variant: "vacant", label: "Vacant",
        preview: <div className="w-[40px] h-[22px] rounded-[4px] border border-dashed border-text-tertiary bg-[#FAFBFC]" />,
      },
      {
        kind: "organ", label: "Òrgan",
        preview: (
          <div className="w-[40px] h-[28px] rounded-[4px] border border-border bg-surface overflow-hidden">
            <div className="h-[8px] bg-brand" />
            <div className="h-[1px] mt-[5px] mx-2 bg-border" /><div className="h-[1px] mt-[5px] mx-2 bg-border" />
          </div>
        ),
      },
      ...CATEGORIES.map((c) => {
        const hex = ACCENTS.find((a) => a.id === c.color)?.base ?? "#16A34A";
        return {
          kind: "secretaria" as const, variant: c.id, label: c.nom,
          preview: (
            <div className="w-[40px] h-[22px] rounded-[4px] border border-border bg-surface flex items-center gap-4 overflow-hidden px-3">
              <span className="w-[10px] h-[10px] rounded-full shrink-0" style={{ background: hex }} />
              <span className="text-[8px] text-text-tertiary truncate">{c.nom}</span>
            </div>
          ),
        };
      }),
      {
        kind: "empresa", label: "Empresa",
        preview: (
          <div className="w-[40px] h-[22px] rounded-[4px] border border-border bg-surface flex items-center gap-4 overflow-hidden px-3">
            <span className="w-[10px] h-[10px] rounded-[3px] shrink-0 bg-[#D97706]" />
            <span className="text-[8px] text-text-tertiary truncate">SL</span>
          </div>
        ),
      },
      {
        kind: "grup", label: "Grup",
        preview: <div className="w-[40px] h-[28px] rounded-[6px] border border-dashed border-[#475569]/50 bg-[#475569]/5" />,
      },
    ],
  },
  {
    group: "Text",
    items: [
      { kind: "text", variant: "titol", label: "Títol", preview: <span className="text-[14px] font-bold text-text-primary">Aa</span> },
      { kind: "text", variant: "cos", label: "Text", preview: <span className="text-[12px] text-text-primary">Aa</span> },
      { kind: "text", variant: "nota", label: "Nota", preview: <span className="text-[11px] italic text-text-secondary">Aa</span> },
    ],
  },
  {
    group: "Formes",
    items: (
      [
        ["rect", "Rectangle"],
        ["rounded", "Arrodonit"],
        ["pill", "Píndola"],
        ["ellipse", "El·lipse"],
        ["diamond", "Rombe"],
        ["hexagon", "Hexàgon"],
      ] as [FormaShape, string][]
    ).map(([shape, label]) => ({
      kind: "forma" as const, variant: shape, label,
      preview: (
        <svg viewBox="0 0 40 26" className="w-[40px] h-[26px]">
          {shape === "rect" && <rect x="2" y="3" width="36" height="20" rx="1" fill="#EEF1F5" stroke="#475569" />}
          {shape === "rounded" && <rect x="2" y="3" width="36" height="20" rx="5" fill="#EEF1F5" stroke="#475569" />}
          {shape === "pill" && <rect x="2" y="3" width="36" height="20" rx="10" fill="#EEF1F5" stroke="#475569" />}
          {shape === "ellipse" && <ellipse cx="20" cy="13" rx="18" ry="10" fill="#EEF1F5" stroke="#475569" />}
          {shape === "diamond" && <polygon points="20,1 34,13 20,25 6,13" fill="#EEF1F5" stroke="#475569" />}
          {shape === "hexagon" && <polygon points="10,3 30,3 38,13 30,23 10,23 2,13" fill="#EEF1F5" stroke="#475569" />}
        </svg>
      ),
    })),
  },
];

interface DirectoriEntry {
  nom: string; carrec?: string; email?: string; telefon?: string; fotoUrl?: string; territori?: string; kind: "persona" | "secretaria";
}

export function Palette({ actions, nodes, onImport }: { actions: EditorActions; nodes: OrgNode[]; onImport: () => void }) {
  const [tab, setTab] = useState<"elements" | "plantilles" | "index">("elements");
  const [q, setQ] = useState("");
  const [directori, setDirectori] = useState<DirectoriEntry[] | null>(null);

  useEffect(() => {
    if (tab !== "index" || directori !== null) return;
    fetch("/api/organigrama/directori", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setDirectori)
      .catch(() => setDirectori([]));
  }, [tab, directori]);

  const norm = (s: string) => s.toLocaleLowerCase("ca").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const needle = norm(q.trim());

  const people = useMemo(() => {
    return nodes
      .filter((n) => n.type === "persona" || n.type === "organ" || n.type === "secretaria")
      .filter((n) => !needle || norm(`${n.data.nom ?? ""} ${n.data.carrec ?? ""} ${n.data.territori ?? ""}`).includes(needle))
      .sort((a, b) => (a.data.nom || a.data.carrec || "").localeCompare(b.data.nom || b.data.carrec || "", "ca"));
  }, [nodes, needle]);

  const localKeys = useMemo(
    () => new Set(nodes.map((n) => `${n.type}:${(n.data.nom ?? "").toLowerCase()}:${(n.data.carrec ?? "").toLowerCase()}`)),
    [nodes],
  );
  const directoriResults = useMemo(() => {
    if (!directori) return [];
    return directori
      .filter((p) => !localKeys.has(`${p.kind}:${p.nom.toLowerCase()}:${(p.carrec ?? "").toLowerCase()}`))
      .filter((p) => !needle || norm(`${p.nom} ${p.carrec ?? ""} ${p.territori ?? ""}`).includes(needle))
      .slice(0, 60);
  }, [directori, localKeys, needle]);

  return (
    <aside className="w-[248px] shrink-0 bg-surface border-r border-border flex flex-col min-h-0" aria-label="Paleta d'elements">
      <div className="px-12 pt-10 pb-8">
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: "elements", label: <><Shapes size={12} /> Elements</> },
            { value: "plantilles", label: <><LayoutTemplate size={12} /> Plantilles</> },
            { value: "index", label: <><Users size={12} /> Índex</> },
          ]}
        />
      </div>

      {tab === "elements" && (
        <div className="flex-1 overflow-y-auto pb-12">
          {ITEMS.map((g) => (
            <div key={g.group} className="px-12 pt-8">
              <p className="text-section-label uppercase text-text-tertiary mb-6">{g.group}</p>
              <div className="grid grid-cols-3 gap-6">
                {g.items.map((it) => (
                  <button
                    key={`${it.kind}-${it.variant ?? ""}`}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(PALETTE_MIME, JSON.stringify({ kind: it.kind, variant: it.variant }));
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => actions.addFromPalette({ kind: it.kind, variant: it.variant })}
                    className="aspect-square rounded-small border border-border bg-surface hover:border-brand/40 hover:shadow-card flex flex-col items-center justify-center gap-4 cursor-grab active:cursor-grabbing transition-all"
                    title={`${it.label} — arrossega al llenç o fes clic (s'afegeix sota la selecció)`}
                  >
                    <span className="h-[28px] flex items-center">{it.preview}</span>
                    <span className="text-[10px] text-text-secondary">{it.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="px-12 pt-16">
            <p className="text-section-label uppercase text-text-tertiary mb-6">Colors ràpids</p>
            <div className="flex flex-wrap gap-6">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  title={`Aplica ${a.nom} a la selecció`}
                  aria-label={`Aplica ${a.nom} a la selecció`}
                  onClick={() => actions.updateSelectedData({ color: a.id })}
                  className="w-[20px] h-[20px] rounded-full ring-1 ring-inset ring-black/10 hover:scale-110 transition-transform"
                  style={{ background: a.base }}
                />
              ))}
            </div>
          </div>
          <div className="px-12 pt-16">
            <button
              type="button"
              onClick={onImport}
              className="w-full flex items-center gap-8 px-10 h-[36px] rounded-small border border-dashed border-border text-[12px] text-text-secondary hover:border-brand/40 hover:text-brand"
            >
              <FileSpreadsheet size={14} /> Importar Excel, CSV o JSON…
            </button>
          </div>
          <p className="px-12 pt-16 text-[11px] leading-relaxed text-text-tertiary">
            Selecciona un càrrec i prem <kbd className="font-sans font-semibold">Tab</kbd> per afegir-hi un subordinat o{" "}
            <kbd className="font-sans font-semibold">Enter</kbd> per a un germà. Arrossega un node sobre un altre per canviar-ne el superior.
          </p>
        </div>
      )}

      {tab === "plantilles" && (
        <div className="flex-1 overflow-y-auto px-12 pb-12 space-y-8">
          <p className="text-[11px] text-text-tertiary">Afegeix l&apos;estructura d&apos;una plantilla al costat del diagrama actual.</p>
          {TEMPLATES.filter((t) => t.id !== "buit").map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                const territori = t.id === "comarcal" || t.id === "local" || t.id === "secretaria"
                  ? window.prompt(t.id === "secretaria" ? "Nom de la secretaria" : t.id === "comarcal" ? "Comarca" : "Municipi") ?? undefined
                  : undefined;
                const doc = t.build({ territori });
                actions.insertDocument(doc, "append");
              }}
              className="w-full text-left rounded-small border border-border p-10 hover:border-brand/40 hover:shadow-card transition-all"
            >
              <p className="text-[12px] font-semibold text-text-primary">{t.nom}</p>
              <p className="text-[11px] text-text-secondary mt-2 line-clamp-2">{t.descripcio}</p>
            </button>
          ))}
        </div>
      )}

      {tab === "index" && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="mx-12 mb-8 h-[32px] rounded-small bg-background border border-transparent focus-within:border-brand/40 focus-within:bg-surface px-10 flex items-center gap-6">
            <Search size={14} className="text-text-tertiary" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtra per nom o càrrec…"
              className="flex-1 bg-transparent outline-none text-[13px]"
              aria-label="Filtra l'índex"
            />
          </div>
          <div className="flex-1 overflow-y-auto px-6 pb-12" role="list">
            {people.length === 0 && directoriResults.length === 0 && <p className="px-6 text-[12px] text-text-tertiary">Cap element.</p>}
            {people.map((n) => (
              <div key={n.id} className={`group w-full flex items-center gap-4 rounded-small hover:bg-background ${n.selected ? "bg-brand-light" : ""}`}>
                <button type="button" role="listitem" onClick={() => actions.focusNode(n.id)} className="flex-1 min-w-0 text-left px-8 py-6">
                  <p className={`text-[12px] font-medium truncate ${n.data.estat === "VACANT" ? "italic text-text-tertiary" : "text-text-primary"}`}>
                    {n.type === "persona" ? n.data.nom || "Vacant" : n.data.nom}
                  </p>
                  <p className="text-[11px] text-text-tertiary truncate">
                    {n.type === "persona" ? n.data.carrec : n.type === "organ" ? `Òrgan · ${n.data.membres?.length ?? 0} membres` : "Secretaria"}
                  </p>
                </button>
                {n.type !== "organ" && (
                  <button
                    type="button"
                    title="Torna a fer servir aquesta persona en un altre lloc del diagrama"
                    onClick={() => actions.addFromPalette({ kind: n.type, data: n.data })}
                    className="shrink-0 mr-4 w-[22px] h-[22px] rounded flex items-center justify-center text-text-tertiary opacity-0 group-hover:opacity-100 hover:text-brand"
                  >
                    <Plus size={12} />
                  </button>
                )}
              </div>
            ))}
            {directoriResults.length > 0 && (
              <>
                <p className="text-section-label uppercase text-text-tertiary px-8 pt-12 pb-4">D&apos;altres organigrames</p>
                {directoriResults.map((p) => (
                  <button
                    key={`${p.kind}-${p.nom}-${p.carrec ?? ""}`}
                    type="button"
                    role="listitem"
                    title="Afegeix una còpia d'aquesta persona al diagrama"
                    onClick={() =>
                      actions.addFromPalette({
                        kind: p.kind,
                        data: { nom: p.nom, carrec: p.carrec, email: p.email, telefon: p.telefon, fotoUrl: p.fotoUrl, territori: p.territori, estat: "OCUPAT" },
                      })
                    }
                    className="w-full text-left px-8 py-6 rounded-small hover:bg-background flex items-center gap-6"
                  >
                    <Plus size={12} className="text-brand shrink-0" />
                    <span className="min-w-0">
                      <p className="text-[12px] font-medium truncate text-text-primary">{p.nom}</p>
                      <p className="text-[11px] text-text-tertiary truncate">{p.carrec ?? (p.kind === "secretaria" ? "Secretaria/entitat" : "")}</p>
                    </span>
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
