"use client";

/**
 * Taula de l'Atles (/atles/taula): alternativa accessible al mapa amb els mateixos
 * filtres (URL), columnes configurables (desades al navegador), ordenació, edició ràpida
 * (prioritat en línia; estat amb diàleg i motiu), accions en bloc amb progrés i
 * exportació auditada pel servidor. A mòbil, cada fila és una targeta.
 */

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Download, Map as MapIcon, Pencil, Search, Table2 } from "lucide-react";
import type { AtlesFilaTaula, AtlesPrioritat } from "@/lib/atles-contracte";
import { ATLES_API } from "@/lib/atles-contracte";
import { normalitza } from "@/lib/atles-noms";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { useEstatUrl } from "@/components/atles/comu/useEstatUrl";
import { useGeometria, useMapaDades, useTaula, patchAmbRevisio, invalidaDadesAtles } from "@/components/atles/comu/consultes";
import { BarraFiltres } from "@/components/atles/comu/BarraFiltres";
import { passaFiltres, unitatDeTaula, nombreFiltresActius, FILTRES_BUITS } from "@/components/atles/comu/filtres";
import { CanviEstatDialeg } from "@/components/atles/comu/CanviEstatDialeg";
import { AvisParcial, Button, EstatBuit, EstatError } from "@/components/atles/comu/ui";
import { EstatImplantacioBadge, PrioritatBadge } from "@/components/atles/comu/insignies";
import { missatgeError } from "@/components/atles/comu/api";
import { nombre } from "@/components/atles/comu/format";
import type { IndexGeo } from "@/components/atles/comu/geometria";
import { COLUMNES, COLUMNES_PER_DEFECTE, type ColumnaId } from "./columnes";
import { AccionsBloc } from "./AccionsBloc";

const PER_PAGINA = 50;
const CLAU_COLUMNES = "atles.taula.columnes.v1";

type Ordre = { col: ColumnaId | "nom"; desc: boolean };

/** Files mínimes a partir de la geometria quan l'API no respon (estat parcial). */
function filesDeGeometria(index: IndexGeo): AtlesFilaTaula[] {
  return index.geo.municipis.map((m) => ({
    ambitId: `M${m.ine}`,
    clau: m.ine,
    tipus: "MUNICIPI",
    nom: m.nom,
    comarcaCodi: m.comarca,
    comarcaNom: index.comarca.get(m.comarca)?.nom ?? null,
    vegueriaCodi: m.vegueria,
    demarcacioId: null,
    poblacio: m.pob,
    estat: null,
    estatManual: false,
    prioritat: null,
    etiquetes: [],
    capDeLlista: null,
    capConfirmat: false,
    candidatura: null,
    titulars: 0,
    ple: 0,
    pctLlista: 0,
    organ: null,
    regidors: 0,
    govern: 0,
    militantsJoves: null,
    afiliats: null,
    alertes: 0,
    alertaMax: 0,
    diesActivitat: null,
    radar: 0,
    pctVot: null,
    fora: false,
  }));
}

