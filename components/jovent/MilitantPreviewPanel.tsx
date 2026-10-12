"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X, MapPin, Calendar, Activity, Star, Tag, ChevronRight, StickyNote } from "lucide-react";
import {
  ACTIVITAT_LABELS, ACTIVITAT_COLORS,
  ESTAT_LABELS, ESTAT_COLORS,
  POTENCIAL_LABELS, TERRITORIS,
} from "@/lib/jovent-data";

interface MilitantRow {
  id: string;
  nom: string;
  municipi: string;
  comarca: string;
  territori: string;
  edat: number;
  dataNaix: string;
  dataAlta: string;
  estat: string;
  activitat: string;
  /** Només present per als admins (lib/jovent-potencial.ts) */
  potencial?: string;
  etiquetes: string[];
  _count?: { notes: number };
}

interface Nota {
  id: string;
  autorNom: string;
  text: string;
  sensitiva: boolean;
  createdAt: string;
}

interface Props {
  militant: MilitantRow | null;
  onClose: () => void;
}

/* Paleta de colors per territori (cyclic, deterministic) */
const TERRITORI_COLORS: Record<string, string> = {
  BCN:       "#0F4C81",
  CENTRAL:   "#7C3AED",
  GIRONA:    "#0891B2",
  TARRAGONA: "#D97706",
  EBRE:      "#16A34A",
  PONENT:    "#DC2626",
  PIRINEU:   "#9333EA",
};

