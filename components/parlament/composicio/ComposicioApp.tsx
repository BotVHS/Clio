"use client";

/**
 * Composició del Parlament: indicadors, hemicicle amb la línia de majoria,
 * llegenda i barra d'escons, targetes dels grups, taula ordenable de diputats
 * (llista de targetes a mòbil) i fitxa lateral. Amb permís d'edició:
 * importar (JSON/CSV), marcar grups propis o de govern, color i notes, i
 * esborrar la composició.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Armchair, ExternalLink, Landmark, MoreHorizontal, Star, Trash2, Upload, Users,
} from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { GRUP_TIPUS_LABELS, CIRCUMSCRIPCIONS, legislaturaRomana, senseAccents } from "@/lib/parlament-composicio";
import { useParlament } from "../ParlamentContext";
import {
  ActionButton, CardList, CardListItem, ConfirmDialog, DataTable, EmptyState, FilterBar, FilterChip, FilterSelect, GrupChip,
  IconButton, MenuItem, MenuLabel, PersonAvatar, Popover, ResultCount, SearchInput, SectionCard, SectionHeader, SegmentedControl,
  SkeletonRows, SkeletonTiles, SortTh, StatGrid, StatTile, StatusBadge, THead, Td, Th, Tr, useSort,
} from "../ui";
import { BarraEscons, Hemicicle, LlegendaEscons } from "./Hemicicle";
import { DiputatDrawer } from "./DiputatDrawer";
import { ImportarComposicioDialog } from "./ImportarComposicioDialog";
import {
  COLOR_SENSE_GRUP, calculaSectors, colorsGrups, etiquetaGrup, formatData,
  type ComposicioData, type DiputatRow, type GrupRow,
} from "./tipus";

type Estat = "actius" | "baixes" | "tots";
type SortKey = "nom" | "grup" | "circ" | "carrec" | "estat";

async function jsonOrThrow<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || fallback);
  return data as T;
}

export function ComposicioApp() {
  const { apiBase, can, legislatura: legislaturaEspai, grupPropi } = useParlament();
  const canEdit = can("composicio", "EDIT");
  const qc = useQueryClient();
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
      const d = await jsonOrThrow<ComposicioData>(await fetch(`${apiBase}/composicio${q}`), "Error carregant la composició");
      setData(d);
      // La capçalera de l'espai i l'Inici llegeixen la composició vigent d'aquesta cache
      if (!legislatura) qc.setQueryData(["parlament-composicio", apiBase], d);
    } catch (e) {
      toastError(e instanceof Error ? e.message : "Error carregant la composició");
      setData((prev) => prev ?? { legislatura: null, legislatures: [], grups: [], diputats: [] });
    }
  }, [apiBase, legislatura]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  const grupsPerId = useMemo(() => new Map((data?.grups ?? []).map((g) => [g.id, g])), [data]);
  const colors = useMemo(() => colorsGrups(data?.grups ?? []), [data]);
  const sectors = useMemo(() => (data ? calculaSectors(data) : []), [data]);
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

  const { sorted, sort, toggle } = useSort<DiputatRow, SortKey>(
    filtrats,
    {
      nom: (d) => d.cognoms || d.nomComplet,
      grup: (d) => (d.grupId ? etiquetaGrup(grupsPerId.get(d.grupId)) : null),
      circ: (d) => d.circumscripcio,
      carrec: (d) => d.carrecGrup,
      estat: (d) => (d.actiu ? 0 : 1),
    },
    { key: "nom", dir: "asc" }
  );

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
      <div className="space-y-16" aria-busy="true" aria-label="Carregant la composició">
        <SkeletonTiles />
        <div className="h-[320px] rounded-card border border-border bg-surface animate-pulse motion-reduce:animate-none" />
        <SkeletonRows rows={5} />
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
          icon={<Armchair size={20} />}
          title="Encara no hi ha cap composició importada"
          text={
            canEdit
              ? "Importa els grups parlamentaris i els diputats de la legislatura des d'un fitxer JSON o CSV. Pots descarregar-ne les plantilles des del mateix diàleg."
              : "Quan algú amb permís d'edició importi la composició (grups i diputats), la veuràs aquí."
          }
          action={canEdit ? <ActionButton onClick={() => setImportar(true)}><Upload size={14} /> Importar la composició</ActionButton> : undefined}
        />
        {dialog}
      </div>
    );
  }

  const actius = data.diputats.filter((d) => d.actiu).length;
  const baixes = data.diputats.length - actius;
  const propis = data.diputats.filter((d) => d.actiu && d.propi).length;
  const nGrups = data.grups.filter((g) => g.tipus !== "SUBGRUP").length;
  const majoria = Math.floor(totalEscons / 2) + 1;
  const sectorPropi = sectors.find((s) => s.propi) ?? null;
  const escGovern = sectors.filter((s) => grupsPerId.get(s.key)?.govern).reduce((a, s) => a + s.escons, 0);
  const grupsVisibles = [...data.grups].sort((a, b) => {
    const ea = sectors.find((s) => s.key === a.id)?.escons ?? 0;
    const eb = sectors.find((s) => s.key === b.id)?.escons ?? 0;
    return eb - ea || a.nom.localeCompare(b.nom);
  });
  const diputatObert = obert ? data.diputats.find((d) => d.id === obert) ?? null : null;
  const filtresActius = !!(cerca || grupFiltre || circ || estat !== "actius" || nomesPropis);
  const netejaFiltres = () => { setCerca(""); setGrupFiltre(null); setCirc(""); setEstat("actius"); setNomesPropis(false); };
  const colorDe = (d: DiputatRow) => (d.grupId ? colors.get(d.grupId) ?? COLOR_SENSE_GRUP : COLOR_SENSE_GRUP);

  return (
    <div className="space-y-24 max-w-[1200px]">
      <SectionHeader
        title={
          <>
            Composició del Parlament
            {data.legislatura && <StatusBadge tone="brand" size="xs">{legislaturaRomana(data.legislatura)} legislatura</StatusBadge>}
          </>
        }
        description={
          <>
            {actius} diputats actius en {nGrups} grups
            {baixes > 0 && ` · ${baixes} baixes`}
            {propis > 0 && ` · ${propis} del grup propi`}
          </>
        }
        actions={
          <>
            {data.legislatures.length > 1 && (
              <FilterSelect label="Legislatura" value={data.legislatura ?? ""} onChange={(v) => setLegislatura(v)}>
                {data.legislatures.map((l) => <option key={l} value={l}>{legislaturaRomana(l)} legislatura</option>)}
              </FilterSelect>
            )}
            {canEdit && (
              <>
                <ActionButton size="bar" onClick={() => setImportar(true)}><Upload size={14} /> Importar</ActionButton>
                <Popover
                  align="right"
                  width={230}
                  trigger={(open, t) => (
                    <IconButton label="Més accions" onClick={t} size={32} aria-expanded={open} aria-haspopup="menu" className="border border-border bg-surface">
                      <MoreHorizontal size={16} />
                    </IconButton>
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
          </>
        }
      />

      {/* Indicadors */}
      <StatGrid>
        <StatTile label="Escons" value={totalEscons} detail={`Majoria absoluta: ${majoria}`} icon={<Armchair size={14} />} />
        <StatTile label="Grups parlamentaris" value={nGrups} detail={data.grups.length > nGrups ? `${data.grups.length - nGrups} subgrups` : "Inclou el Grup Mixt"} icon={<Users size={14} />} />
        <StatTile
          label={sectorPropi ? `Grup propi · ${sectorPropi.label}` : "Grup propi"}
          value={sectorPropi ? sectorPropi.escons : "—"}
          unit={sectorPropi ? "escons" : undefined}
          accent={sectorPropi?.color}
          icon={<Star size={14} />}
          detail={
            sectorPropi
              ? `${((sectorPropi.escons / Math.max(1, totalEscons)) * 100).toLocaleString("ca-ES", { maximumFractionDigits: 1 })} % de la cambra`
              : canEdit ? "Marca'l des de la targeta del grup" : grupPropi ?? "Sense marcar"
          }
        />
        <StatTile
          label="Suport al Govern"
          value={escGovern || "—"}
          unit={escGovern ? "escons" : undefined}
          tone={escGovern ? (escGovern >= majoria ? "success" : "warning") : "default"}
          icon={<Landmark size={14} />}
          detail={escGovern ? (escGovern >= majoria ? "Majoria absoluta" : `Falten ${majoria - escGovern} per a la majoria`) : "Cap grup marcat com a govern"}
        />
      </StatGrid>

      {/* Hemicicle + llegenda */}
      <SectionCard title="Distribució d'escons" description="Passa per sobre d'un grup o selecciona'l per filtrar els diputats." id="distribucio">
        <div className="grid grid-cols-1 gap-x-32 gap-y-16 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-center">
          <div className="space-y-8 min-w-0">
            <Hemicicle sectors={sectors} total={totalEscons} onSelect={setGrupFiltre} seleccionat={grupFiltre} />
            <BarraEscons sectors={sectors} total={totalEscons} onSelect={setGrupFiltre} seleccionat={grupFiltre} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center justify-between px-8 pb-6 text-[11px] font-medium text-text-tertiary">
              <span>Grup</span>
              <span>Escons · %</span>
            </div>
            <LlegendaEscons sectors={sectors} total={totalEscons} onSelect={setGrupFiltre} seleccionat={grupFiltre} />
          </div>
        </div>
      </SectionCard>

      {/* Grups */}
      <section className="space-y-12" aria-labelledby="grups-titol">
        <SectionHeader id="grups-titol" title="Grups parlamentaris" count={data.grups.length} as="h3" />
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 xl:grid-cols-4">
          {grupsVisibles.map((g) => (
            <GrupCard
              key={g.id}
              grup={g}
              color={colors.get(g.id) ?? COLOR_SENSE_GRUP}
              escons={sectors.find((s) => s.key === g.id)?.escons ?? data.diputats.filter((d) => d.actiu && d.grupId === g.id).length}
              total={totalEscons}
              pare={g.grupPareId ? grupsPerId.get(g.grupPareId) ?? null : null}
              seleccionat={grupFiltre === g.id}
              onSelect={() => setGrupFiltre(grupFiltre === g.id ? null : g.id)}
              canEdit={canEdit}
              onPatch={(body, ok) => patch({ tipus: "grup", id: g.id, ...body }, ok)}
            />
          ))}
        </div>
      </section>

      {/* Diputats */}
      <section className="space-y-12" aria-labelledby="diputats-titol">
        <SectionHeader
          id="diputats-titol"
          as="h3"
          title="Diputats"
          actions={<ResultCount shown={filtrats.length} total={data.diputats.length} noun="diputats" />}
        />
        <FilterBar
          right={filtresActius ? <ActionButton size="sm" variant="ghost" onClick={netejaFiltres}>Treure els filtres</ActionButton> : undefined}
        >
          <SearchInput
            value={cerca}
            onChange={(e) => setCerca(e.target.value)}
            placeholder="Cerca per nom, partit o codi"
            aria-label="Cerca diputats"
            wrapperClassName="w-full sm:w-[260px]"
          />
          <FilterSelect label="Grup" value={grupFiltre ?? ""} onChange={(v) => setGrupFiltre(v || null)} active={!!grupFiltre} className="flex-1 sm:flex-none min-w-[140px]">
            <option value="">Tots els grups</option>
            {data.grups.map((g) => <option key={g.id} value={g.id}>{g.tipus === "SUBGRUP" ? "↳ " : ""}{etiquetaGrup(g)}</option>)}
            {sectors.some((s) => s.key === "__sense") && <option value="__sense">Sense grup</option>}
          </FilterSelect>
          {circumscripcions.length > 0 && (
            <FilterSelect label="Circumscripció" value={circ} onChange={setCirc} active={!!circ} className="flex-1 sm:flex-none min-w-[150px]">
              <option value="">Totes les circumscripcions</option>
              {circumscripcions.map((c) => <option key={c} value={c}>{c}</option>)}
            </FilterSelect>
          )}
          <SegmentedControl<Estat>
            label="Estat"
            value={estat}
            onChange={setEstat}
            size="sm"
            options={[
              { value: "actius", label: "Actius", count: actius },
              ...(baixes > 0 ? [{ value: "baixes" as const, label: "Baixes", count: baixes }] : []),
              { value: "tots", label: "Tots" },
            ]}
          />
          {propis > 0 && (
            <FilterChip active={nomesPropis} onClick={() => setNomesPropis((v) => !v)}>
              <Star size={12} className={nomesPropis ? "fill-current" : ""} aria-hidden /> Grup propi
            </FilterChip>
          )}
        </FilterBar>

        {filtrats.length === 0 ? (
          <EmptyState
            compact
            icon={<Users size={16} />}
            title="Cap diputat amb aquests filtres"
            text="Prova amb una altra cerca o treu els filtres."
            action={<ActionButton size="sm" variant="secondary" onClick={netejaFiltres}>Treure els filtres</ActionButton>}
          />
        ) : (
          <>
            {/* Escriptori: taula ordenable amb capçalera fixa */}
            <div className="hidden md:block">
              <DataTable maxHeight="min(70vh, 720px)" label="Diputats">
                <THead>
                  <tr>
                    <SortTh label="Diputat/da" sortKey="nom" sort={sort} onSort={toggle} />
                    <SortTh label="Grup" sortKey="grup" sort={sort} onSort={toggle} />
                    <SortTh label="Circumscripció" sortKey="circ" sort={sort} onSort={toggle} />
                    <SortTh label="Càrrec al grup" sortKey="carrec" sort={sort} onSort={toggle} className="hidden lg:table-cell" />
                    <SortTh label="Estat" sortKey="estat" sort={sort} onSort={toggle} />
                    <Th className="w-[1%]"><span className="sr-only">Obrir</span></Th>
                  </tr>
                </THead>
                <tbody>
                  {sorted.map((d) => {
                    const g = d.grupId ? grupsPerId.get(d.grupId) ?? null : null;
                    const color = colorDe(d);
                    return (
                      <Tr key={d.id} onActivate={() => setObert(d.id)} selected={obert === d.id} muted={!d.actiu} label={`Obrir la fitxa de ${d.nomComplet}`}>
                        <Td>
                          <span className="flex items-center gap-10 min-w-0">
                            <PersonAvatar nom={d.nomComplet} foto={d.foto} color={color} size={32} />
                            <span className="min-w-0">
                              <span className="flex items-center gap-5 font-semibold text-text-primary">
                                <span className="truncate">{d.nomComplet}</span>
                                {d.propi && <Star size={11} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Grup propi" />}
                              </span>
                              {d.partit && <span className="block text-[12px] text-text-secondary truncate max-w-[300px]">{d.partit}</span>}
                            </span>
                          </span>
                        </Td>
                        <Td>{g ? <GrupChip label={etiquetaGrup(g)} color={color} title={g.nom} propi={g.propi} /> : <span className="text-[12px] text-text-tertiary">Sense grup</span>}</Td>
                        <Td className="text-text-secondary whitespace-nowrap">{d.circumscripcio ?? <span className="text-text-tertiary">—</span>}</Td>
                        <Td className="text-text-secondary hidden lg:table-cell">{d.carrecGrup ?? <span className="text-text-tertiary">—</span>}</Td>
                        <Td><EstatDiputat diputat={d} /></Td>
                        <Td align="right">
                          <span className="text-[12px] font-medium text-brand opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 transition-opacity whitespace-nowrap" aria-hidden>
                            Fitxa →
                          </span>
                        </Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </div>

            {/* Mòbil: llista de targetes */}
            <CardList label="Diputats" className="md:hidden">
              {sorted.map((d) => {
                const g = d.grupId ? grupsPerId.get(d.grupId) ?? null : null;
                const color = colorDe(d);
                return (
                  <CardListItem key={d.id} onActivate={() => setObert(d.id)} muted={!d.actiu} label={`Obrir la fitxa de ${d.nomComplet}`}>
                    <span className="flex items-center gap-12">
                      <PersonAvatar nom={d.nomComplet} foto={d.foto} color={color} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-5 text-[14px] font-semibold text-text-primary">
                          <span className="truncate">{d.nomComplet}</span>
                          {d.propi && <Star size={11} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Grup propi" />}
                        </span>
                        <span className="flex flex-wrap items-center gap-x-8 gap-y-4 mt-4">
                          {g ? <GrupChip label={etiquetaGrup(g)} color={color} size="xs" /> : <span className="text-[11px] text-text-tertiary">Sense grup</span>}
                          {d.circumscripcio && <span className="text-[12px] text-text-secondary">{d.circumscripcio}</span>}
                          {!d.actiu && <EstatDiputat diputat={d} />}
                        </span>
                        {d.carrecGrup && <span className="block text-[12px] text-text-secondary mt-3 truncate">{d.carrecGrup}</span>}
                      </span>
                    </span>
                  </CardListItem>
                );
              })}
            </CardList>
          </>
        )}
      </section>

      <DiputatDrawer
        diputat={diputatObert}
        grup={diputatObert?.grupId ? grupsPerId.get(diputatObert.grupId) ?? null : null}
        color={diputatObert ? colorDe(diputatObert) : COLOR_SENSE_GRUP}
        canEdit={canEdit}
        grupPropiEspai={grupPropi}
        onClose={() => setObert(null)}
        onPatch={(body, ok) => (diputatObert ? patch({ tipus: "diputat", id: diputatObert.id, ...body }, ok) : Promise.resolve())}
      />

      {dialog}

      <ConfirmDialog
        open={esborrar}
        onClose={() => setEsborrar(false)}
        onConfirm={esborraTot}
        loading={esborrant}
        title="Esborrar la composició"
        confirmLabel="Esborrar"
        confirmIcon={<Trash2 size={14} />}
      >
        S&apos;esborraran tots els grups i diputats{data.legislatura ? ` de la ${legislaturaRomana(data.legislatura)} legislatura` : ""} d&apos;aquest espai,
        incloses les marques de grup propi, de govern, els colors i les notes. Es pot tornar a importar en qualsevol moment.
      </ConfirmDialog>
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

function EstatDiputat({ diputat: d }: { diputat: DiputatRow }) {
  return d.actiu ? (
    <StatusBadge tone="success" dot size="xs">Actiu</StatusBadge>
  ) : (
    <StatusBadge tone="neutral" size="xs" title={d.dataBaixa ? `Baixa el ${formatData(d.dataBaixa)}` : undefined}>
      Baixa{d.dataBaixa && ` · ${formatData(d.dataBaixa)}`}
    </StatusBadge>
  );
}

function GrupCard({
  grup, color, escons, total, pare, seleccionat, onSelect, canEdit, onPatch,
}: {
  grup: GrupRow;
  color: string;
  escons: number;
  total: number;
  pare: GrupRow | null;
  seleccionat: boolean;
  onSelect: () => void;
  canEdit: boolean;
  onPatch: (body: Record<string, unknown>, ok?: string) => void;
}) {
  const portaveu = grup.carrecs?.find((c) => /portaveu/i.test(c.carrec) && !/adjunt/i.test(c.carrec));
  const percent = total > 0 ? (escons / total) * 100 : 0;
  return (
    <article
      className={`relative min-w-0 flex flex-col rounded-card border bg-surface shadow-card transition-[border-color,box-shadow] motion-reduce:transition-none ${
        seleccionat ? "border-brand ring-2 ring-brand/15" : "border-border hover:border-slate-300 hover:shadow-card-md"
      }`}
    >
      <div className="flex items-start gap-6 pl-14 pr-6 pt-12">
        <button type="button" onClick={onSelect} className="flex-1 min-w-0 text-left rounded-small" aria-pressed={seleccionat} aria-label={`Filtrar pels diputats de ${grup.nom}`}>
          <span className="flex items-center gap-6">
            <span className="w-[10px] h-[10px] rounded-[3px] shrink-0" style={{ background: color }} aria-hidden />
            <span className="text-[14px] font-semibold text-text-primary truncate">{etiquetaGrup(grup)}</span>
            {grup.propi && <Star size={12} className="text-amber-500 fill-amber-400 shrink-0" aria-label="Grup propi" />}
          </span>
          <span className="block text-[12px] text-text-secondary truncate mt-2" title={grup.nom}>{grup.nom}</span>
        </button>
        {canEdit && (
          <Popover
            align="right"
            width={240}
            trigger={(open, toggle) => (
              <IconButton label={`Opcions de ${etiquetaGrup(grup)}`} onClick={toggle} size={32} aria-expanded={open} aria-haspopup="menu">
                <MoreHorizontal size={15} />
              </IconButton>
            )}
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
      <div className="px-14 pt-10 pb-12 mt-auto space-y-8">
        <div className="flex items-baseline gap-6">
          <span className="text-[24px] font-semibold tracking-[-0.5px] text-text-primary tabular-nums leading-none">{escons}</span>
          <span className="text-[12px] text-text-tertiary">escons</span>
          <span className="ml-auto text-[12px] text-text-secondary tabular-nums">{percent.toLocaleString("ca-ES", { maximumFractionDigits: 1 })} %</span>
        </div>
        <span className="block h-[4px] rounded-full bg-slate-100 overflow-hidden" aria-hidden>
          <span className="block h-full rounded-full" style={{ width: `${percent}%`, background: color }} />
        </span>
        {(grup.tipus !== "GRUP" || grup.govern || grup.propi) && (
          <div className="flex flex-wrap items-center gap-4">
            {grup.tipus !== "GRUP" && <StatusBadge size="xs">{GRUP_TIPUS_LABELS[grup.tipus]}{pare && ` de ${etiquetaGrup(pare)}`}</StatusBadge>}
            {grup.govern && <StatusBadge size="xs" tone="success">Govern</StatusBadge>}
            {grup.propi && <StatusBadge size="xs" tone="warning">Grup propi</StatusBadge>}
          </div>
        )}
        {portaveu?.nom && (
          <p className="text-[12px] text-text-secondary truncate">
            <span className="text-text-tertiary">Portaveu · </span>{portaveu.nom}
          </p>
        )}
      </div>
    </article>
  );
}
