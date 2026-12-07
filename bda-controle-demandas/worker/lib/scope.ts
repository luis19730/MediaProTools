import type { AuthUser } from '../index';

export interface DemandScope {
  clause: string;
  params: (string | number)[];
}

/**
 * Escopo de visibilidade de demandas.
 * Perfil `Consulta` só enxerga demandas em que é responsável ou criador.
 * A mesma regra é usada na lista, no resumo e na exportação.
 */
export function demandScope(user: AuthUser): DemandScope {
  if (user.perfil !== 'Consulta') {
    return { clause: '', params: [] };
  }
  return {
    clause: ' AND (responsavel_interno = ? OR created_by = ?)',
    params: [user.nome, user.id],
  };
}
