"use client";

/**
 * Extensió TipTap del detector de faltes: subratlla en temps real (ondulat) les
 * faltes d'ortografia, gramàtica, estil i tipografia de cada paràgraf.
 *
 * - Revisa només els paràgrafs nous o modificats (memòria cau per text), amb
 *   retard (debounce) mentre s'escriu.
 * - Les decoracions es reconstrueixen a partir del document actual, de manera
 *   que mai apunten a posicions velles.
 * - El ControladorOrtografia és l'estat compartit amb la UI de React
 *   (idioma, activa, llista de faltes, falta clicada).
 */

import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { FaltaOrtografia, IdiomaOrtografia } from "@/lib/office/ortografia-core";
import { revisaBlocs, filtraFaltes, subscriuDiccionari, idiomaDesat, revisioActivaDesada, desaIdioma, desaRevisioActiva, motorActual } from "./client";

export interface FaltaDocument {
  from: number;
  to: number;
  falta: FaltaOrtografia;
}

export interface FaltaClicada extends FaltaDocument {
  /** Rectangle de la falta a la pantalla (per posicionar el menú de suggeriments) */
  rect: { left: number; top: number; bottom: number; right: number };
}

type Listener = () => void;

/** Estat compartit entre l'extensió (ProseMirror) i la UI (React). */
export class ControladorOrtografia {
  idioma: IdiomaOrtografia;
  actiu: boolean;
  revisant = false;
  faltes: FaltaDocument[] = [];
  clicada: FaltaClicada | null = null;
  motor: "languagetool" | "local" | null = null;
  editor: Editor | null = null;
  /** Força una nova revisió (canvi d'idioma, diccionari…) */
  refresca: () => void = () => {};
  private listeners = new Set<Listener>();
  private versio = 0;

  constructor(idioma?: IdiomaOrtografia) {
    this.idioma = idioma ?? (typeof window !== "undefined" ? idiomaDesat() : "ca");
    this.actiu = typeof window !== "undefined" ? revisioActivaDesada() : true;
  }

  subscribe = (l: Listener) => { this.listeners.add(l); return () => { this.listeners.delete(l); }; };
  getVersion = () => this.versio;
  emet() { this.versio++; this.listeners.forEach((l) => l()); }

  setIdioma(idioma: IdiomaOrtografia) {
    this.idioma = idioma;
    desaIdioma(idioma);
    this.emet();
    this.refresca();
  }

  setActiu(actiu: boolean) {
    this.actiu = actiu;
    desaRevisioActiva(actiu);
    if (!actiu) { this.faltes = []; this.clicada = null; }
    this.emet();
    this.refresca();
  }

  tancaClicada() { if (this.clicada) { this.clicada = null; this.emet(); } }

  /** Substitueix el fragment d'una falta pel suggeriment (conserva el format del text). */
  aplica(f: FaltaDocument, text: string) {
    const ed = this.editor;
    if (!ed || !ed.isEditable) return; // només lectura (un altre usuari edita el document)
    // Mateixa representació que blocsDelDocument: salt de línia → "\n", altres nodes en línia → "\uFFFC"
    const actual = ed.state.doc.textBetween(f.from, f.to, "\n", (n) => (n.type.name === "hardBreak" ? "\n" : "\uFFFC"));
    if (actual !== f.falta.text) { this.refresca(); return; } // el text ha canviat mentrestant
    ed.chain().focus().command(({ tr }) => {
      if (text) tr.insertText(text, f.from, f.to);
      else tr.delete(f.from, f.to);
      return true;
    }).run();
    this.clicada = null;
    this.emet();
  }

  /** Selecciona i fa visible una falta (panell de revisió). */
  ves(f: FaltaDocument) {
    const ed = this.editor;
    if (!ed) return;
    ed.chain().focus().setTextSelection({ from: f.from, to: f.to }).scrollIntoView().run();
  }
}

// ─── Text dels paràgrafs ↔ posicions del document ───────────────────────────

interface Bloc {
  pos: number;
  text: string;
  /** Segments de text: offset dins el text del bloc → posició al document */
  segs: { off: number; pos: number; len: number }[];
}

