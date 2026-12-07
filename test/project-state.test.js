const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const ProjectState = require('../src/project-state');

test('recupera lógicas, análisis y filtros y admite un proyecto anterior', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-state-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  assert.deepEqual(await ProjectState.loadProjectState(dir), { logics: [], folders: [], filters: [] });
  const folders = [{ id: 'folder', name: 'Grupo', order: 0 }];
  const logics = [{ id: 'logic', folderId: 'folder', order: 0, name: 'Resumen', groups: [],
    measures: [], conditions: [], analyses: [{ name: 'Gráfica', type: 'bar', sheet: 'Hoja',
      group: null, measure: { operation: 'count', column: '' } }] }];
  const filters = [{ id: 1, filters: [{ column: 'importe', operator: '>', value: '10' }] }];
  await ProjectState.saveLogics(dir, logics, folders);
  await ProjectState.saveFilters(dir, filters);
  assert.deepEqual(await ProjectState.loadProjectState(dir), { logics, folders, filters });
  await ProjectState.saveLogics(dir, [], []);
  assert.deepEqual((await ProjectState.loadProjectState(dir)).logics, []);
});

test('rechaza documentos corruptos y no reemplaza datos válidos al guardar un documento inválido', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-state-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await ProjectState.saveFilters(dir, []);
  await assert.rejects(ProjectState.saveFilters(dir, [{ id: 1, filters: [{ column: 'a', operator: '?', value: '' }] }]));
  assert.deepEqual((await ProjectState.loadProjectState(dir)).filters, []);
  await fs.writeFile(path.join(dir, ProjectState.LOGICS_FILE), '{');
  await assert.rejects(ProjectState.loadProjectState(dir), /logicas\.json/);
});

test('carga y guarda proyectos anteriores con nombres migrados', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-state-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const logics = [{ id: 'a', folderId: null, order: 0, name: 'Lógica anterior',
    groups: [], measures: [], conditions: [] }];
  await fs.writeFile(path.join(dir, ProjectState.LOGICS_FILE), JSON.stringify({
    format: 'macrohive-project-logics', version: 1, logics, folders: [],
  }));
  const state = await ProjectState.loadProjectState(dir);
  assert.equal(state.logics[0].name, 'Logica_anterior');
  assert.deepEqual(state.nameChanges, [{ from: 'Lógica anterior', to: 'Logica_anterior' }]);
  await ProjectState.saveLogics(dir, state.logics, state.folders);
  assert.equal((await ProjectState.loadProjectState(dir)).nameChanges, undefined);
});
