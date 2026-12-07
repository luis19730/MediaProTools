/**
 * Camada HTTP comum do Worker: erros tipados, JSON padronizado,
 * limite de corpo e paginação com teto.
 */

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code: string = 'bad_request'
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function json(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function errorJson(
  message: string,
  status = 400,
  code = 'bad_request',
  requestId?: string,
  extra: Record<string, unknown> = {}
): Response {
  return json({ error: message, code, ...(requestId ? { requestId } : {}), ...extra }, status);
}

const MAX_BODY_BYTES = 262_144;

export async function readJson<T>(request: Request, maxBytes = MAX_BODY_BYTES): Promise<T> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, 'Corpo da requisição muito grande.', 'payload_too_large');
  }

  const text = await request.text();
  if (text.length > maxBytes) {
    throw new HttpError(413, 'Corpo da requisição muito grande.', 'payload_too_large');
  }

  if (!text.trim()) {
    throw new HttpError(400, 'Corpo da requisição vazio.', 'invalid_json');
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new HttpError(400, 'Corpo JSON inválido.', 'invalid_json');
  }
}

export const MAX_PAGE_SIZE = 200;

export function pagination(
  url: URL,
  defaultLimit = 50,
  maxLimit = MAX_PAGE_SIZE
): { limit: number; offset: number } {
  const rawLimit = Number(url.searchParams.get('limit'));
  const rawOffset = Number(url.searchParams.get('offset'));

  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(Math.floor(rawLimit), maxLimit)
    : defaultLimit;

  const offset = Number.isFinite(rawOffset) && rawOffset > 0 ? Math.floor(rawOffset) : 0;

  return { limit, offset };
}

export function clientIp(request: Request): string | null {
  return request.headers.get('CF-Connecting-IP') || null;
}

export function userAgent(request: Request): string | null {
  const ua = request.headers.get('User-Agent');
  return ua ? ua.slice(0, 512) : null;
}

const HTML_SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "frame-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; '),
  'X-Frame-Options': 'SAMEORIGIN',
};

const COMMON_SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=()',
};

/** Aplica cabeçalhos de segurança e correlação de requisição. */
export function withRuntimeHeaders(response: Response, requestId: string): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(COMMON_SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  headers.set('X-Request-Id', requestId);

  const contentType = headers.get('Content-Type') || '';
  if (contentType.includes('text/html')) {
    for (const [key, value] of Object.entries(HTML_SECURITY_HEADERS)) {
      headers.set(key, value);
    }
    // O HTML referencia bundles com hash; ele precisa ser revalidado em toda
    // navegação para que um deploy novo não fique preso em cache antigo.
    headers.set('Cache-Control', 'no-cache, must-revalidate');
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
