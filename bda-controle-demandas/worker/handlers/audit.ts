import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';
import { buildAuditQuery, csvCell, parseAuditDetails, type AuditQuery } from '../lib/audit';

export async function handleAudit(request: Request, env: Env, user: AuthUser): Promise<Response> {
  // Only Gestor / Chefia can access audit logs
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Acesso negado. Apenas Gestor / Chefia pode visualizar auditoria.' }, 403);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace('/api/audit', '');
  const query = buildAuditQuery(url);

  if (path === '/export.csv' && request.method === 'GET') {
    return await handleAuditExportCsv(env, query);
  }

  if (path !== '' && path !== '/' && path !== '/logs') {
    return jsonResponse({ error: 'Rota de auditoria não encontrada.' }, 404);
  }

  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método não permitido.' }, 405);
  }

  // Count total
  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM audit_log ${query.whereClause}`
  ).bind(...query.params).first<{ total: number }>();

  // Fetch logs
  const result = await env.DB.prepare(
    `SELECT * FROM audit_log ${query.whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...query.params, query.limit, query.offset).all<AuditLogRow>();

  const logs = result.results.map(row => parseAuditRow(row));

  // Get unique actions and entities for filter dropdowns
  const actionsResult = await env.DB.prepare(`SELECT DISTINCT acao FROM audit_log ORDER BY acao`).all<{ acao: string }>();
  const entitiesResult = await env.DB.prepare(`SELECT DISTINCT entidade FROM audit_log ORDER BY entidade`).all<{ entidade: string }>();

  return jsonResponse({
    logs,
    total: countResult?.total || 0,
    limit: query.limit,
    offset: query.offset,
    filters: {
      actions: actionsResult.results.map(r => r.acao),
      entities: entitiesResult.results.map(r => r.entidade),
    },
  });
}

async function handleAuditExportCsv(env: Env, query: AuditQuery): Promise<Response> {
  const hoje = new Date().toISOString().slice(0, 10);
  const result = await env.DB.prepare(
    `SELECT * FROM audit_log ${query.whereClause} ORDER BY created_at DESC LIMIT 20000`
  ).bind(...query.params).all<AuditLogRow>();

  const header = [
    'Data/Hora (UTC)',
    'Usuário',
    'Perfil',
    'Ação',
    'Entidade',
    'ID da Entidade',
    'Detalhes',
    'IP',
    'User-Agent',
  ];

  const lines = [header.map(csvCell).join(';')];

  for (const row of result.results) {
    const log = parseAuditRow(row);
    lines.push(
      [
        log.createdAt,
        log.usuarioNome,
        log.usuarioPerfil,
        log.acao,
        log.entidade,
        log.entidadeId || '',
        typeof log.detalhes === 'string' ? log.detalhes : log.detalhes ? JSON.stringify(log.detalhes) : '',
        log.ipAddress || '',
        log.userAgent || '',
      ]
        .map(csvCell)
        .join(';')
    );
  }

  const body = '\uFEFF' + lines.join('\r\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="auditoria-${hoje}.csv"`,
      'Cache-Control': 'no-store',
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
  // Hashes de token nunca são exibidos por inteiro na auditoria.
  const entidadeId =
    row.entidade === 'session' && row.entidade_id
      ? `${row.entidade_id.slice(0, 8)}…`
      : row.entidade_id;

  return {
    id: row.id,
    usuarioId: row.usuario_id,
    usuarioNome: row.usuario_nome,
    usuarioPerfil: row.usuario_perfil,
    acao: row.acao,
    entidade: row.entidade,
    entidadeId,
    detalhes: parseAuditDetails(row.detalhes),
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: row.created_at,
  };
}
