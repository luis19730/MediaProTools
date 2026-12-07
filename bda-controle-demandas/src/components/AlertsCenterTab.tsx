import React, { useMemo, useState } from 'react';
import { AlertTriangle, Bell, BellRing, Clock, Eye } from 'lucide-react';
import type { Demand } from '../../shared/types';
import { evaluateDeadline, sortDemandsByUrgency } from '../../shared/deadlines';
import { isTerminalStatus } from '../../shared/heuristics';
import { DeadlineBadge, PriorityBadge, StatusBadge, TipoBadge } from './BrasaoBdaAmv';

interface AlertsCenterTabProps {
  demands: Demand[];
  onOpenDemand: (demand: Demand) => void;
}

export const AlertsCenterTab: React.FC<AlertsCenterTabProps> = ({ demands, onOpenDemand }) => {
  const [notifFeedback, setNotifFeedback] = useState('');

  const activeAlerts = useMemo(() => {
    return sortDemandsByUrgency(demands.filter((d) => !isTerminalStatus(d.status))).map((d) => ({
      demand: d,
      ev: evaluateDeadline(d.dataLimiteFatal, d.prazoInternoRevisao, d.status),
    }));
  }, [demands]);

  const overdue = activeAlerts.filter((a) => a.ev.daysToFatal < 0);
  const dueTodayOr1d = activeAlerts.filter((a) => a.ev.daysToFatal >= 0 && a.ev.daysToFatal <= 1);
  const due3d = activeAlerts.filter((a) => a.ev.daysToFatal >= 2 && a.ev.daysToFatal <= 3);
  const due7d = activeAlerts.filter((a) => a.ev.daysToFatal >= 4 && a.ev.daysToFatal <= 7);
  const internalReviewDue = activeAlerts.filter((a) => a.ev.daysToInternal <= 1);

  const handleRequestBrowserNotif = async () => {
    if (!('Notification' in window)) {
      setNotifFeedback('Notificações do navegador não são suportadas neste ambiente.');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification('Controle de Prazos — Bda Inf Amv', {
        body: `Alerta ativo: ${overdue.length} em atraso e ${dueTodayOr1d.length} vencendo hoje/amanhã.`,
      });
      setNotifFeedback('Notificação de teste disparada com sucesso.');
    } else {
      setNotifFeedback('Permissão de notificação recusada no navegador.');
    }
  };

  const renderGroup = (
    title: string,
    items: typeof activeAlerts,
    bannerClass: string,
    emptyText: string
  ) => (
    <div className="card">
      <div className="card-header">
        <h3 className="card-title">
          <AlertTriangle size={17} /> {title} ({items.length})
        </h3>
      </div>
      {items.length === 0 ? (
        <p className="muted-text">{emptyText}</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map(({ demand, ev }) => (
            <div
              key={demand.id}
              className={`alert-banner ${bannerClass}`}
              style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong>{demand.protocoloNup}</strong>
                  <TipoBadge tipo={demand.tipo} />
                  <StatusBadge status={demand.status} />
                  <PriorityBadge prioridade={demand.prioridade} />
                  <DeadlineBadge evaluation={ev} />
                </div>
                <div style={{ fontWeight: 600 }}>{demand.assunto}</div>
                <div style={{ fontSize: 12 }}>
                  OM: <strong>{demand.omOrigemNome}</strong> • Responsável:{' '}
                  <strong>{demand.responsavelInterno}</strong> • Prazo fatal:{' '}
                  {demand.dataLimiteFatal?.split('-').reverse().join('/') || 'Não informado'} • Revisão interna:{' '}
                  {demand.prazoInternoRevisao?.split('-').reverse().join('/') || 'Não informado'} ({ev.labelInternal})
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenDemand(demand)}
              >
                <Eye size={14} /> Tratar Demanda
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <BellRing size={18} /> Central de Alertas e Monitoramento de Prazos
            </h3>
            <p className="muted-text" style={{ margin: '4px 0 0' }}>
              Acompanhamento automático de prazos fatais e prazos internos de revisão (7, 3 e 1 dia,
              vencendo hoje e em atraso).
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={handleRequestBrowserNotif}>
            <Bell size={14} /> Testar Alerta Desktop
          </button>
        </div>

        {notifFeedback && (
          <div className="alert-banner alert-info" style={{ marginBottom: 12 }}>
            {notifFeedback}
          </div>
        )}

        <div className="kpi-grid">
          <div className="kpi-card kpi-danger">
            <div>
              <div className="kpi-label">Em Atraso</div>
              <div className="kpi-value">{overdue.length}</div>
            </div>
            <div className="kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
              <AlertTriangle size={18} />
            </div>
          </div>
          <div className="kpi-card kpi-danger">
            <div>
              <div className="kpi-label">Hoje / 1 Dia</div>
              <div className="kpi-value">{dueTodayOr1d.length}</div>
            </div>
            <div className="kpi-icon" style={{ background: '#fef2f2', color: '#dc2626' }}>
              <Clock size={18} />
            </div>
          </div>
          <div className="kpi-card kpi-warning">
            <div>
              <div className="kpi-label">2 a 3 Dias</div>
              <div className="kpi-value">{due3d.length}</div>
            </div>
            <div className="kpi-icon" style={{ background: '#fff7ed', color: '#c2410c' }}>
              <Clock size={18} />
            </div>
          </div>
          <div className="kpi-card">
            <div>
              <div className="kpi-label">4 a 7 Dias</div>
              <div className="kpi-value">{due7d.length}</div>
            </div>
            <div className="kpi-icon">
              <Clock size={18} />
            </div>
          </div>
          <div className="kpi-card kpi-info">
            <div>
              <div className="kpi-label">Revisão Interna ≤ 1d</div>
              <div className="kpi-value">{internalReviewDue.length}</div>
            </div>
            <div className="kpi-icon" style={{ background: '#eff6ff', color: '#1d4ed8' }}>
              <Bell size={18} />
            </div>
          </div>
        </div>
      </div>

      {renderGroup(
        'Demandas Vencidas / Em Atraso',
        overdue,
        'alert-danger',
        'Nenhuma demanda em atraso no momento.'
      )}
      {renderGroup(
        'Críticas — Vencendo Hoje ou em 1 Dia',
        dueTodayOr1d,
        'alert-danger',
        'Nenhuma demanda vencendo hoje ou amanhã.'
      )}
      {renderGroup(
        'Urgentes — Vencimento em 2 a 3 Dias',
        due3d,
        'alert-warning',
        'Nenhuma demanda nesta faixa de prazo.'
      )}
      {renderGroup(
        'Atenção — Vencimento em 4 a 7 Dias',
        due7d,
        'alert-info',
        'Nenhuma demanda nesta faixa de prazo.'
      )}
    </div>
  );
};
