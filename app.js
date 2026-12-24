// StockMatch — inventario di fine anno e riconciliazione con l'ERP
const VERSION = '1.0.1';
const DEFAULTS = {
  company: '', title: 'Inventario 2026', primary: '#14283F', accent: '#007F78',
  erp: 'NetSuite', target: 2, currency: 'EUR', status: 'Good', logo: '', blind: false, uncountedZero: true,
  cols: { item: 'Part Number', invnum: 'Serial/Lot', location: 'Location', bin: 'Bin', status: 'Status', qty: 'Quantity' }
};
const COL_LABELS = { item: 'Item', invnum: 'Serial/Lot', location: 'Location', bin: 'Bin', status: 'Status', qty: 'Quantità' };
const KEY = 'stockmatch.settings', MAPKEY = 'stockmatch.mapping.';
const MAX_SHOWN = 200;

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const on = (sel, ev, fn) => { const el = typeof sel === 'string' ? $(sel) : sel; if (el) el.addEventListener(ev, fn); else console.warn('Elemento mancante:', sel); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmtQty = n => (Number(n) || 0).toLocaleString('it-IT', { maximumFractionDigits: 4 });
const fmtSigned = n => (n > 0 ? '+' : '') + fmtQty(n);
const fmtMoney = n => (Number(n) || 0).toLocaleString('it-IT', { style: 'currency', currency: settings.currency || 'EUR' });
const fmtPct = n => (Number(n) || 0).toLocaleString('it-IT', { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtInt = n => (Number(n) || 0).toLocaleString('it-IT');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const stamp = () => new Date().toISOString().slice(0, 10);
const slug = s => String(s || '').replace(/[^\w\-]+/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '');

function showError(msg) { const b = $('#errbar'); if (b) { b.hidden = false; b.textContent = '⚠️ ' + msg; } }
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2800);
}
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ================= STATO ================= */
function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); return { ...DEFAULTS, ...s, cols: { ...DEFAULTS.cols, ...(s.cols || {}) } }; }
  catch { return { ...DEFAULTS, cols: { ...DEFAULTS.cols } }; }
}
let settings = loadSettings();
let erpData = null;
let counts = { entries: [], files: [] };
let pending = null;
let reconCache = null;
let resFilter = 'disc';

const saveSettings = () => localStorage.setItem(KEY, JSON.stringify(settings));
const saveErp = () => (erpData ? DB.set('erp', erpData) : DB.del('erp')).catch(() => toast('Impossibile salvare sul dispositivo'));
const saveCounts = () => DB.set('counts', counts).catch(() => toast('Impossibile salvare sul dispositivo'));
function invalidate() { reconCache = null; }
function getRecon() {
  if (!erpData || !counts.entries.length) return null;
  if (!reconCache) {
    const rows = Recon.reconcile(erpData.rows, counts.entries, { uncountedZero: settings.uncountedZero });
    reconCache = { rows, recap: Recon.recap(rows, settings.target) };
  }
  return reconCache;
}

/* ================= TEMA E IMPOSTAZIONI ================= */
function applySettings() {
  const r = document.documentElement.style;
  r.setProperty('--primary', settings.primary); r.setProperty('--accent', settings.accent);
  document.querySelector('meta[name=theme-color]').content = settings.primary;
  const logo = settings.logo || 'icons/icon-192.png';
  $('#brandLogo').src = logo; $('#logoPreview').src = logo;
  $('#heroMark').src = settings.logo || 'icons/logo-mark.png';
  $('#brandName').textContent = settings.company || 'StockMatch';
  $('#brandSub').textContent = settings.title;
  $('#heroTitle').textContent = settings.title;
  $('#heroErp').textContent = 'ERP: ' + (settings.erp || '—');
  $('#heroCompany').textContent = settings.company
    ? `${settings.company} · target ${String(settings.target).replace('.', ',')}% · ${settings.currency}`
    : 'Configura la tua azienda nelle impostazioni ⚙️';
  $('#exportCols').innerHTML = Object.keys(DEFAULTS.cols).map(k => `<span>${esc(settings.cols[k])}</span>`).join('');
  $('#uncountedZero').checked = settings.uncountedZero;
  $('#appVersion').textContent = VERSION;
}

function fillForm() {
  const f = $('#settingsForm');
  ['company','title','primary','accent','erp','target','currency','status'].forEach(k => f.elements.namedItem(k).value = settings[k]);
  f.elements.namedItem('blind').checked = !!settings.blind;
  $('#colNames').innerHTML = Object.keys(DEFAULTS.cols).map(k =>
    `<label>${esc(COL_LABELS[k])}<input name="col_${k}" value="${esc(settings.cols[k])}" placeholder="${esc(DEFAULTS.cols[k])}"></label>`).join('');
}

