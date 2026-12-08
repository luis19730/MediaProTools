import { extractDocumentHeuristic, generateDraftHeuristic } from '../../shared/heuristics';
import type {
  ExtractedDocumentResult,
  GenerateDraftPayload,
  GenerateDraftResponse,
  OmRecord,
  Demand,
  DemandHistoryEventInput,
  DemandStatus,
  DemandPriority,
  DemandType,
  UserRole,
  ResponseModel,
  AppNotification,
} from '../../shared/types';
import type { ReportSummary } from '../../shared/reports';
export interface HealthStatus {
  ok: boolean;
  cloudflareSecretConfigured: boolean;
  model?: string;
  offlineMode?: boolean;
  database?: 'ok' | 'error';
}

export interface DashboardSummary {
  hoje: string;
  geradoEm: string;
  total: number;
  abertas: number;
  vencidas: number;
  vencendo48h: number;
  vencendo7d: number;
  aguardando: number;
  respondidas: number;
  concluidas: number;
  semPrazo: number;
  juridicas: number;
  administrativas: number;
}

export interface AuthTokens {
  token: string;
  user: {
    id: string;
    nome: string;
    email: string;
    perfil: UserRole;
  };
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface DemandsResponse extends PaginatedResponse<Demand> {}
export interface OmsResponse extends PaginatedResponse<OmRecord> {}
export interface ModelsResponse extends PaginatedResponse<ResponseModel> {}

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
  if (token) {
    localStorage.setItem('bda_auth_token', token);
  } else {
    localStorage.removeItem('bda_auth_token');
  }
}

export function getAuthToken(): string | null {
  if (authToken) return authToken;
  const stored = localStorage.getItem('bda_auth_token');
  if (stored) {
    authToken = stored;
    return stored;
  }
  return null;
}

async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  const headers = new Headers(options.headers);
  headers.set('Content-Type', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(url, { ...options, headers });

  if (response.status === 401) {
    setAuthToken(null);
    localStorage.removeItem('bda_user_cache');
    window.dispatchEvent(new CustomEvent('bda:unauthorized'));
  }

  return response;
}

export async function fetchApiHealth(): Promise<HealthStatus> {
  try {
    const res = await fetch('/api/health', { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      return { ok: false, cloudflareSecretConfigured: false, offlineMode: true };
    }
    return (await res.json()) as HealthStatus;
  } catch {
    return { ok: false, cloudflareSecretConfigured: false, offlineMode: true };
  }
}

// Auth API
export async function login(email: string, password: string): Promise<AuthTokens> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao fazer login' }));
    throw new Error(err.error || 'Credenciais inválidas');
  }
  const data = await res.json();
  setAuthToken(data.token);
  return data;
}

export async function logout(): Promise<void> {
  await fetchWithAuth('/api/auth/logout', { method: 'POST' });
  setAuthToken(null);
}

export async function getCurrentUser(): Promise<AuthTokens['user'] | null> {
  try {
    const res = await fetchWithAuth('/api/auth/me');
    if (!res.ok) return null;
    const data = await res.json();
    return data.user;
  } catch {
    return null;
  }
}

export async function registerUser(data: {
  nome: string;
  email: string;
  password: string;
  perfil: UserRole;
}): Promise<AuthTokens['user']> {
  const res = await fetchWithAuth('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao cadastrar usuário' }));
    throw new Error(err.error || 'Erro ao cadastrar');
  }
  return (await res.json()) as AuthTokens['user'];
}

export async function changePassword(data: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ sessoesRevogadas: number }> {
  const res = await fetchWithAuth('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao alterar senha' }));
    throw new Error(err.error || 'Erro ao alterar senha');
  }
  const payload = (await res.json().catch(() => ({}))) as { sessoesRevogadas?: number };
  return { sessoesRevogadas: payload.sessoesRevogadas ?? 0 };
}
export type PrazoFilter = 'vencidas' | 'hoje' | '48h' | '7d' | 'sem_prazo';

