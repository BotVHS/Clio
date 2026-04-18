/**
 * Definició dels mòduls controlables pel sistema de permisos.
 * Un admin pot amagar o mostrar qualsevol d'aquests mòduls per a usuaris concrets.
 */

export interface ModuleDefinition {
  key: string;
  label: string;
  href: string;
  description: string;
}

export const CONTROLLABLE_MODULES: ModuleDefinition[] = [
  {
    key: "agenda",
    label: "Agenda",
    href: "/agenda",
    description: "Calendari i agenda d'intervencions",
  },
  {
    key: "cerca",
    label: "Cerca",
    href: "/cerca",
    description: "Cerca full-text d'intervencions parlamentàries",
  },
  {
    key: "cerca-ia",
    label: "Cerca IA",
    href: "/cerca-ia",
    description: "Cerca semàntica amb intel·ligència artificial",
  },
  {
    key: "xarxes-socials",
    label: "Xarxes Socials",
    href: "/xarxes-socials",
    description: "Monitoratge de comptes de xarxes socials",
  },
  {
    key: "drive",
    label: "Arxius",
    href: "/arxius",
    description: "Gestió documental: carpetes, fitxers, edició i cerca",
  },
  {
    key: "premsa",
    label: "Premsa",
    href: "/premsa",
    description: "Monitor de notícies de Catalunya amb alertes per terme",
  },
  {
    key: "jovent",
    label: "Jovent",
    href: "/jovent",
    description: "Gestió de militants i territoris del Jovent d'Aliança Catalana",
  },
];

export const MODULE_KEYS = CONTROLLABLE_MODULES.map((m) => m.key);

export function isValidModuleKey(key: string): boolean {
  return MODULE_KEYS.includes(key);
}
