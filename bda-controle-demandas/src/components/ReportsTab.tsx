import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FolderOpen,
  Printer,
  RefreshCw,
  Scale,
  Target,
  Timer,
  TrendingUp,
  Users,
} from 'lucide-react';
import type { Demand, DemandPriority, DemandStatus, DemandType, OmRecord } from '../../shared/types';
import type { ReportSummary } from '../../shared/reports';
import {
  downloadReportCsv,
  fetchReportSummary,
  type ReportQueryParams,
} from '../services/apiClient';
import { summarizeDemandRows, type ReportDemandRow } from '../../worker/lib/reporting';

interface ReportsTabProps {
  demands: Demand[];
  oms: OmRecord[];
}

type PeriodPreset = '30d' | '90d' | '12m' | 'ano' | 'custom';

const PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: '30d', label: 'Últimos 30 dias' },
  { value: '90d', label: 'Últimos 90 dias' },
  { value: '12m', label: 'Últimos 12 meses' },
  { value: 'ano', label: 'Ano corrente' },
  { value: 'custom', label: 'Período personalizado' },
];

function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function rangeForPreset(preset: Exclude<PeriodPreset, 'custom'>): { inicio: string; fim: string } {
  const now = new Date();
  const fim = isoDay(now);
  if (preset === '30d' || preset === '90d') {
    const days = preset === '30d' ? 29 : 89;
    const start = new Date(now);
    start.setUTCDate(start.getUTCDate() - days);
    return { inicio: isoDay(start), fim };
  }
  if (preset === 'ano') {
    return { inicio: `${now.getUTCFullYear()}-01-01`, fim };
  }
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  return { inicio: isoDay(start), fim };
}

function formatDate(value: string | undefined): string {
  if (!value) return '—';
  const [year, month, day] = value.slice(0, 10).split('-');
  return day && month && year ? `${day}/${month}/${year}` : value;
}

function formatMonth(value: string): string {
  const [year, month] = value.split('-');
  const names = [
    'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
    'jul', 'ago', 'set', 'out', 'nov', 'dez',
  ];
  const index = Number(month) - 1;
  return names[index] ? `${names[index]}/${year.slice(2)}` : value;
}

function formatDays(value: number | null): string {
  if (value === null) return '—';
  return `${value.toFixed(1).replace('.', ',')} dia${value === 1 ? '' : 's'}`;
}

function toReportRow(demand: Demand): ReportDemandRow {
  return {
    status: demand.status as DemandStatus,
    tipo: demand.tipo as DemandType,
    prioridade: demand.prioridade as DemandPriority,
    omOrigemNome: demand.omOrigemNome,
    responsavelInterno: demand.responsavelInterno,
    dataEntrada: demand.dataEntrada,
    ...(demand.dataLimiteFatal ? { dataLimiteFatal: demand.dataLimiteFatal } : {}),
    updatedAt: demand.atualizadoEm,
  };
}

