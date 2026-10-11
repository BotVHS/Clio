/**
 * Banc de proves de rendiment de les funcions pures d'Altaveu
 * (docs/altaveu/rendiment.md). Projecte sintètic gran: 20 pistes, ~390 clips,
 * 2.000 línies de subtítols, 1 h (lib/altaveu/rendiment/fixture.ts).
 *
 *   npx vitest bench __tests__/altaveu-rendiment.bench.ts --run
 */

import { bench, describe } from "vitest";
import { projecteGran } from "@/lib/altaveu/rendiment/fixture";
import { clauRender, normalitzaEdicio, trobaClip } from "@/lib/altaveu/edicio";
import { mouClip, puntsImantacio, retallaClip } from "@/lib/altaveu/accions-edicio";
import { avaluaAudio, avaluaEscena } from "@/lib/altaveu/escena";
import { clonaJson, comparteix, difEdicio, hashJson } from "@/lib/altaveu/estructura";
import { expandeixEdicio } from "@/lib/altaveu/expansors";
import { planificaRender } from "@/lib/altaveu/render/planificador";

const { e, recursos } = projecteGran();
const sec = e.pistes[3].clips[5];
const pr = e.pistes[0].clips[50];
let i = 0;

describe("edició (projecte d'1 h)", () => {
  bench("normalitzaEdicio", () => {
    normalitzaEdicio(e);
  });
  bench("mouClip (superposició)", () => {
    mouClip(e, sec.id, { pistaId: e.pistes[3].id, t: sec.inici + (i++ % 10) * 0.1 });
  });
  bench("retallaClip (principal)", () => {
    retallaClip(e, pr.id, "fi", trobaClip(e, pr.id)!.clip.inici + 10 - (i++ % 10) * 0.05);
  });
  bench("puntsImantacio", () => {
    puntsImantacio(e);
  });
  bench("clauRender", () => {
    clauRender(e, "16:9", {});
  });
});

describe("estructura", () => {
  const c = clonaJson(e);
  const moguda = mouClip(e, sec.id, { pistaId: e.pistes[3].id, t: sec.inici + 1 });
  bench("JSON.parse(JSON.stringify)", () => {
    JSON.parse(JSON.stringify(e));
  });
  bench("clonaJson", () => {
    clonaJson(e);
  });
  bench("comparteix (còpia sencera)", () => {
    comparteix(e, c);
  });
  bench("difEdicio (un clip mogut)", () => {
    difEdicio(e, moguda);
  });
  bench("hashJson", () => {
    hashJson(e);
  });
});

describe("previsualització i render", () => {
  bench("avaluaEscena", () => {
    avaluaEscena(e, (i++ * 11.7) % 3600, "16:9", recursos);
  });
  bench("avaluaAudio", () => {
    avaluaAudio(e, (i++ * 11.7) % 3600, recursos);
  });
  bench("expandeixEdicio (previsualització)", () => {
    expandeixEdicio(e, { ambit: "previsualitzacio", recursos });
  });
  // El render té límits de producte (10 min, 40 fonts): projecte de 10 min amb 6 pistes
  const mitja = projecteGran({ durada: 600, pistesVideo: 2, pistesAudio: 2, pistesGrafics: 2, clipsPrincipal: 20, clipsPerPista: 5, liniesSubtitols: 300 });
  const entorn = { fitxer: (id: string) => `/m/${id}`, fitxerAdhesiu: () => null, lutsDir: "/l", fontsDir: null, dirTmp: "/tmp" };
  bench("planificaRender (10 min)", () => {
    planificaRender(mitja.e, mitja.recursos, entorn, { format: "16:9", escala: 1 });
  });
});
