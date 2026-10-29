"use client";

/**
 * Modal «Nova reunió»: dades bàsiques (títol, data i hora, durada, tipus,
 * format, lloc o enllaç), objectiu, de què anirà, visibilitat i participants
 * previstos (regidors del consistori, algú de l'equip o persones externes).
 * En crear-la, porta a la fitxa.
 */

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Landmark, Lock, MonitorSmartphone, Phone, Plus, ShieldCheck, Users, Video, X } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { ActionButton, Field, Modal, Popover, controlCls, textareaCls } from "@/components/municipi/tauler/ui";
import { RegidorPicker } from "@/components/municipi/plens/regidors-ui";
import { useGrups, useGrupsIndex } from "@/components/municipi/plens/useGrups";
import { useToast } from "@/components/ui/Toast";
import {
  BANDOL_COLOR,
  BANDOL_LABEL,
  FORMATS_REUNIO,
  FORMAT_REUNIO_LABEL,
  TIPUS_REUNIO,
  TIPUS_REUNIO_LABEL,
  type FormatReunio,
  type ParticipantInput,
  type TipusReunio,
  type VisibilitatReunio,
} from "@/lib/municipi-reunions";
import { errorText, useCrearReunio } from "./useReunions";
import { inicialsNom, isoDeLocal } from "./ui";

const ICONA_FORMAT: Record<FormatReunio, typeof Building2> = { PRESENCIAL: Building2, TELEMATICA: Video, HIBRIDA: MonitorSmartphone, TELEFONICA: Phone };
const DURADES = [15, 30, 45, 60, 90, 120, 180];

type ParticipantNou = ParticipantInput & { clau: string; etiqueta: string; sub: string | null };

