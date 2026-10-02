"use client";

/**
 * Previsualització d'una proposta de correcció de la transcripció (fase
 * TRANSCRIPCIO): el resum de la IA, filtres per tipus i, agrupats per tipus,
 * cada canvi amb el diff paraula a paraula, el moment del vídeo i
 * l'atribució abans → després. Pot haver-hi centenars de correccions: cada
 * grup en mostra 50 i es poden carregar més.
 *
 * Contracte: CanviTranscripcio (lib/municipi-plens-correccions.ts).
 */

import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, AudioLines, Replace, Search, Split, TextCursorInput, UserRoundPen, X } from "lucide-react";
import {
  TIPUS_CORRECCIO_LABEL,
  type Correccio,
  type CorreccioTranscripcio,
  type TipusCorreccio,
} from "@/lib/municipi-plens-ia";
import type { CanviTranscripcio } from "@/lib/municipi-plens-correccions";
import { RegidorRef, TempsLink, etiquetaCls } from "./comu";

/** Ordre en què el servidor aplica les correccions. */
const ORDRE: TipusCorreccio[] = ["PARLANT", "SUBSTITUIR", "TEXT", "ATRIBUCIO", "DIVIDIR"];
const PAGINA = 50;

const TIPUS_ICON: Record<TipusCorreccio, typeof Replace> = {
  PARLANT: AudioLines,
  SUBSTITUIR: Replace,
  TEXT: TextCursorInput,
  ATRIBUCIO: UserRoundPen,
  DIVIDIR: Split,
};

/** Noms curts (singular, plural) per als xips i els recomptes. */
export const TIPUS_CORRECCIO_NOM: Record<TipusCorreccio, [string, string]> = {
  TEXT: ["text corregit", "textos corregits"],
  SUBSTITUIR: ["substitució", "substitucions"],
  ATRIBUCIO: ["torn reatribuït", "torns reatribuïts"],
  DIVIDIR: ["torn dividit", "torns dividits"],
  PARLANT: ["veu identificada", "veus identificades"],
};

export function esTipusCorreccio(t: string): t is TipusCorreccio {
  return (ORDRE as string[]).includes(t);
}

/** «4 substitucions» a partir d'una clau de recompte (minúscules) o d'un tipus. */
export function pluralCorreccio(n: number, clau: string): string {
  const t = clau.toUpperCase();
  if (!esTipusCorreccio(t)) return `${n} ${clau}`;
  const [s, p] = TIPUS_CORRECCIO_NOM[t];
  return `${n} ${n === 1 ? s : p}`;
}

// ─── Diff paraula a paraula ──────────────────────────────────────────────────

type Tros = { t: "eq" | "del" | "ins"; text: string };

/** Diff per paraules (LCS) amb retall de prefix i sufix comuns. Si és massa gran, abans/després sencers. */
export function diffParaules(a: string, b: string): Tros[] {
  const ta = a.split(/(\s+)/).filter(Boolean);
  const tb = b.split(/(\s+)/).filter(Boolean);
  let ini = 0;
  while (ini < ta.length && ini < tb.length && ta[ini] === tb[ini]) ini++;
  let fa = ta.length;
  let fb = tb.length;
  while (fa > ini && fb > ini && ta[fa - 1] === tb[fb - 1]) {
    fa--;
    fb--;
  }
  const out: Tros[] = [];
  const push = (t: Tros["t"], text: string) => {
    if (!text) return;
    const last = out[out.length - 1];
    if (last && last.t === t) last.text += text;
    else out.push({ t, text });
  };
  push("eq", ta.slice(0, ini).join(""));
  const xa = ta.slice(ini, fa);
  const xb = tb.slice(ini, fb);
  const n = xa.length;
  const m = xb.length;
  if (n * m > 400_000) {
    push("del", xa.join(""));
    push("ins", xb.join(""));
  } else if (n || m) {
    const w = m + 1;
    const dp = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * w + j] = xa[i] === xb[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (xa[i] === xb[j]) {
        push("eq", xa[i]);
        i++;
        j++;
      } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) push("del", xa[i++]);
      else push("ins", xb[j++]);
    }
    while (i < n) push("del", xa[i++]);
    while (j < m) push("ins", xb[j++]);
  }
  push("eq", ta.slice(fa).join(""));
  return out;
}

