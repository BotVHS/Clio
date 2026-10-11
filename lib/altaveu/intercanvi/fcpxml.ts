/**
 * Altaveu v3 (F12, P6) — exportació FCPXML 1.10 (Final Cut Pro, DaVinci
 * Resolve, Premiere amb importador). Pur.
 *
 * Estructura: una seqüència amb un `gap` de tota la durada a l'espina; la pista
 * principal és una història connectada (`spine lane="1"`) amb els clips, els
 * buits i les transicions (centrades al punt d'edició); les superposicions de
 * vídeo van a carrils positius i l'àudio a negatius; marcadors i capítols.
 */

import { defTransicio } from "../cataleg";
import { duradaProjecte } from "../temps";
import { duradaClip, esMedia, fotogrames, pistaPrincipal, tramRecurs, xml, type EntradaIntercanvi } from "./comu";

export function exportaFcpxml({ edicio: e, recursos, titol, amplada, alcada }: EntradaIntercanvi): string {
  const fps = e.fps || 30;
  const t = (s: number) => `${fotogrames(s, fps)}/${fps}s`;
  const D = duradaProjecte(e);
  const usats = new Set<string>();
  for (const p of e.pistes) for (const c of p.clips) if (esMedia(c)) usats.add(c.recursId!);
  const ids = new Map(Array.from(usats).map((rid, i) => [rid, `a${i + 2}`]));
  const actius = Array.from(usats).map((rid) => {
    const r = recursos.get(rid);
    const durada = r?.durada ?? 3600;
    const video = r?.tipus !== "AUDIO";
    const audio = r?.tipus !== "IMATGE" && r?.teAudio !== false;
    const src = `file:./${encodeURI(r?.fitxer ?? `${rid}.mp4`)}`;
    return `    <asset id="${ids.get(rid)}" name="${xml(r?.nom ?? rid)}" uid="altaveu-${xml(rid)}" start="0s" duration="${t(durada)}" hasVideo="${video ? 1 : 0}" hasAudio="${audio ? 1 : 0}"${video ? ' format="r1"' : ""} audioSources="1" audioChannels="2" audioRate="48000">\n      <media-rep kind="original-media" src="${xml(src)}"/>\n    </asset>`;
  });

  const clipXml = (c: Parameters<typeof esMedia>[0] & { recursId: string | null }, offset: number, de: number, durada: number, lane?: number, velocitat = 1) => {
    if (!esMedia(c)) return "";
    const nom = xml(c.nom || recursos.get(c.recursId!)?.nom || c.id);
    const l = lane != null ? ` lane="${lane}"` : "";
    const temps = Math.abs(velocitat - 1) > 1e-6 ? `\n          <timeMap><timept time="0s" value="${t(de)}" interp="linear"/><timept time="${t(durada)}" value="${t(de + durada * velocitat)}" interp="linear"/></timeMap>` : "";
    return `        <asset-clip ref="${ids.get(c.recursId!)}"${l} offset="${t(offset)}" name="${nom}" start="${t(de)}" duration="${t(durada)}">${temps}</asset-clip>`;
  };

  // ── Història principal ──
  const p = pistaPrincipal(e);
  const spine: string[] = [];
  const clips = (p?.clips ?? []).slice().sort((a, b) => a.inici - b.inici);
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    const seg = clips[i + 1];
    const trIn = i > 0 ? e.transicions.find((x) => x.clipA === clips[i - 1].id && x.clipB === c.id) : undefined;
    const trOut = seg ? e.transicions.find((x) => x.clipA === c.id && x.clipB === seg.id) : undefined;
    // Punt d'edició al centre de cada transició
    const ini = c.inici + (trIn ? trIn.durada / 2 : 0);
    const fi = c.inici + duradaClip(c) - (trOut ? trOut.durada / 2 : 0);
    if (ini > cursor + 1e-3) spine.push(`        <gap name="Buit" offset="${t(cursor)}" duration="${t(ini - cursor)}"/>`);
    if (trIn) {
      const def = defTransicio(trIn.tipus);
      spine.push(`        <transition name="${xml(def?.xfade === "fade" ? "Cross Dissolve" : def?.nom ?? "Cross Dissolve")}" offset="${t(c.inici)}" duration="${t(trIn.durada)}"/>`);
    }
    if (esMedia(c)) {
      const r = tramRecurs(c);
      spine.push(clipXml(c, ini, r.de + (ini - c.inici) * r.velocitat, fi - ini, undefined, r.velocitat));
    } else spine.push(`        <gap name="${xml(c.tipus)}" offset="${t(ini)}" duration="${t(fi - ini)}"/>`);
    cursor = fi;
  }

  // ── Carrils connectats: superposicions (+) i àudio (−) ──
  const connectats: string[] = [];
  let laneV = 2;
  let laneA = -1;
  for (const pista of e.pistes) {
    if (pista === p || pista.tipus === "grafics") continue;
    const lane = pista.tipus === "audio" ? laneA-- : laneV++;
    for (const c of pista.clips) {
      if (!esMedia(c)) continue;
      const r = tramRecurs(c);
      connectats.push(clipXml(c, c.inici, r.de, duradaClip(c), lane, r.velocitat));
    }
  }
  const marcadors = e.marcadors
    .slice()
    .sort((a, b) => a.t - b.t)
    .map((m) => (m.tipus === "capitol" ? `        <chapter-marker start="${t(m.t)}" duration="${t(1 / fps)}" value="${xml(m.nom)}"/>` : `        <marker start="${t(m.t)}" duration="${t(Math.max(1 / fps, m.durada ?? 1 / fps))}" value="${xml(m.nom)}"${m.nota ? ` note="${xml(m.nota)}"` : ""}/>`));

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat${alcada}p${fps}" frameDuration="1/${fps}s" width="${amplada}" height="${alcada}"/>
${actius.join("\n")}
  </resources>
  <library>
    <event name="Altaveu">
      <project name="${xml(titol)}">
        <sequence format="r1" duration="${t(D)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
            <gap name="Altaveu" offset="0s" start="0s" duration="${t(D)}">
              <spine lane="1" offset="0s">
${spine.filter(Boolean).map((l) => `      ${l}`).join("\n")}
              </spine>
${connectats.filter(Boolean).map((l) => `      ${l}`).join("\n")}
${marcadors.map((l) => `      ${l}`).join("\n")}
            </gap>
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}
