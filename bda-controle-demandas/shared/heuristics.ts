import type {
  DemandPriority,
  DemandStatus,
  DemandType,
  ExtractedDocumentResult,
  GenerateDraftPayload,
  GenerateDraftResponse,
  InvolvedParty,
  OmRecord,
  PartyRole,
  PartyType,
} from './types';
import { DEFAULT_OMS_AEROMOVEIS } from './omsAeromoveis';

export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[º°ª]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePtBrDateToIso(dateStr: string): string | undefined {
  const slashMatch = dateStr.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (slashMatch) {
    const [, dd, mm, yyyy] = slashMatch;
    const d = dd.padStart(2, '0');
    const m = mm.padStart(2, '0');
    if (Number(m) >= 1 && Number(m) <= 12 && Number(d) >= 1 && Number(d) <= 31) {
      return `${yyyy}-${m}-${d}`;
    }
  }

  const isoMatch = dateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return isoMatch[0];

  const months: Record<string, string> = {
    janeiro: '01',
    fevereiro: '02',
    marco: '03',
    abril: '04',
    maio: '05',
    junho: '06',
    julho: '07',
    agosto: '08',
    setembro: '09',
    outubro: '10',
    novembro: '11',
    dezembro: '12',
  };
  const extMatch = normalizeText(dateStr).match(/(\d{1,2}) de ([a-z]+) de (\d{4})/);
  if (extMatch) {
    const m = months[extMatch[2]];
    if (m) return `${extMatch[3]}-${m}-${extMatch[1].padStart(2, '0')}`;
  }
  return undefined;
}

