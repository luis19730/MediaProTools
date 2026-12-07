-- Vínculos entre documentos, processos, partes e responsáveis
CREATE TABLE IF NOT EXISTS document_links (
  id TEXT PRIMARY KEY,
  demand_id TEXT NOT NULL REFERENCES demands(id) ON DELETE CASCADE,
  tipo_vinculo TEXT NOT NULL,
  origem_tipo TEXT NOT NULL CHECK (origem_tipo IN ('demand', 'attachment', 'party', 'user', 'external')),
  origem_id TEXT NOT NULL DEFAULT '',
  origem_label TEXT NOT NULL,
  destino_tipo TEXT NOT NULL CHECK (destino_tipo IN ('demand', 'attachment', 'party', 'user', 'external')),
  destino_id TEXT NOT NULL DEFAULT '',
  destino_label TEXT NOT NULL,
  descricao TEXT,
  responsavel_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  responsavel_nome TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_document_links_demand ON document_links(demand_id);
CREATE INDEX IF NOT EXISTS idx_document_links_origem ON document_links(origem_tipo, origem_id);
CREATE INDEX IF NOT EXISTS idx_document_links_destino ON document_links(destino_tipo, destino_id);
CREATE INDEX IF NOT EXISTS idx_document_links_responsavel ON document_links(responsavel_id);
