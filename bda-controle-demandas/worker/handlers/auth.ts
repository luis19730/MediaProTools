import { jsonResponse } from '../index';
import type { Env, AuthUser } from '../index';

export async function handleAuth(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/auth', '');

  // POST /api/auth/login
  if (path === '/login' && request.method === 'POST') {
    return await handleLogin(request, env);
  }

  // POST /api/auth/logout
  if (path === '/logout' && request.method === 'POST') {
    return await handleLogout(request, env);
  }

  // GET /api/auth/me
  if (path === '/me' && request.method === 'GET') {
    return await handleMe(request, env);
  }

  // POST /api/auth/register (only for admin)
  if (path === '/register' && request.method === 'POST') {
    return await handleRegister(request, env);
  }

  // POST /api/auth/change-password
  if (path === '/change-password' && request.method === 'POST') {
    return await handleChangePassword(request, env);
  }

  return jsonResponse({ error: 'Rota de autenticação não encontrada.' }, 404);
}

async function handleLogin(request: Request, env: Env): Promise<Response> {
  let body: { email: string; password: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!body.email || !body.password) {
    return jsonResponse({ error: 'Email e senha são obrigatórios.' }, 400);
  }

  const user = await env.DB.prepare(
    `SELECT id, nome, email, password_hash, perfil, ativo FROM users WHERE email = ?`
  ).bind(body.email.toLowerCase().trim()).first<{
    id: string;
    nome: string;
    email: string;
    password_hash: string;
    perfil: string;
    ativo: number;
  }>();

  if (!user || !user.ativo) {
    return jsonResponse({ error: 'Credenciais inválidas.' }, 401);
  }

  const validPassword = await verifyPassword(body.password, user.password_hash);
  if (!validPassword) {
    return jsonResponse({ error: 'Credenciais inválidas.' }, 401);
  }

  // Create session
  const token = generateToken();
  const tokenHash = await hashToken(token);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(); // 30 days

  await env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)`
  ).bind(crypto.randomUUID(), user.id, tokenHash, expiresAt).run();

  // Audit log
  await logAudit(env, {
    usuario_id: user.id,
    usuario_nome: user.nome,
    usuario_perfil: user.perfil,
    acao: 'LOGIN',
    entidade: 'session',
    entidade_id: tokenHash,
    detalhes: JSON.stringify({ email: user.email }),
  });

  return jsonResponse({
    token,
    user: {
      id: user.id,
      nome: user.nome,
      email: user.email,
      perfil: user.perfil,
    },
  });
}

async function handleLogout(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const tokenHash = await hashToken(token);
    await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
  }
  return jsonResponse({ ok: true, message: 'Logout realizado com sucesso.' });
}

async function handleMe(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Não autenticado.' }, 401);
  }

  const token = authHeader.slice(7);
  const session = await validateSession(token, env);
  if (!session) {
    return jsonResponse({ error: 'Sessão inválida ou expirada.' }, 401);
  }

  const user = await getUserById(session.user_id, env);
  if (!user) {
    return jsonResponse({ error: 'Usuário não encontrado.' }, 404);
  }

  return jsonResponse({ user });
}

async function handleRegister(request: Request, env: Env): Promise<Response> {
  // Only allow registration by Gestor / Chefia
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Não autenticado.' }, 401);
  }

  const token = authHeader.slice(7);
  const session = await validateSession(token, env);
  if (!session) {
    return jsonResponse({ error: 'Sessão inválida.' }, 401);
  }

  const currentUser = await getUserById(session.user_id, env);
  if (!currentUser || currentUser.perfil !== 'Gestor / Chefia') {
    return jsonResponse({ error: 'Apenas Gestor / Chefia pode cadastrar usuários.' }, 403);
  }

  let body: { nome: string; email: string; password: string; perfil: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!body.nome || !body.email || !body.password || !body.perfil) {
    return jsonResponse({ error: 'Todos os campos são obrigatórios.' }, 400);
  }

  const validPerfis = ['Gestor / Chefia', 'Analista / Assessor', 'Consulta'];
  if (!validPerfis.includes(body.perfil)) {
    return jsonResponse({ error: 'Perfil inválido.' }, 400 );
  }

  // Check if email exists
  const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(body.email.toLowerCase().trim()).first();
  if (existing) {
    return jsonResponse({ error: 'Email já cadastrado.' }, 409);
  }

  const passwordHash = await hashPassword(body.password);
  const userId = crypto.randomUUID();

  await env.DB.prepare(
    `INSERT INTO users (id, nome, email, password_hash, perfil) VALUES (?, ?, ?, ?, ?)`
  ).bind(userId, body.nome, body.email.toLowerCase().trim(), passwordHash, body.perfil).run();

  // Audit log
  await logAudit(env, {
    usuario_id: currentUser.id,
    usuario_nome: currentUser.nome,
    usuario_perfil: currentUser.perfil,
    acao: 'CREATE_USER',
    entidade: 'user',
    entidade_id: userId,
    detalhes: JSON.stringify({ nome: body.nome, email: body.email, perfil: body.perfil }),
  });

  return jsonResponse({
    id: userId,
    nome: body.nome,
    email: body.email.toLowerCase().trim(),
    perfil: body.perfil,
  }, 201);
}

async function handleChangePassword(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Não autenticado.' }, 401);
  }

  const token = authHeader.slice(7);
  const session = await validateSession(token, env);
  if (!session) {
    return jsonResponse({ error: 'Sessão inválida.' }, 401);
  }

  const currentUser = await getUserById(session.user_id, env);
  if (!currentUser) {
    return jsonResponse({ error: 'Usuário não encontrado.' }, 404);
  }

  let body: { currentPassword: string; newPassword: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!body.currentPassword || !body.newPassword) {
    return jsonResponse({ error: 'Senha atual e nova senha são obrigatórias.' }, 400);
  }

  if (body.newPassword.length < 6) {
    return jsonResponse({ error: 'A nova senha deve ter pelo menos 6 caracteres.' }, 400);
  }

  // Verify current password
  const user = await env.DB.prepare(
    `SELECT password_hash FROM users WHERE id = ?`
  ).bind(currentUser.id).first<{ password_hash: string }>();

  if (!user) {
    return jsonResponse({ error: 'Usuário não encontrado.' }, 404);
  }

  const validPassword = await verifyPassword(body.currentPassword, user.password_hash);
  if (!validPassword) {
    return jsonResponse({ error: 'Senha atual incorreta.' }, 401);
  }

  // Update password
  const newHash = await hashPassword(body.newPassword);
  await env.DB.prepare(
    `UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`
  ).bind(newHash, new Date().toISOString(), currentUser.id).run();

  // Audit log
  await logAudit(env, {
    usuario_id: currentUser.id,
    usuario_nome: currentUser.nome,
    usuario_perfil: currentUser.perfil,
    acao: 'CHANGE_PASSWORD',
    entidade: 'user',
    entidade_id: currentUser.id,
    detalhes: 'Senha alterada pelo próprio usuário',
  });

  return jsonResponse({ message: 'Senha alterada com sucesso.' }, 200);
}

// Password utilities
async function hashPassword(password: string): Promise<string> {
  const encoder = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const hashArray = Array.from(new Uint8Array(derivedBits));
  const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('');
  return `pbkdf2_sha256$100000$${saltHex}$${hashHex}`;
}

async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    const [algorithm, iterationsStr, saltHex, hashHex] = hash.split('$');
    if (algorithm !== 'pbkdf2_sha256') return false;
    const iterations = parseInt(iterationsStr, 10);
    const salt = new Uint8Array(saltHex.match(/.{2}/g)!.map(byte => parseInt(byte, 16)));

    const encoder = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      encoder.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derivedBits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    const derivedArray = Array.from(new Uint8Array(derivedBits));
    const derivedHex = derivedArray.map(b => b.toString(16).padStart(2, '0')).join('');
    return derivedHex === hashHex;
  } catch {
    return false;
  }
}

function generateToken(): string {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  return Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function validateSession(token: string, env: Env): Promise<{ user_id: string } | null> {
  const tokenHash = await hashToken(token);
  const result = await env.DB.prepare(
    `SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`
  ).bind(tokenHash).first<{ user_id: string; expires_at: string }>();

  if (!result) return null;

  if (new Date(result.expires_at) < new Date()) {
    await env.DB.prepare(`DELETE FROM sessions WHERE token_hash = ?`).bind(tokenHash).run();
    return null;
  }

  return { user_id: result.user_id };
}

async function getUserById(id: string, env: Env): Promise<AuthUser | null> {
  const result = await env.DB.prepare(
    `SELECT id, nome, email, perfil, ativo FROM users WHERE id = ?`
  ).bind(id).first<{ id: string; nome: string; email: string; perfil: string; ativo: number }>();

  if (!result || !result.ativo) return null;
  return { id: result.id, nome: result.nome, email: result.email, perfil: result.perfil, ativo: result.ativo };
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