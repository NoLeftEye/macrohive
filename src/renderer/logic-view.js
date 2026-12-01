function mountLogic(section, state, { showError, exportLogics }) {
  const controller = new AbortController();
  const { signal } = controller;
  let mounted = true;
  let treeExpanded = true;
  let draft = null;
  let returnFocus = null;
  section.className = 'logic-workspace';
  section.innerHTML = `
    <aside class="logic-sidebar">
      <div class="logic-sidebar-heading"><h1>Lógicas</h1>
        <div class="logic-actions" role="toolbar" aria-label="Acciones de lógicas">
          <button type="button" class="icon-button" data-action="create" aria-label="Nueva lógica">
            <span class="codicon codicon-new-file" aria-hidden="true"></span><span class="tooltip" role="tooltip">Nueva lógica</span>
          </button>
          <button type="button" class="icon-button" data-action="import" aria-label="Importar">
            <span class="codicon codicon-arrow-down" aria-hidden="true"></span><span class="tooltip" role="tooltip">Importar</span>
          </button>
          <button type="button" class="icon-button" data-action="export-document" aria-label="Exportar documento">
            <span class="codicon codicon-export" aria-hidden="true"></span><span class="tooltip" role="tooltip">Exportar documento</span>
          </button>
        </div>
      </div>
      <div id="logic-list" class="logic-list" role="tree" aria-label="Lógicas del proyecto"></div>
    </aside>
    <div id="logic-editor" class="logic-editor"></div>
    <dialog id="logic-dialog" class="logic-dialog" aria-labelledby="logic-dialog-title"></dialog>`;

  const list = section.querySelector('#logic-list');
  const editor = section.querySelector('#logic-editor');
  const dialog = section.querySelector('#logic-dialog');
  const selected = () => state.logics[state.selectedLogic];
  const measureNames = { count: 'Conteo de filas', sum: 'Suma', average: 'Promedio', min: 'Mínimo', max: 'Máximo' };
  const kindNames = { groups: 'agrupación', measures: 'medida', conditions: 'filtro' };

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

  function iconAction(label, icon, command, index) {
    const button = action('', command, index, 'icon-button');
    button.setAttribute('aria-label', label);
    button.title = label;
    const glyph = node('span', `codicon codicon-${icon}`);
    glyph.setAttribute('aria-hidden', 'true');
    const tooltip = node('span', 'tooltip', label);
    tooltip.setAttribute('role', 'tooltip');
    button.append(glyph, tooltip);
    return button;
  }

  function field(label, control) {
    const wrapper = node('label', 'logic-field');
    wrapper.append(node('span', '', label), control);
    return wrapper;
  }

  function select(fieldName, value, options, label) {
    const control = node('select');
    control.dataset.field = fieldName;
    control.setAttribute('aria-label', label);
    setOptions(control, value, options);
    return control;
  }

  function setOptions(control, value, options) {
    control.replaceChildren();
    if (!options.some(([option]) => option === value)) {
      options = [[value, `${value || '(vacío)'} (no disponible)`], ...options];
    }
    for (const [option, text] of options) {
      const element = node('option', '', text);
      element.value = option;
      control.append(element);
    }
    control.value = value;
  }

  function input(fieldName, value, label) {
    const control = node('input');
    control.type = 'text';
    control.value = value;
    control.dataset.field = fieldName;
    control.setAttribute('aria-label', label);
    return control;
  }

  function renderList() {
    list.replaceChildren();
    const root = action('', 'toggle-tree', undefined, 'logic-tree-root');
    root.setAttribute('role', 'treeitem');
    root.setAttribute('aria-expanded', String(treeExpanded));
    const chevron = node('span', `codicon codicon-chevron-${treeExpanded ? 'down' : 'right'}`);
    const folder = node('span', `codicon codicon-folder${treeExpanded ? '-opened' : ''}`);
    chevron.setAttribute('aria-hidden', 'true');
    folder.setAttribute('aria-hidden', 'true');
    root.append(chevron, folder, node('span', '', 'Proyecto'));
    list.append(root);
    if (treeExpanded) {
      const children = node('div', 'logic-tree-children');
      children.setAttribute('role', 'group');
      if (!state.logics.length) children.append(node('p', 'logic-tree-empty', 'Aún no hay lógicas.'));
      state.logics.forEach((logic, index) => {
        const button = action('', 'select', index, 'logic-list-item');
        button.setAttribute('role', 'treeitem');
        button.setAttribute('aria-selected', String(index === state.selectedLogic));
        if (index === state.selectedLogic) button.classList.add('active');
        const icon = node('span', 'codicon codicon-file-code');
        icon.setAttribute('aria-hidden', 'true');
        button.append(icon, node('span', 'logic-tree-name', logic.name || 'Sin nombre'));
        if (LogicModel.incompatibilities(logic, state.sheets).length) {
          button.append(node('span', 'logic-list-warning', 'Incompatible'));
        }
        children.append(button);
      });
      list.append(children);
    }
    section.querySelector('[data-action="export-document"]').disabled = !state.logics.length;
  }

  function grid(headers, rows, emptyMessage) {
    const container = node('div', 'logic-grid');
    const table = node('table', 'logic-table');
    const head = node('thead');
    const header = node('tr');
    headers.forEach((name) => {
      const cell = node('th', '', name);
      cell.scope = 'col';
      header.append(cell);
    });
    head.append(header);
    const body = node('tbody');
    if (!rows.length) {
      const row = node('tr');
      const cell = node('td', 'logic-grid-empty', emptyMessage);
      cell.colSpan = headers.length;
      row.append(cell);
      body.append(row);
    }
    rows.forEach(({ values, kind, index }) => {
      const row = node('tr');
      values.forEach((value) => {
        const cell = node('td', '', value);
        cell.title = value;
        row.append(cell);
      });
      const actions = node('td', 'logic-grid-actions');
      actions.append(iconAction(`Editar ${kindNames[kind]} ${index + 1}`, 'edit', `edit-${kind}`, index));
      actions.append(iconAction(`Quitar ${kindNames[kind]} ${index + 1}`, 'trash', `remove-${kind}`, index));
      row.append(actions);
      body.append(row);
    });
    table.append(head, body);
    container.append(table);
    return container;
  }

  function panelToolbar(title, buttons) {
    const toolbar = node('div', 'logic-panel-toolbar');
    const heading = node('h2', '', title);
    toolbar.append(heading);
    const actions = node('div', 'logic-panel-actions');
    actions.setAttribute('role', 'toolbar');
    actions.setAttribute('aria-label', `Acciones de ${title.toLowerCase()}`);
    for (const [label, command] of buttons) {
      const button = action(label, command);
      button.disabled = !state.sheets.length;
      actions.append(button);
    }
    toolbar.append(actions);
    return toolbar;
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
    header.append(field('Nombre de la lógica', input('name', logic.name, 'Nombre de la lógica')));
    header.append(action('Exportar lógica', 'export-one'), action('Eliminar lógica', 'delete'));
    const problems = LogicModel.incompatibilities(logic, state.sheets);
    header.append(node('p', problems.length ? 'logic-compatibility incompatible' : 'logic-compatibility',
      problems.length ? 'Incompatible con el Excel actual: ' + problems.join(' ') :
        state.sheets.length ? 'Referencias compatibles con el Excel actual.' : 'Importa un Excel para configurar y comprobar referencias.'));

    const groups = node('section', 'logic-panel');
    groups.append(panelToolbar('Agrupaciones y medidas', [
      ['Agregar grupo', 'add-groups'], ['Agregar medida', 'add-measures'],
    ]));
    const groupRows = logic.groups.map((item, index) => ({
      kind: 'groups', index, values: ['Agrupación', 'Valores únicos', item.sheet, item.column],
    }));
    const measureRows = logic.measures.map((item, index) => ({
      kind: 'measures', index, values: ['Medida', measureNames[item.operation], item.sheet, item.column || '—'],
    }));
    groups.append(grid(['Tipo', 'Operación', 'Hoja', 'Columna', 'Acciones'], [...groupRows, ...measureRows], 'Sin agrupaciones ni medidas.'));

    const conditions = node('section', 'logic-panel');
    conditions.append(panelToolbar('Filtros', [['Agregar filtro', 'add-conditions']]));
    const conditionRows = logic.conditions.map((item, index) => ({
      kind: 'conditions', index, values: [
        index === 0 ? 'Si' : item.join === 'AND' ? 'Y' : 'O',
        LogicModel.formatReference(item), item.operator, JSON.stringify(item.value),
      ],
    }));
    conditions.append(grid(['Conector', 'Referencia', 'Operador', 'Valor', 'Acciones'], conditionRows, 'Sin filtros.'));
    editor.append(header, groups, conditions);
  }

  function render() {
    renderList();
    renderEditor();
  }

  function formula(kind, item) {
    if (kind === 'groups') return `AGRUPAR POR ${LogicModel.formatReference(item)}`;
    if (kind === 'measures') {
      if (item.operation === 'count') return `CONTAR FILAS EN [${JSON.stringify(item.sheet)}]`;
      return `${measureNames[item.operation].toUpperCase()}(${LogicModel.formatReference(item)})`;
    }
    return `${LogicModel.formatReference(item)} ${item.operator} ${JSON.stringify(item.value)}`;
  }

  function fullConditionFormula() {
    const conditions = selected().conditions.slice();
    if (draft.index === null) conditions.push(draft.item);
    else conditions[draft.index] = draft.item;
    const groups = [];
    conditions.forEach((condition, index) => {
      if (index === 0 || condition.join === 'OR') groups.push([]);
      groups[groups.length - 1].push(formula('conditions', condition));
    });
    return groups.map((group) => group.length > 1 ? `(${group.join(' Y ')})` : group[0]).join(' O ');
  }

  function updateFormula() {
    dialog.querySelector('#logic-formula').textContent = formula(draft.kind, draft.item);
    if (draft.kind === 'conditions') dialog.querySelector('#logic-full-formula').textContent = fullConditionFormula();
  }

  function updateColumn(chooseDefault = false) {
    const item = draft.item;
    const sheet = state.sheets.find((candidate) => candidate.name === item.sheet);
    const columnField = dialog.querySelector('#logic-column-field');
    if (!columnField) return;
    const count = draft.kind === 'measures' && item.operation === 'count';
    columnField.hidden = count;
    if (count) item.column = '';
    else if (chooseDefault && sheet && !sheet.headers.includes(item.column)) item.column = sheet.headers[0];
    const columns = sheet ? sheet.headers.map((header) => [header, header]) : [];
    setOptions(columnField.querySelector('select'), item.column, columns);
  }

  function openDialog(kind, index, trigger) {
    const logic = selected();
    const sheet = state.sheets[0];
    const existing = index === null ? null : logic[kind][index];
    let item;
    if (existing) item = { ...existing };
    else if (kind === 'groups') item = { sheet: sheet.name, column: sheet.headers[0] };
    else if (kind === 'measures') item = { operation: 'count', sheet: sheet.name, column: '' };
    else item = { sheet: sheet.name, column: sheet.headers[0], operator: '=', value: '', join: 'AND' };
    draft = { kind, index, item };
    returnFocus = trigger;
    dialog.replaceChildren();
    const form = node('form', 'logic-dialog-form');
    const heading = node('h2', '', `${existing ? 'Editar' : 'Crear'} ${kindNames[kind]}`);
    heading.id = 'logic-dialog-title';
    form.append(heading);
    if (kind === 'conditions' && (index === null ? logic.conditions.length > 0 : index > 0)) {
      form.append(field('Conector', select('join', item.join, [['AND', 'Y'], ['OR', 'O']], 'Conector lógico')));
    }
    if (kind === 'measures') {
      form.append(field('Medida', select('operation', item.operation,
        Object.entries(measureNames), 'Medida')));
    }
    form.append(field('Hoja', select('sheet', item.sheet,
      state.sheets.map((candidate) => [candidate.name, candidate.name]), 'Hoja')));
    const columnField = field('Columna', select('column', item.column, [], 'Columna'));
    columnField.id = 'logic-column-field';
    form.append(columnField);
    if (kind === 'conditions') {
      form.append(field('Operador', select('operator', item.operator,
        LogicModel.OPERATORS.map((operator) => [operator, operator]), 'Operador')));
      form.append(field('Valor', input('value', item.value, 'Valor de la condición')));
      form.append(node('p', 'hint', 'Y tiene precedencia sobre O. El valor se conserva literalmente.'));
    }
    const summary = node('div', 'logic-formula');
    summary.append(node('strong', '', 'Expresión'), node('code', '', ''));
    summary.querySelector('code').id = 'logic-formula';
    if (kind === 'conditions') {
      summary.append(node('strong', '', 'Expresión completa'), node('code', '', ''));
      summary.lastChild.id = 'logic-full-formula';
    }
    form.append(summary);
    const actions = node('div', 'logic-dialog-actions');
    actions.append(action('Cancelar', 'cancel-modal'));
    const save = node('button', '', 'Guardar');
    save.type = 'submit';
    actions.append(save);
    form.append(actions);
    dialog.append(form);
    updateColumn();
    updateFormula();
    dialog.showModal();
    form.querySelector('select, input').focus();
  }

  dialog.addEventListener('input', (event) => {
    if (!draft || !(event.target instanceof HTMLInputElement) || !event.target.dataset.field) return;
    draft.item[event.target.dataset.field] = event.target.value;
    updateFormula();
  }, { signal });
  dialog.addEventListener('change', (event) => {
    if (!draft || !event.target.dataset.field) return;
    const key = event.target.dataset.field;
    const previous = draft.item[key];
    draft.item[key] = event.target.value;
    if (key === 'sheet' || key === 'operation') updateColumn(key === 'sheet' || previous === 'count');
    updateFormula();
  }, { signal });
  dialog.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!draft) return;
    const { kind, index, item } = draft;
    if (index === null) selected()[kind].push(item);
    else selected()[kind][index] = item;
    dialog.close();
    render();
    const selector = `[data-action="edit-${kind}"][data-index="${index === null ? selected()[kind].length - 1 : index}"]`;
    section.querySelector(selector)?.focus();
  }, { signal });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    draft = null;
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  }, { signal });

  list.addEventListener('keydown', (event) => {
    const root = list.querySelector('[data-action="toggle-tree"]');
    const items = [...list.querySelectorAll('[role="treeitem"]')];
    const current = items.indexOf(document.activeElement);
    if (current < 0) return;
    let target;
    if (event.key === 'ArrowDown') target = items[Math.min(current + 1, items.length - 1)];
    else if (event.key === 'ArrowUp') target = items[Math.max(current - 1, 0)];
    else if (event.key === 'Home') target = items[0];
    else if (event.key === 'End') target = items[items.length - 1];
    else if (event.key === 'ArrowLeft') {
      if (current === 0 && treeExpanded) {
        treeExpanded = false;
        renderList();
        target = list.querySelector('[data-action="toggle-tree"]');
      } else target = root;
    } else if (event.key === 'ArrowRight' && current === 0) {
      if (!treeExpanded) {
        treeExpanded = true;
        renderList();
        target = list.querySelector('[data-action="toggle-tree"]');
      } else target = items[1] || root;
    } else return;
    event.preventDefault();
    target?.focus();
  }, { signal });

  section.addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button || !section.contains(button)) return;
    const { action: command, index } = button.dataset;
    const logic = selected();
    try {
      if (command === 'cancel-modal') {
        dialog.close();
        return;
      } else if (command === 'toggle-tree') {
        treeExpanded = !treeExpanded;
      } else if (command === 'create') {
        state.logics.push({ name: LogicModel.availableName(state.logics), groups: [], measures: [], conditions: [] });
        state.selectedLogic = state.logics.length - 1;
        treeExpanded = true;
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
        LogicModel.validateNames([...state.logics, ...imported]);
        state.selectedLogic = state.logics.length;
        state.logics.push(...imported);
        treeExpanded = true;
      } else if (command === 'export-one' && logic) {
        await exportLogics([logic], 'logic');
      } else if (command === 'export-document') {
        await exportLogics(state.logics, 'document');
      } else if (command.startsWith('add-') && logic && state.sheets.length) {
        const kind = command.slice(4);
        if (['groups', 'measures', 'conditions'].includes(kind)) openDialog(kind, null, button);
        return;
      } else if (command.startsWith('edit-') && logic) {
        const kind = command.slice(5);
        if (['groups', 'measures', 'conditions'].includes(kind)) openDialog(kind, Number(index), button);
        return;
      } else if (command.startsWith('remove-') && logic) {
        const kind = command.slice(7);
        if (['groups', 'measures', 'conditions'].includes(kind)) logic[kind].splice(Number(index), 1);
      }
      if (mounted) {
        render();
        if (command === 'toggle-tree') list.querySelector('[data-action="toggle-tree"]').focus();
        if (command === 'select') list.querySelector(`[data-action="select"][data-index="${index}"]`)?.focus();
      }
    } catch (error) {
      showError(error.message);
    }
  }, { signal });

  section.addEventListener('change', (event) => {
    const control = event.target;
    if (!(control instanceof HTMLInputElement) || dialog.contains(control)) return;
    if (selected() && control.dataset.field === 'name') {
      const logic = selected();
      try {
        LogicModel.validateNames(state.logics.map((item) => item === logic ? { name: control.value } : item));
        logic.name = control.value.trim();
        control.value = logic.name;
        renderList();
      } catch (error) {
        control.value = logic.name;
        showError(error.message);
      }
    }
  }, { signal });

  render();
  return () => {
    mounted = false;
    controller.abort();
    if (dialog.open) dialog.close();
  };
}