function blocsDelDocument(doc: PMNode): Bloc[] {
  const out: Bloc[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.name === "codeBlock") return false; // el codi no es revisa
    let text = "";
    const segs: Bloc["segs"] = [];
    node.forEach((child, offset) => {
      const p = pos + 1 + offset;
      if (child.isText) {
        // El codi inline tampoc es revisa: es substitueix per espais (mantenint offsets)
        const isCode = child.marks.some((m) => m.type.name === "code");
        const t = child.text ?? "";
        segs.push({ off: text.length, pos: p, len: t.length });
        // Es tapa amb un caràcter que no és espai (si no, «espais dobles» sobre el codi)
        text += isCode ? "\uFFFC".repeat(t.length) : t;
      } else {
        text += child.type.name === "hardBreak" ? "\n" : "￼";
      }
    });
    if (text.trim()) out.push({ pos, text, segs });
    return false;
  });
  return out;
}

function posDe(bloc: Bloc, off: number): number | null {
  for (const s of bloc.segs) {
    if (off >= s.off && off <= s.off + s.len) return s.pos + (off - s.off);
  }
  return null;
}

// ─── Extensió ────────────────────────────────────────────────────────────────

const clau = new PluginKey<DecorationSet>("ortografia");
const RETARD_MS = 650;
const LOCAL_TTL_MS = 120_000;

export interface OrtografiaOptions {
  controlador: ControladorOrtografia | null;
}

