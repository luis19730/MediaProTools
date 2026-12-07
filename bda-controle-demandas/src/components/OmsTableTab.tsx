import React, { useState } from 'react';
import { Building2, Edit3, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import type { Demand, OmRecord } from '../../shared/types';
import { DEFAULT_OMS_AEROMOVEIS } from '../../shared/omsAeromoveis';

interface OmsTableTabProps {
  oms: OmRecord[];
  demands: Demand[];
  canEdit: boolean;
  isGestor: boolean;
  onUpdateOms: (oms: OmRecord[]) => void;
}

export const OmsTableTab: React.FC<OmsTableTabProps> = ({
  oms,
  demands,
  canEdit,
  isGestor,
  onUpdateOms,
}) => {
  const [editing, setEditing] = useState<OmRecord | null>(null);
  const [aliasesText, setAliasesText] = useState('');
  const [isNew, setIsNew] = useState(false);

  const openEdit = (om: OmRecord) => {
    setIsNew(false);
    setEditing({ ...om });
    setAliasesText(om.aliases.join(', '));
  };

  const openCreate = () => {
    setIsNew(true);
    setEditing({
      id: `om-${Date.now()}`,
      sigla: '',
      nome: '',
      aliases: [],
      guarnicao: '',
      ativo: true,
    });
    setAliasesText('');
  };

  const handleSaveOm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editing.sigla.trim() || !editing.nome.trim()) return;
    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const updatedOm: OmRecord = {
      ...editing,
      sigla: editing.sigla.trim(),
      nome: editing.nome.trim(),
      aliases: aliases.length > 0 ? aliases : [editing.sigla.trim(), editing.nome.trim()],
    };

    if (isNew) {
      onUpdateOms([...oms, updatedOm]);
    } else {
      onUpdateOms(oms.map((o) => (o.id === updatedOm.id ? updatedOm : o)));
    }
    setEditing(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h3 className="card-title">
              <Building2 size={18} /> Base Pré-cadastrada das OM Aeromóveis ({oms.length} OM)
            </h3>
            <p className="muted-text" style={{ margin: '4px 0 0' }}>
              As siglas e variações/aliases desta tabela alimentam automaticamente o Leitor com IA e
              o motor heurístico de reconhecimento.
            </p>
          </div>
          {canEdit && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onUpdateOms(DEFAULT_OMS_AEROMOVEIS)}
              >
                <RotateCcw size={14} /> Restaurar 12 OMs Padrão
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
                <Plus size={14} /> Nova OM
              </button>
            </div>
          )}
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Sigla Padronizada</th>
                <th>Denominação Completa</th>
                <th>Guarnição</th>
                <th>Variações / Aliases para IA</th>
                <th>Demandas</th>
                <th>Status</th>
                {canEdit && <th>Ações</th>}
              </tr>
            </thead>
            <tbody>
              {oms.map((om, index) => {
                const count = demands.filter(
                  (d) => d.omOrigemId === om.id || d.omOrigemNome === om.sigla
                ).length;
                return (
                  <tr key={om.id}>
                    <td style={{ fontWeight: 700, color: '#6b7280' }}>{index + 1}</td>
                    <td style={{ fontWeight: 700, color: '#4b5f28' }}>{om.sigla}</td>
                    <td>{om.nome}</td>
                    <td>{om.guarnicao || '—'}</td>
                    <td>
                      <div className="chip-list">
                        {om.aliases.map((a) => (
                          <span key={a} className="chip">
                            {a}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ fontWeight: 700 }}>{count}</td>
                    <td>
                      <span
                        className={`badge ${
                          om.ativo ? 'badge-administrativa' : 'badge-status-arquivada'
                        }`}
                      >
                        {om.ativo ? 'Ativa' : 'Inativa'}
                      </span>
                    </td>
                    {canEdit && (
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openEdit(om)}
                        >
                          <Edit3 size={13} /> Editar
                        </button>
                        {isGestor && om.ativo && (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => {
                              if (confirm(`Desativar OM "${om.sigla}"?`)) {
                                onUpdateOms(oms.map(o => o.id === om.id ? { ...o, ativo: false } : o));
                              }
                            }}
                          >
                            <Trash2 size={13} /> Desativar
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="modal-overlay">
          <div className="modal-panel" style={{ maxWidth: 620 }}>
            <div className="modal-header">
              <strong>{isNew ? 'Adicionar Nova OM' : `Editar OM: ${editing.sigla}`}</strong>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setEditing(null)}
              >
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleSaveOm}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-grid-2">
                  <div>
                    <label className="field-label">Sigla Padronizada *</label>
                    <input
                      className="input"
                      required
                      value={editing.sigla}
                      onChange={(e) => setEditing({ ...editing, sigla: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="field-label">Guarnição / Cidade</label>
                    <input
                      className="input"
                      value={editing.guarnicao || ''}
                      onChange={(e) => setEditing({ ...editing, guarnicao: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <label className="field-label">Denominação Completa *</label>
                  <input
                    className="input"
                    required
                    value={editing.nome}
                    onChange={(e) => setEditing({ ...editing, nome: e.target.value })}
                  />
                </div>
                <div>
                  <label className="field-label">
                    Variações / Aliases para IA (separados por vírgula)
                  </label>
                  <textarea
                    className="textarea"
                    value={aliasesText}
                    onChange={(e) => setAliasesText(e.target.value)}
                    placeholder="Ex: 5º Bi Amv, 5º BI Amv, 5 BI Amv, 5º Batalhão de Infantaria Aeromóvel"
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={editing.ativo}
                    onChange={(e) => setEditing({ ...editing, ativo: e.target.checked })}
                  />
                  OM ativa para vinculação e reconhecimento automático
                </label>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn btn-primary">
                  <Save size={14} /> Salvar OM
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
