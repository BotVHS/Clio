/**
 * UI del sistema de permisos i rols del Parlament (contracte:
 * lib/parlament-permisos-contracte.ts). Pantalles: Rols, editor de rol,
 * Membres (amb detall), Permisos efectius / «Per què?» / «Veure com».
 */
export { RolsApp } from "./RolsApp";
export { RolEditor } from "./RolEditor";
export { MembresApp } from "./MembresApp";
export { PermisosApp } from "./PermisosApp";
export { PermissionMatrix, diffNivells, type ActionOverride, type MatrixArea, type MatrixFeature, type MatrixAction } from "./PermissionMatrix";
export { EffectiveHeatmap } from "./EffectiveHeatmap";
export * from "./primitives";
