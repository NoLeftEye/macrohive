const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { crc32 } = require('node:zlib');
const Archive = require('../src/project-archive');

function zip(entries) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const data = Buffer.from(entry.data || '');
    const crc = entry.crc === undefined ? crc32(data) : entry.crc;
    const size = entry.size === undefined ? data.length : entry.size;
    const method = entry.method || 0;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(20, 4);
    header.writeUInt16LE(method, 8); header.writeUInt32LE(crc, 14);
    header.writeUInt32LE(data.length, 18); header.writeUInt32LE(size, 22); header.writeUInt16LE(name.length, 26);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50, 0); index.writeUInt16LE(20, 4); index.writeUInt16LE(20, 6);
    index.writeUInt16LE(method, 10); index.writeUInt32LE(crc, 16);
    index.writeUInt32LE(data.length, 20); index.writeUInt32LE(size, 24); index.writeUInt16LE(name.length, 28);
    index.writeUInt32LE(offset, 42);
    local.push(header, name, data);
    central.push(index, name);
    offset += header.length + name.length + data.length;
  }
  const index = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(index.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, index, end]);
}

function zip64Database(size) {
  const name = Buffer.from('proyecto');
  const extra = Buffer.alloc(12);
  extra.writeUInt16LE(1, 0); extra.writeUInt16LE(8, 2); extra.writeBigUInt64LE(BigInt(size), 4);
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0); header.writeUInt16LE(45, 4); header.writeUInt16LE(8, 8);
  header.writeUInt32LE(0xffffffff, 22); header.writeUInt16LE(name.length, 26); header.writeUInt16LE(extra.length, 28);
  const index = Buffer.alloc(46);
  index.writeUInt32LE(0x02014b50, 0); index.writeUInt16LE(45, 4); index.writeUInt16LE(45, 6);
  index.writeUInt16LE(8, 10); index.writeUInt32LE(0xffffffff, 24);
  index.writeUInt16LE(name.length, 28); index.writeUInt16LE(extra.length, 30);
  const central = Buffer.concat([index, name, extra]);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12); end.writeUInt32LE(header.length + name.length + extra.length, 16);
  return Buffer.concat([header, name, extra, central, end]);
}

test('comprime y extrae los archivos reconocidos del proyecto', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-archive-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'source');
  const extracted = path.join(dir, 'extracted');
  await fs.mkdir(source);
  await fs.mkdir(extracted);
  for (const name of Archive.FILES) {
    await fs.writeFile(path.join(source, name), name === 'manifest.json'
      ? JSON.stringify(Archive.MANIFEST) : `contenido ${name}`);
  }
  const file = path.join(dir, 'proyecto.mhv');
  await Archive.createArchive(source, file);
  await Archive.extractArchive(file, extracted);
  for (const name of Archive.FILES) {
    assert.deepEqual(await fs.readFile(path.join(extracted, name)), await fs.readFile(path.join(source, name)));
  }
});

test('rechaza archivos que no son ZIP y versiones incompatibles', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-archive-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'source');
  const extracted = path.join(dir, 'extracted');
  await fs.mkdir(source);
  await fs.mkdir(extracted);
  for (const name of Archive.FILES) {
    await fs.writeFile(path.join(source, name), name === 'manifest.json'
      ? JSON.stringify({ ...Archive.MANIFEST, version: 2 }) : name);
  }
  const file = path.join(dir, 'proyecto.mhv');
  await Archive.createArchive(source, file);
  await assert.rejects(Archive.extractArchive(file, extracted), /versión/);
  const invalid = path.join(dir, 'invalido.mhv');
  await fs.writeFile(invalid, 'no es zip');
  await assert.rejects(Archive.extractArchive(invalid, extracted));
});

test('rechaza rutas externas, entradas repetidas, CRC incorrecto y JSON mayor de 10 MB', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-archive-bad-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const cases = [
    { entries: [{ name: '../fuera', data: 'x' }], error: /invalid relative path|no permitidos/i },
    { entries: [{ name: 'proyecto', data: 'x' }, { name: 'proyecto', data: 'y' }], error: /no permitidos/ },
    { entries: [{ name: 'proyecto', data: 'x', crc: 0 }], error: /dañado/ },
    { entries: [{ name: 'logicas.json', method: 8, size: 10 * 1024 * 1024 + 1 }], error: /demasiado grandes/ },
  ];
  for (let i = 0; i < cases.length; i++) {
    const stage = path.join(dir, `stage-${i}`);
    await fs.mkdir(stage);
    const file = path.join(dir, `${i}.mhv`);
    await fs.writeFile(file, zip(cases[i].entries));
    await assert.rejects(Archive.extractArchive(file, stage), cases[i].error);
  }
  await assert.rejects(fs.access(path.join(dir, 'fuera')));
});

test('comprueba el límite de 8 GiB sin extraer la base sobredimensionada', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-archive-size-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'grande.mhv');
  await fs.writeFile(file, zip64Database(Archive.MAX_DATABASE_BYTES + 1));
  await assert.rejects(Archive.extractArchive(file, dir), /demasiado grandes/);
  await assert.rejects(fs.access(path.join(dir, 'proyecto')));
  await fs.writeFile(file, zip64Database(Archive.MAX_DATABASE_BYTES));
  await assert.rejects(Archive.extractArchive(file, dir), (error) => !/demasiado grandes/.test(error.message));
});

test('no reemplaza el destino si no se puede preparar el archivo', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-archive-save-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const destination = path.join(dir, 'existente.mhv');
  await fs.writeFile(destination, 'anterior');
  await assert.rejects(Archive.createArchive(dir, destination));
  assert.equal(await fs.readFile(destination, 'utf8'), 'anterior');
});

test('limpia el temporal y conserva el destino si falla la publicación', async (t) => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'macrohive-archive-publish-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'source');
  const destination = path.join(dir, 'existente.mhv');
  await fs.mkdir(source);
  await fs.mkdir(destination);
  await fs.writeFile(path.join(destination, 'conservar'), 'anterior');
  for (const name of Archive.FILES) {
    await fs.writeFile(path.join(source, name), name === 'manifest.json'
      ? JSON.stringify(Archive.MANIFEST) : name);
  }
  await assert.rejects(Archive.createArchive(source, destination));
  assert.equal(await fs.readFile(path.join(destination, 'conservar'), 'utf8'), 'anterior');
  assert.deepEqual((await fs.readdir(dir)).sort(), ['existente.mhv', 'source']);
});
