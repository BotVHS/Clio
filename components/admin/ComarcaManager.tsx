"use client";

import { useState, useEffect, useCallback } from "react";
import { Plus, Pencil, Trash2, ChevronDown, ChevronRight, X, Check, MapPin } from "lucide-react";
import { TERRITORIS } from "@/lib/jovent-data";

interface Municipi {
  id: string;
  nom: string;
}

interface Comarca {
  id: string;
  nom: string;
  territori: string;
  municipis: Municipi[];
}

const TERR_NOM: Record<string, string> = {
  BCN: "Barcelona", CENTRAL: "Catalunya Central", GIRONA: "Girona",
  TARRAGONA: "Camp de Tarragona", EBRE: "Terres de l'Ebre",
  PONENT: "Ponent", PIRINEU: "Alt Pirineu i Aran",
};

const CARD: React.CSSProperties = {
  background: "#fff", borderRadius: 12, border: "1px solid #E8EDF3",
  padding: "16px 20px", marginBottom: 12,
};
const SECTION_HEAD: React.CSSProperties = {
  display: "flex", alignItems: "center", justifyContent: "space-between",
  marginBottom: 10,
};
const ROW: React.CSSProperties = {
  display: "flex", alignItems: "center", gap: 8, padding: "8px 10px",
  borderRadius: 8, background: "#F5F7FA", marginBottom: 6,
};
const INPUT_S: React.CSSProperties = {
  padding: "6px 10px", border: "1px solid #E8EDF3", borderRadius: 8,
  fontSize: 13, fontFamily: "inherit", outline: "none", background: "#fff",
  color: "#0D1B2A", width: "auto",
};
const BTN_ICON: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", justifyContent: "center",
  width: 28, height: 28, borderRadius: 6, border: "1px solid #E8EDF3",
  background: "none", cursor: "pointer", color: "#6B7A8D", flexShrink: 0,
};
const BTN_SM: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 10px",
  borderRadius: 6, border: "1px solid #E8EDF3", background: "none",
  fontSize: 12, fontWeight: 600, cursor: "pointer", color: "#6B7A8D",
  fontFamily: "inherit",
};
const BTN_PRIMARY: React.CSSProperties = {
  ...BTN_SM, background: "#0F4C81", color: "#fff", border: "none",
};
const BADGE: React.CSSProperties = {
  display: "inline-block", padding: "2px 8px", borderRadius: 20,
  fontSize: 11, fontWeight: 600, background: "#E8F0F9", color: "#0F4C81",
};
const MUN_CHIP: React.CSSProperties = {
  display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px",
  borderRadius: 20, background: "#F0F4F8", fontSize: 12, color: "#334155",
  border: "1px solid #E8EDF3", margin: "2px",
};

