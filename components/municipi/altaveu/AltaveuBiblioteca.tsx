"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Captions, Copy, Download, Library, ListVideo, Loader2, Play, RotateCcw, Share2, SquarePen, Trash2, X } from "lucide-react";
import { FORMATS, FORMAT_LIST, enllacYoutube, formatDurada, type ClipResum, type ExportResum, type FormatClip } from "@/lib/altaveu";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, BodyPortal, EmptyState, SearchInput } from "@/components/municipi/tauler/ui";
import { copiaText, formatMida, tempsRelatiu } from "@/components/municipi/plens/ui";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import { useToast } from "@/components/ui/Toast";
import { useAltaveuMutacions, useClips } from "./useAltaveu";
import { titolClip } from "./estats";
import { CanvisSenseExportar } from "./ClipEstatBadge";
import { ConfirmaDialog, IconaFormat } from "./comuns";
import { descarregaUrl, useCompartirVideo } from "./compartir";

const selectCls =
  "h-[32px] rounded-small border border-border bg-surface px-8 text-[12px] font-medium text-text-primary hover:border-slate-300 focus:outline-none focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15";

function usePrefersReducedMotion(): boolean {
  const [r, setR] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setR(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  return r;
}

/** Biblioteca: vídeos exportats a punt per publicar (docs/altaveu/disseny.md §16.2). */
export function AltaveuBiblioteca() {
  const [q, setQ] = useState("");
  const [qDeb, setQDeb] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQDeb(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const [format, setFormat] = useState<FormatClip | "">("");
  const [regidorId, setRegidorId] = useState("");
  const { data, isLoading, isError, refetch, isFetching } = useClips({ exportats: true, q: qDeb || undefined });
  const { basePath } = useMunicipi();
  const [obert, setObert] = useState<{ clip: ClipResum; exp: ExportResum } | null>(null);

  const clips = useMemo(() => (data?.clips ?? []).filter((c) => c.exportacions.some((e) => e.estat === "COMPLETAT")), [data]);
  const regidors = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clips) if (c.regidor) m.set(c.regidor.id, c.regidor.nom);
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1], "ca"));
  }, [clips]);
  const visibles = clips.filter((c) => (!format || c.exportacions.some((e) => e.estat === "COMPLETAT" && e.format === format)) && (!regidorId || c.regidor?.id === regidorId));

  return (
    <div className="space-y-12">
      {(clips.length > 0 || qDeb) && (
        <div className="flex flex-wrap items-center gap-8">
          <SearchInput wrapperClassName="flex-1 min-w-[180px] sm:max-w-[280px]" placeholder="Cerca per text o regidor…" aria-label="Cerca vídeos" value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label="Filtra per format" className={selectCls} value={format} onChange={(e) => setFormat(e.target.value as FormatClip | "")}>
            <option value="">Tots els formats</option>
            {FORMAT_LIST.map((f) => (
              <option key={f} value={f}>
                {FORMATS[f].label}
              </option>
            ))}
          </select>
          {regidors.length > 1 && (
            <select aria-label="Filtra per regidor" className={`${selectCls} max-w-[200px]`} value={regidorId} onChange={(e) => setRegidorId(e.target.value)}>
              <option value="">Tots els regidors</option>
              {regidors.map(([id, nom]) => (
                <option key={id} value={id}>
                  {nom}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-8 sm:gap-12" aria-busy="true" aria-label="Carregant la biblioteca">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="rounded-card border border-border bg-surface overflow-hidden">
              <div className="aspect-[9/16] max-h-[320px] w-full bg-slate-200 animate-pulse motion-reduce:animate-none" />
              <div className="p-10 space-y-6">
                <div className="h-[12px] w-3/4 rounded-small bg-slate-200 animate-pulse motion-reduce:animate-none" />
                <div className="h-[10px] w-1/2 rounded-small bg-slate-200 animate-pulse motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-wrap items-center gap-10 rounded-card border border-red-200 bg-red-50 px-16 py-14 text-[13px] text-red-800" role="alert">
          <AlertTriangle size={16} aria-hidden />
          <span className="flex-1 min-w-[180px]">No s&apos;ha pogut carregar la biblioteca.</span>
          <ActionButton variant="secondary" size="sm" loading={isFetching} onClick={() => refetch()}>
            <RotateCcw size={12} aria-hidden /> Torna-ho a provar
          </ActionButton>
        </div>
      ) : clips.length === 0 && !qDeb ? (
        <div className="rounded-card border border-border bg-surface shadow-card">
          <EmptyState
            icon={<Library size={20} aria-hidden />}
            title="Encara no has exportat cap clip."
            text="Quan exportis un clip des de l'editor o des del modal ràpid d'un ple, el trobaràs aquí a punt per descarregar i compartir."
            action={
              <Link href={`${basePath}/altaveu`} className="inline-flex items-center gap-6 h-[34px] px-14 rounded-small bg-brand text-white text-[13px] font-semibold shadow-sm hover:bg-brand-hover transition-colors">
                <ListVideo size={14} aria-hidden /> Ves a la cua
              </Link>
            }
          />
        </div>
      ) : visibles.length === 0 ? (
        <div className="rounded-card border border-border bg-surface">
          <EmptyState compact title="Cap vídeo amb aquests filtres" />
        </div>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-8 sm:gap-12 items-start">
          {visibles.map((c) => (
            <BibliotecaTargeta key={c.id} clip={c} formatFiltre={format || null} onObre={(exp) => setObert({ clip: c, exp })} />
          ))}
        </ul>
      )}

      {obert && <VisorVideo clip={obert.clip} exp={obert.exp} onClose={() => setObert(null)} onCanvia={(exp) => setObert({ clip: obert.clip, exp })} />}
    </div>
  );
}

function BibliotecaTargeta({ clip, formatFiltre, onObre }: { clip: ClipResum; formatFiltre: FormatClip | null; onObre: (e: ExportResum) => void }) {
  const { basePath, can } = useMunicipi();
  const { eliminarExport } = useAltaveuMutacions();
  const { success: toastOk, error: toastError } = useToast();
  const reduit = usePrefersReducedMotion();
  const completades = clip.exportacions.filter((e) => e.estat === "COMPLETAT");
  const preferida = completades.find((e) => e.format === formatFiltre) ?? completades.find((e) => e.format === clip.formatActiu) ?? completades[0];
  const [actual, setActual] = useState<ExportResum>(preferida);
  const exp = completades.find((e) => e.id === actual?.id) ?? preferida;
  const [hover, setHover] = useState(false);
  const [confirma, setConfirma] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const titol = titolClip(clip);
  const f = FORMATS[exp.format];
  const potEditar = can("altaveu", "EDIT");

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    if (hover) v.play().catch(() => null);
    else v.pause();
  }, [hover]);

  const menu: ItemMenu[] = [
    { id: "ed", label: "Obre a l'editor", icon: <SquarePen size={14} />, href: `${basePath}/altaveu/${clip.id}` },
    {
      id: "yt",
      label: "Copia l'enllaç al moment del ple",
      icon: <Copy size={14} />,
      onSelect: async () => ((await copiaText(enllacYoutube(clip.ple.youtubeId, clip.tallInici))) ? toastOk("Enllaç copiat") : toastError("No s'ha pogut copiar")),
    },
    ...(exp.srtUrl ? [{ id: "srt", label: "Descarrega els subtítols (.srt)", icon: <Captions size={14} />, onSelect: () => descarregaUrl(exp.srtUrl!, exp.nomFitxer.replace(/\.mp4$/, ".srt")) }] : []),
    ...(potEditar ? [{ id: "del", label: `Elimina el ${exp.format}`, icon: <Trash2 size={14} />, tone: "danger" as const, separat: true, onSelect: () => setConfirma(true) }] : []),
  ];

  return (
    <li className="rounded-card border border-border bg-surface shadow-card overflow-hidden hover:shadow-card-hover transition-shadow">
      <button
        type="button"
        onClick={() => onObre(exp)}
        onMouseEnter={() => !reduit && setHover(true)}
        onMouseLeave={() => setHover(false)}
        onFocus={() => !reduit && setHover(true)}
        onBlur={() => setHover(false)}
        aria-label={`Reprodueix ${titol} (${exp.format})`}
        className="relative block w-full bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
      >
        <span className="relative block mx-auto max-h-[320px] overflow-hidden" style={{ aspectRatio: `${f.w} / ${f.h}`, maxWidth: `calc(320px * ${f.w / f.h})`, width: "100%" }}>
          {exp.posterUrl || clip.posterUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={exp.posterUrl ?? clip.posterUrl ?? ""} alt="" loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
          ) : null}
          {exp.url && hover && <video ref={videoRef} src={exp.url} muted playsInline loop preload="none" className="absolute inset-0 w-full h-full object-cover" />}
          <span className="absolute inset-0 flex items-center justify-center">
            <span className={`w-[40px] h-[40px] rounded-full bg-black/55 text-white flex items-center justify-center transition-opacity ${hover ? "opacity-0" : "opacity-100"}`}>
              <Play size={18} className="ml-2" aria-hidden />
            </span>
          </span>
          <span className="absolute bottom-6 right-6 px-4 py-[1px] rounded-[4px] bg-slate-900/80 text-white text-[10px] font-semibold tabular-nums">{formatDurada(exp.durada ?? clip.duradaSegons)}</span>
        </span>
      </button>
      <div className="px-10 py-8 space-y-6">
        <p className="text-[12px] sm:text-[13px] font-semibold text-text-primary leading-snug line-clamp-2 break-words">{titol}</p>
        <p className="text-[11px] text-text-tertiary truncate">
          {clip.regidor?.grup ? `${clip.regidor.grup.sigles || clip.regidor.grup.nom} · ` : ""}
          {tempsRelatiu(exp.completatAt ?? exp.createdAt)}
          {exp.mida ? ` · ${formatMida(exp.mida)}` : ""}
        </p>
        {completades.length > 1 && (
          <div className="flex flex-wrap gap-4" role="radiogroup" aria-label="Variant">
            {completades.map((e) => (
              <button
                key={e.id}
                type="button"
                role="radio"
                aria-checked={e.id === exp.id}
                onClick={() => setActual(e)}
                className={`inline-flex items-center gap-4 h-[24px] px-6 rounded-[5px] border text-[10px] font-semibold tabular-nums transition-colors ${
                  e.id === exp.id ? "border-brand/40 bg-brand-light text-brand" : "border-border bg-background text-text-secondary hover:text-text-primary"
                }`}
              >
                <IconaFormat format={e.format} className="scale-[0.8]" />
                {e.format}
              </button>
            ))}
          </div>
        )}
        {exp.desactualitzada && <CanvisSenseExportar className="!text-[10px]" />}
        <div className="flex items-center gap-4">
          {exp.descarregaUrl && (
            <ActionButton variant="secondary" size="sm" className="flex-1 h-[32px]" onClick={() => descarregaUrl(exp.descarregaUrl!, exp.nomFitxer)}>
              <Download size={13} aria-hidden /> Descarrega
            </ActionButton>
          )}
          <MenuAccions label={`Accions de ${titol}`} titol={titol} items={menu} size={32} />
        </div>
      </div>
      <ConfirmaDialog
        open={confirma}
        title={`Eliminar el vídeo ${exp.format}?`}
        text="S'esborrarà el fitxer exportat. El clip i la seva edició es conserven."
        loading={eliminarExport.isPending}
        onConfirm={async () => {
          try {
            await eliminarExport.mutateAsync({ id: clip.id, expId: exp.id });
            toastOk("Vídeo eliminat");
            setConfirma(false);
          } catch (err) {
            toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar");
          }
        }}
        onClose={() => setConfirma(false)}
      />
    </li>
  );
}

/** Visor a pantalla completa (fons negre) amb Descarrega i Comparteix. */
function VisorVideo({ clip, exp, onClose, onCanvia }: { clip: ClipResum; exp: ExportResum; onClose: () => void; onCanvia: (e: ExportResum) => void }) {
  const { suportat, estat, comparteix } = useCompartirVideo();
  const { error: toastError } = useToast();
  const titol = titolClip(clip);
  const completades = clip.exportacions.filter((e) => e.estat === "COMPLETAT");
  const tancaRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    tancaRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const textPublicacio = `${titol}\n\n${enllacYoutube(clip.ple.youtubeId, clip.tallInici)}`;

  return (
    <BodyPortal>
      <div role="dialog" aria-modal="true" aria-label={titol} className="fixed inset-0 z-[200] bg-black flex flex-col h-[100dvh] text-slate-100">
        <div className="flex items-center gap-8 h-[52px] px-8 shrink-0">
          <button ref={tancaRef} type="button" onClick={onClose} aria-label="Tanca" className="w-[44px] h-[44px] inline-flex items-center justify-center rounded-small text-slate-300 hover:text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
            <X size={20} aria-hidden />
          </button>
          <p className="flex-1 min-w-0 text-[14px] font-semibold truncate">{titol}</p>
          {completades.length > 1 && (
            <div className="flex gap-2 p-2 rounded-small bg-white/10" role="radiogroup" aria-label="Variant">
              {completades.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  role="radio"
                  aria-checked={e.id === exp.id}
                  onClick={() => onCanvia(e)}
                  className={`h-[32px] px-8 rounded-[6px] text-[12px] font-semibold tabular-nums ${e.id === exp.id ? "bg-white text-slate-950" : "text-slate-300 hover:text-white"}`}
                >
                  {e.format}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex-1 min-h-0 flex items-center justify-center px-8">
          {exp.url ? (
            <video key={exp.id} src={exp.url} controls autoPlay playsInline className="max-w-full max-h-full" style={{ aspectRatio: `${FORMATS[exp.format].w} / ${FORMATS[exp.format].h}` }} />
          ) : (
            <p className="text-[13px] text-slate-400">El vídeo no està disponible.</p>
          )}
        </div>
        <div className="shrink-0 grid grid-cols-2 sm:flex sm:justify-center gap-8 px-16 pt-10 pb-[max(12px,env(safe-area-inset-bottom))]">
          {exp.descarregaUrl && (
            <button
              type="button"
              onClick={() => descarregaUrl(exp.descarregaUrl!, exp.nomFitxer)}
              className="inline-flex items-center justify-center gap-6 h-[48px] sm:h-[40px] px-16 rounded-small bg-slate-800 border border-slate-700 text-[14px] font-semibold hover:bg-slate-700"
            >
              <Download size={16} aria-hidden /> Descarrega
            </button>
          )}
          {suportat && exp.url && (
            <button
              type="button"
              disabled={estat === "preparant"}
              onClick={async () => {
                const r = await comparteix(exp.url!, exp.nomFitxer, titol, textPublicacio);
                if (r === "error" || r === "nosuportat") toastError("Aquest navegador no pot compartir el vídeo. Descarrega'l i comparteix-lo des de la galeria.");
              }}
              className="inline-flex items-center justify-center gap-6 h-[48px] sm:h-[40px] px-16 rounded-small bg-brand ring-1 ring-inset ring-white/15 text-[14px] font-semibold text-white hover:bg-[#1a5d99] disabled:opacity-60"
            >
              {estat === "preparant" ? <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden /> : <Share2 size={16} aria-hidden />}
              {estat === "preparant" ? "Preparant…" : estat === "llest" ? "Toca per compartir" : "Comparteix"}
            </button>
          )}
        </div>
      </div>
    </BodyPortal>
  );
}
