const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { crc32 } = require('node:zlib');
const { randomUUID } = require('node:crypto');
const { ZipArchive } = require('archiver');
const yauzl = require('yauzl');

const FILES = ['manifest.json', 'proyecto', 'logicas.json', 'filtros.json'];
const MAX_DATABASE_BYTES = 8 * 1024 * 1024 * 1024;
const MAX_JSON_BYTES = 10 * 1024 * 1024;
const MANIFEST = { format: 'macrohive-project', version: 1 };

function openZip(file) {
  return new Promise((resolve, reject) => {
    yauzl.open(file, { lazyEntries: true, autoClose: false, validateEntrySizes: true }, (error, zip) =>
      error ? reject(error) : resolve(zip));
  });
}

function streamEntry(zip, entry) {
  return new Promise((resolve, reject) => {
    zip.openReadStream(entry, (error, stream) => error ? reject(error) : resolve(stream));
  });
}

async function createArchive(directory, destination) {
  if (path.extname(destination).toLowerCase() !== '.mhv') throw new Error('El destino debe tener extensión .mhv.');
  for (const name of FILES) {
    const stat = await fsp.lstat(path.join(directory, name));
    if (!stat.isFile() || stat.size > (name === 'proyecto' ? MAX_DATABASE_BYTES : MAX_JSON_BYTES)) {
      throw new Error(`El archivo ${name} no es válido o excede el límite permitido.`);
    }
  }
  const temporary = path.join(path.dirname(destination), `.macrohive-${randomUUID()}.tmp`);
  const archive = new ZipArchive({ zlib: { level: 6 } });
  const output = fs.createWriteStream(temporary, { flags: 'wx' });
  archive.on('warning', (error) => archive.destroy(error));
  let finished;
  try {
    finished = pipeline(archive, output);
    for (const name of FILES) {
      const file = path.join(directory, name);
      archive.file(file, { name });
    }
    await Promise.all([archive.finalize(), finished]);
    await fsp.rename(temporary, destination);
  } catch (error) {
    archive.abort();
    output.destroy();
    if (finished) await finished.catch(() => {});
    try { await fsp.unlink(temporary); } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') error.message += ` No se pudo eliminar el temporal: ${cleanupError.message}`;
    }
    throw error;
  }
}

async function extractArchive(file, directory) {
  if (path.extname(file).toLowerCase() !== '.mhv') throw new Error('Selecciona un archivo .mhv.');
  const zip = await openZip(file);
  const seen = new Set();
  try {
    await new Promise((resolve, reject) => {
      let failed = false;
      const fail = (error) => { if (!failed) { failed = true; reject(error); } };
      zip.on('error', fail);
      zip.on('end', resolve);
      zip.on('entry', async (entry) => {
        try {
          const name = entry.fileName;
          const unixMode = (entry.externalFileAttributes >>> 16) & 0xf000;
          if (!FILES.includes(name) || seen.has(name) || (unixMode !== 0 && unixMode !== 0x8000) ||
              (entry.externalFileAttributes & 0x10) !== 0 ||
              (entry.generalPurposeBitFlag & 1) !== 0 ||
              entry.uncompressedSize > (name === 'proyecto' ? MAX_DATABASE_BYTES : MAX_JSON_BYTES)) {
            throw new Error('El proyecto contiene archivos no permitidos o demasiado grandes.');
          }
          seen.add(name);
          let checksum = 0;
          const verify = new Transform({
            transform(chunk, _encoding, callback) {
              checksum = crc32(chunk, checksum);
              callback(null, chunk);
            },
          });
          const input = await streamEntry(zip, entry);
          await pipeline(input, verify, fs.createWriteStream(path.join(directory, name), { flags: 'wx' }));
          if (checksum !== entry.crc32) throw new Error(`El archivo ${name} está dañado.`);
          zip.readEntry();
        } catch (error) { fail(error); }
      });
      zip.readEntry();
    });
    if (seen.size !== FILES.length) throw new Error('El archivo de proyecto está incompleto.');
    const manifest = JSON.parse(await fsp.readFile(path.join(directory, 'manifest.json'), 'utf8'));
    if (!manifest || manifest.format !== MANIFEST.format || manifest.version !== MANIFEST.version) {
      throw new Error('El formato o la versión del proyecto no son compatibles.');
    }
  } finally {
    zip.close();
  }
}

module.exports = { FILES, MANIFEST, MAX_DATABASE_BYTES, createArchive, extractArchive };
