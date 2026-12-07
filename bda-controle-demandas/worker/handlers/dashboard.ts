import type { Env, AuthUser } from '../index';
import { addDaysIso, todayIso } from '../../shared/deadlines';
import { json } from '../lib/http';
import { demandScope } from '../lib/scope';

const TERMINAL = `('Concluída', 'Arquivada')`;

/**
 * GET /api/dashboard/summary
 * Cards de triagem calculados no Worker (fonte única, independe do que já
 * foi carregado no navegador).
 */
export async function handleDashboardSummary(
  request: Request,
  env: Env,
  user: AuthUser
): Promise<Response> {
  const hoje = todayIso();
  const em48h = addDaysIso(hoje, 2);
  const em7d = addDaysIso(hoje, 7);

  const scope = demandScope(user);

  const row = await env.DB.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN status NOT IN ${TERMINAL} THEN 1 ELSE 0 END) AS abertas,
       SUM(CASE WHEN status NOT IN ${TERMINAL}
                 AND data_limite_fatal IS NOT NULL
                 AND date(data_limite_fatal) < date(?) THEN 1 ELSE 0 END) AS vencidas,
       SUM(CASE WHEN status NOT IN ${TERMINAL}
                 AND data_limite_fatal IS NOT NULL
                 AND date(data_limite_fatal) BETWEEN date(?) AND date(?) THEN 1 ELSE 0 END) AS vencendo48h,
       SUM(CASE WHEN status NOT IN ${TERMINAL}
                 AND data_limite_fatal IS NOT NULL
                 AND date(data_limite_fatal) BETWEEN date(?) AND date(?) THEN 1 ELSE 0 END) AS vencendo7d,
       SUM(CASE WHEN status IN ('Aguardando minuta', 'Em revisão') THEN 1 ELSE 0 END) AS aguardando,
       SUM(CASE WHEN status = 'Respondida' THEN 1 ELSE 0 END) AS respondidas,
       SUM(CASE WHEN status IN ${TERMINAL} THEN 1 ELSE 0 END) AS concluidas,
       SUM(CASE WHEN status NOT IN ${TERMINAL}
                 AND data_limite_fatal IS NULL THEN 1 ELSE 0 END) AS sem_prazo,
       SUM(CASE WHEN status NOT IN ${TERMINAL} AND tipo = 'Jurídica' THEN 1 ELSE 0 END) AS juridicas,
       SUM(CASE WHEN status NOT IN ${TERMINAL} AND tipo = 'Administrativa' THEN 1 ELSE 0 END) AS administrativas
     FROM demands
     WHERE deleted_at IS NULL${scope.clause}`
  )
    .bind(hoje, hoje, em48h, hoje, em7d, ...scope.params)
    .first<Record<string, number | null>>();

  const n = (value: number | null | undefined) => Number(value ?? 0);

  return json({
    hoje,
    geradoEm: new Date().toISOString(),
    total: n(row?.total),
    abertas: n(row?.abertas),
    vencidas: n(row?.vencidas),
    vencendo48h: n(row?.vencendo48h),
    vencendo7d: n(row?.vencendo7d),
    aguardando: n(row?.aguardando),
    respondidas: n(row?.respondidas),
    concluidas: n(row?.concluidas),
    semPrazo: n(row?.sem_prazo),
    juridicas: n(row?.juridicas),
    administrativas: n(row?.administrativas),
  });
}
