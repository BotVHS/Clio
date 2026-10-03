"use client";

/**
 * Menú d'accions d'un membre del consistori. Tothom hi pot obrir la fitxa i
 * l'historial; els editors, a més, l'edició, el canvi de grup, el relleu i la
 * correcció d'atribucions. El menú es pinta en un portal (MenuAccions): no el
 * retalla cap targeta, encara que el grup tingui una sola persona.
 */

import { History, IdCard, LogOut, Pencil, Shuffle, Wand2 } from "lucide-react";
import { useMunicipi } from "@/components/municipi/MunicipiContext";
import { MenuAccions, type ItemMenu } from "@/components/ui/MenuAccions";
import type { Regidor } from "@/lib/municipi-grups";

export interface AccionsMembre {
  editaRegidor: (r: Regidor) => void;
  historial: (r: Regidor) => void;
  relleu: (r: Regidor) => void;
  canviGrup: (r: Regidor) => void;
  reatribuir: (r: Regidor | null) => void;
}

/** Ruta de la fitxa d'un regidor. */
export function hrefFitxaRegidor(basePath: string, id: string): string {
  return `${basePath}/plens/regidors/${id}`;
}

export function MembreAccions({
  regidor,
  potEditar,
  accions,
  antic = false,
  className = "",
}: {
  regidor: Regidor;
  potEditar: boolean;
  accions: AccionsMembre;
  /** Ja no té l'acta: no s'hi poden fer relleus ni canvis de grup */
  antic?: boolean;
  className?: string;
}) {
  const { basePath } = useMunicipi();
  const ic = (I: typeof History) => <I size={14} />;
  const items: ItemMenu[] = [
    { id: "fitxa", label: "Veure fitxa", icon: ic(IdCard), href: hrefFitxaRegidor(basePath, regidor.id) },
    { id: "historial", label: "Historial", icon: ic(History), onSelect: () => accions.historial(regidor) },
  ];
  if (potEditar) {
    items.push({ id: "edita", label: "Edita les dades", icon: ic(Pencil), onSelect: () => accions.editaRegidor(regidor), separat: true });
    if (!antic) {
      items.push(
        { id: "canvi", label: "Canvia de grup o no adscrit", icon: ic(Shuffle), onSelect: () => accions.canviGrup(regidor) },
        { id: "relleu", label: "Deixa l'acta (relleu)", icon: ic(LogOut), onSelect: () => accions.relleu(regidor) },
      );
    }
    items.push({ id: "reatribuir", label: "Corregeix atribucions", icon: ic(Wand2), onSelect: () => accions.reatribuir(regidor), separat: true });
  }
  return (
    <span className={`inline-flex shrink-0 ${className}`}>
      <MenuAccions label={`Accions de ${regidor.nom}`} titol={regidor.nom} items={items} width={250} />
    </span>
  );
}