const delCls = "bg-red-50 text-red-700 line-through decoration-red-400 rounded-[3px] px-[1px]";
const insCls = "bg-emerald-50 text-emerald-800 no-underline font-medium rounded-[3px] px-[1px]";

function Diff({ abans, despres }: { abans: string; despres: string }) {
  const trossos = useMemo(() => diffParaules(abans, despres), [abans, despres]);
  return (
    <p className="text-[13px] text-text-primary leading-relaxed whitespace-pre-line break-words">
      {trossos.map((t, i) =>
        t.t === "eq" ? (
          <span key={i}>{t.text}</span>
        ) : t.t === "del" ? (
          <del key={i} className={delCls}>
            <span className="sr-only">Suprimit: </span>
            {t.text}
          </del>
        ) : (
          <ins key={i} className={insCls}>
            <span className="sr-only">Afegit: </span>
            {t.text}
          </ins>
        ),
      )}
    </p>
  );
}

// ─── Atribució ───────────────────────────────────────────────────────────────

/** "" = no identificat; null = segons la veu de la diarització. */
function Atribucio({ id, speaker }: { id: string | null | undefined; speaker?: string | null }) {
  if (id) return <RegidorRef id={id} size={20} />;
  const text = id === "" ? "No identificat" : speaker ? `Segons la veu (${speaker})` : "Segons la veu";
  return (
    <span className="inline-flex items-center gap-4 h-[22px] px-8 rounded-pill bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-600 whitespace-nowrap">
      {id === "" ? null : <AudioLines size={11} aria-hidden />}
      {text}
    </span>
  );
}

function CanviAtribucio({ abans, despres, speaker }: { abans: string | null; despres: string | null; speaker: string | null }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-6 min-w-0 max-w-full">
      <Atribucio id={abans} speaker={speaker} />
      <ArrowRight size={12} className="shrink-0 text-text-tertiary" aria-label="passa a" />
      <Atribucio id={despres} speaker={speaker} />
    </span>
  );
}

// ─── Files ───────────────────────────────────────────────────────────────────

interface Item {
  /** Índex dins de la llista de correccions (clau estable) */
  i: number;
  c: CanviTranscripcio;
  /** Correcció original (per a dades que la previsualització no porta, p. ex. regidorIdPrimer) */
  orig: Correccio | undefined;
}

