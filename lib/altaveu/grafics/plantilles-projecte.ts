/**
 * Altaveu v3 (P5, E12) — PLANTILLES DE PROJECTE COMPLETES amb ranures (mitjans
 * per omplir) i camps editables (E4): rèplica, resum del ple, compromís,
 * votació, entrevista i cita. Pur (client i servidor): l'editor les aplica al
 * projecte (diàleg «Plantilles») i el formulari de camps les omple.
 */

import { ENQUADRE_DEFECTE, ESTIL_GANXO, nouId, type FormatClip } from "../base";
import { nouClipCapa } from "../accions/grafics";
import { propsFormaDe } from "../capes/forma";
import { propsGraficDe } from "../capes/grafic-dades";
import { propsTargetaDe } from "../capes/targeta";
import { edicioPerDefecte, normalitzaEdicio, nouClipText, nouClipVideo, transformDefecte, type CampPlantilla, type Clip, type ClipImatge, type ClipRetol, type ClipText, type Edicio, type PistaGrafics, type PistaVideo } from "../edicio";
import { EXT_PLANTILLA } from "../extensions/p5";

export const PLANTILLES_PROJECTE = [
  { id: "replica", nom: "Rèplica", descripcio: "Intervenció i rèplica encadenades, amb rètols i el tema a dalt." },
  { id: "resum-ple", nom: "Resum del ple", descripcio: "Portada, tres punts destacats amb títol i el recompte d'acords." },
  { id: "compromis", nom: "Compromís", descripcio: "Un compromís en vídeo, la frase destacada i el segell de fet." },
  { id: "votacio", nom: "Votació", descripcio: "El moment de la votació amb el resultat per grups." },
  { id: "entrevista", nom: "Entrevista", descripcio: "Pregunta a dalt, rètol de la persona i subtítols." },
  { id: "cita", nom: "Cita", descripcio: "Foto amb Ken Burns i una cita de premsa en targeta." },
] as const;
export type PlantillaProjecteId = (typeof PLANTILLES_PROJECTE)[number]["id"];

export function esPlantillaProjecte(id: string): id is PlantillaProjecteId {
  return PLANTILLES_PROJECTE.some((p) => p.id === id);
}

function pistaG(nom: string, clips: Clip[]): PistaGrafics {
  return { id: nouId("p"), nom, tipus: "grafics", clips: clips as PistaGrafics["clips"] };
}

function ranura(id: string, nom: string, inici: number, durada: number): Clip {
  return nouClipVideo(null, 0, durada, { ranura: id, nom, inici });
}

function retol(nom: string, linia2: string, inici: number, durada: number, color: string): ClipRetol {
  return { id: nouId("r"), tipus: "retol", inici, durada, nom, linia2, color, plantilla: "barra", posicio: {} };
}

function titol(text: string, inici: number, durada: number, format: FormatClip, y: number, extra: Partial<ClipText> = {}): ClipText {
  const t = nouClipText(text, inici, durada, format, { funcio: "titol", transform: { x: 0.5, y, escala: 1, rotacio: 0, opacitat: 1 }, animEntrada: null, animSortida: { id: "fosa", durada: 0.3 }, ...extra });
  return t;
}

function camp(nom: string, tipus: CampPlantilla["tipus"], valorDefecte: CampPlantilla["valorDefecte"], destins: CampPlantilla["destins"]): CampPlantilla {
  return { id: nouId("f"), nom, tipus, valorDefecte, destins };
}

