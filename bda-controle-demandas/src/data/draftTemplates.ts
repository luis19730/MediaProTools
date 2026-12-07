import type { Demand, DemandType } from '../../shared/types';

export interface DraftTemplateOption {
  id: string;
  nome: string;
  tipo: DemandType;
  descricao: string;
  corpoPadrao: string;
}

export const DRAFT_TEMPLATES: DraftTemplateOption[] = [
  {
    id: 'tpl-jur-subsidios',
    nome: 'Subsídios à AGU / Contraditório Judicial',
    tipo: 'Jurídica',
    descricao: 'Para ações judiciais, mandados de segurança e requisições da Procuradoria da União.',
    corpoPadrao: `MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
ASSESSORIA DE APOIO PARA ASSUNTOS JURÍDICOS

INFORMAÇÃO JURÍDICA — REF. {{PROTOCOLO}}
Caçapava/SP, {{DATA_HOJE}}

DO: {{RESPONSAVEL_INTERNO}}
AO: {{DESTINATARIO_FINAL}}
Órgão / Juízo Demandante: {{ORGAO_DEMANDANTE}}
OM Envolvida: {{OM_ORIGEM}}
Assunto: {{ASSUNTO}}
Prazo Fatal: {{PRAZO_FATAL}}

1. SÍNTESE FÁTICA E PROCESSUAL
Trata-se de demanda judicial autuada sob o nº {{PROTOCOLO}}, oriunda de {{ORGAO_DEMANDANTE}}, envolvendo a {{OM_ORIGEM}}, cujo objeto versa sobre: {{ASSUNTO}}.
{{RESUMO}}

2. PARTES ENVOLVIDAS
{{PARTES}}

3. ELEMENTOS TÉCNICO-JURÍDICOS E SUBSÍDIOS DE DEFESA
Em atendimento à requisição, a {{OM_ORIGEM}} apresentou os documentos funcionais e registros pertinentes que demonstram a estrita observância aos princípios da legalidade, motivação e devido processo administrativo militar.

4. CONCLUSÃO
Encaminham-se os presentes subsídios para instrução da defesa da União, com cópia integral dos documentos referenciados nos links e anexos vinculados.

_________________________________________________
{{RESPONSAVEL_INTERNO}}`,
  },
  {
    id: 'tpl-jur-oficio',
    nome: 'Resposta a Ofício Judicial / Requisição',
    tipo: 'Jurídica',
    descricao: 'Ofício formal de resposta direta a juízos, MPF, MPM, DPU ou TCU.',
    corpoPadrao: `MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL

OFÍCIO RESPOSTA — REF. {{PROTOCOLO}}
Caçapava/SP, {{DATA_HOJE}}

A Sua Excelência / Ao Senhor(a),
{{DESTINATARIO_FINAL}}
({{ORGAO_DEMANDANTE}})

Assunto: Atendimento à requisição referente ao processo {{PROTOCOLO}} — {{ASSUNTO}}

Senhor(a) Autoridade,

Cumprimentando-o(a) cordialmente, em atenção à solicitação registrada sob o nº {{PROTOCOLO}}, referente à {{OM_ORIGEM}}, informo que:

1. {{RESUMO}}

2. Partes / interessados referenciados nos autos:
{{PARTES}}

3. Permanecemos à disposição desse órgão para esclarecimentos complementares que se fizerem necessários, observando o prazo estabelecido em {{PRAZO_FATAL}}.

Respeitosamente,

_________________________________________________
{{RESPONSAVEL_INTERNO}}
Pelo Comandante da Brigada de Infantaria Aeromóvel`,
  },
  {
    id: 'tpl-jur-parecer',
    nome: 'Parecer Administrativo-Disciplinar',
    tipo: 'Jurídica',
    descricao: 'Análise de sindicância, IPM, FATD, recursos disciplinares ou homologação.',
    corpoPadrao: `MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
ASSESSORIA DE APOIO PARA ASSUNTOS JURÍDICOS

PARECER JURÍDICO-DISCIPLINAR — REF. {{PROTOCOLO}}
Caçapava/SP, {{DATA_HOJE}}

Interessada / OM de Origem: {{OM_ORIGEM}}
Assunto: {{ASSUNTO}}
Partes:
{{PARTES}}

I. RELATÓRIO
{{RESUMO}}

II. ANÁLISE DE REGULARIDADE FORMAL E MÉRITO
Examinados os autos encaminhados pela {{OM_ORIGEM}}, verifica-se o cumprimento das garantias do contraditório e da ampla defesa previstas no art. 5º, LV, da Constituição Federal e no Regulamento Disciplinar do Exército (RDE).

III. CONCLUSÃO
Opina-se pelo encaminhamento a {{DESTINATARIO_FINAL}} com vistas à solução/homologação pela autoridade competente até {{PRAZO_FATAL}}.

_________________________________________________
{{RESPONSAVEL_INTERNO}}`,
  },
  {
    id: 'tpl-adm-diex',
    nome: 'DIEx de Resposta Administrativa',
    tipo: 'Administrativa',
    descricao: 'Documento Interno do Exército (DIEx) padrão para resposta às OMs subordinadas.',
    corpoPadrao: `MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL

DIEx — REF. {{PROTOCOLO}}
Caçapava/SP, {{DATA_HOJE}}

Do: {{RESPONSAVEL_INTERNO}}
Ao: {{DESTINATARIO_FINAL}}
Origem da demanda: {{OM_ORIGEM}}
Assunto: {{ASSUNTO}}

1. Em resposta à solicitação contida no expediente {{PROTOCOLO}}, oriundo da {{OM_ORIGEM}}, informo o posicionamento técnico desta Brigada:
   {{RESUMO}}

2. Envolvidos / Referências nominais:
{{PARTES}}

3. Solicito observar as providências decorrentes até a data-limite de {{PRAZO_FATAL}}.

_________________________________________________
{{RESPONSAVEL_INTERNO}}`,
  },
  {
    id: 'tpl-adm-nota-tecnica',
    nome: 'Nota Técnica Administrativa',
    tipo: 'Administrativa',
    descricao: 'Nota técnica para licitações, patrimônio, termos de referência e logística.',
    corpoPadrao: `MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL

NOTA TÉCNICA — REF. {{PROTOCOLO}}
Caçapava/SP, {{DATA_HOJE}}

OM Demandante: {{OM_ORIGEM}} ({{ORGAO_DEMANDANTE}})
Responsável pela Análise: {{RESPONSAVEL_INTERNO}}
Destinatário Final: {{DESTINATARIO_FINAL}}
Assunto: {{ASSUNTO}}

1. OBJETO
{{RESUMO}}

2. PARTES E INTERESSADOS
{{PARTES}}

3. CONSIDERAÇÕES TÉCNICAS E RECOMENDAÇÕES
Após conferência documental, recomenda-se a adoção das medidas administrativas cabíveis em conformidade com a Lei nº 14.133/2021 e normas internas do Comando do Exército, respeitando o prazo limite de {{PRAZO_FATAL}}.

_________________________________________________
{{RESPONSAVEL_INTERNO}}`,
  },
];

