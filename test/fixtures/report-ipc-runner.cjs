const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ExcelJS = require('exceljs');
const JSZip = require(require.resolve('jszip', { paths: [require.resolve('exceljs')] }));

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mci-report-test-'));
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = path.join(directory, 'TEMP');
const excelFile = path.join(directory, 'datos.xlsx');
const logicFile = path.join(directory, 'logicas.json');
const typingFile = path.join(directory, 'tipado.json');
const logic = {
  name: 'Ventas', groups: [{ sheet: 'Datos', column: 'Categoría' }],
  measures: [
    { sheet: 'Datos', operation: 'count', column: '' },
    { sheet: 'Datos', operation: 'sum', column: 'Importe' },
  ],
  conditions: [
    { sheet: 'Datos', column: 'Importe', operator: '>=', value: '10', join: 'AND' },
    { sheet: 'Otra', column: 'Estado', operator: '=', value: 'sí', join: 'AND' },
  ],
};

dialog.showOpenDialog = async (_window, options) => ({
  canceled: false,
  filePaths: [options.filters[0].extensions.includes('xlsx') ? excelFile :
    options.filters[0].name === 'Tipado de datos' ? typingFile : logicFile],
});
dialog.showSaveDialog = async () => ({ canceled: false, filePath: typingFile });

