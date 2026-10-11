/**
 * Compositor WebGL2 de la previsualització (docs/altaveu/v2-pla.md §10.1).
 *
 * Rep l'escena de `avaluaEscena` (lib/altaveu/escena.ts, la mateixa que fa
 * servir el render) i pinta:
 *   - la pista principal (o la transició en curs, amb els shaders d'xfade),
 *   - les superposicions i el logo, cadascun amb el seu quad transformat
 *     (destí, rotació, mirall, retall com a UV, opacitat),
 *   - la cadena d'efectes de cada capa amb ping-pong en framebuffers,
 *   - les màscares de censura (difuminat, pixelat, negre, color),
 *   - els fons d'encaix («encaixat» amb color, «difuminat» amb gaussià ×¼).
 * Resolució del llenç = mida a pantalla × min(devicePixelRatio, 1,5) (la
 * fixa el Visor). Tot amb alfa premultiplicat.
 */

import { LUTS, defEfecte, type LutId } from "@/lib/altaveu/cataleg";
import type { ValorParam } from "@/lib/altaveu/edicio";
import type { CapaVisual, Escena } from "@/lib/altaveu/escena";
import { FS_COLOR, FS_GAUSS, FS_MASCARA, FS_TEXTURA, VS_CAPA, VS_PLE, fsEfecte } from "./shaders/comuns";
import type { ValorUniform } from "./shaders/efectes";
import { fsTransicioAltaveu, fsTransicioGlTransitions } from "./shaders/transicions";
import { capaPreview, efecteGlsl, transicioGlsl } from "./registre";

/** Font pintable d'una capa amb la mida lògica (la de RecursMeta, en què s'expressa `origen`) */
export interface FontCapa {
  font: TexImageSource;
  /** canvia quan cal tornar a pujar la textura */
  versio: number;
  /** vídeo: es puja a cada fotograma */
  dinamica: boolean;
  w: number;
  h: number;
}

export type ResolFontCapa = (capa: CapaVisual) => FontCapa | null;

export interface OpcionsPinta {
  fotograma: number;
  /** efecte que es prova temporalment (galeria: hover) sobre una capa */
  prova?: { clipId: string; efecte: string; params: Record<string, ValorParam> } | null;
}

interface Fbo {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

interface Programa {
  p: WebGLProgram;
  u: Map<string, WebGLUniformLocation | null>;
}

function parseColor(hex: string | null | undefined, alfa = 1): [number, number, number, number] {
  const h = (hex ?? "#000000").replace("#", "");
  const v = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6).padEnd(6, "0"), 16) || 0;
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, alfa];
}

/** Parser mínim de .cube (LUT_3D_SIZE + files r g b amb r com a índex més ràpid) */
export function parseCube(text: string): { mida: number; dades: Uint8Array } | null {
  let mida = 0;
  const vals: number[] = [];
  let dmin = [0, 0, 0];
  let dmax = [1, 1, 1];
  for (const linia of text.split(/\r?\n/)) {
    const l = linia.trim();
    if (!l || l.startsWith("#")) continue;
    if (l.startsWith("LUT_3D_SIZE")) mida = parseInt(l.split(/\s+/)[1], 10);
    else if (l.startsWith("DOMAIN_MIN")) dmin = l.split(/\s+/).slice(1).map(Number);
    else if (l.startsWith("DOMAIN_MAX")) dmax = l.split(/\s+/).slice(1).map(Number);
    else if (/^[-\d.]/.test(l)) {
      const p = l.split(/\s+/).map(Number);
      if (p.length >= 3) vals.push(p[0], p[1], p[2]);
    }
  }
  if (!mida || vals.length < mida * mida * mida * 3) return null;
  const n = mida * mida * mida;
  const dades = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const v = (vals[i * 3 + k] - dmin[k]) / Math.max(1e-6, dmax[k] - dmin[k]);
      dades[i * 4 + k] = Math.round(Math.min(1, Math.max(0, v)) * 255);
    }
    dades[i * 4 + 3] = 255;
  }
  return { mida, dades };
}

