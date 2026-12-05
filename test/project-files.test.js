const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Files = require('../src/project-files');
const State = require('../src/project-state');

async function setup(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-files-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'TEMP');
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, 'proyecto'), 'base anterior');
  await State.saveLogics(dir, [], []);
  await State.saveFilters(dir, []);
  return { root, dir };
}

test('no reemplaza el proyecto si hay archivos ajenos o la base sigue en uso', async (t) => {
  const { dir } = await setup(t);
  await fs.writeFile(path.join(dir, 'ajeno'), 'conservar');
  await assert.rejects(Files.replaceProject(dir, null, async () => {}), /ajeno/);
  assert.equal(await fs.readFile(path.join(dir, 'ajeno'), 'utf8'), 'conservar');
  await fs.unlink(path.join(dir, 'ajeno'));
  await fs.writeFile(path.join(dir, 'proyecto-wal'), 'ocupado');
  const operations = [];
  await assert.rejects(Files.replaceProject(dir, null, async ({ type }) => {
    operations.push(type);
  }), /sigue en uso/);
  assert.deepEqual(operations, ['project-close', 'project-close', 'project-open']);
  assert.equal(await fs.readFile(path.join(dir, 'proyecto'), 'utf8'), 'base anterior');
});

test('restaura los archivos anteriores si falla la activación del proyecto', async (t) => {
  const { root, dir } = await setup(t);
  const prepared = path.join(root, 'preparado');
  await fs.mkdir(prepared);
  await fs.writeFile(path.join(prepared, 'proyecto'), 'base nueva');
  await State.saveLogics(prepared, [], []);
  await State.saveFilters(prepared, []);
  let attempts = 0;
  await assert.rejects(Files.replaceProject(dir, prepared, async ({ type }) => {
    if (type !== 'project-open') return;
    attempts++;
    if (attempts === 1) throw new Error('fallo de activación');
    assert.equal(await fs.readFile(path.join(dir, 'proyecto'), 'utf8'), 'base anterior');
  }), /fallo de activación/);
  assert.equal(attempts, 2);
  assert.equal(await fs.readFile(path.join(dir, 'proyecto'), 'utf8'), 'base anterior');
  assert.equal(await fs.readFile(path.join(prepared, 'proyecto'), 'utf8'), 'base nueva');
});

test('conserva una copia recuperable si también falla la restauración', async (t) => {
  const { root, dir } = await setup(t);
  const prepared = path.join(root, 'preparado');
  await fs.mkdir(prepared);
  await fs.writeFile(path.join(prepared, 'proyecto'), 'base nueva');
  await State.saveLogics(prepared, [], []);
  await State.saveFilters(prepared, []);
  let message = '';
  await assert.rejects(Files.replaceProject(dir, prepared, async ({ type }) => {
    if (type === 'project-open') throw new Error('fallo de apertura');
  }), (error) => { message = error.message; return /Copia de recuperación:/.test(message); });
  const backup = message.split('Copia de recuperación: ')[1];
  assert.equal(await fs.readFile(path.join(backup, 'proyecto'), 'utf8'), 'base anterior');
});

test('rechaza un destino dentro del proyecto', async (t) => {
  const { root, dir } = await setup(t);
  await assert.rejects(Files.ensureOutsideProject(dir, path.join(dir, 'exportacion.mhv')), /fuera/);
  await Files.ensureOutsideProject(dir, path.join(root, 'exportacion.mhv'));
});

test('rechaza directorios de proyecto que atraviesan enlaces', async (t) => {
  const { root } = await setup(t);
  const real = path.join(root, 'real');
  await fs.mkdir(real);
  await fs.mkdir(path.join(real, 'proyecto'));
  const link = path.join(root, 'enlace');
  await fs.symlink(real, link, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(Files.assertManagedDirectory(path.join(link, 'proyecto')), /enlaces/);
});
