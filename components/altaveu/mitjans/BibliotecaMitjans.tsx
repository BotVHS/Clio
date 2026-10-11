"use client";

/**
 * Biblioteca de mitjans d'Altaveu (/altaveu/mitjans; docs/altaveu/v2-pla.md
 * §3.1 i §11.3): taula dins d'un sol contenidor (files de 56 px), sprite en
 * passar per la miniatura, filtres per tipus, origen i ús, pujada i importació
 * (Plens, Parlament, Drive, YouTube) i «Nou projecte amb aquests».
 * Direcció visual: docs/altaveu/revisio-ui.md §2.6 i §3.3.
 * v3 (F7, P6): carpetes, col·leccions i etiquetes (./Organitzacio.tsx).
 */

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Upload } from "lucide-react";
import type { CrearProjecteResponse, RecursResum } from "@/lib/altaveu/api";
import { recursActiu } from "@/lib/altaveu/base";
import { ActionButton, Modal, SearchInput } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { useAmbitAltaveu, usePotAltaveu, useRutaAltaveu } from "../AltaveuApp";
import { ConfirmaDialog, EstatPunt, MenuFila, PestanyesFiltre, formatFa, formatMida, type ItemMenu } from "../exportacions/comuns";
import { altaveuFetch, estatRecurs, etiquetaOrigen, etiquetaTipus, missatgeError, useMutacionsRecursos, useRecursos, type FiltresRecursos } from "./api";
import { MiniaturaRecurs, durada, iniciaDrag } from "./comuns";
import { PestanyaDrive, PestanyaParlament, PestanyaPlens } from "./PestanyesFonts";
import { PujadaRecursos } from "./PujadaRecursos";
import { SelectorYoutube } from "./SelectorYoutube";
import { BarraOrganitzacio, EditorOrganitzacio, passaFiltre, useOrganitzacio, type FiltreOrganitzacio } from "./Organitzacio";

type FiltreTipus = "tots" | "VIDEO" | "AUDIO" | "IMATGE";
type Importa = "pujar" | "plens" | "parlament" | "drive" | "youtube";

const selectCls = "h-[32px] max-w-full rounded-small border border-border bg-surface px-8 text-[12px] text-text-primary hover:border-slate-300 focus:outline-none focus:border-brand/60";

const ORIGENS = ["PLE_MUNICIPAL", "PLE_PARLAMENT", "DRIVE", "PUJADA", "YOUTUBE", "GRAVACIO", "BIBLIOTECA"];

function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

