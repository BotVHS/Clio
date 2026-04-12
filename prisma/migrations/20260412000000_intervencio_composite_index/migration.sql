-- PERF-008: Índex compost [comissioId, data DESC] per a la query més freqüent
-- (llistat d'intervencions filtrat per comissió i ordenat per data descendent)
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Intervencio_comissioId_data_idx"
  ON "Intervencio"("comissioId", "data" DESC);
