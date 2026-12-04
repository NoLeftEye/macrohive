function mountReports(section, state) {
  const controller = new AbortController();
  const { signal } = controller;
  let mounted = true;
  let treeExpanded = true;
  let generation = 0;
  let resultController = null;
  const expandedFolders = new Set(state.folders.map((folder) => folder.id));
  const cleanups = [];
  section.className = 'logic-workspace';
  section.innerHTML = `
    <aside class="logic-sidebar">
      <div class="logic-sidebar-heading"><h1>Reportes</h1></div>
      <div class="logic-list" role="tree" aria-label="Reportes del proyecto"></div>
    </aside>
    <div class="report-content"></div>`;
  const list = section.querySelector('.logic-list');
  const content = section.querySelector('.report-content');
  const names = { count: 'Conteo', sum: 'Suma', average: 'Promedio', min: 'Mínimo', max: 'Máximo' };

  function node(tag, className = '', text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function clearSheets() {
    while (cleanups.length) cleanups.pop()();
    if (resultController) resultController.abort();
    resultController = null;
    content.replaceChildren();
  }

  function renderList() {
    list.replaceChildren();
    const root = node('button', 'logic-tree-root');
    root.type = 'button';
    root.dataset.action = 'toggle-report-tree';
    root.setAttribute('role', 'treeitem');
    root.setAttribute('aria-expanded', String(treeExpanded));
    const arrow = node('span', `codicon codicon-chevron-${treeExpanded ? 'down' : 'right'}`);
    const folder = node('span', `codicon codicon-folder${treeExpanded ? '-opened' : ''}`);
    arrow.setAttribute('aria-hidden', 'true');
    folder.setAttribute('aria-hidden', 'true');
    root.append(arrow, folder, node('span', '', 'Proyecto'));
    list.append(root);
    if (!treeExpanded) return;
    const children = node('div', 'logic-tree-children');
    children.setAttribute('role', 'group');
    if (!state.logics.length && !state.folders.length) children.append(node('p', 'logic-tree-empty', 'Aún no hay lógicas.'));
    function renderLogic(logic, parent) {
      const button = node('button', 'logic-list-item');
      button.type = 'button';
      button.dataset.action = 'select-report';
      button.dataset.name = logic.name;
      button.setAttribute('role', 'treeitem');
      const active = logic.name === state.selectedReportName;
      button.setAttribute('aria-selected', String(active));
      button.classList.toggle('active', active);
      const icon = node('span', 'codicon codicon-file-text');
      icon.setAttribute('aria-hidden', 'true');
      button.append(icon, node('span', 'logic-tree-name', logic.name));
      parent.append(button);
    }
    for (const item of LogicModel.siblings(state, null)) {
      if (!state.folders.includes(item)) {
        renderLogic(item, children);
        continue;
      }
      const button = node('button', 'logic-list-item logic-folder');
      button.type = 'button';
      button.dataset.action = 'toggle-report-folder';
      button.dataset.id = item.id;
      button.setAttribute('role', 'treeitem');
      button.setAttribute('aria-expanded', String(expandedFolders.has(item.id)));
      const arrow = node('span', `codicon codicon-chevron-${expandedFolders.has(item.id) ? 'down' : 'right'}`);
      const icon = node('span', `codicon codicon-folder${expandedFolders.has(item.id) ? '-opened' : ''}`);
      arrow.setAttribute('aria-hidden', 'true');
      icon.setAttribute('aria-hidden', 'true');
      button.append(arrow, icon, node('span', 'logic-tree-name', item.name));
      children.append(button);
      if (expandedFolders.has(item.id)) {
        const nested = node('div', 'logic-folder-children');
        nested.setAttribute('role', 'group');
        LogicModel.siblings(state, item.id).forEach((logic) => renderLogic(logic, nested));
        children.append(nested);
      }
    }
    list.append(children);
  }

  function measureText(measures, values) {
    return measures.map((measure, i) =>
      `${names[measure.operation]}${measure.column ? ` (${measure.column})` : ''}: ${values[i] === null ? '—' : typeof values[i] === 'number' ? values[i].toLocaleString() : displayValue(values[i])}`
    ).join(' · ');
  }

  function addSheet(sheet, index, reportId, mode, summarySorts, includeTotals, onLateToggle) {
    const sheetController = new AbortController();
    const sheetSignal = sheetController.signal;
    const hasTotals = includeTotals && sheet.groups.length > 0 && sheet.measures.length > 0;
    const card = node('section', 'report-sheet');
    const heading = node('h2', '', sheet.name);
    const totalText = `${sheet.rowCount.toLocaleString()} filas` +
      (mode === 'detail' && sheet.measures.length ? ` · ${measureText(sheet.measures, sheet.total)}` : '');
    const total = node('p', 'report-total', totalText);
    total.title = totalText;
    const head = node('div', 'report-head');
    const headers = mode === 'summary'
      ? [...sheet.groups, ...sheet.measures.map((measure) => `${names[measure.operation]}-${measure.column || 'filas'}`)]
      : sheet.headers;
    function renderHeaders() {
      const headerRow = node('div', 'row');
      headerRow.setAttribute('role', 'row');
      if (mode === 'detail') headerRow.append(cell('#', 'idx'));
      headerRow.append(...headers.map((header, column) =>
        mode === 'summary' ? sortableCell(header, column, summarySorts.get(index)) : cell(header)));
      head.replaceChildren(headerRow);
    }
    renderHeaders();
    const viewport = node('div', 'report-viewport');
    viewport.tabIndex = 0;
    viewport.setAttribute('aria-label', `Datos de ${sheet.name}`);
    const spacer = node('div', 'report-spacer');
    const rows = node('div', 'report-rows');
    const errorMessage = node('p', 'report-error');
    errorMessage.setAttribute('role', 'alert');
    rows.style.width = `${(mode === 'detail' ? IDX_W : 0) + headers.length * COL_W}px`;
    viewport.append(spacer, rows);
    card.append(heading, total, head, viewport, errorMessage);
    if (!sheet.rowCount && !(mode === 'summary' && (sheet.summaryCount || hasTotals))) {
      card.append(node('p', 'report-empty', 'No hay filas que cumplan los filtros.'));
    } else if (mode === 'summary' && !headers.length) {
      card.append(node('p', 'report-empty', 'Esta hoja no tiene agrupaciones ni medidas para resumir.'));
    }
    content.append(card);
    let token = 0;
    let raf = 0;
    let busy = false;
    let active = true;
    let focusGroup = null;
    const cache = new Map();
    const visibleCount = () => mode === 'summary' ? sheet.summaryCount + (hasTotals ? 1 : 0) : sheet.visibleCount;
    const updateHeight = () => { spacer.style.height = `${Math.min(visibleCount() * ROW_H, MAX_H)}px`; };
    updateHeight();

    function schedule() {
      if (busy) return;
      token++;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(render);
    }

    async function chunk(number) {
      if (!cache.has(number)) {
        const fetch = mode === 'summary' ? window.api.getReportSummary : window.api.getReportEntries;
        cache.set(number, fetch(reportId, index, number * CHUNK, CHUNK,
          mode === 'summary' ? summarySorts.get(index) || null : null,
          mode === 'summary' && hasTotals));
        if (cache.size > 20) cache.delete(cache.keys().next().value);
      }
      const pending = cache.get(number);
      try {
        return await pending;
      } catch (error) {
        if (cache.get(number) === pending) cache.delete(number);
        throw error;
      }
    }

    async function render() {
      const current = ++token;
      const maxScroll = Math.max(1, Math.min(visibleCount() * ROW_H, MAX_H) - viewport.clientHeight);
      const totalScroll = Math.max(1, visibleCount() * ROW_H - viewport.clientHeight);
      const virtualTop = viewport.scrollTop * totalScroll / maxScroll;
      const first = Math.max(0, Math.floor(virtualTop / ROW_H) - BUFFER);
      const last = Math.min(visibleCount(), Math.ceil((virtualTop + viewport.clientHeight) / ROW_H) + BUFFER);
      if (last <= first) { rows.replaceChildren(); return; }
      const chunks = [];
      for (let n = Math.floor(first / CHUNK); n <= Math.floor((last - 1) / CHUNK); n++) chunks.push(n);
      try {
        const loaded = await Promise.all(chunks.map(chunk));
        if (!active || current !== token) return;
        errorMessage.textContent = '';
        const fragment = document.createDocumentFragment();
        for (let i = first; i < last; i++) {
          const entry = loaded[Math.floor(i / CHUNK) - chunks[0]][i % CHUNK];
          if (!entry) continue;
          const line = node('div', entry.type === 'total' ? 'row report-summary-total' : 'row');
          if (mode === 'summary') {
            entry.values.forEach((value, column) => {
              const text = value == null ? (column < sheet.groups.length ? '(vacío)' : '—')
                : typeof value === 'number' && column >= sheet.groups.length ? value.toLocaleString() : displayValue(value);
              line.append(cell(text, isNumericValue(value) ? 'num' : ''));
            });
          } else if (entry.type === 'group') {
            const label = `${entry.column}: ${entry.value == null || entry.value === '' ? '(vacío)' : displayValue(entry.value)} · ${entry.rowCount.toLocaleString()} filas` +
              (sheet.measures.length ? ` · ${measureText(sheet.measures, entry.measures)}` : '');
            const button = node('button', 'report-group', `${entry.expanded ? '▾' : '▸'} ${label}`);
            button.type = 'button';
            button.dataset.groupId = entry.id;
            button.style.paddingLeft = `${8 + entry.depth * 20}px`;
            button.setAttribute('aria-expanded', String(entry.expanded));
            button.title = label;
            line.append(button);
          } else {
            line.append(cell(entry.index + 1, 'idx'), ...entry.values.map((value) =>
              cell(value == null ? '' : displayValue(value), isNumericValue(value) ? 'num' : '')));
          }
          fragment.append(line);
        }
        rows.replaceChildren(fragment);
        rows.style.transform = `translateY(${viewport.scrollTop - (virtualTop - first * ROW_H)}px)`;
        head.scrollLeft = viewport.scrollLeft;
        if (focusGroup !== null) {
          rows.querySelector(`[data-group-id="${focusGroup}"]`)?.focus();
          focusGroup = null;
        }
      } catch (error) {
        if (active && current === token) {
          rows.replaceChildren();
          errorMessage.textContent = error.message;
        }
      }
    }

    viewport.addEventListener('scroll', schedule, { signal: sheetSignal });
    window.addEventListener('resize', schedule, { signal: sheetSignal });
    head.addEventListener('click', (event) => {
      const button = event.target.closest('[data-sort-column]');
      if (!button || mode !== 'summary') return;
      const column = Number(button.dataset.sortColumn);
      summarySorts.set(index, nextSort(summarySorts.get(index), column));
      token++;
      cache.clear();
      rows.replaceChildren();
      viewport.scrollTop = 0;
      renderHeaders();
      head.querySelector(`[data-sort-column="${column}"]`)?.focus();
      schedule();
    }, { signal: sheetSignal });
    viewport.addEventListener('click', async (event) => {
      const button = event.target.closest('button[data-group-id]');
      if (!button || busy || sheet.togglePending) return;
      busy = true;
      sheet.togglePending = true;
      focusGroup = document.activeElement === button ? button.dataset.groupId : null;
      token++;
      cancelAnimationFrame(raf);
      try {
        const count = await window.api.toggleReportGroup(reportId, index, Number(button.dataset.groupId));
        sheet.visibleCount = count;
        sheet.togglePending = false;
        if (!active) {
          onLateToggle();
          return;
        }
        cache.clear();
        updateHeight();
        busy = false;
        schedule();
      } catch (error) {
        if (active) errorMessage.textContent = error.message;
        else onLateToggle(error);
      } finally {
        busy = false;
        sheet.togglePending = false;
      }
    }, { signal: sheetSignal });
    cleanups.push(() => {
      active = false;
      token++;
      cancelAnimationFrame(raf);
      cache.clear();
      sheetController.abort();
      card.remove();
    });
    schedule();
  }

  async function renderReport() {
    const current = ++generation;
    clearSheets();
    const logic = state.logics.find((item) => item.name === state.selectedReportName);
    if (!logic) {
      state.selectedReportName = null;
      content.append(node('p', 'hint report-message', state.logics.length ? 'Selecciona una lógica para ver su reporte.' : 'Crea o importa una lógica para ver reportes.'));
      return;
    }
    content.append(node('h1', 'report-title', logic.name));
    if (!state.sheets.length) {
      content.append(node('p', 'hint report-message',
        state.loading ? 'Cargando fuente de datos…' : 'Abre una fuente de datos para generar el reporte.'));
      return;
    }
    const status = node('p', 'hint report-message', 'Generando reporte…');
    status.setAttribute('role', 'status');
    content.append(status);
    try {
      const result = await window.api.createReport(logic);
      if (!mounted || current !== generation) return;
      status.remove();
      let mode = 'summary';
      let sheetIndex = 0;
      const summarySorts = new Map();
      let showTotals = false;
      resultController = new AbortController();
      const resultSignal = resultController.signal;
      const toolbar = node('div', 'report-toolbar');
      toolbar.setAttribute('role', 'toolbar');
      toolbar.setAttribute('aria-label', 'Vista del reporte');
      const summaryButton = node('button', 'secondary', 'Resumen');
      summaryButton.type = 'button';
      summaryButton.dataset.view = 'summary';
      const detailButton = node('button', 'secondary', 'Detalle');
      detailButton.type = 'button';
      detailButton.dataset.view = 'detail';
      const totalsButton = node('button', 'secondary', 'Totales');
      totalsButton.type = 'button';
      totalsButton.dataset.action = 'toggle-totals';
      totalsButton.setAttribute('aria-pressed', 'false');
      const exportButton = node('button', 'secondary report-export-button', 'Exportar');
      exportButton.type = 'button';
      exportButton.dataset.action = 'export-report';
      for (const [button, icon, label] of [[summaryButton, 'table', 'Resumen'], [detailButton, 'list-tree', 'Detalle']]) {
        const glyph = node('span', `codicon codicon-${icon}`);
        glyph.setAttribute('aria-hidden', 'true');
        button.prepend(glyph, document.createTextNode(' '));
        button.title = label;
      }
      const sheets = node('select', 'report-sheet-select');
      sheets.setAttribute('aria-label', 'Hoja del reporte');
      result.sheets.forEach((sheet, index) => {
        const option = node('option', '', sheet.name);
        option.value = index;
        sheets.append(option);
      });
      sheets.hidden = result.sheets.length < 2;
      toolbar.append(summaryButton, detailButton, totalsButton, sheets, exportButton);
      content.append(toolbar);
      const exportStatus = node('p', 'report-export-status');
      exportStatus.setAttribute('role', 'status');
      content.append(exportStatus);
      const exportDialog = node('dialog', 'logic-dialog report-export-dialog');
      exportDialog.setAttribute('aria-labelledby', 'report-export-title');
      content.append(exportDialog);
      function openExport() {
        exportStatus.textContent = '';
        const form = node('form', 'logic-dialog-form');
        const title = node('h2', '', 'Exportar reporte a Excel');
        title.id = 'report-export-title';
        const table = node('table', 'report-export-table');
        const header = node('tr');
        for (const text of ['Lógica', 'Grupo', 'Hojas referenciadas', 'Exportar']) {
          const cell = node('th', '', text);
          cell.scope = 'col';
          header.append(cell);
        }
        const thead = node('thead');
        thead.append(header);
        const tbody = node('tbody');
        const logics = LogicModel.siblings(state, null).flatMap((item) =>
          state.folders.includes(item) ? LogicModel.siblings(state, item.id) : [item]);
        const sourceCounts = logics.map((item) =>
          new Set([...item.groups, ...item.measures, ...item.conditions].map((reference) => reference.sheet)).size);
        logics.forEach((item, index) => {
          const row = node('tr');
          const name = node('th', '', item.name);
          name.scope = 'row';
          const folder = state.folders.find((candidate) => candidate.id === item.folderId);
          const group = node('td', '', folder ? folder.name : 'Sin grupo');
          const sourceCount = node('td', '', sourceCounts[index] ? String(sourceCounts[index]) : 'Sin referencias');
          const choice = node('select', 'report-export-choice');
          choice.setAttribute('aria-label', `Exportar ${item.name}`);
          choice.dataset.logic = index;
          choice.disabled = sourceCounts[index] === 0;
          for (const [value, label] of [['exclude', 'Excluir'], ['summary', 'Resumen'],
            ['detail', 'Detalle'], ['both', 'Ambos']]) {
            const option = node('option', '', label);
            option.value = value;
            choice.append(option);
          }
          const cell = node('td');
          cell.append(choice);
          row.append(name, group, sourceCount, cell);
          tbody.append(row);
        });
        table.append(thead, tbody);
        const count = node('p', 'hint report-export-count');
        count.setAttribute('aria-live', 'polite');
        const error = node('p', 'report-error');
        error.setAttribute('role', 'alert');
        const actions = node('div', 'logic-dialog-actions');
        const cancel = node('button', 'secondary', 'Cancelar');
        cancel.type = 'button';
        const save = node('button', '', 'Exportar');
        save.type = 'submit';
        actions.append(cancel, save);
        form.append(title, table, count, error, actions);
        exportDialog.replaceChildren(form);
        const choices = [...tbody.querySelectorAll('select')];
        const dialogController = new AbortController();
        let busy = false;
        const updateCount = () => {
          const total = choices.reduce((sum, choice) => sum + sourceCounts[Number(choice.dataset.logic)] *
            (choice.value === 'both' ? 2 : choice.value === 'exclude' ? 0 : 1), 0);
          count.textContent = `${total} de 10 hojas seleccionadas.`;
          error.textContent = total > 10 ? 'Solo se pueden exportar hasta 10 hojas de Excel.' : '';
          save.disabled = busy || total === 0 || total > 10;
        };
        form.addEventListener('change', updateCount);
        cancel.addEventListener('click', () => exportDialog.close());
        exportDialog.addEventListener('cancel', (event) => {
          if (busy) event.preventDefault();
        }, { signal: dialogController.signal });
        exportDialog.addEventListener('close', () => {
          dialogController.abort();
          if (exportButton.isConnected) exportButton.focus();
        }, { once: true });
        form.addEventListener('submit', async (event) => {
          event.preventDefault();
          if (save.disabled) return;
          const selections = choices.filter((choice) => choice.value !== 'exclude').map((choice) => ({
            logic: logics[Number(choice.dataset.logic)], mode: choice.value,
            includeTotals: logics[Number(choice.dataset.logic)] === logic && showTotals,
            sorts: choice.value !== 'detail' && logics[Number(choice.dataset.logic)] === logic
              ? [...summarySorts].filter(([, sort]) => sort).map(([sheet, sort]) => ({ sheet, sort })) : [],
          }));
          busy = true;
          choices.forEach((choice) => { choice.disabled = true; });
          cancel.disabled = true;
          updateCount();
          count.textContent = 'Exportando reporte…';
          try {
            const saved = await window.api.exportReport(result.reportId, selections);
            if (!mounted || current !== generation) return;
            exportDialog.close();
            exportStatus.textContent = saved ? 'Reporte exportado.' : 'Exportación cancelada.';
          } catch (exportError) {
            if (!mounted || current !== generation) return;
            busy = false;
            choices.forEach((choice) => { choice.disabled = sourceCounts[Number(choice.dataset.logic)] === 0; });
            cancel.disabled = false;
            updateCount();
            error.textContent = exportError.message;
          }
        });
        updateCount();
        exportDialog.showModal();
        choices.find((choice) => !choice.disabled)?.focus();
      }
      exportButton.addEventListener('click', openExport, { signal: resultSignal });
      const renderSheet = () => {
        while (cleanups.length) cleanups.pop()();
        summaryButton.setAttribute('aria-pressed', String(mode === 'summary'));
        detailButton.setAttribute('aria-pressed', String(mode === 'detail'));
        summaryButton.classList.toggle('active', mode === 'summary');
        detailButton.classList.toggle('active', mode === 'detail');
        const selectedSheet = result.sheets[sheetIndex];
        const canShowTotals = selectedSheet && selectedSheet.groups.length > 0 && selectedSheet.measures.length > 0;
        totalsButton.disabled = mode !== 'summary' || !canShowTotals;
        totalsButton.setAttribute('aria-pressed', String(showTotals && mode === 'summary' && canShowTotals));
        totalsButton.classList.toggle('active', showTotals && mode === 'summary' && canShowTotals);
        if (!result.sheets.length) return;
        const index = sheetIndex;
        addSheet(result.sheets[index], index, result.reportId, mode, summarySorts, showTotals, (error) => {
          if (!mounted || current !== generation) return;
          if (error) {
            const target = content.querySelector('.report-error');
            if (target) target.textContent = error.message;
          } else if (mode === 'detail' && sheetIndex === index) renderSheet();
        });
      };
      toolbar.addEventListener('click', (event) => {
        const totals = event.target.closest('button[data-action="toggle-totals"]');
        if (totals) {
          if (totals.disabled) return;
          showTotals = !showTotals;
          renderSheet();
          return;
        }
        const button = event.target.closest('button[data-view]');
        if (!button || button.dataset.view === mode) return;
        mode = button.dataset.view;
        renderSheet();
      }, { signal: resultSignal });
      sheets.addEventListener('change', () => {
        sheetIndex = Number(sheets.value);
        renderSheet();
      }, { signal: resultSignal });
      renderSheet();
    } catch (error) {
      if (!mounted || current !== generation) return;
      status.className = 'report-error report-message';
      status.textContent = error.message;
    }
  }

  list.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    if (button.dataset.action === 'toggle-report-tree') {
      treeExpanded = !treeExpanded;
      renderList();
      list.querySelector('[data-action="toggle-report-tree"]').focus();
    } else if (button.dataset.action === 'toggle-report-folder') {
      const id = button.dataset.id;
      if (expandedFolders.has(id)) expandedFolders.delete(id);
      else expandedFolders.add(id);
      renderList();
      [...list.querySelectorAll('[data-action="toggle-report-folder"]')].find((item) => item.dataset.id === id)?.focus();
    } else if (button.dataset.action === 'select-report') {
      state.selectedReportName = button.dataset.name;
      renderList();
      const selected = [...list.querySelectorAll('[data-action="select-report"]')]
        .find((item) => item.dataset.name === state.selectedReportName);
      selected?.focus();
      renderReport();
    }
  }, { signal });
  list.addEventListener('keydown', (event) => {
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
        target = list.querySelector('[data-action="toggle-report-tree"]');
      } else if (document.activeElement.dataset.action === 'toggle-report-folder' && expandedFolders.has(document.activeElement.dataset.id)) {
        const id = document.activeElement.dataset.id;
        expandedFolders.delete(id);
        renderList();
        target = [...list.querySelectorAll('[data-action="toggle-report-folder"]')].find((item) => item.dataset.id === id);
      } else {
        const logic = state.logics.find((item) => item.name === document.activeElement.dataset.name);
        target = logic?.folderId
          ? [...list.querySelectorAll('[data-action="toggle-report-folder"]')].find((item) => item.dataset.id === logic.folderId)
          : list.querySelector('[data-action="toggle-report-tree"]');
      }
    } else if (event.key === 'ArrowRight') {
      if (current === 0) {
        if (!treeExpanded) { treeExpanded = true; renderList(); target = list.querySelector('[data-action="toggle-report-tree"]'); }
        else target = items[1] || items[0];
      } else if (document.activeElement.dataset.action === 'toggle-report-folder') {
        const id = document.activeElement.dataset.id;
        if (!expandedFolders.has(id)) {
          expandedFolders.add(id);
          renderList();
          target = [...list.querySelectorAll('[data-action="toggle-report-folder"]')].find((item) => item.dataset.id === id);
        } else {
          const nested = document.activeElement.nextElementSibling;
          target = nested?.classList.contains('logic-folder-children') ? nested.querySelector('[role="treeitem"]') : null;
          target ||= document.activeElement;
        }
      } else return;
    } else return;
    event.preventDefault();
    target?.focus();
  }, { signal });

  renderList();
  renderReport();
  return () => {
    mounted = false;
    generation++;
    clearSheets();
    controller.abort();
  };
}
