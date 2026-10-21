"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Plus,
  Star,
  Trash2,
  Unlock,
  X,
} from "lucide-react";
import { computeStats } from "@/lib/organigrama/layout";
import {
  AMBIT_LABELS,
  CATEGORIES,
  EDGE_KIND_LABELS,
  ESTAT_LABELS,
  NODE_KIND_LABELS,
  newId,
  type Ambit,
  type CardFields,
  type CategoriaId,
  type CustomFieldDef,
  type CustomFieldType,
  type EstatCarrec,
  type MembreOrgan,
  type OrgConfig,
  type OrgEdge,
  type OrgEdgeKind,
  type OrgNode,
  type OrgNodeData,
  type OrgNodeKind,
} from "@/lib/organigrama/types";
import type { DiagramMeta, EditorActions } from "./OrganigramaEditor";
import { Field, INPUT, Section, Segmented, Slider, Swatches, TEXTAREA, Toggle, ICON_BTN } from "./controls";
import { ORG_ICONS } from "./icons";

const AMBITS = Object.keys(AMBIT_LABELS) as Ambit[];

/** Input de text que desa en perdre el focus (evita una entrada d'historial per tecla). */
function TextInput({
  value,
  onChange,
  placeholder,
  type = "text",
  multiline,
}: {
  value: string | undefined;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
}) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const commit = () => {
    if (v !== (value ?? "")) onChange(v);
  };
  if (multiline) {
    return <textarea className={TEXTAREA} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={commit} />;
  }
  return (
    <input
      className={INPUT}
      type={type}
      value={v}
      placeholder={placeholder}
      onChange={(e) => setV(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

export function Inspector({
  meta,
  onMetaChange,
  nodes,
  edges,
  selectedNodes,
  selectedEdges,
  config,
  actions,
}: {
  meta: DiagramMeta;
  onMetaChange: (patch: Partial<Pick<DiagramMeta, "nom" | "descripcio" | "ambit" | "territori" | "restringitTerritori">>) => void;
  nodes: OrgNode[];
  edges: OrgEdge[];
  selectedNodes: OrgNode[];
  selectedEdges: OrgEdge[];
  config: OrgConfig;
  actions: EditorActions;
}) {
  const single = selectedNodes.length === 1 ? selectedNodes[0] : null;
  const edge = selectedNodes.length === 0 && selectedEdges.length === 1 ? selectedEdges[0] : null;
  const multi = selectedNodes.length > 1;

  let title = "Organigrama";
  if (single) title = NODE_KIND_LABELS[single.type as OrgNodeKind];
  else if (multi) title = `${selectedNodes.length} elements`;
  else if (edge) title = "Connexió";

  return (
    <aside className="w-[300px] shrink-0 bg-surface border-l border-border flex flex-col min-h-0" aria-label="Propietats">
      <div className="h-[44px] px-16 border-b border-border flex items-center gap-8 shrink-0">
        <span className="text-[13px] font-semibold text-text-primary flex-1 truncate">{title}</span>
        {(single || multi) && (
          <>
            <button type="button" className={ICON_BTN} onClick={() => actions.duplicateSelection()} aria-label="Duplicar" title="Duplicar (Ctrl+D)">
              <Copy size={15} />
            </button>
            <button type="button" className={ICON_BTN} onClick={actions.toggleLock} aria-label="Bloquejar" title="Bloquejar / desbloquejar (Ctrl+L)">
              {selectedNodes.every((n) => n.data.locked) ? <Unlock size={15} /> : <Lock size={15} />}
            </button>
            <button type="button" className={`${ICON_BTN} hover:!text-red-600`} onClick={() => actions.deleteSelection()} aria-label="Eliminar" title="Eliminar (Supr)">
              <Trash2 size={15} />
            </button>
          </>
        )}
        {edge && (
          <button type="button" className={`${ICON_BTN} hover:!text-red-600`} onClick={() => actions.deleteEdge(edge.id)} aria-label="Eliminar connexió" title="Eliminar connexió">
            <Trash2 size={15} />
          </button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {single && <NodeInspector key={single.id} node={single} actions={actions} config={config} organigramaId={meta.id} />}
        {multi && <MultiInspector nodes={selectedNodes} actions={actions} />}
        {edge && <EdgeInspector key={edge.id} edge={edge} actions={actions} />}
        {!single && !multi && !edge && (
          <DiagramInspector meta={meta} onMetaChange={onMetaChange} config={config} actions={actions} nodes={nodes} edges={edges} />
        )}
      </div>
    </aside>
  );
}

// ─── Node ────────────────────────────────────────────────────────────────────

function NodeInspector({ node, actions, config, organigramaId }: { node: OrgNode; actions: EditorActions; config: OrgConfig; organigramaId: string }) {
  const [tab, setTab] = useState<"contingut" | "estil" | "disposicio">("contingut");
  const d = node.data;
  const set = (patch: Partial<OrgNodeData>) => actions.updateNodeData(node.id, patch);
  const kind = node.type as OrgNodeKind;
  const treeKind = kind === "persona" || kind === "organ" || kind === "secretaria" || kind === "empresa";

  return (
    <>
      <div className="px-16 pt-12">
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: "contingut", label: "Contingut" },
            { value: "estil", label: "Estil" },
            { value: "disposicio", label: "Disposició" },
          ]}
        />
      </div>

      {tab === "contingut" && !!d.atles && (
        <p className="mx-16 mt-12 px-10 py-8 rounded-small bg-brand-light/50 border border-border text-[12px] text-text-secondary leading-relaxed">
          Aquest element ve de l&apos;Atles: el nom, el càrrec i els membres es mantenen a l&apos;Atles i s&apos;actualitzen en sincronitzar. Aquí en pots canviar
          l&apos;estil, la posició i les notes.
        </p>
      )}
      {tab === "contingut" && (
        <>
          {kind === "persona" && (
            <Section title="Persona">
              <Field label="Nom i cognoms">
                <TextInput value={d.nom} onChange={(nom) => set({ nom, estat: nom && d.estat === "VACANT" ? "OCUPAT" : d.estat })} placeholder="Nom i cognoms" />
              </Field>
              <Field label="Càrrec">
                <TextInput value={d.carrec} onChange={(carrec) => set({ carrec })} placeholder="Secretari/ària d'organització" />
              </Field>
              <Field label="Estat">
                <select className={INPUT} value={d.estat ?? "OCUPAT"} onChange={(e) => set({ estat: e.target.value as EstatCarrec })}>
                  {(Object.keys(ESTAT_LABELS) as EstatCarrec[]).map((k) => (
                    <option key={k} value={k}>{ESTAT_LABELS[k]}</option>
                  ))}
                </select>
              </Field>
              <PhotoField value={d.fotoUrl} onChange={(fotoUrl) => set({ fotoUrl })} />
              <UserLinkField
                userId={d.userId}
                onChange={(userId, user) => set({ userId, ...(user ? { nom: d.nom || user.name, email: d.email || user.email } : {}) })}
              />
            </Section>
          )}
          {kind === "organ" && (
            <>
              <Section title="Òrgan">
                <Field label="Nom">
                  <TextInput value={d.nom} onChange={(nom) => set({ nom })} placeholder="Comitè Executiu Comarcal" />
                </Field>
                <Field label="Tipus">
                  <select className={INPUT} value={d.tipusOrgan ?? "EXECUTIU"} onChange={(e) => set({ tipusOrgan: e.target.value as OrgNodeData["tipusOrgan"] })}>
                    <option value="EXECUTIU">Executiu</option>
                    <option value="DELIBERATIU">Deliberatiu</option>
                    <option value="CONSULTIU">Consultiu</option>
                    <option value="GARANTIES">Garanties</option>
                    <option value="ALTRE">Altre</option>
                  </select>
                </Field>
                <Field label="Membres previstos">
                  <input
                    type="number"
                    min={0}
                    max={500}
                    className={INPUT}
                    value={d.membresPrevistos ?? ""}
                    onChange={(e) => set({ membresPrevistos: e.target.value ? Math.max(0, Number(e.target.value)) : undefined })}
                  />
                </Field>
                <IconPicker value={d.icona} onChange={(icona) => set({ icona })} />
              </Section>
              <Section title="Membres">
                <MembersEditor membres={d.membres ?? []} onChange={(membres) => set({ membres })} />
              </Section>
            </>
          )}
          {kind === "empresa" && (
            <Section title="Empresa">
              <Field label="Nom o raó social">
                <input className={INPUT} value={d.nom ?? ""} onChange={(e) => set({ nom: e.target.value })} />
              </Field>
              <div className="grid grid-cols-2 gap-8">
                <Field label="CIF">
                  <input className={INPUT} value={d.cif ?? ""} onChange={(e) => set({ cif: e.target.value.toUpperCase() })} />
                </Field>
                <Field label="Forma jurídica">
                  <input className={INPUT} value={d.formaJuridica ?? ""} placeholder="SL, SA…" onChange={(e) => set({ formaJuridica: e.target.value })} />
                </Field>
              </div>
              <Field label="Capital social">
                <input className={INPUT} value={d.capitalSocial ?? ""} onChange={(e) => set({ capitalSocial: e.target.value })} />
              </Field>
              <Field label="Municipi">
                <input className={INPUT} value={d.territori ?? ""} onChange={(e) => set({ territori: e.target.value })} />
              </Field>
              <Field label="Objecte social / notes">
                <textarea className={TEXTAREA} value={d.descripcio ?? ""} onChange={(e) => set({ descripcio: e.target.value })} />
              </Field>
              <Toggle checked={!!d.inactiu} onChange={(inactiu) => set({ inactiu })} label="Extingida o inactiva" />
              {d.datoscifSlug && (
                <a href={`https://www.datoscif.es/empresa/${d.datoscifSlug}`} target="_blank" rel="noopener noreferrer" className="text-[12px] text-brand hover:underline">Fitxa a datoscif ↗</a>
              )}
            </Section>
          )}
          {kind === "secretaria" && (
            <Section title="Secretaria / entitat">
              <Field label="Categoria">
                <select
                  className={INPUT}
                  value={d.categoria ?? "secretaria"}
                  onChange={(e) => {
                    const cat = CATEGORIES.find((c) => c.id === e.target.value);
                    set({ categoria: e.target.value as CategoriaId, icona: d.icona ?? cat?.icona, color: d.color ?? cat?.color });
                  }}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{c.nom}</option>
                  ))}
                </select>
              </Field>
              <Field label="Nom">
                <TextInput value={d.nom} onChange={(nom) => set({ nom })} placeholder="Secretaria de Comunicació" />
              </Field>
              <Field label="Responsable (text)">
                <TextInput value={d.responsable} onChange={(responsable) => set({ responsable })} placeholder="Nom del/de la responsable" />
              </Field>
              <Field label="Codi">
                <TextInput value={d.codi} onChange={(codi) => set({ codi: codi.toUpperCase().slice(0, 8) })} placeholder="COM" />
              </Field>
              <Field label="Descripció">
                <TextInput multiline value={d.descripcio} onChange={(descripcio) => set({ descripcio })} />
              </Field>
              <IconPicker value={d.icona} onChange={(icona) => set({ icona })} />
            </Section>
          )}
          {(kind === "grup" || kind === "forma") && (
            <Section title={kind === "grup" ? "Grup" : "Forma"}>
              <Field label={kind === "grup" ? "Títol" : "Text"}>
                <TextInput value={d.nom} onChange={(nom) => set({ nom })} />
              </Field>
              {kind === "forma" && (
                <Field label="Forma">
                  <select className={INPUT} value={d.shape ?? "rounded"} onChange={(e) => set({ shape: e.target.value as OrgNodeData["shape"] })}>
                    <option value="rect">Rectangle</option>
                    <option value="rounded">Arrodonit</option>
                    <option value="pill">Píndola</option>
                    <option value="ellipse">El·lipse</option>
                    <option value="diamond">Rombe</option>
                    <option value="hexagon">Hexàgon</option>
                  </select>
                </Field>
              )}
            </Section>
          )}
          {kind === "text" && (
            <Section title="Text">
              <TextInput multiline value={d.text} onChange={(text) => set({ text })} />
              <Segmented
                value={d.preset ?? "cos"}
                onChange={(preset) => set({ preset })}
                options={[
                  { value: "titol", label: "Títol" },
                  { value: "subtitol", label: "Subtítol" },
                  { value: "cos", label: "Cos" },
                  { value: "nota", label: "Nota" },
                ]}
              />
              <Segmented
                value={d.align ?? "left"}
                onChange={(align) => set({ align })}
                options={[
                  { value: "left", label: <AlignLeft size={14} />, title: "Esquerra" },
                  { value: "center", label: <AlignCenter size={14} />, title: "Centre" },
                  { value: "right", label: <AlignRight size={14} />, title: "Dreta" },
                ]}
              />
            </Section>
          )}
          {treeKind && (
            <Section title="Territori">
              <Field label="Àmbit">
                <select className={INPUT} value={d.ambit ?? ""} onChange={(e) => set({ ambit: (e.target.value || undefined) as Ambit | undefined })}>
                  <option value="">—</option>
                  {AMBITS.map((a) => (
                    <option key={a} value={a}>{AMBIT_LABELS[a]}</option>
                  ))}
                </select>
              </Field>
              <Field label="Territori (comarca, municipi…)">
                <TextInput value={d.territori} onChange={(territori) => set({ territori })} placeholder="Osona" />
              </Field>
            </Section>
          )}
          {kind === "persona" && (
            <Section title="Contacte i mandat" defaultOpen={false}>
              <Field label="Email">
                <TextInput type="email" value={d.email} onChange={(email) => set({ email })} placeholder="nom@exemple.cat" />
              </Field>
              <Field label="Telèfon">
                <TextInput type="tel" value={d.telefon} onChange={(telefon) => set({ telefon })} />
              </Field>
              <div className="grid grid-cols-2 gap-8">
                <Field label="Inici mandat">
                  <input type="date" className={INPUT} value={d.iniciMandat ?? ""} onChange={(e) => set({ iniciMandat: e.target.value || undefined })} />
                </Field>
                <Field label="Fi mandat">
                  <input type="date" className={INPUT} value={d.fiMandat ?? ""} onChange={(e) => set({ fiMandat: e.target.value || undefined })} />
                </Field>
              </div>
            </Section>
          )}
          {treeKind && (
            <Section title="Organigrama enllaçat" defaultOpen={!!d.linkedDiagramId}>
              <LinkedDiagramField value={d.linkedDiagramId} onChange={(linkedDiagramId) => set({ linkedDiagramId })} />
            </Section>
          )}
          {treeKind && config.customFieldDefs.some((f) => (f.appliesTo ?? ["persona"]).includes(kind)) && (
            <Section title="Camps personalitzats" defaultOpen={false}>
              {config.customFieldDefs
                .filter((f) => (f.appliesTo ?? ["persona"]).includes(kind))
                .map((f) => (
                  <Field key={f.key} label={f.label}>
                    <CustomFieldInput def={f} value={d.customFields?.[f.key]} onChange={(v) => set({ customFields: { ...d.customFields, [f.key]: v } })} />
                  </Field>
                ))}
            </Section>
          )}
          {treeKind && (
            <Section title="Notes i etiquetes" defaultOpen={false}>
              <Field label="Etiquetes (separades per comes)">
                <TextInput
                  value={(d.etiquetes ?? []).join(", ")}
                  onChange={(v) => set({ etiquetes: v.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 30) })}
                  placeholder="fundador, càrrec electe"
                />
              </Field>
              <Field label="Notes internes">
                <TextInput multiline value={d.notes} onChange={(notes) => set({ notes: notes.slice(0, 2000) })} />
              </Field>
            </Section>
          )}
          {treeKind && <CommentsSection organigramaId={organigramaId} nodeId={node.id} />}
        </>
      )}

      {tab === "estil" && <StyleSection nodes={[node]} actions={actions} />}

      {tab === "disposicio" && (
        <>
          <Section title="Posició">
            <div className="grid grid-cols-2 gap-8">
              <Field label="X">
                <input type="number" className={INPUT} value={Math.round(node.position.x)} onChange={(e) => actions.updateNode(node.id, { position: { ...node.position, x: Number(e.target.value) } })} />
              </Field>
              <Field label="Y">
                <input type="number" className={INPUT} value={Math.round(node.position.y)} onChange={(e) => actions.updateNode(node.id, { position: { ...node.position, y: Number(e.target.value) } })} />
              </Field>
              {(kind === "grup" || kind === "text" || kind === "forma") && (
                <>
                  <Field label="Amplada">
                    <input type="number" min={20} className={INPUT} value={Math.round(node.width ?? node.measured?.width ?? 0)} onChange={(e) => actions.updateNode(node.id, { width: Math.max(20, Number(e.target.value)) })} />
                  </Field>
                  <Field label="Alçada">
                    <input type="number" min={20} className={INPUT} value={Math.round(node.height ?? node.measured?.height ?? 0)} onChange={(e) => actions.updateNode(node.id, { height: Math.max(20, Number(e.target.value)) })} />
                  </Field>
                </>
              )}
            </div>
            <Toggle label="Bloquejat" checked={!!d.locked} onChange={(locked) => set({ locked })} />
            {config.layers.length > 1 && (
              <Field label="Capa">
                <select className={INPUT} value={d.layerId ?? config.layers[0].id} onChange={(e) => set({ layerId: e.target.value })}>
                  {config.layers.map((l) => (
                    <option key={l.id} value={l.id}>{l.nom}</option>
                  ))}
                </select>
              </Field>
            )}
            <div className="flex gap-8">
              <button type="button" className="flex-1 inline-flex items-center justify-center gap-4 h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.bringToFront(node.id)}>
                <ArrowUp size={12} /> Al davant
              </button>
              <button type="button" className="flex-1 inline-flex items-center justify-center gap-4 h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.sendToBack(node.id)}>
                <ArrowDown size={12} /> Al fons
              </button>
            </div>
          </Section>
          {treeKind && (
            <Section title="Estructura">
              <Field label="Tipus d'element">
                <select className={INPUT} value={kind} onChange={(e) => actions.changeNodeType(node.id, e.target.value as OrgNodeKind)}>
                  <option value="persona">Persona</option>
                  <option value="organ">Òrgan</option>
                  <option value="secretaria">Secretaria</option>
                  <option value="empresa">Empresa</option>
                </select>
              </Field>
              <div className="grid grid-cols-2 gap-8">
                <button type="button" className="inline-flex items-center justify-center gap-4 h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.addRelative(node.id, "child")}>
                  <Plus size={12} /> Subordinat
                </button>
                <button type="button" className="inline-flex items-center justify-center gap-4 h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.addRelative(node.id, "sibling")}>
                  <Plus size={12} /> Germà
                </button>
              </div>
              <button type="button" className="w-full h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.relayout(node.id)}>
                Reorganitzar aquesta branca
              </button>
              <Toggle label="Branca plegada" checked={!!d.collapsed} onChange={() => actions.toggleCollapse(node.id)} />
              <button type="button" className="w-full h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.setFocus(node.id)}>
                Mode focus en aquesta branca (F)
              </button>
            </Section>
          )}
        </>
      )}
    </>
  );
}

