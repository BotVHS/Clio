"use client";

/**
 * Composició del Parlament: hemicicle i barra d'escons per grup, targetes dels
 * grups, taula filtrable de diputats i fitxa lateral. Amb permís d'edició:
 * importar (JSON/CSV), marcar grups propis o de govern, color i notes, i
 * esborrar la composició.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Armchair, ExternalLink, Globe, Landmark, Mail, MoreHorizontal, Star, Trash2, Upload, UserRound, Users, X,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { GRUP_TIPUS_LABELS, CIRCUMSCRIPCIONS, legislaturaRomana, senseAccents } from "@/lib/parlament-composicio";
import { useParlament } from "../ParlamentContext";
import { ActionButton, BodyPortal, EmptyState, IconButton, MenuItem, MenuLabel, Modal, Popover, SearchInput, fieldCls, textareaCls } from "../tauler/ui";
import { BarraEscons, Hemicicle, type SectorHemicicle } from "./Hemicicle";
import { ImportarComposicioDialog } from "./ImportarComposicioDialog";
import {
  XARXA_LABELS, colorGrup, etiquetaGrup, formatData, inicialsDiputat, textSobre, urlFitxaDiputat, urlXarxa,
  type ComposicioData, type DiputatRow, type GrupRow,
} from "./tipus";

type Estat = "actius" | "baixes" | "tots";

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ComposicioApp() {
  const { apiBase, can, legislatura: legislaturaEspai, grupPropi } = useParlament();
  const canEdit = can("composicio", "EDIT");
  const { success: toastSuccess, error: toastError } = useToast();

  const [legislatura, setLegislatura] = useState<string | null>(null);
  const [data, setData] = useState<ComposicioData | null>(null);
  const [importar, setImportar] = useState(false);
  const [esborrar, setEsborrar] = useState(false);
  const [esborrant, setEsborrant] = useState(false);

  const [cerca, setCerca] = useState("");
  const [grupFiltre, setGrupFiltre] = useState<string | null>(null);
  const [circ, setCirc] = useState("");
  const [estat, setEstat] = useState<Estat>("actius");
  const [nomesPropis, setNomesPropis] = useState(false);
  const [obert, setObert] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const q = legislatura ? `?legislatura=${encodeURIComponent(legislatura)}` : "";
      setData(await jsonOrThrow<ComposicioData>(await fetch(`${apiBase}/composicio${q}`), "Error carregant la composició"));
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant la composició");
      setData((prev) => prev ?? { legislatura: null, legislatures: [], grups: [], diputats: [] });
    }
  }, [apiBase, legislatura]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  const grupsPerId = useMemo(() => new Map((data?.grups ?? []).map((g) => [g.id, g])), [data]);

  /** Escons actius per grup (o nDiputats si encara no hi ha diputats importats). */
  const sectors: SectorHemicicle[] = useMemo(() => {
    if (!data) return [];
    const compte = new Map<string, number>();
    for (const d of data.diputats) if (d.actiu && d.grupId) compte.set(d.grupId, (compte.get(d.grupId) ?? 0) + 1);
    const senseDiputats = data.diputats.length === 0;
    const out = data.grups
      .filter((g) => g.tipus !== "SUBGRUP" || senseDiputats)
      .map((g, i) => {
        // Els subgrups compten dins del grup pare (Grup Mixt)
        let escons = senseDiputats ? g.nDiputats ?? 0 : compte.get(g.id) ?? 0;
        if (!senseDiputats) for (const sub of data.grups) if (sub.grupPareId === g.id) escons += compte.get(sub.id) ?? 0;
        return { key: g.id, label: etiquetaGrup(g), nom: g.nom, color: colorGrup(g, i), escons, propi: g.propi };
      })
      .filter((s) => s.escons > 0)
      .sort((a, b) => b.escons - a.escons);
    const senseGrup = data.diputats.filter((d) => d.actiu && !d.grupId).length;
    if (senseGrup) out.push({ key: "__sense", label: "Sense grup", nom: "Sense grup", color: "#94a3b8", escons: senseGrup, propi: false });
    return out;
  }, [data]);
  const totalEscons = sectors.reduce((a, s) => a + s.escons, 0);

  const circumscripcions = useMemo(() => {
    const set = new Set<string>(CIRCUMSCRIPCIONS);
    for (const d of data?.diputats ?? []) if (d.circumscripcio) set.add(d.circumscripcio);
    return Array.from(set).filter((c) => data?.diputats.some((d) => d.circumscripcio === c));
  }, [data]);

  const filtrats = useMemo(() => {
    if (!data) return [];
    const q = senseAccents(cerca.trim());
    const grupsFiltre = grupFiltre
      ? new Set([grupFiltre, ...data.grups.filter((g) => g.grupPareId === grupFiltre).map((g) => g.id)])
      : null;
    return data.diputats.filter((d) => {
      if (estat === "actius" && !d.actiu) return false;
      if (estat === "baixes" && d.actiu) return false;
      if (nomesPropis && !d.propi) return false;
      if (grupsFiltre && (grupFiltre === "__sense" ? d.grupId !== null : !d.grupId || !grupsFiltre.has(d.grupId))) return false;
      if (circ && d.circumscripcio !== circ) return false;
      if (q) {
        const g = d.grupId ? grupsPerId.get(d.grupId) : null;
        const hay = senseAccents([d.nomComplet, d.partit, d.codi, d.carrecGrup, g?.nom, g?.sigles].filter(Boolean).join(" "));
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [data, cerca, grupFiltre, circ, estat, nomesPropis, grupsPerId]);

  async function patch(body: Record<string, unknown>, ok?: string) {
    try {
      await jsonOrThrow(
        await fetch(`${apiBase}/composicio`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        "Error desant el canvi"
      );
      if (ok) toastSuccess(ok);
      await load();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error desant el canvi");
    }
  }

  async function esborraTot() {
    setEsborrant(true);
    try {
      const q = data?.legislatura ? `&legislatura=${encodeURIComponent(data.legislatura)}` : "";
      await jsonOrThrow(await fetch(`${apiBase}/composicio?confirmar=1${q}`, { method: "DELETE" }), "Error esborrant la composició");
      toastSuccess("Composició esborrada");
      setEsborrar(false);
      setLegislatura(null);
      await load();
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error esborrant la composició");
    } finally {
      setEsborrant(false);
    }
  }

  if (!data) {
    return (
      <div className="space-y-12" aria-busy="true">
        <div className="h-[220px] rounded-card bg-slate-100 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-12">
          {[1, 2, 3, 4].map((i) => <div key={i} className="h-[84px] rounded-card bg-slate-100 animate-pulse" />)}
        </div>
      </div>
    );
  }

  const legImport = data.legislatura ?? legislaturaEspai;
  const dialog = (
    <ImportarComposicioDialog
      open={importar}
      onClose={() => setImportar(false)}
      apiBase={apiBase}
      legislatura={legImport ? legislaturaRomanaANum(legImport) : null}
      onImported={() => { setLegislatura(null); load(); }}
    />
  );

  if (data.grups.length === 0 && data.diputats.length === 0) {
    return (
      <div className="max-w-3xl space-y-12">
        <EmptyState
          className="border border-dashed border-border rounded-card bg-surface"
          icon={<Armchair size={20} />}
          title="Encara no hi ha cap composició importada"
          text={
            canEdit
              ? "Importa els grups parlamentaris i els diputats de la legislatura des d'un fitxer JSON o CSV. Pots descarregar-ne les plantilles des del mateix diàleg."
              : "Quan algú amb permís d'edició importi la composició (grups i diputats), la veuràs aquí."
          }
          action={canEdit ? <ActionButton onClick={() => setImportar(true)}><Upload size={14} /> Importar composició</ActionButton> : undefined}
        />
        {dialog}
      </div>
    );
  }

  const actius = data.diputats.filter((d) => d.actiu).length;
  const propis = data.diputats.filter((d) => d.actiu && d.propi).length;
  const baixes = data.diputats.length - actius;
  const grupsVisibles = [...data.grups].sort((a, b) => {
    const ea = sectors.find((s) => s.key === a.id)?.escons ?? 0;
    const eb = sectors.find((s) => s.key === b.id)?.escons ?? 0;
    return eb - ea || a.nom.localeCompare(b.nom);
  });
  const diputatObert = obert ? data.diputats.find((d) => d.id === obert) ?? null : null;

  return (
    <div className="space-y-16 max-w-6xl">
      {/* Capçalera */}
      <div className="flex flex-wrap items-end justify-between gap-12">
        <div>
          <h2 className="text-[15px] font-bold text-text-primary flex items-center gap-8">
            Composició del Parlament
            {data.legislatura && (
              <span className="text-[11px] font-semibold px-8 py-[2px] rounded-pill bg-slate-200/80 text-text-secondary">{legislaturaRomana(data.legislatura)} legislatura</span>
            )}
          </h2>
          <p className="text-[12px] text-text-secondary mt-2">
            {actius} diputats actius en {data.grups.filter((g) => g.tipus !== "SUBGRUP").length} grups
            {baixes > 0 && ` · ${baixes} baixes`}
            {propis > 0 && ` · ${propis} del grup propi`}
          </p>
        </div>
        <div className="flex items-center gap-8">
          {data.legislatures.length > 1 && (
            <select
              value={data.legislatura ?? ""}
              onChange={(e) => setLegislatura(e.target.value)}
              aria-label="Legislatura"
              className={`${fieldCls} !w-auto h-[32px] text-[12px] font-medium cursor-pointer`}
            >
              {data.legislatures.map((l) => <option key={l} value={l}>{legislaturaRomana(l)} legislatura</option>)}
            </select>
          )}
          {canEdit && (
            <>
              <ActionButton size="bar" onClick={() => setImportar(true)}><Upload size={14} /> Importar</ActionButton>
              <Popover
                align="right"
                width={220}
                trigger={(_, toggle) => (
                  <IconButton label="Més accions" onClick={toggle} size={32}><MoreHorizontal size={16} /></IconButton>
                )}
              >
                {(close) => (
                  <MenuItem tone="danger" onClick={() => { close(); setEsborrar(true); }}>
                    <Trash2 size={14} /> Esborrar la composició
                  </MenuItem>
                )}
              </Popover>
            </>
          )}
        </div>
      </div>

      {/* Hemicicle + resum */}
      <div className="grid gap-16 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start">
        <div className="rounded-card border border-border bg-surface shadow-card p-16 space-y-12">
          <Hemicicle sectors={sectors} total={totalEscons} onSelect={setGrupFiltre} seleccionat={grupFiltre} />
          <BarraEscons sectors={sectors} total={totalEscons} onSelect={setGrupFiltre} seleccionat={grupFiltre} />
          <ul className="flex flex-wrap gap-x-12 gap-y-6">
            {sectors.map((s) => (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => setGrupFiltre(grupFiltre === s.key ? null : s.key)}
                  className={`inline-flex items-center gap-6 text-[12px] transition-opacity ${grupFiltre && grupFiltre !== s.key ? "opacity-40" : ""}`}
                >
                  <span className="w-[10px] h-[10px] rounded-full" style={{ background: s.color }} />
                  <span className="font-semibold text-text-primary">{s.label}</span>
                  <span className="text-text-secondary tabular-nums">{s.escons}</span>
                  {s.propi && <Star size={11} className="text-amber-500 fill-amber-400" aria-label="Grup propi" />}
                </button>
              </li>
            ))}
          </ul>
        </div>

        {/* Targetes dels grups */}
        <div className="grid gap-8 sm:grid-cols-2">
          {grupsVisibles.map((g, i) => (
            <GrupCard
              key={g.id}
              grup={g}
              color={colorGrup(g, i)}
              escons={sectors.find((s) => s.key === g.id)?.escons ?? data.diputats.filter((d) => d.actiu && d.grupId === g.id).length}
              pare={g.grupPareId ? grupsPerId.get(g.grupPareId) ?? null : null}
              seleccionat={grupFiltre === g.id}
              onSelect={() => setGrupFiltre(grupFiltre === g.id ? null : g.id)}
              canEdit={canEdit}
              onPatch={(body, ok) => patch({ tipus: "grup", id: g.id, ...body }, ok)}
            />
          ))}
        </div>
      </div>

      {/* Diputats */}
      <section className="space-y-10">
        <div className="flex flex-wrap items-center gap-8">
          <h3 className="text-[14px] font-bold text-text-primary mr-4">Diputats</h3>
          <SearchInput
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            placeholder="Cerca per nom, partit o codi"
            aria-label="Cerca diputats"
            wrapperClassName="w-full sm:w-[240px]"
          />
          <select value={grupFiltre ?? ""} onChange={(e) => setGrupFiltre(e.target.value || null)} aria-label="Grup" className={`${fieldCls} !w-auto h-[32px] text-[12px] cursor-pointer`}>
            <option value="">Tots els grups</option>
            {data.grups.map((g) => <option key={g.id} value={g.id}>{g.tipus === "SUBGRUP" ? "↳ " : ""}{etiquetaGrup(g)}</option>)}
            {sectors.some((s) => s.key === "__sense") && <option value="__sense">Sense grup</option>}
          </select>
          {circumscripcions.length > 0 && (
            <select value={circ} onChange={(e) => setCirc(e.target.value)} aria-label="Circumscripció" className={`${fieldCls} !w-auto h-[32px] text-[12px] cursor-pointer`}>
              <option value="">Totes les circumscripcions</option>
              {circumscripcions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          )}
          <select value={estat} onChange={(e) => setEstat(e.target.value as Estat)} aria-label="Estat" className={`${fieldCls} !w-auto h-[32px] text-[12px] cursor-pointer`}>
            <option value="actius">Actius</option>
            <option value="baixes">Baixes</option>
            <option value="tots">Tots</option>
          </select>
          {propis > 0 && (
            <label className="inline-flex items-center gap-6 text-[12px] text-text-secondary cursor-pointer select-none">
              <input type="checkbox" checked={nomesPropis} onChange={(e) => setNomesPropis(e.target.checked)} className="accent-brand" />
              Només el grup propi
            </label>
          )}
          <span className="ml-auto text-[12px] text-text-tertiary tabular-nums">{filtrats.length} de {data.diputats.length}</span>
        </div>

        {filtrats.length === 0 ? (
          <EmptyState compact className="border border-dashed border-border rounded-card bg-surface" icon={<Users size={16} />} title="Cap diputat amb aquests filtres" />
        ) : (
          <div className="overflow-x-auto rounded-card border border-border bg-surface shadow-card">
            <table className="w-full text-[13px]">
              <thead className="bg-background text-[11px] uppercase tracking-[0.5px] text-text-secondary">
                <tr>
                  <th className="text-left font-semibold px-14 py-8">Diputat/da</th>
                  <th className="text-left font-semibold px-10 py-8">Grup</th>
                  <th className="text-left font-semibold px-10 py-8 hidden md:table-cell">Circumscripció</th>
                  <th className="text-left font-semibold px-10 py-8 hidden lg:table-cell">Càrrec al grup</th>
                  <th className="text-left font-semibold px-10 py-8 hidden sm:table-cell">Estat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtrats.map((d) => {
                  const g = d.grupId ? grupsPerId.get(d.grupId) ?? null : null;
                  const color = colorGrup(g, data.grups.indexOf(g as GrupRow));
                  return (
                    <tr
                      key={d.id}
                      onClick={() => setObert(d.id)}
                      onKeyDown={(e) => e.key === "Enter" && setObert(d.id)}
                      tabIndex={0}
                      className={`cursor-pointer hover:bg-slate-50/80 focus:bg-slate-50 outline-none transition-colors ${d.actiu ? "" : "opacity-60"}`}
                    >
                      <td className="px-14 py-8">
                        <span className="flex items-center gap-10">
                          <Foto diputat={d} color={color} size={30} />
                          <span className="min-w-0">
                            <span className="font-semibold text-text-primary flex items-center gap-5">
                              {d.nomComplet}
                              {d.propi && <Star size={11} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Grup propi" />}
                            </span>
                            {d.partit && <span className="block text-[11px] text-text-secondary truncate max-w-[260px]">{d.partit}</span>}
                          </span>
                        </span>
                      </td>
                      <td className="px-10 py-8"><GrupChip grup={g} color={color} /></td>
                      <td className="px-10 py-8 text-text-secondary hidden md:table-cell">{d.circumscripcio ?? "—"}</td>
                      <td className="px-10 py-8 text-text-secondary hidden lg:table-cell">{d.carrecGrup ?? "—"}</td>
                      <td className="px-10 py-8 hidden sm:table-cell">
                        {d.actiu ? (
                          <span className="text-[11px] font-semibold text-emerald-700">Actiu</span>
                        ) : (
                          <span className="text-[11px] font-semibold text-text-tertiary">Baixa{d.dataBaixa && ` · ${formatData(d.dataBaixa)}`}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {diputatObert && (
        <DiputatDrawer
          diputat={diputatObert}
          grup={diputatObert.grupId ? grupsPerId.get(diputatObert.grupId) ?? null : null}
          canEdit={canEdit}
          grupPropiEspai={grupPropi}
          onClose={() => setObert(null)}
          onPatch={(body, ok) => patch({ tipus: "diputat", id: diputatObert.id, ...body }, ok)}
        />
      )}

      {dialog}

      <Modal open={esborrar} onClose={() => setEsborrar(false)} title="Esborrar la composició" width={460}>
        <div className="space-y-14">
          <p className="text-[13px] text-text-secondary leading-relaxed">
            S&apos;esborraran tots els grups i diputats{data.legislatura ? ` de la ${legislaturaRomana(data.legislatura)} legislatura` : ""} d&apos;aquest espai,
            incloses les marques de grup propi, de govern, els colors i les notes. Es pot tornar a importar en qualsevol moment.
          </p>
          <div className="flex justify-end gap-8">
            <ActionButton variant="ghost" onClick={() => setEsborrar(false)}>Cancel·lar</ActionButton>
            <ActionButton variant="danger" loading={esborrant} onClick={esborraTot}><Trash2 size={14} /> Esborrar</ActionButton>
          </div>
        </div>
      </Modal>
    </div>
  );
}

/** "XV" → "15" (per a l'exemple JSON); les xifres es deixen igual. */
function legislaturaRomanaANum(l: string): string {
  if (/^\d+$/.test(l)) return l;
  const m = l.toUpperCase().match(/[IVXLC]+/);
  if (!m) return l;
  const v: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  let t = 0;
  for (let i = 0; i < m[0].length; i++) {
    const a = v[m[0][i]];
    const b = v[m[0][i + 1]] ?? 0;
    t += a < b ? -a : a;
  }
  return String(t);
}

// ─── Peces ───────────────────────────────────────────────────────────────────

function GrupChip({ grup, color }: { grup: GrupRow | null; color: string }) {
  if (!grup) return <span className="text-[12px] text-text-tertiary">Sense grup</span>;
  return (
    <span className="inline-flex items-center gap-5 px-7 h-[22px] rounded-pill text-[11px] font-semibold whitespace-nowrap" style={{ background: color, color: textSobre(color) }} title={grup.nom}>
      {etiquetaGrup(grup)}
    </span>
  );
}

function Foto({ diputat, color, size }: { diputat: DiputatRow; color: string; size: number }) {
  const [error, setError] = useState(false);
  if (diputat.foto && !error) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={diputat.foto}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setError(true)}
        className="rounded-full object-cover shrink-0 bg-slate-100"
        style={{ width: size, height: size, boxShadow: `0 0 0 2px ${color}` }}
      />
    );
  }
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-semibold shrink-0 select-none"
      style={{ width: size, height: size, background: color, color: textSobre(color), fontSize: Math.max(9, Math.round(size * 0.38)) }}
    >
      {inicialsDiputat(diputat.nomComplet)}
    </span>
  );
}

function GrupCard({
  grup, color, escons, pare, seleccionat, onSelect, canEdit, onPatch,
}: {
  grup: GrupRow;
  color: string;
  escons: number;
  pare: GrupRow | null;
  seleccionat: boolean;
  onSelect: () => void;
  canEdit: boolean;
  onPatch: (body: Record<string, unknown>, ok?: string) => void;
}) {
  const portaveu = grup.carrecs?.find((c) => /portaveu/i.test(c.carrec) && !/adjunt/i.test(c.carrec));
  return (
    <div
      className={`relative rounded-card border bg-surface shadow-card transition-all ${seleccionat ? "border-brand ring-2 ring-brand/20" : "border-border hover:border-slate-300"}`}
    >
      <span className="absolute inset-y-0 left-0 w-[4px] rounded-l-card" style={{ background: color }} aria-hidden />
      <div className="flex items-start gap-8 pl-14 pr-6 py-10">
        <button type="button" onClick={onSelect} className="flex-1 min-w-0 text-left" aria-pressed={seleccionat}>
          <p className="text-[13px] font-bold text-text-primary flex items-center gap-6">
            <span className="truncate">{etiquetaGrup(grup)}</span>
            {grup.propi && <Star size={12} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Grup propi" />}
          </p>
          <p className="text-[11px] text-text-secondary truncate" title={grup.nom}>{grup.nom}</p>
          <div className="flex flex-wrap items-center gap-5 mt-6">
            <span className="text-[18px] font-bold text-text-primary tabular-nums leading-none">{escons}</span>
            <span className="text-[11px] text-text-tertiary mr-4">escons</span>
            {grup.tipus !== "GRUP" && (
              <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-border bg-background text-text-secondary">
                {GRUP_TIPUS_LABELS[grup.tipus]}{pare && ` de ${etiquetaGrup(pare)}`}
              </span>
            )}
            {grup.govern && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-emerald-200 bg-emerald-50 text-emerald-700">Govern</span>}
            {grup.propi && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-amber-200 bg-amber-50 text-amber-800">Propi</span>}
          </div>
          {portaveu?.nom && <p className="text-[11px] text-text-secondary mt-5 truncate">Portaveu: {portaveu.nom}</p>}
        </button>
        {canEdit && (
          <Popover
            align="right"
            width={230}
            trigger={(_, toggle) => <IconButton label={`Opcions de ${etiquetaGrup(grup)}`} onClick={toggle} size={26}><MoreHorizontal size={14} /></IconButton>}
          >
            {(close) => (
              <div className="space-y-2">
                <MenuLabel>{etiquetaGrup(grup)}</MenuLabel>
                <MenuItem selected={grup.propi} onClick={() => { close(); onPatch({ propi: !grup.propi }, grup.propi ? "Ja no és el grup propi" : "Marcat com a grup propi"); }}>
                  <Star size={14} /> Grup propi
                </MenuItem>
                <MenuItem selected={grup.govern} onClick={() => { close(); onPatch({ govern: !grup.govern }, grup.govern ? "Ja no consta com a grup de govern" : "Marcat com a grup de govern"); }}>
                  <Landmark size={14} /> Dona suport al Govern
                </MenuItem>
                <label className="flex items-center gap-8 px-8 py-6 text-[13px] text-text-primary cursor-pointer rounded-small hover:bg-background">
                  <input
                    type="color"
                    defaultValue={color}
                    onBlur={(e) => e.target.value !== color && onPatch({ color: e.target.value }, "Color desat")}
                    className="w-[18px] h-[18px] p-0 border-0 bg-transparent cursor-pointer"
                    aria-label="Color del grup"
                  />
                  Color del grup
                </label>
                {grup.url && (
                  <a href={grup.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-8 px-8 py-6 text-[13px] text-text-primary rounded-small hover:bg-background">
                    <ExternalLink size={14} /> Fitxa a parlament.cat
                  </a>
                )}
              </div>
            )}
          </Popover>
        )}
      </div>
    </div>
  );
}

function DiputatDrawer({
  diputat: d, grup, canEdit, grupPropiEspai, onClose, onPatch,
}: {
  diputat: DiputatRow;
  grup: GrupRow | null;
  canEdit: boolean;
  grupPropiEspai: string | null;
  onClose: () => void;
  onPatch: (body: Record<string, unknown>, ok?: string) => Promise<void>;
}) {
  const [notes, setNotes] = useState(d.notes ?? "");
  const [desant, setDesant] = useState(false);
  useEffect(() => setNotes(d.notes ?? ""), [d.id, d.notes]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const color = colorGrup(grup);
  const fitxa = urlFitxaDiputat(d);
  const xarxes = Object.entries(d.xarxes ?? {}).filter(([, v]) => !!v) as Array<[string, string]>;
  const carrecs = d.carrecs ?? [];

  return (
    <BodyPortal>
      <div className="fixed inset-0 z-[150] bg-slate-900/30" onMouseDown={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Fitxa de ${d.nomComplet}`}
        className="fixed inset-y-0 right-0 z-[151] w-full max-w-[440px] bg-surface shadow-2xl border-l border-border overflow-y-auto overscroll-contain"
      >
        <div className="relative px-20 pt-20 pb-16 border-b border-border" style={{ background: `linear-gradient(135deg, ${color}22, transparent 70%)` }}>
          <IconButton label="Tancar" onClick={onClose} className="absolute top-12 right-12"><X size={16} /></IconButton>
          <div className="flex items-center gap-14">
            <Foto diputat={d} color={color} size={72} />
            <div className="min-w-0">
              <h2 className="text-[17px] font-bold text-text-primary leading-snug">{d.nomComplet}</h2>
              <div className="flex flex-wrap items-center gap-6 mt-5">
                <GrupChip grup={grup} color={color} />
                {d.propi && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-amber-200 bg-amber-50 text-amber-800">Grup propi</span>}
                {!d.actiu && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill border border-border bg-background text-text-secondary">Baixa</span>}
              </div>
              {d.carrecGrup && <p className="text-[12px] text-text-secondary mt-4">{d.carrecGrup}{grup ? ` · ${etiquetaGrup(grup)}` : ""}</p>}
            </div>
          </div>
        </div>

        <div className="px-20 py-16 space-y-18">
          <dl className="grid grid-cols-2 gap-x-12 gap-y-10 text-[12px]">
            <Dada label="Circumscripció" valor={d.circumscripcio} />
            <Dada label="Candidatura / partit" valor={d.partit} />
            <Dada label="Alta" valor={formatData(d.dataAlta)} />
            <Dada label="Baixa" valor={formatData(d.dataBaixa)} />
            <Dada label="Codi" valor={d.codi} />
            {grup && <Dada label="Grup" valor={grup.nom} />}
          </dl>

          {(d.email || d.web || xarxes.length > 0 || fitxa) && (
            <div className="space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">Contacte i xarxes</p>
              <div className="flex flex-wrap gap-6">
                {fitxa && <Enllac href={fitxa} icon={<Landmark size={13} />}>Fitxa a parlament.cat</Enllac>}
                {d.email && <Enllac href={`mailto:${d.email}`} icon={<Mail size={13} />}>{d.email}</Enllac>}
                {d.web && <Enllac href={d.web} icon={<Globe size={13} />}>Web</Enllac>}
                {xarxes.map(([k, v]) => <Enllac key={k} href={urlXarxa(k, v)} icon={<ExternalLink size={13} />}>{XARXA_LABELS[k] ?? k}</Enllac>)}
              </div>
            </div>
          )}

          {carrecs.length > 0 && (
            <div className="space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">Càrrecs ({carrecs.length})</p>
              <ul className="divide-y divide-border rounded-small border border-border">
                {carrecs.map((c, i) => (
                  <li key={i} className="px-10 py-7 text-[12px]">
                    <p className="font-semibold text-text-primary">{c.carrec}</p>
                    {c.organ && <p className="text-text-secondary">{c.organ}</p>}
                    {(c.desde || c.fins) && (
                      <p className="text-[11px] text-text-tertiary">{[formatData(c.desde ?? null) ?? "…", formatData(c.fins ?? null) ?? "actualitat"].join(" – ")}</p>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {d.biografia && (
            <div className="space-y-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">Biografia</p>
              <p className="text-[12px] text-text-primary leading-relaxed whitespace-pre-line">{d.biografia}</p>
            </div>
          )}

          {canEdit ? (
            <div className="space-y-10 pt-4 border-t border-border">
              <label className="flex items-start gap-8 text-[12px] cursor-pointer select-none pt-12">
                <input
                  type="checkbox"
                  checked={d.propi}
                  onChange={(e) => onPatch({ propi: e.target.checked }, e.target.checked ? "Marcat com a diputat del grup propi" : "Desmarcat del grup propi")}
                  className="mt-[2px] accent-brand"
                />
                <span>
                  <span className="font-semibold text-text-primary">Diputat/da del grup propi</span>
                  {grupPropiEspai && <span className="block text-text-secondary">Grup propi de l&apos;espai: {grupPropiEspai}</span>}
                </span>
              </label>
              <label className="block">
                <span className="block text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary mb-5">Notes internes</span>
                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} maxLength={5000} className={textareaCls} placeholder="Només visibles dins de l'espai" />
              </label>
              <div className="flex justify-end">
                <ActionButton
                  size="sm"
                  disabled={notes === (d.notes ?? "")}
                  loading={desant}
                  onClick={async () => { setDesant(true); await onPatch({ notes }, "Notes desades"); setDesant(false); }}
                >
                  Desar les notes
                </ActionButton>
              </div>
            </div>
          ) : (
            d.notes && (
              <div className="space-y-6">
                <p className="text-[11px] font-semibold uppercase tracking-[0.6px] text-text-secondary">Notes internes</p>
                <p className="text-[12px] text-text-primary whitespace-pre-line">{d.notes}</p>
              </div>
            )
          )}
          {!d.foto && !d.biografia && carrecs.length === 0 && !canEdit && (
            <p className="flex items-center gap-6 text-[12px] text-text-tertiary"><UserRound size={13} /> Sense més dades a la composició importada.</p>
          )}
        </div>
      </aside>
    </BodyPortal>
  );
}

function Dada({ label, valor }: { label: string; valor: string | null | undefined }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] font-bold uppercase tracking-[0.6px] text-text-tertiary">{label}</dt>
      <dd className="text-text-primary truncate" title={valor ?? undefined}>{valor || "—"}</dd>
    </div>
  );
}

function Enllac({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target={href.startsWith("mailto:") ? undefined : "_blank"}
      rel="noopener noreferrer"
      className="inline-flex items-center gap-5 h-[28px] px-10 rounded-pill border border-border bg-surface text-[12px] font-medium text-text-primary hover:border-slate-300 hover:bg-slate-50 transition-colors max-w-full"
    >
      {icon}
      <span className="truncate">{children}</span>
    </a>
  );
}
