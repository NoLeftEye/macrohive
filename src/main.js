const { app, BrowserWindow, dialog, ipcMain, utilityProcess } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const { DEFAULT_SETTINGS, loadSettings, validColor, colorRole, writeSettings } = require('./settings');
const ProjectState = require('./project-state');
const ProjectFiles = require('./project-files');

app.setName('Macrohive');
if (process.platform === 'win32' && app.isPackaged) {
  app.setAppUserModelId('com.squirrel.mci_auditor.Macrohive');
}

let win = null;
let worker = null;
let seq = 0;
const pending = new Map();
let settings;
let settingsFile;
let startup = null;
let closingWindow = false;
let closeAllowed = false;
let projectStateQueue = Promise.resolve();

function queueProjectState(operation) {
  const task = projectStateQueue.then(operation, operation);
  projectStateQueue = task.then(() => undefined, () => undefined);
  return task;
}

function settingsError(error) {
  dialog.showErrorBox('Error de configuración', `No se pudo acceder a Macrohive.config.json: ${error.message}`);
  app.exit(1);
}

// TEMP vive en la raíz de la app (junto al ejecutable cuando está empaquetada).
function projectDir() {
  if (process.env.MACROHIVE_PROJECT_DIR) return process.env.MACROHIVE_PROJECT_DIR;
  const root = app.isPackaged ? path.dirname(process.execPath) : app.getAppPath();
  return path.join(root, 'TEMP');
}

function startWorker() {
  worker = utilityProcess.fork(path.join(__dirname, 'worker', 'worker.js'));
  worker.on('message', (msg) => {
    if (msg.type === 'schedule-event') {
      if (win && !win.isDestroyed()) win.webContents.send('api:schedule-event', msg.event);
      return;
    }
    const p = pending.get(msg.id);
    if (!p) return;
    if (msg.type === 'progress') {
      p.onProgress?.(msg.progress);
      return;
    }
    pending.delete(msg.id);
    if (msg.type === 'error') p.reject(Object.assign(new Error(msg.message), { validation: msg.validation }));
    else p.resolve(msg);
  });
  worker.on('exit', () => {
    for (const p of pending.values()) p.reject(new Error('El proceso de análisis terminó inesperadamente.'));
    pending.clear();
    worker = null;
    if (win && !win.isDestroyed()) win.webContents.send('api:schedule-event', { kind: 'worker-exit' });
  });
}

function request(payload, onProgress) {
  if (!worker) startWorker();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    worker.postMessage({ ...payload, id });
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    backgroundColor: settings.appearance.colors.background.color,
    autoHideMenuBar: true,
    ...(process.platform === 'win32' ? {
      show: false,
      icon: path.join(__dirname, '..', 'assets', 'Macrohive.ico'),
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: settings.appearance.colors.background.color,
        symbolColor: settings.appearance.colors.background.textColor, height: 40 },
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(process.platform === 'win32' ? { backgroundThrottling: false } : {}),
    },
  });
  const mainWindow = win;
  closingWindow = false;
  closeAllowed = false;
  mainWindow.on('close', (event) => {
    if (closeAllowed || mainWindow.webContents.isLoadingMainFrame() || mainWindow.webContents.isCrashed()) return;
    event.preventDefault();
    if (closingWindow) return;
    closingWindow = true;
    mainWindow.webContents.send('project:flush-before-close');
  });
  if (process.platform === 'win32') {
    mainWindow.webContents.on('render-process-gone', (_event, details) => {
      if (startup) failStartup(`El proceso de la interfaz terminó inesperadamente: ${details.reason}`);
    });
  }
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html')).catch((error) => {
    if (startup) failStartup(`No se pudo cargar la interfaz: ${error.message}`);
    else console.error('No se pudo cargar la interfaz:', error);
  });
}

