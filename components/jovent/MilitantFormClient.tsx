"use client";

import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, X, Plus, Save, Loader2 } from "lucide-react";
import { TERRITORIS } from "@/lib/jovent-data";

// Types matching Prisma enums
type EstatMilitant    = "ACTIU" | "BAIXA" | "SUSPES";
type NivellActivitat  = "MOLT_ACTIU" | "ACTIU" | "POC_ACTIU" | "INACTIU";
type PotencialPolitic = "ALT" | "MIG" | "BAIX" | "NO_VALORAT";

export interface MilitantJoveData {
  id:              string;
  nom:             string;
  dataNaix:        string;
  municipi:        string;
  comarca:         string;
  territori:       string;
  dataAlta:        string;
  estat:           EstatMilitant;
  activitat:       NivellActivitat;
  /** Només present per als admins (lib/jovent-potencial.ts) */
  potencial?:      PotencialPolitic;
  etiquetes:       string[];
  telefon?:        string | null;
  emailContacte?:  string | null;
}

interface Props {
  militant?:      MilitantJoveData;
  userRol:        "ASSESSOR_GENERAL" | "CAP_TERRITORIAL";
  userTerritori?: string | null;
  userName:       string;
  /** Mostra i envia el potencial polític: només admins */
  ambPotencial?:  boolean;
}

function toDateInputValue(iso: string) {
  return iso ? iso.slice(0, 10) : "";
}

function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

/* ─────────────────────────────────────────────────────────────── */

