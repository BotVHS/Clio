"use client";

/**
 * Pestanyes de fonts de Mitjans: Plens municipals, Parlament i Drive
 * (docs/altaveu/v2-pla.md §11.1). Cada element s'arrossega a la línia de temps
 * (`application/x-altaveu-recurs` amb `crear`: l'editor crea el recurs en deixar-lo
 * anar) o s'afegeix al capçal amb «+» (es crea el recurs dins del projecte i es
 * crida `onAfegeix`).
 */

import { useEffect, useState } from "react";
import { ChevronLeft, Plus } from "lucide-react";
import type { OrigenRecursInput, RecursDetall } from "@/lib/altaveu/api";
import { AltaveuApiError, missatgeError, useFontDrive, useFontParlament, useFontParlamentVideo, useFontPle, useFontPlens, useMutacionsRecursos, type OnAfegeix } from "./api";
import { Buit, Cerca, TEMA, durada, hms, iniciaDrag, mida, type Tema } from "./comuns";
import type { DragRecurs } from "./tipus";

/** Marge al voltant d'un torn quan s'arrossega o s'afegeix (§11.1) */
const MARGE_TORN = 0.15;
const MAX_TALL = 600;

function useDebounced<T>(v: T, ms = 300): T {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

export interface PropsFont {
  tema: Tema;
  /** Projecte on s'afegeixen els recursos (null a la biblioteca) */
  projecteId?: string | null;
  /** Àmbit municipal (projecte o muntatge acotat) */
  espaiSlug?: string | null;
  onAfegeix?: (recurs: RecursDetall, on: OnAfegeix) => void;
}

/** Crea el recurs d'un origen i el passa a onAfegeix; un error es mostra en una línia. */
function useAfegeixOrigen({ projecteId, espaiSlug, onAfegeix }: PropsFont) {
  const { crear } = useMutacionsRecursos();
  const [pendent, setPendent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fet, setFet] = useState<string | null>(null);
  async function afegeix(clau: string, origen: OrigenRecursInput, on: Omit<OnAfegeix, "lloc">, lloc: OnAfegeix["lloc"] = "capcal") {
    setPendent(clau);
    setError(null);
    setFet(null);
    try {
      const r = await crear.mutateAsync({ origen, ...(projecteId ? { projecteId } : {}), ...(espaiSlug && origen.tipus !== "PLE_MUNICIPAL" && origen.tipus !== "PLE_PARLAMENT" ? { espaiSlug } : {}) });
      if (onAfegeix) onAfegeix(r.recurs, { lloc, ...on });
      else setFet(r.reutilitzat ? "Ja era als mitjans" : "Afegit als mitjans");
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut afegir"));
    } finally {
      setPendent(null);
    }
  }
  return { afegeix, pendent, error, fet };
}

function Missatges({ tema, error, fet }: { tema: Tema; error: string | null; fet: string | null }) {
  const t = TEMA[tema];
  if (!error && !fet) return null;
  return (
    <p role={error ? "alert" : "status"} className={`px-8 py-4 text-[11px] ${error ? t.error : t.text2}`}>
      {error ?? fet}
    </p>
  );
}

function BotoAfegeix({ tema, label, onClick, disabled }: { tema: Tema; label: string; onClick: (e: React.MouseEvent) => void; disabled?: boolean }) {
  const t = TEMA[tema];
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className={`${t.icona} ${t.focus} shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100`}>
      <Plus size={14} strokeWidth={1.75} />
    </button>
  );
}

function Capcalera({ tema, titol, meta, onTorna }: { tema: Tema; titol: string; meta?: string; onTorna: () => void }) {
  const t = TEMA[tema];
  return (
    <div className={`flex items-center gap-4 px-4 py-4 border-b ${t.linia}`}>
      <button type="button" onClick={onTorna} aria-label="Torna" title="Torna" className={`${t.icona} ${t.focus}`}>
        <ChevronLeft size={14} />
      </button>
      <span className="min-w-0">
        <span className={`block truncate text-[12px] font-medium ${t.text}`}>{titol}</span>
        {meta && <span className={`block font-mono tabular-nums text-[11px] ${t.text3}`}>{meta}</span>}
      </span>
    </div>
  );
}

