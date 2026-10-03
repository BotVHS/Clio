/**
 * Fitxa del regidor/a en PDF — gràfics propis (columnes de temps, evolució
 * del to, radar dels trets i eixos ideològics). Les etiquetes són <Text> de
 * react-pdf (no text SVG) perquè hereten les fonts i els accents.
 */

import { Circle, Line, Path, Polygon, Rect, Svg, Text, View } from "@react-pdf/renderer";
import { C, s } from "../informe-ple/estils";

// ─── Columnes: temps de paraula per ple ──────────────────────────────────────

export interface Columna {
  valor: number;
  color: string;
  /** Fora del mandat: color atenuat */
  atenuat?: boolean;
  etiqueta: string;
  /** Text sobre la columna (p. ex. «13'») */
  sobre?: string;
}

/**
 * Columnes verticals d'amplada uniforme amb una línia de referència opcional
 * (p. ex. la mitjana del consistori), dibuixada discontínua.
 */
export function Columnes({ items, alt = 110, referencia, referenciaLabel }: { items: Columna[]; alt?: number; referencia?: number | null; referenciaLabel?: string }) {
  if (!items.length) return null;
  const max = Math.max(1, referencia ?? 0, ...items.map((x) => x.valor)) * 1.08;
  const pasEtiqueta = items.length > 16 ? Math.ceil(items.length / 12) : 1;
  const yRef = referencia != null && referencia > 0 ? alt - (referencia / max) * alt : null;
  return (
    <View wrap={false}>
      <View style={{ height: alt + 10, position: "relative", borderBottomWidth: 0.6, borderBottomColor: C.tinta }}>
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: alt + 10, flexDirection: "row", alignItems: "flex-end" }}>
          {items.map((x, i) => {
            const h = Math.max(x.valor > 0 ? 1.2 : 0, (x.valor / max) * alt);
            return (
              <View key={i} style={{ flex: 1, alignItems: "center", paddingHorizontal: items.length > 20 ? 0.6 : 2.5 }}>
                {x.sobre && items.length <= 18 ? (
                  <Text style={{ fontFamily: "Sans", fontSize: 5.8, color: C.gris, marginBottom: 1.5 }}>{x.sobre}</Text>
                ) : null}
                <View style={{ width: "100%", height: h, backgroundColor: x.color, opacity: x.atenuat ? 0.35 : 1 }} />
              </View>
            );
          })}
        </View>
        {yRef != null ? (
          <View style={{ position: "absolute", left: 0, right: 0, top: yRef + 10, borderTopWidth: 0.7, borderTopColor: C.tinta2, borderStyle: "dashed" }} />
        ) : null}
      </View>
      <View style={{ flexDirection: "row", marginTop: 3 }}>
        {items.map((x, i) => (
          <View key={i} style={{ flex: 1, alignItems: "center" }}>
            {i % pasEtiqueta === 0 ? <Text style={{ fontFamily: "Sans", fontSize: 5.6, color: C.gris2 }}>{x.etiqueta}</Text> : null}
          </View>
        ))}
      </View>
      {yRef != null && referenciaLabel ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
          <View style={{ width: 14, borderTopWidth: 0.7, borderTopColor: C.tinta2, borderStyle: "dashed", marginRight: 4 }} />
          <Text style={[s.meta, { fontSize: 6.6 }]}>{referenciaLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── Línies: evolució del to ─────────────────────────────────────────────────

export interface SerieLinia {
  label: string;
  color: string;
  /** Traç discontinu (per distingir-la en B/N) */
  dash?: string;
  valors: (number | null)[];
}

/** Línies sobre [0, 1] amb graella al 0, 0,5 i 1 */
export function Linies({ series, etiquetes, amplada, alt = 92 }: { series: SerieLinia[]; etiquetes: string[]; amplada: number; alt?: number }) {
  const n = etiquetes.length;
  if (n < 2) return null;
  const esq = 22;
  const W = amplada - esq;
  const x = (i: number) => esq + 4 + (i * (W - 8)) / (n - 1);
  const y = (v: number) => 4 + (1 - Math.min(1, Math.max(0, v))) * (alt - 8);
  const pasEtiqueta = n > 14 ? Math.ceil(n / 12) : 1;
  return (
    <View wrap={false}>
      <View style={{ position: "relative", width: amplada, height: alt }}>
        <Svg width={amplada} height={alt} viewBox={`0 0 ${amplada} ${alt}`}>
          {[0, 0.5, 1].map((g) => (
            <Line key={g} x1={esq} x2={amplada} y1={y(g)} y2={y(g)} stroke={g === 0.5 ? C.filet2 : C.filet} strokeWidth={0.5} />
          ))}
          {series.map((sr) => {
            const trams: string[] = [];
            let obert = false;
            sr.valors.forEach((v, i) => {
              if (v == null) {
                obert = false;
                return;
              }
              trams.push(`${obert ? "L" : "M"} ${x(i).toFixed(2)} ${y(v).toFixed(2)}`);
              obert = true;
            });
            return <Path key={sr.label} d={trams.join(" ")} stroke={sr.color} strokeWidth={1.2} fill="none" strokeDasharray={sr.dash} />;
          })}
          {series.map((sr) =>
            sr.valors.map((v, i) => (v == null ? null : <Circle key={`${sr.label}-${i}`} cx={x(i)} cy={y(v)} r={1.5} fill={sr.color} />)),
          )}
        </Svg>
        {[
          ["1", 0],
          ["0,5", 0.5],
          ["0", 1],
        ].map(([t, p]) => (
          <Text key={t as string} style={{ position: "absolute", left: 0, top: 4 + (p as number) * (alt - 8) - 3.5, fontFamily: "Sans", fontSize: 5.6, color: C.gris2 }}>
            {t as string}
          </Text>
        ))}
      </View>
      <View style={{ position: "relative", height: 9, marginTop: 2 }}>
        {etiquetes.map((e, i) =>
          i % pasEtiqueta === 0 ? (
            <Text key={i} style={{ position: "absolute", left: x(i) - 15, width: 30, textAlign: "center", fontFamily: "Sans", fontSize: 5.6, color: C.gris2 }}>
              {e}
            </Text>
          ) : null,
        )}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 4 }}>
        {series.map((sr) => (
          <View key={sr.label} style={{ flexDirection: "row", alignItems: "center", marginRight: 14 }}>
            <Svg width={16} height={4} viewBox="0 0 16 4">
              <Line x1={0} x2={16} y1={2} y2={2} stroke={sr.color} strokeWidth={1.4} strokeDasharray={sr.dash} />
            </Svg>
            <Text style={[s.meta, { fontSize: 6.8, marginLeft: 4 }]}>{sr.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Radar (Big Five) ────────────────────────────────────────────────────────

/** Radar de 0 a 100. Etiquetes fora del polígon, en <Text> posicionat. */
export function Radar({ eixos, valors, mida = 168 }: { eixos: string[]; valors: (number | null)[]; mida?: number }) {
  const n = eixos.length;
  const marge = 62;
  const W = mida + marge * 2;
  const H = mida + 26;
  const cx = W / 2;
  const cy = H / 2 + 2;
  const R = mida / 2 - 6;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / n;
  const pt = (i: number, v: number) => [cx + Math.cos(ang(i)) * R * v, cy + Math.sin(ang(i)) * R * v] as const;
  const poligon = (v: number) => eixos.map((_, i) => pt(i, v).map((z) => z.toFixed(2)).join(",")).join(" ");
  const dades = valors.map((v, i) => pt(i, (v ?? 0) / 100));
  return (
    <View style={{ width: W, height: H, position: "relative" }}>
      <Svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <Polygon key={g} points={poligon(g)} fill={g === 1 ? C.paper : "none"} stroke={g === 1 ? C.filet : C.filet2} strokeWidth={0.5} />
        ))}
        {eixos.map((_, i) => {
          const [x, y] = pt(i, 1);
          return <Line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={C.filet2} strokeWidth={0.5} />;
        })}
        <Polygon points={dades.map((p) => p.map((z) => z.toFixed(2)).join(",")).join(" ")} fill={C.blau} fillOpacity={0.16} stroke={C.blau} strokeWidth={1.2} />
        {dades.map(([x, y], i) => (valors[i] == null ? null : <Circle key={i} cx={x} cy={y} r={2} fill={C.blau} />))}
      </Svg>
      {eixos.map((e, i) => {
        const [x, y] = pt(i, 1.08);
        const a = Math.cos(ang(i));
        const ample = 74;
        const left = a > 0.3 ? x + 2 : a < -0.3 ? x - ample - 2 : x - ample / 2;
        return (
          <View key={e} style={{ position: "absolute", left, top: y - (Math.sin(ang(i)) < -0.5 ? 13 : 5), width: ample }}>
            <Text style={{ fontFamily: "Sans", fontWeight: 600, fontSize: 6, letterSpacing: 0.6, textTransform: "uppercase", color: C.gris, textAlign: a > 0.3 ? "left" : a < -0.3 ? "right" : "center" }}>
              {e}
            </Text>
            <Text style={{ fontFamily: "Serif", fontSize: 8.5, color: C.blau, textAlign: a > 0.3 ? "left" : a < -0.3 ? "right" : "center" }}>
              {valors[i] == null ? "—" : String(valors[i])}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ─── Eix ideològic ───────────────────────────────────────────────────────────

/**
 * Posició sobre −100…100 amb una banda d'incertesa (més ampla com menys
 * confiança) i la marca del centre.
 */
export function EixIdeologic({ valor, confianca, amplada = 200 }: { valor: number | null; confianca: number; amplada?: number }) {
  const h = 14;
  const mig = h / 2;
  const x0 = 4;
  const W = amplada - 8;
  const x = (v: number) => x0 + ((Math.max(-100, Math.min(100, v)) + 100) / 200) * W;
  const banda = ((100 - Math.max(0, Math.min(100, confianca))) / 100) * 60 + 6;
  return (
    <Svg width={amplada} height={h} viewBox={`0 0 ${amplada} ${h}`}>
      <Rect x={x0} y={mig - 0.3} width={W} height={0.6} fill={C.filet} />
      <Rect x={x0} y={mig - 3} width={0.5} height={6} fill={C.gris2} />
      <Rect x={x0 + W - 0.5} y={mig - 3} width={0.5} height={6} fill={C.gris2} />
      <Rect x={x(0) - 0.3} y={mig - 4} width={0.6} height={8} fill={C.gris} />
      {valor != null ? (
        <>
          <Rect x={Math.max(x0, x(valor - banda / 2))} y={mig - 3} width={Math.min(x0 + W, x(valor + banda / 2)) - Math.max(x0, x(valor - banda / 2))} height={6} fill={C.blauMig} fillOpacity={0.45} />
          <Circle cx={x(valor)} cy={mig} r={3.2} fill={C.blau} />
        </>
      ) : null}
    </Svg>
  );
}