on('#settingsForm', 'submit', e => {
  e.preventDefault();
  const f = e.target.elements, v = n => f.namedItem(n);
  let target = parseFloat(String(v('target').value).replace(',', '.'));
  if (!isFinite(target) || target < 0) target = DEFAULTS.target;
  target = Math.min(target, 100);
  const cols = {}; Object.keys(DEFAULTS.cols).forEach(k => cols[k] = ((v('col_' + k) || {}).value || '').trim() || DEFAULTS.cols[k]);
  settings = {
    ...settings, company: v('company').value.trim(), title: v('title').value.trim() || DEFAULTS.title,
    primary: v('primary').value, accent: v('accent').value, erp: v('erp').value.trim() || DEFAULTS.erp,
    target, currency: v('currency').value, status: v('status').value.trim() || DEFAULTS.status,
    blind: v('blind').checked, cols
  };
  saveSettings(); invalidate(); applySettings(); fillForm(); renderAll();
  $('#saveMsg').textContent = 'Impostazioni salvate ✓';
  setTimeout(() => $('#saveMsg').textContent = '', 2500);
});
on('#logoInput', 'change', e => {
  const file = e.target.files[0]; if (!file) return;
  const img = new Image();
  img.onload = () => {
    const s = Math.min(1, 256 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    settings.logo = c.toDataURL('image/png'); saveSettings(); applySettings(); URL.revokeObjectURL(img.src);
  };
  img.onerror = () => toast('Immagine non valida');
  img.src = URL.createObjectURL(file); e.target.value = '';
});
on('#logoReset', 'click', () => { settings.logo = ''; saveSettings(); applySettings(); });
on('#resetAll', 'click', () => {
  if (!confirm('Ripristinare tutte le impostazioni predefinite?')) return;
  settings = { ...DEFAULTS, cols: { ...DEFAULTS.cols } }; localStorage.removeItem(KEY);
  invalidate(); applySettings(); fillForm(); renderAll();
});

/* ================= NAVIGAZIONE ================= */
let currentView = 'home';
function go(view) {
  currentView = view;
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  const nav = view === 'map' ? (pending && pending.kind === 'count' ? 'count' : 'erp') : view;
  $$('.bottombar button').forEach(b => b.classList.toggle('active', b.dataset.go === nav));
  if (view === 'settings') fillForm();
  renderView(view);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderView(v) {
  try {
    if (v === 'erp') renderErp();
    else if (v === 'count') renderCount();
    else if (v === 'results') renderResults();
    else if (v === 'export') renderExport();
    else if (v === 'home') renderHome();
  } catch (err) { console.error(err); showError('Errore nella schermata: ' + err.message); }
}
function renderAll() { renderHome(); if (currentView !== 'home') renderView(currentView); }

/* ================= IMPORT CON ABBINAMENTO COLONNE ================= */
function savedMapping(kind) { try { return JSON.parse(localStorage.getItem(MAPKEY + kind) || 'null'); } catch { return null; } }
const fieldsOf = kind => kind === 'erp' ? ERP.ERP_FIELDS : ERP.COUNT_FIELDS;

async function startImport(kind, files) {
  files = [...(files || [])].filter(Boolean); if (!files.length) return;
  if (kind === 'erp' && erpData && !confirm('Sostituire le giacenze ERP già caricate? I conteggi restano.')) return;
  pending = { kind, queue: files.slice(1) };
  await loadPendingFile(files[0]);
}
async function loadPendingFile(file) {
  try {
    toast('Lettura di ' + file.name + '…');
    const sheets = (await SheetReader.readFile(file)).filter(s => s.rows.length);
    if (!sheets.length) throw new Error('Il file non contiene dati');
    Object.assign(pending, { fileName: file.name, sheets, sheetIdx: 0 });
    setupSheet(0); go('map');
  } catch (err) {
    console.error(err);
    toast((err && err.message) || 'Impossibile leggere il file');
    nextInQueue();
  }
}
function nextInQueue() {
  if (pending && pending.queue && pending.queue.length) { loadPendingFile(pending.queue.shift()); return; }
  const back = pending && pending.kind === 'count' ? 'count' : 'erp';
  pending = null; go(back);
}
const headersOf = () => (pending.sheets[pending.sheetIdx].rows[pending.headerRow] || [])
  .map((h, i) => (h === null || h === undefined || String(h).trim() === '') ? `Colonna ${i + 1}` : String(h).trim());
function setupSheet(idx) {
  pending.sheetIdx = idx;
  pending.headerRow = ERP.findHeaderRow(pending.sheets[idx].rows);
  pending.map = ERP.autoMap(fieldsOf(pending.kind), headersOf(), savedMapping(pending.kind));
  renderMapping();
}
function renderMapping() {
  const sheet = pending.sheets[pending.sheetIdx], fields = fieldsOf(pending.kind);
  $('#mapTitle').textContent = pending.kind === 'erp' ? 'Import giacenze ERP' : 'Import file di conta';
  $('#mapFile').textContent = pending.fileName + (pending.queue.length ? ` (altri ${pending.queue.length} in coda)` : '');
  $('#mapInfo').textContent = `${fmtInt(Math.max(0, sheet.rows.length - pending.headerRow - 1))} righe nel foglio "${sheet.name}"`;
  $('#mapSheet').innerHTML = pending.sheets.map((s, i) => `<option value="${i}" ${i === pending.sheetIdx ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  $('#mapSheet').disabled = pending.sheets.length < 2;
  $('#mapHeader').value = pending.headerRow + 1; $('#mapHeader').max = sheet.rows.length;
  $('#mapValueMode').hidden = pending.kind !== 'erp';
  const headers = headersOf();
  $('#mapFields').innerHTML = fields.map(f => `
    <label><span class="${f.required ? 'req' : ''}">${esc(f.label)}</span>
      <select data-field="${f.key}"><option value="-1">— non presente —</option>
        ${headers.map((h, i) => `<option value="${i}" ${pending.map[f.key] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}
      </select></label>`).join('');
  renderPreview();
}
function renderPreview() {
  const rows = pending.sheets[pending.sheetIdx].rows, fields = fieldsOf(pending.kind).filter(f => pending.map[f.key] >= 0);
  const data = [];
  for (let i = pending.headerRow + 1; i < rows.length && data.length < 5; i++) {
    const r = rows[i] || []; if (r.some(v => v !== null && v !== undefined && v !== '')) data.push(r);
  }
  $('#mapPreview').innerHTML = fields.length
    ? `<thead><tr>${fields.map(f => `<th>${esc(f.label)}</th>`).join('')}</tr></thead>
       <tbody>${data.map(r => `<tr>${fields.map(f => `<td>${esc(r[pending.map[f.key]])}</td>`).join('')}</tr>`).join('')}</tbody>`
    : '<tbody><tr><td>Nessuna colonna abbinata</td></tr></tbody>';
  $('#mapFixedWrap').hidden = pending.map.location >= 0;
  const fixed = $('#mapFixedLoc').value.trim();
  const missing = fieldsOf(pending.kind).filter(f => f.required && pending.map[f.key] < 0 && !(f.key === 'location' && fixed)).map(f => f.label);
  const vals = Object.values(pending.map).filter(v => v >= 0);
  const dup = vals.length !== new Set(vals).size;
  $('#mapWarn').textContent = missing.length ? `Abbina le colonne obbligatorie: ${missing.join(', ')}` : dup ? 'La stessa colonna è abbinata a più campi' : '';
  $('[data-action=confirm-map]').disabled = !!missing.length || dup;
}
on('#mapFields', 'change', e => {
  const s = e.target.closest('select[data-field]'); if (!s || !pending) return;
  pending.map[s.dataset.field] = parseInt(s.value, 10); renderPreview();
});
on('#mapFixedLoc', 'input', () => pending && renderPreview());
on('#mapSheet', 'change', e => pending && setupSheet(parseInt(e.target.value, 10)));
on('#mapHeader', 'change', e => {
  if (!pending) return;
  const max = pending.sheets[pending.sheetIdx].rows.length;
  let v = parseInt(e.target.value, 10); if (!isFinite(v) || v < 1) v = 1; if (v > max) v = max;
  pending.headerRow = v - 1; pending.map = ERP.autoMap(fieldsOf(pending.kind), headersOf(), savedMapping(pending.kind)); renderMapping();
});

async function confirmMapping() {
  if (!pending) return;
  const kind = pending.kind;
  const opts = { valueMode: document.querySelector('input[name=valueMode]:checked').value, fixedLocation: pending.map.location < 0 ? $('#mapFixedLoc').value.trim() : '' };
  const { out, skipped } = ERP.buildRows(pending.sheets[pending.sheetIdx].rows, pending.headerRow, pending.map, opts);
  if (!out.length) { $('#mapWarn').textContent = 'Nessuna riga valida: controlla gli abbinamenti e la riga intestazioni.'; return; }
  const headers = headersOf(), named = {};
  fieldsOf(kind).forEach(f => named[f.key] = pending.map[f.key] >= 0 ? headers[pending.map[f.key]] : null);
  localStorage.setItem(MAPKEY + kind, JSON.stringify(named));
  if (kind === 'erp') {
    erpData = { fileName: pending.fileName, importedAt: new Date().toISOString(), rows: ERP.group(out), rawCount: out.length, skipped, mapping: named, valueMode: opts.valueMode };
    await saveErp();
  } else {
    const id = uid(), ts = new Date().toISOString();
    counts.files.push({ id, name: pending.fileName, importedAt: ts, rows: out.length, skipped: skipped.length });
    out.forEach(r => counts.entries.push({ id: uid(), item: r.item, invnum: r.invnum, location: r.location, bin: r.bin, qty: r.qty,
      operator: r.operator || '', note: '', ts, fileId: id }));
    await saveCounts();
  }
  invalidate();
  toast(`Importate ${fmtInt(out.length)} righe${skipped.length ? `, ${skipped.length} scartate` : ''} ✓`);
  $('#mapFixedLoc').value = '';
  nextInQueue();
}

/* ================= ERP ================= */
function renderErp() {
  $('#erpEmpty').hidden = !!erpData; $('#erpData').hidden = !erpData;
  if (!erpData) return;
  const sum = ERP.summary(erpData.rows);
  $('#erpFileName').textContent = erpData.fileName;
  $('#erpFileDate').textContent = 'Importato il ' + new Date(erpData.importedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' });
  $('#eRows').textContent = fmtInt(sum.rows); $('#eLocs').textContent = sum.locations.length;
  $('#eQty').textContent = fmtQty(sum.qty); $('#eVal').textContent = fmtMoney(sum.value);
  const notes = [];
  if (erpData.rawCount > erpData.rows.length) notes.push(`${fmtInt(erpData.rawCount)} righe del file raggruppate in ${fmtInt(erpData.rows.length)} chiavi (Item + Serial/Lot + Location + Bin, status sommati).`);
  if (erpData.skipped.length) notes.push(`${erpData.skipped.length} ${erpData.skipped.length === 1 ? 'riga scartata' : 'righe scartate'} (es. riga ${erpData.skipped[0].row}: ${erpData.skipped[0].reason}).`);
  if (!erpData.mapping.value) notes.push('Colonna Valore non presente: i valori economici saranno a zero.');
  $('#erpNote').textContent = notes.join(' ');
  $('#erpLocTable').innerHTML = `<thead><tr><th>Location</th><th class="num">Righe</th><th class="num">Pezzi</th><th class="num">Valore</th></tr></thead><tbody>
    ${sum.locations.map(l => `<tr><td>${esc(l.location)}</td><td class="num">${fmtInt(l.rows)}</td><td class="num">${fmtQty(l.qty)}</td><td class="num">${fmtMoney(l.value)}</td></tr>`).join('')}
    <tr class="total"><td>Totale</td><td class="num">${fmtInt(sum.rows)}</td><td class="num">${fmtQty(sum.qty)}</td><td class="num">${fmtMoney(sum.value)}</td></tr></tbody>`;
  fillLocSelect('#erpLocFilter', sum.locations.map(l => l.location));
  renderErpTable();
}
function fillLocSelect(sel, locs) {
  const el = $(sel), cur = el.value;
  el.innerHTML = `<option value="">Tutte le location</option>` + locs.map(l => `<option ${l === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
}
function renderErpTable() {
  if (!erpData) return;
  const q = $('#erpSearch').value.trim().toUpperCase(), loc = $('#erpLocFilter').value;
  const list = erpData.rows.filter(r => (!loc || r.location === loc) && (!q || r.key.includes(q)));
  $('#erpTable').innerHTML = `<thead><tr><th>Item</th><th>Serial/Lot</th><th>Location</th><th>Bin</th><th>Status</th><th class="num">Qtà</th><th class="num">Valore</th></tr></thead><tbody>
    ${list.slice(0, MAX_SHOWN).map(r => `<tr><td>${esc(r.item)}</td><td>${esc(r.invnum)}</td><td>${esc(r.location)}</td><td>${esc(r.bin)}</td>
      <td>${r.statuses.map(s => `<span class="chip">${esc(s)}</span>`).join('')}</td><td class="num">${fmtQty(r.qty)}</td><td class="num">${fmtMoney(r.value)}</td></tr>`).join('')
      || '<tr><td colspan="7">Nessun risultato</td></tr>'}</tbody>`;
  $('#erpCountTxt').textContent = list.length > MAX_SHOWN ? `Mostrate ${MAX_SHOWN} di ${fmtInt(list.length)} righe: usa la ricerca per restringere.` : `${fmtInt(list.length)} righe`;
}
on('#erpSearch', 'input', renderErpTable);
on('#erpLocFilter', 'change', renderErpTable);

/* ================= CONTA FISICA ================= */
function allLocations() {
  const s = new Set(); (erpData ? erpData.rows : []).forEach(r => s.add(r.location)); counts.entries.forEach(e => s.add(e.location));
  return [...s].filter(Boolean).sort((a, b) => a.localeCompare(b));
}
const countedByKey = () => Recon.groupCounts(counts.entries);
const ef = name => $('#entryForm').elements.namedItem(name);

function renderCount() {
  const g = countedByKey();
  let qty = 0; g.forEach(x => qty += x.qty);
  $('#cKeys').textContent = fmtInt(g.size); $('#cQty').textContent = fmtQty(qty); $('#cEntries').textContent = fmtInt(counts.entries.length);
  $('#cPct').textContent = erpData && erpData.rows.length ? fmtPct(erpData.rows.filter(r => g.has(r.key)).length / erpData.rows.length) : '–';
  $('#locList').innerHTML = allLocations().map(l => `<option value="${esc(l)}">`).join('');
  fillLocSelect('#countLocFilter', [...new Set(counts.entries.map(e => e.location))].sort((a, b) => a.localeCompare(b)));
  $('#countFilesWrap').hidden = !counts.files.length;
  $('#countFiles').innerHTML = counts.files.map(f => `<div class="file-strip"><div><b>${esc(f.name)}</b>
    <span class="muted">${fmtInt(f.rows)} righe · ${new Date(f.importedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
    <button class="btn btn-danger btn-sm" type="button" data-action="delete-file" data-id="${f.id}">Rimuovi</button></div>`).join('');
  updateEntryHelpers();
  renderCountTable();
}
function renderCountTable() {
  const q = $('#countSearch').value.trim().toUpperCase(), loc = $('#countLocFilter').value;
  const list = counts.entries.filter(e => (!loc || e.location === loc) &&
    (!q || [e.item, e.invnum, e.bin, e.operator, e.note].join('|').toUpperCase().includes(q))).slice().reverse();
  const files = Object.fromEntries(counts.files.map(f => [f.id, f.name]));
  $('#countTable').innerHTML = `<thead><tr><th>Item</th><th>Serial/Lot</th><th>Location</th><th>Bin</th><th class="num">Qtà</th><th>Operatore</th><th>Origine</th><th></th></tr></thead><tbody>
    ${list.slice(0, MAX_SHOWN).map(e => `<tr><td>${esc(e.item)}</td><td>${esc(e.invnum)}</td><td>${esc(e.location)}</td><td>${esc(e.bin)}</td>
      <td class="num">${fmtQty(e.qty)}</td><td>${esc(e.operator)}</td><td>${e.fileId ? esc(files[e.fileId] || 'File') : 'Manuale' + (e.note ? ' · ' + esc(e.note) : '')}</td>
      <td><button class="del" type="button" data-action="delete-entry" data-id="${e.id}" aria-label="Elimina registrazione">✕</button></td></tr>`).join('')
      || '<tr><td colspan="8">Nessuna registrazione</td></tr>'}</tbody>`;
  $('#countTxt').textContent = list.length > MAX_SHOWN ? `Mostrate le ultime ${MAX_SHOWN} di ${fmtInt(list.length)} registrazioni.` : `${fmtInt(list.length)} registrazioni`;
}
on('#countSearch', 'input', renderCountTable);
on('#countLocFilter', 'change', renderCountTable);

function updateEntryHelpers() {
  const loc = ef('location').value.trim().toUpperCase(), bin = ef('bin').value.trim().toUpperCase();
  const erpRows = erpData ? erpData.rows : [];
  const inLoc = erpRows.filter(r => r.location.toUpperCase() === loc);
  $('#binList').innerHTML = [...new Set(inLoc.map(r => r.bin).filter(Boolean))].sort().slice(0, 500).map(b => `<option value="${esc(b)}">`).join('');
  const items = (inLoc.length ? inLoc : erpRows).filter(r => !bin || r.bin.toUpperCase() === bin);
  $('#itemList').innerHTML = [...new Set(items.map(r => r.item))].slice(0, 500).map(i => `<option value="${esc(i)}">`).join('');
  const box = $('#expected');
  const exp = loc && bin ? inLoc.filter(r => r.bin.toUpperCase() === bin) : [];
  if (!exp.length) { box.hidden = true; box.innerHTML = ''; return; }
  const g = countedByKey();
  box.hidden = false;
  box.innerHTML = `<b>Attesi in questo bin (${exp.length})</b>` + exp.slice(0, 100).map(r => {
    const c = g.get(r.key);
    const right = (c ? `contati ${fmtQty(c.qty)}` : 'da contare') + (settings.blind ? '' : ` · ERP ${fmtQty(r.qty)}`);
    return `<button type="button" class="exp-item ${c ? 'done' : ''}" data-action="pick-expected" data-key="${esc(r.key)}">
      <span>${esc(r.item)}${r.invnum ? ' · ' + esc(r.invnum) : ''}</span><em>${right}</em></button>`;
  }).join('');
}
on('#entryForm', 'input', e => { if (['location', 'bin'].includes(e.target.name)) updateEntryHelpers(); });

on('#entryForm', 'submit', async e => {
  e.preventDefault();
  const item = ef('itemCode').value.trim(), location = ef('location').value.trim(), qty = ERP.toNumber(ef('qty').value);
  if (!location || !item) { $('#entryWarn').textContent = 'Location e Item sono obbligatori.'; return; }
  if (qty === null || qty < 0) { $('#entryWarn').textContent = 'Inserisci una quantità valida (0 o maggiore, anche decimale).'; return; }
  $('#entryWarn').textContent = '';
  const entry = { id: uid(), item, invnum: ef('invnum').value.trim(), location, bin: ef('bin').value.trim(), qty,
    operator: ef('operator').value.trim(), note: ef('note').value.trim(), ts: new Date().toISOString(), fileId: null };
  const prev = countedByKey().get(ERP.keyOf(entry.item, entry.invnum, entry.location, entry.bin));
  if (prev && !confirm(`Questo articolo è già stato contato (${fmtQty(prev.qty)}). La nuova quantità verrà SOMMATA. Continuare?`)) return;
  counts.entries.push(entry);
  localStorage.setItem('stockmatch.operator', entry.operator);
  await saveCounts(); invalidate();
  ['itemCode', 'invnum', 'qty', 'note'].forEach(n => ef(n).value = '');
  toast(`Registrato ${item}: ${fmtQty(qty)} ✓`);
  renderCount(); renderHome(); ef('itemCode').focus();
});

/* ================= RICONCILIAZIONE ================= */
const ESITO_CLASS = { OK: 'ok', Differenza: 'warn', Mancante: 'bad', Eccedenza: 'info', 'Non contato': 'lock' };
function renderResults() {
  const rc = getRecon();
  $('#resEmpty').hidden = !!rc; $('#resData').hidden = !rc;
  if (!rc) { $('#resEmptyTxt').textContent = !erpData ? 'Carica prima le giacenze ERP.' : 'Registra o importa almeno un conteggio.'; return; }
  const t = rc.recap.total;
  $('#rValErp').textContent = fmtMoney(t.valErp); $('#rValFis').textContent = fmtMoney(t.valFis);
  $('#rAbs').textContent = fmtMoney(t.absVal);
  $('#rPct').textContent = fmtPct(t.pct); $('#rPct').className = t.ok ? 'ok' : 'bad';
  const n = { all: rc.rows.length, disc: 0, Differenza: 0, Mancante: 0, Eccedenza: 0, OK: 0, 'Non contato': 0 };
  rc.rows.forEach(r => { n[r.esito]++; if (r.diff !== 0) n.disc++; });
  const chips = [['disc', 'Discrepanze'], ['Differenza', 'Differenze'], ['Mancante', 'Mancanti'], ['Eccedenza', 'Eccedenze'], ['OK', 'OK'], ['all', 'Tutte']];
  if (!settings.uncountedZero) chips.splice(5, 0, ['Non contato', 'Non contati']);
  $('#resChips').innerHTML = chips.map(([k, l]) => `<button type="button" data-filter="${k}" class="${resFilter === k ? 'active' : ''}">${l} (${fmtInt(n[k])})</button>`).join('');
  fillLocSelect('#resLocFilter', rc.recap.list.map(l => l.location));
  renderResTable(); renderRecap();
}
function renderResTable() {
  const rc = getRecon(); if (!rc) return;
  const q = $('#resSearch').value.trim().toUpperCase(), loc = $('#resLocFilter').value;
  const list = rc.rows.filter(r => (resFilter === 'all' || (resFilter === 'disc' ? r.diff !== 0 : r.esito === resFilter))
    && (!loc || r.location === loc) && (!q || r.key.includes(q)));
  $('#resTable').innerHTML = `<thead><tr><th>Esito</th><th>Item</th><th>Serial/Lot</th><th>Location</th><th>Bin</th><th class="num">ERP</th><th class="num">Fisico</th><th class="num">Diff.</th><th class="num">Diff. valore</th></tr></thead><tbody>
    ${list.slice(0, MAX_SHOWN).map(r => `<tr><td><span class="badge ${ESITO_CLASS[r.esito]}">${r.esito}</span></td><td>${esc(r.item)}</td><td>${esc(r.invnum)}</td>
      <td>${esc(r.location)}</td><td>${esc(r.bin)}</td><td class="num">${fmtQty(r.qtyErp)}</td><td class="num">${fmtQty(r.qtyFis)}</td>
      <td class="num ${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}">${fmtSigned(r.diff)}</td>
      <td class="num ${r.diffVal > 0 ? 'pos' : r.diffVal < 0 ? 'neg' : ''}">${fmtMoney(r.diffVal)}${r.noValue && r.diff ? ' ⚠️' : ''}</td></tr>`).join('')
      || '<tr><td colspan="9">Nessuna riga</td></tr>'}</tbody>`;
  const nv = list.filter(r => r.noValue && r.diff).length;
  $('#resTxt').textContent = (list.length > MAX_SHOWN ? `Mostrate ${MAX_SHOWN} di ${fmtInt(list.length)} righe, ordinate per differenza di valore.` : `${fmtInt(list.length)} righe, ordinate per differenza di valore.`)
    + (nv ? ` ⚠️ ${nv} articoli senza valore unitario in ERP: valorizzati a zero.` : '');
}
on('#resSearch', 'input', renderResTable);
on('#resLocFilter', 'change', renderResTable);
on('#uncountedZero', 'change', e => { settings.uncountedZero = e.target.checked; saveSettings(); invalidate(); if (resFilter === 'Non contato') resFilter = 'disc'; renderResults(); renderHome(); });

function renderRecap() {
  const rc = getRecon(); if (!rc) return;
  const row = (o, cls = '') => `<tr class="${cls}"><td>${esc(o.location)}</td>
    <td class="num">${fmtQty(o.qtyErp)}</td><td class="num">${fmtQty(o.qtyFis)}</td><td class="num ${o.diffQty > 0 ? 'pos' : o.diffQty < 0 ? 'neg' : ''}">${fmtSigned(o.diffQty)}</td>
    <td class="num">${fmtMoney(o.valErp)}</td><td class="num">${fmtMoney(o.valFis)}</td><td class="num ${o.diffVal > 0 ? 'pos' : o.diffVal < 0 ? 'neg' : ''}">${fmtMoney(o.diffVal)}</td>
    <td class="num">${fmtMoney(o.absVal)}</td><td class="num">${fmtPct(o.pct)}</td><td class="num">${fmtPct(o.target)}</td>
    <td><span class="badge ${o.ok ? 'ok' : 'bad'}">${o.esito}</span></td><td class="num">${fmtInt(o.keys)}</td><td class="num">${fmtInt(o.disc)}</td></tr>`;
  $('#recapTable').innerHTML = `<thead><tr><th></th><th class="grp" colspan="3">PCS</th><th class="grp" colspan="3">VALUE</th><th class="grp" colspan="4">TARGETS</th><th class="grp" colspan="2">CONTROLS</th></tr>
    <tr><th>Location</th><th class="num">ERP</th><th class="num">Fisico</th><th class="num">Diff.</th><th class="num">ERP</th><th class="num">Fisico</th><th class="num">Diff.</th>
    <th class="num">Diff. assolute</th><th class="num">% assoluta</th><th class="num">Target</th><th>Esito</th><th class="num">Chiavi</th><th class="num">Discrepanze</th></tr></thead>
    <tbody>${rc.recap.list.map(o => row(o)).join('')}${row(rc.recap.total, 'total')}</tbody>`;
  $('#locCards').innerHTML = rc.recap.list.map(o => {
    const w = Math.min(100, o.target ? (o.pct / o.target) * 50 : (o.pct ? 100 : 0));
    return `<div class="loc-card"><header><b>${esc(o.location)}</b><span class="badge ${o.ok ? 'ok' : 'bad'}">${o.esito}</span></header>
      <div class="bar"><i class="${o.ok ? 'ok' : 'bad'}" style="width:${w.toFixed(1)}%"></i></div>
      <small>${fmtPct(o.pct)} su target ${fmtPct(o.target)} · ${fmtInt(o.disc)} discrepanze su ${fmtInt(o.keys)} chiavi · diff. assolute ${fmtMoney(o.absVal)}</small></div>`;
  }).join('');
}

/* ================= EXPORT ================= */
function adjustRows() {
  const rc = getRecon(); if (!rc) return [];
  return rc.rows.filter(r => r.diff !== 0).sort((a, b) => a.location.localeCompare(b.location) || a.bin.localeCompare(b.bin) || a.item.localeCompare(b.item));
}
const adjustLine = r => [r.item, r.invnum, r.location, r.bin, settings.status, r.diff];
const adjustHeader = () => Object.keys(DEFAULTS.cols).map(k => settings.cols[k]);

function renderExport() {
  const rows = adjustRows();
  $('#expEmpty').hidden = rows.length > 0; $('#expData').hidden = !rows.length;
  if (!rows.length) return;
  const pos = rows.filter(r => r.diff > 0), neg = rows.filter(r => r.diff < 0);
  $('#xPos').textContent = fmtInt(pos.length); $('#xNeg').textContent = fmtInt(neg.length);
  $('#xPosQ').textContent = fmtSigned(pos.reduce((s, r) => s + r.diff, 0)); $('#xNegQ').textContent = fmtQty(neg.reduce((s, r) => s + r.diff, 0));
  const unc = getRecon().rows.filter(r => !r.counted).length;
  $('#expNote').textContent = (settings.uncountedZero && unc ? `Attenzione: ${fmtInt(unc)} righe ERP non contate sono considerate a zero e generano adjust negativi. Disattiva l'opzione nel Confronto se la conta non è conclusa. ` : '')
    + `Status impostato su "${settings.status}" per tutte le righe.`;
  const h = adjustHeader();
  $('#expPreview').innerHTML = `<thead><tr>${h.map((c, i) => `<th class="${i === 5 ? 'num' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>
    ${rows.slice(0, 50).map(r => { const l = adjustLine(r); return `<tr>${l.slice(0, 5).map(v => `<td>${esc(v)}</td>`).join('')}<td class="num ${r.diff > 0 ? 'pos' : 'neg'}">${fmtSigned(r.diff)}</td></tr>`; }).join('')}</tbody>`;
  $('#expTxt').textContent = rows.length > 50 ? `Anteprima delle prime 50 di ${fmtInt(rows.length)} righe.` : `${fmtInt(rows.length)} righe.`;
}

async function exportAdjust() {
  const rows = adjustRows(); if (!rows.length) return;
  const split = document.querySelector('input[name=expSplit]:checked').value;
  const fmt = document.querySelector('input[name=expFmt]:checked').value;
  const base = `Adjust_${slug(settings.company) || 'StockMatch'}_${stamp()}`;
  const make = async (list, name) => {
    const data = [adjustHeader(), ...list.map(adjustLine)];
    if (fmt === 'csv') download(SheetWriter.writeCsv(data), name + '.csv');
    else download(await SheetWriter.writeXlsx([{ name: 'Adjust', rows: data, widths: [22, 20, 26, 14, 12, 12] }]), name + '.xlsx');
  };
  if (split === 'one') await make(rows, base);
  else {
    const pos = rows.filter(r => r.diff > 0), neg = rows.filter(r => r.diff < 0);
    if (pos.length) await make(pos, base + '_Positivi');
    if (neg.length) setTimeout(() => make(neg, base + '_Negativi'), 800);
  }
  toast('File adjust generato ✓');
}

async function exportReport() {
  const rc = getRecon(); if (!rc) return;
  const p = v => Math.round(v * 10000) / 10000;
  const rec = [['Esito', 'Item', 'Serial/Lot', 'Location', 'Bin', 'Status ERP', 'Qtà ERP', 'Qtà fisica', 'Differenza', 'Valore unitario', 'Valore ERP', 'Valore fisico', 'Differenza valore', 'Differenza valore assoluta'],
    ...rc.rows.map(r => [r.esito, r.item, r.invnum, r.location, r.bin, r.statuses.join(' + '), r.qtyErp, r.qtyFis, r.diff, p(r.unit), r.valErp, r.valFis, r.diffVal, r.absVal])];
  const recap = [['LocationFinale', 'PezziERP', 'PezziFisici', 'DifferenzaPezzi', 'ValoreERP', 'ValoreFisico', 'DifferenzaValore', 'ValoreDifferenzeAssolute', 'PercentualeAssoluta', 'TargetOPS', 'EsitoTarget', 'NumeroChiavi', 'NumeroDiscrepanze'],
    ...[...rc.recap.list, rc.recap.total].map(o => [o.location, o.qtyErp, o.qtyFis, o.diffQty, o.valErp, o.valFis, o.diffVal, o.absVal, p(o.pct), o.target, o.esito, o.keys, o.disc])];
  const files = Object.fromEntries(counts.files.map(f => [f.id, f.name]));
  const cnt = [['Item', 'Serial/Lot', 'Location', 'Bin', 'Quantità', 'Operatore', 'Nota', 'Origine', 'Data'],
    ...counts.entries.map(e => [e.item, e.invnum, e.location, e.bin, e.qty, e.operator, e.note, e.fileId ? (files[e.fileId] || 'File') : 'Manuale', e.ts.replace('T', ' ').slice(0, 16)])];
  const erp = [['Item', 'Serial/Lot', 'Location', 'Bin', 'Status', 'Quantità', 'Valore'],
    ...erpData.rows.map(r => [r.item, r.invnum, r.location, r.bin, r.statuses.join(' + '), r.qty, r.value])];
  const blob = await SheetWriter.writeXlsx([
    { name: 'Riconciliazione', rows: rec, widths: [12, 20, 18, 24, 12, 16, 10, 10, 10, 12, 12, 12, 14, 14] },
    { name: 'Recap_Location', rows: recap, widths: [26, 12, 12, 14, 14, 14, 16, 18, 16, 10, 14, 12, 16] },
    { name: 'Conteggi', rows: cnt, widths: [20, 18, 24, 12, 10, 16, 20, 22, 16] },
    { name: 'Giacenze_ERP', rows: erp, widths: [20, 18, 24, 12, 18, 10, 12] }]);
  download(blob, `Report_${slug(settings.title) || 'Inventario'}_${stamp()}.xlsx`);
  toast('Report generato ✓');
}

async function exportTemplate() {
  const blind = !!settings.blind;
  const rows = [['Location', 'Bin', 'Item', 'Serial/Lot', ...(blind ? [] : ['Quantità ERP']), 'Quantità contata', 'Operatore']];
  (erpData ? erpData.rows.slice().sort((a, b) => a.location.localeCompare(b.location) || a.bin.localeCompare(b.bin) || a.item.localeCompare(b.item)) : [])
    .forEach(r => rows.push([r.location, r.bin, r.item, r.invnum, ...(blind ? [] : [r.qty]), '', '']));
  download(await SheetWriter.writeXlsx([{ name: 'Conta', rows, widths: [24, 12, 20, 18, ...(blind ? [] : [12]), 16, 16] }]), `Modello_conta_${stamp()}.xlsx`);
  toast(erpData ? 'Modello con le righe ERP generato ✓' : 'Modello vuoto generato ✓');
}

/* ================= HOME ================= */
function setStep(n, cls, label, text) {
  const b = $('#s' + n + 'b'); b.className = 'badge ' + cls; b.textContent = label;
  if (text) $('#s' + n + 't').textContent = text;
}
function renderHome() {
  const g = countedByKey(), rc = getRecon();
  $('#kErp').textContent = erpData ? fmtInt(erpData.rows.length) : '0';
  $('#kCount').textContent = fmtInt(g.size);
  const disc = rc ? rc.rows.filter(r => r.diff !== 0).length : 0;
  $('#kDiff').textContent = rc ? fmtInt(disc) : '–';
  const kt = $('#kTarget');
  kt.textContent = rc ? rc.recap.total.esito.replace(' TARGET', '') + ' · ' + fmtPct(rc.recap.total.pct) : '–';
  kt.className = rc ? (rc.recap.total.ok ? 'ok' : 'bad') : '';
  const hp = $('#homeProgress');
  if (erpData && erpData.rows.length) {
    const pct = erpData.rows.filter(r => g.has(r.key)).length / erpData.rows.length;
    hp.hidden = false; $('#homePct').textContent = fmtPct(pct); $('#homeBar').style.width = (pct * 100).toFixed(1) + '%';
  } else hp.hidden = true;
  setStep(1, erpData ? 'done' : 'todo', erpData ? 'Completato' : 'Da fare', erpData ? erpData.fileName : "Importa l'export Excel del gestionale");
  setStep(2, g.size ? 'done' : 'todo', g.size ? 'In corso' : 'Da fare', g.size ? `${fmtInt(g.size)} righe contate` : 'Registra o importa i conteggi');
  setStep(3, rc ? (rc.recap.total.ok ? 'ok' : 'bad') : 'lock', rc ? rc.recap.total.esito : 'In attesa', rc ? `${fmtInt(disc)} discrepanze` : 'Differenze e riepilogo per location');
  setStep(4, disc ? 'done' : 'lock', disc ? 'Pronto' : 'In attesa', disc ? `${fmtInt(disc)} righe di adjust` : "File di import per l'ERP");
}

/* ================= BACKUP ================= */
function backup() {
  const data = { app: 'StockMatch', version: VERSION, exportedAt: new Date().toISOString(), settings, erp: erpData, counts,
    mapping: { erp: savedMapping('erp'), count: savedMapping('count') } };
  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `Backup_StockMatch_${slug(settings.company) || 'dati'}_${stamp()}.json`);
}
async function restore(file) {
  try {
    const d = JSON.parse(await file.text());
    if (d.app !== 'StockMatch') throw new Error();
    if (!confirm('Il backup sostituirà impostazioni, giacenze e conteggi attuali. Continuare?')) return;
    settings = { ...DEFAULTS, ...d.settings, cols: { ...DEFAULTS.cols, ...((d.settings || {}).cols || {}) } }; saveSettings();
    erpData = d.erp || null; counts = d.counts || { entries: [], files: [] };
    if (d.mapping) ['erp', 'count'].forEach(k => d.mapping[k] && localStorage.setItem(MAPKEY + k, JSON.stringify(d.mapping[k])));
    await saveErp(); await saveCounts(); invalidate(); applySettings(); fillForm(); renderAll();
    toast('Backup ripristinato ✓');
  } catch { toast('File di backup non valido'); }
}

/* ================= AZIONI ================= */
on('#erpFile', 'change', e => { const f = [...e.target.files]; e.target.value = ''; startImport('erp', f); });
on('#countFile', 'change', e => { const f = [...e.target.files]; e.target.value = ''; startImport('count', f); });
on('#backupFile', 'change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); });

async function handleAction(a) {
  switch (a.dataset.action) {
    case 'cancel-map': if (pending) pending.queue = []; nextInQueue(); break;
    case 'confirm-map': await confirmMapping(); break;
    case 'delete-erp':
      if (!confirm('Eliminare le giacenze ERP caricate?')) return;
      erpData = null; await saveErp(); invalidate(); renderAll(); toast('Giacenze eliminate'); break;
    case 'toggle-entry': {
      const f = $('#entryForm'); f.hidden = !f.hidden;
      if (!f.hidden) {
        if (!ef('operator').value) ef('operator').value = localStorage.getItem('stockmatch.operator') || '';
        updateEntryHelpers(); f.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      break;
    }
    case 'pick-expected': {
      const r = erpData && erpData.rows.find(x => x.key === a.dataset.key); if (!r) return;
      ef('itemCode').value = r.item; ef('invnum').value = r.invnum; ef('qty').focus(); break;
    }
    case 'delete-entry':
      if (!confirm('Eliminare questa registrazione?')) return;
      counts.entries = counts.entries.filter(x => x.id !== a.dataset.id); await saveCounts(); invalidate(); renderCount(); renderHome(); break;
    case 'delete-file': {
      const f = counts.files.find(x => x.id === a.dataset.id);
      if (!f || !confirm(`Rimuovere il file "${f.name}" e le sue ${f.rows} righe?`)) return;
      counts.files = counts.files.filter(x => x.id !== f.id); counts.entries = counts.entries.filter(x => x.fileId !== f.id);
      await saveCounts(); invalidate(); renderCount(); renderHome(); break;
    }
    case 'clear-counts':
      if (!counts.entries.length || !confirm('Eliminare TUTTI i conteggi registrati e importati?')) return;
      counts = { entries: [], files: [] }; await saveCounts(); invalidate(); renderCount(); renderHome(); break;
    case 'template': await exportTemplate(); break;
    case 'export-adjust': await exportAdjust(); break;
    case 'export-report': await exportReport(); break;
    case 'backup': backup(); break;
    case 'new-inventory':
      if (!confirm('Iniziare un nuovo inventario? Giacenze ERP e conteggi verranno eliminati (le impostazioni azienda restano). Consiglio: scarica prima un backup.')) return;
      erpData = null; counts = { entries: [], files: [] }; await saveErp(); await saveCounts(); invalidate(); renderAll(); toast('Nuovo inventario pronto'); break;
  }
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { go(g.dataset.go); return; }
  const t = e.target.closest('.tab');
  if (t) {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.tabpane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + t.dataset.tab)); return;
  }
  const ch = e.target.closest('#resChips [data-filter]');
  if (ch) { resFilter = ch.dataset.filter; renderResults(); return; }
  const a = e.target.closest('[data-action]');
  if (a) handleAction(a).catch(err => { console.error(err); showError('Operazione non riuscita: ' + err.message); });
});

/* ================= AVVIO ================= */
(async function init() {
  const missing = ['JSZip', 'SheetReader', 'SheetWriter', 'DB', 'ERP', 'Recon'].filter(n => !window[n]);
  if (missing.length) showError('Mancano alcuni file della cartella lib (' + missing.join(', ') + '). Ricaricali su GitHub e aggiorna la pagina.');
  applySettings();
  try { erpData = (await DB.get('erp')) || null; } catch { erpData = null; }
  try { counts = (await DB.get('counts')) || { entries: [], files: [] }; } catch { counts = { entries: [], files: [] }; }
  if (!counts.entries) counts = { entries: [], files: [] };
  renderAll();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').then(r => r.update()).catch(() => {});
})();
