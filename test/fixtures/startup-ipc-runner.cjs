const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const directory = process.env.MACROHIVE_STARTUP_TEST_DIR;
const mode = process.env.MACROHIVE_STARTUP_TEST_MODE;
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = path.join(directory, 'project');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let releaseRows;
const rowsGate = new Promise((resolve) => { releaseRows = resolve; });
let releaseProject;
const projectGate = new Promise((resolve) => { releaseProject = resolve; });
let splash;
let main;
let splashShown;
let receivedRows = false;
let message = '';

dialog.showErrorBox = (_title, text) => { message = text; };
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel, handler) => handle(channel, async (...args) => {
  if (channel === 'splash:phrases' && mode === 'phrases-error') throw new Error('Error de mensajes de prueba');
  if (channel === 'splash:phrases' && mode === 'phrases-empty') return ' \r\n ';
  if (channel === 'splash:phrases' && mode === 'phrases-single') return '\r\n Única frase \r\n Única frase\r\n';
  if (channel === 'project:open' && mode === 'project-error') {
    return { ok: false, message: 'Error de proyecto de prueba' };
  }
  if (channel === 'project:open' && mode === 'slow-project') await projectGate;
  if (channel === 'excel:rows') {
    receivedRows = true;
    if (mode === 'slow-rows') await rowsGate;
    if (mode === 'row-error') throw new Error('Error de filas de prueba');
  }
  return handler(...args);
});

if (mode === 'load-error') {
  const loadFile = BrowserWindow.prototype.loadFile;
  BrowserWindow.prototype.loadFile = function (file, ...args) {
    if (file.endsWith('splash.html')) return Promise.reject(new Error('Error de carga de prueba'));
    return loadFile.call(this, file, ...args);
  };
}

app.on('browser-window-created', (_event, win) => {
  win.webContents.once('did-finish-load', () => {
    if (win.webContents.getURL().includes('/splash.html')) splash = win;
    else if (win.webContents.getURL().includes('/index.html')) main = win;
  });
  win.on('show', () => {
    if (win.webContents.getURL().includes('/splash.html')) splashShown = Date.now();
  });
});

async function waitFor(condition, label) {
  for (let i = 0; i < 250; i++) {
    if (await condition()) return;
    await delay(50);
  }
  throw new Error(`Condición no satisfecha: ${label}`);
}

app.on('will-quit', () => {
  if (mode === 'cancel' || mode === 'load-error') {
    try {
      if (mode === 'load-error') assert.match(message, /Error de carga de prueba/);
      if (mode === 'cancel') assert.ok(!main || main.isDestroyed());
    } catch (error) {
      console.error(error);
      process.exitCode = 1;
    }
  }
});

require('../../src/main');