export function interpolateDraftTemplate(templateBody: string, demand: Partial<Demand>): string {
  const todayBr = new Date().toLocaleDateString('pt-BR');
  const prazoFatal = demand.dataLimiteFatal
    ? demand.dataLimiteFatal.split('-').reverse().join('/')
    : 'A definir';
  const partes =
    demand.partesEnvolvidas && demand.partesEnvolvidas.length > 0
      ? demand.partesEnvolvidas
          .map(
            (p, idx) =>
              `   ${idx + 1}. ${p.postoGraduacao ? `${p.postoGraduacao} ` : ''}${p.nome} (${p.papel}${p.documento ? ` — ${p.documento}` : ''})`
          )
          .join('\n')
      : '   - Nenhuma parte nominal vinculada.';

  const replacements: Record<string, string> = {
    '{{PROTOCOLO}}': demand.protocoloNup || '[NUP/PROTOCOLO]',
    '{{DATA_HOJE}}': todayBr,
    '{{OM_ORIGEM}}': demand.omOrigemNome || '[OM DE ORIGEM]',
    '{{ORGAO_DEMANDANTE}}': demand.orgaoDemandante || demand.omOrigemNome || '[ÓRGÃO DEMANDANTE]',
    '{{ASSUNTO}}': demand.assunto || '[ASSUNTO]',
    '{{RESUMO}}': demand.resumo || '[RESUMO DA DEMANDA]',
    '{{RESPONSAVEL_INTERNO}}': demand.responsavelInterno || 'Assessoria Jurídica / Bda Inf Amv',
    '{{DESTINATARIO_FINAL}}': demand.destinatarioFinal || '[DESTINATÁRIO FINAL]',
    '{{PRAZO_FATAL}}': prazoFatal,
    '{{PARTES}}': partes,
  };

  let output = templateBody;
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output;
}
