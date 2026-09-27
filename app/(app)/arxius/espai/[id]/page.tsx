"use client";

/**
 * Tauler d'un espai de treball del Drive (comissió/campanya): capçalera,
 * fitxers recents del subarbre, tasques obertes, terminis propers, darreres
 * intervencions de la comissió i accions ràpides. Dades: GET /api/drive/espais/[id]?tauler=1
 * (tot filtrat amb l'accés de qui ho consulta).
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft, Briefcase, CalendarClock, CheckSquare, Clock, FolderOpen, Layers, Loader2, Mic, Pencil, Trash2, Upload, Users,
} from "lucide-react";
import { DriveIcon } from "@/components/drive/DriveIcon";
import { EmptyState, btn, formatFullDate, formatRelativeTime } from "@/components/drive/preview/ui";
import { DriveEspaiEditor, type EspaiDTO } from "@/components/drive/DriveEspaiEditor";
import { DriveColleccioEditor } from "@/components/drive/DriveColleccioEditor";
import { DRIVE_COLLECCIONS_CHANGED_EVENT } from "@/components/drive/useDriveColleccio";
import { Skeleton } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/Toast";
import { TERMINI_TIPUS_INFO, type TerminiTipusKey } from "@/lib/terminis-core";
import { intervencioTitle } from "@/lib/drive-enllacos-core";
import { ESTAT_INFO, type DriveEstatValue } from "@/lib/drive-tasques-core";

interface Tauler {
  espai: EspaiDTO & { creatPer?: { id: string; name: string } };
  stats: { fitxers: number; carpetes: number; tasquesObertes: number };
  recents: Array<{ id: string; nom: string; mimetype: string | null; updatedAt: string; estat: DriveEstatValue | null; owner: { id: string; name: string } | null }>;
  tasques: Array<{ id: string; nodeId: string; nodeNom: string | null; text: string; venciment: string | null; vencuda: boolean; assignat: { id: string; nom: string } }>;
  terminis: Array<{ id: string; tipus: TerminiTipusKey; titol: string; data: string; numTram: string | null; comissio: { nom: string; color: string } | null; documents: { id: string; nom: string }[] }>;
  intervencions: Array<{ id: string; politic: string; data: string; tipusIntervencio: string; resum: string | null }>;
  permisos: { agenda: boolean; intervencions: boolean };
  canEdit: boolean;
  canAdmin: boolean;
}

const CARD = "bg-surface border border-border rounded-card shadow-card p-16";
const CARD_TITLE = "flex items-center gap-8 text-[13px] font-semibold text-text-primary mb-12";
const obrir = (id: string) => `/arxius?obrir=${encodeURIComponent(id)}`;

function Widget({ title, icon, children, action }: { title: string; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className={CARD}>
      <h2 className={CARD_TITLE}>{icon}<span className="flex-1">{title}</span>{action}</h2>
      {children}
    </section>
  );
}

function Buit({ text }: { text: string }) {
  return <p className="text-[12px] text-text-tertiary py-8">{text}</p>;
}

export default function EspaiPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const [data, setData] = useState<Tauler | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [colOpen, setColOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drive/espais/${encodeURIComponent(id)}?tauler=1`);
      const d = await res.json().catch(() => null);
      if (!res.ok) { setError(d?.error ?? "No s'ha pogut carregar l'espai"); return; }
      setError(null);
      setData(d);
    } catch {
      setError("Error de connexió");
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function eliminar() {
    if (!data || !confirm(`Eliminar l'espai «${data.espai.nom}»? La carpeta i els fitxers es mantenen.`)) return;
    setDeleting(true);
    const res = await fetch(`/api/drive/espais/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
    setDeleting(false);
    if (!res?.ok) { toast("No s'ha pogut eliminar l'espai", "error"); return; }
    window.dispatchEvent(new CustomEvent(DRIVE_COLLECCIONS_CHANGED_EVENT));
    toast("Espai eliminat", "success");
    router.push("/arxius");
  }

  if (error) {
    return (
      <div className="max-w-[720px] mx-auto">
        <EmptyState icon={<Briefcase size={22} />} title="Espai no disponible" description={error} tone="error"
          action={<Link href="/arxius" className={btn.secondary}><ArrowLeft size={14} /> Tornar als arxius</Link>} />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="max-w-[1100px] mx-auto space-y-16" aria-busy="true">
        <Skeleton className="h-[96px] w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[200px] w-full" />)}
        </div>
      </div>
    );
  }

  const { espai, stats } = data;
  const accent = espai.color ?? espai.comissio?.color ?? "#0f4c81";
  const periode = [espai.dataInici, espai.dataFi].some(Boolean)
    ? `${espai.dataInici ? new Date(espai.dataInici).toLocaleDateString("ca-ES") : "…"} – ${espai.dataFi ? new Date(espai.dataFi).toLocaleDateString("ca-ES") : "…"}`
    : null;

  return (
    <div className="max-w-[1100px] mx-auto space-y-16 pb-24">
      {/* Capçalera */}
      <header className={`${CARD} relative overflow-hidden`}>
        <span aria-hidden className="absolute left-0 top-0 bottom-0 w-[4px]" style={{ background: accent }} />
        <div className="flex flex-wrap items-start gap-12">
          <Link href="/arxius" className={btn.icon} aria-label="Tornar als arxius"><ArrowLeft size={17} /></Link>
          <div className="flex-1 min-w-0">
            <h1 className="text-[20px] font-semibold text-text-primary tracking-[-0.3px] truncate">{espai.nom}</h1>
            <div className="flex flex-wrap items-center gap-8 mt-4 text-[12px] text-text-secondary">
              {espai.comissio && (
                <span className="inline-flex items-center gap-4 px-8 h-[22px] rounded-pill border border-border">
                  <span className="w-[8px] h-[8px] rounded-full" style={{ background: espai.comissio.color }} /> {espai.comissio.nom}
                </span>
              )}
              {espai.grup && <span className="inline-flex items-center gap-4"><Users size={12} /> {espai.grup.nom}</span>}
              {periode && <span className="inline-flex items-center gap-4"><CalendarClock size={12} /> {periode}</span>}
              <span>{stats.fitxers} fitxers · {stats.carpetes} carpetes · {stats.tasquesObertes} tasques obertes</span>
            </div>
            {espai.descripcio && <p className="mt-8 text-[13px] text-text-secondary whitespace-pre-line">{espai.descripcio}</p>}
          </div>
          {data.canAdmin && (
            <div className="flex gap-6">
              <button type="button" onClick={() => setEditOpen(true)} className={btn.secondary}><Pencil size={13} /> Editar</button>
              <button type="button" onClick={eliminar} disabled={deleting} className={`${btn.ghost} text-red-600`} aria-label="Eliminar l'espai">
                {deleting ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />}
              </button>
            </div>
          )}
        </div>
        {/* Accions ràpides */}
        <div className="flex flex-wrap gap-8 mt-14">
          <Link href={obrir(espai.arrelId)} className={btn.primary}><FolderOpen size={14} /> Obrir la carpeta</Link>
          {data.canEdit && (
            <Link href={obrir(espai.arrelId)} className={btn.secondary} title="Obre la carpeta per pujar-hi fitxers"><Upload size={14} /> Pujar fitxers</Link>
          )}
          <button type="button" onClick={() => setColOpen(true)} className={btn.secondary}><Layers size={14} /> Col·lecció d&apos;aquest espai</button>
          {data.permisos.agenda && <Link href="/agenda" className={btn.ghost}><CalendarClock size={14} /> Agenda</Link>}
          {data.permisos.intervencions && espai.comissio && <Link href="/intervencions" className={btn.ghost}><Mic size={14} /> Intervencions</Link>}
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-16">
        <Widget title="Fitxers recents" icon={<Clock size={15} className="text-brand" />}>
          {data.recents.length === 0 ? <Buit text="Encara no hi ha fitxers en aquest espai." /> : (
            <ul className="divide-y divide-border">
              {data.recents.map((f) => (
                <li key={f.id}>
                  <Link href={obrir(f.id)} className="flex items-center gap-10 py-8 hover:bg-background rounded-small px-4 -mx-4">
                    <DriveIcon tipus="FITXER" mimetype={f.mimetype} nom={f.nom} size={16} />
                    <span className="flex-1 min-w-0 truncate text-[13px] text-text-primary">{f.nom}</span>
                    {f.estat && <span className={`shrink-0 px-6 h-[18px] inline-flex items-center rounded-pill text-[10px] ${ESTAT_INFO[f.estat].badge}`}>{ESTAT_INFO[f.estat].label}</span>}
                    <span className="shrink-0 text-[11px] text-text-tertiary" title={formatFullDate(f.updatedAt)}>{formatRelativeTime(f.updatedAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Widget>

        <Widget title="Tasques obertes" icon={<CheckSquare size={15} className="text-brand" />}>
          {data.tasques.length === 0 ? <Buit text="Cap tasca oberta en els documents d'aquest espai." /> : (
            <ul className="divide-y divide-border">
              {data.tasques.map((t) => (
                <li key={t.id}>
                  <Link href={obrir(t.nodeId)} className="block py-8 hover:bg-background rounded-small px-4 -mx-4">
                    <p className="text-[13px] text-text-primary line-clamp-2">{t.text}</p>
                    <p className="text-[11px] text-text-tertiary mt-2">
                      {t.assignat.nom}{t.nodeNom ? ` · ${t.nodeNom}` : ""}
                      {t.venciment && (
                        <span className={t.vencuda ? "text-red-600 font-medium" : ""}> · {t.vencuda ? "vençuda" : "venç"} {new Date(t.venciment).toLocaleDateString("ca-ES")}</span>
                      )}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Widget>

        {data.permisos.agenda && (
          <Widget title="Terminis propers" icon={<CalendarClock size={15} className="text-brand" />}
            action={<Link href="/agenda" className="text-[12px] font-normal text-brand hover:underline">Agenda</Link>}>
            {data.terminis.length === 0 ? <Buit text="Cap termini proper vinculat a la comissió o als documents de l'espai." /> : (
              <ul className="divide-y divide-border">
                {data.terminis.map((t) => (
                  <li key={t.id} className="py-8">
                    <div className="flex items-center gap-8">
                      <span className="shrink-0 w-[8px] h-[8px] rounded-full" style={{ background: TERMINI_TIPUS_INFO[t.tipus]?.color ?? "#64748b" }} aria-hidden />
                      <span className="flex-1 min-w-0 truncate text-[13px] text-text-primary">{t.titol}</span>
                      <span className="shrink-0 text-[11px] text-text-secondary">{formatFullDate(t.data)}</span>
                    </div>
                    <p className="text-[11px] text-text-tertiary mt-2 pl-16">
                      {TERMINI_TIPUS_INFO[t.tipus]?.label ?? t.tipus}{t.numTram ? ` · ${t.numTram}` : ""}{t.comissio ? ` · ${t.comissio.nom}` : ""}
                      {t.documents.length > 0 && <> · {t.documents.map((d) => d.nom).join(", ")}</>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Widget>
        )}

        {data.permisos.intervencions && espai.comissioId && (
          <Widget title="Darreres intervencions de la comissió" icon={<Mic size={15} className="text-brand" />}>
            {data.intervencions.length === 0 ? <Buit text="Encara no hi ha intervencions d'aquesta comissió." /> : (
              <ul className="divide-y divide-border">
                {data.intervencions.map((i) => (
                  <li key={i.id}>
                    <Link href={`/intervencio/${i.id}`} className="block py-8 hover:bg-background rounded-small px-4 -mx-4">
                      <div className="flex items-center gap-8">
                        <span className="flex-1 min-w-0 truncate text-[13px] text-text-primary">{intervencioTitle(i.politic, i.tipusIntervencio)}</span>
                        <span className="shrink-0 text-[11px] text-text-tertiary">{new Date(i.data).toLocaleDateString("ca-ES")}</span>
                      </div>
                      {i.resum && <p className="text-[12px] text-text-secondary line-clamp-2 mt-2">{i.resum}</p>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Widget>
        )}
      </div>

      {editOpen && <DriveEspaiEditor espai={espai} onClose={() => setEditOpen(false)} onSaved={() => load()} />}
      {colOpen && (
        <DriveColleccioEditor
          initialNom={espai.nom}
          initialRegles={{ carpetaId: espai.arrelId, tags: [], mimeCats: [] }}
          carpetaNom={espai.arrel?.nom ?? espai.nom}
          onClose={() => setColOpen(false)}
        />
      )}
    </div>
  );
}
