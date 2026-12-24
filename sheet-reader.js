// Lettore Excel (.xlsx) e CSV leggero, basato su JSZip. Funziona offline.
(function (g) {
  const unesc = s => s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'")
    .replace(/&#(\d+);/g,(m,n)=>String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi,(m,n)=>String.fromCharCode(parseInt(n,16))).replace(/&amp;/g,'&');
  const textOf = xml => { let out=''; const re=/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g; let m; while((m=re.exec(xml))) out+=unesc(m[1]); return out; };
  const colIdx = ref => { const L = ref.replace(/[^A-Z]/gi,'').toUpperCase(); let n=0; for (const ch of L) n = n*26 + (ch.charCodeAt(0)-64); return n-1; };
  const attr = (tag, name) => { const m = new RegExp('\\s'+name+'="([^"]*)"').exec(tag); return m ? m[1] : null; };

  async function readXlsx(buf) {
    const zip = await JSZip.loadAsync(buf);
    const get = async p => { const f = zip.file(p); return f ? f.async('string') : null; };
    const wb = await get('xl/workbook.xml');
    if (!wb) throw new Error('File Excel non valido');
    const relsXml = await get('xl/_rels/workbook.xml.rels') || '';
    const rels = {};
    (relsXml.match(/<Relationship\b[^>]*>/g)||[]).forEach(t => rels[attr(' '+t,'Id')] = attr(' '+t,'Target'));
    const ssXml = await get('xl/sharedStrings.xml');
    const shared = ssXml ? (ssXml.match(/<si>[\s\S]*?<\/si>|<si\/>/g)||[]).map(textOf) : [];
    const sheets = (wb.match(/<sheet\b[^>]*>/g)||[]).map(t => {
      let target = rels[attr(' '+t,'r:id')] || '';
      target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//,'');
      return { name: unesc(attr(' '+t,'name')||'Foglio'), path: target };
    });
    const result = [];
    for (const s of sheets) {
      const xml = await get(s.path); if (!xml) continue;
      const rows = [];
      const rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g; let rm;
      while ((rm = rowRe.exec(xml))) {
        const rAttr = attr(' '+rm[1],'r');
        const rIdx = rAttr ? parseInt(rAttr,10)-1 : rows.length;
        const row = [];
        const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g; let cm; let auto=0;
        const inner = rm[2]||'';
        while ((cm = cellRe.exec(inner))) {
          const a = ' '+cm[1]; const ref = attr(a,'r'); const t = attr(a,'t'); const body = cm[2]||'';
          const ci = ref ? colIdx(ref) : auto; auto = ci+1;
          let v = null; const vm = /<v>([\s\S]*?)<\/v>/.exec(body);
          if (t === 's') v = vm ? (shared[+vm[1]] ?? '') : '';
          else if (t === 'inlineStr') v = textOf(body);
          else if (t === 'str' || t === 'e') v = vm ? unesc(vm[1]) : '';
          else if (t === 'b') v = vm ? vm[1] === '1' : null;
          else v = vm ? Number(vm[1]) : null;
          row[ci] = v;
        }
        rows[rIdx] = row;
      }
      for (let i=0;i<rows.length;i++) if (!rows[i]) rows[i]=[];
      result.push({ name: s.name, rows });
    }
    return result;
  }

  function readCsv(text) {
    text = text.replace(/^\uFEFF/, '');
    const first = text.split(/\r?\n/)[0] || '';
    const d = [';', ',', '\t'].map(x => [x, first.split(x).length]).sort((a,b)=>b[1]-a[1])[0][0];
    const rows=[]; let row=[], f='', q=false;
    for (let i=0;i<text.length;i++){
      const c=text[i];
      if (q){ if(c==='"'){ if(text[i+1]==='"'){f+='"';i++;} else q=false; } else f+=c; }
      else if (c==='"') q=true;
      else if (c===d){ row.push(f); f=''; }
      else if (c==='\n'||c==='\r'){ if(c==='\r'&&text[i+1]==='\n') i++; row.push(f); rows.push(row); row=[]; f=''; }
      else f+=c;
    }
    if (f!==''||row.length){ row.push(f); rows.push(row); }
    return [{ name: 'CSV', rows }];
  }

  async function readFile(file) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.csv') || name.endsWith('.txt')) return readCsv(await file.text());
    if (name.endsWith('.xls')) throw new Error('Il formato .xls non è supportato: salva il file come .xlsx o .csv');
    return readXlsx(await file.arrayBuffer());
  }
  g.SheetReader = { readFile, readXlsx, readCsv };
})(typeof window !== 'undefined' ? window : globalThis);
