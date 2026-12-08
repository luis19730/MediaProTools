import React, { useState, useEffect } from 'react';
import type { UserRole } from '../../shared/types';
import { AsseJurLogo } from './BrasaoBdaAmv';

interface LoginScreenProps {
  initialName: string;
  initialRole: UserRole;
  onLogin: (nome: string, perfil: UserRole, email?: string, password?: string) => void;
  error?: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialName,
  initialRole,
  onLogin,
  error: parentError,
}) => {
  const [nome, setNome] = useState(initialName || 'Maj Jur Ricardo Almeida');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState<UserRole>(initialRole);
  const [showPass, setShowPass] = useState(false);
  const [rememberPass, setRememberPass] = useState(false);

  // Load saved credentials on mount
  useEffect(() => {
    try {
      const savedEmail = localStorage.getItem('savedEmail');
      const savedPassword = localStorage.getItem('savedPassword');
      if (savedEmail && savedPassword) {
        setEmail(savedEmail);
        setSenha(savedPassword);
        setRememberPass(true);
        setMode('credentials');
      }
    } catch {
      // ignore
    }
  }, []);
  const [mode, setMode] = useState<'simple' | 'credentials'>('simple');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'credentials') {
      if (!email.trim()) {
        setError('Informe o usuário (nome ou e-mail) para autenticação.');
        return;
      }
      if (!senha) {
        setError('Informe a senha.');
        return;
      }
    } else if (!nome.trim()) {
      setError('Informe o nome ou posto/graduação do usuário.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'credentials') {
        // Save or clear credentials based on remember checkbox
        if (rememberPass) {
          localStorage.setItem('savedEmail', email.trim());
          localStorage.setItem('savedPassword', senha);
        } else {
          localStorage.removeItem('savedEmail');
          localStorage.removeItem('savedPassword');
        }
        await onLogin(nome.trim(), perfil, email.trim(), senha);
      } else {
        onLogin(nome.trim(), perfil);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao fazer login');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-backdrop">
      <div className="login-card">
        <div className="login-crest-wrap">
          <AsseJurLogo size={76} />
        </div>
        <h1 className="login-title">Acesso ao Sistema</h1>
        <p className="login-subtitle">Seção de Assuntos Jurídicos / Bda Inf Amv</p>
        <p className="login-desc">Controle de Demandas Jurídicas e Administrativas</p>

        <div style={{ marginBottom: 16, display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'simple' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setMode('simple')}
            style={{ flex: 1 }}
          >
            Acesso Rápido (Demo)
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'credentials' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setMode('credentials')}
            style={{ flex: 1 }}
          >
            Login com Credenciais
          </button>
        </div>

        <form className="login-form" onSubmit={handleSubmit}>
          {mode === 'simple' && (
            <div>
              <label className="field-label" htmlFor="login-nome">
                Nome / Posto e Graduação
              </label>
              <input
                id="login-nome"
                className="input"
                value={nome}
                onChange={(e) => {
                  setNome(e.target.value);
                  setError('');
                }}
                placeholder="Seu nome completo"
                disabled={loading}
              />
            </div>
          )}

          {mode === 'credentials' && (
            <div>
              <label className="field-label" htmlFor="login-email">
                Usuário
              </label>
              <input
                id="login-email"
                type="text"
                className="input"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setError('');
                }}
                placeholder="Ex.: Admin ou admin@bda.local"
                disabled={loading}
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
              />
            </div>
          )}

          {mode === 'simple' && (
            <div>
              <label className="field-label" htmlFor="login-perfil">
                Perfil de Acesso
              </label>
              <select
                id="login-perfil"
                className="select"
                value={perfil}
                onChange={(e) => setPerfil(e.target.value as UserRole)}
                disabled={loading}
              >
                <option value="Gestor / Chefia">Gestor / Chefia (Acesso Total)</option>
                <option value="Analista / Assessor">Analista / Assessor (Operacional)</option>
                <option value="Consulta">Consulta (Somente Leitura)</option>
              </select>
            </div>
          )}

          <div>
            <label className="field-label" htmlFor="login-senha">
              {mode === 'credentials' ? 'Senha' : 'Senha de Sessão (Demo)'}
            </label>
            <input
              id="login-senha"
              type={showPass ? 'text' : 'password'}
              className="input"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder={mode === 'credentials' ? 'Sua senha' : 'Deixe em branco para demo'}
              disabled={loading}
              autoComplete={mode === 'credentials' ? 'current-password' : 'off'}
            />
          </div>

          {mode === 'credentials' && (
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#556b2f', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showPass}
                  onChange={(e) => setShowPass(e.target.checked)}
                />
                Mostrar senha
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#556b2f', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={rememberPass}
                  onChange={(e) => setRememberPass(e.target.checked)}
                />
                Lembrar senha
              </label>
            </div>
          )}

          {(parentError || error) && (
            <div className="alert-banner alert-danger" style={{ padding: '8px 10px', fontSize: 12 }}>
              {parentError || error}
            </div>
          )}

          <button type="submit" className="btn btn-primary" style={{ width: '100%', padding: '11px' }} disabled={loading}>
            {loading ? 'Autenticando...' : 'Entrar'}
          </button>
        </form>

        <p className="login-footer">
          Acesso permitido somente ao pessoal autorizado — Bda Inf Amv.
        </p>
        {mode === 'simple' && (
          <p className="login-footer" style={{ fontSize: 11, marginTop: 8, opacity: 0.7 }}>
            Modo demonstração: use qualquer nome. Para acesso real, selecione "Login com Credenciais".
          </p>
        )}
      </div>
    </div>
  );
};

export default LoginScreen;