export function TaulaAtles() {
  const url = useEstatUrl();
  const qc = useQueryClient();
  const { success, error: toastError } = useToast();
  const [ambBarris, setAmbBarris] = useState(false);
  const taulaQ = useTaula({ tipus: ambBarris ? "TOTS" : "MUNICIPI" });
  const geoQ = useGeometria();
  const mapaQ = useMapaDades();
  const [text, setText] = useState("");
  const [ordre, setOrdre] = useState<Ordre>({ col: "poblacio", desc: true });
  const [pagina, setPagina] = useState(0);
  const [columnes, setColumnes] = useState<ColumnaId[]>(COLUMNES_PER_DEFECTE);
  const [menuColumnes, setMenuColumnes] = useState(false);
  const [edicio, setEdicio] = useState(false);
  const [seleccio, setSeleccio] = useState<Set<string>>(new Set());
  const [editantEstat, setEditantEstat] = useState<AtlesFilaTaula | null>(null);
  const [desant, setDesant] = useState<string | null>(null);
  const idCerca = useId();

  // Columnes desades
  useEffect(() => {
    try {
      const v = JSON.parse(localStorage.getItem(CLAU_COLUMNES) ?? "null");
      if (Array.isArray(v)) setColumnes(v.filter((x) => COLUMNES.some((c) => c.id === x)));
    } catch {
      /* valor antic o corrupte */
    }
  }, []);
  const commutaColumna = (id: ColumnaId) => {
    const nou = columnes.includes(id) ? columnes.filter((c) => c !== id) : COLUMNES.filter((c) => c.id === id || columnes.includes(c.id)).map((c) => c.id);
    setColumnes(nou);
    try {
      localStorage.setItem(CLAU_COLUMNES, JSON.stringify(nou));
    } catch {
      /* mode privat */
    }
  };

  const parcial = taulaQ.isError && !!geoQ.index;
  const files = useMemo(() => taulaQ.data?.files ?? (parcial && geoQ.index ? filesDeGeometria(geoQ.index) : null), [taulaQ.data, parcial, geoQ.index]);
  const estats = taulaQ.data?.estats ?? mapaQ.data?.estats ?? [];
  const permisos = mapaQ.data?.permisos ?? null;
  const potEditar = permisos?.atles === "EDIT";

  const filtrades = useMemo(() => {
    if (!files) return [];
    const q = normalitza(text);
    const digits = /^\d{3,5}$/.test(text.trim()) ? text.trim() : null;
    const out = files.filter((f) => {
      if (!passaFiltres(unitatDeTaula(f), url.filtres)) return false;
      if (!q && !digits) return true;
      if (digits && f.clau.startsWith(digits)) return true;
      return normalitza(f.nom).includes(q) || normalitza(f.comarcaNom ?? "").includes(q) || (!!f.capDeLlista?.nom && normalitza(f.capDeLlista.nom).includes(q));
    });
    const col = ordre.col === "nom" ? null : COLUMNES.find((c) => c.id === ordre.col);
    const val = (f: AtlesFilaTaula) => (col ? col.ordre(f) : f.nom);
    out.sort((a, b) => {
      const va = val(a);
      const vb = val(b);
      if (va === null && vb === null) return 0;
      if (va === null) return 1;
      if (vb === null) return -1;
      const c = typeof va === "string" ? va.localeCompare(String(vb), "ca") : (va as number) - (vb as number);
      return (ordre.desc ? -c : c) || a.nom.localeCompare(b.nom, "ca");
    });
    return out;
  }, [files, text, url.filtres, ordre]);

  useEffect(() => setPagina(0), [text, url.cadena, ordre]);
  const pagines = Math.max(1, Math.ceil(filtrades.length / PER_PAGINA));
  const visibles = filtrades.slice(pagina * PER_PAGINA, (pagina + 1) * PER_PAGINA);
  const cols = COLUMNES.filter((c) => columnes.includes(c.id));
  const seleccionables = visibles.filter((f) => !f.fora);
  const totsMarcats = seleccionables.length > 0 && seleccionables.every((f) => seleccio.has(f.ambitId));

  const ordena = (col: Ordre["col"]) => setOrdre((o) => (o.col === col ? { col, desc: !o.desc } : { col, desc: col !== "nom" && col !== "comarca" }));
  const marca = (id: string, v: boolean) =>
    setSeleccio((s) => {
      const n = new Set(s);
      if (v) n.add(id);
      else n.delete(id);
      return n;
    });

  // Edició ràpida de la prioritat amb «Desfés»
  const canviaPrioritat = async (f: AtlesFilaTaula, p: AtlesPrioritat | null) => {
    const abans = f.prioritat;
    setDesant(f.ambitId);
    try {
      await patchAmbRevisio(f.ambitId, { prioritat: p });
      invalidaDadesAtles(qc, f.ambitId);
      success(`Prioritat desada · ${f.nom}`, {
        action: {
          label: "Desfés",
          onClick: async () => {
            try {
              await patchAmbRevisio(f.ambitId, { prioritat: abans });
              invalidaDadesAtles(qc, f.ambitId);
            } catch (e) {
              toastError(missatgeError(e));
            }
          },
        },
      });
    } catch (e) {
      toastError(`${f.nom}: ${missatgeError(e)}`);
    } finally {
      setDesant(null);
    }
  };

  const exportUrl = (format: "csv" | "xlsx") => {
    const ambit = url.filtres.com ? `D${url.filtres.com}` : url.filtres.veg ? `V${url.filtres.veg}` : "CAT";
    return `${ATLES_API.exportar}?vista=municipis&format=${format}&ambit=${ambit}`;
  };
  const filtresMapa = url.cadena.replace(/(^|&)(sel|bcn)=[^&]*/g, "");

  return (
    <div className={`flex flex-col gap-12 ${seleccio.size ? "pb-[150px] lg:pb-[90px]" : ""}`}>
      <div className="flex flex-wrap items-center gap-x-16 gap-y-4">
        <h1 className="text-[20px] lg:text-[22px] font-bold text-text-primary">Taula de municipis</h1>
        <Link href={`/atles${filtresMapa ? `?${filtresMapa}` : ""}`} className="ml-auto inline-flex items-center gap-6 text-[13px] font-semibold text-brand hover:underline min-h-[32px]">
          <MapIcon size={14} aria-hidden="true" /> Veure al mapa
        </Link>
      </div>

      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-8">
        <div className="relative w-full sm:w-[300px]">
          <label htmlFor={idCerca} className="sr-only">
            Cerca per municipi, comarca, cap de llista o codi INE
          </label>
          <Search size={14} aria-hidden="true" className="absolute left-10 top-1/2 -translate-y-1/2 text-text-tertiary" />
          <input
            id={idCerca}
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Cerca municipi, comarca, cap de llista o INE…"
            className="w-full h-36 pl-32 pr-10 rounded-small border border-border bg-surface text-[13px] placeholder:text-text-tertiary focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          />
        </div>
        <div className="flex flex-wrap items-center gap-8 sm:ml-auto">
          <label className="inline-flex items-center gap-6 text-[13px] text-text-primary min-h-[32px] cursor-pointer">
            <input type="checkbox" checked={ambBarris} onChange={(e) => setAmbBarris(e.target.checked)} className="w-16 h-16 accent-[#0f4c81]" />
            Districtes i barris de Barcelona
          </label>
          <div className="relative">
            <Button variant="secondary" size="sm" onClick={() => setMenuColumnes((v) => !v)} aria-expanded={menuColumnes} aria-haspopup="true" className="h-32 hidden md:inline-flex">
              <Columns3 size={14} aria-hidden="true" /> Columnes
            </Button>
            {menuColumnes && (
              <div className="absolute right-0 z-30 mt-4 w-[220px] rounded-card bg-surface border border-border shadow-card-hover p-6" onKeyDown={(e) => e.key === "Escape" && setMenuColumnes(false)}>
                <p className="px-6 py-4 text-[10px] font-bold uppercase tracking-[1.2px] text-text-tertiary">Columnes visibles</p>
                {COLUMNES.map((c) => (
                  <label key={c.id} className="flex items-center gap-8 px-6 min-h-[30px] rounded-small text-[13px] text-text-primary hover:bg-background cursor-pointer">
                    <input type="checkbox" checked={columnes.includes(c.id)} onChange={() => commutaColumna(c.id)} className="w-14 h-14 accent-[#0f4c81]" />
                    {c.nom}
                  </label>
                ))}
                <div className="flex justify-between px-6 pt-6 mt-4 border-t border-border">
                  <button type="button" className="text-[12px] font-semibold text-text-secondary hover:text-text-primary min-h-[28px]" onClick={() => { setColumnes(COLUMNES_PER_DEFECTE); localStorage.removeItem(CLAU_COLUMNES); }}>
                    Per defecte
                  </button>
                  <button type="button" className="text-[12px] font-semibold text-brand min-h-[28px]" onClick={() => setMenuColumnes(false)}>
                    Fet
                  </button>
                </div>
              </div>
            )}
          </div>
          {potEditar && (
            <button
              type="button"
              role="switch"
              aria-checked={edicio}
              onClick={() => setEdicio((v) => !v)}
              className={`inline-flex items-center gap-6 h-32 px-10 rounded-small border text-[12px] font-medium ${edicio ? "bg-brand-light border-brand/40 text-brand" : "bg-surface border-border text-text-primary hover:bg-background"}`}
            >
              <Pencil size={13} aria-hidden="true" /> Mode edició
            </button>
          )}
          {permisos?.exportar && (
            <span className="inline-flex items-center gap-4">
              <a href={exportUrl("csv")} className="inline-flex items-center gap-6 h-32 px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-background" title="Aquest fitxer pot contenir dades personals. Gestiona'l d'acord amb el RGPD.">
                <Download size={13} aria-hidden="true" /> CSV
              </a>
              <a href={exportUrl("xlsx")} className="inline-flex items-center gap-6 h-32 px-10 rounded-small border border-border bg-surface text-[12px] font-medium text-text-primary hover:bg-background" title="Aquest fitxer pot contenir dades personals. Gestiona'l d'acord amb el RGPD.">
                <Download size={13} aria-hidden="true" /> Excel
              </a>
            </span>
          )}
        </div>
      </div>

      <BarraFiltres filtres={url.filtres} onCanvi={(f) => url.actualitza({ filtres: f })} index={geoQ.index} estats={estats} senseDades={taulaQ.isError} resultats={`${nombre(filtrades.length)} files`} />
      {permisos?.exportar && <p className="text-[11px] text-text-tertiary -mt-4">L&apos;exportació inclou tots els municipis de l&apos;àmbit filtrat (vegueria o comarca), queda registrada i pot contenir dades personals: gestiona-la d&apos;acord amb el RGPD.</p>}

      {parcial && (
        <AvisParcial onReintenta={() => taulaQ.refetch()}>No hem pogut carregar les dades d&apos;implantació. Es mostren els municipis amb la informació geogràfica.</AvisParcial>
      )}

      {taulaQ.isError && !geoQ.index && !geoQ.isLoading ? (
        <EstatError titol="No s'ha pogut carregar la taula" error={taulaQ.error} onReintenta={() => taulaQ.refetch()} />
      ) : !files ? (
        <div className="rounded-card border border-border bg-surface shadow-card p-12 flex flex-col gap-8" aria-busy="true" aria-label="Carregant la taula">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-[28px] w-full motion-reduce:animate-none" />
          ))}
        </div>
      ) : filtrades.length === 0 ? (
        <div className="rounded-card border border-border bg-surface shadow-card">
          <EstatBuit
            icona={Table2}
            titol="Cap municipi coincideix amb la cerca o els filtres"
            accio={
              <Button
                variant="secondary"
                onClick={() => {
                  setText("");
                  url.actualitza({ filtres: FILTRES_BUITS });
                }}
              >
                Neteja la cerca i els filtres
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <p className="text-[12px] text-text-secondary" aria-live="polite">
            {nombre(filtrades.length)} {filtrades.length === 1 ? "fila" : "files"}
            {nombreFiltresActius(url.filtres) || text ? ` (de ${nombre(files.length)})` : ""} · pàgina {pagina + 1} de {pagines}
          </p>

          {/* Escriptori: taula */}
          <div className="hidden md:block rounded-card border border-border bg-surface shadow-card overflow-x-auto">
            <table className="w-full text-[13px]">
              <caption className="sr-only">Municipis de l&apos;Atles amb l&apos;estat d&apos;implantació. Les capçaleres ordenen la taula.</caption>
              <thead className="bg-background text-left">
                <tr>
                  <th scope="col" className="w-36 px-10 py-8">
                    <input
                      type="checkbox"
                      aria-label="Marca totes les files de la pàgina"
                      checked={totsMarcats}
                      onChange={(e) => {
                        const v = e.target.checked;
                        setSeleccio((s) => {
                          const n = new Set(s);
                          for (const f of seleccionables) {
                            if (v) n.add(f.ambitId);
                            else n.delete(f.ambitId);
                          }
                          return n;
                        });
                      }}
                      className="w-16 h-16 accent-[#0f4c81]"
                    />
                  </th>
                  <CapCol id="nom" nom="Municipi" ordre={ordre} onOrdena={ordena} />
                  {cols.map((c) => (
                    <CapCol key={c.id} id={c.id} nom={c.nom} ordre={ordre} onOrdena={ordena} num={c.num} />
                  ))}
                  <th scope="col" className="px-10 py-8">
                    <span className="sr-only">Accions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibles.map((f) => (
                  <tr key={f.ambitId} className={`border-t border-border ${seleccio.has(f.ambitId) ? "bg-brand-light/60" : "hover:bg-background/60"} ${f.fora ? "opacity-50" : ""}`}>
                    <td className="px-10 py-6">
                      <input type="checkbox" aria-label={`Marca ${f.nom}`} disabled={f.fora} checked={seleccio.has(f.ambitId)} onChange={(e) => marca(f.ambitId, e.target.checked)} className="w-16 h-16 accent-[#0f4c81]" />
                    </td>
                    <th scope="row" className="px-10 py-6 text-left font-medium">
                      <Link href={`/atles/ambit/${encodeURIComponent(f.ambitId)}`} className="text-text-primary hover:text-brand hover:underline">
                        {f.nom}
                      </Link>
                      {f.tipus !== "MUNICIPI" && <span className="ml-6 text-[11px] text-text-tertiary">{f.tipus === "BARRI" ? "barri" : "districte"}</span>}
                    </th>
                    {cols.map((c) => (
                      <td key={c.id} className={`px-6 xl:px-8 py-6 ${c.num ? "text-right tabular-nums" : ""}`}>
                        {edicio && !f.fora && c.id === "prioritat" ? (
                          <select
                            aria-label={`Prioritat de ${f.nom}`}
                            value={f.prioritat ?? ""}
                            disabled={desant === f.ambitId}
                            onChange={(e) => canviaPrioritat(f, (e.target.value || null) as AtlesPrioritat | null)}
                            className="h-28 rounded-small border border-border bg-surface px-4 text-[12px]"
                          >
                            <option value="">—</option>
                            <option value="ALTA">Alta</option>
                            <option value="MITJANA">Mitjana</option>
                            <option value="BAIXA">Baixa</option>
                          </select>
                        ) : edicio && !f.fora && c.id === "estat" ? (
                          <button type="button" onClick={() => setEditantEstat(f)} className="inline-flex items-center gap-4 rounded-pill hover:ring-2 hover:ring-brand/30" aria-label={`Canvia l'estat de ${f.nom}`}>
                            <EstatImplantacioBadge estat={f.estat} manual={f.estatManual} petita />
                            <Pencil size={11} className="text-text-tertiary" aria-hidden="true" />
                          </button>
                        ) : (
                          c.cel(f)
                        )}
                      </td>
                    ))}
                    <td className="px-10 py-6 text-right">
                      <Link href={`/atles?sel=${encodeURIComponent(f.ambitId)}${filtresMapa ? `&${filtresMapa}` : ""}`} aria-label={`Veure ${f.nom} al mapa`} title="Veure al mapa" className="inline-flex w-28 h-28 items-center justify-center rounded-small text-text-tertiary hover:text-brand hover:bg-brand-light">
                        <MapIcon size={14} aria-hidden="true" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mòbil: targetes */}
          <ul className="md:hidden flex flex-col gap-8">
            {visibles.map((f) => (
              <li key={f.ambitId} className={`rounded-card border bg-surface shadow-card p-12 ${seleccio.has(f.ambitId) ? "border-brand/50" : "border-border"} ${f.fora ? "opacity-50" : ""}`}>
                <div className="flex items-start gap-10">
                  <input type="checkbox" aria-label={`Marca ${f.nom}`} disabled={f.fora} checked={seleccio.has(f.ambitId)} onChange={(e) => marca(f.ambitId, e.target.checked)} className="mt-4 w-18 h-18 accent-[#0f4c81]" />
                  <div className="flex-1 min-w-0">
                    <Link href={`/atles/ambit/${encodeURIComponent(f.ambitId)}`} className="text-[15px] font-semibold text-text-primary hover:text-brand">
                      {f.nom}
                    </Link>
                    <p className="text-[12px] text-text-secondary">
                      {f.comarcaNom ?? ""}
                      {f.poblacio ? ` · ${nombre(f.poblacio)} hab.` : ""}
                    </p>
                    <div className="mt-6 flex flex-wrap gap-6">
                      {edicio && !f.fora ? (
                        <button type="button" onClick={() => setEditantEstat(f)} className="inline-flex items-center gap-4" aria-label={`Canvia l'estat de ${f.nom}`}>
                          <EstatImplantacioBadge estat={f.estat} manual={f.estatManual} petita />
                          <Pencil size={11} className="text-text-tertiary" aria-hidden="true" />
                        </button>
                      ) : (
                        <EstatImplantacioBadge estat={f.estat} manual={f.estatManual} petita />
                      )}
                      <PrioritatBadge prioritat={f.prioritat} petita />
                    </div>
                    <dl className="mt-8 grid grid-cols-3 gap-6 text-[11px]">
                      <div>
                        <dt className="text-text-tertiary">Cap de llista</dt>
                        <dd className="text-text-primary font-medium truncate">{f.capDeLlista ? f.capDeLlista.nom ?? "Designat" : "—"}</dd>
                      </div>
                      <div>
                        <dt className="text-text-tertiary">Regidors</dt>
                        <dd className="text-text-primary font-medium">{f.regidors}</dd>
                      </div>
                      <div>
                        <dt className="text-text-tertiary">Alertes</dt>
                        <dd className="text-text-primary font-medium">{f.alertes}</dd>
                      </div>
                    </dl>
                  </div>
                  <Link href={`/atles?sel=${encodeURIComponent(f.ambitId)}`} aria-label={`Veure ${f.nom} al mapa`} className="w-32 h-32 flex items-center justify-center rounded-small text-text-tertiary hover:text-brand">
                    <MapIcon size={16} aria-hidden="true" />
                  </Link>
                </div>
                {edicio && !f.fora && (
                  <label className="mt-8 flex items-center gap-8 text-[12px] text-text-secondary">
                    Prioritat
                    <select value={f.prioritat ?? ""} disabled={desant === f.ambitId} onChange={(e) => canviaPrioritat(f, (e.target.value || null) as AtlesPrioritat | null)} className="h-32 rounded-small border border-border bg-surface px-6 text-[13px]">
                      <option value="">Sense prioritat</option>
                      <option value="ALTA">Alta</option>
                      <option value="MITJANA">Mitjana</option>
                      <option value="BAIXA">Baixa</option>
                    </select>
                  </label>
                )}
              </li>
            ))}
          </ul>

          {pagines > 1 && (
            <nav aria-label="Paginació" className="flex items-center justify-center gap-8">
              <Button variant="secondary" size="sm" disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)} className="h-32">
                <ChevronLeft size={14} aria-hidden="true" /> Anterior
              </Button>
              <span className="text-[12px] text-text-secondary tabular-nums">
                {pagina * PER_PAGINA + 1}–{Math.min(filtrades.length, (pagina + 1) * PER_PAGINA)} de {nombre(filtrades.length)}
              </span>
              <Button variant="secondary" size="sm" disabled={pagina >= pagines - 1} onClick={() => setPagina((p) => p + 1)} className="h-32">
                Següent <ChevronRight size={14} aria-hidden="true" />
              </Button>
            </nav>
          )}
        </>
      )}

      {seleccio.size > 0 && (
        <AccionsBloc
          ids={Array.from(seleccio)}
          noms={new Map((files ?? []).map((f) => [f.ambitId, f.nom]))}
          estats={estats}
          potEditar={potEditar}
          onBuida={() => setSeleccio(new Set())}
        />
      )}

      {editantEstat && <CanviEstatDialeg obert onTanca={() => setEditantEstat(null)} ambitId={editantEstat.ambitId} nom={editantEstat.nom} estats={estats} />}
      {menuColumnes && <button type="button" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-20 cursor-default" onClick={() => setMenuColumnes(false)} />}
    </div>
  );
}

function CapCol({ id, nom, ordre, onOrdena, num }: { id: Ordre["col"]; nom: string; ordre: Ordre; onOrdena: (c: Ordre["col"]) => void; num?: boolean }) {
  const actiu = ordre.col === id;
  const Icona = actiu ? (ordre.desc ? ArrowDown : ArrowUp) : ArrowUpDown;
  return (
    <th scope="col" aria-sort={actiu ? (ordre.desc ? "descending" : "ascending") : "none"} className={`px-6 xl:px-8 py-8 text-[11px] font-bold uppercase tracking-[0.5px] text-text-secondary whitespace-nowrap ${num ? "text-right" : ""}`}>
      <button type="button" onClick={() => onOrdena(id)} className={`inline-flex items-center gap-4 hover:text-text-primary ${actiu ? "text-text-primary" : ""}`}>
        {nom}
        <Icona size={11} aria-hidden="true" className={actiu ? "text-brand" : "text-text-tertiary"} />
      </button>
    </th>
  );
}

