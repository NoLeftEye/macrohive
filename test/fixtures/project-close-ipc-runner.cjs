const { app } = require('electron');
const path = require('node:path');

const root = process.env.MACROHIVE_PROJECT_CLOSE_TEST_DIR;
app.getAppPath = () => root;
process.env.MACROHIVE_PROJECT_DIR = path.join(root, 'TEMP');

app.on('browser-window-created', (_event, win) => {
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().includes('/index.html')) return;
    try {
      if (process.platform === 'win32' && !win.isVisible()) await new Promise((resolve) => win.once('show', resolve));
      await win.webContents.executeJavaScript(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="create"]').click();
      })()`);
      win.close();
    } catch (error) {
      console.error(error);
      app.exit(1);
    }
  });
});

require('../../src/main');