function SegmentChip({ c, prefix }: { c: CanviTranscripcio; prefix?: string }) {
  if (c.segment == null && c.inici == null) return null;
  return (
    <span className="inline-flex items-center gap-4">
      {prefix && <span className="text-[11px] text-text-tertiary">{prefix}</span>}
      {c.segment != null && <span className="text-[11px] font-mono text-text-tertiary tabular-nums">#{c.segment}</span>}
      <TempsLink s={c.inici} />
    </span>
  );
}

function Motiu({ text }: { text: string | null }) {
  if (!text) return null;
  return <p className="text-[12px] text-text-tertiary leading-relaxed break-words">{text}</p>;
}

function AvisFila({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p className="flex items-start gap-6 text-[12px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-small px-8 py-6">
      <AlertTriangle size={12} className="mt-[2px] shrink-0" aria-hidden />
      <span className="min-w-0 break-words">{text}</span>
    </p>
  );
}

function Fila({ it }: { it: Item }) {
  const { c, orig } = it;
  const avisCls = c.avis ? "border-l-2 border-l-amber-400" : "";

  if (c.tipus === "SUBSTITUIR") {
    return (
      <li className={`px-12 py-10 space-y-6 ${avisCls}`}>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <span className="inline-flex flex-wrap items-center gap-6 text-[13px] min-w-0">
            <del className={delCls}>
              <span className="sr-only">Cerca: </span>
              {c.abans}
            </del>
            <ArrowRight size={12} className="shrink-0 text-text-tertiary" aria-label="per" />
            {c.despres ? (
              <ins className={insCls}>{c.despres}</ins>
            ) : (
              <span className="text-[12px] italic text-text-tertiary">(s&apos;elimina)</span>
            )}
          </span>
          <span className="text-[12px] text-text-secondary tabular-nums">
            · {c.afectats ?? 0} {c.afectats === 1 ? "segment" : "segments"}
          </span>
          {c.inici != null && (
            <span className="sm:ml-auto">
              <SegmentChip c={c} prefix="Primer cas" />
            </span>
          )}
        </div>
        <Motiu text={c.motiu} />
        <AvisFila text={c.avis} />
      </li>
    );
  }

  if (c.tipus === "PARLANT") {
    return (
      <li className={`px-12 py-10 space-y-6 ${avisCls}`}>
        <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
          <span className="inline-flex items-center gap-4 h-[22px] px-8 rounded-pill bg-background border border-border text-[11px] font-mono font-semibold text-text-secondary">
            <AudioLines size={11} aria-hidden /> {c.speaker}
          </span>
          <CanviAtribucio abans={c.abansRegidorId} despres={c.despresRegidorId} speaker={c.speaker} />
        </div>
        <Motiu text={c.motiu} />
        <AvisFila text={c.avis} />
      </li>
    );
  }

  const capcalera = (extra?: React.ReactNode) => (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-6">
      <SegmentChip c={c} />
      {extra}
    </div>
  );

  if (c.tipus === "TEXT") {
    return (
      <li className={`px-12 py-10 space-y-6 ${avisCls}`}>
        {capcalera(c.abans != null ? <Atribucio id={c.abansRegidorId} speaker={c.speaker} /> : null)}
        {c.abans != null && c.despres != null ? (
          <Diff abans={c.abans} despres={c.despres} />
        ) : c.despres ? (
          <p className="text-[13px] text-text-primary leading-relaxed break-words">{c.despres}</p>
        ) : null}
        <Motiu text={c.motiu} />
        <AvisFila text={c.avis} />
      </li>
    );
  }

  if (c.tipus === "ATRIBUCIO") {
    return (
      <li className={`px-12 py-10 space-y-6 ${avisCls}`}>
        {capcalera(<CanviAtribucio abans={c.abansRegidorId} despres={c.despresRegidorId} speaker={c.speaker} />)}
        {c.abans && <p className="text-[12px] text-text-secondary leading-relaxed line-clamp-3 break-words">«{c.abans}»</p>}
        <Motiu text={c.motiu} />
        <AvisFila text={c.avis} />
      </li>
    );
  }

  // DIVIDIR: `despres` = "primer\n— segon"
  const [primer, ...resta] = (c.despres ?? "").split("\n— ");
  const segon = resta.join("\n— ");
  const qPrimer = orig?.tipus === "DIVIDIR" && orig.regidorIdPrimer !== undefined ? orig.regidorIdPrimer : c.abansRegidorId;
  return (
    <li className={`px-12 py-10 space-y-8 ${avisCls}`}>
      {capcalera()}
      {c.abans && (
        <div>
          <p className={etiquetaCls}>Original</p>
          <p className="mt-2 text-[12px] text-text-tertiary leading-relaxed line-clamp-3 break-words">«{c.abans}»</p>
        </div>
      )}
      <ol className="space-y-6">
        {[
          { n: 1, text: primer, qui: qPrimer },
          { n: 2, text: segon, qui: c.despresRegidorId },
        ].map((p) => (
          <li key={p.n} className="rounded-small border border-border bg-background/60 px-10 py-8 space-y-4">
            <div className="flex flex-wrap items-center gap-6">
              <span className="w-[18px] h-[18px] shrink-0 inline-flex items-center justify-center rounded-full bg-teal-50 text-teal-800 text-[10px] font-bold tabular-nums" aria-label={p.n === 1 ? "Primera part" : "Segona part"}>
                {p.n}
              </span>
              <Atribucio id={p.qui} speaker={c.speaker} />
            </div>
            <p className="text-[13px] text-text-primary leading-relaxed break-words">{p.text || "—"}</p>
          </li>
        ))}
      </ol>
      <Motiu text={c.motiu} />
      <AvisFila text={c.avis} />
    </li>
  );
}

function Grup({ tipus, items }: { tipus: TipusCorreccio; items: Item[] }) {
  const [n, setN] = useState(PAGINA);
  const Icon = TIPUS_ICON[tipus];
  const ambAvis = items.filter((x) => x.c.avis).length;
  const id = `qt-${tipus.toLowerCase()}`;
  return (
    <section aria-labelledby={id} className="space-y-8">
      <h4 id={id} className="flex flex-wrap items-center gap-6 text-[13px] font-semibold text-text-primary">
        <Icon size={14} className="text-text-tertiary" aria-hidden />
        {TIPUS_CORRECCIO_LABEL[tipus]}
        <span className="text-[12px] font-medium text-text-tertiary tabular-nums">· {items.length}</span>
        {ambAvis > 0 && (
          <span className="inline-flex items-center gap-4 text-[11px] font-semibold text-amber-800">
            <AlertTriangle size={11} aria-hidden /> {ambAvis === 1 ? "1 amb avís" : `${ambAvis} amb avís`}
          </span>
        )}
      </h4>
      <ul className="bg-surface border border-border rounded-card divide-y divide-border overflow-hidden">
        {items.slice(0, n).map((it) => (
          <Fila key={it.i} it={it} />
        ))}
      </ul>
      {items.length > n && (
        <button
          type="button"
          onClick={() => setN((v) => v + PAGINA)}
          className="w-full h-[34px] rounded-small border border-border bg-surface text-[12px] font-semibold text-text-secondary hover:text-text-primary hover:border-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
        >
          Mostra&apos;n més ({n} de {items.length})
        </button>
      )}
    </section>
  );
}

// ─── Vista ───────────────────────────────────────────────────────────────────

type Filtre = TipusCorreccio | "" | "AVIS";

/** Canvi mínim quan no hi ha previsualització (p. ex. el ple ja no té transcripció). */
function deCorreccio(c: Correccio): CanviTranscripcio {
  const base: CanviTranscripcio = {
    tipus: c.tipus, segment: null, inici: null, abans: null, despres: null, abansRegidorId: null, despresRegidorId: null,
    speaker: null, afectats: null, motiu: c.motiu ?? null, avis: null,
  };
  if (c.tipus === "SUBSTITUIR") return { ...base, abans: c.cerca, despres: c.substitut, afectats: c.segments?.length ?? null };
  if (c.tipus === "PARLANT") return { ...base, speaker: c.speaker, despresRegidorId: c.regidorId };
  if (c.tipus === "TEXT") return { ...base, segment: c.segment, abans: c.textOriginal ?? null, despres: c.textNou };
  if (c.tipus === "ATRIBUCIO") return { ...base, segment: c.segment, despresRegidorId: c.regidorId };
  return { ...base, segment: c.segment, despres: `${c.textPrimer}\n— ${c.textSegon}`, despresRegidorId: c.regidorIdSegon };
}

export function TranscripcioVista({ contingut, previsualitzacio }: { contingut: CorreccioTranscripcio; previsualitzacio: CanviTranscripcio[] | null }) {
  const [filtre, setFiltre] = useState<Filtre>("");
  const [cerca, setCerca] = useState("");

  const items: Item[] = useMemo(() => {
    const corr = Array.isArray(contingut?.correccions) ? contingut.correccions : [];
    const canvis = previsualitzacio ?? corr.map(deCorreccio);
    return canvis.map((c, i) => ({ i, c, orig: corr[i]?.tipus === c.tipus ? corr[i] : undefined }));
  }, [contingut, previsualitzacio]);

  const perTipus = useMemo(() => {
    const m = new Map<TipusCorreccio, number>();
    for (const { c } of items) m.set(c.tipus, (m.get(c.tipus) ?? 0) + 1);
    return m;
  }, [items]);
  const nAvisos = useMemo(() => items.filter((x) => x.c.avis).length, [items]);

  const q = cerca.trim().toLocaleLowerCase("ca");
  const filtrats = useMemo(
    () =>
      items.filter(({ c }) => {
        if (filtre === "AVIS" ? !c.avis : filtre && c.tipus !== filtre) return false;
        if (!q) return true;
        return [c.abans, c.despres, c.motiu, c.speaker, c.segment != null ? `#${c.segment}` : null].some((s) => s?.toLocaleLowerCase("ca").includes(q));
      }),
    [items, filtre, q],
  );
  const grups = ORDRE.map((t) => ({ t, items: filtrats.filter((x) => x.c.tipus === t) })).filter((g) => g.items.length);

  const opcions: Array<{ id: Filtre; label: string; n: number }> = [
    { id: "", label: "Totes", n: items.length },
    ...ORDRE.filter((t) => perTipus.get(t)).map((t) => ({ id: t as Filtre, label: TIPUS_CORRECCIO_NOM[t][1].replace(/^./, (x) => x.toUpperCase()), n: perTipus.get(t)! })),
    ...(nAvisos ? [{ id: "AVIS" as Filtre, label: "Amb avís", n: nAvisos }] : []),
  ];
  const mostraFiltres = opcions.length > 2 || items.length > 20;

  return (
    <div className="space-y-14">
      {contingut?.resum && (
        <div className="rounded-small border border-border bg-surface px-12 py-10">
          <p className={etiquetaCls}>Resum de la IA</p>
          <p className="mt-4 text-[13px] text-text-primary leading-relaxed whitespace-pre-line break-words">{contingut.resum}</p>
        </div>
      )}

      {!previsualitzacio && items.length > 0 && (
        <p className="flex items-start gap-6 text-[12px] text-amber-800 bg-amber-50 border border-amber-200 rounded-small px-10 py-8">
          <AlertTriangle size={13} className="mt-[2px] shrink-0" aria-hidden />
          No s&apos;ha pogut comparar amb la transcripció actual del ple: es mostren les correccions tal com les ha enviat la IA, sense el text d&apos;abans.
        </p>
      )}

      {mostraFiltres && (
        <div className="space-y-8">
          <div className="flex flex-wrap gap-6" role="group" aria-label="Filtra per tipus de correcció">
            {opcions.map((o) => {
              const actiu = filtre === o.id;
              return (
                <button
                  key={o.id || "totes"}
                  type="button"
                  aria-pressed={actiu}
                  onClick={() => setFiltre(o.id)}
                  className={`inline-flex items-center gap-6 h-[32px] px-10 rounded-pill border text-[12px] whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    actiu
                      ? o.id === "AVIS"
                        ? "bg-amber-50 border-amber-300 text-amber-800 font-semibold"
                        : "bg-brand-light border-brand/30 text-brand font-semibold"
                      : "bg-surface border-border text-text-secondary hover:text-text-primary hover:border-slate-300"
                  }`}
                >
                  {o.id === "AVIS" && <AlertTriangle size={12} aria-hidden />}
                  {o.label}
                  <span className="tabular-nums text-[11px] opacity-80">{o.n}</span>
                </button>
              );
            })}
          </div>
          {items.length > 20 && (
            <label className="relative block max-w-[360px]">
              <span className="sr-only">Cerca a les correccions</span>
              <Search size={13} className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary pointer-events-none" aria-hidden />
              <input
                type="search"
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                placeholder="Cerca un nom, una paraula o #segment"
                className="w-full h-[34px] pl-28 pr-32 rounded-small border border-border bg-surface text-[13px] text-text-primary placeholder:text-text-tertiary hover:border-slate-300 focus:border-brand/60 focus:ring-[3px] focus:ring-brand/15 outline-none"
              />
              {cerca && (
                <button
                  type="button"
                  onClick={() => setCerca("")}
                  aria-label="Esborra la cerca"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-[30px] h-[30px] inline-flex items-center justify-center rounded-small text-text-tertiary hover:text-text-primary"
                >
                  <X size={13} aria-hidden />
                </button>
              )}
            </label>
          )}
          <p className="text-[12px] text-text-tertiary tabular-nums" aria-live="polite">
            {filtrats.length === items.length ? `${items.length} ${items.length === 1 ? "correcció" : "correccions"}` : `${filtrats.length} de ${items.length} correccions`}
          </p>
        </div>
      )}

      {grups.length === 0 ? (
        <div className="rounded-card border border-dashed border-border bg-surface px-16 py-24 text-center space-y-8">
          <p className="text-[13px] text-text-secondary">{items.length ? "Cap correcció amb aquests filtres." : "Aquesta proposta no conté correccions."}</p>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setFiltre("");
                setCerca("");
              }}
              className="inline-flex items-center h-[32px] px-10 rounded-small text-[12px] font-semibold text-brand hover:bg-brand-light"
            >
              Treu els filtres
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-18">
          {grups.map((g) => (
            <Grup key={`${g.t}-${filtre}-${q}`} tipus={g.t} items={g.items} />
          ))}
        </div>
      )}
    </div>
  );
}
