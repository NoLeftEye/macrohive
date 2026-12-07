const $ = (id) => document.getElementById(id);
const ROW_H = 24;
const IDX_W = 64;
const COL_W = 160;
const BUFFER = 20;
const MAX_H = 30_000_000;
const CHUNK = 200;

const state = { sheets: [], sources: [], current: 0, dataSorts: [], sourceType: 'excel', apiForm: { url: '', method: 'GET', auth: '', bodyEnabled: false, body: '', dataPath: '' }, status: '', loading: false, logics: [], folders: [], selectedLogic: -1, selectedReportName: null };
state.dataFilters = new Map();
state.refreshSchedules = new Map();
let activeSection = '';
let disposeSection = () => {};
let applyActionFilters = null;
let opening = false;
let deferredRefresh = null;
let projectStateReady = false;
let projectWrites = Promise.resolve();
let switchingProject = false;
let switchingRefresh = null;
let closingProject = false;
let projectActionTask = Promise.resolve();
const scheduleErrors = [];

function showError(msg) {
  $('errorMsg').textContent = msg;
  $('error').hidden = false;
  $('errorOk').focus();
}
$('errorOk').onclick = () => { $('error').hidden = true; flushScheduleErrors(); };

function flushScheduleErrors() {
  if (!scheduleErrors.length || !$('error').hidden || document.querySelector('dialog[open]')) return;
  showError(scheduleErrors.shift());
}

function showScheduleError(message) {
  scheduleErrors.push(message);
  const dialog = document.querySelector('dialog[open]');
  if (dialog) dialog.addEventListener('close', () => queueMicrotask(flushScheduleErrors), { once: true });
  else flushScheduleErrors();
}

function reportNameMigration(changes) {
  if (!changes?.length) return;
  persistProjectState();
  showScheduleError('Se renombraron lógicas del proyecto:\n' +
    changes.map(({ from, to }) => `${from} → ${to}`).join('\n'));
}

function persistProjectState() {
  if (!projectStateReady) {
    showScheduleError('No se guardaron los cambios: no se pudo cargar la configuración del proyecto.');
    return;
  }
  const logics = JSON.parse(JSON.stringify(state.logics));
  const folders = JSON.parse(JSON.stringify(state.folders));
  const filters = [...state.dataFilters].map(([id, entries]) => ({ id, filters: entries }));
  const snapshot = JSON.parse(JSON.stringify(filters));
  const write = async () => {
    await window.api.saveProjectLogics(logics, folders);
    await window.api.saveProjectFilters(snapshot);
  };
  projectWrites = projectWrites.then(write, write).catch((error) => {
    showScheduleError(`No se pudo guardar la configuración del proyecto: ${error.message}`);
    throw error;
  });
  projectWrites.catch(() => {});
}

function updateStatus() {
  const status = $('status');
  if (status) status.textContent = state.status;
}

function applySettings(settings) {
  state.settings = settings;
  const root = document.documentElement.style;
  for (const [role, cssName] of Object.entries({
    background: 'bg', accent: 'accent', secondary: 'secondary', success: 'success',
  })) {
    const { color, textColor } = settings.appearance.colors[role];
    root.setProperty(`--${cssName}`, color);
    root.setProperty(`--${cssName}-text`, textColor);
    root.setProperty(`--${cssName}-shade`, textColor === '#ffffff' ? '#000000' : '#ffffff');
  }
}

function applyLoaded(res) {
  state.sheets = res.sheets;
  state.sources = res.sources || [];
}

function applyApiForm(config) {
  for (const key of Object.keys(state.apiForm)) {
    if (Object.hasOwn(config, key)) state.apiForm[key] = config[key];
  }
}

