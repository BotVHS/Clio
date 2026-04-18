"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Users, Map, Mail, AlertCircle, Edit2, Trash2, UserPlus, Check, X, Globe,
  ChevronDown, Loader2,
} from "lucide-react";
import { TERRITORIS } from "@/lib/jovent-data";

interface Responsable {
  id: string;
  userId: string;
  rol: string;
  territori: string | null;
  actiu: boolean;
  user: { name: string; email: string };
}

interface AvailableUser {
  id: string;
  name: string;
  email: string;
  role: string;
  joventResponsable: { id: string; rol: string; territori: string | null } | null;
}

interface Props {
  responsables: Responsable[];
  isAdmin: boolean;
}

const PERMISSIONS = [
  ["Veure dades del seu territori",    true,  true ],
  ["Veure dades d'altres territoris",  true,  false],
  ["Editar fitxes i notes",            true,  true ],
  ["Marcar com a baixa",               true,  true ],
  ["Importar Excel",                   true,  false],
  ["Generar informes globals",         true,  false],
  ["Gestionar permisos",               true,  false],
  ["Accedir a auditoria",              true,  false],
] as const;

type ModalMode = "assign" | "edit";

interface ModalState {
  open: boolean;
  mode: ModalMode;
  preTerritori?: string;
  editingUserId?: string;
  editingId?: string;
}

