"use client";

/**
 * Formularis dels grups municipals i dels regidors. El de regidors està pensat
 * per entrar un consistori sencer de pressa: «Afegeix i continua» desa, buida
 * el formulari i manté el grup i el rol triats.
 *
 * Eliminar grups i regidors requereix el permís `plens.eliminar`; sense, es
 * proposa desactivar el grup o fer el relleu del regidor (es conserva l'historial).
 */

import { useEffect, useRef, useState } from "react";
import { Check, LogOut, Plus, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/Toast";
import { ActionButton, Field, Modal, controlCls, labelCls, textareaCls } from "@/components/municipi/tauler/ui";
import {
  COLORS_GRUPS,
  REGIDOR_ROLS,
  REGIDOR_ROL_LABEL,
  esColorValid,
  type GrupMunicipal,
  type Regidor,
  type RegidorRol,
} from "@/lib/municipi-grups";
import { useGrupsMutacions, type GrupsIndex } from "./useGrups";
import { MOTIUS_BAIXA, avuiDia, diaDe, esDiaValid } from "./consistori/model";
import { AvatarRegidor, textSobre } from "./regidors-ui";

const checkCls = "w-[16px] h-[16px] accent-[#0f4c81] shrink-0";

function textONull(s: string): string | null {
  const t = s.trim();
  return t ? t : null;
}

function msg(e: unknown, def: string): string {
  return e instanceof Error ? e.message : def;
}

// ─── Grup ────────────────────────────────────────────────────────────────────

export function GrupDialog({
  open,
  onClose,
  grup,
  index,
  potEliminar = false,
}: {
  open: boolean;
  onClose: () => void;
  /** null = grup nou */
  grup: GrupMunicipal | null;
  index: GrupsIndex;
  /** Permís plens.eliminar */
  potEliminar?: boolean;
}) {
  const { success: toastOk, error: toastError } = useToast();
  const { crearGrup, editarGrup, eliminarGrup } = useGrupsMutacions();
  const [nom, setNom] = useState("");
  const [sigles, setSigles] = useState("");
  const [color, setColor] = useState(COLORS_GRUPS[0]);
  const [hex, setHex] = useState(COLORS_GRUPS[0]);
  const [govern, setGovern] = useState(false);
  const [propi, setPropi] = useState(false);
  const [descripcio, setDescripcio] = useState("");
  const [web, setWeb] = useState("");
  const [actiu, setActiu] = useState(true);
  const [ordre, setOrdre] = useState("0");

  // Només en obrir: un refresc de fons de les dades no ha d'esborrar el que s'està escrivint
  const grupsRef = useRef(index.grups);
  grupsRef.current = index.grups;
  useEffect(() => {
    if (!open) return;
    const grups = grupsRef.current;
    const usats = new Set(grups.map((g) => g.color.toLowerCase()));
    const c = grup?.color ?? COLORS_GRUPS.find((x) => !usats.has(x.toLowerCase())) ?? COLORS_GRUPS[0];
    setNom(grup?.nom ?? "");
    setSigles(grup?.sigles ?? "");
    setColor(c);
    setHex(c);
    setGovern(grup?.govern ?? false);
    setPropi(grup?.propi ?? false);
    setDescripcio(grup?.descripcio ?? "");
    setWeb(grup?.web ?? "");
    setActiu(grup?.actiu ?? true);
    setOrdre(String(grup?.ordre ?? (grups.length ? Math.max(...grups.map((g) => g.ordre)) + 1 : 0)));
  }, [open, grup]);

  const webInvalida = !!web.trim() && !/^https:\/\//i.test(web.trim());
  const pending = crearGrup.isPending || editarGrup.isPending;
  const membres = grup ? index.regidors.filter((r) => r.grupId === grup.id).length : 0;

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    if (!nom.trim() || webInvalida) return;
    const body = {
      nom: nom.trim(),
      sigles: textONull(sigles),
      color,
      govern,
      propi,
      descripcio: textONull(descripcio),
      web: textONull(web),
      actiu,
      ordre: Math.max(0, Math.min(10_000, parseInt(ordre, 10) || 0)),
    };
    try {
      if (grup) await editarGrup.mutateAsync({ id: grup.id, ...body });
      else await crearGrup.mutateAsync(body);
      toastOk(grup ? "Grup desat" : `Grup «${body.nom}» creat`);
      onClose();
    } catch (err) {
      toastError(msg(err, "No s'ha pogut desar el grup"));
    }
  }

  async function elimina() {
    if (!grup) return;
    const avis = membres ? ` Els seus ${membres} membres quedaran sense grup i es perdrà a quin grup pertanyien als plens antics.` : "";
    if (!window.confirm(`Eliminar el grup «${grup.nom}»?${avis} Si només ha deixat el consistori, millor desmarca «Grup actiu».`)) return;
    try {
      await eliminarGrup.mutateAsync(grup.id);
      toastOk("Grup eliminat");
      onClose();
    } catch (err) {
      toastError(msg(err, "No s'ha pogut eliminar el grup"));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={grup ? "Edita el grup municipal" : "Nou grup municipal"} width={540}>
      <form onSubmit={desa} className="space-y-14">
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px] gap-12">
          <Field label="Nom del grup *">
            <input autoFocus required maxLength={150} value={nom} onChange={(e) => setNom(e.target.value)} className={controlCls} placeholder="p. ex. Esquerra Republicana" />
          </Field>
          <Field label="Sigles">
            <input maxLength={30} value={sigles} onChange={(e) => setSigles(e.target.value)} className={controlCls} placeholder="ERC" />
          </Field>
        </div>

        <fieldset>
          <legend className={labelCls}>Color</legend>
          <div className="flex flex-wrap items-center gap-6">
            <div role="radiogroup" aria-label="Paleta de colors" className="flex flex-wrap gap-4">
              {COLORS_GRUPS.map((c) => {
                const on = color.toLowerCase() === c.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`Color ${c}`}
                    onClick={() => {
                      setColor(c);
                      setHex(c);
                    }}
                    className={`w-[32px] h-[32px] rounded-small flex items-center justify-center transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-brand/50 ${on ? "ring-2 ring-offset-2 ring-text-primary" : "hover:scale-105 motion-reduce:hover:scale-100"}`}
                    style={{ backgroundColor: c }}
                  >
                    {on && <Check size={14} style={{ color: textSobre(c) }} aria-hidden />}
                  </button>
                );
              })}
            </div>
            <span className="flex items-center gap-6 ml-auto sm:ml-4">
              <label className="relative w-[32px] h-[32px] rounded-small border border-border overflow-hidden cursor-pointer" title="Tria un color personalitzat">
                <span className="sr-only">Color personalitzat</span>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => {
                    setColor(e.target.value);
                    setHex(e.target.value);
                  }}
                  className="absolute -inset-4 w-[calc(100%+8px)] h-[calc(100%+8px)] cursor-pointer border-0 p-0"
                />
              </label>
              <label>
                <span className="sr-only">Codi hexadecimal del color</span>
                <input
                  value={hex}
                  maxLength={7}
                  onChange={(e) => {
                    const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
                    setHex(v);
                    if (esColorValid(v)) setColor(v.toLowerCase());
                  }}
                  aria-invalid={!esColorValid(hex)}
                  className={`${controlCls} h-[32px] w-[92px] font-mono text-[12px] uppercase ${esColorValid(hex) ? "" : "border-red-300"}`}
                />
              </label>
            </span>
          </div>
        </fieldset>

        <fieldset>
          <legend className={labelCls}>Posició</legend>
          <div className="inline-flex p-3 rounded-[10px] bg-slate-100 border border-border" role="radiogroup" aria-label="Posició del grup">
            {[
              { v: true, label: "Govern" },
              { v: false, label: "Oposició" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                role="radio"
                aria-checked={govern === o.v}
                onClick={() => setGovern(o.v)}
                className={`h-[30px] px-14 rounded-[7px] text-[12px] transition-colors ${
                  govern === o.v ? (o.v ? "bg-emerald-600 text-white font-semibold shadow-card" : "bg-surface text-text-primary font-semibold shadow-card") : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="flex items-start gap-8 text-[13px] text-text-primary cursor-pointer">
          <input type="checkbox" checked={propi} onChange={(e) => setPropi(e.target.checked)} className={`${checkCls} mt-[2px]`} />
          <span>
            És el nostre grup
            <span className="block text-[11px] text-text-tertiary">
              L&apos;anàlisi IA hi orienta les oportunitats, les vulnerabilitats i l&apos;argumentari.
              {(() => {
                const altre = index.grups.find((g) => g.propi && g.id !== grup?.id);
                return propi && altre ? ` Deixarà de ser-ho «${altre.sigles || altre.nom}».` : "";
              })()}
            </span>
          </span>
        </label>

        <Field label="Descripció">
          <textarea rows={3} maxLength={5000} value={descripcio} onChange={(e) => setDescripcio(e.target.value)} className={textareaCls} placeholder="Coalició, candidatura, notes..." />
        </Field>

        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px] gap-12">
          <Field label="Web" hint={webInvalida ? <span className="text-red-700">Ha de començar per https://</span> : undefined}>
            <input type="url" inputMode="url" maxLength={500} value={web} onChange={(e) => setWeb(e.target.value)} className={controlCls} placeholder="https://..." aria-invalid={webInvalida} />
          </Field>
          <Field label="Ordre" hint="Menor, primer">
            <input type="number" min={0} max={10000} value={ordre} onChange={(e) => setOrdre(e.target.value)} className={controlCls} />
          </Field>
        </div>

        {grup && (
          <label className="flex items-start gap-8 text-[13px] text-text-primary cursor-pointer">
            <input type="checkbox" checked={actiu} onChange={(e) => setActiu(e.target.checked)} className={`${checkCls} mt-[2px]`} />
            <span>
              Grup actiu
              <span className="block text-[11px] text-text-tertiary">Desmarca-ho si el grup ja no és al consistori (es conserva per als plens antics).</span>
            </span>
          </label>
        )}

        <div className="flex flex-wrap items-center gap-8 pt-12 border-t border-border">
          {grup && potEliminar && (
            <ActionButton variant="ghost" size="bar" onClick={elimina} loading={eliminarGrup.isPending} className="text-rose-700 hover:text-rose-800 hover:bg-rose-50">
              <Trash2 size={13} aria-hidden /> Elimina
            </ActionButton>
          )}
          <div className="flex gap-8 ml-auto">
            <ActionButton variant="ghost" size="bar" onClick={onClose}>Cancel·la</ActionButton>
            <ActionButton type="submit" size="bar" loading={pending} disabled={!nom.trim() || webInvalida}>
              <Check size={14} aria-hidden /> {grup ? "Desa" : "Crea el grup"}
            </ActionButton>
          </div>
        </div>
      </form>
    </Modal>
  );
}

// ─── Regidor ─────────────────────────────────────────────────────────────────

export interface RegidorDialogInicial {
  grupId?: string | null;
  rol?: RegidorRol;
}

export function RegidorDialog({
  open,
  onClose,
  regidor,
  inicial,
  index,
  potEliminar = false,
  onRelleu,
}: {
  open: boolean;
  onClose: () => void;
  /** null = regidor nou */
  regidor: Regidor | null;
  inicial?: RegidorDialogInicial;
  index: GrupsIndex;
  /** Permís plens.eliminar */
  potEliminar?: boolean;
  /** Obre el diàleg «Deixa l'acta / relleu» (alternativa a eliminar) */
  onRelleu?: (r: Regidor) => void;
}) {
  const { success: toastOk, error: toastError } = useToast();
  const { crearRegidor, editarRegidor, eliminarRegidor } = useGrupsMutacions();
  const nomRef = useRef<HTMLInputElement>(null);
  const [nom, setNom] = useState("");
  const [grupId, setGrupId] = useState("");
  const [rol, setRol] = useState<RegidorRol>("REGIDOR");
  const [carrec, setCarrec] = useState("");
  const [portaveu, setPortaveu] = useState(false);
  const [propi, setPropi] = useState(false);
  const [delegacions, setDelegacions] = useState("");
  const [foto, setFoto] = useState("");
  const [email, setEmail] = useState("");
  const [actiu, setActiu] = useState(true);
  const [ordre, setOrdre] = useState("0");
  const [dataAlta, setDataAlta] = useState("");
  const [dataBaixa, setDataBaixa] = useState("");
  const [motiuBaixa, setMotiuBaixa] = useState("");
  const [substitueixId, setSubstitueixId] = useState("");
  const [afegits, setAfegits] = useState<string[]>([]);
  const formRef = useRef<HTMLFormElement>(null);
  /** «Afegeix i tanca»: Retorn (enviament implícit) sempre fa «Afegeix i continua» */
  const tancaRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setNom(regidor?.nom ?? "");
    setGrupId(regidor ? regidor.grupId ?? "" : inicial?.grupId ?? "");
    setRol(regidor?.rol ?? inicial?.rol ?? "REGIDOR");
    setCarrec(regidor?.carrec ?? "");
    setPortaveu(regidor?.portaveu ?? false);
    setPropi(regidor?.propi ?? false);
    setDelegacions(regidor?.delegacions ?? "");
    setFoto(regidor?.foto ?? "");
    setEmail(regidor?.email ?? "");
    setActiu(regidor?.actiu ?? true);
    setOrdre(String(regidor?.ordre ?? 0));
    setDataAlta(diaDe(regidor?.dataAlta));
    setDataBaixa(diaDe(regidor?.dataBaixa));
    setMotiuBaixa(regidor?.motiuBaixa ?? "");
    setSubstitueixId(regidor?.substitueixId ?? "");
    setAfegits([]);
  }, [open, regidor, inicial]);

  const fotoInvalida = !!foto.trim() && !/^https:\/\//i.test(foto.trim());
  const pending = crearRegidor.isPending || editarRegidor.isPending;
  const grupTriat = grupId ? index.grupPerId.get(grupId) : null;
  const jaHiHaAlcalde = index.regidors.some((r) => r.actiu && !r.dataBaixa && r.rol === "ALCALDE" && r.id !== regidor?.id);
  const errDates =
    (dataAlta && !esDiaValid(dataAlta)) || (dataBaixa && !esDiaValid(dataBaixa))
      ? "Data no vàlida."
      : dataAlta && dataBaixa && dataBaixa <= dataAlta
        ? "La baixa ha de ser posterior a la presa de possessió."
        : null;
  const candidatsSubstituit = index.regidors.filter((r) => r.id !== regidor?.id);
  const teDadesActa = !!(regidor && (regidor.dataAlta || regidor.dataBaixa || regidor.motiuBaixa || regidor.substitueixId));

  async function desa(e: React.FormEvent) {
    e.preventDefault();
    const continua = !regidor && !tancaRef.current;
    tancaRef.current = false;
    if (!nom.trim() || fotoInvalida || errDates) return;
    const body = {
      nom: nom.trim(),
      grupId: grupId || null,
      rol,
      carrec: textONull(carrec),
      portaveu,
      propi,
      delegacions: textONull(delegacions),
      foto: textONull(foto),
      email: textONull(email),
      actiu,
      ordre: Math.max(0, Math.min(10_000, parseInt(ordre, 10) || 0)),
      dataAlta: dataAlta || null,
      dataBaixa: dataBaixa || null,
      motiuBaixa: dataBaixa ? textONull(motiuBaixa) : null,
      substitueixId: substitueixId || null,
    };
    try {
      if (regidor) await editarRegidor.mutateAsync({ id: regidor.id, ...body });
      else await crearRegidor.mutateAsync(body);
      if (continua) {
        setAfegits((a) => [...a, body.nom]);
        // Manté el grup; després de l'alcaldia, el següent sol ser regidor/a
        setNom("");
        setCarrec("");
        setPortaveu(false);
        setDelegacions("");
        setFoto("");
        setEmail("");
        // La presa de possessió sol ser la mateixa per a tot el consistori; la resta, no
        setDataBaixa("");
        setMotiuBaixa("");
        setSubstitueixId("");
        if (rol === "ALCALDE") setRol("REGIDOR");
        nomRef.current?.focus();
      } else {
        toastOk(regidor ? "Canvis desats" : `${body.nom} afegit${afegits.length ? ` (${afegits.length + 1} en total)` : ""}`);
        onClose();
      }
    } catch (err) {
      toastError(msg(err, "No s'ha pogut desar"));
    }
  }

  async function elimina() {
    if (!regidor) return;
    if (!window.confirm(`Eliminar ${regidor.nom}? Els torns dels plens que tingui atribuïts quedaran sense identificar. Si només ha deixat l'acta, millor fes servir «Deixa l'acta»: es conserva als plens antics.`)) return;
    try {
      await eliminarRegidor.mutateAsync(regidor.id);
      toastOk("Eliminat");
      onClose();
    } catch (err) {
      toastError(msg(err, "No s'ha pogut eliminar"));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={regidor ? `Edita ${regidor.nom}` : "Afegeix regidors"}
      subtitle={regidor ? undefined : "Prem Retorn per desar i continuar amb el següent: el grup es manté."}
      width={560}
    >
      <form ref={formRef} onSubmit={desa} className="space-y-14">
        {afegits.length > 0 && (
          <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-6 rounded-small border border-emerald-200 bg-emerald-50 px-10 py-8 text-[12px] text-emerald-800">
            <Check size={13} aria-hidden className="shrink-0" />
            <span className="font-semibold">{afegits.length} {afegits.length === 1 ? "afegit" : "afegits"}:</span>
            <span className="min-w-0 break-words">{afegits.join(", ")}</span>
          </div>
        )}

        <div className="flex items-end gap-12">
          <AvatarRegidor regidor={{ nom: nom || "?", foto: fotoInvalida ? null : foto || null }} grup={grupTriat} size={38} />
          <Field label="Nom i cognoms *" className="flex-1">
            <input ref={nomRef} autoFocus required maxLength={150} value={nom} onChange={(e) => setNom(e.target.value)} className={controlCls} placeholder="p. ex. Maria Puig i Soler" autoComplete="off" />
          </Field>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <Field label="Grup municipal" hint={regidor ? "Corregeix el grup actual. Per a un canvi amb data, fes servir «Canvia de grup»." : undefined}>
            <select value={grupId} onChange={(e) => setGrupId(e.target.value)} className={controlCls}>
              <option value="">Sense grup</option>
              {index.grups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.sigles ? `${g.sigles} · ${g.nom}` : g.nom}
                  {g.actiu ? "" : " (inactiu)"}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Rol" hint={rol === "ALCALDE" && jaHiHaAlcalde ? <span className="text-amber-700">Ja hi ha algú amb l&apos;alcaldia.</span> : undefined}>
            <select value={rol} onChange={(e) => setRol(e.target.value as RegidorRol)} className={controlCls}>
              {REGIDOR_ROLS.map((r) => (
                <option key={r} value={r}>
                  {REGIDOR_ROL_LABEL[r]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Càrrec" hint="Com s'anomena als plens: «Alcaldessa», «Primer tinent d'alcalde», «Secretària»...">
          <input maxLength={200} value={carrec} onChange={(e) => setCarrec(e.target.value)} className={controlCls} />
        </Field>

        <label className="flex items-center gap-8 text-[13px] text-text-primary cursor-pointer min-h-[32px]">
          <input type="checkbox" checked={portaveu} onChange={(e) => setPortaveu(e.target.checked)} className={checkCls} />
          Portaveu del grup
        </label>

        <label className="flex items-start gap-8 text-[13px] text-text-primary cursor-pointer min-h-[32px]">
          <input type="checkbox" checked={propi} onChange={(e) => setPropi(e.target.checked)} className={`${checkCls} mt-[3px]`} />
          <span>
            És dels nostres
            <span className="block text-[11px] text-text-tertiary">
              Per a regidors no adscrits o independents del nostre espai: l&apos;anàlisi IA hi orienta les oportunitats i l&apos;argumentari. Si tot el grup és nostre, marca el grup.
            </span>
          </span>
        </label>

        <Field label="Delegacions">
          <textarea rows={2} maxLength={2000} value={delegacions} onChange={(e) => setDelegacions(e.target.value)} className={textareaCls} placeholder="Urbanisme, Hisenda..." />
        </Field>

        <details className="group rounded-small border border-border" open={!!regidor && !!(regidor.foto || regidor.email || !regidor.actiu || regidor.ordre || teDadesActa)}>
          <summary className="flex items-center gap-6 min-h-[36px] px-10 cursor-pointer text-[12px] font-semibold text-text-secondary hover:text-text-primary select-none">
            Més dades <span className="font-normal text-text-tertiary">(foto, correu, ordre, dates de l&apos;acta{regidor ? ", estat" : ""})</span>
          </summary>
          <div className="px-10 pb-12 pt-4 space-y-12">
            <Field label="Foto (URL)" hint={fotoInvalida ? <span className="text-red-700">Ha de començar per https://</span> : undefined}>
              <input type="url" inputMode="url" maxLength={500} value={foto} onChange={(e) => setFoto(e.target.value)} className={controlCls} placeholder="https://..." aria-invalid={fotoInvalida} />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_110px] gap-12">
              <Field label="Correu electrònic">
                <input type="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} className={controlCls} />
              </Field>
              <Field label="Ordre" hint="Dins del grup">
                <input type="number" min={0} max={10000} value={ordre} onChange={(e) => setOrdre(e.target.value)} className={controlCls} />
              </Field>
            </div>
            <fieldset className="space-y-12 pt-4">
              <legend className="text-[10px] font-bold uppercase tracking-[1.5px] text-text-tertiary mb-8">Acta de regidor/a</legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
                <Field label="Presa de possessió" hint="Buit = des de l'inici del mandat.">
                  <input type="date" value={dataAlta} onChange={(e) => setDataAlta(e.target.value)} className={controlCls} aria-invalid={!!errDates} />
                </Field>
                <Field label="Baixa de l'acta" hint={errDates ? <span className="text-red-700">{errDates}</span> : "Primer dia que ja no és regidor/a."}>
                  <input
                    type="date"
                    value={dataBaixa}
                    onChange={(e) => {
                      const v = e.target.value;
                      setDataBaixa(v);
                      // Una baixa ja efectiva treu la persona del consistori actual
                      if (v && esDiaValid(v) && v <= avuiDia()) setActiu(false);
                      if (!v) setActiu(true);
                    }}
                    className={controlCls}
                    aria-invalid={!!errDates}
                  />
                </Field>
              </div>
              {dataBaixa && (
                <Field label="Motiu de la baixa">
                  <input list="motius-baixa" maxLength={500} value={motiuBaixa} onChange={(e) => setMotiuBaixa(e.target.value)} className={controlCls} placeholder="Renúncia, defunció, incompatibilitat..." />
                  <datalist id="motius-baixa">
                    {MOTIUS_BAIXA.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </Field>
              )}
              <Field label="Substitueix a" hint="Regidor/a que li va deixar l'acta. Per registrar un relleu nou, fes servir «Deixa l'acta» des de la persona que surt.">
                <select value={substitueixId} onChange={(e) => setSubstitueixId(e.target.value)} className={controlCls}>
                  <option value="">Ningú (acta des de les eleccions)</option>
                  {candidatsSubstituit.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nom}
                      {r.dataBaixa ? "" : r.actiu ? " (actual)" : " (inactiu)"}
                    </option>
                  ))}
                </select>
              </Field>
            </fieldset>
            {regidor && (
              <label className="flex items-start gap-8 text-[13px] text-text-primary cursor-pointer">
                <input type="checkbox" checked={actiu} onChange={(e) => setActiu(e.target.checked)} className={`${checkCls} mt-[2px]`} />
                <span>
                  En actiu
                  <span className="block text-[11px] text-text-tertiary">Es desmarca sol en indicar una baixa ja efectiva. Per a un relleu, fes servir «Deixa l&apos;acta».</span>
                </span>
              </label>
            )}
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-8 pt-12 border-t border-border">
          {regidor && potEliminar && (
            <ActionButton variant="ghost" size="bar" onClick={elimina} loading={eliminarRegidor.isPending} className="text-rose-700 hover:text-rose-800 hover:bg-rose-50">
              <Trash2 size={13} aria-hidden /> Elimina
            </ActionButton>
          )}
          {regidor && onRelleu && !regidor.dataBaixa && (
            <ActionButton
              variant="ghost"
              size="bar"
              onClick={() => {
                onClose();
                onRelleu(regidor);
              }}
            >
              <LogOut size={13} aria-hidden /> Deixa l&apos;acta
            </ActionButton>
          )}
          <div className="flex flex-wrap justify-end gap-8 ml-auto">
            {regidor ? (
              <>
                <ActionButton variant="ghost" size="bar" onClick={onClose}>Cancel·la</ActionButton>
                <ActionButton type="submit" size="bar" loading={pending} disabled={!nom.trim() || fotoInvalida || !!errDates}>
                  <Check size={14} aria-hidden /> Desa
                </ActionButton>
              </>
            ) : (
              <>
                <ActionButton variant="ghost" size="bar" onClick={onClose}>{afegits.length ? "Fet" : "Cancel·la"}</ActionButton>
                <ActionButton
                  variant="secondary"
                  size="bar"
                  disabled={pending || !nom.trim() || fotoInvalida}
                  onClick={() => {
                    tancaRef.current = true;
                    formRef.current?.requestSubmit();
                  }}
                >
                  Afegeix i tanca
                </ActionButton>
                <ActionButton type="submit" size="bar" loading={pending} disabled={!nom.trim() || fotoInvalida}>
                  <Plus size={14} aria-hidden /> Afegeix i continua
                </ActionButton>
              </>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
