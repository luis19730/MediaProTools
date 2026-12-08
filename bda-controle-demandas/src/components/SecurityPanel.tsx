import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Laptop,
  LogOut,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  changePassword,
  fetchSessions,
  logoutAllSessions,
  revokeSession,
  type SessionInfo,
} from '../services/apiClient';

interface SecurityPanelProps {
  onClose: () => void;
  /** Chamado quando a própria sessão é encerrada e o app precisa voltar ao login. */
  onForceLogout: () => void;
}

function formatMoment(value: string): string {
  const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const SecurityPanel: React.FC<SecurityPanelProps> = ({ onClose, onForceLogout }) => {
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);

  const loadSessions = async () => {
    setLoadingSessions(true);
    setSessionError(null);
    try {
      const list = await fetchSessions();
      setSessions(list);
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Erro ao carregar as sessões.');
    } finally {
      setLoadingSessions(false);
    }
  };

  useEffect(() => {
    void loadSessions();
  }, []);

  const handleRevoke = async (session: SessionInfo) => {
    setSessionError(null);
    setSessionNotice(null);
    try {
      const result = await revokeSession(session.id);
      if (result.sessaoAtual) {
        onForceLogout();
        return;
      }
      setSessionNotice('Sessão encerrada com sucesso.');
      await loadSessions();
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Erro ao encerrar a sessão.');
    }
  };

  const handleLogoutAll = async (includeCurrent: boolean) => {
    setSessionError(null);
    setSessionNotice(null);
    try {
      const result = await logoutAllSessions(includeCurrent);
      if (result.sessaoAtualEncerrada) {
        onForceLogout();
        return;
      }
      setSessionNotice(
        result.revogadas > 0
          ? `${result.revogadas} outra(s) sessão(ões) encerrada(s).`
          : 'Não havia outras sessões ativas.'
      );
      await loadSessions();
    } catch (err) {
      setSessionError(err instanceof Error ? err.message : 'Erro ao encerrar as sessões.');
    }
  };

  const handleChangePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);

    if (newPassword.length < 6) {
      setPasswordError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('A confirmação não corresponde à nova senha.');
      return;
    }

    setSavingPassword(true);
    try {
      const result = await changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice(
        result.sessoesRevogadas > 0
          ? `Senha alterada. ${result.sessoesRevogadas} outra(s) sessão(ões) foram encerradas por segurança.`
          : 'Senha alterada com sucesso.'
      );
      await loadSessions();
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Erro ao alterar a senha.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Segurança da conta">
      <div className="modal-panel" style={{ maxWidth: 640 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={18} />
            <div>
              <strong>Segurança da conta</strong>
              <div style={{ fontSize: 12, opacity: 0.8 }}>Sessões ativas e senha de acesso</div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" style={{ color: '#fff' }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {sessionNotice && (
            <div className="alert-banner alert-info">
              <CheckCircle2 size={17} />
              <span>{sessionNotice}</span>
            </div>
          )}
          {sessionError && (
            <div className="alert-banner alert-warning">
              <AlertTriangle size={17} />
              <span>{sessionError}</span>
            </div>
          )}

          <section>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h4 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Laptop size={16} /> Sessões ativas
              </h4>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void loadSessions()}
                disabled={loadingSessions}
              >
                <RefreshCw size={14} /> Atualizar
              </button>
            </div>

            {loadingSessions ? (
              <p className="muted-text" style={{ marginTop: 8 }}>Carregando sessões...</p>
            ) : sessions.length === 0 ? (
              <p className="muted-text" style={{ marginTop: 8 }}>Nenhuma sessão ativa encontrada.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      border: '1px solid var(--olive-border)',
                      borderRadius: 10,
                      background: session.atual ? 'rgba(107, 142, 35, 0.07)' : '#fff',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {session.atual ? 'Este dispositivo (sessão atual)' : 'Outro dispositivo'}
                      </div>
                      <div className="muted-text" style={{ fontSize: 11.5 }}>
                        Iniciada em {formatMoment(session.criadaEm)} · expira em {formatMoment(session.expiraEm)}
                      </div>
                    </div>
                    {!session.atual && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleRevoke(session)}
                      >
                        Encerrar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleLogoutAll(false)}
                disabled={loadingSessions || sessions.length <= 1}
              >
                <LogOut size={14} /> Encerrar as outras sessões
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleLogoutAll(true)}
                disabled={loadingSessions}
                style={{ color: 'var(--danger)' }}
              >
                <LogOut size={14} /> Sair de todos os dispositivos
              </button>
            </div>
          </section>

          <hr style={{ border: 'none', borderTop: '1px solid var(--olive-border)', margin: 0 }} />

          <section>
            <h4 style={{ margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
              <KeyRound size={16} /> Alterar senha
            </h4>

            {passwordNotice && (
              <div className="alert-banner alert-info" style={{ marginBottom: 10 }}>
                <CheckCircle2 size={17} />
                <span>{passwordNotice}</span>
              </div>
            )}
            {passwordError && (
              <div className="alert-banner alert-warning" style={{ marginBottom: 10 }}>
                <AlertTriangle size={17} />
                <span>{passwordError}</span>
              </div>
            )}

            <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="field-label">Senha atual</label>
                <input
                  type="password"
                  className="input"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label">Nova senha</label>
                <input
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="field-label">Confirmar nova senha</label>
                <input
                  type="password"
                  className="input"
                  autoComplete="new-password"
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <div className="muted-text" style={{ fontSize: 11.5 }}>
                Ao alterar a senha, as outras sessões ativas são encerradas automaticamente.
              </div>
              <div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={savingPassword}>
                  <KeyRound size={14} /> {savingPassword ? 'Salvando...' : 'Alterar senha'}
                </button>
              </div>
            </form>
          </section>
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
