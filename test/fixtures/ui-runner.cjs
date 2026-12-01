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
    assert.equal(await evaluate('document.querySelectorAll(".nav-button").length'), 4);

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

    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    await evaluate('document.querySelector(\'[data-action="create"]\').click()');
    await evaluate('document.querySelector(\'[data-action="add-groups"]\').click()');
    assert.equal(await evaluate('document.querySelector(".logic-reference").textContent'), '["Primera"]["A"]');
    await evaluate(`(() => {
      const column = document.querySelector('[data-kind="groups"][data-field="column"]');
      column.value = 'B con espacio'; column.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector(".logic-reference").textContent'), '["Primera"]["B con espacio"]');
    await evaluate('document.querySelector(\'[data-action="add-measures"]\').click()');
    await evaluate(`(() => {
      const measure = document.querySelector('[data-kind="measures"][data-field="operation"]');
      measure.value = 'sum'; measure.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector(\'[data-action="add-conditions"]\').click()');
    await evaluate(`(() => {
      const value = document.querySelector('[data-kind="conditions"][data-field="value"]');
      value.value = '001'; value.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector(\'[data-action="add-conditions"]\').click()');
    await evaluate(`(() => {
      const sheet = document.querySelector('[data-kind="conditions"][data-index="1"][data-field="sheet"]');
      sheet.value = 'Segunda'; sheet.dispatchEvent(new Event('change', { bubbles: true }));
      const join = document.querySelector('[data-kind="conditions"][data-index="1"][data-field="join"]');
      join.value = 'OR'; join.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector(\'[data-action="export-one"]\').click()');
    await waitFor('window.uiTest.exported().length === 1');
    const savedLogic = JSON.parse((await evaluate('window.uiTest.exported()'))[0]);
    assert.equal(savedLogic.kind, 'logic');
    assert.equal(savedLogic.logics[0].groups[0].column, 'B con espacio');
    assert.equal(savedLogic.logics[0].conditions[0].value, '001');
    assert.equal(savedLogic.logics[0].conditions[1].join, 'OR');
    assert.equal(savedLogic.logics[0].conditions[1].sheet, 'Segunda');
    assert.equal(savedLogic.logics[0].measures[0].operation, 'sum');
    await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelector(\'[data-kind="conditions"][data-field="value"]\').value'), '001');
    await evaluate(`(() => {
      const doc = JSON.parse(window.uiTest.exported()[0]);
      doc.logics[0].groups[0].sheet = 'Hoja ausente';
      window.uiTest.setImport(JSON.stringify(doc));
      document.querySelector('[data-action="import"]').click();
    })()`);
    await waitFor('document.querySelectorAll(".logic-list-item").length === 2');
    assert.match(await evaluate('document.querySelector(".logic-compatibility").textContent'), /Hoja ausente/);
    await evaluate('document.querySelector(\'[data-action="export-document"]\').click()');
    await waitFor('window.uiTest.exported().length === 2');
    assert.equal(JSON.parse((await evaluate('window.uiTest.exported()'))[1]).logics.length, 2);

    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    const drop = `(() => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { files: [{}] } });
      document.dispatchEvent(event);
    })()`;
    await evaluate(drop);
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(await evaluate('window.uiTest.loadCalls()'), 1);
    await evaluate('window.uiTest.setConfirmation("save"); window.uiTest.setSaveResult(false)');
    await evaluate(drop);
    await waitFor('window.uiTest.exported().length === 3');
    assert.equal(await evaluate('window.uiTest.loadCalls()'), 1);
    await evaluate('window.uiTest.setSaveResult(true)');
    await evaluate(drop);
    await waitFor('window.uiTest.loadCalls() === 2');
    await evaluate('window.uiTest.finishLoad()');
    await waitFor('!!document.querySelector("#sheetView")');
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 0);
    await evaluate('document.querySelector(\'[data-action="create"]\').click()');
    await evaluate('window.uiTest.setConfirmation("discard")');
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    await evaluate(drop);
    await waitFor('window.uiTest.loadCalls() === 3');
    await evaluate('window.uiTest.finishLoad()');
    await waitFor('!!document.querySelector("#sheetView")');
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 0);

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
