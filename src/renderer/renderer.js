const $ = (id) => document.getElementById(id);
const ROW_H = 24;
const IDX_W = 64;
const COL_W = 160;
const BUFFER = 20;
// Los navegadores limitan la altura de un elemento (~33M px); se acota el scroll.
const MAX_H = 30_000_000;

let sheets = [];
let current = 0;
let cache = new Map(); // chunk -> rows
const CHUNK = 200;
let renderToken = 0;

function showError(msg) {
  $('errorMsg').textContent = msg;
  $('error').hidden = false;
}
$('errorOk').onclick = () => { $('error').hidden = true; };

async function openPath(filePath) {
  $('status').textContent = 'Analizando archivo…';
  const res = await window.api.loadExcel(filePath);
  $('status').textContent = '';
  if (!res.ok) return showError(res.message);
  sheets = res.sheets;
  $('fileName').textContent = res.fileName;
  $('topbar').hidden = false;
  $('welcome').hidden = true;
  $('sheetView').hidden = false;
  buildTabs();
  selectSheet(0);
}

window.api.onProgress((p) => {
  $('status').textContent = `Analizando "${p.sheet}": ${p.rows.toLocaleString()} filas…`;
});

$('pick').onclick = async () => {
  const p = await window.api.pickFile();
  if (p) openPath(p);
};

const drop = $('drop');
document.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
document.addEventListener('dragleave', () => drop.classList.remove('over'));
document.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  const f = e.dataTransfer.files[0];
  if (f) openPath(window.api.pathForFile(f));
});

function buildTabs() {
  const tabs = $('tabs');
  tabs.replaceChildren(...sheets.map((s, i) => {
    const t = document.createElement('div');
    t.className = 'tab';
    t.textContent = s.name;
    t.onclick = () => selectSheet(i);
    return t;
  }));
}

function selectSheet(i) {
  current = i;
  cache = new Map();
  [...$('tabs').children].forEach((t, k) => t.classList.toggle('active', k === i));
  const s = sheets[i];
  const width = IDX_W + s.headers.length * COL_W;

  const head = document.createElement('div');
  head.className = 'row';
  head.style.width = width + 'px';
  head.append(cell('#', 'idx'), ...s.headers.map((h) => cell(h)));
  $('head').replaceChildren(head);

  $('spacer').style.height = Math.min(s.rowCount * ROW_H, MAX_H) + 'px';
  $('rows').style.width = width + 'px';
  $('viewport').scrollTop = 0;
  render();
}

function cell(text, cls = '') {
  const d = document.createElement('div');
  d.className = 'cell ' + cls;
  d.textContent = text;
  d.title = text;
  return d;
}

async function getChunk(sheet, n) {
  const key = sheet + ':' + n;
  if (!cache.has(key)) {
    cache.set(key, window.api.getRows(sheet, n * CHUNK, CHUNK));
    if (cache.size > 100) cache.delete(cache.keys().next().value);
  }
  return cache.get(key);
}

async function render() {
  const token = ++renderToken;
  const s = sheets[current];
  const vp = $('viewport');
  const maxScroll = Math.max(1, Math.min(s.rowCount * ROW_H, MAX_H) - vp.clientHeight);
  const totalScroll = Math.max(1, s.rowCount * ROW_H - vp.clientHeight);
  const virtualTop = vp.scrollTop * (totalScroll / maxScroll);
  const first = Math.max(0, Math.floor(virtualTop / ROW_H) - BUFFER);
  const last = Math.min(s.rowCount, Math.ceil((virtualTop + vp.clientHeight) / ROW_H) + BUFFER);
  if (last <= first) { $('rows').replaceChildren(); return; }

  const chunks = [];
  for (let n = Math.floor(first / CHUNK); n <= Math.floor((last - 1) / CHUNK); n++) chunks.push(n);
  const loaded = await Promise.all(chunks.map((n) => getChunk(current, n)));
  if (token !== renderToken) return;

  const frag = document.createDocumentFragment();
  for (let r = first; r < last; r++) {
    const data = loaded[Math.floor(r / CHUNK) - chunks[0]][r % CHUNK];
    if (!data) continue;
    const row = document.createElement('div');
    row.className = 'row';
    row.append(cell(r + 1, 'idx'));
    for (const v of data) {
      row.append(cell(v == null ? '' : v, typeof v === 'number' ? 'num' : ''));
    }
    frag.append(row);
  }
  const rows = $('rows');
  rows.replaceChildren(frag);
  // Alinea la ventana con el scroll real aun cuando se acote la altura total.
  rows.style.transform = `translateY(${vp.scrollTop - (virtualTop - first * ROW_H)}px)`;
  $('head').scrollLeft = vp.scrollLeft;
}

let raf = 0;
$('viewport').addEventListener('scroll', () => {
  $('head').scrollLeft = $('viewport').scrollLeft;
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(render);
});
window.addEventListener('resize', () => sheets.length && render());