export function Permisos({ responsables: initialResponsables, isAdmin }: Props) {
  const router = useRouter();
  const [responsables, setResponsables] = useState<Responsable[]>(initialResponsables);
  const [modal, setModal] = useState<ModalState>({ open: false, mode: "assign" });
  const [users, setUsers] = useState<AvailableUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [form, setForm] = useState({ userId: "", rol: "CAP_TERRITORIAL", territori: "" });
  const [saving, setSaving] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null); // userId
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const actius   = responsables.filter((r) => r.actiu).length;
  const cobertos = new Set(responsables.filter((r) => r.territori).map((r) => r.territori)).size;
  const totalT   = TERRITORIS.length;
  const vacants  = totalT - cobertos;

  const getTerritoriFull = (id: string | null) =>
    id ? (TERRITORIS.find((t) => t.id === id)?.nom ?? id) : null;

  const fetchUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch("/api/jovent/permisos/users");
      if (res.ok) setUsers(await res.json());
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  const openAssign = (preTerritori?: string) => {
    setForm({ userId: "", rol: "CAP_TERRITORIAL", territori: preTerritori ?? "" });
    setError(null);
    setModal({ open: true, mode: "assign", preTerritori });
    fetchUsers();
  };

  const openEdit = (r: Responsable) => {
    setForm({ userId: r.userId, rol: r.rol, territori: r.territori ?? "" });
    setError(null);
    setModal({ open: true, mode: "edit", editingUserId: r.userId, editingId: r.id });
    fetchUsers();
  };

  const closeModal = () => setModal({ open: false, mode: "assign" });

  const handleSave = async () => {
    setError(null);
    if (!form.userId) { setError("Selecciona un usuari"); return; }
    if (form.rol === "CAP_TERRITORIAL" && !form.territori) { setError("Selecciona el territori"); return; }
    setSaving(true);
    try {
      if (modal.mode === "edit" && modal.editingUserId) {
        // Revoke first, then reassign
        await fetch(`/api/jovent/permisos?userId=${modal.editingUserId}`, { method: "DELETE" });
      }
      const res = await fetch("/api/jovent/permisos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: form.userId,
          rol: form.rol,
          territori: form.rol === "CAP_TERRITORIAL" ? form.territori : null,
        }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error ?? "Error desant els permisos");
      }
      closeModal();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error inesperat");
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (userId: string) => {
    setRevoking(true);
    try {
      await fetch(`/api/jovent/permisos?userId=${userId}`, { method: "DELETE" });
      setResponsables((prev) => prev.filter((r) => r.userId !== userId));
      setConfirmRevoke(null);
      router.refresh();
    } finally {
      setRevoking(false);
    }
  };

  // Filtered users: exclude already-assigned unless editing that same user
  const availableUsers = users.filter((u) => {
    if (modal.mode === "edit" && u.id === modal.editingUserId) return true;
    return !u.joventResponsable;
  });

  const sorted = [...responsables]
    .sort((a, b) => (a.rol === "ASSESSOR_GENERAL" ? -1 : b.rol === "ASSESSOR_GENERAL" ? 1 : 0));

  const vacantTerr = TERRITORIS.filter((t) => !responsables.some((r) => r.territori === t.id));

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", flexDirection: "column", gap: 14 }}>

      {/* Modal */}
      {modal.open && (
        <div className="jv-modal-overlay" onClick={closeModal}>
          <div className="jv-modal" onClick={(e) => e.stopPropagation()}>
            <div>
              <p className="jv-modal-title">
                {modal.mode === "edit" ? "Editar rol Jovent" : "Assignar rol Jovent"}
              </p>
              <p style={{ fontSize: 12, color: "#9AAABB", margin: "4px 0 0" }}>
                {modal.mode === "assign"
                  ? "Afegeix un usuari al sistema de gestió del jovent."
                  : "Modifica el rol o àmbit territorial d'aquest responsable."}
              </p>
            </div>

            <div className="jv-modal-field">
              <label className="jv-modal-label">Usuari</label>
              {loadingUsers ? (
                <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", border: "1px solid #E8EDF3", borderRadius: 8, background: "#F5F7FA", fontSize: 13, color: "#9AAABB" }}>
                  <Loader2 size={13} className="animate-spin" /> Carregant usuaris…
                </div>
              ) : (
                <select className="jv-modal-select" value={form.userId}
                  onChange={(e) => setForm({ ...form, userId: e.target.value })}
                  disabled={modal.mode === "edit"}>
                  <option value="">— Selecciona un usuari —</option>
                  {availableUsers.map((u) => (
                    <option key={u.id} value={u.id}>{u.name} · {u.email}</option>
                  ))}
                </select>
              )}
            </div>

            <div className="jv-modal-field">
              <label className="jv-modal-label">Rol</label>
              <select className="jv-modal-select" value={form.rol}
                onChange={(e) => setForm({ ...form, rol: e.target.value, territori: "" })}>
                {isAdmin && <option value="ASSESSOR_GENERAL">Assessor general</option>}
                <option value="CAP_TERRITORIAL">Cap territorial</option>
              </select>
            </div>

            {form.rol === "CAP_TERRITORIAL" && (
              <div className="jv-modal-field">
                <label className="jv-modal-label">Territori</label>
                <select className="jv-modal-select" value={form.territori}
                  onChange={(e) => setForm({ ...form, territori: e.target.value })}>
                  <option value="">— Selecciona un territori —</option>
                  {TERRITORIS.map((t) => (
                    <option key={t.id} value={t.id}>{t.nom}</option>
                  ))}
                </select>
              </div>
            )}

            {error && (
              <p style={{ fontSize: 12, color: "#EF4444", margin: 0 }}>{error}</p>
            )}

            <div className="jv-modal-actions">
              <button className="jv-btn-ghost" onClick={closeModal}>Cancel·lar</button>
              <button className="jv-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 size={13} /> : <Check size={13} />}
                {saving ? "Desant…" : modal.mode === "edit" ? "Guardar canvis" : "Assignar rol"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="jv-page-header">
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, margin: 0, letterSpacing: "-0.3px" }}>Permisos territorials</h1>
          <p style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)", margin: "3px 0 0" }}>
            Cada cap territorial només pot veure els militants del seu territori. L&apos;assessor general té accés global.
          </p>
        </div>
        <button onClick={() => openAssign()}
          style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "var(--brand,#0F4C81)", color: "#fff", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer", whiteSpace: "nowrap" }}>
          <UserPlus size={14} /> Assignar rol
        </button>
      </div>

      {/* Stats */}
      <div className="jv-kpi-grid">
        {[
          { label: "Usuaris actius",       value: actius,              color: "#16A34A",             icon: Users },
          { label: "Territoris amb cap",   value: `${cobertos} / ${totalT}`, color: "var(--brand,#0F4C81)", icon: Map },
          { label: "Pendents d'assignar",  value: vacants,             color: "#EAB308",             icon: Mail },
          { label: "Territoris vacants",   value: vacants,             color: "var(--brand,#0F4C81)", icon: AlertCircle },
        ].map(({ label, value, color, icon: Icon }) => (
          <div key={label} style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 32, height: 32, borderRadius: 8, background: `${color}20`, color, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <Icon size={14} />
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: "1.2px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>{label}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color, letterSpacing: "-0.3px", lineHeight: 1, marginTop: 3 }}>{value}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Users table */}
      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, overflow: "hidden" }}>
        <div className="jv-table-scroll">
          {/* Header */}
          <div className="jv-permisos-row" style={{
            padding: "12px 16px", fontSize: 10, fontWeight: 700, letterSpacing: "1.2px",
            textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)",
            borderBottom: "1px solid var(--border,#E8EDF3)", background: "var(--background,#F5F7FA)",
            minWidth: 560,
          }}>
            <div>Usuari</div>
            <div className="jv-permisos-hide">Rol</div>
            <div className="jv-permisos-hide">Àmbit territorial</div>
            <div>Estat</div>
            <div style={{ textAlign: "right" }}>Accions</div>
          </div>

          {/* Responsables */}
          {sorted.map((r, i) => {
            const teritoriNom = r.rol === "ASSESSOR_GENERAL" ? null : getTerritoriFull(r.territori);
            const isRevokePending = confirmRevoke === r.userId;
            return (
              <div key={r.id} className="jv-permisos-row" style={{
                padding: "14px 16px",
                borderBottom: "1px solid var(--border,#E8EDF3)",
                minWidth: 560,
              }}>
                {/* Usuari */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <div style={{ width: 30, height: 30, borderRadius: "50%", background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {r.user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary,#0D1B2A)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.user.name}</div>
                    <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{r.user.email}</div>
                  </div>
                </div>

                {/* Rol */}
                <div className="jv-permisos-hide" style={{ fontSize: 12, color: "var(--text-secondary,#6B7A8D)" }}>
                  {r.rol === "ASSESSOR_GENERAL" ? "Assessor general" : "Cap territorial"}
                </div>

                {/* Àmbit */}
                <div className="jv-permisos-hide" style={{ fontSize: 12, color: "var(--text-primary,#0D1B2A)", fontWeight: 500 }}>
                  {r.rol === "ASSESSOR_GENERAL"
                    ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4, borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: "var(--brand-light,#E6EFF7)", color: "var(--brand,#0F4C81)" }}>
                        <Globe size={10} /> Tota Catalunya
                      </span>
                    : teritoriNom ?? "—"}
                </div>

                {/* Estat */}
                <div>
                  <span style={{ display: "inline-flex", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: "#16A34A15", color: "#16A34A" }}>Actiu</span>
                </div>

                {/* Accions */}
                <div style={{ display: "flex", gap: 4, justifyContent: "flex-end", flexWrap: "wrap" }}>
                  {(!isAdmin && r.rol === "ASSESSOR_GENERAL") ? (
                    <span style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>—</span>
                  ) : isRevokePending ? (
                    <>
                      <button onClick={() => handleRevoke(r.userId)} disabled={revoking}
                        style={{ fontSize: 11, fontWeight: 600, padding: "4px 10px", borderRadius: 6, border: "1px solid #FECACA", color: "#EF4444", background: "none", cursor: "pointer", fontFamily: "inherit" }}>
                        {revoking ? "…" : "Confirmar"}
                      </button>
                      <button onClick={() => setConfirmRevoke(null)}
                        style={{ fontSize: 11, padding: "4px 8px", borderRadius: 6, border: "1px solid var(--border,#E8EDF3)", color: "var(--text-tertiary,#9AAABB)", background: "none", cursor: "pointer" }}>
                        Cancel·lar
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => openEdit(r)} title="Editar rol"
                        style={{ padding: "4px 8px", borderRadius: 6, background: "none", border: "1px solid var(--border,#E8EDF3)", cursor: "pointer", color: "var(--text-secondary,#6B7A8D)" }}>
                        <Edit2 size={12} />
                      </button>
                      <button onClick={() => setConfirmRevoke(r.userId)} title="Revocar accés"
                        style={{ padding: "4px 8px", borderRadius: 6, background: "none", border: "1px solid var(--border,#E8EDF3)", cursor: "pointer", color: "var(--text-secondary,#6B7A8D)" }}>
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {/* Vacants */}
          {vacantTerr.map((t) => (
            <div key={t.id} className="jv-permisos-row" style={{
              padding: "14px 16px",
              borderBottom: "1px solid var(--border,#E8EDF3)",
              opacity: 0.65,
              minWidth: 560,
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 30, height: 30, borderRadius: "50%", background: "var(--background,#F5F7FA)", border: "1px dashed var(--border,#E8EDF3)", color: "var(--text-tertiary,#9AAABB)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Users size={14} />
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-tertiary,#9AAABB)" }}>(Vacant)</div>
                  <div style={{ fontSize: 11, color: "var(--text-tertiary,#9AAABB)" }}>{t.nom}</div>
                </div>
              </div>
              <div className="jv-permisos-hide" style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>Cap territorial</div>
              <div className="jv-permisos-hide" style={{ fontSize: 12, color: "var(--text-tertiary,#9AAABB)" }}>{t.nom}</div>
              <div><span style={{ display: "inline-flex", borderRadius: 20, padding: "2px 8px", fontSize: 10, fontWeight: 600, background: "#9AAABB15", color: "#9AAABB" }}>Vacant</span></div>
              <div style={{ textAlign: "right" }}>
                <button onClick={() => openAssign(t.id)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "5px 10px", borderRadius: 6, background: "var(--brand-light,#E6EFF7)", border: "none", cursor: "pointer", color: "var(--brand,#0F4C81)", fontSize: 11, fontWeight: 600, fontFamily: "inherit" }}>
                  <UserPlus size={11} /> Assignar
                </button>
              </div>
            </div>
          ))}

          {sorted.length === 0 && vacantTerr.length === 0 && (
            <div style={{ padding: 32, textAlign: "center", color: "var(--text-tertiary,#9AAABB)", fontSize: 13 }}>
              Cap responsable configurat encara.
            </div>
          )}
        </div>
      </div>

      {/* Permissions matrix */}
      <div style={{ background: "var(--surface,#fff)", border: "1px solid var(--border,#E8EDF3)", borderRadius: 12, padding: 16 }}>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)", marginBottom: 14 }}>Matriu de permisos</div>
        <div className="jv-table-scroll">
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, minWidth: 360 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid var(--border,#E8EDF3)" }}>
                <th style={{ textAlign: "left", padding: "8px 10px", fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>Capacitat</th>
                <th style={{ padding: "8px 10px", fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>Assessor general</th>
                <th style={{ padding: "8px 10px", fontSize: 10, fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase", color: "var(--text-tertiary,#9AAABB)" }}>Cap territorial</th>
              </tr>
            </thead>
            <tbody>
              {PERMISSIONS.map(([label, assessor, cap], i) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--border,#E8EDF3)" }}>
                  <td style={{ padding: "10px", color: "var(--text-primary,#0D1B2A)" }}>{label}</td>
                  <td style={{ padding: "10px", textAlign: "center" }}>
                    {assessor ? <Check size={14} color="#16A34A" /> : <X size={14} color="#EF4444" />}
                  </td>
                  <td style={{ padding: "10px", textAlign: "center" }}>
                    {cap ? <Check size={14} color="#16A34A" /> : <X size={14} color="#EF4444" />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
