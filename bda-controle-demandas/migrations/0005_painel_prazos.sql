-- Índices de apoio ao painel de triagem e ao controle de prazos.
-- Migração aditiva: não altera dados nem colunas existentes.
CREATE INDEX IF NOT EXISTS idx_demands_deleted_prazo
  ON demands (deleted_at, data_limite_fatal);

CREATE INDEX IF NOT EXISTS idx_demands_status_prazo
  ON demands (status, data_limite_fatal);

CREATE INDEX IF NOT EXISTS idx_demands_om_status
  ON demands (om_origem_id, status);

CREATE INDEX IF NOT EXISTS idx_demands_resp_status
  ON demands (responsavel_interno, status);

CREATE INDEX IF NOT EXISTS idx_demands_updated
  ON demands (updated_at DESC);