export function NovaReunio({ open, onClose, preparacioId, pleId }: { open: boolean; onClose: () => void; preparacioId?: string | null; pleId?: string | null }) {
  const { basePath, can } = useMunicipi();
  const router = useRouter();
  const toast = useToast();
  const crea = useCrearReunio();
  const potRegidors = can("plens");
  const grupsQ = useGrups();
  const index = useGrupsIndex(potRegidors ? grupsQ.data : undefined);

  const [titol, setTitol] = useState("");
  const [data, setData] = useState("");
  const [hora, setHora] = useState("");
  const [durada, setDurada] = useState<number | "">(60);
  const [tipus, setTipus] = useState<TipusReunio>("GOVERN");
  const [format, setFormat] = useState<FormatReunio>("PRESENCIAL");
  const [lloc, setLloc] = useState("");
  const [objectiu, setObjectiu] = useState("");
  const [context, setContext] = useState("");
  const [visibilitat, setVisibilitat] = useState<VisibilitatReunio>("EQUIP");
  const [participants, setParticipants] = useState<ParticipantNou[]>([]);
  const [error, setError] = useState<string | null>(null);

  const telematica = format === "TELEMATICA" || format === "TELEFONICA";
  const titolPerDefecte = useMemo(() => {
    const primer = participants[0];
    if (primer && (primer.tipus === "REGIDOR" || primer.tipus === "EXTERN")) return `Reunió amb ${primer.etiqueta}`;
    if (data) return `Reunió del ${new Date(`${data}T00:00:00`).toLocaleDateString("ca-ES", { day: "numeric", month: "short" })}`;
    return "";
  }, [participants, data]);

  const reinicia = () => {
    setTitol("");
    setData("");
    setHora("");
    setDurada(60);
    setTipus("GOVERN");
    setFormat("PRESENCIAL");
    setLloc("");
    setObjectiu("");
    setContext("");
    setVisibilitat("EQUIP");
    setParticipants([]);
    setError(null);
  };

  const tanca = () => {
    if (crea.isPending) return;
    setError(null);
    onClose();
  };

  const afegeix = (p: ParticipantNou) => setParticipants((ps) => (ps.some((x) => x.clau === p.clau) ? ps : [...ps, p]));

  const envia = (e: React.FormEvent) => {
    e.preventDefault();
    const t = titol.trim() || titolPerDefecte;
    if (!t) {
      setError("Escriu un títol o tria la data de la reunió.");
      return;
    }
    if (hora && !data) {
      setError("Has indicat l'hora però no la data.");
      return;
    }
    setError(null);
    const llocNet = lloc.trim();
    const esUrl = /^https?:\/\//i.test(llocNet);
    crea.mutate(
      {
        titol: t.slice(0, 300),
        tipus,
        format,
        dataInici: data ? isoDeLocal(data, hora) : null,
        duradaPrevistaMin: durada === "" ? null : durada,
        lloc: llocNet && !esUrl ? llocNet : null,
        enllac: llocNet && esUrl ? llocNet : null,
        objectiu: objectiu.trim() || null,
        context: context.trim() || null,
        visibilitat,
        preparacioId: preparacioId ?? null,
        pleId: pleId ?? null,
        // El bàndol dels regidors el calcula el servidor (grup el dia de la reunió)
        participants: participants.map(({ clau: _c, etiqueta: _e, sub: _s, ...p }) => {
          void [_c, _e, _s];
          return p.tipus === "REGIDOR" ? { ...p, bandol: undefined } : p;
        }),
      },
      {
        onSuccess: (r) => {
          toast.success("Reunió creada");
          if (r.avisos.length) toast.error(`Alguns participants no s'han pogut afegir: ${r.avisos.join(" · ")}`);
          reinicia();
          onClose();
          router.push(`${basePath}/reunions/${encodeURIComponent(r.id)}?vista=fitxa`);
        },
        onError: (err) => setError(errorText(err)),
      }
    );
  };

  return (
    <Modal open={open} onClose={tanca} title="Nova reunió" subtitle="Després hi podràs afegir els temes, més participants i els recursos." width={560}>
      <form onSubmit={envia} className="space-y-14" noValidate>
        <fieldset>
          <legend className="text-[12px] font-semibold text-text-primary mb-6">Format</legend>
          <div role="radiogroup" className="grid grid-cols-2 sm:grid-cols-4 gap-6">
            {FORMATS_REUNIO.map((f) => {
              const on = format === f;
              const Icon = ICONA_FORMAT[f];
              return (
                <label
                  key={f}
                  className={`flex flex-col items-center gap-4 rounded-small border px-8 py-8 cursor-pointer text-center transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                    on ? "border-brand bg-brand-light" : "border-border hover:bg-background"
                  }`}
                >
                  <input type="radio" name="format-reunio" value={f} checked={on} onChange={() => setFormat(f)} className="sr-only" />
                  <Icon size={16} className={on ? "text-brand" : "text-text-tertiary"} aria-hidden />
                  <span className="text-[12px] font-semibold text-text-primary">{FORMAT_REUNIO_LABEL[f]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-10 grid-cols-2 sm:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <Field label="Data" className="col-span-2 sm:col-span-1">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className={controlCls} />
          </Field>
          <Field label="Hora">
            <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={controlCls} />
          </Field>
          <Field label="Durada prevista">
            <select value={durada} onChange={(e) => setDurada(e.target.value ? Number(e.target.value) : "")} className={controlCls}>
              <option value="">Sense indicar</option>
              {DURADES.map((d) => (
                <option key={d} value={d}>
                  {d < 60 ? `${d} min` : d % 60 ? `${Math.floor(d / 60)} h ${d % 60} min` : `${d / 60} h`}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="grid gap-10 sm:grid-cols-2">
          <Field label="Tipus">
            <select value={tipus} onChange={(e) => setTipus(e.target.value as TipusReunio)} className={controlCls}>
              {TIPUS_REUNIO.map((t) => (
                <option key={t} value={t}>
                  {TIPUS_REUNIO_LABEL[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={telematica ? "Enllaç o lloc" : "Lloc"}>
            <input
              value={lloc}
              onChange={(e) => setLloc(e.target.value)}
              maxLength={600}
              placeholder={telematica ? "https://meet… o número de telèfon" : "Sala de juntes, 2a planta"}
              className={controlCls}
            />
          </Field>
        </div>

        <Field label="Títol">
          <input value={titol} onChange={(e) => setTitol(e.target.value)} maxLength={300} placeholder={titolPerDefecte || "P. ex. Pressupost 2027: dubtes amb la regidora d'Economia"} className={controlCls} />
        </Field>

        <Field label="Objectiu (opcional)" hint="Què voleu aconseguir. La IA ho farà servir per preparar la reunió.">
          <textarea
            value={objectiu}
            onChange={(e) => setObjectiu(e.target.value)}
            rows={2}
            maxLength={4000}
            placeholder="P. ex. Resoldre els dubtes del Pressupost 2027 abans de votar-lo al ple"
            className={textareaCls}
          />
        </Field>

        <Field label="De què anirà (opcional)" hint="Context, antecedents i tot el que calgui saber. Ho podràs ampliar a la fitxa.">
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            rows={3}
            maxLength={20000}
            placeholder="P. ex. El capítol 6 no detalla la piscina; volem saber si hi ha partida per a la reforma i quan es licitarà."
            className={textareaCls}
          />
        </Field>

        <fieldset className="space-y-6">
          <legend className="text-[12px] font-semibold text-text-primary mb-6">Participants previstos</legend>
          {participants.length > 0 && (
            <ul className="flex flex-wrap gap-6">
              {participants.map((p) => (
                <li
                  key={p.clau}
                  className="inline-flex items-center gap-6 h-[32px] pl-4 pr-2 rounded-pill border border-border bg-surface text-[12px] text-text-primary max-w-full"
                >
                  <span
                    aria-hidden
                    style={{ backgroundColor: BANDOL_COLOR[p.bandol ?? "EXTERN"] }}
                    className={`w-[22px] h-[22px] inline-flex items-center justify-center text-[9px] font-bold text-white ${p.tipus === "EXTERN" ? "rounded-[5px]" : "rounded-full"}`}
                  >
                    {inicialsNom(p.etiqueta)}
                  </span>
                  <span className="truncate max-w-[180px]">
                    {p.etiqueta}
                    {p.sub && <span className="text-text-secondary"> · {p.sub}</span>}
                  </span>
                  <button
                    type="button"
                    aria-label={`Treu ${p.etiqueta}`}
                    onClick={() => setParticipants((ps) => ps.filter((x) => x.clau !== p.clau))}
                    className="w-[26px] h-[26px] inline-flex items-center justify-center rounded-full text-text-tertiary hover:text-rose-600 hover:bg-rose-50"
                  >
                    <X size={12} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-6">
            {potRegidors && index.regidors.length > 0 && (
              <Popover
                width={320}
                trigger={(o, toggle) => (
                  <ActionButton size="sm" variant="secondary" onClick={toggle} aria-expanded={o} aria-haspopup="listbox">
                    <Landmark size={12} aria-hidden /> Regidor/a
                  </ActionButton>
                )}
              >
                {(close) => (
                  <RegidorPicker
                    index={index}
                    data={data ? new Date(`${data}T12:00:00`) : null}
                    onTria={(rid) => {
                      close();
                      if (!rid) return;
                      const r = index.regidorPerId.get(rid);
                      if (!r) return;
                      const g = r.grupId ? index.grupPerId.get(r.grupId) : null;
                      const bandol = r.propi || g?.propi ? "NOSALTRES" : g?.govern ? "GOVERN" : "OPOSICIO";
                      afegeix({ clau: `r-${rid}`, tipus: "REGIDOR", regidorId: rid, etiqueta: r.nom, sub: g ? g.sigles || g.nom : null, bandol, previst: true });
                    }}
                  />
                )}
              </Popover>
            )}
            <FormPersonaRapida tipus="EQUIP" onAfegeix={afegeix} />
            <FormPersonaRapida tipus="EXTERN" onAfegeix={afegeix} />
          </div>
        </fieldset>

        <fieldset>
          <legend className="text-[12px] font-semibold text-text-primary mb-6">Qui la pot veure</legend>
          <div role="radiogroup" className="grid gap-6 sm:grid-cols-2">
            {(
              [
                { id: "EQUIP", icon: Users, titol: "Tot l'equip", text: "Qui pot consultar les reunions de l'espai." },
                { id: "RESTRINGIDA", icon: Lock, titol: "Restringida", text: "Només tu i qui hi afegeixis després a «Accés»." },
              ] as const
            ).map(({ id, icon: Icon, titol: t, text }) => {
              const on = visibilitat === id;
              return (
                <label
                  key={id}
                  className={`flex gap-10 rounded-small border px-12 py-10 cursor-pointer transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand/40 ${
                    on ? "border-brand bg-brand-light" : "border-border hover:bg-background"
                  }`}
                >
                  <input type="radio" name="visibilitat-reunio" value={id} checked={on} onChange={() => setVisibilitat(id)} className="sr-only" />
                  <Icon size={15} className={`shrink-0 mt-2 ${on ? "text-brand" : "text-text-tertiary"}`} aria-hidden />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-semibold text-text-primary">{t}</span>
                    <span className="block text-[11px] text-text-secondary leading-snug">{text}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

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
            Crea la reunió
          </ActionButton>
        </div>
      </form>
    </Modal>
  );
}

/** Popover per afegir algú de l'equip o una persona externa (només nom, càrrec i entitat). */
function FormPersonaRapida({ tipus, onAfegeix }: { tipus: "EQUIP" | "EXTERN"; onAfegeix: (p: ParticipantNou) => void }) {
  const [nom, setNom] = useState("");
  const [carrec, setCarrec] = useState("");
  const [entitat, setEntitat] = useState("");
  const extern = tipus === "EXTERN";
  return (
    <Popover
      width={300}
      trigger={(o, toggle) => (
        <ActionButton size="sm" variant="secondary" onClick={toggle} aria-expanded={o}>
          <Plus size={12} aria-hidden /> {extern ? "Persona externa" : "Algú de l'equip"}
        </ActionButton>
      )}
    >
      {(close) => (
        <div className="p-6 space-y-10" role="group" aria-label={extern ? "Afegeix una persona externa" : "Afegeix algú de l'equip"}>
          <Field label="Nom">
            <input autoFocus value={nom} onChange={(e) => setNom(e.target.value)} maxLength={200} className={`${controlCls} h-[34px]`} placeholder={extern ? "Anna Vila" : "Laia Serra"} />
          </Field>
          <Field label="Càrrec o rol">
            <input
              value={carrec}
              onChange={(e) => setCarrec(e.target.value)}
              maxLength={200}
              className={`${controlCls} h-[34px]`}
              placeholder={extern ? "Interventora, tècnic de Serveis Econòmics…" : "Portaveu, assessora…"}
            />
          </Field>
          {extern && (
            <Field label="Entitat (opcional)">
              <input value={entitat} onChange={(e) => setEntitat(e.target.value)} maxLength={200} className={`${controlCls} h-[34px]`} placeholder="Ajuntament, AV Barri Nord…" />
            </Field>
          )}
          {extern && (
            <p className="flex items-start gap-6 text-[11px] text-text-secondary leading-snug">
              <ShieldCheck size={12} className="mt-[1px] shrink-0 text-text-tertiary" aria-hidden />
              Protecció de dades: només el nom, el càrrec i l&apos;entitat. No hi afegeixis cap altra dada personal.
            </p>
          )}
          <div className="flex justify-end gap-6">
            <ActionButton size="sm" variant="ghost" onClick={close}>
              Cancel·la
            </ActionButton>
            <ActionButton
              size="sm"
              disabled={!nom.trim()}
              onClick={() => {
                const n = nom.trim();
                if (!n) return;
                const bandol = extern ? "EXTERN" : "NOSALTRES";
                onAfegeix({
                  clau: `${tipus}-${n}-${Date.now()}`,
                  tipus,
                  nom: n,
                  carrec: carrec.trim() || null,
                  entitat: extern ? entitat.trim() || null : null,
                  bandol,
                  previst: true,
                  etiqueta: n,
                  sub: carrec.trim() || BANDOL_LABEL[bandol],
                });
                setNom("");
                setCarrec("");
                setEntitat("");
                close();
              }}
            >
              Afegeix
            </ActionButton>
          </div>
        </div>
      )}
    </Popover>
  );
}
