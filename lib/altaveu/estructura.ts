/**
 * Utilitats d'estructura de dades per al rendiment (docs/altaveu/rendiment.md):
 *
 *   - `clonaJson`: còpia profunda amb la MATEIXA semàntica que
 *     `JSON.parse(JSON.stringify(v))` (omet `undefined` i funcions, `NaN`/`±Infinity`
 *     → `null`, `toJSON`), 3-5× més ràpida.
 *   - `comparteix(abans, despres)`: compartició estructural. Retorna `despres`
 *     però reaprofitant tots els subarbres d'`abans` que hi són iguals en
 *     profunditat; si tot és igual, retorna `abans` (la mateixa referència). Així
 *     l'historial no duplica l'edició sencera a cada pas i els components amb
 *     `memo` (blocs de la línia de temps, escena) no es tornen a calcular per als
 *     clips que no han canviat.
 *   - `difEdicio` / `aplicaDif`: pedaç mínim (camins + valors) entre dues versions
 *     amb compartició estructural (només recorre els subarbres que han canviat).
 *   - `hashJson`: FNV-1a sobre el JSON canònic (claus ordenades), per comprovar
 *     que el servidor reconstrueix exactament el mateix document.
 *
 * Tot és pur i sense dependències (client i servidor).
 */

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

// ─── Còpia ────────────────────────────────────────────────────────────────────

function clonaValor(v: unknown, enArray: boolean): unknown {
  if (v === null) return null;
  const t = typeof v;
  if (t === "number") return Number.isFinite(v as number) ? (v === 0 ? 0 : v) : null; // -0 → 0, com JSON
  if (t === "string" || t === "boolean") return v;
  if (t === "undefined" || t === "function" || t === "symbol") return enArray ? null : undefined;
  if (t === "bigint") throw new TypeError("Do not know how to serialize a BigInt");
  const o = v as { toJSON?: () => unknown };
  if (typeof o.toJSON === "function") return clonaValor(o.toJSON(), enArray);
  if (Array.isArray(v)) {
    const n = v.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) out[i] = clonaValor(v[i], true);
    return out;
  }
  const out: Record<string, unknown> = {};
  for (const k in v as Record<string, unknown>) {
    if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
    const x = clonaValor((v as Record<string, unknown>)[k], false);
    if (x !== undefined) out[k] = x;
  }
  return out;
}

/** Còpia profunda amb semàntica JSON (equivalent a `JSON.parse(JSON.stringify(v))`) */
export function clonaJson<T>(v: T): T {
  const r = clonaValor(v, false);
  if (r === undefined) return JSON.parse(JSON.stringify(v ?? null)) as T;
  return r as T;
}

// ─── Compartició estructural ──────────────────────────────────────────────────

function esObjectePla(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
}

/**
 * `despres` amb els subarbres iguals d'`abans` reaprofitats (replaceEqualDeep).
 * Si són iguals en profunditat, retorna `abans`.
 */
export function comparteix<T>(abans: T, despres: T): T {
  return comparteixValor(abans, despres) as T;
}

function esObj(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function comparteixValor(a: unknown, b: unknown): unknown {
  if (a === b) return a;
  // Subarbre nou: còpia amb semàntica JSON (com feia la normalització abans)
  if (a === undefined) return b !== null && typeof b === "object" ? clonaJson(b) : b;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) {
    // Números: NaN === NaN no; es tracten com a iguals
    if (typeof a === "number" && typeof b === "number" && Number.isNaN(a) && Number.isNaN(b)) return a;
    return b;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b)) return b;
    const n = b.length;
    // La sortida només es crea en trobar la primera diferència (el cas habitual és «tot igual»)
    let out: unknown[] | null = a.length === n ? null : new Array(n);
    let perId: Map<unknown, unknown> | null = null;
    for (let i = 0; i < n; i++) {
      const bi = b[i];
      let ai = i < a.length ? a[i] : undefined;
      // Elements que s'han desplaçat (inserir/eliminar un clip): es busquen per id
      if (ai !== bi && esObj(bi) && "id" in bi && !(esObj(ai) && ai.id === bi.id)) {
        if (!perId) {
          perId = new Map();
          for (const x of a) if (esObj(x) && "id" in x) perId.set(x.id, x);
        }
        ai = perId.get(bi.id);
      }
      const v = comparteixValor(ai, bi);
      if (out) out[i] = v;
      else if (v !== a[i]) {
        out = new Array(n);
        for (let j = 0; j < i; j++) out[j] = a[j];
        out[i] = v;
      }
    }
    return out ?? a;
  }
  if (Array.isArray(b)) return b;
  if (!esObjectePla(a) || !esObjectePla(b)) return b;
  // Semàntica JSON: les claus amb `undefined` compten com a absents (i no es copien)
  const kb = Object.keys(b);
  let out: Record<string, unknown> | null = null;
  let nA = 0;
  let nB = 0;
  for (const k in a) if (Object.prototype.hasOwnProperty.call(a, k) && a[k] !== undefined) nA++;
  for (let i = 0; i < kb.length; i++) if (b[kb[i]] !== undefined) nB++;
  if (nA !== nB) out = {};
  for (let i = 0; i < kb.length; i++) {
    const k = kb[i];
    const bk = b[k];
    if (bk === undefined) continue;
    const ak = a[k];
    const teA = ak !== undefined && Object.prototype.hasOwnProperty.call(a, k);
    const v = comparteixValor(teA ? ak : undefined, bk);
    if (out) out[k] = v;
    else if (!teA || v !== ak) {
      out = {};
      for (let j = 0; j < i; j++) if (b[kb[j]] !== undefined) out[kb[j]] = a[kb[j]];
      out[k] = v;
    }
  }
  return out ?? a;
}

