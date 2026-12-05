function mountTyping(section, state, showError, onApplied) {
  const controller = new AbortController();
  const { signal } = controller;
  const names = { text: 'Texto', number: 'Número', date: 'Fecha', boolean: 'Booleano' };
  const currentNames = { string: 'Texto', number: 'Número', boolean: 'Booleano', mixed: 'Mixto', empty: 'Sin datos' };
  let active = true;
  let sheetIndex = state.current;
  let selected = -1;
  let profile = null;
  let busy = false;
  let requestId = 0;
  let warningTarget = null;
  section.className = 'typing-workspace';
  section.innerHTML = `
    <div class="typing-content">
      <h1 class="typing-title">Tipado de datos</h1>
      <div class="typing-toolbar" role="toolbar" aria-label="Acciones de tipado">
        <label class="typing-sheet-field">Hoja <select class="typing-sheet" aria-label="Hoja"></select></label>
        <div class="typing-actions">
          <button type="button" class="secondary" data-action="import-typing"><span class="codicon codicon-arrow-down" aria-hidden="true"></span> Importar</button>
          <button type="button" class="secondary" data-action="export-typing"><span class="codicon codicon-export" aria-hidden="true"></span> Exportar</button>
        </div>
      </div>
      <p class="typing-description">El tipado es reversible y se aplica únicamente cuando todos los valores son compatibles.</p>
      <p class="typing-status" role="status"></p>
      <div class="typing-grid"></div>
    </div>
    <aside class="typing-sidebar" aria-label="Usos de la columna"><h2>Usos de la columna</h2><div class="typing-uses"></div></aside>
    <div id="typing-incompatible-tooltip" class="typing-tooltip" role="tooltip" hidden></div>`;
  const sheetControl = section.querySelector('.typing-sheet');
  const sheetField = section.querySelector('.typing-sheet-field');
  const importButton = section.querySelector('[data-action="import-typing"]');
  const exportButton = section.querySelector('[data-action="export-typing"]');
  const status = section.querySelector('.typing-status');
  const grid = section.querySelector('.typing-grid');
  const uses = section.querySelector('.typing-uses');
  const tooltip = section.querySelector('.typing-tooltip');

  function setControls() {
    sheetControl.disabled = busy || !state.sheets.length;
    importButton.disabled = exportButton.disabled = busy || !profile;
  }

  function node(tag, text, className = '') {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function references(header) {
    const sheet = state.sheets[sheetIndex].name;
    const result = { groups: [], measures: [], conditions: [] };
    for (const logic of state.logics) {
      for (const kind of Object.keys(result)) {
        for (const item of logic[kind]) {
          if (item.sheet === sheet && item.column === header) result[kind].push({ logic: logic.name, item });
        }
      }
    }
    return result;
  }

  function renderUses() {
    uses.replaceChildren();
    if (selected < 0 || !profile) {
      uses.append(node('p', 'Selecciona una columna para ver sus usos.'));
      return;
    }
    const header = profile.columns[selected].header;
    const refs = references(header);
    uses.append(node('h3', header));
    const labels = { groups: 'Agrupaciones', measures: 'Medidas', conditions: 'Filtros' };
    const operations = { sum: 'Suma', average: 'Promedio', min: 'Mínimo', max: 'Máximo' };
    for (const kind of Object.keys(refs)) {
      uses.append(node('h4', `${labels[kind]} (${refs[kind].length})`));
      if (!refs[kind].length) {
        uses.append(node('p', 'Sin usos.'));
        continue;
      }
      const list = node('ul');
      for (const { logic, item } of refs[kind]) {
        const detail = kind === 'groups' ? 'Valores únicos' : kind === 'measures'
          ? operations[item.operation] : `${item.join} ${item.operator} ${JSON.stringify(item.value)}`;
        list.append(node('li', `${logic}: ${detail}`));
      }
      uses.append(list);
    }
  }

  function selectColumn(index) {
    selected = index;
    grid.querySelectorAll('tbody tr').forEach((row, rowIndex) => {
      row.classList.toggle('typing-selected', rowIndex === selected);
      row.setAttribute('aria-selected', String(rowIndex === selected));
    });
    renderUses();
  }

  function showWarning(button, rejected) {
    warningTarget = button;
    tooltip.replaceChildren(node('strong', 'Tipado incompatible'));
    const list = node('ul');
    for (const [type, examples] of rejected) {
      list.append(node('li', `${names[type]}: ${examples.map((example) =>
        `fila ${example.row}: ${JSON.stringify(example.value)}`).join('; ')}`));
    }
    tooltip.append(list);
    tooltip.hidden = false;
    const rect = button.getBoundingClientRect();
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - tooltip.offsetWidth - 8));
    const below = rect.bottom;
    const top = below + tooltip.offsetHeight <= window.innerHeight - 8
      ? below : Math.max(8, rect.top - tooltip.offsetHeight);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  function render() {
    tooltip.hidden = true;
    grid.replaceChildren();
    renderUses();
    if (!profile) return;
    const table = node('table', undefined, 'logic-table typing-table');
    const head = node('thead');
    const heading = node('tr');
    for (const label of ['Columna', 'Tipo actual', 'Cambio de tipo', 'Avisos', 'Agrupaciones', 'Medidas', 'Filtros']) {
      heading.append(node('th', label));
    }
    head.append(heading);
    const body = node('tbody');
    profile.columns.forEach((column, index) => {
      const row = node('tr');
      row.classList.toggle('typing-selected', selected === index);
      row.setAttribute('aria-selected', String(selected === index));
      row.tabIndex = 0;
      row.setAttribute('aria-label', `Columna ${column.header}`);
      row.addEventListener('click', (event) => {
        if (event.target.closest('select, button, details')) return;
        selectColumn(index);
      }, { signal });
      row.addEventListener('keydown', (event) => {
        if (event.target === row && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          selectColumn(index);
        }
      }, { signal });
      const explicit = state.sheets[sheetIndex].columnTypes[index];
      row.append(node('td', state.sheets[sheetIndex].calculated?.[index] ? `ƒx ${column.header}` : column.header));
      row.append(node('td', explicit ? `${names[explicit]} (explícito)` : `${currentNames[column.current] || 'Desconocido'} (original)`));
      const choice = node('td');
      const select = node('select');
      select.setAttribute('aria-label', `Cambiar tipo de ${column.header}`);
      const placeholder = node('option', 'Cambiar tipo…');
      placeholder.value = '';
      select.append(placeholder);
      for (const type of column.compatible.filter((type) => type !== explicit)) {
        const option = node('option', names[type]);
        option.value = type;
        select.append(option);
      }
      select.disabled = busy || column.locked || select.options.length === 1;
      select.addEventListener('click', (event) => event.stopPropagation(), { signal });
      select.addEventListener('change', () => { if (select.value) apply(index, select.value); }, { signal });
      choice.append(select);
      if (explicit) {
        const reset = node('button', 'Volver a Original', 'secondary typing-reset');
        reset.type = 'button';
        reset.disabled = busy || column.locked;
        reset.addEventListener('click', (event) => { event.stopPropagation(); apply(index, null); }, { signal });
        choice.append(reset);
      }
      row.append(choice);
      const warning = node('td', undefined, 'typing-warning-cell');
      const rejected = Object.entries(column.errors).filter(([, examples]) => examples.length);
      if (rejected.length) {
        const button = node('button', undefined, 'typing-warning');
        button.type = 'button';
        button.setAttribute('aria-label', `Tipado incompatible en ${column.header}`);
        button.setAttribute('aria-describedby', 'typing-incompatible-tooltip');
        const icon = node('span', undefined, 'codicon codicon-circle-filled');
        icon.setAttribute('aria-hidden', 'true');
        button.append(icon);
        button.addEventListener('mouseenter', () => showWarning(button, rejected), { signal });
        button.addEventListener('focus', () => showWarning(button, rejected), { signal });
        button.addEventListener('mouseleave', (event) => {
          if (document.activeElement !== button && !tooltip.contains(event.relatedTarget)) tooltip.hidden = true;
        }, { signal });
        button.addEventListener('blur', () => { tooltip.hidden = true; }, { signal });
        warning.append(button);
      }
      row.append(warning);
      const refs = references(column.header);
      for (const kind of ['groups', 'measures', 'conditions']) row.append(node('td', String(refs[kind].length)));
      body.append(row);
    });
    table.append(head, body);
    grid.append(table);
  }

  async function load() {
    const id = ++requestId;
    profile = null;
    selected = -1;
    setControls();
    render();
    if (!state.sheets.length) {
      status.textContent = 'Aún no hay datos cargados.';
      sheetControl.disabled = true;
      return;
    }
    status.textContent = 'Analizando compatibilidad…';
    try {
      const result = await window.api.getTypingProfile(sheetIndex);
      if (!active || id !== requestId) return;
      profile = result;
      status.textContent = '';
      setControls();
      render();
    } catch (error) {
      if (active && id === requestId) {
        status.textContent = 'No se pudo analizar el tipado.';
        showError(error.message);
      }
    }
  }

  async function apply(index, type) {
    if (busy || !profile) return;
    busy = true;
    selected = index;
    const targetSheet = sheetIndex;
    const revision = profile.revision;
    setControls();
    status.textContent = 'Aplicando tipado…';
    render();
    try {
      const result = await window.api.applyColumnType(targetSheet, index, type, revision);
      state.sheets = result.sheets;
      state.dataSorts = [];
      onApplied();
      if (active) {
        profile.revision = result.revision;
        status.textContent = 'Tipado actualizado.';
      }
    } catch (error) {
      if (active) status.textContent = 'No se pudo aplicar el tipado.';
      showError(error.message);
    } finally {
      busy = false;
      if (active) {
        setControls();
        render();
      }
    }
  }

  async function transfer(action) {
    if (busy || !profile) return;
    busy = true;
    setControls();
    status.textContent = action === 'import' ? 'Importando tipado…' : 'Exportando tipado…';
    render();
    try {
      if (action === 'export') {
        const saved = await window.api.exportTyping();
        if (active) status.textContent = saved ? 'Tipado exportado.' : '';
      } else {
        const result = await window.api.importTyping(profile.revision);
        if (result) {
          state.sheets = result.sheets;
          state.dataSorts = [];
          onApplied();
          if (active) {
            await load();
            if (profile) status.textContent = 'Tipado importado.';
          }
        } else if (active) status.textContent = '';
      }
    } catch (error) {
      if (active) status.textContent = 'No se pudo completar la operación de tipado.';
      showError(error.message);
    } finally {
      busy = false;
      if (active) {
        setControls();
        render();
      }
    }
  }

  state.sheets.forEach((sheet, index) => {
    const option = node('option', sheet.name);
    option.value = index;
    sheetControl.append(option);
  });
  sheetControl.value = String(sheetIndex);
  sheetField.hidden = state.sheets.length < 2;
  importButton.addEventListener('click', () => transfer('import'), { signal });
  exportButton.addEventListener('click', () => transfer('export'), { signal });
  tooltip.addEventListener('mouseleave', (event) => {
    if (document.activeElement !== warningTarget && event.relatedTarget !== warningTarget) tooltip.hidden = true;
  }, { signal });
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') tooltip.hidden = true;
  }, { signal });
  section.addEventListener('scroll', () => { tooltip.hidden = true; }, { capture: true, signal });
  window.addEventListener('resize', () => { tooltip.hidden = true; }, { signal });
  sheetControl.addEventListener('change', () => {
    sheetIndex = Number(sheetControl.value);
    state.current = sheetIndex;
    load();
  }, { signal });
  load();
  return () => { active = false; requestId++; controller.abort(); };
}
