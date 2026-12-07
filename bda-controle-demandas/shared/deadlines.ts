import type { Demand, DemandStatus } from './types';
import { isTerminalStatus } from './heuristics';

/** Fuso oficial do sistema. Datas de prazo são "date-only" neste fuso. */
export const APP_TIMEZONE = 'America/Sao_Paulo';

export type DeadlineUrgencyLevel =
  | 'concluida'
  | 'atrasada'
  | 'hoje'
  | 'critica_1d'
  | 'urgente_3d'
  | 'atencao_7d'
  | 'normal';

export interface DeadlineEvaluation {
  daysToFatal: number;
  daysToInternal: number;
  urgency: DeadlineUrgencyLevel;
  labelFatal: string;
  labelInternal: string;
  sortWeight: number;
}

export type PrazoSituacao =
  | 'sem_prazo'
  | 'vencida'
  | 'vence_hoje'
  | 'vence_48h'
  | 'vence_7d'
  | 'em_dia'
  | 'concluida';

export interface PrazoInfo {
  /** Diferença em dias de calendário; negativo quando vencido. */
  diasRestantes: number | null;
  situacao: PrazoSituacao;
  rotulo: string;
}

/** Data de hoje (AAAA-MM-DD) no fuso de Brasília. */
export function todayIso(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: APP_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function addDaysIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysFromToday(targetIso: string | undefined, referenceIso?: string): number {
  if (!targetIso || !targetIso.trim()) return 9999;
  const refStr = referenceIso ?? todayIso();
  const target = new Date(`${targetIso.slice(0, 10)}T12:00:00Z`);
  const ref = new Date(`${refStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(target.getTime()) || Number.isNaN(ref.getTime())) return 999;
  return Math.round((target.getTime() - ref.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatDaysLabel(days: number): string {
  if (days < 0) return `Atrasada há ${Math.abs(days)} dia${Math.abs(days) === 1 ? '' : 's'}`;
  if (days === 0) return 'Vence hoje';
  if (days === 1) return 'Falta 1 dia';
  return `Faltam ${days} dias`;
}

/**
 * Classificação única de prazo usada pelo Worker (relatórios/exportação)
 * e pela interface (badges/cores), evitando divergência entre telas.
 */
export function situacaoPrazo(
  status: DemandStatus | string,
  prazo: string | null | undefined,
  hoje: string = todayIso()
): PrazoInfo {
  if (isTerminalStatus(status as DemandStatus)) {
    return { diasRestantes: null, situacao: 'concluida', rotulo: 'Concluída' };
  }
  if (!prazo || !prazo.trim()) {
    return { diasRestantes: null, situacao: 'sem_prazo', rotulo: 'Sem prazo' };
  }

  const dias = diffDaysFromToday(prazo, hoje);
  if (dias < 0) {
    return {
      diasRestantes: dias,
      situacao: 'vencida',
      rotulo: formatDaysLabel(dias),
    };
  }
  if (dias === 0) return { diasRestantes: 0, situacao: 'vence_hoje', rotulo: 'Vence hoje' };
  if (dias <= 2) return { diasRestantes: dias, situacao: 'vence_48h', rotulo: `≤ 48h (${dias}d)` };
  if (dias <= 7) return { diasRestantes: dias, situacao: 'vence_7d', rotulo: `≤ 7 dias (${dias}d)` };
  return { diasRestantes: dias, situacao: 'em_dia', rotulo: formatDaysLabel(dias) };
}

export function evaluateDeadline(
  dataLimiteFatal: string | undefined,
  prazoInternoRevisao: string | undefined,
  status: DemandStatus,
  referenceIso?: string
): DeadlineEvaluation {
  const hasFatal = Boolean(dataLimiteFatal && dataLimiteFatal.trim());
  const hasInternal = Boolean(prazoInternoRevisao && prazoInternoRevisao.trim());
  const daysToFatal = hasFatal ? diffDaysFromToday(dataLimiteFatal, referenceIso) : 9999;
  const daysToInternal = hasInternal ? diffDaysFromToday(prazoInternoRevisao, referenceIso) : 9999;

  if (isTerminalStatus(status)) {
    return {
      daysToFatal,
      daysToInternal,
      urgency: 'concluida',
      labelFatal: status,
      labelInternal: hasInternal ? formatDaysLabel(daysToInternal) : 'Não informado',
      sortWeight: 10000 + daysToFatal,
    };
  }

  if (!hasFatal) {
    return {
      daysToFatal,
      daysToInternal,
      urgency: 'normal',
      labelFatal: 'Prazo não informado',
      labelInternal: hasInternal ? formatDaysLabel(daysToInternal) : 'Não informado',
      sortWeight: 5000,
    };
  }

  let urgency: DeadlineUrgencyLevel = 'normal';
  if (daysToFatal < 0) urgency = 'atrasada';
  else if (daysToFatal === 0) urgency = 'hoje';
  else if (daysToFatal === 1) urgency = 'critica_1d';
  else if (daysToFatal <= 3) urgency = 'urgente_3d';
  else if (daysToFatal <= 7) urgency = 'atencao_7d';

  return {
    daysToFatal,
    daysToInternal,
    urgency,
    labelFatal: formatDaysLabel(daysToFatal),
    labelInternal: hasInternal ? formatDaysLabel(daysToInternal) : 'Não informado',
    sortWeight: daysToFatal,
  };
}

export function sortDemandsByUrgency(demands: Demand[], referenceIso?: string): Demand[] {
  const prioRank: Record<Demand['prioridade'], number> = {
    Urgente: 0,
    Alta: 1,
    Média: 2,
    Baixa: 3,
  };

  return [...demands].sort((a, b) => {
    const evalA = evaluateDeadline(a.dataLimiteFatal, a.prazoInternoRevisao, a.status, referenceIso);
    const evalB = evaluateDeadline(b.dataLimiteFatal, b.prazoInternoRevisao, b.status, referenceIso);
    if (evalA.sortWeight !== evalB.sortWeight) return evalA.sortWeight - evalB.sortWeight;
    return prioRank[a.prioridade] - prioRank[b.prioridade];
  });
}
