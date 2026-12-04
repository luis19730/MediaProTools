import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';
import { DEFAULT_OMS_AEROMOVEIS } from '../../shared/omsAeromoveis';
import type { OmRecord } from '../../shared/types';

export async function handleOms(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/oms', '');
  const method = request.method;

  // GET /api/oms - List all OMs
  if (path === '' && method === 'GET') {
    return await handleListOms(env, user);
  }

  // POST /api/oms - Create new OM (Gestor only)
  if (path === '' && method === 'POST') {
    return await handleCreateOm(request, env, user);
  }

  // PUT /api/oms/:id - Update OM (Gestor only)
  if (path.startsWith('/') && path.length > 1 && method === 'PUT') {
    const id = path.slice(1);
    return await handleUpdateOm(id, request, env, user);
  }

  // DELETE /api/oms/:id - Delete/deactivate OM (Gestor only)
  if (path.startsWith('/') && path.length > 1 && method === 'DELETE') {
    const id = path.slice(1);
    return await handleDeleteOm(id, env, user);
  }

  // GET /api/oms/:id/demands - Get demands for an OM
  if (path.startsWith('/') && path.endsWith('/demands') && method === 'GET') {
    const id = path.slice(1, -'/demands'.length);
    return await handleGetOmDemands(id, env, user);
  }

  return jsonResponse({ error: 'Rota de OM não encontrada.' }, 404);
}

async function handleListOms(env: Env, user: AuthUser): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT * FROM oms ORDER BY sigla ASC`
  ).all<OmRow>();

  const oms = result.results.map(row => parseOmRow(row));

  // If no OMs in database, seed with defaults
  if (oms.length === 0) {
    await seedDefaultOms(env, user);
    const seeded = await env.DB.prepare(`SELECT * FROM oms ORDER BY sigla ASC`).all<OmRow>();
    const seededOms = seeded.results.map(parseOmRow);
    return jsonResponse({ data: seededOms, oms: seededOms });
  }

  return jsonResponse({ data: oms, oms });
}

async function handleCreateOm(request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode cadastrar OM.' }, 403);
  }

  let body: Partial<OmRecord>;
  try {
    body = (await request.json()) as Partial<OmRecord>;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!body.sigla?.trim() || !body.nome?.trim()) {
    return jsonResponse({ error: 'Sigla e Nome são obrigatórios.' }, 400);
  }

  // Check duplicate sigla
  const existing = await env.DB.prepare(`SELECT id FROM oms WHERE sigla = ?`).bind(body.sigla.trim()).first();
  if (existing) {
    return jsonResponse({ error: 'Já existe uma OM com esta sigla.' }, 409);
  }

  const id = `om-${body.sigla.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO oms (id, sigla, nome, aliases, guarnicao, ativo, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    body.sigla.trim(),
    body.nome.trim(),
    JSON.stringify(body.aliases || []),
    body.guarnicao || null,
    body.ativo !== false ? 1 : 0,
    now,
    now
  ).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'CREATE_OM',
    entidade: 'om',
    entidade_id: id,
    detalhes: JSON.stringify({ sigla: body.sigla, nome: body.nome }),
  });

  return jsonResponse({ om: { id, ...body, ativo: body.ativo !== false } }, 201);
}

