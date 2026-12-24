// Import dati: riconoscimento colonne, normalizzazione numeri, raggruppamento.
(function (g) {
  const SYN = {
    item: ['item','part number','partnumber','articolo','codice articolo','codice','sku','item number','item name','material','materiale'],
    invnum: ['inventory number','serial/lot','serial lot','serial lot number','serial number','lot number','lotto','seriale','matricola'],
    location: ['location','magazzino','warehouse','sede','plant','deposito','location name'],
    bin: ['bin','bin number','ubicazione','bin location','storage bin','posizione'],
    status: ['status','inventory status','stato','stock status'],
    value: ['valore','value','total value','inventory value','stock value','valore totale','amount','importo','valore unitario','unit cost','average cost','costo','cost'],
    operator: ['operatore','operator','counter','contatore','utente','user']
  };
  const ERP_FIELDS = [
    { key: 'item', label: 'Item (Part Number)', required: true, syn: SYN.item },
    { key: 'invnum', label: 'Inventory Number (Serial/Lot)', syn: SYN.invnum },
    { key: 'location', label: 'Location', required: true, syn: SYN.location },
    { key: 'bin', label: 'Bin', syn: SYN.bin },
    { key: 'status', label: 'Status', syn: SYN.status },
    { key: 'qty', label: 'Quantità', required: true,
      syn: ['quantity','qty','quantita','qta','on hand','qty on hand','quantity on hand','giacenza','pezzi','available'] },
    { key: 'value', label: 'Valore', syn: SYN.value }
  ];
  const COUNT_FIELDS = [
    { key: 'item', label: 'Item (Part Number)', required: true, syn: SYN.item },
    { key: 'invnum', label: 'Inventory Number (Serial/Lot)', syn: SYN.invnum },
    { key: 'location', label: 'Location', required: true, syn: SYN.location },
    { key: 'bin', label: 'Bin', syn: SYN.bin },
    { key: 'qty', label: 'Quantità contata', required: true,
      syn: ['quantita contata','qty counted','counted qty','counted','quantita fisica','fisico','physical count','physical qty','conteggio','conta','quantity','qty','quantita','qta','pezzi'] },
    { key: 'operator', label: 'Operatore', syn: SYN.operator }
  ];
  const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[_\-.]+/g,' ').replace(/\s+/g,' ').trim();

  function findHeaderRow(rows) {
    for (let i = 0; i < Math.min(rows.length, 30); i++) {
      const filled = (rows[i]||[]).filter(v => v !== null && v !== undefined && String(v).trim() !== '').length;
      if (filled >= 3) return i;
    }
    return 0;
  }

  function autoMap(fields, headers, saved) {
    const map = {}; const nh = headers.map(norm); const used = new Set();
    fields.forEach(f => {
      let idx = -1;
      if (saved && saved[f.key]) { const j = nh.indexOf(norm(saved[f.key])); if (j >= 0 && !used.has(j)) idx = j; }
      if (idx < 0) for (const s of f.syn) { const j = nh.indexOf(norm(s)); if (j >= 0 && !used.has(j)) { idx = j; break; } }
      if (idx < 0) idx = nh.findIndex((h, j) => h && !used.has(j) && f.syn.some(s => s.length > 3 && h.includes(norm(s))));
      if (idx >= 0) used.add(idx);
      map[f.key] = idx;
    });
    return map;
  }

  function toNumber(v) {
    if (v === null || v === undefined || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    let s = String(v).replace(/CHF|EUR|USD|GBP|[€$£\s\u00a0']/gi, '');
    if (s === '' || s === '-') return null;
    let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1,-1); }
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc >= 0 && ld >= 0) s = lc > ld ? s.replace(/\./g,'').replace(',', '.') : s.replace(/,/g,'');
    else if (lc >= 0) s = /^-?\d{1,3}(,\d{3}){2,}$/.test(s) ? s.replace(/,/g,'') : s.replace(',', '.');
    else if (ld >= 0 && /^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g,'');
    const n = Number(s); return isFinite(n) ? (neg ? -n : n) : null;
  }
  const txt = v => (v === null || v === undefined) ? '' : String(v).trim();
  const keyOf = (item, invnum, location, bin) => [item, invnum, location, bin].map(x => String(x || '').trim().toUpperCase()).join('|');

  // opts: { valueMode, fixedLocation }
  function buildRows(rows, headerRow, map, opts = {}) {
    const out = [], skipped = [];
    for (let i = headerRow + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      const get = k => (map[k] !== undefined && map[k] >= 0) ? r[map[k]] : null;
      const item = txt(get('item')), rawQty = get('qty');
      const location = txt(get('location')) || txt(opts.fixedLocation);
      if (!item && !txt(get('location')) && (rawQty === null || rawQty === undefined || String(rawQty).trim() === '')) continue;
      if (/^tot(ale|al)?\b/i.test(item) || /^tot(ale|al)?\b/i.test(txt(get('location')))) continue;
      const qty = toNumber(rawQty);
      if (!item || !location || qty === null) {
        skipped.push({ row: i + 1, reason: !item ? 'Item mancante' : !location ? 'Location mancante' : 'Quantità non valida' });
        continue;
      }
      let value = toNumber(get('value'));
      if (value !== null && opts.valueMode === 'unit') value = value * qty;
      out.push({ item, invnum: txt(get('invnum')), location, bin: txt(get('bin')), status: txt(get('status')),
        qty, value: value ?? 0, operator: txt(get('operator')) });
    }
    return { out, skipped };
  }

  // Come Netsuite_Raggruppato: chiave Item + Inventory Number + Location + Bin, status sommati
  function group(rows) {
    const m = new Map();
    for (const r of rows) {
      const k = keyOf(r.item, r.invnum, r.location, r.bin);
      const e = m.get(k);
      if (e) { e.qty += r.qty; e.value += r.value; e.lines++; if (r.status && !e.statuses.includes(r.status)) e.statuses.push(r.status); }
      else m.set(k, { key: k, item: r.item, invnum: r.invnum, location: r.location, bin: r.bin, qty: r.qty, value: r.value, lines: 1, statuses: r.status ? [r.status] : [] });
    }
    return [...m.values()].map(e => ({ ...e, qty: Math.round(e.qty * 1e6) / 1e6, value: Math.round(e.value * 100) / 100 }));
  }

  function summary(grouped) {
    const loc = new Map(); let qty = 0, value = 0;
    grouped.forEach(r => {
      qty += r.qty; value += r.value;
      const l = loc.get(r.location) || { location: r.location, rows: 0, qty: 0, value: 0 };
      l.rows++; l.qty += r.qty; l.value += r.value; loc.set(r.location, l);
    });
    return { rows: grouped.length, qty, value, locations: [...loc.values()].sort((a,b) => a.location.localeCompare(b.location)) };
  }

  g.ERP = { ERP_FIELDS, COUNT_FIELDS, FIELDS: ERP_FIELDS, findHeaderRow, autoMap, buildRows, group, summary, toNumber, keyOf };
})(typeof window !== 'undefined' ? window : globalThis);
