/**
 * Disposició del graf d'una investigació (funcions pures; s'executen en un Web Worker).
 *
 * - forces: simulació de forces amb graella espacial (la repulsió només es calcula
 *   entre nodes de cel·les veïnes), de manera que escala a milers de nodes. Els nodes
 *   ja col·locats (posicions desades) es mouen poc; els nous neixen al costat dels
 *   seus veïns.
 * - radial: anells concèntrics per nivell des de l'origen.
 */

export interface NodeDisposicio {
  id: string;
  nivell: number;
  /** Radi del cercle (px) */
  r: number;
  x?: number;
  y?: number;
  fix?: boolean;
}

export interface ArestaDisposicio {
  source: string;
  target: string;
}

export type Posicions = Record<string, { x: number; y: number }>;

export function disposicioRadial(nodes: NodeDisposicio[], arestes: ArestaDisposicio[], origen?: string | null): Posicions {
  const perNivell = new Map<number, NodeDisposicio[]>();
  for (const n of nodes) (perNivell.get(n.nivell) ?? perNivell.set(n.nivell, []).get(n.nivell)!).push(n);
  // Ordena cada anell pel veí de l'anell anterior (menys encreuaments)
  const angle = new Map<string, number>();
  const veins = new Map<string, string[]>();
  for (const a of arestes) {
    (veins.get(a.source) ?? veins.set(a.source, []).get(a.source)!).push(a.target);
    (veins.get(a.target) ?? veins.set(a.target, []).get(a.target)!).push(a.source);
  }
  const out: Posicions = {};
  const nivells = [...perNivell.keys()].sort((a, b) => a - b);
  let radi = 0;
  for (const nv of nivells) {
    const anell = perNivell.get(nv)!;
    const centre = anell.length === 1 && (nv === 0 || anell[0].id === origen);
    if (!centre) {
      const circ = anell.reduce((s, n) => s + n.r * 2 + 28, 0);
      radi = Math.max(radi + 160, circ / (2 * Math.PI));
    }
    const clau = (n: NodeDisposicio) => {
      const vs = (veins.get(n.id) ?? []).map((v) => angle.get(v)).filter((x): x is number => x !== undefined);
      return vs.length ? Math.atan2(vs.reduce((s, a) => s + Math.sin(a), 0), vs.reduce((s, a) => s + Math.cos(a), 0)) : 0;
    };
    anell.sort((a, b) => clau(a) - clau(b));
    anell.forEach((n, i) => {
      const a = centre ? 0 : (i / anell.length) * 2 * Math.PI;
      angle.set(n.id, a);
      out[n.id] = centre ? { x: 0, y: 0 } : { x: Math.cos(a) * radi, y: Math.sin(a) * radi };
    });
  }
  return out;
}

export interface OpcionsForces {
  iteracions?: number;
  distancia?: number;
  /** Només els nodes sense posició es mouen lliurement; la resta, poc */
  respectaPosicions?: boolean;
}

