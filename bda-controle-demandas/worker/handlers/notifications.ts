import type { AuthUser, Env } from '../index';
import type { AppNotification, DemandStatus, NotificationKind } from '../../shared/types';
import { json } from '../lib/http';
import { todayIso } from '../../shared/deadlines';
import { buildDeadlineNotificationCandidates } from '../../shared/notifications';

interface NotificationRow {
  id: string;
  tipo: string;
  faixa: string | null;
  titulo: string;
  mensagem: string;
  demanda_id: string | null;
  lida: number;
  created_at: string;
}

interface OwnershipRow {
  id: string;
  protocolo_nup: string;
  assunto: string;
  status: string;
  data_limite_fatal: string | null;
}

function parseRow(row: NotificationRow): AppNotification {
  return {
    id: row.id,
    tipo: row.tipo as NotificationKind,
    faixa: row.faixa,
    titulo: row.titulo,
    mensagem: row.mensagem,
    demandaId: row.demanda_id,
    lida: row.lida === 1,
    criadaEm: row.created_at,
  };
}

async function unreadCount(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare(
    `SELECT COUNT(*) AS total FROM notifications WHERE user_id = ? AND lida = 0`
  )
    .bind(userId)
    .first<{ total: number }>();
  return row?.total ?? 0;
}

async function listNotifications(
  env: Env,
  userId: string,
  limit = 50
): Promise<AppNotification[]> {
  const result = await env.DB.prepare(
    `SELECT id, tipo, faixa, titulo, mensagem, demanda_id, lida, created_at
       FROM notifications
      WHERE user_id = ?
      ORDER BY lida ASC, created_at DESC
      LIMIT ?`
  )
    .bind(userId, limit)
    .all<NotificationRow>();
  return (result.results ?? []).map(parseRow);
}

/** Gera alertas de prazo para as demandas do usuário, sem duplicar. */
async function syncNotifications(env: Env, user: AuthUser): Promise<number> {
  const result = await env.DB.prepare(
    `SELECT id, protocolo_nup, assunto, status, data_limite_fatal
       FROM demands
      WHERE deleted_at IS NULL
        AND status NOT IN ('Concluída', 'Arquivada')
        AND data_limite_fatal IS NOT NULL
        AND (responsavel_interno = ? OR created_by = ?)`
  )
    .bind(user.nome, user.id)
    .all<OwnershipRow>();

  const candidates = buildDeadlineNotificationCandidates(
    (result.results ?? []).map((row) => ({
      id: row.id,
      protocoloNup: row.protocolo_nup,
      assunto: row.assunto,
      status: row.status as DemandStatus,
      ...(row.data_limite_fatal ? { dataLimiteFatal: row.data_limite_fatal } : {}),
    })),
    todayIso()
  );

  let created = 0;
  const now = new Date().toISOString();

  for (const candidate of candidates) {
    const inserted = await env.DB.prepare(
      `INSERT OR IGNORE INTO notifications
         (id, user_id, tipo, faixa, titulo, mensagem, demanda_id, dedupe_key, lida, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
    )
      .bind(
        crypto.randomUUID(),
        user.id,
        candidate.tipo,
        candidate.faixa,
        candidate.titulo,
        candidate.mensagem,
        candidate.demandaId,
        candidate.dedupeKey,
        now
      )
      .run();
    created += inserted.meta?.changes ?? 0;
  }

  // Limpeza oportunista de alertas antigos já lidos.
  await env.DB.prepare(
    `DELETE FROM notifications
      WHERE user_id = ? AND lida = 1 AND created_at < datetime('now', '-90 days')`
  )
    .bind(user.id)
    .run();

  return created;
}

async function markRead(request: Request, env: Env, userId: string): Promise<Response> {
  let body: { ids?: string[]; all?: boolean } = {};
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  if (body.all) {
    await env.DB.prepare(`UPDATE notifications SET lida = 1 WHERE user_id = ?`)
      .bind(userId)
      .run();
  } else if (Array.isArray(body.ids) && body.ids.length > 0) {
    const ids = body.ids.filter((id) => typeof id === 'string').slice(0, 200);
    if (ids.length > 0) {
      const placeholders = ids.map(() => '?').join(',');
      await env.DB.prepare(
        `UPDATE notifications SET lida = 1 WHERE user_id = ? AND id IN (${placeholders})`
      )
        .bind(userId, ...ids)
        .run();
    }
  }

  return json({ ok: true, unread: await unreadCount(env, userId) });
}

/**
 * /api/notifications
 *  GET  -> lista + contagem de não lidas
 *  POST /sync       -> gera alertas de prazo para o usuário
 *  POST /read       -> marca como lidas (ids ou all)
 *  POST /clear-read -> remove notificações já lidas
 */
export async function handleNotifications(
  request: Request,
  env: Env,
  user: AuthUser
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace('/api/notifications', '') || '/';

  if (request.method === 'GET' && (path === '/' || path === '')) {
    return json({
      notifications: await listNotifications(env, user.id),
      unread: await unreadCount(env, user.id),
    });
  }

  if (request.method === 'POST' && path === '/sync') {
    const created = await syncNotifications(env, user);
    return json({
      created,
      notifications: await listNotifications(env, user.id),
      unread: await unreadCount(env, user.id),
    });
  }

  if (request.method === 'POST' && path === '/read') {
    return await markRead(request, env, user.id);
  }

  if (request.method === 'POST' && path === '/clear-read') {
    await env.DB.prepare(`DELETE FROM notifications WHERE user_id = ? AND lida = 1`)
      .bind(user.id)
      .run();
    return json({
      ok: true,
      notifications: await listNotifications(env, user.id),
      unread: await unreadCount(env, user.id),
    });
  }

  return json({ error: 'Rota de notificações não encontrada.' }, 404);
}