/** Edició (amb ranures buides i camps) d'una plantilla de projecte */
export function edicioPlantillaProjecte(id: PlantillaProjecteId, format: FormatClip): Edicio {
  const e = edicioPerDefecte({ tipus: "buit", format });
  const principal = e.pistes[0] as PistaVideo;
  const camps: CampPlantilla[] = [];
  const meta = PLANTILLES_PROJECTE.find((p) => p.id === id)!;

  switch (id) {
    case "replica": {
      const a = ranura("intervencio", "Intervenció", 0, 12);
      const b = ranura("replica", "Rèplica", 0, 12);
      principal.clips.push(a as PistaVideo["clips"][number], b as PistaVideo["clips"][number]);
      e.transicions = [{ id: nouId("t"), clipA: a.id, clipB: b.id, tipus: "fos-negre", durada: 0.4 }];
      const tema = titol("El tema del debat", 0, 23.6, format, 0.12, { estil: { ...ESTIL_GANXO, mida: 62 } });
      tema.animLletra = { id: "onada", unitat: "paraula", retard: 0.08, durada: 0.45 };
      const r1 = retol("Nom de qui intervé", "Grup", 1, 4, "#4C8BD9");
      const r2 = retol("Nom de qui replica", "Grup", 12.6, 4, "#E5484D");
      e.pistes.push(pistaG("Tema", [tema]), pistaG("Rètols", [r1, r2]));
      camps.push(
        camp("Tema", "text", tema.text, [{ clipId: tema.id, prop: "text" }]),
        camp("Qui intervé", "text", r1.nom, [{ clipId: r1.id, prop: "text" }]),
        camp("Grup de qui intervé", "text", r1.linia2 ?? "", [{ clipId: r1.id, prop: "linia2" }]),
        camp("Qui replica", "text", r2.nom, [{ clipId: r2.id, prop: "text" }]),
        camp("Grup de qui replica", "text", r2.linia2 ?? "", [{ clipId: r2.id, prop: "linia2" }]),
      );
      break;
    }
    case "resum-ple": {
      principal.clips.push({ id: nouId("c"), tipus: "color", inici: 0, durada: 3, color: "#141414" } as PistaVideo["clips"][number]);
      const punts = [1, 2, 3].map((i) => ranura(`punt-${i}`, `Punt ${i}`, 0, 8));
      for (const p of punts) principal.clips.push(p as PistaVideo["clips"][number]);
      principal.clips.push({ id: nouId("c"), tipus: "color", inici: 0, durada: 4, color: "#141414" } as PistaVideo["clips"][number]);
      const portada = titol("Ple d'octubre", 0.2, 2.8, format, 0.42, { estil: { ...ESTIL_GANXO, caixa: null, color: "#FFFFFF", mida: 96 } });
      portada.estilRic = { degradat: { colors: ["#FFFFFF", "#FACC15"], angle: 0 } };
      portada.animLletra = { id: "pop-lletra", unitat: "lletra", retard: 0.03, durada: 0.35 };
      const data = titol("12 d'octubre de 2026", 0.6, 2.4, format, 0.56, { estil: { ...ESTIL_GANXO, caixa: null, color: "#A3A3A3", mida: 44 } });
      const titols = punts.map((_, i) => titol(`Punt ${i + 1}`, 3 + i * 8 + 0.3, 3, format, 0.14, { funcio: "capitol", animEntrada: { id: "llisca-a", durada: 0.4 } }));
      const comptador = nouClipCapa("grafic-dades", format, 27, { durada: 4, props: { ...propsGraficDe("comptador"), titol: "acords aprovats", de: 0, a: 12, durAnim: 1.5 }, y: 0.45 });
      e.pistes.push(pistaG("Portada", [portada, ...titols]), pistaG("Data", [data]), pistaG("Recompte", [comptador]));
      camps.push(
        camp("Títol del ple", "text", portada.text, [{ clipId: portada.id, prop: "text" }]),
        camp("Data", "text", data.text, [{ clipId: data.id, prop: "text" }]),
        ...titols.map((t, i) => camp(`Títol del punt ${i + 1}`, "text", t.text, [{ clipId: t.id, prop: "text" }])),
        camp("Acords aprovats", "numero", 12, [{ clipId: comptador.id, prop: "props.a" }]),
      );
      break;
    }
    case "compromis": {
      principal.clips.push(ranura("compromis", "Compromís", 0, 14) as PistaVideo["clips"][number]);
      const frase = titol("«El compromís, en una frase»", 0.5, 13, format, 0.16, { funcio: "cita", estil: { ...ESTIL_GANXO, mida: 58 } });
      const segell = nouClipCapa("lottie", format, 11, { durada: 3, props: { origen: "coleccio", ref: "fet", w: 300, h: 300, velocitat: 1, bucle: false, color: null }, x: 0.8, y: 0.68, animEntrada: null });
      const subratllat = nouClipCapa("forma", format, 1, { durada: 12.5, props: { ...propsFormaDe("linia"), w: 700, h: 30, contorn: "#FACC15", gruix: 10, dibuixa: { durada: 0.8, retard: 0.3, farcimentDespres: false } }, y: 0.235, animEntrada: null });
      const data = titol("Data del compromís", 11, 3, format, 0.82, { estil: { ...ESTIL_GANXO, mida: 40 } });
      e.pistes.push(pistaG("Frase", [frase]), pistaG("Subratllat", [subratllat]), pistaG("Segell", [segell]), pistaG("Data", [data]));
      camps.push(camp("Compromís", "text", frase.text, [{ clipId: frase.id, prop: "text" }]), camp("Data", "text", data.text, [{ clipId: data.id, prop: "text" }]));
      break;
    }
    case "votacio": {
      principal.clips.push(ranura("votacio", "Votació", 0, 10) as PistaVideo["clips"][number]);
      const grafic = nouClipCapa("grafic-dades", format, 1.5, { durada: 8.5, props: propsGraficDe("votacio"), y: format === "16:9" ? 0.5 : 0.62 });
      const urna = nouClipCapa("lottie", format, 0.3, { durada: 2.5, props: { origen: "coleccio", ref: "urna", w: 260, h: 260, velocitat: 1, bucle: false, color: null }, x: 0.82, y: 0.14 });
      e.pistes.push(pistaG("Resultat", [grafic]), pistaG("Urna", [urna]));
      camps.push(camp("Punt votat", "text", "Moció", [{ clipId: grafic.id, prop: "props.votacio.punt" }]), camp("Títol", "text", "Votació", [{ clipId: grafic.id, prop: "props.titol" }]));
      break;
    }
    case "entrevista": {
      principal.clips.push(ranura("entrevista", "Entrevista", 0, 30) as PistaVideo["clips"][number]);
      const pregunta = titol("La pregunta", 0.3, 5, format, 0.12, { estil: { ...ESTIL_GANXO, mida: 60 } });
      pregunta.animLletra = { id: "maquina", unitat: "lletra", retard: 0.035, durada: 0.05 };
      const r = retol("Nom i cognoms", "Càrrec", 2, 5, "#4C8BD9");
      e.pistes.push(pistaG("Pregunta", [pregunta]), pistaG("Rètol", [r]));
      e.subtitols.activat = true;
      camps.push(camp("Pregunta", "text", pregunta.text, [{ clipId: pregunta.id, prop: "text" }]), camp("Nom", "text", r.nom, [{ clipId: r.id, prop: "text" }]), camp("Càrrec", "text", r.linia2 ?? "", [{ clipId: r.id, prop: "linia2" }]));
      break;
    }
    case "cita": {
      const foto: ClipImatge = {
        id: nouId("c"),
        tipus: "imatge",
        inici: 0,
        recursId: null,
        ranura: "foto",
        nom: "Foto",
        durada: 8,
        transform: transformDefecte(),
        encaix: { [format]: { ...ENQUADRE_DEFECTE } },
        efectes: [],
        mascares: [],
        kenBurns: { de: { x: 0.5, y: 0.5, escala: 1 }, a: { x: 0.5, y: 0.5, escala: 1.12 }, interp: "suau" },
      };
      principal.clips.push(foto as PistaVideo["clips"][number]);
      const targeta = nouClipCapa("targeta", format, 0.6, { durada: 7.2, props: { ...propsTargetaDe("cita-premsa"), titol: "«La cita destacada»", mitja: "Mitjà", autor: "" }, y: 0.62 });
      e.pistes.push(pistaG("Cita", [targeta]));
      e.subtitols.activat = false;
      camps.push(camp("Cita", "text", "«La cita destacada»", [{ clipId: targeta.id, prop: "props.titol" }]), camp("Mitjà", "text", "Mitjà", [{ clipId: targeta.id, prop: "props.mitja" }]), camp("Autoria", "text", "", [{ clipId: targeta.id, prop: "props.autor" }]));
      break;
    }
  }
  e.camps = camps;
  e.ext = { ...(e.ext ?? {}), [EXT_PLANTILLA]: { id, nom: meta.nom } };
  return normalitzaEdicio(e);
}
