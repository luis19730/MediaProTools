-- Seed: 5 modelos pre-definidos de minutas de resposta
INSERT INTO response_models (id, titulo, categoria, palavras_chave, conteudo, tipo_demanda, ativo, created_at, updated_at, created_by, updated_by) VALUES
('model-subsidios-agu', 'Subsídios à AGU / Contraditório Judicial', 'Resposta Judicial', '["subsídios","AGU","contraditório","judicial","ação","mandado de segurança","procuradoria"]', 'MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
SEÇÃO DE ASSUNTOS JURÍDICOS

DIEx nº [___]-SAJ/Bda Inf Amv

[Local], [Data]

Do Cmt Bda Inf Amv ao Procurador da União

Assunto: Subsídios à AGU — {{PROTOCOLO}}

Referência: DIEx {{PROTOCOLO}} da {{OM_ORIGEM}}

1. Síntese dos Fatos
[Descrever brevemente os fatos da demanda judicial, incluindo número do processo, partes envolvidas e objeto da ação.]

2. Preliminares
[Indicar eventuais preliminares processuais a serem arguidas (incompetência, ilegitimidade, prescrição, etc.).]

3. Mérito
[Desenvolver a argumentação de mérito, com fundamentação jurídica e administrativa, citando legislação aplicável (Lei nº 8.112/90, Lei nº 9.784/99, etc.).]

4. Documentos Anexos
[Listar os documentos anexos que instruem a resposta: DIEx de origem, pareceres, portarias, etc.]

5. Conclusão
[Concluir com o pedido de adoção das providências cabíveis, requerendo o acolhimento das teses defendidas.]

Atenciosamente,

______________________________
[Nome do responsável]
[Posto/Graduação]
Seção de Assuntos Jurídicos
Bda Inf Amv

Destinatário final: {{DESTINATARIO_FINAL}}
Prazo fatal: {{PRAZO_FATAL}}
Partes envolvidas: {{PARTES}}', 'Jurídica', 1, datetime('now'), datetime('now'), 'admin-00000000-0000-0000-0000-000000000000', NULL),

('model-oficio-judicial', 'Resposta a Ofício Judicial / Requisição', 'Resposta Judicial', '["ofício","judicial","requisição","juiz","MPF","MPM","DPU","TCU","resposta"]', 'MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
SEÇÃO DE ASSUNTOS JURÍDICOS

Ofício nº [___]-SAJ/Bda Inf Amv

[Local], [Data]

Ao(À) Excelentíssimo(a) Senhor(a) Juiz(a) [Nome do Juiz]
[Vara / Tribunal]

Assunto: Resposta ao Ofício/Requisição — {{PROTOCOLO}}

Referência: {{PROTOCOLO}} da {{OM_ORIGEM}}

1. Informações Prestadas
[Apresentar as informações solicitadas pelo juízo, de forma clara e objetiva, respondendo ponto a ponto ao ofício/requisição.]

2. Documentos Anexos
[Listar os documentos anexos que instruem a resposta.]

3. Considerações Finais
[Ressaltar que as informações prestadas estão em conformidade com a legislação vigente e que a OM está à disposição para esclarecimentos adicionais.]

Ressalva de Prazo: O prazo fatal para esta resposta é {{PRAZO_FATAL}}.

Atenciosamente,

______________________________
[Nome do responsável]
[Posto/Graduação]
Seção de Assuntos Jurídicos
Bda Inf Amv

Destinatário final: {{DESTINATARIO_FINAL}}
Partes envolvidas: {{PARTES}}', 'Jurídica', 1, datetime('now'), datetime('now'), 'admin-00000000-0000-0000-0000-000000000000', NULL),

('model-parecer-disciplinar', 'Parecer Administrativo-Disciplinar', 'Parecer Jurídico', '["parecer","disciplinar","sindicância","IPM","FATD","recurso","homologação"]', 'MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
SEÇÃO DE ASSUNTOS JURÍDICOS

Parecer nº [___]-SAJ/Bda Inf Amv

[Local], [Data]

Do Assessor Jurídico ao Comandante da Bda Inf Amv

Assunto: Parecer Administrativo-Disciplinar — {{PROTOCOLO}}

Referência: {{PROTOCOLO}} da {{OM_ORIGEM}}

1. Relatório
[Descrever o histórico do caso disciplinar, incluindo a instauração do procedimento, as partes envolvidas e os fatos apurados.]

2. Fundamentação
[Apresentar a fundamentação jurídica aplicável, citando a legislação militar (RDE, Código Penal Militar, etc.) e normas administrativas pertinentes.]

3. Análise das Provas / Transgressão
[Analisar as provas produzidas, as alegações das partes e a tipificação da transgressão disciplinar, se houver.]

4. Conclusão
[Concluir sobre a procedência ou improcedência das imputações, com base nas provas e na legislação aplicável.]

5. Proposta de Solução
[Propor a solução administrativa adequada: homologação, aplicação de sanção, arquivamento, etc.]

Atenciosamente,

______________________________
[Nome do responsável]
[Posto/Graduação]
Seção de Assuntos Jurídicos
Bda Inf Amv

Destinatário final: {{DESTINATARIO_FINAL}}
Prazo fatal: {{PRAZO_FATAL}}
Partes envolvidas: {{PARTES}}', 'Jurídica', 1, datetime('now'), datetime('now'), 'admin-00000000-0000-0000-0000-000000000000', NULL),

('model-diex-resposta-admin', 'DIEx de Resposta Administrativa', 'Ofício / DIEx', '["DIEx","resposta","administrativa","OM subordinada","documento interno"]', 'MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
SEÇÃO DE ASSUNTOS JURÍDICOS

DIEx nº [___]-SAJ/Bda Inf Amv

[Local], [Data]

Do Cmt Bda Inf Amv ao Cmt [OM Destinatária]

Assunto: Resposta Administrativa — {{PROTOCOLO}}

Referência: DIEx {{PROTOCOLO}} da {{OM_ORIGEM}}

1. Objeto
[Descrever o objeto da demanda administrativa e a resposta a ser fornecida.]

2. Análise
[Desenvolver a análise administrativa da demanda, com fundamentação nas normas aplicáveis.]

3. Determinação
[Indicar as providências a serem adotadas pela OM destinatária, se aplicável.]

4. Considerações Finais
[Encerrar com as considerações finais e disponibilidade para esclarecimentos.]

Atenciosamente,

______________________________
[Nome do responsável]
[Posto/Graduação]
Seção de Assuntos Jurídicos
Bda Inf Amv

Destinatário final: {{DESTINATARIO_FINAL}}
Prazo fatal: {{PRAZO_FATAL}}
Partes envolvidas: {{PARTES}}', 'Administrativa', 1, datetime('now'), datetime('now'), 'admin-00000000-0000-0000-0000-000000000000', NULL),

('model-nota-tecnica-admin', 'Nota Técnica Administrativa', 'Nota Técnica', '["nota técnica","administrativa","licitação","patrimônio","termo de referência","logística"]', 'MINISTÉRIO DA DEFESA
EXÉRCITO BRASILEIRO
BRIGADA DE INFANTARIA AEROMÓVEL
SEÇÃO DE ASSUNTOS JURÍDICOS

Nota Técnica nº [___]-SAJ/Bda Inf Amv

[Local], [Data]

Do Assessor Jurídico ao Comandante da Bda Inf Amv

Assunto: Nota Técnica Administrativa — {{PROTOCOLO}}

Referência: {{PROTOCOLO}} da {{OM_ORIGEM}}

1. Assunto
[Descrever o assunto da nota técnica.]

2. Referências
[Listar as referências normativas e documentais aplicáveis.]

3. Histórico
[Descrever o histórico do caso, incluindo a origem da demanda e as ações anteriores.]

4. Análise Técnica
[Desenvolver a análise técnica, com fundamentação nas normas aplicáveis (Lei nº 14.133/21, Decreto nº 10.024/19, etc.).]

5. Conclusão
[Apresentar a conclusão da análise técnica.]

6. Recomendações
[Indicar as recomendações para a tomada de decisão.]

Atenciosamente,

______________________________
[Nome do responsável]
[Posto/Graduação]
Seção de Assuntos Jurídicos
Bda Inf Amv

Destinatário final: {{DESTINATARIO_FINAL}}
Prazo fatal: {{PRAZO_FATAL}}
Partes envolvidas: {{PARTES}}', 'Administrativa', 1, datetime('now'), datetime('now'), 'admin-00000000-0000-0000-0000-000000000000', NULL);
