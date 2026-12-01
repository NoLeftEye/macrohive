const { app, BrowserWindow, dialog, ipcMain, utilityProcess } = require('electron');
const path = require('path');

let win = null;
let worker = null;
let seq = 0;
const pending = new Map();

function startWorker() {
  worker = utilityProcess.fork(path.join(__dirname, 'worker', 'worker.js'));
  worker.on('message', (msg) => {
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
    backgroundColor: '#1e1e1e',
    autoHideMenuBar: true,
    ...(process.platform === 'win32' ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#2d2d30', symbolColor: '#cccccc', height: 40 },
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

ipcMain.handle('excel:pick', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: [{ name: 'Excel', extensions: ['xlsx'] }],
  });
  return r.canceled ? null : r.filePaths[0];
});

ipcMain.handle('excel:load', async (event, filePath) => {
  if (typeof filePath !== 'string' || !/\.xlsx$/i.test(filePath)) {
    return { ok: false, validation: true, message: 'Solo se admiten archivos .xlsx.' };
  }
  try {
    const res = await request({ type: 'load', filePath }, (p) => event.sender.send('excel:progress', p));
    return { ok: true, fileName: path.basename(filePath), sheets: res.sheets };
  } catch (err) {
    return { ok: false, validation: !!err.validation, message: err.message };
  }
});

ipcMain.handle('excel:rows', async (_e, { sheet, start, count }) => {
  const res = await request({ type: 'rows', sheet, start, count });
  return res.rows;
});

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  worker?.kill();
  if (process.platform !== 'darwin') app.quit();
});
