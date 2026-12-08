import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  downloadAuditCsv,
  fetchAuditLogs,
  fetchUsersList,
  type AuditLog,
  type AuditResponse,
  type UserSummary,
} from '../services/apiClient';

const PAGE_SIZES = [25, 50, 100, 200];

interface Filters {
  q: string;
  usuario_id: string;
  acao: string;
  entidade: string;
  data_inicio: string;
  data_fim: string;
}

const EMPTY_FILTERS: Filters = {
  q: '',
  usuario_id: '',
  acao: '',
  entidade: '',
  data_inicio: '',
  data_fim: '',
};

function formatDateTime(value: string): string {
  if (!value) return '—';
  const date = new Date(value.includes('T') || value.includes('Z') ? value : value.replace(' ', 'T') + 'Z');
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function summarizeDetails(detalhes: unknown): string {
  if (detalhes === null || detalhes === undefined) return '—';
  if (typeof detalhes === 'string') return detalhes;
  if (typeof detalhes === 'object') {
    const obj = detalhes as Record<string, unknown>;
    const preferred = ['mensagem', 'protocoloNup', 'titulo', 'nome', 'email', 'assunto', 'status'];
    const parts = preferred
      .filter((key) => obj[key] !== undefined && obj[key] !== null && obj[key] !== '')
      .map((key) => `${key}: ${String(obj[key])}`);
    if (parts.length > 0) return parts.join(' · ');
    try {
      return JSON.stringify(obj);
    } catch {
      return '—';
    }
  }
  return String(detalhes);
}

function prettyDetails(detalhes: unknown): string {
  if (detalhes === null || detalhes === undefined) return '';
  if (typeof detalhes === 'string') return detalhes;
  try {
    return JSON.stringify(detalhes, null, 2);
  } catch {
    return String(detalhes);
  }
}

function actionTone(acao: string): string {
  const normalized = acao.toUpperCase();
  if (normalized.includes('DELETE') || normalized.includes('REVOKE') || normalized.includes('REMOVE')) {
    return 'audit-action audit-action-danger';
  }
  if (normalized.includes('CREATE') || normalized.includes('LOGIN')) {
    return 'audit-action audit-action-success';
  }
  if (normalized.includes('UPDATE') || normalized.includes('CHANGE')) {
    return 'audit-action audit-action-warning';
  }
  return 'audit-action';
}

export const AuditTab: React.FC = () => {
  const [draft, setDraft] = useState<Filters>(EMPTY_FILTERS);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [limit, setLimit] = useState(50);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditResponse | null>(null);
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  // Debounce apenas da busca livre para não disparar uma requisição por tecla.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) =>
        current.q === draft.q ? current : { ...current, q: draft.q }
      );
    }, 350);
    return () => window.clearTimeout(timer);
  }, [draft.q]);

  useEffect(() => {
    let active = true;
    fetchUsersList()
      .then((list) => {
        if (active) setUsers(list);
      })
      .catch(() => {
        if (active) setUsers([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchAuditLogs({
      ...(filters.q ? { q: filters.q } : {}),
      ...(filters.usuario_id ? { usuario_id: filters.usuario_id } : {}),
      ...(filters.acao ? { acao: filters.acao } : {}),
      ...(filters.entidade ? { entidade: filters.entidade } : {}),
      ...(filters.data_inicio ? { data_inicio: filters.data_inicio } : {}),
      ...(filters.data_fim ? { data_fim: filters.data_fim } : {}),
      limit,
      offset: (page - 1) * limit,
    })
      .then((response) => {
        if (!active) return;
        setData(response);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Erro ao carregar a auditoria.');
        setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, limit, page, refreshKey]);

  // Qualquer mudança de filtro volta para a primeira página.
  const updateDraft = (patch: Partial<Filters>) => {
    setPage(1);
    setDraft((current) => {
      const next = { ...current, ...patch };
      return next;
    });
    // A busca livre já tem debounce; os demais campos aplicam na hora.
    const immediate = Object.keys(patch).filter((key) => key !== 'q');
    if (immediate.length > 0) {
      setFilters((current) => ({ ...current, ...patch }));
    }
  };

  const clearFilters = () => {
    setDraft(EMPTY_FILTERS);
    setFilters(EMPTY_FILTERS);
    setPage(1);
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadAuditCsv({
        ...(filters.q ? { q: filters.q } : {}),
        ...(filters.usuario_id ? { usuario_id: filters.usuario_id } : {}),
        ...(filters.acao ? { acao: filters.acao } : {}),
        ...(filters.entidade ? { entidade: filters.entidade } : {}),
        ...(filters.data_inicio ? { data_inicio: filters.data_inicio } : {}),
        ...(filters.data_fim ? { data_fim: filters.data_fim } : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao exportar a auditoria.');
    } finally {
      setExporting(false);
    }
  };

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const start = total === 0 ? 0 : (page - 1) * limit + 1;
  const end = Math.min(page * limit, total);

  const actionOptions = useMemo(() => data?.filters.actions ?? [], [data]);
  const entityOptions = useMemo(() => data?.filters.entities ?? [], [data]);

  const hasFilters =
    filters.q !== '' ||
    filters.usuario_id !== '' ||
    filters.acao !== '' ||
    filters.entidade !== '' ||
    filters.data_inicio !== '' ||
    filters.data_fim !== '';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title">
            <History size={18} /> Auditoria do Sistema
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
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setRefreshKey((current) => current + 1)}
              disabled={loading}
            >
              <RefreshCw size={15} /> Atualizar
            </button>
          </div>
        </div>

        <div className="filters-grid">
          <div>
            <label className="field-label">Busca livre</label>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', opacity: 0.55 }}
              />
              <input
                className="input"
                style={{ paddingLeft: 32 }}
                placeholder="Usuário, entidade ou detalhes"
                value={draft.q}
                onChange={(e) => updateDraft({ q: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="field-label">Usuário</label>
            <select
              className="select"
              value={draft.usuario_id}
              onChange={(e) => updateDraft({ usuario_id: e.target.value })}
            >
              <option value="">Todos os usuários</option>
              {users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.nome} — {user.perfil}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Ação</label>
            <select
              className="select"
              value={draft.acao}
              onChange={(e) => updateDraft({ acao: e.target.value })}
            >
              <option value="">Todas as ações</option>
              {actionOptions.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Entidade</label>
            <select
              className="select"
              value={draft.entidade}
              onChange={(e) => updateDraft({ entidade: e.target.value })}
            >
              <option value="">Todas as entidades</option>
              {entityOptions.map((entity) => (
                <option key={entity} value={entity}>
                  {entity}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="field-label">Data inicial</label>
            <input
              type="date"
              className="input"
              value={draft.data_inicio}
              max={draft.data_fim || undefined}
              onChange={(e) => updateDraft({ data_inicio: e.target.value })}
            />
          </div>
          <div>
            <label className="field-label">Data final</label>
            <input
              type="date"
              className="input"
              value={draft.data_fim}
              min={draft.data_inicio || undefined}
              onChange={(e) => updateDraft({ data_fim: e.target.value })}
            />
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginTop: 10,
          }}
        >
          <div className="muted-text" style={{ fontSize: 12.5 }}>
            <ShieldCheck size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            Registros imutáveis de login, criação, alteração, exclusão e revogação de sessões.
          </div>
          {hasFilters && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={clearFilters}>
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-warning">
          <AlertTriangle size={17} />
          <span>{error}</span>
        </div>
      )}

      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3 className="card-title">
            <History size={17} /> Registros
          </h3>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="muted-text">{total} registro(s)</span>
            <select
              className="select"
              style={{ width: 110 }}
              value={limit}
              onChange={(e) => {
                setLimit(Number(e.target.value));
                setPage(1);
              }}
            >
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size} / página
                </option>
              ))}
            </select>
          </div>
        </div>

        {loading && !data ? (
          <p className="muted-text">Carregando auditoria...</p>
        ) : !data || data.logs.length === 0 ? (
          <p className="muted-text">Nenhum registro encontrado para os filtros selecionados.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Data/Hora</th>
                  <th>Usuário</th>
                  <th>Ação</th>
                  <th>Entidade</th>
                  <th>Detalhes</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {data.logs.map((log: AuditLog) => {
                  const isOpen = expanded === log.id;
                  const detailText = summarizeDetails(log.detalhes);
                  return (
                    <React.Fragment key={log.id}>
                      <tr
                        onClick={() => setExpanded(isOpen ? null : log.id)}
                        style={{ cursor: 'pointer' }}
                        title="Clique para ver os detalhes completos"
                      >
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(log.createdAt)}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{log.usuarioNome}</div>
                          <div className="muted-text" style={{ fontSize: 11.5 }}>
                            {log.usuarioPerfil}
                          </div>
                        </td>
                        <td>
                          <span className={actionTone(log.acao)}>{log.acao}</span>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{log.entidade}</div>
                          {log.entidadeId && (
                            <div className="muted-text" style={{ fontSize: 11.5 }}>
                              {log.entidadeId}
                            </div>
                          )}
                        </td>
                        <td
                          style={{
                            maxWidth: 320,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={detailText}
                        >
                          {detailText}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>{log.ipAddress || '—'}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={6} style={{ background: '#f8fafc' }}>
                            <pre
                              style={{
                                margin: 0,
                                padding: 12,
                                borderRadius: 8,
                                background: '#0f172a',
                                color: '#e2e8f0',
                                fontSize: 12,
                                overflowX: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                            >
                              {prettyDetails(log.detalhes) || 'Sem detalhes adicionais.'}
                            </pre>
                            <div className="muted-text" style={{ fontSize: 11.5, marginTop: 6 }}>
                              ID: {log.id}
                              {log.userAgent ? ` · ${log.userAgent}` : ''}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            marginTop: 12,
          }}
        >
          <span className="muted-text" style={{ fontSize: 12.5 }}>
            {total === 0 ? 'Nenhum registro' : `Exibindo ${start}–${end} de ${total}`}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
            >
              <ChevronLeft size={15} /> Anterior
            </button>
            <span className="muted-text" style={{ fontSize: 12.5 }}>
              Página {page} de {totalPages}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={page >= totalPages || loading}
            >
              Próxima <ChevronRight size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
