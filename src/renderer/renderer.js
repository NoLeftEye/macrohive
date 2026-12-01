const $ = (id) => document.getElementById(id);
const ROW_H = 24;
const IDX_W = 64;
const COL_W = 160;
const BUFFER = 20;
const MAX_H = 30_000_000;
const CHUNK = 200;

const state = { sheets: [], current: 0, fileName: '', status: '', loading: false, logics: [], selectedLogic: -1, selectedReportName: null };
let activeSection = '';
let disposeSection = () => {};
let opening = false;

function showError(msg) {
  $('errorMsg').textContent = msg;
  $('error').hidden = false;
  $('errorOk').focus();
}
$('errorOk').onclick = () => { $('error').hidden = true; };

function updateStatus() {
  const status = $('status');
  if (status) status.textContent = state.status;
}

async function openPath(filePath) {
  if (state.loading || opening) return;
  if (!/\.xlsx$/i.test(filePath)) {
    showError('Solo se admiten archivos .xlsx.');
    return;
  }
  opening = true;
  try {
    if (state.fileName && state.logics.length) {
      const choice = await window.api.confirmLogicReplacement();
      if (choice === 'cancel') return;
      if (choice === 'save' && !await exportLogics(state.logics, 'document')) return;
      if (choice !== 'save' && choice !== 'discard') throw new Error('No se pudo confirmar el cambio de Excel.');
      state.logics = [];
      state.selectedLogic = -1;
      state.selectedReportName = null;
    }
    state.loading = true;
    state.sheets = [];
    state.current = 0;
    state.fileName = '';
    state.status = 'Analizando archivo…';
    if (['excel', 'logic', 'reports'].includes(activeSection)) showSection(activeSection, true);
    const res = await window.api.loadExcel(filePath);
    if (!res.ok) {
      showError(res.message);
    } else {
      state.sheets = res.sheets;
      state.fileName = res.fileName;
    }
  } catch (err) {
    showError(err.message);
  } finally {
    state.loading = false;
    state.status = '';
    opening = false;
    if (['excel', 'logic', 'reports'].includes(activeSection)) showSection(activeSection, true);
  }
}

async function exportLogics(logics, kind) {
  const document = LogicModel.makeDocument(logics, kind);
  return window.api.exportLogics(JSON.stringify(document, null, 2));
}

window.api.onProgress((p) => {
  if (!state.loading) return;
  state.status = `Analizando "${p.sheet}": ${p.rows.toLocaleString()} filas…`;
  updateStatus();
});

