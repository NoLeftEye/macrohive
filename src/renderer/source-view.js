// Vista "Origen de datos": el tipo elegido decide qué formulario se monta (nunca ambos).
function mountSource(section, state, { showError, openPath, loadApi, refreshApi, updateStatus }) {
  const controller = new AbortController();
  const { signal } = controller;
  const $ = (id) => document.getElementById(id);
  section.className = 'source-section';
  section.innerHTML = `
    <div class="source-toolbar">
      <h1>Origen de datos</h1>
      <button id="sourceAdd" type="button"><span class="codicon codicon-add" aria-hidden="true"></span> Agregar</button>
    </div>
    <div class="source-content">
      <p id="status" class="status" role="status"></p>
      <h2>Fuentes de datos del proyecto</h2>
      <p class="hint">${state.sources.length} fuentes de datos (máximo para nuevas cargas: 5).</p>
      <div class="source-grid">
        <table class="logic-table source-table">
          <thead><tr><th>Fuente</th><th>Origen</th><th>Filas</th><th>Fecha de carga</th><th>Lógicas</th><th>Grupos</th><th>Análisis</th><th>Calculadas</th><th>Acciones</th></tr></thead>
          <tbody id="sourceRows"></tbody>
        </table>
      </div>
    </div>
    <dialog id="sourceDialog" class="logic-dialog source-dialog" aria-labelledby="sourceDialogTitle">
      <div class="source-dialog-content">
        <h2 id="sourceDialogTitle">Agregar origen de datos</h2>
        <p class="hint">Selecciona el tipo de origen y configura los datos que deseas importar.</p>
        <div class="field">
          <label for="sourceType">Tipo de origen</label>
          <select id="sourceType">
            <option value="excel">Archivo Excel</option>
            <option value="api">API</option>
          </select>
        </div>
        <div id="sourcePanel"></div>
      </div>
    </dialog>`;
  const sourceDialog = $('sourceDialog');
  $('sourceAdd').disabled = state.loading || state.sources.length >= 5;
  $('sourceAdd').addEventListener('click', () => sourceDialog.showModal(), { signal });
  $('sourceType').value = state.sourceType;
  $('sourceType').disabled = state.loading;
  $('sourceType').addEventListener('change', () => {
    state.sourceType = $('sourceType').value;
    mountPanel();
  }, { signal });
  updateStatus();
  renderSources();
  mountPanel();
  document.addEventListener('dragover', () => {
    if (sourceDialog.open && !state.loading && state.sourceType === 'excel') $('drop')?.classList.add('over');
  }, { signal });
  document.addEventListener('dragleave', () => $('drop')?.classList.remove('over'), { signal });
  document.addEventListener('drop', (event) => {
    $('drop')?.classList.remove('over');
    const file = event.dataTransfer.files[0];
    if (!file || !sourceDialog.open || state.loading || state.sourceType !== 'excel') return;
    try {
      chooseExcel(window.api.pathForFile(file)).catch(sourceError);
    } catch (error) {
      sourceError(error);
    }
  }, { signal });

  function sourceError(error) {
    if (sourceDialog.open) sourceDialog.close();
    showError(error.message);
  }

  function renderSources() {
    const body = $('sourceRows');
    for (const [index, source] of state.sources.entries()) {
      const row = document.createElement('tr');
      const logics = state.logics.filter((logic) =>
        [...logic.groups, ...logic.measures, ...logic.conditions, ...(logic.analyses || [])]
          .some((reference) => reference.sheet === source.name));
      const folders = new Set(logics.map((logic) => logic.folderId).filter((id) => id !== null));
      const analyses = state.logics.flatMap((logic) => logic.analyses || [])
        .filter((analysis) => analysis.sheet === source.name).length;
      const calculated = (state.sheets[index]?.calculated || []).filter(Boolean).length;
      const values = [source.name, source.type === 'api' ? source.config.url : source.config.fileName,
        source.rowCount.toLocaleString(), new Date(source.loadedAt).toLocaleString(),
        logics.length, folders.size, analyses, calculated];
      for (const value of values) {
        const cell = document.createElement('td');
        cell.textContent = value;
        cell.title = String(value);
        row.append(cell);
      }
      const cell = document.createElement('td');
      cell.className = 'logic-grid-actions';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-button';
      const label = source.type === 'api' ? 'Actualizar fuente API' : 'Sustituir archivo Excel';
      button.setAttribute('aria-label', label);
      button.title = label;
      const icon = document.createElement('span');
      icon.className = `codicon codicon-${source.type === 'api' ? 'refresh' : 'replace'}`;
      icon.setAttribute('aria-hidden', 'true');
      button.append(icon);
      button.disabled = state.loading;
      button.addEventListener('click', async () => {
        if (source.type === 'api') {
          await refreshApi(source.id);
        } else {
          try {
            const path = await window.api.pickFile();
            if (path) await chooseExcel(path, source.id);
          } catch (error) {
            sourceError(error);
          }
        }
      }, { signal });
      cell.append(button);
      row.append(cell);
      body.append(row);
    }
  }

  async function chooseExcel(path, replaceId = null) {
    const names = await window.api.listExcelSheets(path);
    if (signal.aborted || (replaceId === null && !sourceDialog.open)) return;
    const limit = replaceId === null ? 5 - state.sources.length : 1;
    if (limit < 1) throw new Error('El proyecto admite hasta 5 fuentes de datos.');
    const dialog = document.createElement('dialog');
    dialog.className = 'logic-dialog source-sheet-dialog';
    const form = document.createElement('form');
    form.className = 'logic-dialog-form';
    const title = document.createElement('h2');
    title.textContent = 'Seleccionar hojas de Excel';
    const hint = document.createElement('p');
    hint.className = 'hint';
    hint.textContent = `Selecciona hasta ${limit} ${limit === 1 ? 'hoja' : 'hojas'}.`;
    const list = document.createElement('div');
    list.className = 'source-sheet-list';
    for (const name of names) {
      const label = document.createElement('label');
      label.className = 'check';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = name;
      label.append(checkbox, document.createTextNode(name));
      list.append(label);
    }
    const actions = document.createElement('div');
    actions.className = 'logic-dialog-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'secondary';
    cancel.textContent = 'Cancelar';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'neon-button';
    save.textContent = 'Aceptar';
    save.disabled = true;
    actions.append(cancel, save);
    form.append(title, hint, list, actions);
    dialog.append(form);
    section.append(dialog);
    list.addEventListener('change', () => {
      const checked = list.querySelectorAll('input:checked').length;
      save.disabled = checked === 0 || checked > limit;
      hint.textContent = `${checked} seleccionadas; máximo ${limit}.`;
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove(), { once: true });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      const selected = [...list.querySelectorAll('input:checked')].map((input) => input.value);
      dialog.close();
      if (sourceDialog.open) sourceDialog.close();
      await openPath(path, selected, replaceId);
    });
    dialog.showModal();
  }

  function mountPanel() {
    const panel = $('sourcePanel');
    if (state.sourceType === 'api') mountApi(panel);
    else mountExcelPanel(panel);
  }

  function mountExcelPanel(panel) {
    panel.innerHTML = `
      <div id="drop" class="drop">
        <p>Arrastra un archivo <code>.xlsx</code> aquí o</p>
        <button id="pick" type="button">Abrir archivo…</button>
        <p class="hint">Selecciona las hojas que deseas cargar; cada hoja cuenta como una fuente de datos.</p>
      </div>
      <div class="logic-dialog-actions source-dialog-actions"><button id="sourceCancel" type="button" class="secondary">Cancelar</button></div>`;
    $('sourceCancel').addEventListener('click', () => sourceDialog.close(), { signal });
    $('pick').disabled = state.loading || state.sources.length >= 5;
    $('pick').addEventListener('click', async () => {
      try {
        const path = await window.api.pickFile();
        if (path) await chooseExcel(path);
      } catch (err) {
        sourceError(err);
      }
    }, { signal });
  }

  function mountApi(panel) {
    const form = state.apiForm;
    panel.innerHTML = `
      <form id="apiForm" class="api-form" autocomplete="off">
        <div class="field-row">
          <div class="field method">
            <label for="apiMethod">Method</label>
            <select id="apiMethod">
              ${['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => `<option>${m}</option>`).join('')}
            </select>
          </div>
          <div class="field grow">
            <label for="apiUrl">URL</label>
            <input id="apiUrl" type="text" placeholder="https://api.ejemplo.com/datos" spellcheck="false" />
          </div>
        </div>
        <div class="field">
          <label for="apiAuth">Authorization (header)</label>
          <input id="apiAuth" type="text" placeholder="Bearer …" spellcheck="false" />
        </div>
        <label class="check"><input id="apiBodyEnabled" type="checkbox" /> Enviar body</label>
        <div class="field" id="bodyField" hidden>
          <label for="apiBody">Body (JSON)</label>
          <textarea id="apiBody" rows="6" spellcheck="false"></textarea>
        </div>
        <div class="field">
          <label for="apiDataPath">Propiedad de datos (vacío = raíz de la respuesta)</label>
          <input id="apiDataPath" type="text" placeholder="data" spellcheck="false" />
        </div>
        <div class="field" id="candidatesField" hidden>
          <label for="apiCandidates">Propiedades detectadas en la respuesta</label>
          <select id="apiCandidates"></select>
        </div>
        <p class="hint">La propiedad elegida debe ser un arreglo JSON de objetos (admite rutas como <code>resultado.items</code>); sus claves serán los encabezados. Usa <strong>Tests</strong> para detectar las propiedades disponibles.</p>
        <div id="apiResult" class="api-result" role="status" hidden></div>
        <div class="logic-dialog-actions source-dialog-actions">
          <button id="sourceCancel" type="button" class="secondary">Cancelar</button>
          <button id="apiTest" type="button" class="secondary">Tests</button>
          <button id="apiLoad" type="submit" class="neon-button">Aceptar</button>
        </div>
      </form>`;
    $('sourceCancel').addEventListener('click', () => sourceDialog.close(), { signal });
    $('apiMethod').value = form.method;
    $('apiUrl').value = form.url;
    $('apiAuth').value = form.auth || '';
    $('apiBodyEnabled').checked = !!form.bodyEnabled;
    $('apiBody').value = form.body || '';
    $('apiDataPath').value = form.dataPath || '';

    const showCandidates = (candidates) => {
      const select = $('apiCandidates');
      $('candidatesField').hidden = !candidates?.length;
      select.replaceChildren(...(candidates || []).map((c) => {
        const option = document.createElement('option');
        option.value = c.path;
        option.textContent = `${c.path || '(raíz)'} — ${c.count.toLocaleString()} registros`;
        return option;
      }));
      select.value = (candidates || []).some((c) => c.path === form.dataPath) ? form.dataPath : '';
      if (!select.value && candidates?.length) select.selectedIndex = -1;
    };

    const sync = () => {
      form.method = $('apiMethod').value;
      form.url = $('apiUrl').value;
      form.auth = $('apiAuth').value;
      form.dataPath = $('apiDataPath').value;
      form.bodyEnabled = $('apiBodyEnabled').checked && form.method !== 'GET';
      form.body = $('apiBody').value;
      $('apiBodyEnabled').disabled = form.method === 'GET';
      if (form.method === 'GET') $('apiBodyEnabled').checked = false;
      $('bodyField').hidden = !form.bodyEnabled;
    };
    $('apiForm').addEventListener('input', sync, { signal });
    $('apiForm').addEventListener('change', sync, { signal });
    sync();
    $('apiTest').disabled = state.loading;
    $('apiLoad').disabled = state.loading || state.sources.length >= 5;

    $('apiCandidates').addEventListener('change', () => {
      $('apiDataPath').value = $('apiCandidates').value;
      sync();
    }, { signal });

    $('apiTest').addEventListener('click', async () => {
      const result = $('apiResult');
      const testButton = $('apiTest');
      result.hidden = false;
      result.className = 'api-result';
      result.textContent = 'Probando…';
      $('apiTest').disabled = true;
      try {
        const r = await window.api.testApi({ ...form });
        if (!result.isConnected) return;
        const ok = r.ok && !r.error;
        showCandidates(r.candidates);
        result.classList.add(ok ? 'ok' : 'fail');
        result.textContent = ok
          ? `Conexión correcta (${r.status}, ${r.ms} ms): ${r.records.toLocaleString()} registros, ${r.columns.length} columnas.`
          : `${r.status ? `Estado ${r.status}: ` : ''}${r.error}`;
      } catch (err) {
        result.classList.add('fail');
        result.textContent = err.message;
      } finally {
        if (testButton.isConnected) testButton.disabled = state.loading;
      }
    }, { signal });

    $('apiForm').addEventListener('submit', (event) => {
      event.preventDefault();
      if (!state.loading) {
        sourceDialog.close();
        loadApi({ ...form });
      }
    }, { signal });
  }

  return () => controller.abort();
}
