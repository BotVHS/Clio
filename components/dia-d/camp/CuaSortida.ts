/**
 * Cua de sortida de l'app de camp — motor. Independent de React i de l'emmagatzematge
 * (s'injecten un magatzem i un transport), de manera que es pot provar amb memòria.
 *
 * - `encua()` desa primer al dispositiu i després intenta enviar.
 * - Un sol procés d'enviament alhora, en sèrie (l'ordre importa: primer la incidència, després les fotos).
 * - Reintents amb espera exponencial fins a 5 min; un 401 atura la cua fins que es torna a entrar.
 */

import {
  caducats,
  candidatFusio,
  creaElement,
  despresDeIntent,
  estatDependencia,
  fusiona,
  properDespertar,
  resolUrl,
  seguent,
  type ElementSortida,
  type NouElement,
} from "./cuaCore";

export interface MagatzemSortida {
  totes(): Promise<ElementSortida[]>;
  desa(e: ElementSortida): Promise<void>;
  esborra(id: string): Promise<void>;
}

export interface RespostaTransport {
  status: number;
  cos: unknown;
}

export type Transport = (e: ElementSortida, url: string, onProgres: (fraccio: number) => void) => Promise<RespostaTransport>;

export interface OpcionsCua {
  magatzem: MagatzemSortida;
  transport: Transport;
  ara?: () => number;
  atzar?: () => number;
  /** Programa un despertar (per defecte setTimeout) */
  programa?: (fn: () => void, ms: number) => unknown;
  cancella?: (h: unknown) => void;
}

export type Oient = (items: ElementSortida[]) => void;

export class CuaSortida {
  private items: ElementSortida[] = [];
  private oients = new Set<Oient>();
  private enviant = false;
  private procesActual: Promise<void> | null = null;
  private carregada: Promise<void> | null = null;
  private despertar: unknown = null;
  private sessioCaducada = false;
  private esperes = new Map<string, ((e: ElementSortida) => void)[]>();
  private readonly ara: () => number;
  private readonly atzar: () => number;

  constructor(private readonly o: OpcionsCua) {
    this.ara = o.ara ?? (() => Date.now());
    this.atzar = o.atzar ?? (() => Math.random());
  }

  /** Carrega la cua desada. Els elements que s'estaven enviant quan es va tancar l'app tornen a pendents. */
  carrega(): Promise<void> {
    if (!this.carregada) {
      this.carregada = (async () => {
        const totes = await this.o.magatzem.totes();
        const ara = this.ara();
        this.items = totes.map((e) => (e.estat === "ENVIANT" ? { ...e, estat: "PENDENT", properIntentAt: ara, progres: undefined } : e));
        for (const id of caducats(this.items, ara)) await this.o.magatzem.esborra(id);
        const vells = new Set(caducats(this.items, ara));
        this.items = this.items.filter((e) => !vells.has(e.id));
        this.notifica();
      })();
    }
    return this.carregada;
  }

  llista(): ElementSortida[] {
    return this.items;
  }

  get(id: string): ElementSortida | undefined {
    return this.items.find((e) => e.id === id);
  }

  get pausadaPerSessio(): boolean {
    return this.sessioCaducada;
  }

  subscriu(fn: Oient): () => void {
    this.oients.add(fn);
    fn(this.items);
    return () => {
      this.oients.delete(fn);
    };
  }

  private notifica() {
    const copia = [...this.items];
    this.oients.forEach((fn) => fn(copia));
  }

  private async posa(e: ElementSortida, persisteix = true) {
    const i = this.items.findIndex((x) => x.id === e.id);
    if (i >= 0) this.items[i] = e;
    else this.items.push(e);
    this.items = [...this.items];
    if (persisteix) {
      // El progrés de pujada no es desa (canvia massa sovint)
      const { progres: _p, ...desable } = e;
      void _p;
      await this.o.magatzem.desa(desable);
    }
    this.notifica();
    if (e.estat !== "PENDENT" && e.estat !== "ENVIANT") {
      const cbs = this.esperes.get(e.id);
      if (cbs) {
        this.esperes.delete(e.id);
        cbs.forEach((cb) => cb(e));
      }
    }
  }

  /** Desa un element i intenta enviar-lo. Retorna l'element tal com ha quedat desat. */
  async encua(nou: NouElement): Promise<ElementSortida> {
    await this.carrega();
    const ara = this.ara();
    const existent = candidatFusio(this.items, nou);
    const e = existent ? fusiona(existent, nou, ara) : creaElement(nou, ara);
    await this.posa(e);
    void this.processa();
    return e;
  }

