"use client";

/**
 * Llista de reunions de l'espai: capçalera, resum de les feines de fons
 * (transcripcions i informes en curs), filtres, targetes agrupades per data
 * (Avui · Aquesta setmana · Properes · Passades) i el modal «Nova reunió».
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AudioLines,
  CalendarDays,
  ChevronDown,
  ClipboardCheck,
  FolderOpen,
  Loader2,
  MapPin,
  MessagesSquare,
  Plus,
  RotateCcw,
  SearchX,
  Sparkles,
  Video,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, HeroCard, SearchInput } from "@/components/municipi/tauler/ui";
import { Segmentat } from "@/components/municipi/preparacio/ui";
import { BarraProgres } from "@/components/municipi/plens/ui";
import { Skeleton } from "@/components/ui/Skeleton";
import { ESTAT_GRAVACIO_LABEL, FORMAT_REUNIO_LABEL, TIPUS_REUNIO_LABEL, type ReunioResum } from "@/lib/municipi-reunions";
import { errorText, generacioActiva, gravacioActiva, teFeinaActiva, useReunions } from "./useReunions";
import { NovaReunio } from "./NovaReunio";
import {
  DataBloc,
  EstatReunioXip,
  FasesMini,
  FeinaXip,
  ParticipantsStack,
  RestringidaXip,
  diesFins,
  fasesDe,
  franjaHoraria,
  horaReunio,
  plural,
  tempsRelatiu,
} from "./ui";

type Filtre = "properes" | "pendents" | "totes";

function plega(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function ReunionsLlista() {
  const { nom, can } = useMunicipi();
  const potEditar = can("reunions", "EDIT");
  const q = useReunions();
  const [nova, setNova] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>("totes");
  const [cerca, setCerca] = useState("");

  const items = useMemo(() => q.data ?? [], [q.data]);

  const filtrats = useMemo(() => {
    const qq = plega(cerca.trim());
    return items.filter((r) => {
      if (filtre === "properes" && ((diesFins(r.dataInici) ?? 0) < 0 || r.estat === "CANCELLADA")) return false;
      if (filtre === "pendents" && (r.conclusions.at || r.estat === "CANCELLADA" || (diesFins(r.dataInici) ?? 1) > 0)) return false;
      if (!qq) return true;
      return plega(`${r.titol} ${r.lloc ?? ""} ${r.participants.map((p) => `${p.nom} ${p.carrec ?? ""}`).join(" ")} ${r.etiquetes.join(" ")}`).includes(qq);
    });
  }, [items, filtre, cerca]);

  const grups = useMemo(() => agrupa(filtrats), [filtrats]);
  const nPendents = items.filter((r) => !r.conclusions.at && r.estat !== "CANCELLADA" && (diesFins(r.dataInici) ?? 1) <= 0).length;
  const nProperes = items.filter((r) => (diesFins(r.dataInici) ?? 0) >= 0 && r.estat !== "CANCELLADA").length;

  return (
    <div className="max-w-5xl space-y-16">
      <HeroCard
        icon={<MessagesSquare size={20} />}
        titleAs="h2"
        eyebrow="Reunions"
        title="Prepara, enregistra i treu conclusions de les reunions"
        subtitle={<>{nom} · Objectius, preguntes i estratègia abans; transcripció, acords i compromisos després</>}
        right={
          potEditar && items.length > 0 ? (
            <ActionButton variant="secondary" onClick={() => setNova(true)} className="w-full sm:w-auto">
              <Plus size={14} aria-hidden /> Nova reunió
            </ActionButton>
          ) : undefined
        }
      />

      {q.isLoading ? (
        <ul className="grid gap-12 sm:grid-cols-2" aria-busy="true" aria-label="Carregant les reunions">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="rounded-card border border-border bg-surface shadow-card p-16 flex gap-12">
              <Skeleton className="w-[44px] h-[48px] rounded-small" />
              <div className="flex-1 space-y-10">
                <Skeleton className="w-[120px] h-[18px] rounded-pill" />
                <Skeleton className="w-3/4 h-[18px]" />
                <Skeleton className="w-1/2 h-[14px]" />
              </div>
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-16 flex flex-wrap items-center gap-12">
          <p className="flex-1 min-w-[200px] text-[13px] text-red-800">No s&apos;han pogut carregar les reunions: {errorText(q.error)}</p>
          <ActionButton variant="secondary" onClick={() => q.refetch()}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        </div>
      ) : items.length === 0 ? (
        <EstatBuit potEditar={potEditar} onNova={() => setNova(true)} />
      ) : (
        <>
          <ResumFeines items={items} />

          <div className="flex flex-col sm:flex-row sm:items-center gap-10">
            <Segmentat<Filtre>
              label="Filtra les reunions"
              valor={filtre}
              onChange={setFiltre}
              opcions={[
                { id: "totes", label: "Totes", n: items.length },
                { id: "properes", label: "Properes", n: nProperes },
                { id: "pendents", label: "Pendents de conclusions", n: nPendents },
              ]}
            />
            <SearchInput
              value={cerca}
              onChange={(e) => setCerca(e.target.value)}
              placeholder="Cerca per títol, lloc o participant…"
              aria-label="Cerca reunions"
              wrapperClassName="flex-1 sm:max-w-[300px] sm:ml-auto"
            />
          </div>

          {filtrats.length === 0 ? (
            <div className="rounded-card border border-border bg-surface shadow-card">
              <EmptyState
                compact
                icon={<SearchX size={18} />}
                title="Cap reunió coincideix amb els filtres"
                action={
                  <ActionButton
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setFiltre("totes");
                      setCerca("");
                    }}
                  >
                    Treu els filtres
                  </ActionButton>
                }
              />
            </div>
          ) : (
            <div className="space-y-20">
              {grups.map((g) => (
                <section key={g.clau} aria-labelledby={`grup-${g.clau}`}>
                  <h3 id={`grup-${g.clau}`} className="flex items-center gap-8 mb-8 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary">
                    {g.titol}
                    <span className="tabular-nums">· {g.items.length}</span>
                    <span className="flex-1 h-px bg-border" aria-hidden />
                  </h3>
                  <ul className="grid gap-12 sm:grid-cols-2">
                    {g.items.map((r) => (
                      <li key={r.id}>
                        <TargetaReunio r={r} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {potEditar && <NovaReunio open={nova} onClose={() => setNova(false)} />}
    </div>
  );
}

// ─── Agrupació per data ──────────────────────────────────────────────────────

function agrupa(items: ReunioResum[]) {
  const avui: ReunioResum[] = [];
  const setmana: ReunioResum[] = [];
  const properes: ReunioResum[] = [];
  const senseData: ReunioResum[] = [];
  const passades: ReunioResum[] = [];
  const cancellades: ReunioResum[] = [];
  for (const r of items) {
    if (r.estat === "CANCELLADA") cancellades.push(r);
    else if (!r.dataInici) senseData.push(r);
    else {
      const d = diesFins(r.dataInici)!;
      if (d === 0) avui.push(r);
      else if (d > 0 && d <= 7) setmana.push(r);
      else if (d > 7) properes.push(r);
      else passades.push(r);
    }
  }
  const asc = (a: ReunioResum, b: ReunioResum) => (a.dataInici ?? "").localeCompare(b.dataInici ?? "");
  const desc = (a: ReunioResum, b: ReunioResum) => (b.dataInici ?? b.updatedAt).localeCompare(a.dataInici ?? a.updatedAt);
  return [
    { clau: "avui", titol: "Avui", items: avui.sort(asc) },
    { clau: "setmana", titol: "Aquesta setmana", items: setmana.sort(asc) },
    { clau: "properes", titol: "Properes", items: properes.sort(asc) },
    { clau: "sense-data", titol: "Sense data", items: senseData.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) },
    { clau: "passades", titol: "Passades", items: passades.sort(desc) },
    { clau: "cancellades", titol: "Cancel·lades", items: cancellades.sort(desc) },
  ].filter((g) => g.items.length > 0);
}

// ─── Targeta ─────────────────────────────────────────────────────────────────

function TargetaReunio({ r }: { r: ReunioResum }) {
  const { basePath } = useMunicipi();
  const dies = diesFins(r.dataInici);
  const fases = fasesDe(r);
  const cancel = r.estat === "CANCELLADA";
  const g = r.gravacio;
  const transcrivint = g && gravacioActiva(g.estat);
  const aviProximitat = !cancel && dies != null && dies >= 0 && dies <= 2 && !r.analisi.at && !generacioActiva(r.analisi.estat);
  return (
    <Link
      href={`${basePath}/reunions/${encodeURIComponent(r.id)}`}
      className={`group flex gap-12 h-full rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        cancel ? "opacity-80" : ""
      }`}
    >
      <DataBloc iso={r.dataInici} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-6">
          <EstatReunioXip estat={r.estat} />
          <FeinaXip r={r} />
          {r.visibilitat === "RESTRINGIDA" && <RestringidaXip />}
        </div>
        <h4 className="mt-8 text-[15px] font-semibold text-text-primary leading-snug group-hover:text-brand break-words">{r.titol}</h4>
        <p className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-text-secondary">
          {r.dataInici ? (
            <>
              <CalendarDays size={13} className="text-text-tertiary" aria-hidden />
              <span className="sr-only">{new Date(r.dataInici).toLocaleDateString("ca-ES", { day: "numeric", month: "long", year: "numeric" })}, </span>
              <span>{franjaHoraria(r.dataInici, r.duradaPrevistaMin) || "Sense hora"}</span>
            </>
          ) : (
            <span className="text-text-tertiary">Sense data</span>
          )}
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-4">
            {r.format === "TELEMATICA" ? <Video size={12} className="text-text-tertiary" aria-hidden /> : null}
            {FORMAT_REUNIO_LABEL[r.format]}
          </span>
          {r.lloc && (
            <>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-4 min-w-0">
                <MapPin size={12} className="text-text-tertiary shrink-0" aria-hidden />
                <span className="truncate max-w-[180px]">{r.lloc}</span>
              </span>
            </>
          )}
        </p>
        {aviProximitat && (
          <p className="mt-4 text-[12px] font-semibold text-amber-800">
            {dies === 0 ? "Avui" : dies === 1 ? "Demà" : "Demà passat"}
            {horaReunio(r.dataInici) ? ` a les ${horaReunio(r.dataInici)}` : ""} · encara sense anàlisi prèvia
          </p>
        )}
        {transcrivint && g && (
          <div className="mt-8 flex items-center gap-8">
            <BarraProgres
              value={g.progres}
              label="Progrés de la transcripció"
              barCls="bg-indigo-500"
              height={4}
              indeterminate={g.estat === "PENDENT" || g.estat === "ENVIAT"}
              className="flex-1"
            />
            <span className="text-[11px] font-semibold text-indigo-800 tabular-nums">{Math.round(g.progres)} %</span>
          </div>
        )}
        <div className="mt-10 flex flex-wrap items-center gap-x-10 gap-y-6">
          <ParticipantsStack participants={r.participants} />
          {r.participants.length > 0 && <span className="text-[12px] text-text-secondary">{plural(r.participants.length, "participant", "participants")}</span>}
          <span className="ml-auto">
            <FasesMini fases={fases} />
          </span>
        </div>
        <p className="mt-10 pt-8 border-t border-border flex flex-wrap items-center gap-x-6 text-[11px] text-text-secondary">
          <span>{TIPUS_REUNIO_LABEL[r.tipus]}</span>
          <span aria-hidden>·</span>
          <span className="inline-flex items-center gap-3">
            <FolderOpen size={11} className="text-text-tertiary" aria-hidden /> {plural(r.nRecursos, "recurs", "recursos")}
          </span>
          <span aria-hidden>·</span>
          <span>Actualitzada {tempsRelatiu(r.updatedAt)}</span>
        </p>
      </div>
    </Link>
  );
}

// ─── Resum de feines de fons ─────────────────────────────────────────────────

function ResumFeines({ items }: { items: ReunioResum[] }) {
  const { basePath } = useMunicipi();
  const [obert, setObert] = useState(false);
  const actives = items.filter(teFeinaActiva);
  if (!actives.length) return null;
  const nTrans = actives.filter((r) => gravacioActiva(r.gravacio?.estat)).length;
  const nAnal = actives.filter((r) => generacioActiva(r.analisi.estat)).length;
  const nConc = actives.filter((r) => generacioActiva(r.conclusions.estat)).length;
  const parts = [
    nTrans ? plural(nTrans, "transcripció en curs", "transcripcions en curs") : null,
    nAnal ? plural(nAnal, "anàlisi generant-se", "anàlisis generant-se") : null,
    nConc ? `${nConc} ${nConc === 1 ? "informe de conclusions" : "informes de conclusions"} generant-se` : null,
  ].filter(Boolean);

  return (
    <section aria-label="Feines en curs" className="rounded-card border border-indigo-200 bg-indigo-50/70 px-14 py-10">
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <Loader2 size={15} className="text-indigo-700 animate-spin motion-reduce:animate-none shrink-0" aria-hidden />
        <p className="flex-1 min-w-[200px] text-[13px] font-semibold text-indigo-900" aria-live="polite">
          {parts.join(" · ")}
        </p>
        <button
          type="button"
          aria-expanded={obert}
          aria-controls="resum-feines-llista"
          onClick={() => setObert((o) => !o)}
          className="inline-flex items-center gap-4 min-h-[32px] px-8 rounded-small text-[12px] font-semibold text-indigo-800 hover:bg-indigo-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          {obert ? "Amaga-les" : "Veure-les"}
          <ChevronDown size={13} className={`transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      {obert && (
        <ul id="resum-feines-llista" className="mt-10 space-y-10">
          {actives.map((r) => {
            const g = r.gravacio;
            const trans = g && gravacioActiva(g.estat);
            const icona = trans ? AudioLines : generacioActiva(r.conclusions.estat) ? ClipboardCheck : Sparkles;
            const Icona = icona;
            const fase = trans
              ? g.fase || ESTAT_GRAVACIO_LABEL[g.estat]
              : generacioActiva(r.conclusions.estat)
                ? r.conclusions.fase || "Generant les conclusions"
                : r.analisi.fase || "Generant l'anàlisi prèvia";
            return (
              <li key={r.id} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-center sm:gap-12">
                <div className="min-w-0">
                  <Link
                    href={`${basePath}/reunions/${encodeURIComponent(r.id)}${trans ? "?vista=reunio" : ""}`}
                    className="flex items-center gap-6 text-[13px] font-semibold text-indigo-950 hover:underline truncate"
                  >
                    <Icona size={13} className="text-indigo-700 shrink-0" aria-hidden />
                    <span className="truncate">{r.titol}</span>
                  </Link>
                  <p className="text-[11px] text-indigo-800 truncate">
                    {fase}
                    {r.updatedAt ? ` · actualitzat ${tempsRelatiu(r.updatedAt)}` : ""}
                  </p>
                </div>
                {trans ? (
                  <div className="flex items-center gap-8">
                    <BarraProgres
                      value={g.progres}
                      label={`Transcripció de ${r.titol}`}
                      barCls="bg-indigo-500"
                      height={6}
                      indeterminate={g.estat === "PENDENT" || g.estat === "ENVIAT"}
                      className="flex-1"
                    />
                    <span className="w-[36px] text-right text-[11px] font-semibold text-indigo-800 tabular-nums">{Math.round(g.progres)} %</span>
                  </div>
                ) : (
                  <BarraProgres value={0} label={`Generació a ${r.titol}`} barCls="bg-indigo-500" height={6} indeterminate />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

// ─── Estat buit ──────────────────────────────────────────────────────────────

function EstatBuit({ potEditar, onNova }: { potEditar: boolean; onNova: () => void }) {
  const passos = [
    {
      icon: Sparkles,
      titol: "Prepara",
      text: "Objectiu, temes a tractar, participants i recursos (decrets, acords, plens anteriors). La IA en fa una anàlisi prèvia amb preguntes i estratègia.",
    },
    {
      icon: AudioLines,
      titol: "Enregistra",
      text: "Puja l'àudio o l'acta i Clio la transcriu separant les veus. Assigna cada veu a un regidor, a algú de l'equip o a una persona externa.",
    },
    {
      icon: ClipboardCheck,
      titol: "Treu conclusions",
      text: "Acords, desacords, compromisos amb terminis, to de la conversa i comparació amb el que havíeu preparat.",
    },
  ];
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <EmptyState
        icon={<MessagesSquare size={20} />}
        title="Encara no hi ha cap reunió"
        text="Crea una reunió per preparar-la amb IA, enregistrar-la i treure'n els compromisos i les conclusions."
        action={
          potEditar ? (
            <ActionButton onClick={onNova}>
              <Plus size={14} aria-hidden /> Nova reunió
            </ActionButton>
          ) : (
            <p className="text-[12px] text-text-secondary">El teu rol només permet consultar les reunions.</p>
          )
        }
      />
      <ol className="grid gap-12 sm:grid-cols-3 border-t border-border p-16">
        {passos.map(({ icon: Icon, titol, text }, i) => (
          <li key={titol} className="flex gap-10">
            <span className="w-[28px] h-[28px] shrink-0 rounded-full bg-brand-light text-brand text-[12px] font-bold flex items-center justify-center" aria-hidden>
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6">
                <Icon size={13} className="text-text-tertiary" aria-hidden /> {titol}
              </p>
              <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
