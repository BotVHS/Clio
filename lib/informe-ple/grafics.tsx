/**
 * Informe PDF — gràfics vectorials (react-pdf <Svg> i Views).
 */

import { Circle, Path, Rect, Svg, Text, View } from "@react-pdf/renderer";
import type { SentitVot } from "../municipi-plens-ia";
import { C, type Estil } from "./estils";

// ─── Símbols de vot ──────────────────────────────────────────────────────────
// Sense semàfor: el sentit es distingeix per forma i ple/contorn, i funciona en B/N.
//   A favor   ● disc blau ple
//   En contra ⊖ disc de tinta amb barra blanca
//   Abstenció ○ cercle de contorn
//   Absent    – guió gris
//   Dividit   ◐ mig disc

export function SimbolVot({ sentit, mida = 7 }: { sentit: SentitVot | undefined; mida?: number }) {
  const r = mida / 2;
  if (!sentit) {
    return (
      <Svg width={mida} height={mida} viewBox={`0 0 ${mida} ${mida}`}>
        <Rect x={r - 1} y={r - 0.25} width={2} height={0.5} fill={C.filet} />
      </Svg>
    );
  }
  return (
    <Svg width={mida} height={mida} viewBox={`0 0 ${mida} ${mida}`}>
      {sentit === "FAVOR" && <Circle cx={r} cy={r} r={r} fill={C.blau} />}
      {sentit === "CONTRA" && (
        <>
          <Circle cx={r} cy={r} r={r} fill={C.tinta} />
          <Rect x={mida * 0.24} y={r - mida * 0.07} width={mida * 0.52} height={mida * 0.14} fill={C.blanc} />
        </>
      )}
      {sentit === "ABSTENCIO" && <Circle cx={r} cy={r} r={r - 0.5} fill={C.blanc} stroke={C.tinta2} strokeWidth={0.9} />}
      {sentit === "ABSENT" && <Rect x={mida * 0.2} y={r - 0.4} width={mida * 0.6} height={0.8} fill={C.gris2} />}
      {sentit === "DIVIDIT" && (
        <>
          <Circle cx={r} cy={r} r={r - 0.45} fill={C.blanc} stroke={C.tinta2} strokeWidth={0.8} />
          <Path d={`M ${r} 0 A ${r} ${r} 0 0 0 ${r} ${mida} Z`} fill={C.blau} />
        </>
      )}
    </Svg>
  );
}

// ─── Marca de grup ───────────────────────────────────────────────────────────

export function MarcaGrup({ color, mida = 6, style }: { color: string; mida?: number; style?: Estil }) {
  return <View style={[{ width: mida, height: mida, backgroundColor: color, marginRight: 5 }, style ?? {}]} />;
}

// ─── Hemicicle ───────────────────────────────────────────────────────────────

export interface SegmentEscons {
  color: string;
  escons: number;
}

/**
 * Disposició clàssica en files concèntriques. Cada grup ocupa una falca
 * contigua (d'esquerra a dreta, en l'ordre rebut): a cada fila li toca la part
 * proporcional dels seus escons.
 */
export function Hemicicle({ segments, amplada = 230 }: { segments: SegmentEscons[]; amplada?: number }) {
  const n = segments.reduce((acc, x) => acc + x.escons, 0);
  if (n <= 0) return null;
  // Nombre de files que maximitza la mida dels escons (espai radial ≈ espai d'arc)
  const geometria = (files: number) => {
    const interior = files === 1 ? 1 : Math.max(0.36, 0.62 - (files - 2) * 0.07);
    const radis1 = Array.from({ length: files }, (_, k) => (files === 1 ? 1 : interior + ((1 - interior) * k) / (files - 1)));
    const suma = radis1.reduce((a, b) => a + b, 0);
    const perFila = radis1.map((r) => Math.max(1, Math.round((n * r) / suma)));
    let dif = n - perFila.reduce((a, b) => a + b, 0);
    for (let k = files - 1; dif !== 0; k = (k - 1 + files) % files) {
      if (dif > 0) {
        perFila[k]++;
        dif--;
      } else if (perFila[k] > 1) {
        perFila[k]--;
        dif++;
      }
    }
    const pas1 = files > 1 ? (1 - interior) / (files - 1) : 1;
    const arc1 = Math.min(...radis1.map((r, k) => (perFila[k] > 1 ? (Math.PI * r) / (perFila[k] - 1) : 1)));
    return { files, radis1, perFila, punt1: Math.min(pas1 * 0.4, arc1 * 0.4, 0.085) };
  };
  const { files, radis1, perFila, punt1 } = [1, 2, 3, 4, 5, 6, 7, 8]
    .map(geometria)
    .filter((g) => g.perFila.every((m) => m >= 1))
    .reduce((a, b) => (b.punt1 > a.punt1 * 1.04 ? b : a));
  const R = amplada / 2 / (1 + punt1);
  const rp = punt1 * R;
  const cy = R + rp;

  // Repartiment per files (resta més gran), grups contigus
  const resta = segments.map((x) => x.escons);
  let restaTotal = n;
  const colorsFila: string[][] = perFila.map((m, k) => {
    let quotes: number[];
    if (k === files - 1) quotes = [...resta];
    else {
      const ideal = resta.map((e) => (restaTotal ? (e * m) / restaTotal : 0));
      quotes = ideal.map(Math.floor);
      let falten = m - quotes.reduce((a, b) => a + b, 0);
      const ordre = ideal.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac);
      for (let j = 0; falten > 0 && j < ordre.length; j++) {
        if (quotes[ordre[j].i] < resta[ordre[j].i]) {
          quotes[ordre[j].i]++;
          falten--;
        }
      }
    }
    quotes.forEach((q, i) => (resta[i] -= q));
    restaTotal -= m;
    return quotes.flatMap((q, i) => Array.from({ length: q }, () => segments[i].color));
  });

  const cercles: { x: number; y: number; color: string }[] = [];
  radis1.forEach((r1, k) => {
    const m = perFila[k];
    const r = r1 * R;
    for (let i = 0; i < m; i++) {
      const a = m === 1 ? Math.PI / 2 : Math.PI - (Math.PI * i) / (m - 1);
      cercles.push({ x: amplada / 2 + r * Math.cos(a), y: cy - r * Math.sin(a), color: colorsFila[k][i] ?? C.filet });
    }
  });
  const alt = cy + rp + 0.5;
  return (
    <Svg width={amplada} height={alt} viewBox={`0 0 ${amplada} ${alt}`}>
      {cercles.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={rp} fill={p.color} />
      ))}
    </Svg>
  );
}