export interface DemandQueryParams {
  status?: DemandStatus;
  grupo?: 'abertas' | 'aguardando' | 'concluidas';
  tipo?: DemandType;
  prioridade?: DemandPriority;
  om_origem_id?: string;
  om_origem_nome?: string;
  responsavel_interno?: string;
  search?: string;
  q?: string;
  prazo?: PrazoFilter;
  include_deleted?: boolean;
  limit?: number;
  offset?: number;
  sort?: string;
  order?: 'ASC' | 'DESC';
}

function buildDemandParams(params: DemandQueryParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  });
  return searchParams;
}

export async function fetchDemands(params: DemandQueryParams = {}): Promise<DemandsResponse> {
  const res = await fetchWithAuth(`/api/demands?${buildDemandParams(params).toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao buscar demandas' }));
    throw new Error(err.error || 'Erro ao buscar demandas');
  }
  return (await res.json()) as DemandsResponse;
}

/** Busca todas as páginas respeitando o teto de 200 por requisição. */
export async function fetchAllDemands(params: DemandQueryParams = {}): Promise<DemandsResponse> {
  const pageSize = 200;
  const first = await fetchDemands({ ...params, limit: pageSize, offset: 0 });
  const all = [...first.data];

  for (let offset = pageSize; offset < first.total; offset += pageSize) {
    const page = await fetchDemands({ ...params, limit: pageSize, offset });
    all.push(...page.data);
  }

  return { ...first, data: all, limit: all.length };
}

export async function fetchDashboardSummary(): Promise<DashboardSummary> {
  const res = await fetchWithAuth('/api/dashboard/summary');
  if (!res.ok) throw new Error('Erro ao carregar o resumo do painel');
  return (await res.json()) as DashboardSummary;
}

/** Baixa o CSV do filtro atual (o endpoint exige Authorization). */
export async function downloadDemandsCsv(params: DemandQueryParams = {}): Promise<void> {
  const res = await fetchWithAuth(`/api/demands/export.csv?${buildDemandParams(params).toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao exportar demandas' }));
    throw new Error(err.error || 'Erro ao exportar demandas');
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `demandas-${new Date().toISOString().slice(0, 10)}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface ReportQueryParams {
  inicio?: string;
  fim?: string;
  om_origem_id?: string;
}

function buildReportParams(params: ReportQueryParams): URLSearchParams {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value) searchParams.set(key, value);
  });
  return searchParams;
}

export interface NotificationsResponse {
  notifications: AppNotification[];
  unread: number;
}

export async function fetchNotifications(): Promise<NotificationsResponse> {
  const res = await fetchWithAuth('/api/notifications');
  if (!res.ok) throw new Error('Erro ao carregar notificações');
  return (await res.json()) as NotificationsResponse;
}

export async function syncNotifications(): Promise<NotificationsResponse & { created: number }> {
  const res = await fetchWithAuth('/api/notifications/sync', { method: 'POST' });
  if (!res.ok) throw new Error('Erro ao sincronizar notificações');
  return (await res.json()) as NotificationsResponse & { created: number };
}

export async function markNotificationsRead(payload: {
  ids?: string[];
  all?: boolean;
}): Promise<{ ok: boolean; unread: number }> {
  const res = await fetchWithAuth('/api/notifications/read', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Erro ao marcar notificações como lidas');
  return (await res.json()) as { ok: boolean; unread: number };
}

export async function clearReadNotifications(): Promise<NotificationsResponse> {
  const res = await fetchWithAuth('/api/notifications/clear-read', { method: 'POST' });
  if (!res.ok) throw new Error('Erro ao limpar notificações');
  return (await res.json()) as NotificationsResponse;
}

export async function fetchReportSummary(params: ReportQueryParams = {}): Promise<ReportSummary> {
  const res = await fetchWithAuth(
    `/api/reports/summary?${buildReportParams(params).toString()}`
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao carregar o relatório' }));
    throw new Error(err.error || 'Erro ao carregar o relatório');
  }
  return (await res.json()) as ReportSummary;
}

/** Baixa o CSV gerencial do período (o endpoint exige Authorization). */
export async function downloadReportCsv(params: ReportQueryParams = {}): Promise<void> {
  const res = await fetchWithAuth(
    `/api/reports/export.csv?${buildReportParams(params).toString()}`
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao exportar o relatório' }));
    throw new Error(err.error || 'Erro ao exportar o relatório');
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `relatorio-demandas-${new Date().toISOString().slice(0, 10)}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function fetchDemand(id: string): Promise<Demand> {
  const res = await fetchWithAuth(`/api/demands/${id}`);
  if (!res.ok) throw new Error('Demanda não encontrada');
  const data = await res.json();
  return data.demand;
}

export async function createDemand(demand: Partial<Demand>): Promise<Demand> {
  const res = await fetchWithAuth('/api/demands', {
    method: 'POST',
    body: JSON.stringify(demand),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao criar demanda' }));
    throw new Error(err.error || 'Erro ao criar demanda');
  }
  const data = await res.json();
  return data.demand;
}

export async function updateDemand(
  id: string,
  demand: Partial<Demand>,
  eventoHistorico?: DemandHistoryEventInput
): Promise<Demand> {
  const res = await fetchWithAuth(`/api/demands/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ ...demand, ...(eventoHistorico ? { eventoHistorico } : {}) }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao atualizar demanda' }));
    throw new Error(err.error || 'Erro ao atualizar demanda');
  }
  const data = await res.json();
  return data.demand;
}

export async function deleteDemand(id: string): Promise<void> {
  const res = await fetchWithAuth(`/api/demands/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao excluir demanda' }));
    throw new Error(err.error || 'Erro ao excluir demanda');
  }
}

export async function restoreDemand(id: string): Promise<void> {
  const res = await fetchWithAuth(`/api/demands/${id}/restore`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao restaurar demanda' }));
    throw new Error(err.error || 'Erro ao restaurar demanda');
  }
}

// OMs API
export async function fetchOms(): Promise<OmsResponse> {
  const res = await fetchWithAuth('/api/oms');
  if (!res.ok) throw new Error('Erro ao buscar OMs');
  return (await res.json()) as OmsResponse;
}

export async function createOm(om: Partial<OmRecord>): Promise<OmRecord> {
  const res = await fetchWithAuth('/api/oms', {
    method: 'POST',
    body: JSON.stringify(om),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao criar OM' }));
    throw new Error(err.error || 'Erro ao criar OM');
  }
  const data = await res.json();
  return data.om;
}

export async function updateOm(id: string, om: Partial<OmRecord>): Promise<void> {
  const res = await fetchWithAuth(`/api/oms/${id}`, {
    method: 'PUT',
    body: JSON.stringify(om),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao atualizar OM' }));
    throw new Error(err.error || 'Erro ao atualizar OM');
  }
}

export async function deleteOm(id: string): Promise<void> {
  const res = await fetchWithAuth(`/api/oms/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao excluir OM' }));
    throw new Error(err.error || 'Erro ao excluir OM');
  }
}

export async function fetchOmDemands(id: string): Promise<{ om: OmRecord; demands: Demand[] }> {
  const res = await fetchWithAuth(`/api/oms/${id}/demands`);
  if (!res.ok) throw new Error('Erro ao buscar demandas da OM');
  return (await res.json()) as { om: OmRecord; demands: Demand[] };
}

// Response Models API
export async function fetchModels(params: {
  tipo_demanda?: 'Jurídica' | 'Administrativa' | 'Ambos';
  categoria?: string;
  ativo?: boolean;
  limit?: number;
  offset?: number;
} = {}): Promise<ModelsResponse> {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      searchParams.set(key, String(value));
    }
  });
  const res = await fetchWithAuth(`/api/models?${searchParams.toString()}`);
  if (!res.ok) throw new Error('Erro ao buscar modelos');
  return (await res.json()) as ModelsResponse;
}

export async function fetchModel(id: string): Promise<ResponseModel> {
  const res = await fetchWithAuth(`/api/models/${id}`);
  if (!res.ok) throw new Error('Modelo não encontrado');
  const data = await res.json();
  return data.model;
}

export async function createModel(model: {
  titulo: string;
  categoria: string;
  palavras_chave?: string[];
  conteudo: string;
  tipo_demanda: 'Jurídica' | 'Administrativa' | 'Ambos';
}): Promise<ResponseModel> {
  const res = await fetchWithAuth('/api/models', {
    method: 'POST',
    body: JSON.stringify(model),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao criar modelo' }));
    throw new Error(err.error || 'Erro ao criar modelo');
  }
  const data = await res.json();
  return data.model;
}

export async function updateModel(id: string, model: Partial<ResponseModel>): Promise<void> {
  const res = await fetchWithAuth(`/api/models/${id}`, {
    method: 'PUT',
    body: JSON.stringify(model),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao atualizar modelo' }));
    throw new Error(err.error || 'Erro ao atualizar modelo');
  }
}

export async function deleteModel(id: string): Promise<void> {
  const res = await fetchWithAuth(`/api/models/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao excluir modelo' }));
    throw new Error(err.error || 'Erro ao excluir modelo');
  }
}

export async function duplicateModel(id: string, titulo?: string): Promise<ResponseModel> {
  const res = await fetchWithAuth(`/api/models/${id}/duplicate`, {
    method: 'POST',
    body: JSON.stringify({ titulo }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao duplicar modelo' }));
    throw new Error(err.error || 'Erro ao duplicar modelo');
  }
  const data = await res.json();
  return data.model;
}

export async function searchModels(query: string, tipo_demanda?: string): Promise<ResponseModel[]> {
  const searchParams = new URLSearchParams();
  if (query) searchParams.set('q', query);
  if (tipo_demanda) searchParams.set('tipo_demanda', tipo_demanda);
  const res = await fetchWithAuth(`/api/models/search?${searchParams.toString()}`);
  if (!res.ok) throw new Error('Erro ao buscar modelos');
  const data = await res.json();
  return data.models;
}

export async function fetchModelCategories(): Promise<string[]> {
  const res = await fetchWithAuth('/api/models/categories');
  if (!res.ok) throw new Error('Erro ao buscar categorias');
  const data = await res.json();
  return data.categories;
}

// AI Review API
export interface ReviewTextRequest {
  texto: string;
  modo: 'gramatical' | 'juridico' | 'formal' | 'conciso' | 'fundamentacao' | 'organizacao' | 'minuta' | 'documento-oficial';
  contexto?: string;
}

export interface ReviewTextResponse {
  original: string;
  revisado: string;
  alteracoes: string[];
  modo: string;
}

export async function reviewText(request: ReviewTextRequest): Promise<ReviewTextResponse> {
  const res = await fetchWithAuth('/api/review-text', {
    method: 'POST',
    body: JSON.stringify(request),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao revisar texto' }));
    throw new Error(err.error || 'Erro ao revisar texto');
  }
  return (await res.json()) as ReviewTextResponse;
}

// AI Document Analysis (existing)
export async function analyzeDocumentWithFallback(params: {
  text?: string;
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  oms: OmRecord[];
}): Promise<ExtractedDocumentResult> {
  try {
    const res = await fetchWithAuth('/api/analyze-document', {
      method: 'POST',
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(22000),
    });

    if (res.ok) {
      return (await res.json()) as ExtractedDocumentResult;
    }

    const errText = await res.text().catch(() => '');
    const fallback = extractDocumentHeuristic(
      params.text || `Documento: ${params.fileName || 'anexo'}`,
      params.fileName,
      params.oms
    );
    return {
      ...fallback,
      avisoFallback: `Endpoint /api/analyze-document retornou HTTP ${res.status}${errText ? ` (${errText.slice(0, 100)})` : ''}. Executado motor heurístico local.`,
    };
  } catch {
    const fallback = extractDocumentHeuristic(
      params.text || `Documento: ${params.fileName || 'anexo'}`,
      params.fileName,
      params.oms
    );
    return {
      ...fallback,
      avisoFallback:
        'Backend Cloudflare Functions não alcançado neste ambiente (modo estático/offline). Executado motor heurístico local sem perda de fluxo.',
    };
  }
}

// AI Draft Generation (existing)
export async function generateDraftWithFallback(
  payload: GenerateDraftPayload
): Promise<GenerateDraftResponse> {
  try {
    const res = await fetchWithAuth('/api/generate-draft', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(22000),
    });

    if (res.ok) {
      return (await res.json()) as GenerateDraftResponse;
    }
    const fallback = generateDraftHeuristic(payload);
    return {
      ...fallback,
      avisoFallback: `Endpoint /api/generate-draft indisponível (HTTP ${res.status}). Aplicado modelo dinâmico local.`,
    };
  } catch {
    const fallback = generateDraftHeuristic(payload);
    return {
      ...fallback,
      avisoFallback:
        'Backend Cloudflare Functions offline neste ambiente. Minuta gerada via template dinâmico local.',
    };
  }
}

// Audit API
export interface AuditLog {
  id: string;
  usuarioId: string;
  usuarioNome: string;
  usuarioPerfil: string;
  acao: string;
  entidade: string;
  entidadeId: string | null;
  detalhes: any;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface AuditResponse {
  logs: AuditLog[];
  total: number;
  limit: number;
  offset: number;
  filters: {
    actions: string[];
    entities: string[];
  };
}

export async function fetchAuditLogs(params: {
  usuario_id?: string;
  acao?: string;
  entidade?: string;
  entidade_id?: string;
  data_inicio?: string;
  data_fim?: string;
  q?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<AuditResponse> {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  });
  const res = await fetchWithAuth(`/api/audit?${searchParams.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao buscar logs de auditoria' }));
    throw new Error(err.error || 'Erro ao buscar logs de auditoria');
  }
  return (await res.json()) as AuditResponse;
}

/** Baixa o CSV da auditoria respeitando os filtros atuais. */
export async function downloadAuditCsv(params: {
  usuario_id?: string;
  acao?: string;
  entidade?: string;
  entidade_id?: string;
  data_inicio?: string;
  data_fim?: string;
  q?: string;
} = {}): Promise<void> {
  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.set(key, String(value));
    }
  });
  const res = await fetchWithAuth(`/api/audit/export.csv?${searchParams.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao exportar auditoria' }));
    throw new Error(err.error || 'Erro ao exportar auditoria');
  }

  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match?.[1] || `auditoria-${new Date().toISOString().slice(0, 10)}.csv`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export interface UserSummary {
  id: string;
  nome: string;
  perfil: string;
  email?: string;
}

export async function fetchUsersList(): Promise<UserSummary[]> {
  const res = await fetchWithAuth('/api/users');
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao carregar usuários' }));
    throw new Error(err.error || 'Erro ao carregar usuários');
  }
  const data = (await res.json()) as { data?: UserSummary[]; users?: UserSummary[] };
  return data.data ?? data.users ?? [];
}

// Sessões e segurança
export interface SessionInfo {
  id: string;
  criadaEm: string;
  expiraEm: string;
  atual: boolean;
}

export async function fetchSessions(): Promise<SessionInfo[]> {
  const res = await fetchWithAuth('/api/auth/sessions');
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao carregar sessões' }));
    throw new Error(err.error || 'Erro ao carregar sessões');
  }
  const data = (await res.json()) as { sessions: SessionInfo[] };
  return data.sessions;
}

export async function revokeSession(id: string): Promise<{ sessaoAtual: boolean }> {
  const res = await fetchWithAuth(`/api/auth/sessions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao revogar sessão' }));
    throw new Error(err.error || 'Erro ao revogar sessão');
  }
  return (await res.json()) as { sessaoAtual: boolean };
}

export async function logoutAllSessions(includeCurrent = false): Promise<{
  revogadas: number;
  sessaoAtualEncerrada: boolean;
}> {
  const res = await fetchWithAuth('/api/auth/logout-all', {
    method: 'POST',
    body: JSON.stringify({ includeCurrent }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Erro ao encerrar sessões' }));
    throw new Error(err.error || 'Erro ao encerrar sessões');
  }
  return (await res.json()) as { revogadas: number; sessaoAtualEncerrada: boolean };
}