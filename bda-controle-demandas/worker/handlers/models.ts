import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';

export interface ResponseModel {
  id: string;
  titulo: string;
  categoria: string;
  palavras_chave: string[];
  conteudo: string;
  tipo_demanda: 'Jurídica' | 'Administrativa' | 'Ambos';
  ativo: boolean;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string | null;
}

export async function handleModels(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/models', '');
  const method = request.method;

  // GET /api/models - List all models
  if (path === '' && method === 'GET') {
    return await handleListModels(request, env, user);
  }

  // POST /api/models - Create new model
  if (path === '' && method === 'POST') {
    return await handleCreateModel(request, env, user);
  }

  // GET /api/models/:id - Get single model
  if (path.startsWith('/') && path.length > 1 && method === 'GET') {
    const id = path.slice(1);
    return await handleGetModel(id, env, user);
  }

  // PUT /api/models/:id - Update model
  if (path.startsWith('/') && path.length > 1 && method === 'PUT') {
    const id = path.slice(1);
    return await handleUpdateModel(id, request, env, user);
  }

  // DELETE /api/models/:id - Delete model
  if (path.startsWith('/') && path.length > 1 && method === 'DELETE') {
    const id = path.slice(1);
    return await handleDeleteModel(id, env, user);
  }

  // POST /api/models/:id/duplicate - Duplicate model
  if (path.startsWith('/') && path.endsWith('/duplicate') && method === 'POST') {
    const id = path.slice(1, -'/duplicate'.length);
    return await handleDuplicateModel(id, request, env, user);
  }

  // GET /api/models/search - Search models
  if (path === '/search' && method === 'GET') {
    return await handleSearchModels(request, env, user);
  }

  // GET /api/models/categories - Get categories
  if (path === '/categories' && method === 'GET') {
    return await handleGetCategories(env, user);
  }

  return jsonResponse({ error: 'Rota de modelos não encontrada.' }, 404);
}

async function handleListModels(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const searchParams = url.searchParams;

  const filters = {
    tipo_demanda: searchParams.get('tipo_demanda') || undefined,
    categoria: searchParams.get('categoria') || undefined,
    ativo: searchParams.get('ativo') !== 'false',
    limit: parseInt(searchParams.get('limit') || '100', 10),
    offset: parseInt(searchParams.get('offset') || '0', 10),
  };

  let whereClause = 'WHERE 1=1';
  const params: (string | number)[] = [];

  if (filters.tipo_demanda && filters.tipo_demanda !== 'Ambos') {
    whereClause += ` AND (tipo_demanda = ? OR tipo_demanda = 'Ambos')`;
    params.push(filters.tipo_demanda);
  }
  if (filters.categoria) {
    whereClause += ` AND categoria = ?`;
    params.push(filters.categoria);
  }
  if (filters.ativo !== undefined) {
    whereClause += ` AND ativo = ?`;
    params.push(filters.ativo ? 1 : 0);
  }

  const result = await env.DB.prepare(
    `SELECT * FROM response_models ${whereClause} ORDER BY categoria, titulo LIMIT ? OFFSET ?`
  ).bind(...params, filters.limit, filters.offset).all<ModelRow>();

  const models = result.results.map(row => parseModelRow(row));

  return jsonResponse({ data: models, models });
}