(async () => {
  try {
    if (mode === 'load-error') return;
    await waitFor(() => splash && splashShown && main, 'ventanas de inicio');
    assert.equal(main.isVisible(), false);
    assert.deepEqual(splash.getBounds(), splash.getContentBounds());
    assert.deepEqual(splash.getContentSize(), [548, 548]);
    assert.equal(await splash.webContents.executeJavaScript('document.querySelector("img").naturalWidth > 0'), true);
    assert.equal(await splash.webContents.executeJavaScript('document.querySelector("#version").textContent'), `Versión ${app.getVersion()}`);
    assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("img")).width'), '224px');
    assert.equal(await splash.webContents.executeJavaScript('document.querySelector("h1 span").textContent'), 'Macro');
    assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.body).backgroundColor'), 'rgba(0, 0, 0, 0)');
    assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#splash")).backgroundColor'), 'rgb(46, 41, 78)');
    assert.deepEqual(await splash.webContents.executeJavaScript(`(() => {
      const panel = document.querySelector('#splash').getBoundingClientRect();
      const close = document.querySelector('#close').getBoundingClientRect();
      return { x: panel.x, y: panel.y, width: panel.width, height: panel.height,
        closeInside: close.top >= panel.top && close.right <= panel.right };
    })()`), { x: 24, y: 24, width: 500, height: 500, closeInside: true });
    assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#splash")).getPropertyValue("-webkit-app-region")'), 'drag');
    assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#close")).getPropertyValue("-webkit-app-region")'), 'no-drag');
    assert.equal(await splash.webContents.executeJavaScript('document.querySelectorAll("#numbers .number").length'), 20);
    assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#splash"), "::before").animationName'), 'neon-spin');
    if (mode === 'phrases-error' || mode === 'phrases-empty') {
      await waitFor(async () => (await splash.webContents.executeJavaScript('document.querySelector("#phrase").textContent')).includes('No se pudieron cargar'), 'error de mensajes');
    } else {
      const phrases = mode === 'phrases-single' ? ['Única frase'] :
        fs.readFileSync(path.join(__dirname, '..', '..', 'assets', 'WaitPhrases'), 'utf8')
          .split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      await waitFor(async () => phrases.includes(await splash.webContents.executeJavaScript('document.querySelector("#phrase").textContent')), 'mensaje inicial');
      if (mode === 'phrases-single') {
        await delay(2700);
        assert.equal(await splash.webContents.executeJavaScript('document.querySelector("#phrase").textContent'), 'Única frase');
      }
      if (mode === 'slow-project') {
        splash.webContents.debugger.attach('1.3');
        await splash.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
        });
        assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#numbers")).display'), 'none');
        assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#splash"), "::before").animationName'), 'none');
        assert.equal(await splash.webContents.executeJavaScript('getComputedStyle(document.querySelector("#glow"), "::before").animationName'), 'none');
        const image = await splash.webContents.capturePage();
        const { width, height } = image.getSize();
        const pixels = image.toBitmap();
        const alpha = (x, y) => pixels[(y * width + x) * 4 + 3];
        const marginX = Math.round(width * 24 / 548);
        const marginY = Math.round(height * 24 / 548);
        let glow = false;
        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
              assert.equal(alpha(x, y), 0, 'el resplandor no debe alcanzar el borde de la ventana');
            } else if ((x < marginX || x >= width - marginX || y < marginY || y >= height - marginY) && alpha(x, y) > 0) {
              glow = true;
            }
          }
        }
        assert.ok(glow, 'el resplandor debe extenderse fuera del panel');
        await splash.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
        splash.webContents.debugger.detach();
        const first = await splash.webContents.executeJavaScript('document.querySelector("#phrase").textContent');
        await waitFor(async () => {
          const next = await splash.webContents.executeJavaScript('document.querySelector("#phrase").textContent');
          return next !== first && phrases.includes(next);
        }, 'cambio de mensaje');
      }
    }
    if (mode === 'cancel') {
      await splash.webContents.executeJavaScript('setTimeout(() => document.querySelector("#close").click(), 0); true');
      return;
    }
    if (mode === 'slow-rows') {
      await waitFor(() => receivedRows, 'solicitud inicial de filas');
      ipcMain.emit('startup:ready', { sender: splash.webContents, senderFrame: splash.webContents.mainFrame });
      await delay(Math.max(0, splashShown + 5400 - Date.now()));
      assert.equal(main.isVisible(), false, 'no debe mostrarse antes de recibir las filas');
      releaseRows();
    }
    if (mode === 'slow-project') {
      await delay(Math.max(0, splashShown + 5400 - Date.now()));
      assert.equal(main.isVisible(), false, 'no debe mostrarse antes de recuperar el proyecto');
      releaseProject();
    }
    await waitFor(() => main.isVisible(), 'ventana principal visible');
    assert.ok(Date.now() - splashShown >= 5000, 'el splash debe permanecer visible cinco segundos');
    await waitFor(() => splash.isDestroyed(), 'pantalla de inicio cerrada');
    if (mode === 'slow-rows') {
      assert.match(await main.webContents.executeJavaScript('document.querySelector("#rows").textContent'), /valor de prueba/);
    } else if (mode === 'project-error' || mode === 'row-error') {
      assert.equal(await main.webContents.executeJavaScript('document.querySelector("#error").hidden'), false);
      assert.match(await main.webContents.executeJavaScript('document.querySelector("#errorMsg").textContent'), /Error de (proyecto|filas) de prueba/);
    } else {
      assert.equal(await main.webContents.executeJavaScript('!!document.querySelector("#pick")'), true);
    }
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
})();
