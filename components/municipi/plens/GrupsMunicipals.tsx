"use client";

/**
 * Pestanya «Grups municipals»: composició del consistori (hemicicle, govern i
 * oposició, majoria absoluta), alcaldia, grups amb els seus membres i gestió
 * de grups i regidors. Aquestes dades serveixen per identificar qui parla a
 * les transcripcions dels plens.
 */

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, ChevronDown, ExternalLink, Landmark, Mail, Pencil, Plus, RotateCcw, UserPlus, Users, Wand2,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { Skeleton } from "@/components/ui/Skeleton";
import { ActionButton, EmptyState, IconButton, ToolButton } from "@/components/municipi/tauler/ui";
import { GRUP_NO_ADSCRIT, REGIDOR_ROL_LABEL, type GrupMunicipal, type Regidor } from "@/lib/municipi-grups";
import { useGrups, useGrupsIndex, type GrupsIndex } from "./useGrups";
import { AvatarRegidor, COLOR_SENSE_GRUP, textSobre } from "./regidors-ui";
import { Hemicicle, type Seient } from "./Hemicicle";
import { GrupDialog, RegidorDialog, type RegidorDialogInicial } from "./GrupsDialogs";
import {
  COLOR_NO_ADSCRIT, ambArticle, avuiDia, canvisConsistori, clauGrupEnDia, diaAnterior, diaDe, elDia, enCarrec, formatDia, haviaSortit, infoClau,
  type CanviConsistori, type ClauGrup, type InfoGrup,
} from "./consistori/model";
import { DataComposicio } from "./consistori/DataComposicio";
import { CanvisConsistori } from "./consistori/CanvisConsistori";
import { MembreAccions, hrefFitxaRegidor, type AccionsMembre } from "./consistori/MembreAccions";
import { RelleuDialog } from "./consistori/RelleuDialog";
import { CanviGrupDialog } from "./consistori/CanviGrupDialog";
import { HistorialDialog } from "./consistori/HistorialDialog";
import { ReatribuirDialog } from "./consistori/ReatribuirDialog";

type Dialeg =
  | { t: "grup"; grup: GrupMunicipal | null }
  | { t: "regidor"; regidor: Regidor | null; inicial?: RegidorDialogInicial }
  | { t: "relleu" | "canvi" | "historial"; id: string }
  | { t: "reatribuir"; id: string | null }
  | null;

interface Accions extends AccionsMembre {
  nouGrup: () => void;
  editaGrup: (g: GrupMunicipal) => void;
  nouRegidor: (inicial?: RegidorDialogInicial) => void;
}

/** Context de la vista: dia que es mostra i si és avui. */
interface Vista {
  dia: string;
  esAvui: boolean;
}

/** Grup «visual» per als avatars quan la clau no és un grup real (no adscrits, sense grup). */
function grupVisual(info: InfoGrup): GrupMunicipal {
  return info.grup ?? { id: "", nom: info.nom, sigles: null, color: info.color, govern: false, descripcio: null, web: null, ordre: 0, actiu: true };
}