export function disposicioForces(nodes: NodeDisposicio[], arestes: ArestaDisposicio[], opts: OpcionsForces = {}): Posicions {
  if (!nodes.length) return {};
  const perId = new Map(nodes.map((n) => [n.id, n]));
  const veins = new Map<string, Set<string>>();
  for (const a of arestes) {
    if (!perId.has(a.source) || !perId.has(a.target) || a.source === a.target) continue;
    (veins.get(a.source) ?? veins.set(a.source, new Set()).get(a.source)!).add(a.target);
    (veins.get(a.target) ?? veins.set(a.target, new Set()).get(a.target)!).add(a.source);
  }
  // Fulles: un sol veí que no és fulla. Es col·loquen en anells al voltant del seu node.
  const pare = new Map<string, string>();
  for (const n of nodes) {
    const v = veins.get(n.id);
    if (v?.size !== 1 || n.fix) continue;
    const p = [...v][0];
    if ((veins.get(p)?.size ?? 0) > 1) pare.set(n.id, p);
  }
  const fullesDe = new Map<string, NodeDisposicio[]>();
  for (const [f, p] of pare) (fullesDe.get(p) ?? fullesDe.set(p, []).get(p)!).push(perId.get(f)!);

  const separacio = 14;
  const anells = (centre: NodeDisposicio, fulles: NodeDisposicio[]) => {
    const rf = Math.max(...fulles.map((f) => f.r), 8);
    const pas = rf * 2 + separacio;
    const out: { r: number; n: number }[] = [];
    let radi = centre.r + pas * 1.4;
    let resten = fulles.length;
    while (resten > 0) {
      const cap = Math.max(6, Math.floor((2 * Math.PI * radi) / pas));
      const n = Math.min(cap, resten);
      out.push({ r: radi, n });
      resten -= n;
      radi += pas;
    }
    return out;
  };
  const radiEfectiu = new Map<string, number>();
  for (const n of nodes) {
    const f = fullesDe.get(n.id);
    radiEfectiu.set(n.id, f?.length ? anells(n, f).at(-1)!.r + Math.max(...f.map((x) => x.r)) : n.r);
  }

  const nucli = nodes.filter((n) => !pare.has(n.id)).map((n) => ({ ...n, r: radiEfectiu.get(n.id)! }));
  const arestesNucli = arestes.filter((a) => !pare.has(a.source) && !pare.has(a.target));
  const pos = forcesNucli(nucli, arestesNucli, opts);

  // Fulles en anells, començant per la banda oposada als veïns del nucli
  for (const [centreId, fulles] of fullesDe) {
    const c = pos[centreId];
    const centre = perId.get(centreId)!;
    let ax = 0;
    let ay = 0;
    for (const v of veins.get(centreId) ?? []) {
      if (pare.has(v) || !pos[v]) continue;
      ax += pos[v].x - c.x;
      ay += pos[v].y - c.y;
    }
    const base = ax || ay ? Math.atan2(-ay, -ax) : 0;
    const desades = opts.respectaPosicions ? fulles.filter((f) => f.x !== undefined && f.y !== undefined) : [];
    for (const f of desades) pos[f.id] = { x: Math.round(f.x!), y: Math.round(f.y!) };
    const noves = fulles.filter((f) => !desades.includes(f)).sort((a, b) => a.id.localeCompare(b.id));
    let i = 0;
    for (const anell of anells(centre, fulles)) {
      for (let k = 0; k < anell.n && i < noves.length + desades.length; k++, i++) {
        if (i < desades.length) continue; // les places del principi són de les fulles ja col·locades
        const a = base + (k / anell.n) * 2 * Math.PI + (anell.r % 2) * 0.2;
        const f = noves[i - desades.length];
        if (f) pos[f.id] = { x: Math.round(c.x + Math.cos(a) * anell.r), y: Math.round(c.y + Math.sin(a) * anell.r) };
      }
    }
  }
  return pos;
}

