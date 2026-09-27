"use client";

/**
 * Seccions "Col·leccions" i "Espais de treball" de la barra lateral del Drive.
 * Clic en una col·lecció → vista de resultats a /arxius (?colleccio=<id>).
 * Clic en un espai → tauler /arxius/espai/<id>.
 */
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Briefcase, Layers, Pencil, Plus, Users } from "lucide-react";
import { DriveColleccioEditor, type ColleccioDTO } from "./DriveColleccioEditor";
import { DriveEspaiEditor, type EspaiDTO } from "./DriveEspaiEditor";
import {
  DRIVE_COLLECCIO_ACTIVA_EVENT,
  DRIVE_COLLECCIONS_CHANGED_EVENT,
  openColleccio,
} from "./useDriveColleccio";

const ITEM =
  "group relative w-full flex items-center gap-10 pl-12 pr-6 min-h-[44px] lg:min-h-[34px] rounded-small text-[14px] lg:text-[13px] " +
  "transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/50";
const TITLE = "flex items-center gap-6 px-12 pt-16 pb-6 text-section-label uppercase text-text-tertiary";
const ADD_BTN = "ml-auto inline-flex items-center justify-center w-[28px] h-[28px] lg:w-[22px] lg:h-[22px] rounded-small hover:bg-background hover:text-text-primary";

export function DriveColleccionsSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const [meves, setMeves] = useState<ColleccioDTO[]>([]);
  const [compartides, setCompartides] = useState<ColleccioDTO[]>([]);
  const [espais, setEspais] = useState<EspaiDTO[]>([]);
  const [canCreateEspai, setCanCreateEspai] = useState(false);
  const [activa, setActiva] = useState<string | null>(null);
  const [editing, setEditing] = useState<ColleccioDTO | "new" | null>(null);
  const [newEspai, setNewEspai] = useState(false);

  const load = useCallback(async () => {
    try {
      const [rc, re] = await Promise.all([fetch("/api/drive/colleccions"), fetch("/api/drive/espais")]);
      if (rc.ok) {
        const d = await rc.json();
        setMeves(Array.isArray(d?.meves) ? d.meves : []);
        setCompartides(Array.isArray(d?.compartides) ? d.compartides : []);
      }
      if (re.ok) {
        const d = await re.json();
        setEspais(Array.isArray(d?.espais) ? d.espais : []);
        setCanCreateEspai(!!d?.canCreate);
      }
    } catch { /* xarxa: es manté l'estat anterior */ }
  }, []);

  useEffect(() => {
    load();
    const onActiva = (e: Event) => setActiva((e as CustomEvent<{ id: string | null }>).detail?.id ?? null);
    window.addEventListener(DRIVE_COLLECCIONS_CHANGED_EVENT, load);
    window.addEventListener(DRIVE_COLLECCIO_ACTIVA_EVENT, onActiva);
    return () => {
      window.removeEventListener(DRIVE_COLLECCIONS_CHANGED_EVENT, load);
      window.removeEventListener(DRIVE_COLLECCIO_ACTIVA_EVENT, onActiva);
    };
  }, [load]);

  function renderColleccio(c: ColleccioDTO) {
    const active = activa === c.id && pathname === "/arxius";
    return (
      <li key={c.id}>
        <div className={`${ITEM} ${active ? "bg-brand-light text-brand font-semibold" : "text-text-secondary font-medium hover:bg-background hover:text-text-primary"}`}>
          <button type="button" className="flex-1 min-w-0 flex items-center gap-10 text-left" aria-current={active ? "page" : undefined}
            onClick={() => { openColleccio({ id: c.id, nom: c.nom }, router.push); onNavigate?.(); }}>
            <Layers size={16} aria-hidden className="shrink-0" style={{ color: c.color ?? undefined }} />
            <span className="flex-1 truncate">{c.nom}</span>
            {!c.esMeva && <Users size={12} aria-label="Compartida" className="shrink-0 text-text-tertiary" />}
          </button>
          {c.esMeva && (
            <button type="button" onClick={() => setEditing(c)} aria-label={`Editar ${c.nom}`}
              className="shrink-0 inline-flex items-center justify-center w-[28px] h-[28px] rounded-small text-text-tertiary opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 hover:bg-surface hover:text-text-primary">
              <Pencil size={12} />
            </button>
          )}
        </div>
      </li>
    );
  }

  return (
    <>
      <div role="group" aria-labelledby="drive-nav-colleccions">
        <p id="drive-nav-colleccions" className={TITLE}>
          <Layers size={11} aria-hidden /> Col·leccions
          <button type="button" onClick={() => setEditing("new")} className={ADD_BTN} aria-label="Nova col·lecció" title="Nova col·lecció">
            <Plus size={13} />
          </button>
        </p>
        {meves.length + compartides.length === 0 ? (
          <button type="button" onClick={() => setEditing("new")} className="px-12 py-4 text-[12px] text-text-tertiary hover:text-brand text-left">
            Desa una cerca com a col·lecció
          </button>
        ) : (
          <ul className="space-y-2">
            {meves.map(renderColleccio)}
            {compartides.map(renderColleccio)}
          </ul>
        )}
      </div>

      {(espais.length > 0 || canCreateEspai) && (
        <div role="group" aria-labelledby="drive-nav-espais">
          <p id="drive-nav-espais" className={TITLE}>
            <Briefcase size={11} aria-hidden /> Espais de treball
            {canCreateEspai && (
              <button type="button" onClick={() => setNewEspai(true)} className={ADD_BTN} aria-label="Nou espai de treball" title="Nou espai de treball">
                <Plus size={13} />
              </button>
            )}
          </p>
          <ul className="space-y-2">
            {espais.map((e) => {
              const href = `/arxius/espai/${e.id}`;
              const active = pathname === href;
              return (
                <li key={e.id}>
                  <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                    className={`${ITEM} ${active ? "bg-brand-light text-brand font-semibold" : "text-text-secondary font-medium hover:bg-background hover:text-text-primary"}`}>
                    <span aria-hidden className="shrink-0 w-[10px] h-[10px] rounded-full" style={{ background: e.color ?? e.comissio?.color ?? "#94a3b8" }} />
                    <span className="flex-1 truncate">{e.nom}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {/* Portal: l'<aside> té transform i atraparia els diàlegs fixed */}
      {editing && createPortal(
        <DriveColleccioEditor colleccio={editing === "new" ? null : editing} onClose={() => setEditing(null)} />,
        document.body
      )}
      {newEspai && createPortal(<DriveEspaiEditor onClose={() => setNewEspai(false)} />, document.body)}
    </>
  );
}