// ─── Escala (indicadors de to) ───────────────────────────────────────────────

/** Línia fina amb una marca: valor dins [min, max]. Divergent = amb marca central. */
export function Escala({ valor, min = 0, max = 1, amplada = 90, divergent = false }: { valor: number; min?: number; max?: number; amplada?: number; divergent?: boolean }) {
  const p = Math.min(1, Math.max(0, (valor - min) / (max - min)));
  const x = 3 + p * (amplada - 6);
  const h = 9;
  const mig = h / 2;
  const origen = divergent ? amplada / 2 : 3;
  return (
    <Svg width={amplada} height={h} viewBox={`0 0 ${amplada} ${h}`}>
      <Rect x={3} y={mig - 0.25} width={amplada - 6} height={0.5} fill={C.filet} />
      <Rect x={3} y={mig - 2} width={0.5} height={4} fill={C.gris2} />
      <Rect x={amplada - 3.5} y={mig - 2} width={0.5} height={4} fill={C.gris2} />
      {divergent && <Rect x={amplada / 2 - 0.25} y={mig - 2.5} width={0.5} height={5} fill={C.gris} />}
      <Rect x={Math.min(origen, x)} y={mig - 0.9} width={Math.abs(x - origen)} height={1.8} fill={C.blau} />
      <Circle cx={x} cy={mig} r={2.6} fill={C.blau} />
    </Svg>
  );
}

// ─── Barres ──────────────────────────────────────────────────────────────────

export function Barra({ proporcio, color = C.blau, alt = 3, fons = true }: { proporcio: number; color?: string; alt?: number; fons?: boolean }) {
  const p = Math.min(1, Math.max(0, proporcio));
  return (
    <View style={{ height: alt, flexDirection: "row", backgroundColor: fons ? C.filet2 : undefined }}>
      <View style={{ width: `${(p * 100).toFixed(2)}%`, height: alt, backgroundColor: color }} />
    </View>
  );
}

export function BarraApilada({ parts, alt = 5, separador = true }: { parts: { valor: number; color: string }[]; alt?: number; separador?: boolean }) {
  const total = parts.reduce((a, b) => a + b.valor, 0);
  if (total <= 0) return null;
  return (
    <View style={{ height: alt, flexDirection: "row" }}>
      {parts
        .filter((x) => x.valor > 0)
        .map((x, i) => (
          <View
            key={i}
            style={{
              width: `${((x.valor / total) * 100).toFixed(3)}%`,
              height: alt,
              backgroundColor: x.color,
              borderRightWidth: separador ? 0.8 : 0,
              borderRightColor: C.blanc,
            }}
          />
        ))}
    </View>
  );
}

// ─── Nivell en cinc graons (intensitat) ──────────────────────────────────────

export function Graons({ valor, n = 5 }: { valor: number; n?: number }) {
  const plens = Math.max(1, Math.round(Math.min(1, Math.max(0, valor)) * n));
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
      {Array.from({ length: n }, (_, i) => (
        <View key={i} style={{ width: 3, height: 3 + i * 1.6, marginRight: 1.6, backgroundColor: i < plens ? C.blau : C.filet2 }} />
      ))}
    </View>
  );
}

// ─── Llegenda de símbols de vot ──────────────────────────────────────────────

export function LlegendaVots({ sentits }: { sentits: { sentit: SentitVot; label: string }[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
      {sentits.map((x) => (
        <View key={x.sentit} style={{ flexDirection: "row", alignItems: "center", marginRight: 14, marginBottom: 2 }}>
          <SimbolVot sentit={x.sentit} mida={7} />
          <Text style={{ fontFamily: "Sans", fontSize: 7, color: C.tinta2, marginLeft: 4 }}>{x.label}</Text>
        </View>
      ))}
    </View>
  );
}
