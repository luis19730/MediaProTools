import { callDocumentAi } from './aiClient';
import { DEFAULT_OMS_AEROMOVEIS } from '../shared/omsAeromoveis';
import {
  extractDocumentHeuristic,
  generateDraftHeuristic,
  matchOmAeromovel,
} from '../shared/heuristics';
import type {
  ExtractedDocumentResult,
  GenerateDraftPayload,
  GenerateDraftResponse,
  OmRecord,
} from '../shared/types';

export interface WorkerRuntimeEnv {
  ASSETS: Fetcher;
  DB?: D1Database;
  APP_NAME?: string;
  DOC_AI_MODEL?: string;
  DOC_AI_API_KEY?: string;
  DOC_AI_ENDPOINT?: string;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function parseJsonSafe(raw: string): Record<string, unknown> | null {
  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function handleHealth(env: WorkerRuntimeEnv): Promise<Response> {
  let database: 'ok' | 'error' = 'error';
  let databaseError: string | undefined;

  try {
    if (env.DB) {
      await env.DB.prepare('SELECT 1').first();
      database = 'ok';
    } else {
      databaseError = 'Binding D1 (DB) não configurado.';
    }
  } catch (err) {
    databaseError = err instanceof Error ? err.message : String(err);
  }

  const ok = database === 'ok';

  return jsonResponse(
    {
      ok,
      runtime: 'cloudflare-workers',
      service: env.APP_NAME || 'Controle de Demandas Jurídicas e Administrativas - Bda Inf Amv',
      database,
      ...(databaseError ? { databaseError } : {}),
      cloudflareSecretConfigured: Boolean(env.DOC_AI_API_KEY && env.DOC_AI_API_KEY.trim().length > 0),
      model: env.DOC_AI_MODEL || 'gemini-2.5-flash',
      timestamp: new Date().toISOString(),
    },
    ok ? 200 : 503
  );
}

interface AnalyzeRequestBody {
  text?: string;
  fileName?: string;
  mimeType?: string;
  base64Data?: string;
  oms?: OmRecord[];
}

export async function handleAnalyzeDocument(
  request: Request,
  env: WorkerRuntimeEnv
): Promise<Response> {
  let body: AnalyzeRequestBody;
  try {
    body = (await request.json()) as AnalyzeRequestBody;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  const text = (body.text || '').trim();
  const oms = Array.isArray(body.oms) && body.oms.length > 0 ? body.oms : DEFAULT_OMS_AEROMOVEIS;
  const supportsBinary =
    Boolean(body.base64Data) &&
    Boolean(body.mimeType) &&
    /^(application\/pdf|image\/(png|jpeg|jpg|webp))$/i.test(body.mimeType || '');

  if (!text && !supportsBinary) {
    return jsonResponse(
      { error: 'Informe um texto ou envie um arquivo compatível (PDF, imagem, DOCX ou TXT).' },
      400
    );
  }

  const omCatalogPrompt = oms
    .map((om) => `- ${om.sigla} (${om.nome}) | aliases: ${om.aliases.join(', ')}`)
    .join('\n');

  const systemInstruction = `Você é um analista jurídico e administrativo militar da Brigada de Infantaria Aeromóvel (Exército Brasileiro).
Sua tarefa é ler documentos recebidos e extrair dados estruturados em JSON válido.
Identifique obrigatoriamente se a OM remetente/envolvida corresponde a uma das 12 OM Aeromóveis abaixo (ou informe o órgão externo se não for nenhuma delas):
${omCatalogPrompt}`;

  const userPrompt = `Analise o documento ${body.fileName ? `("${body.fileName}")` : ''} abaixo e retorne APENAS um objeto JSON com esta estrutura exata:
{
  "omRemetenteSigla": "sigla exata da OM Aeromóvel correspondente ou string vazia",
  "omRemetenteNome": "nome da OM remetente ou órgão externo",
  "orgaoDemandante": "órgão ou autoridade demandante (ex: 2ª Vara Federal, AGU, ou própria OM)",
  "tipoSugerido": "Jurídica" ou "Administrativa",
  "prioridadeSugerida": "Baixa" | "Média" | "Alta" | "Urgente",
  "protocoloNup": "número do NUP, processo judicial, DIEx ou ofício",
  "assunto": "título curto do assunto",
  "resumo": "resumo objetivo em até 3 frases",
  "dataDocumento": "YYYY-MM-DD ou vazio",
  "dataLimiteFatal": "YYYY-MM-DD ou vazio",
  "prazoInternoSugerido": "YYYY-MM-DD ou vazio",
  "destinatarioFinalSugerido": "destinatário final da resposta",
  "partesEnvolvidas": [
    {
      "nome": "nome completo",
      "tipo": "Pessoa Física" | "Militar" | "Pessoa Jurídica" | "Órgão / Autoridade",
      "postoGraduacao": "posto/graduação se militar, ou vazio",
      "documento": "CPF/CNPJ/IDT/OAB se citado, ou vazio",
      "papel": "Requerente / Autor" | "Requerido / Réu" | "Interessado" | "Investigado / Sindicado" | "Testemunha" | "Autoridade / Juízo" | "Órgão Demandante" | "Outro"
    }
  ],
  "confiancaCampos": {
    "omRemetente": 0-100,
    "partes": 0-100,
    "protocolo": 0-100,
    "prazos": 0-100,
    "assunto": 0-100
  },
  "observacoes": "breve observação técnica"
}

Conteúdo textual extraído (quando disponível):
${text || '[Documento enviado em formato binário anexo — leia diretamente o arquivo anexo.]'}`;

  const aiResult = await callDocumentAi(env, {
    systemInstruction,
    userPrompt,
    inlineBase64: supportsBinary ? body.base64Data : undefined,
    inlineMimeType: supportsBinary ? body.mimeType : undefined,
    expectJson: true,
  });

  const heuristicFallback = extractDocumentHeuristic(
    text || `Arquivo anexo: ${body.fileName || 'documento'}`,
    body.fileName,
    oms
  );

  if (!aiResult.ok || !aiResult.text) {
    console.log(
      JSON.stringify({
        event: 'analyze_document_fallback',
        reason: aiResult.errorReason || 'unknown',
        omMatched: heuristicFallback.omIdentificada.sigla || null,
      })
    );
    return jsonResponse({
      ...heuristicFallback,
      avisoFallback: `IA indisponível (${aiResult.errorReason || 'fallback automático'}). Extração concluída pelo motor heurístico local.`,
    } satisfies ExtractedDocumentResult);
  }

  const parsed = parseJsonSafe(aiResult.text);
  if (!parsed) {
    return jsonResponse({
      ...heuristicFallback,
      avisoFallback: 'A resposta da IA não retornou JSON estruturado válido. Aplicado motor heurístico local.',
    } satisfies ExtractedDocumentResult);
  }

  const omHint = `${String(parsed.omRemetenteSigla || '')} ${String(parsed.omRemetenteNome || '')}`.trim();
  const omMatched = matchOmAeromovel(omHint || text, oms);
  const conf = (parsed.confiancaCampos as Record<string, number> | undefined) || {};
  const confOm = Number(conf.omRemetente ?? (omMatched.om ? 92 : 70));
  const confPartes = Number(conf.partes ?? 80);
  const confProt = Number(conf.protocolo ?? 85);
  const confPrazos = Number(conf.prazos ?? 75);
  const confAssunto = Number(conf.assunto ?? 88);

  const rawPartes = Array.isArray(parsed.partesEnvolvidas) ? parsed.partesEnvolvidas : [];
  const partesEnvolvidas =
    rawPartes.length > 0
      ? rawPartes.map((p: Record<string, unknown>, i: number) => ({
          id: `parte-ia-${i + 1}`,
          nome: String(p.nome || 'Parte não identificada'),
          tipo: (p.tipo as ExtractedDocumentResult['partesEnvolvidas'][number]['tipo']) || 'Pessoa Física',
          postoGraduacao: p.postoGraduacao ? String(p.postoGraduacao) : undefined,
          documento: p.documento ? String(p.documento) : undefined,
          papel: (p.papel as ExtractedDocumentResult['partesEnvolvidas'][number]['papel']) || 'Interessado',
        }))
      : heuristicFallback.partesEnvolvidas;

  return jsonResponse({
    fonte: 'cloudflare-ai',
    confiancaGeral: Math.round((confOm + confPartes + confProt + confPrazos + confAssunto) / 5),
    confiancaCampos: {
      omRemetente: confOm,
      partes: confPartes,
      protocolo: confProt,
      prazos: confPrazos,
      assunto: confAssunto,
    },
    omIdentificada: {
      omId: omMatched.om?.id,
      sigla: omMatched.om?.sigla,
      nome: omMatched.om
        ? omMatched.om.sigla
        : String(parsed.omRemetenteNome || heuristicFallback.omIdentificada.nome),
      matchedAlias: omMatched.matchedAlias,
      isOmAeromovel: Boolean(omMatched.om),
    },
    orgaoDemandante: String(parsed.orgaoDemandante || heuristicFallback.orgaoDemandante),
    tipoSugerido:
      parsed.tipoSugerido === 'Jurídica'
        ? 'Jurídica'
        : parsed.tipoSugerido === 'Administrativa'
          ? 'Administrativa'
          : heuristicFallback.tipoSugerido,
    prioridadeSugerida: (['Baixa', 'Média', 'Alta', 'Urgente'].includes(
      String(parsed.prioridadeSugerida)
    )
      ? parsed.prioridadeSugerida
      : heuristicFallback.prioridadeSugerida) as ExtractedDocumentResult['prioridadeSugerida'],
    protocoloNup: String(parsed.protocoloNup || heuristicFallback.protocoloNup),
    assunto: String(parsed.assunto || heuristicFallback.assunto),
    resumo: String(parsed.resumo || heuristicFallback.resumo),
    dataDocumento: parsed.dataDocumento ? String(parsed.dataDocumento) : heuristicFallback.dataDocumento,
    dataLimiteFatal: parsed.dataLimiteFatal
      ? String(parsed.dataLimiteFatal)
      : heuristicFallback.dataLimiteFatal,
    prazoInternoSugerido: parsed.prazoInternoSugerido
      ? String(parsed.prazoInternoSugerido)
      : heuristicFallback.prazoInternoSugerido,
    destinatarioFinalSugerido: parsed.destinatarioFinalSugerido
      ? String(parsed.destinatarioFinalSugerido)
      : heuristicFallback.destinatarioFinalSugerido,
    partesEnvolvidas,
    observacoes: String(parsed.observacoes || 'Extração realizada via Cloudflare Worker + IA.'),
  } satisfies ExtractedDocumentResult);
}

export async function handleGenerateDraft(
  request: Request,
  env: WorkerRuntimeEnv
): Promise<Response> {
  let payload: GenerateDraftPayload;
  try {
    payload = (await request.json()) as GenerateDraftPayload;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  if (!payload?.demand) {
    return jsonResponse({ error: 'Dados da demanda são obrigatórios.' }, 400);
  }

  const fallback = generateDraftHeuristic(payload);
  const d = payload.demand;

  const systemInstruction = `Você é assessor jurídico/administrativo militar da Brigada de Infantaria Aeromóvel (Exército Brasileiro).
Redija minutas formais em português do Brasil, seguindo a padronização documental militar (EB10-IG-01.001 / IG 10-42) e técnica jurídica da AGU/CONJUR quando aplicável.
Não invente fatos não fornecidos; utilize exclusivamente os dados da demanda e preencha eventuais campos faltantes com marcadores claros como [COMPLEMENTAR].`;

  const partesResumo =
    d.partesEnvolvidas && d.partesEnvolvidas.length > 0
      ? d.partesEnvolvidas
          .map(
            (p) =>
              `- ${p.postoGraduacao ? `${p.postoGraduacao} ` : ''}${p.nome} (${p.tipo}, papel: ${p.papel}${p.documento ? `, doc: ${p.documento}` : ''})`
          )
          .join('\n')
      : 'Nenhuma parte nominal cadastrada.';

  const userPrompt = `Gere uma minuta completa do modelo "${payload.modelo}" com tom "${payload.tom || 'Formal / Militar'}".

DADOS DA DEMANDA:
- Protocolo / NUP / Processo: ${d.protocoloNup || '[INFORMAR]'}
- Tipo: ${d.tipo || 'Administrativa'}
- Prioridade: ${d.prioridade || 'Média'}
- OM de Origem: ${d.omOrigemNome || '[INFORMAR]'}
- Órgão/Autoridade Demandante: ${d.orgaoDemandante || '[INFORMAR]'}
- Assunto: ${d.assunto || '[INFORMAR]'}
- Resumo: ${d.resumo || '[INFORMAR]'}
- Responsável Interno: ${d.responsavelInterno || 'Assessoria Jurídica / Bda Inf Amv'}
- Destinatário Final: ${d.destinatarioFinal || '[INFORMAR]'}
- Data de Entrada: ${d.dataEntrada || '[INFORMAR]'}
- Prazo Limite Fatal: ${d.dataLimiteFatal || '[INFORMAR]'}
- Prazo Interno de Revisão: ${d.prazoInternoRevisao || '[INFORMAR]'}
- Partes Envolvidas:
${partesResumo}

Instruções adicionais do usuário:
${payload.instrucoesAdicionais || 'Nenhuma instrução adicional.'}

Retorne o texto completo da minuta pronto para revisão e assinatura, com cabeçalho institucional, referência, síntese, fundamentação e conclusão/encaminhamento.`;

  const aiResult = await callDocumentAi(env, {
    systemInstruction,
    userPrompt,
    expectJson: false,
  });

  if (!aiResult.ok || !aiResult.text) {
    console.log(
      JSON.stringify({
        event: 'generate_draft_fallback',
        reason: aiResult.errorReason || 'unknown',
        modelo: payload.modelo,
      })
    );
    return jsonResponse({
      ...fallback,
      avisoFallback: `IA indisponível (${aiResult.errorReason || 'fallback automático'}). Minuta estruturada gerada pelo modelo dinâmico local.`,
    } satisfies GenerateDraftResponse);
  }

  return jsonResponse({
    fonte: 'cloudflare-ai',
    titulo: `${payload.modelo} — ${d.protocoloNup || 'Nova Minuta'}`,
    conteudo: aiResult.text,
  } satisfies GenerateDraftResponse);
}
