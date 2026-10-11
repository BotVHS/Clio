"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, Ban, Copy, Download, ExternalLink, RotateCcw, Scissors, SquarePen, Trash2 } from "lucide-react";
import { FORMATS, formatDurada, formatTempsPrecis, enllacYoutube, type ClipResum, type FormatClip } from "@/lib/altaveu";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { BarraProgres, copiaText, formatDataPle, formatMida, tempsRelatiu } from "@/components/municipi/plens/ui";
import { ActionButton } from "@/components/municipi/tauler/ui";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import { useToast } from "@/components/ui/Toast";
import { useAltaveuMutacions } from "./useAltaveu";
import { estatClip, titolClip } from "./estats";
import { CanvisSenseExportar, ClipEstatBadge } from "./ClipEstatBadge";
import { ConfirmaDialog, MiniaturaClip, XipFormat } from "./comuns";
import { descarregaUrl } from "./compartir";

/** Fila/targeta d'un clip a la cua (docs/altaveu/disseny.md §4.1-4.2). */
export function ClipFila({ clip, potEditar }: { clip: ClipResum; potEditar: boolean }) {
  const { basePath } = useMunicipi();
  const { accio, eliminar, eliminarExport } = useAltaveuMutacions();
  const { success: toastOk, error: toastError } = useToast();
  const [confirma, setConfirma] = useState(false);
  const e = estatClip(clip);
  const titol = titolClip(clip);
  const editorHref = `${basePath}/altaveu/${clip.id}`;
  const pleHref = `${basePath}/plens/${clip.ple.id}?t=${Math.floor(clip.tallInici)}`;
  const obrible = ["LLEST", "EXPORTAT", "RENDERITZANT", "ERROR_EXPORT", "ARXIVAT"].includes(e.estat) || e.actiu;
  const formatsExportats = Array.from(new Set(e.completades.map((x) => x.format))) as FormatClip[];
  const vertical = clip.formatActiu !== "16:9";
  const pleData = clip.ple.dataPle ? formatDataPle(clip.ple.dataPle, { month: "long", year: "numeric" }) : null;
  const pleNom = clip.ple.titol || (pleData ? `Ple de ${pleData}` : "Ple");

  /** Cancel·la la preparació del clip o els renders en curs */
  async function cancella() {
    try {
      if (e.estat === "RENDERITZANT") await Promise.all(e.renders.map((x) => eliminarExport.mutateAsync({ id: clip.id, expId: x.id })));
      else await accio.mutateAsync({ id: clip.id, accio: "cancellar" });
      toastOk("Feina cancel·lada");
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut cancel·lar");
    }
  }

  async function fesAccio(a: "reintentar" | "cancellar" | "restaurar" | "duplicar", ok: string) {
    try {
      await accio.mutateAsync({ id: clip.id, accio: a });
      toastOk(ok);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut fer l'acció");
    }
  }

  async function esborra() {
    try {
      await eliminar.mutateAsync(clip.id);
      toastOk("Clip eliminat");
      setConfirma(false);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar");
    }
  }

  const descarregues: ItemMenu[] = e.completades
    .filter((x) => x.descarregaUrl)
    .map((x) => ({
      id: x.id,
      label: `${x.format} · ${x.amplada ?? FORMATS[x.format].w}×${x.alcada ?? FORMATS[x.format].h}${x.mida ? ` · ${formatMida(x.mida)}` : ""}`,
      hint: x.desactualitzada ? "Desactualitzada: hi ha canvis posteriors" : FORMATS[x.format].us,
      icon: <Download size={14} />,
      onSelect: () => descarregaUrl(x.descarregaUrl!, x.nomFitxer),
    }));

  const menu: ItemMenu[] = [
    { id: "obre", label: "Obre a l'editor", icon: <SquarePen size={14} />, href: editorHref, disabled: !obrible },
    ...(potEditar ? [{ id: "dup", label: "Duplica", icon: <Copy size={14} />, onSelect: () => fesAccio("duplicar", "Clip duplicat") }] : []),
    { id: "ple", label: "Veure al ple", icon: <ExternalLink size={14} />, href: pleHref },
    {
      id: "yt",
      label: "Copia l'enllaç al moment",
      hint: "Enllaç de YouTube a l'inici del clip",
      icon: <Copy size={14} />,
      onSelect: async () => ((await copiaText(enllacYoutube(clip.ple.youtubeId, clip.tallInici))) ? toastOk("Enllaç copiat") : toastError("No s'ha pogut copiar")),
    },
    ...(potEditar && e.actiu ? [{ id: "cancel", label: "Cancel·la", icon: <Ban size={14} />, onSelect: cancella }] : []),
    ...(potEditar && clip.estat === "ARXIVAT" ? [{ id: "rest", label: "Restaura", hint: "Torna a descarregar el vídeo", icon: <Archive size={14} />, onSelect: () => fesAccio("restaurar", "Restaurant el clip") }] : []),
    ...(potEditar ? [{ id: "del", label: "Elimina", icon: <Trash2 size={14} />, tone: "danger" as const, separat: true, onSelect: () => setConfirma(true) }] : []),
  ];

  let principal: React.ReactNode = null;
  if (e.estat === "LLEST" && potEditar) {
    principal = (
      <Link href={editorHref} className="inline-flex items-center justify-center gap-5 h-[32px] sm:h-[28px] px-12 rounded-small bg-brand text-white text-[12px] font-semibold shadow-sm hover:bg-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
        <Scissors size={13} aria-hidden /> Edita
      </Link>
    );
  } else if (e.estat === "EXPORTAT" && descarregues.length === 1) {
    const x = e.completades.find((c) => c.descarregaUrl)!;
    principal = (
      <ActionButton variant="secondary" size="sm" className="h-[32px] sm:h-[28px]" onClick={() => descarregaUrl(x.descarregaUrl!, x.nomFitxer)}>
        <Download size={13} aria-hidden /> Descarrega
      </ActionButton>
    );
  } else if (e.estat === "EXPORTAT" && descarregues.length > 1) {
    principal = (
      <MenuAccions
        label={`Descarrega ${titol}`}
        titol="Descarrega"
        items={descarregues}
        width={280}
        triggerClassName="inline-flex items-center justify-center gap-5 h-[32px] sm:h-[28px] px-10 rounded-small bg-surface text-text-primary border border-border shadow-sm hover:border-slate-300 hover:bg-slate-50 text-[12px] font-semibold"
      >
        <Download size={13} aria-hidden /> Descarrega
      </MenuAccions>
    );
  } else if (e.actiu && potEditar) {
    principal = (
      <ActionButton variant="ghost" size="sm" className="h-[32px] sm:h-[28px]" loading={accio.isPending || eliminarExport.isPending} onClick={cancella}>
        <Ban size={13} aria-hidden /> Cancel·la
      </ActionButton>
    );
  } else if ((e.estat === "ERROR" || e.estat === "ERROR_EXPORT") && potEditar) {
    principal = (
      <ActionButton variant="secondary" size="sm" className="h-[32px] sm:h-[28px]" loading={accio.isPending} onClick={() => fesAccio("reintentar", "Ho tornem a provar")}>
        <RotateCcw size={13} aria-hidden /> Torna-ho a provar
      </ActionButton>
    );
  }

  return (
    <li
      className={`group relative flex gap-12 p-12 sm:p-14 rounded-card border bg-surface shadow-card transition-all ${
        e.estat === "ERROR" || e.estat === "ERROR_EXPORT" ? "border-red-200" : "border-border hover:border-slate-300 hover:shadow-card-hover"
      } ${eliminar.isPending ? "opacity-50" : ""}`}
    >
      <Link href={obrible ? editorHref : pleHref} tabIndex={-1} aria-hidden className="shrink-0 w-[96px] sm:w-[144px] self-start">
        <MiniaturaClip posterUrl={clip.posterUrl} youtubeId={clip.ple.youtubeId} className="rounded-small">
          <span className="absolute bottom-4 right-4 px-4 py-[1px] rounded-[4px] bg-slate-900/80 text-white text-[10px] font-semibold tabular-nums">
            {formatDurada(clip.duradaSegons)}
          </span>
          {vertical && !e.actiu && (
            <span
              className="absolute inset-y-4 left-1/2 -translate-x-1/2 ring-1 ring-white/80 rounded-[2px]"
              style={{ aspectRatio: `${FORMATS[clip.formatActiu].w} / ${FORMATS[clip.formatActiu].h}` }}
            />
          )}
          {e.actiu && (
            <span className="absolute inset-0 bg-slate-900/25 flex items-center justify-center">
              {e.estat !== "PENDENT" && <span className="text-white text-[12px] font-semibold tabular-nums drop-shadow">{Math.round(e.progres)}%</span>}
            </span>
          )}
        </MiniaturaClip>
      </Link>

      <div className="flex-1 min-w-0 flex flex-col gap-6">
        <div className="flex items-start gap-8">
          <div className="flex-1 min-w-0">
            {obrible ? (
              <Link
                href={editorHref}
                className="text-[13px] sm:text-[14px] font-semibold leading-snug text-text-primary hover:text-brand line-clamp-2 sm:line-clamp-1 break-words rounded-[4px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand/40"
              >
                {titol}
              </Link>
            ) : (
              <p className="text-[13px] sm:text-[14px] font-semibold leading-snug text-text-primary line-clamp-2 sm:line-clamp-1 break-words">{titol}</p>
            )}
            <p className="text-[12px] text-text-tertiary mt-2 truncate">
              <span className="hidden sm:inline">{pleNom} · </span>
              <Link href={pleHref} className="tabular-nums hover:text-brand" title="Obre el ple en aquest moment">
                {formatTempsPrecis(clip.tallInici)} – {formatTempsPrecis(clip.tallFi)}
              </Link>
              {clip.regidor?.grup && <span> · {clip.regidor.grup.sigles || clip.regidor.grup.nom}</span>}
            </p>
          </div>
          <ClipEstatBadge estat={e.estat} className="hidden sm:inline-flex shrink-0" />
        </div>

        {(formatsExportats.length > 0 || e.desactualitzat || clip.autor) && (
          <div className="flex flex-wrap items-center gap-6 text-[11px] text-text-tertiary">
            {formatsExportats.map((f) => (
              <XipFormat key={f} format={f} />
            ))}
            {e.desactualitzat && <CanvisSenseExportar />}
            {clip.autor && (
              <span className="hidden sm:inline">
                creat per {clip.autor.name.split(" ")[0]} {tempsRelatiu(clip.createdAt)}
              </span>
            )}
          </div>
        )}

        {e.actiu && (
          <div className="space-y-4">
            <div className="flex items-center gap-8 text-[12px]">
              <span className="flex-1 min-w-0 truncate text-text-secondary">
                {e.fase || "Processant…"}
                <span className="text-text-tertiary"> · actualitzat {tempsRelatiu(clip.updatedAt)}</span>
              </span>
              {e.estat !== "PENDENT" && <span className="tabular-nums font-semibold text-text-primary">{Math.round(e.progres)}%</span>}
            </div>
            <BarraProgres value={e.progres} label={`Progrés de ${titol}`} barCls={e.meta.bar} indeterminate={e.estat === "PENDENT"} />
          </div>
        )}

        {e.error && <p className="text-[12px] text-red-700 bg-red-50 border border-red-100 rounded-small px-8 py-5 leading-relaxed line-clamp-3">{e.error}</p>}
        {clip.estat === "CANCELLAT" && <p className="text-[12px] text-text-tertiary">La preparació es va cancel·lar.</p>}
        {clip.estat === "ARXIVAT" && <p className="text-[12px] text-text-tertiary">El vídeo d&apos;origen s&apos;ha esborrat per espai. L&apos;edició es conserva: restaura&apos;l per continuar.</p>}

        {/* flex-wrap: a 390 px la insígnia d'error + «Torna-ho a provar» + menú no hi cabien en una línia */}
        <div className="flex flex-wrap items-center justify-end gap-6 mt-auto pt-2">
          <ClipEstatBadge estat={e.estat} className="sm:hidden mr-auto" />
          <div className="flex items-center gap-6 ml-auto">
            {principal}
            <MenuAccions label={`Accions de ${titol}`} titol={titol} items={menu} size={32} />
          </div>
        </div>
      </div>

      <ConfirmaDialog
        open={confirma}
        title="Eliminar el clip?"
        text={
          <>
            S&apos;eliminarà «{titol}». Els fitxers exportats també s&apos;esborraran.
          </>
        }
        loading={eliminar.isPending}
        onConfirm={esborra}
        onClose={() => setConfirma(false)}
      />
    </li>
  );
}
