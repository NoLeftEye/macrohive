const { app, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const ExcelJS = require('exceljs');
const Archive = require('../../src/project-archive');
const State = require('../../src/project-state');

const directory = process.env.MACROHIVE_PROJECT_TEST_DIR;
const projectDir = path.join(directory, 'TEMP');
const file = path.join(directory, 'guardado.mhv');
const invalidFile = path.join(directory, 'invalido.mhv');
const legacyFile = path.join(directory, 'anterior.mhv');
app.getAppPath = () => directory;
process.env.MACROHIVE_PROJECT_DIR = projectDir;
let choice = 1;
let saveCanceled = false;
let selected = file;
let calls = 0;
const authorizations = [];
const server = http.createServer((request, response) => {
  calls++;
  authorizations.push(request.headers.authorization);
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify([{ valor: 10 }, { valor: 20 }]));
});
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
dialog.showSaveDialog = async () => ({ canceled: saveCanceled, filePath: saveCanceled ? undefined : file });
dialog.showMessageBox = async () => ({ response: choice });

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
    const click = (id) => evaluate(`document.querySelector('#${id}').click()`);
    let result = 0;
    try {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const url = `http://127.0.0.1:${server.address().port}/datos`;
      await waitFor('!!document.querySelector("#sourceType") && !document.querySelector("#sourceType").disabled');
      await evaluate(`(() => {
        document.querySelector('#sourceAdd').click();
        const type = document.querySelector('#sourceType');
        type.value = 'api'; type.dispatchEvent(new Event('change', { bubbles: true }));
        const url = document.querySelector('#apiUrl'); url.value = ${JSON.stringify(url)};
        const auth = document.querySelector('#apiAuth'); auth.value = 'Bearer prueba';
        auth.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('#apiForm').requestSubmit();
      })()`);
      await waitFor('document.querySelector("#sourceInfo .source-kind")?.textContent === "API"');
      await evaluate(`(() => {
        document.querySelector('.data-filter-add').open = true;
        const form = document.querySelector('.data-filter-form');
        form.elements.column.value = 'valor'; form.elements.operator.value = '>'; form.elements.value.value = '10';
        form.requestSubmit();
      })()`);
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "1 de 2 filas"');
      await evaluate(`document.querySelector('[data-section="logic"]').click(); document.querySelector('[data-action="create"]').click()`);
      await evaluate(`document.querySelector('[data-action="add-measures"]').click()`);
      await evaluate(`document.querySelector('.logic-dialog form').requestSubmit()`);
      await evaluate(`document.querySelector('[data-section="analysis"]').click(); document.querySelector('[data-action="add-analysis"]').click()`);
      await waitFor('!!document.querySelector(".analysis-dialog[open] .analysis-preview svg")');
      await evaluate(`document.querySelector('.analysis-dialog form').requestSubmit()`);
      await waitFor('document.querySelectorAll(".analysis-card").length === 1');
      await click('menu-save-project');
      await waitFor('!document.querySelector("#menu-button").disabled');
      assert.equal(fs.existsSync(file), true);
      const restored = await evaluate('window.api.openProject()');
      assert.equal(restored.projectState.logics[0].analyses[0].name, 'Nuevo análisis');
      assert.deepEqual(restored.projectState.filters[0].filters,
        [{ column: 'valor', operator: '>', value: '10' }]);
      const legacyStage = path.join(directory, 'legacy-stage');
      fs.mkdirSync(legacyStage);
      await Archive.extractArchive(file, legacyStage);
      const legacyStateFile = path.join(legacyStage, State.LOGICS_FILE);
      const legacyState = JSON.parse(fs.readFileSync(legacyStateFile, 'utf8'));
      legacyState.logics[0].name = 'Lógica anterior';
      fs.writeFileSync(legacyStateFile, JSON.stringify(legacyState));
      await Archive.createArchive(legacyStage, legacyFile);

      choice = 0;
      saveCanceled = true;
      await click('menu-new-project');
      await waitFor('!document.querySelector("#menu-button").disabled');
      assert.equal(await evaluate('state.sources.length'), 1);
      saveCanceled = false;
      choice = 1;
      await click('menu-new-project');
      await waitFor('!document.querySelector("#menu-button").disabled && !!document.querySelector("#sourceAdd")');
      assert.equal(await evaluate('state.sources.length'), 0);
      assert.equal(await evaluate('state.logics.length'), 0);

      selected = legacyFile;
      await click('menu-open-project');
      await waitFor('!document.querySelector("#error").hidden');
      assert.match(await evaluate('document.querySelector("#errorMsg").textContent'), /Lógica anterior.*Logica_anterior/s);
      assert.equal(await evaluate('state.logics[0].name'), 'Logica_anterior');
      await evaluate('projectWrites');
      assert.equal(JSON.parse(fs.readFileSync(path.join(projectDir, State.LOGICS_FILE), 'utf8')).logics[0].name, 'Logica_anterior');
      await click('errorOk');
      await click('menu-new-project');
      await waitFor('!document.querySelector("#menu-button").disabled && !!document.querySelector("#sourceAdd")');
      selected = file;
      const beforeOpen = calls;
      await click('menu-open-project');
      await waitFor('!document.querySelector("#menu-button").disabled && !!document.querySelector("#sheetView")');
      assert.equal(calls, beforeOpen);
      assert.equal(await evaluate('state.logics.length'), 1);
      assert.equal(await evaluate('state.logics[0].analyses[0].name'), 'Nuevo análisis');
      await waitFor('document.querySelector("#sumRows .v")?.textContent === "1 de 2 filas"');
      await evaluate(`document.querySelector('[data-action="refresh-api"]').click()`);
      await waitFor('!state.loading && !opening');
      assert.equal(calls, beforeOpen + 1);
      assert.equal(authorizations.at(-1), 'Bearer prueba');

      fs.writeFileSync(invalidFile, 'no es un proyecto');
      selected = invalidFile;
      await click('menu-open-project');
      await waitFor('!document.querySelector("#error").hidden');
      assert.equal(await evaluate('state.sources.length'), 1);
      await click('errorOk');

      const badStage = path.join(directory, 'bad-stage');
      fs.mkdirSync(badStage);
      fs.writeFileSync(path.join(badStage, 'manifest.json'), JSON.stringify(Archive.MANIFEST));
      fs.writeFileSync(path.join(badStage, 'proyecto'), 'no es SQLite');
      await State.saveLogics(badStage, [], []);
      await State.saveFilters(badStage, []);
      await Archive.createArchive(badStage, invalidFile);
      await click('menu-open-project');
      await waitFor('!document.querySelector("#error").hidden');
      assert.equal(await evaluate('state.sources.length'), 1);
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 2)'), [[10], [20]]);
      await click('errorOk');

      fs.writeFileSync(path.join(projectDir, 'ajeno.txt'), 'no borrar');
      await click('menu-new-project');
      await waitFor('!document.querySelector("#error").hidden');
      assert.equal(fs.readFileSync(path.join(projectDir, 'ajeno.txt'), 'utf8'), 'no borrar');
      assert.equal(await evaluate('state.sources.length'), 1);
      fs.unlinkSync(path.join(projectDir, 'ajeno.txt'));
      await click('errorOk');
      await click('menu-new-project');
      await waitFor('!document.querySelector("#menu-button").disabled && !!document.querySelector("#sourceAdd")');

      const excelFile = path.join(directory, 'datos.xlsx');
      const logicFile = path.join(directory, 'logicas-importar.json');
      const excel = new ExcelJS.Workbook();
      excel.addWorksheet('Ventas').addRows([['Categoría', 'Importe'], ['A', 10], ['B', 20]]);
      await excel.xlsx.writeFile(excelFile);
      fs.writeFileSync(logicFile, JSON.stringify({
        format: 'mci-auditor-logic', version: 3, kind: 'document', folders: [],
        logics: ['Primera', 'Segunda'].map((name, order) => ({
          id: `logic-${order}`, folderId: null, order, name,
          groups: [{ sheet: 'Ventas', column: 'Categoría' }],
          measures: [{ sheet: 'Ventas', column: 'Importe', operation: 'sum' }],
          conditions: [],
          analyses: [{ name: `Análisis ${order + 1}`, type: 'bar', sheet: 'Ventas',
            group: 'Categoría', measure: { operation: 'sum', column: 'Importe' } }],
        })),
      }));
      selected = excelFile;
      await evaluate('document.querySelector("#sourceAdd").click(); document.querySelector("#pick").click()');
      await waitFor('!!document.querySelector(".source-sheet-dialog[open]")');
      await evaluate(`(() => {
        const input = document.querySelector('.source-sheet-list input');
        input.checked = true; input.dispatchEvent(new Event('change', { bubbles: true }));
        document.querySelector('.source-sheet-dialog button[type=submit]').click();
      })()`);
      await waitFor('!!document.querySelector("#sheetView")');
      selected = logicFile;
      await evaluate(`document.querySelector('[data-section="logic"]').click(); document.querySelector('[data-action="import"]').click()`);
      await waitFor('state.logics.length === 2');
      await click('menu-save-project');
      await waitFor('!document.querySelector("#menu-button").disabled');
      await click('menu-new-project');
      await waitFor('!document.querySelector("#menu-button").disabled && !!document.querySelector("#sourceAdd")');
      selected = file;
      await click('menu-open-project');
      await waitFor('!document.querySelector("#menu-button").disabled && !!document.querySelector("#sheetView")');
      assert.deepEqual(await evaluate('window.api.getRows(0, 0, 2)'), [['A', 10], ['B', 20]]);
      assert.deepEqual(await evaluate('state.sheets[0].columnTypes'), [null, null]);
      assert.deepEqual(await evaluate('state.logics.map(logic => [logic.name, logic.analyses[0].name])'),
        [['Primera', 'Análisis 1'], ['Segunda', 'Análisis 2']]);
      for (let i = 0; i < 2; i++) {
        const report = await evaluate(`window.api.createReport(state.logics[${i}])`);
        assert.equal(report.sheets.length, 1);
      }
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
