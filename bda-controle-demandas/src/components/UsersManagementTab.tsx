import React, { useState } from 'react';
import { Plus, UserPlus, Users } from 'lucide-react';
import { registerUser } from '../services/apiClient';
import type { UserRole } from '../../shared/types';

interface UsersManagementTabProps {
  canEdit: boolean;
  isGestor: boolean;
}

export const UsersManagementTab: React.FC<UsersManagementTabProps> = ({ isGestor }) => {
  const [showForm, setShowForm] = useState(false);
  const [formData, setFormData] = useState({
    nome: '',
    email: '',
    password: '',
    perfil: 'Analista / Assessor' as UserRole,
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);
    try {
      await registerUser({
        nome: formData.nome.trim(),
        email: formData.email.trim(),
        password: formData.password,
        perfil: formData.perfil,
      });
      setSuccess(`Usuário ${formData.nome} cadastrado com sucesso.`);
      setFormData({ nome: '', email: '', password: '', perfil: 'Analista / Assessor' });
      setShowForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário');
    } finally {
      setSaving(false);
    }
  };

  if (!isGestor) {
    return (
      <div className="card">
        <p>Acesso restrito ao perfil Gestor / Chefia.</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <h2><Users size={20} style={{ verticalAlign: 'middle' }} /> Gestão de Usuários</h2>
          <button type="button" className="btn btn-primary" onClick={() => setShowForm(!showForm)}>
            <Plus size={16} /> Novo Usuário
          </button>
        </div>

        {error && <div className="alert alert-danger">{error}</div>}
        {success && <div className="alert alert-success">{success}</div>}

        {showForm && (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16, padding: 16, border: '1px solid #e5e7db', borderRadius: 8 }}>
            <div>
              <label>Nome *</label>
              <input type="text" value={formData.nome} onChange={e => setFormData(p => ({ ...p, nome: e.target.value }))} required />
            </div>
            <div>
              <label>Email *</label>
              <input type="email" value={formData.email} onChange={e => setFormData(p => ({ ...p, email: e.target.value }))} required />
            </div>
            <div>
              <label>Senha *</label>
              <input type="password" value={formData.password} onChange={e => setFormData(p => ({ ...p, password: e.target.value }))} required minLength={6} />
            </div>
            <div>
              <label>Perfil *</label>
              <select value={formData.perfil} onChange={e => setFormData(p => ({ ...p, perfil: e.target.value as UserRole }))}>
                <option value="Gestor / Chefia">Gestor / Chefia</option>
                <option value="Analista / Assessor">Analista / Assessor</option>
                <option value="Consulta">Consulta</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <UserPlus size={16} /> {saving ? 'Cadastrando...' : 'Cadastrar'}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setShowForm(false)}>Cancelar</button>
            </div>
          </form>
        )}

        <p style={{ color: '#6b7280', fontSize: 14 }}>
          Utilize o formulário acima para cadastrar novos usuários. Apenas perfis Gestor / Chefia podem gerenciar usuários.
        </p>
      </div>
    </div>
  );
};

export default UsersManagementTab;
