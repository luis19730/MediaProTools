export interface AuditQuery {
  whereClause: string;
  params: (string | number)[];
  limit: number;
  offset: number;
}

/**
 * Monta a cláusula WHERE e os parâmetros da auditoria a partir da querystring.
 * Função pura para permitir testes sem D1.
 */
export function buildAuditQuery(
  url: URL,
  options: { defaultLimit?: number; maxLimit?: number } = {}
): AuditQuery {
  const searchParams = url.searchParams;
  const defaultLimit = options.defaultLimit ?? 100;
  const maxLimit = options.maxLimit ?? 500;
  const requestedLimit = parseInt(searchParams.get('limit') || String(defaultLimit), 10);
  const limit = Number.isFinite(requestedLimit)
    ? Math.min(Math.max(requestedLimit, 1), maxLimit)
    : defaultLimit;
  const requestedOffset = parseInt(searchParams.get('offset') || '0', 10);
  const offset = Number.isFinite(requestedOffset) && requestedOffset > 0 ? requestedOffset : 0;

  let whereClause = 'WHERE 1=1';
  const params: (string | number)[] = [];

  const usuarioId = searchParams.get('usuario_id');
  const acao = searchParams.get('acao');
  const entidade = searchParams.get('entidade');
  const entidadeId = searchParams.get('entidade_id');
  const dataInicio = searchParams.get('data_inicio');
  const dataFim = searchParams.get('data_fim');
  const busca = (searchParams.get('q') || searchParams.get('search') || '').trim();

  if (usuarioId) {
    whereClause += ` AND usuario_id = ?`;
    params.push(usuarioId);
  }
  if (acao) {
    whereClause += ` AND acao = ?`;
    params.push(acao);
  }
  if (entidade) {
    whereClause += ` AND entidade = ?`;
    params.push(entidade);
  }
  if (entidadeId) {
    whereClause += ` AND entidade_id = ?`;
    params.push(entidadeId);
  }
  if (dataInicio) {
    whereClause += ` AND created_at >= ?`;
    params.push(dataInicio);
  }
  if (dataFim) {
    whereClause += ` AND created_at <= ?`;
    params.push(dataFim + 'T23:59:59.999Z');
  }
  if (busca) {
    whereClause += ` AND (usuario_nome LIKE ? OR entidade_id LIKE ? OR detalhes LIKE ?)`;
    const like = `%${busca}%`;
    params.push(like, like, like);
  }

  return { whereClause, params, limit, offset };
}

/** Formata uma célula CSV, protegendo contra injeção de fórmula. */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** Converte o campo `detalhes` (JSON ou texto legado) em valor utilizável. */
export function parseAuditDetails(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}