app.on('browser-window-created', (_event, win) => {
  win.hide();
  win.webContents.once('did-finish-load', async () => {
    const evaluate = (code) => win.webContents.executeJavaScript(code);
    const waitFor = async (condition) => {
      for (let i = 0; i < 200; i++) {
        if (await evaluate(condition)) return;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw new Error(`Condición no satisfecha: ${condition}`);
    };
    let result = 0;
    try {
      const workbook = new ExcelJS.Workbook();
      const data = workbook.addWorksheet('Datos');
      data.addRows([['Categoría', 'Importe'], ['A', 10], ['A', 20], ['B', 5]]);
      const other = workbook.addWorksheet('Otra');
      other.addRows([['Estado', 'Vacía'], ['sí'], ['no']]);
      const many = workbook.addWorksheet('Escala');
      many.addRows([['Valor'], ...Array.from({ length: 250 }, (_, i) => [249 - i])]);
      const source = await JSZip.loadAsync(await workbook.xlsx.writeBuffer());
      const archive = new JSZip();
      const first = ['xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/sharedStrings.xml'];
      for (const name of [...first, ...Object.keys(source.files).filter((name) => !first.includes(name))]) {
        const entry = source.files[name];
        if (entry && !entry.dir) archive.file(name, await entry.async('nodebuffer'));
      }
      fs.writeFileSync(excelFile, await archive.generateAsync({ type: 'nodebuffer' }));
      fs.writeFileSync(logicFile, JSON.stringify({
        format: 'mci-auditor-logic', version: 1, kind: 'logic', logics: [logic],
      }));
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="import"]').click();
      })()`);
      await waitFor('document.querySelectorAll(".logic-list-item").length === 1');
      await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
      await evaluate('document.querySelector(\'[data-action="select-report"]\').click()');
      assert.match(await evaluate('document.querySelector(".report-content").textContent'), /Abre un Excel/);
      await evaluate('document.querySelector(\'[data-section="source"]\').click()');
      await evaluate('document.querySelector("#pick").click()');
      await waitFor('!!document.querySelector("#sheetView")');
      assert.equal(await evaluate('document.querySelector("#fileName").textContent'), 'datos.xlsx');
      assert.equal(app.getName(), 'Macrohive');
      assert.equal(win.getTitle(), 'Macrohive');
      assert.deepEqual(await evaluate('[...document.querySelectorAll("#tabs .tab")].map((tab) => tab.textContent)'), ['Datos', 'Otra', 'Escala']);
      const staleReport = await evaluate(`window.api.createReport(${JSON.stringify(logic)})`);
      await evaluate('document.querySelector(\'[data-section="typing"]\').click()');
      await waitFor('document.querySelectorAll(".typing-table tbody tr").length === 2');
      await evaluate(`(() => {
        const select = document.querySelector('.typing-sheet');
        select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelectorAll(".typing-table tbody tr")[1]?.textContent.includes("Sin datos")');
      assert.equal(await evaluate('document.querySelectorAll(".typing-table tbody tr")[1].querySelector("select").disabled'), true);
      await evaluate(`(() => {
        const select = document.querySelector('.typing-sheet');
        select.value = '0'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelector(".typing-table tbody tr")?.textContent.includes("Categoría")');
      assert.equal(await evaluate('document.querySelectorAll(".typing-table tbody tr")[0].querySelector(\'option[value="number"]\')'), null);
      await evaluate('document.querySelectorAll(".typing-table tbody tr")[0].querySelector(".typing-warning").focus()');
      assert.equal(await evaluate('document.querySelector(".typing-tooltip").hidden'), false);
      assert.match(await evaluate('document.querySelector(".typing-tooltip").textContent'), /Número: fila 1/);
      assert.equal(await evaluate(`(() => {
        const tooltip = document.querySelector('.typing-tooltip');
        const rect = tooltip.getBoundingClientRect();
        return tooltip.contains(document.elementFromPoint(rect.left + 5, rect.top + 5));
      })()`), true);
      assert.equal(await evaluate('!!document.querySelector(".typing-warning .codicon-circle-filled")'), true);
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".typing-warning")).color'), 'rgb(231, 166, 75)');
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".typing-sheet")).backgroundColor'),
        await evaluate('getComputedStyle(document.querySelector(".typing-table select")).backgroundColor'));
      assert.equal(await evaluate(`(() => {
        const sheet = document.querySelector('.typing-sheet').getBoundingClientRect();
        const importing = document.querySelector('[data-action="import-typing"]').getBoundingClientRect();
        const exporting = document.querySelector('[data-action="export-typing"]').getBoundingClientRect();
        return sheet.right < importing.left && importing.right <= exporting.left;
      })()`), true);
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".typing-table tbody tr")[1].querySelectorAll("td")].slice(4).map(x => x.textContent)'), ['0', '1', '1']);
      await evaluate('document.querySelectorAll(".typing-table tbody tr")[1].click()');
      assert.match(await evaluate('document.querySelector(".typing-uses").textContent'), /Ventas.*Suma.*Ventas.*>=/);
      assert.equal(await evaluate('window.api.applyColumnType(0, 1, "number", -1).then(() => false, () => true)'), true);
      await evaluate(`(() => {
        const select = document.querySelectorAll('.typing-table tbody tr')[1].querySelector('select');
        select.value = 'number'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelectorAll(".typing-table tbody tr")[1].textContent.includes("Número (explícito)")');
      assert.equal(await evaluate(`window.api.getReportEntries(${staleReport.reportId}, 0, 0, 1).then(() => false, () => true)`), true);
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['A', { type: 'number', value: '10' }]]);
      await evaluate('document.querySelector(\'[data-action="export-typing"]\').click()');
      await waitFor('document.querySelector(".typing-status").textContent === "Tipado exportado."');
      const savedTypes = JSON.parse(fs.readFileSync(typingFile, 'utf8'));
      assert.equal(savedTypes.format, 'macrohive-column-types');
      assert.equal(savedTypes.sheets.length, 3);
      assert.equal(savedTypes.sheets[0].columns[1].type, 'number');
      await evaluate('document.querySelector(".typing-reset").click()');
      await waitFor('!document.querySelector(".typing-reset")');
      const invalid = structuredClone(savedTypes);
      invalid.sheets[0].columns[0].name = 'Columna distinta';
      fs.writeFileSync(typingFile, JSON.stringify(invalid));
      await evaluate('document.querySelector(\'[data-action="import-typing"]\').click()');
      await waitFor('!document.querySelector("#error").hidden');
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /no coincide/);
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['A', 10]]);
      await evaluate('document.querySelector("#errorOk").click()');
      savedTypes.sheets.reverse();
      savedTypes.sheets.find((sheet) => sheet.name === 'Datos').columns.reverse();
      fs.writeFileSync(typingFile, JSON.stringify(savedTypes));
      await evaluate('document.querySelector(\'[data-action="import-typing"]\').click()');
      await waitFor('document.querySelector(".typing-status").textContent === "Tipado importado."');
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['A', { type: 'number', value: '10' }]]);
      const incompatible = structuredClone(savedTypes);
      const columns = incompatible.sheets.find((sheet) => sheet.name === 'Datos').columns;
      columns.find((column) => column.name === 'Importe').type = null;
      incompatible.sheets.find((sheet) => sheet.name === 'Otra').columns.find((column) => column.name === 'Estado').type = 'boolean';
      fs.writeFileSync(typingFile, JSON.stringify(incompatible));
      await evaluate('document.querySelector(\'[data-action="import-typing"]\').click()');
      await waitFor('!document.querySelector("#error").hidden');
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /Tipado incompatible/);
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['A', { type: 'number', value: '10' }]]);
      await evaluate('document.querySelector("#errorOk").click()');
      assert.equal(await evaluate('(async () => (await window.api.openProject()).sheets[0].columnTypes[1])()'), 'number');
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['A', { type: 'number', value: '10' }]]);
      await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
      await waitFor('document.querySelectorAll(".report-rows .row").length === 1');
      assert.deepEqual(await evaluate('[...document.querySelector(".report-rows .row").children].map((cell) => cell.textContent)'), ['A', '2', '30']);
      await evaluate('document.querySelector(\'[data-section="typing"]\').click()');
      await waitFor('!!document.querySelector(".typing-reset")');
      await evaluate('document.querySelector(".typing-reset").click()');
      await waitFor('!document.querySelector(".typing-reset")');
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 1)'), [['A', 10]]);
      await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
      await waitFor('!!document.querySelector(".report-sheet")');
      assert.equal(await evaluate('document.querySelector(\'[data-view="summary"]\').getAttribute("aria-pressed")'), 'true');
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".report-head .cell")].map((cell) => cell.textContent)'),
        ['Categoría', 'Conteo-filas', 'Suma-Importe']);
      await waitFor('document.querySelectorAll(".report-rows .row").length === 1');
      assert.deepEqual(await evaluate('[...document.querySelector(".report-rows .row").children].map((cell) => cell.textContent)'), ['A', '2', '30']);
      await evaluate(`(() => {
        const select = document.querySelector('.report-sheet-select');
        select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.match(await evaluate('document.querySelector(".report-sheet").textContent'), /no tiene agrupaciones ni medidas/);
      await evaluate(`(() => {
        const select = document.querySelector('.report-sheet-select');
        select.value = '0'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelectorAll(".report-rows .row").length === 1');
      await evaluate('document.querySelector(\'[data-view="detail"]\').click()');
      assert.match(await evaluate('document.querySelector(".report-sheet .report-total").textContent'), /2 filas.*Conteo: 2.*Suma \(Importe\): 30/);
      await waitFor('!!document.querySelector(".report-group")');
      assert.match(await evaluate('document.querySelector(".report-group").textContent'), /Categoría: A.*2 filas/);
      await evaluate(`(() => {
        document.querySelector(".report-group").click();
        document.querySelector('[data-view="summary"]').click();
        document.querySelector('[data-view="detail"]').click();
      })()`);
      await waitFor('document.querySelectorAll(".report-rows .row").length === 3');
      assert.match(await evaluate('document.querySelector(".report-rows").textContent'), /A.*10.*A.*20/);
      await evaluate(`(() => {
        const select = document.querySelector('.report-sheet-select');
        select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelector(".report-sheet h2").textContent === "Otra" && document.querySelectorAll(".report-rows .row").length === 1');
      assert.match(await evaluate('document.querySelector(".report-rows").textContent'), /sí/);
      await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
      await evaluate('document.querySelector(\'[data-action="edit-conditions"][data-index="0"]\').click()');
      await evaluate(`(() => {
        const value = document.querySelector('#logic-dialog [data-field="value"]');
        value.value = '20'; value.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#logic-dialog button[type=submit]').click();
      })()`);
      await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
      await waitFor('!!document.querySelector(".report-sheet")');
      assert.equal(await evaluate('document.querySelector(\'[data-view="summary"]\').getAttribute("aria-pressed")'), 'true');
      await waitFor('document.querySelectorAll(".report-rows .row").length === 1');
      assert.deepEqual(await evaluate('[...document.querySelector(".report-rows .row").children].map((cell) => cell.textContent)'), ['A', '1', '20']);
      await evaluate('document.querySelector(\'[data-section="excel"]\').click()');
      await waitFor('document.querySelectorAll("#rows .row").length === 3');
      await evaluate('document.querySelector(\'#head [data-sort-column="1"]\').click()');
      await waitFor('document.querySelector("#rows .row .cell:nth-child(3)")?.textContent === "5"');
      await evaluate('document.querySelector(\'#head [data-sort-column="1"]\').click()');
      await waitFor('document.querySelector("#rows .row .cell:nth-child(3)")?.textContent === "20"');
      await evaluate('document.querySelector(\'#head [data-sort-column="1"]\').click()');
      await waitFor('document.querySelector("#rows .row .cell:nth-child(3)")?.textContent === "10"');
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 3, {column: 1, direction: "desc"})'),
        [['A', 20], ['A', 10], ['B', 5]]);
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 3)'),
        [['A', 10], ['A', 20], ['B', 5]]);
      assert.deepEqual(await evaluate('window.api.getRows(2, 200, 3, {column: 0, direction: "asc"})'), [[200], [201], [202]]);
      assert.deepEqual(await evaluate('window.api.getRows(2, 200, 3)'), [[49], [48], [47]]);
      await evaluate('document.querySelector(\'[data-section="logic"]\').click()');
      await evaluate('document.querySelector(\'[data-action="edit-conditions"][data-index="0"]\').click()');
      await evaluate(`(() => {
        const value = document.querySelector('#logic-dialog [data-field="value"]');
        value.value = '0'; value.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#logic-dialog button[type=submit]').click();
        document.querySelector('[data-section="reports"]').click();
      })()`);
      await waitFor('document.querySelectorAll(".report-rows .row").length === 2');
      await evaluate('document.querySelector(\'.report-head [data-sort-column="2"]\').click()');
      await waitFor('document.querySelector(".report-rows .row")?.firstElementChild.textContent === "B"');
      await evaluate('document.querySelector(\'.report-head [data-sort-column="2"]\').click()');
      await waitFor('document.querySelector(".report-rows .row")?.firstElementChild.textContent === "A"');
      await evaluate('document.querySelector(\'[data-view="detail"]\').click()');
      assert.equal(await evaluate('document.querySelectorAll(".report-head [data-sort-column]").length'), 0);
      await evaluate('document.querySelector(\'[data-view="summary"]\').click()');
      await waitFor('document.querySelector(".report-rows .row")?.firstElementChild.textContent === "A"');
      assert.equal(await evaluate('document.querySelector(\'.report-head [data-sort-column="2"]\').parentElement.getAttribute("aria-sort")'), 'descending');
      await evaluate('document.querySelector(\'.report-head [data-sort-column="2"]\').click()');
      await waitFor('document.querySelector(".report-rows .row")?.firstElementChild.textContent === "A"');
      assert.equal(await evaluate('document.querySelector(\'.report-head [data-sort-column="2"]\').parentElement.getAttribute("aria-sort")'), 'none');
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="copy"]').click();
        document.querySelector('[data-section="typing"]').click();
      })()`);
      await waitFor('document.querySelectorAll(".typing-table tbody tr").length === 2');
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".typing-table tbody tr")[1].querySelectorAll("td")].slice(4).map(x => x.textContent)'), ['0', '2', '2']);
      await evaluate('document.querySelectorAll(".typing-table tbody tr")[1].click()');
      assert.match(await evaluate('document.querySelector(".typing-uses").textContent'), /Ventas \(copia\)/);
    } catch (error) {
      console.error(error);
      result = 1;
    } finally {
      if (fs.existsSync(excelFile)) fs.unlinkSync(excelFile);
      if (fs.existsSync(logicFile)) fs.unlinkSync(logicFile);
      if (fs.existsSync(typingFile)) fs.unlinkSync(typingFile);
      try { fs.rmSync(directory, { recursive: true, force: true }); } catch { /* el worker puede conservar el archivo abierto */ }
      app.exit(result);
    }
  });
});

require('../../src/main');
