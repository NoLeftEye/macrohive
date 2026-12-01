function mountLogic(section, state, { showError, exportLogics }) {
  const controller = new AbortController();
  const { signal } = controller;
  let mounted = true;
  section.className = 'logic-workspace';
  section.innerHTML = `
    <aside class="logic-sidebar">
      <h1>Lógicas</h1>
      <p class="hint">Planos disponibles durante esta sesión.</p>
      <div class="logic-actions">
        <button type="button" data-action="create">Nueva lógica</button>
        <button type="button" data-action="import" class="secondary">Importar</button>
        <button type="button" data-action="export-document" class="secondary">Exportar documento</button>
      </div>
      <div id="logic-list" class="logic-list" aria-label="Lógicas del proyecto"></div>
    </aside>
    <div id="logic-editor" class="logic-editor"></div>`;

  const list = section.querySelector('#logic-list');
  const editor = section.querySelector('#logic-editor');
  const selected = () => state.logics[state.selectedLogic];

  function node(tag, className = '', text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function action(label, actionName, index, className = 'secondary') {
    const button = node('button', className, label);
    button.type = 'button';
    button.dataset.action = actionName;
    if (index !== undefined) button.dataset.index = index;
    return button;
  }

  function field(label, control) {
    const wrapper = node('label', 'logic-field');
    wrapper.append(node('span', '', label), control);
    return wrapper;
  }

  function select(kind, index, fieldName, value, options, label) {
    const control = node('select');
    control.dataset.kind = kind;
    control.dataset.index = index;
    control.dataset.field = fieldName;
    control.setAttribute('aria-label', label);
    if (!options.some(([option]) => option === value)) {
      options = [[value, `${value || '(vacío)'} (no disponible)`], ...options];
    }
    for (const [option, text] of options) {
      const element = node('option', '', text);
      element.value = option;
      control.append(element);
    }
    control.value = value;
    return control;
  }

  function input(kind, index, fieldName, value, label) {
    const control = node('input');
    control.type = 'text';
    control.value = value;
    control.dataset.kind = kind;
    if (index !== undefined) control.dataset.index = index;
    control.dataset.field = fieldName;
    control.setAttribute('aria-label', label);
    return control;
  }

  function renderList() {
    list.replaceChildren();
    if (!state.logics.length) list.append(node('p', 'hint', 'Aún no hay lógicas.'));
    state.logics.forEach((logic, index) => {
      const button = action(logic.name || 'Sin nombre', 'select', index, 'logic-list-item');
      if (index === state.selectedLogic) button.classList.add('active');
      if (LogicModel.incompatibilities(logic, state.sheets).length) {
        button.append(node('span', 'logic-list-warning', ' • Incompatible'));
      }
      list.append(button);
    });
    section.querySelector('[data-action="export-document"]').disabled = !state.logics.length;
  }

  function renderReference(kind, item, index, row, needsColumn = true) {
    const sheets = state.sheets.map((sheet) => [sheet.name, sheet.name]);
    row.append(field('Hoja', select(kind, index, 'sheet', item.sheet, sheets, 'Hoja')));
    if (needsColumn) {
      const sheet = state.sheets.find((candidate) => candidate.name === item.sheet);
      const columns = sheet ? sheet.headers.map((header) => [header, header]) : [];
      row.append(field('Columna', select(kind, index, 'column', item.column, columns, 'Columna')));
      const reference = node('span', 'logic-reference', LogicModel.formatReference(item));
      reference.title = reference.textContent;
      row.append(reference);
    }
  }

  function renderRows(container, kind, items) {
    if (!items.length) container.append(node('p', 'hint', 'Ninguna definida.'));
    items.forEach((item, index) => {
      const row = node('div', 'logic-row');
      if (kind === 'conditions') {
        if (index === 0) row.append(node('span', 'logic-if', 'Si'));
        else row.append(field('Conector', select(kind, index, 'join', item.join,
          [['AND', 'Y'], ['OR', 'O']], 'Conector lógico')));
      }
      if (kind === 'measures') {
        row.append(field('Medida', select(kind, index, 'operation', item.operation,
          [['count', 'Conteo de filas'], ['sum', 'Suma'], ['average', 'Promedio'],
            ['min', 'Mínimo'], ['max', 'Máximo']], 'Medida')));
      }
      renderReference(kind, item, index, row, kind !== 'measures' || item.operation !== 'count');
      if (kind === 'conditions') {
        row.append(field('Operador', select(kind, index, 'operator', item.operator,
          LogicModel.OPERATORS.map((operator) => [operator, operator]), 'Operador')));
        row.append(field('Valor', input(kind, index, 'value', item.value, 'Valor de la condición')));
      }
      const remove = action('Quitar', 'remove-' + kind, index);
      remove.setAttribute('aria-label', `Quitar ${kind === 'groups' ? 'agrupación' : kind === 'measures' ? 'medida' : 'condición'} ${index + 1}`);
      row.append(remove);
      container.append(row);
    });
  }

  function renderEditor() {
    editor.replaceChildren();
    const logic = selected();
    if (!logic) {
      editor.className = 'logic-editor empty';
      editor.append(node('p', 'hint', 'Crea o importa una lógica para comenzar.'));
      return;
    }
    editor.className = 'logic-editor';
    const header = node('div', 'logic-header');
    header.append(field('Nombre de la lógica', input('logic', undefined, 'name', logic.name, 'Nombre de la lógica')));
    header.append(action('Exportar lógica', 'export-one'), action('Eliminar lógica', 'delete'));
    const problems = LogicModel.incompatibilities(logic, state.sheets);
    const status = node('p', problems.length ? 'logic-compatibility incompatible' : 'logic-compatibility',
      problems.length ? 'Incompatible con el Excel actual: ' + problems.join(' ') :
        state.sheets.length ? 'Referencias compatibles con el Excel actual.' : 'Importa un Excel para configurar y comprobar referencias.');
    header.append(status);

    const groups = node('section', 'logic-panel');
    groups.append(node('h2', '', 'Agrupaciones y medidas'));
    groups.append(node('p', 'hint', 'Agrupa por los valores únicos de las columnas seleccionadas.'));
    const groupRows = node('div', 'logic-rows');
    renderRows(groupRows, 'groups', logic.groups);
    groups.append(groupRows);
    const addGroup = action('Agregar agrupación', 'add-groups');
    addGroup.disabled = !state.sheets.length;
    groups.append(addGroup, node('h3', '', 'Medidas'));
    const measureRows = node('div', 'logic-rows');
    renderRows(measureRows, 'measures', logic.measures);
    groups.append(measureRows);
    const addMeasure = action('Agregar medida', 'add-measures');
    addMeasure.disabled = !state.sheets.length;
    groups.append(addMeasure);

    const conditions = node('section', 'logic-panel');
    conditions.append(node('h2', '', 'Condiciones'));
    conditions.append(node('p', 'hint', 'Y tiene precedencia sobre O. Los valores se guardan literalmente; su interpretación se definirá en Análisis.'));
    const conditionRows = node('div', 'logic-rows');
    renderRows(conditionRows, 'conditions', logic.conditions);
    conditions.append(conditionRows);
    const addCondition = action('Agregar condición', 'add-conditions');
    addCondition.disabled = !state.sheets.length;
    conditions.append(addCondition);
    editor.append(header, groups, conditions);
  }

  function render() {
    renderList();
    renderEditor();
  }

  section.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !section.contains(button)) return;
    const { action: command, index } = button.dataset;
    const logic = selected();
    try {
      if (command === 'create') {
        state.logics.push({ name: `Lógica ${state.logics.length + 1}`, groups: [], measures: [], conditions: [] });
        state.selectedLogic = state.logics.length - 1;
      } else if (command === 'select') {
        state.selectedLogic = Number(index);
      } else if (command === 'delete' && logic) {
        if (!window.confirm(`¿Eliminar la lógica "${logic.name}"?`)) return;
        state.logics.splice(state.selectedLogic, 1);
        state.selectedLogic = Math.min(state.selectedLogic, state.logics.length - 1);
      } else if (command === 'import') {
        const text = await window.api.importLogics();
        if (text === null) return;
        const imported = LogicModel.parseDocument(text);
        if (!imported.length) throw new Error('El documento no contiene lógicas.');
        state.selectedLogic = state.logics.length;
        state.logics.push(...imported);
      } else if (command === 'export-one' && logic) {
        await exportLogics([logic], 'logic');
      } else if (command === 'export-document') {
        await exportLogics(state.logics, 'document');
      } else if (command.startsWith('add-') && logic && state.sheets.length) {
        const kind = command.slice(4);
        const sheet = state.sheets[0];
        const reference = { sheet: sheet.name, column: sheet.headers[0] };
        if (kind === 'groups') logic.groups.push(reference);
        if (kind === 'measures') logic.measures.push({ operation: 'count', sheet: sheet.name, column: '' });
        if (kind === 'conditions') logic.conditions.push({ ...reference, operator: '=', value: '', join: 'AND' });
      } else if (command.startsWith('remove-') && logic) {
        const kind = command.slice(7);
        if (['groups', 'measures', 'conditions'].includes(kind)) logic[kind].splice(Number(index), 1);
      }
      if (mounted) render();
    } catch (error) {
      showError(error.message);
    }
  }, { signal });

  section.addEventListener('input', (event) => {
    const control = event.target;
    if (!(control instanceof HTMLInputElement)) return;
    const logic = selected();
    if (!logic) return;
    const { kind, index, field: key } = control.dataset;
    if (kind === 'logic' && key === 'name') {
      logic.name = control.value;
      renderList();
    } else if (kind === 'conditions' && key === 'value') {
      logic.conditions[Number(index)].value = control.value;
    }
  }, { signal });

  section.addEventListener('change', (event) => {
    const control = event.target;
    if (!(control instanceof HTMLSelectElement)) return;
    const logic = selected();
    const { kind, index, field: key } = control.dataset;
    if (!logic || !['groups', 'measures', 'conditions'].includes(kind)) return;
    const item = logic[kind][Number(index)];
    item[key] = control.value;
    if (key === 'sheet' || (kind === 'measures' && key === 'operation')) {
      const sheet = state.sheets.find((candidate) => candidate.name === item.sheet);
      if (kind === 'measures' && item.operation === 'count') item.column = '';
      else if (sheet && !sheet.headers.includes(item.column)) item.column = sheet.headers[0];
    }
    render();
  }, { signal });

  render();
  return () => { mounted = false; controller.abort(); };
}