function showSection(name, force = false) {
  if (name === activeSection && !force) return;
  disposeSection();
  const section = $('section');
  section.replaceChildren();
  activeSection = name;
  document.querySelectorAll('.nav-button').forEach((button) => {
    const active = button.dataset.section === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (name === 'excel') {
    disposeSection = mountExcel(section);
  } else if (name === 'logic') {
    disposeSection = mountLogic(section, state, { showError, exportLogics });
  } else if (name === 'reports') {
    disposeSection = mountReports(section, state);
  } else {
    const title = document.createElement('h1');
    title.textContent = name === 'analysis' ? 'Análisis' : 'Reportes';
    const description = document.createElement('p');
    description.textContent = 'Esta sección estará disponible próximamente.';
    section.className = 'placeholder';
    section.append(title, description);
    disposeSection = () => {};
  }
}

document.querySelectorAll('.nav-button').forEach((button) => {
  button.addEventListener('click', () => showSection(button.dataset.section));
});

// No permitir que Chromium navegue a un archivo soltado fuera de Excel.
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => event.preventDefault());

function mountExcel(section) {
  const controller = new AbortController();
  const { signal } = controller;
  let renderToken = 0;
  let raf = 0;
  const cache = new Map();
  section.className = 'excel-section';

  if (!state.sheets.length) {
    section.innerHTML = `
      <div id="welcome">
        <div id="drop" class="drop">
          <h1>MCI Auditor</h1>
          <p>Arrastra un archivo <code>.xlsx</code> aquí o</p>
          <button id="pick" type="button">Abrir archivo…</button>
          <p class="hint">La primera fila debe contener encabezados y el archivo no debe tener fórmulas.</p>
          <p id="status" class="status"></p>
        </div>
      </div>`;
    $('pick').disabled = state.loading;
    updateStatus();
    $('pick').addEventListener('click', async () => {
      try {
        const path = await window.api.pickFile();
        if (path) await openPath(path);
      } catch (err) {
        showError(err.message);
      }
    }, { signal });
  } else {
    section.innerHTML = `
      <div id="sheetView">
        <div class="file-name" id="fileName"></div>
        <div id="grid">
          <div id="head"></div>
          <div id="viewport"><div id="spacer"></div><div id="rows"></div></div>
        </div>
        <footer id="statusbar">
          <button id="tabsPrev" class="tabs-nav" type="button" aria-label="Hojas anteriores" hidden>
            <span class="codicon codicon-chevron-left" aria-hidden="true"></span></button>
          <div id="tabs" aria-label="Hojas"></div>
          <button id="tabsNext" class="tabs-nav" type="button" aria-label="Hojas siguientes" hidden>
            <span class="codicon codicon-chevron-right" aria-hidden="true"></span></button>
          <div id="summary" aria-label="Resumen del archivo">
            <span class="summary-item" id="sumRows" title="Filas de la hoja activa"><span class="codicon codicon-list-flat" aria-hidden="true"></span><span class="v"></span></span>
            <span class="summary-item" id="sumCols" title="Columnas de la hoja activa"><span class="codicon codicon-split-horizontal" aria-hidden="true"></span><span class="v"></span></span>
            <span class="summary-item" id="sumLogics" title="Lógicas cargadas"><span class="codicon codicon-symbol-operator" aria-hidden="true"></span><span class="v"></span></span>
          </div>
        </footer>
      </div>`;
    $('fileName').textContent = state.fileName;
    const tabs = $('tabs');
    const updateTabsNav = () => {
      const overflow = tabs.scrollWidth > tabs.clientWidth + 1;
      $('tabsPrev').hidden = $('tabsNext').hidden = !overflow;
    };
    const scrollTabs = (dir) => tabs.scrollBy({ left: dir * Math.max(80, tabs.clientWidth * 0.6), behavior: 'smooth' });
    $('tabsPrev').addEventListener('click', () => scrollTabs(-1), { signal });
    $('tabsNext').addEventListener('click', () => scrollTabs(1), { signal });
    const tabsObserver = new ResizeObserver(updateTabsNav);
    tabsObserver.observe(tabs);
    signal.addEventListener('abort', () => tabsObserver.disconnect());
    tabs.replaceChildren(...state.sheets.map((sheet, index) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'tab';
      tab.textContent = sheet.name;
      tab.addEventListener('click', () => selectSheet(index), { signal });
      return tab;
    }));
    $('viewport').addEventListener('scroll', () => {
      $('head').scrollLeft = $('viewport').scrollLeft;
      scheduleRender();
    }, { signal });
    window.addEventListener('resize', scheduleRender, { signal });
    selectSheet(state.current);
  }

  document.addEventListener('dragover', () => {
    const drop = $('drop');
    if (drop && !state.loading) drop.classList.add('over');
  }, { signal });
  document.addEventListener('dragleave', () => {
    const drop = $('drop');
    if (drop) drop.classList.remove('over');
  }, { signal });
  document.addEventListener('drop', (event) => {
    const drop = $('drop');
    if (drop) drop.classList.remove('over');
    const file = event.dataTransfer.files[0];
    if (file && !state.loading) {
      try {
        openPath(window.api.pathForFile(file));
      } catch (err) {
        showError(err.message);
      }
    }
  }, { signal });

  function selectSheet(index) {
    ++renderToken;
    cancelAnimationFrame(raf);
    cache.clear();
    state.current = index;
    [...$('tabs').children].forEach((tab, i) => {
      tab.classList.toggle('active', i === index);
      tab.setAttribute('aria-pressed', String(i === index));
    });
    const sheet = state.sheets[index];
    $('tabs').children[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('sumRows').lastElementChild.textContent = `${sheet.rowCount.toLocaleString()} filas`;
    $('sumCols').lastElementChild.textContent = `${sheet.headers.length.toLocaleString()} columnas`;
    $('sumLogics').lastElementChild.textContent = `${state.logics.length.toLocaleString()} lógicas`;
    const width = IDX_W + sheet.headers.length * COL_W;
    const head = document.createElement('div');
    head.className = 'row';
    head.style.width = width + 'px';
    head.append(cell('#', 'idx'), ...sheet.headers.map((header) => cell(header)));
    $('head').replaceChildren(head);
    $('spacer').style.height = Math.min(sheet.rowCount * ROW_H, MAX_H) + 'px';
    $('rows').style.width = width + 'px';
    $('viewport').scrollTop = 0;
    $('viewport').scrollLeft = 0;
    scheduleRender();
  }

  function scheduleRender() {
    ++renderToken;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }

  async function getChunk(sheet, n) {
    const key = sheet + ':' + n;
    if (!cache.has(key)) {
      cache.set(key, window.api.getRows(sheet, n * CHUNK, CHUNK));
      if (cache.size > 100) cache.delete(cache.keys().next().value);
    }
    const request = cache.get(key);
    try {
      return await request;
    } catch (err) {
      if (cache.get(key) === request) cache.delete(key);
      throw err;
    }
  }

  async function render() {
    const token = ++renderToken;
    const sheetIndex = state.current;
    const sheet = state.sheets[sheetIndex];
    const viewport = $('viewport');
    const maxScroll = Math.max(1, Math.min(sheet.rowCount * ROW_H, MAX_H) - viewport.clientHeight);
    const totalScroll = Math.max(1, sheet.rowCount * ROW_H - viewport.clientHeight);
    const virtualTop = viewport.scrollTop * (totalScroll / maxScroll);
    const first = Math.max(0, Math.floor(virtualTop / ROW_H) - BUFFER);
    const last = Math.min(sheet.rowCount, Math.ceil((virtualTop + viewport.clientHeight) / ROW_H) + BUFFER);
    if (last <= first) { $('rows').replaceChildren(); return; }

    const chunks = [];
    for (let n = Math.floor(first / CHUNK); n <= Math.floor((last - 1) / CHUNK); n++) chunks.push(n);
    let loaded;
    try {
      loaded = await Promise.all(chunks.map((n) => getChunk(sheetIndex, n)));
    } catch (err) {
      if (token === renderToken) showError(err.message);
      return;
    }
    if (token !== renderToken) return;

    const fragment = document.createDocumentFragment();
    for (let r = first; r < last; r++) {
      const data = loaded[Math.floor(r / CHUNK) - chunks[0]][r % CHUNK];
      if (!data) continue;
      const row = document.createElement('div');
      row.className = 'row';
      row.append(cell(r + 1, 'idx'));
      for (const value of data) {
        row.append(cell(value == null ? '' : value, typeof value === 'number' ? 'num' : ''));
      }
      fragment.append(row);
    }
    const rows = $('rows');
    rows.replaceChildren(fragment);
    rows.style.transform = `translateY(${viewport.scrollTop - (virtualTop - first * ROW_H)}px)`;
    $('head').scrollLeft = viewport.scrollLeft;
  }

  return () => {
    ++renderToken;
    cancelAnimationFrame(raf);
    controller.abort();
    cache.clear();
  };
}

function cell(text, cls = '') {
  const element = document.createElement('div');
  element.className = 'cell ' + cls;
  element.textContent = text;
  element.title = text;
  return element;
}

showSection('excel');
