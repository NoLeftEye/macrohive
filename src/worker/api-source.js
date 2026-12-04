const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
const MAX_BYTES = 100 * 1024 * 1024;
const TIMEOUT_MS = 30_000;

class ApiSourceError extends Error {}

function normalizeConfig(config) {
  const c = config || {};
  const method = String(c.method || 'GET').toUpperCase();
  if (!METHODS.includes(method)) throw new ApiSourceError('El método HTTP no es válido.');
  let url;
  try {
    url = new URL(String(c.url || '').trim());
  } catch {
    throw new ApiSourceError('La URL no es válida.');
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new ApiSourceError('La URL debe usar http o https.');
  const bodyEnabled = !!c.bodyEnabled;
  if (bodyEnabled && method === 'GET') throw new ApiSourceError('El método GET no admite body.');
  return {
    url: url.href,
    method,
    auth: typeof c.auth === 'string' ? c.auth.trim() : '',
    bodyEnabled,
    body: bodyEnabled ? String(c.body ?? '') : '',
    dataPath: typeof c.dataPath === 'string' ? c.dataPath.trim() : '',
  };
}

async function readLimited(res) {
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.length;
    if (size > MAX_BYTES) throw new ApiSourceError('La respuesta supera el límite de 100 MB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function request(config, signal = null) {
  const cfg = normalizeConfig(config);
  const headers = { Accept: 'application/json' };
  if (cfg.auth) headers.Authorization = cfg.auth;
  if (cfg.bodyEnabled && cfg.body.trim()) headers['Content-Type'] = 'application/json';
  const started = Date.now();
  let res;
  try {
    res = await fetch(cfg.url, {
      method: cfg.method,
      headers,
      body: cfg.bodyEnabled && cfg.body.trim() ? cfg.body : undefined,
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timeout = err.name === 'TimeoutError' || err.name === 'AbortError';
    throw new ApiSourceError(timeout ? 'La API no respondió a tiempo (30 s).' : `No se pudo conectar: ${err.cause?.message || err.message}`);
  }
  const text = await readLimited(res);
  return { status: res.status, ok: res.ok, ms: Date.now() - started, text };
}

function parsePath(path) {
  return String(path || '').trim().replace(/^\$\.?/, '').split('.').filter(Boolean);
}

function isRecordArray(v) {
  return Array.isArray(v) && v.length > 0 && v.every((r) => r !== null && typeof r === 'object' && !Array.isArray(r));
}

// Propiedades (hasta 4 niveles) que contienen un arreglo de objetos; '' es la raíz.
function findCandidates(json) {
  const found = [];
  const walk = (value, keys) => {
    if (isRecordArray(value)) { found.push({ path: keys.join('.'), count: value.length }); return; }
    if (keys.length >= 4 || value === null || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [k, v] of Object.entries(value)) walk(v, [...keys, k]);
  };
  walk(json, []);
  return found;
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiSourceError('La respuesta no es JSON válido.');
  }
}

function toSheet(text, dataPath) {
  const json = parseJson(text);
  let data = json;
  for (const key of parsePath(dataPath)) {
    data = data !== null && typeof data === 'object' && Object.hasOwn(data, key) ? data[key] : undefined;
  }
  if (!isRecordArray(data)) {
    const where = parsePath(dataPath).length ? `La propiedad "${parsePath(dataPath).join('.')}"` : 'La respuesta';
    const hint = findCandidates(json).map((c) => c.path || '(raíz)').join(', ');
    throw new ApiSourceError(`${where} debe ser un arreglo JSON no vacío de objetos.${hint ? ` Propiedades disponibles: ${hint}.` : ''}`);
  }
  const headers = [];
  const seen = new Set();
  for (const record of data) {
    for (const key of Object.keys(record)) {
      if (!seen.has(key)) { seen.add(key); headers.push(key); }
    }
  }
  const rows = data.map((record) => headers.map((h) => {
    const v = record[h];
    if (v === undefined || v === null) return null;
    return typeof v === 'object' ? JSON.stringify(v) : v;
  }));
  return { name: 'API', headers, rows };
}

async function fetchApiSheet(config, signal = null) {
  const cfg = normalizeConfig(config);
  const res = await request(cfg, signal);
  if (!res.ok) throw new ApiSourceError(`La API respondió con estado ${res.status}.`);
  return toSheet(res.text, cfg.dataPath);
}

async function testApi(config) {
  const cfg = normalizeConfig(config);
  const res = await request(cfg);
  const result = { status: res.status, ok: res.ok, ms: res.ms };
  if (!res.ok) return { ...result, error: `La API respondió con estado ${res.status}.` };
  let candidates = [];
  try { candidates = findCandidates(JSON.parse(res.text)); } catch { /* se informa abajo */ }
  try {
    const sheet = toSheet(res.text, cfg.dataPath);
    return { ...result, records: sheet.rows.length, columns: sheet.headers, candidates };
  } catch (err) {
    return { ...result, error: err.message, candidates };
  }
}

module.exports = { fetchApiSheet, testApi, normalizeConfig, ApiSourceError };