async function loadFrom(loader) {
  if (state.loading || opening) return false;
  opening = true;
  let loaded = false;
  try {
    state.loading = true;
    state.status = 'Cargando datos…';
    if (activeSection === 'source' || activeSection === 'excel') showSection(activeSection, true);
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
    else if (['source', 'excel', 'logic', 'reports', 'typing', 'analysis'].includes(activeSection)) showSection(activeSection, true);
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

// Ejecuta una operación de columnas calculadas bloqueando la interfaz; los errores se propagan al llamador.
async function runCalculation(request, beforeRender) {
  if (state.loading || opening) throw new Error('Espera a que termine la carga de datos.');
  state.loading = true;
  const busy = CalcDialog.showBusy($('section'));
  state.calcProgress = busy.update;
  try {
    const res = await request();
    if (!res.ok) throw new Error(res.message);
    state.dataSorts = [];
    applyLoaded(res);
    beforeRender?.();
    if (beforeRender) persistProjectState();
  } finally {
    state.calcProgress = null;
    state.loading = false;
    busy.close();
  }
  showSection('excel', true);
}

async function exportLogics(logics, kind) {
  const document = LogicModel.makeDocument(logics, kind, kind === 'document' ? state.folders : []);
  return window.api.exportLogics(JSON.stringify(document, null, 2));
}

window.api.onProgress((p) => {
  if (state.calcProgress) { state.calcProgress(p); return; }
  if (!state.loading) return;
  state.status = p.saving ? 'Guardando en el proyecto…'
    : p.calculating ? 'Calculando columnas…'
      : `Analizando "${p.sheet}": ${p.rows.toLocaleString()} filas…`;
  updateStatus();
});

function updateScheduleStatus() {
  const counter = $('refreshCountdown');
  if (!counter) return;
  const source = state.sources[state.current];
  const schedule = source && state.refreshSchedules.get(source.id);
  counter.hidden = !schedule;
  if (schedule) {
    const seconds = schedule.remainingSeconds;
    const time = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
      .map((part) => String(part).padStart(2, '0')).join(':');
    counter.textContent = schedule.running ? 'Actualizando…' : time;
  }
}

function flushDeferredRefresh() {
  const pending = deferredRefresh;
  if (!pending || (pending.blocker.isConnected && pending.blocker.open)) return;
  deferredRefresh = null;
  pending.blocker.removeEventListener(pending.eventName, flushDeferredRefresh);
  if (activeSection === pending.sectionName) showSection(pending.sectionName, true);
}

function refreshActiveSection() {
  if (!['source', 'excel', 'logic', 'reports', 'typing', 'analysis'].includes(activeSection)) return;
  const sectionName = activeSection;
  const section = $('section');
  const dialog = section.querySelector('dialog[open]');
  const filterForm = section.querySelector('.data-filter-add[open]');
  const blocker = dialog || filterForm;
  if (blocker) {
    if (deferredRefresh?.blocker === blocker) return;
    deferredRefresh = { blocker, sectionName, eventName: dialog ? 'close' : 'toggle' };
    blocker.addEventListener(deferredRefresh.eventName, flushDeferredRefresh);
  } else showSection(sectionName, true);
}

window.api.onScheduleEvent?.((event) => {
  if (switchingProject && event.kind === 'updated') {
    switchingRefresh = event;
    return;
  }
  if (event.kind === 'state') {
    state.refreshSchedules.set(event.sourceId, event);
    updateScheduleStatus();
  } else if (event.kind === 'stopped') {
    state.refreshSchedules.delete(event.sourceId);
    updateScheduleStatus();
  } else if (event.kind === 'updated') {
    state.dataSorts = [];
    applyLoaded(event);
    refreshActiveSection();
  } else if (event.kind === 'error') {
    const source = state.sources.find((item) => item.id === event.sourceId);
    showScheduleError(`No se pudo actualizar la fuente API${source ? ` "${source.name}"` : ''}: ${event.message}`);
  } else if (event.kind === 'worker-exit' && state.refreshSchedules.size) {
    state.refreshSchedules.clear();
    updateScheduleStatus();
    showScheduleError('El proceso de datos terminó; se detuvieron los refrescos programados.');
  }
});

function showSection(name, force = false, onInitialRender = null) {
  if (!state.settings) return;
  if (name === activeSection && !force) return;
  if (deferredRefresh) {
    deferredRefresh.blocker.removeEventListener(deferredRefresh.eventName, flushDeferredRefresh);
    deferredRefresh = null;
  }
  disposeSection();
  const section = $('section');
  section.replaceChildren();
  queueMicrotask(flushScheduleErrors);
  activeSection = name;
  document.querySelectorAll('.nav-button').forEach((button) => {
    const active = button.dataset.section === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  if (name === 'excel') {
    disposeSection = mountExcel(section, onInitialRender);
  } else if (name === 'source') {
    disposeSection = mountSource(section, state, { showError, openPath, loadApi, refreshApi, updateStatus });
  } else if (name === 'logic') {
    disposeSection = mountLogic(section, state, { showError, exportLogics,
      onChange: persistProjectState });
  } else if (name === 'reports') {
    disposeSection = mountReports(section, state);
  } else if (name === 'analysis') {
    disposeSection = mountAnalysis(section, state, persistProjectState);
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
    disposeSection = () => {};
  }
}

document.querySelectorAll('.nav-button').forEach((button) => {
  button.addEventListener('click', () => showSection(button.dataset.section));
});

function findActionName(items, name, label) {
  const exact = items.findIndex((item) => item.name === name);
  if (exact >= 0) return exact;
  const matches = items.map((item, index) => ({ item, index }))
    .filter(({ item }) => item.name.toLowerCase() === name.toLowerCase());
  if (matches.length === 1) return matches[0].index;
  if (matches.length > 1) throw new Error(`El nombre de ${label} es ambiguo; utiliza mayúsculas exactas.`);
  throw new Error(`No existe ${label} ${JSON.stringify(name)}.`);
}

async function executeAction(action, isCurrent) {
  if (!state.settings) throw new Error('La aplicación aún se está iniciando.');
  if (action.command === 'fd') { showSection('source'); return; }
  if (action.command === 'logica' || action.command === 'reporte') {
    const index = findActionName(state.logics, action.name, 'la lógica');
    if (action.command === 'logica') {
      state.selectedLogic = index;
      showSection('logic', true);
    } else {
      state.selectedReportName = state.logics[index].name;
      showSection('reports', true);
    }
    return;
  }
  if (state.loading) throw new Error('Espera a que termine la carga de datos.');
  const index = findActionName(state.sheets, action.command === 'dv' ? action.name : action.source, 'la fuente de datos');
  if (action.command === 'dv') {
    state.current = index;
    showSection('excel', true);
    return;
  }
  const sheet = state.sheets[index];
  const source = state.sources[index];
  const columnIndex = findActionName(sheet.headers.map((name) => ({ name })), action.column, 'la columna');
  const previous = state.dataFilters.get(source.id);
  const filters = [...(previous || []), { column: sheet.headers[columnIndex], operator: action.operator, value: action.value }];
  const revision = await window.api.validateDataFilters(index, filters);
  if (!isCurrent()) return;
  if (state.loading || state.sheets[index] !== sheet || state.sources[index] !== source ||
      state.dataFilters.get(source.id) !== previous) {
    throw new Error('Los datos o filtros cambiaron. Vuelve a ejecutar la acción.');
  }
  state.current = index;
  showSection('excel', true);
  const apply = applyActionFilters;
  try {
    await apply(filters, revision, isCurrent);
    if (state.dataFilters.get(source.id) !== filters) throw new Error('La vista cambió. Vuelve a ejecutar la acción.');
  } catch (error) {
    if (activeSection === 'excel' && applyActionFilters === apply) showSection('excel', true);
    throw error;
  }
}

ActionBar.mount($('search'), $('searchbox'), $('action-suggestions'), $('action-notice'),
  () => ({ sheets: state.sheets, logics: state.logics }), executeAction);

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

async function saveCurrentProject() {
  if (!projectStateReady) throw new Error('No se pudo cargar la configuración del proyecto.');
  persistProjectState();
  await projectWrites;
  return window.api.saveProject();
}

async function confirmProjectReplacement() {
  if (!state.sources.length && !state.logics.length && !state.folders.length) return 'discard';
  const choice = await window.api.confirmProjectReplacement();
  if (choice === 'cancel') return 'cancel';
  if (choice === 'save') return await saveCurrentProject() ? 'save' : 'cancel';
  if (choice === 'discard') return 'discard';
  throw new Error('La confirmación del proyecto no es válida.');
}

function applyProject(result) {
  disposeSection();
  disposeSection = () => {};
  state.logics = result.projectState.logics;
  state.folders = result.projectState.folders;
  state.dataFilters = new Map(result.projectState.filters.map(({ id, filters }) => [id, filters]));
  state.refreshSchedules.clear();
  state.current = 0;
  state.dataSorts = [];
  state.selectedLogic = -1;
  state.selectedReportName = null;
  state.sourceType = result.sources[0]?.type || 'excel';
  state.apiForm = { url: '', method: 'GET', auth: '', bodyEnabled: false, body: '', dataPath: '' };
  if (state.sourceType === 'api') applyApiForm(result.sources[0].config);
  applyLoaded(result);
  projectStateReady = true;
  reportNameMigration(result.projectState.nameChanges);
  state.loading = false;
  showSection(state.sheets.length ? 'excel' : 'source', true);
}

async function projectAction(action) {
  closeMenu();
  if (opening || state.loading) {
    showError('Espera a que termine la operación en curso.');
    return;
  }
  opening = true;
  state.loading = true;
  document.querySelector('.workspace').inert = true;
  menuButton.disabled = true;
  $('search').disabled = true;
  let replaced = false;
  try {
    if (!projectStateReady) throw new Error('No se pudo cargar la configuración del proyecto; corrígela antes de sustituirlo.');
    if (action === 'save') {
      await saveCurrentProject();
      return;
    }
    const file = action === 'open' ? await window.api.chooseProject() : null;
    if (action === 'open' && file === null) return;
    const choice = await confirmProjectReplacement();
    if (choice === 'cancel') return;
    if (choice === 'discard') await projectWrites.catch(() => {});
    else await projectWrites;
    switchingProject = true;
    const result = action === 'new' ? await window.api.newProject() : await window.api.importProject(file);
    applyProject(result);
    replaced = true;
    if (result.warning) showScheduleError(result.warning);
  } catch (error) {
    showError(error.message);
  } finally {
    switchingProject = false;
    state.loading = false;
    opening = false;
    if (!replaced && switchingRefresh) {
      state.dataSorts = [];
      applyLoaded(switchingRefresh);
      refreshActiveSection();
    }
    switchingRefresh = null;
    if (!closingProject) {
      document.querySelector('.workspace').inert = false;
      menuButton.disabled = false;
      $('search').disabled = false;
    }
  }
}

function startProjectAction(action) {
  if (opening || closingProject) return;
  projectActionTask = projectAction(action);
}

$('menu-new-project').addEventListener('click', () => startProjectAction('new'));
$('menu-save-project').addEventListener('click', () => startProjectAction('save'));
$('menu-open-project').addEventListener('click', () => startProjectAction('open'));
window.api.onProjectCloseRequest?.(async () => {
  closingProject = true;
  document.querySelector('.workspace').inert = true;
  menuButton.disabled = true;
  $('search').disabled = true;
  try {
    await projectActionTask;
    await projectWrites;
    window.api.projectCloseReady(null);
  } catch (error) {
    window.api.projectCloseReady(error.message);
  }
});
window.api.onProjectCloseCanceled?.(() => {
  closingProject = false;
  document.querySelector('.workspace').inert = false;
  menuButton.disabled = false;
  $('search').disabled = false;
});
$('menu-new-source').addEventListener('click', () => {
  closeMenu();
  showSection('source');
});
document.addEventListener('click', (event) => {
  if (!appMenu.hidden && !appMenu.contains(event.target) && !menuButton.contains(event.target)) closeMenu();
});
document.addEventListener('keydown', (event) => {
  if (event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
      (event.code === 'Space' || event.key === ' ')) {
    event.preventDefault();
    if (document.querySelector('dialog.calc-busy[open]')) return;
    if (!$('error').hidden) $('errorOk').click();
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    let remaining = dialogs.length;
    for (const dialog of dialogs) {
      dialog.addEventListener('close', () => {
        if (--remaining === 0) queueMicrotask(() => $('search').focus());
      }, { once: true });
    }
    dialogs.reverse().forEach((dialog) => dialog.close());
    closeMenu();
    if (!dialogs.length) $('search').focus();
    return;
  }
  if (event.key === 'Escape' && !appMenu.hidden) {
    closeMenu();
    menuButton.focus();
  }
});

// No permitir que Chromium navegue a un archivo soltado fuera de Excel.
document.addEventListener('dragover', (event) => event.preventDefault());
document.addEventListener('drop', (event) => event.preventDefault());

function mountExcel(section, onInitialRender = null) {
  const controller = new AbortController();
  const { signal } = controller;
  let renderToken = 0;
  let viewToken = 0;
  let raf = 0;
  let viewId = null;
  let visibleRowCount = 0;
  let busyView = false;
  let toolbar;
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
        <div id="dataToolbar" class="data-toolbar" aria-label="Herramientas de datos"></div>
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
            <details id="sourceInfo" class="source-info">
              <summary title="Información de la fuente"><span class="codicon codicon-database" aria-hidden="true"></span><span class="source-kind"></span></summary>
              <div class="source-detail"></div>
            </details>
            <span id="refreshCountdown" class="summary-item" title="Tiempo hasta el próximo refresco" hidden></span>
            <span class="summary-item" id="sumRows" title="Filas de la hoja activa"><span class="codicon codicon-list-flat" aria-hidden="true"></span><span class="v"></span></span>
            <span class="summary-item" id="sumCols" title="Columnas de la hoja activa"><span class="codicon codicon-split-horizontal" aria-hidden="true"></span><span class="v"></span></span>
            <span class="summary-item" id="sumLogics" title="Lógicas cargadas"><span class="codicon codicon-symbol-operator" aria-hidden="true"></span><span class="v"></span></span>
            <span class="summary-item" id="sumFolders" title="Grupos del proyecto"><span class="codicon codicon-folder" aria-hidden="true"></span><span class="v"></span></span>
          </div>
        </footer>
      </div>`;
    toolbar = mountDataToolbar(section, state, { applyFilters: (filters) => setView(filters), refreshApi, showError, calculate: runCalculation });
    applyActionFilters = (filters, revision, isCurrent) =>
      setView(filters, state.dataSorts[state.current], false, revision, isCurrent);
    signal.addEventListener('abort', toolbar.dispose);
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
      const sort = nextSort(state.dataSorts[state.current], column);
      setView(currentFilters(), sort).then(() =>
        $('head')?.querySelector(`[data-sort-column="${column}"]`)?.focus()).catch((error) => showError(error.message));
    }, { signal });
    window.addEventListener('resize', scheduleRender, { signal });
    selectSheet(state.current);
  }

  function selectSheet(index) {
    ++viewToken;
    ++renderToken;
    cancelAnimationFrame(raf);
    cache.clear();
    state.current = index;
    [...$('tabs').children].forEach((tab, i) => {
      tab.classList.toggle('active', i === index);
      tab.setAttribute('aria-pressed', String(i === index));
    });
    const sheet = state.sheets[index];
    viewId = null;
    visibleRowCount = sheet.rowCount;
    toolbar.render();
    queueMicrotask(flushDeferredRefresh);
    renderHeaders();
    updateScheduleStatus();
    $('tabs').children[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    $('sumCols').lastElementChild.textContent = `${sheet.headers.length.toLocaleString()} columnas`;
    $('sumLogics').lastElementChild.textContent = `${state.logics.length.toLocaleString()} lógicas`;
    $('sumFolders').lastElementChild.textContent = `${state.folders.length.toLocaleString()} ${state.folders.length === 1 ? 'grupo' : 'grupos'}`;
    const width = IDX_W + sheet.headers.length * COL_W;
    $('rows').style.width = width + 'px';
    $('rows').replaceChildren();
    $('viewport').scrollTop = 0;
    $('viewport').scrollLeft = 0;
    setView(currentFilters(), state.dataSorts[index], true).catch((error) => {
      showError(error.message);
      onInitialRender?.();
    });
  }

  function currentFilters() {
    return state.dataFilters.get(state.sources[state.current].id) || [];
  }

  async function setView(filters, sort = state.dataSorts[state.current], initial = false, revision = null, isCurrent = null) {
    const token = ++viewToken;
    const index = state.current;
    const sourceId = state.sources[index].id;
    busyView = true;
    ++renderToken;
    cancelAnimationFrame(raf);
    try {
      const result = filters.length ? await window.api.prepareDataView(index, filters, sort || null, revision) : null;
      if (token !== viewToken || signal.aborted || state.current !== index) return;
      if (isCurrent && !isCurrent()) throw new Error('La acción cambió antes de aplicar el filtro.');
      state.dataFilters.set(sourceId, filters);
      if (!initial) persistProjectState();
      state.dataSorts[index] = sort;
      viewId = result ? result.viewId : null;
      visibleRowCount = result ? result.rowCount : state.sheets[index].rowCount;
      cache.clear();
      $('rows').replaceChildren();
      $('viewport').scrollTop = 0;
      $('spacer').style.height = Math.min(visibleRowCount * ROW_H, MAX_H) + 'px';
      $('sumRows').lastElementChild.textContent = filters.length
        ? `${visibleRowCount.toLocaleString()} de ${state.sheets[index].rowCount.toLocaleString()} filas`
        : `${visibleRowCount.toLocaleString()} filas`;
      toolbar.render();
      queueMicrotask(flushDeferredRefresh);
      renderHeaders();
      busyView = false;
      scheduleRender();
    } catch (error) {
      if (token !== viewToken || signal.aborted) return;
      busyView = false;
      if (initial) {
        visibleRowCount = 0;
        $('sumRows').lastElementChild.textContent = 'Filtro incompatible';
        $('spacer').style.height = '0px';
        $('rows').replaceChildren();
      } else scheduleRender();
      throw error;
    }
  }

  function renderHeaders() {
    const sheet = state.sheets[state.current];
    const head = document.createElement('div');
    head.className = 'row';
    head.setAttribute('role', 'row');
    head.style.width = (IDX_W + sheet.headers.length * COL_W) + 'px';
    head.append(cell('#', 'idx'), ...sheet.headers.map((header, index) =>
      sortableCell(header, index, state.dataSorts[state.current], !!sheet.calculated?.[index])));
    $('head').replaceChildren(head);
  }

  function scheduleRender() {
    if (busyView) return;
    ++renderToken;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(render);
  }

  async function getChunk(sheet, n, sort) {
    const key = `${sheet}:${viewId || 'all'}:${n}:${sort ? `${sort.column}:${sort.direction}` : 'original'}`;
    if (!cache.has(key)) {
      cache.set(key, viewId === null ? window.api.getRows(sheet, n * CHUNK, CHUNK, sort || null)
        : window.api.getDataViewRows(viewId, n * CHUNK, CHUNK));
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
    const maxScroll = Math.max(1, Math.min(visibleRowCount * ROW_H, MAX_H) - viewport.clientHeight);
    const totalScroll = Math.max(1, visibleRowCount * ROW_H - viewport.clientHeight);
    const virtualTop = viewport.scrollTop * (totalScroll / maxScroll);
    const first = Math.max(0, Math.floor(virtualTop / ROW_H) - BUFFER);
    const last = Math.min(visibleRowCount, Math.ceil((virtualTop + viewport.clientHeight) / ROW_H) + BUFFER);
    if (last <= first) { $('rows').replaceChildren(); onInitialRender?.(); return; }

    const chunks = [];
    for (let n = Math.floor(first / CHUNK); n <= Math.floor((last - 1) / CHUNK); n++) chunks.push(n);
    let loaded;
    try {
      loaded = await Promise.all(chunks.map((n) => getChunk(sheetIndex, n, sort)));
    } catch (err) {
      if (token === renderToken) {
        showError(err.message);
        onInitialRender?.();
      }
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
    onInitialRender?.();
  }

  return () => {
    applyActionFilters = null;
    ++renderToken;
    ++viewToken;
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

function sortableCell(text, index, sort, calculated = false) {
  const element = cell('', 'sort-cell' + (calculated ? ' calc-cell' : ''));
  element.setAttribute('role', 'columnheader');
  const direction = sort && sort.column === index ? sort.direction : null;
  element.setAttribute('aria-sort', direction === 'asc' ? 'ascending' : direction === 'desc' ? 'descending' : 'none');
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'sort-header';
  button.dataset.sortColumn = index;
  button.dataset.direction = direction || '';
  button.textContent = calculated ? `ƒx ${text}` : text;
  button.title = calculated ? `Columna calculada. Ordenar por ${text}` : `Ordenar por ${text}`;
  element.append(button);
  return element;
}

async function init() {
  try {
    const res = await window.api.openProject?.();
    if (res?.ok) {
      applyLoaded(res);
      const saved = res.projectState;
      if (saved) {
        state.logics = saved.logics;
        state.folders = saved.folders;
        state.dataFilters = new Map(saved.filters.map(({ id, filters }) => [id, filters]));
      }
      projectStateReady = true;
      reportNameMigration(saved?.nameChanges);
      if (res.sources?.length) {
        state.sourceType = res.sources[0].type;
        if (res.sources[0].type === 'api') applyApiForm(res.sources[0].config);
      }
    } else if (res) {
      showError(res.message);
    }
  } catch (err) {
    showError(err.message);
  }
}

async function start() {
  let signaled = false;
  const ready = () => {
    if (signaled) return;
    signaled = true;
    window.api.startupReady?.();
  };
  try {
    applySettings(await window.api.getSettings());
    state.loading = true;
    showSection('source');
    await init();
  } catch (error) {
    showError(error.message);
  } finally {
    state.loading = false;
    try {
      const section = state.sheets.length && activeSection === 'source' ? 'excel' : activeSection;
      if (['source', 'excel', 'logic', 'reports', 'typing', 'analysis'].includes(section)) {
        showSection(section, true, ready);
        if (section !== 'excel' || !state.sheets.length) ready();
      } else ready();
    } catch (error) {
      showError(error.message);
      ready();
    }
  }
}
start();
