"use client";

/**
 * Llista de projectes de preparació de plens i comissions informatives:
 * targetes amb data de la sessió, estat, material recollit i estat de
 * l'informe; diàleg «Nou projecte» (ple o comissió informativa).
 */

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ClipboardList,
  FileText,
  Gavel,
  ListChecks,
  MessageSquareText,
  Plus,
  RotateCcw,
  Landmark,
  ScrollText,
  Sparkles,
  Users,
} from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, EmptyState, Field, HeroCard, Modal, controlCls } from "@/components/municipi/tauler/ui";
import { useToast } from "@/components/ui/Toast";
import { Skeleton } from "@/components/ui/Skeleton";
import { TIPUS_SESSIO_LABEL, esComissio, type PreparacioLlista as PrepLlista, type TipusSessio } from "@/lib/municipi-preparacio-api";
import { useCrearPreparacio, usePreparacions, errorText } from "./usePreparacio";
import { EstatInformeXip, EstatPreparacioXip, dataCurta, diesFinsPle, tempsRelatiu, textDiesPle } from "./ui";

export function PreparacioLlista() {
  const { nom, can } = useMunicipi();
  const potEditar = can("preparacio", "EDIT");
  const q = usePreparacions();
  const [nou, setNou] = useState(false);

  const items = q.data ?? [];
  // Primer els projectes oberts amb el ple més proper; després els tancats
  const ordenats = [...items].sort((a, b) => {
    const ta = a.estat === "TANCAT" ? 1 : 0;
    const tb = b.estat === "TANCAT" ? 1 : 0;
    if (ta !== tb) return ta - tb;
    return (b.dataPle ?? b.updatedAt).localeCompare(a.dataPle ?? a.updatedAt);
  });

  return (
    <div className="max-w-5xl space-y-16">
      <HeroCard
        icon={<ClipboardList size={20} />}
        titleAs="h2"
        eyebrow="Preparar el ple"
        title="Prepara plens i comissions informatives amb IA"
        subtitle={<>{nom} · Ordre del dia, expedients, decrets, Junta de Govern i mocions en un sol dossier, i un informe amb què votar i per què</>}
        right={
          potEditar && items.length > 0 ? (
            <ActionButton variant="secondary" onClick={() => setNou(true)} className="w-full sm:w-auto">
              <Plus size={14} aria-hidden /> Nou projecte
            </ActionButton>
          ) : undefined
        }
      />

      {q.isLoading ? (
        <ul className="grid gap-12 sm:grid-cols-2" aria-busy="true" aria-label="Carregant els projectes">
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="rounded-card border border-border bg-surface shadow-card p-16 space-y-10">
              <Skeleton className="w-[90px] h-[18px] rounded-pill" />
              <Skeleton className="w-3/4 h-[18px]" />
              <Skeleton className="w-1/2 h-[14px]" />
              <div className="flex gap-8 pt-4">
                <Skeleton className="w-[60px] h-[14px]" />
                <Skeleton className="w-[60px] h-[14px]" />
                <Skeleton className="w-[60px] h-[14px]" />
              </div>
            </li>
          ))}
        </ul>
      ) : q.isError ? (
        <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-16 flex flex-wrap items-center gap-12">
          <p className="flex-1 min-w-[200px] text-[13px] text-red-800">No s&apos;han pogut carregar els projectes: {errorText(q.error)}</p>
          <ActionButton variant="secondary" onClick={() => q.refetch()}>
            <RotateCcw size={13} aria-hidden /> Torna-ho a provar
          </ActionButton>
        </div>
      ) : items.length === 0 ? (
        <EstatBuit potEditar={potEditar} onNou={() => setNou(true)} />
      ) : (
        <ul className="grid gap-12 sm:grid-cols-2">
          {ordenats.map((p) => (
            <li key={p.id}>
              <TargetaProjecte p={p} />
            </li>
          ))}
        </ul>
      )}

      {potEditar && <NouProjecte open={nou} onClose={() => setNou(false)} comissions={Array.from(new Set(items.map((x) => x.organNom).filter((x): x is string => !!x)))} />}
    </div>
  );
}

