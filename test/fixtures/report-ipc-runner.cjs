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
const reportFile = path.join(directory, 'reporte.xlsx');
let cancelSave = false;
let reportSavePath = reportFile;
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
dialog.showSaveDialog = async (_window, options) => cancelSave
  ? { canceled: true }
  : { canceled: false, filePath: options.filters[0].extensions.includes('xlsx') ? reportSavePath : typingFile };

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
      for (let i = 1; i <= 4; i++) workbook.addWorksheet(`Extra ${i}`).addRows([['Valor'], [i]]);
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
      assert.match(await evaluate('document.querySelector(".logic-compatibility").textContent'), /fuente de datos actual/);
      await evaluate('document.querySelector(\'[data-section="reports"]\').click()');
      await evaluate('document.querySelector(\'[data-action="select-report"]\').click()');
      await waitFor('document.querySelector(".report-content").textContent.includes("Abre una fuente de datos")');
      assert.match(await evaluate('document.querySelector(".report-content").textContent'), /Abre una fuente de datos/);
      await evaluate('document.querySelector(\'[data-section="source"]\').click()');
      await waitFor('!document.querySelector("#pick").disabled');
      await evaluate('document.querySelector("#sourceAdd").click(); document.querySelector("#pick").click()');
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]") || !document.querySelector("#error").hidden');
      assert.equal(await evaluate('document.querySelector("#error").hidden'), true,
        await evaluate('document.querySelector("#errorMsg").textContent'));
      await evaluate(`(() => {
        const checks = [...document.querySelectorAll('.source-sheet-list input')];
        checks.slice(0, 5).forEach((input) => { input.checked = true; });
        checks[0].dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('!!document.querySelector("#sheetView")');
      assert.equal(await evaluate('document.querySelector("#sourceInfo .source-detail").textContent'), 'datos.xlsx');
      assert.equal(app.getName(), 'Macrohive');
      assert.equal(win.getTitle(), 'Macrohive');
      assert.deepEqual(await evaluate('[...document.querySelectorAll("#tabs .tab")].map((tab) => tab.textContent)'),
        ['Datos', 'Otra', 'Escala', 'Extra 1', 'Extra 2']);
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
      assert.equal(await evaluate('getComputedStyle(document.querySelector(".typing-warning")).color'),
        await evaluate('getComputedStyle(document.body).color'));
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
      assert.equal(savedTypes.sheets.length, 5);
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
      assert.match(await evaluate('document.querySelector(".logic-compatibility").textContent'),
        /Referencias compatibles con la fuente de datos actual/);
      await evaluate('document.querySelector(\'[data-action="edit-conditions"][data-index="0"]\').click()');
      assert.equal(await evaluate('!!document.querySelector(\'#logic-dialog [data-field="operator"] option[value="~"]\')'), true);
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
      assert.equal(await evaluate('document.querySelector(\'[data-action="toggle-totals"]\').getAttribute("aria-pressed")'), 'false');
      await evaluate('document.querySelector(\'[data-action="toggle-totals"]\').click()');
      await waitFor('document.querySelectorAll(".report-rows .row").length === 3');
      assert.deepEqual(await evaluate('[...document.querySelector(".report-rows .row:last-child").children].map((cell) => cell.textContent)'),
        ['Total general', '3', '35']);
      await evaluate('document.querySelector(\'[data-action="export-report"]\').click()');
      assert.equal(await evaluate('document.querySelector(".report-export-dialog button[type=submit]").disabled'), true);
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".report-export-choice")].map(x => x.value)'), ['exclude']);
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".report-export-table tbody tr:first-child > *")].slice(0, 3).map(x => x.textContent)'),
        ['Ventas', 'Sin grupo', '2']);
      await evaluate(`(() => {
        const choices = document.querySelectorAll('.report-export-choice');
        choices[0].value = 'both';
        choices[0].dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.match(await evaluate('document.querySelector(".report-export-count").textContent'), /4 de 10/);
      cancelSave = true;
      await evaluate('document.querySelector(".report-export-dialog button[type=submit]").click()');
      await waitFor('document.querySelector(".report-export-status").textContent === "Exportación cancelada."');
      assert.equal(fs.existsSync(reportFile), false);
      cancelSave = false;
      await evaluate(`(() => {
        document.querySelector('[data-action="export-report"]').click();
        const choices = document.querySelectorAll('.report-export-choice');
        choices[0].value = 'both';
        choices[0].dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.report-export-dialog button[type=submit]').click();
      })()`);
      await waitFor('document.querySelector(".report-export-status").textContent === "Reporte exportado."');
      const exported = new ExcelJS.Workbook();
      await exported.xlsx.readFile(reportFile);
      assert.deepEqual(exported.worksheets.map((sheet) => sheet.name),
        ['Ventas - Datos - Resumen', 'Ventas - Datos - Detalle', 'Ventas - Otra - Resumen', 'Ventas - Otra - Detalle']);
      assert.deepEqual(exported.worksheets[0].getColumn(1).values.slice(2), ['A', 'B', 'Total general']);
      assert.deepEqual(exported.worksheets[0].getRow(4).values.slice(1), ['Total general', 3, 35]);
      assert.deepEqual(exported.worksheets[1].getSheetValues().slice(1).map((row) => row.slice(1)),
        [['Categoría', 'Importe'], ['A', 10], ['A', 20], ['B', 5]]);
      assert.match(exported.worksheets[2].getCell('A1').value, /no tiene agrupaciones ni medidas/);
      reportSavePath = path.join(directory, 'no-existe', 'reporte.xlsx');
      await evaluate(`(() => {
        document.querySelector('[data-action="export-report"]').click();
        const choice = document.querySelector('.report-export-choice');
        choice.value = 'summary'; choice.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.report-export-dialog button[type=submit]').click();
      })()`);
      await waitFor('!!document.querySelector(".report-export-dialog [role=alert]").textContent');
      assert.equal(await evaluate('document.querySelector(".report-export-dialog").open'), true);
      await evaluate('document.querySelector(".report-export-dialog button[type=button]").click()');
      reportSavePath = reportFile;
      assert.equal(await evaluate(`window.api.exportReport(${staleReport.reportId}, [{sheet: 0, mode: 'summary'}]).then(() => false, () => true)`), true);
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
      await evaluate(`(() => {
        const host = document.createElement('div');
        host.id = 'export-limit-test';
        document.body.append(host);
        const first = { name: 'Primera', id: 'a', folderId: 'f', order: 0,
          groups: [{ sheet: 'Datos', column: 'Categoría' }],
          measures: [{ sheet: 'Datos', operation: 'sum', column: 'Importe' }],
          conditions: [
            { sheet: 'Datos', column: 'Importe', operator: '>=', value: '20', join: 'AND' },
            { sheet: 'Otra', column: 'Estado', operator: '=', value: 'sí', join: 'AND' }
          ] };
        const second = { name: 'Segunda', id: 'b', folderId: null, order: 1, groups: [], measures: [],
          conditions: [{ sheet: 'Datos', column: 'Importe', operator: '=', value: '10', join: 'AND' }] };
        const third = { name: 'Límite', id: 'c', folderId: null, order: 2, groups: [], conditions: [], measures:
          ['Datos', 'Otra', 'Escala', 'Extra 1', 'Extra 2', 'Extra 3'].map((sheet) =>
            ({ sheet, operation: 'count', column: '' })) };
        window.disposeExportLimitTest = mountReports(host, {
          logics: [first, second, third], folders: [{ id: 'f', name: 'Fiscal', order: 0 }],
          selectedReportName: first.name, sheets: [{}]
        });
      })()`);
      await waitFor('!!document.querySelector("#export-limit-test [data-action=export-report]")');
      await evaluate(`(() => {
        document.querySelector('#export-limit-test [data-action="export-report"]').click();
        const choices = document.querySelectorAll('#export-limit-test .report-export-choice');
        choices[0].value = 'both'; choices[1].value = 'detail';
        choices[1].dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.deepEqual(await evaluate('[...document.querySelectorAll("#export-limit-test .report-export-table tbody tr")].map(row => [...row.children].slice(0, 3).map(x => x.textContent))'),
        [['Primera', 'Fiscal', '2'], ['Segunda', 'Sin grupo', '1'], ['Límite', 'Sin grupo', '6']]);
      assert.match(await evaluate('document.querySelector("#export-limit-test .report-export-count").textContent'), /5 de 10/);
      await evaluate('document.querySelector("#export-limit-test .report-export-dialog button[type=submit]").click()');
      await waitFor('document.querySelector("#export-limit-test .report-export-status").textContent === "Reporte exportado."');
      const multiple = new ExcelJS.Workbook();
      await multiple.xlsx.readFile(reportFile);
      assert.deepEqual(multiple.worksheets.map((sheet) => sheet.name),
        ['Primera - Datos - Resumen', 'Primera - Datos - Detalle', 'Primera - Otra - Resumen',
          'Primera - Otra - Detalle', 'Segunda - Datos - Detalle']);
      assert.deepEqual(multiple.worksheets[1].getSheetValues().slice(1).map((row) => row.slice(1)),
        [['Categoría', 'Importe'], ['A', 20]]);
      assert.deepEqual(multiple.worksheets[4].getSheetValues().slice(1).map((row) => row.slice(1)),
        [['Categoría', 'Importe'], ['A', 10]]);
      await evaluate(`(() => {
        document.querySelector('#export-limit-test [data-action="export-report"]').click();
        const choices = document.querySelectorAll('#export-limit-test .report-export-choice');
        choices[0].value = 'both'; choices[2].value = 'summary';
        choices[2].dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.match(await evaluate('document.querySelector("#export-limit-test .report-export-count").textContent'), /10 de 10/);
      assert.equal(await evaluate('document.querySelector("#export-limit-test .report-export-dialog button[type=submit]").disabled'), false);
      await evaluate(`(() => {
        const choice = document.querySelectorAll('#export-limit-test .report-export-choice')[1];
        choice.value = 'summary'; choice.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      assert.equal(await evaluate('document.querySelector("#export-limit-test .report-export-dialog button[type=submit]").disabled'), true);
      assert.match(await evaluate('document.querySelector("#export-limit-test .report-export-dialog [role=alert]").textContent'), /10 hojas/);
      await evaluate('window.disposeExportLimitTest(); document.querySelector("#export-limit-test").remove()');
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