function forcesNucli(nodes: NodeDisposicio[], arestes: ArestaDisposicio[], opts: OpcionsForces): Posicions {
  const n = nodes.length;
  if (!n) return {};
  const dist = opts.distancia ?? 110;
  const iter = opts.iteracions ?? Math.min(500, 150 + Math.round(60000 / Math.max(1, n)));
  const idx = new Map(nodes.map((x, i) => [x.id, i]));
  const X = new Float64Array(n);
  const Y = new Float64Array(n);
  const R = new Float64Array(n);
  const pes = new Float64Array(n); // mobilitat: 1 lliure, 0.15 si ja tenia posició
  const graus = new Float64Array(n);
  const ar = arestes.map((a) => [idx.get(a.source), idx.get(a.target)]).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined && p[0] !== p[1]);
  for (const [s, t] of ar) {
    graus[s]++;
    graus[t]++;
  }

  // Posicions inicials: les desades, o al costat d'un veí col·locat, o radial
  const radial = disposicioRadial(nodes.filter((x) => x.x === undefined), arestes);
  const veiDe = new Map<number, number[]>();
  for (const [s, t] of ar) {
    (veiDe.get(s) ?? veiDe.set(s, []).get(s)!).push(t);
    (veiDe.get(t) ?? veiDe.set(t, []).get(t)!).push(s);
  }
  let llavor = 1;
  const aleat = () => {
    llavor = (llavor * 16807) % 2147483647;
    return llavor / 2147483647 - 0.5;
  };
  let maxR = 0;
  nodes.forEach((x, i) => {
    R[i] = x.r;
    maxR = Math.max(maxR, x.r);
    if (x.x !== undefined && x.y !== undefined) {
      X[i] = x.x;
      Y[i] = x.y;
      pes[i] = x.fix ? 0 : opts.respectaPosicions ? 0.15 : 1;
    } else {
      pes[i] = 1;
      const v = (veiDe.get(i) ?? []).find((j) => nodes[j].x !== undefined);
      if (v !== undefined && opts.respectaPosicions) {
        X[i] = nodes[v].x! + aleat() * dist * 1.5;
        Y[i] = nodes[v].y! + aleat() * dist * 1.5;
      } else {
        // L'escala radial creix amb la mida dels nodes (que inclou els anells de fulles)
        X[i] = (radial[x.id]?.x ?? 0) * (1 + x.r / 60) + aleat() * 20;
        Y[i] = (radial[x.id]?.y ?? 0) * (1 + x.r / 60) + aleat() * 20;
      }
    }
  });

  const DX = new Float64Array(n);
  const DY = new Float64Array(n);
  const cella = Math.max(dist * 2.2, maxR * 2 + 40);
  const k2 = dist * dist;
  for (let it = 0; it < iter; it++) {
    const temp = Math.max(dist, maxR) * 0.6 * (1 - it / iter) + 1;
    DX.fill(0);
    DY.fill(0);
    // Repulsió amb graella
    const graella = new Map<string, number[]>();
    for (let i = 0; i < n; i++) {
      const k = `${Math.floor(X[i] / cella)},${Math.floor(Y[i] / cella)}`;
      (graella.get(k) ?? graella.set(k, []).get(k)!).push(i);
    }
    for (const [k, cel] of graella) {
      const [cx, cy] = k.split(",").map(Number);
      for (let ox = -1; ox <= 1; ox++) for (let oy = -1; oy <= 1; oy++) {
        const altra = graella.get(`${cx + ox},${cy + oy}`);
        if (!altra) continue;
        for (const i of cel) for (const j of altra) {
          if (j <= i) continue;
          let dx = X[i] - X[j];
          let dy = Y[i] - Y[j];
          let d2 = dx * dx + dy * dy;
          if (d2 < 0.01) {
            dx = aleat();
            dy = aleat();
            d2 = dx * dx + dy * dy + 0.01;
          }
          const minim = R[i] + R[j] + 24;
          let f = k2 / d2;
          if (d2 < minim * minim) f += (minim * minim - d2) / d2; // separa nodes (i anells) que se solapen
          DX[i] += dx * f;
          DY[i] += dy * f;
          DX[j] -= dx * f;
          DY[j] -= dy * f;
        }
      }
    }
    // Molles
    for (const [s, t] of ar) {
      const dx = X[t] - X[s];
      const dy = Y[t] - Y[s];
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const ideal = dist + R[s] + R[t];
      const f = (d - ideal) / d / Math.max(1, Math.min(graus[s], graus[t]) * 0.5);
      DX[s] += dx * f * 0.5;
      DY[s] += dy * f * 0.5;
      DX[t] -= dx * f * 0.5;
      DY[t] -= dy * f * 0.5;
    }
    // Gravetat suau cap al centre (manté components desconnectats a prop)
    for (let i = 0; i < n; i++) {
      DX[i] -= X[i] * 0.004;
      DY[i] -= Y[i] * 0.004;
      const d = Math.sqrt(DX[i] * DX[i] + DY[i] * DY[i]);
      if (d > 0) {
        const m = (Math.min(d, temp) / d) * pes[i];
        X[i] += DX[i] * m;
        Y[i] += DY[i] * m;
      }
    }
  }
  const out: Posicions = {};
  nodes.forEach((x, i) => (out[x.id] = { x: Math.round(X[i]), y: Math.round(Y[i]) }));
  return out;
}
