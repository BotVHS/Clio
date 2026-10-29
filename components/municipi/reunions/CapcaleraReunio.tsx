"use client";

/**
 * Capçalera d'una reunió: enllaç de tornada, xips (estat, format, tipus,
 * restringida), títol editable, meta (data, lloc o enllaç, participants,
 * vinculacions), els tres passos de fase (Preparació → Reunió → Conclusions)
 * com a botons i una sola acció principal contextual, més el menú ⋯.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  AudioLines,
  CalendarDays,
  Check,
  ClipboardCheck,
  ExternalLink,
  FileJson,
  Landmark,
  Link2,
  Lock,
  MapPin,
  MoreHorizontal,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, IconButton, MenuItem, MenuLabel, Popover } from "@/components/municipi/tauler/ui";
import { Confirmacio, Xip } from "@/components/municipi/preparacio/ui";
import { useToast } from "@/components/ui/Toast";
import { ESTATS_REUNIO, ESTAT_REUNIO_LABEL, TIPUS_REUNIO_LABEL, type EstatReunio, type ReunioDetall } from "@/lib/municipi-reunions";
import { errorText, generacioActiva, gravacioActiva, useApiReunio, useEliminaReunio, usePatchReunio } from "./useReunions";
import {
  EstatReunioXip,
  FormatXip,
  ParticipantsStack,
  RestringidaXip,
  dataReunio,
  diesFins,
  duradaText,
  fasesDe,
  franjaHoraria,
  plural,
  tempsRelatiu,
  textDies,
  type EstatPas,
} from "./ui";

export interface AccioPrincipal {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  loading?: boolean;
  variant?: "primary" | "secondary";
}

export function CapcaleraReunio({
  r,
  potEditar,
  onVista,
  accio,
  onAcces,
}: {
  r: ReunioDetall;
  potEditar: boolean;
  onVista: (v: string) => void;
  accio: AccioPrincipal | null;
  onAcces: () => void;
}) {
  const { basePath } = useMunicipi();
  const api = useApiReunio(r.id);
  const router = useRouter();
  const toast = useToast();
  const patch = usePatchReunio(r.id);
  const elimina = useEliminaReunio();
  const [confirmaElimina, setConfirmaElimina] = useState(false);
  const dies = diesFins(r.dataInici);
  const teActa = r.recursos.some((x) => x.fase === "RESULTAT");
  const fases = fasesDe(r, teActa);

  const desa = (c: Parameters<typeof patch.mutate>[0], ok?: string) =>
    patch.mutate(c, { onSuccess: () => ok && toast.success(ok), onError: (e) => toast.error(`No s'ha pogut desar: ${errorText(e)}`) });

  const g = r.gravacio;
  const textPas2 =
    g && gravacioActiva(g.estat)
      ? g.estat === "TRANSCRIVINT"
        ? `Transcrivint · ${Math.round(g.progres)} %`
        : g.fase || "A la cua"
      : g?.estat === "COMPLETAT"
        ? `${duradaText(g.duradaSegons)} transcrits${g.numParlants ? ` · ${plural(g.numParlants, "veu", "veus")}` : ""}`
        : g?.estat === "PUJAT"
          ? "Àudio pujat · per transcriure"
          : g?.estat === "ERROR"
            ? "Error a la transcripció"
            : teActa
              ? "Acta o notes adjuntes"
              : "Puja l'àudio o l'acta";
  const passos: { n: number; titol: string; text: string; estat: EstatPas; vista: string; icon: typeof Sparkles }[] = [
    {
      n: 1,
      titol: "Preparació",
      vista: "analisi",
      icon: Sparkles,
      estat: fases[0],
      text: generacioActiva(r.analisi.estat) ? "Generant l'anàlisi…" : r.analisi.at ? `Anàlisi llesta · ${tempsRelatiu(r.analisi.at)}` : "Sense anàlisi",
    },
    { n: 2, titol: "Reunió", vista: "reunio", icon: AudioLines, estat: fases[1], text: textPas2 },
    {
      n: 3,
      titol: "Conclusions",
      vista: "conclusions",
      icon: ClipboardCheck,
      estat: fases[2],
      text: generacioActiva(r.conclusions.estat) ? "Generant…" : r.conclusions.at ? `Llestes · ${tempsRelatiu(r.conclusions.at)}` : "Pendent",
    },
  ];

  return (
    <header className="space-y-12">
      <Link
        href={`${basePath}/reunions`}
        className="inline-flex items-center gap-6 min-h-[32px] text-[12px] font-medium text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 rounded-small"
      >
        <ArrowLeft size={14} aria-hidden /> Totes les reunions
      </Link>

      <div className="rounded-card border border-border bg-surface shadow-card p-14 sm:p-16 space-y-12">
        <div className="flex flex-col lg:flex-row lg:items-start gap-12">
          <div className="flex-1 min-w-0 space-y-8">
            <div className="flex flex-wrap items-center gap-6">
              <EstatReunioXip estat={r.estat} />
              <FormatXip format={r.format} />
              <Xip color="slate">{TIPUS_REUNIO_LABEL[r.tipus]}</Xip>
              {r.visibilitat === "RESTRINGIDA" && <RestringidaXip />}
            </div>
            <TitolEditable valor={r.titol} potEditar={potEditar} onDesa={(titol) => desa({ titol })} />
            <div className="flex flex-wrap items-center gap-x-14 gap-y-6 text-[12px] text-text-secondary">
              <span className="inline-flex items-center gap-6">
                <CalendarDays size={14} className="text-text-tertiary" aria-hidden />
                {r.dataInici ? (
                  <>
                    <span>
                      {dataReunio(r.dataInici)}
                      {franjaHoraria(r.dataInici, r.duradaPrevistaMin) ? ` · ${franjaHoraria(r.dataInici, r.duradaPrevistaMin)}` : ""}
                    </span>
                    {dies != null && <span className={dies >= 0 && dies <= 2 ? "font-semibold text-amber-800" : "text-text-secondary"}>· {textDies(dies)}</span>}
                  </>
                ) : (
                  <button type="button" onClick={() => onVista("fitxa")} className="text-brand font-semibold hover:underline">
                    Sense data · posa-la
                  </button>
                )}
              </span>
              {r.lloc && (
                <span className="inline-flex items-center gap-6 min-w-0">
                  <MapPin size={14} className="text-text-tertiary shrink-0" aria-hidden />
                  <span className="truncate max-w-[260px]">{r.lloc}</span>
                </span>
              )}
              {r.enllac && /^https?:\/\//i.test(r.enllac) && (
                <a href={r.enllac} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 font-semibold text-brand hover:underline">
                  <Link2 size={14} aria-hidden /> Enllaç de la videotrucada <ExternalLink size={11} aria-hidden />
                </a>
              )}
              <button type="button" onClick={() => onVista("fitxa")} className="inline-flex items-center gap-6 min-h-[28px] rounded-small hover:text-text-primary">
                {r.participants.length ? <ParticipantsStack participants={r.participants} size={22} /> : <Users size={14} className="text-text-tertiary" aria-hidden />}
                {r.participants.length ? plural(r.participants.length, "participant", "participants") : "Sense participants"}
              </button>
              {r.ple && (
                <Link href={`${basePath}/plens/${encodeURIComponent(r.ple.id)}`} className="inline-flex items-center gap-4 px-8 min-h-[24px] rounded-pill border border-border bg-surface text-[11px] font-medium text-brand hover:bg-brand-light">
                  <Landmark size={11} aria-hidden /> Ple · {r.ple.titol}
                </Link>
              )}
              {r.preparacio && (
                <Link href={`${basePath}/preparacio/${encodeURIComponent(r.preparacio.id)}`} className="inline-flex items-center gap-4 px-8 min-h-[24px] rounded-pill border border-border bg-surface text-[11px] font-medium text-brand hover:bg-brand-light">
                  <ClipboardCheck size={11} aria-hidden /> Preparació · {r.preparacio.titol}
                </Link>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-8 lg:shrink-0">
            {accio && (
              <span title={accio.title} className="inline-flex flex-1 sm:flex-none">
                <ActionButton variant={accio.variant ?? "primary"} onClick={accio.onClick} disabled={accio.disabled} loading={accio.loading} className="w-full">
                  {!accio.loading && accio.icon}
                  {accio.label}
                </ActionButton>
              </span>
            )}
            <Popover
              align="right"
              width={260}
              trigger={(open, toggle) => (
                <IconButton label="Més accions" size={34} onClick={toggle} aria-expanded={open} aria-haspopup="menu" className="border border-border bg-surface">
                  <MoreHorizontal size={16} />
                </IconButton>
              )}
            >
              {(close) => (
                <div role="menu">
                  <MenuItem
                    role="menuitem"
                    onClick={() => {
                      close();
                      onAcces();
                    }}
                  >
                    <Lock size={14} className="text-text-tertiary" aria-hidden /> Accés i visibilitat
                  </MenuItem>
                  {potEditar && (
                    <>
                      <a
                        role="menuitem"
                        href={`${api}/dossier?tipus=PREVIA`}
                        download
                        onClick={close}
                        className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] text-text-primary hover:bg-background"
                      >
                        <FileJson size={14} className="text-text-tertiary" aria-hidden /> Dossier de preparació (JSON)
                      </a>
                      <a
                        role="menuitem"
                        href={`${api}/dossier?tipus=CONCLUSIONS`}
                        download
                        onClick={close}
                        className="w-full flex items-center gap-8 px-8 py-6 rounded-small text-left text-[13px] text-text-primary hover:bg-background"
                      >
                        <FileJson size={14} className="text-text-tertiary" aria-hidden /> Dossier de conclusions (JSON)
                      </a>
                      <div className="my-4 border-t border-border" />
                      <MenuLabel>Estat de la reunió</MenuLabel>
                      {ESTATS_REUNIO.map((e: EstatReunio) => (
                        <MenuItem
                          key={e}
                          role="menuitemradio"
                          aria-checked={r.estat === e}
                          selected={r.estat === e}
                          onClick={() => {
                            close();
                            if (e !== r.estat) desa({ estat: e }, `Reunió marcada com a ${ESTAT_REUNIO_LABEL[e].toLowerCase()}`);
                          }}
                        >
                          {ESTAT_REUNIO_LABEL[e]}
                        </MenuItem>
                      ))}
                    </>
                  )}
                  {r.potEliminar && (
                    <>
                      <div className="my-4 border-t border-border" />
                      <MenuItem
                        role="menuitem"
                        tone="danger"
                        onClick={() => {
                          close();
                          setConfirmaElimina(true);
                        }}
                      >
                        <Trash2 size={14} aria-hidden /> Elimina la reunió
                      </MenuItem>
                    </>
                  )}
                </div>
              )}
            </Popover>
          </div>
        </div>

        <ol aria-label="Fases de la reunió" className="grid gap-8 sm:grid-cols-3 pt-12 border-t border-border">
          {passos.map((p) => {
            const cls =
              p.estat === "fet" ? "border-emerald-200 bg-emerald-50/50" : p.estat === "actiu" ? "border-brand/30 bg-brand-light/60" : "border-border bg-surface";
            const cercle =
              p.estat === "fet" ? "bg-emerald-600 text-white" : p.estat === "actiu" ? "bg-brand text-white" : "bg-background border border-border text-text-tertiary";
            return (
              <li key={p.n} aria-current={p.estat === "actiu" ? "step" : undefined}>
                <button
                  type="button"
                  onClick={() => onVista(p.vista)}
                  className={`w-full h-full flex items-start gap-10 rounded-card border px-12 py-10 text-left transition-colors hover:border-brand/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${cls}`}
                >
                  <span className={`w-[24px] h-[24px] rounded-full flex items-center justify-center text-[12px] font-bold shrink-0 ${cercle}`} aria-hidden>
                    {p.estat === "fet" ? <Check size={13} /> : p.n}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-text-primary">
                      {p.n}. {p.titol}
                      {p.estat === "fet" && <span className="sr-only"> (fet)</span>}
                    </span>
                    <span className="block text-[11px] text-text-secondary leading-snug mt-1">{p.text}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <Confirmacio
        open={confirmaElimina}
        onClose={() => setConfirmaElimina(false)}
        titol="Eliminar la reunió?"
        text={
          <>
            S&apos;esborraran «{r.titol}», la fitxa, els recursos, l&apos;àudio, la transcripció i els informes. <strong>No es pot desfer.</strong>
          </>
        }
        accio="Elimina-la"
        loading={elimina.isPending}
        onConfirm={() =>
          elimina.mutate(r.id, {
            onSuccess: () => {
              toast.success("Reunió eliminada");
              router.push(`${basePath}/reunions`);
            },
            onError: (e) => toast.error(errorText(e)),
          })
        }
      />
    </header>
  );
}

function TitolEditable({ valor, potEditar, onDesa }: { valor: string; potEditar: boolean; onDesa: (v: string) => void }) {
  const [text, setText] = useState(valor);
  useEffect(() => setText(valor), [valor]);
  if (!potEditar) return <h2 className="text-[18px] sm:text-[20px] font-bold text-text-primary leading-tight break-words">{valor}</h2>;
  const confirma = () => {
    const t = text.trim();
    if (!t) setText(valor);
    else if (t !== valor) onDesa(t);
  };
  return (
    <h2 className="m-0">
      <label className="sr-only" htmlFor="reunio-titol">
        Títol de la reunió
      </label>
      <input
        id="reunio-titol"
        value={text}
        maxLength={300}
        onChange={(e) => setText(e.target.value)}
        onBlur={confirma}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          if (e.key === "Escape") {
            setText(valor);
            (e.target as HTMLInputElement).blur();
          }
        }}
        title="Fes clic per canviar el títol"
        className="w-full -mx-6 px-6 py-2 rounded-small bg-transparent text-[18px] sm:text-[20px] font-bold text-text-primary leading-tight border border-transparent hover:border-border focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
      />
    </h2>
  );
}