function PhotoField({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <Field label="Foto" group>
      <div className="flex items-center gap-10">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="w-[40px] h-[40px] rounded-full object-cover border border-border" />
        ) : (
          <div className="w-[40px] h-[40px] rounded-full bg-background border border-dashed border-border" />
        )}
        <label className="text-[12px] text-brand hover:underline cursor-pointer">
          {value ? "Canvia" : "Puja una foto"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setError(null);
              try {
                onChange(await resizeImage(f, 160));
              } catch {
                setError("No s'ha pogut llegir la imatge");
              }
            }}
          />
        </label>
        {value && (
          <button type="button" className="text-[12px] text-text-secondary hover:text-red-600" onClick={() => onChange(undefined)}>
            Elimina
          </button>
        )}
      </div>
      {error && <p className="text-[11px] text-red-600 mt-4">{error}</p>}
    </Field>
  );
}

/** Redueix la foto a un quadrat petit (JPEG) perquè el diagrama no pesi massa. */
async function resizeImage(file: File, size: number): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    const s = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function IconPicker({ value, onChange }: { value: string | undefined; onChange: (v: string) => void }) {
  return (
    <Field label="Icona" group>
      <div className="grid grid-cols-8 gap-4">
        {Object.entries(ORG_ICONS).map(([name, Icon]) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={`Icona ${name}`}
            onClick={() => onChange(name)}
            className={`w-[28px] h-[28px] rounded-small flex items-center justify-center ${value === name ? "bg-brand-light text-brand" : "text-text-secondary hover:bg-background"}`}
          >
            <Icon size={14} />
          </button>
        ))}
      </div>
    </Field>
  );
}

