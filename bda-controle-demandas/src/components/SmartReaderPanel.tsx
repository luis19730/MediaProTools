import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  FileUp,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AttachmentCategory,
  Demand,
  DemandPriority,
  DemandType,
  DocumentAttachment,
  ExtractedDocumentResult,
  InvolvedParty,
  OmRecord,
  PartyRole,
  PartyType,
} from '../../shared/types';
import { analyzeDocumentWithFallback } from '../services/apiClient';
import { formatBytes, parseUploadedFile, type ParsedUploadedFile } from '../services/fileParser';

interface SmartReaderPanelProps {
  oms: OmRecord[];
  userName: string;
  onClose: () => void;
  onCreateFromExtraction: (draftDemand: Partial<Demand>) => void;
}

const SAMPLE_DOCS: Array<{ label: string; text: string }> = [
  {
    label: 'Exemplo 1: Ofício Judicial / 2º BI Amv',
    text: `PODER JUDICIÁRIO - JUSTIÇA FEDERAL DA 3ª REGIÃO
2ª Vara Federal de São Vicente / SP
Processo nº 5008914-31.2026.4.03.6141
Ofício nº 412/2026-VFSV
Assunto: Requisição urgente de informações funcionais - Reintegração de militar temporário

Ao Comandante da Brigada de Infantaria Aeromóvel,

De ordem do MM. Juiz Federal Dr. Marcelo Augusto Ribeiro, requisita-se no prazo improrrogável de 5 dias (prazo fatal: 07/12/2026) o encaminhamento de cópia integral das folhas de alterações e ata de inspeção de saúde referente ao 2º Batalhão de Infantaria Aeromóvel (2 BI Amv).

Requerente: Sd Thiago Oliveira Santos, CPF 412.558.901-33
Requerido: União Federal / Comandante do 2º BI Amv`,
  },
  {
    label: 'Exemplo 2: DIEx Sindicância / 5º BI Amv',
    text: `MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
5º Bi Amv - Batalhão Itapiru
NUP 64012.009114/2026-77
DIEx nº 204-S1/5º BI Amv, de 01 de dezembro de 2026.

Do: Comandante do 5º Batalhão de Infantaria Aeromóvel
Ao: Comandante da Brigada de Infantaria Aeromóvel
Assunto: Encaminhamento de Sindicância Administrativa - Avaria de material de comunicações

1. Encaminho os autos da Sindicância instaurada pela Portaria nº 038/2026 para análise jurídica e homologação até o dia 10/12/2026.
2. Sindicado: 2º Sgt Carlos Eduardo Mendes, IDT 021883402-1.
3. Encarregado: Cap Bruno Henrique Rocha.
4. Fornecedora envolvida: RádioTático Equipamentos Ltda, CNPJ 22.341.900/0001-12.`,
  },
];

