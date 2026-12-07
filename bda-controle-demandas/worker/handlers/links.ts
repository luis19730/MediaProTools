import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';

type EntityType = 'demand' | 'attachment' | 'party' | 'user' | 'external';

interface LinkRow {
  id: string;
  demand_id: string;
  tipo_vinculo: string;
  origem_tipo: EntityType;
  origem_id: string;
  origem_label: string;
  destino_tipo: EntityType;
  destino_id: string;
  destino_label: string;
  descricao: string | null;
  responsavel_id: string | null;
  responsavel_nome: string | null;
  created_at: string;
  created_by: string | null;
  updated_at: string;
  updated_by: string | null;
}

interface DemandRow {
  id: string;
  protocolo_nup: string;
  assunto: string;
  anexos: string;
  partes_envolvidas: string;
}

interface EntityRef {
  tipo: EntityType;
  id: string;
  label: string;
}

const ENTITY_TYPES: EntityType[] = ['demand', 'attachment', 'party', 'user', 'external'];
const MAX_LABEL = 200;
const MAX_DESCRIPTION = 2000;
const MAX_TIPO = 100;

export async function handleLinks(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/links', '');
  const method = request.method;

  if (path === '' && method === 'GET') {
    return await listLinks(url, env, user);
  }

  if (path === '' && method === 'POST') {
    return await createLink(request, env, user);
  }

  if (path.startsWith('/') && path.length > 1 && method === 'PUT') {
    return await updateLink(path.slice(1), request, env, user);
  }

  if (path.startsWith('/') && path.length > 1 && method === 'DELETE') {
    return await deleteLink(path.slice(1), env, user);
  }

  return jsonResponse({ error: 'Rota de vínculos não encontrada.' }, 404);
}

