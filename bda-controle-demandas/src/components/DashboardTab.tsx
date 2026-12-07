import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Filter,
  FolderOpen,
  Hourglass,
  Printer,
  Scale,
  Search,
  Sparkles,
} from 'lucide-react';
import type { Demand, DemandPriority, DemandStatus, DemandType, OmRecord } from '../../shared/types';
import { evaluateDeadline, situacaoPrazo, sortDemandsByUrgency } from '../../shared/deadlines';
import { isTerminalStatus } from '../../shared/heuristics';
import { DeadlineBadge, PriorityBadge, StatusBadge, TipoBadge } from './BrasaoBdaAmv';
import {
  downloadDemandsCsv,
  fetchDashboardSummary,
  type DashboardSummary,
  type DemandQueryParams,
  type PrazoFilter,
} from '../services/apiClient';

interface DashboardTabProps {
  demands: Demand[];
  oms: OmRecord[];
  mode?: 'dashboard' | 'demandas';
  onOpenDemand: (demand: Demand) => void;
  onNewDemand: () => void;
  onOpenSmartReader: () => void;
  onRefresh: () => Promise<void>;
  canEdit: boolean;
}

const ALL_STATUSES: DemandStatus[] = [
  'Nova',
  'Em análise',
  'Aguardando minuta',
  'Em revisão',
  'Respondida',
  'Concluída',
  'Arquivada',
];

type StatusFilter = 'ALL' | DemandStatus | 'ABERTAS' | 'AGUARDANDO' | 'CONCLUIDAS';
type PrazoFilterOption = 'ALL' | PrazoFilter;

const STATUS_FILTER_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'Todos os status' },
  { value: 'ABERTAS', label: 'Abertas (não concluídas)' },
  ...ALL_STATUSES.map((status) => ({ value: status as StatusFilter, label: status })),
  { value: 'AGUARDANDO', label: 'Aguardando despacho (minuta/revisão)' },
  { value: 'CONCLUIDAS', label: 'Concluídas / Arquivadas' },
];

const PRAZO_FILTER_OPTIONS: { value: PrazoFilterOption; label: string }[] = [
  { value: 'ALL', label: 'Qualquer prazo' },
  { value: 'vencidas', label: 'Vencidas' },
  { value: 'hoje', label: 'Vencem hoje' },
  { value: '48h', label: 'Vencem em até 48h' },
  { value: '7d', label: 'Vencem em até 7 dias' },
  { value: 'sem_prazo', label: 'Sem prazo informado' },
];

function matchesStatusFilter(demand: Demand, filter: StatusFilter): boolean {
  if (filter === 'ALL') return true;
  if (filter === 'ABERTAS') return !isTerminalStatus(demand.status);
  if (filter === 'AGUARDANDO') {
    return demand.status === 'Aguardando minuta' || demand.status === 'Em revisão';
  }
  if (filter === 'CONCLUIDAS') return isTerminalStatus(demand.status);
  return demand.status === filter;
}

function matchesPrazoFilter(demand: Demand, filter: PrazoFilterOption): boolean {
  if (filter === 'ALL') return true;
  const situacao = situacaoPrazo(demand.status, demand.dataLimiteFatal).situacao;
  if (filter === 'vencidas') return situacao === 'vencida';
  if (filter === 'hoje') return situacao === 'vence_hoje';
  if (filter === '48h') return situacao === 'vence_hoje' || situacao === 'vence_48h';
  if (filter === '7d') {
    return situacao === 'vence_hoje' || situacao === 'vence_48h' || situacao === 'vence_7d';
  }
  return situacao === 'sem_prazo';
}

interface UrlState {
  q: string;
  tipo: 'ALL' | DemandType;
  status: StatusFilter;
  om: string;
  resp: string;
  prio: 'ALL' | DemandPriority;
  prazo: PrazoFilterOption;
}