export class Compositor {
  readonly gl: WebGL2RenderingContext;
  private vao: WebGLVertexArrayObject;
  private programes = new Map<string, Programa>();
  private textures = new WeakMap<object, { tex: WebGLTexture; versio: number }>();
  private lliures: Fbo[] = [];
  private usats: Fbo[] = [];
  private luts = new Map<LutId, { tex: WebGLTexture; mida: number } | "carregant" | "error">();
  private ultima: Fbo | null = null;
  perdut = false;
  /** cridat quan acaba de carregar una LUT (per repintar) */
  onCanvi: (() => void) | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
    if (!gl) throw new Error("WebGL2 no disponible");
    this.gl = gl;
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error("WebGL2 no disponible");
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.vao = vao;
    canvas.addEventListener("webglcontextlost", (ev) => {
      ev.preventDefault();
      this.perdut = true;
    });
  }

  // ─── Recursos GL ────────────────────────────────────────────────────────────

  private programa(clau: string, vs: string, fs: string): Programa {
    const ja = this.programes.get(clau);
    if (ja) return ja;
    const gl = this.gl;
    const compila = (tipus: number, src: string) => {
      const s = gl.createShader(tipus)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Shader ${clau}: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, compila(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compila(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, "a_pos");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Programa ${clau}: ${gl.getProgramInfoLog(p)}`);
    const prog = { p, u: new Map<string, WebGLUniformLocation | null>() };
    this.programes.set(clau, prog);
    return prog;
  }

  private usa(prog: Programa, uniforms: Record<string, ValorUniform>, textures: Record<string, WebGLTexture | null> = {}, tex3d: Record<string, WebGLTexture | null> = {}): void {
    const gl = this.gl;
    gl.useProgram(prog.p);
    const loc = (n: string) => {
      if (!prog.u.has(n)) prog.u.set(n, gl.getUniformLocation(prog.p, n));
      return prog.u.get(n)!;
    };
    for (const [n, v] of Object.entries(uniforms)) {
      const l = loc(n);
      if (!l) continue;
      if (typeof v === "number") gl.uniform1f(l, v);
      else if (v.length === 2) gl.uniform2fv(l, v);
      else if (v.length === 3) gl.uniform3fv(l, v);
      else if (v.length === 4) gl.uniform4fv(l, v);
    }
    let unitat = 0;
    for (const [n, t] of Object.entries(textures)) {
      gl.activeTexture(gl.TEXTURE0 + unitat);
      gl.bindTexture(gl.TEXTURE_2D, t);
      const l = loc(n);
      if (l) gl.uniform1i(l, unitat);
      unitat++;
    }
    for (const [n, t] of Object.entries(tex3d)) {
      gl.activeTexture(gl.TEXTURE0 + unitat);
      gl.bindTexture(gl.TEXTURE_3D, t);
      const l = loc(n);
      if (l) gl.uniform1i(l, unitat);
      unitat++;
    }
  }

  private nouTex(): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private texturaDe(f: FontCapa): WebGLTexture | null {
    const gl = this.gl;
    const clau = f.font as unknown as object;
    let e = this.textures.get(clau);
    if (!e) {
      e = { tex: this.nouTex(), versio: -1 };
      this.textures.set(clau, e);
    }
    if (f.dinamica || e.versio !== f.versio) {
      gl.bindTexture(gl.TEXTURE_2D, e.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f.font);
        e.versio = f.versio;
      } catch {
        return null;
      }
    }
    return e.tex;
  }

  private fbo(w: number, h: number): Fbo {
    const gl = this.gl;
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    const i = this.lliures.findIndex((f) => f.w === w && f.h === h);
    let f: Fbo;
    if (i >= 0) f = this.lliures.splice(i, 1)[0];
    else {
      const tex = this.nouTex();
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      const fb = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      f = { fb, tex, w, h };
    }
    this.usats.push(f);
    return f;
  }

  private allibera(f: Fbo): void {
    const i = this.usats.indexOf(f);
    if (i >= 0) this.usats.splice(i, 1);
    this.lliures.push(f);
  }

  private objectiu(f: Fbo | null, neteja?: [number, number, number, number]): void {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, f ? f.fb : null);
    gl.viewport(0, 0, f ? f.w : this.canvas.width, f ? f.h : this.canvas.height);
    if (neteja) {
      gl.clearColor(neteja[0] * neteja[3], neteja[1] * neteja[3], neteja[2] * neteja[3], neteja[3]);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  private dibuixa(): void {
    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4);
  }

  private barreja(si: boolean): void {
    const gl = this.gl;
    if (si) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } else gl.disable(gl.BLEND);
  }

  private lut(id: LutId): { tex: WebGLTexture; mida: number } | null {
    const ja = this.luts.get(id);
    if (ja && ja !== "carregant" && ja !== "error") return ja;
    if (ja) return null;
    this.luts.set(id, "carregant");
    const def = LUTS[id];
    fetch(def.fitxer)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((txt) => {
        const cub = parseCube(txt);
        if (!cub) throw new Error("LUT invàlida");
        const gl = this.gl;
        const tex = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_3D, tex);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, cub.mida, cub.mida, cub.mida, 0, gl.RGBA, gl.UNSIGNED_BYTE, cub.dades);
        this.luts.set(id, { tex, mida: cub.mida });
        this.onCanvi?.();
      })
      .catch(() => this.luts.set(id, "error"));
    return null;
  }

  // ─── Passades ───────────────────────────────────────────────────────────────

  /** Pinta una textura/font amb un quad transformat a l'objectiu actual */
  private quad(
    tex: WebGLTexture,
    res: [number, number],
    desti: { cx: number; cy: number; w: number; h: number; rotacio: number },
    origen: [number, number, number, number],
    mirall: [number, number],
    opacitat: number,
  ): void {
    const prog = this.programa("textura", VS_CAPA, FS_TEXTURA);
    this.usa(
      prog,
      { u_res: res, u_desti: [desti.cx, desti.cy, desti.w, desti.h], u_rot: (desti.rotacio * Math.PI) / 180, u_origen: origen, u_mirall: mirall, u_opacitat: opacitat },
      { u_tex: tex },
    );
    this.dibuixa();
  }

  private quadColor(res: [number, number], desti: { cx: number; cy: number; w: number; h: number; rotacio: number }, color: string, color2: string | null | undefined, opacitat: number): void {
    const prog = this.programa("color", VS_CAPA, FS_COLOR);
    this.usa(prog, {
      u_res: res,
      u_desti: [desti.cx, desti.cy, desti.w, desti.h],
      u_rot: (desti.rotacio * Math.PI) / 180,
      u_origen: [0, 0, 1, 1],
      u_mirall: [0, 0],
      u_color: parseColor(color),
      u_color2: parseColor(color2 ?? color),
      u_degradat: color2 ? 1 : 0,
      u_opacitat: opacitat,
    });
    this.dibuixa();
  }

  /** Còpia de pantalla completa d'una textura a l'objectiu actual */
  private copia(tex: WebGLTexture, opacitat = 1): void {
    const prog = this.programa("copia", VS_PLE, FS_TEXTURA);
    this.usa(prog, { u_opacitat: opacitat }, { u_tex: tex });
    this.dibuixa();
  }

  private gauss(src: Fbo, sigma: number): Fbo {
    const prog = this.programa("gauss", VS_PLE, FS_GAUSS);
    this.barreja(false);
    const a = this.fbo(src.w, src.h);
    this.objectiu(a);
    this.usa(prog, { u_dir: [1, 0], u_sigma: sigma, u_texel: [1 / src.w, 1 / src.h] }, { u_tex: src.tex });
    this.dibuixa();
    const b = this.fbo(src.w, src.h);
    this.objectiu(b);
    this.usa(prog, { u_dir: [0, 1], u_sigma: sigma, u_texel: [1 / src.w, 1 / src.h] }, { u_tex: a.tex });
    this.dibuixa();
    this.allibera(a);
    return b;
  }

  /** Aplica la cadena d'efectes (ping-pong). Retorna el buffer resultant (pot ser el mateix). */
  aplicaEfectes(src: Fbo, efectes: Array<{ efecte: string; params: Record<string, ValorParam> }>, escala: number, fotograma: number): Fbo {
    let cur = src;
    this.barreja(false);
    for (const ef of efectes) {
      const impl = efecteGlsl(ef.efecte);
      const def = defEfecte(ef.efecte);
      if (!impl || !def || def.categoria === "audio" || impl.neutre?.(ef.params)) continue;
      let tex3d: Record<string, WebGLTexture | null> = {};
      const extra: Record<string, ValorUniform> = {};
      if (impl.lut) {
        const l = this.lut(String(ef.params.lut ?? "calid") as LutId);
        if (!l) continue;
        tex3d = { u_lut: l.tex };
        extra.u_midaLut = l.mida;
      }
      const prog = this.programa(`fx:${ef.efecte}`, VS_PLE, fsEfecte(impl.glsl));
      const base = impl.uniforms(ef.params, { escala, w: cur.w, h: cur.h, fotograma });
      for (const passada of impl.passades ?? [{}]) {
        const out = this.fbo(cur.w, cur.h);
        this.objectiu(out);
        this.usa(prog, { ...base, ...extra, ...passada, u_texel: [1 / cur.w, 1 / cur.h], u_escala: escala, u_fotograma: fotograma % 1000 }, { u_tex: cur.tex }, tex3d);
        this.dibuixa();
        if (cur !== src) this.allibera(cur);
        cur = out;
      }
    }
    return cur;
  }

  /** Pinta una capa visual a l'objectiu `desti` (buffer de mida del llenç) */
  private capa(capa: CapaVisual, desti: Fbo, res: [number, number], resol: ResolFontCapa, op: OpcionsPinta): void {
    const s = desti.w / res[0];
    const ple = { cx: res[0] / 2, cy: res[1] / 2, w: res[0], h: res[1], rotacio: 0 };
    let efectes: Array<{ efecte: string; params: Record<string, ValorParam> }> = capa.efectes;
    if (op.prova && op.prova.clipId === capa.clipId) efectes = [...efectes, { efecte: op.prova.efecte, params: op.prova.params }];

    if (capa.font.tipus === "color") {
      this.objectiu(desti);
      this.barreja(true);
      this.quadColor(res, capa.desti, capa.font.color, capa.font.color2, capa.opacitat);
      return;
    }
    if (capa.font.tipus === "ajust") {
      // v3 (B7): capa d'ajust: efectes sobre tot el que hi ha a sota, barrejats amb l'opacitat
      if (!efectes.length || capa.opacitat <= 0.001) return;
      const copia = this.fbo(desti.w, desti.h);
      this.objectiu(copia, [0, 0, 0, 1]);
      this.barreja(false);
      this.copia(desti.tex, 1);
      const fx = this.aplicaEfectes(copia, efectes, s, op.fotograma);
      this.objectiu(desti);
      this.barreja(true);
      this.copia(fx.tex, capa.opacitat);
      if (fx !== copia) this.allibera(fx);
      this.allibera(copia);
      return;
    }
    // v3: capes del registre (Canvas 2D → textura); seqüència niada: pendent (P3)
    const f = capa.font.tipus === "capa" ? this.fontCapaRegistre(capa, s) : capa.font.tipus === "sequencia" ? null : resol(capa);
    const tex = f ? this.texturaDe(f) : null;
    if (capa.fonsColor) {
      this.objectiu(desti);
      this.barreja(true);
      // El fons de l'encaix no es mou ni s'esvaeix amb la capa (paritat amb el render)
      this.quadColor(res, ple, capa.fonsColor, null, 1);
    }
    if (!f || !tex) {
      // Encara sense fotograma: silueta neutra de la capa
      this.objectiu(desti);
      this.barreja(true);
      this.quadColor(res, capa.desti, "#1E1E1E", null, capa.opacitat);
      return;
    }
    const origen: [number, number, number, number] = [capa.origen.x / f.w, capa.origen.y / f.h, capa.origen.w / f.w, capa.origen.h / f.h];
    const mirall: [number, number] = [capa.mirallH ? 1 : 0, capa.mirallV ? 1 : 0];

    if (capa.fonsDifuminat) {
      const r = capa.fonsDifuminat.rect;
      const petit = this.fbo(desti.w / 4, desti.h / 4);
      this.objectiu(petit, [0, 0, 0, 1]);
      this.barreja(false);
      this.quad(tex, res, ple, [r.x / f.w, r.y / f.h, r.w / f.w, r.h / f.h], [0, 0], 1);
      // FONS_DIFUMINAT (render/filtres.ts): reducció ×4, gblur sigma 8 a la mida reduïda, brillantor −0,08
      const dif = this.gauss(petit, Math.max(0.5, (8 * petit.w) / (res[0] / 4)));
      this.allibera(petit);
      const fosc = this.aplicaEfectes(dif, [{ efecte: "ajustos", params: { brillantor: -0.08, contrast: 1, saturacio: 1, gamma: 1 } }], 1, 0);
      if (fosc !== dif) this.allibera(dif);
      this.objectiu(desti);
      this.barreja(true);
      this.copia(fosc.tex, 1);
      this.allibera(fosc);
    }

    const ambEfectes = efectes.some((x) => !!efecteGlsl(x.efecte) && !efecteGlsl(x.efecte)?.neutre?.(x.params) && defEfecte(x.efecte)?.categoria !== "audio");
    if (!ambEfectes && !capa.mascares.length) {
      this.objectiu(desti);
      this.barreja(true);
      this.quad(tex, res, capa.desti, origen, mirall, capa.opacitat);
      return;
    }

    // Capa en un buffer propi a la seva mida de destí (px del llenç)
    const lw = Math.min(4096, Math.max(2, capa.desti.w * s));
    const lh = Math.min(4096, Math.max(2, capa.desti.h * s));
    const local = this.fbo(lw, lh);
    this.objectiu(local, [0, 0, 0, 0]);
    this.barreja(false);
    this.quad(tex, [local.w, local.h], { cx: local.w / 2, cy: local.h / 2, w: local.w, h: local.h, rotacio: 0 }, origen, mirall, 1);
    const fx = this.aplicaEfectes(local, efectes, s * (capa.desti.w > 0 ? lw / (capa.desti.w * s) : 1), op.fotograma);
    if (fx !== local) this.allibera(local);

    if (!capa.mascares.length) {
      this.objectiu(desti);
      this.barreja(true);
      this.quad(fx.tex, res, capa.desti, [0, 0, 1, 1], [0, 0], capa.opacitat);
      this.allibera(fx);
      return;
    }

    // Màscares (coordenades de sortida): capa a pantalla completa i passades de màscara
    let full = this.fbo(desti.w, desti.h);
    this.objectiu(full, [0, 0, 0, 0]);
    this.barreja(false);
    this.quad(fx.tex, res, capa.desti, [0, 0, 1, 1], [0, 0], 1);
    this.allibera(fx);
    const progM = this.programa("mascara", VS_PLE, FS_MASCARA);
    for (const m of capa.mascares) {
      const mode = m.efecte === "difuminat" ? 0 : m.efecte === "pixelat" ? 1 : m.efecte === "negre" ? 2 : 3;
      const dif = mode === 0 ? this.gauss(full, Math.max(0.5, m.intensitat * s)) : null;
      const out = this.fbo(desti.w, desti.h);
      this.objectiu(out);
      this.barreja(false);
      const c = parseColor(m.color ?? "#000000");
      this.usa(
        progM,
        {
          u_res: res,
          u_caixa: [m.cx, m.cy, m.w, m.h],
          u_rot: (m.rotacio * Math.PI) / 180,
          u_ploma: m.ploma,
          u_elipse: m.forma === "rectangle" ? 0 : 1,
          u_mode: mode,
          u_intensitat: m.intensitat,
          u_colorM: [c[0], c[1], c[2]],
          u_invertida: m.invertida ? 1 : 0,
          u_texel: [1 / desti.w, 1 / desti.h],
          u_escala: s,
          u_fotograma: 0,
        },
        { u_tex: full.tex, u_difuminat: (dif ?? full).tex },
      );
      this.dibuixa();
      if (dif) this.allibera(dif);
      this.allibera(full);
      full = out;
    }
    this.objectiu(desti);
    this.barreja(true);
    this.copia(full.tex, capa.opacitat);
    this.allibera(full);
  }

  /** v3: programa d'una transició del registre (convenció d'Altaveu o de gl-transitions) */
  private programaTransicio(ref: string): Programa {
    const tg = transicioGlsl(ref);
    return this.programa(`tr:${tg.id}`, VS_PLE, tg.convencio === "gl-transitions" ? fsTransicioGlTransitions(tg.glsl) : fsTransicioAltaveu(tg.glsl));
  }

  private canvasCapes = new Map<string, { canvas: HTMLCanvasElement | OffscreenCanvas; clau: string; versio: number }>();

  /** v3: font d'una capa del registre de capes: es pinta en un Canvas 2D (mida natural × escala del llenç) */
  private fontCapaRegistre(capa: CapaVisual, s: number): FontCapa | null {
    if (capa.font.tipus !== "capa") return null;
    const reg = capaPreview(capa.font.capa);
    if (!reg) return null;
    const clip = capa.font.clip;
    const escala = Math.min(4, Math.max(0.1, s * (capa.origen.w > 0 ? capa.desti.w / capa.origen.w : 1)));
    const w = Math.min(4096, Math.max(2, Math.round(capa.origen.w * escala)));
    const h = Math.min(4096, Math.max(2, Math.round(capa.origen.h * escala)));
    const dinamica = !!reg.dinamica?.(clip);
    const clau = `${w}x${h}|${JSON.stringify(clip.props)}${dinamica ? `|${capa.font.tRel.toFixed(3)}` : ""}`;
    let e = this.canvasCapes.get(clip.id);
    if (!e) {
      const canvas = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
      e = { canvas, clau: "", versio: 0 };
      this.canvasCapes.set(clip.id, e);
    }
    if (e.clau !== clau) {
      if (e.canvas.width !== w) e.canvas.width = w;
      if (e.canvas.height !== h) e.canvas.height = h;
      const ctx = e.canvas.getContext("2d") as CanvasRenderingContext2D | null;
      if (!ctx) return null;
      ctx.clearRect(0, 0, w, h);
      reg.pinta(ctx, clip, { tRel: capa.font.tRel, w, h, escala: w / Math.max(1, capa.origen.w) });
      e.clau = clau;
      e.versio++;
    }
    return { font: e.canvas, versio: e.versio, dinamica: false, w: capa.origen.w, h: capa.origen.h };
  }

  // ─── API ────────────────────────────────────────────────────────────────────

  /** Pinta l'escena al llenç */
  pinta(escena: Escena, resol: ResolFontCapa, op: OpcionsPinta): void {
    if (this.perdut) return;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    const res: [number, number] = [escena.w, escena.h];
    const fons = parseColor(escena.fons);
    const esc = this.fbo(cw, ch);
    this.objectiu(esc, fons);

    const pr = escena.principal;
    if (pr.tipus === "simple") this.capa(pr.capa, esc, res, resol, op);
    else if (pr.tipus === "transicio") {
      const a = this.fbo(cw, ch);
      this.objectiu(a, fons);
      this.capa(pr.a, a, res, resol, op);
      const b = this.fbo(cw, ch);
      this.objectiu(b, fons);
      this.capa(pr.b, b, res, resol, op);
      this.objectiu(esc);
      this.barreja(false);
      const tg = transicioGlsl(pr.transicio);
      const prog = this.programaTransicio(pr.transicio);
      this.usa(prog, { ...(tg.uniforms?.(pr.params ?? {}) ?? {}), P: 1 - pr.progres, u_res: [cw, ch] }, { u_a: a.tex, u_b: b.tex });
      this.dibuixa();
      this.allibera(a);
      this.allibera(b);
    }
    for (const c of escena.superposicions) this.capa(c, esc, res, resol, op);
    if (escena.logo) this.capa(escena.logo, esc, res, resol, op);

    this.objectiu(null);
    this.barreja(false);
    this.copia(esc.tex);
    if (this.ultima && this.ultima !== esc) this.lliures.push(this.ultima);
    // Es conserva l'últim fotograma per a les miniatures de la galeria
    const i = this.usats.indexOf(esc);
    if (i >= 0) this.usats.splice(i, 1);
    this.ultima = esc;
    // Els buffers no alliberats explícitament tornen al grup
    this.lliures.push(...this.usats);
    this.usats = [];
    // Evita que el grup creixi sense límit (canvis de mida)
    if (this.lliures.length > 24) for (const f of this.lliures.splice(0, this.lliures.length - 24)) {
      gl.deleteFramebuffer(f.fb);
      gl.deleteTexture(f.tex);
    }
  }

  /**
   * Miniatura d'un efecte o d'una transició sobre l'últim fotograma (galeria).
   * Escriu els píxels en un canvas 2D de destí.
   */
  miniatura(desti: HTMLCanvasElement, quin: { efecte: string; params: Record<string, ValorParam> } | { transicio: string; p: number }, escalaSortida: number): boolean {
    if (this.perdut || !this.ultima) return false;
    const gl = this.gl;
    gl.bindVertexArray(this.vao);
    const w = desti.width;
    const h = desti.height;
    const base = this.fbo(w, h);
    this.objectiu(base);
    this.barreja(false);
    this.copia(this.ultima.tex);
    let res: Fbo = base;
    if ("efecte" in quin) res = this.aplicaEfectes(base, [quin], escalaSortida, 0);
    else {
      const neg = this.fbo(w, h);
      this.objectiu(neg, [0.17, 0.17, 0.17, 1]);
      const out = this.fbo(w, h);
      this.objectiu(out);
      const tg = transicioGlsl(quin.transicio);
      const prog = this.programaTransicio(quin.transicio);
      this.usa(prog, { ...(tg.uniforms?.({}) ?? {}), P: 1 - quin.p, u_res: [w, h] }, { u_a: base.tex, u_b: neg.tex });
      this.dibuixa();
      this.allibera(neg);
      res = out;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.fb);
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    this.lliures.push(...this.usats);
    this.usats = [];
    const ctx = desti.getContext("2d");
    if (!ctx) return false;
    const img = ctx.createImageData(w, h);
    // readPixels comença per baix: es gira verticalment
    for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(img, 0, 0);
    return true;
  }

  destrueix(): void {
    const gl = this.gl;
    for (const f of [...this.lliures, ...this.usats, ...(this.ultima ? [this.ultima] : [])]) {
      gl.deleteFramebuffer(f.fb);
      gl.deleteTexture(f.tex);
    }
    for (const p of Array.from(this.programes.values())) gl.deleteProgram(p.p);
    this.lliures = [];
    this.usats = [];
    this.ultima = null;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
