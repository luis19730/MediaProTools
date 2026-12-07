import React from 'react';
import { Eye, FileSignature, FileText } from 'lucide-react';
import type { Demand } from '../../shared/types';
import { DRAFT_TEMPLATES } from '../data/draftTemplates';
import { StatusBadge, TipoBadge } from './BrasaoBdaAmv';

interface DraftsHubTabProps {
  demands: Demand[];
  onOpenDemand: (demand: Demand) => void;
}

export const DraftsHubTab: React.FC<DraftsHubTabProps> = ({ demands, onOpenDemand }) => {
  const draftItems = demands.flatMap((d) =>
    d.minutas.map((m) => ({
      demand: d,
      draft: m,
    }))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <FileSignature size={18} /> Minutas de Resposta Versionadas ({draftItems.length})
          </h3>
        </div>

        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Versão & Título</th>
                <th>Demanda / Protocolo</th>
                <th>OM / Tipo</th>
                <th>Status da Minuta</th>
                <th>Autor / Data</th>
                <th>Ação</th>
              </tr>
            </thead>
            <tbody>
              {draftItems.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 20, color: '#6b7280' }}>
                    Nenhuma minuta cadastrada ainda. Abra uma demanda na aba "Minutas de Resposta"
                    para redigir ou gerar com IA.
                  </td>
                </tr>
              )}
              {draftItems.map(({ demand, draft }) => (
                <tr key={`${demand.id}-${draft.versao}`}>
                  <td>
                    <div style={{ fontWeight: 700 }}>
                      v{draft.versao} — {draft.titulo}
                    </div>
                    <div className="muted-text" style={{ fontSize: 11.5 }}>
                      Modelo: {draft.modelo} {draft.geradoPorIa ? '• Gerada com IA' : ''}
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{demand.protocoloNup}</div>
                    <div className="muted-text" style={{ fontSize: 11.5 }}>
                      {demand.assunto.slice(0, 65)}...
                    </div>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{demand.omOrigemNome}</div>
                    <div style={{ marginTop: 4 }}>
                      <TipoBadge tipo={demand.tipo} />
                    </div>
                  </td>
                  <td>
                    <span className="chip">{draft.status}</span>
                    <div style={{ marginTop: 4 }}>
                      <StatusBadge status={demand.status} />
                    </div>
                  </td>
                  <td>
                    <div>{draft.autor}</div>
                    <div className="muted-text" style={{ fontSize: 11.5 }}>
                      {new Date(draft.criadoEm).toLocaleString('pt-BR')}
                    </div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => onOpenDemand(demand)}
                    >
                      <Eye size={14} /> Editar / Revisar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <FileText size={18} /> Modelos Pré-definidos (Jurídica & Administrativa)
          </h3>
        </div>
        <div className="form-grid-2">
          {DRAFT_TEMPLATES.map((tpl) => (
            <div key={tpl.id} className="card" style={{ background: '#fafcf6', boxShadow: 'none' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <strong style={{ color: '#4b5f28' }}>{tpl.nome}</strong>
                <TipoBadge tipo={tpl.tipo} />
              </div>
              <p className="muted-text" style={{ margin: '0 0 8px' }}>
                {tpl.descricao}
              </p>
              <div className="muted-text" style={{ fontSize: 11 }}>
                Variáveis automáticas: <code>{'{{PROTOCOLO}}'}</code>, <code>{'{{OM_ORIGEM}}'}</code>,{' '}
                <code>{'{{PARTES}}'}</code>, <code>{'{{PRAZO_FATAL}}'}</code>,{' '}
                <code>{'{{DESTINATARIO_FINAL}}'}</code>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