function TargetaProjecte({ p }: { p: PrepLlista }) {
  const { basePath } = useMunicipi();
  const dies = diesFinsPle(p.dataPle);
  const proper = dies != null && dies >= 0 && dies <= 7 && p.estat !== "TANCAT";
  return (
    <Link
      href={`${basePath}/preparacio/${encodeURIComponent(p.id)}`}
      className={`group block h-full rounded-card border bg-surface shadow-card p-16 transition-shadow hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
        p.estat === "TANCAT" ? "border-border opacity-80" : "border-border"
      }`}
    >
      <div className="flex flex-wrap items-center gap-6">
        {esComissio(p) && (
          <span className="inline-flex items-center gap-4 px-8 py-[2px] rounded-pill border border-violet-200 bg-violet-50 text-[11px] font-semibold text-violet-800">
            <Users size={11} aria-hidden /> Comissió informativa
          </span>
        )}
        <EstatPreparacioXip estat={p.estat} />
        <EstatInformeXip estat={p.informeEstat} teInforme={!!p.darrerInformeAt} />
      </div>
      <h3 className="mt-10 text-[16px] font-semibold text-text-primary leading-snug group-hover:text-brand break-words">{p.titol}</h3>
      {esComissio(p) && p.organNom && p.organNom !== p.titol && <p className="mt-2 text-[12px] text-text-secondary break-words">{p.organNom}</p>}
      <p className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-text-secondary">
        <CalendarDays size={13} className="text-text-tertiary" aria-hidden />
        {p.dataPle ? (
          <>
            <span>
              {esComissio(p) ? "Sessió del" : "Ple del"} {dataCurta(p.dataPle)}
            </span>
            {dies != null && (
              <span className={proper ? "font-semibold text-amber-800" : "text-text-tertiary"}>· {textDiesPle(dies)}</span>
            )}
          </>
        ) : (
          <span className="text-text-tertiary">{esComissio(p) ? "Sense data de la sessió" : "Sense data del ple"}</span>
        )}
      </p>
      <dl className="mt-12 flex flex-wrap gap-x-14 gap-y-4 text-[12px] text-text-secondary">
        <Comptador icon={<FileText size={12} aria-hidden />} n={p.nDocuments} label={["document", "documents"]} />
        <Comptador icon={<ScrollText size={12} aria-hidden />} n={p.nDecrets} label={["decret", "decrets"]} />
        <Comptador icon={<Gavel size={12} aria-hidden />} n={p.nAcords} label={["acord de JGL", "acords de JGL"]} />
      </dl>
      <p className="mt-10 pt-10 border-t border-border text-[11px] text-text-tertiary">
        {p.darrerInformeAt ? <>Darrer informe {tempsRelatiu(p.darrerInformeAt)} · </> : null}
        Actualitzat {tempsRelatiu(p.updatedAt)}
      </p>
    </Link>
  );
}

function Comptador({ icon, n, label }: { icon: React.ReactNode; n: number; label: [string, string] }) {
  return (
    <div className={`inline-flex items-center gap-5 ${n ? "" : "text-text-tertiary"}`}>
      <dt className="text-text-tertiary">{icon}</dt>
      <dd>
        <span className="font-semibold tabular-nums text-text-primary">{n.toLocaleString("ca-ES")}</span> {n === 1 ? label[0] : label[1]}
      </dd>
    </div>
  );
}

