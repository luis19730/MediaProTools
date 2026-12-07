import React, { useState, useMemo } from 'react';
import {
  Plus,
  Search,
  Filter,
  Edit,
  Trash2,
  FilePlus,
  Sparkles,
  Copy as CopyIcon,
} from 'lucide-react';
import type { ResponseModel } from '../../shared/types';

interface ModelsLibraryTabProps {
  models: ResponseModel[];
  canEdit: boolean;
  isGestor: boolean;
  onSaveModel: (model: ResponseModel) => Promise<void>;
  onDeleteModel: (id: string) => Promise<void>;
  onDuplicateModel: (id: string, titulo?: string) => Promise<void>;
}

type ModelFormMode = 'create' | 'edit' | 'view';

const DEFAULT_CATEGORIES = [
  'Ofício / DIEx',
  'Resposta Judicial',
  'Parecer Jurídico',
  'Nota Técnica',
  'Manifestação',
  'Comunicado Interno',
  'Termo de Referência',
  'Outros',
];

export const ModelsLibraryTab: React.FC<ModelsLibraryTabProps> = ({
  models,
  canEdit,
  isGestor,
  onSaveModel,
  onDeleteModel,
  onDuplicateModel,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTipo, setFilterTipo] = useState<'Jurídica' | 'Administrativa' | 'Ambos' | ''>('');
  const [filterCategoria, setFilterCategoria] = useState<string>('');
  const [showForm, setShowForm] = useState(false);
  const [formMode, setFormMode] = useState<ModelFormMode>('create');
  const [editingModel, setEditingModel] = useState<ResponseModel | null>(null);
  const [viewingModel, setViewingModel] = useState<ResponseModel | null>(null);
  const [formData, setFormData] = useState({
    titulo: '',
    categoria: '',
    palavras_chave: '',
    conteudo: '',
    tipo_demanda: 'Ambos' as 'Jurídica' | 'Administrativa' | 'Ambos',
  });
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Get unique categories from models
  const categories = useMemo(() => {
    const cats = new Set(models.map(m => m.categoria).filter(Boolean));
    return [...DEFAULT_CATEGORIES, ...cats].filter((v, i, a) => a.indexOf(v) === i);
  }, [models]);

  // Filter models
  const filteredModels = useMemo(() => {
    return models.filter((model) => {
      if (!model.ativo) return false;
      if (filterTipo && model.tipo_demanda !== filterTipo && model.tipo_demanda !== 'Ambos') return false;
      if (filterCategoria && model.categoria !== filterCategoria) return false;
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const keywords = model.palavras_chave.join(' ').toLowerCase();
        return (
          model.titulo.toLowerCase().includes(query) ||
          model.categoria.toLowerCase().includes(query) ||
          keywords.includes(query) ||
          model.conteudo.toLowerCase().includes(query)
        );
      }
      return true;
    });
  }, [models, searchQuery, filterTipo, filterCategoria]);

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!formData.titulo.trim() || !formData.categoria.trim() || !formData.conteudo.trim()) {
      setFormError('Título, Categoria e Conteúdo são obrigatórios.');
      return;
    }

    setSaving(true);
    try {
      const model: ResponseModel = {
        id: editingModel?.id || `model-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        titulo: formData.titulo.trim(),
        categoria: formData.categoria.trim(),
        palavras_chave: formData.palavras_chave
          .split(',')
          .map(k => k.trim())
          .filter(Boolean),
        conteudo: formData.conteudo,
        tipo_demanda: formData.tipo_demanda,
        ativo: true,
        created_at: editingModel?.created_at || new Date().toISOString(),
        updated_at: new Date().toISOString(),
        created_by: editingModel?.created_by || 'user',
        updated_by: 'user',
      };

      await onSaveModel(model);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar modelo');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (model: ResponseModel) => {
    setEditingModel(model);
    setFormData({
      titulo: model.titulo,
      categoria: model.categoria,
      palavras_chave: model.palavras_chave.join(', '),
      conteudo: model.conteudo,
      tipo_demanda: model.tipo_demanda,
    });
    setFormMode('edit');
    setShowForm(true);
  };

  const handleView = (model: ResponseModel) => {
    setViewingModel(model);
  };

  const handleDuplicate = async (model: ResponseModel) => {
    if (!confirm(`Duplicar o modelo "${model.titulo}"?`)) return;
    try {
      await onDuplicateModel(model.id, `${model.titulo} (Cópia)`);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao duplicar modelo');
    }
  };

  const handleDelete = async (model: ResponseModel) => {
    if (!confirm(`Excluir permanentemente o modelo "${model.titulo}"?\n\nEsta ação não pode ser desfeita.`)) return;
    if (!isGestor) {
      alert('Apenas Gestor / Chefia pode excluir modelos.');
      return;
    }
    try {
      await onDeleteModel(model.id);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erro ao excluir modelo');
    }
  };

  const handleNewModel = () => {
    resetForm();
    setFormMode('create');
    setShowForm(true);
  };

  const resetForm = () => {
    setEditingModel(null);
    setFormData({
      titulo: '',
      categoria: '',
      palavras_chave: '',
      conteudo: '',
      tipo_demanda: 'Ambos',
    });
    setFormError('');
    setShowForm(false);
  };

  const closeView = () => setViewingModel(null);

  const VARIABLES_PLACEHOLDER = 'Texto completo do modelo. Use variáveis como {{PROTOCOLO}}, {{DATA_HOJE}}, {{OM_ORIGEM}}, {{ASSUNTO}}, {{RESUMO}}, {{RESPONSAVEL_INTERNO}}, {{DESTINATARIO_FINAL}}, {{PRAZO_FATAL}}, {{PARTES}}';
  const VARIABLES_HELP = 'Variáveis disponíveis: {{PROTOCOLO}}, {{DATA_HOJE}}, {{OM_ORIGEM}}, {{ORGAO_DEMANDANTE}}, {{ASSUNTO}}, {{RESUMO}}, {{RESPONSAVEL_INTERNO}}, {{DESTINATARIO_FINAL}}, {{PRAZO_FATAL}}, {{PARTES}}';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, color: '#2d4a1a' }}>Biblioteca de Modelos de Respostas</h2>
          <p className="muted-text" style={{ margin: '4px 0 0' }}>
            Armazene e reutilize respostas aprovadas para agilizar a elaboração de minutas
          </p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary" onClick={handleNewModel}>
            <Plus size={16} /> Novo Modelo
          </button>
        )}
      </div>

      {/* Search and Filters */}
      <div className="card" style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
        <div style={{ flex: 1, minWidth: 280 }}>
          <label className="field-label">Pesquisar modelos</label>
          <div style={{ position: 'relative' }}>
            <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#9ca3af' }} />
            <input
              type="text"
              className="input"
              style={{ paddingLeft: 40 }}
              placeholder="Buscar por título, categoria, palavras-chave ou conteúdo..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <div>
            <label className="field-label">Tipo de Demanda</label>
            <select className="select" value={filterTipo} onChange={(e) => setFilterTipo(e.target.value as any)}>
              <option value="">Todos</option>
              <option value="Jurídica">Jurídica</option>
              <option value="Administrativa">Administrativa</option>
              <option value="Ambos">Ambos</option>
            </select>
          </div>

          <div>
            <label className="field-label">Categoria</label>
            <select className="select" value={filterCategoria} onChange={(e) => setFilterCategoria(e.target.value)}>
              <option value="">Todas</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {(searchQuery || filterTipo || filterCategoria) && (
            <button type="button" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-end' }} onClick={() => { setSearchQuery(''); setFilterTipo(''); setFilterCategoria(''); }}>
              <Filter size={14} /> Limpar Filtros
            </button>
          )}
        </div>
      </div>

      {/* Models List */}
      <div style={{ flex: 1, overflow: 'auto' }}>
        {filteredModels.length === 0 ? (
          <div className="card" style={{ padding: 40, textAlign: 'center', background: '#fafcf6' }}>
            <Sparkles size={48} color="#cbd5a1" style={{ marginBottom: 16 }} />
            <h3 style={{ margin: '0 0 8px', color: '#556b2f' }}>Nenhum modelo encontrado</h3>
            <p className="muted-text" style={{ margin: 0 }}>
              {searchQuery || filterTipo || filterCategoria
                ? 'Tente ajustar os filtros de busca.'
                : 'Cadastre o primeiro modelo usando o botão "Novo Modelo".'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredModels.map((model) => (
              <ModelCard
                key={model.id}
                model={model}
                canEdit={canEdit}
                isGestor={isGestor}
                onEdit={handleEdit}
                onView={handleView}
                onDuplicate={handleDuplicate}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Form Modal */}
      {showForm && (
        <div className="modal-overlay" onClick={() => resetForm()}>
          <div className="modal-panel" style={{ maxWidth: 900, width: '95%' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>
                  {formMode === 'create' ? 'Novo Modelo de Resposta' : formMode === 'edit' ? 'Editar Modelo' : 'Visualizar Modelo'}
                </div>
                <div className="muted-text" style={{ fontSize: 12, marginTop: 2 }}>
                  Preencha os campos abaixo para cadastrar um modelo reutilizável
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetForm}>✕</button>
            </div>

            <form onSubmit={handleFormSubmit} style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '70vh', overflow: 'auto' }}>
              {formError && (
                <div className="alert-banner alert-danger">
                  <span>{formError}</span>
                </div>
              )}

              <div className="form-grid-2">
                <div>
                  <label className="field-label">Título do Modelo *</label>
                  <input
                    className="input"
                    disabled={formMode === 'view'}
                    value={formData.titulo}
                    onChange={(e) => setFormData({ ...formData, titulo: e.target.value })}
                    placeholder="Ex: Resposta padrão a Ofício Judicial — Cumprimento de Prazo"
                  />
                </div>
                <div>
                  <label className="field-label">Categoria *</label>
                  <select
                    className="select"
                    disabled={formMode === 'view'}
                    value={formData.categoria}
                    onChange={(e) => setFormData({ ...formData, categoria: e.target.value })}
                  >
                    <option value="">Selecione ou digite uma categoria</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="field-label">Tipo de Demanda</label>
                  <select
                    className="select"
                    disabled={formMode === 'view'}
                    value={formData.tipo_demanda}
                    onChange={(e) => setFormData({ ...formData, tipo_demanda: e.target.value as any })}
                  >
                    <option value="Jurídica">Jurídica</option>
                    <option value="Administrativa">Administrativa</option>
                    <option value="Ambos">Ambos</option>
                  </select>
                </div>
                <div>
                  <label className="field-label">Palavras-chave (separadas por vírgula)</label>
                  <input
                    className="input"
                    disabled={formMode === 'view'}
                    value={formData.palavras_chave}
                    onChange={(e) => setFormData({ ...formData, palavras_chave: e.target.value })}
                    placeholder="Ex: prazo, cumprimento, judicial, ofício, resposta"
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Conteúdo do Modelo *</label>
                <textarea
                  className="textarea draft-editor"
                  disabled={formMode === 'view'}
                  value={formData.conteudo}
                  onChange={(e) => setFormData({ ...formData, conteudo: e.target.value })}
                  placeholder={VARIABLES_PLACEHOLDER}
                  style={{ minHeight: 300, fontFamily: 'inherit' }}
                />
              </div>

              <div className="muted-text" style={{ fontSize: 12, lineHeight: 1.6 }}>
                <strong>{VARIABLES_HELP}</strong>
              </div>

              {formMode !== 'view' && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 8 }}>
                  <button type="button" className="btn btn-secondary" onClick={resetForm}>Cancelar</button>
                  <button type="submit" className="btn btn-primary" disabled={saving}>
                    {saving ? 'Salvando...' : formMode === 'create' ? 'Criar Modelo' : 'Atualizar Modelo'}
                  </button>
                </div>
              )}
            </form>
          </div>
        </div>
      )}

      {/* View Model Modal */}
      {viewingModel && (
        <div className="modal-overlay" onClick={closeView}>
          <div className="modal-panel" style={{ maxWidth: 900, width: '95%' }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <div style={{ fontWeight: 700, fontSize: 16 }}>{viewingModel.titulo}</div>
                <div className="muted-text" style={{ fontSize: 12, marginTop: 2 }}>
                  Categoria: {viewingModel.categoria} • Tipo: {viewingModel.tipo_demanda}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {canEdit && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { closeView(); handleEdit(viewingModel); }}>
                    <Edit size={14} /> Editar
                  </button>
                )}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => {
                  navigator.clipboard.writeText(viewingModel.conteudo);
                  alert('Modelo copiado para a área de transferência!');
                }}>
                  <CopyIcon size={14} /> Copiar Texto
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={closeView}>Fechar</button>
              </div>
            </div>

            <div style={{ padding: 16, maxHeight: '70vh', overflow: 'auto' }}>
              <div style={{ background: '#f8faf5', padding: 16, borderRadius: 8, whiteSpace: 'pre-wrap', fontFamily: 'Georgia, serif', fontSize: 13, lineHeight: 1.7, border: '1px solid #e5e7db' }}>
                {viewingModel.conteudo}
              </div>
              {viewingModel.palavras_chave.length > 0 && (
                <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {viewingModel.palavras_chave.map((kw) => (
                    <span key={kw} className="chip" style={{ background: '#e8f0e0', color: '#4b5f28' }}>{kw}</span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Model Card Component
const ModelCard: React.FC<{
  model: ResponseModel;
  canEdit: boolean;
  isGestor: boolean;
  onEdit: (model: ResponseModel) => void;
  onView: (model: ResponseModel) => void;
  onDuplicate: (model: ResponseModel) => void;
  onDelete: (model: ResponseModel) => void;
}> = ({ model, canEdit, isGestor, onEdit, onView, onDuplicate, onDelete }) => {
  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
            <span style={{ fontWeight: 700, fontSize: 15, color: '#2d4a1a' }}>{model.titulo}</span>
            <span className="chip" style={{ background: model.tipo_demanda === 'Jurídica' ? '#e8f0fe' : model.tipo_demanda === 'Administrativa' ? '#fef3c7' : '#f0e8ff', color: model.tipo_demanda === 'Jurídica' ? '#1e40af' : model.tipo_demanda === 'Administrativa' ? '#92400e' : '#7c3aed' }}>
              {model.tipo_demanda}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, color: '#6b7280' }}>
            <span>Categoria: <strong>{model.categoria}</strong></span>
            {model.palavras_chave.length > 0 && (
              <>
                <span>•</span>
                <span>Palavras-chave: <strong>{model.palavras_chave.slice(0, 3).join(', ')}{model.palavras_chave.length > 3 ? '...' : ''}</strong></span>
              </>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onView(model)} title="Visualizar">
            <Sparkles size={14} /> Ver
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => {
            navigator.clipboard.writeText(model.conteudo);
            alert('Modelo copiado para a área de transferência!');
          }} title="Copiar conteúdo">
            <CopyIcon size={14} /> Copiar
          </button>
          {canEdit && (
            <>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(model)} title="Editar">
                <Edit size={14} />
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onDuplicate(model)} title="Duplicar">
                <FilePlus size={14} />
              </button>
              {isGestor && (
                <button type="button" className="btn btn-danger btn-sm" onClick={() => onDelete(model)} title="Excluir">
                  <Trash2 size={14} />
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div style={{ background: '#f8faf5', padding: 12, borderRadius: 6, border: '1px solid #e5e7db', fontSize: 12.5, lineHeight: 1.6, color: '#374151', maxHeight: 160, overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'Georgia, serif' }}>
        {model.conteudo.slice(0, 500)}{model.conteudo.length > 500 ? '...' : ''}
      </div>
    </div>
  );
};

export default ModelsLibraryTab;