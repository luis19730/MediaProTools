# Controle de Demandas — Vínculos

Módulo de vínculos entre documentos, processos, partes e responsáveis do sistema
**Controle de Demandas Jurídicas e Administrativas — Bda Inf Amv**.

## O que foi adicionado

- Aba **“Vínculos”** na navegação principal do sistema, ao lado de Dashboard,
  Demandas, Minutas, Biblioteca de Modelos, OM Aeromóveis e Usuários.
- A aba carrega `/vinculos.html?embed=1` em um painel embutido, sem sair do
  sistema e reutilizando a mesma sessão autenticada.
- Página independente em `/vinculos.html` (continua acessível diretamente).
- API autenticada em `/api/links` (listar, criar, editar e excluir vínculos).
- Lista de responsáveis ativos em `GET /api/users`.
- Tabela `document_links` no D1, com índices por processo, origem, destino e responsável.

> **Manutenção do bundle:** a aba foi inserida em
> `public/assets/index-BDAvinculos.js`, uma cópia corrigida de
> `index-DXl4NRMf.js` (bundle gerado, sem código-fonte React no repositório).
> Se o frontend for regerado a partir do código original, a aba precisa ser
> adicionada novamente e o `index.html` deve apontar para o novo bundle.

## Comportamento da aba

- O painel ajusta a altura ao conteúdo e, ao entrar ou sair da aba, a página
  volta ao topo; a navegação rola automaticamente para mostrar a aba ativa.
- Perfil `Consulta` vê os vínculos em modo somente leitura: o formulário e os
  botões de editar/excluir não aparecem.
- A URL aceita `?demand=<id>` para abrir um processo diretamente
  (ex.: `/vinculos.html?demand=dem-...`). Ao selecionar um processo na aba, o
  parâmetro é atualizado sem recarregar a página.
- A troca de processo mostra o estado "Carregando vínculos..." e ignora
  respostas atrasadas de processos anteriores.
- Filtros voltam para "Todos" quando o tipo filtrado deixa de existir.

## Tipos de vínculo

Cada vínculo liga uma **origem** a um **destino**. Os tipos de entidade aceitos são:

| Tipo         | Exemplo                                                        |
| ------------ | -------------------------------------------------------------- |
| `demand`     | Este processo ou outro processo (apensado/conexo)              |
| `attachment` | Um anexo/documento do processo                                 |
| `party`      | Uma parte envolvida do processo                                |
| `user`       | Um responsável ativo do sistema                                |
| `external`   | Documento ou item externo descrito livremente (decisão, ofício) |

O campo `tipoVinculo` é livre (ex.: `Decisão`, `Petição`, `Recurso`,
`Processo apensado`, `Documento complementar`, `Responsável`, `Parte envolvida`).
O campo `responsavelId`/`responsavelNome` define quem responde pelo vínculo.

## Endpoints

```
GET    /api/links?demand_id=<id>&tipo_vinculo=<tipo>&responsavel_id=<id>&q=<busca>
POST   /api/links
PUT    /api/links/:id
DELETE /api/links/:id
GET    /api/users?q=<busca>
```

Exemplo de criação:

```json
{
  "demandId": "dem-...",
  "tipoVinculo": "Decisão",
  "origem": { "tipo": "demand", "id": "dem-...", "label": "Processo 64281.005281/2026-16" },
  "destino": { "tipo": "external", "id": "ext-decisao", "label": "Decisão judicial externa" },
  "descricao": "Decisão que determina manifestação em 72h.",
  "responsavelId": "5201ce56-abf7-4ed7-9a6a-e9211a0b4500",
  "responsavelNome": ""
}
```

Regras aplicadas pelo Worker:

- Origem e destino são obrigatórios e não podem ser o mesmo item.
- Anexos e partes precisam pertencer ao processo informado.
- Processos e usuários precisam existir (usuário ativo).
- Vínculos idênticos são bloqueados com HTTP 409.
- Perfil `Consulta` não cria, edita nem exclui vínculos.
- Toda operação é registrada em `audit_log`.

## Banco de dados

A migração está em `migrations/0001_document_links.sql` e já foi aplicada no D1
de produção (`36c7e661-1a09-4f8e-a578-7daae6c9c71c`).

## Deploy

A partir desta pasta:

```bash
npx wrangler deploy --keep-vars
```

`--keep-vars` preserva o secret `DOC_AI_API_KEY` e as variáveis existentes.

## Observação sobre autenticação

A página de vínculos usa o mesmo token do sistema principal
(`localStorage.bda_auth_token`). Portanto, é necessário entrar com
**Login com Credenciais**; o modo **Acesso Rápido (Demo)** não cria sessão no
servidor e não permite gravar vínculos.
