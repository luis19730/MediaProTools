import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BellRing,
  Building2,
  FileSignature,
  FolderKanban,
  LayoutDashboard,
  Link2,
  LogOut,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { AppNotification, Demand, DemandHistoryEventInput, OmRecord, UserRole, ResponseModel, UserSession } from '../shared/types';
import { evaluateDeadline } from '../shared/deadlines';
import { isTerminalStatus } from '../shared/heuristics';
import { fetchApiHealth, type HealthStatus } from './services/apiClient';
import {
  loadDemands,
  loadOms,
  loadSession,
  saveDemands,
  saveOms,
  saveSession,
  clearSession,
  getStoredAuthToken,
  setStoredAuthToken,
  cacheUserData,
  getCachedUserData,
} from './utils/storage';
import {
  fetchAllDemands,
  fetchDemand,
  fetchOms,
  fetchModels,
  createDemand,
  updateDemand,
  deleteDemand,
  createOm,
  updateOm,
  deleteOm,
  createModel,
  updateModel,
  deleteModel,
  duplicateModel,
  fetchNotifications,
  syncNotifications,
  markNotificationsRead,
  clearReadNotifications,
} from './services/apiClient';
import { AsseJurLogo } from './components/BrasaoBdaAmv';
import { LoginScreen } from './components/LoginScreen';
import { DashboardTab } from './components/DashboardTab';
import { ReportsTab } from './components/ReportsTab';
import { AuditTab } from './components/AuditTab';
import { SecurityPanel } from './components/SecurityPanel';
import { AlertsCenterTab } from './components/AlertsCenterTab';
import { DraftsHubTab } from './components/DraftsHubTab';
import { OmsTableTab } from './components/OmsTableTab';
import { UsersManagementTab } from './components/UsersManagementTab';
import { SmartReaderPanel } from './components/SmartReaderPanel';
import { DemandDetailModal } from './components/DemandDetailModal';
import { NotificationsPanel } from './components/NotificationsPanel';
import { ModelsLibraryTab } from './components/ModelsLibraryTab';

type AppTab = 'dashboard' | 'demandas' | 'alertas' | 'relatorios' | 'auditoria' | 'minutas' | 'oms' | 'vinculos' | 'modelos' | 'usuarios';

interface UserData {
  id: string;
  nome: string;
  email: string;
  perfil: UserRole;
}