export function GrupsMunicipals() {
  const { can } = useMunicipi();
  const potEditar = can("plens", "EDIT");
  const potEliminar = can("plens.eliminar", "EDIT");
  const { data, isLoading, isError, error, refetch, isFetching } = useGrups();
  const index = useGrupsIndex(data);
  const [dialeg, setDialeg] = useState<Dialeg>(null);
  /** "" = avui */
  const [diaTriat, setDiaTriat] = useState("");
  const avui = avuiDia();
  const dia = diaTriat || avui;
  const vista: Vista = { dia, esAvui: dia === avui };
  const canvis = useMemo(() => canvisConsistori(index.regidors), [index.regidors]);
  const tanca = () => setDialeg(null);

  const accions: Accions = {
    nouGrup: () => setDialeg({ t: "grup", grup: null }),
    editaGrup: (g) => setDialeg({ t: "grup", grup: g }),
    nouRegidor: (inicial) => setDialeg({ t: "regidor", regidor: null, inicial }),
    editaRegidor: (r) => setDialeg({ t: "regidor", regidor: r }),
    historial: (r) => setDialeg({ t: "historial", id: r.id }),
    relleu: (r) => setDialeg({ t: "relleu", id: r.id }),
    canviGrup: (r) => setDialeg({ t: "canvi", id: r.id }),
    reatribuir: (r) => setDialeg({ t: "reatribuir", id: r?.id ?? null }),
  };
  const veureDia = (d: string) => setDiaTriat(d === avui ? "" : d);
  const regidorDe = (id: string | null) => (id ? index.regidorPerId.get(id) ?? null : null);
  const teDades = index.grups.length > 0 || index.regidors.length > 0;

  let contingut: React.ReactNode;
  if (isLoading) contingut = <GrupsSkeleton />;
  else if (isError && !data)
    contingut = (
      <EmptyState
        className="border border-red-200 rounded-card bg-red-50/40"
        icon={<AlertTriangle size={20} className="text-red-500" />}
        title="No s'han pogut carregar els grups municipals"
        text={error instanceof Error ? error.message : undefined}
        action={
          <ActionButton variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        }
      />
    );
  else if (!teDades)
    contingut = (
      <EmptyState
        className="border border-dashed border-border rounded-card bg-surface"
        icon={<Landmark size={20} />}
        title="Encara no hi ha cap grup municipal"
        text={
          potEditar
            ? "Dona d'alta els grups i els regidors del consistori: en veuràs la composició i podràs identificar qui parla a cada ple."
            : "Quan algú amb permís d'edició doni d'alta els grups i els regidors, apareixeran aquí."
        }
        action={
          potEditar ? (
            <div className="flex flex-wrap justify-center gap-8">
              <ActionButton onClick={accions.nouGrup}>
                <Plus size={14} aria-hidden /> Crea el primer grup
              </ActionButton>
              <ActionButton variant="secondary" onClick={() => accions.nouRegidor()}>
                <UserPlus size={14} aria-hidden /> Afegeix regidors
              </ActionButton>
            </div>
          ) : undefined
        }
      />
    );
  else
    contingut = (
      <Consistori index={index} vista={vista} potEditar={potEditar} accions={accions} canvis={canvis} onVeureDia={veureDia} onTornaAvui={() => setDiaTriat("")} />
    );

  return (
    <div className="max-w-5xl space-y-16">
      <div className="flex flex-wrap items-end gap-12">
        <div className="flex-1 min-w-[220px]">
          <h2 className="text-[18px] font-bold text-text-primary leading-tight">Grups municipals</h2>
          <p className="text-[13px] text-text-secondary mt-2">Composició del consistori i els seus canvis. Serveix per identificar qui parla a les transcripcions dels plens.</p>
        </div>
        {potEditar && data && teDades && (
          <div className="flex flex-wrap gap-8">
            <ActionButton variant="secondary" size="bar" onClick={accions.nouGrup}>
              <Plus size={14} aria-hidden /> Nou grup
            </ActionButton>
            <ActionButton size="bar" onClick={() => accions.nouRegidor()}>
              <UserPlus size={14} aria-hidden /> Afegeix regidors
            </ActionButton>
          </div>
        )}
      </div>

      {data && teDades && (
        <div className="space-y-10">
          <div className="flex flex-wrap items-center gap-8">
            <DataComposicio dia={diaTriat} avui={avui} onChange={setDiaTriat} canvis={canvis} />
            {potEditar && (
              <ToolButton onClick={() => accions.reatribuir(null)} className="h-[36px] ml-auto" title="Passa torns de plens antics d'una persona a una altra">
                <Wand2 size={13} aria-hidden /> Corregeix atribucions
              </ToolButton>
            )}
          </div>
          <div aria-live="polite">
            {!vista.esAvui && (
              <div className="flex flex-wrap items-center gap-x-12 gap-y-6 rounded-small border border-sky-200 bg-sky-50 px-12 py-8 text-[13px] text-sky-800">
                <span className="flex-1 min-w-[200px]">
                  Mostrant el consistori tal com era <strong className="font-semibold">{elDia(dia)}</strong>: qui tenia l&apos;acta i a quin grup pertanyia aquell dia.
                </span>
                <ActionButton variant="secondary" size="sm" onClick={() => setDiaTriat("")} className="h-[32px]">
                  <RotateCcw size={12} aria-hidden /> Torna a avui
                </ActionButton>
              </div>
            )}
          </div>
        </div>
      )}

      {contingut}

      {potEditar && (
        <>
          <GrupDialog open={dialeg?.t === "grup"} onClose={tanca} grup={dialeg?.t === "grup" ? dialeg.grup : null} index={index} potEliminar={potEliminar} />
          <RegidorDialog
            open={dialeg?.t === "regidor"}
            onClose={tanca}
            regidor={dialeg?.t === "regidor" ? dialeg.regidor : null}
            inicial={dialeg?.t === "regidor" ? dialeg.inicial : undefined}
            index={index}
            potEliminar={potEliminar}
            onRelleu={accions.relleu}
          />
          <RelleuDialog open={dialeg?.t === "relleu"} onClose={tanca} regidor={dialeg?.t === "relleu" ? regidorDe(dialeg.id) : null} index={index} />
          <CanviGrupDialog
            open={dialeg?.t === "canvi"}
            onClose={tanca}
            regidor={dialeg?.t === "canvi" ? regidorDe(dialeg.id) : null}
            index={index}
            onHistorial={accions.historial}
          />
          <ReatribuirDialog open={dialeg?.t === "reatribuir"} onClose={tanca} regidor={dialeg?.t === "reatribuir" ? regidorDe(dialeg.id) : null} index={index} />
        </>
      )}
      <HistorialDialog
        open={dialeg?.t === "historial"}
        onClose={tanca}
        regidor={dialeg?.t === "historial" ? regidorDe(dialeg.id) : null}
        index={index}
        potEditar={potEditar}
        accions={{ onCanviGrup: accions.canviGrup, onRelleu: accions.relleu, onReatribuir: accions.reatribuir, onObre: accions.historial }}
      />
    </div>
  );
}

