/* Klap Scan - mode autonome (hors de Claude) : lecture du texte et classement directement sur l'appareil.
   Aucune photo ni aucun texte n'est envoyé. Le moteur de lecture (Tesseract) est téléchargé à la première utilisation. */
(function (root) {
  'use strict';
  const on = !(root.claude && root.claude.use), C = root.Cloud; C.LOCAL = on; if (!on) return;
  const CDN = 'https://cdn.jsdelivr.net/npm/', LANG = { fra: 'français', deu: 'allemand', eng: 'anglais', ita: 'italien', spa: 'espagnol', por: 'portugais' }; C.LANGS = LANG;
  let engine = null, key = '', tell = null;
  const load = () => root.Tesseract ? Promise.resolve() : new Promise((ok, ko) => { const s = document.createElement('script'); s.src = CDN + 'tesseract.js@5.1.1/dist/tesseract.min.js'; s.onload = ok; s.onerror = () => { s.remove(); ko({ code: 'moteur' }); }; document.head.append(s); });
  async function reader(langs) {
    const k = langs.join('+'); if (engine && key === k) return engine; if (engine) { const e = await engine.catch(() => null); if (e) await e.terminate(); }
    key = k; engine = (async () => { await load(); const w = await root.Tesseract.createWorker(langs, 1, { workerPath: CDN + 'tesseract.js@5.1.1/dist/worker.min.js', corePath: CDN + 'tesseract.js-core@5.1.1', logger: m => { if (tell) tell(m); }, errorHandler: () => {} }); await w.setParameters({ tessedit_pageseg_mode: '4', preserve_interword_spaces: '1', user_defined_dpi: '220' }); return w; })();
    engine.catch(() => { engine = null; }); return engine;
  }

  /* ---------- lignes lues -> texte mis en forme ---------- */
  const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  function toMarkdown(data, W, book) {
    const L = []; for (const b of data.blocks || []) for (const p of b.paragraphs || []) for (const l of p.lines || []) { const w = (l.words || []).filter(z => z.text.trim() && !/^[|[\]{}_~`'"‘’“”.,:;°*«»=-]$/.test(z.text.trim()) && !(z.confidence < 25 && z.text.trim().length < 3)); if (w.length && !(w.every(z => z.confidence < 55) && w.map(z => z.text).join('').replace(/[^\p{L}\p{N}]/gu, '').length < 7) && /[\p{L}\p{N}]/u.test(w.map(z => z.text).join(''))) L.push(w.map(z => ({ t: z.text.trim(), c: z.confidence, x0: z.bbox.x0, x1: z.bbox.x1, y0: z.bbox.y0, y1: z.bbox.y1 }))); }
    let words = L.flat(); if (!words.length) return ''; const H = med(words.filter(w => w.t.length > 2).map(w => w.y1 - w.y0)) || 20;
    // même hauteur = même ligne, même si le moteur l'a coupée en plusieurs blocs
    const rows = []; for (const l of L) { const y = med(l.map(w => (w.y0 + w.y1) / 2)), h = med(l.map(w => w.y1 - w.y0)); const r = rows.find(z => Math.abs(z.y - y) < Math.min(z.h, h) * .45 && !z.w.some(a => l.some(b => a.x0 < b.x1 - 2 && b.x0 < a.x1 - 2))); if (r) r.w.push(...l); else rows.push({ y, h, w: [...l] }); }
    rows.sort((a, b) => a.y - b.y); const L0 = Math.min(...words.map(w => w.x0)), R0 = Math.max(...words.map(w => w.x1)), span = R0 - L0;
    const say = w => { const t = w.t.replace(/([\\*|])/g, '\\$1').replace(/==/g, ''); return w.c < 62 && /[\p{L}\p{N}]/u.test(t) ? '==' + t + '==' : t; }, join = ws => ws.map(say).join(' ').replace(/== ==/g, ' ');
    for (const r of rows) { r.w.sort((a, b) => a.x0 - b.x0); r.x0 = r.w[0].x0; r.x1 = r.w[r.w.length - 1].x1; r.cap = med(r.w.map(w => w.y1 - w.y0)); r.top = Math.min(...r.w.map(w => w.y0)); r.bot = Math.max(...r.w.map(w => w.y1)); r.cells = [[r.w[0]]]; for (let i = 1; i < r.w.length; i++) { if (r.w[i].x0 - r.w[i - 1].x1 > H * (book ? 3 : 1.35)) r.cells.push([r.w[i]]); else r.cells[r.cells.length - 1].push(r.w[i]); } }
    const out = []; let para = null; const flush = () => { if (para) { out.push(para.al + para.t.replace(/^(\s*)([#>])/, '$1\\$2')); para = null; } };
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.cells.length > 1) { // tableau : au moins deux rangées d'affilée avec des colonnes qui tombent en face
        let j = i, two = 0; while (j < rows.length && (rows[j].cells.length > 1 || (two && rows[j + 1] && rows[j + 1].cells.length > 1 && rows[j].x1 - rows[j].x0 < span * .5)) && (j === i || rows[j].top - rows[j - 1].bot < H * 3)) { if (rows[j].cells.length > 1) two++; j++; }
        if (two > (book ? 2 : 1)) {
          const best = rows.slice(i, j).reduce((a, b) => b.cells.length > a.cells.length ? b : a), cols = best.cells.map(c => [c[0].x0, c[c.length - 1].x1]);
          for (const q of rows.slice(i, j)) for (const c of q.cells) { const a = c[0].x0, b = c[c.length - 1].x1, hit = cols.filter(k => a < k[1] && b > k[0]); if (hit.length === 1) { hit[0][0] = Math.min(hit[0][0], a); hit[0][1] = Math.max(hit[0][1], b); } }
          const tb = rows.slice(i, j).map(q => { const o = cols.map(() => []); for (const c of q.cells) { const a = c[0].x0, b = c[c.length - 1].x1, m = cols.map(k => Math.min(b, k[1]) - Math.max(a, k[0])); o[m.indexOf(Math.max(...m))].push(join(c)); } return o.map(z => z.join(' ')); });
          const head = tb.length > 2 && tb[0].every(c => c && !/^\W*\d/.test(c)); flush(); out.push(tb.map((z, k) => '| ' + z.join(' | ') + ' |' + (head && !k ? '\n|' + ' --- |'.repeat(cols.length) : '')).join('\n')); i = j - 1; continue;
        }
      }
      const t = join(r.w), gap = i ? r.top - rows[i - 1].bot : 0, width = r.x1 - r.x0, right = r.x0 > L0 + span * .52 && r.x1 > R0 - span * .06, mid = !right && Math.abs((r.x0 + r.x1) / 2 - W / 2) < W * .03 && r.x0 > L0 + span * .16 && width < span * .7, al = right ? '{d} ' : mid ? '{c} ' : '';
      if (r.cap > H * 1.42 && med(r.w.map(w => w.c)) > 70 && t.length < 90 && r.w.length < 14) { flush(); out.push(al + (r.cap > H * 1.8 ? '# ' : '## ') + t.replace(/==/g, '')); continue; }
      const li = t.match(/^(?:==)?[•●▪◦»·o](?:==)?\s+(.+)$/) || t.match(/^[-–]\s+(.+)$/); if (li) { flush(); out.push('- ' + li[1]); continue; }
      const prev = rows[i - 1], near = para && para.al === al && gap < H * 1.05 && Math.abs(r.cap - prev.cap) < H * .5; if (!near) { flush(); para = { al, t }; continue; }
      const full = prev.x1 > R0 - span * .16; // la ligne du dessus va jusqu'au bord : même paragraphe
      if (!full || al) para.t += '\n' + t; else if (/\p{L}-(==)?$/u.test(para.t) && /^(==)?\p{Ll}/u.test(t)) para.t = para.t.replace(/-(==)?$/, '$1') + t; else para.t += ' ' + t;
    }
    flush(); let md = ''; out.forEach((b, i) => { md += (i ? (/^- /.test(b) && /^- /.test(out[i - 1]) ? '\n' : '\n\n') : '') + b; }); return md;
  }

  const AI = C.AI, say0 = AI.say; AI.say = e => e && e.code === 'moteur' ? 'Le module de lecture n’a pas pu être téléchargé. Vérifie ta connexion et réessaie.' : e && e.code ? say0(e) : 'La lecture a échoué. Réessaie.';
  AI.ok = async () => { AI.max = 1; return true; };
  const small = async (blob, deg) => { const u = URL.createObjectURL(blob), i = new Image(); i.src = u; await i.decode(); const k = 1700 / Math.max(i.naturalWidth, i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k, c = document.createElement('canvas'), s = deg % 180; c.width = s ? h : w; c.height = s ? w : h; const g = c.getContext('2d'); g.translate(c.width / 2, c.height / 2); g.rotate(deg * Math.PI / 180); g.drawImage(i, -w / 2, -h / 2, w, h); URL.revokeObjectURL(u); return c; };
  async function noRules(blob) { // efface les filets des tableaux, qui gênent la lecture des chiffres
    const b = await createImageBitmap(blob), W = b.width, H = b.height, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(b, 0, 0); b.close(); const im = g.getImageData(0, 0, W, H), d = im.data, N = W * H, k = new Uint8Array(N), kill = new Uint8Array(N); for (let i = 0; i < N; i++) k[i] = d[i * 4] < 185 ? 1 : 0;
    const scan = (n, m, at, min) => { for (let a = 1; a < n - 1; a++) { let run = 0, hole = 0; for (let z = 0; z <= m; z++) { const i = z < m ? at(a, z) : -1, on = i >= 0 && (k[i] || k[at(a - 1, z)] || k[at(a + 1, z)]); if (on) { run++; hole = 0; } else if (run && hole < 2 && z < m) { hole++; run++; } else { if (run > min) for (let y = z - run; y < z; y++) for (let e = -2; e <= 2; e++) if (a + e >= 0 && a + e < n) kill[at(a + e, y)] = 1; run = hole = 0; } } } };
    const thin = (i, step) => { let t = 0; for (let e = -5; e <= 5; e++) { const j = i + e * step; if (j >= 0 && j < N && k[j]) t++; } return t <= 7; };
    scan(H, W, (a, z) => a * W + z, Math.max(90, W * .07)); const hz = kill.slice(); kill.fill(0); scan(W, H, (a, z) => z * W + a, Math.max(75, H * .036)); for (let i = 0; i < N; i++) if ((hz[i] && thin(i, W)) || (kill[i] && thin(i, 1))) d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255;
    g.putImageData(im, 0, 0); return c;
  }
  AI.read = async (images, o) => {
    const langs = o.langs && o.langs.length ? o.langs : ['fra', 'deu', 'eng'], stop = () => { if (o.signal.aborted) throw { code: 'cancelled' }; };
    tell = m => { if (o.signal.aborted) return; const p = Math.round((m.progress || 0) * 100); o.onText(/recogn/.test(m.status) ? `Lecture du texte : ${p} %` : 'Préparation de la lecture (plus long la première fois)...'); };
    try {
      const w = await reader(langs); stop(); const im = images[0], size = await createImageBitmap(im).then(b => { const s = [b.width, b.height]; b.close(); return s; }); const r = (await w.recognize(await noRules(im), {}, { blocks: true, text: true })).data; stop();
      const sure = (r.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).filter(z => z.confidence > 75 && /\p{L}{4}/u.test(z.text)).length;
      if (!o.fresh && sure < 6) { // peu lisible : la page est peut-être couchée
        let best = [Math.max(6, sure * 2), 0]; for (const deg of [90, 270, 180]) { const q = (await w.recognize(await small(im, deg), {}, { blocks: true })).data, n = (q.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).filter(z => z.confidence > 70 && /\p{L}{4}/u.test(z.text)).length; stop(); if (n > best[0]) best = [n, deg]; } if (best[1]) return { rot: best[1] };
      }
      const md = toMarkdown(r, size[0], o.book); if (!/[\p{L}\p{N}]{2}/u.test(md) || (r.confidence < 30 && sure < 2)) return { text: '[page vide]' }; return { text: md };
    } finally { tell = null; }
  };

  /* ---------- titre, type, date, langue, paiement : règles simples ---------- */
  const MO = { jan: 1, fév: 2, fev: 2, feb: 2, mar: 3, mär: 3, avr: 4, apr: 4, mai: 5, may: 5, mag: 5, juin: 6, jun: 6, giu: 6, juil: 7, jul: 7, lug: 7, aoû: 8, aou: 8, aug: 8, ago: 8, sep: 9, set: 9, oct: 10, okt: 10, ott: 10, nov: 11, déc: 12, dec: 12, dez: 12, dic: 12 };
  const iso = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const t = new Date(y, m - 1, d); return y > 1950 && y < 2100 && t.getMonth() === m - 1 && t.getDate() === +d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null; };
  function dates(t) { const o = [], add = (m, v) => v && o.push({ i: m.index, v }); for (const m of t.matchAll(/\b(\d{1,2})[./](\d{1,2})[./](\d{4}|\d{2})\b/g)) add(m, iso(m[3], +m[2], +m[1])); for (const m of t.matchAll(/\b(\d{1,2})\.?(?:er)?\s+(\p{L}{3,9})\.?\s+(\d{4})\b/giu)) { const k = m[2].toLowerCase(), n = MO[k.slice(0, 4)] || MO[k.slice(0, 3)]; if (n) add(m, iso(m[3], n, +m[1])); } for (const m of t.matchAll(/\b(\d{4})-(\d\d)-(\d\d)\b/g)) add(m, iso(m[1], +m[2], +m[3])); return o.sort((a, b) => a.i - b.i); }
  const WORDS = { français: /\b(le|la|les|des|une|vous|nous|pour|avec|votre|est|dans|sur|et|du)\b/gi, allemand: /\b(der|die|das|und|ist|nicht|sie|wir|für|mit|den|ein|eine|bis|zum|zur|bei|ihre?)\b/gi, anglais: /\b(the|and|of|to|for|with|your|you|is|this|are|be)\b/gi, italien: /\b(il|di|che|per|una|con|del|della|sono|gli|è|nostro)\b/gi, espagnol: /\b(el|los|las|una|para|con|por|del|que|su|es)\b/gi, portugais: /\b(o|os|uma|para|com|não|seu|em|são|dos)\b/gi };
  const TYPE = [['Reçu', /\b(ticket|quittung|kassenbon|re[çc]u|merci (de|et|à|a)|carte|bar)\b/i, 2], ['Devis', /\b(devis|offerte|kostenvoranschlag|preventivo|quote)\b/i, 5], ['Facture', /\b(facture|rechnung|invoice|fattura|abrechnung|d[ée]compte|montant|betrag|iban|zahlbar)\b/i, 3], ['Contrat', /\b(contrat|vertrag|contratto|convention|bail|mietvertrag|agreement)\b/i, 4], ['Administratif', /\b(attestation|certificat|bescheinigung|bestätigung|commune|gemeinde|steuer|imp[ôo]ts?|formulaire|amt)\b/i, 3], ['Courrier', /\b(madame|monsieur|sehr geehrte|dear|gentile|cordialement|freundliche gr[üu]sse|salutations)\b/i, 2.5]];
  AI.analyse = async text => {
    const flat = text.replace(/==/g, ''), low = flat.slice(0, 9000), lines = flat.split('\n').map(l => l.trim()).filter(l => /\p{L}{3}/u.test(l));
    let lang = '', top = 2; for (const [l, re] of Object.entries(WORDS)) { const n = (low.match(re) || []).length; if (n > top) { top = n; lang = l; } }
    let type = 'Autre', bs = 0; for (const [t, re, k] of TYPE) { const n = (low.match(new RegExp(re.source, 'gi')) || []).length, s = n ? k + Math.min(n, 4) : 0; if (s > bs) { bs = s; type = t; } }
    const ds = dates(low), date = ds.length ? ds[0].v : null; let due = null; for (const d of ds) if (d.v !== date && /(payer|payable|[ée]ch[ée]ance|d[ée]lai|avant le|jusqu|au plus tard|zahlbar|f[äa]llig|bis (zum|am|sp[äa]testens)|frist|due|entro|scadenza)[^\n]{0,60}$/i.test(low.slice(Math.max(0, d.i - 90), d.i))) { due = d.v; break; }
    let iban = ''; for (const m of low.matchAll(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]){11,30}/g)) { let v = m[0].replace(/ /g, ''); const n = { CH: 21, LI: 21, FR: 27, DE: 22, IT: 27, AT: 20, BE: 16, LU: 20, ES: 24 }[v.slice(0, 2)]; if (n) v = v.slice(0, n); if (AI.iban(v)) { iban = v; break; } }
    const am = [...low.matchAll(/(?:total|montant|betrag|somme|zu zahlen|à payer|saldo|solde)[^\n\d]{0,40}(?:CHF|EUR|€|Fr\.?)?\s*(-?\d[\d'’ ]*[.,]\d{2})/gi)].pop() || [...low.matchAll(/(?:CHF|EUR|€)\s*(-?\d[\d'’ ]*[.,]\d{2})/g)].pop(), cur = /EUR|€/.test(low) && !/CHF|Fr\./.test(low) ? 'EUR ' : 'CHF ', amount = am ? cur + am[1].trim() : '', ref = (low.match(/\b\d{2}(?: \d{5}){5}\b|\bRF\d{2}[ A-Z0-9]{4,24}/) || [''])[0];
    const head = (lines.find(l => l.length > 6 && l.length < 70 && /(facture|rechnung|devis|offerte|contrat|vertrag|attestation|d[ée]compte|convocation|quittung|mahnung|rappel|bescheinigung)/i.test(l)) || lines.find(l => l.length > 5 && l.length < 60) || '').replace(/\t.*/, ''), who = (lines.find(l => /\b(SA|AG|GmbH|S[àa]rl|SARL|SAS|Ltd|Inc|Verein|Association|Commune|Stadt|Ville)\b/.test(l) && l.length < 60) || '').split(/[,\t]/)[0];
    const title = (who && head && !head.includes(who) ? head + ' ' + who : head || who).replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').slice(0, 80), fields = []; if (who) fields.push({ l: 'Émetteur', v: who }); if (amount) fields.push({ l: 'Montant repéré', v: amount }); const mail = low.match(/[\w.+-]+@[\w-]+\.[\w.]{2,}/), tel = low.match(/(?:\+\d{2}|0)(?:[ ./]?\d){8,11}/); if (mail) fields.push({ l: 'Mail', v: mail[0] }); if (tel) fields.push({ l: 'Téléphone', v: tel[0].trim() });
    return { title, type, date, due, pay: iban ? { to: who, iban, amount, ref } : null, lang, fields };
  };

  /* ---------- traduction : celle du navigateur quand elle existe (Chrome sur ordinateur) ---------- */
  const CODE = { français: 'fr', allemand: 'de', anglais: 'en', italien: 'it', espagnol: 'es', portugais: 'pt', néerlandais: 'nl', polonais: 'pl', turc: 'tr', ukrainien: 'uk' };
  C.trLangs = Object.keys(CODE); C.canTranslate = 'Translator' in root;
  AI.text = async (kind, md, arg, onText, signal, from) => {
    const a = CODE[from], b = CODE[arg]; if (kind !== 'tr' || !C.canTranslate || !a || !b || a === b) throw { code: 'langue' }; if (await root.Translator.availability({ sourceLanguage: a, targetLanguage: b }) === 'unavailable') throw { code: 'langue' };
    const t = await root.Translator.create({ sourceLanguage: a, targetLanguage: b, signal }), out = []; for (const l of md.replace(/==/g, '').split('\n')) { if (signal && signal.aborted) throw { code: 'cancelled' }; const m = l.match(/^(\s*(?:\{[cd]\} )?(?:#{1,3} |- |\d+[.)] |> )?)(.*)$/); if (!m[2].trim() || /^\|[\s|:-]+$/.test(l)) out.push(l); else if (/^\|/.test(l)) { const c = l.split('|').slice(1, -1), z = []; for (const x of c) z.push(/\p{L}{2}/u.test(x) ? await t.translate(x.trim()) : x.trim()); out.push('| ' + z.join(' | ') + ' |'); } else out.push(m[1] + (/\p{L}{2}/u.test(m[2]) ? await t.translate(m[2]) : m[2])); if (onText) onText(out.join('\n')); }
    return out.join('\n');
  };
  const say1 = AI.say; AI.say = e => e && e.code === 'langue' ? 'Cette traduction n’est pas disponible dans ce navigateur.' : say1(e);

  /* ---------- enregistrer / partager ---------- */
  C.Save.canShare = !!(navigator.canShare && root.matchMedia('(pointer:coarse)').matches && navigator.canShare({ files: [new File(['a'], 'a.pdf', { type: 'application/pdf' })] }));
  const down = f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f.blob); a.download = f.name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
  C.Save.many = async files => {
    if (C.Save.canShare) { const l = files.map(f => new File([f.blob], f.name, { type: f.blob.type })); if (navigator.canShare({ files: l })) try { await navigator.share({ files: l }); return 'saved'; } catch (e) { if (e.name === 'AbortError') return 'declined'; } }
    for (const f of files) { down(f); if (files.length > 1) await new Promise(r => setTimeout(r, 450)); } return 'saved';
  };
  C.Save.file = (name, blob) => C.Save.many([{ name, blob }]);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && document.querySelector('link[rel=manifest]')) navigator.serviceWorker.register('sw.js').catch(() => {});
})(self);