  /** Espera que un element acabi (enviat, error o conflicte) fins a `ms`; si no, retorna l'estat actual. */
  espera(id: string, ms: number): Promise<ElementSortida | undefined> {
    const actual = this.get(id);
    if (!actual || (actual.estat !== "PENDENT" && actual.estat !== "ENVIANT")) return Promise.resolve(actual);
    return new Promise((resolve) => {
      let fet = false;
      const fi = (e?: ElementSortida) => {
        if (fet) return;
        fet = true;
        resolve(e ?? this.get(id));
      };
      const llista = this.esperes.get(id) ?? [];
      llista.push(fi);
      this.esperes.set(id, llista);
      setTimeout(() => fi(), ms);
    });
  }

  /** Torna a posar a la cua un element en error (o tot el que estigui esperant) i l'envia ara. */
  async reintenta(id?: string): Promise<void> {
    await this.carrega();
    const ara = this.ara();
    this.sessioCaducada = false;
    for (const e of this.items) {
      if (id && e.id !== id) continue;
      if (e.estat === "ERROR" || e.estat === "CONFLICTE" || e.estat === "PENDENT") {
        await this.posa({ ...e, estat: "PENDENT", properIntentAt: ara, error: id ? undefined : e.error });
      }
    }
    void this.processa();
  }

  /** Modifica un element que encara no s'ha enviat (p. ex. reintentar una sol·licitud amb `novaIgualment`). */
  async modifica(id: string, canvis: Partial<Pick<ElementSortida, "cos" | "url" | "etiqueta">>): Promise<void> {
    const e = this.get(id);
    if (!e || e.estat === "ENVIAT" || e.estat === "ENVIANT") return;
    await this.posa({ ...e, ...canvis, estat: "PENDENT", properIntentAt: this.ara(), error: undefined });
    void this.processa();
  }

  /** Elimina un element (i els que en depenen). No es pot eliminar el que s'està enviant. */
  async elimina(id: string): Promise<boolean> {
    const e = this.get(id);
    if (!e || e.estat === "ENVIANT") return false;
    const ids = new Set([id]);
    let canvi = true;
    while (canvi) {
      canvi = false;
      for (const x of this.items) {
        if (x.dependeixDe && ids.has(x.dependeixDe) && !ids.has(x.id) && x.estat !== "ENVIANT") {
          ids.add(x.id);
          canvi = true;
        }
      }
    }
    for (const x of Array.from(ids)) await this.o.magatzem.esborra(x);
    this.items = this.items.filter((x) => !ids.has(x.id));
    this.notifica();
    return true;
  }

  /** Esborra-ho tot (en tancar la sessió). */
  async buida(): Promise<void> {
    for (const e of this.items) await this.o.magatzem.esborra(e.id);
    this.items = [];
    this.notifica();
  }

  /**
   * Envia en sèrie tot el que estigui a punt. Segur de cridar sovint: només hi ha un procés
   * alhora; si ja n'hi ha un en marxa, retorna la mateixa promesa (es pot esperar que acabi).
   */
  processa(): Promise<void> {
    if (this.procesActual) return this.procesActual;
    this.procesActual = this.executaProces().finally(() => {
      this.procesActual = null;
    });
    return this.procesActual;
  }

  private async executaProces(): Promise<void> {
    await this.carrega();
    if (this.enviant || this.sessioCaducada) return;
    this.enviant = true;
    try {
      for (;;) {
        const ara = this.ara();
        // Dependències trencades (s'ha eliminat el pare): queden en error perquè la persona decideixi
        for (const e of this.items) {
          if (e.estat === "PENDENT" && estatDependencia(e, this.items) === "TRENCADA") {
            await this.posa({ ...e, estat: "ERROR", error: { missatge: "Depèn d'un element que ja no és a la cua" } });
          }
        }
        const e = seguent(this.items, ara);
        if (!e) break;
        const url = resolUrl(e, this.items);
        if (!url) {
          await this.posa({ ...e, estat: "ERROR", error: { missatge: "No s'ha pogut resoldre la destinació" } });
          continue;
        }
        await this.posa({ ...e, estat: "ENVIANT", progres: 0 });
        let r: { status: number; cos: unknown };
        try {
          r = await this.o.transport(e, url, (f) => {
            const actual = this.get(e.id);
            if (actual && actual.estat === "ENVIANT") void this.posa({ ...actual, progres: f }, false);
          });
        } catch {
          r = { status: 0, cos: null };
        }
        const despres = despresDeIntent(this.get(e.id) ?? e, r, this.ara(), this.atzar());
        await this.posa(despres);
        if (r.status === 401) {
          this.sessioCaducada = true;
          break;
        }
        // Sense xarxa: no té sentit provar la resta ara mateix
        if (r.status === 0) break;
      }
    } finally {
      this.enviant = false;
      this.programaDespertar();
    }
  }

  private programaDespertar() {
    const programa = this.o.programa ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
    const cancella = this.o.cancella ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
    if (this.despertar != null) cancella(this.despertar);
    this.despertar = null;
    if (this.sessioCaducada) return;
    const ms = properDespertar(this.items, this.ara());
    if (ms != null) this.despertar = programa(() => void this.processa(), Math.max(1000, ms));
  }
}
