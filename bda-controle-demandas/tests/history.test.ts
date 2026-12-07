import { describe, expect, it } from 'vitest';
import type { Demand, DemandHistoryEvent } from '../shared/types';
import {
  MAX_HISTORY_EVENTS,
  appendHistoryEvent,
  describeDemandChanges,
  mergeHistoryEvent,
  sanitizeHistoryEvent,
} from '../worker/lib/history';

function makeDemand(overrides: Partial<Demand> = {}): Demand {
  return {
    id: 'dem-1',
    protocoloNup: '64123.004819/2026-14',
    tipo: 'Administrativa',
    status: 'Nova',
    prioridade: 'Média',
    omOrigemNome: '2º BI Amv',
    orgaoDemandante: 'Comando da 2ª Divisão',
    assunto: 'Solicitação de informação',
    resumo: '',
    responsavelInterno: 'Maj Jur Ricardo',
    destinatarioFinal: 'Cmt 2º BI Amv',
    dataEntrada: '2026-12-01',
    partesEnvolvidas: [],
    anexos: [],
    linksDrive: [],
    minutas: [],
    historico: [],
    atualizadoEm: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

function makeEvent(id: string): DemandHistoryEvent {
  return {
    id,
    dataHora: '2026-12-01T10:00:00.000Z',
    usuario: 'Maj Jur Ricardo',
    perfil: 'Gestor / Chefia',
    acao: 'Evento anterior',
  };
}

describe('Histórico de demandas', () => {
  it('normaliza e limita o evento enviado pelo cliente', () => {
    expect(sanitizeHistoryEvent(undefined)).toBeNull();
    expect(sanitizeHistoryEvent({ acao: '   ' })).toBeNull();

    const long = 'x'.repeat(700);
    const sanitized = sanitizeHistoryEvent({ acao: `  ${long}  `, detalhe: `  ${long}  ` });
    expect(sanitized?.acao).toHaveLength(120);
    expect(sanitized?.detalhe).toHaveLength(600);
    expect(sanitized?.acao.startsWith('x')).toBe(true);
  });

  it('descreve as alterações relevantes entre dois registros', () => {
    const previous = makeDemand();
    const next = makeDemand({
      status: 'Em revisão',
      prioridade: 'Urgente',
      responsavelInterno: 'Cap Jur Souza',
      dataLimiteFatal: '2026-12-10',
      minutas: [
        {
          versao: 1,
          titulo: 'Minuta v1',
          modelo: 'DIEx',
          conteudo: 'Texto',
          status: 'Em revisão',
          criadoEm: '2026-12-02T10:00:00.000Z',
          autor: 'Maj Jur Ricardo',
        },
      ],
    });

    const diff = describeDemandChanges(previous, next);
    expect(diff.acao).toBe('Atualização do registro');
    expect(diff.detalhe).toContain('Status: Nova → Em revisão');
    expect(diff.detalhe).toContain('Prioridade: Média → Urgente');
    expect(diff.detalhe).toContain('Responsável: Maj Jur Ricardo → Cap Jur Souza');
    expect(diff.detalhe).toContain('Prazo fatal: não informado → 2026-12-10');
    expect(diff.detalhe).toContain('Minuta v1 (Em revisão) registrada');
  });

  it('usa um evento neutro quando nada mudou', () => {
    const demand = makeDemand();
    const diff = describeDemandChanges(demand, { ...demand });
    expect(diff.acao).toBe('Registro salvo sem alterações');
    expect(diff.detalhe).toBeUndefined();
  });

  it('insere o novo evento no início e preserva os anteriores', () => {
    const history = appendHistoryEvent(
      [makeEvent('hist-1'), makeEvent('hist-2')],
      { acao: 'Mudança de status', detalhe: 'Nova → Em análise' },
      { nome: 'Maj Jur Ricardo', perfil: 'Gestor / Chefia' },
      '2026-12-02T12:00:00.000Z'
    );

    expect(history).toHaveLength(3);
    expect(history[0]).toMatchObject({
      usuario: 'Maj Jur Ricardo',
      perfil: 'Gestor / Chefia',
      acao: 'Mudança de status',
      detalhe: 'Nova → Em análise',
      dataHora: '2026-12-02T12:00:00.000Z',
    });
    expect(history[1].id).toBe('hist-1');
  });

  it('limita o histórico ao teto configurado', () => {
    const existing = Array.from({ length: MAX_HISTORY_EVENTS }, (_, index) =>
      makeEvent(`hist-${index}`)
    );

    const history = appendHistoryEvent(
      existing,
      { acao: 'Novo evento' },
      { nome: 'Maj Jur Ricardo', perfil: 'Gestor / Chefia' }
    );

    expect(history).toHaveLength(MAX_HISTORY_EVENTS);
    expect(history[0].acao).toBe('Novo evento');
  });

  it('combina ação explícita com o diff de campos', () => {
    const merged = mergeHistoryEvent(
      { acao: 'Minuta v2 salva (Em revisão)', detalhe: 'Minuta de resposta' },
      { acao: 'Atualização do registro', detalhe: 'Status: Aguardando minuta → Em revisão' }
    );

    expect(merged.acao).toBe('Minuta v2 salva (Em revisão)');
    expect(merged.detalhe).toBe(
      'Minuta de resposta | Status: Aguardando minuta → Em revisão'
    );
  });

  it('não repete no diff o status já descrito na ação explícita', () => {
    const merged = mergeHistoryEvent(
      { acao: 'Mudança de status', detalhe: 'Nova → Em análise' },
      { acao: 'Atualização do registro', detalhe: 'Status: Nova → Em análise' }
    );

    expect(merged.detalhe).toBe('Nova → Em análise');
  });
});
