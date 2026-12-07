import { describe, expect, it } from 'vitest';
import { DEFAULT_OMS_AEROMOVEIS } from '../shared/omsAeromoveis';
import {
  extractDocumentHeuristic,
  generateDraftHeuristic,
  matchOmAeromovel,
} from '../shared/heuristics';
import { evaluateDeadline } from '../shared/deadlines';
import { isValidGoogleDriveUrl } from '../src/utils/drive';

describe('Base das 12 OM Aeromóveis', () => {
  it('possui exatamente as 12 OMs pré-cadastradas', () => {
    expect(DEFAULT_OMS_AEROMOVEIS).toHaveLength(12);
  });

  it('reconhece variações/aliases de todas as 12 OMs', () => {
    const samples: Array<[string, string]> = [
      ['Ofício oriundo do 2 BI Amv', '2º BI Amv'],
      ['DIEx do 5º Bi Amv referente a sindicância', '5º BI Amv'],
      ['Processo do 6º Batalhão de Infantaria Aeromóvel', '6º BI Amv'],
      ['Memorando 20 GAC Amv', '20º GAC Amv'],
      ['Contrato 22º BLog Amv', '22º B Log Amv'],
      ['1º Esqd Cav Amv - Esquadrão', '1º Esqd C Amv'],
      ['5ª Bateria de Artilharia Antiaérea Aeromóvel', '5ª Bia AAAe Amv'],
      ['12ª Cia E Cmb Amv', '12ª Cia E Cmb Amv'],
      ['12ª Companhia de Comunicações Aeromóvel', '12ª Cia Com Amv'],
      ['Solicitação da Cia Cmdo', 'Cia C Bda Inf Amv'],
      ['2ª Companhia de Precursores', '2ª Cia Prec'],
      ['12º Pel PE em diligência', '12º Pel PE Amv'],
    ];

    for (const [text, expectedSigla] of samples) {
      const matched = matchOmAeromovel(text, DEFAULT_OMS_AEROMOVEIS);
      expect(matched.om?.sigla).toBe(expectedSigla);
    }
  });
});

describe('Motor Heurístico de Leitura e Minutas', () => {
  it('extrai OM remetente, partes, NUP, tipo jurídica e prazo fatal', () => {
    const doc = `PODER JUDICIÁRIO - 2ª Vara Federal de São Vicente
Processo nº 5008914-31.2026.4.03.6141
Assunto: Mandado de Segurança - Reintegração
Prazo fatal: 15/12/2026
Origem: 2º Batalhão de Infantaria Aeromóvel
Requerente: Sd Thiago Oliveira Santos, CPF 412.558.901-33
Fornecedor: AeroLog Serviços Ltda, CNPJ 18.492.301/0001-44`;

    const res = extractDocumentHeuristic(doc, 'intimacao.pdf', DEFAULT_OMS_AEROMOVEIS, '2026-12-02');
    expect(res.omIdentificada.isOmAeromovel).toBe(true);
    expect(res.omIdentificada.sigla).toBe('2º BI Amv');
    expect(res.protocoloNup).toBe('5008914-31.2026.4.03.6141');
    expect(res.tipoSugerido).toBe('Jurídica');
    expect(res.dataLimiteFatal).toBe('2026-12-15');
    expect(res.partesEnvolvidas.length).toBeGreaterThanOrEqual(2);
  });

  it('gera minuta de resposta preenchida com variáveis da demanda', () => {
    const draft = generateDraftHeuristic({
      modelo: 'DIEx de Resposta Administrativa',
      demand: {
        protocoloNup: '64123.004819/2026-14',
        tipo: 'Administrativa',
        omOrigemNome: '20º GAC Amv',
        assunto: 'Sindicância sobre avaria de viatura',
        destinatarioFinal: 'Cmt 20º GAC Amv',
        dataLimiteFatal: '2026-12-10',
      },
    });
    expect(draft.conteudo).toContain('64123.004819/2026-14');
    expect(draft.conteudo).toContain('20º GAC Amv');
    expect(draft.conteudo).toContain('10/12/2026');
  });
});

describe('Controle de Prazos e Validação do Google Drive', () => {
  it('classifica corretamente prazos em atraso, hoje, 1d, 3d, 7d e concluída', () => {
    expect(evaluateDeadline('2026-12-01', '2026-11-29', 'Nova', '2026-12-02').urgency).toBe('atrasada');
    expect(evaluateDeadline('2026-12-02', '2026-11-30', 'Em análise', '2026-12-02').urgency).toBe('hoje');
    expect(evaluateDeadline('2026-12-03', '2026-12-01', 'Em análise', '2026-12-02').urgency).toBe('critica_1d');
    expect(evaluateDeadline('2026-12-05', '2026-12-03', 'Em revisão', '2026-12-02').urgency).toBe('urgente_3d');
    expect(evaluateDeadline('2026-12-09', '2026-12-07', 'Nova', '2026-12-02').urgency).toBe('atencao_7d');
    expect(evaluateDeadline('2026-11-20', '2026-11-18', 'Concluída', '2026-12-02').urgency).toBe('concluida');
  });

  it('valida URLs do Google Drive e rejeita URLs inválidas', () => {
    expect(isValidGoogleDriveUrl('https://drive.google.com/drive/folders/abc123')).toBe(true);
    expect(isValidGoogleDriveUrl('https://docs.google.com/document/d/xyz/edit')).toBe(true);
    expect(isValidGoogleDriveUrl('https://example.com/arquivo')).toBe(false);
    expect(isValidGoogleDriveUrl('nao-e-url')).toBe(false);
  });
});