function EstatBuit({ potEditar, onNou }: { potEditar: boolean; onNou: () => void }) {
  const passos = [
    { icon: ListChecks, titol: "Recull el material", text: "L'ordre del dia, les propostes de dictamen i els expedients, els decrets d'alcaldia i els acords de la Junta de Govern, i les mocions dels altres grups." },
    { icon: Sparkles, titol: "Genera l'informe", text: "Per al ple: què votar i per què, què fiscalitzar, preguntes, precs, argumentari i riscos. Per a les comissions: vot a cada dictamen, què revisar de l'expedient, preguntes als tècnics i què reservar per al ple." },
    { icon: MessageSquareText, titol: "Pregunta al dossier", text: "Conversa amb la IA sobre el material per preparar intervencions, preguntes o publicacions." },
  ];
  return (
    <div className="rounded-card border border-border bg-surface shadow-card">
      <EmptyState
        icon={<ClipboardList size={20} />}
        title="Encara no hi ha cap ple ni comissió en preparació"
        text="Crea un projecte per a cada ple o sessió de comissió informativa: hi reuniràs tot el material i en podràs obtenir un informe de preparació complet."
        action={
          potEditar ? (
            <ActionButton onClick={onNou}>
              <Plus size={14} aria-hidden /> Nou projecte
            </ActionButton>
          ) : (
            <p className="text-[12px] text-text-tertiary">El teu rol només permet consultar els projectes.</p>
          )
        }
      />
      <ol className="grid gap-12 sm:grid-cols-3 border-t border-border p-16">
        {passos.map(({ icon: Icon, titol, text }, i) => (
          <li key={titol} className="flex gap-10">
            <span className="w-[28px] h-[28px] shrink-0 rounded-full bg-brand-light text-brand text-[12px] font-bold flex items-center justify-center" aria-hidden>
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-text-primary flex items-center gap-6">
                <Icon size={13} className="text-text-tertiary" aria-hidden /> {titol}
              </p>
              <p className="text-[12px] text-text-secondary leading-relaxed mt-2">{text}</p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

const OPCIONS_SESSIO: Array<{ id: TipusSessio; icon: typeof Landmark; text: string }> = [
  { id: "PLE", icon: Landmark, text: "Sessió del Ple: punts, mocions, precs i preguntes." },
  { id: "COMISSIO_INFORMATIVA", icon: Users, text: "Dictàmens previs al Ple i seguiment de la gestió." },
];

function NouProjecte({ open, onClose, comissions }: { open: boolean; onClose: () => void; comissions: string[] }) {
  const { basePath } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const crea = useCrearPreparacio();
  const [tipus, setTipus] = useState<TipusSessio>("PLE");
  const [organ, setOrgan] = useState("");
  const [titol, setTitol] = useState("");
  const [dataPle, setDataPle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const comissio = tipus === "COMISSIO_INFORMATIVA";
  const titolPerDefecte = comissio
    ? organ.trim()
      ? `${organ.trim()}${dataPle ? ` · ${dataCurta(dataPle)}` : ""}`
      : dataPle
        ? `Comissió informativa del ${dataCurta(dataPle)}`
        : ""
    : dataPle
      ? `Ple del ${dataCurta(dataPle)}`
      : "";

  const tanca = () => {
    if (crea.isPending) return;
    setError(null);
    onClose();
  };

  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    const t = titol.trim() || titolPerDefecte;
    if (!t) {
      setError(comissio ? "Escriu el nom de la comissió, un títol o tria la data de la sessió." : "Escriu un títol o tria la data del ple.");
      return;
    }
    setError(null);
    crea.mutate(
      { titol: t.slice(0, 200), dataPle: dataPle || null, tipusSessio: tipus, organNom: comissio ? organ.trim() || null : null },
      {
        onSuccess: (p) => {
          toast.success("Projecte creat");
          setTitol("");
          setDataPle("");
          setOrgan("");
          setTipus("PLE");
          onClose();
          router.push(`${basePath}/preparacio/${encodeURIComponent(p.id)}`);
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal open={open} onClose={tanca} title="Nou projecte de preparació" subtitle="Després hi podràs afegir l'ordre del dia, els expedients, els decrets, els acords i les mocions." width={520}>
      <form onSubmit={envia} className="space-y-14" noValidate>
        <fieldset>
          <legend className="text-[12px] font-semibold text-text-primary mb-6">Què prepares?</legend>
          <div role="radiogroup" className="grid gap-8 sm:grid-cols-2">
            {OPCIONS_SESSIO.map(({ id, icon: Icon, text }) => {
              const on = tipus === id;
              return (
                <label
                  key={id}
                  className={`flex gap-10 rounded-small border px-12 py-10 cursor-pointer transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                    on ? "border-brand bg-brand-light" : "border-border hover:bg-background"
                  }`}
                >
                  <input type="radio" name="tipus-sessio" value={id} checked={on} onChange={() => setTipus(id)} className="sr-only" />
                  <Icon size={16} className={`shrink-0 mt-2 ${on ? "text-brand" : "text-text-tertiary"}`} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-text-primary">{TIPUS_SESSIO_LABEL[id]}</span>
                    <span className="block text-[11px] text-text-secondary leading-snug">{text}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        {comissio && (
          <Field label="Nom de la comissió" hint="Tal com consta a la convocatòria. Les que ja has preparat surten com a suggeriment.">
            <input
              value={organ}
              onChange={(e) => setOrgan(e.target.value)}
              maxLength={200}
              list="comissions-anteriors"
              placeholder="P. ex. Comissió Informativa d'Hisenda i Serveis Generals"
              className={controlCls}
            />
            <datalist id="comissions-anteriors">
              {comissions.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </Field>
        )}
        <Field
          label={comissio ? "Data de la sessió" : "Data del ple"}
          hint="Serveix per seleccionar automàticament els decrets i acords del mes anterior."
        >
          <input type="date" value={dataPle} onChange={(e) => setDataPle(e.target.value)} className={controlCls} />
        </Field>
        <Field label="Títol">
          <input
            value={titol}
            onChange={(e) => setTitol(e.target.value)}
            maxLength={200}
            placeholder={titolPerDefecte || (comissio ? "P. ex. Comissió d'Hisenda d'octubre" : "P. ex. Ple ordinari d'octubre")}
            className={controlCls}
          />
        </Field>
        {error && (
          <p role="alert" className="text-[12px] text-red-700">
            {error}
          </p>
        )}
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-8 pt-4">
          <ActionButton variant="secondary" onClick={tanca}>
            Cancel·la
          </ActionButton>
          <ActionButton type="submit" loading={crea.isPending}>
            Crea el projecte
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}
