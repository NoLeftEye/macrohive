// Vista "Origen de datos": el tipo elegido decide qué formulario se monta (nunca ambos).
function mountSource(section, state, { showError, openPath, loadApi, updateStatus }) {
  const controller = new AbortController();
  const { signal } = controller;
  const $ = (id) => document.getElementById(id);
  section.className = 'source-section';
  section.innerHTML = `
    <div class="source-box">
      <h1>Origen de datos</h1>
      <div class="field">
        <label for="sourceType">Tipo de origen</label>
        <select id="sourceType">
          <option value="excel">Archivo Excel</option>
          <option value="api">API</option>
        </select>
      </div>
      <div id="sourcePanel"></div>
      <p id="status" class="status" role="status"></p>
    </div>`;
  $('sourceType').value = state.sourceType;
  $('sourceType').disabled = state.loading;
  $('sourceType').addEventListener('change', () => {
    state.sourceType = $('sourceType').value;
    mountPanel();
  }, { signal });
  updateStatus();
  mountPanel();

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
        <p class="hint">La primera fila debe contener encabezados y el archivo no debe tener fórmulas.</p>
      </div>`;
    $('pick').disabled = state.loading;
    $('pick').addEventListener('click', async () => {
      try {
        const path = await window.api.pickFile();
        if (path) await openPath(path);
      } catch (err) {
        showError(err.message);
      }
    }, { signal });
    document.addEventListener('dragover', () => {
      if (!state.loading) $('drop')?.classList.add('over');
    }, { signal });
    document.addEventListener('dragleave', () => $('drop')?.classList.remove('over'), { signal });
    document.addEventListener('drop', (event) => {
      $('drop')?.classList.remove('over');
      const file = event.dataTransfer.files[0];
      if (!file || state.loading) return;
      try {
        openPath(window.api.pathForFile(file));
      } catch (err) {
        showError(err.message);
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
        <div class="actions">
          <button id="apiTest" type="button" class="secondary">Tests</button>
          <button id="apiLoad" type="submit">Cargar datos</button>
        </div>
        <div id="apiResult" class="api-result" role="status" hidden></div>
      </form>`;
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
    for (const id of ['apiTest', 'apiLoad']) $(id).disabled = state.loading;

    $('apiCandidates').addEventListener('change', () => {
      $('apiDataPath').value = $('apiCandidates').value;
      sync();
    }, { signal });

    $('apiTest').addEventListener('click', async () => {
      const result = $('apiResult');
      result.hidden = false;
      result.className = 'api-result';
      result.textContent = 'Probando…';
      $('apiTest').disabled = true;
      try {
        const r = await window.api.testApi({ ...form });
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
        if ($('apiTest')) $('apiTest').disabled = state.loading;
      }
    }, { signal });

    $('apiForm').addEventListener('submit', (event) => {
      event.preventDefault();
      if (!state.loading) loadApi({ ...form });
    }, { signal });
  }

  return () => controller.abort();
}