async function handleCreateModel(request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para criar modelos.' }, 403);
  }

  let body: {
    titulo: string;
    categoria: string;
    palavras_chave?: string[];
    conteudo: string;
    tipo_demanda: 'Jurídica' | 'Administrativa' | 'Ambos';
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!body.titulo?.trim() || !body.categoria?.trim() || !body.conteudo?.trim()) {
    return jsonResponse({ error: 'Título, Categoria e Conteúdo são obrigatórios.' }, 400);
  }

  const validTipos = ['Jurídica', 'Administrativa', 'Ambos'];
  if (!validTipos.includes(body.tipo_demanda)) {
    return jsonResponse({ error: 'Tipo de demanda inválido.' }, 400);
  }

  const id = `model-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO response_models (id, titulo, categoria, palavras_chave, conteudo, tipo_demanda, ativo, created_at, updated_at, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    id,
    body.titulo.trim(),
    body.categoria.trim(),
    JSON.stringify(body.palavras_chave || []),
    body.conteudo,
    body.tipo_demanda,
    1,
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
    acao: 'CREATE_MODEL',
    entidade: 'model',
    entidade_id: id,
    detalhes: JSON.stringify({ titulo: body.titulo, categoria: body.categoria, tipo: body.tipo_demanda }),
  });

  return jsonResponse({
    model: {
      id,
      ...body,
      palavras_chave: body.palavras_chave || [],
      ativo: true,
      created_at: now,
      updated_at: now,
      created_by: user.id,
      updated_by: user.id,
    }
  }, 201);
}

async function handleGetModel(id: string, env: Env, user: AuthUser): Promise<Response> {
  const row = await env.DB.prepare(`SELECT * FROM response_models WHERE id = ?`).bind(id).first<ModelRow>();
  if (!row) {
    return jsonResponse({ error: 'Modelo não encontrado.' }, 404);
  }
  return jsonResponse({ model: parseModelRow(row) });
}

async function handleUpdateModel(id: string, request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para editar modelos.' }, 403);
  }

  const existing = await env.DB.prepare(`SELECT * FROM response_models WHERE id = ?`).bind(id).first<ModelRow>();
  if (!existing) {
    return jsonResponse({ error: 'Modelo não encontrado.' }, 404);
  }

  let body: Partial<ResponseModel>;
  try {
    body = (await request.json()) as Partial<ResponseModel>;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  const now = new Date().toISOString();
  await env.DB.prepare(
    `UPDATE response_models SET
      titulo = ?, categoria = ?, palavras_chave = ?, conteudo = ?, tipo_demanda = ?, ativo = ?, updated_at = ?, updated_by = ?
    WHERE id = ?`
  ).bind(
    body.titulo || existing.titulo,
    body.categoria || existing.categoria,
    JSON.stringify(body.palavras_chave || JSON.parse(existing.palavras_chave)),
    body.conteudo || existing.conteudo,
    body.tipo_demanda || existing.tipo_demanda,
    body.ativo !== undefined ? (body.ativo ? 1 : 0) : existing.ativo,
    now,
    user.id,
    id
  ).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'UPDATE_MODEL',
    entidade: 'model',
    entidade_id: id,
    detalhes: JSON.stringify({ fields: Object.keys(body) }),
  });

  return jsonResponse({ ok: true, message: 'Modelo atualizado com sucesso.' });
}

async function handleDeleteModel(id: string, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode excluir modelos.' }, 403);
  }

  const existing = await env.DB.prepare(`SELECT * FROM response_models WHERE id = ?`).bind(id).first<ModelRow>();
  if (!existing) {
    return jsonResponse({ error: 'Modelo não encontrado.' }, 404);
  }

  await env.DB.prepare(`DELETE FROM response_models WHERE id = ?`).bind(id).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'DELETE_MODEL',
    entidade: 'model',
    entidade_id: id,
    detalhes: JSON.stringify({ titulo: existing.titulo }),
  });

  return jsonResponse({ ok: true, message: 'Modelo excluído com sucesso.' });
}

async function handleDuplicateModel(id: string, request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (user.perfil === 'Consulta') {
    return jsonResponse({ error: 'Perfil Consulta não tem permissão para duplicar modelos.' }, 403);
  }

  const existing = await env.DB.prepare(`SELECT * FROM response_models WHERE id = ?`).bind(id).first<ModelRow>();
  if (!existing) {
    return jsonResponse({ error: 'Modelo não encontrado.' }, 404);
  }

  let body: { titulo?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const newId = `model-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const newTitulo = body.titulo?.trim() || `${existing.titulo} (Cópia)`;

  await env.DB.prepare(
    `INSERT INTO response_models (id, titulo, categoria, palavras_chave, conteudo, tipo_demanda, ativo, created_at, updated_at, created_by, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    newId,
    newTitulo,
    existing.categoria,
    existing.palavras_chave,
    existing.conteudo,
    existing.tipo_demanda,
    existing.ativo,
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
    acao: 'DUPLICATE_MODEL',
    entidade: 'model',
    entidade_id: newId,
    detalhes: JSON.stringify({ original_id: id, titulo: newTitulo }),
  });

  return jsonResponse({
    model: {
      id: newId,
      titulo: newTitulo,
      categoria: existing.categoria,
      palavras_chave: JSON.parse(existing.palavras_chave),
      conteudo: existing.conteudo,
      tipo_demanda: existing.tipo_demanda,
      ativo: existing.ativo === 1,
      created_at: now,
      updated_at: now,
      created_by: user.id,
      updated_by: user.id,
    }
  }, 201);
}

async function handleSearchModels(request: Request, env: Env, user: AuthUser): Promise<Response> {
  const url = new URL(request.url);
  const query = url.searchParams.get('q')?.trim() || '';
  const tipo = url.searchParams.get('tipo_demanda') || undefined;

  if (!query) {
    return jsonResponse({ models: [] });
  }

  let whereClause = `WHERE (titulo LIKE ? OR categoria LIKE ? OR palavras_chave LIKE ? OR conteudo LIKE ?)`;
  const searchTerm = `%${query}%`;
  const params: (string | number)[] = [searchTerm, searchTerm, searchTerm, searchTerm];

  if (tipo && tipo !== 'Ambos') {
    whereClause += ` AND (tipo_demanda = ? OR tipo_demanda = 'Ambos')`;
    params.push(tipo);
  }

  whereClause += ` AND ativo = 1`;

  const result = await env.DB.prepare(
    `SELECT * FROM response_models ${whereClause} ORDER BY 
     CASE 
       WHEN titulo LIKE ? THEN 1
       WHEN categoria LIKE ? THEN 2
       WHEN palavras_chave LIKE ? THEN 3
       ELSE 4
     END, titulo LIMIT 50`
  ).bind(...params, searchTerm, searchTerm, searchTerm).all<ModelRow>();

  const models = result.results.map(row => parseModelRow(row));
  return jsonResponse({ models });
}

async function handleGetCategories(env: Env, user: AuthUser): Promise<Response> {
  const result = await env.DB.prepare(
    `SELECT DISTINCT categoria FROM response_models WHERE ativo = 1 ORDER BY categoria`
  ).all<{ categoria: string }>();

  const categories = result.results.map(r => r.categoria);
  return jsonResponse({ categories });
}

// Helper types and functions
interface ModelRow {
  id: string;
  titulo: string;
  categoria: string;
  palavras_chave: string;
  conteudo: string;
  tipo_demanda: string;
  ativo: number;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string | null;
}

function parseModelRow(row: ModelRow): ResponseModel {
  return {
    id: row.id,
    titulo: row.titulo,
    categoria: row.categoria,
    palavras_chave: JSON.parse(row.palavras_chave || '[]'),
    conteudo: row.conteudo,
    tipo_demanda: row.tipo_demanda as ResponseModel['tipo_demanda'],
    ativo: row.ativo === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
    created_by: row.created_by,
    updated_by: row.updated_by,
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