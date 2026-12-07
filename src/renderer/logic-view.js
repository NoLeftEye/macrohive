function mountLogic(section, state, { showError, exportLogics, onChange }) {
  const controller = new AbortController();
  const { signal } = controller;
  let mounted = true;
  let treeExpanded = true;
  let draft = null;
  let returnFocus = null;
  const expandedFolders = new Set(state.folders.map((folder) => folder.id));
  let dragged = null;
  let dropTarget = null;
  let savedState = JSON.stringify([state.logics, state.folders]);
  function notifyChange() {
    const current = JSON.stringify([state.logics, state.folders]);
    if (current !== savedState) {
      savedState = current;
      onChange();
    }
  }
  section.className = 'logic-workspace';
  section.setAttribute('spellcheck', 'false');
  section.innerHTML = `
    <aside class="logic-sidebar">
      <div class="logic-sidebar-heading"><h1>Lógicas</h1>
        <div class="logic-actions" role="toolbar" aria-label="Acciones de lógicas">
          <button type="button" class="icon-button" data-action="create" aria-label="Nueva lógica">
            <span class="codicon codicon-new-file" aria-hidden="true"></span><span class="tooltip" role="tooltip">Nueva lógica</span>
          </button>
          <button type="button" class="icon-button" data-action="create-folder" aria-label="Nuevo grupo">
            <span class="codicon codicon-new-folder" aria-hidden="true"></span><span class="tooltip" role="tooltip">Nuevo grupo</span>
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
      if (!state.logics.length && !state.folders.length) children.append(node('p', 'logic-tree-empty', 'Aún no hay lógicas.'));
      function renderLogic(logic, parent) {
        const index = state.logics.indexOf(logic);
        const row = node('div', 'logic-tree-row');
        row.draggable = true;
        row.dataset.treeId = logic.id;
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
        row.append(button);
        const siblings = LogicModel.siblings(state, logic.folderId);
        const up = iconAction(`Subir lógica ${logic.name}`, 'arrow-up', 'tree-up', index);
        const down = iconAction(`Bajar lógica ${logic.name}`, 'arrow-down', 'tree-down', index);
        up.disabled = logic.order === 0;
        down.disabled = logic.order === siblings.length - 1;
        row.append(up, down);
        parent.append(row);
      }
      for (const item of LogicModel.siblings(state, null)) {
        if (!state.folders.includes(item)) {
          renderLogic(item, children);
          continue;
        }
        const row = node('div', 'logic-tree-row');
        row.draggable = true;
        row.dataset.treeId = item.id;
        const button = action('', 'toggle-folder', item.id, 'logic-list-item logic-folder');
        button.setAttribute('role', 'treeitem');
        button.setAttribute('aria-expanded', String(expandedFolders.has(item.id)));
        const arrow = node('span', `codicon codicon-chevron-${expandedFolders.has(item.id) ? 'down' : 'right'}`);
        const folderIcon = node('span', `codicon codicon-folder${expandedFolders.has(item.id) ? '-opened' : ''}`);
        arrow.setAttribute('aria-hidden', 'true');
        folderIcon.setAttribute('aria-hidden', 'true');
        button.append(arrow, folderIcon, node('span', 'logic-tree-name', item.name));
        row.append(button);
        const up = iconAction(`Subir grupo ${item.name}`, 'arrow-up', 'folder-up', item.id);
        const down = iconAction(`Bajar grupo ${item.name}`, 'arrow-down', 'folder-down', item.id);
        up.disabled = item.order === 0;
        down.disabled = item.order === LogicModel.siblings(state, null).length - 1;
        row.append(up, down, iconAction(`Renombrar grupo ${item.name}`, 'edit', 'rename-folder', item.id),
          iconAction(`Eliminar grupo ${item.name}`, 'trash', 'delete-folder', item.id));
        children.append(row);
        if (expandedFolders.has(item.id)) {
          const nested = node('div', 'logic-folder-children');
          nested.setAttribute('role', 'group');
          LogicModel.siblings(state, item.id).forEach((logic) => renderLogic(logic, nested));
          children.append(nested);
        }
      }
      list.append(children);
    }
    section.querySelector('[data-action="export-document"]').disabled = !state.logics.length && !state.folders.length;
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
      if (kind !== 'conditions') {
        row.draggable = true;
        row.dataset.rowKind = kind;
        row.dataset.rowIndex = index;
      }
      values.forEach((value) => {
        const cell = node('td', '', value);
        cell.title = value;
        row.append(cell);
      });
      const actions = node('td', 'logic-grid-actions');
      if (kind !== 'conditions') {
        const up = iconAction(`Subir ${kindNames[kind]} ${index + 1}`, 'arrow-up', `up-${kind}`, index);
        const down = iconAction(`Bajar ${kindNames[kind]} ${index + 1}`, 'arrow-down', `down-${kind}`, index);
        up.disabled = index === 0;
        down.disabled = index === selected()[kind].length - 1;
        actions.append(up, down);
      }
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
      const button = action('', command);
      const icon = node('span', 'codicon codicon-add');
      icon.setAttribute('aria-hidden', 'true');
      button.append(icon, document.createTextNode(` ${label}`));
      button.title = label;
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
    const nameControl = input('name', logic.name, 'Nombre de la lógica');
    nameControl.maxLength = LogicModel.MAX_NAME_LENGTH;
    nameControl.dataset.lastValid = logic.name;
    nameControl.title = `${LogicModel.MAX_NAME_LENGTH - logic.name.length} caracteres restantes`;
    header.append(field('Nombre de la lógica', nameControl));
    const destinations = [['', 'Sin grupo'], ...state.folders.map((folder) => [folder.id, folder.name])];
    header.append(field('Grupo', select('folder', logic.folderId || '', destinations, 'Grupo de la lógica')));
    header.append(iconAction('Copiar lógica', 'copy', 'copy'), iconAction('Exportar lógica', 'export', 'export-one'),
      iconAction('Eliminar lógica', 'trash', 'delete'));
    const problems = LogicModel.incompatibilities(logic, state.sheets);
    header.append(node('p', problems.length ? 'logic-compatibility incompatible' : 'logic-compatibility',
      problems.length ? 'Incompatible con la fuente de datos actual: ' + problems.join(' ') :
        state.sheets.length ? 'Referencias compatibles con la fuente de datos actual.' :
          'Carga una fuente de datos para configurar y comprobar referencias.'));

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
    notifyChange();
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
      form.append(node('p', 'hint', 'Y tiene precedencia sobre O. El operador ~ exige que cada término aparezca en el texto, sin distinguir mayúsculas.'));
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

  function openFolderDialog(folder, trigger) {
    draft = { kind: 'folder', folder };
    returnFocus = trigger;
    dialog.replaceChildren();
    const form = node('form', 'logic-dialog-form');
    const heading = node('h2', '', folder ? 'Renombrar grupo' : 'Crear grupo');
    heading.id = 'logic-dialog-title';
    const name = input('folder-name', folder ? folder.name : '', 'Nombre del grupo');
    name.required = true;
    form.append(heading, field('Nombre del grupo', name));
    const actions = node('div', 'logic-dialog-actions');
    actions.append(action('Cancelar', 'cancel-modal'));
    const save = node('button', '', 'Guardar');
    save.type = 'submit';
    actions.append(save);
    form.append(actions);
    dialog.append(form);
    dialog.showModal();
    name.focus();
  }

  dialog.addEventListener('input', (event) => {
    if (!draft || !(event.target instanceof HTMLInputElement) || !event.target.dataset.field) return;
    if (draft.kind === 'folder') {
      event.target.setCustomValidity('');
      return;
    }
    draft.item[event.target.dataset.field] = event.target.value;
    updateFormula();
  }, { signal });
  dialog.addEventListener('change', (event) => {
    if (!draft || draft.kind === 'folder' || !event.target.dataset.field) return;
    const key = event.target.dataset.field;
    const previous = draft.item[key];
    draft.item[key] = event.target.value;
    if (key === 'sheet' || key === 'operation') updateColumn(key === 'sheet' || previous === 'count');
    updateFormula();
  }, { signal });
  dialog.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!draft) return;
    if (draft.kind === 'folder') {
      const name = dialog.querySelector('[data-field="folder-name"]').value.trim();
      try {
        LogicModel.validateFolders([...state.folders.filter((folder) => folder !== draft.folder), { name }]);
        if (draft.folder) draft.folder.name = name;
        else {
          const folder = { id: LogicModel.newId(state), name, order: LogicModel.siblings(state, null).length };
          state.folders.push(folder);
          expandedFolders.add(folder.id);
        }
        dialog.close();
        render();
      } catch (error) {
        const control = dialog.querySelector('[data-field="folder-name"]');
        control.setCustomValidity(error.message);
        control.reportValidity();
      }
      return;
    }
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
      } else if (document.activeElement.dataset.action === 'toggle-folder' &&
          expandedFolders.has(document.activeElement.dataset.index)) {
        const id = document.activeElement.dataset.index;
        expandedFolders.delete(id);
        renderList();
        target = [...list.querySelectorAll('[data-action="toggle-folder"]')].find((item) => item.dataset.index === id);
      } else {
        const logic = state.logics[Number(document.activeElement.dataset.index)];
        target = logic?.folderId
          ? [...list.querySelectorAll('[data-action="toggle-folder"]')].find((item) => item.dataset.index === logic.folderId) : root;
      }
    } else if (event.key === 'ArrowRight') {
      if (current === 0) {
        if (!treeExpanded) {
          treeExpanded = true;
          renderList();
          target = list.querySelector('[data-action="toggle-tree"]');
        } else target = items[1] || root;
      } else if (document.activeElement.dataset.action === 'toggle-folder') {
        const id = document.activeElement.dataset.index;
        if (!expandedFolders.has(id)) {
          expandedFolders.add(id);
          renderList();
          target = [...list.querySelectorAll('[data-action="toggle-folder"]')].find((item) => item.dataset.index === id);
        } else {
          const nested = document.activeElement.closest('.logic-tree-row').nextElementSibling;
          target = nested?.classList.contains('logic-folder-children') ? nested.querySelector('[role="treeitem"]') : null;
          target ||= document.activeElement;
        }
      } else return;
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
        state.logics.push({ id: LogicModel.newId(state), folderId: null, order: LogicModel.siblings(state, null).length,
          name: LogicModel.availableName(state.logics), groups: [], measures: [], conditions: [] });
        state.selectedLogic = state.logics.length - 1;
        treeExpanded = true;
      } else if (command === 'create-folder' || command === 'rename-folder') {
        const folder = command === 'rename-folder' ? state.folders.find((item) => item.id === index) : null;
        if (command === 'rename-folder' && !folder) return;
        openFolderDialog(folder, button);
        return;
      } else if (command === 'toggle-folder') {
        if (expandedFolders.has(index)) expandedFolders.delete(index);
        else expandedFolders.add(index);
      } else if (command === 'delete-folder') {
        const folder = state.folders.find((item) => item.id === index);
        if (!folder || !window.confirm(`¿Eliminar el grupo "${folder.name}" y todas sus lógicas?`)) return;
        const selectedLogic = selected();
        state.logics = state.logics.filter((item) => item.folderId !== folder.id);
        state.folders = state.folders.filter((item) => item !== folder);
        LogicModel.siblings(state, null).forEach((item, position) => { item.order = position; });
        state.selectedLogic = state.logics.indexOf(selectedLogic);
        if (!state.logics.some((item) => item.name === state.selectedReportName)) state.selectedReportName = null;
        expandedFolders.delete(folder.id);
      } else if (command === 'tree-up' || command === 'tree-down' || command === 'folder-up' || command === 'folder-down') {
        const item = command.startsWith('tree') ? state.logics[Number(index)] : state.folders.find((folder) => folder.id === index);
        if (!item) return;
        LogicModel.moveItem(state, item, command.startsWith('tree') ? item.folderId : null,
          item.order + (command.endsWith('up') ? -1 : 1));
      } else if (command === 'select') {
        state.selectedLogic = Number(index);
      } else if (command === 'copy' && logic) {
        const copy = LogicModel.copyLogic(state, logic);
        state.selectedLogic = state.logics.indexOf(copy);
        treeExpanded = true;
        if (copy.folderId) expandedFolders.add(copy.folderId);
      } else if (command === 'delete' && logic) {
        if (!window.confirm(`¿Eliminar la lógica "${logic.name}"?`)) return;
        const folderId = logic.folderId;
        state.logics.splice(state.selectedLogic, 1);
        LogicModel.siblings(state, folderId).forEach((item, position) => { item.order = position; });
        if (state.selectedReportName === logic.name) state.selectedReportName = null;
        state.selectedLogic = Math.min(state.selectedLogic, state.logics.length - 1);
      } else if (command === 'import') {
        const text = await window.api.importLogics();
        if (text === null) return;
        const imported = LogicModel.parseDocument(text);
        const added = LogicModel.importProject(state, imported);
        if (added.length) state.selectedLogic = state.logics.indexOf(added[0]);
        imported.folders.forEach((folder) => {
          const addedFolder = state.folders.find((item) => item.name === folder.name);
          expandedFolders.add(addedFolder.id);
        });
        treeExpanded = true;
        if (imported.nameChanges.length) {
          showError('Se renombraron lógicas importadas:\n' +
            imported.nameChanges.map(({ from, to }) => `${from} → ${to}`).join('\n'));
        }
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
      } else if ((command.startsWith('up-') || command.startsWith('down-')) && logic) {
        const [direction, kind] = command.split('-');
        if (['groups', 'measures'].includes(kind)) {
          const from = Number(index);
          const to = from + (direction === 'up' ? -1 : 1);
          if (to >= 0 && to < logic[kind].length) logic[kind].splice(to, 0, ...logic[kind].splice(from, 1));
        }
      }
      if (!mounted) notifyChange();
      if (mounted) {
        render();
        if (command === 'toggle-tree') list.querySelector('[data-action="toggle-tree"]').focus();
        if (command === 'select') list.querySelector(`[data-action="select"][data-index="${index}"]`)?.focus();
        if (command === 'copy') editor.querySelector('[data-field="name"]')?.focus();
        if (command === 'toggle-folder') list.querySelector(`[data-action="toggle-folder"][data-index="${index}"]`)?.focus();
        if (['tree-up', 'tree-down', 'folder-up', 'folder-down'].includes(command)) {
          const item = command.startsWith('tree') ? state.logics[Number(index)] : state.folders.find((folder) => folder.id === index);
          const row = [...list.querySelectorAll('[data-tree-id]')].find((entry) => entry.dataset.treeId === item.id);
          (row?.querySelector(`[data-action="${command}"]:not(:disabled)`) || row?.querySelector('[role="treeitem"]'))?.focus();
        }
        if (/^(up|down)-(groups|measures)$/.test(command)) {
          const [direction, kind] = command.split('-');
          const movedIndex = Number(index) + (direction === 'up' ? -1 : 1);
          (section.querySelector(`[data-action="${command}"][data-index="${movedIndex}"]:not(:disabled)`) ||
            section.querySelector(`[data-action="edit-${kind}"][data-index="${movedIndex}"]`))?.focus();
        }
      }
    } catch (error) {
      showError(error.message);
    }
  }, { signal });

  section.addEventListener('input', (event) => {
    const control = event.target;
    if (!(control instanceof HTMLInputElement) || control.dataset.field !== 'name' || !selected()) return;
    const value = control.value.replace(/ /g, '_');
    if (value.length > LogicModel.MAX_NAME_LENGTH || /[^A-Za-z0-9._]/.test(value)) {
      control.value = control.dataset.lastValid;
      showError('El nombre solo admite letras y números ASCII, punto y guion bajo, hasta 29 caracteres.');
    } else {
      if (value !== control.value) {
        const start = control.selectionStart;
        const end = control.selectionEnd;
        control.value = value;
        control.setSelectionRange(start, end);
      }
      control.dataset.lastValid = value;
    }
    control.title = `${LogicModel.MAX_NAME_LENGTH - control.value.length} caracteres restantes`;
  }, { signal });

  section.addEventListener('change', (event) => {
    const control = event.target;
    if (dialog.contains(control)) return;
    if (control instanceof HTMLSelectElement && control.dataset.field === 'folder' && selected()) {
      const folderId = control.value || null;
      LogicModel.moveItem(state, selected(), folderId, LogicModel.siblings(state, folderId).length);
      if (folderId) expandedFolders.add(folderId);
      render();
      section.querySelector('[data-field="folder"]')?.focus();
    } else if (control instanceof HTMLInputElement && selected() && control.dataset.field === 'name') {
      const logic = selected();
      try {
        LogicModel.validateNames(state.logics.map((item) => item === logic ? { name: control.value } : item));
        if (state.selectedReportName === logic.name) state.selectedReportName = control.value.trim();
        logic.name = control.value.trim();
        control.value = logic.name;
        notifyChange();
        renderList();
      } catch (error) {
        control.value = logic.name;
        control.dataset.lastValid = logic.name;
        control.title = `${LogicModel.MAX_NAME_LENGTH - logic.name.length} caracteres restantes`;
        showError(error.message);
      }
    }
  }, { signal });

  section.addEventListener('dragstart', (event) => {
    const row = event.target.closest('[data-tree-id], tr[data-row-kind]');
    if (!row) return;
    dragged = row.dataset.treeId ? { treeId: row.dataset.treeId } :
      { kind: row.dataset.rowKind, index: Number(row.dataset.rowIndex) };
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', 'mci-internal');
  }, { signal });
  section.addEventListener('dragover', (event) => {
    if (!dragged) return;
    const treeTarget = event.target.closest('[data-tree-id], .logic-tree-root');
    const rowTarget = event.target.closest('tr[data-row-kind]');
    const sourceFolder = state.folders.some((folder) => folder.id === dragged.treeId);
    const targetLogic = state.logics.find((logic) => logic.id === treeTarget?.dataset.treeId);
    const validTree = dragged.treeId && treeTarget && treeTarget.dataset.treeId !== dragged.treeId &&
      !(sourceFolder && targetLogic && targetLogic.folderId !== null);
    if (validTree || (dragged.kind && rowTarget && rowTarget.dataset.rowKind === dragged.kind)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const target = dragged.treeId ? treeTarget : rowTarget;
      if (target !== dropTarget) {
        dropTarget?.classList.remove('logic-drop-target');
        dropTarget = target;
        dropTarget.classList.add('logic-drop-target');
      }
    } else if (dropTarget) {
      dropTarget.classList.remove('logic-drop-target');
      dropTarget = null;
    }
  }, { signal });
  section.addEventListener('dragleave', (event) => {
    if (dropTarget && !dropTarget.contains(event.relatedTarget)) {
      dropTarget.classList.remove('logic-drop-target');
      dropTarget = null;
    }
  }, { signal });
  section.addEventListener('drop', (event) => {
    if (!dragged) return;
    const treeTarget = event.target.closest('[data-tree-id], .logic-tree-root');
    const rowTarget = event.target.closest('tr[data-row-kind]');
    if (dragged.treeId && treeTarget) {
      const item = [...state.folders, ...state.logics].find((entry) => entry.id === dragged.treeId);
      const target = [...state.folders, ...state.logics].find((entry) => entry.id === treeTarget.dataset.treeId);
      if (item && item !== target) {
        let folderId = target && !state.folders.includes(target) ? target.folderId : null;
        let position = target ? target.order : LogicModel.siblings(state, null).length;
        if (target && state.folders.includes(target) && state.logics.includes(item)) {
          folderId = target.id;
          position = LogicModel.siblings(state, folderId).length;
          expandedFolders.add(folderId);
        }
        if (!state.folders.includes(item) || folderId === null) LogicModel.moveItem(state, item, folderId, position);
      }
    } else if (dragged.kind && rowTarget && rowTarget.dataset.rowKind === dragged.kind && selected()) {
      const items = selected()[dragged.kind];
      const target = Number(rowTarget.dataset.rowIndex);
      if (target !== dragged.index) items.splice(target, 0, ...items.splice(dragged.index, 1));
    }
    dragged = null;
    dropTarget = null;
    render();
  }, { signal });
  section.addEventListener('dragend', () => {
    dragged = null;
    dropTarget?.classList.remove('logic-drop-target');
    dropTarget = null;
  }, { signal });

  render();
  return () => {
    mounted = false;
    controller.abort();
    if (dialog.open) dialog.close();
    section.removeAttribute('spellcheck');
  };
}
