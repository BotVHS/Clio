/**
 * Atles — components i utilitats comunes (mapa, taula, fitxes, alertes…).
 *
 *  - api.ts          atlesFetch / AtlesApiError / missatgeError (409 → "Algú altre ho ha canviat…")
 *  - consultes.ts    hooks TanStack Query (geometria, mapa, taula, agregats, fitxa, calendari) i mutació d'implantació
 *  - capes.ts        capes del mapa i paletes (pur)
 *  - filtres.ts      estat a la URL i predicat de filtres (pur)
 *  - geometria.ts    tipus i índexs de public/maps (pur)
 *  - format.ts       formatadors en català (pur)
 *  - insignies.tsx   insígnies d'estat, prioritat, severitat, òrgan i comptadors emmascarats
 *  - ui.tsx          etiquetes, barres de progrés, estats d'error/buit/parcial, diàleg
 *  - MiniMapa.tsx    mapa estàtic centrat en un àmbit (comarca, vegueria, municipi, BCN)
 */
export * from "./api";
export * from "./capes";
export * from "./consultes";
export * from "./filtres";
export * from "./format";
export * from "./geometria";
export * from "./insignies";
export * from "./ui";
export { MiniMapa, type MiniMapaProps } from "./MiniMapa";
export { PatronsSvg, MostraClasse, fillClasse } from "./PatronsSvg";
export { BarraFiltres, xipsActius } from "./BarraFiltres";
export { CanviEstatDialeg } from "./CanviEstatDialeg";
export { CompteEnrere } from "./CompteEnrere";
export { AtlesTabs } from "./AtlesTabs";
export { useEstatUrl, type CanviEstatUrl } from "./useEstatUrl";
