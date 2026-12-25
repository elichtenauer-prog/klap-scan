/* Klap Scan - fabrication des fichiers : Word, PDF cherchable, Excel, texte, ZIP.
   Les bibliothèques sont chargées à la première utilisation. */
(function (root) {
  'use strict';
  const LIB = {
    docx: ['https://cdn.jsdelivr.net/npm/docx@9.5.1/dist/index.iife.js', () => root.docx],
    jspdf: ['https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js', () => root.jspdf],
    zip: ['https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', () => root.JSZip],
    pdfjs: ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js', () => root.pdfjsLib]
  };
  const wait = {};
  function lib(n) {
    const [src, get] = LIB[n]; if (get()) return Promise.resolve(get());
    return wait[n] || (wait[n] = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = () => get() ? ok(get()) : ko(new Error('lib')); s.onerror = () => { delete wait[n]; s.remove(); ko(new Error('Module non chargé. Vérifie ta connexion et réessaie.')); }; document.head.append(s); }));
  }
  const MIME = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain', md: 'text/markdown', jpg: 'image/jpeg', zip: 'application/zip' };

  /* pages : [{md, tr, image?:{blob,w,h}}]   o : {font, size, scans:'non'|'apres'|'avec', marks, breaks, numbers, version:'orig'|'trad'|'both', title} */
  async function word(pages, o) {
    const D = await lib('docx'), sz = Math.round((o.size || 11) * 2), kids = [], nums = [];
    const AL = { c: D.AlignmentType.CENTER, d: D.AlignmentType.RIGHT };
    const runs = (rs, extra) => { const out = []; let br = 0; for (const r of rs) { if (r.br) { br++; continue; } out.push(new D.TextRun(Object.assign({ text: root.DocText.tidy(r.x), bold: r.b || undefined, italics: r.i || undefined, break: br || undefined }, r.m && o.marks ? { highlight: 'yellow' } : {}, extra || {}))); br = 0; } return out; };
    const picture = async (im, maxW, maxH) => { const k = Math.min(maxW / im.w, maxH / im.h); return new D.Paragraph({ alignment: AL.c, spacing: { before: 0, after: 0, line: 240, lineRule: 'auto' }, children: [new D.ImageRun({ type: 'jpg', data: new Uint8Array(await im.blob.arrayBuffer()), transformation: { width: Math.round(im.w * k), height: Math.round(im.h * k) } })] }); };
    const body = md => {
      const out = [], bl = root.DocText.parse(md), cnt = [];
      bl.forEach((b, k) => {
        const prev = bl[k - 1];
        if (b.t === 'h') out.push(new D.Paragraph({ heading: [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3][b.l - 1], alignment: AL[b.al], children: runs(b.runs) }));
        else if (b.t === 'hr') out.push(new D.Paragraph({ spacing: { before: 60, after: 160 }, border: { bottom: { style: D.BorderStyle.SINGLE, size: 6, color: 'BBBBBB', space: 1 } }, children: [] }));
        else if (b.t === 'li') {
          if (!prev || prev.t !== 'li') cnt.length = 0; cnt.length = Math.min(cnt.length, b.lvl + 1);
          if (b.ord) { if (!cnt[b.lvl] || cnt[b.lvl].n + 1 !== b.n) { cnt[b.lvl] = { ref: 'n' + nums.length }; nums.push({ ref: cnt[b.lvl].ref, start: b.n || 1 }); } cnt[b.lvl].n = b.n; out.push(new D.Paragraph({ numbering: { reference: cnt[b.lvl].ref, level: b.lvl }, spacing: { after: 60 }, children: runs(b.runs) })); }
          else out.push(new D.Paragraph({ bullet: { level: b.lvl }, spacing: { after: 60 }, children: runs(b.runs) }));
        }
        else if (b.t === 'table') {
          const n = b.rows[0].length, W = 9026, len = Array.from({ length: n }, (_, j) => Math.min(46, Math.max(6, ...b.rows.map(r => root.DocText.runText(r[j]).length)))), tot = len.reduce((a, c) => a + c, 0), cw = len.map(l => Math.max(700, Math.round(W * l / tot))), fix = W / cw.reduce((a, c) => a + c, 0), ws = cw.map(c => Math.floor(c * fix));
          const line = { style: D.BorderStyle.SINGLE, size: 4, color: 'A6A6A6' };
          const isNum = j => { const v = b.rows.slice(b.head ? 1 : 0).map(r => root.DocText.runText(r[j]).trim()).filter(Boolean); return v.length && v.every(s => /^[-+(]?\s*(CHF|EUR|€|\$|Fr\.?)?\s*[-+]?[\d'’ .,]+\s*(%|CHF|EUR|€|\$)?\)?$/.test(s)); }, num = ws.map((_, j) => isNum(j));
          out.push(new D.Table({ width: { size: W, type: D.WidthType.DXA }, columnWidths: ws, borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line }, rows: b.rows.map((r, i) => new D.TableRow({ tableHeader: b.head && !i, cantSplit: true, children: r.map((c, j) => new D.TableCell({ width: { size: ws[j], type: D.WidthType.DXA }, margins: { top: 60, bottom: 60, left: 100, right: 100 }, shading: b.head && !i ? { type: D.ShadingType.CLEAR, color: 'auto', fill: 'EDEAE4' } : undefined, children: [new D.Paragraph({ spacing: { after: 0 }, alignment: num[j] ? AL.d : undefined, children: runs(c, b.head && !i ? { bold: true } : null) })] })) })) }));
          out.push(new D.Paragraph({ spacing: { after: 100 }, children: [] }));
        }
        else if (b.t === 'q') out.push(new D.Paragraph({ indent: { left: 500 }, children: runs(b.runs, { italics: true }) }));
        else out.push(new D.Paragraph({ alignment: AL[b.al], children: runs(b.runs) }));
      });
      return out;
    };
    const brk = () => new D.Paragraph({ children: [new D.PageBreak()] });
    const parts = o.version === 'both' ? [['md', 'Original'], ['tr', 'Traduction']] : [[o.version === 'trad' ? 'tr' : 'md', '']];
    for (const [key, label] of parts) {
      if (label) { if (kids.length) kids.push(brk()); kids.push(new D.Paragraph({ spacing: { after: 240 }, children: [new D.TextRun({ text: label, color: '8A8782', size: 18 })] })); }
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i], md = key === 'tr' ? (p.tr || p.md) : p.md;
        if (i && (o.breaks || o.scans === 'avec')) kids.push(brk());
        if (o.scans === 'avec' && p.image && key === 'md') { kids.push(await picture(p.image, 600, 860)); kids.push(brk()); }
        kids.push(...body(md));
      }
    }
    if (o.scans === 'apres') for (const p of pages) if (p.image) { kids.push(brk()); kids.push(await picture(p.image, 600, 860)); }
    if (!kids.length) kids.push(new D.Paragraph({ children: [] }));
    const H = (s, b, a) => ({ run: { font: o.font, size: s, bold: true, color: '111111' }, paragraph: { spacing: { before: b, after: a }, keepNext: true } });
    const doc = new D.Document({
      title: root.DocText.tidy(o.title || ''), creator: o.author || '', description: '',
      styles: { default: { document: { run: { font: o.font || 'Calibri', size: sz }, paragraph: { spacing: { after: 140, line: 276, lineRule: 'auto' } } }, heading1: H(sz + 12, 240, 160), heading2: H(sz + 6, 220, 120), heading3: H(sz + 2, 180, 100) } },
      numbering: { config: nums.map(n => ({ reference: n.ref, levels: [0, 1, 2].map(l => ({ level: l, start: n.start, format: D.LevelFormat.DECIMAL, text: '%' + (l + 1) + '.', alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 540 + 500 * l, hanging: 360 } } } })) })) },
      sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1200, left: 1440, right: 1440 } } }, footers: o.numbers ? { default: new D.Footer({ children: [new D.Paragraph({ alignment: AL.c, children: [new D.TextRun({ size: 17, color: '8A8782', children: [D.PageNumber.CURRENT, ' / ', D.PageNumber.TOTAL_PAGES] })] })] }) } : undefined, children: kids }]
    });
    const b = await D.Packer.toBlob(doc); return new Blob([b], { type: MIME.docx });
  }

  const latin = s => s.replace(/[\u2018\u2019\u201a]/g, "'").replace(/[\u201c\u201d\u201e]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\u2026/g, '...').replace(/\u20ac/g, 'EUR').replace(/\u0153/g, 'oe').replace(/\u0152/g, 'OE').replace(/[\u2611\u2612\u2713\u2714]/g, '[x]').replace(/\u2610/g, '[ ]').replace(/[\u2022\u25cf]/g, '-').replace(/\u0141/g, 'L').replace(/\u0142/g, 'l').replace(/\u0131/g, 'i').replace(/[\u0110\u0111]/g, 'd').replace(/[^\x20-\x7e\xa0-\xff]/g, c => { const b = c.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return /^[\x20-\x7e]+$/.test(b) ? b : ' '; });
  async function pdf(pages, o) { // image du scan + calque de texte invisible
    const { jsPDF } = await lib('jspdf'); let doc = null;
    for (const p of pages) {
      const r = p.image.h / p.image.w, a4 = Math.abs(r - Math.SQRT2) < .12, a4l = Math.abs(1 / r - Math.SQRT2) < .12, W = a4l ? 297 : r > 2 ? 80 : 210, H = a4 ? 297 : a4l ? 210 : W * r, ori = W > H ? 'l' : 'p';
      if (!doc) doc = new jsPDF({ unit: 'mm', format: [W, H], orientation: ori, compress: true }); else doc.addPage([W, H], ori);
      doc.addImage(new Uint8Array(await p.image.blob.arrayBuffer()), 'JPEG', 0, 0, W, H, undefined, 'FAST');
      const lines = []; doc.setFont('helvetica'); doc.setFontSize(9);
      for (const l of latin2(root.DocText.plain(p.md))) for (const z of doc.splitTextToSize(l, W * .84)) lines.push(z);
      if (lines.length) { const st = Math.min(5.2, H * .9 / lines.length); doc.setFontSize(Math.max(1.5, Math.min(9, st * 2.4))); lines.forEach((l, i) => { if (l.trim()) doc.text(l, W * .08, H * .07 + st * i, { renderingMode: 'invisible' }); }); }
    }
    doc.setProperties({ title: o.title || '' }); return new Blob([doc.output('arraybuffer')], { type: MIME.pdf });
  }
  const latin2 = t => t.split('\n').map(latin);

  const x = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function asNumber(s) { // 1'240.00  1 240,00  1.240,00  1'240.-  -> nombre, sinon null
    let t = s.trim().replace(/[\u2212\u2013\u2014]/g, '-').replace(/^(-?)\s*(CHF|EUR|€|\$|Fr\.?)\s*/i, '$1').replace(/\s*(CHF|EUR|€|\$)$/i, '').replace(/\.(-|–)+$/, '');
    if (/^-?(0|[1-9]\d*)$/.test(t)) return t.replace('-', '').length > 11 ? null : +t;
    if (/^-?\d{1,3}(['’ \u00a0\u202f]\d{3})+([.,]\d+)?$/.test(t)) return +t.replace(/['’ \u00a0\u202f]/g, '').replace(',', '.');
    if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) return +t.replace(/\./g, '').replace(',', '.'); if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(t)) return +t.replace(/,/g, '');
    if (/^-?\d+[.,]\d{1,2}$/.test(t)) return +t.replace(',', '.'); return null; // 1.240 seul est ambigu : reste en texte
  }
  async function excel(tables) {
    const Z = new (await lib('zip'))(), col = n => { let s = ''; n++; while (n) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = ((n - 1) / 26) | 0; } return s; };
    const names = tables.map((_, i) => 'Tableau ' + (i + 1));
    Z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>');
    Z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    Z.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>');
    Z.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
    Z.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf fontId="0"/><xf fontId="1" applyFont="1"/><xf numFmtId="4" fontId="0" applyNumberFormat="1"/></cellXfs></styleSheet>');
    tables.forEach((t, i) => {
      const n = Math.max(...t.map(r => r.length)), w = Array.from({ length: n }, (_, j) => Math.min(60, Math.max(9, ...t.map(r => (r[j] || '').length + 2))));
      Z.file(`xl/worksheets/sheet${i + 1}.xml`, '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>' + w.map((v, j) => `<col min="${j + 1}" max="${j + 1}" width="${v}" customWidth="1"/>`).join('') + '</cols><sheetData>' + t.map((r, y) => `<row r="${y + 1}">` + r.map((c, j) => { const v = y || !t.head ? asNumber(c) : null, ref = col(j) + (y + 1); return v !== null ? `<c r="${ref}" s="${/[.,]\d\d\D*$/.test(c) ? 2 : 0}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"${y || !t.head ? '' : ' s="1"'}><is><t xml:space="preserve">${x(c)}</t></is></c>`; }).join('') + '</row>').join('') + '</sheetData></worksheet>');
    });
    return Z.generateAsync({ type: 'blob', mimeType: MIME.xlsx, compression: 'DEFLATE' });
  }
  async function zip(files) { const Z = new (await lib('zip'))(), seen = {}; for (const f of files) { let n = f.name; if (seen[n]) n = n.replace(/(\.\w+)$/, ' ' + (++seen[f.name]) + '$1'); else seen[n] = 1; Z.file(n, f.blob); } return Z.generateAsync({ type: 'blob', mimeType: MIME.zip, compression: 'DEFLATE' }); }

  async function pdfPages(file, each, max) { // rend chaque page d'un PDF importé en image
    const P = await lib('pdfjs');
    if (!P.GlobalWorkerOptions.workerSrc) P.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([`importScripts("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js")`], { type: 'text/javascript' }));
    const d = await P.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, n = Math.min(d.numPages, max);
    for (let i = 1; i <= n; i++) { const pg = await d.getPage(i), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 2400 / Math.max(v0.width, v0.height) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: g, viewport: v }).promise; await each(c, i, n); }
    const t = d.numPages; d.destroy(); return t;
  }
  root.DocExport = { word, pdf, excel, zip, pdfPages, MIME, asNumber };
})(self);