async function listLinks(url: URL, env: Env, user: AuthUser): Promise<Response> {
  const demandId = (url.searchParams.get('demand_id') || '').trim();
  const tipoVinculo = (url.searchParams.get('tipo_vinculo') || '').trim();
  const responsavelId = (url.searchParams.get('responsavel_id') || '').trim();
  const search = (url.searchParams.get('q') || '').trim();
  const limit = clampInt(url.searchParams.get('limit'), 1, 500, 200);
  const offset = clampInt(url.searchParams.get('offset'), 0, 100000, 0);

  const conditions: string[] = [];
  const params: (string | number)[] = [];

  if (demandId) {
    conditions.push(
      `(demand_id = ? OR (origem_tipo = 'demand' AND origem_id = ?) OR (destino_tipo = 'demand' AND destino_id = ?))`
    );
    params.push(demandId, demandId, demandId);
  } else if (user.perfil !== 'Gestor / Chefia') {
    conditions.push(
      `demand_id IN (SELECT id FROM demands WHERE created_by = ? OR responsavel_interno = ?)`
    );
    params.push(user.id, user.nome);
  }

  if (tipoVinculo) {
    conditions.push(`tipo_vinculo = ?`);
    params.push(tipoVinculo);
  }

  if (responsavelId) {
    conditions.push(`responsavel_id = ?`);
    params.push(responsavelId);
  }

  if (search) {
    conditions.push(
      `(origem_label LIKE ? OR destino_label LIKE ? OR descricao LIKE ? OR tipo_vinculo LIKE ? OR responsavel_nome LIKE ?)`
    );
    const term = `%${search}%`;
    params.push(term, term, term, term, term);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const count = await env.DB.prepare(
    `SELECT COUNT(*) as total FROM document_links ${where}`
  ).bind(...params).first<{ total: number }>();

  const result = await env.DB.prepare(
    `SELECT * FROM document_links ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).bind(...params, limit, offset).all<LinkRow>();

  const links = result.results.map(parseLinkRow);

  return jsonResponse({
    data: links,
    links,
    total: count?.total || 0,
    limit,
    offset,
  });
}

async function createLink(request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para criar vínculos.' }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  const demandId = cleanText(body.demandId, 120);
  if (!demandId) {
    return jsonResponse({ error: 'Processo (demandId) é obrigatório.' }, 400);
  }

  const demand = await env.DB.prepare(
    `SELECT id, protocolo_nup, assunto, anexos, partes_envolvidas FROM demands WHERE id = ? AND deleted_at IS NULL`
  ).bind(demandId).first<DemandRow>();

  if (!demand) {
    return jsonResponse({ error: 'Processo não encontrado ou excluído.' }, 404);
  }

  const tipoVinculo = cleanText(body.tipoVinculo, MAX_TIPO) || 'Vínculo';
  const origem = normalizeEntity(body.origem);
  const destino = normalizeEntity(body.destino);

  if (!origem || !destino) {
    return jsonResponse({ error: 'Origem e destino são obrigatórios e devem ter tipo, identificador e rótulo válidos.' }, 400);
  }

  if (origem.tipo === destino.tipo && origem.id === destino.id && origem.tipo !== 'external') {
    return jsonResponse({ error: 'Origem e destino não podem ser o mesmo item.' }, 400);
  }

  const origemOk = await validateEntity(env, demand, origem);
  if (!origemOk) {
    return jsonResponse({ error: 'A origem informada não pertence a este processo ou não existe.' }, 400);
  }

  const destinoOk = await validateEntity(env, demand, destino);
  if (!destinoOk) {
    return jsonResponse({ error: 'O destino informado não pertence a este processo ou não existe.' }, 400);
  }

  const responsible = await resolveResponsible(env, body, null, null);
  if (responsible.error) {
    return jsonResponse({ error: responsible.error }, 400);
  }

  const duplicate = await env.DB.prepare(
    `SELECT id FROM document_links
     WHERE demand_id = ? AND tipo_vinculo = ?
       AND origem_tipo = ? AND origem_id = ?
       AND destino_tipo = ? AND destino_id = ?`
  ).bind(
    demandId,
    tipoVinculo,
    origem.tipo,
    origem.id,
    destino.tipo,
    destino.id
  ).first();

  if (duplicate) {
    return jsonResponse({ error: 'Já existe um vínculo idêntico para este processo.' }, 409);
  }

  const id = `link-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const descricao = cleanText(body.descricao, MAX_DESCRIPTION) || null;

  await env.DB.prepare(
    `INSERT INTO document_links (
      id, demand_id, tipo_vinculo,
      origem_tipo, origem_id, origem_label,
      destino_tipo, destino_id, destino_label,
      descricao, responsavel_id, responsavel_nome,
      created_at, created_by, updated_at, updated_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    demandId,
    tipoVinculo,
    origem.tipo,
    origem.id,
    origem.label,
    destino.tipo,
    destino.id,
    destino.label,
    descricao,
    responsible.id,
    responsible.nome,
    now,
    user.id,
    now,
    user.id
  ).run();

  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'CREATE_LINK',
    entidade: 'document_link',
    entidade_id: id,
    detalhes: JSON.stringify({ demandId, tipoVinculo, origem, destino }),
  });

  const created = await env.DB.prepare(
    `SELECT * FROM document_links WHERE id = ?`
  ).bind(id).first<LinkRow>();

  return jsonResponse({ link: created ? parseLinkRow(created) : null }, 201);
}

async function updateLink(
  id: string,
  request: Request,
  env: Env,
  user: AuthUser
): Promise<Response> {
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para editar vínculos.' }, 403);
  }

  const existing = await env.DB.prepare(
    `SELECT * FROM document_links WHERE id = ?`
  ).bind(id).first<LinkRow>();

  if (!existing) {
    return jsonResponse({ error: 'Vínculo não encontrado.' }, 404);
  }

  const demand = await env.DB.prepare(
    `SELECT id, protocolo_nup, assunto, anexos, partes_envolvidas FROM demands WHERE id = ?`
  ).bind(existing.demand_id).first<DemandRow>();

  if (!demand) {
    return jsonResponse({ error: 'Processo do vínculo não encontrado.' }, 404);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  const tipoVinculo = body.tipoVinculo !== undefined
    ? (cleanText(body.tipoVinculo, MAX_TIPO) || 'Vínculo')
    : existing.tipo_vinculo;

  const origem = body.origem !== undefined
    ? normalizeEntity(body.origem)
    : { tipo: existing.origem_tipo, id: existing.origem_id, label: existing.origem_label };

  const destino = body.destino !== undefined
    ? normalizeEntity(body.destino)
    : { tipo: existing.destino_tipo, id: existing.destino_id, label: existing.destino_label };

  if (!origem || !destino) {
    return jsonResponse({ error: 'Origem e destino inválidos.' }, 400);
  }

  if (origem.tipo === destino.tipo && origem.id === destino.id && origem.tipo !== 'external') {
    return jsonResponse({ error: 'Origem e destino não podem ser o mesmo item.' }, 400);
  }

  if (body.origem !== undefined && !(await validateEntity(env, demand, origem))) {
    return jsonResponse({ error: 'A origem informada não pertence a este processo ou não existe.' }, 400);
  }

  if (body.destino !== undefined && !(await validateEntity(env, demand, destino))) {
    return jsonResponse({ error: 'O destino informado não pertence a este processo ou não existe.' }, 400);
  }

  const responsible = await resolveResponsible(
    env,
    body,
    existing.responsavel_id,
    existing.responsavel_nome
  );
  if (responsible.error) {
    return jsonResponse({ error: responsible.error }, 400);
  }

  const descricao = body.descricao !== undefined
    ? (cleanText(body.descricao, MAX_DESCRIPTION) || null)
    : existing.descricao;

  const now = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE document_links SET
      tipo_vinculo = ?, origem_tipo = ?, origem_id = ?, origem_label = ?,
      destino_tipo = ?, destino_id = ?, destino_label = ?,
      descricao = ?, responsavel_id = ?, responsavel_nome = ?,
      updated_at = ?, updated_by = ?
    WHERE id = ?`
  ).bind(
    tipoVinculo,
    origem.tipo,
    origem.id,
    origem.label,
    destino.tipo,
    destino.id,
    destino.label,
    descricao,
    responsible.id,
    responsible.nome,
    now,
    user.id,
    id
  ).run();

  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'UPDATE_LINK',
    entidade: 'document_link',
    entidade_id: id,
    detalhes: JSON.stringify({ fields: Object.keys(body) }),
  });

  const updated = await env.DB.prepare(
    `SELECT * FROM document_links WHERE id = ?`
  ).bind(id).first<LinkRow>();

  return jsonResponse({ link: updated ? parseLinkRow(updated) : null });
}