// ─── Pedaços ──────────────────────────────────────────────────────────────────

export type CamiJson = Array<string | number>;

/**
 * Operació d'un pedaç: `v` = valor nou al camí (substitueix o afegeix); `d` =
 * elimina la clau; `n` = nova longitud d'un array (trunca).
 */
export type OpDif = { c: CamiJson; v: Json } | { c: CamiJson; d: 1 } | { c: CamiJson; n: number };

/**
 * Pedaç d'`a` a `b`. Pensat per a versions amb compartició estructural: els
 * subarbres amb la mateixa referència es salten sense recórrer-los. Si
 * `maxOps` se supera, retorna null (val més enviar el document sencer).
 */
export function difEdicio(a: unknown, b: unknown, maxOps = 2000): OpDif[] | null {
  const ops: OpDif[] = [];
  const ok = difValor(a, b, [], ops, maxOps);
  return ok ? ops : null;
}

function difValor(a: unknown, b: unknown, cami: CamiJson, ops: OpDif[], max: number): boolean {
  if (a === b) return true;
  if (ops.length > max) return false;
  if (Array.isArray(a) && Array.isArray(b)) {
    // Arrays d'objectes amb id que han canviat d'ordre o de mida: es reemplacen sencers
    // si les posicions no coincideixen (els pedaços per índex només valen si són estables)
    const n = Math.min(a.length, b.length);
    let desplacat = false;
    for (let i = 0; i < n && !desplacat; i++) {
      const x = a[i];
      const y = b[i];
      if (x !== y && esObjectePla(x) && esObjectePla(y) && "id" in y && x.id !== y.id) desplacat = true;
    }
    if (desplacat) {
      ops.push({ c: cami, v: b as Json });
      return ops.length <= max;
    }
    for (let i = 0; i < n; i++) if (!difValor(a[i], b[i], [...cami, i], ops, max)) return false;
    if (b.length > a.length) for (let i = a.length; i < b.length; i++) ops.push({ c: [...cami, i], v: b[i] as Json });
    else if (b.length < a.length) ops.push({ c: cami, n: b.length });
    return ops.length <= max;
  }
  if (esObjectePla(a) && esObjectePla(b)) {
    for (const k of Object.keys(a)) if (!Object.prototype.hasOwnProperty.call(b, k) || b[k] === undefined) if (a[k] !== undefined) ops.push({ c: [...cami, k], d: 1 });
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      if (!Object.prototype.hasOwnProperty.call(a, k) || a[k] === undefined) ops.push({ c: [...cami, k], v: b[k] as Json });
      else if (!difValor(a[k], b[k], [...cami, k], ops, max)) return false;
    }
    return ops.length <= max;
  }
  if (typeof a === "number" && typeof b === "number" && (a === b || (Number.isNaN(a) && Number.isNaN(b)))) return true;
  ops.push({ c: cami, v: (b === undefined ? null : b) as Json });
  return ops.length <= max;
}

/** Aplica un pedaç sobre una CÒPIA del document (no muta l'entrada) */
export function aplicaDif<T>(doc: T, ops: OpDif[]): T {
  let arrel = clonaJson(doc) as unknown;
  for (const op of ops) {
    if (!op.c.length) {
      if ("v" in op) arrel = clonaJson(op.v);
      else throw new Error("Pedaç invàlid: operació sobre l'arrel");
      continue;
    }
    let pare = arrel as Record<string | number, unknown>;
    for (let i = 0; i < op.c.length - 1; i++) {
      const k = op.c[i];
      const seg = pare?.[k];
      if (seg === null || typeof seg !== "object") throw new Error(`Pedaç invàlid: camí inexistent (${op.c.slice(0, i + 1).join(".")})`);
      pare = seg as Record<string | number, unknown>;
    }
    const k = op.c[op.c.length - 1];
    if (k === "__proto__" || k === "constructor" || k === "prototype") throw new Error("Pedaç invàlid: clau reservada");
    if ("v" in op) {
      if (Array.isArray(pare) && typeof k === "number" && k > pare.length) throw new Error("Pedaç invàlid: índex fora de rang");
      pare[k] = clonaJson(op.v);
    } else if ("d" in op) {
      if (Array.isArray(pare)) throw new Error("Pedaç invàlid: eliminació en un array");
      delete pare[k];
    } else {
      const arr = pare[k];
      if (!Array.isArray(arr) || op.n > arr.length || op.n < 0) throw new Error("Pedaç invàlid: longitud");
      arr.length = op.n;
    }
  }
  return arrel as T;
}

// ─── Hash ─────────────────────────────────────────────────────────────────────

/** FNV-1a de 32 bits (hex) del JSON canònic (claus ordenades, sense `undefined`) */
export function hashJson(v: unknown): string {
  let h = 0x811c9dc5;
  const txt = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
  };
  const rec = (x: unknown) => {
    if (x === null || x === undefined || typeof x === "function") return txt("n");
    if (typeof x === "number") return txt(Number.isFinite(x) ? `d${x}` : "n");
    if (typeof x === "string") return txt(`s${x.length}:${x}`);
    if (typeof x === "boolean") return txt(x ? "t" : "f");
    if (Array.isArray(x)) {
      txt("[");
      for (const y of x) rec(y);
      return txt("]");
    }
    const o = x as Record<string, unknown>;
    txt("{");
    for (const k of Object.keys(o).sort()) {
      if (o[k] === undefined) continue;
      txt(`k${k}`);
      rec(o[k]);
    }
    txt("}");
  };
  rec(v);
  return (h >>> 0).toString(16).padStart(8, "0");
}