export const Ortografia = Extension.create<OrtografiaOptions>({
  name: "ortografia",

  addOptions() {
    return { controlador: null };
  },

  addProseMirrorPlugins() {
    const ctrl = this.options.controlador;
    const editor = this.editor;
    if (!ctrl) return [];
    ctrl.editor = editor;

    /** Resultats per text de paràgraf (independent de la posició) */
    const resultats = new Map<string, FaltaOrtografia[]>();
    /** Textos revisats només amb les regles de reserva (i quan) */
    const locals = new Map<string, number>();
    let idiomaResultats = ctrl.idioma;

    const construeix = (state: EditorState): { set: DecorationSet; llista: FaltaDocument[] } => {
      if (!ctrl.actiu) return { set: DecorationSet.empty, llista: [] };
      const decos: Decoration[] = [];
      const llista: FaltaDocument[] = [];
      for (const b of blocsDelDocument(state.doc)) {
        const faltes = resultats.get(b.text);
        if (!faltes) continue;
        for (const f of filtraFaltes(faltes)) {
          const from = posDe(b, f.offset);
          const to = posDe(b, f.offset + f.length);
          if (from === null || to === null || to <= from) continue;
          llista.push({ from, to, falta: f });
          decos.push(Decoration.inline(from, to, {
            class: `ort-err ort-${f.tipus}`,
            "data-ortografia": f.tipus,
          }, { falta: f }));
        }
      }
      return { set: DecorationSet.create(state.doc, decos), llista };
    };

    return [
      new Plugin<DecorationSet>({
        key: clau,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const meta = tr.getMeta(clau) as DecorationSet | undefined;
            if (meta) return meta;
            return tr.docChanged ? old.map(tr.mapping, tr.doc) : old;
          },
        },
        props: {
          decorations(state) { return clau.getState(state); },
          handleClick(view, pos, event) {
            const set = clau.getState(view.state);
            const found = set?.find(pos, pos).find((d) => (d.spec as { falta?: FaltaOrtografia }).falta);
            if (!found || !view.editable) { ctrl.tancaClicada(); return false; }
            const falta = (found.spec as { falta: FaltaOrtografia }).falta;
            const a = view.coordsAtPos(found.from);
            const b = view.coordsAtPos(found.to);
            ctrl.clicada = { from: found.from, to: found.to, falta, rect: { left: a.left, top: a.top, bottom: Math.max(a.bottom, b.bottom), right: b.right } };
            ctrl.emet();
            void event;
            return false;
          },
          handleDOMEvents: {
            contextmenu(view, event) {
              const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
              if (!coords) return false;
              const set = clau.getState(view.state);
              const found = set?.find(coords.pos, coords.pos).find((d) => (d.spec as { falta?: FaltaOrtografia }).falta);
              if (!found || !view.editable) return false;
              event.preventDefault();
              event.stopPropagation();
              const falta = (found.spec as { falta: FaltaOrtografia }).falta;
              ctrl.clicada = { from: found.from, to: found.to, falta, rect: { left: event.clientX, top: event.clientY - 18, bottom: event.clientY + 4, right: event.clientX } };
              ctrl.emet();
              return true;
            },
          },
        },
        view(view: EditorView) {
          let timer: ReturnType<typeof setTimeout> | null = null;
          let ctrlAbort: AbortController | null = null;
          let destruit = false;

          const pinta = () => {
            if (destruit) return;
            const { set, llista } = construeix(view.state);
            ctrl.faltes = llista;
            ctrl.motor = motorActual();
            view.dispatch(view.state.tr.setMeta(clau, set).setMeta("addToHistory", false));
            ctrl.emet();
          };

          const revisa = async () => {
            if (destruit) return;
            if (!ctrl.actiu) { pinta(); return; }
            if (idiomaResultats !== ctrl.idioma) { resultats.clear(); locals.clear(); idiomaResultats = ctrl.idioma; }
            const blocs = blocsDelDocument(view.state.doc);
            // Els resultats de les regles de reserva caduquen: quan LanguageTool torni es revisa de debò
            const ara = Date.now();
            const caducat = (t: string) => { const l = locals.get(t); return l !== undefined && ara - l > LOCAL_TTL_MS; };
            const pendents = Array.from(new Set(blocs.map((b) => b.text).filter((t) => !resultats.has(t) || caducat(t))));
            if (!pendents.length) { pinta(); return; }
            ctrlAbort?.abort();
            const ac = new AbortController();
            ctrlAbort = ac;
            ctrl.revisant = true;
            ctrl.emet();
            try {
              const idioma = ctrl.idioma;
              const r = await revisaBlocs(pendents.map((text, i) => ({ id: String(i), text })), idioma, ac.signal);
              if (ac.signal.aborted || idioma !== ctrl.idioma) return;
              const motor = motorActual();
              pendents.forEach((text, i) => {
                resultats.set(text, r.get(String(i)) ?? []);
                if (motor === "local") locals.set(text, Date.now()); else locals.delete(text);
              });
              // Evita que la memòria cau creixi sense límit en documents molt editats
              if (resultats.size > 4000) {
                const vius = new Set(blocsDelDocument(view.state.doc).map((b) => b.text));
                for (const k of Array.from(resultats.keys())) if (!vius.has(k)) { resultats.delete(k); locals.delete(k); }
              }
              pinta();
            } catch {
              /* avortat o error de xarxa: es tornarà a provar al proper canvi */
            } finally {
              if (ctrlAbort === ac) { ctrl.revisant = false; ctrl.emet(); }
            }
          };

          const programa = (ms = RETARD_MS) => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => { void revisa(); }, ms);
          };

          ctrl.refresca = () => programa(10);
          const unsub = subscriuDiccionari(() => pinta());
          programa(200);

          return {
            update(v, prev) {
              if (v.state.doc !== prev.doc) programa();
            },
            destroy() {
              destruit = true;
              if (timer) clearTimeout(timer);
              ctrlAbort?.abort();
              unsub();
              if (ctrl.editor === editor) ctrl.editor = null;
            },
          };
        },
      }),
    ];
  },
});

/** CSS dels subratllats (s'injecta una vegada a la UI). */
export const ORTOGRAFIA_CSS = `
.ort-err{text-decoration-line:underline;text-decoration-style:wavy;text-decoration-skip-ink:none;text-underline-offset:3px;text-decoration-thickness:1.5px;cursor:pointer}
.ort-ortografia{text-decoration-color:#e11d48}
.ort-gramatica{text-decoration-color:#2563eb}
.ort-estil{text-decoration-color:#9333ea;text-decoration-style:dotted;text-decoration-thickness:2px}
.ort-tipografia{text-decoration-color:#d97706;text-decoration-style:dotted;text-decoration-thickness:2px}
@media print{.ort-err{text-decoration:none!important}}
`;