export const ReportsTab: React.FC<ReportsTabProps> = ({ demands, oms }) => {
  const [preset, setPreset] = useState<PeriodPreset>('12m');
  const initialRange = useMemo(() => rangeForPreset('12m'), []);
  const [inicio, setInicio] = useState(initialRange.inicio);
  const [fim, setFim] = useState(initialRange.fim);
  const [omOrigemId, setOmOrigemId] = useState('');
  const [summary, setSummary] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usingLocal, setUsingLocal] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    if (preset !== 'custom') {
      const range = rangeForPreset(preset);
      setInicio(range.inicio);
      setFim(range.fim);
    }
  }, [preset]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const params: ReportQueryParams = { inicio, fim, ...(omOrigemId ? { om_origem_id: omOrigemId } : {}) };
    fetchReportSummary(params)
      .then((data) => {
        if (!active) return;
        setSummary(data);
        setUsingLocal(false);
      })
      .catch((err) => {
        if (!active) return;
        // Modo demo/offline: calcula com os dados já carregados no navegador.
        const inRange = demands.filter((demand) => {
          if (omOrigemId && demand.omOrigemId !== omOrigemId) return false;
          const day = demand.dataEntrada.slice(0, 10);
          return day >= inicio && day <= fim;
        });
        const metrics = summarizeDemandRows(
          inRange.map(toReportRow),
          new Date().toISOString().slice(0, 10),
          { inicio, fim }
        );
        setSummary({
          geradoEm: new Date().toISOString(),
          periodo: { inicio, fim },
          ...metrics,
          truncated: false,
          totalConsiderado: inRange.length,
        });
        setUsingLocal(true);
        setError(
          err instanceof Error
            ? `Não foi possível consultar o servidor (${err.message}). Exibindo cálculo local.`
            : 'Não foi possível consultar o servidor. Exibindo cálculo local.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [inicio, fim, omOrigemId, demands, refreshKey]);

  const maxMonthly = useMemo(() => {
    if (!summary) return 1;
    return Math.max(1, ...summary.serieMensal.map((p) => Math.max(p.entradas, p.concluidas)));
  }, [summary]);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadReportCsv({
        inicio,
        fim,
        ...(omOrigemId ? { om_origem_id: omOrigemId } : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar o relatório.');
    } finally {
      setExporting(false);
    }
  };

  const refresh = () => setRefreshKey((current) => current + 1);

  const tableFor = (title: string, icon: React.ReactNode, rows: ReportSummary['porTipo']) => (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          {icon} {title}
        </h3>
        <span className="muted-text">{rows.length} grupos</span>
      </div>
      {rows.length === 0 ? (
        <p className="muted-text">Sem dados no período selecionado.</p>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Grupo</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th style={{ textAlign: 'right' }}>Abertas</th>
                <th style={{ textAlign: 'right' }}>Encerradas</th>
                <th style={{ textAlign: 'right' }}>Vencidas</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.chave}>
                  <td style={{ fontWeight: 600 }}>{row.chave}</td>
                  <td style={{ textAlign: 'right' }}>{row.total}</td>
                  <td style={{ textAlign: 'right' }}>{row.abertas}</td>
                  <td style={{ textAlign: 'right' }}>{row.encerradas}</td>
                  <td style={{ textAlign: 'right', color: row.vencidas > 0 ? '#dc2626' : undefined }}>
                    {row.vencidas}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card report-controls">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title">
            <BarChart3 size={18} /> Relatórios e Indicadores
          </h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExport}
              disabled={exporting || loading}
            >
              <Download size={15} /> {exporting ? 'Exportando...' : 'Exportar CSV'}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> Imprimir
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={refresh} disabled={loading}>
              <RefreshCw size={15} /> Atualizar
            </button>
          </div>
        </div>

        <div className="filters-grid">
          <div>
            <label className="field-label">Período</label>
            <select
              className="select"
              value={preset}
              onChange={(e) => setPreset(e.target.value as PeriodPreset)}
            >
              {PRESETS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Data inicial (entrada)</label>
            <input
              type="date"
              className="input"
              value={inicio}
              max={fim}
              onChange={(e) => {
                setPreset('custom');
                setInicio(e.target.value);
              }}
            />
          </div>
          <div>
            <label className="field-label">Data final (entrada)</label>
            <input
              type="date"
              className="input"
              value={fim}
              min={inicio}
              onChange={(e) => {
                setPreset('custom');
                setFim(e.target.value);
              }}
            />
          </div>
          <div>
            <label className="field-label">OM de origem</label>
            <select
              className="select"
              value={omOrigemId}
              onChange={(e) => setOmOrigemId(e.target.value)}
            >
              <option value="">Todas as OMs</option>
              {oms.map((om) => (
                <option key={om.id} value={om.id}>
                  {om.sigla} — {om.nome}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="muted-text" style={{ marginTop: 10, fontSize: 12.5 }}>
          Período considerado: <strong>{formatDate(inicio)}</strong> a <strong>{formatDate(fim)}</strong>
          {summary ? ` · ${summary.totalConsiderado} demanda(s) no recorte` : ''}
          {usingLocal ? ' · cálculo local (sem conexão com o servidor)' : ''}
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-warning">
          <AlertTriangle size={17} />
          <span>{error}</span>
        </div>
      )}

      {loading && !summary ? (
        <div className="card">
          <p className="muted-text">Carregando indicadores...</p>
        </div>
      ) : summary ? (
        <>
          <div className="kpi-grid report-kpis">
            <div className="kpi-card">
              <div>
                <div className="kpi-label">Total no período</div>
                <div className="kpi-value">{summary.total}</div>
                <div className="kpi-sub">Demandas com entrada no recorte</div>
              </div>
              <div className="kpi-icon">
                <FileText size={20} />
              </div>
            </div>

            <div className="kpi-card kpi-info">
              <div>
                <div className="kpi-label">Em aberto</div>
                <div className="kpi-value">{summary.abertas}</div>
                <div className="kpi-sub">{summary.semPrazo} sem prazo informado</div>
              </div>
              <div className="kpi-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
                <FolderOpen size={20} />
              </div>
            </div>

            <div className="kpi-card kpi-success">
              <div>
                <div className="kpi-label">Encerradas</div>
                <div className="kpi-value">{summary.encerradas}</div>
                <div className="kpi-sub">
                  {summary.concluidas} concluídas · {summary.arquivadas} arquivadas
                </div>
              </div>
              <div className="kpi-icon" style={{ background: '#dcfce7', color: '#15803d' }}>
                <CheckCircle2 size={20} />
              </div>
            </div>

            <div className="kpi-card kpi-danger">
              <div>
                <div className="kpi-label">Vencidas em aberto</div>
                <div className="kpi-value" style={{ color: summary.vencidas > 0 ? '#dc2626' : undefined }}>
                  {summary.vencidas}
                </div>
                <div className="kpi-sub">Prazo fatal anterior a hoje</div>
              </div>
              <div className="kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
                <Clock size={20} />
              </div>
            </div>

            <div className="kpi-card kpi-warning">
              <div>
                <div className="kpi-label">Taxa de encerramento</div>
                <div className="kpi-value">{summary.taxaEncerramento}%</div>
                <div className="kpi-sub">Encerradas sobre o total</div>
              </div>
              <div className="kpi-icon" style={{ background: '#fff7ed', color: '#c2410c' }}>
                <Target size={20} />
              </div>
            </div>

            <div className="kpi-card">
              <div>
                <div className="kpi-label">Tempo médio de atendimento</div>
                <div className="kpi-value" style={{ fontSize: 22 }}>
                  {formatDays(summary.tempoMedioAtendimentoDias)}
                </div>
                <div className="kpi-sub">
                  Em aberto: {formatDays(summary.tempoMedioAbertoDias)}
                </div>
              </div>
              <div className="kpi-icon" style={{ background: '#f5f7ef', color: '#556b2f' }}>
                <Timer size={20} />
              </div>
            </div>
          </div>

          <div className="charts-grid">
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <TrendingUp size={17} /> Distribuição por Status
                </h3>
                <span className="muted-text">{summary.total} registros</span>
              </div>
              {summary.porStatus.map((item) => (
                <div key={item.chave} className="bar-row">
                  <span style={{ fontWeight: 600 }}>{item.chave}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${Math.min(100, item.percentual)}%` }} />
                  </div>
                  <span style={{ textAlign: 'right', fontWeight: 700 }}>
                    {item.total}
                    <span className="muted-text" style={{ fontWeight: 400, fontSize: 11 }}>
                      {' '}
                      ({item.percentual}%)
                    </span>
                  </span>
                </div>
              ))}
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <BarChart3 size={17} /> Série Mensal
                </h3>
                <span className="muted-text">Entradas × encerramentos</span>
              </div>
              {summary.serieMensal.length === 0 ? (
                <p className="muted-text">Sem dados no período selecionado.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Mês</th>
                        <th style={{ width: '42%' }}>Entradas</th>
                        <th style={{ width: '42%' }}>Encerradas</th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.serieMensal.map((point) => (
                        <tr key={point.mes}>
                          <td style={{ fontWeight: 600 }}>{formatMonth(point.mes)}</td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div className="bar-track" style={{ flex: 1 }}>
                                <div
                                  className="bar-fill"
                                  style={{ width: `${(point.entradas / maxMonthly) * 100}%` }}
                                />
                              </div>
                              <span style={{ fontWeight: 700, minWidth: 22, textAlign: 'right' }}>
                                {point.entradas}
                              </span>
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                              <div className="bar-track" style={{ flex: 1 }}>
                                <div
                                  className="bar-fill"
                                  style={{
                                    width: `${(point.concluidas / maxMonthly) * 100}%`,
                                    background: 'linear-gradient(90deg, #15803d, #166534)',
                                  }}
                                />
                              </div>
                              <span style={{ fontWeight: 700, minWidth: 22, textAlign: 'right' }}>
                                {point.concluidas}
                              </span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="muted-text" style={{ marginTop: 8, fontSize: 11.5 }}>
                Encerramentos usam a última atualização do registro.
              </div>
            </div>
          </div>

          {tableFor('Por Tipo', <FileText size={17} />, summary.porTipo)}
          {tableFor('Por Prioridade', <AlertTriangle size={17} />, summary.porPrioridade)}
          {tableFor('Por OM de Origem', <Scale size={17} />, summary.porOm)}

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">
                <Users size={17} /> Produtividade por Responsável
              </h3>
              <span className="muted-text">{summary.porResponsavel.length} responsáveis</span>
            </div>
            {summary.porResponsavel.length === 0 ? (
              <p className="muted-text">Sem dados no período selecionado.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Responsável</th>
                      <th style={{ textAlign: 'right' }}>Total</th>
                      <th style={{ textAlign: 'right' }}>Abertas</th>
                      <th style={{ textAlign: 'right' }}>Encerradas</th>
                      <th style={{ textAlign: 'right' }}>Vencidas</th>
                      <th style={{ textAlign: 'right' }}>Tempo médio</th>
                    </tr>
                  </thead>
                  <tbody>
                    {summary.porResponsavel.map((row) => (
                      <tr key={row.chave}>
                        <td style={{ fontWeight: 600 }}>{row.chave}</td>
                        <td style={{ textAlign: 'right' }}>{row.total}</td>
                        <td style={{ textAlign: 'right' }}>{row.abertas}</td>
                        <td style={{ textAlign: 'right' }}>{row.encerradas}</td>
                        <td style={{ textAlign: 'right', color: row.vencidas > 0 ? '#dc2626' : undefined }}>
                          {row.vencidas}
                        </td>
                        <td style={{ textAlign: 'right' }}>{formatDays(row.tempoMedioDias)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {summary.truncated && (
            <div className="alert-banner alert-warning">
              <AlertTriangle size={17} />
              <span>
                O período possui mais demandas do que o limite do relatório. Os indicadores consideram
                as primeiras {summary.totalConsiderado} demandas. Reduza o período para um recorte completo.
              </span>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
