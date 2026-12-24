// Riconciliazione: equivalente di Riconciliazione + Recap_Location di Power Query.
(function (g) {
  const r6 = n => Math.round(n * 1e6) / 1e6, r2 = n => Math.round(n * 100) / 100;

  function groupCounts(entries) {
    const m = new Map();
    for (const e of entries) {
      const k = ERP.keyOf(e.item, e.invnum, e.location, e.bin);
      const x = m.get(k);
      if (x) { x.qty += e.qty; x.n++; }
      else m.set(k, { key: k, item: e.item, invnum: e.invnum, location: e.location, bin: e.bin, qty: e.qty, n: 1 });
    }
    m.forEach(x => x.qty = r6(x.qty));
    return m;
  }

  // opts: { uncountedZero }
  function reconcile(erpRows, entries, opts = {}) {
    const uncountedZero = opts.uncountedZero !== false;
    const erp = new Map(erpRows.map(r => [r.key, r]));
    const cnt = groupCounts(entries);
    // valore unitario medio per Item (serve per gli articoli trovati ma non presenti in ERP in quel bin)
    const unitByItem = new Map();
    erpRows.forEach(r => { const k = r.item.toUpperCase(); const u = unitByItem.get(k) || { q: 0, v: 0 }; u.q += r.qty; u.v += r.value; unitByItem.set(k, u); });
    const itemUnit = item => { const u = unitByItem.get(String(item).toUpperCase()); return u && u.q > 0 ? u.v / u.q : null; };

    const keys = new Set([...erp.keys(), ...cnt.keys()]);
    const rows = [];
    keys.forEach(k => {
      const e = erp.get(k), c = cnt.get(k);
      const base = e || c;
      const qtyErp = e ? e.qty : 0;
      let unit = e && e.qty > 0 ? e.value / e.qty : itemUnit(base.item);
      const noValue = unit === null; if (noValue) unit = 0;
      let qtyFis, esito;
      if (!e) { qtyFis = c.qty; esito = 'Eccedenza'; }
      else if (!c) { qtyFis = uncountedZero ? 0 : qtyErp; esito = uncountedZero ? 'Mancante' : 'Non contato'; }
      else { qtyFis = c.qty; esito = r6(qtyFis - qtyErp) === 0 ? 'OK' : 'Differenza'; }
      const valErp = e ? e.value : 0;
      const valFis = r2(qtyFis * unit);
      const diff = r6(qtyFis - qtyErp);
      const diffVal = r2(valFis - valErp);
      rows.push({ key: k, item: base.item, invnum: base.invnum, location: base.location, bin: base.bin,
        statuses: e ? e.statuses : [], qtyErp, qtyFis, diff, unit, valErp: r2(valErp), valFis, diffVal, absVal: Math.abs(diffVal),
        esito, counted: !!c, noValue });
    });
    rows.sort((a, b) => b.absVal - a.absVal || Math.abs(b.diff) - Math.abs(a.diff) || a.key.localeCompare(b.key));
    return rows;
  }

  function recap(rows, target) {
    const t = Number(target) / 100;
    const m = new Map();
    const blank = name => ({ location: name, qtyErp: 0, qtyFis: 0, valErp: 0, valFis: 0, absVal: 0, keys: 0, disc: 0 });
    const add = (o, r) => { o.qtyErp += r.qtyErp; o.qtyFis += r.qtyFis; o.valErp += r.valErp; o.valFis += r.valFis; o.absVal += r.absVal; o.keys++; if (r.diff !== 0) o.disc++; };
    const tot = blank('Totale');
    rows.forEach(r => { const o = m.get(r.location) || blank(r.location); add(o, r); m.set(r.location, o); add(tot, r); });
    const fin = o => {
      o.qtyErp = r6(o.qtyErp); o.qtyFis = r6(o.qtyFis); o.diffQty = r6(o.qtyFis - o.qtyErp);
      o.valErp = r2(o.valErp); o.valFis = r2(o.valFis); o.diffVal = r2(o.valFis - o.valErp); o.absVal = r2(o.absVal);
      o.pct = o.valErp ? o.absVal / o.valErp : (o.absVal ? 1 : 0);   // differenze assolute / valore ERP
      o.target = t; o.ok = o.pct <= t + 1e-12; o.esito = o.ok ? 'ENTRO TARGET' : 'FUORI TARGET';
      return o;
    };
    const list = [...m.values()].sort((a, b) => a.location.localeCompare(b.location)).map(fin);
    return { list, total: fin(tot) };
  }

  g.Recon = { reconcile, recap, groupCounts };
})(typeof window !== 'undefined' ? window : globalThis);
