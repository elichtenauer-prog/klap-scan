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
  const MINE = { docx: 'docx.js', jspdf: 'jspdf.js', zip: 'jszip.js', pdfjs: 'pdf.js' }; // livrés avec l'appli en ligne, CDN en secours
  function lib(n) {
    const [cdn, get] = LIB[n], own = root.Cloud && root.Cloud.libs; if (get()) return Promise.resolve(get()); if (own && !wait['_' + n]) { wait['_' + n] = new Promise(ok => { const s = document.createElement('script'); s.src = own + MINE[n]; s.onload = () => ok(!!get()); s.onerror = () => { s.remove(); ok(false); }; document.head.append(s); }); } if (wait['_' + n]) return wait['_' + n].then(y => y ? get() : lib2(n)); return lib2(n);
  }
  function lib2(n) {
    const [src, get] = LIB[n]; if (get()) return Promise.resolve(get());
    return wait[n] || (wait[n] = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = () => get() ? ok(get()) : ko(new Error('lib')); s.onerror = () => { delete wait[n]; s.remove(); ko(new Error('Module non chargé. Vérifie ta connexion et réessaie.')); }; document.head.append(s); }));
  }
  const MIME = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain', md: 'text/markdown', jpg: 'image/jpeg', zip: 'application/zip' };

  /* ---------- Word qui garde la mise en page : même place, mêmes lignes, mêmes colonnes ----------
     p.lay : positions en dix-millièmes de la largeur de la page ; p.md ou p.tr : le texte, corrigé ou traduit */
  function faithful(D, p, o, nums) {
    const Y = p.lay, md = o.key === 'tr' ? p.tr || p.md : p.md, bl = root.DocText.parse(md), count = q => q.reduce((n, z) => n + (z.k === 'c' ? z.c.reduce((a, c) => a + count(c.it), 0) : 1), 0); if (bl.length !== count(Y.it)) return null; // blocs ajoutés ou retirés à la main
    const r = Y.h / 1e4, land = r < .9, a4 = Math.abs((land ? 1 / r : r) - Math.SQRT2) < .13, PW = land ? 16838 : 11906, PH = a4 ? (land ? 11906 : 16838) : Math.min(31000, Math.round(PW * r)), k = PW / 1e4, ky = PH / Y.h, U = v => Math.round(v * k), V = v => Math.round(v * ky);
    const face = Y.m && o.font === 'auto' ? 'Courier New' : o.font === 'auto' ? (Y.f ? 'Times New Roman' : 'Arial') : o.font, col = /Courier/.test(face) ? 3 : /Times|Georgia/.test(face) ? 1 : /Calibri/.test(face) ? 2 : 0, wide = /Georgia/.test(face) ? 1.1 : 1, same = o.key !== 'tr';
    const tokens = runs => { const T = []; let cur = null, tb = 0; for (const x of runs) { if (x.br) { if (cur) T.push(cur); cur = null; if (T.length) T[T.length - 1].nl = 1; continue; } const parts = x.x.split(/(\s+)/); for (const w of parts) { if (!w) continue; if (/^\s+$/.test(w)) { if (cur) T.push(cur); cur = null; if (w.includes('\t')) tb = 1; } else { if (!cur) { cur = { p: [], tab: tb && T.length ? 1 : 0 }; tb = 0; } cur.p.push(Object.assign({}, x, { x: w })); } } } if (cur) T.push(cur); return T; };
    const run = (x, sz, b, extra) => new D.TextRun(Object.assign({ text: root.DocText.tidy(x.x), font: face, size: sz, bold: b || x.b || undefined, italics: x.i || undefined }, x.m && o.marks ? { shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: 'FFF176' } } : {}, extra || {}));
    const put = (T, sz, b) => { const out = []; T.forEach((t, i) => { if (i) out.push(new D.TextRun({ text: ' ', font: face, size: sz })); t.p.forEach(x => out.push(run(x, sz, b))); }); return out; }, em = T => { const s = T.map(t => t.p.map(x => x.x).join('')).join(' '); let n = 0; for (const c of s) n += /[ilI.,;:'!|()]/.test(c) ? 27 : /[mwMW]/.test(c) ? 80 : /[A-Z]/.test(c) ? 66 : 50; return (col === 3 ? s.length * 60 : n * (col === 0 ? 1.06 : 1)) * wide; };
    const q08 = a => { const s = [...a].sort((x, y) => x - y); return s[(s.length * .08) | 0]; }, md2 = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
    const sizeOf = (L, b) => { const w = L.filter(l => l[5][col] > 250 && !l[6]), a = (w.length ? w : L).map(l => (l[1] - l[0]) * k / 20 / (l[5][col] / 100 * wide)), cap = md2(L.map(l => l[3])) * k / 20 / .7; let s = q08(a) * (L.length > 3 ? .99 : 1); // la ligne la moins étirée donne la vraie taille
      if (!isFinite(s) || L.every(l => l[6])) s = cap * .97; return Math.max(5, Math.min(s, cap * 1.45)) * (b && col !== 3 ? .95 : 1); };
    const gap = (h, extra) => new D.Paragraph(Object.assign({ spacing: { before: 0, after: 0, line: Math.max(2, Math.round(h)), lineRule: 'exact' }, children: [new D.TextRun({ text: '', size: 2 })] }, extra || {}));
    let at = 0; const all = [], walk = q => q.forEach(z => z.k === 'c' ? z.c.forEach(c => walk(c.it)) : (z.B = bl[z.i], all.push(z))); walk(Y.it);
    // corps de texte : une seule taille pour tous les paragraphes voisins, comme sur l'original
    for (const z of all) if (z.k !== 't') { z.s = sizeOf(z.l, z.b); z.long = z.l.length > 1 && z.l.some(l => l[4] > 4); } const body = all.filter(z => z.k === 'p' && z.long); if (body.length) { const s0 = md2(body.flatMap(z => z.l.map(() => z.s))); for (const z of all) if (z.k !== 't' && z.k !== 'h' && Math.abs(z.s / s0 - 1) < (z.l.some(l => l[6]) ? .4 : .16)) z.s = s0; }
    function flow(items, X0, X1, y0) { // X0..X1 : bande disponible ; y0 : hauteur de départ ; tout en twips
      const out = []; let y = y0; const seq = items.map(z => z.k === 'c' ? z : z);
      const lead = (top) => { const d = top - y; if (d > 3) { y = top; return Math.round(d); } return 0; };
      for (const z of seq) {
        if (z.k === 'hr') { const t = V(z.y); const d = lead(t - 10); out.push(gap(10, { spacing: { before: d, after: 0, line: 10, lineRule: 'exact' }, indent: { left: Math.max(0, U(z.x0) - X0), right: Math.max(0, X1 - U(z.x1)) }, border: { bottom: { style: D.BorderStyle.SINGLE, size: 8, color: '333333', space: 0 } } })); y += 10; continue; }
        if (z.k === 'c') {
          const top = V(z.y), d = top - y; if (d > 3) { out.push(gap(d)); y = top; } const xs = z.c.map((c, i) => i ? Math.round((U(z.c[i - 1].x1) + U(c.x0)) / 2) : Math.min(X0, U(c.x0))); xs.push(Math.max(X1, U(z.c[z.c.length - 1].x1))); const ws = xs.slice(1).map((v, i) => v - xs[i]), none = { style: D.BorderStyle.NONE, size: 0, color: 'auto' }, B = { top: none, bottom: none, left: none, right: none, insideHorizontal: none, insideVertical: none }; let low = y;
          const cells = z.c.map((c, i) => { const f = flow(c.it, xs[i], xs[i + 1], y); low = Math.max(low, f.y); return new D.TableCell({ width: { size: ws[i], type: D.WidthType.DXA }, margins: { top: 0, bottom: 0, left: 0, right: 0 }, borders: { top: none, bottom: none, left: none, right: none }, children: f.out.length ? f.out : [gap(20)] }); });
          out.push(new D.Table({ width: { size: ws.reduce((a, c) => a + c, 0), type: D.WidthType.DXA }, indent: { size: xs[0] - X0, type: D.WidthType.DXA }, columnWidths: ws, layout: D.TableLayoutType.FIXED, borders: B, rows: [new D.TableRow({ children: cells })] })); y = low; continue;
        }
        if (z.k === 't') {
          const L = z.l, mids = L.map(l => V(l[2])), step = L.length > 1 ? md2(mids.slice(1).map((v, i) => v - mids[i])) : V(L[0][3]) * 2, xs = z.edge ? z.edge.map(U) : [U(z.cols[0][0]) - 60, ...z.cols.slice(1).map((c, i) => Math.round(U(c[0]) - Math.min(90, (U(c[0]) - U(z.cols[i][1])) / 2))), Math.min(X1 + 60, U(z.cols[z.cols.length - 1][1]) + 160)], ws = xs.slice(1).map((v, i) => Math.max(120, v - xs[i])); const cap = md2(L.map(l => l[3])) * k / 20 / .7, sz = Math.round(Math.min(cap, step / 20 / 1.15) * 2);
          const top = mids[0] - step / 2, d = top - y; if (d > 3) { out.push(gap(d)); y = top; } const bd = z.line ? { style: D.BorderStyle.SINGLE, size: 6, color: '444444' } : { style: D.BorderStyle.NONE, size: 0, color: 'auto' }, all4 = { top: bd, bottom: bd, left: bd, right: bd }, ph = Math.round(sz * 10 * 1.2), R = z.B.rows || [];
          out.push(new D.Table({ width: { size: ws.reduce((a, c) => a + c, 0), type: D.WidthType.DXA }, indent: { size: xs[0] - X0, type: D.WidthType.DXA }, columnWidths: ws, layout: D.TableLayoutType.FIXED, borders: Object.assign({ insideHorizontal: bd, insideVertical: bd }, all4), rows: R.map((r2, i) => new D.TableRow({ height: { value: i < mids.length - 1 ? Math.max(ph, mids[i + 1] - mids[i]) : Math.max(ph, step), rule: D.HeightRule.ATLEAST }, children: ws.map((w, j) => { const T = tokens(r2[j] || []), left = z.edge ? Math.max(0, Math.min(220, U(z.cols[j][0]) - xs[j])) : j ? 80 : 60, room = (w - left) / 20, need = em(T) / 100 * sz / 2, s2 = need > room && same ? Math.max(12, Math.floor(sz * Math.max(.72, room / need))) : sz; return new D.TableCell({ width: { size: w, type: D.WidthType.DXA }, borders: all4, verticalAlign: D.VerticalAlign.CENTER, margins: { top: 0, bottom: 0, left, right: 0 }, children: [new D.Paragraph({ spacing: { before: 0, after: 0, line: ph, lineRule: 'exact' }, children: put(T, s2, z.B.head && !i) })] }); }) })) })); y = top + (R.length - 1 ? mids[mids.length - 1] - mids[0] : 0) + step; continue;
        }
        // paragraphe, titre, ligne de liste
        const L = z.l, n = L.length, mids = L.map(l => V(l[2])), T = tokens(z.B.runs || []), xa = Math.min(...L.map(l => U(l[0]))), xb = Math.max(...L.map(l => U(l[1]))); let sz = z.s, pitch = n > 1 ? (mids[n - 1] - mids[0]) / (n - 1) : sz * 20 * 1.2; if (n > 1) sz = Math.min(sz, pitch / 20 / .98); const bold = z.b && z.k !== 'p', J = z.j || [], want = L.reduce((a, l) => a + l[4], 0) - J.filter(v => v === 2).length, keep = same && T.length === want && n > 1, just = z.k === 'p' && !z.al && n > 3 && L.slice(0, -1).filter(l => U(l[1]) > xb - 60).length >= (n - 1) * .8;
        let rows = n; if (!keep && !(same && n === 1 && T.length === want)) { const free = z.al ? (X1 - X0) * .96 : n === 1 || T.some(t => t.nl) ? X1 - xa : xb - xa, room = Math.max(free, xb - xa) / 20, segs = T.reduce((a, t) => { a[a.length - 1].push(t); if (t.nl) a.push([]); return a; }, [[]]).filter(q => q.length); for (let g = 0; g < 9; g++) { rows = segs.reduce((a, q) => a + Math.max(1, Math.ceil(em(q) / 100 * sz / room * 1.03)), 0) || 1; if (rows <= n || same || sz < z.s * .72) break; sz *= .96; } if (rows > n && n > 1) { pitch = Math.max(sz * 20 * 1.02, pitch * n / rows); } }
        const hp = Math.max(9, Math.round(sz * 2)), ln = Math.round(pitch), top = mids[0] - ln / 2, before = lead(top), kids = [], first = U(L[0][0]) - xa, rest = n > 1 ? Math.min(...L.slice(1).map(l => U(l[0]))) - xa : 0, stops = [];
        if (z.k === 'li') kids.push(new D.TextRun({ text: '• ', font: face, size: hp }));
        const tabsAt = keep || n === 1 ? L : []; if (keep) { let a = 0; for (let i = 0; i < n; i++) { const glued = i && J[i - 1] === 2 ? 1 : 0, m = L[i][4] - glued, part = T.slice(a, a + m); if (i) kids.push(new D.TextRun({ text: '', break: 1, font: face, size: hp })); kids.push(...put(part, hp, bold)); a += m; } }
        else if (n === 1 && L[0][6] && !(same && T.length === want) && T.some(t => t.tab)) { let q = 0; const S0 = L[0][6], R1 = U(L[0][1]) > X1 - (X1 - X0) * .06; let part = []; T.forEach(t => { if (t.tab && q < S0.length) { kids.push(...put(part, hp, bold), new D.TextRun({ children: [new D.Tab()], font: face, size: hp })); part = []; const e = q === S0.length - 1 && R1; stops.push(e ? { type: D.TabStopType.RIGHT, position: X1 - X0 } : { type: D.TabStopType.LEFT, position: U(S0[q][1]) - X0 }); q++; } part.push(t); }); kids.push(...put(part, hp, bold)); }
        else if (n === 1 && same && L[0][6] && T.length === want) { let a = 0; const R1 = U(L[0][1]) > X1 - (X1 - X0) * .06; L[0][6].forEach((t, q) => { t[2] = q === L[0][6].length - 1 && R1 ? 1 : 0; }); for (const [i, x, e] of [...L[0][6], [T.length, 0]]) { kids.push(...put(T.slice(a, i), hp, bold)); if (i < T.length) { kids.push(new D.TextRun({ children: [new D.Tab()], font: face, size: hp })); stops.push(e ? { type: D.TabStopType.RIGHT, position: X1 - X0 } : { type: D.TabStopType.LEFT, position: U(x) - X0 }); } a = i; } }
        else { let part = []; T.forEach((t, i) => { part.push(t); if (t.nl && i < T.length - 1) { kids.push(...put(part, hp, bold), new D.TextRun({ text: '', break: 1, font: face, size: hp })); part = []; } }); kids.push(...put(part, hp, bold)); }
        const cx = (xa + xb) / 2, half = Math.min(cx - X0, X1 - cx), ind = z.al === 'c' ? { left: Math.max(0, Math.round(cx - half - X0)), right: Math.max(0, Math.round(X1 - cx - half)) } : z.al === 'd' ? { left: 0, right: Math.max(0, X1 - xb) } : { left: Math.max(0, Math.round((n > 1 ? xa + Math.max(0, rest) : xa) - X0)), firstLine: n > 1 && first - rest > 40 ? Math.round(first - rest) : undefined, hanging: n > 1 && rest - first > 40 ? Math.round(rest - first) : undefined, right: just ? Math.max(0, X1 - xb) : n > 1 && !keep ? Math.max(0, X1 - xb - 60) : stops.length ? 0 : keep ? -240 : 0 };
        out.push(new D.Paragraph({ heading: z.k === 'h' && z.B.t === 'h' ? [D.HeadingLevel.HEADING_1, D.HeadingLevel.HEADING_2, D.HeadingLevel.HEADING_3][z.B.l - 1] : undefined, alignment: z.al === 'c' ? D.AlignmentType.CENTER : z.al === 'd' ? D.AlignmentType.RIGHT : just ? D.AlignmentType.JUSTIFIED : D.AlignmentType.LEFT, indent: ind, tabStops: stops.length ? stops : undefined, keepNext: false, spacing: { before, after: 0, line: ln, lineRule: 'exact' }, children: kids })); y += ln * Math.max(1, keep ? n : rows);
      }
      return { out, y };
    }
    // les filets se rangent à leur hauteur parmi les blocs de premier niveau
    const low = z => z.k === 'c' ? z.y : z.k === 'hr' ? z.y : z.l[0][2], items = [...Y.it, ...(Y.hr || []).map(h => ({ k: 'hr', x0: h[0], x1: h[1], y: h[2] })).filter(h => !Y.it.some(z => z.k === 'c' && h.y > z.y && h.y < z.y1))].sort((a, b) => low(a) - low(b)); if (!items.length) return null;
    const xl = [], xr = []; const ext = q => q.forEach(z => { if (z.k === 'c') z.c.forEach(c => { xl.push(c.x0); xr.push(c.x1); }); else if (z.k === 'hr') { xl.push(z.x0); xr.push(z.x1); } else z.l.forEach(l => { xl.push(l[0]); xr.push(l[1]); }); }); ext(items); const X0 = Math.max(200, U(Math.min(...xl)) - 10), X1 = Math.min(PW - 200, U(Math.max(...xr)) + 30);
    const f = items[0], t0 = Math.max(60, Math.min(PH * .8, (f.k === 'c' ? V(f.y) : f.k === 'hr' ? V(f.y) - 10 : V(f.l[0][2] - f.l[0][3])) - 60)); const pics = (p.pics || []).map(z => new D.ImageRun({ type: 'jpg', data: z.data, transformation: { width: Math.max(4, U(z.at[2] - z.at[0]) / 15), height: Math.max(4, V(z.at[3] - z.at[1]) / 15) }, floating: { horizontalPosition: { relative: D.HorizontalPositionRelativeFrom.PAGE, offset: U(z.at[0]) * 635 }, verticalPosition: { relative: D.VerticalPositionRelativeFrom.PAGE, offset: V(z.at[1]) * 635 }, wrap: { type: D.TextWrappingType.NONE }, behindDocument: true, allowOverlap: true } }));
    const head = gap(20, { children: [...pics, new D.TextRun({ text: '', size: 2 })] }), g = flow(items, X0, X1, t0 + 20); return { size: land ? { width: PH, height: PW, orientation: D.PageOrientation.LANDSCAPE } : { width: PW, height: PH }, margin: { top: Math.round(t0), bottom: 100, left: X0, right: PW - X1, header: 0, footer: 0 }, kids: [head, ...g.out, gap(10)] };
  }

  /* pages : [{md, tr, image?:{blob,w,h}}]   o : {font, size, scans:'non'|'apres'|'avec', marks, breaks, numbers, version:'orig'|'trad'|'both', title} */
  async function word(pages, o) {
    if (o.font === 'auto') o = Object.assign({}, o, { font: 'Calibri', auto: 1 }); const D = await lib('docx'), sz = Math.round((o.size || 11) * 2), kids = [], nums = [];
    const AL = { c: D.AlignmentType.CENTER, d: D.AlignmentType.RIGHT };
    const runs = (rs, extra) => { const out = []; let br = 0; for (const r of rs) { if (r.br) { br++; continue; } out.push(new D.TextRun(Object.assign({ text: root.DocText.tidy(r.x), bold: r.b || undefined, italics: r.i || undefined, break: br || undefined }, r.m && o.marks ? { shading: { type: D.ShadingType.CLEAR, color: 'auto', fill: 'FFF176' } } : {}, extra || {}))); br = 0; } return out; };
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
    const FIX = { page: { size: { width: 11906, height: 16838 }, margin: { top: 1300, bottom: 1200, left: 1440, right: 1440 } } }, foot = () => o.numbers ? { default: new D.Footer({ children: [new D.Paragraph({ alignment: AL.c, children: [new D.TextRun({ size: 17, color: '8A8782', children: [D.PageNumber.CURRENT, ' / ', D.PageNumber.TOTAL_PAGES] })] })] }) } : undefined, secs = []; let kept = 0; const close = () => { if (kids.length) secs.push({ properties: FIX, footers: foot(), children: kids.splice(0) }); };
    const parts = o.version === 'both' ? [['md', 'Original'], ['tr', 'Traduction']] : [[o.version === 'trad' ? 'tr' : 'md', '']];
    for (const [key, label] of parts) {
      if (label) { if (kids.length) kids.push(brk()); kids.push(new D.Paragraph({ spacing: { after: 240 }, children: [new D.TextRun({ text: label, color: '8A8782', size: 18 })] })); }
      for (let i = 0; i < pages.length; i++) {
        const p = pages[i], md = key === 'tr' ? (p.tr || p.md) : p.md;
        const fid = o.layout && p.lay ? faithful(D, p, Object.assign({}, o, { key, font: o.auto ? 'auto' : o.font }), nums) : null; if (fid) { kept++; if (o.scans === 'avec' && p.image && key === 'md') { if (kids.length) kids.push(brk()); kids.push(await picture(p.image, 600, 860)); } close(); secs.push({ properties: { page: { size: fid.size, margin: fid.margin } }, children: fid.kids }); continue; }
        if (kids.length && (o.breaks || o.scans === 'avec')) kids.push(brk());
        if (o.scans === 'avec' && p.image && key === 'md') { kids.push(await picture(p.image, 600, 860)); kids.push(brk()); }
        kids.push(...body(md));
      }
    }
    if (o.scans === 'apres') for (const p of pages) if (p.image) { if (kids.length) kids.push(brk()); kids.push(await picture(p.image, 600, 860)); }
    if (!kids.length && !secs.length) kids.push(new D.Paragraph({ children: [] })); close();
    const H = (s, b, a) => ({ run: { font: o.font, size: s, bold: true, color: '111111' }, paragraph: { spacing: { before: b, after: a }, keepNext: true } });
    const doc = new D.Document({
      title: root.DocText.tidy(o.title || ''), creator: o.author || '', description: '',
      styles: { default: { document: { run: { font: o.font || 'Calibri', size: sz }, paragraph: { spacing: { after: 140, line: 276, lineRule: 'auto' } } }, heading1: H(sz + 12, 240, 160), heading2: H(sz + 6, 220, 120), heading3: H(sz + 2, 180, 100) } },
      numbering: { config: nums.map(n => ({ reference: n.ref, levels: [0, 1, 2].map(l => ({ level: l, start: n.start, format: D.LevelFormat.DECIMAL, text: '%' + (l + 1) + '.', alignment: D.AlignmentType.LEFT, style: { paragraph: { indent: { left: 540 + 500 * l, hanging: 360 } } } })) })) },
      sections: secs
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
    if (!P.GlobalWorkerOptions.workerSrc) P.GlobalWorkerOptions.workerSrc = root.Cloud && root.Cloud.libs ? root.Cloud.libs + 'pdf.worker.js' : URL.createObjectURL(new Blob([`importScripts("https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js")`], { type: 'text/javascript' }));
    const d = await P.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, n = Math.min(d.numPages, max);
    for (let i = 1; i <= n; i++) { const pg = await d.getPage(i), v0 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: 2400 / Math.max(v0.width, v0.height) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: g, viewport: v }).promise; await each(c, i, n); }
    const t = d.numPages; d.destroy(); return t;
  }
  root.DocExport = { word, pdf, excel, zip, pdfPages, MIME, asNumber };
})(self);
