/**
 * Diff de text petit i sense dependències: LCS per línies (paràgrafs) i,
 * dins de cada bloc de línies modificades, LCS per paraules.
 */

export type DiffTipus = "eq" | "add" | "del";
export interface DiffPart { t: DiffTipus; v: string }
export interface DiffLinia { tipus: "eq" | "add" | "del" | "mod"; parts: DiffPart[] }

const MAX_CELLS = 4_000_000;

/** LCS genèric sobre arrays de strings (retalla prefix i sufix comuns). */
export function lcsDiff(a: string[], b: string[]): DiffPart[] {
  let ini = 0;
  while (ini < a.length && ini < b.length && a[ini] === b[ini]) ini++;
  let fa = a.length, fb = b.length;
  while (fa > ini && fb > ini && a[fa - 1] === b[fb - 1]) { fa--; fb--; }
  const A = a.slice(ini, fa), B = b.slice(ini, fb);
  const out: DiffPart[] = a.slice(0, ini).map((v) => ({ t: "eq" as const, v }));
  const n = A.length, m = B.length;
  if (n * m > MAX_CELLS) {
    // Massa gran: substitució completa
    A.forEach((v) => out.push({ t: "del", v }));
    B.forEach((v) => out.push({ t: "add", v }));
  } else {
    const W = m + 1;
    const dp = new Uint32Array((n + 1) * (m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        dp[i * W + j] = A[i] === B[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
      }
    }
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (A[i] === B[j]) { out.push({ t: "eq", v: A[i] }); i++; j++; }
      else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) { out.push({ t: "del", v: A[i] }); i++; }
      else { out.push({ t: "add", v: B[j] }); j++; }
    }
    while (i < n) out.push({ t: "del", v: A[i++] });
    while (j < m) out.push({ t: "add", v: B[j++] });
  }
  a.slice(fa).forEach((v) => out.push({ t: "eq", v }));
  return out;
}

/** Fusiona parts consecutives del mateix tipus. */
function compacta(parts: DiffPart[]): DiffPart[] {
  const out: DiffPart[] = [];
  for (const p of parts) {
    const last = out[out.length - 1];
    if (last && last.t === p.t) last.v += p.v;
    else out.push({ ...p });
  }
  return out;
}

const tokens = (s: string) => s.split(/(\s+)/).filter((x) => x !== "");

export function diffParaules(a: string, b: string): DiffPart[] {
  return compacta(lcsDiff(tokens(a), tokens(b)));
}

/** Diff per línies; les línies modificades adjacents es comparen per paraules. */
export function diffText(a: string, b: string): { linies: DiffLinia[]; afegides: number; eliminades: number } {
  const la = a.replace(/\r\n/g, "\n").split("\n");
  const lb = b.replace(/\r\n/g, "\n").split("\n");
  const ops = lcsDiff(la, lb);
  const linies: DiffLinia[] = [];
  let afegides = 0, eliminades = 0;
  let i = 0;
  while (i < ops.length) {
    if (ops[i].t === "eq") { linies.push({ tipus: "eq", parts: [{ t: "eq", v: ops[i].v }] }); i++; continue; }
    const dels: string[] = [], adds: string[] = [];
    while (i < ops.length && ops[i].t !== "eq") {
      if (ops[i].t === "del") dels.push(ops[i].v); else adds.push(ops[i].v);
      i++;
    }
    const k = Math.min(dels.length, adds.length);
    for (let x = 0; x < k; x++) {
      const parts = diffParaules(dels[x], adds[x]);
      parts.forEach((p) => {
        const w = p.v.trim() ? p.v.trim().split(/\s+/).length : 0;
        if (p.t === "add") afegides += w;
        if (p.t === "del") eliminades += w;
      });
      linies.push({ tipus: "mod", parts });
    }
    for (let x = k; x < dels.length; x++) {
      eliminades += dels[x].trim() ? dels[x].trim().split(/\s+/).length : 0;
      linies.push({ tipus: "del", parts: [{ t: "del", v: dels[x] }] });
    }
    for (let x = k; x < adds.length; x++) {
      afegides += adds[x].trim() ? adds[x].trim().split(/\s+/).length : 0;
      linies.push({ tipus: "add", parts: [{ t: "add", v: adds[x] }] });
    }
  }
  return { linies, afegides, eliminades };
}
