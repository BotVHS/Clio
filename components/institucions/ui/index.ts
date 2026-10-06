/**
 * Capa de disseny del mòdul Institucions (diputacions, consells comarcals,
 * AMB, ens i empreses públiques...). Reutilitza les primitives de la capa del
 * Parlament (components/parlament/ui) perquè tot Clio es vegi com un sol
 * producte, i hi afegeix les peces pròpies:
 *
 * - identitat: logotip/monograma amb el color corporatiu, capçalera de la
 *   institució amb franja de xifres i pestanyes, targeta del selector i KPI
 *   amb variació i mini línia.
 * - alertes: severitat (crítica → informativa), targeta d'alerta amb
 *   evidències i font, resum per severitat que fa de filtre.
 * - rankings: taula de rànquing (targetes a mòbil), barres comparatives,
 *   matriu de calor i evolució multi-sèrie (SVG, sense dependències).
 * - cerca: resultats amb ressaltat, facetes amb recomptes i filtres actius.
 * - feines de fons (IA, embeddings, sincronitzacions): JobPanel,
 *   JobQueueSummary, JobRow, CapMeter, CostSummary (de parlament/ui/jobs).
 *
 * Convencions: les mateixes que la capa del Parlament (títols 15-22px, cos
 * 13px, meta 11-12px; tons -50/-700; skeleton/buit/error a cada pantalla).
 */

export * from "./format";
export * from "./identitat";
export * from "./alertes";
export * from "./rankings";
export * from "./cerca";
export * from "./navegacio";

// Primitives compartides amb el Parlament (una sola font de veritat)
export {
  ActionButton, Breadcrumbs, CardList, CardListItem, ConfirmDialog, CountBadge, DataTable, DescriptionList, Drawer, EmptyState, ErrorState,
  Field, FilterBar, FilterChip, FilterSelect, IconButton, Meter, Modal, NoPermission, PageHeader, ResultCount, SearchInput, SectionCard,
  SectionHeader, SectionLabel, SegmentedControl, Skeleton, SkeletonRows, SkeletonText, SkeletonTiles, SortTh, StatGrid, StatTile, StatusBadge,
  StatusDot, TONE_CLASSES, THead, TabNav, Td, Th, ToolButton, Tr, controlCls, fieldCls, labelCls, textareaCls, useSort,
  type Breadcrumb, type SortDir, type SortState, type TabItem, type Tone,
} from "@/components/parlament/ui";
export {
  CapMeter, CostSummary, JOB_ESTATS, JobPanel, JobPhases, JobProgress, JobQueueSummary, JobRow, JobStatusBadge, formatCost,
  type CapView, type CostView, type FaseJob, type JobEstat, type JobView,
} from "@/components/parlament/ui/jobs";
export { HBarList, RingStat, Sparkline, TempsRelatiu, formatData, formatNum, formatPct, formatRelatiu, type BarDatum } from "@/components/parlament/ui/viz";
