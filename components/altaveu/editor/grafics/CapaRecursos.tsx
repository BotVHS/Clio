"use client";

/**
 * Capa invisible del visor (P5): connecta l'entorn de pintura del navegador
 * amb l'editor (URL dels recursos per a documents i vídeo dins del text) i
 * carrega les fonts pujades del kit de marca i de l'edició (E11, @font-face).
 */

import { useEffect, useMemo } from "react";
import { fontsActiusDeEdicio } from "@/lib/altaveu/grafics/fonts";
import { carregaFontActiu, configuraUrlsRecursos } from "../../motor/registre/capes/entorn";
import { useEditor } from "../EditorContext";

export function CapaRecursos() {
  const { recursos, dades, edicioCompleta, projecte } = useEditor();
  useEffect(() => {
    configuraUrlsRecursos((id, tipus) => {
      const r = recursos.get(id);
      if (!r || r.estat !== "LLEST") return null;
      if (tipus === "imatge" || r.tipus === "IMATGE") return dades.urlMedia(r, "imatge") ?? dades.urlMedia(r, "proxy-imatge");
      return dades.urlMedia(r, "proxy") ?? dades.urlMedia(r, "font");
    });
  }, [recursos, dades]);
  // Rendiment: recórrer l'edició sencera només quan canvia (abans, a cada render del visor)
  const marca = projecte.marca?.dades;
  const clau = useMemo(() => fontsActiusDeEdicio(edicioCompleta, marca).join(","), [edicioCompleta, marca]);
  useEffect(() => {
    for (const id of clau.split(",").filter(Boolean)) carregaFontActiu(id);
  }, [clau]);
  return null;
}
