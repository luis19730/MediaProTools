import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';

interface UserRow {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  ativo: number;
}

export async function handleUsers(request: Request, env: Env, user: AuthUser): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonResponse({ error: 'Método não permitido.' }, 405);
  }

  const url = new URL(request.url);
  const search = (url.searchParams.get('q') || '').trim();

  let where = 'WHERE ativo = 1';
  const params: string[] = [];

  if (search) {
    where += ' AND (nome LIKE ? OR email LIKE ? OR perfil LIKE ?)';
    const term = `%${search}%`;
    params.push(term, term, term);
  }

  const result = await env.DB.prepare(
    `SELECT id, nome, email, perfil, ativo FROM users ${where} ORDER BY nome ASC`
  ).bind(...params).all<UserRow>();

  const isGestor = user.perfil === 'Gestor / Chefia';
  const users = result.results.map(row => ({
    id: row.id,
    nome: row.nome,
    perfil: row.perfil,
    ...(isGestor ? { email: row.email } : {}),
  }));

  return jsonResponse({ data: users, users });
}
