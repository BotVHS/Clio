/**
 * Capa de disseny del mòdul Parlament.
 *
 * Primitives generals per a totes les pàgines de l'espai parlamentari (Inici,
 * Composició, Membres, Rols, Configuració, Auditoria i les que vindran:
 * Comissions, Plens/Sessions, Iniciatives, Tramitació, Agenda,
 * Sincronitzacions). Fan servir els tokens de Clio (tailwind.config.ts) i
 * reutilitzen els controls ja existents del mòdul (tauler/ui): botons,
 * camps, modal, popover i menús.
 *
 * Convencions:
 * - Títol de pàgina 20-22px bold; títol de secció 14-15px semibold; cos 13px; meta 11-12px.
 * - Estats amb fons -50 i text -700/-800 (`TONE_CLASSES`).
 * - Cada pàgina cobreix carregant (Skeleton*), buit (EmptyState amb acció),
 *   error (ErrorState amb «Torna-ho a provar») i sense permís (NoPermission).
 * - Taules: <DataTable> a partir de `md` i <CardList> a mòbil.
 */

export { Breadcrumbs, CountBadge, DescriptionList, PageHeader, SectionCard, SectionHeader, SectionLabel, type Breadcrumb } from "./layout";
export { CarrecBadge, GrupChip, ProperamentBadge, StatusBadge, StatusDot, TONE_CLASSES, textSobreColor, type Tone } from "./badges";
export { Meter, StatGrid, StatTile } from "./stats";
export { EmptyState, ErrorState, NoPermission, Skeleton, SkeletonRows, SkeletonText, SkeletonTiles } from "./states";
export { CardList, CardListItem, DataTable, ResultCount, SortTh, THead, Td, Th, Tr, useSort, type SortDir, type SortState } from "./table";
export { FilterBar, FilterChip, FilterSelect, SegmentedControl, TabNav, type TabItem } from "./navigation";
export { ConfirmDialog, Drawer, Stepper, useFocusTrap } from "./overlays";
export { PersonAvatar, inicials } from "./avatar";
export {
  CapMeter, CostSummary, JOB_ESTATS, JobPanel, JobPhases, JobProgress, JobQueueSummary, JobRow, JobStatusBadge, formatCost,
  type CapView, type CostView, type FaseJob, type FaseJobEstat, type JobEstat, type JobView,
} from "./jobs";
export {
  ConfidenceChip, CorrectionDiff, FASES_TRANSCRIPCIO, METODES_IDENTIFICACIO, OficialToggle, SpeakerLabeller, TranscripcioOrigen,
  deTrosDiff, diffParaules, fasesTranscripcio, jobEstatTranscripcio, toConfianca,
  type DiffOp, type EstatTranscripcioPropia, type FaseTranscripcioKey, type ParlantView, type PersonaOpcio,
} from "./transcripcio";

// Controls existents del mòdul (una sola font de veritat)
export {
  ActionButton, Field, IconButton, MenuItem, MenuLabel, Modal, Popover, SearchInput, ToolButton,
  controlCls, fieldCls, labelCls, textareaCls,
} from "../tauler/ui";
