/* Vínculos de documentos, processos, partes e responsáveis
   Usa a API do Worker (/api/links, /api/demands, /api/users) e o token
   de sessão já gravado pelo sistema principal em localStorage. */

const TOKEN_KEY = 'bda_auth_token';
const USER_CACHE_KEY = 'bda_user_cache';

const EMBED = new URLSearchParams(window.location.search).get('embed') === '1';
if (EMBED) document.documentElement.classList.add('embed');

const state = {
  demands: [],
  users: [],
  links: [],
  current: null,
  editing: null,
  filter: 'all',
  search: '',
  loadingLinks: false,
  canEdit: true,
};

const el = (id) => document.getElementById(id);

/* ---------------- utils ---------------- */

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtDay(value) {
  if (!value) return '—';
  const parts = String(value).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return String(value);
}

let toastTimer = null;
function toast(message, isError) {
  const box = el('v-toast');
  if (!box) return;
  box.textContent = message;
  box.classList.toggle('error', !!isError);
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, 4200);
}

function api(path, options) {
  const opts = options || {};
  const headers = Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {});
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = 'Bearer ' + token;

  return fetch(path, Object.assign({}, opts, { headers })).then(async (response) => {
    const text = await response.text();
    let body = {};
    try { body = text ? JSON.parse(text) : {}; } catch { body = { raw: text }; }
    if (!response.ok) {
      const error = new Error(body.error || ('Falha na requisição (HTTP ' + response.status + ').'));
      error.status = response.status;
      throw error;
    }
    return body;
  });
}

/* ---------------- boot ---------------- */

function boot() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    renderLoginNotice();
    return;
  }

  const cached = readUserCache();
  state.canEdit = !cached || cached.perfil !== 'Consulta';
  if (cached) {
    el('v-user').textContent = cached.nome + (cached.perfil ? ' · ' + cached.perfil : '');
  } else {
    el('v-user').textContent = 'Sessão ativa';
  }

  loadInitial();
}

function readUserCache() {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.nome) return parsed;
    return null;
  } catch {
    return null;
  }
}

function renderLoginNotice() {
  el('v-demand-list').innerHTML = '';
  el('v-content').innerHTML = `
    <div class="card v-login-notice">
      <h2>Sessão não encontrada</h2>
      <p>Para gerenciar vínculos, entre no sistema com suas credenciais. O acesso rápido (demo) não cria sessão no servidor.</p>
      <a class="btn btn-primary" href="/" target="_top">Ir para a tela de login</a>
    </div>`;
}

async function loadInitial() {
  el('v-demand-list').innerHTML = '<div class="v-empty">Carregando processos...</div>';
  try {
    const [demandsBody, usersBody] = await Promise.all([
      api('/api/demands?limit=500'),
      api('/api/users'),
    ]);
    state.demands = demandsBody.data || demandsBody.demands || [];
    state.users = usersBody.data || usersBody.users || [];

    state.demands.sort((a, b) => {
      const da = a.dataEntrada || '';
      const db = b.dataEntrada || '';
      if (da === db) return String(a.protocoloNup || '').localeCompare(String(b.protocoloNup || ''));
      return db.localeCompare(da);
    });

    el('v-demand-count').textContent = state.demands.length;
    renderSidebar();
    renderMain();

    const requested = new URLSearchParams(window.location.search).get('demand');
    if (requested) {
      const found = state.demands.find((item) => item.id === requested);
      if (found) await selectDemand(found, { updateUrl: false });
    }
  } catch (error) {
    if (error.status === 401) {
      renderLoginNotice();
      return;
    }
    el('v-demand-list').innerHTML = '';
    el('v-content').innerHTML = `
      <div class="card v-empty">
        <strong>Não foi possível carregar os dados.</strong>
        ${escapeHtml(error.message)}
      </div>`;
  }
}

/* ---------------- sidebar ---------------- */

