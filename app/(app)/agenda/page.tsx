"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import { useSessions, useNextSession, useCreateSessio, useComissions, useSessio, useUpdateSessio } from "@/lib/hooks";
import { useQueryClient } from "@tanstack/react-query";
import type { SessioWithRelations } from "@/lib/types";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { ChevronLeft, ChevronRight, Plus, X, ArrowLeft, Edit, Check, FileText, Upload, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

const DAYS_CA = ["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"];
const MONTHS_CA = [
  "Gener", "Febrer", "Març", "Abril", "Maig", "Juny",
  "Juliol", "Agost", "Setembre", "Octubre", "Novembre", "Desembre",
];

const tipusPuntLabels: Record<string, string> = {
  PREGUNTES_PRESIDENT: "Preguntes al President",
  PREGUNTES_GOVERN: "Preguntes al Govern",
  DEBAT_PROPOSICIO_LLEI: "Debat proposició de llei",
  COMPAREIXENCA: "Compareixença",
  PREGUNTES_DIPUTATS: "Preguntes de diputats",
  MOCIÓ: "Moció",
  PUNT_INFORMATIU: "Punt informatiu",
  ALTRE: "Altre",
};

const tipusLabels: Record<string, string> = {
  PREGUNTA_PRESIDENT: "Pregunta al President",
  RESPOSTA_PRESIDENT: "Resposta del President",
  PREGUNTA_GOVERN: "Pregunta al Govern",
  RESPOSTA_GOVERN: "Resposta del Govern",
  DEFENSA_PROPOSICIO: "Defensa de proposició",
  DEFENSA_CRITICA: "Defensa crítica",
  POSICIONAMENT: "Posicionament",
  COMPAREIXENCA_EXPOSICIO: "Compareixença",
  DIPUTAT_PREGUNTA: "Diputat/da pregunta",
  COMPAREIXENT_RESPOSTA: "Compareixent respon",
  SESSIO_INFORMATIVA: "Sessió informativa",
  PROPOSTA_RESOLUCIO: "Proposta de resolució",
  SOL_LICITUD: "Sol·licitud",
  DEBAT_GENERAL: "Debat general",
};

const tipusPleLabels: Record<string, string> = {
  ORDINARI: "Ple Ordinari",
  EXTRAORDINARI: "Ple Extraordinari",
  CONTROL: "Ple de Control",
  PRESSUPOSTOS: "Ple de Pressupostos",
  MONOGRAFIC: "Ple Monogràfic",
  INVESTIDURA: "Ple d'Investidura",
};
const PLE_COLOR = "#374151";

function sessioLabel(s: { comissio: { nom: string } | null; tipusPle: string | null; tipusSessio: string }) {
  if (s.comissio) return s.comissio.nom;
  if (s.tipusPle && tipusPleLabels[s.tipusPle]) return tipusPleLabels[s.tipusPle];
  return s.tipusSessio === "PLE" ? "Ple" : "Sessió";
}
function sessioColor(s: { comissio: { color: string } | null }) {
  return s.comissio?.color ?? PLE_COLOR;
}

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

function getFirstDayOfWeek(year: number, month: number) {
  const day = new Date(year, month - 1, 1).getDay();
  return day === 0 ? 6 : day - 1;
}

function DocumentsSection({ sessioId, documents }: { sessioId: string; documents: string[] }) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [deletingUrl, setDeletingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/sessions/${sessioId}/documents`, { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Error pujant el fitxer");
      queryClient.invalidateQueries({ queryKey: ["sessio", sessioId] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error pujant el fitxer");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleDelete(url: string) {
    setError(null);
    setDeletingUrl(url);
    try {
      const res = await fetch(`/api/sessions/${sessioId}/documents`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error); }
      queryClient.invalidateQueries({ queryKey: ["sessio", sessioId] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error eliminant el document");
    } finally {
      setDeletingUrl(null);
    }
  }

  function fileName(url: string) {
    const parts = url.split("/");
    const raw = parts[parts.length - 1] || url;
    // Remove timestamp prefix (e.g. "1234567890_nom.pdf" → "nom.pdf")
    return raw.replace(/^\d+_/, "");
  }

  return (
    <section>
      <p className="text-section-label uppercase text-text-tertiary mb-12">DOCUMENTS</p>
      {error && <p className="text-[12px] text-red-500 mb-8">{error}</p>}
      <div className="space-y-6 mb-12">
        {documents.length === 0 && (
          <p className="text-[13px] text-text-tertiary">Cap document adjunt</p>
        )}
        {documents.map((url) => (
          <div key={url} className="flex items-center gap-8 p-10 bg-surface border border-border rounded-small">
            <FileText size={16} className="text-red-500 shrink-0" />
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[13px] text-text-primary hover:underline truncate flex-1"
            >
              {fileName(url)}
            </a>
            <button
              onClick={() => handleDelete(url)}
              disabled={deletingUrl === url}
              className="p-4 text-text-tertiary hover:text-red-500 transition-colors shrink-0"
              title="Eliminar"
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf"
        className="hidden"
        onChange={handleUpload}
      />
      <button
        onClick={() => fileRef.current?.click()}
        disabled={uploading}
        className="flex items-center gap-6 text-[13px] text-text-secondary hover:text-text-primary transition-colors"
      >
        <Upload size={14} />
        {uploading ? "Pujant..." : "Afegir PDF"}
      </button>
    </section>
  );
}

function SessioDetail({ sessioId }: { sessioId: string }) {
  const router = useRouter();
  const { data: sessio, isLoading } = useSessio(sessioId);
  const updateSessio = useUpdateSessio();
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({ hora: "", descripcio: "", numero: "", tipusPle: "" });

  function startEdit() {
    if (!sessio) return;
    setEditForm({
      hora: sessio.hora || "",
      descripcio: sessio.descripcio || "",
      numero: sessio.numero != null ? String(sessio.numero) : "",
      tipusPle: sessio.tipusPle || "",
    });
    setEditing(true);
  }

  async function saveEdit() {
    if (!sessio) return;
    await updateSessio.mutateAsync({
      id: sessio.id,
      data: {
        hora: editForm.hora || null,
        descripcio: editForm.descripcio || null,
        numero: editForm.numero || null,
        tipusPle: editForm.tipusPle || null,
      },
    });
    setEditing(false);
  }

  if (isLoading) return <div className="space-y-16"><CardSkeleton /><CardSkeleton /></div>;
  if (!sessio) return <p className="text-text-secondary text-[14px]">Sessió no trobada</p>;

  return (
    <div className="space-y-24">
      <button
        onClick={() => router.push("/agenda")}
        className="flex items-center gap-4 text-text-secondary text-[14px] hover:text-text-primary transition-colors"
      >
        <ArrowLeft size={16} /> Tornar
      </button>

      {/* Capçalera */}
      <div>
        <div className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-8 flex-wrap">
            <Badge label={sessioLabel(sessio)} color={sessioColor(sessio)} />
            {sessio.tipusSessio && (
              <Badge label={sessio.tipusSessio === "PLE" ? "Ple" : "Comissió"} />
            )}
            {sessio.numero && (
              <span className="text-[13px] text-text-tertiary">Núm. {sessio.numero}</span>
            )}
          </div>
          <button
            onClick={editing ? saveEdit : startEdit}
            className="flex items-center gap-4 text-[13px] text-text-secondary hover:text-text-primary transition-colors"
          >
            {editing ? <><Check size={14} /> Desar</> : <><Edit size={14} /> Editar</>}
          </button>
        </div>

        {editing ? (
          <div className="space-y-12 p-16 bg-surface border border-border rounded-card">
            {sessio.tipusSessio === "PLE" && (
              <div>
                <label className="text-section-label uppercase text-text-tertiary block mb-4">Tipus de ple</label>
                <select
                  value={editForm.tipusPle}
                  onChange={(e) => setEditForm({ ...editForm, tipusPle: e.target.value })}
                  className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                >
                  <option value="">Sense especificar</option>
                  {Object.entries(tipusPleLabels).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </div>
            )}
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Número</label>
              <input
                type="number"
                value={editForm.numero}
                onChange={(e) => setEditForm({ ...editForm, numero: e.target.value })}
                className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                placeholder="Número de sessió"
              />
            </div>
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Hora</label>
              <input
                type="time"
                value={editForm.hora}
                onChange={(e) => setEditForm({ ...editForm, hora: e.target.value })}
                className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
              />
            </div>
            <div>
              <label className="text-section-label uppercase text-text-tertiary block mb-4">Descripció</label>
              <input
                type="text"
                value={editForm.descripcio}
                onChange={(e) => setEditForm({ ...editForm, descripcio: e.target.value })}
                className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                placeholder="Opcional"
              />
            </div>
            <div className="flex gap-8">
              <Button size="sm" onClick={saveEdit} loading={updateSessio.isPending}>Desar</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel·lar</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-[14px] text-text-secondary">
              {new Date(sessio.data).toLocaleDateString("ca-ES", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              {sessio.hora && <span className="ml-8">{sessio.hora}</span>}
            </p>
            {sessio.descripcio && (
              <p className="text-[13px] text-text-tertiary">{sessio.descripcio}</p>
            )}
          </div>
        )}
      </div>

      {/* Documents */}
      <DocumentsSection sessioId={sessio.id} documents={(sessio as { documents?: string[] }).documents ?? []} />

      {/* Punts d'ordre */}
      {sessio.puntsOrdre && sessio.puntsOrdre.length > 0 && (
        <div className="space-y-20">
          {sessio.puntsOrdre.map((punt) => (
            <section key={punt.id}>
              <p className="text-section-label uppercase text-text-tertiary mb-12">
                {tipusPuntLabels[punt.tipusPunt] || punt.tipusPunt}
                {punt.tema && <span className="ml-8 normal-case font-normal">— {punt.tema}</span>}
              </p>
              <div className="space-y-8">
                {punt.intervencions?.map((interv) => (
                  <Link key={interv.id} href={`/intervencio/${interv.id}`}>
                    <Card hover className="mb-8">
                      <div className="flex items-center gap-8 mb-4">
                        <span className="text-[11px] text-text-tertiary uppercase tracking-wide">
                          {tipusLabels[interv.tipusIntervencio] || interv.tipusIntervencio}
                        </span>
                      </div>
                      <p className="text-[14px] font-medium">{interv.politic}</p>
                      {interv.grup && <p className="text-[12px] text-text-tertiary mt-1">{interv.grup}</p>}
                      {interv.resum && (
                        <p className="text-[13px] text-text-secondary mt-4 line-clamp-2">{interv.resum}</p>
                      )}
                    </Card>
                  </Link>
                ))}
                {(!punt.intervencions || punt.intervencions.length === 0) && (
                  <p className="text-[13px] text-text-tertiary">Cap intervenció</p>
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Intervencions sense punt d'ordre */}
      {sessio.intervencions && sessio.intervencions.length > 0 && (
        <section>
          <p className="text-section-label uppercase text-text-tertiary mb-12">Intervencions</p>
          <div className="space-y-8">
            {sessio.intervencions.map((interv) => (
              <Link key={interv.id} href={`/intervencio/${interv.id}`}>
                <Card hover className="mb-8">
                  <div className="flex items-center gap-8 mb-4">
                    {interv.comissio && <Badge label={interv.comissio.nom} color={interv.comissio.color} size="sm" />}
                    <span className="text-[11px] text-text-tertiary">
                      {tipusLabels[interv.tipusIntervencio] || interv.tipusIntervencio}
                    </span>
                  </div>
                  <p className="text-[14px] font-medium">{interv.politic}</p>
                  {interv.grup && <p className="text-[12px] text-text-tertiary mt-1">{interv.grup}</p>}
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      {(!sessio.puntsOrdre || sessio.puntsOrdre.length === 0) &&
        (!sessio.intervencions || sessio.intervencions.length === 0) && (
          <Link href="/nova">
            <Button variant="dashed" className="w-full">
              <Plus size={16} /> Afegir intervenció
            </Button>
          </Link>
        )}
    </div>
  );
}

export default function AgendaPage() {
  const now = new Date();
  const searchParams = useSearchParams();
  const sessioId = searchParams.get("sessio");

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [autoNavigated, setAutoNavigated] = useState(false);

  const { data: nextSession } = useNextSession();

  // Auto-navigate to the month of the next upcoming session
  useEffect(() => {
    if (autoNavigated || !nextSession) return;
    const d = new Date(nextSession.data);
    const ny = d.getFullYear();
    const nm = d.getMonth() + 1;
    if (ny !== year || nm !== month) {
      setYear(ny);
      setMonth(nm);
    }
    setAutoNavigated(true);
  }, [nextSession, autoNavigated, year, month]);
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showNewSession, setShowNewSession] = useState(false);
  const [newSession, setNewSession] = useState({
    comissioId: "",
    tipusSessio: "PLE" as "PLE" | "COMISSIO",
    tipusPle: "ORDINARI",
    hora: "10:00",
    descripcio: "",
  });

  const { data: sessions, isLoading } = useSessions(year, month);
  const { data: comissions } = useComissions();
  const createSessio = useCreateSessio();

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(year - 1); }
    else { setMonth(month - 1); }
    setSelectedDay(null);
  };

  const nextMonth = () => {
    if (month === 12) { setMonth(1); setYear(year + 1); }
    else { setMonth(month + 1); }
    setSelectedDay(null);
  };

  const sessionsByDay = useMemo(() => {
    const map = new Map<number, SessioWithRelations[]>();
    sessions?.forEach((s) => {
      const d = new Date(s.data).getDate();
      const existing = map.get(d) || [];
      existing.push(s);
      map.set(d, existing);
    });
    return map;
  }, [sessions]);

  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfWeek(year, month);
  const isToday = (day: number) =>
    day === now.getDate() && month === now.getMonth() + 1 && year === now.getFullYear();

  const selectedSessions = selectedDay ? sessionsByDay.get(selectedDay) || [] : [];

  async function handleCreateSession(e: React.FormEvent) {
    e.preventDefault();
    if (newSession.tipusSessio === "COMISSIO" && !newSession.comissioId) return;
    if (!selectedDay) return;

    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`;
    await createSessio.mutateAsync({
      comissioId: newSession.tipusSessio === "COMISSIO" ? newSession.comissioId : null,
      tipusSessio: newSession.tipusSessio,
      tipusPle: newSession.tipusSessio === "PLE" ? newSession.tipusPle : null,
      data: dateStr,
      hora: newSession.hora,
      descripcio: newSession.descripcio || null,
    });

    setShowNewSession(false);
    setNewSession({ comissioId: "", tipusSessio: "PLE", tipusPle: "ORDINARI", hora: "10:00", descripcio: "" });
  }

  // If a session ID is in the URL, show session detail
  if (sessioId) {
    return (
      <div className="space-y-24">
        <h1 className="text-page-title">Agenda</h1>
        <SessioDetail sessioId={sessioId} />
      </div>
    );
  }

  return (
    <div className="space-y-24">
      <h1 className="text-page-title">Agenda</h1>

      {/* Month navigation */}
      <div className="flex items-center justify-between">
        <button onClick={prevMonth} className="p-8 text-text-secondary hover:text-text-primary">
          <ChevronLeft size={20} />
        </button>
        <h2 className="text-[16px] font-semibold">
          {MONTHS_CA[month - 1]} {year}
        </h2>
        <button onClick={nextMonth} className="p-8 text-text-secondary hover:text-text-primary">
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Calendar grid */}
      <div className="bg-surface border border-border rounded-card p-12">
        <div className="grid grid-cols-7 mb-8">
          {DAYS_CA.map((d) => (
            <div key={d} className="text-center text-[11px] font-semibold text-text-tertiary tracking-wide">
              {d}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-4">
          {Array.from({ length: firstDay }).map((_, i) => (
            <div key={`empty-${i}`} />
          ))}

          {Array.from({ length: daysInMonth }).map((_, i) => {
            const day = i + 1;
            const daySessions = sessionsByDay.get(day) || [];
            const selected = selectedDay === day;

            return (
              <button
                key={day}
                onClick={() => setSelectedDay(selected ? null : day)}
                className={`relative flex flex-col items-center py-4 rounded-small transition-colors ${
                  selected
                    ? "bg-text-primary text-white"
                    : isToday(day)
                    ? "bg-background font-semibold"
                    : "hover:bg-background"
                }`}
              >
                <span className="text-[13px]">{day}</span>
                {daySessions.length > 0 && (
                  <div className="flex gap-[2px] mt-[2px]">
                    {daySessions.slice(0, 3).map((s) => (
                      <div
                        key={s.id}
                        className="w-[5px] h-[5px] rounded-full"
                        style={{ backgroundColor: selected ? "white" : sessioColor(s) }}
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected day details */}
      {selectedDay !== null && (
        <div className="space-y-12">
          <div className="flex items-center justify-between">
            <p className="text-section-label uppercase text-text-tertiary">
              {selectedDay} {MONTHS_CA[month - 1]}
            </p>
            <button
              onClick={() => setShowNewSession(!showNewSession)}
              className="flex items-center gap-4 text-[13px] text-text-secondary hover:text-text-primary"
            >
              {showNewSession ? <X size={14} /> : <Plus size={14} />}
              {showNewSession ? "Cancel·lar" : "Nova sessió"}
            </button>
          </div>

          {showNewSession && (
            <Card>
              <form onSubmit={handleCreateSession} className="space-y-12">
                <div>
                  <label className="text-section-label uppercase text-text-tertiary block mb-4">Tipus</label>
                  <div className="flex gap-8">
                    {(["PLE", "COMISSIO"] as const).map((t) => (
                      <button key={t} type="button"
                        onClick={() => setNewSession({ ...newSession, tipusSessio: t })}
                        className={`px-12 py-4 rounded-pill text-[13px] border transition-colors ${newSession.tipusSessio === t ? "bg-text-primary text-white border-text-primary" : "border-border text-text-secondary"}`}>
                        {t === "PLE" ? "Ple" : "Comissió"}
                      </button>
                    ))}
                  </div>
                </div>
                {newSession.tipusSessio === "PLE" ? (
                  <div>
                    <label className="text-section-label uppercase text-text-tertiary block mb-4">Tipus de ple</label>
                    <select
                      value={newSession.tipusPle}
                      onChange={(e) => setNewSession({ ...newSession, tipusPle: e.target.value })}
                      className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                    >
                      <option value="ORDINARI">Ordinari</option>
                      <option value="EXTRAORDINARI">Extraordinari</option>
                      <option value="CONTROL">De control</option>
                      <option value="PRESSUPOSTOS">De pressupostos</option>
                      <option value="MONOGRAFIC">Monogràfic</option>
                      <option value="INVESTIDURA">D&apos;investidura</option>
                    </select>
                  </div>
                ) : (
                  <div>
                    <label className="text-section-label uppercase text-text-tertiary block mb-4">Comissió</label>
                    <select
                      value={newSession.comissioId}
                      onChange={(e) => setNewSession({ ...newSession, comissioId: e.target.value })}
                      className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                      required
                    >
                      <option value="">Selecciona...</option>
                      {comissions?.map((c) => (
                        <option key={c.id} value={c.id}>{c.nom}</option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="text-section-label uppercase text-text-tertiary block mb-4">Hora</label>
                  <input
                    type="time"
                    value={newSession.hora}
                    onChange={(e) => setNewSession({ ...newSession, hora: e.target.value })}
                    className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                  />
                </div>
                <div>
                  <label className="text-section-label uppercase text-text-tertiary block mb-4">Descripció</label>
                  <input
                    type="text"
                    value={newSession.descripcio}
                    onChange={(e) => setNewSession({ ...newSession, descripcio: e.target.value })}
                    className="w-full px-8 py-4 bg-background border border-border rounded-small text-[13px] outline-none"
                    placeholder="Opcional"
                  />
                </div>
                <Button type="submit" size="sm" loading={createSessio.isPending}>
                  Crear sessió
                </Button>
              </form>
            </Card>
          )}

          {isLoading ? (
            <CardSkeleton />
          ) : selectedSessions.length > 0 ? (
            selectedSessions.map((s) => (
              <Link key={s.id} href={`/agenda?sessio=${s.id}`}>
                <Card hover className="mb-8">
                  <div className="flex items-center gap-8 mb-4">
                    <Badge label={sessioLabel(s)} color={sessioColor(s)} size="sm" />
                    {s.hora && <span className="text-[12px] text-text-tertiary">{s.hora}</span>}
                  </div>
                  {s.descripcio && (
                    <p className="text-[13px] text-text-secondary">{s.descripcio}</p>
                  )}
                  <p className="text-[11px] text-text-tertiary mt-4">
                    {s._count?.intervencions || 0} intervencions
                  </p>
                </Card>
              </Link>
            ))
          ) : (
            <p className="text-[13px] text-text-tertiary">Cap sessió aquest dia</p>
          )}
        </div>
      )}
    </div>
  );
}