export const SmartReaderPanel: React.FC<SmartReaderPanelProps> = ({
  oms,
  userName,
  onClose,
  onCreateFromExtraction,
}) => {
  const [rawText, setRawText] = useState('');
  const [parsedFile, setParsedFile] = useState<ParsedUploadedFile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ExtractedDocumentResult | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Campos editáveis após a leitura IA antes de confirmar
  const [protocoloNup, setProtocoloNup] = useState('');
  const [tipo, setTipo] = useState<DemandType>('Administrativa');
  const [prioridade, setPrioridade] = useState<DemandPriority>('Média');
  const [omId, setOmId] = useState('');
  const [omNome, setOmNome] = useState('');
  const [orgaoDemandante, setOrgaoDemandante] = useState('');
  const [assunto, setAssunto] = useState('');
  const [resumo, setResumo] = useState('');
  const [dataLimiteFatal, setDataLimiteFatal] = useState('');
  const [prazoInternoRevisao, setPrazoInternoRevisao] = useState('');
  const [destinatarioFinal, setDestinatarioFinal] = useState('');
  const [partes, setPartes] = useState<InvolvedParty[]>([]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = await parseUploadedFile(file);
      setParsedFile(parsed);
      if (parsed.extractedText) {
        setRawText(parsed.extractedText);
      }
    } catch {
      setError('Não foi possível ler o arquivo selecionado.');
    }
  };

  const handleDrop = async (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    setError('');
    try {
      const parsed = await parseUploadedFile(file);
      setParsedFile(parsed);
      if (parsed.extractedText) {
        setRawText(parsed.extractedText);
      }
    } catch {
      setError('Não foi possível ler o arquivo selecionado.');
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleAnalyze = async () => {
    if (!rawText.trim() && !parsedFile?.base64Data) {
      setError('Selecione um documento ou cole o texto para iniciar a leitura inteligente.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const extracted = await analyzeDocumentWithFallback({
        text: rawText,
        fileName: parsedFile?.fileName,
        mimeType: parsedFile?.mimeType,
        base64Data: parsedFile?.base64Data,
        oms,
      });
      setResult(extracted);
      setProtocoloNup(extracted.protocoloNup);
      setTipo((extracted.tipoSugerido as DemandType) || 'Administrativa');
      setPrioridade((extracted.prioridadeSugerida as DemandPriority) || 'Média');
      setOmId(extracted.omIdentificada.omId || '');
      setOmNome(extracted.omIdentificada.nome);
      setOrgaoDemandante(extracted.orgaoDemandante);
      setAssunto(extracted.assunto);
      setResumo(extracted.resumo);
      setDataLimiteFatal(extracted.dataLimiteFatal || '');
      setPrazoInternoRevisao(extracted.prazoInternoSugerido || '');
      setDestinatarioFinal(extracted.destinatarioFinalSugerido || '');
      setPartes(extracted.partesEnvolvidas);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const anexos: DocumentAttachment[] = parsedFile
      ? [
          {
            id: `anx-${Date.now()}`,
            nome: parsedFile.fileName,
            tamanhoBytes: parsedFile.sizeBytes,
            mimeType: parsedFile.mimeType,
            categoria: (tipo === 'Jurídica' ? 'Decisão / Intimação' : 'Ofício / DIEx') as AttachmentCategory,
            adicionadoEm: new Date().toISOString(),
            adicionadoPor: userName,
            textoExtraido: parsedFile.extractedText || rawText.slice(0, 3000),
            dataUrl: parsedFile.dataUrl,
          },
        ]
      : [];

    onCreateFromExtraction({
      protocoloNup: protocoloNup.trim() || `NUP-${todayIso.replace(/-/g, '')}`,
      tipo,
      prioridade,
      status: 'Nova',
      omOrigemId: omId || undefined,
      omOrigemNome: omNome.trim() || 'Órgão Externo',
      orgaoDemandante: orgaoDemandante.trim() || omNome.trim(),
      assunto: assunto.trim() || 'Demanda importada via Leitor IA',
      resumo: resumo.trim(),
      dataEntrada: todayIso,
      dataLimiteFatal: dataLimiteFatal || todayIso,
      prazoInternoRevisao: prazoInternoRevisao || dataLimiteFatal || todayIso,
      destinatarioFinal: destinatarioFinal.trim() || `Cmt ${omNome}`,
      responsavelInterno: userName,
      partesEnvolvidas: partes,
      anexos,
      iaMetadata: result
        ? {
            fonte: result.fonte,
            confiancaGeral: result.confiancaGeral,
            analisadoEm: new Date().toISOString(),
            observacoes: result.observacoes,
          }
        : undefined,
    });
  };

  return (
    <div className="modal-overlay">
      <div className="modal-panel" style={{ maxWidth: 1120 }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Sparkles size={20} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>
                Leitor Inteligente com IA (OM Remetente & Partes Envolvidas)
              </div>
              <div style={{ fontSize: 12, color: '#dce8c3' }}>
                Integrado via Cloudflare Functions (`DOC_AI_API_KEY`) com fallback heurístico automático
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Entrada do Documento */}
          <div className="form-grid-2">
            <div className="card" style={{ padding: 14, boxShadow: 'none', background: '#fafcf6' }}>
              <label className="field-label">1. Importar Documento (PDF, Imagem, DOCX, TXT)</label>
              <label
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '2px dashed #cbd5a1',
                  borderRadius: 10,
                  padding: '18px 14px',
                  cursor: 'pointer',
                  background: isDragging ? '#e8f0d8' : '#ffffff',
                  textAlign: 'center',
                  gap: 6,
                  transition: 'all 0.2s ease',
                }}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
              >
                <FileUp size={24} color="#556b2f" />
                <span style={{ fontWeight: 600, fontSize: 13, color: '#4b5f28' }}>
                  Arraste e solte o arquivo aqui
ou clique para selecionar
                </span>
                <span className="muted-text" style={{ fontSize: 11.5 }}>
                  Suporta PDF, PNG/JPG/WEBP, DOCX e TXT/CSV (até 4 MB para leitura direta)
                </span>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
              </label>

              {parsedFile && (
                <div className="alert-banner alert-info" style={{ marginTop: 10, padding: '8px 10px' }}>
                  <div style={{ fontSize: 12.5 }}>
                    <strong>Arquivo carregado:</strong> {parsedFile.fileName} ({formatBytes(parsedFile.sizeBytes)})
                    {parsedFile.extractedText
                      ? ` — ${parsedFile.extractedText.length} caracteres extraídos.`
                      : ' — Binário pronto para análise multimodal pela IA.'}
                  </div>
                </div>
              )}

              <div style={{ marginTop: 12 }}>
                <span className="field-label">Testar rapidamente com documento modelo:</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {SAMPLE_DOCS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setParsedFile(null);
                        setRawText(s.text);
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="field-label">2. Texto do Documento / Conteúdo Extraído</label>
              <textarea
                className="textarea"
                style={{ minHeight: 190 }}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Cole aqui o conteúdo do Ofício, DIEx, Mandado ou texto extraído do documento..."
              />
              <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={loading}
                  onClick={handleAnalyze}
                >
                  <Sparkles size={15} />
                  {loading ? 'Analisando com IA...' : 'Extrair OM, Partes e Dados com IA'}
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="alert-banner alert-danger">
              <AlertCircle size={17} />
              <span>{error}</span>
            </div>
          )}

          {/* Resultado da Extração + Validação Manual */}
          {result && (
            <div className="card" style={{ borderColor: '#6b8e23', background: '#fcfdf9' }}>
              <div className="card-header">
                <h4 className="card-title">
                  <Check size={17} /> Dados Extraídos — Validação e Edição Antes de Salvar
                </h4>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="badge badge-administrativa">
                    Fonte: {result.fonte === 'cloudflare-ai' ? 'Cloudflare IA' : 'Heurística Local'}
                  </span>
                  <span className="badge badge-status-analise">
                    Confiança Geral: {result.confiancaGeral}%
                  </span>
                </div>
              </div>

              {result.avisoFallback && (
                <div className="alert-banner alert-warning" style={{ marginBottom: 14 }}>
                  <AlertCircle size={17} />
                  <span>{result.avisoFallback}</span>
                </div>
              )}

              {/* Medidores de Confiança */}
              <div className="form-grid-3" style={{ marginBottom: 14 }}>
                {[
                  { label: 'OM Remetente', val: result.confiancaCampos.omRemetente },
                  { label: 'Partes Envolvidas', val: result.confiancaCampos.partes },
                  { label: 'Protocolo / NUP', val: result.confiancaCampos.protocolo },
                  { label: 'Prazos', val: result.confiancaCampos.prazos },
                  { label: 'Assunto', val: result.confiancaCampos.assunto },
                ].map((m) => (
                  <div key={m.label} style={{ background: '#ffffff', padding: '8px 10px', borderRadius: 8, border: '1px solid #e5e7eb' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, fontWeight: 600 }}>
                      <span>{m.label}</span>
                      <span style={{ color: '#556b2f' }}>{m.val}%</span>
                    </div>
                    <div className="confidence-meter">
                      <div className="confidence-fill" style={{ width: `${m.val}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              {/* Campos Editáveis */}
              <div className="form-grid-3" style={{ marginBottom: 12 }}>
                <div>
                  <label className="field-label">OM Remetente (Base das 12 OMs)</label>
                  <select
                    className="select"
                    value={omId}
                    onChange={(e) => {
                      const selected = oms.find((o) => o.id === e.target.value);
                      setOmId(e.target.value);
                      if (selected) setOmNome(selected.sigla);
                    }}
                  >
                    <option value="">Órgão Externo / Outra OM</option>
                    {oms.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.sigla} — {o.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="field-label">Nome Exibido da Origem / Remetente</label>
                  <input className="input" value={omNome} onChange={(e) => setOmNome(e.target.value)} />
                </div>

                <div>
                  <label className="field-label">Órgão / Autoridade Demandante</label>
                  <input
                    className="input"
                    value={orgaoDemandante}
                    onChange={(e) => setOrgaoDemandante(e.target.value)}
                  />
                </div>

                <div>
                  <label className="field-label">Protocolo / NUP / Processo</label>
                  <input
                    className="input"
                    value={protocoloNup}
                    onChange={(e) => setProtocoloNup(e.target.value)}
                  />
                </div>

                <div>
                  <label className="field-label">Tipo da Demanda</label>
                  <select
                    className="select"
                    value={tipo}
                    onChange={(e) => setTipo(e.target.value as DemandType)}
                  >
                    <option value="Jurídica">Jurídica</option>
                    <option value="Administrativa">Administrativa</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Prioridade</label>
                  <select
                    className="select"
                    value={prioridade}
                    onChange={(e) => setPrioridade(e.target.value as DemandPriority)}
                  >
                    <option value="Urgente">Urgente</option>
                    <option value="Alta">Alta</option>
                    <option value="Média">Média</option>
                    <option value="Baixa">Baixa</option>
                  </select>
                </div>

                <div>
                  <label className="field-label">Data Limite Fatal</label>
                  <input
                    type="date"
                    className="input"
                    value={dataLimiteFatal}
                    onChange={(e) => setDataLimiteFatal(e.target.value)}
                  />
                </div>

                <div>
                  <label className="field-label">Prazo Interno de Revisão</label>
                  <input
                    type="date"
                    className="input"
                    value={prazoInternoRevisao}
                    onChange={(e) => setPrazoInternoRevisao(e.target.value)}
                  />
                </div>

                <div>
                  <label className="field-label">Destinatário Final da Resposta</label>
                  <input
                    className="input"
                    value={destinatarioFinal}
                    onChange={(e) => setDestinatarioFinal(e.target.value)}
                  />
                </div>
              </div>

              <div className="form-grid-2" style={{ marginBottom: 14 }}>
                <div>
                  <label className="field-label">Assunto</label>
                  <input className="input" value={assunto} onChange={(e) => setAssunto(e.target.value)} />
                </div>
                <div>
                  <label className="field-label">Resumo Extraído</label>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 62 }}
                    value={resumo}
                    onChange={(e) => setResumo(e.target.value)}
                  />
                </div>
              </div>

              {/* Partes Envolvidas Identificadas */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span className="field-label" style={{ margin: 0 }}>
                    Partes Envolvidas Identificadas ({partes.length})
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      setPartes((prev) => [
                        ...prev,
                        {
                          id: `parte-${Date.now()}`,
                          nome: '',
                          tipo: 'Pessoa Física',
                          papel: 'Interessado',
                        },
                      ])
                    }
                  >
                    <Plus size={14} /> Adicionar Parte
                  </button>
                </div>

                {partes.length === 0 ? (
                  <p className="muted-text">Nenhuma parte nominal identificada automaticamente.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {partes.map((p, idx) => (
                      <div
                        key={p.id}
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '110px 1.3fr 140px 1fr 1fr 38px',
                          gap: 8,
                          alignItems: 'center',
                        }}
                      >
                        <input
                          className="input"
                          placeholder="Posto/Grad"
                          value={p.postoGraduacao || ''}
                          onChange={(e) => {
                            const next = [...partes];
                            next[idx] = { ...p, postoGraduacao: e.target.value };
                            setPartes(next);
                          }}
                        />
                        <input
                          className="input"
                          placeholder="Nome completo"
                          value={p.nome}
                          onChange={(e) => {
                            const next = [...partes];
                            next[idx] = { ...p, nome: e.target.value };
                            setPartes(next);
                          }}
                        />
                        <select
                          className="select"
                          value={p.tipo}
                          onChange={(e) => {
                            const next = [...partes];
                            next[idx] = { ...p, tipo: e.target.value as PartyType };
                            setPartes(next);
                          }}
                        >
                          <option value="Militar">Militar</option>
                          <option value="Pessoa Física">Pessoa Física</option>
                          <option value="Pessoa Jurídica">Pessoa Jurídica</option>
                          <option value="Órgão / Autoridade">Órgão / Autoridade</option>
                        </select>
                        <input
                          className="input"
                          placeholder="CPF / CNPJ / IDT / OAB"
                          value={p.documento || ''}
                          onChange={(e) => {
                            const next = [...partes];
                            next[idx] = { ...p, documento: e.target.value };
                            setPartes(next);
                          }}
                        />
                        <select
                          className="select"
                          value={p.papel}
                          onChange={(e) => {
                            const next = [...partes];
                            next[idx] = { ...p, papel: e.target.value as PartyRole };
                            setPartes(next);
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
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setPartes((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          {result && (
            <button type="button" className="btn btn-primary" onClick={handleConfirm}>
              <Check size={15} /> Validar e Abrir Cadastro da Demanda
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
