-- Etapa 4: data de conclusão explícita e notificações internas.
-- Migração aditiva: mantém compatibilidade com os registros existentes.

ALTER TABLE demands ADD COLUMN concluido_em TEXT;

-- Backfill: demandas já encerradas usam a última atualização como conclusão.
UPDATE demands
   SET concluido_em = updated_at
 WHERE status IN ('Concluída', 'Arquivada')
   AND concluido_em IS NULL;

CREATE INDEX IF NOT EXISTS idx_demands_concluido ON demands(concluido_em);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL,
  faixa TEXT,
  titulo TEXT NOT NULL,
  mensagem TEXT NOT NULL,
  demanda_id TEXT,
  dedupe_key TEXT NOT NULL,
  lida INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe
  ON notifications(user_id, dedupe_key);

CREATE INDEX IF NOT EXISTS idx_notifications_user
  ON notifications(user_id, lida, created_at);

CREATE INDEX IF NOT EXISTS idx_notifications_demand
  ON notifications(demanda_id);
