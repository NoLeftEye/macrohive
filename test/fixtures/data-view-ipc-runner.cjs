const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const ExcelJS = require('exceljs');

const directory = process.env.MACROHIVE_DATA_VIEW_TEST_DIR;
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = directory;
const file = path.join(directory, 'datos.xlsx');
let values = [10, 30, 20];
let calls = 0;
let fail = false;
let delay = 0;
const server = http.createServer((_request, response) => {
  calls++;
  response.setHeader('Content-Type', 'application/json');
  if (fail) { response.statusCode = 503; response.end('{"error":"unavailable"}'); return; }
  const body = JSON.stringify(['Bravo', 'Alpha', 'Delta'].map((nombre, i) => ({ nombre, valor: values[i] })));
  if (delay) setTimeout(() => response.end(body), delay);
  else response.end(body);
});
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });

app.on('browser-window-created', (_event, win) => {
  if (process.platform !== 'win32') win.hide();
  win.webContents.once('did-finish-load', async () => {
    if (!win.webContents.getURL().includes('/index.html')) return;
    if (process.platform === 'win32' && !win.isVisible()) await new Promise((resolve) => win.once('show', resolve));
    const evaluate = (code) => win.webContents.executeJavaScript(code);
    const waitFor = async (condition) => {
      for (let i = 0; i < 200; i++) {
        if (await evaluate(condition)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Condición no satisfecha: ${condition}; ${await evaluate('document.querySelector("#errorMsg").textContent')}`);
    };
    const addFilter = async (column, operator, value) => {
      await evaluate(`(() => {
        document.querySelector('.data-filter-add').open = true;
        const form = document.querySelector('.data-filter-form');
        form.elements.column.value = ${JSON.stringify(column)};
        form.elements.operator.value = ${JSON.stringify(operator)};
        form.elements.value.value = ${JSON.stringify(value)};
        form.requestSubmit();
      })()`);
    };
    const action = async (text) => evaluate(`(() => {
      const input = document.querySelector('#search');
      input.focus(); input.value = ${JSON.stringify(text)};
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    })()`);
    let result = 0;
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const url = `http://127.0.0.1:${server.address().port}/datos`;
      const workbook = new ExcelJS.Workbook();
      workbook.addWorksheet('Excel').addRows([['nombre', 'valor'],
        ...Array.from({ length: 450 }, (_, i) => [`Excel ${i}`, i])]);
      await workbook.xlsx.writeFile(file);
      await waitFor('!!document.querySelector("#sourceType") && !document.querySelector("#sourceType").disabled');
      await evaluate(`(() => {
        document.querySelector('#sourceAdd').click();
        const type = document.querySelector('#sourceType');
        type.value = 'api'; type.dispatchEvent(new Event('change', { bubbles: true }));
        const input = document.querySelector('#apiUrl'); input.value = ${JSON.stringify(url)};
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#apiForm').requestSubmit();
      })()`);
      await waitFor('document.querySelector("#sourceInfo .source-kind")?.textContent === "API"');
      assert.equal(await evaluate('document.querySelector("#sourceInfo .source-detail").textContent'), url);
      await evaluate('document.querySelector("#sourceInfo summary").click()');
      assert.equal(await evaluate('document.querySelector("#sourceInfo").open'), true);
      assert.equal(await evaluate(`(() => {
        const info = document.querySelector('#sourceInfo');
        return info.querySelector('.source-detail').getBoundingClientRect().bottom <= info.querySelector('summary').getBoundingClientRect().top;
      })()`), true);
      await addFilter('valor', '>=', '15');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "2 de 3 filas" && document.querySelectorAll("#rows .row").length === 2');
      await evaluate('document.querySelector(\'#head [data-sort-column="1"]\').click()');
      await waitFor('document.querySelector(\'#head [data-sort-column="1"]\').parentElement.getAttribute("aria-sort") === "ascending"');
      await waitFor('document.querySelector("#rows .row")?.textContent.includes("Delta")');
      const reportCount = await evaluate(`(async () => {
        const report = await window.api.createReport({ name: 'Comprobar', groups: [],
          measures: [{ sheet: 'API', column: '', operation: 'count' }], conditions: [] });
        return report.sheets[0].total[0];
      })()`);
      assert.equal(reportCount, 3);
      await addFilter('nombre', '~', 'ALP');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "1 de 3 filas"');
      assert.match(await evaluate('document.querySelector("#rows").textContent'), /Alpha/);
      await evaluate('document.querySelector(\'.data-filter-list > summary\').click()');
      assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('[data-action="remove-filter"]'), (button) => ({
        label: button.getAttribute('aria-label'), tooltip: !!button.querySelector('[role="tooltip"]'), title: button.hasAttribute('title')
      }))`), [
        { label: 'Quitar filtro valor', tooltip: false, title: false },
        { label: 'Quitar filtro nombre', tooltip: false, title: false },
      ]);
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('DOM.enable');
      await win.webContents.debugger.sendCommand('CSS.enable');
      const { root } = await win.webContents.debugger.sendCommand('DOM.getDocument');
      const { nodeId } = await win.webContents.debugger.sendCommand('DOM.querySelector', {
        nodeId: root.nodeId, selector: '[aria-label="Quitar filtro nombre"]',
      });
      assert.ok(nodeId);
      const dimensions = () => evaluate(`(() => {
        const items = document.querySelector('.data-filter-list .data-filter-items');
        return [items.scrollWidth, items.scrollHeight, items.clientWidth, items.clientHeight];
      })()`);
      const beforeHover = await dimensions();
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] });
      assert.deepEqual(await dimensions(), beforeHover);
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] });
      win.webContents.debugger.detach();
      await evaluate('document.querySelector(\'[aria-label="Quitar filtro nombre"]\').click()');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "2 de 3 filas"');
      await evaluate(`(() => {
        document.querySelector('[data-section="source"]').click();
        document.querySelector('#sourceAdd').click();
        const type = document.querySelector('#sourceType'); type.value = 'excel';
        type.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('#pick').click();
      })()`);
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
      await evaluate(`(() => {
        const input = document.querySelector('.source-sheet-list input');
        input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('document.querySelectorAll("#tabs .tab").length === 2');
      await evaluate('document.querySelectorAll("#tabs .tab")[1].click()');
      assert.equal(await evaluate('document.querySelector("#sourceInfo .source-kind").textContent'), 'EXCEL');
      assert.equal(await evaluate('!!document.querySelector(\'[data-action="refresh-api"]\')'), false);
      assert.equal(await evaluate('document.querySelector(".data-filter-list summary").textContent'), 'Filtros (0)');
      await addFilter('valor', '>=', '200');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "250 de 450 filas"');
      await evaluate(`(() => {
        const input = document.querySelector('#search'); input.focus(); input.value = '\\\\fil';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      })()`);
      assert.equal(await evaluate('document.querySelector("#search").value'), '\\filtrar ');
      await evaluate(`(() => {
        const input = document.querySelector('#search'); input.value += 'Exc';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#action-suggestions [role=option]').click();
        input.value += 'val'; input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      })()`);
      assert.equal(await evaluate('document.querySelector("#search").value'), '\\filtrar Excel.valor ');
      await action('\\filtrar Excel.valor < 205');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "5 de 450 filas"');
      assert.equal(await evaluate('document.querySelector(".data-filter-list summary").textContent'), 'Filtros (2)');
      assert.equal(await evaluate(`(async () => {
        const report = await window.api.createReport({ name: 'Sin_filtro_de_vista', groups: [],
          measures: [{ sheet: 'Excel', column: '', operation: 'count' }], conditions: [] });
        return report.sheets[0].total[0];
      })()`), 450);
      assert.equal(await evaluate(`window.api.prepareDataView(1, [{ column: 'valor', operator: '=', value: '1' }], null, -1).then(() => false, () => true)`), true);

      await evaluate('document.querySelector(\'[data-section="typing"]\').click()');
      await waitFor('document.querySelectorAll(".typing-table tbody tr").length === 2');
      await evaluate(`(() => {
        const select = document.querySelectorAll('.typing-table tbody tr')[1].querySelector('select');
        select.value = 'number'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelectorAll(".typing-table tbody tr")[1].textContent.includes("Número (explícito)")');
      await action('\\filtrar Excel.valor = no-es-número');
      await waitFor('!document.querySelector("#action-notice").hidden');
      assert.match(await evaluate('document.querySelector("#action-notice").textContent'), /incompatible/);
      assert.equal(await evaluate('document.querySelector("#search").getAttribute("aria-invalid")'), 'true');
      assert.equal(await evaluate('document.querySelector(\'[data-section="typing"]\').classList.contains("active")'), true);
      await action('\\dv Excel');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "5 de 450 filas"');
      assert.equal(await evaluate('document.querySelector("#search").hasAttribute("aria-invalid")'), false);
      await evaluate('document.querySelector(".data-filter-list > summary").click()');
      await evaluate('document.querySelectorAll(\'[data-action="remove-filter"]\')[1].click()');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "250 de 450 filas"');

      await action('\\fd');
      assert.equal(await evaluate('document.querySelector("#section h1").textContent'), 'Origen de datos');
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="create"]').click();
        document.querySelector('[data-action="add-groups"]').click();
        document.querySelector('#logic-dialog button[type=submit]').click();
        document.querySelector('[data-action="create"]').click();
      })()`);
      await action('\\logica Logica_1');
      assert.equal(await evaluate('document.querySelector(".logic-list-item.active .logic-tree-name").textContent'), 'Logica_1');
      await action('\\reporte Logica_1');
      await waitFor('document.querySelector(\'[data-action="select-report"]\')?.getAttribute("aria-selected") === "true"');
      await action('\\reporte Logica_2');
      assert.equal(await evaluate('document.querySelector(\'[data-action="select-report"].active\').dataset.name'), 'Logica_2');
      await action('\\dv API');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "2 de 3 filas"');
      await action('\\dv inexistente');
      await waitFor('!document.querySelector("#action-notice").hidden');
      assert.match(await evaluate('document.querySelector("#action-notice").textContent'), /No existe la fuente/);
      assert.equal(await evaluate('document.querySelector("#searchbox").classList.contains("action-error")'), true);
      await new Promise((resolve) => setTimeout(resolve, 5200));
      assert.equal(await evaluate('document.querySelector("#action-notice").hidden'), true);
      await action('\\dv Excel');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "250 de 450 filas"');
      await evaluate('document.querySelector("#viewport").scrollTop = document.querySelector("#viewport").scrollHeight');
      await waitFor('document.querySelector("#rows").textContent.includes("Excel 449")');
      await evaluate('document.querySelectorAll("#tabs .tab")[0].click()');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "2 de 3 filas"');
      await evaluate('document.querySelector(\'[data-action="schedule-api"]\').click()');
      await evaluate(`(() => {
        const form = document.querySelector('dialog[open] form');
        form.elements.seconds.value = '1'; form.requestSubmit();
      })()`);
      await waitFor('!document.querySelector("#refreshCountdown").hidden');
      values = [50, 5, 25];
      await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
      await waitFor('(async () => (await window.api.getRows(0, 0, 1))[0][1] === 50)()');
      await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "2 de 3 filas" && document.querySelector("#rows").textContent.includes("50")');
      await evaluate(`(() => {
        document.querySelector('.data-filter-add > summary').click();
        document.querySelector('.data-filter-form input[name=value]').value = 'borrador';
      })()`);
      values = [55, 5, 25];
      await waitFor('(async () => (await window.api.getRows(0, 0, 1))[0][1] === 55)()');
      assert.equal(await evaluate('document.querySelector(".data-filter-add").open'), true);
      assert.equal(await evaluate('document.querySelector(".data-filter-form input[name=value]").value'), 'borrador');
      await evaluate('document.querySelector(".data-filter-add > summary").click()');
      await waitFor('document.querySelector("#rows")?.textContent.includes("55")');
      await evaluate('document.querySelector(\'[data-action="schedule-api"]\').click()');
      await evaluate('document.querySelector(\'dialog[open] [data-action="stop"]\').click()');
      await waitFor('document.querySelector("#refreshCountdown").hidden');
      fail = false;
      delay = 1500;
      values = [999, 5, 25];
      const beforeSlow = calls;
      await evaluate(`(() => {
        document.querySelector('[data-action="schedule-api"]').click();
        const form = document.querySelector('dialog[open] form');
        form.elements.seconds.value = '1'; form.requestSubmit();
      })()`);
      for (let i = 0; i < 100 && calls === beforeSlow; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(calls > beforeSlow, 'No inició la petición programada.');
      await evaluate(`(() => {
        document.querySelector('[data-action="schedule-api"]').click();
        document.querySelector('dialog[open] [data-action="stop"]').click();
      })()`);
      await waitFor('document.querySelector("#refreshCountdown").hidden');
      await new Promise((resolve) => setTimeout(resolve, 1700));
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['Bravo', 55]]);
      delay = 0;
      await new Promise((resolve) => setTimeout(resolve, 1200));
      const afterStop = calls;
      await new Promise((resolve) => setTimeout(resolve, 2200));
      assert.equal(calls, afterStop);
      values = [60, 5, 25];
      await evaluate('document.querySelector(\'[data-action="refresh-api"]\').click()');
      await waitFor('document.querySelector("#rows")?.textContent.includes("60")');
      assert.equal(await evaluate('document.querySelector("#sumRows .v").textContent'), '2 de 3 filas');
      await evaluate('document.querySelector(\'[data-action="clear-filters"]\').click()');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "3 filas"');
      fail = true;
      const beforeFailure = calls;
      await evaluate(`(() => {
        document.querySelector('[data-action="schedule-api"]').click();
        const form = document.querySelector('dialog[open] form');
        form.elements.seconds.value = '1'; form.requestSubmit();
      })()`);
      await waitFor('!document.querySelector("#refreshCountdown").hidden');
      await evaluate('document.querySelector(\'[data-action="schedule-api"]\').click()');
      for (let i = 0; i < 100 && calls === beforeFailure; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.ok(calls > beforeFailure, 'No inició el refresco con error.');
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(await evaluate('document.querySelector("#error").hidden'), true);
      await evaluate('document.querySelector(\'dialog[open] [data-action="stop"]\').click()');
      await waitFor('!document.querySelector("#error").hidden');
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /No se pudo actualizar/);
      await evaluate('document.querySelector("#errorOk").click()');
      await waitFor('document.querySelector("#refreshCountdown").hidden');
    } catch (error) {
      console.error(error);
      result = 1;
    } finally {
      server.close();
      app.exit(result);
    }
  });
});

require('../../src/main');
