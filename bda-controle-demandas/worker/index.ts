import {
  handleAnalyzeDocument,
  handleGenerateDraft,
  handleHealth,
} from './handlers';
import { handleAuth } from './handlers/auth';
import { handleDemands } from './handlers/demands';
import { handleOms } from './handlers/oms';
import { handleModels } from './handlers/models';
import { handleAudit } from './handlers/audit';
import { handleLinks } from './handlers/links';
import { handleUsers } from './handlers/users';
import { handleDashboardSummary } from './handlers/dashboard';
import { handleReports } from './handlers/reports';
import { handleNotifications } from './handlers/notifications';
import { HttpError, errorJson, withRuntimeHeaders } from './lib/http';

export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  APP_NAME?: string;
  DOC_AI_MODEL?: string;
  DOC_AI_API_KEY?: string;
  DOC_AI_ENDPOINT?: string;
  JWT_SECRET?: string;
  CLOUDFLARE_ACCOUNT_ID?: string;
}

export interface AuthUser {
  id: string;
  nome: string;
  email: string;
  perfil: string;
  ativo: number;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const requestId = crypto.randomUUID();

    try {
      const response = await routeRequest(request, env);
      return withRuntimeHeaders(response, requestId);
    } catch (err) {
      if (err instanceof HttpError) {
        return withRuntimeHeaders(
          errorJson(err.message, err.status, err.code, requestId),
          requestId
        );
      }

      const url = new URL(request.url);
      console.error(
        JSON.stringify({
          event: 'worker_unhandled_error',
          requestId,
          pathname: url.pathname,
          method: request.method,
          error: err instanceof Error ? err.message : String(err),
        })
      );
      return withRuntimeHeaders(
        errorJson('Erro interno no Worker.', 500, 'internal_error', requestId),
        requestId
      );
    }
  },
} satisfies ExportedHandler<Env>;

async function routeRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;

  // Health check (inclui verificação do D1)
  if (pathname === '/api/health' && request.method === 'GET') {
    return await handleHealth(env);
  }

  // Auth routes
  if (pathname.startsWith('/api/auth/')) {
    return await handleAuth(request, env);
  }

  // Conteúdo estático (público). O HTML raiz passa pelo Worker para receber
  // os cabeçalhos de segurança; o restante é servido direto pelos assets.
  if (!pathname.startsWith('/api/')) {
    if (pathname === '/' || pathname === '/index.html') {
      const assetUrl = new URL(url);
      assetUrl.pathname = '/index.html';
      return await env.ASSETS.fetch(
        new Request(assetUrl.toString(), { method: request.method, headers: request.headers })
      );
    }
    return await env.ASSETS.fetch(request);
  }

  // Protected routes - require authentication
  const user = await requireAuth(request, env);

  // Dashboard summary (cards de triagem)
  if (pathname === '/api/dashboard/summary' && request.method === 'GET') {
    return await handleDashboardSummary(request, env, user);
  }

  // Relatórios gerenciais (somente leitura)
  if (pathname.startsWith('/api/reports')) {
    return await handleReports(request, env, user);
  }

  // Notificações internas de prazo
  if (pathname.startsWith('/api/notifications')) {
    return await handleNotifications(request, env, user);
  }

  // Demands routes
  if (pathname.startsWith('/api/demands')) {
    return await handleDemands(request, env, user);
  }

  // OM routes
  if (pathname.startsWith('/api/oms')) {
    return await handleOms(request, env, user);
  }

  // Response Models routes
  if (pathname.startsWith('/api/models')) {
    return await handleModels(request, env, user);
  }

  // Audit routes
  if (pathname.startsWith('/api/audit')) {
    return await handleAudit(request, env, user);
  }

  // Vínculos entre documentos, processos, partes e responsáveis
  if (pathname.startsWith('/api/links')) {
    return await handleLinks(request, env, user);
  }

  // Lista de usuários (responsáveis)
  if (pathname === '/api/users' && request.method === 'GET') {
    return await handleUsers(request, env, user);
  }

  // AI Document Analysis
  if (pathname === '/api/analyze-document' && request.method === 'POST') {
    return await handleAnalyzeDocument(request, env);
  }

  // AI Draft Generation
  if (pathname === '/api/generate-draft' && request.method === 'POST') {
    return await handleGenerateDraft(request, env);
  }

  // AI Text Review (new feature)
  if (pathname === '/api/review-text' && request.method === 'POST') {
    return await handleReviewText(request, env);
  }

  if (pathname.startsWith('/api/')) {
    throw new HttpError(404, 'Rota de API não encontrada.', 'route_not_found');
  }

  return await env.ASSETS.fetch(request);
}

// Authentication middleware
async function requireAuth(
  request: Request,
  env: Env
): Promise<AuthUser> {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new HttpError(401, 'Não autenticado. Faça login para continuar.', 'unauthorized');
  }

  const token = authHeader.slice(7);
  const session = await validateSession(token, env);
  if (!session) {
    throw new HttpError(401, 'Sessão inválida ou expirada.', 'session_expired');
  }

  const user = await getUserById(session.user_id, env);
  if (!user || !user.ativo) {
    throw new HttpError(401, 'Usuário não encontrado ou inativo.', 'unauthorized');
  }

  return user;
}

