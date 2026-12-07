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
  const checkHover = async (selector) => {
    if (!win.webContents.debugger.isAttached()) win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('DOM.enable');
    await win.webContents.debugger.sendCommand('CSS.enable');
    const { root } = await win.webContents.debugger.sendCommand('DOM.getDocument');
    const { nodeId } = await win.webContents.debugger.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector });
    assert.ok(nodeId, `No se encontró ${selector}`);
    const background = await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor`);
    await win.webContents.debugger.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
    const hover = await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).backgroundColor`);
    assert.notEqual(hover, background, `No cambia el fondo al pasar sobre ${selector}`);
    await win.webContents.debugger.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
  };
  try {
    await win.loadFile(path.join(__dirname, '..', '..', 'src', 'renderer', 'index.html'));
    await evaluate('document.fonts.ready');
    assert.equal(await evaluate('document.fonts.check("16px codicon")'), true);
    await waitFor('!!document.querySelector("#sourceType") && !document.querySelector("#pick").disabled');
    assert.equal(await evaluate('document.querySelectorAll(".nav-button").length'), 7);
    assert.equal(await evaluate('document.title'), 'Macrohive');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".nav-button")].map(x => x.getAttribute("aria-label"))'),
      ['Origen de datos', 'Tipado de datos', 'Vista de datos', 'Lógicas', 'Reportes', 'Análisis', 'Configuración']);
    await evaluate('document.querySelector("#menu-button").click()');
    assert.equal(await evaluate('document.querySelector("#menu-button").getAttribute("aria-expanded")'), 'true');
    assert.deepEqual(await evaluate('[...document.querySelectorAll("#app-menu [role=menuitem]")].map(x => [x.textContent, x.disabled])'),
      [['Nuevo Proyecto', false], ['Guardar Proyecto', false], ['Abrir Proyecto', false], ['Recargar origen de datos', true], ['Nuevo origen de datos', false]]);
    assert.equal(await evaluate('document.querySelectorAll("#app-menu [role=separator]").length'), 1);
    await evaluate('document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
    assert.equal(await evaluate('document.querySelector("#app-menu").hidden'), true);
    for (const [section, title] of [['source', 'Origen de datos'], ['typing', 'Tipado de datos'], ['settings', 'Configuración']]) {
      await evaluate(`document.querySelector('[data-section="${section}"]').click()`);
      assert.equal(await evaluate('document.querySelector("#section h1").textContent'), title);
      if (section === 'settings') assert.equal(await evaluate('document.querySelectorAll(".settings-color-row").length'), 4);
    }
    await evaluate('document.querySelector(\'[data-section="source"]\').click()');
    assert.equal(await evaluate('document.querySelector("#sourceDialog").open'), false);
    await evaluate('document.querySelector("#sourceAdd").click()');
    assert.equal(await evaluate('document.querySelector("#sourceDialog").open'), true);
    await evaluate(`document.querySelector('#sourceType').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', ctrlKey: true, bubbles: true }))`);
    await waitFor('!document.querySelector("#sourceDialog").open && document.activeElement.id === "search"');
    await evaluate('document.querySelector("#sourceAdd").click()');
    assert.equal(await evaluate('!!document.querySelector("#pick") && !document.querySelector("#apiForm")'), true);
    await evaluate('(() => { const s = document.querySelector("#sourceType"); s.value = "api"; s.dispatchEvent(new Event("change")); })()');
    assert.equal(await evaluate('!document.querySelector("#pick") && !!document.querySelector("#apiForm") && document.querySelector("#bodyField").hidden'), true);
    await evaluate('(() => { const s = document.querySelector("#sourceType"); s.value = "excel"; s.dispatchEvent(new Event("change")); })()');
    await evaluate('document.querySelector("#pick").click()');
    await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
    await evaluate(`(() => {
      document.querySelectorAll('.source-sheet-list input').forEach(input => { input.checked = true; });
      document.querySelector('.source-sheet-list').dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('.source-sheet-dialog button[type=submit]').click();
    })()`);
    await waitFor('document.querySelector("#pick").disabled');
    await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
    assert.equal(await evaluate('!!document.querySelector("#welcome")'), false);
    await evaluate('window.uiTest.finishLoad()');
    await waitFor('document.querySelector("#section h1").textContent === "Análisis"');
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    await waitFor('!!document.querySelector("#sheetView") && window.uiTest.rowCalls() > 0');
    assert.equal(await evaluate('document.querySelector("#sourceInfo .source-kind").textContent'), 'EXCEL');
    assert.equal(await evaluate('document.querySelector("#sourceInfo .source-detail").textContent'), 'ejemplo.xlsx');

    await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
    await evaluate('window.uiTest.finishRows()');
    assert.equal(await evaluate('!!document.querySelector("#sheetView")'), false);
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    await waitFor('window.uiTest.rowCalls() >= 2');
    await evaluate('window.uiTest.finishRows()');
    await waitFor('document.querySelectorAll("#rows .row").length > 0');
    assert.equal(await evaluate('document.querySelector("#sumFolders .v").textContent'), '0 grupos');
    await checkHover('#rows .row');
    await evaluate(`(() => {
      const fixture = document.createElement('div');
      fixture.id = 'hover-fixture';
      fixture.innerHTML = '<table class="logic-table typing-table"><tbody><tr class="typing-selected"><td>Valor</td></tr></tbody></table>' +
        '<div class="report-rows"><div class="row"><div class="cell idx">1</div><div class="cell">Valor</div></div></div>';
      document.body.append(fixture);
    })()`);
    const rootStyle = await evaluate('document.documentElement.style.cssText');
    const { root } = await win.webContents.debugger.sendCommand('DOM.getDocument');
    for (const [background, foreground, shade] of [
      ['#2e294e', '#ffffff', '#000000'],
      ['#000000', '#ffffff', '#000000'],
      ['#ffffff', '#000000', '#ffffff'],
      ['#777777', '#ffffff', '#000000'],
      ['#808080', '#000000', '#ffffff'],
    ]) {
      await evaluate(`(() => {
        const style = document.documentElement.style;
        style.setProperty('--bg', '${background}');
        style.setProperty('--bg-text', '${foreground}');
        style.setProperty('--bg-shade', '${shade}');
      })()`);
      for (const selector of ['#rows .row', '#hover-fixture tr', '#hover-fixture .report-rows .row']) {
        const { nodeId } = await win.webContents.debugger.sendCommand('DOM.querySelector', { nodeId: root.nodeId, selector });
        assert.ok(nodeId, `No se encontró ${selector}`);
        assert.equal(await evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).outlineStyle`), 'none');
        await win.webContents.debugger.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
        const styles = await evaluate(`(() => {
          const row = document.querySelector(${JSON.stringify(selector)});
          const style = getComputedStyle(row);
          const index = row.querySelector('.idx');
          return { outline: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor,
            text: style.color, background: style.backgroundColor,
            indexBackground: index && getComputedStyle(index).backgroundColor };
        })()`);
        assert.equal(styles.outline, 'solid');
        assert.equal(styles.width, '1px');
        assert.equal(styles.color, styles.text);
        if (styles.indexBackground) assert.equal(styles.indexBackground, styles.background);
        await win.webContents.debugger.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      }
    }
    await evaluate(`document.documentElement.style.cssText = ${JSON.stringify(rootStyle)}; document.querySelector('#hover-fixture').remove()`);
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
    assert.equal(await evaluate(`(() => {
      const sample = document.createElement('div');
      sample.style.backgroundColor = 'var(--border)';
      document.body.append(sample);
      const matches = getComputedStyle(document.querySelector('#viewport'), '::-webkit-scrollbar-thumb').backgroundColor === getComputedStyle(sample).backgroundColor;
      sample.remove();
      return matches;
    })()`), true);
    assert.equal(await evaluate('document.querySelector("#search").disabled'), false);

    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelector(".logic-tree-root").textContent'), 'Proyecto');
    assert.equal(await evaluate('document.querySelectorAll(".logic-actions .icon-button").length'), 4);
    await evaluate('document.querySelector(\'[data-action="create"]\').click()');
    await evaluate(`(() => {
      const input = document.querySelector('[data-field="name"]');
      input.value = 'Nombre con espacios';
      input.setSelectionRange(7, 7);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').value'), 'Nombre_con_espacios');
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').title'), '10 caracteres restantes');
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').selectionStart'), 7);
    await evaluate(`(() => {
      const input = document.querySelector('[data-field="name"]');
      input.value += '-';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').value'), 'Nombre_con_espacios');
    assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /ASCII/);
    await evaluate(`(() => {
      document.querySelector('#errorOk').click();
      const input = document.querySelector('[data-field="name"]');
      input.value = 'Logica_1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate(`(() => {
      const root = document.querySelector('.logic-tree-root');
      root.focus(); root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.activeElement.dataset.action'), 'select');
    await evaluate('document.querySelector(\'[data-action="toggle-tree"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 0);
    await evaluate('document.querySelector(\'[data-action="toggle-tree"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 1);
    await evaluate('document.querySelector(\'[data-action="add-groups"]\').click()');
    assert.equal(await evaluate('document.querySelector("#logic-dialog").open'), true);
    assert.equal(await evaluate('document.activeElement.dataset.field'), 'sheet');
    assert.equal(await evaluate('document.querySelector("#logic-formula").textContent'), 'AGRUPAR POR ["Primera"]["A"]');
    await evaluate(`(() => {
      const column = document.querySelector('#logic-dialog [data-field="column"]');
      column.value = 'B con espacio'; column.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector("#logic-formula").textContent'), 'AGRUPAR POR ["Primera"]["B con espacio"]');
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    assert.match(await evaluate('document.querySelector(".logic-table tbody").textContent'), /B con espacio/);
    await checkHover('.logic-table tbody tr');
    await evaluate('document.querySelector(\'[data-action="edit-groups"][data-index="0"]\').click()');
    await evaluate(`(() => {
      const column = document.querySelector('#logic-dialog [data-field="column"]');
      column.value = 'C.D'; column.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector(\'[data-action="cancel-modal"]\').click()');
    assert.match(await evaluate('document.querySelector(".logic-table tbody").textContent'), /B con espacio/);
    await evaluate('document.querySelector(\'[data-action="edit-groups"][data-index="0"]\').click()');
    await evaluate(`(() => {
      const column = document.querySelector('#logic-dialog [data-field="column"]');
      column.value = 'C.D'; column.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    assert.match(await evaluate('document.querySelector(".logic-table tbody").textContent'), /C\.D/);
    await evaluate('document.querySelector(\'[data-action="add-measures"]\').click()');
    await evaluate(`(() => {
      const measure = document.querySelector('#logic-dialog [data-field="operation"]');
      measure.value = 'sum'; measure.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector("#logic-formula").textContent'), 'SUMA(["Primera"]["A"])');
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    await evaluate('document.querySelector(\'[data-action="edit-measures"][data-index="0"]\').click()');
    assert.equal(await evaluate('document.querySelector("#logic-formula").textContent'), 'SUMA(["Primera"]["A"])');
    await evaluate('document.querySelector(\'[data-action="cancel-modal"]\').click()');
    await evaluate('document.querySelector(\'[data-action="add-conditions"]\').click()');
    await evaluate(`(() => {
      const value = document.querySelector('#logic-dialog [data-field="value"]');
      value.value = '001'; value.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    await evaluate('document.querySelector(\'[data-action="add-conditions"]\').click()');
    await evaluate(`(() => {
      const sheet = document.querySelector('#logic-dialog [data-field="sheet"]');
      sheet.value = 'Segunda'; sheet.dispatchEvent(new Event('change', { bubbles: true }));
      const join = document.querySelector('#logic-dialog [data-field="join"]');
      join.value = 'OR'; join.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector("#logic-full-formula").textContent'), '["Primera"]["A"] = "001" O ["Segunda"]["Valor"] = ""');
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    await evaluate('document.querySelector(\'[data-action="edit-conditions"][data-index="0"]\').click()');
    await evaluate(`(() => {
      const value = document.querySelector('#logic-dialog [data-field="value"]');
      value.value = 'descartado'; value.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector(\'[data-action="cancel-modal"]\').click()');
    assert.equal(await evaluate('document.querySelector("#logic-dialog").open'), false);
    await evaluate('document.querySelector(\'[data-action="edit-conditions"][data-index="1"]\').click()');
    await evaluate(`(() => {
      const value = document.querySelector('#logic-dialog [data-field="value"]');
      value.value = 'aprobado'; value.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    await evaluate('document.querySelector(\'[data-action="add-conditions"]\').click()');
    assert.match(await evaluate('document.querySelector("#logic-full-formula").textContent'), / O \(.* Y .*\)/);
    await evaluate('document.querySelector(\'[data-action="cancel-modal"]\').click()');
    await evaluate('document.querySelector(\'[data-action="export-one"]\').click()');
    await waitFor('window.uiTest.exported().length === 1');
    const savedLogic = JSON.parse((await evaluate('window.uiTest.exported()'))[0]);
    assert.equal(savedLogic.kind, 'logic');
    assert.equal(savedLogic.logics[0].groups[0].column, 'C.D');
    assert.equal(savedLogic.logics[0].conditions[0].value, '001');
    assert.equal(savedLogic.logics[0].conditions[1].join, 'OR');
    assert.equal(savedLogic.logics[0].conditions[1].sheet, 'Segunda');
    assert.equal(savedLogic.logics[0].conditions[1].value, 'aprobado');
    assert.equal(savedLogic.logics[0].conditions.length, 2);
    assert.equal(savedLogic.logics[0].measures[0].operation, 'sum');
    await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.match(await evaluate('document.querySelectorAll(".logic-table")[1].textContent'), /001/);
    await evaluate(`(() => {
      const doc = JSON.parse(window.uiTest.exported()[0]);
      doc.logics[0].groups[0].sheet = 'Hoja ausente';
      doc.logics[0].groups.push({ sheet: 'Primera', column: 'Columna ausente' });
      window.uiTest.setImport(JSON.stringify(doc));
      document.querySelector('[data-action="import"]').click();
    })()`);
    await waitFor('!document.querySelector("#error").hidden');
    assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /Ya existe/);
    assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 1);
    await evaluate(`(() => {
      document.querySelector('#errorOk').click();
      const doc = JSON.parse(window.uiTest.exported()[0]);
      doc.logics[0].name = 'Importada';
      doc.logics[0].groups[0].sheet = 'Hoja ausente';
      doc.logics[0].groups.push({ sheet: 'Primera', column: 'Columna ausente' });
      window.uiTest.setImport(JSON.stringify(doc));
      document.querySelector('[data-action="import"]').click();
    })()`);
    await waitFor('document.querySelectorAll(".logic-list-item").length === 2');
    await evaluate(`(() => {
      const input = document.querySelector('[data-field="name"]');
      input.value = 'LOGICA_1'; input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /Ya existe/);
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').value'), 'Importada');
    await evaluate('document.querySelector("#errorOk").click()');
    await evaluate(`(() => {
      document.querySelector('[data-section="reports"]').click();
      document.querySelectorAll('[data-action="select-report"]')[0].click();
      document.querySelectorAll('[data-action="select-report"]')[1].click();
    })()`);
    await waitFor('window.uiTest.reportCalls() === 2');
    await evaluate('window.uiTest.finishReport(1)');
    await waitFor('!!document.querySelector(".report-sheet")');
    assert.equal(await evaluate('document.querySelector(".report-sheet h2").textContent'), 'Importada');
    assert.equal(await evaluate('document.querySelector(\'[data-view="summary"]\').getAttribute("aria-pressed")'), 'true');
    assert.equal(await evaluate('document.querySelector(".report-head").textContent'), 'Valor');
    await waitFor('document.querySelectorAll(".report-rows .row").length > 0');
    await checkHover('.report-rows .row');
    await evaluate('document.querySelector(\'.report-head [data-sort-column="0"]\').click()');
    await waitFor('document.querySelector(".report-rows .row")?.textContent === "fila 0"');
    assert.equal(await evaluate('document.querySelector(\'.report-head [role="columnheader"]\').getAttribute("aria-sort")'), 'ascending');
    await evaluate('document.querySelector(\'.report-head [data-sort-column="0"]\').click()');
    await waitFor('document.querySelector(".report-rows .row")?.textContent === "fila 999"');
    assert.equal(await evaluate('document.querySelector(\'.report-head [role="columnheader"]\').getAttribute("aria-sort")'), 'descending');
    await evaluate('document.querySelector(\'.report-head [data-sort-column="0"]\').click()');
    await waitFor('document.querySelector(".report-rows .row")?.textContent === "fila 0"');
    assert.ok(await evaluate('document.querySelectorAll(".report-rows .row").length') < 100);
    assert.equal(await evaluate('document.querySelector(".report-content").scrollHeight === document.querySelector(".report-content").clientHeight'), true);
    assert.equal(await evaluate('document.querySelector(".report-sheet").scrollHeight === document.querySelector(".report-sheet").clientHeight'), true);
    assert.equal(await evaluate('document.querySelector(".report-viewport").scrollHeight > document.querySelector(".report-viewport").clientHeight'), true);
    assert.ok(await evaluate('document.querySelector(".report-content").getBoundingClientRect().bottom - document.querySelector(".report-viewport").getBoundingClientRect().bottom') <= 16);
    {
      const sizes = await evaluate(`(() => {
        const content = document.querySelector('.report-content');
        const viewport = document.querySelector('.report-viewport');
        return { viewport: viewport.clientHeight, section: document.querySelector('#section').clientHeight,
          content: content.clientHeight, sheet: document.querySelector('.report-sheet').clientHeight };
      })()`);
      assert.ok(sizes.viewport > sizes.section / 2, JSON.stringify(sizes));
    }
    win.setSize(650, 450);
    await waitFor('window.innerWidth <= 650');
    assert.equal(await evaluate('document.querySelector(".report-content").scrollHeight === document.querySelector(".report-content").clientHeight'), true);
    assert.ok(await evaluate('document.querySelector(".report-content").getBoundingClientRect().bottom - document.querySelector(".report-viewport").getBoundingClientRect().bottom') <= 16);
    {
      const sizes = await evaluate(`(() => ({
        viewport: document.querySelector('.report-viewport').clientHeight,
        section: document.querySelector('#section').clientHeight,
        sheet: document.querySelector('.report-sheet').clientHeight,
      }))()`);
      assert.ok(sizes.viewport > sizes.section / 2, JSON.stringify(sizes));
    }
    await evaluate('document.querySelector(\'[data-view="detail"]\').click()');
    await waitFor('!!document.querySelector(".report-rows .idx")');
    assert.equal(await evaluate('document.querySelector(\'[data-view="detail"]\').getAttribute("aria-pressed")'), 'true');
    assert.equal(await evaluate('document.querySelector(".report-content").scrollHeight === document.querySelector(".report-content").clientHeight'), true);
    await evaluate('document.querySelector(".report-viewport").scrollTop = 5000');
    await waitFor('Number(document.querySelector(".report-rows .idx").textContent) > 100');
    win.setSize(900, 600);
    await evaluate('window.uiTest.finishReport(0)');
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(await evaluate('document.querySelector(".report-sheet h2").textContent'), 'Importada');
    await evaluate(`(() => {
      document.querySelectorAll('[data-action="select-report"]')[0].click();
      document.querySelector('[data-section="logic"]').click();
      window.uiTest.finishReport(2);
    })()`);
    assert.equal(await evaluate('!!document.querySelector(".report-sheet")'), false);
    assert.match(await evaluate('document.querySelector(".logic-compatibility").textContent'), /Hoja ausente/);
    await evaluate('document.querySelector(\'[data-action="edit-groups"][data-index="0"]\').click()');
    await evaluate(`document.querySelector('#logic-dialog').dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', ctrlKey: true, bubbles: true }))`);
    await waitFor('!document.querySelector("#logic-dialog").open && document.activeElement.id === "search"');
    await evaluate('document.querySelector(\'[data-action="edit-groups"][data-index="0"]\').click()');
    assert.equal(await evaluate('document.querySelector(\'#logic-dialog [data-field="sheet"]\').value'), 'Hoja ausente');
    assert.equal(await evaluate('document.querySelector(\'#logic-dialog [data-field="column"]\').value'), 'C.D');
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    assert.match(await evaluate('document.querySelector(".logic-compatibility").textContent'), /Hoja ausente/);
    await evaluate('document.querySelector(\'[data-action="edit-groups"][data-index="1"]\').click()');
    assert.equal(await evaluate('document.querySelector(\'#logic-dialog [data-field="column"]\').value'), 'Columna ausente');
    await evaluate('document.querySelector("#logic-dialog button[type=submit]").click()');
    assert.match(await evaluate('document.querySelector(".logic-compatibility").textContent'), /Columna ausente/);
    await evaluate('document.querySelector(\'[data-action="export-document"]\').click()');
    await waitFor('window.uiTest.exported().length === 2');
    assert.equal(JSON.parse((await evaluate('window.uiTest.exported()'))[1]).logics.length, 2);

    await evaluate('document.querySelector(\'[data-section="source"]\').click()');
    await evaluate('document.querySelector("#sourceAdd").click()');
    const drop = `(() => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'dataTransfer', { value: { files: [{}] } });
      document.dispatchEvent(event);
    })()`;
    await evaluate(drop);
    await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
    await evaluate(`(() => {
      const input = document.querySelector('.source-sheet-list input');
      input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('.source-sheet-dialog button[type=submit]').click();
    })()`);
    await waitFor('window.uiTest.loadCalls() === 2');
    await evaluate('window.uiTest.finishLoad()');
    await waitFor('!!document.querySelector("#sheetView")');
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(".logic-list-item").length'), 2);
    await evaluate(`(() => {
      window.confirm = () => true;
      while (document.querySelector('[data-action="delete"]')) document.querySelector('[data-action="delete"]').click();
    })()`);

    await evaluate(`(() => {
      document.querySelector('[data-action="create-folder"]').click();
      document.querySelector('[data-field="folder-name"]').value = 'Carpeta';
      document.querySelector('#logic-dialog button[type=submit]').click();
      document.querySelector('[data-action="create"]').click();
      document.querySelector('[data-action="create"]').click();
      const select = document.querySelector('[data-field="folder"]');
      select.value = select.options[1].value;
      select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector(".logic-folder-children [data-action=select]").textContent'), 'Logica_2');
    assert.equal(await evaluate('document.querySelector("[data-field=name]").spellcheck'), false);
    await evaluate('document.querySelector(\'[data-action="folder-down"]\').click()');
    assert.deepEqual(await evaluate('[...document.querySelector(".logic-tree-children").children].filter(x => x.matches(".logic-tree-row")).map(x => x.querySelector("[role=treeitem]").textContent)'), ['Logica_1', 'Carpeta']);
    await evaluate(`(() => {
      const data = new DataTransfer();
      const source = document.querySelector('[data-action="select"][data-index="0"]').parentElement;
      const target = document.querySelector('[data-action="toggle-folder"]').parentElement;
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
      target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".logic-folder-children [data-action=select]")].map(x => x.textContent)'), ['Logica_2', 'Logica_1']);
    await evaluate('document.querySelector(\'.logic-folder-children [data-action="tree-up"][data-index="0"]\').click()');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".logic-folder-children [data-action=select]")].map(x => x.textContent)'), ['Logica_1', 'Logica_2']);
    await evaluate(`(() => {
      document.querySelector('[data-action="add-groups"]').click();
      document.querySelector('#logic-dialog button[type=submit]').click();
      document.querySelector('[data-action="add-groups"]').click();
      const column = document.querySelector('#logic-dialog [data-field="column"]');
      column.value = 'B con espacio'; column.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#logic-dialog button[type=submit]').click();
      document.querySelector('[data-action="up-groups"][data-index="1"]').click();
      document.querySelector('[data-action="add-measures"]').click();
      document.querySelector('#logic-dialog button[type=submit]').click();
      document.querySelector('[data-action="add-measures"]').click();
      const operation = document.querySelector('#logic-dialog [data-field="operation"]');
      operation.value = 'sum'; operation.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('#logic-dialog button[type=submit]').click();
      const data = new DataTransfer();
      const source = document.querySelector('tr[data-row-kind="measures"][data-row-index="1"]');
      const target = document.querySelector('tr[data-row-kind="measures"][data-row-index="0"]');
      source.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }));
      target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
    })()`);
    assert.equal(await evaluate('document.querySelectorAll(\'[data-action^="up-conditions"], [data-action^="down-conditions"]\').length'), 0);
    await evaluate('document.querySelector(\'[data-action="export-document"]\').click()');
    await waitFor('window.uiTest.exported().length === 3');
    const grouped = JSON.parse((await evaluate('window.uiTest.exported()'))[2]);
    assert.equal(grouped.version, 3);
    assert.equal(grouped.folders[0].name, 'Carpeta');
    assert.deepEqual(grouped.logics.map((logic) => logic.order), [0, 1]);
    assert.deepEqual(grouped.logics[1].groups.map((item) => item.column), ['B con espacio', 'A']);
    assert.deepEqual(grouped.logics[1].measures.map((item) => item.operation), ['sum', 'count']);
    await evaluate('document.querySelector(\'[data-action="copy"]\').click()');
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').value'), 'Logica_2_copia');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".logic-folder-children [data-action=select]")].map(x => x.textContent)'), ['Logica_1', 'Logica_2', 'Logica_2_copia']);
    await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".logic-folder-children [data-action=select-report]")].map(x => x.textContent)'), ['Logica_1', 'Logica_2', 'Logica_2_copia']);
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelector(\'[data-field="name"]\').value'), 'Logica_2_copia');
    await evaluate('document.querySelector(\'[data-action="remove-groups"][data-index="0"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(\'tr[data-row-kind="groups"]\').length'), 1);
    await evaluate('document.querySelector(\'.logic-folder-children [data-action="select"][data-index="1"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll(\'tr[data-row-kind="groups"]\').length'), 2);
    await evaluate('document.querySelector(\'.logic-folder-children [data-action="select"][data-index="2"]\').click(); window.confirm = () => true; document.querySelector(\'[data-action="delete"]\').click()');
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    assert.equal(await evaluate('document.querySelector("#sumFolders .v").textContent'), '1 grupo');
    await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
    assert.deepEqual(await evaluate('[...document.querySelectorAll(".logic-folder-children [data-action=select-report]")].map(x => x.textContent)'), ['Logica_1', 'Logica_2']);
    assert.equal(await evaluate('document.querySelectorAll(".logic-sidebar [draggable=true], .logic-sidebar [data-action*=up], .logic-sidebar [data-action*=delete]").length'), 0);
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    await evaluate(`(() => {
      document.querySelector('[data-action="rename-folder"]').click();
      const name = document.querySelector('[data-field="folder-name"]');
      name.value = 'Renombrada';
      document.querySelector('#logic-dialog button[type=submit]').click();
      const select = document.querySelector('[data-field="folder"]');
      select.value = ''; select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    assert.equal(await evaluate('document.querySelector("[data-action=toggle-folder]").textContent'), 'Renombrada');
    assert.equal(await evaluate('document.querySelectorAll(".logic-folder-children [data-action=select]").length'), 1);
    await evaluate(`(() => {
      const select = document.querySelector('[data-field="folder"]');
      select.value = select.options[1].value; select.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    await evaluate(`(() => {
      window.confirm = () => false;
      document.querySelector('[data-action="delete-folder"]').click();
    })()`);
    assert.equal(await evaluate('document.querySelectorAll(".logic-folder-children [data-action=select]").length'), 2);
    await evaluate(`(() => {
      window.confirm = () => true;
      document.querySelector('[data-action="delete-folder"]').click();
    })()`);
    assert.equal(await evaluate('document.querySelectorAll("[data-action=select]").length'), 0);
    assert.equal(await evaluate('document.querySelectorAll("[data-action=toggle-folder]").length'), 0);
    await evaluate(`(() => {
      document.querySelector('[data-action="create-folder"]').click();
      document.querySelector('[data-field="folder-name"]').value = 'Vacío';
      document.querySelector('#logic-dialog button[type=submit]').click();
      document.querySelector('[data-action="export-document"]').click();
    })()`);
    await waitFor('window.uiTest.exported().length === 4');
    const emptyGroup = JSON.parse((await evaluate('window.uiTest.exported()'))[3]);
    assert.equal(emptyGroup.logics.length, 0);
    assert.equal(emptyGroup.folders[0].name, 'Vacío');
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    assert.equal(await evaluate('document.querySelector("#sumFolders .v").textContent'), '1 grupo');
    await evaluate('document.querySelector(\'[data-section="source"]\').click()');
    await evaluate('document.querySelector("#sourceAdd").click()');
    await evaluate(drop);
    await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
    await evaluate(`(() => {
      const input = document.querySelector('.source-sheet-list input');
      input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('.source-sheet-dialog button[type=submit]').click();
    })()`);
    await waitFor('window.uiTest.loadCalls() === 3');
    await evaluate('window.uiTest.finishLoad()');
    await waitFor('!!document.querySelector("#sheetView")');
    await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
    assert.equal(await evaluate('document.querySelectorAll("[data-action=toggle-folder]").length'), 1);
    await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
    assert.equal(await evaluate('document.querySelector("#sumFolders .v").textContent'), '1 grupo');
    await evaluate('document.querySelectorAll("#tabs .tab")[0].click()');
    let sortCalls = await evaluate('window.uiTest.rowCalls()');
    await evaluate('document.querySelector(\'#head [data-sort-column="0"]\').click()');
    await waitFor(`window.uiTest.rowCalls() > ${sortCalls}`);
    await evaluate('window.uiTest.finishRows()');
    await waitFor('!!document.querySelector("#rows .row")');
    assert.equal(await evaluate('document.querySelector(\'#head [role="columnheader"]\').getAttribute("aria-sort")'), 'ascending');
    sortCalls = await evaluate('window.uiTest.rowCalls()');
    await evaluate('document.querySelector(\'#head [data-sort-column="0"]\').click()');
    await waitFor(`window.uiTest.rowCalls() > ${sortCalls}`);
    await evaluate('window.uiTest.finishRows()');
    await waitFor('document.querySelector("#rows .row .cell:not(.idx)")?.textContent === "999"');
    await evaluate('document.querySelectorAll("#tabs .tab")[1].click()');
    assert.equal(await evaluate('document.querySelector(\'#head [role="columnheader"]\').getAttribute("aria-sort")'), 'none');
    await evaluate('document.querySelectorAll("#tabs .tab")[0].click()');
    assert.equal(await evaluate('document.querySelector(\'#head [role="columnheader"]\').getAttribute("aria-sort")'), 'descending');
    await evaluate('window.uiTest.finishRows()');
    assert.equal(await evaluate('document.querySelector(\'#head [role="columnheader"]\').getAttribute("aria-sort")'), 'descending');
    sortCalls = await evaluate('window.uiTest.rowCalls()');
    await evaluate('document.querySelector(\'#head [data-sort-column="0"]\').click()');
    await waitFor(`window.uiTest.rowCalls() > ${sortCalls}`);
    await evaluate('window.uiTest.finishRows()');
    await waitFor('document.querySelector("#rows .row .cell:not(.idx)")?.textContent === "0"');
    assert.equal(await evaluate('document.querySelector(\'#head [role="columnheader"]\').getAttribute("aria-sort")'), 'none');
    sortCalls = await evaluate('window.uiTest.rowCalls()');
    await evaluate('document.querySelector(\'#head [data-sort-column="0"]\').click()');
    await waitFor(`window.uiTest.rowCalls() > ${sortCalls}`);
    sortCalls = await evaluate('window.uiTest.rowCalls()');
    await evaluate('document.querySelector(\'#head [data-sort-column="0"]\').click()');
    await waitFor(`window.uiTest.rowCalls() > ${sortCalls}`);
    await evaluate('window.uiTest.finishRows()');
    await waitFor('document.querySelector("#rows .row .cell:not(.idx)")?.textContent === "999"');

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
