import { describe, expect, it } from 'vitest';
import { buildAuditQuery, csvCell, parseAuditDetails } from '../worker/lib/audit';

function url(query: string): URL {
  return new URL(`https://example.test/api/audit${query ? `?${query}` : ''}`);
}

describe('Auditoria', () => {
  it('usa limites padrão e ignora offset inválido', () => {
    const query = buildAuditQuery(url(''));
    expect(query.limit).toBe(100);
    expect(query.offset).toBe(0);
    expect(query.whereClause).toBe('WHERE 1=1');
    expect(query.params).toEqual([]);
  });

  it('limita a paginação e normaliza valores extremos', () => {
    expect(buildAuditQuery(url('limit=9999')).limit).toBe(500);
    expect(buildAuditQuery(url('limit=0')).limit).toBe(1);
    expect(buildAuditQuery(url('limit=abc')).limit).toBe(100);
    expect(buildAuditQuery(url('offset=-10')).offset).toBe(0);
    expect(buildAuditQuery(url('limit=25&offset=50')).offset).toBe(50);
    expect(buildAuditQuery(url('limit=1000'), { maxLimit: 200 }).limit).toBe(200);
  });

  it('combina filtros e converte a data final para fim do dia', () => {
    const query = buildAuditQuery(
      url('usuario_id=u1&acao=LOGIN&entidade=session&data_inicio=2026-12-01&data_fim=2026-12-08')
    );

    expect(query.whereClause).toContain('usuario_id = ?');
    expect(query.whereClause).toContain('acao = ?');
    expect(query.whereClause).toContain('entidade = ?');
    expect(query.whereClause).toContain('created_at >= ?');
    expect(query.whereClause).toContain('created_at <= ?');
    expect(query.params).toEqual([
      'u1',
      'LOGIN',
      'session',
      '2026-12-01',
      '2026-12-08T23:59:59.999Z',
    ]);
  });

  it('aplica busca livre em usuário, entidade e detalhes', () => {
    const query = buildAuditQuery(url('q=senha'));
    expect(query.whereClause).toContain('usuario_nome LIKE ?');
    expect(query.whereClause).toContain('detalhes LIKE ?');
    expect(query.params).toEqual(['%senha%', '%senha%', '%senha%']);
  });

  it('escapa células CSV e neutraliza fórmulas', () => {
    expect(csvCell('texto "com" aspas')).toBe('"texto ""com"" aspas"');
    expect(csvCell('=1+1')).toBe('"\'=1+1"');
    expect(csvCell('@comando')).toBe('"\'@comando"');
    expect(csvCell(null)).toBe('""');
  });

  it('interpreta detalhes JSON e texto legado', () => {
    expect(parseAuditDetails('{"status":"Concluída"}')).toEqual({ status: 'Concluída' });
    expect(parseAuditDetails('Senha alterada')).toBe('Senha alterada');
    expect(parseAuditDetails(null)).toBeNull();
  });
});
