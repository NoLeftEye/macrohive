const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ExcelJS = require('exceljs');

const directory = process.env.MACROHIVE_ANALYSIS_TEST_DIR;
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = path.join(directory, 'TEMP');
const firstFile = path.join(directory, 'primero.xlsx');
const replacementFile = path.join(directory, 'nuevo.xlsx');
const logicFile = path.join(directory, 'logicas.json');
let selectedFile = firstFile;
dialog.showOpenDialog = async (_window, options) => ({
  canceled: false, filePaths: [options.filters[0].extensions.includes('xlsx') ? selectedFile : logicFile],
});
dialog.showSaveDialog = async () => ({ canceled: false, filePath: logicFile });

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
      throw new Error(`Condición no satisfecha: ${condition}; error: ${await evaluate('document.querySelector("#errorMsg").textContent')}`);
    };
    let result = 0;
    try {
      const workbook = new ExcelJS.Workbook();
      workbook.addWorksheet('Datos').addRows([['Categoría', 'Importe'], ['A', 10], ['A', 20], ['B', 5]]);
      workbook.addWorksheet('Escala').addRows([['Categoría'], ...Array.from({ length: 501 }, (_, i) => [`C${i}`])]);
      await workbook.xlsx.writeFile(firstFile);
      const replacement = new ExcelJS.Workbook();
      replacement.addWorksheet('Actualizada').addRows([['Categoría', 'Importe'], ['A', 40], ['B', 50], ['C', 1]]);
      await replacement.xlsx.writeFile(replacementFile);
      fs.writeFileSync(logicFile, JSON.stringify({
        format: 'mci-auditor-logic', version: 3, kind: 'document',
        folders: [{ id: 'f', name: 'Fiscal', order: 0 }],
        logics: [
          { id: 'a', folderId: 'f', order: 0, name: 'Ventas',
            groups: [{ sheet: 'Datos', column: 'Categoría' }],
            measures: [{ sheet: 'Datos', column: 'Importe', operation: 'sum' }],
            conditions: [{ sheet: 'Datos', column: 'Importe', operator: '>=', value: '10', join: 'AND' }] },
          { id: 'b', folderId: null, order: 1, name: 'Extenso',
            groups: [{ sheet: 'Escala', column: 'Categoría' }],
            measures: [{ sheet: 'Escala', column: '', operation: 'count' }], conditions: [],
            analyses: [{ name: 'Demasiados', type: 'bar', sheet: 'Escala', group: 'Categoría',
              measure: { operation: 'count', column: '' } }] },
          { id: 'c', folderId: null, order: 2, name: 'Limite',
            groups: [{ sheet: 'Escala', column: 'Categoría' }],
            measures: [{ sheet: 'Escala', column: '', operation: 'count' }],
            conditions: [{ sheet: 'Escala', column: 'Categoría', operator: '!=', value: 'C500', join: 'AND' }],
            analyses: [{ name: 'Quinientos', type: 'bar', sheet: 'Escala', group: 'Categoría',
              measure: { operation: 'count', column: '' } }] },
        ],
      }));
      await waitFor('!!document.querySelector("#pick") && !document.querySelector("#pick").disabled');
      await evaluate('document.querySelector("#sourceAdd").click(); document.querySelector("#pick").click()');
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
      await evaluate(`(() => {
        const checks = document.querySelectorAll('.source-sheet-list input');
        checks.forEach(input => { input.checked = true; });
        checks[0].dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('!!document.querySelector("#sheetView")');
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="import"]').click();
      })()`);
      await waitFor('document.querySelectorAll(\'[data-action="select"]\').length === 3');
      await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
      await waitFor('document.querySelector(".analysis-card")?.textContent.includes("500 combinaciones")');
      await waitFor('[...document.querySelectorAll(".analysis-card")].some(card => card.textContent.includes("Ver datos (500)"))');
      await evaluate('document.querySelector(\'[data-action="add-analysis"]\').click()');
      await waitFor('!!document.querySelector(".analysis-dialog[open] .analysis-preview svg")');
      await evaluate(`(() => {
        const dialog = document.querySelector('.analysis-dialog');
        const name = dialog.querySelector('[data-field=name]');
        name.value = 'Ingresos'; name.dispatchEvent(new Event('input', { bubbles: true }));
        const type = dialog.querySelector('[data-field=type]');
        type.value = 'pie'; type.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      assert.equal(await evaluate('document.querySelectorAll(".analysis-preview svg circle, .analysis-preview svg path").length'), 1);
      assert.match(await evaluate('document.querySelector(".analysis-preview .analysis-data").textContent'), /A.*30/);
      await evaluate('document.querySelector(".analysis-dialog button[type=submit]").click()');
      await waitFor('document.querySelectorAll(".analysis-card").length === 3 && !!document.querySelector(".analysis-card svg")');
      assert.match(await evaluate('[...document.querySelectorAll(".analysis-card")].find(x => x.querySelector("svg")).textContent'), /Fiscal.*Ventas.*Datos/);
      await evaluate(`runCalculation(() => window.api.addCalculatedColumn(0, 'Calculada', 'Datos.Importe * 2'))`);
      await waitFor('!!document.querySelector("#sheetView")');
      await evaluate('document.querySelector(\'[data-section="source"]\').click()');
      assert.deepEqual(await evaluate(`[...document.querySelectorAll('#sourceRows tr')].map(row =>
        [...row.cells].slice(4, 8).map(cell => Number(cell.textContent)))`), [[1, 1, 1, 1], [2, 0, 2, 0]]);
      assert.equal(await evaluate('document.querySelector(".source-table").getBoundingClientRect().width >= document.querySelector(".source-grid").clientWidth'), true);
      await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
      await waitFor('document.querySelectorAll(".analysis-card").length === 3 && !!document.querySelector(".analysis-card svg")');
      await evaluate(`(() => {
        const filter = document.querySelector('[data-field=filter]');
        filter.value = [...filter.options].find(option => option.textContent === 'Fiscal').value;
        filter.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
      await waitFor('document.querySelectorAll(".analysis-card").length === 1 && !!document.querySelector(".analysis-card svg")');
      assert.match(await evaluate('document.querySelector(".analysis-card .analysis-data").textContent'), /A.*30/);
      await evaluate('document.querySelector(\'[aria-label="Editar Ingresos"]\').click()');
      await waitFor('!!document.querySelector(".analysis-dialog[open] .analysis-preview svg")');
      await evaluate(`(() => {
        const type = document.querySelector('.analysis-dialog[open] [data-field=type]');
        type.value = 'line'; type.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('.analysis-dialog[open] button[type=submit]').click();
      })()`);
      await waitFor('!!document.querySelector(".analysis-card svg polyline")');
      await evaluate(`(() => {
        document.querySelector('[data-section="logic"]').click();
        document.querySelector('[data-action="export-document"]').click();
      })()`);
      await waitFor(`window.api.importLogics().then(text => JSON.parse(text).version === 3 && JSON.parse(text).logics[0].analyses?.[0].type === 'line')`);
      const saved = JSON.parse(fs.readFileSync(logicFile, 'utf8'));
      assert.deepEqual(saved.logics[0].analyses[0], { name: 'Ingresos', type: 'line', sheet: 'Datos', group: 'Categoría',
        measure: { operation: 'sum', column: 'Importe' } });
      await evaluate(`(() => {
        window.confirm = () => true;
        document.querySelector('[data-action="delete-folder"]').click();
        document.querySelector('[data-action="select"][data-index="0"]').click();
        while (document.querySelector('[data-action="delete"]')) document.querySelector('[data-action="delete"]').click();
        document.querySelector('[data-action="import"]').click();
      })()`);
      await waitFor('document.querySelectorAll(\'[data-action="select"]\').length === 3');
      await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
      await waitFor('!!document.querySelector(".analysis-card svg polyline")');
      assert.match(await evaluate('document.querySelector(".analysis-card .analysis-data").textContent'), /A.*30/);
      selectedFile = replacementFile;
      await evaluate('document.querySelector(\'[data-section="source"]\').click()');
      await evaluate('document.querySelector("#sourceRows button").click()');
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
      await evaluate(`(() => {
        const input = document.querySelector('.source-sheet-list input');
        input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('!!document.querySelector("#sheetView")');
      await evaluate('document.querySelector(\'[data-section="analysis"]\').click()');
      await waitFor('!!document.querySelector(".analysis-card svg polyline")');
      assert.match(await evaluate('document.querySelector(".analysis-card .analysis-data").textContent'), /A.*40.*B.*50/);
      assert.doesNotMatch(await evaluate('document.querySelector(".analysis-card .analysis-data").textContent'), /Categoría: C/);
      await evaluate(`(() => {
        window.confirm = () => true;
        document.querySelector('[aria-label="Eliminar Ingresos"]').click();
      })()`);
      assert.equal(await evaluate('!!document.querySelector(\'[aria-label="Eliminar Ingresos"]\')'), false);
    } catch (error) {
      console.error(error);
      result = 1;
    } finally {
      app.exit(result);
    }
  });
});

require('../../src/main');
