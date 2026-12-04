import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';

export async function handleAudit(request: Request, env: Env, user: AuthUser): Promise<Response> {
  // Only Gestor / Chefia can access audit logs
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Acesso negado. Apenas Gestor / Chefia pode visualizar auditoria.' }, 403);
  }

  const url = new URL(request.url);
  const searchParams = url.searchParams;

  const filters = {
    usuario_id: searchParams.get('usuario_id') || undefined,
    acao: searchParams.get('acao') || undefined,
    entidade: searchParams.get('entidade') || undefined,
    entidade_id: searchParams.get('entidade_id') || undefined,
    data_inicio: searchParams.get('data_inicio') || undefined,
    data_fim: searchParams.get('data_fim') || undefined,
    limit: parseInt(searchParams.get('limit') || '100', 10),
    offset: parseInt(searchParams.get('offset') || '0', 10),
  };

  let whereClause = 'WHERE 1=1';
  const params: (string | number)[] = [];

  if (filters.usuario_id) {
    whereClause += ` AND usuario_id = ?`;
    params.push(filters.usuario_id);
  }
  if (filters.acao) {
    whereClause += ` AND acao = ?`;
    params.push(filters.acao);
  }
  if (filters.entidade) {
    whereClause += ` AND entidade = ?`;
    params.push(filters.entidade);
  }
  if (filters.entidade_id) {
    whereClause += ` AND entidade_id = ?`;
    params.push(filters.entidade_id);
  }
  if (filters.data_inicio) {
    whereClause += ` AND created_at >= ?`;
    params.push(filters.data_inicio);
  }
  if (filters.data_fim) {
    whereClause += ` AND created_at <= ?`;
    params.push(filters.data_fim + 'T23:59:59.999Z');
  }

  // Count total
  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM audit_log ${whereClause}`
  ).bind(...params).first<{ total: number }>();

  // Fetch logs
  const result = await env.DB.prepare(
    `SELECT * FROM audit_log ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, filters.limit, filters.offset).all<AuditLogRow>();

  const logs = result.results.map(row => parseAuditRow(row));

  // Get unique actions and entities for filter dropdowns
  const actionsResult = await env.DB.prepare(`SELECT DISTINCT acao FROM audit_log ORDER BY acao`).all<{ acao: string }>();
  const entitiesResult = await env.DB.prepare(`SELECT DISTINCT entidade FROM audit_log ORDER BY entidade`).all<{ entidade: string }>();

  return jsonResponse({
    logs,
    total: countResult?.total || 0,
    limit: filters.limit,
    offset: filters.offset,
    filters: {
      actions: actionsResult.results.map(r => r.acao),
      entities: entitiesResult.results.map(r => r.entidade),
    },
  });
}

interface AuditLogRow {
  id: string;
  usuario_id: string;
  usuario_nome: string;
  usuario_perfil: string;
  acao: string;
  entidade: string;
  entidade_id: string | null;
  detalhes: string | null;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

function parseAuditRow(row: AuditLogRow): any {
  let detalhes: unknown = null;
  if (row.detalhes) {
    try {
      detalhes = JSON.parse(row.detalhes);
    } catch {
      // Alguns registros antigos guardam texto puro em `detalhes`.
      detalhes = row.detalhes;
    }
  }

  return {
    id: row.id,
    usuarioId: row.usuario_id,
    usuarioNome: row.usuario_nome,
    usuarioPerfil: row.usuario_perfil,
    acao: row.acao,
    entidade: row.entidade,
    entidadeId: row.entidade_id,
    detalhes,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: row.created_at,
  };
}