function MembersEditor({ membres, onChange }: { membres: MembreOrgan[]; onChange: (m: MembreOrgan[]) => void }) {
  const update = (id: string, patch: Partial<MembreOrgan>) => onChange(membres.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= membres.length) return;
    const next = [...membres];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div className="space-y-6">
      {membres.map((m, i) => (
        <div key={m.id} className="rounded-small border border-border p-6 space-y-4">
          <div className="flex items-center gap-4">
            <input
              className="flex-1 min-w-0 h-[26px] px-6 text-[12px] rounded-[6px] border border-transparent hover:border-border focus:border-brand outline-none"
              value={m.nom}
              placeholder={m.vacant ? "Vacant" : "Nom"}
              onChange={(e) => update(m.id, { nom: e.target.value, vacant: !e.target.value })}
              aria-label="Nom del membre"
            />
            <button type="button" onClick={() => update(m.id, { lider: !m.lider })} className={`w-[22px] h-[22px] flex items-center justify-center rounded ${m.lider ? "text-amber-500" : "text-text-tertiary hover:text-text-secondary"}`} title="Presideix / coordina" aria-label="Marcar com a president/a">
              <Star size={12} fill={m.lider ? "currentColor" : "none"} />
            </button>
            <button type="button" onClick={() => move(i, -1)} className="w-[22px] h-[22px] flex items-center justify-center text-text-tertiary hover:text-text-primary" aria-label="Pujar">
              <ArrowUp size={12} />
            </button>
            <button type="button" onClick={() => move(i, 1)} className="w-[22px] h-[22px] flex items-center justify-center text-text-tertiary hover:text-text-primary" aria-label="Baixar">
              <ArrowDown size={12} />
            </button>
            <button type="button" onClick={() => onChange(membres.filter((x) => x.id !== m.id))} className="w-[22px] h-[22px] flex items-center justify-center text-text-tertiary hover:text-red-600" aria-label="Treure membre">
              <X size={12} />
            </button>
          </div>
          <input
            className="w-full h-[24px] px-6 text-[11px] text-text-secondary rounded-[6px] border border-transparent hover:border-border focus:border-brand outline-none"
            value={m.carrec ?? ""}
            placeholder="Càrrec dins l'òrgan"
            onChange={(e) => update(m.id, { carrec: e.target.value })}
            aria-label="Càrrec del membre"
          />
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...membres, { id: newId("m"), nom: "", carrec: "Vocal", vacant: true }])}
        className="w-full inline-flex items-center justify-center gap-4 h-[30px] rounded-small border border-dashed border-border text-[12px] text-text-secondary hover:border-brand/40 hover:text-brand"
      >
        <Plus size={12} /> Afegeix membre
      </button>
    </div>
  );
}

