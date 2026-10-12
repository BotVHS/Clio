"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, ChevronRight, MapPin, Map, Calendar, UserPlus, Edit2,
  AlertTriangle, Activity, Star, Tag, Mail, Phone, UserX, Send, LayoutTemplate,
  StickyNote, History,
} from "lucide-react";
import { ACTIVITAT_LABELS, ACTIVITAT_COLORS, ESTAT_LABELS, ESTAT_COLORS, POTENCIAL_LABELS, TERRITORIS } from "@/lib/jovent-data";
import { Sparkline } from "./Charts";

interface Nota {
  id: string;
  autorNom: string;
  autorRol: string;
  text: string;
  sensitiva: boolean;
  createdAt: string;
}

interface Historial {
  id: string;
  accio: string;
  camp?: string | null;
  valorAntic?: string | null;
  valorNou?: string | null;
  autorNom: string;
  createdAt: string;
}

interface Militant {
  id: string;
  nom: string;
  dataNaix: string;
  municipi: string;
  comarca: string;
  territori: string;
  dataAlta: string;
  estat: string;
  activitat: string;
  /** Només present per als admins (lib/jovent-potencial.ts) */
  potencial?: string;
  etiquetes: string[];
  notes: Nota[];
  historial: Historial[];
  telefon?: string | null;
  emailContacte?: string | null;
}

interface Props {
  militant: Militant;
  userName: string;
  userRol: string;
}