async function deleteLink(id: string, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para excluir vínculos.' }, 403);
  }

  const existing = await env.DB.prepare(
    `SELECT * FROM document_links WHERE id = ?`
  ).bind(id).first<LinkRow>();

  if (!existing) {
    return jsonResponse({ error: 'Vínculo não encontrado.' }, 404);
  }

  await env.DB.prepare(`DELETE FROM document_links WHERE id = ?`).bind(id).run();

  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'DELETE_LINK',
    entidade: 'document_link',
    entidade_id: id,
    detalhes: JSON.stringify({
      demandId: existing.demand_id,
      tipoVinculo: existing.tipo_vinculo,
      origem: existing.origem_label,
      destino: existing.destino_label,
    }),
  });

  return jsonResponse({ ok: true, message: 'Vínculo excluído com sucesso.' });
}

function parseLinkRow(row: LinkRow) {
  return {
    id: row.id,
    demandId: row.demand_id,
    tipoVinculo: row.tipo_vinculo,
    origem: {
      tipo: row.origem_tipo,
      id: row.origem_id,
      label: row.origem_label,
    },
    destino: {
      tipo: row.destino_tipo,
      id: row.destino_id,
      label: row.destino_label,
    },
    descricao: row.descricao || '',
    responsavelId: row.responsavel_id || null,
    responsavelNome: row.responsavel_nome || '',
    createdAt: row.created_at,
    createdBy: row.created_by || null,
    updatedAt: row.updated_at,
  };
}

