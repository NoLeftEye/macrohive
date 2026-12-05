function mountDataToolbar(section, state, { applyFilters, refreshApi, showError, calculate }) {
  let controls = null;
  const toolbar = section.querySelector('#dataToolbar');

  function iconButton(label, icon, action, showTooltip = true) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'icon-button';
    button.setAttribute('aria-label', label);
    button.dataset.action = action;
    const symbol = document.createElement('span');
    symbol.className = `codicon codicon-${icon}`;
    symbol.setAttribute('aria-hidden', 'true');
    button.append(symbol);
    if (showTooltip) {
      const tooltip = document.createElement('span');
      tooltip.className = 'tooltip';
      tooltip.setAttribute('role', 'tooltip');
      tooltip.textContent = label;
      button.append(tooltip);
    }
    return button;
  }

  function openCalculated(column) {
    const index = state.current;
    CalcDialog.openEditor(section, state.sheets[index], {
      column,
      onSubmit: ({ name, formula }) => calculate(() => column === null
        ? window.api.addCalculatedColumn(index, name, formula)
        : window.api.updateCalculatedColumn(index, column, formula)),
    });
  }

  async function removeCalculated(column) {
    const index = state.current;
    const source = state.sources[index];
    const name = state.sheets[index].headers[column];
    const filters = state.dataFilters.get(source.id) || [];
    try {
      await calculate(() => window.api.removeCalculatedColumn(index, column),
        () => state.dataFilters.set(source.id, filters.filter((filter) => filter.column !== name)));
    } catch (error) {
      showError(error.message);
    }
  }

  function showSchedule(source) {
    const minimum = state.sheets[state.sources.indexOf(source)]?.calculated?.some(Boolean) ? 15 : 1;
    const dialog = document.createElement('dialog');
    dialog.className = 'logic-dialog';
    dialog.innerHTML = `
      <form class="logic-dialog-form">
        <h2>Refresco programado</h2>
        <label class="logic-field">Intervalo en segundos
          <input type="number" name="seconds" max="86400" step="1" required>
        </label>
        <p class="hint">El contador se reinicia al terminar cada actualización. La programación dura esta sesión.</p>
        <p class="hint" data-role="minimum" hidden>Esta fuente tiene columnas calculadas: el intervalo mínimo es de 15 segundos, también para el refresco manual.</p>
        <p class="data-filter-error" role="alert"></p>
        <div class="logic-dialog-actions">
          <button type="button" class="secondary" data-action="stop">Detener</button>
          <button type="button" class="secondary" data-action="cancel">Cancelar</button>
          <button type="submit">Guardar</button>
        </div>
      </form>`;
    section.append(dialog);
    const form = dialog.querySelector('form');
    const current = state.refreshSchedules.get(source.id);
    form.elements.seconds.min = minimum;
    form.querySelector('[data-role="minimum"]').hidden = minimum === 1;
    form.elements.seconds.value = current ? Math.max(current.seconds, minimum) : Math.max(60, minimum);
    form.querySelector('[data-action="stop"]').hidden = !current;
    const error = form.querySelector('[role="alert"]');
    async function setSchedule(seconds) {
      try {
        await window.api.scheduleApi(source.id, seconds);
        dialog.close();
      } catch (problem) {
        error.textContent = problem.message;
      }
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (form.reportValidity()) setSchedule(Number(form.elements.seconds.value));
    });
    form.querySelector('[data-action="stop"]').addEventListener('click', () => setSchedule(null));
    form.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    dialog.showModal();
  }

  function render() {
    if (controls) controls.abort();
    controls = new AbortController();
    const { signal } = controls;
    const source = state.sources[state.current];
    const sheet = state.sheets[state.current];
    const filters = state.dataFilters.get(source.id) || [];
    toolbar.replaceChildren();
    if (source.type === 'api') {
      const manual = iconButton('Refrescar API', 'refresh', 'refresh-api');
      manual.disabled = state.loading;
      manual.addEventListener('click', () => refreshApi(source.id), { signal });
      const schedule = iconButton('Refresco programado', 'clock', 'schedule-api');
      schedule.disabled = state.loading;
      schedule.addEventListener('click', () => showSchedule(source), { signal });
      const divider = document.createElement('span');
      divider.className = 'data-toolbar-divider';
      toolbar.append(manual, schedule, divider);
    }
    const list = document.createElement('details');
    list.className = 'data-filter-list';
    const listLabel = document.createElement('summary');
    listLabel.textContent = `Filtros (${filters.length})`;
    const items = document.createElement('div');
    items.className = 'data-popover data-filter-items';
    if (!filters.length) items.textContent = 'Sin filtros aplicados.';
    filters.forEach((filter, index) => {
      const row = document.createElement('div');
      const text = document.createElement('span');
      text.textContent = `${filter.column} ${filter.operator} ${filter.value}`;
      const remove = iconButton(`Quitar filtro ${filter.column}`, 'close', 'remove-filter', false);
      remove.addEventListener('click', () =>
        applyFilters(filters.filter((_, i) => i !== index)).catch((error) => showError(error.message)), { signal });
      row.append(text, remove); items.append(row);
    });
    list.append(listLabel, items);
    const add = document.createElement('details');
    add.className = 'data-filter-add';
    add.innerHTML = `
      <summary>Agregar</summary>
      <form class="data-popover data-filter-form">
        <label>Columna<select name="column"></select></label>
        <label>Operador<select name="operator"></select></label>
        <label>Valor<input name="value" type="text" autocomplete="off"></label>
        <p class="data-filter-error" role="alert"></p>
        <button type="submit">Aplicar</button>
      </form>`;
    const form = add.querySelector('form');
    sheet.headers.forEach((name) => {
      const option = document.createElement('option'); option.value = name; option.textContent = name;
      form.elements.column.append(option);
    });
    LogicModel.OPERATORS.forEach((operator) => {
      const option = document.createElement('option'); option.value = operator; option.textContent = operator;
      form.elements.operator.append(option);
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await applyFilters([...filters, { column: form.elements.column.value,
          operator: form.elements.operator.value, value: form.elements.value.value }]);
      } catch (error) {
        form.querySelector('[role="alert"]').textContent = error.message;
        button.disabled = false;
      }
    }, { signal });
    const clear = document.createElement('button');
    clear.type = 'button'; clear.className = 'secondary'; clear.dataset.action = 'clear-filters';
    clear.textContent = 'Quitar filtros'; clear.disabled = !filters.length;
    clear.addEventListener('click', () => applyFilters([]).catch((error) => showError(error.message)), { signal });
    list.addEventListener('toggle', () => { if (list.open) add.open = false; }, { signal });
    add.addEventListener('toggle', () => { if (add.open) list.open = false; }, { signal });
    toolbar.append(list, add, clear);
    const divider2 = document.createElement('span');
    divider2.className = 'data-toolbar-divider';
    const addCalc = document.createElement('button');
    addCalc.type = 'button'; addCalc.className = 'secondary'; addCalc.dataset.action = 'add-calculated';
    addCalc.textContent = 'Columna calculada'; addCalc.disabled = state.loading;
    addCalc.addEventListener('click', () => openCalculated(null), { signal });
    const calculated = sheet.headers.map((name, column) => ({ name, column, calc: sheet.calculated?.[column] }))
      .filter((item) => item.calc);
    const calcList = document.createElement('details');
    calcList.className = 'data-filter-list data-calc-list';
    const calcLabel = document.createElement('summary');
    calcLabel.textContent = `Calculadas (${calculated.length})`;
    const calcItems = document.createElement('div');
    calcItems.className = 'data-popover data-filter-items';
    if (!calculated.length) calcItems.textContent = 'Sin columnas calculadas.';
    calculated.forEach(({ name, column, calc: definition }) => {
      const row = document.createElement('div');
      const text = document.createElement('span');
      text.textContent = `${name} = ${definition.formula}`;
      const edit = iconButton(`Editar ${name}`, 'edit', 'edit-calculated');
      edit.disabled = state.loading;
      edit.addEventListener('click', () => { calcList.open = false; openCalculated(column); }, { signal });
      const remove = iconButton(`Eliminar ${name}`, 'trash', 'remove-calculated');
      remove.disabled = state.loading;
      remove.addEventListener('click', () => removeCalculated(column), { signal });
      row.append(text, edit, remove); calcItems.append(row);
    });
    calcList.append(calcLabel, calcItems);
    list.addEventListener('toggle', () => { if (list.open) calcList.open = false; }, { signal });
    add.addEventListener('toggle', () => { if (add.open) calcList.open = false; }, { signal });
    calcList.addEventListener('toggle', () => { if (calcList.open) { list.open = false; add.open = false; } }, { signal });
    toolbar.append(divider2, addCalc, calcList);
    const info = section.querySelector('#sourceInfo');
    info.open = false;
    info.querySelector('.source-kind').textContent = source.type === 'api' ? 'API' : 'EXCEL';
    info.querySelector('.source-detail').textContent = source.type === 'api' ? source.config.url : source.config.fileName;
  }

  return { render, dispose: () => { if (controls) controls.abort(); } };
}
