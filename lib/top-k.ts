/**
 * Els K millors elements d'un flux (min-heap acotat): memòria O(K) per molts
 * elements que passin. Serveix per quedar-se amb els candidats semàntics més
 * similars mentre es recorren els decrets per pàgines.
 */
export class TopK<T> {
  private heap: { score: number; item: T }[] = [];

  constructor(readonly k: number) {}

  get size(): number {
    return this.heap.length;
  }

  /** Puntuació mínima que cal superar per entrar-hi (−∞ si encara no és ple). */
  get llindar(): number {
    return this.heap.length < this.k ? -Infinity : this.heap[0].score;
  }

  push(score: number, item: T): boolean {
    if (this.k <= 0 || !Number.isFinite(score)) return false;
    if (this.heap.length < this.k) {
      this.heap.push({ score, item });
      this.amunt(this.heap.length - 1);
      return true;
    }
    if (score <= this.heap[0].score) return false;
    this.heap[0] = { score, item };
    this.avall(0);
    return true;
  }

  /** Elements de més a menys puntuació. */
  ordenats(): { score: number; item: T }[] {
    return [...this.heap].sort((a, b) => b.score - a.score);
  }

  private amunt(i: number): void {
    const h = this.heap;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (h[p].score <= h[i].score) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }

  private avall(i: number): void {
    const h = this.heap;
    const n = h.length;
    while (true) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < n && h[l].score < h[m].score) m = l;
      if (r < n && h[r].score < h[m].score) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]];
      i = m;
    }
  }
}

/** Mitjana i desviació en línia (Welford): estadístics d'un flux sense guardar-lo. */
export class EstadistiquesFlux {
  n = 0;
  mitjana = 0;
  max = -Infinity;
  private m2 = 0;

  afegir(x: number): void {
    this.n++;
    const d = x - this.mitjana;
    this.mitjana += d / this.n;
    this.m2 += d * (x - this.mitjana);
    if (x > this.max) this.max = x;
  }

  /** Desviació poblacional (com llindarAdaptatiu) */
  get desviacio(): number {
    return this.n ? Math.sqrt(this.m2 / this.n) : 0;
  }
}
