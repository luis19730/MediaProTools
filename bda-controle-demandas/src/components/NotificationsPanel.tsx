import React from 'react';
import { AlertTriangle, Bell, CheckCheck, Clock, RefreshCw, Trash2, X } from 'lucide-react';
import type { AppNotification } from '../../shared/types';
import { notificationKindLabel } from '../../shared/notifications';

interface NotificationsPanelProps {
  notifications: AppNotification[];
  unread: number;
  loading: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void> | void;
  onMarkAllRead: () => Promise<void> | void;
  onClearRead: () => Promise<void> | void;
  onOpenDemand: (notification: AppNotification) => void;
}

function formatMoment(value: string): string {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

function iconFor(tipo: AppNotification['tipo']): React.ReactNode {
  if (tipo === 'prazo_vencido') return <AlertTriangle size={16} />;
  if (tipo === 'prazo_48h') return <Clock size={16} />;
  return <Bell size={16} />;
}

function bannerClass(tipo: AppNotification['tipo']): string {
  if (tipo === 'prazo_vencido') return 'alert-danger';
  if (tipo === 'prazo_48h') return 'alert-warning';
  return 'alert-info';
}

export const NotificationsPanel: React.FC<NotificationsPanelProps> = ({
  notifications,
  unread,
  loading,
  onClose,
  onRefresh,
  onMarkAllRead,
  onClearRead,
  onOpenDemand,
}) => {
  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Notificações">
      <div className="modal-panel" style={{ maxWidth: 720 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Bell size={18} />
            <div>
              <strong>Notificações</strong>
              <div style={{ fontSize: 12, opacity: 0.8 }}>
                {unread > 0 ? `${unread} não lida(s)` : 'Tudo em dia'}
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#fff' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void onRefresh()} disabled={loading}>
              <RefreshCw size={14} /> {loading ? 'Atualizando...' : 'Verificar prazos'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void onMarkAllRead()}
              disabled={loading || unread === 0}
            >
              <CheckCheck size={14} /> Marcar todas como lidas
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void onClearRead()}
              disabled={loading || notifications.every((item) => !item.lida)}
            >
              <Trash2 size={14} /> Limpar lidas
            </button>
          </div>

          {loading && notifications.length === 0 ? (
            <p className="muted-text">Carregando notificações...</p>
          ) : notifications.length === 0 ? (
            <div className="alert-banner alert-info">
              <Bell size={17} />
              <span>Nenhuma notificação de prazo. As demandas sob sua responsabilidade estão em dia.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {notifications.map((item) => (
                <div
                  key={item.id}
                  className={`alert-banner ${bannerClass(item.tipo)}`}
                  style={{
                    alignItems: 'flex-start',
                    opacity: item.lida ? 0.68 : 1,
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flex: 1 }}>
                    <span style={{ marginTop: 2 }}>{iconFor(item.tipo)}</span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <strong style={{ fontSize: 13 }}>
                        {item.titulo}
                        {!item.lida && (
                          <span
                            style={{
                              display: 'inline-block',
                              width: 7,
                              height: 7,
                              borderRadius: '50%',
                              background: '#dc2626',
                              marginLeft: 7,
                              verticalAlign: 'middle',
                            }}
                            aria-label="Não lida"
                          />
                        )}
                      </strong>
                      <span style={{ fontSize: 12.5 }}>{item.mensagem}</span>
                      <span className="muted-text" style={{ fontSize: 11.5 }}>
                        {notificationKindLabel(item.tipo)} • {formatMoment(item.criadaEm)}
                      </span>
                    </div>
                  </div>
                  {item.demandaId && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenDemand(item)}
                    >
                      Abrir demanda
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
