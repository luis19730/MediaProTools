import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';
import { DEFAULT_OMS_AEROMOVEIS } from '../../shared/omsAeromoveis';
import type { Demand, DemandStatus, DemandPriority, DemandType, DemandHistoryEventInput, UserRole } from '../../shared/types';
import { situacaoPrazo, todayIso } from '../../shared/deadlines';
import { isTerminalStatus } from '../../shared/heuristics';
import { pagination } from '../lib/http';
import { demandScope } from '../lib/scope';
import {
  appendHistoryEvent,
  describeDemandChanges,
  mergeHistoryEvent,
  sanitizeHistoryEvent,
} from '../lib/history';

const TERMINAL_STATUSES = `('Concluída', 'Arquivada')`;

export async function handleDemands(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/demands', '');
  const method = request.method;

  // GET /api/demands/export.csv - Exporta o resultado filtrado
  // (precisa vir antes da rota /:id)
  if (path === '/export.csv' && method === 'GET') {
    return await handleExportCsv(request, env, user);
  }

  // GET /api/demands - List all demands (with filters)
  if (path === '' && method === 'GET') {
    return await handleListDemands(request, env, user);
  }

  // POST /api/demands - Create new demand
  if (path === '' && method === 'POST') {
    return await handleCreateDemand(request, env, user);
  }

  // GET /api/demands/:id - Get single demand
  if (path.startsWith('/') && path.length > 1 && method === 'GET') {
    const id = path.slice(1);
    return await handleGetDemand(id, env, user);
  }

  // PUT /api/demands/:id - Update demand
  if (path.startsWith('/') && path.length > 1 && method === 'PUT') {
    const id = path.slice(1);
    return await handleUpdateDemand(id, request, env, user);
  }

  // DELETE /api/demands/:id - Delete demand (soft delete)
  if (path.startsWith('/') && path.length > 1 && method === 'DELETE') {
    const id = path.slice(1);
    return await handleDeleteDemand(id, request, env, user);
  }

  // POST /api/demands/:id/restore - Restore deleted demand
  if (path.startsWith('/') && path.endsWith('/restore') && method === 'POST') {
    const id = path.slice(1, -'/restore'.length);
    return await handleRestoreDemand(id, request, env, user);
  }

  return jsonResponse({ error: 'Rota de demandas não encontrada.' }, 404);
}

