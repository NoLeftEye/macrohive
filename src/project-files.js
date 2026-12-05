const fs = require('node:fs/promises');
const path = require('node:path');
const { constants } = require('node:fs');
const { createReadStream } = require('node:fs');
const { pipeline } = require('node:stream/promises');
const Archive = require('./project-archive');
const State = require('./project-state');

const DATABASE = 'proyecto';
const MANAGED = [DATABASE, `${DATABASE}-wal`, `${DATABASE}-shm`, State.LOGICS_FILE, State.FILTERS_FILE];
const CONTENT = [DATABASE, State.LOGICS_FILE, State.FILTERS_FILE];
const TEMP_FILES = [...new Set([...MANAGED, ...Archive.FILES])];

async function assertManagedDirectory(dir) {
  const stat = await fs.lstat(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('El directorio del proyecto no es válido.');
  const resolved = path.resolve(dir);
  const actual = await fs.realpath(dir);
  const same = process.platform === 'win32'
    ? resolved.toLowerCase() === actual.toLowerCase()
    : resolved === actual;
  if (!same) throw new Error('El directorio del proyecto no puede atravesar enlaces.');
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (!MANAGED.includes(entry.name) || !entry.isFile() || entry.isSymbolicLink()) {
      throw new Error(`El directorio del proyecto contiene un archivo ajeno o no permitido: ${entry.name}`);
    }
  }
}

async function makeStaging(dir) {
  return fs.mkdtemp(path.join(path.dirname(path.resolve(dir)), '.macrohive-project-'));
}

async function cleanStaging(dir) {
  for (const name of TEMP_FILES) {
    try { await fs.unlink(path.join(dir, name)); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  await fs.rmdir(dir);
}

async function ensureOutsideProject(dir, file) {
  const root = await fs.realpath(dir);
  const parent = await fs.realpath(path.dirname(file));
  const target = path.join(parent, path.basename(file));
  const relative = path.relative(root, target);
  if (!relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))) {
    throw new Error('Selecciona un destino fuera del directorio del proyecto.');
  }
}

async function makeSnapshot(dir, destination, request) {
  await assertManagedDirectory(dir);
  await ensureOutsideProject(dir, destination);
  const state = await State.loadProjectState(dir);
  const stage = await makeStaging(dir);
  let failure;
  try {
    await request({ type: 'project-backup', filePath: path.join(stage, DATABASE) });
    await State.saveLogics(stage, state.logics, state.folders);
    await State.saveFilters(stage, state.filters);
    await fs.writeFile(path.join(stage, 'manifest.json'), JSON.stringify(Archive.MANIFEST), { flag: 'wx' });
    await Archive.createArchive(stage, destination);
  } catch (error) {
    failure = error;
  }
  try { await cleanStaging(stage); } catch (error) {
    if (failure) failure.message += ` No se pudo limpiar ${stage}: ${error.message}`;
    else failure = new Error(`No se pudo limpiar ${stage}: ${error.message}`);
  }
  if (failure) throw failure;
}

async function prepareArchive(dir, file, request) {
  const stage = await makeStaging(dir);
  try {
    await Archive.extractArchive(file, stage);
    await State.loadProjectState(stage);
    await request({ type: 'project-validate', dir: stage });
    return stage;
  } catch (error) {
    try { await cleanStaging(stage); } catch (cleanupError) {
      error.message += ` No se pudo limpiar ${stage}: ${cleanupError.message}`;
    }
    throw error;
  }
}

async function replaceProject(dir, prepared, request) {
  await assertManagedDirectory(dir);
  const backup = await makeStaging(dir);
  const moved = [];
  const installed = [];
  let closed = false;
  let opening = false;
  let restored = false;
  let result;
  try {
    await request({ type: 'project-close' });
    closed = true;
    await assertManagedDirectory(dir);
    const remaining = await fs.readdir(dir);
    if (remaining.includes(`${DATABASE}-wal`) || remaining.includes(`${DATABASE}-shm`)) {
      throw new Error('La base de datos sigue en uso por otra aplicación.');
    }
    for (const name of CONTENT) {
      if (remaining.includes(name)) {
        await fs.rename(path.join(dir, name), path.join(backup, name));
        moved.push(name);
      }
    }
    if (prepared) {
      for (const name of CONTENT) {
        const handle = await fs.open(path.join(dir, name), 'wx');
        installed.push(name);
        await pipeline(createReadStream(path.join(prepared, name)), handle.createWriteStream());
      }
    }
    opening = true;
    const loaded = await request({ type: 'project-open', dir });
    const projectState = await State.loadProjectState(dir);
    result = { sheets: loaded.sheets, sources: loaded.sources, projectState };
  } catch (error) {
    if (closed) {
      try {
        await request({ type: 'project-close' });
        if (moved.length || installed.length || opening) {
          const remaining = await fs.readdir(dir);
          if (remaining.includes(`${DATABASE}-wal`) || remaining.includes(`${DATABASE}-shm`)) {
            throw new Error('La base de datos sigue en uso por otra aplicación.');
          }
          for (const name of installed) await fs.unlink(path.join(dir, name));
          if (!prepared && opening) {
            try { await fs.unlink(path.join(dir, DATABASE)); } catch (unlinkError) {
              if (unlinkError.code !== 'ENOENT') throw unlinkError;
            }
          }
          for (const name of moved) {
            await fs.copyFile(path.join(backup, name), path.join(dir, name), constants.COPYFILE_EXCL);
          }
        }
        await request({ type: 'project-open', dir });
        restored = true;
      } catch (restoreError) {
        throw new Error(`${error.message} No se pudo restaurar el proyecto: ${restoreError.message}. Copia de recuperación: ${backup}`);
      }
    }
    if (!closed || restored) {
      try { await cleanStaging(backup); } catch (cleanupError) {
        error.message += ` No se pudo limpiar ${backup}: ${cleanupError.message}`;
      }
    }
    throw error;
  }
  try { await cleanStaging(backup); } catch (error) {
    result.warning = `El proyecto se abrió, pero no se pudo eliminar la copia temporal ${backup}: ${error.message}`;
  }
  return result;
}

module.exports = { assertManagedDirectory, cleanStaging, ensureOutsideProject, makeSnapshot, prepareArchive, replaceProject };
