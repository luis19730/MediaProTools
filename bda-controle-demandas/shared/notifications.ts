import type { DemandStatus, NotificationKind } from './types';
import { situacaoPrazo, todayIso } from './deadlines';

export interface DeadlineNotificationCandidate {
  demandaId: string;
  tipo: NotificationKind;
  faixa: string;
  titulo: string;
  mensagem: string;
  dedupeKey: string;
}

/** Menor recorte de demanda necessário para gerar alertas de prazo. */
export interface DeadlineNotificationDemand {
  id: string;
  protocoloNup: string;
  assunto: string;
  status: DemandStatus | string;
  dataLimiteFatal?: string;
}

const KIND_BY_SITUACAO: Record<string, { tipo: NotificationKind; faixa: string; titulo: string }> = {
  vencida: { tipo: 'prazo_vencido', faixa: 'vencido', titulo: 'Prazo fatal vencido' },
  vence_hoje: { tipo: 'prazo_48h', faixa: '48h', titulo: 'Prazo vence hoje' },
  vence_48h: { tipo: 'prazo_48h', faixa: '48h', titulo: 'Prazo em até 48 horas' },
  vence_7d: { tipo: 'prazo_7d', faixa: '7d', titulo: 'Prazo em até 7 dias' },
};

function formatDate(value: string | undefined): string {
  if (!value) return 'não informado';
  const [year, month, day] = value.slice(0, 10).split('-');
  return day && month && year ? `${day}/${month}/${year}` : value;
}

/**
 * Gera os candidatos a notificação a partir da situação real de prazo.
 * A chave de deduplicação evita repetir o mesmo alerta para a mesma demanda.
 */
export function buildDeadlineNotificationCandidates(
  demands: DeadlineNotificationDemand[],
  hoje: string = todayIso()
): DeadlineNotificationCandidate[] {
  const candidates: DeadlineNotificationCandidate[] = [];

  for (const demand of demands) {
    const info = situacaoPrazo(demand.status, demand.dataLimiteFatal, hoje);
    const kind = KIND_BY_SITUACAO[info.situacao];
    if (!kind) continue;

    candidates.push({
      demandaId: demand.id,
      tipo: kind.tipo,
      faixa: kind.faixa,
      titulo: kind.titulo,
      mensagem: `${demand.protocoloNup} • ${demand.assunto} — ${info.rotulo} (prazo fatal: ${formatDate(
        demand.dataLimiteFatal
      )})`,
      dedupeKey: `prazo:${kind.tipo}:${demand.id}`,
    });
  }

  return candidates;
}

export function notificationKindLabel(tipo: NotificationKind): string {
  if (tipo === 'prazo_vencido') return 'Prazo vencido';
  if (tipo === 'prazo_48h') return 'Até 48 horas';
  return 'Até 7 dias';
}