function dataCurta(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("ca", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }).format(new Date(iso));
  } catch {
    return "";
  }
}

// ─── Plens municipals ─────────────────────────────────────────────────────────

export function PestanyaPlens(props: PropsFont) {
  const { tema, espaiSlug } = props;
  const t = TEMA[tema];
  const [q, setQ] = useState("");
  const qd = useDebounced(q.trim());
  const [ple, setPle] = useState<{ slug: string; pleId: string; titol: string } | null>(null);
  const llista = useFontPlens(espaiSlug, qd, !ple);
  const detall = useFontPle(ple?.slug ?? null, ple?.pleId ?? null);
  const { afegeix, pendent, error, fet } = useAfegeixOrigen(props);

  if (ple) {
    const torns = detall.data?.torns ?? [];
    return (
      <div>
        <Capcalera tema={tema} titol={ple.titol} meta={detall.data?.ple.durada ? durada(detall.data.ple.durada) : undefined} onTorna={() => setPle(null)} />
        <Missatges tema={tema} error={error} fet={fet} />
        {detall.isLoading ? (
          <Buit tema={tema}>Carregant la transcripció…</Buit>
        ) : detall.isError ? (
          <Buit tema={tema}>{missatgeError(detall.error, "No s'ha pogut carregar el ple")}</Buit>
        ) : !torns.length ? (
          <Buit tema={tema}>Aquest ple encara no està transcrit.</Buit>
        ) : (
          <ul className={`divide-y ${t.divisio}`}>
            {torns.map((x) => {
              const inici = Math.max(0, x.inici - MARGE_TORN);
              const fi = Math.min(x.fi + MARGE_TORN, inici + MAX_TALL);
              const origen: OrigenRecursInput = { tipus: "PLE_MUNICIPAL", slug: ple.slug, pleId: ple.pleId, inici, fi };
              const drag: DragRecurs = { recursId: null, tipus: "VIDEO", entrada: inici, sortida: fi, nom: x.nom, crear: origen };
              const clau = `t${x.idx}`;
              return (
                <li
                  key={x.idx}
                  draggable
                  onDragStart={(e) => iniciaDrag(e, drag)}
                  className={`group flex items-start gap-8 px-8 py-6 ${t.fila} cursor-grab active:cursor-grabbing`}
                  title="Arrossega el torn a la línia de temps"
                >
                  <span className="mt-[3px] w-[3px] self-stretch rounded-[1px] shrink-0" style={{ background: x.color ?? (tema === "fosc" ? "#5C5C5C" : "#CBD5E1") }} aria-hidden />
                  <span className="flex-1 min-w-0">
                    <span className="flex items-baseline gap-6 min-w-0">
                      <span className={`truncate text-[12px] ${t.text}`}>
                        {x.nom}
                        {x.grup && <span className={t.text3}> · {x.grup}</span>}
                      </span>
                      <span className={`ml-auto shrink-0 font-mono tabular-nums text-[11px] ${t.text3}`}>{hms(x.inici)}</span>
                    </span>
                    <span className={`block text-[11px] leading-snug line-clamp-2 ${t.text2}`}>{x.text}</span>
                  </span>
                  <BotoAfegeix
                    tema={tema}
                    label="Afegeix el torn al capçal"
                    disabled={!!pendent}
                    onClick={(e) => afegeix(clau, origen, { entrada: inici, sortida: fi }, e.shiftKey ? "final" : "capcal")}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  const plens = llista.data?.plens ?? [];
  return (
    <div>
      <div className="p-8">
        <Cerca tema={tema} valor={q} onChange={setQ} placeholder="Cerca plens" />
      </div>
      {llista.isLoading ? (
        <Buit tema={tema}>Carregant…</Buit>
      ) : llista.isError ? (
        <Buit tema={tema}>{missatgeError(llista.error, "No s'han pogut carregar els plens")}</Buit>
      ) : !plens.length ? (
        <Buit tema={tema}>{qd ? "Cap ple amb aquest text." : "No hi ha plens amb vídeo."}</Buit>
      ) : (
        <ul className={`divide-y ${t.divisio}`}>
          {plens.map((p) => (
            <li key={p.pleId}>
              <button type="button" onClick={() => setPle({ slug: p.slug, pleId: p.pleId, titol: p.titol ?? "Ple" })} className={`w-full flex items-center gap-8 px-8 py-6 text-left ${t.fila} ${t.focus}`}>
                <span className="flex-1 min-w-0">
                  <span className={`block truncate text-[12px] ${t.text}`}>{p.titol ?? "Ple"}</span>
                  <span className={`block text-[11px] ${t.text3}`}>{dataCurta(p.dataPle)}</span>
                </span>
                {p.durada != null && <span className={`shrink-0 font-mono tabular-nums text-[11px] ${t.text3}`}>{durada(p.durada)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Parlament ────────────────────────────────────────────────────────────────

export function PestanyaParlament(props: PropsFont) {
  const { tema } = props;
  const t = TEMA[tema];
  const [q, setQ] = useState("");
  const qd = useDebounced(q.trim());
  const [video, setVideo] = useState<{ slug: string; videoId: string; titol: string } | null>(null);
  const llista = useFontParlament(qd, !video);
  const detall = useFontParlamentVideo(video?.slug ?? null, video?.videoId ?? null);
  const { afegeix, pendent, error, fet } = useAfegeixOrigen(props);

  if (video) {
    const ints = detall.data?.intervencions ?? [];
    const disponible = detall.data?.video.disponible ?? true;
    return (
      <div>
        <Capcalera tema={tema} titol={video.titol} meta={detall.data?.video.durada ? durada(detall.data.video.durada) : undefined} onTorna={() => setVideo(null)} />
        <Missatges tema={tema} error={error} fet={fet} />
        {detall.isLoading ? (
          <Buit tema={tema}>Carregant…</Buit>
        ) : !disponible ? (
          <Buit tema={tema}>Aquest vídeo encara no s&apos;ha descarregat a Clio.</Buit>
        ) : !ints.length ? (
          <Buit tema={tema}>Sense intervencions indexades.</Buit>
        ) : (
          <ul className={`divide-y ${t.divisio}`}>
            {ints.map((x, i) => {
              const inici = Math.max(0, x.inici - MARGE_TORN);
              const fi = Math.min(Math.max(x.fi, x.inici + 1) + MARGE_TORN, inici + MAX_TALL);
              const origen: OrigenRecursInput = { tipus: "PLE_PARLAMENT", slug: video.slug, videoId: video.videoId, inici, fi };
              return (
                <li
                  key={`${x.inici}-${i}`}
                  draggable
                  onDragStart={(e) => iniciaDrag(e, { recursId: null, tipus: "VIDEO", entrada: inici, sortida: fi, nom: x.orador, crear: origen })}
                  className={`group flex items-center gap-8 px-8 py-6 ${t.fila} cursor-grab active:cursor-grabbing`}
                >
                  <span className="flex-1 min-w-0">
                    <span className={`block truncate text-[12px] ${t.text}`}>
                      {x.orador}
                      {x.grup && <span className={t.text3}> · {x.grup}</span>}
                    </span>
                    <span className={`block font-mono tabular-nums text-[11px] ${t.text3}`}>
                      {hms(x.inici)} · {durada(x.fi - x.inici)}
                      {x.tipus && <span className="font-sans"> · {x.tipus}</span>}
                    </span>
                  </span>
                  <BotoAfegeix tema={tema} label="Afegeix la intervenció al capçal" disabled={!!pendent} onClick={(e) => afegeix(`i${i}`, origen, { entrada: inici, sortida: fi }, e.shiftKey ? "final" : "capcal")} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  const videos = llista.data?.videos ?? [];
  return (
    <div>
      <div className="p-8">
        <Cerca tema={tema} valor={q} onChange={setQ} placeholder="Cerca sessions" />
      </div>
      {llista.isLoading ? (
        <Buit tema={tema}>Carregant…</Buit>
      ) : llista.isError ? (
        <Buit tema={tema}>{missatgeError(llista.error, "No s'han pogut carregar les sessions")}</Buit>
      ) : !videos.length ? (
        <Buit tema={tema}>{qd ? "Cap sessió amb aquest text." : "No hi ha vídeos del Parlament disponibles."}</Buit>
      ) : (
        <ul className={`divide-y ${t.divisio}`}>
          {videos.map((v) => (
            <li key={v.videoId}>
              <button
                type="button"
                onClick={() => setVideo({ slug: v.slug, videoId: v.videoId, titol: v.titol })}
                className={`w-full flex items-center gap-8 px-8 py-6 text-left ${t.fila} ${t.focus}`}
                title={v.disponible ? undefined : "Sense còpia local: encara no es pot importar"}
              >
                <span className="flex-1 min-w-0">
                  <span className={`block truncate text-[12px] ${v.disponible ? t.text : t.text3}`}>{v.titol}</span>
                  <span className={`block text-[11px] ${t.text3}`}>
                    {dataCurta(v.data)}
                    {!v.disponible && " · sense còpia local"}
                  </span>
                </span>
                {v.durada != null && <span className={`shrink-0 font-mono tabular-nums text-[11px] ${t.text3}`}>{durada(v.durada)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Drive ────────────────────────────────────────────────────────────────────

export function PestanyaDrive(props: PropsFont) {
  const { tema } = props;
  const t = TEMA[tema];
  const [q, setQ] = useState("");
  const qd = useDebounced(q.trim());
  const [tipus, setTipus] = useState<"" | "VIDEO" | "AUDIO" | "IMATGE">("");
  const llista = useFontDrive(qd, tipus || undefined);
  const { afegeix, pendent, error, fet } = useAfegeixOrigen(props);
  const fitxers = llista.data?.fitxers ?? [];
  const sensePermis = llista.error instanceof AltaveuApiError && llista.error.status === 403;

  return (
    <div>
      <div className="p-8 flex items-center gap-6">
        <Cerca tema={tema} valor={q} onChange={setQ} placeholder="Cerca al Drive" className="flex-1" />
        <select value={tipus} onChange={(e) => setTipus(e.target.value as typeof tipus)} aria-label="Tipus" className={`${t.camp} ${t.focus} w-auto`}>
          <option value="">Tot</option>
          <option value="VIDEO">Vídeo</option>
          <option value="AUDIO">Àudio</option>
          <option value="IMATGE">Imatge</option>
        </select>
      </div>
      <Missatges tema={tema} error={error} fet={fet} />
      {sensePermis ? (
        <Buit tema={tema}>No tens permís per importar fitxers del Drive.</Buit>
      ) : llista.isLoading ? (
        <Buit tema={tema}>Carregant…</Buit>
      ) : llista.isError ? (
        <Buit tema={tema}>{missatgeError(llista.error, "No s'ha pogut cercar al Drive")}</Buit>
      ) : !fitxers.length ? (
        <Buit tema={tema}>{qd ? "Cap fitxer amb aquest nom." : "Cap vídeo, àudio ni imatge al Drive."}</Buit>
      ) : (
        <ul className={`divide-y ${t.divisio}`}>
          {fitxers.map((f) => {
            const origen: OrigenRecursInput = { tipus: "DRIVE", nodeId: f.nodeId };
            return (
              <li
                key={f.nodeId}
                draggable
                onDragStart={(e) => iniciaDrag(e, { recursId: null, tipus: f.tipus, nom: f.nom, crear: origen })}
                onDoubleClick={() => !pendent && afegeix(f.nodeId, origen, {})}
                className={`group flex items-center gap-8 px-8 py-6 ${t.fila} cursor-grab active:cursor-grabbing`}
              >
                <span className="flex-1 min-w-0">
                  <span className={`block truncate text-[12px] ${t.text}`}>{f.nom}</span>
                  <span className={`block text-[11px] ${t.text3}`}>
                    {{ VIDEO: "Vídeo", AUDIO: "Àudio", IMATGE: "Imatge" }[f.tipus]}
                    {f.mida ? <span className="font-mono tabular-nums"> · {mida(f.mida)}</span> : null}
                  </span>
                </span>
                {pendent === f.nodeId && <span className={`text-[11px] ${t.text3}`}>Important…</span>}
                <BotoAfegeix tema={tema} label={props.onAfegeix ? "Afegeix al capçal" : "Afegeix als mitjans"} disabled={!!pendent} onClick={(e) => afegeix(f.nodeId, origen, {}, e.shiftKey ? "final" : "capcal")} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
