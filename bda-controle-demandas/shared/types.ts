export type UserRole = 'Gestor / Chefia' | 'Analista / Assessor' | 'Consulta';

export type DemandType = 'Jurídica' | 'Administrativa';

export type DemandStatus =
  | 'Nova'
  | 'Em análise'
  | 'Aguardando minuta'
  | 'Em revisão'
  | 'Respondida'
  | 'Concluída'
  | 'Arquivada';

export type DemandPriority = 'Baixa' | 'Média' | 'Alta' | 'Urgente';

export interface OmRecord {
  id: string;
  sigla: string;
  nome: string;
  aliases: string[];
  guarnicao?: string;
  ativo: boolean;
}

export type PartyType = 'Pessoa Física' | 'Militar' | 'Pessoa Jurídica' | 'Órgão / Autoridade';

export type PartyRole =
  | 'Requerente / Autor'
  | 'Requerido / Réu'
  | 'Interessado'
  | 'Investigado / Sindicado'
  | 'Testemunha'
  | 'Autoridade / Juízo'
  | 'Órgão Demandante'
  | 'Outro';

export interface InvolvedParty {
  id: string;
  nome: string;
  tipo: PartyType;
  postoGraduacao?: string;
  documento?: string;
  papel: PartyRole;
  observacao?: string;
}

export type AttachmentCategory =
  | 'Ofício / DIEx'
  | 'Decisão / Intimação'
  | 'Autos / Processo'
  | 'Nota Técnica'
  | 'Comprovante'
  | 'Anexo Geral';

export interface DocumentAttachment {
  id: string;
  nome: string;
  tamanhoBytes: number;
  mimeType: string;
  categoria: AttachmentCategory;
  adicionadoEm: string;
  adicionadoPor: string;
  textoExtraido?: string;
  dataUrl?: string;
}

export type DriveItemType = 'Pasta' | 'Documento' | 'Planilha' | 'PDF / Arquivo' | 'Outro';

export interface DriveLink {
  id: string;
  rotulo: string;
  url: string;
  tipoDrive?: DriveItemType;
  adicionadoEm: string;
}

export type DraftStatus = 'Rascunho' | 'Em revisão' | 'Aprovada' | 'Ajustes solicitados';

export interface DraftVersion {
  versao: number;
  titulo: string;
  modelo: string;
  conteudo: string;
  status: DraftStatus;
  criadoEm: string;
  autor: string;
  notaVersao?: string;
  geradoPorIa?: boolean;
}

export interface DemandHistoryEvent {
  id: string;
  dataHora: string;
  usuario: string;
  perfil: UserRole;
  acao: string;
  detalhe?: string;
}

/** Evento enviado pelo cliente para registrar uma ação específica no histórico. */
export interface DemandHistoryEventInput {
  acao: string;
  detalhe?: string;
}

export interface Demand {
  id: string;
  protocoloNup: string;
  tipo: DemandType;
  status: DemandStatus;
  prioridade: DemandPriority;
  omOrigemId?: string;
  omOrigemNome: string;
  orgaoDemandante: string;
  assunto: string;
  resumo: string;
  responsavelInterno: string;
  destinatarioFinal: string;
  dataEntrada: string;
  prazoInternoRevisao?: string;
  dataLimiteFatal?: string;
  partesEnvolvidas: InvolvedParty[];
  anexos: DocumentAttachment[];
  linksDrive: DriveLink[];
  minutas: DraftVersion[];
  historico: DemandHistoryEvent[];
  iaMetadata?: {
    fonte: 'cloudflare-ai' | 'heuristica-local';
    confiancaGeral: number;
    analisadoEm: string;
    observacoes?: string;
  };
  /** Campos derivados calculados pelo Worker (somente leitura). */
  situacaoPrazo?: string;
  diasRestantes?: number | null;
  prazoRotulo?: string;
  /** Momento em que a demanda passou a status terminal (Concluída/Arquivada). */
  concluidoEm?: string;
  atualizadoEm: string;
}

export type NotificationKind = 'prazo_vencido' | 'prazo_48h' | 'prazo_7d';

export interface AppNotification {
  id: string;
  tipo: NotificationKind;
  faixa: string | null;
  titulo: string;
  mensagem: string;
  demandaId: string | null;
  lida: boolean;
  criadaEm: string;
}

export interface ExtractedDocumentResult {
  fonte: 'cloudflare-ai' | 'heuristica-local';
  confiancaGeral: number;
  confiancaCampos: {
    omRemetente: number;
    partes: number;
    protocolo: number;
    prazos: number;
    assunto: number;
  };
  omIdentificada: {
    omId?: string;
    sigla?: string;
    nome: string;
    matchedAlias?: string;
    isOmAeromovel: boolean;
  };
  orgaoDemandante: string;
  tipoSugerido: DemandType | '';
  prioridadeSugerida: DemandPriority | '';
  protocoloNup: string;
  assunto: string;
  resumo: string;
  dataDocumento?: string;
  dataLimiteFatal?: string;
  prazoInternoSugerido?: string;
  responsavelInternoSugerido?: string;
  destinatarioFinalSugerido?: string;
  partesEnvolvidas: InvolvedParty[];
  observacoes: string;
  avisoFallback?: string;
}

export interface GenerateDraftPayload {
  demand: Partial<Demand>;
  modelo: string;
  instrucoesAdicionais?: string;
  tom?: 'Formal / Militar' | 'Técnico-Jurídico' | 'Objetivo / Executivo';
}

export interface GenerateDraftResponse {
  fonte: 'cloudflare-ai' | 'heuristica-local';
  titulo: string;
  conteudo: string;
  avisoFallback?: string;
}

export interface ResponseModel {
  id: string;
  titulo: string;
  categoria: string;
  palavras_chave: string[];
  conteudo: string;
  tipo_demanda: 'Jurídica' | 'Administrativa' | 'Ambos';
  ativo: boolean;
  created_at: string;
  updated_at: string;
  created_by: string;
  updated_by: string | null;
}

export interface ReviewTextRequest {
  texto: string;
  modo: 'gramatical' | 'juridico' | 'formal' | 'conciso' | 'fundamentacao' | 'organizacao' | 'minuta' | 'documento-oficial';
  contexto?: string;
}

export interface ReviewTextResponse {
  original: string;
  revisado: string;
  alteracoes: string[];
  modo: string;
}

export interface UserSession {
  nome: string;
  perfil: UserRole;
  autenticado: boolean;
}