export function App() {
  const [session, setSession] = useState<UserSession>(() => loadSession());
  const [userData, setUserData] = useState<UserData | null>(() => getCachedUserData());
  const [demands, setDemands] = useState<Demand[]>(() => loadDemands());
  const [oms, setOms] = useState<OmRecord[]>(() => loadOms());
  const [models, setModels] = useState<ResponseModel[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showAlertsPopup, setShowAlertsPopup] = useState(false);
  const [showSmartReader, setShowSmartReader] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showSecurity, setShowSecurity] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [modalDemand, setModalDemand] = useState<{ data: Partial<Demand>; isNew: boolean } | null>(null);

  // Initialize auth and load data
  useEffect(() => {
    const initApp = async () => {
      const token = getStoredAuthToken();
      let authenticated = session.autenticado;
      if (token && !authenticated) {
        // Try to restore session from token
        const cachedUser = getCachedUserData();
        if (cachedUser) {
          setSession({ nome: cachedUser.nome, perfil: cachedUser.perfil, autenticado: true });
          setUserData(cachedUser);
          authenticated = true;
        }
      }

      // `session` é o valor do primeiro render; após restaurar a sessão ele
      // ainda não foi atualizado, então usamos a flag local.
      if (authenticated) {
        await loadDataFromServer();
      }
      setLoading(false);
    };
    initApp();
  }, []);

  // Sessão expirada no servidor: limpa o estado local sem recarregar em loop.
  useEffect(() => {
    const handleUnauthorized = () => {
      clearSession();
      setStoredAuthToken(null);
      setSession({ nome: '', perfil: 'Consulta', autenticado: false });
      setUserData(null);
      setDemands([]);
      setOms([]);
      setModels([]);
      setNotifications([]);
      setUnreadNotifications(0);
      setError('Sessão expirada. Faça login novamente.');
    };

    window.addEventListener('bda:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('bda:unauthorized', handleUnauthorized);
  }, []);


  const refreshNotifications = async (runSync = true) => {
    if (!getStoredAuthToken()) return;
    setNotificationsLoading(true);
    try {
      const data = runSync ? await syncNotifications() : await fetchNotifications();
      setNotifications(data.notifications);
      setUnreadNotifications(data.unread);
    } catch {
      // Notificações são um complemento: uma falha não deve bloquear o app.
    } finally {
      setNotificationsLoading(false);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      const res = await markNotificationsRead({ all: true });
      setNotifications((prev) => prev.map((item) => ({ ...item, lida: true })));
      setUnreadNotifications(res.unread);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao marcar notificações como lidas.');
    }
  };

  const handleClearRead = async () => {
    try {
      const data = await clearReadNotifications();
      setNotifications(data.notifications);
      setUnreadNotifications(data.unread);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao limpar notificações.');
    }
  };

  const handleOpenNotification = async (notification: AppNotification) => {
    setShowNotifications(false);

    if (!notification.lida) {
      try {
        const res = await markNotificationsRead({ ids: [notification.id] });
        setNotifications((prev) =>
          prev.map((item) => (item.id === notification.id ? { ...item, lida: true } : item))
        );
        setUnreadNotifications(res.unread);
      } catch {
        // Segue para abrir a demanda mesmo se a leitura não for registrada.
      }
    }

    if (!notification.demandaId) return;

    const existing = demands.find((demand) => demand.id === notification.demandaId);
    if (existing) {
      setModalDemand({ data: existing, isNew: false });
      return;
    }

    try {
      const demand = await fetchDemand(notification.demandaId);
      setModalDemand({ data: demand, isNew: false });
    } catch {
      setError('A demanda desta notificação não está mais disponível.');
    }
  };

  const loadDataFromServer = async () => {
    // Usa o token (escrito de forma síncrona no login) em vez do estado
    // `session`, que ainda não foi atualizado no mesmo ciclo do React.
    if (!getStoredAuthToken()) return;
    setSyncing(true);
    setError(null);
    try {
      const [demandsRes, omsRes, modelsRes] = await Promise.all([
        fetchAllDemands(),
        fetchOms(),
        fetchModels({ limit: 500 }),
      ]);
      setDemands(demandsRes.data);
      setOms(omsRes.data);
      setModels(modelsRes.data);
      saveDemands(demandsRes.data);
      saveOms(omsRes.data);
    } catch (err) {
      console.error('Failed to load data from server:', err);
      setError('Falha ao sincronizar com servidor. Usando dados locais.');
      // Keep local data
    } finally {
      setSyncing(false);
    }

    void refreshNotifications(true);
  };

  const handleLogin = async (nome: string, perfil: UserRole, email?: string, password?: string) => {
    setError(null);
    try {
      if (email && password) {
        // Real login with backend
        const auth = await import('./services/apiClient').then(m => m.login(email, password));
        setStoredAuthToken(auth.token);
        const nextSession: UserSession = { nome: auth.user.nome, perfil: auth.user.perfil, autenticado: true };
        setSession(nextSession);
        saveSession(nextSession);
        setUserData(auth.user);
        cacheUserData(auth.user);
      } else {
        // Demo/local mode
        const nextSession: UserSession = { nome, perfil, autenticado: true };
        setSession(nextSession);
        saveSession(nextSession);
        const user = { id: 'demo', nome, email: 'demo@local', perfil };
        setUserData(user);
        cacheUserData(user);
      }
      await loadDataFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao fazer login');
      throw err;
    }
  };

  const handleLogout = async () => {
    try {
      await import('./services/apiClient').then(m => m.logout());
    } catch {
      // ignore
    }
    clearSession();
    setStoredAuthToken(null);
    setSession({ nome: '', perfil: 'Consulta', autenticado: false });
    setUserData(null);
    setDemands([]);
    setOms([]);
    setModels([]);
    setNotifications([]);
    setUnreadNotifications(0);
    setShowNotifications(false);
    setShowSecurity(false);
  };

  const handleSaveDemand = async (
    saved: Demand,
    options?: { close?: boolean; eventoHistorico?: DemandHistoryEventInput }
  ): Promise<Demand> => {
    setError(null);
    try {
      let result: Demand;
      const exists = demands.some((d) => d.id === saved.id);
      if (exists) {
        result = await updateDemand(saved.id, saved, options?.eventoHistorico);
      } else {
        result = await createDemand(saved);
      }

      const nextDemands = [result, ...demands.filter((d) => d.id !== result.id)];
      setDemands(nextDemands);
      saveDemands(nextDemands);

      if (options?.close !== false) setModalDemand(null);
      return result;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar demanda');
      throw err;
    }
  };

  const handleDeleteDemand = async (id: string) => {
    setError(null);
    try {
      await deleteDemand(id);
      setDemands((prev) => prev.filter((d) => d.id !== id));
      saveDemands(demands.filter((d) => d.id !== id));
      setModalDemand(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir demanda');
      throw err;
    }
  };

  const handleSaveOm = async (updatedOms: OmRecord[]) => {
    setError(null);
    try {
      // Find changes and sync with server
      for (const om of updatedOms) {
        const existing = oms.find(o => o.id === om.id);
        if (!existing) {
          await createOm(om);
        } else if (JSON.stringify(existing) !== JSON.stringify(om)) {
          await updateOm(om.id, om);
        }
      }
      // Check for deletions
      for (const om of oms) {
        if (!updatedOms.find(o => o.id === om.id)) {
          await deleteOm(om.id);
        }
      }
      setOms(updatedOms);
      saveOms(updatedOms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar OMs');
      throw err;
    }
  };

  const handleSaveModel = async (model: ResponseModel) => {
    setError(null);
    try {
      const existing = models.find(m => m.id === model.id);
      if (existing) {
        await updateModel(model.id, model);
      } else {
        await createModel(model);
      }
      await loadModelsFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar modelo');
      throw err;
    }
  };

  const handleDeleteModel = async (id: string) => {
    setError(null);
    try {
      await deleteModel(id);
      await loadModelsFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao excluir modelo');
      throw err;
    }
  };

  const handleDuplicateModel = async (id: string, titulo?: string) => {
    setError(null);
    try {
      await duplicateModel(id, titulo);
      await loadModelsFromServer();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao duplicar modelo');
      throw err;
    }
  };

  const loadModelsFromServer = async () => {
    try {
      const res = await fetchModels({ limit: 500 });
      setModels(res.data);
    } catch (err) {
      console.error('Failed to load models:', err);
    }
  };

  const effectiveRole = userData?.perfil ?? session.perfil;
  const isDemoUser = userData?.id === 'demo';
  const canEdit = effectiveRole !== 'Consulta';
  const isGestor = effectiveRole === 'Gestor / Chefia';

  const urgentAlertsCount = useMemo(() => {
    return demands.filter((d) => {
      if (isTerminalStatus(d.status)) return false;
      const ev = evaluateDeadline(d.dataLimiteFatal, d.prazoInternoRevisao, d.status);
      return ev.daysToFatal <= 7;
    }).length;
  }, [demands]);

  useEffect(() => {
    fetchApiHealth().then(setHealth);
  }, []);

  if (loading) {
    return (
      <div className="app-loading">
        <AsseJurLogo size={64} />
        <p>Carregando Sistema de Controle de Demandas...</p>
      </div>
    );
  }

  if (!session.autenticado) {
    return (
      <LoginScreen
        initialName={session.nome}
        initialRole={session.perfil}
        onLogin={handleLogin}
        error={error}
      />
    );
  }

  return (
    <div className="app">
      {/* Cabeçalho Institucional */}
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-block">
            <div className="header-crest">
              <AsseJurLogo size={46} />
            </div>
            <div>
              <h1 className="brand-title">
                Controle de Demandas Jurídicas e Administrativas
              </h1>
              <p className="brand-subtitle">
                Brigada de Infantaria Aeromóvel — Seção de Assuntos Jurídicos
              </p>
            </div>
          </div>

          <div className="header-actions">
            <div
              className={`cf-pill ${syncing ? 'syncing' : ''}`}
              title={syncing ? 'Sincronizando com servidor...' : 'Status da integração com Cloudflare Workers'}
            >
              <span
                className={`dot ${
                  health?.cloudflareSecretConfigured ? 'dot-ok' : 'dot-fallback'
                } ${syncing ? 'dot-sync' : ''}`}
              />
              <span>
                {syncing
                  ? 'Sincronizando...'
                  : health?.cloudflareSecretConfigured
                  ? 'Cloudflare Workers Ativo'
                  : 'Modo Local / Offline'}
              </span>
            </div>

            {isDemoUser && (
              <div className="role-switcher">
                <label htmlFor="header-role">Perfil (demo):</label>
                <select
                  id="header-role"
                  value={session.perfil}
                  onChange={(e) =>
                    setSession((prev: UserSession) => ({ ...prev, perfil: e.target.value as UserRole }))
                  }
                  disabled={syncing}
                >
                  <option value="Gestor / Chefia">Gestor / Chefia</option>
                  <option value="Analista / Assessor">Analista / Assessor</option>
                  <option value="Consulta">Consulta</option>
                </select>
              </div>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-sm notification-bell"
              onClick={() => setShowSecurity(true)}
              title="Segurança da conta"
              aria-label="Segurança da conta"
            >
              <ShieldCheck size={17} />
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm notification-bell"
              onClick={() => setShowNotifications(true)}
              title={
                unreadNotifications > 0
                  ? `${unreadNotifications} notificação(ões) não lida(s)`
                  : 'Notificações'
              }
              aria-label={
                unreadNotifications > 0
                  ? `Notificações: ${unreadNotifications} não lidas`
                  : 'Notificações'
              }
            >
              <BellRing size={17} />
              {unreadNotifications > 0 && (
                <span className="notification-badge">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>

            <div className="user-info">
              <span className="user-name">{userData?.nome || session.nome}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleLogout}
                title="Sair do sistema"
                disabled={syncing}
              >
                <LogOut size={14} /> Sair
              </button>
            </div>
          </div>
        </div>
      </header>

      {error && (
        <div className="global-error-banner">
          <span>{error}</span>
          <button onClick={() => setError(null)}>✕</button>
        </div>
      )}

      {/* Barra de Navegação por Abas */}
      <nav className="nav-bar">
        <div className="nav-inner">
          <div className="nav-tabs">
            <button
              type="button"
              className={`nav-tab ${activeTab === 'dashboard' ? 'active' : ''}`}
              onClick={() => setActiveTab('dashboard')}
            >
              <LayoutDashboard size={16} /> Dashboard
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'demandas' ? 'active' : ''}`}
              onClick={() => setActiveTab('demandas')}
            >
              <FolderKanban size={16} /> Demandas
              <span className="tab-count">{demands.length}</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'alertas' ? 'active' : ''}`}
              onClick={() => setActiveTab('alertas')}
            >
              <BellRing size={16} /> Alertas de Prazo
              <span
                className={`tab-count ${urgentAlertsCount > 0 ? 'tab-count-danger' : ''}`}
              >
                {urgentAlertsCount}
              </span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'relatorios' ? 'active' : ''}`}
              onClick={() => setActiveTab('relatorios')}
            >
              <BarChart3 size={16} /> Relatórios
            </button>
            {isGestor && (
              <button
                type="button"
                className={`nav-tab ${activeTab === 'auditoria' ? 'active' : ''}`}
                onClick={() => setActiveTab('auditoria')}
              >
                <ShieldCheck size={16} /> Auditoria
              </button>
            )}
            <button
              type="button"
              className={`nav-tab ${activeTab === 'minutas' ? 'active' : ''}`}
              onClick={() => setActiveTab('minutas')}
            >
              <FileSignature size={16} /> Minutas de Resposta
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'modelos' ? 'active' : ''}`}
              onClick={() => setActiveTab('modelos')}
            >
              <Sparkles size={16} /> Biblioteca de Modelos
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'oms' ? 'active' : ''}`}
              onClick={() => setActiveTab('oms')}
            >
              <Building2 size={16} /> OM Aeromóveis
              <span className="tab-count">{oms.length}</span>
            </button>
            <button
              type="button"
              className={`nav-tab ${activeTab === 'vinculos' ? 'active' : ''}`}
              onClick={() => setActiveTab('vinculos')}
            >
              <Link2 size={16} /> Vínculos
            </button>
            {isGestor && (
              <button
                type="button"
                className={`nav-tab ${activeTab === 'usuarios' ? 'active' : ''}`}
                onClick={() => setActiveTab('usuarios')}
              >
                <Users size={16} /> Usuários
              </button>
            )}
          </div>

          {canEdit && (
            <div className="nav-cta-group">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowAlertsPopup(true)}
                disabled={syncing}
              >
                <BellRing size={15} /> Alertas de Prazo
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowSmartReader(true)}
                disabled={syncing}
              >
                <Sparkles size={15} /> Importar com Leitor IA
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setModalDemand({ data: {}, isNew: true })}
                disabled={syncing}
              >
                <Plus size={15} /> Nova Demanda
              </button>
            </div>
          )}
        </div>
      </nav>

      {/* Conteúdo Principal */}
      <main className="main-container">
        {(activeTab === 'dashboard' || activeTab === 'demandas') && (
          <DashboardTab
            demands={demands}
            oms={oms}
            mode={activeTab}
            canEdit={canEdit}
            onOpenDemand={(d) => setModalDemand({ data: d, isNew: false })}
            onNewDemand={() => setModalDemand({ data: {}, isNew: true })}
            onOpenSmartReader={() => setShowSmartReader(true)}
            onRefresh={loadDataFromServer}
          />
        )}

        {activeTab === 'alertas' && (
          <AlertsCenterTab
            demands={demands}
            onOpenDemand={(d) => setModalDemand({ data: d, isNew: false })}
          />
        )}

        {activeTab === 'relatorios' && <ReportsTab demands={demands} oms={oms} />}

        {activeTab === 'auditoria' && isGestor && <AuditTab />}

        {activeTab === 'minutas' && (
          <DraftsHubTab
            demands={demands}
            onOpenDemand={(d) => setModalDemand({ data: d, isNew: false })}
          />
        )}

        {activeTab === 'modelos' && (
          <ModelsLibraryTab
            models={models}
            canEdit={canEdit}
            isGestor={isGestor}
            onSaveModel={handleSaveModel}
            onDeleteModel={handleDeleteModel}
            onDuplicateModel={handleDuplicateModel}
          />
        )}

        {activeTab === 'oms' && (
          <OmsTableTab
            oms={oms}
            demands={demands}
            canEdit={canEdit}
            isGestor={isGestor}
            onUpdateOms={handleSaveOm}
          />
        )}

        {activeTab === 'vinculos' && (
          <div style={{ padding: 0, overflow: 'hidden', borderRadius: 14 }}>
            <iframe
              src="/vinculos.html?embed=1"
              title="Vínculos de documentos, processos e responsáveis"
              style={{
                width: '100%',
                height: 'calc(100vh - 195px)',
                minHeight: 560,
                border: 'none',
                display: 'block',
              }}
            />
          </div>
        )}

        {activeTab === 'usuarios' && isGestor && (
          <UsersManagementTab
            canEdit={canEdit}
            isGestor={isGestor}
          />
        )}
      </main>

      {/* Modais */}
      {showSmartReader && (
        <SmartReaderPanel
          oms={oms}
          userName={session.nome}
          onClose={() => setShowSmartReader(false)}
          onCreateFromExtraction={(draftDemand) => {
            setShowSmartReader(false);
            setModalDemand({ data: draftDemand, isNew: true });
          }}
        />
      )}

      {showAlertsPopup && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setShowAlertsPopup(false)}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 12,
              maxWidth: 900,
              width: '100%',
              maxHeight: '90vh',
              overflow: 'auto',
              padding: 24,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <h2 style={{ margin: 0, color: '#2d4a1a' }}>Central de Alertas e Monitoramento de Prazos</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowAlertsPopup(false)}>
                ✕ Fechar
              </button>
            </div>
            <AlertsCenterTab
              demands={demands}
              onOpenDemand={(d) => {
                setShowAlertsPopup(false);
                setModalDemand({ data: d, isNew: false });
              }}
            />
          </div>
        </div>
      )}

      {showSecurity && (
        <SecurityPanel
          onClose={() => setShowSecurity(false)}
          onForceLogout={() => {
            setShowSecurity(false);
            void handleLogout();
          }}
        />
      )}

      {showNotifications && (
        <NotificationsPanel
          notifications={notifications}
          unread={unreadNotifications}
          loading={notificationsLoading}
          onClose={() => setShowNotifications(false)}
          onRefresh={() => refreshNotifications(true)}
          onMarkAllRead={handleMarkAllRead}
          onClearRead={handleClearRead}
          onOpenDemand={handleOpenNotification}
        />
      )}

      {modalDemand && (
        <DemandDetailModal
          initialDemand={modalDemand.data}
          isNew={modalDemand.isNew}
          oms={oms}
          userRole={effectiveRole}
          userName={session.nome}
          onClose={() => setModalDemand(null)}
          onSave={handleSaveDemand}
          onDelete={handleDeleteDemand}
        />
      )}
    </div>
  );
}

export default App;