export function BibliotecaMitjans() {
  const ambitApp = useAmbitAltaveu();
  const pot = usePotAltaveu();
  const ruta = useRutaAltaveu();
  const router = useRouter();
  const { toast, error: toastError } = useToast();
  const espaiSlug = ambitApp.espai?.slug ?? null;

  const [tipus, setTipus] = useState<FiltreTipus>("tots");
  const [origen, setOrigen] = useState("");
  const [us, setUs] = useState<"" | "usats" | "lliures">("");
  const [ambit, setAmbit] = useState("");
  const [q, setQ] = useState("");
  const qd = useDebounced(q.trim());
  const [importa, setImporta] = useState<Importa | null>(null);
  const [seleccio, setSeleccio] = useState<Set<string>>(new Set());
  const [eliminant, setEliminant] = useState<RecursResum | null>(null);
  const [reanomenant, setReanomenant] = useState<{ id: string; nom: string } | null>(null);
  const [creant, setCreant] = useState(false);
  // v3 (F7): carpetes, col·leccions i etiquetes
  const organitzacio = useOrganitzacio(espaiSlug);
  const [filtreOrg, setFiltreOrg] = useState<FiltreOrganitzacio>({ carpeta: null, etiqueta: null });
  const [organitzant, setOrganitzant] = useState<string[] | null>(null);

  const filtres: FiltresRecursos = {
    ambit: espaiSlug ? `mun:${espaiSlug}` : ambit || undefined,
    tipus: tipus === "tots" ? undefined : tipus,
    origen: origen || undefined,
    us: us || undefined,
    q: qd || undefined,
    limit: 100,
  };
  const { data, isLoading, isError, error, refetch } = useRecursos(filtres);
  const { accio, desar, eliminar } = useMutacionsRecursos();
  const recursos = useMemo(() => (data?.recursos ?? []).filter((r) => passaFiltre(organitzacio.org, r.id, filtreOrg)), [data, organitzacio.org, filtreOrg]);
  const actius = recursos.filter((r) => recursActiu(r.estat));
  const pctActius = actius.length ? Math.round(actius.reduce((s, r) => s + (r.progres || 0), 0) / actius.length) : 0;
  const triats = recursos.filter((r) => seleccio.has(r.id));

  function commuta(id: string) {
    setSeleccio((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async function nouProjecte(ids: string[]) {
    if (!ids.length || creant) return;
    setCreant(true);
    try {
      const espais = new Set(recursos.filter((r) => ids.includes(r.id)).map((r) => r.ambit?.slug).filter(Boolean));
      if (espais.size > 1) throw new Error("No es poden barrejar mitjans de dos municipis en un mateix projecte");
      const slug = espaiSlug ?? (espais.size ? Array.from(espais)[0] : undefined);
      const r = await altaveuFetch<CrearProjecteResponse>("/api/altaveu/projectes", {
        method: "POST",
        body: JSON.stringify({ des: { recursos: ids }, ...(slug ? { espaiSlug: slug } : {}) }),
      });
      router.push(ruta(`/p/${r.projecte.id}`));
    } catch (e) {
      toastError(missatgeError(e, "No s'ha pogut crear el projecte"));
    } finally {
      setCreant(false);
    }
  }

  const compte = useMemo(() => {
    const c: Record<FiltreTipus, number> = { tots: recursos.length, VIDEO: 0, AUDIO: 0, IMATGE: 0 };
    for (const r of recursos) c[r.tipus]++;
    return c;
  }, [recursos]);

  function items(r: RecursResum): ItemMenu[] {
    const out: ItemMenu[] = [];
    if (r.estat === "LLEST" || recursActiu(r.estat)) out.push({ label: "Nou projecte", onClick: () => nouProjecte([r.id]) });
    if (r.origenTipus !== "BIBLIOTECA") out.push({ label: "Reanomena", onClick: () => setReanomenant({ id: r.id, nom: r.nom }) });
    if (r.origenTipus !== "BIBLIOTECA" && pot.crear) out.push({ label: "Etiquetes i carpetes…", onClick: () => setOrganitzant([r.id]) });
    if (r.estat === "ERROR" || r.estat === "CANCELLAT") out.push({ label: "Torna-ho a provar", onClick: () => accio.mutate({ id: r.id, accio: "reintentar" }, { onError: (e) => toastError(missatgeError(e)) }) });
    if (recursActiu(r.estat)) out.push({ label: "Cancel·la", onClick: () => accio.mutate({ id: r.id, accio: "cancellar" }, { onError: (e) => toastError(missatgeError(e)) }) });
    if (r.estat === "ARXIVAT") out.push({ label: "Restaura", onClick: () => accio.mutate({ id: r.id, accio: "restaurar" }, { onError: (e) => toastError(missatgeError(e)) }) });
    if (r.origenTipus !== "BIBLIOTECA") out.push({ label: "Elimina", perill: true, disabled: r.usos > 0, onClick: () => setEliminant(r) });
    return out;
  }

  const importaTitol: Record<Importa, string> = { pujar: "Puja fitxers", plens: "Importa d'un ple", parlament: "Importa del Parlament", drive: "Importa del Drive", youtube: "Importa de YouTube" };

  return (
    <div className="space-y-12">
      {/* Barra: filtres de tipus + accions */}
      <div className="flex flex-wrap items-center gap-x-16 gap-y-8 min-h-[32px]">
        <PestanyesFiltre<FiltreTipus>
          label="Tipus de mitjà"
          valor={tipus}
          onChange={setTipus}
          opcions={[
            { id: "tots", label: "Tots", n: tipus === "tots" ? compte.tots : undefined },
            { id: "VIDEO", label: "Vídeo", n: tipus === "tots" ? compte.VIDEO : undefined },
            { id: "AUDIO", label: "Àudio", n: tipus === "tots" ? compte.AUDIO : undefined },
            { id: "IMATGE", label: "Imatge", n: tipus === "tots" ? compte.IMATGE : undefined },
          ]}
        />
        {actius.length > 0 && (
          <span className="flex items-center gap-6 font-mono tabular-nums text-[11px] text-text-secondary" aria-live="polite">
            {actius.length} en curs · {pctActius} %
            <span className="w-[80px] h-[2px] bg-slate-100">
              <span className="block h-full bg-brand" style={{ width: `${pctActius}%` }} />
            </span>
          </span>
        )}
        {pot.crear && (
          <div className="ml-auto flex items-center gap-8">
            <ActionButton variant="secondary" size="bar" onClick={() => setImporta("pujar")}>
              <Upload size={13} aria-hidden /> Puja
            </ActionButton>
            <select value="" onChange={(e) => e.target.value && setImporta(e.target.value as Importa)} aria-label="Importa" className={selectCls}>
              <option value="">Importa…</option>
              <option value="plens">D&apos;un ple</option>
              {!espaiSlug && <option value="parlament">Del Parlament</option>}
              {!espaiSlug && <option value="drive">Del Drive</option>}
              {pot.youtube && <option value="youtube">De YouTube</option>}
            </select>
          </div>
        )}
      </div>

      {/* v3 (F7): carpetes, col·leccions i etiquetes */}
      <BarraOrganitzacio org={organitzacio.org} filtre={filtreOrg} onFiltre={setFiltreOrg} onCrea={organitzacio.creaCarpeta} onElimina={organitzacio.eliminaCarpeta} pot={pot.crear} />

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-8">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca mitjans" className="w-full sm:w-[240px]" />
        <select value={origen} onChange={(e) => setOrigen(e.target.value)} aria-label="Origen" className={`${selectCls} flex-1 min-w-[132px] sm:flex-none`}>
          <option value="">Tots els orígens</option>
          {ORIGENS.map((o) => (
            <option key={o} value={o}>
              {etiquetaOrigen(o)}
            </option>
          ))}
        </select>
        <select value={us} onChange={(e) => setUs(e.target.value as typeof us)} aria-label="Ús" className={`${selectCls} flex-1 min-w-[132px] sm:flex-none`}>
          <option value="">Usats i sense usar</option>
          <option value="usats">En algun projecte</option>
          <option value="lliures">Sense usar</option>
        </select>
        {!espaiSlug && (
          <select value={ambit} onChange={(e) => setAmbit(e.target.value)} aria-label="Àmbit" className={`${selectCls} flex-1 min-w-[132px] sm:flex-none`}>
            <option value="">Tots els àmbits</option>
            <option value="meus">Els meus</option>
            <option value="organitzacio">Organització</option>
          </select>
        )}
        {triats.length > 0 && (
          <div className="ml-auto flex items-center gap-8">
            <span className="text-[12px] text-text-secondary font-mono tabular-nums">{triats.length}</span>
            <ActionButton variant="ghost" size="bar" onClick={() => setSeleccio(new Set())}>
              Desfés la selecció
            </ActionButton>
            {pot.crear && (
              <ActionButton variant="secondary" size="bar" onClick={() => setOrganitzant(triats.map((r) => r.id))}>
                Organitza
              </ActionButton>
            )}
            <ActionButton size="bar" loading={creant} onClick={() => nouProjecte(triats.map((r) => r.id))}>
              <Plus size={13} aria-hidden /> Nou projecte amb aquests
            </ActionButton>
          </div>
        )}
      </div>

      {/* Taula */}
      <div className="bg-surface border border-border rounded-card overflow-hidden">
        {isLoading ? (
          <p className="px-12 py-16 text-[13px] text-text-secondary">Carregant…</p>
        ) : isError ? (
          <div className="px-12 py-16 text-[13px]">
            <span className="text-red-700">{missatgeError(error, "No s'han pogut carregar els mitjans")}</span>{" "}
            <button type="button" onClick={() => refetch()} className="font-medium text-brand hover:underline">
              Torna-ho a provar
            </button>
          </div>
        ) : !recursos.length ? (
          <div className="px-12 py-16">
            <p className="text-[13px] font-medium text-text-primary">{qd || origen || us || tipus !== "tots" ? "Cap mitjà amb aquests filtres." : "Encara no hi ha mitjans."}</p>
            {!qd && pot.crear && <p className="mt-2 text-[12px] text-text-secondary">Puja vídeos, àudios o imatges, o importa&apos;ls d&apos;un ple, del Parlament o del Drive.</p>}
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {recursos.map((r) => (
              <Fila
                key={r.id}
                r={r}
                triat={seleccio.has(r.id)}
                onCommuta={() => commuta(r.id)}
                items={items(r)}
                etiquetes={organitzacio.org.recursos[r.id]?.etiquetes ?? []}
                reanomenant={reanomenant?.id === r.id ? reanomenant.nom : null}
                onReanomena={(nom) => setReanomenant(nom === null ? null : { id: r.id, nom })}
                onDesaNom={() => {
                  const nom = reanomenant?.nom.trim();
                  setReanomenant(null);
                  if (nom && nom !== r.nom) desar.mutate({ id: r.id, nom }, { onError: (e) => toastError(missatgeError(e)) });
                }}
                onReintenta={() => accio.mutate({ id: r.id, accio: "reintentar" }, { onError: (e) => toastError(missatgeError(e)) })}
              />
            ))}
          </ul>
        )}
      </div>

      <Modal open={!!importa} onClose={() => setImporta(null)} title={importa ? importaTitol[importa] : ""} width={importa === "pujar" || importa === "youtube" ? 480 : 560}>
        <div className={importa === "plens" || importa === "parlament" || importa === "drive" ? "max-h-[60vh] overflow-y-auto -mx-4 border border-border rounded-small" : ""}>
          {importa === "pujar" && <PujadaRecursos tema="clar" espaiSlug={espaiSlug} onPujat={() => refetch()} />}
          {importa === "youtube" && <SelectorYoutube tema="clar" espaiSlug={espaiSlug} onCreat={() => (toast("Afegit als mitjans", "success"), setImporta(null))} />}
          {importa === "plens" && <PestanyaPlens tema="clar" espaiSlug={espaiSlug} />}
          {importa === "parlament" && <PestanyaParlament tema="clar" />}
          {importa === "drive" && <PestanyaDrive tema="clar" />}
        </div>
      </Modal>

      {organitzant && <EditorOrganitzacio ids={organitzant} org={organitzacio.org} onTanca={() => setOrganitzant(null)} onDesa={organitzacio.desaRecurs} onAfegeixA={organitzacio.afegeixA} />}

      <ConfirmaDialog
        open={!!eliminant}
        title="Vols eliminar aquest mitjà?"
        text={eliminant ? `«${eliminant.nom}» s'esborrarà del servidor.` : undefined}
        loading={eliminar.isPending}
        onClose={() => setEliminant(null)}
        onConfirm={() =>
          eliminant &&
          eliminar.mutate(eliminant.id, {
            onSuccess: () => setEliminant(null),
            onError: (e) => (toastError(missatgeError(e, "No s'ha pogut eliminar")), setEliminant(null)),
          })
        }
      />
    </div>
  );
}

function Fila({
  r,
  triat,
  onCommuta,
  items,
  etiquetes,
  reanomenant,
  onReanomena,
  onDesaNom,
  onReintenta,
}: {
  r: RecursResum;
  triat: boolean;
  onCommuta: () => void;
  items: ItemMenu[];
  etiquetes: string[];
  reanomenant: string | null;
  onReanomena: (nom: string | null) => void;
  onDesaNom: () => void;
  onReintenta: () => void;
}) {
  const e = estatRecurs(r);
  const meta = [etiquetaTipus(r.tipus), etiquetaOrigen(r.origenTipus), r.ambit?.nom, r.usos ? `${r.usos} ${r.usos === 1 ? "projecte" : "projectes"}` : null].filter(Boolean).join(" · ");
  return (
    <li
      draggable={r.estat !== "ERROR"}
      onDragStart={(ev) => iniciaDrag(ev, { recursId: r.id, tipus: r.tipus, durada: r.durada, nom: r.nom })}
      className={`group grid grid-cols-[20px_64px_minmax(0,1fr)_auto_32px] lg:grid-cols-[20px_64px_minmax(0,1fr)_64px_72px_200px_72px_32px] items-center gap-x-12 min-h-[56px] px-12 py-6 hover:bg-background ${triat ? "bg-brand-light/40" : ""}`}
    >
      <button
        type="button"
        role="checkbox"
        aria-checked={triat}
        aria-label={`Selecciona «${r.nom}»`}
        onClick={onCommuta}
        className={`w-[16px] h-[16px] rounded-[3px] border flex items-center justify-center ${triat ? "bg-brand border-brand text-white" : "border-slate-300 bg-surface"} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40`}
      >
        {triat && <Check size={11} strokeWidth={3} aria-hidden />}
      </button>
      <MiniaturaRecurs r={r} tema="clar" className="w-[64px]" />
      <span className="min-w-0">
        {reanomenant !== null ? (
          <input
            autoFocus
            value={reanomenant}
            onChange={(ev) => onReanomena(ev.target.value)}
            onBlur={onDesaNom}
            onKeyDown={(ev) => {
              if (ev.key === "Enter") onDesaNom();
              if (ev.key === "Escape") onReanomena(null);
            }}
            maxLength={200}
            aria-label="Nom del mitjà"
            className="w-full h-[28px] px-6 rounded-[4px] border border-brand/60 text-[13px] focus:outline-none"
          />
        ) : (
          <span className="block truncate text-[13px] font-medium text-text-primary" title={r.nom}>
            {r.nom}
          </span>
        )}
        <span className="block truncate text-[12px] text-text-tertiary">
          {meta}
          {etiquetes.length > 0 && <span className="ml-6 text-brand">{etiquetes.map((t) => `#${t}`).join(" ")}</span>}
        </span>
        {(e.nivell !== "neutre" || e.error) && (
          <span className="lg:hidden block mt-2">
            <EstatPunt estat={e} ambBarra={false} onReintenta={onReintenta} />
          </span>
        )}
      </span>
      <span className="hidden lg:block font-mono tabular-nums text-[12px] text-text-secondary text-right">{r.tipus !== "IMATGE" ? durada(r.durada) : r.amplada ? `${r.amplada}×${r.alcada}` : ""}</span>
      <span className="hidden lg:block font-mono tabular-nums text-[12px] text-text-secondary text-right">{formatMida(r.mida)}</span>
      <span className="hidden lg:block min-w-0">{(e.text || e.error) && <EstatPunt estat={e} onReintenta={onReintenta} />}</span>
      <span className="hidden lg:block text-[12px] text-text-tertiary text-right" title={r.propietari ? `Afegit per ${r.propietari.name}` : undefined}>
        {formatFa(r.createdAt)}
      </span>
      <span className="lg:hidden font-mono tabular-nums text-[12px] text-text-secondary">{r.tipus !== "IMATGE" ? durada(r.durada) : ""}</span>
      <MenuFila items={items} />
    </li>
  );
}
