// Scalar fields for Intervencio when returned as part of a list.
// Excludes heavy text field: textComplet.
export const intervencioListSelect = {
  id: true,
  comissioId: true,
  autorId: true,
  politic: true,
  tipusSessio: true,
  tipusIntervencio: true,
  data: true,
  resum: true,
  paginesPDF: true,
  temesPrincipals: true,
  tags: true,
  linkVideo: true,
  valoracio: true,
  notesPrivades: true,
  createdAt: true,
  updatedAt: true,
} as const;
