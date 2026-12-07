import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  FolderGit2,
  History,
  Link2,
  Plus,
  Printer,
  Save,
  Sparkles,
  Trash2,
  Users,
  X,
  Zap,
} from 'lucide-react';
import type {
  AttachmentCategory,
  Demand,
  DemandHistoryEventInput,
  DemandPriority,
  DemandStatus,
  DemandType,
  DocumentAttachment,
  DraftStatus,
  DraftVersion,
  DriveLink,
  OmRecord,
  PartyRole,
  PartyType,
  UserRole,
} from '../../shared/types';
import { evaluateDeadline } from '../../shared/deadlines';
import { DRAFT_TEMPLATES, interpolateDraftTemplate } from '../data/draftTemplates';
import { generateDraftWithFallback, reviewText, type ReviewTextResponse } from '../services/apiClient';
import { formatBytes, parseUploadedFile } from '../services/fileParser';
import { inferDriveType, isValidGoogleDriveUrl } from '../utils/drive';
import { DeadlineBadge } from './BrasaoBdaAmv';

interface DemandDetailModalProps {
  initialDemand: Partial<Demand>;
  isNew: boolean;
  oms: OmRecord[];
  userRole: UserRole;
  userName: string;
  onClose: () => void;
  onSave: (
    demand: Demand,
    options?: { close?: boolean; eventoHistorico?: DemandHistoryEventInput }
  ) => Promise<Demand>;
  onDelete?: (id: string) => void;
}

type ModalSubTab = 'dados' | 'partes' | 'anexos' | 'drive' | 'minutas' | 'historico';

const ALL_STATUSES: DemandStatus[] = [
  'Nova',
  'Em análise',
  'Aguardando minuta',
  'Em revisão',
  'Respondida',
  'Concluída',
  'Arquivada',
];

/** Próximo passo sugerido do fluxo de atendimento. */
const NEXT_WORKFLOW_STEP: Partial<
  Record<DemandStatus, { status: DemandStatus; label: string; gestorOnly?: boolean }>
> = {
  Nova: { status: 'Em análise', label: 'Iniciar análise' },
  'Em análise': { status: 'Aguardando minuta', label: 'Solicitar minuta' },
  'Aguardando minuta': { status: 'Em revisão', label: 'Enviar p/ revisão' },
  'Em revisão': { status: 'Respondida', label: 'Marcar respondida' },
  Respondida: { status: 'Concluída', label: 'Concluir demanda', gestorOnly: true },
};

