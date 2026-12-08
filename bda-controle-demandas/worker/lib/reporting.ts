import type { DemandPriority, DemandStatus, DemandType } from '../../shared/types';
import type {
  ReportGroupRow,
  ReportMonthlyPoint,
  ReportResponsibleRow,
  ReportStatusSlice,
} from '../../shared/reports';
import { isTerminalStatus } from '../../shared/heuristics';

export interface ReportDemandRow {
  status: DemandStatus;
  tipo: DemandType;
  prioridade: DemandPriority;
  omOrigemNome: string;
  responsavelInterno: string;
  dataEntrada: string;
  dataLimiteFatal?: string;
  updatedAt: string;
  /** Data efetiva de encerramento; cai para updatedAt em registros antigos. */
  concluidoEm?: string;
}

export interface ReportMetrics {
  total: number;
  abertas: number;
  concluidas: number;
  arquivadas: number;
  encerradas: number;
  vencidas: number;
  semPrazo: number;
  taxaEncerramento: number;
  tempoMedioAtendimentoDias: number | null;
  tempoMedioAbertoDias: number | null;
  porStatus: ReportStatusSlice[];
  porTipo: ReportGroupRow[];
  porPrioridade: ReportGroupRow[];
  porOm: ReportGroupRow[];
  porResponsavel: ReportResponsibleRow[];
  serieMensal: ReportMonthlyPoint[];
}

const STATUS_ORDER: DemandStatus[] = [
  'Nova',
  'Em análise',
  'Aguardando minuta',
  'Em revisão',
  'Respondida',
  'Concluída',
  'Arquivada',
];

const DAY_MS = 86_400_000;

function isoDay(value: string | undefined): string {
  return (value || '').slice(0, 10);
}

function startOfDay(value: string | undefined): number | null {
  const day = isoDay(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const parsed = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(parsed) ? parsed : null;
}

function daysBetween(from: string | undefined, to: string | undefined): number | null {
  const start = startOfDay(from);
  const end = startOfDay(to);
  if (start === null || end === null) return null;
  return Math.max(0, Math.round((end - start) / DAY_MS));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  const total = values.reduce((sum, value) => sum + value, 0);
  return Math.round((total / values.length) * 10) / 10;
}

function percentage(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 1000) / 10;
}

function monthKey(value: string | undefined): string | null {
  const day = isoDay(value);
  return /^\d{4}-\d{2}/.test(day) ? day.slice(0, 7) : null;
}

/** Lista os meses entre duas datas ISO (inclusive), com teto de 24. */
export function monthRange(inicio: string, fim: string): string[] {
  const start = monthKey(inicio);
  const end = monthKey(fim);
  if (!start || !end || start > end) return [];

  const months: string[] = [];
  let [year, month] = start.split('-').map(Number);
  while (months.length < 24) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    months.push(key);
    if (key >= end) break;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return months;
}

function groupRows(
  rows: ReportDemandRow[],
  keyOf: (row: ReportDemandRow) => string,
  referenceDay: string,
  limit?: number
): ReportGroupRow[] {
  const groups = new Map<string, ReportGroupRow>();

  for (const row of rows) {
    const key = keyOf(row).trim() || 'Não informado';
    const current = groups.get(key) ?? {
      chave: key,
      total: 0,
      abertas: 0,
      encerradas: 0,
      vencidas: 0,
    };
    current.total += 1;
    if (isTerminalStatus(row.status)) {
      current.encerradas += 1;
    } else {
      current.abertas += 1;
      if (row.dataLimiteFatal && isoDay(row.dataLimiteFatal) < referenceDay) {
        current.vencidas += 1;
      }
    }
    groups.set(key, current);
  }

  const sorted = Array.from(groups.values()).sort(
    (a, b) => b.total - a.total || a.chave.localeCompare(b.chave, 'pt-BR')
  );
  return typeof limit === 'number' ? sorted.slice(0, limit) : sorted;
}

/**
 * Calcula os indicadores gerenciais a partir das demandas do período.
 * Função pura para permitir testes sem D1.
 */