// ─── Estil (un o més nodes) ─────────────────────────────────────────────────

function StyleSection({ nodes, actions }: { nodes: OrgNode[]; actions: EditorActions }) {
  const first = nodes[0].data;
  const same = <K extends keyof OrgNodeData>(k: K) => (nodes.every((n) => n.data[k] === first[k]) ? first[k] : undefined);
  const apply = (patch: Partial<OrgNodeData>) => {
    if (nodes.length === 1) actions.updateNodeData(nodes[0].id, patch);
    else actions.updateSelectedData(patch);
  };
  const hasPersona = nodes.some((n) => n.type === "persona");
  return (
    <Section title="Aparença">
      <Field label="Color">
        <Swatches value={same("color") as string | undefined} onChange={(color) => apply({ color })} allowNone />
      </Field>
      <Field label="Fons">
        <Segmented
          value={(same("fons") as OrgNodeData["fons"]) ?? undefined}
          onChange={(fons) => apply({ fons })}
          options={[
            { value: "blanc", label: "Blanc" },
            { value: "tint", label: "Suau" },
            { value: "solid", label: "Sòlid" },
          ]}
        />
      </Field>
      <Field label="Vora">
        <Segmented
          value={(same("vora") as OrgNodeData["vora"]) ?? undefined}
          onChange={(vora) => apply({ vora })}
          options={[
            { value: "solid", label: "Contínua" },
            { value: "dashed", label: "Discont." },
            { value: "dotted", label: "Punts" },
            { value: "none", label: "Cap" },
          ]}
          size="sm"
        />
      </Field>
      {hasPersona && (
        <Field label="Mida de la targeta">
          <Segmented
            value={(same("mida") as OrgNodeData["mida"]) ?? "M"}
            onChange={(mida) => apply({ mida })}
            options={[
              { value: "S", label: "Compacta" },
              { value: "M", label: "Normal" },
              { value: "L", label: "Gran" },
            ]}
          />
        </Field>
      )}
    </Section>
  );
}