async function handleUpdateOm(id: string, request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode editar OM.' }, 403);
  }

  const existing = await env.DB.prepare(`SELECT * FROM oms WHERE id = ?`).bind(id).first<OmRow>();
  if (!existing) {
    return jsonResponse({ error: 'OM não encontrada.' }, 404);
  }

  let body: Partial<OmRecord>;
  try {
    body = (await request.json()) as Partial<OmRecord>;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  // Check duplicate sigla (excluding current)
  if (body.sigla && body.sigla !== existing.sigla) {
    const dup = await env.DB.prepare(`SELECT id FROM oms WHERE sigla = ? AND id != ?`).bind(body.sigla.trim(), id).first();
    if (dup) {
      return jsonResponse({ error: 'Já existe outra OM com esta sigla.' }, 409);
    }
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE oms SET
      sigla = ?, nome = ?, aliases = ?, guarnicao = ?, ativo = ?, updated_at = ?
    WHERE id = ?`
  ).bind(
    body.sigla || existing.sigla,
    body.nome || existing.nome,
    JSON.stringify(body.aliases || JSON.parse(existing.aliases)),
    body.guarnicao || existing.guarnicao,
    body.ativo !== undefined ? (body.ativo ? 1 : 0) : existing.ativo,
    now,
    id
  ).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'UPDATE_OM',
    entidade: 'om',
    entidade_id: id,
    detalhes: JSON.stringify({ fields: Object.keys(body) }),
  });

  return jsonResponse({ ok: true, message: 'OM atualizada com sucesso.' });
}

async function handleDeleteOm(id: string, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode excluir OM.' }, 403);
  }

  const existing = await env.DB.prepare(`SELECT * FROM oms WHERE id = ?`).bind(id).first<OmRow>();
  if (!existing) {
    return jsonResponse({ error: 'OM não encontrada.' }, 404);
  }

  // Check if OM has associated demands
  const demandsCount = await env.DB.prepare(
    `SELECT COUNT(*) as count FROM demands WHERE om_origem_id = ? AND deleted_at IS NULL`
  ).bind(id).first<{ count: number }>();

  if (demandsCount && demandsCount.count > 0) {
    // Soft delete - just deactivate
    await env.DB.prepare(`UPDATE oms SET ativo = 0, updated_at = ? WHERE id = ?`)
      .bind(new Date().toISOString(), id).run();
    return jsonResponse({
      ok: true,
      message: 'OM desativada (possui demandas vinculadas).',
      deactivated: true,
    });
  }

  // Hard delete if no demands
  await env.DB.prepare(`DELETE FROM oms WHERE id = ?`).bind(id).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'DELETE_OM',
    entidade: 'om',
    entidade_id: id,
    detalhes: JSON.stringify({ sigla: existing.sigla, nome: existing.nome }),
  });

  return jsonResponse({ ok: true, message: 'OM excluída permanentemente.' });
}

async function handleGetOmDemands(id: string, env: Env, user: AuthUser): Promise<Response> {
  const om = await env.DB.prepare(`SELECT * FROM oms WHERE id = ?`).bind(id).first<OmRow>();
  if (!om) {
    return jsonResponse({ error: 'OM não encontrada.' }, 404);
  }

  let whereClause = 'WHERE om_origem_id = ? AND deleted_at IS NULL';
  const params: (string | number)[] = [id];

  // Consulta permission
  if (user.perfil === 'Consulta') {
    whereClause += ` AND (responsavel_interno = ? OR created_by = ?)`;
    params.push(user.nome, user.id);
  }

  const result = await env.DB.prepare(
    `SELECT * FROM demands ${whereClause} ORDER BY updated_at DESC`
  ).bind(...params).all<DemandRow>();

  const demands = result.results.map(row => parseDemandRow(row));

  return jsonResponse({ om: parseOmRow(om), demands });
}

async function seedDefaultOms(env: Env, user: AuthUser): Promise<void> {
  const now = new Date().toISOString();
  for (const om of DEFAULT_OMS_AEROMOVEIS) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO oms (id, sigla, nome, aliases, guarnicao, ativo, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      om.id,
      om.sigla,
      om.nome,
      JSON.stringify(om.aliases),
      om.guarnicao || null,
      om.ativo ? 1 : 0,
      now,
      now
    ).run();
  }
}

// Helper types and functions
interface OmRow {
  id: string;
  sigla: string;
  nome: string;
  aliases: string;
  guarnicao: string | null;
  ativo: number;
  created_at: string;
  updated_at: string;
}

function parseOmRow(row: OmRow): OmRecord {
  return {
    id: row.id,
    sigla: row.sigla,
    nome: row.nome,
    aliases: JSON.parse(row.aliases || '[]'),
    guarnicao: row.guarnicao || undefined,
    ativo: row.ativo === 1,
  };
}

interface DemandRow {
  id: string;
  protocolo_nup: string;
  tipo: string;
  status: string;
  prioridade: string;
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
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string | null;
}

function parseDemandRow(row: DemandRow): any {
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
    prazoInternoRevisao: row.prazo_interno_revisao || undefined,
    dataLimiteFatal: row.data_limite_fatal || undefined,
    partesEnvolvidas: JSON.parse(row.partes_envolvidas || '[]'),
    anexos: JSON.parse(row.anexos || '[]'),
    linksDrive: JSON.parse(row.links_drive || '[]'),
    minutas: JSON.parse(row.minutas || '[]'),
    historico: JSON.parse(row.historico || '[]'),
    iaMetadata: row.ia_metadata ? JSON.parse(row.ia_metadata) : undefined,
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