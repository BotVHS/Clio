"use client";

/**
 * Cua d'exportacions (abans «Cua» de la V1): renders en curs i fets, descàrrega,
 * compartir i subtítols. Taula de mitjans dins d'un sol contenidor, files de
 * 56 px, estat com a punt + text (docs/altaveu/revisio-ui.md §3.3).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, X } from "lucide-react";
import { exportActiu } from "@/lib/altaveu/base";
import { PRESETS_EXPORT } from "@/lib/altaveu/cataleg";
import { SearchInput } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useRutaAltaveu } from "../AltaveuApp";
import { useExportacioMutacions, useExportacions, type ExportCua } from "../useAltaveu";
import { Barra, ConfirmaDialog, EstatPunt, MenuFila, Miniatura, PestanyesFiltre, formatDurada, formatFa, formatMida, type ItemMenu } from "./comuns";
import { estatExport, type EstatVisual } from "./estats";
import { descarregaUrl, useCompartirVideo } from "./compartir";
import { DialegEnllacosRevisio } from "./EnllacosRevisio";

type Filtre = "totes" | "curs" | "fetes" | "errors";

function grup(e: EstatVisual): Exclude<Filtre, "totes"> {
  return e.nivell === "curs" ? "curs" : e.nivell === "error" ? "errors" : "fetes";
}

function titolExport(e: ExportCua): string {
  return e.projecte?.titol || e.nomFitxer.replace(/\.mp4$/, "");
}

export function CuaExportacions() {
  const { data, isLoading, isError, refetch, isFetching } = useExportacions();
  const [filtre, setFiltre] = useState<Filtre>("totes");
  const [q, setQ] = useState("");
  const llista = useMemo(() => (data?.exportacions ?? []).filter((e) => e.tipus !== "PREVISUALITZACIO").map((e) => ({ e, estat: estatExport(e) })), [data]);

  const compte = useMemo(() => {
    const c: Record<Filtre, number> = { totes: llista.length, curs: 0, fetes: 0, errors: 0 };
    for (const x of llista) c[grup(x.estat)]++;
    return c;
  }, [llista]);

  const visibles = useMemo(() => {
    const t = q.trim().toLowerCase();
    const ordre = (x: { estat: EstatVisual }) => (x.estat.nivell === "curs" ? 0 : x.estat.nivell === "error" ? 1 : 2);
    return llista
      .filter((x) => filtre === "totes" || grup(x.estat) === filtre)
      .filter((x) => !t || titolExport(x.e).toLowerCase().includes(t))
      .sort((a, b) => ordre(a) - ordre(b) || (a.e.posicioCua ?? 0) - (b.e.posicioCua ?? 0) || b.e.createdAt.localeCompare(a.e.createdAt));
  }, [llista, filtre, q]);

  // Agregat del que és en curs: «3 en curs · 52 %»
  const enCurs = llista.filter((x) => x.estat.nivell === "curs");
  const pct = enCurs.length ? Math.round(enCurs.reduce((s, x) => s + (x.estat.progres ?? 0), 0) / enCurs.length) : 0;

  // Anuncis accessibles dels canvis d'estat
  const anteriors = useRef(new Map<string, string>());
  const [anunci, setAnunci] = useState("");
  useEffect(() => {
    const msgs: string[] = [];
    for (const { e } of llista) {
      const prev = anteriors.current.get(e.id);
      if (prev && prev !== e.estat) {
        if (e.estat === "COMPLETAT") msgs.push(`Exportat: ${titolExport(e)}`);
        else if (e.estat === "ERROR") msgs.push(`Ha fallat l'exportació de ${titolExport(e)}`);
      }
      anteriors.current.set(e.id, e.estat);
    }
    if (msgs.length) setAnunci(msgs.join(". "));
  }, [llista]);

  return (
    <div className="max-w-[1180px] space-y-10">
      <p className="sr-only" aria-live="polite">
        {anunci}
      </p>
      <div className="flex flex-wrap items-center gap-x-16 gap-y-8 border-b border-border">
        <PestanyesFiltre
          label="Filtra per estat"
          valor={filtre}
          onChange={setFiltre}
          opcions={[
            { id: "totes", label: "Totes", n: compte.totes },
            { id: "curs", label: "En curs", n: compte.curs },
            { id: "fetes", label: "Exportades", n: compte.fetes },
            { id: "errors", label: "Errors", n: compte.errors, error: true },
          ]}
        />
        <div className="ml-auto flex items-center gap-12 pb-4">
          {enCurs.length > 0 && (
            <span className="hidden sm:flex items-center gap-8 font-mono tabular-nums text-[11px] text-text-secondary">
              {enCurs.length} en curs · {pct} %
              <Barra valor={pct} className="w-[80px]" />
            </span>
          )}
          <SearchInput wrapperClassName="w-full sm:w-[220px]" placeholder="Cerca" aria-label="Cerca exportacions" value={q} onChange={(ev) => setQ(ev.target.value)} />
        </div>
      </div>

      <div className="bg-surface border border-border rounded-card overflow-hidden">
        {isLoading ? (
          <ul aria-busy="true" aria-label="Carregant" className="divide-y divide-border">
            {[0, 1, 2].map((i) => (
              <li key={i} className="h-[56px] px-12 flex items-center gap-12">
                <span className="w-[64px] aspect-video rounded-[4px] bg-slate-100" />
                <span className="h-[12px] w-1/3 rounded-[2px] bg-slate-100" />
              </li>
            ))}
          </ul>
        ) : isError ? (
          <p role="alert" className="h-[56px] px-12 flex items-center gap-12 text-[13px] text-red-700">
            No s&apos;ha pogut carregar la cua.
            <button type="button" onClick={() => refetch()} disabled={isFetching} className="font-medium text-brand hover:underline">
              Torna-ho a provar
            </button>
          </p>
        ) : !llista.length ? (
          <Buida />
        ) : !visibles.length ? (
          <p className="h-[56px] px-12 flex items-center gap-8 text-[13px] text-text-secondary">
            Cap exportació amb aquests filtres.
            <button
              type="button"
              onClick={() => {
                setFiltre("totes");
                setQ("");
              }}
              className="font-medium text-brand hover:underline"
            >
              Treu els filtres
            </button>
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {visibles.map(({ e, estat }) => (
              <FilaExportacio key={e.id} e={e} estat={estat} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function Buida() {
  const ruta = useRutaAltaveu();
  return (
    <div className="px-16 py-20 space-y-8">
      <p className="text-[13px] font-medium text-text-primary">Encara no hi ha exportacions.</p>
      <p className="text-[12px] text-text-secondary">Exporta un projecte des de l&apos;editor.</p>
      <Link href={ruta()} className="inline-flex items-center h-[32px] px-12 rounded-small border border-border text-[13px] font-medium text-text-primary hover:bg-background">
        Obre els projectes
      </Link>
    </div>
  );
}

function FilaExportacio({ e, estat }: { e: ExportCua; estat: EstatVisual }) {
  const router = useRouter();
  const ruta = useRutaAltaveu();
  const { eliminar } = useExportacioMutacions();
  const { success, error: toastError } = useToast();
  const comparteix = useCompartirVideo();
  const [confirma, setConfirma] = useState(false);
  const [enllacos, setEnllacos] = useState(false);
  const preset = PRESETS_EXPORT[e.preset];
  const actiu = exportActiu(e.estat);
  const titol = titolExport(e);
  const href = ruta(`/p/${encodeURIComponent(e.projecteId)}`);
  const meta = [e.projecte?.ambit?.nom, e.format, preset?.nom].filter(Boolean).join(" · ");

  const descarrega = () => e.descarregaUrl && descarregaUrl(e.descarregaUrl, e.nomFitxer);
  const items: ItemMenu[] = [
    ...(e.descarregaUrl ? [{ label: "Descarrega", onClick: descarrega }] : []),
    ...(e.url && comparteix.suportat
      ? [
          {
            label: comparteix.estat === "llest" ? "Toca per compartir" : "Comparteix",
            onClick: () => void comparteix.comparteix(e.url!, e.nomFitxer, titol),
          },
        ]
      : []),
    ...(e.srtUrl ? [{ label: "Subtítols (SRT)", onClick: () => descarregaUrl(e.srtUrl!, e.nomFitxer.replace(/\.mp4$/, ".srt")) }] : []),
    ...(e.vttUrl ? [{ label: "Subtítols (VTT)", onClick: () => descarregaUrl(e.vttUrl!, e.nomFitxer.replace(/\.mp4$/, ".vtt")) }] : []),
    ...(e.capitolsUrl
      ? [
          {
            label: "Copia els capítols",
            onClick: async () => {
              try {
                const t = await fetch(e.capitolsUrl!).then((r) => r.text());
                await navigator.clipboard.writeText(t);
                success("Capítols copiats");
              } catch {
                toastError("No s'han pogut copiar");
              }
            },
          },
        ]
      : []),
    // v3 (G3/G6, P7): enllaços de revisió i manifest de procedència
    ...(e.url && e.tipus === "FINAL" ? [{ label: "Enllaç de revisió…", onClick: () => setEnllacos(true) }] : []),
    ...(e.manifestUrl ? [{ label: "Procedència (JSON)", onClick: () => descarregaUrl(`${e.manifestUrl}?descarrega=1`, e.nomFitxer.replace(/\.mp4$/, ".procedencia.json")) }] : []),
    { label: "Obre el projecte", onClick: () => router.push(href) },
    { label: actiu ? "Cancel·la" : "Elimina", onClick: () => setConfirma(true), perill: true },
  ];

  const onElimina = async () => {
    try {
      await eliminar.mutateAsync({ id: e.id, projecteId: e.projecteId });
      setConfirma(false);
    } catch (err) {
      toastError(err instanceof Error ? err.message : "No s'ha pogut eliminar");
    }
  };

  return (
    <li
      className="group relative cursor-pointer hover:bg-background focus-within:bg-background"
      onClick={() => router.push(href)}
    >
      {/* Escriptori: taula */}
      <div className="hidden lg:grid grid-cols-[64px_minmax(0,1fr)_64px_72px_220px_64px_64px] items-center gap-12 h-[56px] px-12">
        <Miniatura src={e.posterUrl ?? e.projecte?.posterUrl} durada={e.durada} />
        <div className="min-w-0">
          <Link href={href} onClick={(ev) => ev.stopPropagation()} className="block text-[13px] font-medium text-text-primary truncate focus-visible:outline-none focus-visible:underline">
            {titol}
          </Link>
          <p className="text-[12px] text-text-tertiary truncate">
            {meta}
            {e.desactualitzada && e.estat === "COMPLETAT" && <span title="Canvis posteriors a aquesta exportació"> · Modificat</span>}
          </p>
        </div>
        <span className="font-mono tabular-nums text-[12px] text-text-secondary">{formatDurada(e.durada)}</span>
        <span className="font-mono tabular-nums text-[12px] text-text-secondary">{formatMida(e.mida)}</span>
        <EstatPunt estat={estat} />
        <span className="font-mono tabular-nums text-[12px] text-text-tertiary" title={e.autor ? `Creat per ${e.autor.name}` : undefined}>
          {formatFa(e.completatAt ?? e.createdAt)}
        </span>
        <span className="flex items-center justify-end gap-2" onClick={(ev) => ev.stopPropagation()}>
          {e.descarregaUrl && (
            <button
              type="button"
              onClick={descarrega}
              title="Descarrega"
              aria-label="Descarrega"
              className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[4px] text-text-tertiary hover:text-text-primary hover:bg-surface opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <Download size={14} aria-hidden />
            </button>
          )}
          {actiu && (
            <button
              type="button"
              onClick={() => setConfirma(true)}
              title="Cancel·la"
              aria-label="Cancel·la"
              className="w-[28px] h-[28px] inline-flex items-center justify-center rounded-[4px] text-text-tertiary hover:text-text-primary hover:bg-surface opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            >
              <X size={14} aria-hidden />
            </button>
          )}
          <MenuFila items={items} />
        </span>
      </div>

      {/* Mòbil */}
      <div className="lg:hidden flex gap-10 min-h-[64px] px-12 py-10">
        <Miniatura src={e.posterUrl ?? e.projecte?.posterUrl} durada={e.durada} className="w-[56px] self-start" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-text-primary line-clamp-2">{titol}</p>
          <p className="flex items-center gap-6 text-[12px] text-text-tertiary min-w-0">
            <span className="truncate">{[e.format, formatDurada(e.durada)].join(" · ")}</span>
            <EstatPunt estat={estat} ambBarra={false} />
          </p>
        </div>
        <span onClick={(ev) => ev.stopPropagation()}>
          <MenuFila items={items} />
        </span>
        {estat.nivell === "curs" && <Barra valor={estat.progres} className="lg:hidden absolute left-0 right-0 bottom-0 w-full" />}
      </div>

      <span onClick={(ev) => ev.stopPropagation()}>
        {enllacos && <DialegEnllacosRevisio exportId={e.id} titol={titol} onTanca={() => setEnllacos(false)} />}
        <ConfirmaDialog
          open={confirma}
          title={actiu ? "Vols cancel·lar aquesta exportació?" : "Vols eliminar aquesta exportació?"}
          confirmLabel={actiu ? "Cancel·la l'exportació" : "Elimina"}
          loading={eliminar.isPending}
          onConfirm={onElimina}
          onClose={() => setConfirma(false)}
        />
      </span>
    </li>
  );
}