function readUrlState(): UrlState {
  const params = new URLSearchParams(window.location.search);
  const prazo = params.get('prazo') as PrazoFilterOption | null;
  const tipo = params.get('tipo') as 'ALL' | DemandType | null;
  const status = params.get('status') as StatusFilter | null;
  const prioridade = params.get('prioridade') as 'ALL' | DemandPriority | null;

  return {
    q: params.get('q') || '',
    tipo: tipo === 'Jurídica' || tipo === 'Administrativa' ? tipo : 'ALL',
    status:
      status && STATUS_FILTER_OPTIONS.some((option) => option.value === status) ? status : 'ALL',
    om: params.get('om') || 'ALL',
    resp: params.get('resp') || 'ALL',
    prio:
      prioridade === 'Urgente' || prioridade === 'Alta' || prioridade === 'Média' || prioridade === 'Baixa'
        ? prioridade
        : 'ALL',
    prazo: prazo && PRAZO_FILTER_OPTIONS.some((option) => option.value === prazo) ? prazo : 'ALL',
  };
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  demands,
  oms,
  mode = 'dashboard',
  onOpenDemand,
  onNewDemand,
  onOpenSmartReader,
  onRefresh,
  canEdit,
}) => {
  const initial = useMemo(readUrlState, []);

  const [search, setSearch] = useState(initial.q);
  const [filterTipo, setFilterTipo] = useState<'ALL' | DemandType>(initial.tipo);
  const [filterStatus, setFilterStatus] = useState<StatusFilter>(initial.status);
  const [filterOm, setFilterOm] = useState<string>(initial.om);
  const [filterPrio, setFilterPrio] = useState<'ALL' | DemandPriority>(initial.prio);
  const [filterResp, setFilterResp] = useState<string>(initial.resp);
  const [filterPrazo, setFilterPrazo] = useState<PrazoFilterOption>(initial.prazo);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  // Mantém os filtros na URL (recarregar/voltar preserva a triagem).
  useEffect(() => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (filterTipo !== 'ALL') params.set('tipo', filterTipo);
    if (filterStatus !== 'ALL') params.set('status', filterStatus);
    if (filterOm !== 'ALL') params.set('om', filterOm);
    if (filterResp !== 'ALL') params.set('resp', filterResp);
    if (filterPrio !== 'ALL') params.set('prioridade', filterPrio);
    if (filterPrazo !== 'ALL') params.set('prazo', filterPrazo);

    const query = params.toString();
    window.history.replaceState(
      window.history.state,
      '',
      query ? `${window.location.pathname}?${query}` : window.location.pathname
    );
  }, [search, filterTipo, filterStatus, filterOm, filterResp, filterPrio, filterPrazo]);

  // Cards vêm do Worker; se falhar, usa o mesmo cálculo local (nunca fica vazio).
  useEffect(() => {
    let active = true;
    fetchDashboardSummary()
      .then((data) => {
        if (active) setSummary(data);
      })
      .catch(() => {
        if (active) setSummary(null);
      });
    return () => {
      active = false;
    };
  }, [demands]);

  const localKpis = useMemo(() => {
    let abertas = 0;
    let vencendo48h = 0;
    let vencidas = 0;
    let aguardando = 0;
    let concluidas = 0;
    let semPrazo = 0;

    for (const demand of demands) {
      if (isTerminalStatus(demand.status)) {
        concluidas++;
        continue;
      }
      abertas++;
      if (demand.status === 'Aguardando minuta' || demand.status === 'Em revisão') aguardando++;

      const situacao = situacaoPrazo(demand.status, demand.dataLimiteFatal).situacao;
      if (situacao === 'vencida') vencidas++;
      else if (situacao === 'vence_hoje' || situacao === 'vence_48h') vencendo48h++;
      else if (situacao === 'sem_prazo') semPrazo++;
    }

    return { abertas, vencendo48h, vencidas, aguardando, concluidas, semPrazo };
  }, [demands]);

  const kpis = {
    abertas: summary?.abertas ?? localKpis.abertas,
    vencendo48h: summary?.vencendo48h ?? localKpis.vencendo48h,
    vencidas: summary?.vencidas ?? localKpis.vencidas,
    aguardando: summary?.aguardando ?? localKpis.aguardando,
    concluidas: summary?.concluidas ?? localKpis.concluidas,
  };

  const responsaveisUnicos = useMemo(
    () => Array.from(new Set(demands.map((d) => d.responsavelInterno).filter(Boolean))).sort(),
    [demands]
  );

  const statusBreakdown = useMemo(() => {
    const max = Math.max(1, demands.length);
    return ALL_STATUSES.map((status) => {
      const count = demands.filter((d) => d.status === status).length;
      return { status, count, pct: Math.round((count / max) * 100) };
    });
  }, [demands]);

  const omBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    for (const demand of demands) {
      counts.set(demand.omOrigemNome, (counts.get(demand.omOrigemNome) || 0) + 1);
    }
    const entries = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7);
    const max = Math.max(1, entries[0]?.[1] || 1);
    return entries.map(([nome, count]) => ({ nome, count, pct: Math.round((count / max) * 100) }));
  }, [demands]);

  const filteredQueue = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = demands.filter((demand) => {
      if (filterTipo !== 'ALL' && demand.tipo !== filterTipo) return false;
      if (!matchesStatusFilter(demand, filterStatus)) return false;
      if (filterPrio !== 'ALL' && demand.prioridade !== filterPrio) return false;

      if (filterOm !== 'ALL') {
        const om = oms.find((item) => item.id === filterOm);
        const matchesOm =
          demand.omOrigemId === filterOm ||
          (om && (demand.omOrigemNome === om.nome || demand.omOrigemNome === om.sigla));
        if (!matchesOm) return false;
      }

      if (filterResp !== 'ALL' && demand.responsavelInterno !== filterResp) return false;
      if (!matchesPrazoFilter(demand, filterPrazo)) return false;

      if (query) {
        const hay = `${demand.protocoloNup} ${demand.assunto} ${demand.omOrigemNome} ${demand.orgaoDemandante} ${demand.responsavelInterno} ${demand.partesEnvolvidas.map((p) => p.nome).join(' ')}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      return true;
    });
    return sortDemandsByUrgency(list);
  }, [demands, oms, search, filterTipo, filterStatus, filterOm, filterPrio, filterResp, filterPrazo]);

  const totalJur = demands.filter((d) => d.tipo === 'Jurídica').length;
  const totalAdm = demands.filter((d) => d.tipo === 'Administrativa').length;
  const pctJur = demands.length ? Math.round((totalJur / demands.length) * 100) : 0;

  const activeFilterCount =
    (search.trim() ? 1 : 0) +
    (filterTipo !== 'ALL' ? 1 : 0) +
    (filterStatus !== 'ALL' ? 1 : 0) +
    (filterOm !== 'ALL' ? 1 : 0) +
    (filterPrio !== 'ALL' ? 1 : 0) +
    (filterResp !== 'ALL' ? 1 : 0) +
    (filterPrazo !== 'ALL' ? 1 : 0);

  const clearFilters = () => {
    setSearch('');
    setFilterTipo('ALL');
    setFilterStatus('ALL');
    setFilterOm('ALL');
    setFilterPrio('ALL');
    setFilterResp('ALL');
    setFilterPrazo('ALL');
  };

  const applyCardFilter = (card: 'abertas' | 'vencendo48h' | 'vencidas' | 'aguardando' | 'concluidas') => {
    const isActive =
      card === 'abertas'
        ? filterStatus === 'ABERTAS'
        : card === 'vencendo48h'
          ? filterPrazo === '48h'
          : card === 'vencidas'
            ? filterPrazo === 'vencidas'
            : card === 'aguardando'
              ? filterStatus === 'AGUARDANDO'
              : filterStatus === 'CONCLUIDAS';

    // Clicar no card já selecionado remove o filtro (comportamento de alternância).
    setFilterPrazo('ALL');
    setFilterStatus(isActive ? 'ALL' : card === 'abertas' ? 'ABERTAS' : 'ALL');
    if (isActive) return;

    if (card === 'vencendo48h') setFilterPrazo('48h');
    if (card === 'vencidas') setFilterPrazo('vencidas');
    if (card === 'aguardando') setFilterStatus('AGUARDANDO');
    if (card === 'concluidas') setFilterStatus('CONCLUIDAS');
  };

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const params: DemandQueryParams = {
        q: search.trim() || undefined,
        tipo: filterTipo !== 'ALL' ? filterTipo : undefined,
        prioridade: filterPrio !== 'ALL' ? filterPrio : undefined,
        om_origem_id: filterOm !== 'ALL' ? filterOm : undefined,
        responsavel_interno: filterResp !== 'ALL' ? filterResp : undefined,
        prazo: filterPrazo !== 'ALL' ? filterPrazo : undefined,
      };

      if (filterStatus === 'ABERTAS') params.grupo = 'abertas';
      else if (filterStatus === 'AGUARDANDO') params.grupo = 'aguardando';
      else if (filterStatus === 'CONCLUIDAS') params.grupo = 'concluidas';
      else if (filterStatus !== 'ALL') params.status = filterStatus;

      await downloadDemandsCsv(params);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Erro ao exportar demandas.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {mode === 'dashboard' && (
        <>
          <div className="kpi-grid">
            <button
              type="button"
              className={`kpi-card kpi-click ${filterStatus === 'ABERTAS' ? 'is-active' : ''}`}
              onClick={() => applyCardFilter('abertas')}
              title="Mostrar apenas demandas abertas (não concluídas)"
            >
              <div>
                <div className="kpi-label">Demandas Abertas</div>
                <div className="kpi-value">{kpis.abertas}</div>
                <div className="kpi-sub">Total no acervo: {demands.length}</div>
              </div>
              <div className="kpi-icon">
                <FolderOpen size={20} />
              </div>
            </button>

            <button
              type="button"
              className={`kpi-card kpi-warning kpi-click ${filterPrazo === '48h' ? 'is-active' : ''}`}
              onClick={() => applyCardFilter('vencendo48h')}
              title="Filtrar demandas que vencem em até 48 horas"
            >
              <div>
                <div className="kpi-label">Vencem em até 48h</div>
                <div className="kpi-value">{kpis.vencendo48h}</div>
                <div className="kpi-sub">Inclui as que vencem hoje</div>
              </div>
              <div className="kpi-icon" style={{ background: '#fff7ed', color: '#c2410c' }}>
                <Clock size={20} />
              </div>
            </button>

            <button
              type="button"
              className={`kpi-card kpi-danger kpi-click ${filterPrazo === 'vencidas' ? 'is-active' : ''}`}
              onClick={() => applyCardFilter('vencidas')}
              title="Filtrar demandas vencidas"
            >
              <div>
                <div className="kpi-label">Vencidas / Em atraso</div>
                <div className="kpi-value" style={{ color: kpis.vencidas > 0 ? '#dc2626' : undefined }}>
                  {kpis.vencidas}
                </div>
                <div className="kpi-sub">Ação imediata requerida</div>
              </div>
              <div className="kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
                <AlertTriangle size={20} />
              </div>
            </button>

            <button
              type="button"
              className={`kpi-card kpi-info kpi-click ${filterStatus === 'AGUARDANDO' ? 'is-active' : ''}`}
              onClick={() => applyCardFilter('aguardando')}
              title="Filtrar demandas aguardando minuta ou revisão"
            >
              <div>
                <div className="kpi-label">Aguardando Despacho</div>
                <div className="kpi-value">{kpis.aguardando}</div>
                <div className="kpi-sub">Minuta ou revisão pendente</div>
              </div>
              <div className="kpi-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
                <Hourglass size={20} />
              </div>
            </button>

            <button
              type="button"
              className={`kpi-card kpi-success kpi-click ${filterStatus === 'CONCLUIDAS' ? 'is-active' : ''}`}
              onClick={() => applyCardFilter('concluidas')}
              title="Filtrar demandas concluídas ou arquivadas"
            >
              <div>
                <div className="kpi-label">Concluídas / Arquivadas</div>
                <div className="kpi-value">{kpis.concluidas}</div>
                <div className="kpi-sub">Encerradas no sistema</div>
              </div>
              <div className="kpi-icon" style={{ background: '#dcfce7', color: '#15803d' }}>
                <CheckCircle2 size={20} />
              </div>
            </button>
          </div>

          <div className="charts-grid">
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <FileText size={17} /> Fluxo por Status
                </h3>
                <span className="muted-text">{demands.length} registros</span>
              </div>
              {statusBreakdown.map((item) => (
                <div key={item.status} className="bar-row">
                  <span style={{ fontWeight: 600 }}>{item.status}</span>
                  <div className="bar-track">
                    <div className="bar-fill" style={{ width: `${item.pct}%` }} />
                  </div>
                  <span style={{ textAlign: 'right', fontWeight: 700 }}>{item.count}</span>
                </div>
              ))}
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">
                  <Scale size={17} /> Volume por OM Remetente / Origem
                </h3>
                <span className="muted-text">Top OMs</span>
              </div>
              {omBreakdown.map((item) => (
                <div key={item.nome} className="bar-row">
                  <span style={{ fontWeight: 600 }}>{item.nome}</span>
                  <div className="bar-track">
                    <div
                      className="bar-fill"
                      style={{
                        width: `${item.pct}%`,
                        background: 'linear-gradient(90deg, #556b2f, #4b5f28)',
                      }}
                    />
                  </div>
                  <span style={{ textAlign: 'right', fontWeight: 700 }}>{item.count}</span>
                </div>
              ))}
              <div
                style={{
                  marginTop: 14,
                  paddingTop: 12,
                  borderTop: '1px solid #eef1e8',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12.5,
                }}
              >
                <span>
                  <strong>Jurídicas:</strong> {totalJur}
                </span>
                <span>
                  <strong>Administrativas:</strong> {totalAdm}
                </span>
                <span>
                  <strong>% jurídicas:</strong> {pctJur}%
                </span>
              </div>
            </div>
          </div>
        </>
      )}

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Filter size={17} /> Fila Priorizada por Urgência de Prazo
          </h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleExport}
              disabled={exporting}
              title="Exportar o resultado filtrado para CSV/Excel"
            >
              <Download size={15} /> {exporting ? 'Exportando...' : 'Exportar CSV'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => window.print()}
              title="Imprimir a listagem filtrada"
            >
              <Printer size={15} /> Imprimir
            </button>
            {canEdit && (
              <>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenSmartReader}>
                  <Sparkles size={15} /> Leitor IA de Documento
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={onNewDemand}>
                  + Nova Demanda
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
                  <Sparkles size={14} /> Atualizar do Servidor
                </button>
              </>
            )}
          </div>
        </div>

        {exportError && (
          <div className="global-error-banner" style={{ marginBottom: 12 }}>
            <span>{exportError}</span>
            <button type="button" onClick={() => setExportError(null)}>
              ✕
            </button>
          </div>
        )}

        <div className="filters-grid" style={{ marginBottom: 10 }}>
          <div>
            <label className="field-label">Buscar (NUP, assunto, parte, órgão)</label>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: 11, color: '#6b7280' }}
              />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Pesquisar..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label className="field-label">Tipo</label>
            <select
              className="select"
              value={filterTipo}
              onChange={(e) => setFilterTipo(e.target.value as 'ALL' | DemandType)}
            >
              <option value="ALL">Todos os tipos</option>
              <option value="Jurídica">Jurídica</option>
              <option value="Administrativa">Administrativa</option>
            </select>
          </div>

          <div>
            <label className="field-label">OM de Origem</label>
            <select
              className="select"
              value={filterOm}
              onChange={(e) => setFilterOm(e.target.value)}
            >
              <option value="ALL">Todas as OMs</option>
              {oms.map((om) => (
                <option key={om.id} value={om.id}>
                  {om.sigla} — {om.nome}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="field-label">Status</label>
            <select
              className="select"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as StatusFilter)}
            >
              {STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="field-label">Prioridade</label>
            <select
              className="select"
              value={filterPrio}
              onChange={(e) => setFilterPrio(e.target.value as 'ALL' | DemandPriority)}
            >
              <option value="ALL">Todas</option>
              <option value="Urgente">Urgente</option>
              <option value="Alta">Alta</option>
              <option value="Média">Média</option>
              <option value="Baixa">Baixa</option>
            </select>
          </div>

          <div>
            <label className="field-label">Responsável</label>
            <select
              className="select"
              value={filterResp}
              onChange={(e) => setFilterResp(e.target.value)}
            >
              <option value="ALL">Todos</option>
              {responsaveisUnicos.map((responsavel) => (
                <option key={responsavel} value={responsavel}>
                  {responsavel}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="field-label">Faixa de prazo</label>
            <select
              className="select"
              value={filterPrazo}
              onChange={(e) => setFilterPrazo(e.target.value as PrazoFilterOption)}
            >
              {PRAZO_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            marginBottom: 10,
            flexWrap: 'wrap',
          }}
          className="no-print"
        >
          <span className="muted-text">
            {filteredQueue.length} de {demands.length} demandas
            {activeFilterCount > 0 ? ` · ${activeFilterCount} filtro(s) ativo(s)` : ''}
          </span>
          {activeFilterCount > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
              Limpar filtros
            </button>
          )}
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Protocolo / NUP</th>
                <th>Tipo & Assunto</th>
                <th>OM Origem / Demandante</th>
                <th>Responsável</th>
                <th>Status & Prioridade</th>
                <th>Prazo Fatal</th>
                <th>Anexos / Drive / Minutas</th>
                <th className="no-print">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filteredQueue.length === 0 && (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 28, color: '#6b7280' }}>
                    {demands.length === 0
                      ? 'Nenhuma demanda cadastrada. Use “Nova Demanda” para começar.'
                      : 'Nenhuma demanda encontrada com os filtros selecionados.'}
                  </td>
                </tr>
              )}
              {filteredQueue.map((demand) => {
                const evaluation = evaluateDeadline(
                  demand.dataLimiteFatal,
                  demand.prazoInternoRevisao,
                  demand.status
                );
                const rowClass =
                  evaluation.urgency === 'atrasada' ||
                  evaluation.urgency === 'hoje' ||
                  evaluation.urgency === 'critica_1d'
                    ? 'row-overdue'
                    : evaluation.urgency === 'urgente_3d' || evaluation.urgency === 'atencao_7d'
                      ? 'row-urgent'
                      : '';
                return (
                  <tr key={demand.id} className={rowClass}>
                    <td>
                      <div style={{ fontWeight: 700, color: '#4b5f28' }}>{demand.protocoloNup}</div>
                      <div className="muted-text" style={{ fontSize: 11.5 }}>
                        Entrada: {demand.dataEntrada.split('-').reverse().join('/')}
                      </div>
                    </td>
                    <td style={{ maxWidth: 320 }}>
                      <div style={{ marginBottom: 4 }}>
                        <TipoBadge tipo={demand.tipo} />
                      </div>
                      <div style={{ fontWeight: 600 }}>{demand.assunto}</div>
                      {demand.partesEnvolvidas.length > 0 && (
                        <div className="muted-text" style={{ fontSize: 11.5, marginTop: 2 }}>
                          Partes: {demand.partesEnvolvidas.map((p) => p.nome).slice(0, 2).join(', ')}
                          {demand.partesEnvolvidas.length > 2
                            ? ` +${demand.partesEnvolvidas.length - 2}`
                            : ''}
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700 }}>{demand.omOrigemNome}</div>
                      <div className="muted-text" style={{ fontSize: 11.5 }}>
                        {demand.orgaoDemandante}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{demand.responsavelInterno}</div>
                      <div className="muted-text" style={{ fontSize: 11.5 }}>
                        Dest.: {demand.destinatarioFinal}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-start' }}>
                        <StatusBadge status={demand.status} />
                        <PriorityBadge prioridade={demand.prioridade} />
                      </div>
                    </td>
                    <td>
                      <DeadlineBadge evaluation={evaluation} />
                      <div className="muted-text" style={{ fontSize: 11.5, marginTop: 4 }}>
                        Fatal: {demand.dataLimiteFatal?.split('-').reverse().join('/') || 'Não informado'}
                      </div>
                      <div className="muted-text" style={{ fontSize: 11 }}>
                        Revisão: {demand.prazoInternoRevisao?.split('-').reverse().join('/') || 'Não informado'}
                      </div>
                    </td>
                    <td>
                      <div className="chip-list">
                        <span className="chip">{demand.anexos.length} arq.</span>
                        <span className="chip">{demand.linksDrive.length} Drive</span>
                        <span className="chip">{demand.minutas.length} min.</span>
                      </div>
                    </td>
                    <td className="no-print">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onOpenDemand(demand)}
                      >
                        <Eye size={14} /> Abrir
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