function renderSidebar() {
  const list = el('v-demand-list');
  const term = state.search.trim().toLowerCase();

  const filtered = state.demands.filter((d) => {
    if (!term) return true;
    const haystack = [
      d.protocoloNup,
      d.assunto,
      d.omOrigemNome,
      d.orgaoDemandante,
      d.responsavelInterno,
      d.status,
      d.tipo,
    ].join(' ').toLowerCase();
    return haystack.includes(term);
  });

  if (filtered.length === 0) {
    list.innerHTML = `<div class="v-empty">${term ? 'Nenhum processo encontrado.' : 'Nenhum processo cadastrado.'}</div>`;
    return;
  }

  list.innerHTML = filtered.map((d) => {
    const active = state.current && state.current.id === d.id ? ' active' : '';
    return `
      <button type="button" class="v-demand-item${active}" data-demand-id="${escapeHtml(d.id)}">
        <div class="nup">
          <span>${escapeHtml(d.protocoloNup || 'Sem NUP')}</span>
          <span class="chip">${escapeHtml(d.status || '—')}</span>
        </div>
        <div class="assunto">${escapeHtml(d.assunto || 'Sem assunto')}</div>
        <div class="meta">
          <span>${escapeHtml(d.tipo || '—')}</span>
          <span>${escapeHtml(d.omOrigemNome || d.orgaoDemandante || 'OM não informada')}</span>
        </div>
      </button>`;
  }).join('');
}

/* ---------------- main ---------------- */

function renderMain() {
  const content = el('v-content');
  const demand = state.current;

  if (!demand) {
    content.innerHTML = `
      <div class="card v-empty">
        <strong>Selecione um processo</strong>
        Escolha um processo na lista ao lado para criar e gerenciar vínculos entre documentos, partes e responsáveis.
      </div>`;
    return;
  }

  content.innerHTML = demandHeadHtml(demand)
    + (state.canEdit ? formCardHtml(demand) : readOnlyHtml())
    + linksCardHtml();
  if (state.canEdit) bindForm(demand);
  renderLinks();
}

function readOnlyHtml() {
  return `
    <div class="card v-readonly">
      <strong>Perfil de consulta</strong>
      <p>Você pode visualizar os vínculos deste processo, mas não criar, editar ou excluir.</p>
    </div>`;
}

function demandHeadHtml(d) {
  const prio = String(d.prioridade || '').toLowerCase();
  const prioClass = prio === 'urgente' ? 'badge-prio-urgente'
    : prio === 'alta' ? 'badge-prio-alta'
    : prio === 'média' || prio === 'media' ? 'badge-prio-media'
    : 'badge-prio-baixa';

  return `
    <div class="card v-demand-head">
      <div>
        <h2>${escapeHtml(d.protocoloNup || 'Processo sem NUP')}</h2>
        <p class="assunto">${escapeHtml(d.assunto || 'Sem assunto')}</p>
        <div class="v-meta">
          <span><strong>Tipo:</strong> ${escapeHtml(d.tipo || '—')}</span>
          <span><strong>OM:</strong> ${escapeHtml(d.omOrigemNome || d.orgaoDemandante || '—')}</span>
          <span><strong>Responsável:</strong> ${escapeHtml(d.responsavelInterno || '—')}</span>
          <span><strong>Entrada:</strong> ${escapeHtml(fmtDay(d.dataEntrada))}</span>
          <span><strong>Prazo fatal:</strong> ${escapeHtml(fmtDay(d.dataLimiteFatal))}</span>
        </div>
      </div>
      <div style="display:flex;gap:7px;flex-wrap:wrap;justify-content:flex-end">
        <span class="badge badge-status">${escapeHtml(d.status || '—')}</span>
        <span class="badge ${prioClass}">${escapeHtml(d.prioridade || '—')}</span>
        <span class="badge badge-tipo">${(d.anexos || []).length} anexo(s)</span>
        <span class="badge badge-tipo">${(d.partesEnvolvidas || []).length} parte(s)</span>
      </div>
    </div>`;
}