function normalizeEntity(input: unknown): EntityRef | null {
  if (!input || typeof input !== 'object') return null;

  const raw = input as Record<string, unknown>;
  const tipo = cleanText(raw.tipo, 30).toLowerCase() as EntityType;
  if (!ENTITY_TYPES.includes(tipo)) return null;

  const id = tipo === 'external' ? cleanText(raw.id, 200) : cleanText(raw.id, 200);
  const label = cleanText(raw.label, MAX_LABEL);

  if (tipo !== 'external' && !id) return null;
  if (!label) return null;

  return { tipo, id, label };
}

async function validateEntity(env: Env, demand: DemandRow, entity: EntityRef): Promise<boolean> {
  if (entity.tipo === 'external') return true;

  if (entity.tipo === 'demand') {
    const found = await env.DB.prepare(
      `SELECT id FROM demands WHERE id = ? AND deleted_at IS NULL`
    ).bind(entity.id).first();
    return !!found;
  }

  if (entity.tipo === 'user') {
    const found = await env.DB.prepare(
      `SELECT id FROM users WHERE id = ? AND ativo = 1`
    ).bind(entity.id).first();
    return !!found;
  }

  if (entity.tipo === 'attachment') {
    return (parseJsonArray(demand.anexos) as { id?: string }[]).some((item) => item?.id === entity.id);
  }

  if (entity.tipo === 'party') {
    return (parseJsonArray(demand.partes_envolvidas) as { id?: string }[]).some((item) => item?.id === entity.id);
  }

  return false;
}

async function resolveResponsible(
  env: Env,
  body: Record<string, unknown>,
  currentId: string | null,
  currentName: string | null
): Promise<{ id: string | null; nome: string | null; error?: string }> {
  if (body.responsavelId === undefined && body.responsavelNome === undefined) {
    return { id: currentId, nome: currentName };
  }

  const rawId = body.responsavelId === undefined ? currentId : cleanText(body.responsavelId, 120);
  const rawName = body.responsavelNome === undefined ? currentName : cleanText(body.responsavelNome, 120);

  if (rawId) {
    const user = await env.DB.prepare(
      `SELECT id, nome FROM users WHERE id = ? AND ativo = 1`
    ).bind(rawId).first<{ id: string; nome: string }>();

    if (!user) {
      return { id: null, nome: null, error: 'Responsável informado não encontrado ou inativo.' };
    }

    return { id: user.id, nome: user.nome };
  }

  return { id: null, nome: rawName || null };
}

function parseJsonArray(value: string | null | undefined): unknown[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function clampInt(value: string | null, min: number, max: number, fallback: number): number {
  const parsed = Number.parseInt(value || '', 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

async function logAudit(env: Env, data: {
  usuario_id: string;
  usuario_nome: string;
  usuario_perfil: string;
  acao: string;
  entidade: string;
  entidade_id?: string;
  detalhes?: string;
}): Promise<void> {
  try {
    await env.DB.prepare(
      `INSERT INTO audit_log (id, usuario_id, usuario_nome, usuario_perfil, acao, entidade, entidade_id, detalhes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      crypto.randomUUID(),
      data.usuario_id,
      data.usuario_nome,
      data.usuario_perfil,
      data.acao,
      data.entidade,
      data.entidade_id || null,
      data.detalhes || null
    ).run();
  } catch (err) {
    console.error('Audit log error:', err);
  }
}