export function MilitantFitxa({ militant }: Props) {
  const router = useRouter();
  const [tab, setTab]             = useState<"overview" | "notes" | "historial">("overview");
  const [notes, setNotes]         = useState<Nota[]>(militant.notes);
  const [noteDraft, setNoteDraft] = useState("");
  const [sensitiva, setSensitiva] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [marcantBaixa, setMarcantBaixa] = useState(false);

  const territori       = TERRITORIS.find((t) => t.id === militant.territori);
  const initials        = militant.nom.split(" ").map((w) => w[0]).slice(0, 2).join("");
  const edatNaix        = new Date(militant.dataNaix);
  const edat            = new Date().getFullYear() - edatNaix.getFullYear();
  const monthsSinceAlta = Math.max(1, Math.floor((Date.now() - new Date(militant.dataAlta).getTime()) / (30 * 86400000)));
  // Deterministic sparkline based on militant ID — no Math.random()
  const activitySpark = Array.from({ length: 12 }, (_, i) => {
    let h = 0;
    for (let j = 0; j < militant.id.length; j++) h = (Math.imul(31, h) + militant.id.charCodeAt(j)) | 0;
    h = (Math.imul(h, i + 1) * 1664525 + 1013904223) | 0;
    const base = militant.activitat === "MOLT_ACTIU" ? 5 : militant.activitat === "ACTIU" ? 3 : 1;
    return Math.max(1, (Math.abs(h % 8) + 1) * (base / 3));
  });

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString("ca-ES", { day: "numeric", month: "short", year: "numeric" });
  const relativeDate = (iso: string) => {
    const d = (Date.now() - new Date(iso).getTime()) / 86400000;
    if (d < 1)   return "avui";
    if (d < 2)   return "ahir";
    if (d < 30)  return `fa ${Math.floor(d)}d`;
    if (d < 365) return `fa ${Math.floor(d / 30)}m`;
    return `fa ${Math.floor(d / 365)}a`;
  };

  const addNote = async () => {
    if (!noteDraft.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/jovent/militants/${militant.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: noteDraft.trim(), sensitiva }),
      });
      if (res.ok) {
        const nota = await res.json();
        setNotes([nota, ...notes]);
        setNoteDraft("");
        setSensitiva(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const sensitiveNote = notes.find((n) => n.sensitiva);

  const updateActivitat = async (activitat: string) => {
    await fetch(`/api/jovent/militants/${militant.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activitat }),
    });
    router.refresh();
  };

  const marcarBaixa = async () => {
    if (!confirm(`Segur que vols marcar ${militant.nom} com a baixa?`)) return;
    setMarcantBaixa(true);
    try {
      await fetch(`/api/jovent/militants/${militant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ estat: "BAIXA" }),
      });
      router.refresh();
    } finally {
      setMarcantBaixa(false);
    }
  };

  const afegirEtiqueta = () => {
    const etiqueta = prompt("Nova etiqueta:");
    if (!etiqueta?.trim()) return;
    fetch(`/api/jovent/militants/${militant.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ etiquetes: [...militant.etiquetes, etiqueta.trim()] }),
    }).then(() => router.refresh());
  };

  const contactar = () => {
    if (militant.emailContacte) {
      window.open(`mailto:${militant.emailContacte}`);
    } else {
      window.open(`mailto:?subject=Seguiment%20militant%20${encodeURIComponent(militant.nom)}&body=Hola%2C%0A%0AEt%20contacto%20per...`);
    }
  };

  const TABS = [
    { id: "overview",  label: "Visió general",       icon: LayoutTemplate },
    { id: "notes",     label: `Notes (${notes.length})`, icon: StickyNote },
    { id: "historial", label: "Historial",            icon: History },
  ] as const;

  /* ── card base style shared ── */
  const card: React.CSSProperties = {
    background: "var(--surface,#fff)",
    border: "1px solid var(--border,#E8EDF3)",
    borderRadius: 12,
    padding: 16,
  };

  return (
    /* 1. Main layout: 1fr 300px → 1fr on mobile (jv-fitxa-layout) */
    <div className="jv-fitxa-layout">

      {/* ── Left column ─────────────────────────────────────────── */}
      <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>

        {/* Breadcrumb */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>
          <button
            onClick={() => router.back()}
            style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer", color: "var(--text-secondary,#6B7A8D)", fontWeight: 500, background: "none", border: "none", fontFamily: "inherit", fontSize: 12 }}
          >
            <ArrowLeft size={12} /> Militants
          </button>
          <ChevronRight size={11} />
          <span style={{ color: "var(--text-primary,#0D1B2A)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {militant.nom}
          </span>
        </div>

        {/* 2. Header card — position:relative so the edit button can go absolute on mobile */}
        <div className="jv-fitxa-header-card" style={card}>
          {/* 3. Inner flex: avatar + content + edit btn → wraps on mobile */}
          <div className="jv-fitxa-header">
            {/* Avatar */}
            <div style={{
              width: 56, height: 56, borderRadius: "50%",
              background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)",
              fontSize: 20, fontWeight: 700, flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              {initials}
            </div>

            {/* Name + meta */}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                <h1 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.3px", margin: 0, lineHeight: 1.2, color: "var(--text-primary,#0D1B2A)", wordBreak: "break-word" }}>
                  {militant.nom}
                </h1>
                <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "3px 9px", fontSize: 11, fontWeight: 600, background: `${ESTAT_COLORS[militant.estat]}15`, color: ESTAT_COLORS[militant.estat], flexShrink: 0 }}>
                  {ESTAT_LABELS[militant.estat]}
                </span>
              </div>
              {/* Meta row: wraps naturally on narrow screens */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 12, color: "var(--text-secondary,#6B7A8D)", flexWrap: "wrap", rowGap: 4 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}><MapPin size={12} /> {militant.municipi} · {militant.comarca}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Map size={12} /> {territori?.nom}</span>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}><Calendar size={12} /> {edat} anys</span>
                <span style={{ display: "flex", alignItems: "center", gap: 4 }}><UserPlus size={12} /> Alta fa {monthsSinceAlta}m</span>
              </div>
              {/* Badges */}
              <div style={{ display: "flex", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 20, padding: "4px 10px", fontSize: 11, fontWeight: 600, background: `${ACTIVITAT_COLORS[militant.activitat]}15`, color: ACTIVITAT_COLORS[militant.activitat] }}>
                  <Activity size={10} /> {ACTIVITAT_LABELS[militant.activitat]}
                </span>
                {militant.potencial && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 20, padding: "4px 10px", fontSize: 11, fontWeight: 600, background: "#EAB30815", color: "#EAB308" }}>
                    <Star size={10} /> {POTENCIAL_LABELS[militant.potencial]}
                  </span>
                )}
                {militant.etiquetes.map((e) => (
                  <span key={e} style={{ display: "inline-flex", borderRadius: 20, padding: "4px 10px", fontSize: 10, fontWeight: 600, background: "#F0F0F0", color: "#888" }}>{e}</span>
                ))}
              </div>
            </div>

            {/* 4. Edit button — absolute top-right on mobile (<600px), normal flow on desktop */}
            <div className="jv-fitxa-header-actions">
              <button
                onClick={() => router.push(`/jovent/militants/${militant.id}/editar`)}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 10px", borderRadius: 8, background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", fontSize: 12, fontWeight: 600, cursor: "pointer", color: "var(--text-primary,#0D1B2A)", whiteSpace: "nowrap" }}>
                <Edit2 size={12} /> Editar
              </button>
            </div>
          </div>

          {/* Sensitive note alert */}
          {sensitiveNote && (
            <div style={{ marginTop: 14, padding: "10px 12px", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, display: "flex", alignItems: "flex-start", gap: 10 }}>
              <AlertTriangle size={14} color="#B91C1C" style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#B91C1C", marginBottom: 2 }}>Nota interna · Seguiment</div>
                <div style={{ fontSize: 12, color: "#7F1D1D", wordBreak: "break-word" }}>{sensitiveNote.text}</div>
              </div>
            </div>
          )}
        </div>

        {/* 5. Tabs — scrollable on mobile (jv-fitxa-tabs) */}
        <div className="jv-fitxa-tabs">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "10px 14px", whiteSpace: "nowrap",
                fontSize: 12, fontWeight: tab === t.id ? 600 : 500,
                color: tab === t.id ? "var(--brand,#0F4C81)" : "var(--text-secondary,#6B7A8D)",
                borderBottom: tab === t.id ? "2px solid var(--brand,#0F4C81)" : "2px solid transparent",
                marginBottom: -1, cursor: "pointer", background: "none",
                border: "none",
                fontFamily: "inherit", flexShrink: 0,
              }}>
              <t.icon size={13} strokeWidth={tab === t.id ? 2.2 : 1.8} />
              {t.label}
            </button>
          ))}
        </div>

        {/* 6. Overview: two equal cards → stack on mobile (jv-two-col-eq) */}
        {tab === "overview" && (
          <div className="jv-two-col-eq">
            <div style={card}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 12 }}>Dades bàsiques</div>
              <DataRow label="Nom complet"   value={militant.nom} />
              <DataRow label="Data de naix." value={formatDate(militant.dataNaix)} />
              <DataRow label="Edat"          value={`${edat} anys`} />
              <DataRow label="Municipi"      value={militant.municipi} />
              <DataRow label="Comarca"       value={militant.comarca} />
              <DataRow label="Territori"     value={territori?.nom ?? militant.territori} />
              <DataRow label="Data d'alta"   value={formatDate(militant.dataAlta)} />
              <DataRow label="Estat"         value={<Badge label={ESTAT_LABELS[militant.estat]} color={ESTAT_COLORS[militant.estat]} />} last />
            </div>
            <div style={card}>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 12 }}>Classificació interna</div>
              <DataRow label="Nivell d'activitat" value={<Badge label={ACTIVITAT_LABELS[militant.activitat]} color={ACTIVITAT_COLORS[militant.activitat]} />} />
              {militant.potencial && (
                <DataRow label="Potencial polític"  value={<Badge label={POTENCIAL_LABELS[militant.potencial]} color="#EAB308" />} />
              )}
              <DataRow label="Etiquetes" value={
                militant.etiquetes.length
                  ? <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" }}>{militant.etiquetes.map((e) => <span key={e} style={{ fontSize: 10, fontWeight: 600, padding: "1px 8px", borderRadius: 20, background: "#F0F0F0", color: "#888" }}>{e}</span>)}</div>
                  : <span style={{ color: "var(--text-tertiary,#9AAABB)", fontSize: 12 }}>Cap</span>
              } last />
              <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border,#E8EDF3)", overflow: "hidden" }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 8 }}>Activitat darrers 12m</div>
                <Sparkline values={activitySpark} width={220} height={40} />
              </div>
            </div>
          </div>
        )}

        {/* Contact card — full width */}
        {tab === "overview" && (
          <div style={{ ...card, width: "100%", boxSizing: "border-box" }}>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 12 }}>Contacte</div>
            {!militant.emailContacte && !militant.telefon ? (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>Cap dada de contacte registrada. Edita la fitxa per afegir-ne.</span>
                <button
                  onClick={() => router.push(`/jovent/militants/${militant.id}/editar`)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 12, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
                  <Edit2 size={12} /> Editar fitxa
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {militant.emailContacte && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderBottom: militant.telefon ? "1px solid var(--border,#E8EDF3)" : "none" }}>
                    <Mail size={14} color="var(--text-tertiary,#9AAABB)" style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", flexShrink: 0, width: 60 }}>Correu</span>
                    <a href={`mailto:${militant.emailContacte}`} style={{ fontSize: 13, fontWeight: 500, color: "var(--brand,#0F4C81)", flex: 1, minWidth: 0, wordBreak: "break-all" }}>{militant.emailContacte}</a>
                    <button
                      onClick={() => window.open(`mailto:${militant.emailContacte}`)}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: 6, background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", border: "none", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>
                      <Mail size={11} /> Enviar correu
                    </button>
                  </div>
                )}
                {militant.telefon && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
                    <Phone size={14} color="var(--text-tertiary,#9AAABB)" style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", flexShrink: 0, width: 60 }}>Telèfon</span>
                    <a href={`tel:${militant.telefon}`} style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary,#0D1B2A)", flex: 1, minWidth: 0 }}>{militant.telefon}</a>
                    <button
                      onClick={() => window.open(`tel:${militant.telefon}`)}
                      style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "5px 10px", borderRadius: 6, background: "var(--background,#F5F7FA)", color: "var(--text-primary,#0D1B2A)", border: "1px solid var(--border,#E8EDF3)", fontSize: 11, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>
                      <Phone size={11} /> Trucar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Notes tab */}
        {tab === "notes" && (
          <div style={card}>
            <div style={{ marginBottom: 14 }}>
              <textarea
                value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Afegeix una nota de seguiment…"
                style={{ width: "100%", minHeight: 80, padding: 10, borderRadius: 8, border: "1px solid var(--border,#E8EDF3)", fontFamily: "inherit", fontSize: 13, resize: "vertical", color: "var(--text-primary,#0D1B2A)", background: "var(--background,#F5F7FA)", boxSizing: "border-box" }}
              />
              {/* 7. Toolbar: wraps on narrow screens (jv-fitxa-note-toolbar) */}
              <div className="jv-fitxa-note-toolbar">
                <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-secondary,#6B7A8D)", cursor: "pointer" }}>
                  <input type="checkbox" checked={sensitiva} onChange={(e) => setSensitiva(e.target.checked)} />
                  Marcar com a nota de seguiment
                </label>
                <button onClick={addNote} disabled={submitting || !noteDraft.trim()} style={{
                  display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 12px", borderRadius: 8,
                  background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 12, fontWeight: 600,
                  cursor: submitting || !noteDraft.trim() ? "not-allowed" : "pointer",
                  opacity: submitting || !noteDraft.trim() ? 0.5 : 1, whiteSpace: "nowrap", flexShrink: 0,
                }}>
                  <Send size={12} /> Afegir nota
                </button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {notes.map((n, i) => (
                <div key={i} style={{ padding: 12, borderRadius: 8, background: n.sensitiva ? "#FEF2F2" : "var(--background,#F5F7FA)", border: `1px solid ${n.sensitiva ? "#FECACA" : "var(--border,#E8EDF3)"}` }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, fontSize: 11, flexWrap: "wrap" }}>
                    <div style={{ width: 22, height: 22, borderRadius: "50%", background: "var(--brand,#0F4C81)", color: "#fff", fontSize: 9, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {n.autorNom.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                    </div>
                    <span style={{ fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{n.autorNom}</span>
                    <span style={{ color: "var(--text-tertiary,#9AAABB)" }}>{n.autorRol}</span>
                    <span style={{ color: "var(--text-tertiary,#9AAABB)", marginLeft: "auto" }}>{formatDate(n.createdAt)}</span>
                    {n.sensitiva && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)" }}>
                        <AlertTriangle size={9} /> Seguiment
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13, color: n.sensitiva ? "#7F1D1D" : "var(--text-primary,#0D1B2A)", lineHeight: 1.5, wordBreak: "break-word" }}>{n.text}</div>
                </div>
              ))}
              {notes.length === 0 && (
                <div style={{ padding: "30px 16px", textAlign: "center", color: "var(--text-tertiary,#9AAABB)", fontSize: 13 }}>
                  Cap nota encara. Afegeix-ne una per començar el seguiment.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Historial tab */}
        {tab === "historial" && (
          <div style={card}>
            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              {militant.historial.map((h, i) => (
                <div key={i} style={{
                  display: "flex", alignItems: "flex-start", gap: 12, padding: "12px 4px",
                  borderBottom: i < militant.historial.length - 1 ? "1px solid var(--border,#E8EDF3)" : "none",
                }}>
                  <div style={{ width: 28, height: 28, borderRadius: "50%", background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <History size={13} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary,#0D1B2A)" }}>{h.accio}</div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)", marginTop: 2 }}>
                      {h.valorAntic && h.valorNou && <>de <b>{h.valorAntic}</b> a <b>{h.valorNou}</b></>}
                      {!h.valorAntic && h.valorNou && <b>{h.valorNou}</b>}
                      <span style={{ color: "var(--text-tertiary,#9AAABB)", marginLeft: 8 }}>· per {h.autorNom}</span>
                    </div>
                  </div>
                  {/* Date wraps below on very small screens naturally */}
                  <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", whiteSpace: "nowrap", flexShrink: 0 }}>
                    {relativeDate(h.createdAt)}
                  </div>
                </div>
              ))}
              {militant.historial.length === 0 && (
                <div style={{ padding: "30px 16px", textAlign: "center", color: "var(--text-tertiary,#9AAABB)", fontSize: 13 }}>
                  Sense historial de canvis.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── 8. Sidebar: sticky on desktop, stacks below on mobile (jv-fitxa-sidebar) ── */}
      <div className="jv-fitxa-sidebar">
        <div style={card}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Accions ràpides</div>

          {/* 9. Actions grid: 2 cols on mobile, flex-col on desktop (jv-fitxa-actions-grid) */}
          <div className="jv-fitxa-actions-grid">
            {["MOLT_ACTIU", "ACTIU", "POC_ACTIU", "INACTIU"].map((a) => (
              <button key={a} onClick={() => updateActivitat(a)}
                style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", width: "100%",
                  borderRadius: 8, fontSize: 12, fontWeight: 500, cursor: "pointer",
                  background: militant.activitat === a ? "var(--brand-light,#E6EFF7)" : "var(--surface,#fff)",
                  color: militant.activitat === a ? "var(--brand,#0F4C81)" : "var(--text-secondary,#6B7A8D)",
                  border: "1px solid var(--border,#E8EDF3)", fontFamily: "inherit",
                }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: ACTIVITAT_COLORS[a], flexShrink: 0 }} />
                {ACTIVITAT_LABELS[a]}
                {militant.activitat === a && <span style={{ marginLeft: "auto", fontSize: 10, color: "var(--brand,#0F4C81)" }}>✓</span>}
              </button>
            ))}

            {/* 10. Separator spanning both cols on mobile (jv-fitxa-actions-sep) */}
            <div className="jv-fitxa-actions-sep" />
            <button onClick={afegirEtiqueta} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 12px", width: "100%", borderRadius: 8, fontSize: 12, fontWeight: 500, cursor: "pointer", background: "none", border: "none", color: "var(--text-secondary,#6B7A8D)", fontFamily: "inherit" }}>
              <Tag size={13} /> Afegir etiqueta
            </button>
            <button onClick={contactar} style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 12px", width: "100%", borderRadius: 8, fontSize: 12, fontWeight: 500, cursor: "pointer", background: "none", border: "none", color: "var(--text-secondary,#6B7A8D)", fontFamily: "inherit" }}>
              <Mail size={13} /> Contactar
            </button>
            <button
              onClick={marcarBaixa}
              disabled={marcantBaixa || militant.estat === "BAIXA"}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 12px", width: "100%", borderRadius: 8, fontSize: 12, fontWeight: 500, cursor: marcantBaixa || militant.estat === "BAIXA" ? "not-allowed" : "pointer", background: "none", border: "none", color: militant.estat === "BAIXA" ? "var(--text-tertiary,#9AAABB)" : "var(--brand,#0F4C81)", fontFamily: "inherit", opacity: militant.estat === "BAIXA" ? 0.5 : 1 }}>
              <UserX size={13} /> {marcantBaixa ? "Processant…" : militant.estat === "BAIXA" ? "Ja és baixa" : "Marcar com a baixa"}
            </button>
          </div>
        </div>

        <div style={card}>
          <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 10 }}>Context territorial</div>
          <p style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)", lineHeight: 1.6, margin: 0 }}>
            Militant al territori de <b style={{ color: "var(--text-primary,#0D1B2A)" }}>{territori?.nom ?? militant.territori}</b>,
            comarca del <b style={{ color: "var(--text-primary,#0D1B2A)" }}>{militant.comarca}</b>,
            municipi de <b style={{ color: "var(--text-primary,#0D1B2A)" }}>{militant.municipi}</b>.
          </p>
        </div>
      </div>
    </div>
  );
}

function DataRow({ label, value, last }: { label: string; value: React.ReactNode; last?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0", borderBottom: last ? "none" : "1px solid var(--border,#E8EDF3)", gap: 10 }}>
      <span style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-primary,#0D1B2A)", textAlign: "right", minWidth: 0, wordBreak: "break-word" }}>{value}</span>
    </div>
  );
}

function Badge({ label, color }: { label: string; color: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: `${color}15`, color }}>
      {label}
    </span>
  );
}
