/* Klap Scan - texte.
   Le texte d'une page est gardé en Markdown simple :
   # ## ###  - liste  1. liste  > citation  | tableau |  ---  **gras**  *italique*
   ==mot douteux==  {c} ligne centrée  {d} ligne à droite */
(function (root) {
  'use strict';
  const esc = s => s.replace(/([\\*|])/g, '\\$1').replace(/==/g, '\\=\\=');

  function inline(s) { // -> [{x, b, i, m} | {br:1}]
    const out = []; let b = false, i = false, m = false, buf = '';
    const push = () => { if (buf) out.push({ x: buf, b, i, m }); buf = ''; };
    for (let k = 0; k < s.length; k++) {
      const c = s[k], n = s[k + 1];
      if (c === '\\' && n && '\\*|=#->{•.)'.includes(n)) { buf += n; k++; continue; }
      if (c === '\n') { push(); out.push({ br: 1 }); continue; }
      if (c === '*' && n === '*' && s[k + 2] === '*' && ((b && i) || s.indexOf('***', k + 3) > 0)) { push(); b = i = !(b && i); k += 2; continue; }
      if (c === '*' && n === '*' && (b || s.indexOf('**', k + 2) > 0)) { push(); b = !b; k++; continue; }
      if (c === '*' && n !== '*') {
        const al = z => !!z && /[\p{L}\p{N}]/u.test(z), close = i && s[k - 1] !== ' ' && !al(n), open = !i && n && n !== ' ' && !al(s[k - 1]) && /[^ *\\]\*(?![\p{L}\p{N}*])/u.test(s.slice(k + 1));
        if (close || open) { push(); i = !i; continue; }
      }
      if (c === '=' && n === '=' && (m || s.indexOf('==', k + 2) > 0)) { push(); m = !m; k++; continue; }
      buf += c;
    }
    push(); return out;
  }
  const MONTH = /^(jan|f[eé]v|feb|m[aä]r|a[pv]r|ma[iy]|ju[inl]|ao[uû]|aug|sep|o[ck]t|nov|d[eé][cz]|gen|mag|giu|lug|ago|set|ott|dic)/i, isDate = (n, t) => +n >= 1 && +n <= 31 && MONTH.test(t);
  const cells = l => { const o = []; let c = ''; l = l.trim().replace(/^\|/, ''); for (let k = 0; k < l.length; k++) { if (l[k] === '\\' && l[k + 1]) { c += l[k] + l[k + 1]; k++; } else if (l[k] === '|') { o.push(c.trim()); c = ''; } else c += l[k]; } if (c.trim()) o.push(c.trim()); return o.map(z => z.replace(/\s*<br\s*\/?>\s*/gi, '\n')); };

  function parse(md) {
    const L = String(md || '').replace(/\r/g, '').split('\n'), out = []; let para = null;
    const flush = () => { if (para) { out.push({ t: 'p', al: para.al, runs: inline(para.x.join('\n')) }); para = null; } };
    for (let k = 0; k < L.length; k++) {
      let l = L[k].replace(/\s+$/, ''), al = '';
      if (!l.trim()) { flush(); continue; }
      const a = l.match(/^\s*\{([cd])\}\s?(.*)$/); if (a) { al = a[1]; l = a[2]; if (!l.trim()) continue; }
      let x;
      if ((x = l.match(/^\s*(#{1,6})\s+(.*)$/))) { flush(); out.push({ t: 'h', l: Math.min(3, x[1].length), al, runs: inline(x[2]) }); continue; }
      if (/^\s*([-_*])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push({ t: 'hr' }); continue; }
      if (/^\s*\|.*\|/.test(l)) {
        flush(); const rows = []; let head = false;
        while (k < L.length && /^\s*\|/.test(L[k])) { if (/^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(L[k])) { if (rows.length === 1) head = true; } else rows.push(cells(L[k])); k++; } k--;
        const n = Math.max(1, ...rows.map(r => r.length)); if (rows.length) out.push({ t: 'table', head, rows: rows.map(r => Array.from({ length: n }, (_, j) => inline(r[j] || ''))) }); continue;
      }
      if (!al && (x = l.match(/^(\s*)([-•]|\d{1,3}[.)])\s+(.*)$/)) && !isDate(parseInt(x[2]), x[3])) {
        const num = /\d/.test(x[2]); if (!num || !para) { flush(); out.push({ t: 'li', ord: num, n: num ? parseInt(x[2]) : 0, lvl: Math.min(2, (x[1].replace(/\t/g, '  ').length / 2) | 0), runs: inline(x[3]) }); continue; }
      }
      if ((x = l.match(/^\s*>\s?(.*)$/))) { flush(); out.push({ t: 'q', runs: inline(x[1]) }); continue; }
      l = l.trim().replace(/<br\s*\/?>/gi, '\n');
      if (para && para.al === al) para.x.push(l); else { flush(); para = { al, x: [l] }; }
    }
    flush(); return out;
  }

  /* ---------- vers la page ---------- */
  function runsTo(el, runs) {
    for (const r of runs) {
      if (r.br) { el.append(document.createElement('br')); continue; }
      let n = document.createTextNode(r.x); for (const [k, tag] of [['i', 'em'], ['b', 'strong'], ['m', 'mark']]) if (r[k]) { const e = document.createElement(tag); e.append(n); n = e; } el.append(n);
    }
    if (!el.childNodes.length) el.append(document.createElement('br'));
    return el;
  }
  function render(md, host) {
    host.textContent = ''; let list = [];
    for (const b of parse(md)) {
      if (b.t === 'li') {
        while (list.length > b.lvl + 1) list.pop();
        let top = list[list.length - 1];
        if (!top || list.length <= b.lvl && top.lastElementChild) { const n = document.createElement(b.ord ? 'ol' : 'ul'); if (b.ord && b.n > 1) n.start = b.n; (top ? top.lastElementChild : host).append(n); list.push(n); top = n; }
        else if ((top.tagName === 'OL') !== b.ord || (b.ord && b.n !== (top.start || 1) + [...top.children].filter(z => z.tagName === 'LI').length)) { const n = document.createElement(b.ord ? 'ol' : 'ul'); if (b.ord && b.n > 1) n.start = b.n; top.after(n); list[list.length - 1] = n; top = n; }
        top.append(runsTo(document.createElement('li'), b.runs)); continue;
      }
      list = [];
      if (b.t === 'hr') { host.append(document.createElement('hr')); continue; }
      if (b.t === 'table') {
        const w = document.createElement('div'); w.className = 'tw'; const t = document.createElement('table'); w.append(t);
        b.rows.forEach((r, i) => { const tr = t.insertRow(); r.forEach(c => { const td = document.createElement(b.head && !i ? 'th' : 'td'); runsTo(td, c); tr.append(td); }); }); host.append(w); continue;
      }
      const e = runsTo(document.createElement(b.t === 'h' ? 'h' + b.l : b.t === 'q' ? 'blockquote' : 'p'), b.runs); if (b.al) e.style.textAlign = b.al === 'c' ? 'center' : 'right'; host.append(e);
    }
    if (!host.childNodes.length) { const p = document.createElement('p'); p.append(document.createElement('br')); host.append(p); }
    return host;
  }

  /* ---------- depuis la page (éditeur) ---------- */
  const BLOCK = /^(P|DIV|H[1-6]|UL|OL|LI|TABLE|BLOCKQUOTE|HR|TBODY|THEAD|TR)$/;
  function inl(node) {
    let s = '';
    for (const c of node.childNodes) {
      if (c.nodeType === 3) s += esc(c.data.replace(/[\u00a0\n]/g, ' ').replace(/\u200b/g, ''));
      else if (c.nodeType === 1) {
        const T = c.tagName; if (T === 'BR') { s += '\n'; continue; } if (T === 'UL' || T === 'OL') continue;
        let x = inl(c); const st = c.style || {}, wrap = (t, k) => { const m = t.match(/^(\s*)([\s\S]*?)(\s*)$/); return m[2] ? m[1] + m[2].split('\n').map(z => z.trim() ? k + z.trim() + k : z).join('\n') + m[3] : t; };
        if (T === 'EM' || T === 'I' || st.fontStyle === 'italic') x = wrap(x, '*');
        if (T === 'STRONG' || T === 'B' || (st.fontWeight && (st.fontWeight === 'bold' || +st.fontWeight >= 600))) x = wrap(x, '**');
        if (T === 'MARK') x = wrap(x, '=='); s += x;
      }
    }
    return s;
  }
  function serialize(host) {
    const out = [];
    const guard = t => t.split('\n').map(l => l.replace(/^(\s*\d{1,3})([.)])(?=\s)/, (m, a, b) => isDate(parseInt(a), l.slice(m.length).trim()) ? m : a + '\\' + b).replace(/^(\s*)([#>]|[-•](?=\s)|\{(?=[cd]\}))/, '$1\\$2')).join('\n');
    const lists = (ul, lvl) => {  let n = ul.tagName === 'OL' ? (ul.start || 1) : 0; const a = []; for (const li of ul.children) { if (li.tagName === 'UL' || li.tagName === 'OL') { a.push(...lists(li, lvl + 1)); continue; } a.push('  '.repeat(lvl) + (n ? n++ + '. ' : '- ') + inl(li).trim().replace(/\n+/g, ' ')); for (const s of li.children) if (s.tagName === 'UL' || s.tagName === 'OL') a.push(...lists(s, lvl + 1)); } return a; };
    const walk = el => {
      let loose = '';
      const flush = () => { if (loose.trim()) out.push(guard(loose.trim())); loose = ''; };
      for (const c of el.childNodes) {
        if (c.nodeType === 3) { loose += esc(c.data.replace(/[\u00a0\n]/g, ' ')); continue; } if (c.nodeType !== 1) continue;
        const T = c.tagName;
        if (!BLOCK.test(T)) { if (T === 'BR') loose += '\n'; else { const d = document.createElement('div'); d.append(c.cloneNode(true)); loose += inl(d); } continue; }
        flush();
        if (T === 'HR') out.push('---');
        else if (T === 'UL' || T === 'OL') out.push(lists(c, 0).join('\n'));
        else if (T === 'TABLE') { const r = [...c.rows].map(tr => '| ' + [...tr.cells].map(td => inl(td).trim().replace(/\n+/g, '<br>')).join(' | ') + ' |'); if (r.length && c.rows[0].cells[0] && c.rows[0].cells[0].tagName === 'TH') r.splice(1, 0, '|' + ' --- |'.repeat(c.rows[0].cells.length)); out.push(r.join('\n')); }
        else if (T !== 'BLOCKQUOTE' && [...c.children].some(k => BLOCK.test(k.tagName))) walk(c);
        else {
          const x = inl(c).replace(/\n+$/, '').trim(); if (!x) continue; const a = c.style.textAlign, al = a === 'center' ? '{c} ' : a === 'right' || a === 'end' ? '{d} ' : '';
          if (/^H\d/.test(T)) out.push(al + '#'.repeat(Math.min(3, +T[1])) + ' ' + x.replace(/\n+/g, ' '));
          else if (T === 'BLOCKQUOTE') out.push(x.split('\n').map(l => '> ' + l).join('\n'));
          else out.push((al ? x : guard(x)).split('\n').map(l => al + l).join('\n'));
        }
      }
      flush();
    };
    walk(host); return out.join('\n\n');
  }

  const runText = r => r.map(x => x.br ? '\n' : x.x).join('');
  function plain(md) {
    const o = []; let p = '';
    for (const b of parse(md)) {
      const kind = b.t === 'li' ? 'li' + (b.ord && b.n === 1 && !b.lvl ? '1' : '') : b.t;
      if (o.length && !(b.t === 'li' && p.startsWith('li') && kind !== 'li1')) o.push('');
      if (b.t === 'hr') o.push('----------'); else if (b.t === 'table') for (const r of b.rows) o.push(r.map(c => runText(c).replace(/\n/g, ' ')).join('\t')); else if (b.t === 'li') o.push('  '.repeat(b.lvl) + (b.ord ? b.n + '. ' : '- ') + runText(b.runs)); else o.push(runText(b.runs)); p = kind;
    }
    return o.join('\n');
  }
  const doubts = md => (String(md || '').match(/==[^=\n]+==/g) || []).length + (String(md || '').match(/\[illisible\]/g) || []).length;
  const words = md => (plain(md).match(/[\p{L}\p{N}][\p{L}\p{N}'’.-]*/gu) || []).length;
  const tables = md => parse(md).filter(b => b.t === 'table').map(b => { const r = b.rows.map(r => r.map(runText)); r.head = b.head; return r; });
  const tidy = t => String(t).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
  root.DocText = { parse, render, serialize, plain, doubts, words, tables, inline, runText, tidy };
})(typeof self !== 'undefined' ? self : globalThis);
