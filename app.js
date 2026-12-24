// StockMatch v0.1 - Fase 1: struttura, navigazione, impostazioni azienda
const DEFAULTS = {
  company: '', title: 'Inventario 2026', primary: '#14283F', accent: '#007F78',
  erp: 'NetSuite', target: 2, currency: 'EUR', status: 'Good', logo: ''
};
const EXPORT_COLUMNS = ['Part Number', 'Serial/Lot', 'Location', 'Bin', 'Status', 'Quantity'];
const KEY = 'stockmatch.settings';

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);

function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}
let settings = loadSettings();

function applySettings() {
  const r = document.documentElement.style;
  r.setProperty('--primary', settings.primary);
  r.setProperty('--accent', settings.accent);
  document.querySelector('meta[name=theme-color]').content = settings.primary;
  const logo = settings.logo || 'icons/icon-192.png';
  $('#brandLogo').src = logo;
  $('#logoPreview').src = logo;
  $('#heroMark').src = settings.logo || 'icons/logo-mark.png';
  $('#brandName').textContent = settings.company || 'StockMatch';
  $('#brandSub').textContent = settings.title;
  $('#heroTitle').textContent = settings.title;
  $('#heroErp').textContent = 'ERP: ' + (settings.erp || '—');
  $('#heroCompany').textContent = settings.company
    ? `${settings.company} · target ${settings.target}% · ${settings.currency}`
    : 'Configura la tua azienda nelle impostazioni ⚙️';
  $('#exportCols').innerHTML = EXPORT_COLUMNS.map(c => `<span>${c}</span>`).join('');
}

function fillForm() {
  const f = $('#settingsForm');
  ['company','title','primary','accent','erp','target','currency','status'].forEach(k => f.elements[k].value = settings[k]);
}

function go(view) {
  $$('.view').forEach(v => v.classList.toggle('active', v.id === 'view-' + view));
  $$('.bottombar button').forEach(b => b.classList.toggle('active', b.dataset.go === view));
  if (view === 'settings') fillForm();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) { go(g.dataset.go); return; }
  const t = e.target.closest('.tab');
  if (t) {
    $$('.tab').forEach(x => x.classList.toggle('active', x === t));
    $$('.tabpane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + t.dataset.tab));
  }
});

$('#settingsForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target.elements;
  let target = parseFloat(String(f.target.value).replace(',', '.'));
  if (!isFinite(target) || target < 0) target = DEFAULTS.target;
  target = Math.min(target, 100);
  settings = {
    ...settings,
    company: f.company.value.trim(),
    title: f.title.value.trim() || DEFAULTS.title,
    primary: f.primary.value, accent: f.accent.value,
    erp: f.erp.value.trim() || DEFAULTS.erp,
    target, currency: f.currency.value,
    status: f.status.value.trim() || DEFAULTS.status
  };
  localStorage.setItem(KEY, JSON.stringify(settings));
  applySettings(); fillForm();
  $('#saveMsg').textContent = 'Impostazioni salvate ✓';
  setTimeout(() => $('#saveMsg').textContent = '', 2500);
});

$('#logoInput').addEventListener('change', e => {
  const file = e.target.files[0];
  if (!file) return;
  const img = new Image();
  img.onload = () => {
    // ridimensiona a max 256px per non appesantire la memoria
    const s = Math.min(1, 256 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    settings.logo = c.toDataURL('image/png');
    localStorage.setItem(KEY, JSON.stringify(settings));
    applySettings();
    URL.revokeObjectURL(img.src);
  };
  img.src = URL.createObjectURL(file);
});

$('#logoReset').addEventListener('click', () => {
  settings.logo = ''; localStorage.setItem(KEY, JSON.stringify(settings)); applySettings();
});

$('#resetAll').addEventListener('click', () => {
  if (!confirm('Ripristinare tutte le impostazioni predefinite?')) return;
  settings = { ...DEFAULTS }; localStorage.removeItem(KEY); applySettings(); fillForm();
});

applySettings();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