export function summarizeDemandRows(
  rows: ReportDemandRow[],
  referenceDate = new Date().toISOString().slice(0, 10),
  period?: { inicio: string; fim: string }
): ReportMetrics {
  const today = referenceDate.slice(0, 10);

  const total = rows.length;
  let abertas = 0;
  let concluidas = 0;
  let arquivadas = 0;
  let vencidas = 0;
  let semPrazo = 0;
  let somaEncerradasDias = 0;
  let qtdEncerradasComData = 0;
  let somaAbertasDias = 0;
  let qtdAbertasComData = 0;

  const statusCount = new Map<DemandStatus, number>(
    STATUS_ORDER.map((status) => [status, 0])
  );

  for (const row of rows) {
    statusCount.set(row.status, (statusCount.get(row.status) ?? 0) + 1);

    if (isTerminalStatus(row.status)) {
      if (row.status === 'Concluída') concluidas += 1;
      if (row.status === 'Arquivada') arquivadas += 1;

      const dias = daysBetween(row.dataEntrada, row.concluidoEm ?? row.updatedAt);
      if (dias !== null) {
        somaEncerradasDias += dias;
        qtdEncerradasComData += 1;
      }
      continue;
    }

    abertas += 1;
    if (!row.dataLimiteFatal) {
      semPrazo += 1;
    } else if (isoDay(row.dataLimiteFatal) < today) {
      vencidas += 1;
    }

    const dias = daysBetween(row.dataEntrada, today);
    if (dias !== null) {
      somaAbertasDias += dias;
      qtdAbertasComData += 1;
    }
  }

  const encerradas = concluidas + arquivadas;

  const porStatus: ReportStatusSlice[] = STATUS_ORDER.map((status) => {
    const count = statusCount.get(status) ?? 0;
    return { chave: status, total: count, percentual: percentage(count, total) };
  });

  const porResponsavel: ReportResponsibleRow[] = (() => {
    const groups = new Map<string, ReportResponsibleRow>();
    const times = new Map<string, number[]>();

    for (const row of rows) {
      const key = row.responsavelInterno.trim() || 'Não informado';
      const current = groups.get(key) ?? {
        chave: key,
        total: 0,
        abertas: 0,
        encerradas: 0,
        vencidas: 0,
        tempoMedioDias: null,
      };
      current.total += 1;
      if (isTerminalStatus(row.status)) {
        current.encerradas += 1;
      } else {
        current.abertas += 1;
        if (row.dataLimiteFatal && isoDay(row.dataLimiteFatal) < today) {
          current.vencidas += 1;
        }
      }
      groups.set(key, current);

      const dias = isTerminalStatus(row.status)
        ? daysBetween(row.dataEntrada, row.concluidoEm ?? row.updatedAt)
        : daysBetween(row.dataEntrada, today);
      if (dias !== null) {
        const list = times.get(key) ?? [];
        list.push(dias);
        times.set(key, list);
      }
    }

    return Array.from(groups.values())
      .map((group) => ({
        ...group,
        tempoMedioDias: average(times.get(group.chave) ?? []),
      }))
      .sort((a, b) => b.total - a.total || a.chave.localeCompare(b.chave, 'pt-BR'));
  })();

  const serieMensal: ReportMonthlyPoint[] = (() => {
    if (!period) return [];
    const months = monthRange(period.inicio, period.fim);
    const entradas = new Map<string, number>();
    const encerradasMes = new Map<string, number>();

    for (const row of rows) {
      const entrada = monthKey(row.dataEntrada);
      if (entrada) entradas.set(entrada, (entradas.get(entrada) ?? 0) + 1);

      if (isTerminalStatus(row.status)) {
        const encerramento = monthKey(row.concluidoEm ?? row.updatedAt);
        if (encerramento) {
          encerradasMes.set(encerramento, (encerradasMes.get(encerramento) ?? 0) + 1);
        }
      }
    }

    return months.map((mes) => ({
      mes,
      entradas: entradas.get(mes) ?? 0,
      concluidas: encerradasMes.get(mes) ?? 0,
    }));
  })();

  return {
    total,
    abertas,
    concluidas,
    arquivadas,
    encerradas,
    vencidas,
    semPrazo,
    taxaEncerramento: percentage(encerradas, total),
    tempoMedioAtendimentoDias: average(
      qtdEncerradasComData > 0 ? [somaEncerradasDias / qtdEncerradasComData] : []
    ),
    tempoMedioAbertoDias: average(
      qtdAbertasComData > 0 ? [somaAbertasDias / qtdAbertasComData] : []
    ),
    porStatus,
    porTipo: groupRows(rows, (row) => row.tipo, today),
    porPrioridade: groupRows(rows, (row) => row.prioridade, today),
    porOm: groupRows(rows, (row) => row.omOrigemNome, today, 12),
    porResponsavel,
    serieMensal,
  };
}
