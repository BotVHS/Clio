"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2, Upload } from "lucide-react";
import { BTN_PRIMARY, BTN_SECONDARY, Field, INPUT, Modal, Segmented, TEXTAREA } from "@/components/organigrama/editor/controls";
import { useToast } from "@/components/ui/Toast";
import { api } from "./api";

interface Llista {
  id: string;
  nom: string;
  tipus: "POLITICS" | "ADJUDICATARIS" | "ALTRES";
  font: string | null;
  elements: number;
  createdAt: string;
}

const TIPUS = { POLITICS: "Càrrecs públics", ADJUDICATARIS: "Adjudicataris", ALTRES: "Altres" } as const;

/** CSV amb capçalera (separador ; , o tabulador). Columnes reconegudes: nom, cif, detall/carrec, organisme, import, desde, fins */
export function llegeixCsv(text: string) {
  const linies = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!linies.length) return [];
  const sep = [";", "\t", ","].map((s) => [s, linies[0].split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const parse = (l: string) => {
    const out: string[] = [];
    let cur = "";
    let cometes = false;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (c === '"') {
        if (cometes && l[i + 1] === '"') { cur += '"'; i++; } else cometes = !cometes;
      } else if (c === sep && !cometes) { out.push(cur.trim()); cur = ""; } else cur += c;
    }
    out.push(cur.trim());
    return out;
  };
  const cap = parse(linies[0]).map((c) => c.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""));
  const col = (...noms: string[]) => cap.findIndex((c) => noms.some((n) => c.includes(n)));
  const iNom = col("nom", "name", "raz", "empresa", "persona");
  const ambCap = iNom >= 0;
  const idx = {
    nom: ambCap ? iNom : 0, cif: col("cif", "nif"), detall: col("detall", "carrec", "cargo", "objecte", "contracte", "contrato"),
    organisme: col("organisme", "organismo", "ens", "ajuntament"), importEur: col("import", "euros", "€"), desde: col("desde", "inici", "inicio"), fins: col("fins", "fi", "hasta"),
  };
  return linies.slice(ambCap ? 1 : 0).map(parse).filter((r) => r[idx.nom]).map((r) => ({
    nom: r[idx.nom],
    cif: idx.cif >= 0 ? r[idx.cif] || null : null,
    detall: idx.detall >= 0 ? r[idx.detall] || null : null,
    organisme: idx.organisme >= 0 ? r[idx.organisme] || null : null,
    importEur: idx.importEur >= 0 && r[idx.importEur] ? Number(r[idx.importEur].replace(/\./g, "").replace(",", ".").replace(/[^\d.-]/g, "")) || null : null,
    desde: idx.desde >= 0 ? r[idx.desde] || null : null,
    fins: idx.fins >= 0 ? r[idx.fins] || null : null,
  }));
}

export function LlistesReferencia({ onClose, canEdit }: { onClose: () => void; canEdit: boolean }) {
  const toast = useToast();
  const [llistes, setLlistes] = useState<Llista[] | null>(null);
  const [nom, setNom] = useState("");
  const [tipus, setTipus] = useState<Llista["tipus"]>("POLITICS");
  const [text, setText] = useState("");
  const [enviant, setEnviant] = useState(false);
  const files = llegeixCsv(text);

  const carrega = useCallback(async () => setLlistes(await api<Llista[]>("/llistes")), []);
  useEffect(() => { carrega().catch(() => setLlistes([])); }, [carrega]);

  async function importa() {
    setEnviant(true);
    try {
      const r = await api<{ elements: number }>("/llistes", { body: { nom, tipus, elements: files } });
      toast.success(`Llista importada (${r.elements} elements)`);
      setNom("");
      setText("");
      carrega();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setEnviant(false);
    }
  }

  return (
    <Modal title="Llistes de referència" onClose={onClose} width={680}>
      <div className="space-y-20">
        <p className="text-[13px] text-text-secondary">
          Importa llistes de <strong>càrrecs públics</strong> (regidors, alts càrrecs, candidats…) o d&apos;<strong>adjudicataris</strong> de contractes. Cada investigació s&apos;hi pot encreuar per detectar possibles portes giratòries i conflictes d&apos;interessos.
        </p>
        <div className="space-y-8">
          {llistes === null && <Loader2 size={16} className="animate-spin text-text-tertiary" />}
          {llistes?.length === 0 && <p className="text-[12px] text-text-tertiary">Encara no hi ha cap llista.</p>}
          {llistes?.map((l) => (
            <div key={l.id} className="flex items-center gap-10 px-12 py-8 rounded-small border border-border">
              <div className="flex-1 min-w-0">
                <p className="text-[13px] font-medium text-text-primary truncate">{l.nom}</p>
                <p className="text-[11px] text-text-tertiary">{TIPUS[l.tipus]} · {l.elements.toLocaleString("ca-ES")} elements{l.font ? ` · ${l.font}` : ""}</p>
              </div>
              {canEdit && (
                <button type="button" className="text-text-tertiary hover:text-red-600" aria-label={`Elimina ${l.nom}`} onClick={async () => {
                  if (!confirm(`Eliminar la llista «${l.nom}»?`)) return;
                  await api(`/llistes?id=${l.id}`, { method: "DELETE" });
                  carrega();
                }}><Trash2 size={14} /></button>
              )}
            </div>
          ))}
        </div>
        {canEdit && (
          <div className="space-y-12 border-t border-border pt-16">
            <h3 className="text-[14px] font-semibold text-text-primary">Importa una llista</h3>
            <div className="grid sm:grid-cols-2 gap-12">
              <Field label="Nom"><input className={INPUT} value={nom} onChange={(e) => setNom(e.target.value)} placeholder="Regidors de Vic 2023-2027" /></Field>
              <Field label="Tipus">
                <Segmented value={tipus} onChange={setTipus} options={(Object.keys(TIPUS) as Llista["tipus"][]).map((k) => ({ value: k, label: TIPUS[k] }))} />
              </Field>
            </div>
            <Field label="Contingut CSV (amb capçalera)">
              <textarea className={`${TEXTAREA} font-mono text-[12px] min-h-[120px]`} value={text} onChange={(e) => setText(e.target.value)}
                placeholder={"nom;cif;detall;organisme;import;desde;fins\nAriadna Codina Ylla;;Regidora d'Urbanisme;Ajuntament de Vic;;2023-06-17;"} />
            </Field>
            <div className="flex items-center gap-10">
              <label className={`${BTN_SECONDARY} cursor-pointer`}>
                <Upload size={14} /> Carrega un fitxer
                <input type="file" accept=".csv,.tsv,.txt" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setText(await f.text()); }} />
              </label>
              <span className="text-[12px] text-text-tertiary flex-1">{files.length ? `${files.length} files reconegudes` : "Columnes: nom (obligatòria), cif, detall, organisme, import, desde, fins"}</span>
              <button type="button" className={BTN_PRIMARY} disabled={!nom.trim() || !files.length || enviant} onClick={importa}>
                {enviant && <Loader2 size={14} className="animate-spin" />} Importa
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
