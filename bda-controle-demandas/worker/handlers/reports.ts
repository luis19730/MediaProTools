import type { AuthUser, Env } from '../index';
import type { DemandPriority, DemandStatus, DemandType } from '../../shared/types';
import type { ReportGroupRow, ReportSummary } from '../../shared/reports';
import { HttpError, json } from '../lib/http';
import { demandScope } from '../lib/scope';
import { todayIso } from '../../shared/deadlines';
import { summarizeDemandRows, type ReportDemandRow } from '../lib/reporting';

const MAX_ROWS = 5000;

interface ReportRow {
  status: string;
  tipo: string;
  prioridade: string;
  om_origem_nome: string;
  responsavel_interno: string;
  data_entrada: string;
  data_limite_fatal: string | null;
  updated_at: string;
  concluido_em: string | null;
}

function isoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(match) ? match : null;
}

function defaultPeriod(): { inicio: string; fim: string } {
  const now = new Date();
  const fim = todayIso();
  const inicio = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  return { inicio: inicio.toISOString().slice(0, 10), fim };
}

function resolvePeriod(url: URL): { inicio: string; fim: string } {
  const fallback = defaultPeriod();
  const inicio = isoDate(url.searchParams.get('inicio')) ?? fallback.inicio;
  const fim = isoDate(url.searchParams.get('fim')) ?? fallback.fim;
  if (inicio > fim) return { inicio: fim, fim: inicio };
  return { inicio, fim };
}

interface ReportQuery {
  rows: ReportRow[];
  period: { inicio: string; fim: string };
  omOrigemId: string | null;
  truncated: boolean;
}

async function loadReportRows(url: URL, env: Env, user: AuthUser): Promise<ReportQuery> {
  const period = resolvePeriod(url);
  const omOrigemId = (url.searchParams.get('om_origem_id') || '').trim() || null;
  const scope = demandScope(user);

  const filters = [
    'deleted_at IS NULL',
    'date(data_entrada) >= date(?)',
    'date(data_entrada) <= date(?)',
  ];
  const params: (string | number)[] = [period.inicio, period.fim];

  if (omOrigemId) {
    filters.push('om_origem_id = ?');
    params.push(omOrigemId);
  }

  const result = await env.DB.prepare(
    `SELECT status, tipo, prioridade, om_origem_nome, responsavel_interno,
            data_entrada, data_limite_fatal, updated_at, concluido_em
       FROM demands
      WHERE ${filters.join(' AND ')}${scope.clause}
      ORDER BY data_entrada ASC
      LIMIT ${MAX_ROWS + 1}`
  )
    .bind(...params, ...scope.params)
    .all<ReportRow>();

  const rows = result.results ?? [];
  return {
    rows: rows.slice(0, MAX_ROWS),
    period,
    omOrigemId,
    truncated: rows.length > MAX_ROWS,
  };
}

function toReportRows(rows: ReportRow[]): ReportDemandRow[] {
  return rows.map((row) => ({
    status: row.status as DemandStatus,
    tipo: row.tipo as DemandType,
    prioridade: row.prioridade as DemandPriority,
    omOrigemNome: row.om_origem_nome || '',
    responsavelInterno: row.responsavel_interno || '',
    dataEntrada: row.data_entrada,
    ...(row.data_limite_fatal ? { dataLimiteFatal: row.data_limite_fatal } : {}),
    updatedAt: row.updated_at,
    ...(row.concluido_em ? { concluidoEm: row.concluido_em } : {}),
  }));
}

function buildSummary(query: ReportQuery): ReportSummary {
  const metrics = summarizeDemandRows(
    toReportRows(query.rows),
    todayIso(),
    query.period
  );

  return {
    geradoEm: new Date().toISOString(),
    periodo: query.period,
    ...metrics,
    truncated: query.truncated,
    totalConsiderado: query.rows.length,
  };
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

function groupSection(title: string, rows: ReportGroupRow[]): string[] {
  const lines = [``, csvCell(title), `Grupo;Total;Abertas;Encerradas;Vencidas`];
  for (const row of rows) {
    lines.push(
      [
        csvCell(row.chave),
        row.total,
        row.abertas,
        row.encerradas,
        row.vencidas,
      ].join(';')
    );
  }
  return lines;
}

function buildReportCsv(summary: ReportSummary): string {
  const lines: string[] = [
    `Relatório gerencial de demandas`,
    `Período;${summary.periodo.inicio};${summary.periodo.fim}`,
    `Gerado em;${summary.geradoEm}`,
    ``,
    `Indicador;Valor`,
    `Total de demandas;${summary.total}`,
    `Abertas;${summary.abertas}`,
    `Concluídas;${summary.concluidas}`,
    `Arquivadas;${summary.arquivadas}`,
    `Encerradas;${summary.encerradas}`,
    `Vencidas;${summary.vencidas}`,
    `Sem prazo;${summary.semPrazo}`,
    `Taxa de encerramento (%);${summary.taxaEncerramento}`,
    `Tempo médio de atendimento (dias);${summary.tempoMedioAtendimentoDias ?? ''}`,
    `Tempo médio em aberto (dias);${summary.tempoMedioAbertoDias ?? ''}`,
  ];

  lines.push(``, csvCell('Distribuição por status'), `Status;Total;Percentual (%)`);
  for (const item of summary.porStatus) {
    lines.push([csvCell(item.chave), item.total, item.percentual].join(';'));
  }

  lines.push(...groupSection('Distribuição por tipo', summary.porTipo));
  lines.push(...groupSection('Distribuição por prioridade', summary.porPrioridade));
  lines.push(...groupSection('Distribuição por OM de origem', summary.porOm));

  lines.push(``, csvCell('Produtividade por responsável'), `Responsável;Total;Abertas;Encerradas;Vencidas;Tempo médio (dias)`);
  for (const row of summary.porResponsavel) {
    lines.push(
      [
        csvCell(row.chave),
        row.total,
        row.abertas,
        row.encerradas,
        row.vencidas,
        row.tempoMedioDias ?? '',
      ].join(';')
    );
  }

  lines.push(``, csvCell('Série mensal'), `Mês;Entradas;Encerradas no mês`);
  for (const point of summary.serieMensal) {
    lines.push([csvCell(point.mes), point.entradas, point.concluidas].join(';'));
  }

  if (summary.truncated) {
    lines.push(``, `Aviso;Relatório limitado a ${summary.totalConsiderado} demandas do período.`);
  }

  return '\uFEFF' + lines.join('\r\n');
}

/**
 * GET /api/reports/summary
 * Relatório gerencial calculado no Worker. O período filtra a data de entrada.
 */
export async function handleReports(
  request: Request,
  env: Env,
  user: AuthUser
): Promise<Response> {
  if (request.method !== 'GET') {
    throw new HttpError(405, 'Método não permitido.', 'method_not_allowed');
  }

  const url = new URL(request.url);
  const query = await loadReportRows(url, env, user);
  const summary = buildSummary(query);

  if (url.pathname === '/api/reports/export.csv') {
    return new Response(buildReportCsv(summary), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="relatorio-demandas-${summary.periodo.fim}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (url.pathname !== '/api/reports/summary') {
    throw new HttpError(404, 'Rota de relatórios não encontrada.', 'route_not_found');
  }

  return json(summary);
}
