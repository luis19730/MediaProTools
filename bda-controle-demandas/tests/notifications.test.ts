import { describe, expect, it } from 'vitest';
import {
  buildDeadlineNotificationCandidates,
  notificationKindLabel,
} from '../shared/notifications';

const HOJE = '2026-12-08';

function demand(id: string, prazo: string | undefined, status = 'Em análise') {
  return {
    id,
    protocoloNup: `NUP-${id}`,
    assunto: `Assunto ${id}`,
    status,
    ...(prazo ? { dataLimiteFatal: prazo } : {}),
  };
}

describe('Notificações de prazo', () => {
  it('classifica vencido, 48h e 7 dias', () => {
    const candidates = buildDeadlineNotificationCandidates(
      [
        demand('vencida', '2026-12-01'),
        demand('hoje', '2026-12-08'),
        demand('48h', '2026-12-09'),
        demand('7d', '2026-12-14'),
      ],
      HOJE
    );

    expect(candidates.map((c) => [c.demandaId, c.tipo, c.faixa])).toEqual([
      ['vencida', 'prazo_vencido', 'vencido'],
      ['hoje', 'prazo_48h', '48h'],
      ['48h', 'prazo_48h', '48h'],
      ['7d', 'prazo_7d', '7d'],
    ]);
  });

  it('ignora demandas em dia, sem prazo ou encerradas', () => {
    const candidates = buildDeadlineNotificationCandidates(
      [
        demand('em-dia', '2026-12-30'),
        demand('sem-prazo', undefined),
        demand('concluida', '2026-12-01', 'Concluída'),
        demand('arquivada', '2026-12-01', 'Arquivada'),
      ],
      HOJE
    );

    expect(candidates).toEqual([]);
  });

  it('gera chave de deduplicação estável por demanda e faixa', () => {
    const first = buildDeadlineNotificationCandidates([demand('d1', '2026-12-01')], HOJE)[0];
    const second = buildDeadlineNotificationCandidates([demand('d1', '2026-12-05')], HOJE)[0];

    expect(first.dedupeKey).toBe('prazo:prazo_vencido:d1');
    expect(second.dedupeKey).toBe(first.dedupeKey);
  });

  it('descreve prazo e protocolo na mensagem', () => {
    const [candidate] = buildDeadlineNotificationCandidates([demand('d1', '2026-12-01')], HOJE);
    expect(candidate.mensagem).toContain('NUP-d1');
    expect(candidate.mensagem).toContain('Assunto d1');
    expect(candidate.mensagem).toContain('01/12/2026');
    expect(candidate.mensagem).toContain('Atrasada');
  });

  it('rotula os tipos para a interface', () => {
    expect(notificationKindLabel('prazo_vencido')).toBe('Prazo vencido');
    expect(notificationKindLabel('prazo_48h')).toBe('Até 48 horas');
    expect(notificationKindLabel('prazo_7d')).toBe('Até 7 dias');
  });
});
