const $ = (id) => document.getElementById(id);
const ROW_H = 24;
const IDX_W = 64;
const COL_W = 160;
const BUFFER = 20;
const MAX_H = 30_000_000;
const CHUNK = 200;

const state = { sheets: [], sources: [], current: 0, dataSorts: [], fileName: '', sourceType: 'excel', apiForm: { url: '', method: 'GET', auth: '', bodyEnabled: false, body: '', dataPath: '' }, status: '', loading: false, logics: [], folders: [], selectedLogic: -1, selectedReportName: null };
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

function accentText(color) {
  const rgb = color.match(/[0-9a-f]{2}/gi).map((part) => parseInt(part, 16) / 255)
    .map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2] > 0.179 ? '#000000' : '#ffffff';
}

function applySettings(settings) {
  state.settings = settings;
  const color = settings.appearance.accentColor.toLowerCase();
  const root = document.documentElement.style;
  root.setProperty('--accent', color);
  const text = accentText(color);
  root.setProperty('--accent-text', text);
  root.setProperty('--accent-hover', color === '#007acc' ? '#1c8ad6' :
    `color-mix(in srgb, ${color} 89%, ${text === '#000000' ? 'white' : 'black'})`);
  root.setProperty('--accent-drop', color === '#007acc' ? '#094771' : `color-mix(in srgb, ${color} 35%, #1e1e1e)`);
  const input = $('accent-color');
  if (input) input.value = color;
}

function sourceLabel(source) {
  if (!source) return '';
  return source.type === 'api' ? source.config.url : source.config.fileName || 'Excel';
}

function applyLoaded(res) {
  state.sheets = res.sheets;
  state.sources = res.sources || [];
  state.fileName = sourceLabel(state.sources[state.current]);
}

async function loadFrom(loader) {
  if (state.loading || opening) return false;
  opening = true;
  let loaded = false;
  try {
    state.loading = true;
    state.status = 'Cargando datos…';
    if (activeSection === 'source') showSection('source', true);
    const res = await loader();
    if (!res.ok) {
      showError(res.message);
    } else {
      state.dataSorts = [];
      state.current = Math.min(state.current, res.sheets.length - 1);
      applyLoaded(res);
      loaded = true;
    }
  } catch (err) {
    showError(err.message);
  } finally {
    state.loading = false;
    state.status = '';
    opening = false;
    if (loaded && activeSection === 'source') showSection('excel');
    else if (['source', 'excel', 'logic', 'reports', 'typing'].includes(activeSection)) showSection(activeSection, true);
  }
  return loaded;
}

async function openPath(filePath, sheetNames, replaceId = null) {
  if (!/\.xlsx$/i.test(filePath)) {
    showError('Solo se admiten archivos .xlsx.');
    return false;
  }
  return loadFrom(() => window.api.loadExcel(filePath, sheetNames, replaceId));
}

function loadApi(config) {
  return loadFrom(() => window.api.loadApi(config));
}

function refreshApi(sourceId) {
  return loadFrom(() => window.api.refreshApi(sourceId));
}

async function exportLogics(logics, kind) {
  const document = LogicModel.makeDocument(logics, kind, kind === 'document' ? state.folders : []);
  return window.api.exportLogics(JSON.stringify(document, null, 2));
}

window.api.onProgress((p) => {
  if (!state.loading) return;
  state.status = p.saving ? 'Guardando en el proyecto…' : `Analizando "${p.sheet}": ${p.rows.toLocaleString()} filas…`;
  updateStatus();
});

function showSection(name, force = false) {
  if (!state.settings) return;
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
  } else if (name === 'source') {
    disposeSection = mountSource(section, state, { showError, openPath, loadApi, refreshApi, updateStatus });
  } else if (name === 'logic') {
    disposeSection = mountLogic(section, state, { showError, exportLogics });
  } else if (name === 'reports') {
    disposeSection = mountReports(section, state);
  } else if (name === 'typing') {
    disposeSection = mountTyping(section, state, showError, () => {
      if (['excel', 'reports'].includes(activeSection)) showSection(activeSection, true);
    });
  } else if (name === 'settings') {
    disposeSection = mountSettings(section, state, applySettings, showError);
  } else {
    const title = document.createElement('h1');
    title.textContent = { typing: 'Tipado de datos', analysis: 'Análisis' }[name];
    section.className = 'placeholder';
    section.append(title);
    if (name === 'analysis') {
      const description = document.createElement('p');
      description.textContent = 'Esta sección estará disponible próximamente.';
      section.append(description);
    }
    disposeSection = () => {};
  }
}

document.querySelectorAll('.nav-button').forEach((button) => {
  button.addEventListener('click', () => showSection(button.dataset.section));
});