function GrupsSkeleton() {
  return (
    <div className="space-y-16" aria-busy="true" aria-label="Carregant els grups municipals">
      <Skeleton className="h-[36px] w-[240px]" />
      <div className="bg-surface border border-border rounded-card p-16 grid md:grid-cols-[minmax(0,1fr)_280px] gap-16">
        <Skeleton className="h-[200px] rounded-card" />
        <div className="space-y-10">
          <Skeleton className="h-[16px] w-2/3" />
          <Skeleton className="h-[16px] w-1/2" />
          <Skeleton className="h-[16px] w-3/4" />
          <Skeleton className="h-[10px] w-full mt-16" />
        </div>
      </div>
      <div className="grid sm:grid-cols-2 gap-12">
        <Skeleton className="h-[180px] rounded-card" />
        <Skeleton className="h-[180px] rounded-card" />
      </div>
    </div>
  );
}

// ─── Consistori ──────────────────────────────────────────────────────────────

function Consistori({
  index,
  vista,
  potEditar,
  accions,
  canvis,
  onVeureDia,
  onTornaAvui,
}: {
  index: GrupsIndex;
  vista: Vista;
  potEditar: boolean;
  accions: Accions;
  canvis: CanviConsistori[];
  onVeureDia: (dia: string) => void;
  onTornaAvui: () => void;
}) {
  const { grups, regidors, grupPerId } = index;
  const { dia, esAvui } = vista;

  const m = useMemo(() => {
    const enCarrecDia = regidors.filter((r) => enCarrec(r, dia, esAvui));
    const clau = new Map<string, ClauGrup>(enCarrecDia.map((r) => [r.id, clauGrupEnDia(r, dia, grupPerId)]));
    const consistori = enCarrecDia.filter((r) => r.rol !== "ALTRES");
    const membresDe = (k: ClauGrup) => consistori.filter((r) => clau.get(r.id) === k);
    const antics = regidors.filter((r) => haviaSortit(r, dia, esAvui));
    const futurs = regidors.filter((r) => !enCarrec(r, dia, esAvui) && !haviaSortit(r, dia, esAvui));
    return {
      clau,
      consistori,
      membresDe,
      alcalde: consistori.find((r) => r.rol === "ALCALDE") ?? null,
      noAdscrits: membresDe(GRUP_NO_ADSCRIT),
      senseGrup: membresDe(""),
      altres: enCarrecDia.filter((r) => r.rol === "ALTRES"),
      antics,
      futurs,
      grupsVisibles: grups.filter((g) => (esAvui ? true : g.actiu) || membresDe(g.id).length > 0),
    };
  }, [regidors, grups, grupPerId, dia, esAvui]);

  const infoDe = (r: Regidor) => infoClau(m.clau.get(r.id) ?? "", grupPerId);
  const fila = { index, potEditar, accions, vista };

  const targetaCanvis = (
    <CanvisConsistori
      canvis={canvis}
      index={index}
      diaActiu={dia}
      onVeure={onVeureDia}
      onObre={accions.historial}
      buit={potEditar ? "Encara no hi ha cap canvi registrat. Quan algú deixi l'acta o canviï de grup, fes-ho des del menú ··· del regidor: les estadístiques de cada ple faran servir la composició d'aquell dia." : undefined}
    />
  );

  return (
    <div className="space-y-16">
      <Composicio index={index} consistori={m.consistori} clau={m.clau} vista={vista} onTornaAvui={onTornaAvui} />

      {canvis.length > 0 && targetaCanvis}

      {m.alcalde && <AlcaldiaCard regidor={m.alcalde} info={infoDe(m.alcalde)} potEditar={potEditar} accions={accions} />}

      {m.grupsVisibles.length > 0 && (
        <section aria-labelledby="grups-titol" className="space-y-10">
          <h3 id="grups-titol" className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
            Grups{" "}
            <span className="tabular-nums text-text-tertiary">
              · {m.grupsVisibles.filter((g) => m.membresDe(g.id).length > 0 || (esAvui && g.actiu)).length}
            </span>
            {!esAvui && <span className="normal-case tracking-normal font-normal text-text-tertiary"> · {formatDia(dia)}</span>}
          </h3>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-12 items-start">
            {m.grupsVisibles.map((g) => (
              <li key={g.id} id={`grup-${g.id}`} className="scroll-mt-[80px]">
                <GrupCard grup={g} membres={m.membresDe(g.id)} {...fila} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {m.noAdscrits.length > 0 && (
        <LlistaSeccio
          id="no-adscrits"
          titol="No adscrits"
          text="Regidors que han deixat el seu grup però conserven l'acta."
          color={COLOR_NO_ADSCRIT}
          regidors={m.noAdscrits}
          infoDe={infoDe}
          {...fila}
        />
      )}

      {m.senseGrup.length > 0 && (
        <LlistaSeccio
          id="sense-grup"
          titol="Sense grup"
          text="Regidors pendents d'assignar a un grup."
          color={COLOR_SENSE_GRUP}
          regidors={m.senseGrup}
          infoDe={infoDe}
          {...fila}
        />
      )}

      {(m.altres.length > 0 || (potEditar && esAvui)) && (
        <LlistaSeccio
          id="altres"
          titol="Secretaria i altres"
          text="Persones que intervenen als plens sense ser regidores: secretaria, intervenció, personal tècnic..."
          color={COLOR_SENSE_GRUP}
          regidors={m.altres}
          infoDe={infoDe}
          onAfegeix={potEditar && esAvui ? () => accions.nouRegidor({ grupId: null, rol: "ALTRES" }) : undefined}
          {...fila}
        />
      )}

      {canvis.length === 0 && targetaCanvis}

      {(m.antics.length > 0 || m.futurs.length > 0) && <Antics antics={m.antics} futurs={m.futurs} {...fila} />}
    </div>
  );
}

// ─── Composició (hemicicle) ──────────────────────────────────────────────────

interface FilaComposicio {
  key: string;
  info: InfoGrup;
  href: string;
  membres: Regidor[];
}

function Composicio({
  index,
  consistori,
  clau,
  vista,
  onTornaAvui,
}: {
  index: GrupsIndex;
  consistori: Regidor[];
  clau: Map<string, ClauGrup>;
  vista: Vista;
  onTornaAvui: () => void;
}) {
  const { grupPerId } = index;
  const n = consistori.length;
  const majoria = Math.floor(n / 2) + 1;

  const { seients, files, govern } = useMemo(() => {
    // Govern a l'esquerra, després oposició, no adscrits i sense grup; dins de cada grup, alcaldia primer
    const ordreGrups = [...index.grups].sort((a, b) => Number(b.govern) - Number(a.govern) || a.ordre - b.ordre);
    const de = (k: ClauGrup) => consistori.filter((r) => (clau.get(r.id) ?? "") === k);
    const files: FilaComposicio[] = [];
    for (const g of ordreGrups) {
      const m = de(g.id);
      if (m.length) files.push({ key: g.id, info: infoClau(g.id, grupPerId), href: `#grup-${g.id}`, membres: m });
    }
    const na = de(GRUP_NO_ADSCRIT);
    if (na.length) files.push({ key: GRUP_NO_ADSCRIT, info: { ...infoClau(GRUP_NO_ADSCRIT, grupPerId), nom: "No adscrits" }, href: "#no-adscrits", membres: na });
    const sg = de("");
    if (sg.length) files.push({ key: "_sense", info: infoClau("", grupPerId), href: "#sense-grup", membres: sg });
    const seients: Seient[] = files.flatMap((f) =>
      f.membres.map((r) => ({
        id: r.id,
        nom: r.nom,
        color: f.info.color,
        grup: f.info.curt,
        alcalde: r.rol === "ALCALDE",
        contorn: f.key === "_sense",
      })),
    );
    const govern = files.filter((f) => f.info.grup?.govern).reduce((a, f) => a + f.membres.length, 0);
    return { seients, files, govern };
  }, [index.grups, consistori, clau, grupPerId]);

  const oposicio = n - govern;
  const teMajoria = govern >= majoria;
  const titolId = "composicio-titol";

  return (
    <section aria-labelledby={titolId} className="bg-surface border border-border rounded-card shadow-card p-14 sm:p-20">
      <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2 mb-12">
        <h3 id={titolId} className="text-[11px] font-bold uppercase tracking-[1.5px] text-text-secondary">
          Composició del ple
        </h3>
        <span className="text-[12px] text-text-tertiary">{vista.esAvui ? "avui" : formatDia(vista.dia, true)}</span>
      </div>

      {n === 0 ? (
        <EmptyState
          compact
          icon={<Users size={16} />}
          title="Ningú no tenia l'acta aquest dia"
          text="Segons les dates d'alta i baixa registrades, en aquesta data no hi havia cap regidor al consistori."
          action={
            !vista.esAvui ? (
              <ActionButton variant="secondary" size="sm" onClick={onTornaAvui} className="h-[32px]">
                <RotateCcw size={12} aria-hidden /> Torna a avui
              </ActionButton>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_300px] gap-20 md:gap-24 items-center">
          <div>
            <Hemicicle seients={seients} majoria={majoria} etiqueta={vista.esAvui ? undefined : elDia(vista.dia)} />
            <p className="mt-6 text-center text-[11px] text-text-tertiary">
              La línia discontínua marca la meitat · Majoria absoluta: <strong className="text-text-secondary tabular-nums">{majoria}</strong>
            </p>
          </div>

          <div className="space-y-16 min-w-0">
            <ul className="space-y-2" aria-label="Regidors per grup">
              {files.map((f) => (
                <li key={f.key}>
                  <a href={f.href} className="flex items-center gap-8 min-h-[32px] px-6 -mx-6 rounded-small hover:bg-background transition-colors">
                    <span
                      className="w-[12px] h-[12px] rounded-[3px] shrink-0"
                      style={f.key === "_sense" ? { border: `1.5px dashed ${f.info.color}` } : { backgroundColor: f.info.color }}
                      aria-hidden
                    />
                    <span className="flex-1 min-w-0 text-[13px] text-text-primary truncate">
                      {f.info.grup ? (
                        <>
                          {f.info.grup.sigles && <span className="font-semibold">{f.info.grup.sigles} </span>}
                          <span className={f.info.grup.sigles ? "text-text-secondary" : ""}>{f.info.grup.nom}</span>
                        </>
                      ) : (
                        <span className="text-text-secondary">{f.info.nom}</span>
                      )}
                    </span>
                    {f.info.grup?.govern && <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-emerald-50 text-emerald-700 border border-emerald-200">Govern</span>}
                    <span className="w-[28px] text-right text-[14px] font-bold tabular-nums text-text-primary">{f.membres.length}</span>
                  </a>
                </li>
              ))}
            </ul>

            <div className="space-y-6">
              <div className="flex items-baseline justify-between gap-8 text-[12px]">
                <span className="font-semibold text-emerald-700">
                  Govern <span className="tabular-nums">{govern}</span>
                </span>
                <span className="font-semibold text-text-secondary">
                  <span className="tabular-nums">{oposicio}</span> Oposició
                </span>
              </div>
              <div
                className="relative h-[10px] rounded-full bg-slate-200 overflow-visible"
                role="img"
                aria-label={`Govern ${govern} regidors, oposició ${oposicio}. Majoria absoluta ${majoria}.`}
              >
                <div
                  className="absolute inset-y-0 left-0 rounded-l-full bg-emerald-500 transition-all motion-reduce:transition-none"
                  style={{ width: `${n ? (govern / n) * 100 : 0}%`, borderRadius: govern === n ? 9999 : undefined }}
                />
                <span className="absolute -top-[4px] -bottom-[4px] w-[2px] bg-text-primary rounded-full" style={{ left: `calc(${(majoria / n) * 100}% - 1px)` }} aria-hidden />
              </div>
              <p className={`text-[12px] ${teMajoria ? "text-emerald-700" : govern ? "text-amber-800" : "text-text-tertiary"}`}>
                {govern === 0
                  ? "Marca quins grups formen el govern per veure'n la majoria."
                  : teMajoria
                    ? `El govern té majoria absoluta (${govern} de ${n}).`
                    : `Govern en minoria: li ${majoria - govern === 1 ? "falta 1 regidor" : `falten ${majoria - govern} regidors`} per a la majoria absoluta.`}
              </p>
              {!vista.esAvui && govern > 0 && (
                <p className="text-[11px] text-text-tertiary">Govern i oposició segons la posició actual de cada grup.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ─── Alcaldia ────────────────────────────────────────────────────────────────

interface FilaProps {
  index: GrupsIndex;
  potEditar: boolean;
  accions: Accions;
  vista: Vista;
}

function AlcaldiaCard({ regidor, info, potEditar, accions }: { regidor: Regidor; info: InfoGrup; potEditar: boolean; accions: Accions }) {
  const { basePath } = useMunicipi();
  const grup = grupVisual(info);
  const fitxa = hrefFitxaRegidor(basePath, regidor.id);
  return (
    <section aria-label="Alcaldia" className="relative bg-surface border border-border rounded-card shadow-card overflow-hidden">
      <span className="absolute inset-y-0 left-0 w-[4px]" style={{ backgroundColor: info.color }} aria-hidden />
      <div className="flex items-start gap-14 sm:gap-16 p-14 sm:p-18 pl-18 sm:pl-24">
        <Link href={fitxa} tabIndex={-1} aria-hidden className="inline-flex shrink-0 rounded-full">
          <AvatarRegidor regidor={regidor} grup={grup} size={56} className="sm:hidden" />
          <AvatarRegidor regidor={regidor} grup={grup} size={72} className="hidden sm:inline-flex" />
        </Link>
        <div className="flex-1 min-w-0 space-y-4">
          <p className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-secondary">{REGIDOR_ROL_LABEL.ALCALDE}</p>
          <h3 className="text-[18px] sm:text-[20px] font-bold text-text-primary leading-tight break-words">
            <Link href={fitxa} className="hover:text-brand hover:underline underline-offset-2 decoration-1 rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
              {regidor.nom}
            </Link>
          </h3>
          <div className="flex flex-wrap items-center gap-x-10 gap-y-4 text-[13px] text-text-secondary">
            {regidor.carrec && <span>{regidor.carrec}</span>}
            <ChipInfo info={info} className="text-[12px]" />
            {regidor.email && (
              <a href={`mailto:${regidor.email}`} className="inline-flex items-center gap-4 min-w-0 max-w-full text-[12px] hover:text-brand underline-offset-2 hover:underline">
                <Mail size={12} aria-hidden className="shrink-0" /> <span className="truncate">{regidor.email}</span>
              </a>
            )}
          </div>
          {regidor.delegacions && (
            <p className="text-[12px] text-text-secondary leading-relaxed pt-2">
              <span className="text-text-tertiary">Delegacions: </span>
              {regidor.delegacions}
            </p>
          )}
        </div>
        <MembreAccions regidor={regidor} potEditar={potEditar} accions={accions} />
      </div>
    </section>
  );
}

function ChipInfo({ info, className = "" }: { info: InfoGrup; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-4 max-w-full text-[11px] font-semibold text-text-secondary ${className}`}>
      <span className="w-[8px] h-[8px] rounded-[2px] shrink-0" style={{ backgroundColor: info.color }} aria-hidden />
      <span className="truncate">{info.curt}</span>
    </span>
  );
}

// ─── Grup ────────────────────────────────────────────────────────────────────

function GrupCard({ grup, membres, index, potEditar, accions, vista }: { grup: GrupMunicipal; membres: Regidor[] } & FilaProps) {
  const [desplegat, setDesplegat] = useState(false);
  const desc = grup.descripcio?.trim() ?? "";
  const llarga = desc.length > 180;
  const info = infoClau(grup.id, index.grupPerId);
  return (
    <article
      aria-labelledby={`grup-titol-${grup.id}`}
      className={`bg-surface border border-border rounded-card shadow-card overflow-hidden ${grup.actiu ? "" : "bg-slate-50/60"}`}
      style={{ borderTopColor: grup.color, borderTopWidth: 3 }}
    >
      <header className="flex items-start gap-10 px-14 pt-12 pb-10">
        <span
          className={`min-w-[36px] max-w-[72px] h-[36px] px-4 rounded-small flex items-center justify-center text-[11px] font-bold tracking-tight shrink-0 overflow-hidden ${grup.actiu ? "" : "opacity-60"}`}
          style={{ backgroundColor: grup.color, color: textSobre(grup.color) }}
          aria-hidden
        >
          {(grup.sigles || grup.nom).slice(0, 6)}
        </span>
        <div className="flex-1 min-w-0">
          <h4 id={`grup-titol-${grup.id}`} className="text-[15px] font-semibold text-text-primary leading-snug break-words">
            {grup.nom}
          </h4>
          <div className="flex flex-wrap items-center gap-6 mt-3">
            {grup.govern ? (
              <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-emerald-50 text-emerald-700 border border-emerald-200">Govern</span>
            ) : (
              <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-slate-100 text-slate-700 border border-slate-200">Oposició</span>
            )}
            {grup.propi && <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-violet-50 text-violet-700 border border-violet-200">El nostre grup</span>}
            {!grup.actiu && <span className="text-[11px] font-semibold px-8 py-[1px] rounded-pill bg-amber-50 text-amber-800 border border-amber-200">Inactiu</span>}
            <span className="text-[12px] text-text-tertiary tabular-nums">
              {membres.length} {membres.length === 1 ? "regidor" : "regidors"}
            </span>
          </div>
        </div>
        {potEditar && (
          <IconButton label={`Edita el grup ${grup.nom}`} onClick={() => accions.editaGrup(grup)} size={32} className="-mr-4">
            <Pencil size={14} />
          </IconButton>
        )}
      </header>

      {(desc || grup.web) && (
        <div className="px-14 pb-10 space-y-4">
          {desc && (
            <p className="text-[12px] text-text-secondary leading-relaxed whitespace-pre-line break-words">
              {llarga && !desplegat ? `${desc.slice(0, 180).trimEnd()}…` : desc}
              {llarga && (
                <button type="button" onClick={() => setDesplegat((d) => !d)} className="ml-4 font-semibold text-brand hover:underline underline-offset-2">
                  {desplegat ? "Menys" : "Més"}
                </button>
              )}
            </p>
          )}
          {grup.web && (
            <a href={grup.web} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-4 text-[12px] font-medium text-brand hover:underline underline-offset-2 max-w-full">
              <ExternalLink size={12} aria-hidden className="shrink-0" />
              <span className="truncate">{grup.web.replace(/^https:\/\/(www\.)?/i, "").replace(/\/$/, "")}</span>
            </a>
          )}
        </div>
      )}

      {membres.length > 0 ? (
        <ul className="border-t border-border divide-y divide-border/70">
          {membres.map((r) => (
            <li key={r.id}>
              <MembreFila regidor={r} info={info} index={index} potEditar={potEditar} accions={accions} vista={vista} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-14 py-12 text-[12px] text-text-tertiary">
          {vista.esAvui ? "Cap regidor en actiu en aquest grup." : "Cap regidor d'aquest grup en aquesta data."}
        </p>
      )}

      {potEditar && vista.esAvui && (
        <div className="border-t border-border px-8 py-6">
          <ActionButton variant="ghost" size="sm" onClick={() => accions.nouRegidor({ grupId: grup.id, rol: "REGIDOR" })} className="h-[32px]">
            <UserPlus size={13} aria-hidden /> Afegeix a {grup.sigles || "aquest grup"}
          </ActionButton>
        </div>
      )}
    </article>
  );
}

function MembreFila({
  regidor,
  info,
  index,
  potEditar,
  accions,
  vista,
  mostraGrup = false,
  antic = false,
}: {
  regidor: Regidor;
  info: InfoGrup;
  mostraGrup?: boolean;
  /** Fila de la llista d'antics: mostra dates i qui el va rellevar */
  antic?: boolean;
} & FilaProps) {
  const carrec = regidor.carrec || (regidor.rol === "ALCALDE" || regidor.rol === "TINENT" ? REGIDOR_ROL_LABEL[regidor.rol] : null);
  const substituit = regidor.substitueixId ? index.regidorPerId.get(regidor.substitueixId) : undefined;
  const successor = antic ? index.regidors.find((x) => x.substitueixId === regidor.id) : undefined;
  const alta = diaDe(regidor.dataAlta);
  const baixa = diaDe(regidor.dataBaixa);
  const { basePath } = useMunicipi();
  const fitxa = hrefFitxaRegidor(basePath, regidor.id);
  return (
    <div className="flex items-start gap-10 px-14 py-10">
      {/* L'avatar duplica l'enllaç del nom: fora del tabulador i dels lectors de pantalla */}
      <Link href={fitxa} tabIndex={-1} aria-hidden className="inline-flex shrink-0 rounded-full">
        <AvatarRegidor regidor={regidor} grup={grupVisual(info)} size={34} className={antic ? "opacity-80" : ""} />
      </Link>
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 min-w-0">
          <Link
            href={fitxa}
            className="min-w-0 text-[13px] font-semibold text-text-primary [overflow-wrap:anywhere] hover:text-brand hover:underline underline-offset-2 decoration-1 rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            {regidor.nom}
          </Link>
          {regidor.rol === "ALCALDE" && <span className="text-[10px] font-bold px-6 py-[1px] rounded-pill bg-text-primary text-white">Alcaldia</span>}
          {regidor.portaveu && vista.esAvui && !antic && (
            <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-brand-light text-brand border border-brand/20">Portaveu</span>
          )}
          {regidor.propi && (
            <span className="text-[10px] font-semibold px-6 py-[1px] rounded-pill bg-violet-50 text-violet-700 border border-violet-200">Dels nostres</span>
          )}
        </div>
        {(carrec || mostraGrup) && (
          <p className="flex flex-wrap items-center gap-x-8 gap-y-2 text-[12px] text-text-secondary mt-1">
            {carrec && <span>{carrec}</span>}
            {mostraGrup && <ChipInfo info={info} />}
          </p>
        )}
        {antic ? (
          <p className="text-[11px] text-text-tertiary leading-snug mt-2">
            {alta || baixa ? (
              <span className="tabular-nums">
                {alta ? formatDia(alta) : "Des de l'inici"} – {baixa ? formatDia(diaAnterior(baixa)) : "sense data de baixa"}
              </span>
            ) : (
              "Sense dates registrades"
            )}
            {regidor.motiuBaixa && <> · {regidor.motiuBaixa}</>}
            {successor && (
              <>
                {" · "}Rellevat/da per{" "}
                <button type="button" onClick={() => accions.historial(successor)} className="font-semibold text-text-secondary hover:text-brand hover:underline underline-offset-2">
                  {successor.nom}
                </button>
              </>
            )}
          </p>
        ) : (
          substituit && (
            <p className="text-[11px] text-text-tertiary leading-snug mt-2">
              Substitueix a{" "}
              <button type="button" onClick={() => accions.historial(substituit)} className="font-semibold text-text-secondary hover:text-brand hover:underline underline-offset-2">
                {substituit.nom}
              </button>
              {alta && <> des {ambArticle("de", alta, false)}</>}
            </p>
          )
        )}
        {regidor.delegacions && !antic && (
          <p className="text-[11px] text-text-tertiary leading-snug mt-2 line-clamp-2" title={regidor.delegacions}>
            {regidor.delegacions}
          </p>
        )}
      </div>
      {regidor.email && !antic && (
        <a
          href={`mailto:${regidor.email}`}
          aria-label={`Escriu a ${regidor.nom}`}
          title={regidor.email}
          className="inline-flex items-center justify-center w-[32px] h-[32px] rounded-small text-text-tertiary hover:text-text-primary hover:bg-background shrink-0"
        >
          <Mail size={14} />
        </a>
      )}
      {/* Sempre visible: amagar-lo fins al hover el feia invisible a tauletes i pantalles tàctils */}
      <MembreAccions regidor={regidor} potEditar={potEditar} accions={accions} antic={antic || !!baixa} />
    </div>
  );
}

function LlistaSeccio({
  id,
  titol,
  text,
  color,
  regidors,
  infoDe,
  onAfegeix,
  ...fila
}: {
  id: string;
  titol: string;
  text: string;
  color: string;
  regidors: Regidor[];
  infoDe: (r: Regidor) => InfoGrup;
  onAfegeix?: () => void;
} & FilaProps) {
  return (
    <section id={id} aria-labelledby={`${id}-titol`} className="scroll-mt-[80px] bg-surface border border-border rounded-card shadow-card overflow-hidden" style={{ borderTopColor: color, borderTopWidth: 3 }}>
      <header className="px-14 pt-12 pb-10">
        <h3 id={`${id}-titol`} className="text-[15px] font-semibold text-text-primary">
          {titol} <span className="text-[12px] font-normal text-text-tertiary tabular-nums">· {regidors.length}</span>
        </h3>
        <p className="text-[12px] text-text-secondary mt-2">{text}</p>
      </header>
      {regidors.length > 0 ? (
        <ul className="border-t border-border divide-y divide-border/70">
          {regidors.map((r) => (
            <li key={r.id}>
              <MembreFila regidor={r} info={infoDe(r)} {...fila} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t border-border px-14 py-12 text-[12px] text-text-tertiary">Encara no n&apos;hi ha cap.</p>
      )}
      {onAfegeix && (
        <div className="border-t border-border px-8 py-6">
          <ActionButton variant="ghost" size="sm" onClick={onAfegeix} className="h-[32px]">
            <UserPlus size={13} aria-hidden /> Afegeix una persona
          </ActionButton>
        </div>
      )}
    </section>
  );
}

/** Grup amb què consta un antic regidor: el del seu darrer dia amb l'acta. */
function infoAntic(r: Regidor, index: GrupsIndex): InfoGrup {
  const baixa = diaDe(r.dataBaixa);
  const clau = baixa ? clauGrupEnDia(r, diaAnterior(baixa), index.grupPerId) : r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId && index.grupPerId.has(r.grupId) ? r.grupId : "";
  return infoClau(clau, index.grupPerId);
}

function Antics({ antics, futurs, ...fila }: { antics: Regidor[]; futurs: Regidor[] } & FilaProps) {
  const [obert, setObert] = useState(false);
  const total = antics.length + futurs.length;
  // Els que han sortit més recentment, primer
  const ordenats = [...antics].sort((a, b) => diaDe(b.dataBaixa).localeCompare(diaDe(a.dataBaixa)));
  return (
    <section aria-labelledby="antics-titol" className="bg-surface/60 border border-border rounded-card">
      <button
        type="button"
        onClick={() => setObert((o) => !o)}
        aria-expanded={obert}
        aria-controls="antics-llista"
        className="w-full flex items-center gap-8 px-14 min-h-[44px] text-left rounded-card hover:bg-background/60"
      >
        <Users size={14} className="text-text-tertiary" aria-hidden />
        <h3 id="antics-titol" className="flex-1 text-[13px] font-semibold text-text-secondary">
          {fila.vista.esAvui ? "Antics regidors" : "Fora del consistori en aquesta data"} <span className="font-normal text-text-tertiary tabular-nums">· {total}</span>
        </h3>
        <ChevronDown size={14} className={`text-text-tertiary transition-transform motion-reduce:transition-none ${obert ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {obert && (
        <div id="antics-llista" className="border-t border-border">
          {ordenats.length > 0 && (
            <ul className="divide-y divide-border/70" aria-label="Han deixat l'acta">
              {ordenats.map((r) => (
                <li key={r.id}>
                  <MembreFila regidor={r} info={infoAntic(r, fila.index)} mostraGrup antic {...fila} />
                </li>
              ))}
            </ul>
          )}
          {futurs.length > 0 && (
            <>
              <p className="px-14 pt-10 pb-4 text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary border-t border-border">Encara no havien entrat</p>
              <ul className="divide-y divide-border/70" aria-label="Encara no havien entrat">
                {futurs.map((r) => (
                  <li key={r.id}>
                    <MembreFila regidor={r} info={infoClau(r.noAdscrit ? GRUP_NO_ADSCRIT : r.grupId ?? "", fila.index.grupPerId)} mostraGrup {...fila} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </section>
  );
}
