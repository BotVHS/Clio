"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { useAssignables, useCrearPunt } from "@/lib/hooks-programa";
import { AMBITS_MUNICIPALS, PRIORITATS, PRIORITAT_LABEL, type PrioritatT } from "@/lib/programa/constants";
import type { EixDTO } from "@/lib/programa/types";
import { Modal, Segmented } from "../ui";
import { INPUT, LABEL, missatgeError, useRutesPrograma } from "./shared";

const MAX_RESUM = 280;

export function NouPuntModal({
  open, onClose, programaId, eixos, eixInicial,
}: {
  open: boolean;
  onClose: () => void;
  programaId: string;
  eixos: EixDTO[];
  eixInicial?: string | null;
}) {
  const rutes = useRutesPrograma();
  const router = useRouter();
  const toast = useToast();
  const crear = useCrearPunt(programaId);
  const { data: assignables } = useAssignables(programaId);

  const [titol, setTitol] = useState("");
  const [eixId, setEixId] = useState<string>("");
  const [prioritat, setPrioritat] = useState<PrioritatT>("MITJANA");
  const [responsableId, setResponsableId] = useState("");
  const [dataLimit, setDataLimit] = useState("");
  const [ambits, setAmbits] = useState<string[]>([]);
  const [resum, setResum] = useState("");
  const [error, setError] = useState<string | null>(null);
  const obert = useRef(false);

  useEffect(() => {
    if (open && !obert.current) {
      setTitol(""); setEixId(eixInicial ?? eixos[0]?.id ?? ""); setPrioritat("MITJANA"); setResponsableId("");
      setDataLimit(""); setAmbits([]); setResum(""); setError(null);
    }
    obert.current = open;
  }, [open, eixInicial, eixos]);

  const valid = titol.trim().length >= 3 && resum.length <= MAX_RESUM;

  const submit = async () => {
    if (!valid || crear.isPending) return;
    setError(null);
    try {
      const p = await crear.mutateAsync({
        titol: titol.trim(),
        eixId: eixId || null,
        prioritat,
        responsableId: responsableId || null,
        dataLimit: dataLimit || null,
        ambits,
        resum: resum.trim() || null,
      });
      toast.success(`Punt ${p.codi} creat`);
      onClose();
      router.push(rutes.punt(programaId, p.id));
    } catch (e) {
      setError(missatgeError(e, "No s'ha pogut crear el punt"));
    }
  };

  const toggleAmbit = (k: string) => setAmbits((a) => (a.includes(k) ? a.filter((x) => x !== k) : a.concat(k)));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nou punt del programa"
      subtitle="Un punt és una proposta temàtica (p. ex. «Seguretat als barris») que l'equip desenvoluparà fins a aprovar-la"
      width={640}
      footer={
        <>
          <span className="text-[11px] text-text-tertiary mr-auto hidden sm:inline">Ctrl + Enter per crear</span>
          <Button variant="ghost" size="sm" onClick={onClose}>Cancel·lar</Button>
          <Button size="sm" onClick={submit} loading={crear.isPending} disabled={!valid}>Crear i obrir el punt</Button>
        </>
      }
    >
      <form
        onSubmit={(e) => { e.preventDefault(); submit(); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); } }}
        className="space-y-16"
      >
        <div>
          <label htmlFor="npu-titol" className={LABEL}>Títol *</label>
          <input id="npu-titol" data-autofocus className={INPUT} value={titol} maxLength={200} onChange={(e) => setTitol(e.target.value)} placeholder="p. ex. Seguretat i civisme als barris" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-12">
          <div>
            <label htmlFor="npu-eix" className={LABEL}>Eix</label>
            <select id="npu-eix" className={INPUT} value={eixId} onChange={(e) => setEixId(e.target.value)}>
              <option value="">Sense eix</option>
              {eixos.map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}
            </select>
          </div>
          <div>
            <span className={LABEL} id="npu-prio-label">Prioritat</span>
            <div aria-labelledby="npu-prio-label">
              <Segmented<PrioritatT> size="xs" value={prioritat} onChange={setPrioritat} options={PRIORITATS.map((p) => ({ key: p, label: PRIORITAT_LABEL[p] }))} />
            </div>
          </div>
          <div>
            <label htmlFor="npu-resp" className={LABEL}>Responsable</label>
            <select id="npu-resp" className={INPUT} value={responsableId} onChange={(e) => setResponsableId(e.target.value)}>
              <option value="">Sense assignar</option>
              {assignables?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="npu-data" className={LABEL}>Data límit</label>
            <input id="npu-data" type="date" className={INPUT} value={dataLimit} onChange={(e) => setDataLimit(e.target.value)} />
          </div>
        </div>

        <fieldset>
          <legend className={LABEL}>Àmbits competencials {ambits.length > 0 && <span className="normal-case font-medium text-text-tertiary">· {ambits.length} seleccionats</span>}</legend>
          <div className="flex flex-wrap gap-5 max-h-[150px] overflow-y-auto pr-2">
            {AMBITS_MUNICIPALS.map((a) => {
              const sel = ambits.includes(a.key);
              return (
                <button
                  key={a.key}
                  type="button"
                  aria-pressed={sel}
                  onClick={() => toggleAmbit(a.key)}
                  className={`inline-flex items-center gap-4 text-[11px] px-9 py-[4px] rounded-pill border transition-colors ${
                    sel ? "bg-brand text-white border-brand" : "border-border text-text-secondary hover:border-text-tertiary bg-surface"
                  }`}
                >
                  {sel && <Check size={10} aria-hidden />}
                  {a.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-text-tertiary mt-4">Serveixen per analitzar la cobertura de competències del programa.</p>
        </fieldset>

        <div>
          <label htmlFor="npu-resum" className={LABEL}>Resum</label>
          <textarea
            id="npu-resum"
            className={`${INPUT} min-h-[72px] resize-y`}
            value={resum}
            onChange={(e) => setResum(e.target.value)}
            placeholder="En una o dues frases: què proposem i per què"
            aria-describedby="npu-resum-comptador"
          />
          <p id="npu-resum-comptador" className={`text-[11px] mt-3 text-right tabular-nums ${resum.length > MAX_RESUM ? "text-red-600 font-semibold" : "text-text-tertiary"}`}>
            {resum.length}/{MAX_RESUM}
          </p>
        </div>

        {error && <p className="text-[12px] text-red-600 bg-red-50 border border-red-200 rounded-small px-10 py-8" role="alert">{error}</p>}
        <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