function addDaysIso(isoDate: string, days: number): string {
  const base = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(base.getTime())) return isoDate;
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function matchOmAeromovel(
  text: string,
  oms: OmRecord[] = DEFAULT_OMS_AEROMOVEIS
): { om?: OmRecord; matchedAlias?: string; score: number } {
  const lines = text.split(/\r?\n/).slice(0, 20).join('\n');
  const normHeader = normalizeText(lines);
  const normFull = normalizeText(text);

  let best: { om?: OmRecord; matchedAlias?: string; score: number } = { score: 0 };

  for (const om of oms) {
    if (!om.ativo) continue;
    const candidates = Array.from(new Set([om.sigla, om.nome, ...om.aliases]));
    for (const alias of candidates) {
      const normAlias = normalizeText(alias);
      if (!normAlias || normAlias.length < 3) continue;
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegex(normAlias)}([^a-z0-9]|$)`, 'i');

      if (pattern.test(normHeader)) {
        const score = Math.min(98, 78 + normAlias.length);
        if (score > best.score) {
          best = { om, matchedAlias: alias, score };
        }
      } else if (pattern.test(normFull)) {
        const score = Math.min(88, 62 + normAlias.length);
        if (score > best.score) {
          best = { om, matchedAlias: alias, score };
        }
      }
    }
  }

  return best;
}

function extractInvolvedParties(text: string): InvolvedParty[] {
  const parties: InvolvedParty[] = [];
  const seen = new Set<string>();

  const addParty = (party: Omit<InvolvedParty, 'id'>) => {
    const cleanName = party.nome.replace(/^[\s:,-]+|[\s:.,;-]+$/g, '').trim();
    if (cleanName.length < 4 || cleanName.length > 100) return;
    const key = normalizeText(cleanName);
    if (seen.has(key)) return;
    seen.add(key);
    parties.push({
      id: `parte-${parties.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
      ...party,
      nome: cleanName,
    });
  };

  // 1. Militares com posto/graduação
  const rankRegex =
    /\b(Gen\s+(?:Ex|Div|Bda)|Cel|Ten\s*Cel|TC|Maj|Cap|1[º°]?\s*Ten|2[º°]?\s*Ten|Asp\s*Of|Subten|S\s*Ten|1[º°]?\s*Sgt|2[º°]?\s*Sgt|3[º°]?\s*Sgt|Cb|Sd)\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç\s.'-]{3,55}?)(?=\s*(?:,|\(|-|–|CPF|IDT|matr[ií]cula|\n|$|;))/g;
  for (const match of text.matchAll(rankRegex)) {
    const posto = match[1].replace(/\s+/g, ' ').trim();
    const nome = match[2].trim();
    const after = text.slice((match.index ?? 0) + match[0].length, (match.index ?? 0) + match[0].length + 55);
    const docMatch = after.match(/(?:CPF|IDT(?:\s*Mil)?)\s*(?:n[º°]?\.?:?\s*)?([\d.\-/]+)/i);
    const ctxBefore = normalizeText(text.slice(Math.max(0, (match.index ?? 0) - 45), match.index ?? 0));
    let papel: PartyRole = 'Interessado';
    if (/sindicad|investigad|indiciad|transgress/.test(ctxBefore)) papel = 'Investigado / Sindicado';
    else if (/requerente|autor|solicitante/.test(ctxBefore)) papel = 'Requerente / Autor';
    else if (/testemunha/.test(ctxBefore)) papel = 'Testemunha';
    else if (/comandante|encarregado|autoridade/.test(ctxBefore)) papel = 'Autoridade / Juízo';

    addParty({
      nome,
      tipo: 'Militar',
      postoGraduacao: posto,
      documento: docMatch ? docMatch[1] : undefined,
      papel,
    });
  }

  // 2. Papéis explícitos (Autor, Réu, Requerente, Interessado, Sindicado, etc.)
  const rolePatterns: Array<{ regex: RegExp; papel: PartyRole; tipo: PartyType }> = [
    {
      regex: /(?:Requerente|Autor(?:a)?|Impetrante|Exequente|Demandante)\s*:\s*([^\n;()]{4,80})/gi,
      papel: 'Requerente / Autor',
      tipo: 'Pessoa Física',
    },
    {
      regex: /(?:Requerid[oa]|R[eé]u|Impetrad[oa]|Executad[oa]|Demandad[oa])\s*:\s*([^\n;()]{4,80})/gi,
      papel: 'Requerido / Réu',
      tipo: 'Órgão / Autoridade',
    },
    {
      regex: /(?:Interessad[oa]|Servidora?|Benefici[aá]ri[oa])\s*:\s*([^\n;()]{4,80})/gi,
      papel: 'Interessado',
      tipo: 'Pessoa Física',
    },
    {
      regex: /(?:Sindicad[oa]|Investigad[oa]|Acusad[oa])\s*:\s*([^\n;()]{4,80})/gi,
      papel: 'Investigado / Sindicado',
      tipo: 'Pessoa Física',
    },
    {
      regex: /(?:Ju[ií]zo|Vara|Relator(?:a)?|Autoridade\s+Coatora|Magistrad[oa])\s*:\s*([^\n;]{4,90})/gi,
      papel: 'Autoridade / Juízo',
      tipo: 'Órgão / Autoridade',
    },
  ];

  for (const { regex, papel, tipo } of rolePatterns) {
    for (const match of text.matchAll(regex)) {
      const raw = match[1].trim();
      const docMatch = raw.match(/(?:CPF|CNPJ|OAB)\s*(?:n[º°]?\.?:?\s*)?([\d./A-Z-]+)/i);
      const nomeLimpo = raw.replace(/,?\s*(?:CPF|CNPJ|OAB).*$/i, '').trim();
      const inferredTipo: PartyType =
        /\b(?:Ltda|S\.?A\.?|EIRELI|ME|EPP|Com[eé]rcio|Servi[çc]os|Empresa)\b/i.test(nomeLimpo)
          ? 'Pessoa Jurídica'
          : /\b(?:Uni[aã]o|Ex[eé]rcito|Vara|Tribunal|Minist[eé]rio|AGU|PGF|Comando)\b/i.test(nomeLimpo)
            ? 'Órgão / Autoridade'
            : tipo;

      addParty({
        nome: nomeLimpo,
        tipo: inferredTipo,
        documento: docMatch ? docMatch[1] : undefined,
        papel,
      });
    }
  }

  // 3. Pessoas Jurídicas com CNPJ ou sufixo societário
  const pjRegex =
    /\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-Za-zÁÉÍÓÚÂÊÔÃÕÇáéíóúâêôãõç0-9\s.&-]{3,60}\s+(?:Ltda\.?|S\.?A\.?|S\/A|EIRELI|ME|EPP))\b(?:\s*[,-]?\s*CNPJ\s*(?:n[º°]?\.?:?\s*)?([\d./-]+))?/g;
  for (const match of text.matchAll(pjRegex)) {
    addParty({
      nome: match[1].trim(),
      tipo: 'Pessoa Jurídica',
      documento: match[2],
      papel: 'Interessado',
    });
  }

  // 4. CPFs avulsos com nome próximo
  const cpfRegex = /([A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ]+(?:\s+(?:d[aeo]s?\s+)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ÿ]+){1,4})\s*[,-]?\s*(?:portador\s+do\s+)?CPF\s*(?:n[º°]?\.?:?\s*)?(\d{3}\.\d{3}\.\d{3}-\d{2})/g;
  for (const match of text.matchAll(cpfRegex)) {
    addParty({
      nome: match[1].trim(),
      tipo: 'Pessoa Física',
      documento: `CPF ${match[2]}`,
      papel: 'Interessado',
    });
  }

  return parties.slice(0, 12);
}