function formCardHtml(d) {
  const editing = state.editing;
  const entityMap = buildEntityMap(d);
  const origemKey = editing ? entityKey(editing.origem) : entityKey({ tipo: 'demand', id: d.id });
  const destinoKey = editing ? entityKey(editing.destino) : '';

  const respSelectValue = editing
    ? (editing.responsavelId ? editing.responsavelId : (editing.responsavelNome ? '__free__' : ''))
    : '';

  const respIsKnownUser = state.users.some((u) => u.id === respSelectValue);
  const respLegacyOption = (respSelectValue && respSelectValue !== '__free__' && !respIsKnownUser)
    ? `<option value="${escapeHtml(respSelectValue)}" selected>${escapeHtml(editing.responsavelNome || respSelectValue)}</option>`
    : '';

  return `
    <div class="card" id="v-form-card">
      <div class="card-header">
        <h3>${editing ? 'Editar vínculo' : 'Novo vínculo'}</h3>
        <span class="sub">Ligue documentos, processos, partes e responsáveis deste processo.</span>
      </div>
      <form class="v-form" id="v-link-form" autocomplete="off">
        <div class="v-grid-3">
          <div>
            <label class="field-label" for="v-tipo">Tipo de vínculo <span class="v-required">*</span></label>
            <input class="input" id="v-tipo" list="v-tipos" required
              value="${escapeHtml(editing ? editing.tipoVinculo : 'Decisão')}"
              placeholder="Ex.: Decisão, Petição, Processo apensado..." />
            <datalist id="v-tipos">
              <option value="Decisão"></option>
              <option value="Despacho"></option>
              <option value="Petição"></option>
              <option value="Recurso"></option>
              <option value="Ofício"></option>
              <option value="Processo apensado"></option>
              <option value="Documento complementar"></option>
              <option value="Responsável"></option>
              <option value="Parte envolvida"></option>
              <option value="Outro"></option>
            </datalist>
          </div>

          <div>
            <label class="field-label" for="v-origem">Origem <span class="v-required">*</span></label>
            <select class="select" id="v-origem" required>
              ${selectOptionsHtml(entityMap, d, origemKey)}
            </select>
            <input class="input" id="v-origem-externo" placeholder="Descreva o item de origem"
              style="margin-top:6px;display:none" />
          </div>

          <div>
            <label class="field-label" for="v-destino">Destino <span class="v-required">*</span></label>
            <select class="select" id="v-destino" required>
              ${selectOptionsHtml(entityMap, d, destinoKey)}
            </select>
            <input class="input" id="v-destino-externo" placeholder="Descreva o item de destino"
              style="margin-top:6px;display:none" />
          </div>
        </div>

        <div class="v-grid-2">
          <div>
            <label class="field-label" for="v-responsavel">Responsável pelo vínculo</label>
            <select class="select" id="v-responsavel">
              <option value="">— Nenhum —</option>
              ${respLegacyOption}
              ${state.users.map((u) => `
                <option value="${escapeHtml(u.id)}"${respSelectValue === u.id ? ' selected' : ''}>
                  ${escapeHtml(u.nome)}${u.perfil ? ' · ' + escapeHtml(u.perfil) : ''}
                </option>`).join('')}
              <option value="__free__"${respSelectValue === '__free__' ? ' selected' : ''}>Outro (texto livre)</option>
            </select>
            <input class="input" id="v-responsavel-livre" placeholder="Nome do responsável"
              value="${escapeHtml(editing && editing.responsavelNome ? editing.responsavelNome : '')}"
              style="margin-top:6px;display:none" />
          </div>

          <div>
            <label class="field-label" for="v-descricao">Observação</label>
            <textarea class="textarea" id="v-descricao"
              placeholder="Ex.: Decisão judicial que determina a apresentação de documentos; processo apensado nº ...">${escapeHtml(editing ? editing.descricao : '')}</textarea>
          </div>
        </div>

        <div class="v-form-actions">
          <button type="submit" class="btn btn-primary" id="v-submit">
            ${editing ? 'Salvar alterações' : 'Criar vínculo'}
          </button>
          ${editing ? '<button type="button" class="btn btn-secondary" id="v-cancel-edit">Cancelar edição</button>' : ''}
          <span class="v-hint">Origem e destino devem ser diferentes. Vínculos duplicados são bloqueados.</span>
        </div>
      </form>
    </div>`;
}

