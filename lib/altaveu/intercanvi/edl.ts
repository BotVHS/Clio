/**
 * Altaveu v3 (F12, P6) — exportació EDL CMX3600 (pista principal de vídeo i
 * pistes d'àudio). Pur. Talls «C», encadenats «D NNN» (les transicions que no
 * són un fos s'hi escriuen com a encadenat amb un comentari), velocitat «M2».
 * Temps d'origen = temps del recurs (entrada/sortida); de destí = línia de temps.
 */

import { defTransicio } from "../cataleg";
import { bobina, duradaClip, esMedia, pistaPrincipal, timecode, tramRecurs, type EntradaIntercanvi } from "./comu";

export function exportaEdl({ edicio: e, recursos, titol }: EntradaIntercanvi): string {
  const fps = e.fps || 30;
  const tc = (t: number) => timecode(t, fps);
  const linies: string[] = [`TITLE: ${titol.replace(/[\r\n]+/g, " ").slice(0, 70)}`, "FCM: NON-DROP FRAME", ""];
  const bobines = new Map<string, string>();
  const reel = (rid: string) => {
    let r = bobines.get(rid);
    if (!r) {
      r = bobina(recursos.get(rid)?.nom ?? rid, bobines.size + 1);
      bobines.set(rid, r);
    }
    return r;
  };
  let n = 0;
  const num = () => String(++n).padStart(3, "0");
  const comentaris = (rid: string, nom?: string) => {
    const r = recursos.get(rid);
    linies.push(`* FROM CLIP NAME: ${nom || r?.nom || rid}`);
    if (r?.fitxer) linies.push(`* SOURCE FILE: ${r.fitxer}`);
  };

  // ── Vídeo (pista principal) ──
  const p = pistaPrincipal(e);
  const clips = (p?.clips ?? []).slice().sort((a, b) => a.inici - b.inici);
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    if (!esMedia(c)) continue;
    const { de, velocitat } = tramRecurs(c);
    const rec0 = c.inici;
    // Si el clip acaba amb un encadenat, l'esdeveniment acaba on comença (la resta és a la línia «D» del següent)
    const seg = clips[i + 1];
    const trOut = seg ? e.transicions.find((t) => t.clipA === c.id && t.clipB === seg.id) : undefined;
    const rec1 = trOut && seg && esMedia(seg) ? seg.inici : c.inici + duradaClip(c);
    const a = de + (rec1 - rec0) * velocitat;
    const ant = i > 0 ? clips[i - 1] : null;
    const tr = ant ? e.transicions.find((t) => t.clipA === ant.id && t.clipB === c.id) : undefined;
    const r = reel(c.recursId!);
    if (tr && ant && esMedia(ant)) {
      // Encadenat: línia de sortida (durada zero al punt d'inici de la transició) + entrada amb D fotogrames
      const D = Math.round(tr.durada * fps);
      const ta = tramRecurs(ant);
      const srcA = ta.de + (rec0 - ant.inici) * ta.velocitat;
      const id = num();
      linies.push(`${id}  ${reel(ant.recursId!).padEnd(8)} V     C        ${tc(srcA)} ${tc(srcA)} ${tc(rec0)} ${tc(rec0)}`);
      linies.push(`${id}  ${r.padEnd(8)} V     D    ${String(D).padStart(3, "0")} ${tc(de)} ${tc(a)} ${tc(rec0)} ${tc(rec1)}`);
      const def = defTransicio(tr.tipus);
      if (def && def.xfade !== "fade") linies.push(`* TRANSITION: ${def.nom} (${tr.tipus})`);
    } else linies.push(`${num()}  ${r.padEnd(8)} V     C        ${tc(de)} ${tc(a)} ${tc(rec0)} ${tc(rec1)}`);
    if (Math.abs(velocitat - 1) > 1e-6) linies.push(`M2   ${r.padEnd(8)} ${(fps * velocitat).toFixed(1).padStart(5, "0")}                ${tc(de)}`);
    comentaris(c.recursId!, c.nom);
    linies.push("");
  }

  // ── Àudio (pistes d'àudio: A, A2, A3, A4) ──
  const pistesAudio = e.pistes.filter((x) => x.tipus === "audio").slice(0, 4);
  pistesAudio.forEach((pa, k) => {
    const canal = k === 0 ? "A    " : `A${k + 1}   `;
    for (const c of pa.clips.slice().sort((x, y) => x.inici - y.inici)) {
      if (!esMedia(c)) continue;
      const { de, a } = tramRecurs(c);
      linies.push(`${num()}  ${reel(c.recursId!).padEnd(8)} ${canal} C        ${tc(de)} ${tc(a)} ${tc(c.inici)} ${tc(c.inici + duradaClip(c))}`);
      comentaris(c.recursId!, c.nom);
      linies.push("");
    }
  });

  // ── Marcadors com a comentaris (Resolve els llegeix com a «locators» si porten |C:) ──
  for (const m of e.marcadors.slice().sort((x, y) => x.t - y.t)) linies.push(`* LOC: ${tc(m.t)} ${m.tipus === "capitol" ? "RED" : "YELLOW"} ${m.nom.replace(/[\r\n]+/g, " ")}`);
  return linies.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
