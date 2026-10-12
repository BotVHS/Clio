/** Límits de seguretat (zip bombs) compartits pel lector i l'escriptor de presentacions */
export const SLIDES_ZIP_LIMITS = {
  maxTotalUncompressed: 300 * 1024 * 1024,
  maxRatio: 100,
  ratioMinBytes: 20 * 1024 * 1024,
};