export function extractDocumentHeuristic(
  rawText: string,
  fileName?: string,
  oms: OmRecord[] = DEFAULT_OMS_AEROMOVEIS,
  todayIso: string = new Date().toISOString().slice(0, 10)
): ExtractedDocumentResult {
  const text = rawText.trim();
  const norm = normalizeText(text);

  // 1. OM Matching
  const omMatch = matchOmAeromovel(text, oms);

  // 2. Órgão demandante externo
  const externalOrganPatterns = [
    /(Justi[çc]a Federal[^.\n,]{0,60})/i,
    /(\d+[ªa]\s*Vara\s+(?:Federal|C[ií]vel|da Fazenda|do Trabalho)[^.\n,]{0,60})/i,
    /(Tribunal Regional Federal[^.\n,]{0,50}|TRF-?\d)/i,
    /(Advocacia-Geral da Uni[aã]o|AGU|Procuradoria-Geral[^.\n,]{0,50}|PGU|PGF)/i,
    /(Minist[eé]rio P[úu]blico[^.\n,]{0,50}|MPF|MPM)/i,
    /(Defensoria P[úu]blica[^.\n,]{0,50}|DPU)/i,
    /(Tribunal de Contas da Uni[aã]o|TCU|Controladoria-Geral da Uni[aã]o|CGU)/i,
    /(Comando Militar do Sudeste|CMSE|2[ªa]\s*Divis[aã]o de Ex[eé]rcito|2[ªa]\s*DE|12[ªa]\s*Bda\s*Inf\s*Amv)/i,
  ];
  let orgaoDemandante = '';
  for (const rx of externalOrganPatterns) {
    const m = text.match(rx);
    if (m) {
      orgaoDemandante = m[1].trim();
      break;
    }
  }
  if (!orgaoDemandante && omMatch.om) {
    orgaoDemandante = omMatch.om.nome;
  } else if (!orgaoDemandante) {
    orgaoDemandante = 'Órgão Externo / Não especificado';
  }

  // 3. Protocolo / NUP / Processo
  const nupMatch = text.match(/\b\d{5}\.\d{6}\/\d{4}-\d{2}\b/);
  const cnjMatch = text.match(/\b\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}\b/);
  const docNumMatch = text.match(
    /\b(?:DIEx|Of[íi]cio|Memorando|Mandado|Intima[çc][aã]o|Portaria|Nota\s+T[eé]cnica)\s*(?:n[º°]?\.?\s*)?(\d{1,6}(?:\/\d{2,4})?(?:-[A-Za-z0-9/]+)?)/i
  );
  const protocoloNup =
    cnjMatch?.[0] ??
    nupMatch?.[0] ??
    docNumMatch?.[0]?.replace(/\s+/g, ' ').trim() ??
    (fileName ? `DOC-${fileName.replace(/\.[^.]+$/, '').slice(0, 18).toUpperCase()}` : `NUP-${todayIso.replace(/-/g, '')}`);

  // 4. Tipo Jurídica vs Administrativa
  const juridicaScore =
    (norm.match(/\b(judicial|liminar|mandado de seguranca|acao ordin|intimacao|citacao|juiz|vara federal|trf|agu|pgf|pgu|mpf|mpm|sindicancia|ipm|inquerito|processo administrativo disciplinar|pad|parecer juridico|subsidios|contestacao|sentenca|recurso)\b/g) || [])
      .length;
  const admScore =
    (norm.match(/\b(diex|aquisicao|licitacao|pregao|contrato|termo de referencia|ferias|movimentacao|escalonamento|logistica|viatura|patrimonio|material|nota tecnica|orcamento|diarias|passagens)\b/g) || [])
      .length;
  const tipoSugerido: DemandType = juridicaScore >= admScore && juridicaScore > 0 ? 'Jurídica' : 'Administrativa';

  // 5. Datas e Prazos
  let dataDocumento: string | undefined;
  let dataLimiteFatal: string | undefined;

  const explicitDeadlineMatch = text.match(
    /(?:prazo\s*(?:fatal|limite|improrrog[aá]vel|m[aá]ximo)?|at[eé]\s*(?:o\s*dia)?|vencimento|responder\s+at[eé])\s*[:\-]?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+de\s+[a-zçãõé]+\s+de\s+\d{4})/i
  );
  if (explicitDeadlineMatch) {
    dataLimiteFatal = parsePtBrDateToIso(explicitDeadlineMatch[1]);
  }

  const daysMatch = text.match(/(?:no\s+)?prazo\s+(?:improrrog[aá]vel\s+)?de\s+(\d{1,3})\s*(?:\([^)]+\)\s*)?dias(?:\s+[uú]teis|\s+corridos)?/i);

  const allDates = Array.from(
    text.matchAll(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+de\s+[A-Za-zçãõé]+\s+de\s+\d{4})\b/gi)
  )
    .map((m) => parsePtBrDateToIso(m[1]))
    .filter((d): d is string => Boolean(d));

  if (allDates.length > 0) {
    dataDocumento = allDates[0];
    if (!dataLimiteFatal && allDates.length > 1) {
      const sortedFuture = allDates.filter((d) => d >= todayIso).sort();
      dataLimiteFatal = sortedFuture[0] ?? allDates[allDates.length - 1];
    }
  }

  if (!dataLimiteFatal && daysMatch) {
    const baseDate = dataDocumento ?? todayIso;
    dataLimiteFatal = addDaysIso(baseDate, Number(daysMatch[1]));
  }
  if (!dataLimiteFatal) {
    dataLimiteFatal = addDaysIso(todayIso, tipoSugerido === 'Jurídica' ? 5 : 10);
  }
  const prazoInternoSugerido = addDaysIso(dataLimiteFatal, -2);

  // 6. Prioridade
  let prioridadeSugerida: DemandPriority = 'Média';
  if (/\b(urgente|urgencia|imediato|liminar|mandado|24\s*h|48\s*h|72\s*h|fatal)\b/.test(norm)) {
    prioridadeSugerida = 'Urgente';
  } else if (/\b(prioritario|prioridade|celeridade|intimacao|ministerio publico|tcu)\b/.test(norm)) {
    prioridadeSugerida = 'Alta';
  }

  // 7. Assunto & Resumo
  const assuntoLine = text.match(/(?:Assunto|ASSUNTO|Objeto|Refer[êe]ncia)\s*:\s*([^\n]{5,140})/i);
  const firstMeaningfulLine =
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 18 && !/^minist[eé]rio|^ex[eé]rcito/i.test(l)) ?? 'Demanda extraída de documento importado';

  const assunto = (assuntoLine?.[1] ?? firstMeaningfulLine).slice(0, 120).trim();
  const resumo = text
    .replace(/\s+/g, ' ')
    .slice(0, 320)
    .trim() + (text.length > 320 ? '...' : '');

  // 8. Partes envolvidas
  const partesEnvolvidas = extractInvolvedParties(text);

  // 9. Destinatário final
  const destMatch = text.match(/(?:Ao\s+(?:Sr\.?|Exmo\.?|Ilmo\.?)|Para\s*:|Destinat[aá]rio\s*:)\s*([^\n]{4,90})/i);
  const destinatarioFinalSugerido =
    destMatch?.[1]?.trim() || (omMatch.om ? `Cmt ${omMatch.om.sigla}` : orgaoDemandante);

  // 10. Confiança
  const confOm = omMatch.om ? omMatch.score : orgaoDemandante !== 'Órgão Externo / Não especificado' ? 68 : 42;
  const confPartes = partesEnvolvidas.length > 0 ? Math.min(92, 65 + partesEnvolvidas.length * 8) : 45;
  const confProt = cnjMatch || nupMatch || docNumMatch ? 93 : 52;
  const confPrazos = explicitDeadlineMatch || daysMatch ? 90 : allDates.length > 0 ? 72 : 48;
  const confAssunto = assuntoLine ? 92 : 68;
  const confiancaGeral = Math.round((confOm + confPartes + confProt + confPrazos + confAssunto) / 5);

  return {
    fonte: 'heuristica-local',
    confiancaGeral,
    confiancaCampos: {
      omRemetente: confOm,
      partes: confPartes,
      protocolo: confProt,
      prazos: confPrazos,
      assunto: confAssunto,
    },
    omIdentificada: {
      omId: omMatch.om?.id,
      sigla: omMatch.om?.sigla,
      nome: omMatch.om ? omMatch.om.sigla : orgaoDemandante,
      matchedAlias: omMatch.matchedAlias,
      isOmAeromovel: Boolean(omMatch.om),
    },
    orgaoDemandante,
    tipoSugerido,
    prioridadeSugerida,
    protocoloNup,
    assunto,
    resumo,
    dataDocumento,
    dataLimiteFatal,
    prazoInternoSugerido,
    destinatarioFinalSugerido,
    partesEnvolvidas,
    observacoes: omMatch.om
      ? `OM Aeromóvel identificada automaticamente (${omMatch.om.sigla} via "${omMatch.matchedAlias}").`
      : 'Nenhuma das 12 OM Aeromóveis identificada diretamente no texto; classificado como órgão externo/geral.',
  };
}

