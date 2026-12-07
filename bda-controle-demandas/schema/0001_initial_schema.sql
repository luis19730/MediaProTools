-- Initial schema for BDA Controle de Demandas
-- Run with: npx wrangler d1 execute bda-controle-demandas --file=migrations/0001_initial_schema.sql

-- Users table (authentication)
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  perfil TEXT NOT NULL CHECK (perfil IN ('Gestor / Chefia', 'Analista / Assessor', 'Consulta')),
  ativo INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Sessions table (auth tokens)
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- OM Aeromóveis table
CREATE TABLE oms (
  id TEXT PRIMARY KEY,
  sigla TEXT NOT NULL UNIQUE,
  nome TEXT NOT NULL,
  aliases TEXT NOT NULL DEFAULT '[]', -- JSON array
  guarnicao TEXT,
  ativo INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Demands table
CREATE TABLE demands (
  id TEXT PRIMARY KEY,
  protocolo_nup TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('Jurídica', 'Administrativa')),
  status TEXT NOT NULL CHECK (status IN ('Nova', 'Em análise', 'Aguardando minuta', 'Em revisão', 'Respondida', 'Concluída', 'Arquivada')),
  prioridade TEXT NOT NULL CHECK (prioridade IN ('Baixa', 'Média', 'Alta', 'Urgente')),
  om_origem_id TEXT REFERENCES oms(id) ON DELETE SET NULL,
  om_origem_nome TEXT NOT NULL,
  orgao_demandante TEXT NOT NULL,
  assunto TEXT NOT NULL,
  resumo TEXT,
  responsavel_interno TEXT NOT NULL,
  destinatario_final TEXT NOT NULL,
  data_entrada TEXT NOT NULL,
  prazo_interno_revisao TEXT,
  data_limite_fatal TEXT,
  partes_envolvidas TEXT NOT NULL DEFAULT '[]', -- JSON array
  anexos TEXT NOT NULL DEFAULT '[]', -- JSON array
  links_drive TEXT NOT NULL DEFAULT '[]', -- JSON array
  minutas TEXT NOT NULL DEFAULT '[]', -- JSON array
  historico TEXT NOT NULL DEFAULT '[]', -- JSON array
  ia_metadata TEXT, -- JSON object
  deleted_at TEXT, -- soft delete
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_by TEXT REFERENCES users(id)
);

-- Response Models Library (Biblioteca de Modelos de Respostas)
CREATE TABLE response_models (
  id TEXT PRIMARY KEY,
  titulo TEXT NOT NULL,
  categoria TEXT NOT NULL,
  palavras_chave TEXT NOT NULL DEFAULT '[]', -- JSON array
  conteudo TEXT NOT NULL,
  tipo_demanda TEXT NOT NULL CHECK (tipo_demanda IN ('Jurídica', 'Administrativa', 'Ambos')),
  ativo INTEGER DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  created_by TEXT NOT NULL REFERENCES users(id),
  updated_by TEXT REFERENCES users(id)
);

-- Audit log table
CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  usuario_id TEXT NOT NULL REFERENCES users(id),
  usuario_nome TEXT NOT NULL,
  usuario_perfil TEXT NOT NULL,
  acao TEXT NOT NULL,
  entidade TEXT NOT NULL, -- 'demand', 'om', 'user', 'model', etc.
  entidade_id TEXT,
  detalhes TEXT, -- JSON with old/new values
  ip_address TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Indexes for performance
CREATE INDEX idx_demands_status ON demands(status);
CREATE INDEX idx_demands_om_origem ON demands(om_origem_id);
CREATE INDEX idx_demands_responsavel ON demands(responsavel_interno);
CREATE INDEX idx_demands_data_limite ON demands(data_limite_fatal);
CREATE INDEX idx_demands_deleted ON demands(deleted_at);
CREATE INDEX idx_demands_protocolo ON demands(protocolo_nup);
CREATE INDEX idx_sessions_token ON sessions(token_hash);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);
CREATE INDEX idx_audit_entidade ON audit_log(entidade, entidade_id);
CREATE INDEX idx_audit_usuario ON audit_log(usuario_id);
CREATE INDEX idx_audit_created ON audit_log(created_at);
CREATE INDEX idx_models_categoria ON response_models(categoria);
CREATE INDEX idx_models_tipo ON response_models(tipo_demanda);