async function handleListDemands(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const query = buildDemandQuery(url, user);
  const hoje = todayIso();

  const countResult = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM demands ${query.whereClause}`
  ).bind(...query.params).first<{ total: number }>();

  const demandsResult = await env.DB.prepare(
    `SELECT * FROM demands ${query.whereClause} ORDER BY ${query.sortColumn} ${query.order} LIMIT ? OFFSET ?`
  ).bind(...query.params, query.limit, query.offset).all<DemandRow>();

  const demands = demandsResult.results.map((row) => {
    const demand = parseDemandRow(row);
    const prazo = situacaoPrazo(demand.status, demand.dataLimiteFatal, hoje);
    return {
      ...demand,
      situacaoPrazo: prazo.situacao,
      diasRestantes: prazo.diasRestantes,
      prazoRotulo: prazo.rotulo,
    };
  });

  // `data` mantém compatibilidade com o cliente React (que lê response.data),
  // enquanto `demands` é o nome usado internamente pela API.
  return jsonResponse({
    data: demands,
    demands,
    total: countResult?.total || 0,
    limit: query.limit,
    offset: query.offset,
    hoje,
  });
}

interface DemandQuery {
  whereClause: string;
  params: (string | number)[];
  limit: number;
  offset: number;
  sortColumn: string;
  order: 'ASC' | 'DESC';
}

function buildDemandQuery(
  url: URL,
  user: AuthUser,
  options: { defaultLimit?: number; maxLimit?: number } = {}
): DemandQuery {
  const searchParams = url.searchParams;
  const { limit, offset } = pagination(url, options.defaultLimit ?? 50, options.maxLimit ?? 200);
  const hoje = todayIso();

  let whereClause = 'WHERE 1=1';
  const params: (string | number)[] = [];

  const includeDeleted = searchParams.get('include_deleted') === 'true';
  if (!includeDeleted) {
    whereClause += ' AND deleted_at IS NULL';
  }

  const status = searchParams.get('status');
  if (status) {
    whereClause += ' AND status = ?';
    params.push(status);
  }

  // Grupos de status usados pelos cards do painel.
  const grupo = searchParams.get('grupo');
  if (grupo === 'abertas') {
    whereClause += ` AND status NOT IN ${TERMINAL_STATUSES}`;
  } else if (grupo === 'aguardando') {
    whereClause += ` AND status IN ('Aguardando minuta', 'Em revisão')`;
  } else if (grupo === 'concluidas') {
    whereClause += ` AND status IN ${TERMINAL_STATUSES}`;
  }

  const tipo = searchParams.get('tipo');
  if (tipo) {
    whereClause += ' AND tipo = ?';
    params.push(tipo);
  }

  const prioridade = searchParams.get('prioridade');
  if (prioridade) {
    whereClause += ' AND prioridade = ?';
    params.push(prioridade);
  }

  const omOrigemId = searchParams.get('om_origem_id');
  if (omOrigemId) {
    whereClause += ' AND om_origem_id = ?';
    params.push(omOrigemId);
  }

  const omOrigemNome = searchParams.get('om_origem_nome');
  if (omOrigemNome) {
    whereClause += ' AND om_origem_nome = ?';
    params.push(omOrigemNome);
  }

  const responsavelInterno = searchParams.get('responsavel_interno');
  if (responsavelInterno) {
    whereClause += ' AND responsavel_interno LIKE ?';
    params.push(`%${responsavelInterno}%`);
  }

  // `q` é o nome curto usado pela UI; `search` é mantido por compatibilidade.
  const search = searchParams.get('search') || searchParams.get('q');
  if (search) {
    whereClause += ` AND (protocolo_nup LIKE ? OR assunto LIKE ? OR resumo LIKE ? OR orgao_demandante LIKE ? OR responsavel_interno LIKE ?)`;
    const term = `%${search}%`;
    params.push(term, term, term, term, term);
  }

  // Faixa de prazo (calculada no fuso de Brasília, nunca no cliente).
  const prazo = searchParams.get('prazo');
  if (prazo === 'vencidas') {
    whereClause += ` AND status NOT IN ${TERMINAL_STATUSES} AND data_limite_fatal IS NOT NULL AND date(data_limite_fatal) < date(?)`;
    params.push(hoje);
  } else if (prazo === 'hoje') {
    whereClause += ` AND status NOT IN ${TERMINAL_STATUSES} AND date(data_limite_fatal) = date(?)`;
    params.push(hoje);
  } else if (prazo === '48h') {
    whereClause += ` AND status NOT IN ${TERMINAL_STATUSES} AND date(data_limite_fatal) BETWEEN date(?) AND date(?, '+2 days')`;
    params.push(hoje);
  } else if (prazo === '7d') {
    whereClause += ` AND status NOT IN ${TERMINAL_STATUSES} AND date(data_limite_fatal) BETWEEN date(?) AND date(?, '+7 days')`;
    params.push(hoje);
  } else if (prazo === 'sem_prazo') {
    whereClause += ` AND status NOT IN ${TERMINAL_STATUSES} AND data_limite_fatal IS NULL`;
  }

  // Consulta permission: só enxerga as próprias demandas (ou as que criou).
  const scope = demandScope(user);
  whereClause += scope.clause;
  params.push(...scope.params);

  const validSortColumns = ['created_at', 'updated_at', 'data_limite_fatal', 'prioridade', 'status', 'protocolo_nup'];
  const requestedSort = searchParams.get('sort') || 'updated_at';
  const sortColumn = validSortColumns.includes(requestedSort) ? requestedSort : 'updated_at';
  const order: 'ASC' | 'DESC' = (searchParams.get('order') || 'DESC').toUpperCase() === 'ASC' ? 'ASC' : 'DESC';

  return { whereClause, params, limit, offset, sortColumn, order };
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Evita injeção de fórmula ao abrir no Excel/LibreOffice.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function handleExportCsv(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const query = buildDemandQuery(url, user, { defaultLimit: 10_000, maxLimit: 10_000 });
  const hoje = todayIso();

  const result = await env.DB.prepare(
    `SELECT * FROM demands ${query.whereClause} ORDER BY ${query.sortColumn} ${query.order} LIMIT ?`
  ).bind(...query.params, query.limit).all<DemandRow>();

  const header = [
    'Protocolo/NUP',
    'Tipo',
    'Status',
    'Prioridade',
    'OM de Origem',
    'Órgão Demandante',
    'Assunto',
    'Responsável',
    'Entrada',
    'Prazo de Revisão',
    'Prazo Fatal',
    'Dias Restantes',
    'Situação do Prazo',
    'Destinatário Final',
    'Atualizado em',
  ];

  const lines = [header.map(csvCell).join(';')];

  for (const row of result.results) {
    const demand = parseDemandRow(row);
    const prazo = situacaoPrazo(demand.status, demand.dataLimiteFatal, hoje);
    lines.push(
      [
        demand.protocoloNup,
        demand.tipo,
        demand.status,
        demand.prioridade,
        demand.omOrigemNome,
        demand.orgaoDemandante,
        demand.assunto,
        demand.responsavelInterno,
        demand.dataEntrada,
        demand.prazoInternoRevisao || '',
        demand.dataLimiteFatal || '',
        prazo.diasRestantes ?? '',
        prazo.rotulo,
        demand.destinatarioFinal,
        demand.atualizadoEm,
      ]
        .map(csvCell)
        .join(';')
    );
  }

  const body = '\uFEFF' + lines.join('\r\n');

  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="demandas-${hoje}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}

async function handleCreateDemand(request: Request, env: Env, user: AuthUser): Promise<Response> {
  let body: Partial<Demand>;
  try {
    body = (await request.json()) as Partial<Demand>;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  // Validate required fields
  if (typeof body.protocoloNup !== 'string' || !body.protocoloNup.trim() || typeof body.assunto !== 'string' || !body.assunto.trim()) {
    return jsonResponse({ error: 'Protocolo/NUP e Assunto são obrigatórios.' }, 400);
  }

  const validTipos: DemandType[] = ['Jurídica', 'Administrativa'];
  const validStatus: DemandStatus[] = ['Nova', 'Em análise', 'Aguardando minuta', 'Em revisão', 'Respondida', 'Concluída', 'Arquivada'];
  const validPrioridades: DemandPriority[] = ['Baixa', 'Média', 'Alta', 'Urgente'];
  if (body.tipo && !validTipos.includes(body.tipo)) {
    return jsonResponse({ error: 'Tipo de demanda inválido.' }, 400);
  }
  if (body.status && !validStatus.includes(body.status)) {
    return jsonResponse({ error: 'Status de demanda inválido.' }, 400);
  }
  if (body.prioridade && !validPrioridades.includes(body.prioridade)) {
    return jsonResponse({ error: 'Prioridade inválida.' }, 400);
  }

  // Check for duplicate protocolo
  const existing = await env.DB.prepare(
    `SELECT id FROM demands WHERE protocolo_nup = ? AND deleted_at IS NULL`
  ).bind(body.protocoloNup.trim()).first();
  if (existing) {
    return jsonResponse({ error: 'Já existe uma demanda com este Protocolo/NUP.' }, 409);
  }

  const id = `dem-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  const demand: Demand = {
    id,
    protocoloNup: body.protocoloNup.trim(),
    tipo: body.tipo || 'Jurídica',
    status: body.status || 'Nova',
    prioridade: body.prioridade || 'Média',
    omOrigemId: body.omOrigemId || undefined,
    omOrigemNome: body.omOrigemNome || '',
    orgaoDemandante: body.orgaoDemandante || '',
    assunto: body.assunto.trim(),
    resumo: body.resumo || '',
    responsavelInterno: body.responsavelInterno || user.nome,
    destinatarioFinal: body.destinatarioFinal || '',
    dataEntrada: body.dataEntrada || todayIso(),
    prazoInternoRevisao: body.prazoInternoRevisao || undefined,
    dataLimiteFatal: body.dataLimiteFatal || undefined,
    partesEnvolvidas: body.partesEnvolvidas || [],
    anexos: body.anexos || [],
    linksDrive: body.linksDrive || [],
    minutas: body.minutas || [],
    historico: [{
      id: `hist-${Date.now()}`,
      dataHora: now,
      usuario: user.nome,
      perfil: user.perfil as UserRole,
      acao: 'Demanda cadastrada',
      detalhe: `Status inicial: ${body.status || 'Nova'} | OM: ${body.omOrigemNome || 'Não informada'}`,
    }],
    iaMetadata: body.iaMetadata,
    ...(body.status && isTerminalStatus(body.status) ? { concluidoEm: now } : {}),
    atualizadoEm: now,
  };

  await env.DB.prepare(
    `INSERT INTO demands (
      id, protocolo_nup, tipo, status, prioridade, om_origem_id, om_origem_nome,
      orgao_demandante, assunto, resumo, responsavel_interno, destinatario_final,
      data_entrada, prazo_interno_revisao, data_limite_fatal,
      partes_envolvidas, anexos, links_drive, minutas, historico, ia_metadata,
      concluido_em, created_at, updated_at, created_by, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    demand.protocoloNup,
    demand.tipo,
    demand.status,
    demand.prioridade,
    demand.omOrigemId ?? null,
    demand.omOrigemNome,
    demand.orgaoDemandante,
    demand.assunto,
    demand.resumo,
    demand.responsavelInterno,
    demand.destinatarioFinal,
    demand.dataEntrada,
    demand.prazoInternoRevisao ?? null,
    demand.dataLimiteFatal ?? null,
    JSON.stringify(demand.partesEnvolvidas),
    JSON.stringify(demand.anexos),
    JSON.stringify(demand.linksDrive),
    JSON.stringify(demand.minutas),
    JSON.stringify(demand.historico),
    JSON.stringify(demand.iaMetadata || null),
    demand.concluidoEm ?? null,
    now,
    now,
    user.id,
    user.id
  ).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'CREATE_DEMAND',
    entidade: 'demand',
    entidade_id: id,
    detalhes: JSON.stringify({ protocolo: demand.protocoloNup, assunto: demand.assunto }),
  }, request);

  return jsonResponse({ demand }, 201);
}

async function handleGetDemand(id: string, env: Env, user: AuthUser): Promise<Response> {
  const row = await env.DB.prepare(
    `SELECT * FROM demands WHERE id = ?`
  ).bind(id).first<DemandRow>();

  if (!row) {
    return jsonResponse({ error: 'Demanda não encontrada.' }, 404);
  }

  // Demands excluídas só podem ser abertas por Gestor / Chefia (necessário para restauração).
  if (row.deleted_at && user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Demanda não encontrada.' }, 404);
  }

  // Check permission for Consulta users
  if (user.perfil === 'Consulta' && row.responsavel_interno !== user.nome && row.created_by !== user.id) {
    return jsonResponse({ error: 'Acesso negado.' }, 403);
  }

  const demand = parseDemandRow(row);
  return jsonResponse({ demand });
}

async function handleUpdateDemand(id: string, request: Request, env: Env, user: AuthUser): Promise<Response> {
  // Check if user can edit
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para editar.' }, 403);
  }

  const existingRow = await env.DB.prepare(
    `SELECT * FROM demands WHERE id = ?`
  ).bind(id).first<DemandRow>();

  if (!existingRow) {
    return jsonResponse({ error: 'Demanda não encontrada.' }, 404);
  }

  if (existingRow.deleted_at) {
    return jsonResponse({ error: 'Não é possível editar uma demanda excluída. Restaure primeiro.' }, 400);
  }

  let body: Partial<Demand> & { eventoHistorico?: DemandHistoryEventInput };
  try {
    body = (await request.json()) as Partial<Demand> & { eventoHistorico?: DemandHistoryEventInput };
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  // Validate required fields
  if (body.protocoloNup !== undefined && (typeof body.protocoloNup !== 'string' || !body.protocoloNup.trim())) {
    return jsonResponse({ error: 'Protocolo/NUP não pode ser vazio.' }, 400);
  }
  if (body.assunto !== undefined && (typeof body.assunto !== 'string' || !body.assunto.trim())) {
    return jsonResponse({ error: 'Assunto não pode ser vazio.' }, 400);
  }

  const validTipos: DemandType[] = ['Jurídica', 'Administrativa'];
  const validStatus: DemandStatus[] = ['Nova', 'Em análise', 'Aguardando minuta', 'Em revisão', 'Respondida', 'Concluída', 'Arquivada'];
  const validPrioridades: DemandPriority[] = ['Baixa', 'Média', 'Alta', 'Urgente'];
  if (body.tipo !== undefined && !validTipos.includes(body.tipo)) {
    return jsonResponse({ error: 'Tipo de demanda inválido.' }, 400);
  }
  if (body.status !== undefined && !validStatus.includes(body.status)) {
    return jsonResponse({ error: 'Status de demanda inválido.' }, 400);
  }
  if (body.prioridade !== undefined && !validPrioridades.includes(body.prioridade)) {
    return jsonResponse({ error: 'Prioridade inválida.' }, 400);
  }

  // Check duplicate protocolo (excluding current)
  if (body.protocoloNup && body.protocoloNup !== existingRow.protocolo_nup) {
    const dup = await env.DB.prepare(
      `SELECT id FROM demands WHERE protocolo_nup = ? AND id != ? AND deleted_at IS NULL`
    ).bind(body.protocoloNup.trim(), id).first();
    if (dup) {
      return jsonResponse({ error: 'Já existe outra demanda com este Protocolo/NUP.' }, 409);
    }
  }

  // Merge with existing
  const existing = parseDemandRow(existingRow);
  const { eventoHistorico, ...demandPatch } = body;
  const updated: Demand = {
    ...existing,
    ...demandPatch,
    id: existing.id,
    protocoloNup: (body.protocoloNup ?? existing.protocoloNup).trim(),
    tipo: body.tipo ?? existing.tipo,
    status: body.status ?? existing.status,
    prioridade: body.prioridade ?? existing.prioridade,
    omOrigemId: body.omOrigemId ?? existing.omOrigemId ?? undefined,
    omOrigemNome: body.omOrigemNome ?? existing.omOrigemNome ?? '',
    orgaoDemandante: body.orgaoDemandante ?? existing.orgaoDemandante ?? '',
    assunto: (body.assunto ?? existing.assunto).trim(),
    resumo: body.resumo ?? existing.resumo ?? '',
    responsavelInterno: body.responsavelInterno ?? existing.responsavelInterno,
    destinatarioFinal: body.destinatarioFinal ?? existing.destinatarioFinal ?? '',
    dataEntrada: body.dataEntrada ?? existing.dataEntrada,
    prazoInternoRevisao: body.prazoInternoRevisao ?? existing.prazoInternoRevisao ?? undefined,
    dataLimiteFatal: body.dataLimiteFatal ?? existing.dataLimiteFatal ?? undefined,
    partesEnvolvidas: Array.isArray(body.partesEnvolvidas) ? body.partesEnvolvidas : existing.partesEnvolvidas,
    anexos: Array.isArray(body.anexos) ? body.anexos : existing.anexos,
    linksDrive: Array.isArray(body.linksDrive) ? body.linksDrive : existing.linksDrive,
    minutas: Array.isArray(body.minutas) ? body.minutas : existing.minutas,
    atualizadoEm: new Date().toISOString(),
    historico: existing.historico,
  };

  // Data de conclusão explícita: grava na transição para status terminal e
  // preserva a original; reabrir a demanda limpa o campo.
  if (isTerminalStatus(updated.status)) {
    updated.concluidoEm = existing.concluidoEm ?? updated.atualizadoEm;
  } else {
    updated.concluidoEm = undefined;
  }

  const explicitEvent = sanitizeHistoryEvent(eventoHistorico);
  const diffEvent = describeDemandChanges(existing, updated);
  const historyEvent = mergeHistoryEvent(explicitEvent, diffEvent);
  if (explicitEvent || diffEvent.detalhe) {
    updated.historico = appendHistoryEvent(
      existing.historico,
      historyEvent,
      { nome: user.nome, perfil: user.perfil as UserRole },
      updated.atualizadoEm
    );
  }

  // Restrict status changes for non-Gestor
  if (user.perfil !== 'Gestor / Chefia' && body.status && (body.status === 'Concluída' || body.status === 'Arquivada')) {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode marcar como Concluída ou Arquivada.' }, 403);
  }

  await env.DB.prepare(
    `UPDATE demands SET
      protocolo_nup = ?, tipo = ?, status = ?, prioridade = ?, om_origem_id = ?,
      om_origem_nome = ?, orgao_demandante = ?, assunto = ?, resumo = ?,
      responsavel_interno = ?, destinatario_final = ?, data_entrada = ?,
      prazo_interno_revisao = ?, data_limite_fatal = ?,
      partes_envolvidas = ?, anexos = ?, links_drive = ?, minutas = ?,
      historico = ?, ia_metadata = ?, concluido_em = ?, updated_at = ?, updated_by = ?
    WHERE id = ?`
  ).bind(
    updated.protocoloNup,
    updated.tipo,
    updated.status,
    updated.prioridade,
    updated.omOrigemId ?? null,
    updated.omOrigemNome,
    updated.orgaoDemandante,
    updated.assunto,
    updated.resumo,
    updated.responsavelInterno,
    updated.destinatarioFinal,
    updated.dataEntrada,
    updated.prazoInternoRevisao ?? null,
    updated.dataLimiteFatal ?? null,
    JSON.stringify(updated.partesEnvolvidas),
    JSON.stringify(updated.anexos),
    JSON.stringify(updated.linksDrive),
    JSON.stringify(updated.minutas),
    JSON.stringify(updated.historico),
    JSON.stringify(updated.iaMetadata || null),
    updated.concluidoEm ?? null,
    updated.atualizadoEm,
    user.id,
    id
  ).run();

  // Ao encerrar, os alertas de prazo daquela demanda deixam de ser pendentes.
  if (isTerminalStatus(updated.status)) {
    await env.DB.prepare(
      `UPDATE notifications SET lida = 1 WHERE demanda_id = ? AND lida = 0`
    )
      .bind(id)
      .run();
  }

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'UPDATE_DEMAND',
    entidade: 'demand',
    entidade_id: id,
    detalhes: JSON.stringify({
      protocolo: updated.protocoloNup,
      acao: historyEvent.acao,
      fields: Object.keys(body).filter((key) => key !== 'eventoHistorico'),
    }),
  }, request);

  return jsonResponse({ demand: updated });
}

async function handleDeleteDemand(id: string, request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode excluir demandas.' }, 403);
  }

  const existingRow = await env.DB.prepare(
    `SELECT * FROM demands WHERE id = ?`
  ).bind(id).first<DemandRow>();

  if (!existingRow) {
    return jsonResponse({ error: 'Demanda não encontrada.' }, 404);
  }

  if (existingRow.deleted_at) {
    return jsonResponse({ error: 'Demanda já está excluída.' }, 400);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE demands SET deleted_at = ?, updated_at = ?, updated_by = ? WHERE id = ?`
  ).bind(now, now, user.id, id).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'DELETE_DEMAND',
    entidade: 'demand',
    entidade_id: id,
    detalhes: JSON.stringify({ protocolo: existingRow.protocolo_nup }),
  }, request);

  return jsonResponse({ ok: true, message: 'Demanda excluída (soft delete).' });
}

