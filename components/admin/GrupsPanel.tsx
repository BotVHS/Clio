"use client";

import { useState, useEffect } from "react";
import { useUsers } from "@/lib/hooks";
import { useToast } from "@/components/ui/Toast";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ROLS_GRUP, ROL_GRUP_LABELS } from "@/lib/grup-roles-core";
import { Trash2, Plus, ChevronDown, ChevronUp, Pencil, X, UsersRound, Loader2 } from "lucide-react";

// ─── Grups Panel ──────────────────────────────────────────────────────────────

const GROUP_COLORS = ["#6366f1","#0ea5e9","#10b981","#f59e0b","#ef4444","#ec4899","#8b5cf6","#14b8a6"];

interface GrupData {
  id: string;
  nom: string;
  descripcio: string | null;
  color: string | null;
  _count: { membres: number };
  membres: { id: string; userId: string; rol?: string; user: { id: string; name: string | null; email: string } }[];
}

interface UserOption { id: string; name: string | null; email: string }

export function GrupsPanel() {
  const { success: toastSuccess, error: toastError } = useToast();
  const [grups, setGrups] = useState<GrupData[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Create form
  const [showCreate, setShowCreate] = useState(false);
  const [createNom, setCreateNom] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createColor, setCreateColor] = useState(GROUP_COLORS[0]);
  const [creating, setCreating] = useState(false);

  // Member add
  const [memberSearch, setMemberSearch] = useState<Record<string, string>>({});
  const [memberResults, setMemberResults] = useState<Record<string, UserOption[]>>({});
  const [memberDebounce, setMemberDebounce] = useState<Record<string, ReturnType<typeof setTimeout>>>({});

  // Edit
  const [editId, setEditId] = useState<string | null>(null);
  const [editNom, setEditNom] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editColor, setEditColor] = useState("");

  const { data: allUsers } = useUsers();

  useEffect(() => {
    fetch("/api/admin/grups")
      .then((r) => r.json())
      .then(setGrups)
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  async function createGrup() {
    if (!createNom.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/admin/grups", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nom: createNom.trim(), descripcio: createDesc.trim() || null, color: createColor }),
      });
      if (!res.ok) { const d = await res.json(); toastError(d.error ?? "Error"); return; }
      const grup = await res.json();
      setGrups((prev) => [...prev, grup].sort((a, b) => a.nom.localeCompare(b.nom)));
      setCreateNom(""); setCreateDesc(""); setCreateColor(GROUP_COLORS[0]); setShowCreate(false);
      toastSuccess("Grup creat");
    } finally { setCreating(false); }
  }

  async function deleteGrup(id: string) {
    if (!confirm("Eliminar el grup? Les comparticions associades també s'eliminaran.")) return;
    await fetch(`/api/admin/grups/${id}`, { method: "DELETE" });
    setGrups((prev) => prev.filter((g) => g.id !== id));
    toastSuccess("Grup eliminat");
  }

  async function saveEdit(id: string) {
    const res = await fetch(`/api/admin/grups/${id}`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nom: editNom.trim(), descripcio: editDesc.trim() || null, color: editColor }),
    });
    if (!res.ok) { toastError("Error desant"); return; }
    const updated = await res.json();
    setGrups((prev) => prev.map((g) => g.id === id ? updated : g));
    setEditId(null);
    toastSuccess("Grup actualitzat");
  }

  async function addMembre(grupId: string, userId: string) {
    const res = await fetch(`/api/admin/grups/${grupId}/membres`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId }),
    });
    if (!res.ok) { toastError("Error afegint membre"); return; }
    const membre = await res.json();
    setGrups((prev) => prev.map((g) => g.id === grupId
      ? { ...g, membres: [...g.membres, membre], _count: { membres: g._count.membres + 1 } }
      : g
    ));
    setMemberSearch((s) => ({ ...s, [grupId]: "" }));
    setMemberResults((r) => ({ ...r, [grupId]: [] }));
  }

  async function removeMembre(grupId: string, userId: string) {
    await fetch(`/api/admin/grups/${grupId}/membres?userId=${userId}`, { method: "DELETE" });
    setGrups((prev) => prev.map((g) => g.id === grupId
      ? { ...g, membres: g.membres.filter((m) => m.userId !== userId), _count: { membres: g._count.membres - 1 } }
      : g
    ));
  }

  async function changeRol(grupId: string, userId: string, rol: string) {
    const res = await fetch(`/api/admin/grups/${grupId}/membres`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, rol }),
    });
    if (!res.ok) { const d = await res.json().catch(() => ({})); toastError(d.error ?? "Error canviant el rol"); return; }
    setGrups((prev) => prev.map((g) => g.id === grupId
      ? { ...g, membres: g.membres.map((m) => m.userId === userId ? { ...m, rol } : m) }
      : g
    ));
  }

  function handleMemberSearchChange(grupId: string, val: string) {
    setMemberSearch((s) => ({ ...s, [grupId]: val }));
    if (memberDebounce[grupId]) clearTimeout(memberDebounce[grupId]);
    const t = setTimeout(async () => {
      if (!val.trim()) { setMemberResults((r) => ({ ...r, [grupId]: [] })); return; }
      const res = await fetch(`/api/admin/grups`);
      // Search from allUsers (already loaded)
      const q = val.toLowerCase();
      const grup = grups.find((g) => g.id === grupId);
      const existingIds = new Set(grup?.membres.map((m) => m.userId) ?? []);
      const results = (allUsers ?? []).filter(
        (u: UserOption) => !existingIds.has(u.id) && (
          (u.name ?? "").toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
        )
      ).slice(0, 8);
      setMemberResults((r) => ({ ...r, [grupId]: results }));
    }, 250);
    setMemberDebounce((d) => ({ ...d, [grupId]: t }));
  }

  if (loading) return <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-text-tertiary" /></div>;

  return (
    <div className="space-y-16">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-section-label uppercase text-text-tertiary">GRUPS D&apos;USUARIS</p>
          <p className="text-[12px] text-text-tertiary mt-2">Agrupa usuaris per compartir fitxers amb tot el grup a la vegada.</p>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)} variant="dashed" className="flex items-center gap-6 text-[12px]">
          <Plus size={13} /> Nou grup
        </Button>
      </div>

      {/* Create form */}
      {showCreate && (
        <Card className="p-16 space-y-12">
          <p className="text-[13px] font-semibold text-text-primary">Nou grup</p>
          <div className="space-y-8">
            <input value={createNom} onChange={(e) => setCreateNom(e.target.value)}
              placeholder="Nom del grup *"
              className="w-full px-10 py-8 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand" />
            <input value={createDesc} onChange={(e) => setCreateDesc(e.target.value)}
              placeholder="Descripció (opcional)"
              className="w-full px-10 py-8 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand" />
            <div className="flex items-center gap-8">
              <span className="text-[11px] text-text-tertiary">Color:</span>
              <div className="flex gap-6">
                {GROUP_COLORS.map((c) => (
                  <button key={c} onClick={() => setCreateColor(c)}
                    className={`w-[20px] h-[20px] rounded-full transition-all ${createColor === c ? "ring-2 ring-offset-1 ring-gray-400 scale-110" : ""}`}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
          </div>
          <div className="flex gap-8">
            <button onClick={createGrup} disabled={!createNom.trim() || creating}
              className="flex items-center gap-6 px-14 py-8 bg-brand text-white text-[12px] font-medium rounded-small hover:bg-brand-hover disabled:opacity-50 transition-colors">
              {creating ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />} Crear
            </button>
            <button onClick={() => setShowCreate(false)}
              className="px-12 py-8 text-[12px] text-text-tertiary border border-border rounded-small hover:bg-background transition-colors">
              Cancel·lar
            </button>
          </div>
        </Card>
      )}

      {/* Groups list */}
      {grups.length === 0 ? (
        <p className="text-[13px] text-text-tertiary italic py-8">Encara no hi ha cap grup.</p>
      ) : (
        <div className="space-y-8">
          {grups.map((grup) => {
            const isExpanded = expandedId === grup.id;
            const isEditing = editId === grup.id;
            return (
              <Card key={grup.id} className="overflow-hidden">
                {/* Group header */}
                <div className="flex items-center gap-12 px-16 py-12">
                  <div className="w-[32px] h-[32px] rounded-full flex items-center justify-center text-white shrink-0"
                    style={{ background: grup.color ?? GROUP_COLORS[0] }}>
                    <UsersRound size={15} />
                  </div>
                  {isEditing ? (
                    <div className="flex-1 flex items-center gap-8 flex-wrap">
                      <input value={editNom} onChange={(e) => setEditNom(e.target.value)}
                        className="px-8 py-4 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand w-[160px]" />
                      <input value={editDesc} onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="Descripció"
                        className="px-8 py-4 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand flex-1 min-w-[120px]" />
                      <div className="flex gap-4">
                        {GROUP_COLORS.map((c) => (
                          <button key={c} onClick={() => setEditColor(c)}
                            className={`w-[18px] h-[18px] rounded-full transition-all ${editColor === c ? "ring-2 ring-offset-1 ring-gray-400 scale-110" : ""}`}
                            style={{ background: c }} />
                        ))}
                      </div>
                      <button onClick={() => saveEdit(grup.id)} className="px-10 py-4 bg-brand text-white text-[11px] rounded-small hover:bg-brand-hover">Desar</button>
                      <button onClick={() => setEditId(null)} className="px-10 py-4 border border-border text-[11px] rounded-small hover:bg-background">Cancel·lar</button>
                    </div>
                  ) : (
                    <div className="flex-1 min-w-0">
                      <p className="text-[13px] font-semibold text-text-primary">{grup.nom}</p>
                      {grup.descripcio && <p className="text-[11px] text-text-tertiary truncate">{grup.descripcio}</p>}
                      <p className="text-[11px] text-text-tertiary mt-1">{grup._count.membres} membre{grup._count.membres !== 1 ? "s" : ""}</p>
                    </div>
                  )}
                  {!isEditing && (
                    <div className="flex items-center gap-6 shrink-0">
                      <button onClick={() => { setEditId(grup.id); setEditNom(grup.nom); setEditDesc(grup.descripcio ?? ""); setEditColor(grup.color ?? GROUP_COLORS[0]); }}
                        className="p-6 text-text-tertiary hover:text-text-primary hover:bg-background rounded-small transition-colors" title="Editar">
                        <Pencil size={13} />
                      </button>
                      <button onClick={() => deleteGrup(grup.id)}
                        className="p-6 text-text-tertiary hover:text-red-500 hover:bg-background rounded-small transition-colors" title="Eliminar">
                        <Trash2 size={13} />
                      </button>
                      <button onClick={() => setExpandedId(isExpanded ? null : grup.id)}
                        className="p-6 text-text-tertiary hover:text-text-primary hover:bg-background rounded-small transition-colors">
                        {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>
                  )}
                </div>

                {/* Members section */}
                {isExpanded && !isEditing && (
                  <div className="border-t border-border px-16 py-12 space-y-10 bg-background/40">
                    {/* Add member search */}
                    <div className="relative">
                      <input
                        value={memberSearch[grup.id] ?? ""}
                        onChange={(e) => handleMemberSearchChange(grup.id, e.target.value)}
                        placeholder="Afegir membre per nom o email..."
                        className="w-full px-10 py-7 border border-border rounded-small text-[12px] bg-background outline-none focus:border-brand pr-28"
                      />
                      <Plus size={12} className="absolute right-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" />
                    </div>
                    {(memberResults[grup.id] ?? []).length > 0 && (
                      <div className="border border-border rounded-small overflow-hidden bg-surface shadow-card">
                        {(memberResults[grup.id] ?? []).map((u) => (
                          <button key={u.id} onClick={() => addMembre(grup.id, u.id)}
                            className="w-full flex items-center gap-10 px-12 py-8 hover:bg-background transition-colors text-left">
                            <div className="w-[26px] h-[26px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[10px] font-bold shrink-0">
                              {(u.name ?? u.email)[0].toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <p className="text-[12px] font-medium text-text-primary truncate">{u.name ?? "(sense nom)"}</p>
                              <p className="text-[11px] text-text-tertiary truncate">{u.email}</p>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Current members */}
                    {grup.membres.length === 0 ? (
                      <p className="text-[11px] text-text-tertiary italic">Sense membres. Afegeix-ne per sobre.</p>
                    ) : (
                      <div className="space-y-2">
                        {grup.membres.map((m) => (
                          <div key={m.id} className="flex items-center gap-10 py-4">
                            <div className="w-[26px] h-[26px] rounded-full bg-brand/10 text-brand flex items-center justify-center text-[10px] font-bold shrink-0">
                              {(m.user.name ?? m.user.email)[0].toUpperCase()}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[12px] font-medium text-text-primary truncate">{m.user.name ?? "(sense nom)"}</p>
                              <p className="text-[11px] text-text-tertiary truncate">{m.user.email}</p>
                            </div>
                            <select value={m.rol ?? "MEMBRE"} onChange={(e) => changeRol(grup.id, m.userId, e.target.value)}
                              aria-label="Rol al grup"
                              className="px-6 py-2 border border-border rounded-small text-[11px] bg-background outline-none focus:border-brand shrink-0">
                              {ROLS_GRUP.map((r) => <option key={r} value={r}>{ROL_GRUP_LABELS[r]}</option>)}
                            </select>
                            <button onClick={() => removeMembre(grup.id, m.userId)}
                              className="text-text-tertiary hover:text-red-500 transition-colors shrink-0" title="Eliminar del grup">
                              <X size={13} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