function selectOptionsHtml(entityMap, demand, selectedKey) {
  const groups = [
    { label: 'Este processo', test: (e) => e.tipo === 'demand' && e.id === demand.id },
    { label: 'Anexos e documentos', test: (e) => e.tipo === 'attachment' },
    { label: 'Partes envolvidas', test: (e) => e.tipo === 'party' },
    { label: 'Responsáveis', test: (e) => e.tipo === 'user' },
    { label: 'Outros processos', test: (e) => e.tipo === 'demand' && e.id !== demand.id },
  ];

  const used = new Set();
  let html = '<option value="">— Selecione —</option>';

  for (const group of groups) {
    const items = [];
    for (const entry of entityMap.values()) {
      if (group.test(entry) && !used.has(entityKey(entry))) {
        used.add(entityKey(entry));
        items.push(entry);
      }
    }
    if (items.length === 0) continue;
    html += `<optgroup label="${escapeHtml(group.label)}">`;
    for (const entry of items) {
      const key = entityKey(entry);
      html += `<option value="${escapeHtml(key)}"${key === selectedKey ? ' selected' : ''}>${escapeHtml(entry.label)}</option>`;
    }
    html += '</optgroup>';
  }

  // Itens de outros tipos que ainda não estejam no mapa (ex.: edição de vínculo antigo)
  const leftovers = [];
  for (const entry of entityMap.values()) {
    if (!used.has(entityKey(entry))) leftovers.push(entry);
  }
  if (leftovers.length > 0) {
    html += '<optgroup label="Outros">';
    for (const entry of leftovers) {
      const key = entityKey(entry);
      html += `<option value="${escapeHtml(key)}"${key === selectedKey ? ' selected' : ''}>${escapeHtml(entry.label)}</option>`;
    }
    html += '</optgroup>';
  }

  html += `<option value="external::"${selectedKey === 'external::' ? ' selected' : ''}>Item externo (texto livre)</option>`;
  return html;
}

function entityKey(entity) {
  return entity.tipo + '::' + entity.id;
}

function buildEntityMap(demand) {
  const map = new Map();

  const add = (tipo, id, label) => {
    if (id === undefined || id === null || String(id).trim() === '') return;
    const key = tipo + '::' + id;
    if (!map.has(key)) map.set(key, { tipo, id: String(id), label: String(label) });
  };

  add('demand', demand.id, 'Processo ' + (demand.protocoloNup || demand.id));

  for (const anexo of demand.anexos || []) {
    const label = anexo.nome || anexo.titulo || anexo.fileName || anexo.descricao || anexo.id;
    add('attachment', anexo.id, 'Anexo: ' + label);
  }

  for (const parte of demand.partesEnvolvidas || []) {
    const label = parte.nome || parte.id;
    add('party', parte.id, 'Parte: ' + label);
  }

  for (const user of state.users) {
    add('user', user.id, 'Responsável: ' + user.nome);
  }

  for (const other of state.demands) {
    if (other.id === demand.id) continue;
    add('demand', other.id, (other.protocoloNup || other.id) + ' — ' + (other.assunto || 'sem assunto'));
  }

  // Garante que a origem/destino em edição apareçam no select
  if (state.editing) {
    for (const ref of [state.editing.origem, state.editing.destino]) {
      if (ref && ref.tipo !== 'external') add(ref.tipo, ref.id, ref.label);
    }
  }

  return map;
}

/* ---------------- form binding ---------------- */

