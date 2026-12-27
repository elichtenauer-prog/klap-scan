/* Klap Scan - moteur image.
   Détection du document, redressement de perspective, filtres.
   Aucun accès au DOM : le même fichier tourne dans la page et dans un worker. */
(function (root) {
  'use strict';

  /* ---------- outils ---------- */
  function boxBlur(src, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
    for (let y = 0; y < h; y++) {
      let s = 0; const o = y * w;
      for (let x = -r; x <= r; x++) s += src[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        tmp[o + x] = s / n;
        s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        out[y * w + x] = s / n;
        s += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
    return out;
  }

  function otsu(v) {
    const hist = new Float64Array(256);
    for (let i = 0; i < v.length; i++) hist[Math.max(0, Math.min(255, v[i] | 0))]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let wB = 0, sB = 0, best = 0, t = 127;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue;
      const wF = v.length - wB; if (!wF) break;
      sB += i * hist[i];
      const d = sB / wB - (sum - sB) / wF, b = wB * wF * d * d;
      if (b > best) { best = b; t = i; }
    }
    return t;
  }

  function erode(m, w, h, inv) { // inv=1 : dilatation
    const o = new Uint8Array(m.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const a = m[i], b = x ? m[i - 1] : a, c = x < w - 1 ? m[i + 1] : a, d = y ? m[i - w] : a, e = y < h - 1 ? m[i + w] : a;
      o[i] = inv ? (a | b | c | d | e) : (a & b & c & d & e);
    }
    return o;
  }

  function components(m, w, h) {
    const lab = new Int32Array(w * h), stack = new Int32Array(w * h), list = []; let id = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || lab[s]) continue;
      id++; let top = 0, area = 0; stack[top++] = s; lab[s] = id;
      while (top) {
        const i = stack[--top], x = i % w, y = (i / w) | 0; area++;
        if (x && m[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack[top++] = i - 1; }
        if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack[top++] = i + 1; }
        if (y && m[i - w] && !lab[i - w]) { lab[i - w] = id; stack[top++] = i - w; }
        if (y < h - 1 && m[i + w] && !lab[i + w]) { lab[i + w] = id; stack[top++] = i + w; }
      }
      list.push({ id, area });
    }
    list.sort((a, b) => b.area - a.area);
    return { lab, list };
  }

  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function hullOf(lab, id, w, h) {
    const pts = [];
    for (let y = 0; y < h; y++) {
      let a = -1, b = -1;
      for (let x = 0; x < w; x++) if (lab[y * w + x] === id) { if (a < 0) a = x; b = x; }
      if (a >= 0) { pts.push([a, y]); if (b !== a) pts.push([b, y]); }
    }
    pts.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    lo.pop(); up.pop();
    return lo.concat(up);
  }
  function areaOf(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - a[1] * b[0]; } return Math.abs(s) / 2; }
  function inter(a, b, c, d) {
    const x1 = a[0], y1 = a[1], x2 = b[0], y2 = b[1], x3 = c[0], y3 = c[1], x4 = d[0], y4 = d[1];
    const D = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4); if (Math.abs(D) < 1e-6) return null;
    const A = x1 * y2 - y1 * x2, B = x3 * y4 - y3 * x4;
    return [(A * (x3 - x4) - (x1 - x2) * B) / D, (A * (y3 - y4) - (y1 - y2) * B) / D];
  }
  /* réduit l'enveloppe à 4 côtés en supprimant à chaque fois le côté qui ajoute le moins de surface */
  function toQuad(hull, w, h) {
    let p = hull.map(q => q.slice()); if (p.length < 4) return null;
    while (p.length > 4) {
      const n = p.length; let best = Infinity, bi = -1, bp = null;
      for (let i = 0; i < n; i++) {
        const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n], x = inter(a, b, d, c);
        if (!x) continue;
        if (cross(b, c, x) * cross(b, c, a) > 0) continue; // le point doit tomber à l'extérieur du côté supprimé
        if (x[0] < -w * .25 || x[0] > w * 1.25 || x[1] < -h * .25 || x[1] > h * 1.25) continue;
        const add = Math.abs(cross(b, c, x)) / 2;
        if (add < best) { best = add; bi = i; bp = x; }
      }
      if (bi < 0) return null;
      const j = (bi + 1) % n; p[bi] = bp; p.splice(j, 1);
    }
    return p;
  }
  function orderQuad(q) { // haut-gauche, haut-droite, bas-droite, bas-gauche
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let k = 0, m = Infinity; s.forEach((p, i) => { const v = p[0] + p[1]; if (v < m) { m = v; k = i; } });
    return [0, 1, 2, 3].map(i => s[(k + i) % 4]);
  }
  function convexOk(q) {
    for (let i = 0; i < 4; i++) {
      const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
      const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
      const l1 = Math.hypot(...v1), l2 = Math.hypot(...v2); if (l1 < 8 || l2 < 8) return false;
      const ang = Math.acos((v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)) * 180 / Math.PI;
      if (ang < 48 || ang > 132) return false;
      if (cross(a, b, c) <= 0) return false;
    }
    return true;
  }

  function gradient(L, w, h, keep) {
    const g = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = L[i + 1 - w] + 2 * L[i + 1] + L[i + 1 + w] - L[i - 1 - w] - 2 * L[i - 1] - L[i - 1 + w];
      const gy = L[i + w - 1] + 2 * L[i + w] + L[i + w + 1] - L[i - w - 1] - 2 * L[i - w] - L[i - w + 1];
      g[i] = Math.hypot(gx, gy) / 4; if (keep) { keep.gx[i] = gx; keep.gy[i] = gy; }
    }
    return g;
  }

  /* pour chaque côté : part des points qui tombent sur un vrai contour,
     avec une teinte différente de part et d'autre (écarte les filets de tableaux et le texte) */
  function support(q, F, thr) {
    const { g, w, h, L, cr, cb } = F, out = []; let bright = 0, bn = 0;
    const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2;
    for (let s = 0; s < 4; s++) {
      const a = q[s], b = q[(s + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]); let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      if ((cx - a[0]) * nx + (cy - a[1]) * ny < 0) { nx = -nx; ny = -ny; } // vers l'intérieur
      let ok = 0, n = 0, edge = 0;
      for (let t = .03; t <= .97; t += .02) {
        const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t; n++;
        if (px < 3 || py < 3 || px > w - 4 || py > h - 4) { edge++; continue; }
        let m = 0;
        for (let d = -2; d <= 2; d++) { const x = Math.round(px + nx * d), y = Math.round(py + ny * d); if (x > 0 && y > 0 && x < w - 1 && y < h - 1) m = Math.max(m, g[y * w + x]); }
        const at = k => Math.max(0, Math.min(h - 1, Math.round(py + ny * k))) * w + Math.max(0, Math.min(w - 1, Math.round(px + nx * k))), i = at(5), o = at(-5);
        const dL = L[i] - L[o], dif = Math.hypot(dL, 2 * (cr[i] - cr[o]), 2 * (cb[i] - cb[o])); bright += dL > 0 ? 1 : 0; bn++;
        if (m > thr && dif > 5) ok++; else if (m > thr * .6 && dif > 4) ok += .5;
      }
      out.push([ok / n, edge / n]);
    }
    const cut = out.filter(o => o[1] > .5).length, credit = cut === 1 ? .86 : .45;
    for (let k = 0; k < 4; k++) out[k] = out[k][0] + out[k][1] * credit;
    out.bright = bn ? bright / bn : .5;
    return out;
  }

  /* droites dominantes (Hough) : retrouve le papier clair sur fond clair */
  function houghQuads(F, thr) {
    const { g, w, h, gx, gy } = F, NT = 180, R = Math.hypot(w, h), NR = Math.ceil(R) * 2 + 2, acc = new Float32Array(NT * NR);
    const C = [], S = []; for (let t = 0; t < NT; t++) { C.push(Math.cos(t * Math.PI / NT)); S.push(Math.sin(t * Math.PI / NT)); }
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, v = g[i]; if (v < thr) continue;
      const ux = gx[i], uy = gy[i], horiz = Math.abs(ux) > Math.abs(uy); // amincit le contour
      if (horiz ? (v < g[i - 1] || v < g[i + 1]) : (v < g[i - w] || v < g[i + w])) continue;
      const th = ((Math.atan2(uy, ux) / Math.PI * NT) % NT + NT) % NT;
      for (let k = -5; k <= 5; k++) { const t = ((Math.round(th) + k) % NT + NT) % NT; acc[t * NR + Math.round(x * C[t] + y * S[t] + R)] += Math.min(v, 40) > 20 ? 1.15 : 1; }
    }
    const V = [], H = [], need = Math.min(w, h) * .16;
    for (let it = 0; it < 60 && (V.length < 11 || H.length < 11); it++) {
      let m = 0, mi = -1; for (let i = 0; i < acc.length; i++) if (acc[i] > m) { m = acc[i]; mi = i; }
      if (m < need) break;
      const t = (mi / NR) | 0, r = mi % NR, a = t * 180 / NT, ln = { t, r: r - R, m };
      if (a < 45 || a > 135) { if (V.length < 11) V.push(ln); } else if (H.length < 11) H.push(ln);
      for (let dt = -4; dt <= 4; dt++) { let tt = t + dt, sg = 1; if (tt < 0) { tt += NT; sg = -1; } if (tt >= NT) { tt -= NT; sg = -1; } const c = sg > 0 ? r : Math.round(2 * R - r); for (let dr = -5; dr <= 5; dr++) { const k = c + dr; if (k >= 0 && k < NR) acc[tt * NR + k] = 0; } }
    }
    // les bords de la photo peuvent couper la feuille
    V.push({ t: 0, r: 0, m: 0 }, { t: 0, r: w - 1, m: 0 }); H.push({ t: 90, r: 0, m: 0 }, { t: 90, r: h - 1, m: 0 });
    const X = (p, q) => { const D = C[p.t] * S[q.t] - S[p.t] * C[q.t]; return Math.abs(D) < .3 ? null : [(p.r * S[q.t] - S[p.t] * q.r) / D, (C[p.t] * q.r - p.r * C[q.t]) / D]; };
    const out = [];
    for (let a = 0; a < V.length; a++) for (let b = a + 1; b < V.length; b++) for (let c = 0; c < H.length; c++) for (let d = c + 1; d < H.length; d++) {
      const nb = !V[a].m + !V[b].m + !H[c].m + !H[d].m; if (nb > 1) continue;
      const p = [X(V[a], H[c]), X(V[b], H[c]), X(V[b], H[d]), X(V[a], H[d])]; if (p.some(z => !z || z[0] < -w * .12 || z[0] > w * 1.12 || z[1] < -h * .12 || z[1] > h * 1.12)) continue;
      const q = orderQuad(p); if (areaOf(q) < w * h * .1 || !convexOk(q)) continue; out.push(q);
    }
    return out;
  }

  /* cale chaque côté sur le maximum de contraste, puis recoupe les droites */
  function refine(q, g, w, h, R) {
    const lines = [];
    for (let s = 0; s < 4; s++) {
      const a = q[s], b = q[(s + 1) % 4], len = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
      let pts = [];
      for (let t = .05; t <= .95; t += .015) {
        const px = a[0] + (b[0] - a[0]) * t, py = a[1] + (b[1] - a[1]) * t; let bm = 0, bd = 0;
        for (let d = -R; d <= R; d++) {
          const x = Math.round(px + nx * d), y = Math.round(py + ny * d); if (x < 1 || y < 1 || x > w - 2 || y > h - 2) continue;
          const v = g[y * w + x] * (1 - .35 * Math.abs(d) / R); if (v > bm) { bm = v; bd = d; }
        }
        if (bm > 5) pts.push([t * len, bd]);
      }
      if (pts.length < 14) { lines.push([a, b]); continue; }
      let k = 0, c = 0;
      for (let it = 0; it < 4; it++) {
        let sx = 0, sy = 0, sxx = 0, sxy = 0, n = pts.length;
        for (const p of pts) { sx += p[0]; sy += p[1]; sxx += p[0] * p[0]; sxy += p[0] * p[1]; }
        const D = n * sxx - sx * sx; k = D ? (n * sxy - sx * sy) / D : 0; c = (sy - k * sx) / n;
        const r = pts.map(p => Math.abs(p[1] - k * p[0] - c)).sort((x, y) => x - y), lim = Math.max(1, r[(n * .7) | 0] * 1.5);
        const keep = pts.filter(p => Math.abs(p[1] - k * p[0] - c) <= lim); if (keep.length < 10 || keep.length === n) break; pts = keep;
      }
      const at = u => { const d = k * u + c; return [a[0] + (b[0] - a[0]) * u / len + nx * d, a[1] + (b[1] - a[1]) * u / len + ny * d]; };
      lines.push([at(0), at(len)]);
    }
    const out = [];
    for (let s = 0; s < 4; s++) { const p = inter(...lines[(s + 3) % 4], ...lines[s]); if (!p || Math.hypot(p[0] - q[s][0], p[1] - q[s][1]) > R * 3.5) out.push(q[s]); else out.push(p); }
    return out;
  }

  function shrink(img, max) {
    const s = Math.min(1, max / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
    if (s === 1) return img;
    const out = new Uint8ClampedArray(w * h * 4), d = img.data, W = img.width, H = img.height;
    for (let y = 0; y < h; y++) {
      const y0 = (y * H / h) | 0, y1 = Math.max(y0 + 1, ((y + 1) * H / h) | 0), sy = Math.max(1, ((y1 - y0) / 3) | 0);
      for (let x = 0; x < w; x++) {
        const x0 = (x * W / w) | 0, x1 = Math.max(x0 + 1, ((x + 1) * W / w) | 0), sx = Math.max(1, ((x1 - x0) / 3) | 0); let r = 0, g = 0, b = 0, n = 0;
        for (let yy = y0; yy < y1; yy += sy) for (let xx = x0; xx < x1; xx += sx) { const i = (yy * W + xx) * 4; r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
        const o = (y * w + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    return { width: w, height: h, data: out };
  }

  /* renvoie {quad:[[x,y]*4] normalisé 0..1, conf 0..1} */
  function detect(img, fast) {
    const im = shrink(img, fast ? 240 : 340), w = im.width, h = im.height, N = w * h, d = im.data;
    const L = new Float32Array(N), M = new Float32Array(N), cr = new Float32Array(N), cb = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      L[i] = .299 * r + .587 * g + .114 * b; M[i] = Math.min(r, g, b); cr[i] = r - L[i]; cb[i] = b - L[i];
    }
    const Ls = boxBlur(L, w, h, 1), Ms = boxBlur(M, w, h, 2), Lb = boxBlur(L, w, h, 2), crs = boxBlur(cr, w, h, 2), cbs = boxBlur(cb, w, h, 2);
    const kp = { gx: new Float32Array(N), gy: new Float32Array(N) }, g1 = gradient(Ls, w, h, kp), g2 = gradient(boxBlur(M, w, h, 1), w, h), g = new Float32Array(N);
    for (let i = 0; i < N; i++) g[i] = Math.max(g1[i], g2[i]);
    // couleur du fond : médiane du pourtour
    const bl = [], br = [], bb = [];
    for (let x = 0; x < w; x += 2) for (const y of [1, h - 2]) { const i = y * w + x; bl.push(Lb[i]); br.push(crs[i]); bb.push(cbs[i]); }
    for (let y = 0; y < h; y += 2) for (const x of [1, w - 2]) { const i = y * w + x; bl.push(Lb[i]); br.push(crs[i]); bb.push(cbs[i]); }
    const med = a => a.sort((x, y) => x - y)[a.length >> 1], ml = med(bl), mr = med(br), mb = med(bb);
    const D = new Float32Array(N); for (let i = 0; i < N; i++) D[i] = Math.min(255, Math.hypot(Lb[i] - ml, 2 * (crs[i] - mr), 2 * (cbs[i] - mb)));
    const maps = [], tL = otsu(Lb), tM = otsu(Ms), tD = otsu(D);
    maps.push([Lb, tL], [Ms, tM], [D, tD]);
    if (!fast) maps.push([Lb, tL + 18], [Lb, tL - 18], [Ms, tM + 18], [Ms, tM - 18], [D, Math.max(10, tD * .6)], [D, tD * 1.3]);
    else maps.push([Ms, tM + 15], [D, Math.max(10, tD * .65)]);
    // seuil des contours francs
    const gs = Float32Array.from(g).sort(), thr = Math.max(7, Math.min(22, gs[(N * .82) | 0]));
    const F = { g, w, h, L: Lb, cr: crs, cb: cbs, gx: kp.gx, gy: kp.gy }; let best = null;
    for (const [map, t] of maps) {
      let m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = map[i] > t ? 1 : 0;
      m = erode(erode(m, w, h, 0), w, h, 0); m = erode(erode(m, w, h, 1), w, h, 1);
      const { lab, list } = components(m, w, h);
      for (const c of list.slice(0, 2)) {
        if (c.area < N * .07) break;
        const hull = hullOf(lab, c.id, w, h), raw = toQuad(hull, w, h); if (!raw) continue;
        let q = orderQuad(raw); if (!convexOk(q)) continue;
        q = refine(q, g, w, h, 5); if (!convexOk(q)) continue;
        rate(q, Math.min(1, areaOf(hull) / areaOf(q)), 0);
      }
    }
    if (!best || best.score < .9) {
      const cand = houghQuads(F, Math.max(5, thr * .6)).map(q => { const a = support(q, F, thr * .6); return { q, s: Math.min(...a) * .5 + (a[0] + a[1] + a[2] + a[3]) / 8 }; }).sort((a, b) => b.s - a.s).slice(0, fast ? 12 : 40);
      for (const c of cand) { const q = refine(c.q, g, w, h, 3); if (convexOk(q)) rate(q, 1, 1); }
    }
    function rate(q, fill, soft) {
      const A = areaOf(q), frac = A / N; if (A < N * .08) return;
      const sup = support(q, F, soft ? thr * .6 : thr), mean = (sup[0] + sup[1] + sup[2] + sup[3]) / 4, min = Math.min(...sup);
      const score = (.5 * mean + .35 * min + .15 * fill) * (.8 + .2 * Math.min(1, frac / .4)) * (frac > .97 ? .55 : 1) * (fill < .85 ? .75 : 1) * (.9 + .1 * sup.bright);
      if (!best || score > best.score) best = { score, q, mean, min, fill, frac };
    }
    const fullQ = [[0, 0], [1, 0], [1, 1], [0, 1]];
    if (!best || best.score < .6 || best.min < .3) return { quad: fullQ, conf: best ? best.score * .6 : 0, found: false };
    let q = best.q;
    // second calage, plus fin
    if (!fast && Math.max(img.width, img.height) > 700) {
      const hi = shrink(img, 1000), k = hi.width / w, HL = new Float32Array(hi.width * hi.height), HM = new Float32Array(HL.length);
      for (let i = 0; i < HL.length; i++) { const r = hi.data[i * 4], gg = hi.data[i * 4 + 1], b = hi.data[i * 4 + 2]; HL[i] = .299 * r + .587 * gg + .114 * b; HM[i] = Math.min(r, gg, b); }
      const a = gradient(boxBlur(HL, hi.width, hi.height, 2), hi.width, hi.height), b = gradient(boxBlur(HM, hi.width, hi.height, 2), hi.width, hi.height);
      for (let i = 0; i < a.length; i++) if (b[i] > a[i]) a[i] = b[i];
      const Q = refine(q.map(p => [(p[0] + .5) * k, (p[1] + .5) * k]), a, hi.width, hi.height, 7).map(p => [p[0] / k - .5, p[1] / k - .5]);
      if (convexOk(Q)) q = Q;
    }
    const cl = v => Math.max(0, Math.min(1, v));
    return { quad: q.map(p => [cl((p[0] + .5) / w), cl((p[1] + .5) / h)]), conf: Math.min(1, best.score), found: true };
  }

  /* ---------- redressement ---------- */
  function homography(src, dst) { // dst -> src
    const A = [];
    for (let i = 0; i < 4; i++) { const [x, y] = dst[i], [u, v] = src[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    return A.map((r, i) => r[8] / r[i]);
  }
  function outSize(p, max, iw, ih) { // proportions réelles de la feuille, perspective comprise
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    let W = Math.max(dist(p[0], p[1]), dist(p[3], p[2])), H = Math.max(dist(p[0], p[3]), dist(p[1], p[2])), rt = H / W;
    const skew = Math.max(dist(p[0], p[1]) / dist(p[3], p[2]), dist(p[3], p[2]) / dist(p[0], p[1]), dist(p[0], p[3]) / dist(p[1], p[2]), dist(p[1], p[2]) / dist(p[0], p[3]));
    if (iw && skew > 1.02) {
      const M = Math.max(iw, ih), v = q => [(q[0] - iw / 2) / M, (q[1] - ih / 2) / M, 1], m1 = v(p[0]), m2 = v(p[1]), m3 = v(p[3]), m4 = v(p[2]);
      const X = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const k2 = dot(X(m1, m4), m3) / dot(X(m2, m4), m3), k3 = dot(X(m1, m4), m2) / dot(X(m3, m4), m2), n2 = m2.map((z, i) => k2 * z - m1[i]), n3 = m3.map((z, i) => k3 * z - m1[i]);
      let f2 = -(n2[0] * n3[0] + n2[1] * n3[1]) / (n2[2] * n3[2]); if (!(f2 > .36 && f2 < 2.2) || Math.abs(n2[2] * n3[2]) < .004) f2 = .62; // focale habituelle d'un téléphone
      const r = Math.sqrt(((n3[0] * n3[0] + n3[1] * n3[1]) / f2 + n3[2] * n3[2]) / ((n2[0] * n2[0] + n2[1] * n2[1]) / f2 + n2[2] * n2[2])); if (r > rt * .6 && r < rt * 1.7) rt = r;
    }
    const up = rt >= 1, r = up ? rt : 1 / rt, snap = Math.abs(r / Math.SQRT2 - 1) < .075 ? Math.SQRT2 : Math.abs(r / 1.586 - 1) < .03 ? 1.586 : r;
    if (up) H = Math.max(H, W * snap), W = H / snap; else W = Math.max(W, H * snap), H = W / snap;
    const s = Math.min(1, max / Math.max(W, H));
    return [Math.max(16, Math.round(W * s)), Math.max(16, Math.round(H * s))];
  }
  function warp(img, quad, max) {
    const W = img.width, H = img.height, p = quad.map(q => [q[0] * W, q[1] * H]), d = img.data;
    const [w, h] = outSize(p, max || 2600, W, H), out = new Uint8ClampedArray(w * h * 4);
    const m = homography(p, [[0, 0], [w, 0], [w, h], [0, h]]);
    for (let y = 0; y < h; y++) {
      const Y = y + .5; let o = y * w * 4;
      for (let x = 0; x < w; x++, o += 4) {
        const X = x + .5, z = m[6] * X + m[7] * Y + 1;
        let u = (m[0] * X + m[1] * Y + m[2]) / z - .5, v = (m[3] * X + m[4] * Y + m[5]) / z - .5;
        u = u < 0 ? 0 : u > W - 1.001 ? W - 1.001 : u; v = v < 0 ? 0 : v > H - 1.001 ? H - 1.001 : v;
        const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = (y0 * W + x0) * 4, j = i + W * 4;
        const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy;
        out[o] = d[i] * a + d[i + 4] * b + d[j] * c + d[j + 4] * e;
        out[o + 1] = d[i + 1] * a + d[i + 5] * b + d[j + 1] * c + d[j + 5] * e;
        out[o + 2] = d[i + 2] * a + d[i + 6] * b + d[j + 2] * c + d[j + 6] * e;
        out[o + 3] = 255;
      }
    }
    return { width: w, height: h, data: out };
  }

  function rotate(img, deg) {
    deg = ((deg % 360) + 360) % 360; if (!deg) return img;
    const W = img.width, H = img.height, s = new Uint32Array(img.data.buffer, img.data.byteOffset, W * H), sw = deg !== 180, w = sw ? H : W, h = sw ? W : H, o = new Uint32Array(w * h);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const v = s[y * W + x];
      if (deg === 90) o[x * w + (H - 1 - y)] = v; else if (deg === 180) o[(H - 1 - y) * w + (W - 1 - x)] = v; else o[(W - 1 - x) * w + y] = v;
    }
    return { width: w, height: h, data: new Uint8ClampedArray(o.buffer) };
  }

  /* ---------- filtres ---------- */
  function background(img) { // éclairage du papier, par canal, sur une grille
    const W = img.width, H = img.height, d = img.data, B = Math.max(8, Math.round(Math.max(W, H) / 56)), gw = Math.ceil(W / B), gh = Math.ceil(H / B);
    const ch = [0, 1, 2].map(() => new Float32Array(gw * gh)), hist = [0, 1, 2].map(() => new Uint32Array(64)), st = Math.max(1, (B / 14) | 0);
    for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
      hist.forEach(a => a.fill(0)); let n = 0;
      for (let y = gy * B; y < Math.min(H, (gy + 1) * B); y += st) for (let x = gx * B; x < Math.min(W, (gx + 1) * B); x += st) { const i = (y * W + x) * 4; hist[0][d[i] >> 2]++; hist[1][d[i + 1] >> 2]++; hist[2][d[i + 2] >> 2]++; n++; }
      for (let c = 0; c < 3; c++) { let k = 63, s = 0; while (k > 0 && (s += hist[c][k]) < n * .14) k--; ch[c][gy * gw + gx] = k * 4 + 2; }
    }
    for (let c = 0; c < 3; c++) {
      let a = ch[c]; const srt = Float32Array.from(a).sort(), ref = srt[(srt.length * .8) | 0];
      for (let pass = 0; pass < 2; pass++) { // dilatation : gomme les zones de texte dense
        const o = new Float32Array(a.length);
        for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let m = 0; for (let yy = Math.max(0, y - 1); yy <= Math.min(gh - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(gw - 1, x + 1); xx++) m = Math.max(m, a[yy * gw + xx]); o[y * gw + x] = m; }
        a = o;
      }
      a = boxBlur(boxBlur(a, gw, gh, 2), gw, gh, 1);
      for (let i = 0; i < a.length; i++) a[i] = Math.max(a[i], ref * .42, 24);
      ch[c] = a;
    }
    return { ch, gw, gh, B };
  }
  function filter(img, mode, lum, con) {
    const W = img.width, H = img.height, s = img.data, o = new Uint8ClampedArray(W * H * 4); lum = lum || 0; con = con || 0;
    const user = new Uint8ClampedArray(256), k = 1 + con / 60; for (let i = 0; i < 256; i++) user[i] = (i - 128) * (con >= 0 ? k : 1 + con / 120) + 128 + lum * 1.1;
    if (mode === 'original') { for (let i = 0; i < o.length; i += 4) { o[i] = user[s[i]]; o[i + 1] = user[s[i + 1]]; o[i + 2] = user[s[i + 2]]; o[i + 3] = 255; } return { width: W, height: H, data: o }; }
    const bg = background(img), { ch, gw, gh, B } = bg;
    const curve = new Uint8ClampedArray(512); for (let i = 0; i < 512; i++) { let v = i / 255; v = (v - .1) / .82; v = v < 0 ? 0 : v > 1 ? 1 : v; v = v * v * (3 - 2 * v) * .55 + v * .45; curve[i] = v * 255; }
    const xi = new Int32Array(W), xf = new Float32Array(W); for (let x = 0; x < W; x++) { const u = Math.max(0, Math.min(gw - 1.001, (x + .5) / B - .5)); xi[x] = u | 0; xf[x] = u - xi[x]; }
    const Y = mode === 'nb' ? new Float32Array(W * H) : null;
    for (let y = 0; y < H; y++) {
      const v = Math.max(0, Math.min(gh - 1.001, (y + .5) / B - .5)), y0 = v | 0, fy = v - y0, y1 = Math.min(gh - 1, y0 + 1);
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, x0 = xi[x], x1 = Math.min(gw - 1, x0 + 1), fx = xf[x]; const c3 = [0, 0, 0];
        for (let c = 0; c < 3; c++) { const a = ch[c], b = (a[y0 * gw + x0] * (1 - fx) + a[y0 * gw + x1] * fx) * (1 - fy) + (a[y1 * gw + x0] * (1 - fx) + a[y1 * gw + x1] * fx) * fy; c3[c] = Math.min(511, s[i + c] / b * 255); }
        if (mode === 'net') { o[i] = user[curve[c3[0] | 0]]; o[i + 1] = user[curve[c3[1] | 0]]; o[i + 2] = user[curve[c3[2] | 0]]; }
        else { const l = .299 * c3[0] + .587 * c3[1] + .114 * c3[2]; if (Y) Y[y * W + x] = Math.min(255, l); else o[i] = o[i + 1] = o[i + 2] = user[curve[Math.min(511, l | 0)]]; }
        o[i + 3] = 255;
      }
    }
    if (Y) {
      const r = Math.max(6, Math.round(Math.max(W, H) / 90)), mean = boxBlur(Y, W, H, r), kk = .87 - lum / 400 + con / 500;
      for (let i = 0; i < Y.length; i++) { const t = Math.min(mean[i] * kk, 214), v = Math.max(0, Math.min(1, (Y[i] - t + 9) / 18)) * 255; o[i * 4] = o[i * 4 + 1] = o[i * 4 + 2] = v; }
    }
    return { width: W, height: H, data: o };
  }

  /* netteté : variance du laplacien, pour prévenir quand la photo est floue */
  function sharpness(img) {
    const im = shrink(img, 900), w = im.width, h = im.height, L = new Float32Array(w * h); for (let i = 0; i < L.length; i++) L[i] = .299 * im.data[i * 4] + .587 * im.data[i * 4 + 1] + .114 * im.data[i * 4 + 2];
    const B = 60, v = [];
    for (let by = 1; by + B < h; by += B) for (let bx = 1; bx + B < w; bx += B) { let s = 0, s2 = 0, n = 0; for (let y = by; y < by + B; y += 2) for (let x = bx; x < bx + B; x++) { const i = y * w + x, l = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]; s += l; s2 += l * l; n++; } v.push(s2 / n - (s / n) * (s / n)); }
    v.sort((a, b) => b - a); return v.length ? v[(v.length * .12) | 0] : 999;
  }

  function process(img, p) { // p : {quad, rot, filter, lum, con, max}
    let r = warp(img, p.quad, p.max || 2600); r = rotate(r, p.rot || 0);
    return filter(r, p.filter || 'net', p.lum, p.con);
  }

  /* ---------- livre : page tournée, page stable, déjà vue ou nouvelle ----------
     look(img, t) est appelé en continu sur une petite image de la caméra (520 px).
     1. le mouvement est mesuré après avoir annulé le tremblement de la main ;
     2. quand l'image se calme, elle est comparée à la dernière page prise ;
     3. nouvelle page : shoot = true, une seule fois. */
  function gray(img) { const w = img.width, h = img.height, N = w * h, l = new Float32Array(N), L = new Float32Array(N), d = img.data; for (let i = 0; i < N; i++) l[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; L[i] = l[i] * .52 + (l[x ? i - 1 : i] + l[x < w - 1 ? i + 1 : i] + l[y ? i - w : i] + l[y < h - 1 ? i + w : i]) * .12; } return { w, h, L }; }
  function pool(g, k) { const w = (g.w / k) | 0, h = (g.h / k) | 0, L = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) s += g.L[(y * k + b) * g.w + x * k + a]; L[y * w + x] = s / (k * k); } return { w, h, L }; }
  const EY = 5, eyeOf = g => { const p = pool(g, EY); p.L = boxBlur(p.L, p.w, p.h, 1); return p; };
  function align(a, b, R) { // décalage de b par rapport à a, et part de l'image qui a vraiment changé
    const { w, h } = a; let ma = 0, mb = 0; for (let i = 0; i < a.L.length; i++) { ma += a.L[i]; mb += b.L[i]; } const k = Math.max(.6, Math.min(1.6, ma / Math.max(1, mb))); let best = Infinity, bx = 0, by = 0;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { let s = 0, n = 0; for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y += 2) for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x += 2) { s += Math.min(60, Math.abs(a.L[y * w + x] - k * b.L[(y + dy) * w + x + dx])); n++; } s = s / n + .02 * (Math.abs(dx) + Math.abs(dy)); if (s < best) { best = s; bx = dx; by = dy; } }
    let c = 0, n = 0; for (let y = Math.max(1, 1 - by); y < Math.min(h, h - by) - 1; y++) for (let x = Math.max(1, 1 - bx); x < Math.min(w, w - bx) - 1; x++) { const v = a.L[y * w + x]; let m = Infinity; for (let e = -1; e <= 1; e++) for (let f = -1; f <= 1; f++) m = Math.min(m, Math.abs(v - k * b.L[(y + by + e) * w + x + bx + f])); if (m > 11) c++; n++; }
    return { dx: bx, dy: by, part: c / n };
  }
  /* texture d'un bloc, sans la trame des lignes : deux pages différentes ont les mêmes lignes, pas les mêmes mots */
  function block(g, x0, y0, B, out) {
    const r = new Float32Array(B), c = new Float32Array(B); let m = 0; for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const v = g.L[(y0 + y) * g.w + x0 + x]; r[y] += v; c[x] += v; m += v; } m /= B * B;
    let s = 0; for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) { const v = g.L[(y0 + y) * g.w + x0 + x] - r[y] / B - c[x] / B + m; out[y * B + x] = v; s += v * v; } return s;
  }
  const BL = 32;
  function texture(g, on) { const l = [], o = new Float32Array(BL * BL); for (let y = 8; y + BL < g.h - 8; y += 26) for (let x = 8; x + BL < g.w - 8; x += 26) { if (on && !on(x + BL / 2, y + BL / 2)) continue; const s = block(g, x, y, BL, o); if (s / (BL * BL) > 18) l.push([x, y, s]); } return l; }
  function alike(a, b, on) { // 0 : autre page, 1 : même page, null : rien à comparer ; on : morceaux à regarder (le papier, pas la table)
    const T = texture(a, on); if (T.length < 6) return null; const pa = eyeOf(a), pb = eyeOf(b), al = align(pa, pb, 9), gx = al.dx * EY, gy = al.dy * EY, A = new Float32Array(BL * BL), O = new Float32Array(BL * BL), R = 12, sc = [];
    T.sort((p, q) => q[2] - p[2]); const pick = T.length > 44 ? T.filter((_, i) => i % Math.ceil(T.length / 44) === 0) : T;
    for (const [x, y] of pick) {
      const sa = block(a, x, y, BL, A); let top = 0, tx = 0, ty = 0; const tryAt = (dx, dy) => { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X + BL > b.w || Y + BL > b.h) return; const sb = block(b, X, Y, BL, O); if (sb < 1) return; let s = 0; for (let i = 0; i < O.length; i++) s += A[i] * O[i]; s /= Math.sqrt(sa * sb); if (s > top) { top = s; tx = dx; ty = dy; } };
      for (let dy = -R; dy <= R; dy += 2) for (let dx = -R; dx <= R; dx += 2) tryAt(gx + dx, gy + dy); const cx = tx, cy = ty; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tryAt(cx + dx, cy + dy); sc.push(top);
    }
    return sc.filter(v => v > .5).length / Math.max(1, sc.length); // part des morceaux retrouvés à l'identique
  }
  function paper(img, ref) { // papier au centre de l'image : clarté, teinte, surface
    const { width: w, height: h, data: d } = img, l = [], P = []; for (let y = (h * .2) | 0; y < h * .8; y += 4) for (let x = (w * .2) | 0; x < w * .8; x += 4) { const i = (y * w + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2]; P.push([.299 * r + .587 * g + .114 * b, r - g, g - b]); }
    if (!ref) { const s = P.slice().sort((a, b) => b[0] - a[0]), q = s.slice((s.length * .1) | 0, (s.length * .5) | 0), m = k => { const z = q.map(v => v[k]).sort((a, b) => a - b); return z[z.length >> 1]; }; ref = { l: m(0), a: m(1), b: m(2) }; }
    let n = 0; for (const v of P) if (v[0] > ref.l * .62 && Math.abs(v[1] - ref.a) < 20 && Math.abs(v[2] - ref.b) < 24) n++; return Object.assign({}, ref, { part: n / P.length });
  }
  const inside = (q, x, y) => { for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; if ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) < 0) return false; } return true; };
  function watcher() {
    let ref = null, on = null, pap = null, hist = [], calm = 0, seen = 0, most = 0, last = null, verdict = '', shot = -1e9, again = 0, half = 0;
    const frame = () => { const g = last.g, q = last.q && last.q.map(z => [z[0] * g.w, z[1] * g.h]), dark = pap.l * .5, B = BL / 2; ref = g; on = (x, y) => { if (q && !inside(q, x, y)) return false; let s = 0; for (let b = -B; b < B; b += 4) for (let a = -B; a < B; a += 4) s += g.L[((y + b) | 0) * g.w + ((x + a) | 0)]; return s / 64 > dark; }; };
    const keep = () => { pap = paper(last.img); frame(); seen = 1; again = last.t + 800; most = 0; half = 0; verdict = 'prise'; };
    return {
      mark(img, t) { // la photo vraiment prise devient la référence
        if (img) { const q = detect(img, true); last = { g: gray(img), img, t, q: q.found && q.conf > .72 ? q.quad : null }; } if (last) { keep(); shot = last.t; } }, forget() { ref = null; pap = null; seen = 0; calm = 0; half = 0; verdict = ''; },
      look(img, t, o) {
        o = o || {}; const g = gray(img), s = eyeOf(g), r = Object.assign({ shoot: false }, detect(img, true)); if (last && (last.g.w !== g.w || last.g.h !== g.h)) { hist = []; calm = 0; ref = null; seen = 0; }
        last = { g, img, t, q: r.found && r.conf > .72 ? r.quad : null }; const prev = hist[hist.length - 1], old = hist.find(z => t - z.t < 420) || prev; hist.push({ s, t }); while (hist.length > 1 && t - hist[0].t > 900) hist.shift();
        const say = z => { r.state = z; return r; }; if (!prev) return say('cherche');
        const m = align(prev.s, s, 3), m2 = old === prev ? m : align(old.s, s, 5); r.move = m.part; r.slow = m2.part; r.jump = Math.hypot(m.dx, m.dy); most = Math.max(most, m.part, m2.part);
        if (m.part > .05 || m2.part > .09 || r.jump > 3.2) { calm = 0; seen = 0; if (most > .12) verdict = ''; return say(verdict === 'prise' ? 'prise' : 'bouge'); }
        if (!calm) calm = prev.t; const quiet = t - calm; if (ref && seen && t < again) return say(verdict || 'prise');
        if (quiet < (ref ? 330 : 800)) return say(verdict === 'prise' ? 'prise' : 'stable'); if (o.sheet && !(r.found && r.conf > .72)) return say('cherche');
        if (!ref) { const z = paper(img); if (!r.found && (texture(g).length < 8 || z.l < 80 || Math.abs(z.a) > z.l * .2 || Math.abs(z.b) > z.l * .26 || z.part < .35)) return say('cherche'); }
        else {
          if (t < again) return say(verdict || 'stable'); again = t + 260; const a = alike(ref, g, on); r.alike = a;
          if (a === null ? most < .16 : a > .8) { if (a !== null) frame(); seen = 1; again = t + 800; most = 0; half = 0; verdict = verdict || 'meme'; return say(verdict); } if (seen) { seen = 0; calm = t; again = 0; return say('bouge'); } // contrôle régulier : même une page tournée très doucement est vue
          if (a > .5) { half = half || t; const soon = half - shot < 2600; if (t - half < (soon ? 700 : 1300) || (!soon && a > .68)) return say(verdict || 'bouge'); r.replace = soon; } // photo prise en pleine page tournée : elle est remplacée // page à moitié tournée
          const z = paper(img), k = z.l / pap.l, p = paper(img, k > .5 && k < 1.7 && Math.abs(z.a - pap.a * k) < 11 && Math.abs(z.b - pap.b * k) < 13 ? { l: z.l, a: z.a, b: z.b } : pap); r.paper = p.part / Math.max(.05, pap.part); if (r.paper < .72 || (!r.found && texture(g).length < 6)) { again = t + 600; return say('cherche'); } // main devant, table, plafond
        }
        if (!o.auto) return say('pret'); keep(); shot = t; r.state = 'prise'; r.shoot = true; return r;
      }
    };
  }
  /* livre ouvert : retrouve le pli et renvoie les deux pages */
  function spread(img) {
    const d = detect(img), W = img.width, H = img.height, px = d.quad.map(q => [q[0] * W, q[1] * H]), wide = (Math.hypot(px[1][0] - px[0][0], px[1][1] - px[0][1]) + Math.hypot(px[2][0] - px[3][0], px[2][1] - px[3][1])) / (Math.hypot(px[3][0] - px[0][0], px[3][1] - px[0][1]) + Math.hypot(px[2][0] - px[1][0], px[2][1] - px[1][1]));
    const ok = d.found && wide > 1.12 && areaOf(px) > W * H * .28, quad = ok ? d.quad : [[0, 0], [1, 0], [1, 1], [0, 1]], p = quad.map(q => [q[0] * W, q[1] * H]), w = 480, h = Math.max(120, Math.round(w / Math.max(1.1, Math.min(2.2, ok ? wide : W / H)))), M = homography(p, [[0, 0], [w, 0], [w, h], [0, h]]);
    const at = (x, y) => { const z = M[6] * x + M[7] * y + 1; return [(M[0] * x + M[1] * y + M[2]) / z, (M[3] * x + M[4] * y + M[5]) / z]; }, L = new Float32Array(w * h), sm = shrink(img, 1000), k = sm.width / W;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = at(x + .5, y + .5), X = Math.max(0, Math.min(sm.width - 1, (q[0] * k) | 0)), Y = Math.max(0, Math.min(sm.height - 1, (q[1] * k) | 0)), i = (Y * sm.width + X) * 4; L[y * w + x] = .299 * sm.data[i] + .587 * sm.data[i + 1] + .114 * sm.data[i + 2]; }
    const ink = new Float32Array(w), lum = new Float32Array(w), y0 = (h * .1) | 0, y1 = (h * .9) | 0; for (let x = 2; x < w - 2; x++) { let e = 0, s = 0; for (let y = y0 + 1; y < y1 - 1; y++) { const i = y * w + x; e += Math.abs(L[i - w] - 2 * L[i] + L[i + w]); s += L[i]; } ink[x] = e / (y1 - y0); lum[x] = s / (y1 - y0); }
    const mean = (a, x, r) => { let s = 0, n = 0; for (let i = Math.max(2, x - r); i <= Math.min(w - 3, x + r); i++) { s += a[i]; n++; } return s / n; }, all = []; for (let x = 20; x < w - 20; x++) all.push(mean(ink, x, 2)); all.sort((a, b) => a - b); const mid = all[(all.length * .6) | 0]; let best = -1, g = w / 2;
    for (let x = Math.round(w * .36); x <= w * .64; x++) { const quiet = 1 - Math.min(1, mean(ink, x, 5) / Math.max(1, mid)), dip = Math.max(0, Math.min(1, ((mean(lum, x - 16, 3) + mean(lum, x + 16, 3)) / 2 - mean(lum, x, 1)) / 22)), s = quiet + dip * 1.1 - Math.abs(x / w - .5) * 1.6; if (s > best) { best = s; g = x; } }
    const a = at(g, 0), b = at(g, h), n = q => [Math.max(0, Math.min(1, q[0] / W)), Math.max(0, Math.min(1, q[1] / H))]; return { left: [quad[0], n(a), n(b), quad[3]], right: [n(a), quad[1], quad[2], n(b)], found: ok, conf: d.conf, g: g / w, sharp: sharpness(img) };
  }

  const api = { detect, warp, rotate, filter, process, shrink, sharpness, orderQuad, areaOf, watcher, spread, alike, gray, texture };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ScanCore = api;

  if (typeof WorkerGlobalScope !== 'undefined' && root instanceof WorkerGlobalScope) {
    root.onmessage = e => {
      const { id, op, arg } = e.data, img = e.data.img || { width: 1, height: 1, buf: new ArrayBuffer(4) };
      try {
        let r; const im = { width: img.width, height: img.height, data: new Uint8ClampedArray(img.buf) };
        if (op === 'look') { r = (root.eye = root.eye || watcher()).look(im, arg.t, arg); root.postMessage({ id, r }); }
        else if (op === 'mark' || op === 'forget') { if (root.eye) root.eye[op](e.data.img && im, arg && arg.t); root.postMessage({ id, r: true }); }
        else if (op === 'spread') root.postMessage({ id, r: spread(im) });
        else if (op === 'detect') { r = detect(im, arg && arg.fast); if (!(arg && arg.fast)) r.sharp = sharpness(im); root.postMessage({ id, r }); }
        else { r = process(im, arg); root.postMessage({ id, r: { width: r.width, height: r.height, buf: r.data.buffer } }, [r.data.buffer]); }
      } catch (err) { root.postMessage({ id, err: String(err && err.message || err) }); }
    };
  }
})(typeof self !== 'undefined' ? self : globalThis);
