import { describe, expect, it } from 'vitest';
import { monthRange, summarizeDemandRows, type ReportDemandRow } from '../worker/lib/reporting';

const REFERENCE = '2026-12-07';
const PERIOD = { inicio: '2026-09-01', fim: '2026-12-07' };

function row(overrides: Partial<ReportDemandRow>): ReportDemandRow {
  return {
    status: 'Nova',
    tipo: 'Administrativa',
    prioridade: 'Média',
    omOrigemNome: '2º BI Amv',
    responsavelInterno: 'Maj Jur Ricardo',
    dataEntrada: '2026-12-01',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

const ROWS: ReportDemandRow[] = [
  row({
    status: 'Nova',
    tipo: 'Jurídica',
    prioridade: 'Urgente',
    omOrigemNome: 'OM A',
    responsavelInterno: 'Ana',
    dataEntrada: '2026-11-01',
    dataLimiteFatal: '2026-12-01',
    updatedAt: '2026-11-02T10:00:00.000Z',
  }),
  row({
    status: 'Em análise',
    prioridade: 'Média',
    omOrigemNome: 'OM A',
    responsavelInterno: 'Bruno',
    dataEntrada: '2026-12-01',
    updatedAt: '2026-12-02T10:00:00.000Z',
  }),
  row({
    status: 'Concluída',
    prioridade: 'Alta',
    omOrigemNome: 'OM B',
    responsavelInterno: 'Ana',
    dataEntrada: '2026-10-01',
    updatedAt: '2026-10-11T10:00:00.000Z',
  }),
  row({
    status: 'Arquivada',
    tipo: 'Jurídica',
    prioridade: 'Baixa',
    omOrigemNome: 'OM B',
    responsavelInterno: 'Ana',
    dataEntrada: '2026-09-01',
    updatedAt: '2026-09-03T10:00:00.000Z',
  }),
];

describe('Relatórios gerenciais', () => {
  it('zera os indicadores quando não há demandas', () => {
    const metrics = summarizeDemandRows([], REFERENCE, PERIOD);
    expect(metrics.total).toBe(0);
    expect(metrics.abertas).toBe(0);
    expect(metrics.taxaEncerramento).toBe(0);
    expect(metrics.tempoMedioAtendimentoDias).toBeNull();
    expect(metrics.tempoMedioAbertoDias).toBeNull();
    expect(metrics.porStatus).toHaveLength(7);
    expect(metrics.porOm).toEqual([]);
  });

  it('calcula totais, vencidas, prazos e taxas', () => {
    const metrics = summarizeDemandRows(ROWS, REFERENCE, PERIOD);

    expect(metrics.total).toBe(4);
    expect(metrics.abertas).toBe(2);
    expect(metrics.concluidas).toBe(1);
    expect(metrics.arquivadas).toBe(1);
    expect(metrics.encerradas).toBe(2);
    expect(metrics.vencidas).toBe(1);
    expect(metrics.semPrazo).toBe(1);
    expect(metrics.taxaEncerramento).toBe(50);
    expect(metrics.tempoMedioAtendimentoDias).toBe(6);
    expect(metrics.tempoMedioAbertoDias).toBe(21);
  });

  it('agrupa por tipo e prioridade com abertas, encerradas e vencidas', () => {
    const metrics = summarizeDemandRows(ROWS, REFERENCE, PERIOD);

    expect(metrics.porTipo).toEqual([
      { chave: 'Administrativa', total: 2, abertas: 1, encerradas: 1, vencidas: 0 },
      { chave: 'Jurídica', total: 2, abertas: 1, encerradas: 1, vencidas: 1 },
    ]);

    const urgente = metrics.porPrioridade.find((item) => item.chave === 'Urgente');
    expect(urgente).toEqual({
      chave: 'Urgente',
      total: 1,
      abertas: 1,
      encerradas: 0,
      vencidas: 1,
    });
  });

  it('calcula produtividade e tempo médio por responsável', () => {
    const metrics = summarizeDemandRows(ROWS, REFERENCE, PERIOD);
    const ana = metrics.porResponsavel.find((item) => item.chave === 'Ana');
    const bruno = metrics.porResponsavel.find((item) => item.chave === 'Bruno');

    expect(ana).toMatchObject({
      total: 3,
      abertas: 1,
      encerradas: 2,
      vencidas: 1,
      tempoMedioDias: 16,
    });
    expect(bruno).toMatchObject({
      total: 1,
      abertas: 1,
      encerradas: 0,
      tempoMedioDias: 6,
    });
  });

  it('monta a série mensal do período com entradas e encerramentos', () => {
    const metrics = summarizeDemandRows(ROWS, REFERENCE, PERIOD);
    expect(metrics.serieMensal).toEqual([
      { mes: '2026-09', entradas: 1, concluidas: 1 },
      { mes: '2026-10', entradas: 1, concluidas: 1 },
      { mes: '2026-11', entradas: 1, concluidas: 0 },
      { mes: '2026-12', entradas: 1, concluidas: 0 },
    ]);
  });

  it('lista meses inclusive, atravessando o ano e com teto de 24', () => {
    expect(monthRange('2026-11-15', '2027-02-10')).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
    expect(monthRange('2026-01-01', '2030-01-01')).toHaveLength(24);
    expect(monthRange('2026-05-01', '2026-01-01')).toEqual([]);
  });

  it('usa a data de conclusão explícita quando disponível', () => {
    const metrics = summarizeDemandRows(
      [
        row({
          status: 'Concluída',
          dataEntrada: '2026-09-01',
          updatedAt: '2026-12-07T10:00:00.000Z',
          concluidoEm: '2026-09-11T10:00:00.000Z',
        }),
      ],
      REFERENCE,
      { inicio: '2026-09-01', fim: '2026-12-31' }
    );

    expect(metrics.tempoMedioAtendimentoDias).toBe(10);
    expect(metrics.serieMensal.find((point) => point.mes === '2026-09')?.concluidas).toBe(1);
    expect(metrics.serieMensal.find((point) => point.mes === '2026-12')?.concluidas).toBe(0);
  });
});