function MultiInspector({ nodes, actions }: { nodes: OrgNode[]; actions: EditorActions }) {
  return (
    <>
      <StyleSection nodes={nodes} actions={actions} />
      <Section title="Alinear">
        <div className="grid grid-cols-4 gap-6">
          {(
            [
              ["left", "Esq."],
              ["center", "Centre"],
              ["right", "Dreta"],
              ["distH", "Distr. H"],
              ["top", "Dalt"],
              ["middle", "Mig"],
              ["bottom", "Baix"],
              ["distV", "Distr. V"],
            ] as const
          ).map(([mode, label]) => (
            <button key={mode} type="button" onClick={() => actions.align(mode)} className="h-[28px] rounded-small border border-border text-[11px] hover:bg-background">
              {label}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Territori">
        <Field label="Àmbit (a tots)">
          <select className={INPUT} defaultValue="" onChange={(e) => e.target.value && actions.updateSelectedData({ ambit: e.target.value as Ambit })}>
            <option value="">—</option>
            {AMBITS.map((a) => (
              <option key={a} value={a}>{AMBIT_LABELS[a]}</option>
            ))}
          </select>
        </Field>
      </Section>
    </>
  );
}

// ─── Connexió ────────────────────────────────────────────────────────────────

function EdgeInspector({ edge, actions }: { edge: OrgEdge; actions: EditorActions }) {
  const d = edge.data ?? { kind: "jerarquia" as OrgEdgeKind };
  const set = (patch: Partial<OrgEdge["data"]>) => actions.updateEdgeData(edge.id, patch);
  return (
    <>
      <Section title="Tipus">
        <select className={INPUT} value={d.kind} onChange={(e) => set({ kind: e.target.value as OrgEdgeKind })}>
          {(Object.keys(EDGE_KIND_LABELS) as OrgEdgeKind[]).map((k) => (
            <option key={k} value={k}>{EDGE_KIND_LABELS[k]}</option>
          ))}
        </select>
        <p className="text-[11px] text-text-tertiary leading-relaxed">
          Només les connexions de jerarquia defineixen qui depèn de qui (disposició automàtica, plegat i estadístiques).
        </p>
        <Field label="Etiqueta">
          <TextInput value={d.label} onChange={(label) => set({ label: label || undefined })} placeholder="coordina, delega…" />
        </Field>
        <button type="button" className="w-full h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.reverseEdge(edge.id)}>
          Invertir direcció
        </button>
      </Section>
      <Section title="Estil">
        <Field label="Traçat">
          <Segmented
            value={d.routing}
            onChange={(routing) => set({ routing })}
            size="sm"
            options={[
              { value: "smoothstep", label: "Esglaó" },
              { value: "step", label: "Recte" },
              { value: "bezier", label: "Corba" },
              { value: "straight", label: "Directe" },
            ]}
          />
        </Field>
        <Field label="Fletxes">
          <Segmented
            value={d.arrow ?? (d.kind === "dependencia" ? "end" : "none")}
            onChange={(arrow) => set({ arrow })}
            options={[
              { value: "none", label: "Cap" },
              { value: "end", label: "Final" },
              { value: "both", label: "Doble" },
            ]}
          />
        </Field>
        <Field label="Gruix">
          <Slider label="Gruix" value={d.width ?? 1.5} min={1} max={5} step={0.5} onChange={(width) => set({ width })} />
        </Field>
        <Field label="Color">
          <Swatches value={d.color} onChange={(color) => set({ color })} allowNone />
        </Field>
        <Toggle label="Destacar (animada)" checked={!!d.animated} onChange={(animated) => set({ animated })} />
      </Section>
    </>
  );
}

// ─── Diagrama (res seleccionat) ──────────────────────────────────────────────

const CARD_FIELD_LABELS: Record<keyof CardFields, string> = {
  foto: "Foto / inicials",
  carrec: "Càrrec",
  territori: "Territori",
  email: "Email",
  telefon: "Telèfon",
  mandat: "Dates de mandat",
  etiquetes: "Etiquetes",
};

function DiagramInspector({
  meta,
  onMetaChange,
  config,
  actions,
  nodes,
  edges,
}: {
  meta: DiagramMeta;
  onMetaChange: (patch: Partial<Pick<DiagramMeta, "nom" | "descripcio" | "ambit" | "territori" | "restringitTerritori">>) => void;
  config: OrgConfig;
  actions: EditorActions;
  nodes: OrgNode[];
  edges: OrgEdge[];
}) {
  const stats = useMemo(() => computeStats(nodes, edges), [nodes, edges]);
  return (
    <>
      <Section title="Estadístiques">
        <div className="grid grid-cols-3 gap-6">
          {[
            ["Persones", stats.persones, ""],
            ["Vacants", stats.vacants, stats.vacants ? "text-amber-700" : ""],
            ["Interins", stats.interins, ""],
            ["Òrgans", stats.organs, ""],
            ["Secretaries", stats.secretaries, ""],
            ["Mandats <90 d", stats.mandatsPerCaducar, stats.mandatsPerCaducar ? "text-red-600" : ""],
          ].map(([label, value, cls]) => (
            <div key={label as string} className="rounded-small bg-background px-8 py-6">
              <p className={`text-[16px] font-semibold tabular-nums ${cls}`}>{value}</p>
              <p className="text-[10px] text-text-tertiary">{label}</p>
            </div>
          ))}
        </div>
        {stats.perOrgan.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] text-text-tertiary">Per òrgan / secretaria</p>
            {stats.perOrgan.slice(0, 12).map((o) => (
              <button key={o.id} type="button" onClick={() => actions.focusNode(o.id)} className="w-full flex items-center gap-6 px-6 py-4 rounded-[6px] hover:bg-background text-left">
                <span className="flex-1 text-[12px] truncate">{o.nom}</span>
                <span className="text-[11px] tabular-nums text-text-secondary">
                  {o.persones}
                  {o.previstos ? `/${o.previstos}` : ""}
                </span>
                {o.vacants > 0 && <span className="text-[10px] px-4 rounded-pill bg-amber-50 text-amber-700 tabular-nums">{o.vacants} vac.</span>}
              </button>
            ))}
          </div>
        )}
      </Section>
      <Section title="Document">
        <Field label="Nom">
          <TextInput value={meta.nom} onChange={(nom) => nom.trim() && onMetaChange({ nom: nom.trim() })} />
        </Field>
        <Field label="Àmbit">
          <select className={INPUT} value={meta.ambit} onChange={(e) => onMetaChange({ ambit: e.target.value as Ambit })}>
            {AMBITS.map((a) => (
              <option key={a} value={a}>{AMBIT_LABELS[a]}</option>
            ))}
          </select>
        </Field>
        <Field label="Territori">
          <TextInput value={meta.territori ?? ""} onChange={(territori) => onMetaChange({ territori: territori || null })} placeholder="Comarca, municipi…" />
        </Field>
        <Field label="Descripció">
          <TextInput multiline value={meta.descripcio ?? ""} onChange={(descripcio) => onMetaChange({ descripcio: descripcio || null })} />
        </Field>
      </Section>
      <Section title="Disposició">
        <Field label="Vista">
          <Segmented
            value={config.view}
            onChange={(v) => actions.setView(v)}
            options={[
              { value: "organigrama", label: "Organigrama" },
              { value: "mindmap", label: "Mapa mental" },
            ]}
          />
        </Field>
        <Field label="Estil dels nodes">
          <Segmented
            value={config.cardStyle}
            onChange={(cardStyle) => actions.setConfig({ cardStyle })}
            options={[
              { value: "targeta", label: "Targeta" },
              { value: "cercle", label: "Xarxa (cercles)" },
            ]}
          />
        </Field>
        {config.view === "mindmap" && (
          <p className="text-[11px] text-text-tertiary leading-relaxed">
            Al mapa mental els nodes es mouen lliurement i arrosseguen tota la seva branca (amb Alt, només el node). «Reorganitzar» torna a repartir les branques.
          </p>
        )}
        {config.view === "organigrama" && (
          <Toggle label="Disposició automàtica" checked={config.layoutMode === "auto"} onChange={(v) => actions.setConfig({ layoutMode: v ? "auto" : "manual" })} />
        )}
        <button type="button" className="w-full h-[30px] rounded-small border border-border text-[12px] hover:bg-background" onClick={() => actions.relayout()}>
          Reorganitzar ara
        </button>
        {config.view === "organigrama" && <Field label="Direcció">
          <Segmented
            value={config.direction}
            onChange={(direction) => actions.setConfig({ direction })}
            size="sm"
            options={[
              { value: "TB", label: "↓", title: "De dalt a baix" },
              { value: "LR", label: "→", title: "D'esquerra a dreta" },
              { value: "BT", label: "↑", title: "De baix a dalt" },
              { value: "RL", label: "←", title: "De dreta a esquerra" },
            ]}
          />
        </Field>}
        <Field label="Separació entre nivells">
          <Slider label="Separació entre nivells" value={config.spacing.rank} min={20} max={300} step={10} onChange={(rank) => actions.setConfig({ spacing: { ...config.spacing, rank } })} />
        </Field>
        <Field label="Separació entre germans">
          <Slider label="Separació entre germans" value={config.spacing.node} min={10} max={200} step={5} onChange={(node) => actions.setConfig({ spacing: { ...config.spacing, node } })} />
        </Field>
        <Field label="Traçat de connexions">
          <Segmented
            value={config.defaultEdgeRouting}
            onChange={(defaultEdgeRouting) => actions.setConfig({ defaultEdgeRouting })}
            size="sm"
            options={[
              { value: "smoothstep", label: "Esglaó" },
              { value: "step", label: "Recte" },
              { value: "bezier", label: "Corba" },
              { value: "straight", label: "Directe" },
            ]}
          />
        </Field>
      </Section>
      <Section title="Targetes de persona">
        {(Object.keys(CARD_FIELD_LABELS) as (keyof CardFields)[]).map((k) => (
          <Toggle
            key={k}
            label={CARD_FIELD_LABELS[k]}
            checked={config.cardFields[k]}
            onChange={(v) => actions.setConfig({ cardFields: { ...config.cardFields, [k]: v } })}
          />
        ))}
      </Section>
      <Section title="Llenç">
        <Toggle label="Mostrar fons" checked={config.grid.show} onChange={(show) => actions.setConfig({ grid: { ...config.grid, show } })} />
        {config.grid.show && (
          <Field label="Tipus de fons">
            <Segmented
              value={config.background}
              onChange={(background) => actions.setConfig({ background })}
              size="sm"
              options={[
                { value: "dots", label: "Punts" },
                { value: "lines", label: "Línies" },
                { value: "cross", label: "Creus" },
                { value: "none", label: "Llis" },
              ]}
            />
          </Field>
        )}
        <Toggle label="Guies d'alineació" checked={config.smartGuides} onChange={(smartGuides) => actions.setConfig({ smartGuides })} />
        <Toggle label="Ajustar a la graella" checked={config.grid.snap} onChange={(snap) => actions.setConfig({ grid: { ...config.grid, snap } })} />
        <Field label="Mida de la graella">
          <Segmented
            value={String(config.grid.size)}
            onChange={(v) => actions.setConfig({ grid: { ...config.grid, size: Number(v) } })}
            size="sm"
            options={["8", "16", "24", "32"].map((v) => ({ value: v, label: `${v}px` }))}
          />
        </Field>
        <Toggle label="Minimapa" checked={config.showMinimap} onChange={(showMinimap) => actions.setConfig({ showMinimap })} />
        <Toggle label="Llegenda de connexions" checked={config.showLegend} onChange={(showLegend) => actions.setConfig({ showLegend })} />
      </Section>
      <LayersSection config={config} actions={actions} />
      <CustomFieldsSection config={config} actions={actions} />
      {meta.isAdmin && (
        <Section title="Territori">
          <Toggle
            label="Només el pot editar el territori"
            checked={!!meta.restringitTerritori}
            onChange={(restringitTerritori) => onMetaChange({ restringitTerritori })}
          />
          <p className="text-[11px] text-text-tertiary leading-relaxed">
            Si s&apos;activa, només un ADMIN o un responsable de Jovent el territori del qual coincideixi amb el d&apos;aquest organigrama el podran editar.
          </p>
        </Section>
      )}
    </>
  );
}

// ─── Capes ───────────────────────────────────────────────────────────────────

function LayersSection({ config, actions }: { config: OrgConfig; actions: EditorActions }) {
  return (
    <Section title="Capes" defaultOpen={false}>
      {config.layers.map((l, i) => (
        <div key={l.id} className="flex items-center gap-6">
          <input
            className="flex-1 h-[28px] px-8 text-[12px] rounded-small border border-border outline-none focus:border-brand"
            value={l.nom}
            onChange={(e) => {
              const layers = [...config.layers];
              layers[i] = { ...l, nom: e.target.value };
              actions.setConfig({ layers });
            }}
          />
          <button
            type="button"
            title={l.visible ? "Amaga la capa" : "Mostra la capa"}
            onClick={() => {
              const layers = [...config.layers];
              layers[i] = { ...l, visible: !l.visible };
              actions.setConfig({ layers });
            }}
            className="w-[26px] h-[26px] rounded-small flex items-center justify-center text-text-secondary hover:bg-background"
          >
            {l.visible ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          {config.layers.length > 1 && (
            <button
              type="button"
              title="Elimina la capa"
              onClick={() => actions.setConfig({ layers: config.layers.filter((x) => x.id !== l.id) })}
              className="w-[26px] h-[26px] rounded-small flex items-center justify-center text-text-secondary hover:text-red-600 hover:bg-background"
            >
              <X size={13} />
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => actions.setConfig({ layers: [...config.layers, { id: newId("l"), nom: `Capa ${config.layers.length + 1}`, visible: true }] })}
        className="w-full inline-flex items-center justify-center gap-4 h-[28px] rounded-small border border-dashed border-border text-[12px] text-text-secondary hover:border-brand/40 hover:text-brand"
      >
        <Plus size={12} /> Nova capa
      </button>
      <p className="text-[11px] text-text-tertiary leading-relaxed">Assigna nodes a una capa des de la pestanya Disposició del node.</p>
    </Section>
  );
}

// ─── Camps personalitzats ─────────────────────────────────────────────────────

const FIELD_TYPES: { value: CustomFieldType; label: string }[] = [
  { value: "text", label: "Text" },
  { value: "number", label: "Número" },
  { value: "date", label: "Data" },
  { value: "bool", label: "Sí/No" },
  { value: "select", label: "Llista" },
];

function CustomFieldsSection({ config, actions }: { config: OrgConfig; actions: EditorActions }) {
  return (
    <Section title="Camps personalitzats" defaultOpen={false}>
      {config.customFieldDefs.map((f, i) => (
        <div key={f.key} className="rounded-small border border-border p-6 space-y-4">
          <div className="flex items-center gap-6">
            <input
              className="flex-1 h-[26px] px-6 text-[12px] rounded-[6px] border border-transparent hover:border-border focus:border-brand outline-none"
              value={f.label}
              placeholder="Nom del camp"
              onChange={(e) => {
                const defs = [...config.customFieldDefs];
                defs[i] = { ...f, label: e.target.value };
                actions.setConfig({ customFieldDefs: defs });
              }}
            />
            <button
              type="button"
              onClick={() => actions.setConfig({ customFieldDefs: config.customFieldDefs.filter((x) => x.key !== f.key) })}
              className="w-[22px] h-[22px] flex items-center justify-center text-text-tertiary hover:text-red-600"
            >
              <X size={12} />
            </button>
          </div>
          <select
            className="w-full h-[24px] px-6 text-[11px] rounded-[6px] border border-border"
            value={f.type}
            onChange={(e) => {
              const defs = [...config.customFieldDefs];
              defs[i] = { ...f, type: e.target.value as CustomFieldType };
              actions.setConfig({ customFieldDefs: defs });
            }}
          >
            {FIELD_TYPES.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          {f.type === "select" && (
            <input
              className="w-full h-[24px] px-6 text-[11px] rounded-[6px] border border-border"
              value={(f.options ?? []).join(", ")}
              placeholder="Opcions separades per comes"
              onChange={(e) => {
                const defs = [...config.customFieldDefs];
                defs[i] = { ...f, options: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) };
                actions.setConfig({ customFieldDefs: defs });
              }}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          actions.setConfig({
            customFieldDefs: [...config.customFieldDefs, { key: newId("f"), label: "Camp nou", type: "text", appliesTo: ["persona"] }],
          })
        }
        className="w-full inline-flex items-center justify-center gap-4 h-[28px] rounded-small border border-dashed border-border text-[12px] text-text-secondary hover:border-brand/40 hover:text-brand"
      >
        <Plus size={12} /> Nou camp
      </button>
      <p className="text-[11px] text-text-tertiary leading-relaxed">Apareixen a les persones, dins la pestanya Contingut del node.</p>
    </Section>
  );
}

function CustomFieldInput({
  def,
  value,
  onChange,
}: {
  def: CustomFieldDef;
  value: string | number | boolean | null | undefined;
  onChange: (v: string | number | boolean | null) => void;
}) {
  if (def.type === "bool") {
    return <Toggle label="" checked={!!value} onChange={onChange} />;
  }
  if (def.type === "select") {
    return (
      <select className={INPUT} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">—</option>
        {(def.options ?? []).map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
      </select>
    );
  }
  if (def.type === "number") {
    return <input type="number" className={INPUT} value={(value as number) ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />;
  }
  if (def.type === "date") {
    return <input type="date" className={INPUT} value={(value as string) ?? ""} onChange={(e) => onChange(e.target.value || null)} />;
  }
  return <TextInput value={(value as string) ?? ""} onChange={(v) => onChange(v || null)} />;
}

// ─── Vincle amb usuari de Clio ─────────────────────────────────────────────────

interface ClioUser {
  id: string;
  name: string;
  email: string;
  active: boolean;
}

function UserLinkField({ userId, onChange }: { userId: string | undefined; onChange: (userId: string | undefined, user?: ClioUser) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ClioUser[] | null>(null);
  const [current, setCurrent] = useState<ClioUser | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!userId) {
      setCurrent(null);
      return;
    }
    fetch(`/api/organigrama/usuaris?q=${encodeURIComponent(userId)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list: ClioUser[]) => setCurrent(list.find((u) => u.id === userId) ?? null))
      .catch(() => setCurrent(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      fetch(`/api/organigrama/usuaris?q=${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : []))
        .then(setResults)
        .catch(() => setResults([]));
    }, 200);
    return () => clearTimeout(t);
  }, [q, open]);

  return (
    <Field label="Vincle amb usuari de Clio">
      {current ? (
        <div className="flex items-center gap-6 h-[32px] px-8 rounded-small bg-background text-[12px]">
          <span className={`flex-1 truncate ${!current.active ? "text-red-600" : "text-text-primary"}`}>
            {current.name} {!current.active && "(compte donat de baixa)"}
          </span>
          <button type="button" onClick={() => onChange(undefined)} className="text-text-tertiary hover:text-red-600">
            <X size={12} />
          </button>
        </div>
      ) : (
        <div className="relative">
          <input
            className={INPUT}
            placeholder="Cerca per nom o email…"
            value={q}
            onFocus={() => setOpen(true)}
            onChange={(e) => setQ(e.target.value)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
          />
          {open && results && results.length > 0 && (
            <div className="absolute z-10 mt-2 w-full max-h-[160px] overflow-y-auto rounded-small border border-border bg-surface shadow-card-hover">
              {results.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onMouseDown={() => {
                    onChange(u.id, u);
                    setOpen(false);
                    setQ("");
                  }}
                  className="w-full text-left px-8 py-6 text-[12px] hover:bg-background"
                >
                  <p className="text-text-primary truncate">{u.name}</p>
                  <p className="text-text-tertiary truncate text-[11px]">{u.email}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}

// ─── Comentaris ────────────────────────────────────────────────────────────────

interface NodeComment {
  id: string;
  text: string;
  createdAt: string;
  autor: { id: string; name: string } | null;
}

function CommentsSection({ organigramaId, nodeId }: { organigramaId: string; nodeId: string }) {
  const [comments, setComments] = useState<NodeComment[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = () =>
    fetch(`/api/organigrama/${organigramaId}/comments?nodeId=${encodeURIComponent(nodeId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setComments)
      .catch(() => setComments([]));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organigramaId, nodeId]);

  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      await fetch(`/api/organigrama/${organigramaId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nodeId, text: text.trim() }),
      });
      setText("");
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={`Comentaris${comments?.length ? ` (${comments.length})` : ""}`} defaultOpen={false}>
      {comments?.map((c) => (
        <div key={c.id} className="rounded-small bg-background p-8">
          <p className="text-[12px] text-text-primary whitespace-pre-wrap">{c.text}</p>
          <p className="text-[10px] text-text-tertiary mt-4">
            {c.autor?.name ?? "—"} · {new Date(c.createdAt).toLocaleString("ca-ES", { dateStyle: "short", timeStyle: "short" })}
          </p>
        </div>
      ))}
      {comments?.length === 0 && <p className="text-[11px] text-text-tertiary">Encara no hi ha cap comentari.</p>}
      <div className="flex gap-6">
        <textarea
          className={`${TEXTAREA} min-h-[56px]`}
          value={text}
          placeholder="Escriu un comentari…"
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <button type="button" disabled={!text.trim() || busy} className="w-full h-[28px] rounded-small bg-brand text-white text-[12px] font-medium disabled:opacity-50" onClick={send}>
        Comenta
      </button>
    </Section>
  );
}

// ─── Organigrama enllaçat ────────────────────────────────────────────────────

function LinkedDiagramField({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const [items, setItems] = useState<{ id: string; nom: string; ambit: Ambit }[] | null>(null);
  const currentId = typeof window !== "undefined" ? window.location.pathname.split("/").pop() : undefined;
  useEffect(() => {
    fetch("/api/organigrama", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then(setItems)
      .catch(() => setItems([]));
  }, []);
  return (
    <div className="space-y-6">
      <select className={INPUT} value={value ?? ""} onChange={(e) => onChange(e.target.value || undefined)} disabled={!items}>
        <option value="">— Cap —</option>
        {items
          ?.filter((i) => i.id !== currentId)
          .map((i) => (
            <option key={i.id} value={i.id}>
              {i.nom} ({AMBIT_LABELS[i.ambit]})
            </option>
          ))}
      </select>
      <p className="text-[11px] text-text-tertiary leading-relaxed">
        Enllaça aquest node amb un altre organigrama (p. ex. el comitè comarcal amb el seu organigrama). Apareix una icona al node per obrir-lo.
      </p>
    </div>
  );
}
