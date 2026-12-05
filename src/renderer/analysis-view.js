const AnalysisCharts = (() => {
  const MAX_POINTS = 500;
  const names = { count: 'Conteo', sum: 'Suma', average: 'Promedio', min: 'Mínimo', max: 'Máximo' };
  const colors = ['#4daaf0', '#e7a64b', '#73c991', '#c586c0', '#f48771', '#dcdcaa', '#4ec9b0', '#b5cea8'];
  const svgNS = 'http://www.w3.org/2000/svg';

  function valueText(value) {
    if (value === null || value === undefined || value === '') return '(vacío)';
    if (typeof value === 'object' && value.type === 'number') return value.value;
    if (typeof value === 'object' && value.type === 'date') {
      return `${value.value.slice(8, 10)}/${value.value.slice(5, 7)}/${value.value.slice(0, 4)}`;
    }
    return String(value);
  }

  function points(sheet, rows, analysis) {
    const groupIndex = analysis.group === null ? -1 : sheet.groups.indexOf(analysis.group);
    if ((analysis.group === null && sheet.groups.length) || (analysis.group !== null && groupIndex < 0)) {
      throw new Error('La agrupación seleccionada ya no existe en el resumen. Edita el análisis.');
    }
    const measureIndex = sheet.measures.findIndex((item) =>
      item.operation === analysis.measure.operation && item.column === analysis.measure.column);
    if (measureIndex < 0) throw new Error('La medida seleccionada ya no existe en el resumen. Edita el análisis.');
    if (!rows.length) throw new Error('No hay resultados para graficar.');
    return rows.map(({ values }) => {
      const raw = values[sheet.groups.length + measureIndex];
      const number = typeof raw === 'number' ? raw :
        raw && raw.type === 'number' ? Number(raw.value) : NaN;
      if (!Number.isFinite(number) || (number === 0 && raw && raw.type === 'number' &&
          /[1-9]/.test(raw.value.split(/[eE]/)[0]))) {
        throw new Error('La medida contiene valores vacíos, no numéricos o fuera del rango de la gráfica.');
      }
      if (analysis.type === 'pie' && number < 0) throw new Error('El gráfico de pastel no admite valores negativos.');
      const indices = groupIndex < 0 ? [] : [groupIndex, ...sheet.groups.map((_, i) => i).filter((i) => i !== groupIndex)];
      const label = indices.length ? indices.map((i) => `${sheet.groups[i]}: ${valueText(values[i])}`).join(' · ') : 'Total';
      return { label, value: number, text: valueText(raw) };
    });
  }

  function svgNode(tag, attributes = {}, text) {
    const node = document.createElementNS(svgNS, tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function render(container, sheet, rows, analysis) {
    const data = points(sheet, rows, analysis);
    const svg = svgNode('svg', { viewBox: '0 0 640 280', role: 'img', 'aria-label': analysis.name });
    const title = svgNode('title', {}, `${analysis.name}: ${names[analysis.measure.operation]} ${analysis.measure.column || 'filas'}`);
    svg.append(title);
    if (analysis.type === 'pie') {
      const max = Math.max(...data.map((point) => point.value));
      if (max === 0) throw new Error('El gráfico de pastel necesita al menos un valor positivo.');
      const scaled = data.map((point) => point.value / max);
      const total = scaled.reduce((sum, value) => sum + value, 0);
      let angle = -Math.PI / 2;
      data.forEach((point, i) => {
        const fraction = scaled[i] / total;
        if (!fraction) return;
        const end = angle + fraction * Math.PI * 2;
        const shape = fraction >= 1 - 1e-12
          ? svgNode('circle', { cx: 320, cy: 140, r: 120, fill: colors[i % colors.length] })
          : svgNode('path', { d: `M 320 140 L ${320 + 120 * Math.cos(angle)} ${140 + 120 * Math.sin(angle)} A 120 120 0 ${fraction > 0.5 ? 1 : 0} 1 ${320 + 120 * Math.cos(end)} ${140 + 120 * Math.sin(end)} Z`, fill: colors[i % colors.length] });
        shape.append(svgNode('title', {}, `${point.label}: ${point.text}`));
        svg.append(shape);
        angle = end;
      });
    } else {
      const min = Math.min(0, ...data.map((point) => point.value));
      const max = Math.max(0, ...data.map((point) => point.value));
      const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
      const low = min / scale;
      const high = max / scale;
      const y = (value) => 20 + (high - value / scale) / (high - low || 1) * 210;
      const zero = y(0);
      svg.append(svgNode('line', { x1: 55, y1: zero, x2: 630, y2: zero, stroke: 'currentColor' }));
      svg.append(svgNode('text', { x: 50, y: 25, 'text-anchor': 'end', fill: 'currentColor', 'font-size': 11 }, max.toLocaleString()));
      svg.append(svgNode('text', { x: 50, y: 230, 'text-anchor': 'end', fill: 'currentColor', 'font-size': 11 }, min.toLocaleString()));
      const step = 575 / data.length;
      const coordinates = [];
      data.forEach((point, i) => {
        const x = 55 + step * (i + 0.5);
        const position = y(point.value);
        if (analysis.type === 'bar') {
          const bar = svgNode('rect', { x: x - step * 0.35, y: Math.min(position, zero), width: step * 0.7,
            height: Math.max(Math.abs(position - zero), 1), fill: colors[i % colors.length] });
          bar.append(svgNode('title', {}, `${point.label}: ${point.text}`));
          svg.append(bar);
        } else {
          coordinates.push(`${x},${position}`);
        }
        if (i % Math.max(1, Math.ceil(data.length / 8)) === 0) {
          svg.append(svgNode('text', { x, y: 252, 'text-anchor': 'middle', fill: 'currentColor', 'font-size': 10 },
            point.label.length > 15 ? `${point.label.slice(0, 14)}…` : point.label));
        }
      });
      if (analysis.type === 'line') {
        svg.append(svgNode('polyline', { points: coordinates.join(' '), fill: 'none', stroke: colors[0], 'stroke-width': 2 }));
        data.forEach((point, i) => {
          const dot = svgNode('circle', { cx: 55 + step * (i + 0.5), cy: y(point.value), r: 3, fill: colors[0] });
          dot.append(svgNode('title', {}, `${point.label}: ${point.text}`));
          svg.append(dot);
        });
      }
    }
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = `Ver datos (${data.length})`;
    const table = document.createElement('table');
    table.className = 'analysis-data';
    const header = document.createElement('tr');
    for (const text of ['Categoría', `${names[analysis.measure.operation]}-${analysis.measure.column || 'filas'}`]) {
      const th = document.createElement('th'); th.textContent = text; header.append(th);
    }
    table.append(header);
    data.forEach((point, i) => {
      const tr = document.createElement('tr');
      const label = document.createElement('td');
      const swatch = document.createElement('span');
      swatch.className = 'analysis-swatch';
      swatch.style.backgroundColor = colors[analysis.type === 'line' ? 0 : i % colors.length];
      label.append(swatch, document.createTextNode(point.label));
      const value = document.createElement('td'); value.textContent = point.text;
      tr.append(label, value); table.append(tr);
    });
    details.append(summary, table);
    container.replaceChildren(svg, details);
  }

  return { MAX_POINTS, names, points, render };
})();

function mountAnalysis(section, state, onChange) {
  const controller = new AbortController();
  const { signal } = controller;
  let mounted = true;
  let queue = Promise.resolve();
  const cache = new Map();
  section.className = 'analysis-workspace';
  section.innerHTML = `
    <div class="analysis-toolbar">
      <h1>Análisis</h1>
      <button type="button" class="icon-button" data-action="add-analysis" aria-label="Agregar análisis">
        <span class="codicon codicon-add" aria-hidden="true"></span><span class="tooltip" role="tooltip">Agregar análisis</span>
      </button>
      <span class="analysis-divider" aria-hidden="true"></span>
      <label class="analysis-filter">
        <span class="codicon codicon-folder" title="Filtrar análisis por grupo de lógicas" aria-hidden="true"></span>
        <span class="sr-only">Filtrar análisis por grupo de lógicas</span>
        <select data-field="filter"><option value="all">Todos los grupos</option><option value="root">Sin grupo</option></select>
      </label>
    </div>
    <div class="analysis-content"></div>`;
  const content = section.querySelector('.analysis-content');
  const filter = section.querySelector('[data-field="filter"]');
  for (const folder of state.folders) {
    const option = document.createElement('option');
    option.value = `folder:${folder.id}`; option.textContent = folder.name; filter.append(option);
  }

  function getReport(logic) {
    if (!cache.has(logic.id)) {
      const run = async () => {
        if (!mounted) throw new Error('La vista de análisis se cerró.');
        const result = await window.api.createReport(logic);
        const sheets = [];
        for (let index = 0; index < result.sheets.length; index++) {
          const sheet = result.sheets[index];
          const rows = [];
          if (sheet.summaryCount <= AnalysisCharts.MAX_POINTS) {
            for (let start = 0; start < sheet.summaryCount; start += 200) {
              if (!mounted) throw new Error('La vista de análisis se cerró.');
              rows.push(...await window.api.getReportSummary(result.reportId, index, start, 200));
            }
          }
          sheets.push({ ...sheet, rows });
        }
        return sheets;
      };
      const job = queue.then(run, run);
      queue = job.then(() => undefined, () => undefined);
      cache.set(logic.id, job);
    }
    return cache.get(logic.id);
  }

  function renderChart(container, sheet, analysis) {
    if (!sheet) throw new Error('La fuente seleccionada ya no aparece en el resumen. Edita el análisis.');
    if (sheet.summaryCount > AnalysisCharts.MAX_POINTS) {
      throw new Error(`El resumen supera el límite de ${AnalysisCharts.MAX_POINTS} combinaciones para una gráfica.`);
    }
    AnalysisCharts.render(container, sheet, sheet.rows, analysis);
  }

  function renderCards() {
    content.replaceChildren();
    const visible = state.logics.filter((logic) => filter.value === 'all' ||
      (filter.value === 'root' ? logic.folderId === null : `folder:${logic.folderId}` === filter.value));
    let count = 0;
    for (const logic of visible) {
      const folder = state.folders.find((item) => item.id === logic.folderId);
      (logic.analyses || []).forEach((analysis, index) => {
        count++;
        const card = document.createElement('article');
        card.className = 'analysis-card';
        const heading = document.createElement('div'); heading.className = 'analysis-card-heading';
        const title = document.createElement('h2'); title.textContent = analysis.name;
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'icon-button';
        edit.setAttribute('aria-label', `Editar ${analysis.name}`); edit.title = 'Editar análisis';
        edit.innerHTML = '<span class="codicon codicon-edit" aria-hidden="true"></span>';
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'icon-button';
        remove.setAttribute('aria-label', `Eliminar ${analysis.name}`); remove.title = 'Eliminar análisis';
        remove.innerHTML = '<span class="codicon codicon-trash" aria-hidden="true"></span>';
        edit.addEventListener('click', () => openDialog(logic, index));
        remove.addEventListener('click', () => {
          if (!window.confirm(`¿Eliminar el análisis "${analysis.name}"?`)) return;
          logic.analyses.splice(index, 1); onChange(); renderCards();
        });
        heading.append(title, edit, remove);
        const context = document.createElement('p'); context.className = 'analysis-context';
        context.textContent = `${folder ? folder.name : 'Sin grupo'} · ${logic.name} · ${analysis.sheet}`;
        const chart = document.createElement('div'); chart.className = 'analysis-chart'; chart.textContent = 'Calculando resumen…';
        card.append(heading, context, chart); content.append(card);
        getReport(logic).then((sheets) => {
          if (!mounted || !card.isConnected) return;
          try { renderChart(chart, sheets.find((sheet) => sheet.name === analysis.sheet), analysis); }
          catch (error) { chart.textContent = error.message; chart.classList.add('analysis-error'); }
        }, (error) => {
          if (mounted && card.isConnected) { chart.textContent = error.message; chart.classList.add('analysis-error'); }
        });
      });
    }
    if (!count) {
      const empty = document.createElement('p'); empty.className = 'analysis-empty';
      empty.textContent = 'No hay análisis en este grupo. Usa Agregar análisis para crear una gráfica.';
      content.append(empty);
    }
  }

  function openDialog(editLogic = null, editIndex = -1) {
    const existing = editLogic ? editLogic.analyses[editIndex] : null;
    const dialog = document.createElement('dialog');
    dialog.className = 'logic-dialog analysis-dialog';
    dialog.innerHTML = `
      <form class="analysis-form">
        <h2>${existing ? 'Editar análisis' : 'Agregar análisis'}</h2>
        <div class="analysis-editor">
          <div class="analysis-fields">
            <label>Nombre<input data-field="name" required maxlength="200"></label>
            <label>Lógica<select data-field="logic"></select></label>
            <label>Fuente de datos<select data-field="sheet"></select></label>
            <label>Tipo de gráfica<select data-field="type"><option value="bar">Barras</option><option value="line">Líneas</option><option value="pie">Pastel</option></select></label>
            <label>Eje / categoría<select data-field="group"></select></label>
            <label>Medida / valor<select data-field="measure"></select></label>
          </div>
          <div><h3>Vista previa</h3><div class="analysis-preview" aria-live="polite"></div></div>
        </div>
        <p class="analysis-error" role="alert"></p>
        <div class="logic-dialog-actions"><button type="button" class="secondary" data-action="cancel">Cancelar</button><button type="submit" disabled>${existing ? 'Guardar' : 'Agregar'}</button></div>
      </form>`;
    section.append(dialog);
    const form = dialog.querySelector('form');
    const field = (name) => form.querySelector(`[data-field="${name}"]`);
    const preview = form.querySelector('.analysis-preview');
    const error = form.querySelector('.analysis-error');
    const submit = form.querySelector('[type=submit]');
    const logicSelect = field('logic');
    let sheets = [];
    let request = 0;
    function option(select, value, text) {
      const item = document.createElement('option'); item.value = value; item.textContent = text; select.append(item);
    }
    state.logics.forEach((logic) => option(logicSelect, logic.id, logic.name));
    if (editLogic) { logicSelect.value = editLogic.id; logicSelect.disabled = true; }
    else if (state.logics[state.selectedLogic]) logicSelect.value = state.logics[state.selectedLogic].id;
    field('name').value = existing ? existing.name : 'Nuevo análisis';
    field('type').value = existing ? existing.type : 'bar';
    const selectedLogic = () => state.logics.find((logic) => logic.id === logicSelect.value);
    const selectedSheet = () => sheets.find((sheet) => sheet.name === field('sheet').value);
    function configuration() {
      const sheet = selectedSheet();
      const measure = sheet && sheet.measures[Number(field('measure').value)];
      if (!sheet || !measure || field('measure').value === '' || field('group').value === '') return null;
      return { name: field('name').value.trim(), type: field('type').value, sheet: sheet.name,
        group: field('group').value === 'none' ? null : sheet.groups[Number(field('group').value)],
        measure: { operation: measure.operation, column: measure.column } };
    }
    function updatePreview() {
      submit.disabled = true;
      error.textContent = '';
      preview.replaceChildren();
      const config = configuration();
      if (!config || !config.name) { preview.textContent = 'Selecciona una fuente, categoría y medida.'; return; }
      try {
        renderChart(preview, selectedSheet(), config);
        submit.disabled = false;
      } catch (problem) {
        error.textContent = problem.message;
      }
    }
    function updateFields(saved = null) {
      const sheet = selectedSheet();
      const group = field('group'); const measure = field('measure');
      group.replaceChildren(); measure.replaceChildren();
      if (sheet) {
        if (!sheet.groups.length) option(group, 'none', 'Total');
        else sheet.groups.forEach((name, index) => option(group, String(index), name));
        sheet.measures.forEach((item, index) => option(measure, String(index),
          `${AnalysisCharts.names[item.operation]}-${item.column || 'filas'}`));
        if (saved) {
          const groupIndex = sheet.groups.indexOf(saved.group);
          group.value = saved.group === null && !sheet.groups.length ? 'none' : String(groupIndex);
          const measureIndex = sheet.measures.findIndex((item) =>
            item.operation === saved.measure.operation && item.column === saved.measure.column);
          measure.value = String(measureIndex);
        }
      }
      updatePreview();
    }
    async function loadLogic(saved = null) {
      const token = ++request;
      sheets = []; field('sheet').replaceChildren(); updateFields();
      const logic = selectedLogic();
      if (!logic) { error.textContent = 'Crea o importa una lógica antes de agregar un análisis.'; return; }
      preview.textContent = 'Calculando resumen…';
      try {
        const loaded = await getReport(logic);
        if (!mounted || !dialog.open || token !== request) return;
        sheets = loaded;
        sheets.forEach((sheet) => option(field('sheet'), sheet.name, sheet.name));
        if (saved) field('sheet').value = saved.sheet;
        else {
          const first = sheets.find((sheet) => sheet.measures.length);
          if (first) field('sheet').value = first.name;
        }
        updateFields(saved);
      } catch (problem) {
        if (mounted && dialog.open && token === request) { preview.textContent = ''; error.textContent = problem.message; }
      }
    }
    logicSelect.addEventListener('change', () => loadLogic());
    field('sheet').addEventListener('change', () => updateFields());
    for (const name of ['name', 'type', 'group', 'measure']) field(name).addEventListener('input', updatePreview);
    form.querySelector('[data-action="cancel"]').addEventListener('click', () => dialog.close());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const config = configuration();
      if (submit.disabled || !config || !selectedLogic()) return;
      const logic = selectedLogic();
      if (!logic.analyses) logic.analyses = [];
      if (existing) logic.analyses[editIndex] = config;
      else logic.analyses.push(config);
      onChange();
      dialog.close(); renderCards();
    });
    dialog.addEventListener('close', () => { request++; dialog.remove(); }, { once: true });
    dialog.showModal();
    loadLogic(existing);
  }

  filter.addEventListener('change', renderCards, { signal });
  section.querySelector('[data-action="add-analysis"]').addEventListener('click', () => openDialog(), { signal });
  renderCards();
  return () => { mounted = false; controller.abort(); };
}

if (typeof module !== 'undefined') module.exports = AnalysisCharts;