ipcMain.on('project:close-ready', async (event, error) => {
  if (!win || win.isDestroyed() || event.sender !== win.webContents || !closingWindow) return;
  if (error) {
    const result = await dialog.showMessageBox(win, {
      type: 'warning',
      message: 'No se pudieron guardar los cambios del proyecto.',
      detail: String(error),
      buttons: ['Cancelar cierre', 'Cerrar sin guardar'],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    if (result.response !== 1) {
      closingWindow = false;
      if (win && !win.isDestroyed()) win.webContents.send('project:close-canceled');
      return;
    }
  }
  closeAllowed = true;
  if (win && !win.isDestroyed()) win.close();
});

function finishStartup() {
  if (!startup || !startup.minimumElapsed || !startup.ready) return;
  const { splash, main } = startup;
  startup = null;
  if (!main.isDestroyed()) main.show();
  if (!splash.isDestroyed()) splash.close();
}

function cancelStartup() {
  if (!startup) return;
  const { splash, main, timer } = startup;
  startup = null;
  clearTimeout(timer);
  if (main && !main.isDestroyed()) main.destroy();
  if (!splash.isDestroyed()) splash.destroy();
  worker?.kill();
  app.quit();
}

function failStartup(message) {
  if (!startup) return;
  dialog.showErrorBox('Error de inicio', message);
  cancelStartup();
}

function createStartup() {
  const splash = new BrowserWindow({
    width: 548,
    height: 548,
    center: true,
    show: false,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    transparent: true,
    backgroundColor: '#00000000',
    icon: path.join(__dirname, '..', 'assets', 'Macrohive.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'splash-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  startup = { splash, main: null, timer: null, minimumElapsed: false, ready: false };
  splash.on('closed', cancelStartup);
  splash.webContents.on('render-process-gone', (_event, details) =>
    failStartup(`El proceso de la pantalla de inicio terminó inesperadamente: ${details.reason}`));
  splash.once('ready-to-show', () => {
    if (!startup || startup.splash !== splash) return;
    splash.show();
    startup.timer = setTimeout(() => {
      if (!startup || startup.splash !== splash) return;
      startup.minimumElapsed = true;
      finishStartup();
    }, 5000);
  });
  splash.loadFile(path.join(__dirname, 'renderer', 'splash.html'), {
    query: { version: app.getVersion(), background: settings.appearance.colors.background.color,
      text: settings.appearance.colors.background.textColor, accent: settings.appearance.colors.accent.color,
      success: settings.appearance.colors.success.color },
  }).catch((error) => failStartup(`No se pudo cargar la pantalla de inicio: ${error.message}`));
  createWindow();
  startup.main = win;
  win.on('closed', cancelStartup);
}

ipcMain.handle('splash:phrases', (event) => {
  if (!startup || event.sender !== startup.splash.webContents ||
      event.senderFrame !== startup.splash.webContents.mainFrame) {
    throw new Error('La solicitud de mensajes de espera no está autorizada.');
  }
  return fs.readFile(path.join(__dirname, '..', 'assets', 'WaitPhrases'), 'utf8');
});

ipcMain.on('startup:ready', (event) => {
  if (!startup || !startup.main || event.sender !== startup.main.webContents ||
      event.senderFrame !== startup.main.webContents.mainFrame) return;
  startup.ready = true;
  finishStartup();
});

ipcMain.handle('excel:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Excel', extensions: ['xlsx'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('excel:sheets', async (_event, filePath) => {
  if (typeof filePath !== 'string' || !/\.xlsx$/i.test(filePath)) throw new Error('Solo se admiten archivos .xlsx.');
  const res = await request({ type: 'excel-sheets', filePath });
  return res.sheets;
});

ipcMain.handle('excel:load', async (event, { filePath, sheetNames, replaceId = null }) => {
  if (typeof filePath !== 'string' || !/\.xlsx$/i.test(filePath)) {
    return { ok: false, validation: true, message: 'Solo se admiten archivos .xlsx.' };
  }
  return loadSource({ type: 'load', filePath, fileName: path.basename(filePath), sheetNames, replaceId }, event);
});

async function loadSource(payload, event) {
  try {
    const res = await request(payload, (p) => event.sender.send('excel:progress', p));
    return { ok: true, sheets: res.sheets, sources: res.sources };
  } catch (err) {
    return { ok: false, validation: !!err.validation, message: err.message };
  }
}

function validApiConfig(c) {
  return c && typeof c === 'object' && typeof c.url === 'string' && typeof c.method === 'string' &&
    (c.auth == null || typeof c.auth === 'string') && (c.body == null || typeof c.body === 'string') &&
    (c.dataPath == null || typeof c.dataPath === 'string');
}

ipcMain.handle('api:load', async (event, config) => {
  if (!validApiConfig(config)) return { ok: false, validation: true, message: 'La configuración de la API no es válida.' };
  return loadSource({ type: 'load-api', config }, event);
});

ipcMain.handle('api:refresh', async (event, replaceId) =>
  loadSource({ type: 'refresh-api', replaceId }, event));

ipcMain.handle('calc:add', (event, { sheet, name, formula }) =>
  loadSource({ type: 'calc-add', sheet, name, formula }, event));
ipcMain.handle('calc:update', (event, { sheet, column, formula }) =>
  loadSource({ type: 'calc-update', sheet, column, formula }, event));
ipcMain.handle('calc:remove', (event, { sheet, column }) =>
  loadSource({ type: 'calc-remove', sheet, column }, event));

ipcMain.handle('api:schedule', async (_event, { sourceId, seconds }) => {
  await request({ type: 'schedule-refresh', sourceId, seconds });
});

ipcMain.handle('api:test', async (_event, config) => {
  if (!validApiConfig(config)) return { ok: false, error: 'La configuración de la API no es válida.' };
  try {
    return await request({ type: 'test-api', config }).then((res) => res.result);
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('project:open', async () => {
  try {
    const res = await request({ type: 'project-open', dir: projectDir() });
    const projectState = await queueProjectState(() => ProjectState.loadProjectState(projectDir()));
    return { ok: true, sheets: res.sheets, sources: res.sources, projectState };
  } catch (err) {
    return { ok: false, message: err.message };
  }
});

ipcMain.handle('project:save-logics', (_event, { logics, folders }) =>
  queueProjectState(() => ProjectState.saveLogics(projectDir(), logics, folders)));
ipcMain.handle('project:save-filters', (_event, sources) =>
  queueProjectState(() => ProjectState.saveFilters(projectDir(), sources)));

ipcMain.handle('project:confirm-replace', async () => {
  const result = await dialog.showMessageBox(win, {
    type: 'question',
    message: '¿Deseas guardar el proyecto actual?',
    detail: 'El proyecto actual será sustituido.',
    buttons: ['Guardar', 'No guardar', 'Cancelar'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  return ['save', 'discard', 'cancel'][result.response];
});

ipcMain.handle('project:choose', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Proyecto Macrohive', extensions: ['mhv'] }],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('project:save', async () => {
  const result = await dialog.showSaveDialog(win, {
    defaultPath: 'proyecto.mhv',
    filters: [{ name: 'Proyecto Macrohive', extensions: ['mhv'] }],
  });
  if (result.canceled || !result.filePath) return false;
  const file = path.extname(result.filePath) ? result.filePath : `${result.filePath}.mhv`;
  await queueProjectState(() => ProjectFiles.makeSnapshot(projectDir(), file, request));
  return true;
});

ipcMain.handle('project:new', () => queueProjectState(() =>
  ProjectFiles.replaceProject(projectDir(), null, request)));

ipcMain.handle('project:import', (_event, file) => queueProjectState(async () => {
  await ProjectFiles.assertManagedDirectory(projectDir());
  const stage = await ProjectFiles.prepareArchive(projectDir(), file, request);
  let result;
  let failure;
  try {
    result = await ProjectFiles.replaceProject(projectDir(), stage, request);
  } catch (error) {
    failure = error;
  }
  try { await ProjectFiles.cleanStaging(stage); } catch (error) {
    const message = `No se pudo limpiar ${stage}: ${error.message}`;
    if (failure) failure.message += ` ${message}`;
    else result.warning = result.warning ? `${result.warning} ${message}` : message;
  }
  if (failure) throw failure;
  return result;
}));

ipcMain.handle('settings:get', () => settings);
ipcMain.handle('settings:set-color', (_event, { role, color } = {}) => {
  if (!Object.hasOwn(DEFAULT_SETTINGS.appearance.colors, role) || !validColor(color)) {
    throw new Error('El rol o el color no es válido.');
  }
  const next = { ...settings, appearance: { ...settings.appearance,
    colors: { ...settings.appearance.colors, [role]: colorRole(color) } } };
  try {
    writeSettings(settingsFile, next);
    settings = next;
    if (role === 'background' && process.platform === 'win32' && win && !win.isDestroyed()) {
      win.setTitleBarOverlay({ color: next.appearance.colors.background.color,
        symbolColor: next.appearance.colors.background.textColor, height: 40 });
    }
    return settings;
  } catch (error) {
    settingsError(error);
    throw error;
  }
});

ipcMain.handle('excel:rows', async (_e, { sheet, start, count, sort }) => {
  const res = await request({ type: 'rows', sheet, start, count, sort });
  return res.rows;
});

ipcMain.handle('data:view', async (_event, { sheet, filters, sort, revision }) => {
  const res = await request({ type: 'data-view', sheet, filters, sort, revision });
  return { viewId: res.viewId, rowCount: res.rowCount };
});

ipcMain.handle('data:validate', async (_event, { sheet, filters }) => {
  const res = await request({ type: 'data-validate', sheet, filters });
  return res.revision;
});

ipcMain.handle('data:rows', async (_event, { viewId, start, count }) => {
  const res = await request({ type: 'data-view-rows', viewId, start, count });
  return res.rows;
});

ipcMain.handle('typing:profile', async (_event, sheet) => {
  const res = await request({ type: 'typing-profile', sheet });
  return { revision: res.revision, columns: res.columns };
});

ipcMain.handle('typing:apply', async (_event, { sheet, column, columnType, revision }) => {
  const res = await request({ type: 'typing-apply', sheet, column, columnType, revision });
  return { revision: res.revision, sheets: res.sheets };
});

ipcMain.handle('report:create', async (_event, logic) => {
  const res = await request({ type: 'report', logic });
  return { reportId: res.reportId, sheets: res.sheets };
});

ipcMain.handle('report:entries', async (_event, { reportId, sheet, start, count }) => {
  const res = await request({ type: 'report-entries', reportId, sheet, start, count });
  return res.entries;
});

ipcMain.handle('report:summary', async (_event, { reportId, sheet, start, count, sort, includeTotals }) => {
  const res = await request({ type: 'report-summary', reportId, sheet, start, count, sort, includeTotals });
  return res.entries;
});

ipcMain.handle('report:toggle', async (_event, { reportId, sheet, groupId }) => {
  const res = await request({ type: 'report-toggle', reportId, sheet, groupId });
  return res.visibleCount;
});

ipcMain.handle('report:export', async (_event, { reportId, selections }) => {
  const result = await dialog.showSaveDialog(win, {
    defaultPath: 'reporte.xlsx',
    filters: [{ name: 'Libro de Excel', extensions: ['xlsx'] }],
  });
  if (result.canceled || !result.filePath) return false;
  const filePath = path.extname(result.filePath) ? result.filePath : `${result.filePath}.xlsx`;
  await request({ type: 'report-export', reportId, selections, filePath });
  return true;
});

const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
async function readJsonDocument(label, filterName) {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: filterName, extensions: ['json'] }],
  });
  if (result.canceled) return null;
  const file = result.filePaths[0];
  if ((await fs.stat(file)).size > MAX_DOCUMENT_BYTES) throw new Error(`${label} supera los 10 MB.`);
  const text = await fs.readFile(file, 'utf8');
  if (Buffer.byteLength(text, 'utf8') > MAX_DOCUMENT_BYTES) throw new Error(`${label} supera los 10 MB.`);
  return text;
}

async function saveJsonDocument(text, label, filterName, defaultPath) {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_DOCUMENT_BYTES) {
    throw new Error(`${label} no es válido o supera los 10 MB.`);
  }
  const result = await dialog.showSaveDialog(win, {
    defaultPath,
    filters: [{ name: filterName, extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return false;
  await fs.writeFile(result.filePath, text, 'utf8');
  return true;
}

ipcMain.handle('logic:import', () => readJsonDocument('El documento lógico', 'Documento lógico'));
ipcMain.handle('logic:export', (_event, text) =>
  saveJsonDocument(text, 'El documento lógico', 'Documento lógico', 'logicas.json'));

ipcMain.handle('typing:import', async (_event, revision) => {
  const text = await readJsonDocument('El documento de tipado', 'Tipado de datos');
  if (text === null) return null;
  const res = await request({ type: 'typing-import', revision, text });
  return { revision: res.revision, sheets: res.sheets };
});

ipcMain.handle('typing:export', async () => {
  const res = await request({ type: 'typing-export' });
  return saveJsonDocument(JSON.stringify(res.document, null, 2),
    'El documento de tipado', 'Tipado de datos', 'tipado.json');
});

ipcMain.handle('logic:confirm-replace', async () => {
  const result = await dialog.showMessageBox(win, {
    type: 'question',
    message: '¿Deseas guardar las lógicas y grupos antes de cambiar de Excel?',
    detail: 'Al cambiar de archivo se iniciará un conjunto vacío de lógicas y grupos.',
    buttons: ['Guardar documento', 'Descartar', 'Cancelar'],
    defaultId: 0,
    cancelId: 2,
    noLink: true,
  });
  return ['save', 'discard', 'cancel'][result.response];
});

app.whenReady().then(() => {
  const root = app.isPackaged ? path.dirname(process.execPath) : app.getAppPath();
  settingsFile = path.join(root, 'Macrohive.config.json');
  try {
    const result = loadSettings(settingsFile);
    settings = result.settings;
    if (result.recovered) {
      dialog.showErrorBox('Configuración restablecida',
        'Macrohive.config.json estaba dañado o no era válido. Se ha restablecido la configuración predeterminada.');
    }
    if (process.platform === 'win32') createStartup();
    else createWindow();
  } catch (error) {
    settingsError(error);
  }
});
app.on('window-all-closed', () => {
  worker?.kill();
  if (process.platform !== 'darwin') app.quit();
});
