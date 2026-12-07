import type {
  Demand,
  DemandHistoryEvent,
  DemandHistoryEventInput,
  UserRole,
} from '../../shared/types';

export const MAX_HISTORY_EVENTS = 200;
const MAX_ACTION_LENGTH = 120;
const MAX_DETAIL_LENGTH = 600;

interface HistoryAuthor {
  nome: string;
  perfil: UserRole;
}

function label(value: string | undefined | null): string {
  return value === undefined || value === null || value === '' ? 'não informado' : value;
}

/** Normaliza o evento vindo do cliente, evitando textos vazios ou gigantes. */
export function sanitizeHistoryEvent(
  input: DemandHistoryEventInput | undefined
): DemandHistoryEventInput | null {
  const acao = input?.acao?.trim();
  if (!acao) return null;

  const detalhe = input?.detalhe?.trim();
  return {
    acao: acao.slice(0, MAX_ACTION_LENGTH),
    ...(detalhe ? { detalhe: detalhe.slice(0, MAX_DETAIL_LENGTH) } : {}),
  };
}

/**
 * Compara o registro anterior com o novo e produz um evento legível.
 * Usado quando o cliente não envia uma ação explícita (ex.: edição do formulário).
 */
export function describeDemandChanges(previous: Demand, next: Demand): DemandHistoryEventInput {
  const changes: string[] = [];

  if (previous.status !== next.status) {
    changes.push(`Status: ${previous.status} → ${next.status}`);
  }
  if (previous.prioridade !== next.prioridade) {
    changes.push(`Prioridade: ${previous.prioridade} → ${next.prioridade}`);
  }
  if (previous.responsavelInterno !== next.responsavelInterno) {
    changes.push(`Responsável: ${previous.responsavelInterno} → ${next.responsavelInterno}`);
  }
  if (previous.dataLimiteFatal !== next.dataLimiteFatal) {
    changes.push(
      `Prazo fatal: ${label(previous.dataLimiteFatal)} → ${label(next.dataLimiteFatal)}`
    );
  }
  if (previous.prazoInternoRevisao !== next.prazoInternoRevisao) {
    changes.push(
      `Prazo de revisão: ${label(previous.prazoInternoRevisao)} → ${label(next.prazoInternoRevisao)}`
    );
  }
  if (previous.minutas.length !== next.minutas.length) {
    const last = next.minutas[next.minutas.length - 1];
    changes.push(
      last ? `Minuta v${last.versao} (${last.status}) registrada` : 'Minutas atualizadas'
    );
  }
  if (previous.anexos.length !== next.anexos.length) {
    changes.push(`Anexos: ${previous.anexos.length} → ${next.anexos.length}`);
  }
  if (previous.linksDrive.length !== next.linksDrive.length) {
    changes.push(`Links do Drive: ${previous.linksDrive.length} → ${next.linksDrive.length}`);
  }

  return {
    acao: changes.length > 0 ? 'Atualização do registro' : 'Registro salvo sem alterações',
    ...(changes.length > 0 ? { detalhe: changes.join(' | ') } : {}),
  };
}

/** Cria o evento completo e o insere no início, mantendo o histórico limitado. */
export function appendHistoryEvent(
  existing: DemandHistoryEvent[] | undefined,
  input: DemandHistoryEventInput,
  author: HistoryAuthor,
  now: string = new Date().toISOString()
): DemandHistoryEvent[] {
  const event: DemandHistoryEvent = {
    id: `hist-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    dataHora: now,
    usuario: author.nome,
    perfil: author.perfil,
    acao: input.acao,
    ...(input.detalhe ? { detalhe: input.detalhe } : {}),
  };

  return [event, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_HISTORY_EVENTS);
}

/** Combina a ação explícita com o diff de campos, sem repetir detalhes. */
export function mergeHistoryEvent(
  explicit: DemandHistoryEventInput | null,
  diff: DemandHistoryEventInput
): DemandHistoryEventInput {
  if (!explicit) return diff;

  const explicitDetail = explicit.detalhe?.trim() ?? '';
  const diffParts = diff.detalhe ? diff.detalhe.split(' | ') : [];
  const filtered = diffParts.filter((part) => {
    if (!explicitDetail) return true;
    if (explicitDetail.includes(part)) return false;

    // "Status: Nova → Em análise" vira "Nova → Em análise" para comparar
    // com o detalhe explícito e evitar a duplicação.
    const normalized = part.replace(/^[^:]+:\s*/, '');
    return !normalized || !explicitDetail.includes(normalized);
  });

  const details = [explicitDetail, ...filtered].filter(Boolean);
  return {
    acao: explicit.acao,
    ...(details.length > 0 ? { detalhe: details.join(' | ') } : {}),
  };
}