export const DemandDetailModal: React.FC<DemandDetailModalProps> = ({
  initialDemand,
  isNew,
  oms,
  userRole,
  userName,
  onClose,
  onSave,
  onDelete,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);
  const canEdit = userRole !== 'Consulta';
  const isGestor = userRole === 'Gestor / Chefia';

  const [activeSubTab, setActiveSubTab] = useState<ModalSubTab>('dados');
  const [formError, setFormError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [saving, setSaving] = useState(false);

  const [demand, setDemand] = useState<Demand>({
    id: initialDemand.id || `dem-${Date.now()}`,
    protocoloNup: initialDemand.protocoloNup || '',
    tipo: initialDemand.tipo || 'Jurídica',
    status: initialDemand.status || 'Nova',
    prioridade: initialDemand.prioridade || 'Média',
    omOrigemId: initialDemand.omOrigemId,
    omOrigemNome: initialDemand.omOrigemNome || oms[0]?.sigla || '',
    orgaoDemandante: initialDemand.orgaoDemandante || oms[0]?.nome || '',
    assunto: initialDemand.assunto || '',
    resumo: initialDemand.resumo || '',
    responsavelInterno: initialDemand.responsavelInterno || userName,
    destinatarioFinal: initialDemand.destinatarioFinal || '',
    dataEntrada: initialDemand.dataEntrada || todayIso,
    prazoInternoRevisao: initialDemand.prazoInternoRevisao || todayIso,
    dataLimiteFatal: initialDemand.dataLimiteFatal || todayIso,
    partesEnvolvidas: initialDemand.partesEnvolvidas || [],
    anexos: initialDemand.anexos || [],
    linksDrive: initialDemand.linksDrive || [],
    minutas: initialDemand.minutas || [],
    historico: initialDemand.historico || [],
    iaMetadata: initialDemand.iaMetadata,
    atualizadoEm: new Date().toISOString(),
  });

  // Preview de anexo
  const [previewAttachment, setPreviewAttachment] = useState<DocumentAttachment | null>(null);
  const [uploadCategory, setUploadCategory] = useState<AttachmentCategory>('Ofício / DIEx');

  // Novo link do Google Drive
  const [driveLabel, setDriveLabel] = useState('');
  const [driveUrl, setDriveUrl] = useState('');
  const [driveError, setDriveError] = useState('');
  const [editingDriveId, setEditingDriveId] = useState<string | null>(null);

  // Editor de Minutas
  const availableTemplates = DRAFT_TEMPLATES.filter((t) => t.tipo === demand.tipo);
  const [selectedTemplate, setSelectedTemplate] = useState(
    availableTemplates[0]?.nome || DRAFT_TEMPLATES[0].nome
  );
  const [draftTitle, setDraftTitle] = useState(
    `Minuta — ${initialDemand.protocoloNup || 'Nova Demanda'}`
  );
  const [draftContent, setDraftContent] = useState(
    initialDemand.minutas?.[initialDemand.minutas.length - 1]?.conteudo || ''
  );
  const [draftInstructions, setDraftInstructions] = useState('');
  const [draftTom, setDraftTom] = useState<'Formal / Militar' | 'Técnico-Jurídico' | 'Objetivo / Executivo'>(
    'Formal / Militar'
  );
  const [draftLoading, setDraftLoading] = useState(false);
  const [draftNotice, setDraftNotice] = useState('');

  // AI Text Review Modal
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [reviewMode, setReviewMode] = useState<
    'gramatical' | 'juridico' | 'formal' | 'conciso' | 'fundamentacao' | 'organizacao' | 'minuta' | 'documento-oficial'
  >('juridico');
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewResult, setReviewResult] = useState<ReviewTextResponse | null>(null);
  const [reviewError, setReviewError] = useState('');

  const deadlineEval = evaluateDeadline(
    demand.dataLimiteFatal,
    demand.prazoInternoRevisao,
    demand.status
  );
  const workflowStep = NEXT_WORKFLOW_STEP[demand.status];

  const addHistory = (acao: string, detalhe?: string) => {
    setDemand((prev) => ({
      ...prev,
      historico: [
        {
          id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          dataHora: new Date().toISOString(),
          usuario: userName,
          perfil: userRole,
          acao,
          detalhe,
        },
        ...prev.historico,
      ],
    }));
  };

  const persistDemand = async (
    next: Demand,
    options: { close?: boolean; eventoHistorico?: DemandHistoryEventInput } = {}
  ): Promise<Demand | null> => {
    setSaving(true);
    setFormError('');
    try {
      const saved = await onSave(next, options);
      if (options.close !== true) setDemand(saved);
      return saved;
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Erro ao salvar demanda.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  /** Aplica a mudança localmente e persiste; reverte se o servidor falhar. */
  const applyAndPersist = async (
    next: Demand,
    eventoHistorico: DemandHistoryEventInput,
    successNotice: string
  ): Promise<Demand | null> => {
    const previous = demand;
    setDemand(next);
    const saved = await persistDemand(next, { close: false, eventoHistorico });
    if (!saved) {
      setDemand(previous);
      setSaveNotice('');
      return null;
    }
    setSaveNotice(successNotice);
    return saved;
  };

  const handleSaveDemand = async () => {
    if (!demand.protocoloNup.trim() || !demand.assunto.trim()) {
      setFormError('Preencha ao menos o Número/Protocolo/NUP e o Assunto da demanda.');
      setActiveSubTab('dados');
      return;
    }

    setSaveNotice('');
    await persistDemand(
      { ...demand, atualizadoEm: new Date().toISOString() },
      { close: true }
    );
  };

  const handleWorkflowStep = async () => {
    const step = NEXT_WORKFLOW_STEP[demand.status];
    if (!step) return;
    if (!demand.protocoloNup.trim() || !demand.assunto.trim()) {
      setFormError('Preencha ao menos o Número/Protocolo/NUP e o Assunto antes de avançar o status.');
      setActiveSubTab('dados');
      return;
    }

    await applyAndPersist(
      { ...demand, status: step.status },
      {
        acao: 'Mudança de status',
        detalhe: `${demand.status} → ${step.status}`,
      },
      `Status atualizado para "${step.status}".`
    );
  };

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const newAttachments: DocumentAttachment[] = [];

    for (const f of files) {
      const parsed = await parseUploadedFile(f);
      newAttachments.push({
        id: `anx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome: parsed.fileName,
        tamanhoBytes: parsed.sizeBytes,
        mimeType: parsed.mimeType,
        categoria: uploadCategory,
        adicionadoEm: new Date().toISOString(),
        adicionadoPor: userName,
        textoExtraido: parsed.extractedText?.slice(0, 4000),
        dataUrl: parsed.dataUrl,
      });
    }

    setDemand((prev) => ({
      ...prev,
      anexos: [...newAttachments, ...prev.anexos],
    }));
    addHistory('Documentos anexados', newAttachments.map((a) => a.nome).join(', '));
    e.target.value = '';
  };

  const handleSaveDriveLink = () => {
    setDriveError('');
    if (!driveLabel.trim()) {
      setDriveError('Informe um rótulo/descrição (ex.: "Autos principais", "Nota técnica").');
      return;
    }
    if (!isValidGoogleDriveUrl(driveUrl)) {
      setDriveError(
        'URL inválida. Informe um link válido do Google Drive/Docs/Sheets/Slides (https://drive.google.com/... ou https://docs.google.com/...).'
      );
      return;
    }

    if (editingDriveId) {
      setDemand((prev) => ({
        ...prev,
        linksDrive: prev.linksDrive.map((l) =>
          l.id === editingDriveId
            ? {
                ...l,
                rotulo: driveLabel.trim(),
                url: driveUrl.trim(),
                tipoDrive: inferDriveType(driveUrl),
              }
            : l
        ),
      }));
      setEditingDriveId(null);
    } else {
      const link: DriveLink = {
        id: `drv-${Date.now()}`,
        rotulo: driveLabel.trim(),
        url: driveUrl.trim(),
        tipoDrive: inferDriveType(driveUrl),
        adicionadoEm: todayIso,
      };
      setDemand((prev) => ({
        ...prev,
        linksDrive: [link, ...prev.linksDrive],
      }));
      addHistory('Link do Google Drive adicionado', `${link.rotulo}`);
    }

    setDriveLabel('');
    setDriveUrl('');
  };

  const handleApplyTemplate = () => {
    const tpl = DRAFT_TEMPLATES.find((t) => t.nome === selectedTemplate) || DRAFT_TEMPLATES[0];
    setDraftTitle(`${tpl.nome} — ${demand.protocoloNup || 'Minuta'}`);
    setDraftContent(interpolateDraftTemplate(tpl.corpoPadrao, demand));
    setDraftNotice('Modelo preenchido automaticamente com os dados atuais da demanda.');
  };

  const handleGenerateAiDraft = async () => {
    setDraftLoading(true);
    setDraftNotice('');
    try {
      const res = await generateDraftWithFallback({
        demand,
        modelo: selectedTemplate,
        instrucoesAdicionais: draftInstructions,
        tom: draftTom,
      });
      setDraftTitle(res.titulo);
      setDraftContent(res.conteudo);
      setDraftNotice(
        res.avisoFallback
          ? res.avisoFallback
          : 'Minuta gerada com sucesso via Cloudflare IA (DOC_AI_API_KEY).'
      );
    } finally {
      setDraftLoading(false);
    }
  };

  const handleReviewText = async () => {
    if (!draftContent.trim()) {
      setDraftNotice('Não há texto para revisar. Preencha o editor primeiro.');
      return;
    }
    setReviewLoading(true);
    setReviewError('');
    setReviewResult(null);
    setShowReviewModal(true);
    try {
      const res = await reviewText({
        texto: draftContent,
        modo: reviewMode,
        contexto: `Demanda: ${demand.protocoloNup} - ${demand.assunto}. Tipo: ${demand.tipo}. OM: ${demand.omOrigemNome}. Responsável: ${demand.responsavelInterno}.`,
      });
      setReviewResult(res);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Erro ao revisar texto com IA');
    } finally {
      setReviewLoading(false);
    }
  };

  const handleApplyReview = () => {
    if (reviewResult) {
      setDraftContent(reviewResult.revisado);
      setDraftNotice(`Texto revisado pela IA (${reviewMode}). ${reviewResult.alteracoes.length} alterações aplicadas.`);
      setShowReviewModal(false);
      setReviewResult(null);
    }
  };

  const handleSaveDraftVersion = async (status: DraftStatus, geradoPorIa = false) => {
    if (!draftContent.trim()) return;
    const nextVersionNumber =
      Math.max(0, ...demand.minutas.map((m) => m.versao)) + 1;
    const newVersion: DraftVersion = {
      versao: nextVersionNumber,
      titulo: draftTitle.trim() || `Minuta v${nextVersionNumber}`,
      modelo: selectedTemplate,
      conteudo: draftContent,
      status,
      criadoEm: new Date().toISOString(),
      autor: userName,
      geradoPorIa,
    };

    const nextDemand: Demand = {
      ...demand,
      status:
        status === 'Em revisão' && demand.status === 'Aguardando minuta'
          ? 'Em revisão'
          : demand.status,
      minutas: [...demand.minutas, newVersion],
    };

    setDraftNotice(`Salvando versão v${nextVersionNumber}...`);
    const saved = await applyAndPersist(
      nextDemand,
      {
        acao: `Minuta v${nextVersionNumber} salva (${status})`,
        detalhe: newVersion.titulo,
      },
      `Versão v${nextVersionNumber} registrada e persistida com status "${status}".`
    );
    setDraftNotice(
      saved
        ? `Versão v${nextVersionNumber} registrada e persistida com status "${status}".`
        : 'Não foi possível salvar a versão. Nenhuma alteração foi aplicada.'
    );
  };

  const handleUpdateDraftStatus = async (versao: number, newStatus: DraftStatus) => {
    const nextDemand: Demand = {
      ...demand,
      minutas: demand.minutas.map((m) =>
        m.versao === versao ? { ...m, status: newStatus } : m
      ),
    };
    await applyAndPersist(
      nextDemand,
      {
        acao: `Status da minuta v${versao} alterado`,
        detalhe: `Novo status: ${newStatus}`,
      },
      `Minuta v${versao}: status atualizado para "${newStatus}".`
    );
  };

  const handleDeleteDraftVersion = async (versao: number) => {
    const nextDemand: Demand = {
      ...demand,
      minutas: demand.minutas.filter((m) => m.versao !== versao),
    };
    const saved = await applyAndPersist(
      nextDemand,
      {
        acao: `Minuta v${versao} excluída`,
        detalhe: 'Versão removida do histórico.',
      },
      `Versão v${versao} excluída.`
    );
    setDraftNotice(
      saved ? `Versão v${versao} excluída.` : 'Não foi possível excluir a versão.'
    );
  };

  const exportDraftText = (title: string, content: string, asDoc = false) => {
    const blob = new Blob([content], {
      type: asDoc ? 'application/msword;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^\w\d-]+/g, '_')}.${asDoc ? 'doc' : 'txt'}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printDraft = (title: string, content: string) => {
    const win = window.open('', '_blank', 'width=840,height=700');
    if (!win) return;
    const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    win.document.write(
      `<html><head><title>${title}</title><style>body{font-family:'Times New Roman',serif;padding:40px;line-height:1.6;white-space:pre-wrap;font-size:13pt;}</style></head><body>${escaped}</body></html>`
    );
    win.document.close();
    win.print();
  };

  return (
    <div className="modal-overlay">
      <div className="modal-panel">
        <div className="modal-header">
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              {isNew ? 'Nova Demanda Jurídica / Administrativa' : `Demanda: ${demand.protocoloNup}`}
            </div>
            <div style={{ fontSize: 12, color: '#dce8c3', marginTop: 2 }}>
              {demand.omOrigemNome || 'OM não informada'} • {demand.tipo} • Responsável:{' '}
              {demand.responsavelInterno}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <DeadlineBadge evaluation={deadlineEval} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {!canEdit && (
            <div className="alert-banner alert-info" style={{ marginBottom: 14 }}>
              <AlertCircle size={17} />
              <span>
                Você está no perfil <strong>Consulta (somente leitura)</strong>. Alterações estão
                desabilitadas.
              </span>
            </div>
          )}

          {formError && (
            <div className="alert-banner alert-danger" style={{ marginBottom: 14 }}>
              <AlertCircle size={17} />
              <span>{formError}</span>
            </div>
          )}

          {saveNotice && (
            <div className="alert-banner alert-success" style={{ marginBottom: 14 }}>
              <CheckCircle2 size={17} />
              <span>{saveNotice}</span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ marginLeft: 'auto' }}
                onClick={() => setSaveNotice('')}
              >
                ✕
              </button>
            </div>
          )}

          <div className="subtabs">
            <button
              type="button"
              className={`subtab ${activeSubTab === 'dados' ? 'active' : ''}`}
              onClick={() => setActiveSubTab('dados')}
            >
              Dados & Prazos
            </button>
            <button
              type="button"
              className={`subtab ${activeSubTab === 'partes' ? 'active' : ''}`}
              onClick={() => setActiveSubTab('partes')}
            >
              Partes Envolvidas ({demand.partesEnvolvidas.length})
            </button>
            <button
              type="button"
              className={`subtab ${activeSubTab === 'anexos' ? 'active' : ''}`}
              onClick={() => setActiveSubTab('anexos')}
            >
              Documentos ({demand.anexos.length})
            </button>
            <button
              type="button"
              className={`subtab ${activeSubTab === 'drive' ? 'active' : ''}`}
              onClick={() => setActiveSubTab('drive')}
            >
              Links Google Drive ({demand.linksDrive.length})
            </button>
            <button
              type="button"
              className={`subtab ${activeSubTab === 'minutas' ? 'active' : ''}`}
              onClick={() => setActiveSubTab('minutas')}
            >
              Minutas de Resposta ({demand.minutas.length})
            </button>
            <button
              type="button"
              className={`subtab ${activeSubTab === 'historico' ? 'active' : ''}`}
              onClick={() => setActiveSubTab('historico')}
            >
              Histórico ({demand.historico.length})
            </button>
          </div>

          {/* SUBTAB 1: DADOS E PRAZOS */}
          {activeSubTab === 'dados' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-grid-3">
                <div>
                  <label className="field-label">Número / Protocolo / NUP / Processo *</label>
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={demand.protocoloNup}
                    onChange={(e) => setDemand({ ...demand, protocoloNup: e.target.value })}
                    placeholder="Ex: 64123.004819/2026-14"
                  />
                </div>

                <div>
                  <label className="field-label">Tipo de Demanda *</label>
                  <select
                    className="select"
                    disabled={!canEdit}
                    value={demand.tipo}
                    onChange={(e) => setDemand({ ...demand, tipo: e.target.value as DemandType })}
                  >
                    <option value="Jurídica">Jurídica</option>
                    <option value="Administrativa">Administrativa</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Status do Fluxo</label>
                  <select
                    className="select"
                    disabled={!canEdit}
                    value={demand.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as DemandStatus;
                      if (!isGestor && (nextStatus === 'Concluída' || nextStatus === 'Arquivada')) {
                        setFormError('Apenas Gestor / Chefia pode marcar como Concluída ou Arquivada.');
                        return;
                      }
                      setFormError('');
                      setDemand({ ...demand, status: nextStatus });
                    }}
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="field-label">OM de Origem / Solicitante (12 OM Aeromóveis)</label>
                  <select
                    className="select"
                    disabled={!canEdit}
                    value={demand.omOrigemId || ''}
                    onChange={(e) => {
                      const selected = oms.find((o) => o.id === e.target.value);
                      setDemand({
                        ...demand,
                        omOrigemId: e.target.value || undefined,
                        omOrigemNome: selected ? selected.sigla : demand.omOrigemNome,
                        orgaoDemandante: selected ? selected.nome : demand.orgaoDemandante,
                      });
                    }}
                  >
                    <option value="">Órgão Externo / Personalizado</option>
                    {oms.map((om) => (
                      <option key={om.id} value={om.id}>
                        {om.sigla} — {om.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="field-label">Sigla / Nome da OM Solicitante</label>
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={demand.omOrigemNome}
                    onChange={(e) => setDemand({ ...demand, omOrigemNome: e.target.value })}
                  />
                </div>

                <div>
                  <label className="field-label">Órgão / Autoridade Demandante</label>
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={demand.orgaoDemandante}
                    onChange={(e) => setDemand({ ...demand, orgaoDemandante: e.target.value })}
                    placeholder="Ex: 2ª Vara Federal / AGU / Cmt OM"
                  />
                </div>

                <div>
                  <label className="field-label">Destinatário / Responsável Interno *</label>
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={demand.responsavelInterno}
                    onChange={(e) => setDemand({ ...demand, responsavelInterno: e.target.value })}
                  />
                </div>

                <div>
                  <label className="field-label">Destinatário Final da Resposta *</label>
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={demand.destinatarioFinal}
                    onChange={(e) => setDemand({ ...demand, destinatarioFinal: e.target.value })}
                    placeholder="Ex: Procuradoria da União / Cmt OM"
                  />
                </div>

                <div>
                  <label className="field-label">Prioridade</label>
                  <select
                    className="select"
                    disabled={!canEdit}
                    value={demand.prioridade}
                    onChange={(e) =>
                      setDemand({ ...demand, prioridade: e.target.value as DemandPriority })
                    }
                  >
                    <option value="Urgente">Urgente</option>
                    <option value="Alta">Alta</option>
                    <option value="Média">Média</option>
                    <option value="Baixa">Baixa</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Data de Entrada</label>
                  <input
                    type="date"
                    className="input"
                    disabled={!canEdit}
                    value={demand.dataEntrada}
                    onChange={(e) => setDemand({ ...demand, dataEntrada: e.target.value })}
                  />
                </div>

                <div>
                  <label className="field-label">
                    Prazo Interno de Revisão ({deadlineEval.labelInternal})
                  </label>
                  <input
                    type="date"
                    className="input"
                    disabled={!canEdit}
                    value={demand.prazoInternoRevisao}
                    onChange={(e) => setDemand({ ...demand, prazoInternoRevisao: e.target.value })}
                  />
                </div>

                <div>
                  <label className="field-label">
                    Data Limite Fatal ({deadlineEval.labelFatal})
                  </label>
                  <input
                    type="date"
                    className="input"
                    disabled={!canEdit}
                    value={demand.dataLimiteFatal}
                    onChange={(e) => setDemand({ ...demand, dataLimiteFatal: e.target.value })}
                  />
                </div>
              </div>

              <div>
                <label className="field-label">Assunto *</label>
                <input
                  className="input"
                  disabled={!canEdit}
                  value={demand.assunto}
                  onChange={(e) => setDemand({ ...demand, assunto: e.target.value })}
                  placeholder="Título objetivo da demanda"
                />
              </div>

              <div>
                <label className="field-label">Resumo / Síntese Fática</label>
                <textarea
                  className="textarea"
                  disabled={!canEdit}
                  value={demand.resumo}
                  onChange={(e) => setDemand({ ...demand, resumo: e.target.value })}
                  placeholder="Detalhamento dos fatos, pedidos e providências..."
                />
              </div>
            </div>
          )}

          {/* SUBTAB 2: PARTES ENVOLVIDAS */}
          {activeSubTab === 'partes' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#556b2f' }}>
                  <Users size={17} /> Pessoas Físicas, Militares, PJs e Órgãos Envolvidos
                </div>
                {canEdit && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setDemand((prev) => ({
                        ...prev,
                        partesEnvolvidas: [
                          ...prev.partesEnvolvidas,
                          {
                            id: `parte-${Date.now()}`,
                            nome: '',
                            tipo: 'Pessoa Física',
                            papel: 'Interessado',
                          },
                        ],
                      }))
                    }
                  >
                    <Plus size={14} /> Nova Parte
                  </button>
                )}
              </div>

              {demand.partesEnvolvidas.length === 0 && (
                <p className="muted-text">Nenhuma parte cadastrada nesta demanda.</p>
              )}

              {demand.partesEnvolvidas.map((parte, idx) => (
                <div
                  key={parte.id}
                  className="card"
                  style={{ padding: 12, background: '#fafcf6', boxShadow: 'none' }}
                >
                  <div className="form-grid-3">
                    <div>
                      <label className="field-label">Posto / Graduação (se militar)</label>
                      <input
                        className="input"
                        disabled={!canEdit}
                        value={parte.postoGraduacao || ''}
                        placeholder="Ex: 3º Sgt, Cap, Sd"
                        onChange={(e) => {
                          const next = [...demand.partesEnvolvidas];
                          next[idx] = { ...parte, postoGraduacao: e.target.value };
                          setDemand({ ...demand, partesEnvolvidas: next });
                        }}
                      />
                    </div>
                    <div>
                      <label className="field-label">Nome / Razão Social *</label>
                      <input
                        className="input"
                        disabled={!canEdit}
                        value={parte.nome}
                        onChange={(e) => {
                          const next = [...demand.partesEnvolvidas];
                          next[idx] = { ...parte, nome: e.target.value };
                          setDemand({ ...demand, partesEnvolvidas: next });
                        }}
                      />
                    </div>
                    <div>
                      <label className="field-label">Tipo</label>
                      <select
                        className="select"
                        disabled={!canEdit}
                        value={parte.tipo}
                        onChange={(e) => {
                          const next = [...demand.partesEnvolvidas];
                          next[idx] = { ...parte, tipo: e.target.value as PartyType };
                          setDemand({ ...demand, partesEnvolvidas: next });
                        }}
                      >
                        <option value="Militar">Militar</option>
                        <option value="Pessoa Física">Pessoa Física</option>
                        <option value="Pessoa Jurídica">Pessoa Jurídica</option>
                        <option value="Órgão / Autoridade">Órgão / Autoridade</option>
                      </select>
                    </div>
                    <div>
                      <label className="field-label">Documento (CPF / CNPJ / IDT / OAB)</label>
                      <input
                        className="input"
                        disabled={!canEdit}
                        value={parte.documento || ''}
                        onChange={(e) => {
                          const next = [...demand.partesEnvolvidas];
                          next[idx] = { ...parte, documento: e.target.value };
                          setDemand({ ...demand, partesEnvolvidas: next });
                        }}
                      />
                    </div>
                    <div>
                      <label className="field-label">Papel na Demanda</label>
                      <select
                        className="select"
                        disabled={!canEdit}
                        value={parte.papel}
                        onChange={(e) => {
                          const next = [...demand.partesEnvolvidas];
                          next[idx] = { ...parte, papel: e.target.value as PartyRole };
                          setDemand({ ...demand, partesEnvolvidas: next });
                        }}
                      >
                        <option value="Requerente / Autor">Requerente / Autor</option>
                        <option value="Requerido / Réu">Requerido / Réu</option>
                        <option value="Investigado / Sindicado">Investigado / Sindicado</option>
                        <option value="Interessado">Interessado</option>
                        <option value="Autoridade / Juízo">Autoridade / Juízo</option>
                        <option value="Órgão Demandante">Órgão Demandante</option>
                        <option value="Testemunha">Testemunha</option>
                        <option value="Outro">Outro</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
                      {canEdit && (
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() =>
                            setDemand((prev) => ({
                              ...prev,
                              partesEnvolvidas: prev.partesEnvolvidas.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          <Trash2 size={14} /> Remover
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* SUBTAB 3: IMPORTAÇÃO DE DOCUMENTOS */}
          {activeSubTab === 'anexos' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {canEdit && (
                <div className="card" style={{ padding: 14, background: '#fafcf6', boxShadow: 'none' }}>
                  <div className="form-grid-2" style={{ alignItems: 'end' }}>
                    <div>
                      <label className="field-label">Categoria do Anexo</label>
                      <select
                        className="select"
                        value={uploadCategory}
                        onChange={(e) => setUploadCategory(e.target.value as AttachmentCategory)}
                      >
                        <option value="Ofício / DIEx">Ofício / DIEx</option>
                        <option value="Decisão / Intimação">Decisão / Intimação</option>
                        <option value="Autos / Processo">Autos / Processo</option>
                        <option value="Nota Técnica">Nota Técnica</option>
                        <option value="Comprovante">Comprovante</option>
                        <option value="Anexo Geral">Anexo Geral</option>
                      </select>
                    </div>
                    <div>
                      <label className="btn btn-primary" style={{ width: '100%', cursor: 'pointer' }}>
                        <FileUp size={16} /> Anexar Documentos (PDF, DOCX, XLSX, Imagens, TXT)
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt,.csv"
                          style={{ display: 'none' }}
                          onChange={handleAttachFiles}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              )}

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Arquivo</th>
                      <th>Categoria</th>
                      <th>Tamanho</th>
                      <th>Adicionado por / Data</th>
                      <th>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {demand.anexos.length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', padding: 20, color: '#6b7280' }}>
                          Nenhum arquivo anexado a esta demanda.
                        </td>
                      </tr>
                    )}
                    {demand.anexos.map((anx) => (
                      <tr key={anx.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{anx.nome}</div>
                          <div className="muted-text" style={{ fontSize: 11 }}>
                            {anx.mimeType}
                          </div>
                        </td>
                        <td>
                          <span className="chip">{anx.categoria}</span>
                        </td>
                        <td>{formatBytes(anx.tamanhoBytes)}</td>
                        <td>
                          <div>{anx.adicionadoPor}</div>
                          <div className="muted-text" style={{ fontSize: 11 }}>
                            {new Date(anx.adicionadoEm).toLocaleString('pt-BR')}
                          </div>
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {(anx.dataUrl || anx.textoExtraido) && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setPreviewAttachment(anx)}
                              >
                                Visualizar
                              </button>
                            )}
                            {anx.dataUrl && (
                              <a
                                href={anx.dataUrl}
                                download={anx.nome}
                                className="btn btn-secondary btn-sm"
                              >
                                <Download size={13} />
                              </a>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                className="btn btn-danger btn-sm"
                                onClick={() =>
                                  setDemand((prev) => ({
                                    ...prev,
                                    anexos: prev.anexos.filter((a) => a.id !== anx.id),
                                  }))
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {previewAttachment && (
                <div className="card" style={{ borderColor: '#6b8e23' }}>
                  <div className="card-header">
                    <strong style={{ color: '#556b2f' }}>
                      Pré-visualização: {previewAttachment.nome}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => setPreviewAttachment(null)}
                    >
                      Fechar prévia
                    </button>
                  </div>
                  {previewAttachment.dataUrl && previewAttachment.mimeType.startsWith('image/') && (
                    <img
                      src={previewAttachment.dataUrl}
                      alt={previewAttachment.nome}
                      style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 8 }}
                    />
                  )}
                  {previewAttachment.dataUrl && previewAttachment.mimeType === 'application/pdf' && (
                    <iframe
                      title={previewAttachment.nome}
                      src={previewAttachment.dataUrl}
                      style={{ width: '100%', height: 360, border: '1px solid #cbd5a1', borderRadius: 8 }}
                    />
                  )}
                  {previewAttachment.textoExtraido && (
                    <pre
                      style={{
                        background: '#f8faf5',
                        padding: 12,
                        borderRadius: 8,
                        whiteSpace: 'pre-wrap',
                        fontSize: 12.5,
                        maxHeight: 260,
                        overflow: 'auto',
                      }}
                    >
                      {previewAttachment.textoExtraido}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 4: LINKS DO GOOGLE DRIVE */}
          {activeSubTab === 'drive' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {canEdit && (
                <div className="card" style={{ padding: 14, background: '#fafcf6', boxShadow: 'none' }}>
                  <div className="form-grid-3" style={{ alignItems: 'end' }}>
                    <div>
                      <label className="field-label">Rótulo / Descrição *</label>
                      <input
                        className="input"
                        value={driveLabel}
                        onChange={(e) => setDriveLabel(e.target.value)}
                        placeholder='Ex: "Autos principais", "Nota técnica", "Comprovantes"'
                      />
                    </div>
                    <div>
                      <label className="field-label">URL do Google Drive / Docs / Sheets *</label>
                      <input
                        className="input"
                        value={driveUrl}
                        onChange={(e) => setDriveUrl(e.target.value)}
                        placeholder="https://drive.google.com/..."
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button type="button" className="btn btn-primary" onClick={handleSaveDriveLink}>
                        <Link2 size={15} /> {editingDriveId ? 'Atualizar Link' : 'Adicionar Link'}
                      </button>
                      {editingDriveId && (
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => {
                            setEditingDriveId(null);
                            setDriveLabel('');
                            setDriveUrl('');
                          }}
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </div>
                  {driveError && (
                    <div className="alert-banner alert-danger" style={{ marginTop: 10, padding: '8px 10px' }}>
                      {driveError}
                    </div>
                  )}
                </div>
              )}

              {demand.linksDrive.length === 0 ? (
                <p className="muted-text">Nenhum link do Google Drive vinculado a esta demanda.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {demand.linksDrive.map((link) => (
                    <div
                      key={link.id}
                      className="card"
                      style={{
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <FolderGit2 size={20} color="#556b2f" />
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {link.rotulo}{' '}
                            <span className="chip" style={{ marginLeft: 6 }}>
                              {link.tipoDrive || 'Drive'}
                            </span>
                          </div>
                          <div className="muted-text" style={{ fontSize: 12, wordBreak: 'break-all' }}>
                            {link.url}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary btn-sm"
                        >
                          <ExternalLink size={14} /> Abrir no Drive
                        </a>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => {
                                setEditingDriveId(link.id);
                                setDriveLabel(link.rotulo);
                                setDriveUrl(link.url);
                              }}
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                setDemand((prev) => ({
                                  ...prev,
                                  linksDrive: prev.linksDrive.filter((l) => l.id !== link.id),
                                }))
                              }
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SUBTAB 5: MINUTAS DE RESPOSTA */}
          {activeSubTab === 'minutas' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="card" style={{ padding: 14, background: '#fafcf6', boxShadow: 'none' }}>
                <div className="form-grid-3" style={{ alignItems: 'end', marginBottom: 10 }}>
                  <div>
                    <label className="field-label">Modelo de Minuta ({demand.tipo})</label>
                    <select
                      className="select"
                      disabled={!canEdit}
                      value={selectedTemplate}
                      onChange={(e) => setSelectedTemplate(e.target.value)}
                    >
                      {DRAFT_TEMPLATES.map((tpl) => (
                        <option key={tpl.id} value={tpl.nome}>
                          [{tpl.tipo}] {tpl.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Tom da Redação (IA)</label>
                    <select
                      className="select"
                      disabled={!canEdit}
                      value={draftTom}
                      onChange={(e) =>
                        setDraftTom(
                          e.target.value as
                            | 'Formal / Militar'
                            | 'Técnico-Jurídico'
                            | 'Objetivo / Executivo'
                        )
                      }
                    >
                      <option value="Formal / Militar">Formal / Militar</option>
                      <option value="Técnico-Jurídico">Técnico-Jurídico</option>
                      <option value="Objetivo / Executivo">Objetivo / Executivo</option>
                    </select>
                  </div>
                  <div>
                    <label className="field-label">Modo de Revisão (IA)</label>
                    <select
                      className="select"
                      disabled={!canEdit}
                      value={reviewMode}
                      onChange={(e) => setReviewMode(e.target.value as typeof reviewMode)}
                    >
                      <option value="gramatical">Correção Gramatical</option>
                      <option value="juridico">Revisão Jurídica/Administrativa</option>
                      <option value="formal">Redação Mais Formal</option>
                      <option value="conciso">Redação Mais Concisa</option>
                      <option value="fundamentacao">Melhoria da Fundamentação</option>
                      <option value="organizacao">Organização da Resposta</option>
                      <option value="minuta">Elaboração de Minuta</option>
                      <option value="documento-oficial">Padrão Documento Oficial</option>
                    </select>
                  </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setDraftTitle('');
                              setDraftContent('');
                              setDraftNotice('Novo rascunho de minuta pronto para edição.');
                            }}
                          >
                            <Plus size={14} /> Incluir Minuta
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={handleApplyTemplate}
                          >
                            <FileText size={14} /> Preencher Modelo
                          </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={draftLoading}
                          onClick={handleGenerateAiDraft}
                        >
                          <Sparkles size={14} />
                          {draftLoading ? 'Gerando...' : 'Gerar com IA'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={draftLoading || !draftContent.trim()}
                          onClick={handleReviewText}
                        >
                          <Zap size={14} /> Revisar com IA
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {canEdit && (
                  <div style={{ marginBottom: 10 }}>
                    <label className="field-label">Instruções Adicionais para a IA (opcional)</label>
                    <input
                      className="input"
                      value={draftInstructions}
                      onChange={(e) => setDraftInstructions(e.target.value)}
                      placeholder="Ex: Destacar cumprimento integral do prazo e anexar ata da JISG..."
                    />
                  </div>
                )}

                {draftNotice && (
                  <div className="alert-banner alert-info" style={{ marginBottom: 10 }}>
                    <Sparkles size={16} />
                    <span>{draftNotice}</span>
                  </div>
                )}

                <div style={{ marginBottom: 10 }}>
                  <label className="field-label">Título da Minuta</label>
                  <input
                    className="input"
                    disabled={!canEdit}
                    value={draftTitle}
                    onChange={(e) => setDraftTitle(e.target.value)}
                  />
                </div>

                <div>
                  <label className="field-label">Editor de Minuta</label>
                  <textarea
                    className="textarea draft-editor"
                    disabled={!canEdit}
                    value={draftContent}
                    onChange={(e) => setDraftContent(e.target.value)}
                    placeholder="Clique em 'Preencher Modelo' ou 'Gerar com IA' para iniciar a redação..."
                  />
                </div>

                <div
                  style={{
                    marginTop: 10,
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!draftContent}
                      onClick={() => exportDraftText(draftTitle, draftContent, false)}
                    >
                      <Download size={14} /> .TXT
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!draftContent}
                      onClick={() => exportDraftText(draftTitle, draftContent, true)}
                    >
                      <Download size={14} /> .DOC
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!draftContent}
                      onClick={() => printDraft(draftTitle, draftContent)}
                    >
                      <Printer size={14} /> Imprimir / PDF
                    </button>
                  </div>

                  {canEdit && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={saving || !draftContent.trim()}
                        onClick={() => handleSaveDraftVersion('Rascunho')}
                      >
                        Salvar Versão (Rascunho)
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={saving || !draftContent.trim()}
                        onClick={() => handleSaveDraftVersion('Em revisão')}
                      >
                        Enviar p/ Revisão
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Histórico de Versões de Minuta */}
              <div>
                <h4 style={{ margin: '4px 0 8px', fontSize: 14, color: '#556b2f' }}>
                  Versões Registradas ({demand.minutas.length})
                </h4>
                {demand.minutas.length === 0 ? (
                  <p className="muted-text">Nenhuma versão de minuta salva até o momento.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {[...demand.minutas].reverse().map((m) => (
                      <div
                        key={m.versao}
                        className="card"
                        style={{
                          padding: '10px 14px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                            v{m.versao} — {m.titulo}{' '}
                            <span className="chip" style={{ marginLeft: 6 }}>
                              {m.status}
                            </span>
                          </div>
                          <div className="muted-text" style={{ fontSize: 11.5 }}>
                            {m.autor} • {new Date(m.criadoEm).toLocaleString('pt-BR')} • Modelo: {m.modelo}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => {
                              setDraftTitle(m.titulo);
                              setDraftContent(m.conteudo);
                            }}
                          >
                            Carregar no Editor
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={saving}
                              onClick={() => handleDeleteDraftVersion(m.versao)}
                            >
                              <Trash2 size={13} /> Excluir
                            </button>
                          )}
                          {isGestor && m.status !== 'Aprovada' && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              disabled={saving}
                              onClick={() => handleUpdateDraftStatus(m.versao, 'Aprovada')}
                            >
                              <CheckCircle2 size={13} /> Aprovar
                            </button>
                          )}
                          {isGestor && m.status === 'Em revisão' && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              disabled={saving}
                              onClick={() => handleUpdateDraftStatus(m.versao, 'Ajustes solicitados')}
                            >
                              Solicitar Ajustes
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUBTAB 6: HISTÓRICO */}
          {activeSubTab === 'historico' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {demand.historico.length === 0 ? (
                <p className="muted-text">Sem eventos registrados no histórico.</p>
              ) : (
                demand.historico.map((ev) => (
                  <div
                    key={ev.id}
                    className="card"
                    style={{ padding: '10px 14px', display: 'flex', gap: 12, alignItems: 'flex-start' }}
                  >
                    <History size={16} color="#556b2f" style={{ marginTop: 2 }} />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{ev.acao}</div>
                      {ev.detalhe && <div style={{ fontSize: 12.5 }}>{ev.detalhe}</div>}
                      <div className="muted-text" style={{ fontSize: 11.5 }}>
                        {ev.usuario} ({ev.perfil}) — {new Date(ev.dataHora).toLocaleString('pt-BR')}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {!isNew && isGestor && onDelete && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={saving}
                onClick={() => onDelete(demand.id)}
              >
                <Trash2 size={14} /> Excluir Demanda
              </button>
            )}
            {canEdit && !isNew && workflowStep && (!workflowStep.gestorOnly || isGestor) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={saving}
                onClick={handleWorkflowStep}
                title={`Avançar o atendimento para "${workflowStep.status}"`}
              >
                <Zap size={14} /> {workflowStep.label}
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Fechar
            </button>
            {canEdit && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={handleSaveDemand}
              >
                <Save size={15} />{' '}
                {saving ? 'Salvando...' : isNew ? 'Cadastrar Demanda' : 'Salvar Alterações'}
              </button>
            )}
          </div>
        </div>

        {/* AI Review Modal */}
        {showReviewModal && (
          <div className="modal-overlay" onClick={() => { setShowReviewModal(false); setReviewResult(null); }}>
            <div className="modal-panel" style={{ maxWidth: 1000, width: '95%' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>Revisão com IA — Comparação de Versões</div>
                  <div className="muted-text" style={{ fontSize: 12, marginTop: 2 }}>
                    Modo: {reviewMode} • O texto original é preservado; a versão revisada é uma sugestão
                  </div>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setShowReviewModal(false); setReviewResult(null); }}>✕</button>
              </div>

              <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '80vh', overflow: 'auto' }}>
                {reviewLoading && (
                  <div className="alert-banner alert-info" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div className="spinner" style={{ width: 20, height: 20, border: '2px solid #cbd5a1', borderTopColor: '#556b2f', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
                    <span>Revisando texto com IA... Aguarde.</span>
                  </div>
                )}

                {reviewError && (
                  <div className="alert-banner alert-danger">
                    <AlertCircle size={17} />
                    <span>{reviewError}</span>
                  </div>
                )}

                {reviewResult && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
                      <div>
                        <h4 style={{ margin: '0 0 8px', fontSize: 14, color: '#556b2f', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: 4, fontSize: 12, fontWeight: 600 }}>ORIGINAL</span>
                        </h4>
                        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 16, maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'Georgia, serif', fontSize: 13, lineHeight: 1.7 }}>
                          {reviewResult.original}
                        </div>
                      </div>

                      <div>
                        <h4 style={{ margin: '0 0 8px', fontSize: 14, color: '#556b2f', display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: 4, fontSize: 12, fontWeight: 600 }}>REVISADO</span>
                          <Zap size={14} color="#556b2f" />
                        </h4>
                        <div style={{ background: '#f0fdf4', border: '1px solid #86efac', borderRadius: 8, padding: 16, maxHeight: 400, overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'Georgia, serif', fontSize: 13, lineHeight: 1.7 }}>
                          {reviewResult.revisado}
                        </div>
                      </div>
                    </div>

                    {reviewResult.alteracoes.length > 0 && (
                      <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: 8, padding: 12 }}>
                        <h5 style={{ margin: '0 0 8px', fontSize: 13, color: '#854d0e' }}>Principais alterações identificadas:</h5>
                        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 12.5, color: '#78350f' }}>
                          {reviewResult.alteracoes.map((alt, i) => (
                            <li key={i} style={{ marginBottom: 4 }}>{alt}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                      <button type="button" className="btn btn-secondary" onClick={() => { setShowReviewModal(false); setReviewResult(null); }}>
                        Rejeitar / Manter Original
                      </button>
                      <button type="button" className="btn btn-primary" onClick={handleApplyReview}>
                        <CheckCircle2 size={14} /> Aplicar Versão Revisada
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DemandDetailModal;