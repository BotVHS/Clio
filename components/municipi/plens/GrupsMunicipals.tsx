"use client";

/**
 * Pestanya «Grups municipals»: composició del consistori (hemicicle, govern i
 * oposició, majoria absoluta), alcaldia, grups amb els seus membres i gestió
 * de grups i regidors. Aquestes dades serveixen per identificar qui parla a
 * les transcripcions dels plens.
 */

import { useMemo, useState } from "react";
import {
  AlertTriangle, ChevronDown, ExternalLink, Landmark, Mail, Pencil, Plus, RotateCcw, UserPlus, Users,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { Skeleton } from "@/components/ui/Skeleton";
import { ActionButton, EmptyState, IconButton } from "@/components/municipi/tauler/ui";
import { REGIDOR_ROL_LABEL, type GrupMunicipal, type Regidor } from "@/lib/municipi-grups";
import { useGrups, useGrupsIndex, type GrupsIndex } from "./useGrups";
import { AvatarRegidor, COLOR_SENSE_GRUP, GrupChip, colorDeGrup, textSobre } from "./regidors-ui";
import { Hemicicle, type Seient } from "./Hemicicle";
import { GrupDialog, RegidorDialog, type RegidorDialogInicial } from "./GrupsDialogs";

type DialegGrup = { grup: GrupMunicipal | null } | null;
type DialegRegidor = { regidor: Regidor | null; inicial?: RegidorDialogInicial } | null;

export function GrupsMunicipals() {
  const { can } = useMunicipi();
  const potEditar = can("plens", "EDIT");
  const { data, isLoading, isError, error, refetch, isFetching } = useGrups();
  const index = useGrupsIndex(data);
  const [dGrup, setDGrup] = useState<DialegGrup>(null);
  const [dRegidor, setDRegidor] = useState<DialegRegidor>(null);

  const accions = {
    nouGrup: () => setDGrup({ grup: null }),
    editaGrup: (g: GrupMunicipal) => setDGrup({ grup: g }),
    nouRegidor: (inicial?: RegidorDialogInicial) => setDRegidor({ regidor: null, inicial }),
    editaRegidor: (r: Regidor) => setDRegidor({ regidor: r }),
  };

  let contingut: React.ReactNode;
  if (isLoading) contingut = <GrupsSkeleton />;
  else if (isError && !data)
    contingut = (
      <EmptyState
        className="border border-red-200 rounded-card bg-red-50/40"
        icon={<AlertTriangle size={20} className="text-red-500" />}
        title="No s'han pogut carregar els grups municipals"
        text={error instanceof Error ? error.message : undefined}
        action={
          <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        }
      />
    );
  else if (index.grups.length === 0 && index.regidors.length === 0)
    contingut = (
      <EmptyState
        className="border border-dashed border-border rounded-card bg-surface"
        icon={<Landmark size={20} />}
        title="Encara no hi ha cap grup municipal"
        text={
          potEditar
            ? "Dona d'alta els grups i els regidors del consistori: en veuràs la composició i podràs identificar qui parla a cada ple."
            : "Quan algú amb permís d'edició doni d'alta els grups i els regidors, apareixeran aquí."
        }
        action={
          potEditar ? (
            <div className="flex flex-wrap justify-center gap-8">
              <ActionButton onClick={accions.nouGrup}>
                <Plus size={14} aria-hidden /> Crea el primer grup
              </ActionButton>
              <ActionButton variant="secondary" onClick={() => accions.nouRegidor()}>
                <UserPlus size={14} aria-hidden /> Afegeix regidors
              </ActionButton>
            </div>
          ) : undefined
        }
      />
    );
  else contingut = <Consistori index={index} potEditar={potEditar} accions={accions} />;

  return (
    <div className="max-w-5xl space-y-16">
      <div className="flex flex-wrap items-end gap-12">
        <div className="flex-1 min-w-[220px]">
          <h2 className="text-[18px] font-bold text-text-primary leading-tight">Grups municipals</h2>
          <p className="text-[13px] text-text-secondary mt-2">Composició del consistori. Serveix per identificar qui parla a les transcripcions dels plens.</p>
        </div>
        {potEditar && data && (index.grups.length > 0 || index.regidors.length > 0) && (
          <div className="flex gap-8">
            <ActionButton variant="secondary" size="bar" onClick={accions.nouGrup}>
              <Plus size={14} aria-hidden /> Nou grup
            </ActionButton>
            <ActionButton size="bar" onClick={() => accions.nouRegidor()}>
              <UserPlus size={14} aria-hidden /> Afegeix regidors
            </ActionButton>
          </div>
        )}
      </div>

      {contingut}

      {potEditar && (
        <>
          <GrupDialog open={!!dGrup} onClose={() => setDGrup(null)} grup={dGrup?.grup ?? null} index={index} />
          <RegidorDialog open={!!dRegidor} onClose={() => setDRegidor(null)} regidor={dRegidor?.regidor ?? null} inicial={dRegidor?.inicial} index={index} />
        </>
      )}
    </div>
  );
}

interface Accions {
  nouGrup: () => void;
  editaGrup: (g: GrupMunicipal) => void;
  nouRegidor: (inicial?: RegidorDialogInicial) => void;
  editaRegidor: (r: Regidor) => void;
}

function GrupsSkeleton() {
  return (
    <div className="space-y-16" aria-busy="true" aria-label="Carregant els grups municipals">
      <div className="bg-surface border border-border rounded-card p-16 grid md:grid-cols-[minmax(0,1fr)_280px] gap-16">
        <Skeleton className="h-[200px] rounded-card" />
        <div className="space-y-10">
          <Skeleton className="h-[16px] w-2/3" />
          <Skeleton className="h-[16px] w-1/2" />
          <Skeleton className="h-[16px] w-3/4" />
          <Skeleton className="h-[10px] w-full mt-16" />
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-12">
        <Skeleton className="h-[180px] rounded-card" />
        <Skeleton className="h-[180px] rounded-card" />
      </div>
    </div>
  );
}

// ─── Consistori ──────────────────────────────────────────────────────────────

function Consistori({ index, potEditar, accions }: { index: GrupsIndex; potEditar: boolean; accions: Accions }) {
  const { grups, regidors, grupPerId } = index;
  const actius = regidors.filter((r) => r.actiu);
  const consistori = actius.filter((r) => r.rol !== "ALTRES");
  const alcalde = consistori.find((r) => r.rol === "ALCALDE") ?? null;
  const senseGrup = consistori.filter((r) => !r.grupId || !grupPerId.has(r.grupId));
  const altres = actius.filter((r) => r.rol === "ALTRES");
  const antics = regidors.filter((r) => !r.actiu);

  return (
    <div className="space-y-16">
      {consistori.length > 0 && <Composicio index={index} consistori={consistori} />}

      {alcalde && <AlcaldiaCard regidor={alcalde} grup={alcalde.grupId ? grupPerId.get(alcalde.grupId) : null} potEditar={potEditar} onEdita={accions.editaRegidor} />}

      {grups.length > 0 && (
        <section aria-labelledby="grups-titol" className="space-y-10">
          <h3 id="grups-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
            Grups <span className="tabular-nums text-text-tertiary">· {grups.filter((g) => g.actiu).length}</span>
          </h3>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-12 items-start">
            {grups.map((g) => (
              <li key={g.id} id={`grup-${g.id}`} className="scroll-mt-[80px]">
                <GrupCard
                  grup={g}
                  membres={actius.filter((r) => r.grupId === g.id && r.rol !== "ALTRES")}
                  potEditar={potEditar}
                  accions={accions}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {senseGrup.length > 0 && (
        <LlistaSeccio
          id="sense-grup"
          titol="Sense grup"
          text="Regidors no adscrits o pendents d'assignar a un grup."
          regidors={senseGrup}
          index={index}
          potEditar={potEditar}
          onEdita={accions.editaRegidor}
        />
      )}

      {(altres.length > 0 || potEditar) && (
        <LlistaSeccio
          id="altres"
          titol="Secretaria i altres"
          text="Persones que intervenen als plens sense ser regidores: secretaria, intervenció, personal tècnic..."
          regidors={altres}
          index={index}
          potEditar={potEditar}
          onEdita={accions.editaRegidor}
          onAfegeix={potEditar ? () => accions.nouRegidor({ grupId: null, rol: "ALTRES" }) : undefined}
        />
      )}

      {antics.length > 0 && <Antics regidors={antics} index={index} potEditar={potEditar} onEdita={accions.editaRegidor} />}
    </div>
  );
}

// ─── Composició (hemicicle) ──────────────────────────────────────────────────

function Composicio({ index, consistori }: { index: GrupsIndex; consistori: Regidor[] }) {
  const { grupPerId } = index;
  const n = consistori.length;
  const majoria = Math.floor(n / 2) + 1;

  const { seients, files, govern } = useMemo(() => {
    // Govern a l'esquerra, després oposició i no adscrits; dins de cada grup, alcaldia primer
    const ordreGrups = [...index.grups].sort((a, b) => Number(b.govern) - Number(a.govern) || a.ordre - b.ordre);
    const files: { key: string; grup: GrupMunicipal | null; membres: Regidor[] }[] = [];
    for (const g of ordreGrups) {
      const m = consistori.filter((r) => r.grupId === g.id);
      if (m.length) files.push({ key: g.id, grup: g, membres: m });
    }
    const sg = consistori.filter((r) => !r.grupId || !grupPerId.has(r.grupId));
    if (sg.length) files.push({ key: "_sense", grup: null, membres: sg });
    const seients: Seient[] = files.flatMap((f) =>
      f.membres.map((r) => ({
        id: r.id,
        nom: r.nom,
        color: colorDeGrup(f.grup),
        grup: f.grup ? f.grup.sigles || f.grup.nom : "Sense grup",
        alcalde: r.rol === "ALCALDE",
      })),
    );
    const govern = files.filter((f) => f.grup?.govern).reduce((a, f) => a + f.membres.length, 0);
    return { seients, files, govern };
  }, [index.grups, consistori, grupPerId]);

  const oposicio = n - govern;
  const teMajoria = govern >= majoria;

  return (
    <section aria-labelledby="composicio-titol" className="bg-surface border border-border rounded-card shadow-card p-14 sm:p-20">
      <h3 id="composicio-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary mb-12">Composició del ple</h3>
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_300px] gap-20 md:gap-24 items-center">
        <div>
          <Hemicicle seients={seients} majoria={majoria} />
          <p className="mt-6 text-center text-[11px] text-text-tertiary">
            La línia discontínua marca la meitat · Majoria absoluta: <strong className="text-text-secondary tabular-nums">{majoria}</strong>
          </p>
        </div>

        <div className="space-y-16 min-w-0">
          <ul className="space-y-2" aria-label="Regidors per grup">
            {files.map((f) => (
              <li key={f.key}>
                <a
                  href={f.grup ? `#grup-${f.grup.id}` : "#sense-grup"}
                  className="flex items-center gap-8 min-h-[32px] px-6 -mx-6 rounded-small hover:bg-background transition-colors"
                >
                  <span className="w-[12px] h-[12px] rounded-[3px] shrink-0" style={{ backgroundColor: colorDeGrup(f.grup) }} aria-hidden />
                  <span className="flex-1 min-w-0 text-[13px] text-text-primary truncate">
                    {f.grup ? (
                      <>
                        {f.grup.sigles && <span className="font-semibold">{f.grup.sigles} </span>}
                        <span className={f.grup.sigles ? "text-text-secondary" : ""}>{f.grup.nom}</span>
                      </>
                    ) : (
                      "Sense grup"
                    )}
                  </span>
                  {f.grup?.govern && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-emerald-50 text-emerald-700 border border-emerald-200">Govern</span>}
                  <span className="w-[28px] text-right text-[14px] font-bold tabular-nums text-text-primary">{f.membres.length}</span>
                </a>
              </li>
            ))}
          </ul>

          <div className="space-y-6">
            <div className="flex items-baseline justify-between gap-8 text-[12px]">
              <span className="font-semibold text-emerald-700">
                Govern <span className="tabular-nums">{govern}</span>
              </span>
              <span className="font-semibold text-text-secondary">
                <span className="tabular-nums">{oposicio}</span> Oposició
              </span>
            </div>
            <div
              className="relative h-[10px] rounded-full bg-slate-200 overflow-visible"
              role="img"
              aria-label={`Govern ${govern} regidors, oposició ${oposicio}. Majoria absoluta ${majoria}.`}
            >
              <div className="absolute inset-y-0 left-0 rounded-l-full bg-emerald-500 transition-all motion-reduce:transition-none" style={{ width: `${n ? (govern / n) * 100 : 0}%`, borderRadius: govern === n ? 9999 : undefined }} />
              <span className="absolute -top-[4px] -bottom-[4px] w-[2px] bg-text-primary rounded-full" style={{ left: `calc(${(majoria / n) * 100}% - 1px)` }} aria-hidden />
            </div>
            <p className={`text-[12px] ${teMajoria ? "text-emerald-700" : govern ? "text-amber-800" : "text-text-tertiary"}`}>
              {govern === 0
                ? "Marca quins grups formen el govern per veure'n la majoria."
                : teMajoria
                  ? `El govern té majoria absoluta (${govern} de ${n}).`
                  : `Govern en minoria: li ${majoria - govern === 1 ? "falta 1 regidor" : `falten ${majoria - govern} regidors`} per a la majoria absoluta.`}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

// ─── Alcaldia ────────────────────────────────────────────────────────────────

function AlcaldiaCard({
  regidor,
  grup,
  potEditar,
  onEdita,
}: {
  regidor: Regidor;
  grup: GrupMunicipal | null | undefined;
  potEditar: boolean;
  onEdita: (r: Regidor) => void;
}) {
  const color = colorDeGrup(grup);
  return (
    <section aria-label="Alcaldia" className="relative bg-surface border border-border rounded-card shadow-card overflow-hidden">
      <span className="absolute inset-y-0 left-0 w-[4px]" style={{ backgroundColor: color }} aria-hidden />
      <div className="flex items-start gap-14 sm:gap-16 p-14 sm:p-18 pl-18 sm:pl-24">
        <AvatarRegidor regidor={regidor} grup={grup} size={56} className="sm:hidden" />
        <AvatarRegidor regidor={regidor} grup={grup} size={72} className="hidden sm:inline-flex" />
        <div className="flex-1 min-w-0 space-y-4">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{REGIDOR_ROL_LABEL.ALCALDE}</p>
          <h3 className="text-[18px] sm:text-[20px] font-bold text-text-primary leading-tight break-words">{regidor.nom}</h3>
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4 text-[13px] text-text-secondary">
            {regidor.carrec && <span>{regidor.carrec}</span>}
            <GrupChip grup={grup} className="text-[12px]" />
            {regidor.email && (
              <a href={`mailto:${regidor.email}`} className="inline-flex items-center gap-4 text-[12px] hover:text-brand underline-offset-2 hover:underline">
                <Mail size={12} aria-hidden /> {regidor.email}
              </a>
            )}
          </div>
          {regidor.delegacions && <p className="text-[12px] text-text-secondary leading-relaxed pt-2"><span className="text-text-tertiary">Delegacions: </span>{regidor.delegacions}</p>}
        </div>
        {potEditar && (
          <IconButton label={`Edita ${regidor.nom}`} onClick={() => onEdita(regidor)} size={32}>
            <Pencil size={14} />
          </IconButton>
        )}
      </div>
    </section>
  );
}

// ─── Grup ────────────────────────────────────────────────────────────────────

function GrupCard({ grup, membres, potEditar, accions }: { grup: GrupMunicipal; membres: Regidor[]; potEditar: boolean; accions: Accions }) {
  const [desplegat, setDesplegat] = useState(false);
  const desc = grup.descripcio?.trim() ?? "";
  const llarga = desc.length > 180;
  return (
    <article
      aria-labelledby={`grup-titol-${grup.id}`}
      className={`bg-surface border border-border rounded-card shadow-card overflow-hidden ${grup.actiu ? "" : "opacity-70"}`}
      style={{ borderTopColor: grup.color, borderTopWidth: 3 }}
    >
      <header className="flex items-start gap-10 px-14 pt-12 pb-10">
        <span
          className="min-w-[36px] h-[36px] px-4 rounded-small flex items-center justify-center text-[11px] font-bold tracking-tight shrink-0"
          style={{ backgroundColor: grup.color, color: textSobre(grup.color) }}
          aria-hidden
        >
          {(grup.sigles || grup.nom).slice(0, 6)}
        </span>
        <div className="flex-1 min-w-0">
          <h4 id={`grup-titol-${grup.id}`} className="text-[15px] font-semibold text-text-primary leading-snug break-words">
            {grup.nom}
          </h4>
          <div className="flex flex-wrap items-center gap-6 mt-3">
            {grup.govern ? (
              <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-emerald-50 text-emerald-700 border border-emerald-200">Govern</span>
            ) : (
              <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-slate-100 text-slate-700 border border-slate-200">Oposició</span>
            )}
            {!grup.actiu && <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-amber-50 text-amber-800 border border-amber-200">Inactiu</span>}
            <span className="text-[12px] text-text-tertiary tabular-nums">
              {membres.length} {membres.length === 1 ? "regidor" : "regidors"}
            </span>
          </div>
        </div>
        {potEditar && (
          <IconButton label={`Edita el grup ${grup.nom}`} onClick={() => accions.editaGrup(grup)} size={32} className="-mr-4">
            <Pencil size={14} />
          </IconButton>
        )}
      </header>

      {(desc || grup.web) && (
        <div className="px-14 pb-10 space-y-4">
          {desc && (
            <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-line break-words">
              {llarga && !desplegat ? `${desc.slice(0, 180).trimEnd()}…` : desc}
              {llarga && (
                <button type="button" onClick={() => setDesplegat((d) => !d)} className="ml-4 font-semibold text-brand hover:underline underline-offset-2">
                  {desplegat ? "Menys" : "Més"}
                </button>
              )}
            </p>
          )}
          {grup.web && (
            <a href={grup.web} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline underline-offset-2 max-w-full">
              <ExternalLink size={12} aria-hidden className="shrink-0" />
              <span className="truncate">{grup.web.replace(/^https:\/\/(www\.)?/i, "").replace(/\/$/, "")}</span>
            </a>
          )}
        </div>
      )}

      {membres.length > 0 ? (
        <ul className="border-t border-border divide-y divide-border/70">
          {membres.map((r) => (
            <li key={r.id}>
              <MembreFila regidor={r} grup={grup} potEditar={potEditar} onEdita={accions.editaRegidor} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-14 py-12 text-[12px] text-text-tertiary">Cap regidor en actiu en aquest grup.</p>
      )}

      {potEditar && (
        <div className="border-t border-border px-8 py-6">
          <ActionButton variant="ghost" size="sm" onClick={() => accions.nouRegidor({ grupId: grup.id, rol: "REGIDOR" })} className="h-[32px]">
            <UserPlus size={13} aria-hidden /> Afegeix a {grup.sigles || "aquest grup"}
          </ActionButton>
        </div>
      )}
    </article>
  );
}

function MembreFila({
  regidor,
  grup,
  potEditar,
  onEdita,
  mostraGrup = false,
}: {
  regidor: Regidor;
  grup: GrupMunicipal | null | undefined;
  potEditar: boolean;
  onEdita: (r: Regidor) => void;
  mostraGrup?: boolean;
}) {
  const carrec = regidor.carrec || (regidor.rol === "ALCALDE" || regidor.rol === "TINENT" ? REGIDOR_ROL_LABEL[regidor.rol] : null);
  return (
    <div className="group flex items-start gap-10 px-14 py-10">
      <AvatarRegidor regidor={regidor} grup={grup} size={34} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="text-[13px] font-semibold text-text-primary break-words">{regidor.nom}</span>
          {regidor.rol === "ALCALDE" && <span className="text-[10px] font-bold px-6 py-[1px] rounded-pill bg-text-primary text-white">Alcaldia</span>}
          {regidor.portaveu && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-brand-light text-brand border border-brand/20">Portaveu</span>}
        </div>
        {(carrec || mostraGrup) && (
          <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[12px] text-text-secondary mt-1">
            {carrec && <span>{carrec}</span>}
            {mostraGrup && <GrupChip grup={grup} />}
          </p>
        )}
        {regidor.delegacions && (
          <p className="text-[11px] text-text-tertiary leading-snug mt-2 line-clamp-2" title={regidor.delegacions}>
            {regidor.delegacions}
          </p>
        )}
      </div>
      {regidor.email && (
        <a
          href={`mailto:${regidor.email}`}
          aria-label={`Escriu a ${regidor.nom}`}
          title={regidor.email}
          className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background shrink-0"
        >
          <Mail size={14} />
        </a>
      )}
      {potEditar && (
        <IconButton label={`Edita ${regidor.nom}`} onClick={() => onEdita(regidor)} size={32} className="sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100">
          <Pencil size={13} />
        </IconButton>
      )}
    </div>
  );
}

function LlistaSeccio({
  id,
  titol,
  text,
  regidors,
  index,
  potEditar,
  onEdita,
  onAfegeix,
}: {
  id: string;
  titol: string;
  text: string;
  regidors: Regidor[];
  index: GrupsIndex;
  potEditar: boolean;
  onEdita: (r: Regidor) => void;
  onAfegeix?: () => void;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titol`} className="scroll-mt-[80px] bg-surface border border-border rounded-card shadow-card overflow-hidden" style={{ borderTopColor: COLOR_SENSE_GRUP, borderTopWidth: 3 }}>
      <header className="px-14 pt-12 pb-10">
        <h3 id={`${id}-titol`} className="text-[15px] font-semibold text-text-primary">
          {titol} <span className="text-[12px] font-normal text-text-tertiary tabular-nums">· {regidors.length}</span>
        </h3>
        <p className="text-[12px] text-text-secondary mt-2">{text}</p>
      </header>
      {regidors.length > 0 && (
        <ul className="border-t border-border divide-y divide-border/70">
          {regidors.map((r) => (
            <li key={r.id}>
              <MembreFila regidor={r} grup={r.grupId ? index.grupPerId.get(r.grupId) : null} potEditar={potEditar} onEdita={onEdita} />
            </li>
          ))}
        </ul>
      )}
      {onAfegeix && (
        <div className="border-t border-border px-8 py-6">
          <ActionButton variant="ghost" size="sm" onClick={onAfegeix} className="h-[32px]">
            <UserPlus size={13} aria-hidden /> Afegeix una persona
          </ActionButton>
        </div>
      )}
    </section>
  );
}

function Antics({ regidors, index, potEditar, onEdita }: { regidors: Regidor[]; index: GrupsIndex; potEditar: boolean; onEdita: (r: Regidor) => void }) {
  const [obert, setObert] = useState(false);
  return (
    <section aria-labelledby="antics-titol" className="bg-surface/60 border border-border rounded-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="antics-llista"
        className="w-full flex items-center gap-8 px-14 min-h-[44px] text-left rounded-card hover:bg-background/60"
      >
        <Users size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="antics-titol" className="flex-1 text-[13px] font-semibold text-text-secondary">
          Antics regidors <span className="font-normal text-text-tertiary tabular-nums">· {regidors.length}</span>
        </h3>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <ul id="antics-llista" className="border-t border-border divide-y divide-border/70 opacity-80">
          {regidors.map((r) => (
            <li key={r.id}>
              <MembreFila regidor={r} grup={r.grupId ? index.grupPerId.get(r.grupId) : null} potEditar={potEditar} onEdita={onEdita} mostraGrup />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