async function validateSession(token: string, env: Env): Promise<{ user_id: string } | null> {
  const tokenHash = await hashToken(token);
  const result = await env.DB.prepare(
    `SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`
  ).bind(tokenHash).first<{ user_id: string; expires_at: string }>();

  if (!result) return null;

  if (new Date(result.expires_at) < new Date()) {
    // Clean up expired session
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

async function hashToken(token: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(token);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// AI Text Review handler
async function handleReviewText(request: Request, env: Env): Promise<Response> {
  let body: {
    texto: string;
    modo: 'gramatical' | 'juridico' | 'formal' | 'conciso' | 'fundamentacao' | 'organizacao' | 'minuta' | 'documento-oficial';
    contexto?: string;
  };

  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!body.texto || !body.texto.trim()) {
    return jsonResponse({ error: 'Texto é obrigatório para revisão.' }, 400);
  }

  // Call AI for text review
  const reviewResult = await callReviewAI(env, body.texto, body.modo, body.contexto);

  if (!reviewResult.ok) {
    return jsonResponse({
      error: 'Erro ao processar revisão com IA.',
      detalhes: reviewResult.error,
    }, 500);
  }

  return jsonResponse({
    original: body.texto,
    revisado: reviewResult.textoRevisado,
    alteracoes: reviewResult.alteracoes,
    modo: body.modo,
  });
}

async function callReviewAI(
  env: Env,
  texto: string,
  modo: string,
  contexto?: string
): Promise<{ ok: boolean; textoRevisado?: string; alteracoes?: string[]; error?: string }> {
  if (!env.DOC_AI_API_KEY) {
    // Fallback heuristic review
    return heuristicReview(texto, modo);
  }

  const modoLabels: Record<string, string> = {
    gramatical: 'Correção gramatical, ortográfica e de pontuação',
    juridico: 'Revisão jurídica e administrativa, adequação terminológica',
    formal: 'Redação mais formal, padrão militar e administrativo',
    conciso: 'Redação mais concisa e objetiva, eliminação de redundâncias',
    fundamentacao: 'Melhoria da fundamentação jurídica, organização dos argumentos',
    organizacao: 'Melhoria da organização textual, coesão e coerência',
    minuta: 'Elaboração de minuta a partir das informações fornecidas',
    'documento-oficial': 'Adequação ao padrão de documento oficial militar (EB10-IG-01.001)',
  };

  const instrucaoModo = modoLabels[modo] || modoLabels.gramatical;

  const systemInstruction = `Você é um revisor de textos jurídicos e administrativos militares da Brigada de Infantaria Aeromóvel (Exército Brasileiro).
Sua tarefa é revisar textos conforme o modo solicitado, mantendo integralmente o sentido e as informações originais.

MODO: ${instrucaoModo}

REGRAS OBRIGATÓRIAS:
1. NÃO invente fatos, datas, números de processos ou referências legais inexistentes
2. NÃO altere informações dos envolvidos (nomes, documentos, qualificações)
3. NÃO crie legislação, jurisprudência ou decisões judiciais
4. PRESERVE integralmente o sentido original do texto
5. APRESENTE o texto original e a versão revisada para comparação
6. INDIQUE claramente as alterações realizadas
7. Para sugestões jurídicas, indique necessidade de conferência e validação pelo responsável`;

  const userPrompt = `${contexto ? `CONTEXTO ADICIONAL:\n${contexto}\n\n` : ''}TEXTO PARA REVISÃO:
${texto}

Retorne APENAS um JSON com esta estrutura:
{
  "textoRevisado": "texto completo revisado",
  "alteracoes": [
    "Descrição da alteração 1",
    "Descrição da alteração 2"
  ]
}`;

  try {
    const response = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/ai/run/${env.DOC_AI_MODEL || '@cf/meta/llama-3.1-8b-instruct'}`,
      {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${env.DOC_AI_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messages: [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.3,
          max_tokens: 4000,
        }),
      }
    );

    if (!response.ok) {
      const err = await response.text();
      console.error('AI Review error:', err);
      return heuristicReview(texto, modo);
    }

    const data = await response.json<{ result?: { response?: string } }>();
    const aiText = data.result?.response?.trim();

    if (!aiText) {
      return heuristicReview(texto, modo);
    }

    // Parse JSON response from AI
    try {
      const cleaned = aiText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(cleaned);
      return {
        ok: true,
        textoRevisado: parsed.textoRevisado || aiText,
        alteracoes: Array.isArray(parsed.alteracoes) ? parsed.alteracoes : ['Revisão realizada por IA'],
      };
    } catch {
      // If AI didn't return valid JSON, use the text as-is
      return {
        ok: true,
        textoRevisado: aiText,
        alteracoes: ['Revisão realizada por IA (formato livre)'],
      };
    }
  } catch (err) {
    console.error('AI Review exception:', err);
    return heuristicReview(texto, modo);
  }
}

function heuristicReview(texto: string, modo: string): { ok: boolean; textoRevisado: string; alteracoes: string[] } {
  // Simple heuristic fallback
  let revisado = texto;
  const alteracoes: string[] = [];

  if (modo === 'gramatical' || modo === 'formal') {
    // Basic corrections
    revisado = revisado
      .replace(/\bvoce\b/gi, 'você')
      .replace(/\bnao\b/gi, 'não')
      .replace(/\bsao\b/gi, 'são')
      .replace(/\bestao\b/gi, 'estão')
      .replace(/\bpra\b/gi, 'para')
      .replace(/\bq\b/gi, 'que')
      .replace(/\bvc\b/gi, 'você');
    alteracoes.push('Correções ortográficas básicas aplicadas');
  }

  if (modo === 'conciso') {
    revisado = revisado
      .replace(/\s+/g, ' ')
      .replace(/,\s*,/g, ',');
    alteracoes.push('Remoção de espaços múltiplos e vírgulas duplicadas');
  }

  if (modo === 'formal' || modo === 'documento-oficial') {
    revisado = revisado
      .replace(/^\s*/, '')
      .replace(/\s*$/, '');
    alteracoes.push('Ajuste de formatação para padrão formal');
  }

  return { ok: true, textoRevisado: revisado, alteracoes };
}