const menuButton = $('menu-button');
const appMenu = $('app-menu');
function closeMenu() {
  appMenu.hidden = true;
  menuButton.setAttribute('aria-expanded', 'false');
}
menuButton.addEventListener('click', () => {
  const open = appMenu.hidden;
  appMenu.hidden = !open;
  menuButton.setAttribute('aria-expanded', String(open));
});
$('menu-new-source').addEventListener('click', () => {
  closeMenu();
  showSection('source');
});
document.addEventListener('click', (event) => {
  if (!appMenu.hidden && !appMenu.contains(event.target) && !menuButton.contains(event.target)) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !appMenu.hidden) {
    closeMenu();
    menuButton.focus();
  }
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
        <div class="drop">
          <h1>Vista de datos</h1>
          <p>Aún no hay datos cargados.</p>
          <button id="goSource" type="button">Ir a Origen de datos</button>
        </div>
      </div>`;
    $('goSource').addEventListener('click', () => showSection('source'), { signal });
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
            <span class="summary-item" id="sumFolders" title="Grupos del proyecto"><span class="codicon codicon-folder" aria-hidden="true"></span><span class="v"></span></span>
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
    $('head').addEventListener('click', (event) => {
      const button = event.target.closest('[data-sort-column]');
      if (!button) return;
      const column = Number(button.dataset.sortColumn);
      state.dataSorts[state.current] = nextSort(state.dataSorts[state.current], column);
      ++renderToken;
      cache.clear();
      $('rows').replaceChildren();
      $('viewport').scrollTop = 0;
      renderHeaders();
      $('head').querySelector(`[data-sort-column="${column}"]`)?.focus();
      scheduleRender();
    }, { signal });
    window.addEventListener('resize', scheduleRender, { signal });
    selectSheet(state.current);
  }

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
    state.fileName = sourceLabel(state.sources[index]);
    $('fileName').textContent = state.fileName;
    $('tabs').children[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('sumRows').lastElementChild.textContent = `${sheet.rowCount.toLocaleString()} filas`;
    $('sumCols').lastElementChild.textContent = `${sheet.headers.length.toLocaleString()} columnas`;
    $('sumLogics').lastElementChild.textContent = `${state.logics.length.toLocaleString()} lógicas`;
    $('sumFolders').lastElementChild.textContent = `${state.folders.length.toLocaleString()} ${state.folders.length === 1 ? 'grupo' : 'grupos'}`;
    const width = IDX_W + sheet.headers.length * COL_W;
    renderHeaders();
    $('spacer').style.height = Math.min(sheet.rowCount * ROW_H, MAX_H) + 'px';
    $('rows').style.width = width + 'px';
    $('viewport').scrollTop = 0;
    $('viewport').scrollLeft = 0;
    scheduleRender();
  }

  function renderHeaders() {
    const sheet = state.sheets[state.current];
    const head = document.createElement('div');
    head.className = 'row';
    head.setAttribute('role', 'row');
    head.style.width = (IDX_W + sheet.headers.length * COL_W) + 'px';
    head.append(cell('#', 'idx'), ...sheet.headers.map((header, index) =>
      sortableCell(header, index, state.dataSorts[state.current])));
    $('head').replaceChildren(head);
  }

  function scheduleRender() {
    ++renderToken;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }

  async function getChunk(sheet, n, sort) {
    const key = `${sheet}:${n}:${sort ? `${sort.column}:${sort.direction}` : 'original'}`;
    if (!cache.has(key)) {
      cache.set(key, window.api.getRows(sheet, n * CHUNK, CHUNK, sort || null));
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
    const sort = state.dataSorts[sheetIndex];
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
      loaded = await Promise.all(chunks.map((n) => getChunk(sheetIndex, n, sort)));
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
        row.append(cell(value == null ? '' : displayValue(value), isNumericValue(value) ? 'num' : ''));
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

function displayValue(value) {
  if (!value || typeof value !== 'object') return value;
  if (value.type === 'number') return value.value;
  if (value.type === 'date') return `${value.value.slice(8, 10)}/${value.value.slice(5, 7)}/${value.value.slice(0, 4)}`;
  return String(value);
}

function isNumericValue(value) {
  return typeof value === 'number' || (value && value.type === 'number');
}

function cell(text, cls = '') {
  const element = document.createElement('div');
  element.className = 'cell ' + cls;
  element.textContent = text;
  element.title = text;
  return element;
}

function nextSort(current, column) {
  if (!current || current.column !== column) return { column, direction: 'asc' };
  if (current.direction === 'asc') return { column, direction: 'desc' };
  return null;
}

function sortableCell(text, index, sort) {
  const element = cell('', 'sort-cell');
  element.setAttribute('role', 'columnheader');
  const direction = sort && sort.column === index ? sort.direction : null;
  element.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sort-header';
  button.dataset.sortColumn = index;
  button.dataset.direction = direction || '';
  button.textContent = text;
  button.title = `Ordenar por ${text}`;
  element.append(button);
  return element;
}

async function init() {
  try {
    const res = await window.api.openProject?.();
    if (res?.ok) {
      applyLoaded(res);
      if (res.sources?.length) {
        state.sourceType = res.sources[0].type;
        if (res.sources[0].type === 'api') Object.assign(state.apiForm, res.sources[0].config);
      }
    } else if (res) {
      showError(res.message);
    }
  } catch (err) {
    showError(err.message);
  }
  if (state.sheets.length && activeSection === 'source') showSection('excel');
  else if (['source', 'excel', 'logic', 'reports', 'typing'].includes(activeSection)) showSection(activeSection, true);
}

async function start() {
  try {
    applySettings(await window.api.getSettings());
    state.loading = true;
    showSection('source');
    await init();
  } catch (error) {
    showError(error.message);
  } finally {
    state.loading = false;
    if (['source', 'excel', 'logic', 'reports', 'typing'].includes(activeSection)) showSection(activeSection, true);
  }
}
start();
