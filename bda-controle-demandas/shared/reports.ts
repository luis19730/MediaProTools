export interface ReportPeriod {
  inicio: string;
  fim: string;
}

export interface ReportStatusSlice {
  chave: string;
  total: number;
  percentual: number;
}

export interface ReportGroupRow {
  chave: string;
  total: number;
  abertas: number;
  encerradas: number;
  vencidas: number;
}

export interface ReportResponsibleRow extends ReportGroupRow {
  tempoMedioDias: number | null;
}

export interface ReportMonthlyPoint {
  mes: string;
  entradas: number;
  concluidas: number;
}

export interface ReportSummary {
  geradoEm: string;
  periodo: ReportPeriod;
  total: number;
  abertas: number;
  concluidas: number;
  arquivadas: number;
  encerradas: number;
  vencidas: number;
  semPrazo: number;
  taxaEncerramento: number;
  tempoMedioAtendimentoDias: number | null;
  tempoMedioAbertoDias: number | null;
  porStatus: ReportStatusSlice[];
  porTipo: ReportGroupRow[];
  porPrioridade: ReportGroupRow[];
  porOm: ReportGroupRow[];
  porResponsavel: ReportResponsibleRow[];
  serieMensal: ReportMonthlyPoint[];
  truncated: boolean;
  totalConsiderado: number;
}