export function MilitantFormClient({ militant, userRol, userTerritori, ambPotencial = false }: Props) {
  const router   = useRouter();
  const isEdit   = !!militant;
  const pageTitle = isEdit ? "Editar militant" : "Nou militant";

  // Determine initial territori
  const initialTerritori =
    militant?.territori ??
    (userRol === "CAP_TERRITORIAL" && userTerritori ? userTerritori : "");

  // Form state
  const [nom,        setNom]        = useState(militant?.nom ?? "");
  const [dataNaix,   setDataNaix]   = useState(militant ? toDateInputValue(militant.dataNaix) : "");
  const [dataAlta,   setDataAlta]   = useState(militant ? toDateInputValue(militant.dataAlta) : todayISO());
  const [municipi,   setMunicip]    = useState(militant?.municipi ?? "");
  const [comarca,    setComarca]    = useState(militant?.comarca ?? "");
  const [territori,  setTerritori]  = useState(initialTerritori);
  const [estat,      setEstat]      = useState<EstatMilitant>(militant?.estat    ?? "ACTIU");
  const [activitat,  setActivitat]  = useState<NivellActivitat>(militant?.activitat ?? "ACTIU");
  const [potencial,  setPotencial]  = useState<PotencialPolitic>(militant?.potencial ?? "NO_VALORAT");
  const [etiquetes,  setEtiquetes]  = useState<string[]>(militant?.etiquetes ?? []);
  const [etiquetaInput, setEtiquetaInput] = useState("");
  const [telefon,       setTelefon]       = useState(militant?.telefon ?? "");
  const [emailContacte, setEmailContacte] = useState(militant?.emailContacte ?? "");

  // UI state
  const [errors,     setErrors]     = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError,   setApiError]   = useState<string | null>(null);

  /* ── Etiquetes ─────────────────────────────────────────── */
  const addEtiqueta = useCallback(() => {
    const val = etiquetaInput.trim().replace(/,+$/, "");
    if (val && !etiquetes.includes(val)) {
      setEtiquetes((prev) => [...prev, val]);
    }
    setEtiquetaInput("");
  }, [etiquetaInput, etiquetes]);

  const removeEtiqueta = useCallback((tag: string) => {
    setEtiquetes((prev) => prev.filter((e) => e !== tag));
  }, []);

  const handleEtiquetaKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addEtiqueta();
    }
  };

  /* ── Validation ────────────────────────────────────────── */
  function validate() {
    const errs: Record<string, string> = {};
    if (!nom.trim())      errs.nom      = "El nom és obligatori";
    if (!dataNaix)        errs.dataNaix = "La data de naixement és obligatòria";
    if (!dataAlta)        errs.dataAlta = "La data d'alta és obligatòria";
    if (!municipi.trim()) errs.municipi = "El municipi és obligatori";
    if (!comarca.trim())  errs.comarca  = "La comarca és obligatòria";
    if (!territori)       errs.territori = "El territori és obligatori";
    return errs;
  }

  /* ── Submit ────────────────────────────────────────────── */
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({});
    setApiError(null);
    setSubmitting(true);

    try {
      const payload = {
        nom: nom.trim(),
        dataNaix,
        dataAlta,
        municipi: municipi.trim(),
        comarca:  comarca.trim(),
        territori,
        estat,
        activitat,
        ...(ambPotencial && { potencial }),
        etiquetes,
        telefon:       telefon.trim() || null,
        emailContacte: emailContacte.trim() || null,
      };

      const url    = isEdit ? `/api/jovent/militants/${militant!.id}` : "/api/jovent/militants";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body:    JSON.stringify(payload),
      });

      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setApiError(json?.error?.message ?? json?.message ?? "Error desant el militant");
        return;
      }

      const saved = await res.json();
      if (isEdit) {
        router.push(`/jovent/militants/${militant!.id}`);
      } else {
        router.push(`/jovent/militants/${saved.id}`);
      }
      router.refresh();
    } catch {
      setApiError("Error de connexió. Torna-ho a intentar.");
    } finally {
      setSubmitting(false);
    }
  };

  /* ── Cancel ─────────────────────────────────────────────── */
  const handleCancel = () => {
    if (isEdit) {
      router.push(`/jovent/militants/${militant!.id}`);
    } else {
      router.push("/jovent/militants");
    }
  };

  /* ── Shared input style helpers ─────────────────────────── */
  const fieldClass = "jv-modal-field";
  const labelClass = "jv-modal-label";
  const inputClass = "jv-modal-input";
  const selectClass = "jv-modal-select";

  const errStyle: React.CSSProperties = {
    fontSize: 11,
    color:    "#EF4444",
    marginTop: 3,
  };

  const sectionTitle: React.CSSProperties = {
    fontSize:        10,
    fontWeight:      700,
    letterSpacing:   "1.5px",
    textTransform:   "uppercase",
    color:           "var(--text-tertiary,#9AAABB)",
    marginBottom:    12,
    paddingBottom:   10,
    borderBottom:    "1px solid var(--border,#E8EDF3)",
  };

  const card: React.CSSProperties = {
    background:   "var(--surface,#fff)",
    border:       "1px solid var(--border,#E8EDF3)",
    borderRadius: 12,
    padding:      20,
    boxShadow:    "0 1px 6px rgba(13,27,42,0.06)",
  };

  const territoriDisabled = userRol === "CAP_TERRITORIAL" && !!userTerritori;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 860, margin: "0 auto" }}>

      {/* Header breadcrumb */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={handleCancel}
          style={{
            display:    "inline-flex",
            alignItems: "center",
            gap:        6,
            background: "none",
            border:     "none",
            cursor:     "pointer",
            fontSize:   13,
            fontWeight: 500,
            color:      "var(--text-secondary,#6B7A8D)",
            fontFamily: "inherit",
            padding:    0,
          }}
        >
          <ArrowLeft size={14} /> Tornar
        </button>
        <h1 style={{
          margin:      0,
          fontSize:    20,
          fontWeight:  700,
          color:       "var(--text-primary,#0D1B2A)",
          letterSpacing: "-0.3px",
        }}>
          {pageTitle}
        </h1>
        {isEdit && (
          <span style={{ fontSize: 13, color: "var(--text-tertiary,#9AAABB)" }}>
            — {militant!.nom}
          </span>
        )}
      </div>

      {/* API error alert */}
      {apiError && (
        <div style={{
          padding:      "12px 16px",
          background:   "#FEF2F2",
          border:       "1px solid #FECACA",
          borderRadius: 8,
          fontSize:     13,
          color:        "#B91C1C",
        }}>
          {apiError}
        </div>
      )}

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>

        {/* ── DADES PERSONALS ─────────────────────────────── */}
        <div style={card}>
          <div style={sectionTitle}>Dades personals</div>
          <div className="jv-two-col-eq">

            <div className={fieldClass}>
              <label className={labelClass}>Nom complet *</label>
              <input
                className={inputClass}
                type="text"
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                placeholder="Nom i cognoms"
                autoFocus
              />
              {errors.nom && <span style={errStyle}>{errors.nom}</span>}
            </div>

            <div className={fieldClass}>
              <label className={labelClass}>Data de naixement *</label>
              <input
                className={inputClass}
                type="date"
                value={dataNaix}
                onChange={(e) => setDataNaix(e.target.value)}
                max={todayISO()}
              />
              {errors.dataNaix && <span style={errStyle}>{errors.dataNaix}</span>}
            </div>

            <div className={fieldClass}>
              <label className={labelClass}>Municipi *</label>
              <input
                className={inputClass}
                type="text"
                value={municipi}
                onChange={(e) => setMunicip(e.target.value)}
                placeholder="Municipi de residència"
              />
              {errors.municipi && <span style={errStyle}>{errors.municipi}</span>}
            </div>

            <div className={fieldClass}>
              <label className={labelClass}>Comarca *</label>
              <input
                className={inputClass}
                type="text"
                value={comarca}
                onChange={(e) => setComarca(e.target.value)}
                placeholder="Comarca"
              />
              {errors.comarca && <span style={errStyle}>{errors.comarca}</span>}
            </div>

            <div className={fieldClass}>
              <label className={labelClass}>Territori *</label>
              <select
                className={selectClass}
                value={territori}
                onChange={(e) => setTerritori(e.target.value)}
                disabled={territoriDisabled}
                style={{ opacity: territoriDisabled ? 0.7 : 1 }}
              >
                <option value="">— Selecciona territori —</option>
                {TERRITORIS.map((t) => (
                  <option key={t.id} value={t.id}>{t.nom}</option>
                ))}
              </select>
              {errors.territori && <span style={errStyle}>{errors.territori}</span>}
            </div>

            <div className={fieldClass}>
              <label className={labelClass}>Data d&apos;alta *</label>
              <input
                className={inputClass}
                type="date"
                value={dataAlta}
                onChange={(e) => setDataAlta(e.target.value)}
              />
              {errors.dataAlta && <span style={errStyle}>{errors.dataAlta}</span>}
            </div>

          </div>
        </div>

        {/* ── ESTAT I PARTICIPACIÓ ─────────────────────────── */}
        <div style={card}>
          <div style={sectionTitle}>Estat i participació</div>
          <div className="jv-two-col-eq">

            <div className={fieldClass}>
              <label className={labelClass}>Estat</label>
              <select
                className={selectClass}
                value={estat}
                onChange={(e) => setEstat(e.target.value as EstatMilitant)}
              >
                <option value="ACTIU">Actiu</option>
                <option value="BAIXA">Baixa</option>
                <option value="SUSPES">Suspès</option>
              </select>
            </div>

            <div className={fieldClass}>
              <label className={labelClass}>Nivell d&apos;activitat</label>
              <select
                className={selectClass}
                value={activitat}
                onChange={(e) => setActivitat(e.target.value as NivellActivitat)}
              >
                <option value="MOLT_ACTIU">Molt actiu</option>
                <option value="ACTIU">Actiu</option>
                <option value="POC_ACTIU">Poc actiu</option>
                <option value="INACTIU">Inactiu</option>
              </select>
            </div>

            {ambPotencial && (
            <div className={fieldClass}>
              <label className={labelClass}>Potencial</label>
              <select
                className={selectClass}
                value={potencial}
                onChange={(e) => setPotencial(e.target.value as PotencialPolitic)}
              >
                <option value="ALT">Alt</option>
                <option value="MIG">Mig</option>
                <option value="BAIX">Baix</option>
                <option value="NO_VALORAT">No valorat</option>
              </select>
            </div>
            )}

          </div>
        </div>

        {/* ── ETIQUETES ────────────────────────────────────── */}
        <div style={card}>
          <div style={sectionTitle}>Etiquetes</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
            {etiquetes.map((tag) => (
              <span
                key={tag}
                style={{
                  display:      "inline-flex",
                  alignItems:   "center",
                  gap:          4,
                  padding:      "3px 10px",
                  borderRadius: 20,
                  background:   "#F0F4FA",
                  border:       "1px solid #D0DAE8",
                  fontSize:     12,
                  fontWeight:   600,
                  color:        "#4A5568",
                }}
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeEtiqueta(tag)}
                  style={{
                    display:    "inline-flex",
                    cursor:     "pointer",
                    background: "none",
                    border:     "none",
                    padding:    0,
                    color:      "#9AAABB",
                    lineHeight: 1,
                  }}
                  aria-label={`Eliminar etiqueta ${tag}`}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            {etiquetes.length === 0 && (
              <span style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>
                Cap etiqueta afegida
              </span>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, maxWidth: 360 }}>
            <input
              className={inputClass}
              type="text"
              value={etiquetaInput}
              onChange={(e) => setEtiquetaInput(e.target.value)}
              onKeyDown={handleEtiquetaKey}
              placeholder="Afegir etiqueta (Enter o coma)"
              style={{ flex: 1 }}
            />
            <button
              type="button"
              onClick={addEtiqueta}
              className="jv-btn-ghost"
              style={{ padding: "9px 12px", flexShrink: 0 }}
              aria-label="Afegir etiqueta"
            >
              <Plus size={14} />
            </button>
          </div>
          <p style={{ margin: "6px 0 0", fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>
            Prem Enter o coma per afegir cada etiqueta
          </p>
        </div>

        {/* ── CONTACTE ─────────────────────────────────────── */}
        <div style={card}>
          <div style={sectionTitle}>Contacte</div>
          <div className="jv-two-col-eq">
            <div className={fieldClass}>
              <label className={labelClass}>Correu electrònic</label>
              <input
                className={inputClass}
                type="email"
                value={emailContacte}
                onChange={(e) => setEmailContacte(e.target.value)}
                placeholder="correu@exemple.com"
                autoComplete="off"
              />
            </div>
            <div className={fieldClass}>
              <label className={labelClass}>Telèfon</label>
              <input
                className={inputClass}
                type="tel"
                value={telefon}
                onChange={(e) => setTelefon(e.target.value)}
                placeholder="6XX XXX XXX"
                autoComplete="off"
              />
            </div>
          </div>
        </div>

        {/* ── Footer actions ───────────────────────────────── */}
        <div className="jv-modal-actions" style={{ paddingBottom: 24 }}>
          <button
            type="button"
            className="jv-btn-ghost"
            onClick={handleCancel}
            disabled={submitting}
          >
            Cancel·lar
          </button>
          <button
            type="submit"
            className="jv-btn-primary"
            disabled={submitting}
          >
            {submitting ? (
              <><Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} /> Desant…</>
            ) : (
              <><Save size={14} /> Desar militant</>
            )}
          </button>
        </div>

      </form>
    </div>
  );
}
