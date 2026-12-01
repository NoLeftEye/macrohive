const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 900,
    height: 600,
    show: false,
    ...(process.platform === 'win32' ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#2d2d30', symbolColor: '#cccccc', height: 40 },
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'ui-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  const evaluate = (code) => win.webContents.executeJavaScript(code);
  const waitFor = async (condition) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(condition)) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new Error(`Condición no satisfecha: ${condition}`);
  };
  try {
    await win.loadFile(path.join(__dirname, '..', '..', 'src', 'renderer', 'index.html'));
    await evaluate('document.fonts.ready');
    assert.equal(await evaluate('document.fonts.check("16px codicon")'), true);
    assert.equal(await evaluate('!!document.querySelector("#welcome")'), true);
    assert.equal(await evaluate('document.querySelectorAll(".nav-button").length'), 3);

    await evaluate('document.querySelector("#pick").click()');
    await waitFor('document.querySelector("#pick").disabled');
    await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
    assert.equal(await evaluate('!!document.querySelector("#welcome")'), false);
    await evaluate('window.uiTest.finishLoad()');
    await waitFor('document.querySelector("#section h1").textContent === "Análisis"');
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    await waitFor('!!document.querySelector("#sheetView") && window.uiTest.rowCalls() > 0');
    assert.equal(await evaluate('document.querySelector("#fileName").textContent'), 'ejemplo.xlsx');

    await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
    await evaluate('window.uiTest.finishRows()');
    assert.equal(await evaluate('!!document.querySelector("#sheetView")'), false);
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    await waitFor('window.uiTest.rowCalls() >= 2');
    await evaluate('window.uiTest.finishRows()');
    await waitFor('document.querySelectorAll("#rows .row").length > 0');
    const rowCount = await evaluate('document.querySelectorAll("#rows .row").length');
    assert.ok(rowCount < 100, `Se renderizaron ${rowCount} filas`);
    assert.equal(await evaluate('document.querySelectorAll("#tabs .tab").length'), 2);
    assert.equal(await evaluate('document.querySelector("#viewport").scrollWidth > document.querySelector("#viewport").clientWidth'), true);
    assert.equal(await evaluate('document.querySelector("#viewport").scrollHeight > document.querySelector("#viewport").clientHeight'), true);
    await evaluate('document.querySelector("#viewport").scrollTo(250, 5000)');
    await waitFor('window.uiTest.rowCalls() >= 3');
    await evaluate('window.uiTest.finishRows()');
    await waitFor('Number(document.querySelector("#rows .idx").textContent) > 100');
    assert.equal(await evaluate('document.querySelector("#head").scrollLeft'), 250);

    await evaluate('document.querySelectorAll("#tabs .tab")[1].click()');
    await waitFor('window.uiTest.rowCalls() >= 4');
    await evaluate('window.uiTest.finishRows()');
    await waitFor('document.querySelector("#rows").textContent.includes("segunda")');
    await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    assert.equal(await evaluate('document.querySelector("#tabs .tab.active").textContent'), 'Segunda');
    for (let i = 0; i < 5; i++) {
      await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
      assert.equal(await evaluate('!!document.querySelector("#sheetView")'), false);
      const calls = await evaluate('window.uiTest.rowCalls()');
      await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
      await waitFor(`window.uiTest.rowCalls() > ${calls}`);
      await evaluate('window.uiTest.finishRows()');
      await waitFor('document.querySelector("#rows").textContent.includes("segunda")');
    }
    const calls = await evaluate('window.uiTest.rowCalls()');
    await evaluate('window.dispatchEvent(new Event("resize"))');
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(await evaluate('window.uiTest.rowCalls()'), calls);
    assert.equal(await evaluate('getComputedStyle(document.querySelector("#viewport"), "::-webkit-scrollbar-thumb").backgroundColor'), 'rgb(96, 96, 96)');
    assert.equal(await evaluate('document.querySelector("#search").disabled'), false);
    if (process.platform === 'win32') {
      assert.equal(await evaluate('navigator.windowControlsOverlay.visible'), true);
      assert.ok(await evaluate('navigator.windowControlsOverlay.getTitlebarAreaRect().width > 0'));
      assert.equal(win.isResizable(), true);
      assert.equal(win.isMaximizable(), true);
      win.setSize(1000, 700);
      assert.deepEqual(win.getSize(), [1000, 700]);
      win.maximize();
      assert.equal(win.isMaximized(), true);
      win.unmaximize();
      assert.equal(win.isMaximized(), false);
    }
    app.exit(0);
  } catch (err) {
    console.error(err);
    app.exit(1);
  }
});