export function ComarcaManager() {
  const [comarques, setComarques]   = useState<Comarca[]>([]);
  const [loading, setLoading]       = useState(true);
  const [filtreTerritori, setFiltreTerritori] = useState("TOTS");
  const [cerca, setCerca]           = useState("");

  // Expanded comarca IDs
  const [expanded, setExpanded]     = useState<Set<string>>(new Set());

  // Nova comarca
  const [showNewComarca, setShowNewComarca] = useState(false);
  const [newNom, setNewNom]         = useState("");
  const [newTerritori, setNewTerritori] = useState("BCN");
  const [newLoading, setNewLoading] = useState(false);
  const [newError, setNewError]     = useState("");

  // Editar comarca
  const [editId, setEditId]         = useState<string | null>(null);
  const [editNom, setEditNom]       = useState("");
  const [editTerritori, setEditTerritori] = useState("");
  const [editLoading, setEditLoading] = useState(false);

  // Eliminar comarca
  const [deleteId, setDeleteId]     = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Nou municipi per comarca
  const [addMunId, setAddMunId]     = useState<string | null>(null);
  const [addMunNom, setAddMunNom]   = useState("");
  const [addMunLoading, setAddMunLoading] = useState(false);
  const [addMunError, setAddMunError] = useState("");

  // Eliminar municipi
  const [delMunId, setDelMunId]     = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/comarques");
      if (res.ok) setComarques(await res.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // ── Filtered view ─────────────────────────────────────────────────────────
  const visible = comarques.filter((c) => {
    if (filtreTerritori !== "TOTS" && c.territori !== filtreTerritori) return false;
    if (cerca && !c.nom.toLowerCase().includes(cerca.toLowerCase())) return false;
    return true;
  });

  // Group by territori
  const byTerritori: Record<string, Comarca[]> = {};
  for (const c of visible) {
    if (!byTerritori[c.territori]) byTerritori[c.territori] = [];
    byTerritori[c.territori].push(c);
  }

  const territorisOrdenats = TERRITORIS.map((t) => t.id).filter((id) => byTerritori[id]?.length);

  // ── CRUD handlers ─────────────────────────────────────────────────────────

  async function handleCreateComarca() {
    if (!newNom.trim()) { setNewError("El nom és obligatori"); return; }
    setNewLoading(true); setNewError("");
    try {
      const res = await fetch("/api/admin/comarques", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: newNom.trim(), territori: newTerritori }),
      });
      if (!res.ok) {
        const d = await res.json();
        setNewError(d.message ?? "Error desconegut");
        return;
      }
      setNewNom(""); setShowNewComarca(false);
      await load();
    } finally { setNewLoading(false); }
  }

  async function handleEditComarca(id: string) {
    setEditLoading(true);
    try {
      const res = await fetch(`/api/admin/comarques/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: editNom.trim(), territori: editTerritori }),
      });
      if (res.ok) { setEditId(null); await load(); }
    } finally { setEditLoading(false); }
  }

  async function handleDeleteComarca(id: string) {
    setDeleteLoading(true);
    try {
      await fetch(`/api/admin/comarques/${id}`, { method: "DELETE" });
      setDeleteId(null);
      await load();
    } finally { setDeleteLoading(false); }
  }

  async function handleAddMunicipi(comarcaId: string) {
    if (!addMunNom.trim()) { setAddMunError("El nom és obligatori"); return; }
    setAddMunLoading(true); setAddMunError("");
    try {
      const res = await fetch(`/api/admin/comarques/${comarcaId}/municipis`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: addMunNom.trim() }),
      });
      if (!res.ok) {
        const d = await res.json();
        setAddMunError(d.message ?? "Error"); return;
      }
      setAddMunId(null); setAddMunNom("");
      // Expand the comarca to show new municipi
      setExpanded((prev) => new Set(Array.from(prev).concat(comarcaId)));
      await load();
    } finally { setAddMunLoading(false); }
  }

  async function handleDeleteMunicipi(munId: string) {
    setDelMunId(munId);
    await fetch(`/api/admin/municipis/${munId}`, { method: "DELETE" });
    setDelMunId(null);
    await load();
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
        <div>
          <h2 style={{ fontSize: 16, fontWeight: 700, margin: 0, color: "#0D1B2A" }}>Comarques i municipis</h2>
          <p style={{ fontSize: 12, color: "#9AAABB", margin: "3px 0 0" }}>
            {comarques.length} comarques · {comarques.reduce((s, c) => s + c.municipis.length, 0)} municipis
          </p>
        </div>
        <button
          style={BTN_PRIMARY}
          onClick={() => { setShowNewComarca(true); setNewError(""); setNewNom(""); }}
        >
          <Plus size={13} /> Nova comarca
        </button>
      </div>

      {/* Formulari nova comarca */}
      {showNewComarca && (
        <div style={{ ...CARD, border: "1px solid #0F4C81", marginBottom: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 700, color: "#0F4C81", margin: "0 0 10px" }}>Nova comarca</p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#9AAABB", marginBottom: 4 }}>Nom</div>
              <input
                style={{ ...INPUT_S, width: 200 }}
                placeholder="Nom de la comarca"
                value={newNom}
                onChange={(e) => setNewNom(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleCreateComarca()}
                autoFocus
              />
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "#9AAABB", marginBottom: 4 }}>Territori</div>
              <select style={INPUT_S} value={newTerritori} onChange={(e) => setNewTerritori(e.target.value)}>
                {TERRITORIS.map((t) => (
                  <option key={t.id} value={t.id}>{t.nom}</option>
                ))}
              </select>
            </div>
            <button style={BTN_PRIMARY} onClick={handleCreateComarca} disabled={newLoading}>
              {newLoading ? "Creant..." : <><Check size={13} /> Crear</>}
            </button>
            <button style={BTN_SM} onClick={() => setShowNewComarca(false)}>
              <X size={13} /> Cancel·lar
            </button>
          </div>
          {newError && <p style={{ color: "#EF4444", fontSize: 12, marginTop: 8 }}>{newError}</p>}
        </div>
      )}

      {/* Filtres */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        <select
          style={{ ...INPUT_S, minWidth: 180 }}
          value={filtreTerritori}
          onChange={(e) => setFiltreTerritori(e.target.value)}
        >
          <option value="TOTS">Tots els territoris</option>
          {TERRITORIS.map((t) => (
            <option key={t.id} value={t.id}>{t.nom}</option>
          ))}
        </select>
        <input
          style={{ ...INPUT_S, minWidth: 200 }}
          placeholder="Cerca comarca..."
          value={cerca}
          onChange={(e) => setCerca(e.target.value)}
        />
      </div>

      {/* Llista */}
      {loading ? (
        <p style={{ fontSize: 13, color: "#9AAABB" }}>Carregant...</p>
      ) : territorisOrdenats.length === 0 ? (
        <div style={{ textAlign: "center", padding: 40, color: "#9AAABB", fontSize: 13 }}>
          <MapPin size={32} style={{ opacity: 0.3, marginBottom: 8 }} />
          <p style={{ margin: 0 }}>Encara no hi ha comarques. Crea&apos;n una per començar.</p>
        </div>
      ) : (
        territorisOrdenats.map((terrId) => (
          <div key={terrId} style={{ marginBottom: 20 }}>
            {/* Capçalera de territori */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "#0F4C81" }}>
                {TERR_NOM[terrId] ?? terrId}
              </span>
              <span style={{ ...BADGE, fontSize: 10 }}>{byTerritori[terrId].length}</span>
              <div style={{ flex: 1, height: 1, background: "#E8EDF3" }} />
            </div>

            {/* Comarques del territori */}
            {byTerritori[terrId].map((comarca) => (
              <div key={comarca.id} style={CARD}>
                {/* Fila de la comarca */}
                {editId === comarca.id ? (
                  /* Mode edició */
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input
                      style={{ ...INPUT_S, flex: "1 1 160px" }}
                      value={editNom}
                      onChange={(e) => setEditNom(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleEditComarca(comarca.id)}
                      autoFocus
                    />
                    <select style={INPUT_S} value={editTerritori} onChange={(e) => setEditTerritori(e.target.value)}>
                      {TERRITORIS.map((t) => (
                        <option key={t.id} value={t.id}>{t.nom}</option>
                      ))}
                    </select>
                    <button style={BTN_PRIMARY} onClick={() => handleEditComarca(comarca.id)} disabled={editLoading}>
                      <Check size={13} /> Desar
                    </button>
                    <button style={BTN_SM} onClick={() => setEditId(null)}>
                      <X size={13} /> Cancel·lar
                    </button>
                  </div>
                ) : (
                  /* Vista normal */
                  <div style={SECTION_HEAD}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                      <button
                        style={{ ...BTN_ICON, border: "none", background: "none", color: "#9AAABB" }}
                        onClick={() => setExpanded((prev) => {
                          const next = new Set(prev);
                          next.has(comarca.id) ? next.delete(comarca.id) : next.add(comarca.id);
                          return next;
                        })}
                        title={expanded.has(comarca.id) ? "Plegar" : "Desplegar"}
                      >
                        {expanded.has(comarca.id) ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      </button>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#0D1B2A" }}>{comarca.nom}</span>
                      <span style={{ fontSize: 12, color: "#9AAABB" }}>
                        {comarca.municipis.length} {comarca.municipis.length === 1 ? "municipi" : "municipis"}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                      <button
                        style={BTN_SM}
                        onClick={() => {
                          setAddMunId(comarca.id);
                          setAddMunNom("");
                          setAddMunError("");
                          setExpanded((prev) => new Set(Array.from(prev).concat(comarca.id)));
                        }}
                        title="Afegir municipi"
                      >
                        <Plus size={12} /> Municipi
                      </button>
                      <button
                        style={BTN_ICON}
                        onClick={() => { setEditId(comarca.id); setEditNom(comarca.nom); setEditTerritori(comarca.territori); }}
                        title="Editar comarca"
                      >
                        <Pencil size={13} />
                      </button>
                      {deleteId === comarca.id ? (
                        <>
                          <button
                            style={{ ...BTN_ICON, color: "#EF4444", borderColor: "#FECACA" }}
                            onClick={() => handleDeleteComarca(comarca.id)}
                            disabled={deleteLoading}
                            title="Confirmar eliminació"
                          >
                            <Check size={13} />
                          </button>
                          <button style={BTN_ICON} onClick={() => setDeleteId(null)} title="Cancel·lar">
                            <X size={13} />
                          </button>
                        </>
                      ) : (
                        <button
                          style={{ ...BTN_ICON, color: "#9AAABB" }}
                          onClick={() => setDeleteId(comarca.id)}
                          title="Eliminar comarca"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Municipis (expandit) */}
                {expanded.has(comarca.id) && (
                  <div style={{ marginTop: 8 }}>
                    {/* Formulari afegir municipi */}
                    {addMunId === comarca.id && (
                      <div style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
                        <input
                          style={{ ...INPUT_S, flex: "1 1 180px" }}
                          placeholder="Nom del municipi"
                          value={addMunNom}
                          onChange={(e) => setAddMunNom(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && handleAddMunicipi(comarca.id)}
                          autoFocus
                        />
                        <button style={BTN_PRIMARY} onClick={() => handleAddMunicipi(comarca.id)} disabled={addMunLoading}>
                          {addMunLoading ? "Afegint..." : <><Check size={13} /> Afegir</>}
                        </button>
                        <button style={BTN_SM} onClick={() => { setAddMunId(null); setAddMunNom(""); }}>
                          <X size={13} /> Cancel·lar
                        </button>
                        {addMunError && <span style={{ fontSize: 12, color: "#EF4444" }}>{addMunError}</span>}
                      </div>
                    )}

                    {/* Llista de municipis */}
                    {comarca.municipis.length === 0 ? (
                      <p style={{ fontSize: 12, color: "#9AAABB", margin: "4px 0" }}>Cap municipi registrat.</p>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {comarca.municipis.map((mun) => (
                          <span key={mun.id} style={MUN_CHIP}>
                            {mun.nom}
                            <button
                              style={{ background: "none", border: "none", cursor: "pointer", display: "flex", alignItems: "center", padding: 0, color: "#9AAABB" }}
                              onClick={() => handleDeleteMunicipi(mun.id)}
                              disabled={delMunId === mun.id}
                              title={`Eliminar ${mun.nom}`}
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