function bindForm(demand) {
  const form = el('v-link-form');
  if (!form) return;

  const origemSelect = el('v-origem');
  const destinoSelect = el('v-destino');
  const origemExterno = el('v-origem-externo');
  const destinoExterno = el('v-destino-externo');
  const respSelect = el('v-responsavel');
  const respLivre = el('v-responsavel-livre');
  const entityMap = buildEntityMap(demand);

  const syncExternal = (select, input) => {
    const isExternal = select.value === 'external::';
    input.style.display = isExternal ? 'block' : 'none';
    if (isExternal) input.focus();
  };

  origemSelect.addEventListener('change', () => syncExternal(origemSelect, origemExterno));
  destinoSelect.addEventListener('change', () => syncExternal(destinoSelect, destinoExterno));

  const syncResp = () => {
    respLivre.style.display = respSelect.value === '__free__' ? 'block' : 'none';
    if (respSelect.value === '__free__') respLivre.focus();
  };
  respSelect.addEventListener('change', syncResp);

  if (state.editing) {
    if (state.editing.origem.tipo === 'external') {
      origemSelect.value = 'external::';
      origemExterno.value = state.editing.origem.label;
    }
    if (state.editing.destino.tipo === 'external') {
      destinoSelect.value = 'external::';
      destinoExterno.value = state.editing.destino.label;
    }
  }

  syncExternal(origemSelect, origemExterno);
  syncExternal(destinoSelect, destinoExterno);
  syncResp();

  const cancel = el('v-cancel-edit');
  if (cancel) {
    cancel.addEventListener('click', () => {
      state.editing = null;
      renderMain();
    });
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();

    const tipoVinculo = el('v-tipo').value.trim();
    if (!tipoVinculo) {
      toast('Informe o tipo de vínculo.', true);
      return;
    }

    const origem = resolveEntity(origemSelect.value, origemExterno.value, entityMap);
    const destino = resolveEntity(destinoSelect.value, destinoExterno.value, entityMap);

    if (!origem) {
      toast('Informe uma origem válida (selecione um item ou descreva o item externo).', true);
      return;
    }
    if (!destino) {
      toast('Informe um destino válido (selecione um item ou descreva o item externo).', true);
      return;
    }
    if (origem.tipo === destino.tipo && origem.id === destino.id && origem.tipo !== 'external') {
      toast('Origem e destino não podem ser o mesmo item.', true);
      return;
    }

    let responsavelId = null;
    let responsavelNome = '';
    if (respSelect.value === '__free__') {
      responsavelNome = respLivre.value.trim();
      if (!responsavelNome) {
        toast('Informe o nome do responsável ou escolha "Nenhum".', true);
        return;
      }
    } else if (respSelect.value) {
      responsavelId = respSelect.value;
    }

    const payload = {
      demandId: demand.id,
      tipoVinculo,
      origem,
      destino,
      descricao: el('v-descricao').value.trim(),
      responsavelId,
      responsavelNome,
    };

    const submit = el('v-submit');
    submit.disabled = true;
    submit.textContent = state.editing ? 'Salvando...' : 'Criando...';

    try {
      if (state.editing) {
        await api('/api/links/' + encodeURIComponent(state.editing.id), {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        toast('Vínculo atualizado com sucesso.');
      } else {
        await api('/api/links', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        toast('Vínculo criado com sucesso.');
      }
      state.editing = null;
      await loadLinks(demand.id);
      if (state.current) renderMain();
    } catch (error) {
      if (error.status === 401) {
        renderLoginNotice();
        return;
      }
      toast(error.message, true);
      submit.disabled = false;
      submit.textContent = state.editing ? 'Salvar alterações' : 'Criar vínculo';
    }
  });
}

function resolveEntity(selectValue, externalLabel, entityMap) {
  if (!selectValue) return null;

  if (selectValue === 'external::') {
    const label = String(externalLabel || '').trim();
    if (!label) return null;
    return { tipo: 'external', id: 'ext-' + slug(label), label };
  }

  const entry = entityMap.get(selectValue);
  if (!entry) return null;
  return { tipo: entry.tipo, id: entry.id, label: entry.label };
}

function slug(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/* ---------------- links ---------------- */

function linksCardHtml() {
  return `
    <div class="card">
      <div class="card-header">
        <h3>Vínculos deste processo</h3>
        <div class="v-filters" id="v-filters"></div>
      </div>
      <div class="v-link-list" id="v-link-list"></div>
    </div>`;
}

async function loadLinks(demandId) {
  try {
    const body = await api('/api/links?demand_id=' + encodeURIComponent(demandId) + '&limit=500');
    if (!state.current || state.current.id !== demandId) return;
    state.links = body.data || body.links || [];
  } catch (error) {
    if (error.status === 401) {
      state.current = null;
      state.links = [];
      renderLoginNotice();
      return;
    }
    if (!state.current || state.current.id !== demandId) return;
    state.links = [];
    toast(error.message, true);
  }
}

function renderLinks() {
  const list = el('v-link-list');
  if (!list) return;

  if (state.loadingLinks) {
    el('v-filters').innerHTML = '';
    list.innerHTML = '<div class="v-empty"><strong>Carregando vínculos...</strong>Aguarde enquanto buscamos os vínculos deste processo.</div>';
    return;
  }

  const types = [];
  for (const link of state.links) {
    if (!types.includes(link.tipoVinculo)) types.push(link.tipoVinculo);
  }
  if (state.filter !== 'all' && !types.includes(state.filter)) {
    state.filter = 'all';
  }

  renderFilters();

  const links = state.filter === 'all'
    ? state.links
    : state.links.filter((link) => link.tipoVinculo === state.filter);

  if (links.length === 0) {
    list.innerHTML = `
      <div class="v-empty">
        <strong>${state.links.length === 0 ? 'Nenhum vínculo cadastrado' : 'Nenhum vínculo neste filtro'}</strong>
        ${state.links.length === 0
          ? 'Use o formulário acima para ligar uma decisão, um processo apensado, uma parte ou um responsável.'
          : 'Selecione outro tipo de vínculo ou crie um novo.'}
      </div>`;
    return;
  }

  list.innerHTML = links.map(linkHtml).join('');
}

function renderFilters() {
  const box = el('v-filters');
  if (!box) return;

  const types = [];
  for (const link of state.links) {
    if (!types.includes(link.tipoVinculo)) types.push(link.tipoVinculo);
  }
  types.sort((a, b) => a.localeCompare(b));

  const pills = [`<button type="button" class="v-filter${state.filter === 'all' ? ' active' : ''}" data-filter="all">Todos (${state.links.length})</button>`];
  for (const tipo of types) {
    const count = state.links.filter((link) => link.tipoVinculo === tipo).length;
    pills.push(`<button type="button" class="v-filter${state.filter === tipo ? ' active' : ''}" data-filter="${escapeHtml(tipo)}">${escapeHtml(tipo)} (${count})</button>`);
  }

  box.innerHTML = pills.join('');

  box.querySelectorAll('.v-filter').forEach((button) => {
    button.addEventListener('click', () => {
      state.filter = button.getAttribute('data-filter');
      renderLinks();
    });
  });
}

function linkHtml(link) {
  const origem = link.origem || {};
  const destino = link.destino || {};
  const origemClass = origem.tipo === 'external' ? ' is-external' : '';
  const destinoClass = destino.tipo === 'external' ? ' is-external' : '';

  return `
    <div class="v-link">
      <div class="v-link-top">
        <span class="v-link-type">${escapeHtml(link.tipoVinculo || 'Vínculo')}</span>
        <span class="v-link-date">Criado em ${escapeHtml(fmtDate(link.createdAt))}</span>
      </div>

      <div class="v-link-flow">
        <span class="v-entity${origemClass}">${escapeHtml(origem.label || '—')}</span>
        <span class="v-arrow">→</span>
        <span class="v-entity${destinoClass}">${escapeHtml(destino.label || '—')}</span>
      </div>

      ${link.descricao ? `<div class="v-link-desc">${escapeHtml(link.descricao)}</div>` : ''}

      <div class="v-link-foot">
        <span class="v-resp">${link.responsavelNome ? '👤 ' + escapeHtml(link.responsavelNome) : 'Sem responsável definido'}</span>
        ${state.canEdit ? `
        <div class="v-link-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${escapeHtml(link.id)}">Editar</button>
          <button type="button" class="btn btn-danger btn-sm" data-action="delete" data-id="${escapeHtml(link.id)}">Excluir</button>
        </div>` : ''}
      </div>
    </div>`;
}

/* ---------------- events ---------------- */

el('v-search').addEventListener('input', (event) => {
  state.search = event.target.value;
  renderSidebar();
});

async function selectDemand(demand, options) {
  const opts = options || {};
  state.current = demand;
  state.editing = null;
  state.filter = 'all';
  state.links = [];
  state.loadingLinks = true;

  if (opts.updateUrl !== false) syncDemandParam(demand.id);

  renderSidebar();
  renderMain();

  if (EMBED && window.innerWidth <= 980) {
    const content = el('v-content');
    if (content) content.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  await loadLinks(demand.id);
  state.loadingLinks = false;

  if (state.current && state.current.id === demand.id) {
    if (el('v-link-list')) renderLinks();
    else renderMain();
  }
}

function syncDemandParam(id) {
  try {
    const params = new URLSearchParams(window.location.search);
    if (id) params.set('demand', id);
    else params.delete('demand');
    const query = params.toString();
    history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
  } catch {
    /* histórico indisponível */
  }
}

el('v-demand-list').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-demand-id]');
  if (!button) return;

  const id = button.getAttribute('data-demand-id');
  const demand = state.demands.find((item) => item.id === id);
  if (!demand) return;

  await selectDemand(demand);
});

el('v-content').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || !state.canEdit) return;

  const id = button.getAttribute('data-id');
  const action = button.getAttribute('data-action');
  const link = state.links.find((item) => item.id === id);
  if (!link) return;

  if (action === 'edit') {
    state.editing = link;
    renderMain();
    const card = el('v-form-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  if (action === 'delete') {
    const ok = window.confirm('Excluir este vínculo? Esta ação não pode ser desfeita.');
    if (!ok) return;

    try {
      await api('/api/links/' + encodeURIComponent(id), { method: 'DELETE' });
      toast('Vínculo excluído.');
      if (state.current) {
        await loadLinks(state.current.id);
        if (state.current) renderMain();
      }
    } catch (error) {
      if (error.status === 401) {
        renderLoginNotice();
        return;
      }
      toast(error.message, true);
    }
  }
});

boot();