async function handleRestoreDemand(id: string, request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode restaurar demandas.' }, 403);
  }

  const existingRow = await env.DB.prepare(
    `SELECT * FROM demands WHERE id = ?`
  ).bind(id).first<DemandRow>();

  if (!existingRow) {
    return jsonResponse({ error: 'Demanda não encontrada.' }, 404);
  }

  if (!existingRow.deleted_at) {
    return jsonResponse({ error: 'Demanda não está excluída.' }, 400);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE demands SET deleted_at = NULL, updated_at = ?, updated_by = ? WHERE id = ?`
  ).bind(now, user.id, id).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'RESTORE_DEMAND',
    entidade: 'demand',
    entidade_id: id,
    detalhes: JSON.stringify({ protocolo: existingRow.protocolo_nup }),
  }, request);

  return jsonResponse({ ok: true, message: 'Demanda restaurada com sucesso.' });
}

// Helper types and functions
interface DemandRow {
  id: string;
  protocolo_nup: string;
  tipo: DemandType;
  status: DemandStatus;
  prioridade: DemandPriority;
  om_origem_id: string | null;
  om_origem_nome: string;
  orgao_demandante: string;
  assunto: string;
  resumo: string | null;
  responsavel_interno: string;
  destinatario_final: string;
  data_entrada: string;
  prazo_interno_revisao: string | null;
  data_limite_fatal: string | null;
  partes_envolvidas: string;
  anexos: string;
  links_drive: string;
  minutas: string;
  historico: string;
  ia_metadata: string | null;
  concluido_em: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string | null;
}

function parseDemandRow(row: DemandRow): Demand {
  return {
    id: row.id,
    protocoloNup: row.protocolo_nup,
    tipo: row.tipo,
    status: row.status,
    prioridade: row.prioridade,
    omOrigemId: row.om_origem_id || undefined,
    omOrigemNome: row.om_origem_nome,
    orgaoDemandante: row.orgao_demandante,
    assunto: row.assunto,
    resumo: row.resumo || '',
    responsavelInterno: row.responsavel_interno,
    destinatarioFinal: row.destinatario_final,
    dataEntrada: row.data_entrada,
    prazoInternoRevisao: row.prazo_interno_revisao ?? undefined,
    dataLimiteFatal: row.data_limite_fatal ?? undefined,
    partesEnvolvidas: JSON.parse(row.partes_envolvidas || '[]'),
    anexos: JSON.parse(row.anexos || '[]'),
    linksDrive: JSON.parse(row.links_drive || '[]'),
    minutas: JSON.parse(row.minutas || '[]'),
    historico: JSON.parse(row.historico || '[]'),
    iaMetadata: row.ia_metadata ? JSON.parse(row.ia_metadata) : undefined,
    concluidoEm: row.concluido_em ?? undefined,
    atualizadoEm: row.updated_at,
  };
}

async function logAudit(env: Env, data: {
  usuario_id: string;
  usuario_nome: string;
  usuario_perfil: string;
  acao: string;
  entidade: string;
  entidade_id?: string;
  detalhes?: string;
}, request?: Request): Promise<void> {
  try {
    const ip = request?.headers.get('CF-Connecting-IP') ?? null;
    const ua = request?.headers.get('User-Agent')?.slice(0, 512) ?? null;
    await env.DB.prepare(
      `INSERT INTO audit_log (id, usuario_id, usuario_nome, usuario_perfil, acao, entidade, entidade_id, detalhes, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(),
      data.usuario_id,
      data.usuario_nome,
      data.usuario_perfil,
      data.acao,
      data.entidade,
      data.entidade_id || null,
      data.detalhes || null,
      ip,
      ua
    ).run();
  } catch (err) {
    console.error('Audit log error:', err);
  }
}