export function generateDraftHeuristic(payload: GenerateDraftPayload): GenerateDraftResponse {
  const d = payload.demand;
  const todayBr = new Date().toLocaleDateString('pt-BR');
  const protocolo = d.protocoloNup || 'NUP/Protocolo não informado';
  const om = d.omOrigemNome || 'OM não informada';
  const orgao = d.orgaoDemandante || om;
  const assunto = d.assunto || 'Assunto em análise';
  const resumo = d.resumo || 'Conforme documentação constante dos autos.';
  const destinatario = d.destinatarioFinal || `Cmt ${om}`;
  const responsavel = d.responsavelInterno || 'Assessoria Jurídica / E1-Bda Inf Amv';
  const prazoFatal = d.dataLimiteFatal ? d.dataLimiteFatal.split('-').reverse().join('/') : 'A definir';
  const partesTexto =
    d.partesEnvolvidas && d.partesEnvolvidas.length > 0
      ? d.partesEnvolvidas
          .map(
            (p, idx) =>
              `   ${idx + 1}. ${p.postoGraduacao ? `${p.postoGraduacao} ` : ''}${p.nome} (${p.papel}${p.documento ? ` — ${p.documento}` : ''})`
          )
          .join('\n')
      : '   - Sem partes nominais cadastradas até o momento.';

  const isJuridica = d.tipo === 'Jurídica' || /jurídic|agu|judicial|parecer|subsídio/i.test(payload.modelo);

  const header = isJuridica
    ? `MINISTÉRIO DA DEFESA\nEXÉRCITO BRASILEIRO\nBRIGADA DE INFANTARIA AEROMÓVEL\nASSESSORIA DE APOIO PARA ASSUNTOS JURÍDICOS`
    : `MINISTÉRIO DA DEFESA\nEXÉRCITO BRASILEIRO\nBRIGADA DE INFANTARIA AEROMÓVEL\nESTADO-MAIOR / SEÇÃO ADMINISTRATIVA`;

  const corpo = `${header}

${payload.modelo.toUpperCase()} — REF. ${protocolo}
Caçapava/SP, ${todayBr}

DO: ${responsavel}
AO: ${destinatario}
Órgão / Autoridade Demandante: ${orgao}
OM de Origem / Envolvida: ${om}
Assunto: ${assunto}
Prazo Limite de Atendimento: ${prazoFatal}

1. SÍNTESE DA DEMANDA
Trata-se de demanda ${d.tipo === 'Jurídica' ? 'de natureza jurídica' : 'de natureza administrativa'} autuada sob o nº ${protocolo}, originária de ${om} (${orgao}), tendo por objeto: ${assunto}.
${resumo}

2. PARTES E INTERESSADOS IDENTIFICADOS
${partesTexto}

3. ANÁLISE TÉCNICA E FUNDAMENTAÇÃO
${
  isJuridica
    ? `À luz da legislação castrense e administrativa aplicável (Lei nº 6.880/1980, Lei nº 9.784/1999, RDE e orientações da AGU/CONJUR-EB), verifica-se que os elementos encaminhados pela ${om} permitem subsidiar a resposta ao órgão demandante, resguardando o interesse público e a regularidade dos atos administrativos.`
    : `Após conferência documental e alinhamento com a ${om}, constatou-se a conformidade das informações administrativas apresentadas, estando os registros e comprovantes vinculados no processo eletrônico.`
}
${payload.instrucoesAdicionais ? `\nDiretrizes específicas incorporadas:\n${payload.instrucoesAdicionais}\n` : ''}
4. ENCAMINHAMENTO / CONCLUSÃO
Diante do exposto, submeto a presente minuta para apreciação superior e posterior encaminhamento a ${destinatario}, observando-se o prazo fatal em ${prazoFatal}.

_________________________________________________
${responsavel}
Brigada de Infantaria Aeromóvel`;

  return {
    fonte: 'heuristica-local',
    titulo: `${payload.modelo} — ${protocolo}`,
    conteudo: corpo,
  };
}

export function isTerminalStatus(status: DemandStatus): boolean {
  return status === 'Respondida' || status === 'Concluída' || status === 'Arquivada';
}