export function MilitantPreviewPanel({ militant, onClose }: Props) {
  const router = useRouter();
  const [notes, setNotes]         = useState<Nota[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const open = !!militant;

  /* Carregar les 3 últimes notes quan s'obre el panell */
  useEffect(() => {
    if (!militant) { setNotes([]); return; }
    setLoadingNotes(true);
    fetch(`/api/jovent/militants/${militant.id}`)
      .then((r) => r.ok ? r.json() : null)
      .then((d) => {
        if (d?.notes) setNotes((d.notes as Nota[]).slice(0, 3));
      })
      .catch(() => {})
      .finally(() => setLoadingNotes(false));
  }, [militant?.id]);

  /* Tancar amb Escape */
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  if (!open) return null;

  const m = militant!;
  const initials   = m.nom.split(" ").map((w) => w[0]).slice(0, 2).join("");
  const territori  = TERRITORIS.find((t) => t.id === m.territori);
  const avatarBg   = TERRITORI_COLORS[m.territori] ?? "#0F4C81";
  const dataAlta   = new Date(m.dataAlta).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
  const dataNaix   = new Date(m.dataNaix).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });

  const relDate = (iso: string) => {
    const d = (Date.now() - new Date(iso).getTime()) / 86400000;
    if (d < 1)   return "avui";
    if (d < 2)   return "ahir";
    if (d < 30)  return `fa ${Math.floor(d)}d`;
    if (d < 365) return `fa ${Math.floor(d / 30)}m`;
    return `fa ${Math.floor(d / 365)}a`;
  };

  return (
    <>
      {/* Overlay */}
      <div
        onClick={onClose}
        style={{
          position: "fixed", inset: 0,
          background: "rgba(13,27,42,0.35)",
          zIndex: 300,
          animation: "jv-fade-in 200ms ease",
        }}
      />

      {/* Panel */}
      <div
        style={{
          position: "fixed",
          right: 0, top: 52,
          height: "calc(100vh - 52px)",
          width: 420,
          maxWidth: "100vw",
          background: "var(--surface,#fff)",
          borderLeft: "1px solid var(--border,#E8EDF3)",
          boxShadow: "-4px 0 32px rgba(13,27,42,0.12)",
          zIndex: 301,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          transform: open ? "translateX(0)" : "translateX(100%)",
          transition: "transform 300ms cubic-bezier(.4,0,.2,1)",
        }}
      >
        {/* Capçalera */}
        <div style={{
          padding: "14px 18px",
          borderBottom: "1px solid var(--border,#E8EDF3)",
          display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0,
        }}>
          <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>
            Vista ràpida
          </span>
          <button
            onClick={onClose}
            style={{
              width: 28, height: 28, borderRadius: 6, border: "none",
              background: "var(--background,#F5F7FA)", cursor: "pointer",
              display: "flex", alignItems: "center", justifyContent: "center",
              color: "var(--text-secondary,#6B7A8D)",
            }}
          >
            <X size={14} />
          </button>
        </div>

        {/* Contingut — scrollable */}
        <div style={{ flex: 1, overflowY: "auto", padding: "18px 18px 24px" }}>

          {/* Avatar + nom */}
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start", marginBottom: 18 }}>
            <div style={{
              width: 52, height: 52, borderRadius: "50%", flexShrink: 0,
              background: `${avatarBg}20`, color: avatarBg,
              fontSize: 18, fontWeight: 700,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              {initials}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary,#0D1B2A)", lineHeight: 1.2, wordBreak: "break-word", marginBottom: 5 }}>
                {m.nom}
              </div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: `${ESTAT_COLORS[m.estat]}15`, color: ESTAT_COLORS[m.estat] }}>
                  {ESTAT_LABELS[m.estat]}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 3, borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: `${ACTIVITAT_COLORS[m.activitat]}15`, color: ACTIVITAT_COLORS[m.activitat] }}>
                  <Activity size={9} /> {ACTIVITAT_LABELS[m.activitat]}
                </span>
              </div>
            </div>
          </div>

          {/* Dades personals */}
          <Section label="Dades personals">
            <Row icon={<Calendar size={12} />} label="Edat" value={`${m.edat} anys (${dataNaix})`} />
            <Row icon={<MapPin size={12} />} label="Municipi" value={m.municipi} />
            <Row icon={<MapPin size={12} />} label="Comarca" value={m.comarca} />
            <Row
              icon={<MapPin size={12} />}
              label="Territori"
              value={
                <span style={{
                  display: "inline-flex", alignItems: "center", padding: "2px 8px",
                  borderRadius: 20, fontSize: 10, fontWeight: 600,
                  background: `${avatarBg}15`, color: avatarBg,
                }}>
                  {territori?.nom ?? m.territori}
                </span>
              }
            />
            <Row icon={<Calendar size={12} />} label="Alta" value={dataAlta} last />
          </Section>

          {/* Classificació */}
          <Section label="Classificació">
            <Row icon={<Activity size={12} />} label="Activitat" value={
              <span style={{ display: "inline-flex", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: `${ACTIVITAT_COLORS[m.activitat]}15`, color: ACTIVITAT_COLORS[m.activitat] }}>
                {ACTIVITAT_LABELS[m.activitat]}
              </span>
            } />
            {m.potencial && (
              <Row icon={<Star size={12} />} label="Potencial" value={
                <span style={{ display: "inline-flex", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: "#EAB30815", color: "#EAB308" }}>
                  {POTENCIAL_LABELS[m.potencial]}
                </span>
              } />
            )}
            {m.etiquetes.length > 0 && (
              <Row icon={<Tag size={12} />} label="Etiquetes" value={
                <div style={{ display: "flex", gap: 3, flexWrap: "wrap", justifyContent: "flex-end" }}>
                  {m.etiquetes.map((e) => (
                    <span key={e} style={{ fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 10, background: "var(--background,#F5F7FA)", color: "var(--text-secondary,#6B7A8D)", border: "1px solid var(--border,#E8EDF3)" }}>
                      {e}
                    </span>
                  ))}
                </div>
              } last />
            )}
            {m.etiquetes.length === 0 && (
              <Row icon={<Tag size={12} />} label="Etiquetes" value={<span style={{ color: "var(--text-tertiary,#9AAABB)", fontSize: 12 }}>Cap</span>} last />
            )}
          </Section>

          {/* Últimes notes */}
          <Section label={`Últimes notes${m._count?.notes ? ` (${m._count.notes})` : ""}`}>
            {loadingNotes && (
              <div style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", padding: "8px 0" }}>Carregant…</div>
            )}
            {!loadingNotes && notes.length === 0 && (
              <div style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", padding: "8px 0", display: "flex", alignItems: "center", gap: 6 }}>
                <StickyNote size={12} /> Cap nota registrada
              </div>
            )}
            {!loadingNotes && notes.map((n) => (
              <div key={n.id} style={{
                padding: "10px 12px", borderRadius: 8, marginBottom: 6,
                background: n.sensitiva ? "#FEF2F2" : "var(--background,#F5F7FA)",
                border: `1px solid ${n.sensitiva ? "#FECACA" : "var(--border,#E8EDF3)"}`,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{n.autorNom}</span>
                  <span style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{relDate(n.createdAt)}</span>
                </div>
                <div style={{ fontSize: 12, color: n.sensitiva ? "#7F1D1D" : "var(--text-secondary,#6B7A8D)", lineHeight: 1.5, wordBreak: "break-word" }}>
                  {n.text.length > 120 ? n.text.slice(0, 120) + "…" : n.text}
                </div>
              </div>
            ))}
          </Section>
        </div>

        {/* Peu — botó fitxa completa */}
        <div style={{
          padding: "12px 18px",
          borderTop: "1px solid var(--border,#E8EDF3)",
          flexShrink: 0,
        }}>
          <button
            onClick={() => router.push(`/jovent/militants/${m.id}`)}
            style={{
              width: "100%", display: "inline-flex", alignItems: "center",
              justifyContent: "center", gap: 6, padding: "10px 16px",
              borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff",
              border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer",
            }}
          >
            Veure fitxa completa <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <style>{`
        @keyframes jv-fade-in {
          from { opacity: 0; }
          to   { opacity: 1; }
        }
      `}</style>
    </>
  );
}

/* ── Sub-components ── */

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 10, overflow: "hidden", padding: "0 12px" }}>
        {children}
      </div>
    </div>
  );
}

function Row({ icon, label, value, last }: { icon: React.ReactNode; label: string; value: React.ReactNode; last?: boolean }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      gap: 10, padding: "9px 0",
      borderBottom: last ? "none" : "1px solid var(--border,#E8EDF3)",
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--text-tertiary,#9AAABB)", fontSize: 12, flexShrink: 0 }}>
        {icon}
        {label}
      </div>
      <div style={{ fontSize: 12, fontWeight: 500, color: "var(--text-primary,#0D1B2A)", textAlign: "right", minWidth: 0, wordBreak: "break-word" }}>
        {value}
      </div>
    </div>
  );
}
