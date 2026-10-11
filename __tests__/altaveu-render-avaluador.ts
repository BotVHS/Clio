/**
 * Avaluador mínim d'expressions d'ffmpeg (libavutil/eval.c) per als tests del
 * render d'Altaveu: aritmètica (+ − * / ^, menys unari), `;`, constants (PI) i
 * les funcions que genera lib/altaveu/render: if, ifnot, lt, lte, gt, gte, eq,
 * between, clip, min, max, abs, sin, cos, pow, hypot, floor, ceil, trunc, exp,
 * sqrt, st, ld.
 */

type Vars = Record<string, number>;

export function avaluaExpr(expr: string, vars: Vars): number {
  const regs = new Array<number>(10).fill(0);
  let i = 0;
  const s = expr.replace(/\s+/g, "");
  const err = (m: string) => new Error(`${m} a «${s.slice(i, i + 20)}» (${s})`);

  function seq(): number {
    let v = sum();
    while (s[i] === ";") {
      i++;
      v = sum();
    }
    return v;
  }
  function sum(): number {
    let v = prod();
    while (s[i] === "+" || s[i] === "-") {
      const op = s[i++];
      const w = prod();
      v = op === "+" ? v + w : v - w;
    }
    return v;
  }
  function prod(): number {
    let v = pow();
    while (s[i] === "*" || s[i] === "/") {
      const op = s[i++];
      const w = pow();
      v = op === "*" ? v * w : v / w;
    }
    return v;
  }
  function pow(): number {
    const b = unari();
    if (s[i] === "^") {
      i++;
      return Math.pow(b, pow());
    }
    return b;
  }
  function unari(): number {
    if (s[i] === "-") {
      i++;
      return -unari();
    }
    if (s[i] === "+") {
      i++;
      return unari();
    }
    return primari();
  }
  function args(): number[] {
    if (s[i] !== "(") throw err("Esperava (");
    i++;
    const out = [seq()];
    while (s[i] === ",") {
      i++;
      out.push(seq());
    }
    if (s[i] !== ")") throw err("Esperava )");
    i++;
    return out;
  }
  function primari(): number {
    if (s[i] === "(") {
      i++;
      const v = seq();
      if (s[i] !== ")") throw err("Esperava )");
      i++;
      return v;
    }
    const num = /^(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?/i.exec(s.slice(i));
    if (num) {
      i += num[0].length;
      return parseFloat(num[0]);
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (!id) throw err("Símbol inesperat");
    const nom = id[0];
    i += nom.length;
    if (s[i] === "(") {
      // st/ld: el primer argument és un índex
      if (nom === "ld") {
        const [k] = args();
        return regs[k] ?? 0;
      }
      if (nom === "st") {
        const [k, v] = args();
        regs[k] = v;
        return v;
      }
      const a = args();
      switch (nom) {
        case "if":
          return a[0] ? a[1] : a[2] ?? 0;
        case "ifnot":
          return !a[0] ? a[1] : a[2] ?? 0;
        case "lt":
          return a[0] < a[1] ? 1 : 0;
        case "lte":
          return a[0] <= a[1] ? 1 : 0;
        case "gt":
          return a[0] > a[1] ? 1 : 0;
        case "gte":
          return a[0] >= a[1] ? 1 : 0;
        case "eq":
          return a[0] === a[1] ? 1 : 0;
        case "between":
          return a[0] >= a[1] && a[0] <= a[2] ? 1 : 0;
        case "clip":
          return Math.min(a[2], Math.max(a[1], a[0]));
        case "min":
          return Math.min(a[0], a[1]);
        case "max":
          return Math.max(a[0], a[1]);
        case "abs":
          return Math.abs(a[0]);
        case "sin":
          return Math.sin(a[0]);
        case "cos":
          return Math.cos(a[0]);
        case "pow":
          return Math.pow(a[0], a[1]);
        case "hypot":
          return Math.hypot(a[0], a[1]);
        case "floor":
          return Math.floor(a[0]);
        case "ceil":
          return Math.ceil(a[0]);
        case "trunc":
          return Math.trunc(a[0]);
        case "exp":
          return Math.exp(a[0]);
        case "sqrt":
          return Math.sqrt(a[0]);
        default:
          throw err(`Funció desconeguda ${nom}`);
      }
    }
    if (nom === "PI") return Math.PI;
    if (nom in vars) return vars[nom];
    throw err(`Variable desconeguda ${nom}`);
  }

  const v = seq();
  if (i !== s.length) throw err("Text sobrer");
  return v;
}

/** Treu les cometes d'una opció de filtre ('…'). */
export function sensecometes(x: string): string {
  return x.replace(/^'|'$/g, "");
}
