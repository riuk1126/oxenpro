/* =====================================================================
   ArkiPro · LEVANTAMIENTO DE ESCALERAS
   Una escalera es una lista de lo que se mide en obra, de abajo hacia arriba:
     paso      { t:'p', c: contrapaso, h: paso }                 (metros)
     descanso  { t:'d', c: contrapaso, l: largo, g: giro }       g: 0 | ±90 | ±180  (+ izquierda, − derecha)
     llegada   { t:'f', c: contrapaso }                          siempre la última
   Con esa lista se dibujan la planta, el corte y el 3D: lo que cambias en uno cambia en los otros.
   Además: muros a los costados, vigas, losa superior, baranda, garganta y fotos.
   Todo se guarda en la tableta (IndexedDB): funciona sin internet.
   ===================================================================== */
(function(){
'use strict';
if (window.ArkiEsc) return;

const ACC = '#162EEA', ACC_A = 'rgba(70,90,255,', INK = '#1D2226', GRIS = '#5B646B';
const LIBRE_MIN = 2.10;
const aviso = t => (window.ArkiPro && window.ArkiPro.aviso ? window.ArkiPro.aviso(t) : console.log(t));
const escH = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const r05 = v => Math.round(v * 200) / 200;            // al medio centímetro
const cm = v => { const t = Math.round(v * 1000) / 10; return Math.abs(t - Math.round(t)) < 1e-6 ? String(Math.round(t)) : t.toFixed(1); };
const m2 = v => (Math.round(v * 100) / 100).toFixed(2);
const nivelTxt = v => Math.abs(v) < 0.005 ? '±0.00' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(2);
const num = s => { const v = parseFloat(String(s).replace(',', '.')); return isFinite(v) ? v : NaN; };
const uid = () => Math.random().toString(36).slice(2, 9);
const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
const rot = a => [-a[1], a[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = a => Math.hypot(a[0], a[1]);
const enPoli = (p, P) => { let d = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) d = !d; } return d; };

/* ===================== GUARDADO EN LA TABLETA ===================== */
const BD = (() => {
  let db = null;
  const abrir = () => db ? Promise.resolve(db) : new Promise((ok, mal) => {
    const r = indexedDB.open('arkipro-escaleras', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('escaleras', { keyPath: 'id' }); d.createObjectStore('fotos', { keyPath: 'id' }); };
    r.onsuccess = () => ok(db = r.result); r.onerror = () => mal(r.error);
  });
  const tx = (st, m, fn) => abrir().then(d => new Promise((ok, mal) => { const t = d.transaction(st, m), q = fn(t.objectStore(st)); t.oncomplete = () => ok(q && q.result); t.onerror = () => mal(t.error); }));
  return {
    todas: () => tx('escaleras', 'readonly', s => s.getAll()),
    poner: e => tx('escaleras', 'readwrite', s => s.put(e)),
    quitar: id => tx('escaleras', 'readwrite', s => s.delete(id)),
    foto: id => tx('fotos', 'readonly', s => s.get(id)),
    ponerFoto: f => tx('fotos', 'readwrite', s => s.put(f)),
    quitarFoto: id => tx('fotos', 'readwrite', s => s.delete(id))
  };
})();
// que Android no borre los datos de la tableta cuando le falte espacio
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}

/* ===================== MODELO ===================== */
function nueva(o){
  o = o || {};
  const w = o.ancho || 0.9, c = o.cp || 0.175, h = o.p || 0.25, n = Math.max(2, o.n || 15), t = o.giro === 'izq' ? 1 : -1, forma = o.forma || 'recta';
  const els = [], pasos = k => { for (let i = 0; i < k; i++) els.push({ id: uid(), t: 'p', c, h }); };
  const desc = (g, pz) => els.push({ id: uid(), t: 'd', c, l: g ? w : 1.0, g, pz: pz || 1, lAuto: !!g });
  if (forma === 'cero') pasos(1);
  else if (forma === 'recta') pasos(n - 1);
  else if (forma === 'curva' || forma === 'caracol') {
    // tramo curvo: todos los pasos giran alrededor de un centro
    const k = n - 1, ang = forma === 'caracol' ? Math.min(360, Math.max(180, k * 24)) : 180;
    els.push({ id: uid(), t: 'v', c, n: k, ri: forma === 'caracol' ? 0.08 : (o.ri || 0.30), ang: ang * t });
  } else if (forma === 'tres') {
    const n1 = Math.max(2, Math.round(n / 3)), n2 = Math.max(2, Math.round(n / 3)), n3 = Math.max(2, n - n1 - n2);
    pasos(n1 - 1); desc(90 * t); pasos(n2 - 1); desc(90 * t); pasos(n3 - 1);
  } else {
    const n1 = Math.ceil(n / 2), n2 = n - n1;
    // los peldaños dentro del descanso (compensada) son parte de los contrapasos que escribiste: salen de los tramos
    const pz = forma === 'l-ab' ? 3 : forma === 'u-ab' ? 5 : 1;
    let a = n1 - 1, z = Math.max(1, n2 - 1);
    for (let k = pz - 1; k > 0; k--) { if (z >= a && z > 1) z--; else if (a > 1) a--; else break; }
    pasos(a);
    if (forma === 'recta-d') desc(0);
    else if (forma === 'l' || forma === 'l-ab') desc(90 * t, pz);
    else desc(180 * t, pz);
    pasos(z);
  }
  els.push({ id: uid(), t: 'f', c });
  return normalizar({
    id: 'E' + Date.now().toString(36) + uid().slice(0, 3), v: 1, nombre: o.nombre || 'Escalera', creado: Date.now(), mod: Date.now(),
    n0: 0, ancho: w, ojo: 0.10, garganta: 0.15, els,
    muros: { izq: { on: false, e: 0.15, alto: 0 }, der: { on: false, e: 0.15, alto: 0 } }, murosL: [],
    baranda: { on: true, lado: 'der', alto: 0.90 }, vigas: [], losa: { on: false, cubre: 'inicio', borde: 1.2, fondo: 0, e: 0.20 },
    ladoCorte: 'izq', cortePlanta: true, hCorte: 1.20, fotos: [], notas: [], datos: { lugar: '', autor: '', acabado: '', notas: '' }
  });
}
function normalizar(P){
  P.els = (P.els || []).filter(e => e && ['p', 'd', 'f', 'v'].includes(e.t));
  P.els.forEach(e => { if (!e.id) e.id = uid(); if (!(e.c >= 0)) e.c = 0.175; if (e.t === 'p' && !(e.h > 0)) e.h = 0.25; if (e.t === 'd') { if (!(e.l > 0)) e.l = P.ancho || 0.9; e.g = [0, 90, -90, 180, -180].includes(+e.g) ? +e.g : 0; if (e.lAuto === undefined) e.lAuto = !!e.g; e.pz = Math.max(1, Math.min(6, Math.round(+e.pz) || 1)); e.cs = Array.isArray(e.cs) ? e.cs.slice(0, e.pz - 1) : []; while (e.cs.length < e.pz - 1) e.cs.push(e.c); e.cs = e.cs.map(v => v > 0 ? v : e.c); } });
  // una sola llegada, al final
  const f = P.els.filter(e => e.t === 'f'); P.els = P.els.filter(e => e.t !== 'f'); P.els.push(f[0] || { id: uid(), t: 'f', c: 0.175 });
  P.els.forEach(e => { if (e.t !== 'v') return; e.n = Math.max(1, Math.min(80, Math.round(+e.n) || 8)); e.ri = Math.max(0.03, Math.min(8, +e.ri || 0.3)); let a = +e.ang || 180; if (Math.abs(a) < 15) a = 15 * (Math.sign(a) || 1); if (Math.abs(a) > 720) a = 720 * Math.sign(a); e.ang = a; });
  if (P.cortePlanta === undefined) P.cortePlanta = true; if (!(P.hCorte > 0)) P.hCorte = 1.20;
  if (!P.els.some(e => e.t === 'p' || e.t === 'd' || e.t === 'v')) P.els.unshift({ id: uid(), t: 'p', c: 0.175, h: 0.25 });
  P.muros = P.muros || {}; ['izq', 'der'].forEach(s => { P.muros[s] = Object.assign({ on: false, e: 0.15, alto: 0 }, P.muros[s]); });
  P.murosL = (P.murosL || []).filter(m => m && m.a && m.b && len(sub(m.b, m.a)) > 0.02).map(m => Object.assign({ id: uid(), e: 0.15, alto: 0 }, m));
  P.baranda = Object.assign({ on: false, lado: 'der', alto: 0.90 }, P.baranda);
  P.losa = Object.assign({ on: false, cubre: 'inicio', borde: 1.2, fondo: 0, e: 0.20 }, P.losa);
  P.vigas = (P.vigas || []).map(v => Object.assign({ id: uid(), x: 1, b: 0.25, h: 0.40, fondo: 2.4 }, v));
  if (!Array.isArray(P.cortes) || !P.cortes.length) P.cortes = [{ id: uid(), n: 'B', f: 0.35 }];
  P.cortes = P.cortes.slice(0, 1); P.cortes[0].n = 'B'; delete P.cortes[0].q;
  if (!P.corteA || typeof P.corteA !== 'object') P.corteA = { id: 'A', n: 'A' }; delete P.corteA.q; P.corteA.id = 'A'; P.corteA.n = 'A';
  if (!P.corteVer || (P.corteVer !== 'A' && !P.cortes.some(k => k.id === P.corteVer))) P.corteVer = 'A'; if (P.marcasCorte === undefined) P.marcasCorte = true;
  P.columnas = (P.columnas || []).filter(c => c && c.p).map(c => Object.assign({ id: uid(), a: 0.25, b: 0.25, ang: 0, alto: 0 }, c));
  P.vigasL = (P.vigasL || []).filter(v => v && v.a && v.b && len(sub(v.b, v.a)) > 0.02).map(v => Object.assign({ id: uid(), w: 0.25, h: 0.40, fondo: 0 }, v));
  P.notas = (P.notas || []).filter(q => q && (q.vista === 'planta' || q.vista === 'corte') && isFinite(q.x) && isFinite(q.y));
  P.fotos = P.fotos || []; P.datos = Object.assign({ lugar: '', autor: '', acabado: '', notas: '' }, P.datos);
  if (!(P.ancho > 0)) P.ancho = 0.9; if (!(P.ojo >= 0)) P.ojo = 0.1; if (!(P.garganta >= 0)) P.garganta = 0.15; if (!isFinite(P.n0)) P.n0 = 0;
  if (!['izq', 'der'].includes(P.ladoCorte)) P.ladoCorte = 'izq';
  return P;
}

/* ===================== GEOMETRÍA =====================
   Planta: la escalera arranca en (0,0) y sube hacia arriba de la hoja. n = lado izquierdo al subir.
   Corte desarrollado: x = recorrido por la línea de huella, y = altura (NPT). */
function geo(P){
  const w = Math.max(0.3, P.ancho), o = Math.max(0, P.ojo || 0), hw = w / 2;
  let p = [0, 0], d = [0, 1], x = 0, y = P.n0, nro = 0;
  const L = [[add(p, mul(rot(d), hw))]], R = [[sub(p, mul(rot(d), hw))]];
  const S = s => s > 0 ? L[L.length - 1] : R[R.length - 1];
  const els = [], pz = [];
  P.els.forEach((e, i) => {
    const n = rot(d), y0 = y; y += e.c; nro++;
    if (e.t === 'v') {
      // tramo curvo / caracol: cada paso es un sector alrededor del centro C (del lado hacia donde gira)
      const t = Math.sign(e.ang) || 1, ri = e.ri, ro = ri + w, rm = ri + hw, dT = (e.ang * Math.PI / 180) / e.n, C = add(p, mul(n, t * rm));
      const a0 = Math.atan2(p[1] - C[1], p[0] - C[0]), U = a => [Math.cos(a), Math.sin(a)], pt = (r, a) => add(C, mul(U(a), r)), SUB = 4;
      for (let j = 0; j < e.n; j++) {
        const aA = a0 + j * dT, aB = a0 + (j + 1) * dT, yA = j ? y : y0;
        if (j > 0) { y += e.c; nro++; }
        const poly = []; for (let q = 0; q <= SUB; q++) poly.push(pt(ri, aA + (aB - aA) * q / SUB)); for (let q = SUB; q >= 0; q--) poly.push(pt(ro, aA + (aB - aA) * q / SUB));
        const pa = pt(rm, aA), pb = pt(rm, aB), L = len(sub(pb, pa)), dd = mul(sub(pb, pa), 1 / L);
        const riser = t > 0 ? [pt(ro, aA), pt(ri, aA)] : [pt(ri, aA), pt(ro, aA)];
        for (let q = 1; q <= SUB; q++) { S(t).push(pt(ri, aA + (aB - aA) * q / SUB)); S(-t).push(pt(ro, aA + (aB - aA) * q / SUB)); }
        pz.push({ x0: x, x1: x + L, p0: pa, d: dd });
        els.push({ i, id: e.id, t: 'p', tv: true, parte: j, e: { t: 'p', c: e.c, h: L }, ev: e, y0: j ? els[els.length - 1].y1 : y0, y1: y, c: e.c, xr: x, xa: x, xb: x + L, nro, p0: pa, d: dd, n: rot(dd), riser, poly, cen: pt(rm, (aA + aB) / 2), largo: L });
        x += L;
      }
      const aF = a0 + e.n * dT; p = pt(rm, aF); d = t > 0 ? rot(U(aF)) : mul(rot(U(aF)), -1);
      return;
    }
    const P0 = p, D0 = d, loc = (a, c) => add(add(P0, mul(D0, a)), mul(n, c)), lD = e.t === 'd' && e.g && e.lAuto ? w : e.l;
    const g = { i, id: e.id, t: e.t, e, y0, y1: y, c: e.c, xr: x, nro, p0: P0, d: D0, n, riser: [loc(0, -hw), loc(0, hw)] };
    if (e.t === 'p' || (e.t === 'd' && !e.g)) {
      const l = e.t === 'p' ? e.h : lD;
      g.xa = x; g.poly = [loc(0, -hw), loc(0, hw), loc(l, hw), loc(l, -hw)]; g.cen = loc(l / 2, 0); g.fin = loc(l, 0); g.largo = l;
      if (e.t === 'd') g.partir = () => Array.from({ length: e.pz }, (_, j) => { const a0 = l * j / e.pz, a1 = l * (j + 1) / e.pz; return { poly: [loc(a0, -hw), loc(a0, hw), loc(a1, hw), loc(a1, -hw)], riser: [loc(a0, -hw), loc(a0, hw)] }; });
      pz.push({ x0: x, x1: x + l, p0: P0, d: D0 });
      S(1).push(loc(l, hw)); S(-1).push(loc(l, -hw));
      p = loc(l, 0); x += l;
    } else if (e.t === 'd') {
      const l = lD, t = Math.sign(e.g), s = -t;
      g.xa = x; g.fin = loc(l, 0); g.largo = l; g.giro = e.g;
      if (Math.abs(e.g) === 90) {
        g.poly = [loc(0, -hw), loc(0, hw), loc(l, hw), loc(l, -hw)]; g.cen = loc(l / 2, 0);
        { const O = loc(Math.max(0, l - w), t * hw), path = [loc(0, t * hw), loc(0, -t * hw), loc(l, -t * hw), loc(l, t * hw)]; g.partir = () => sectores(O, path, 1, 3, e.pz, g.riser); }
        S(s).push(loc(l, s * hw), loc(l, t * hw)); S(t).push(loc(Math.max(0, l - w), t * hw));
        pz.push({ x0: x, x1: x + l - hw, p0: P0, d: D0 }); pz.push({ x0: x + l - hw, x1: x + l, p0: loc(l - hw, 0), d: mul(n, t) });
        p = loc(l - hw, t * hw); d = mul(n, t); x += l;
      } else {
        const far = t * (1.5 * w + o), cs = [s * hw, far].sort((a, b) => a - b);
        g.poly = [loc(0, cs[0]), loc(0, cs[1]), loc(l, cs[1]), loc(l, cs[0])]; g.cen = loc(l / 2, t * (w + o) / 2); g.ancho2 = [cs[0], cs[1]];
        { const O = loc(0, t * (hw + o / 2)), path = [loc(0, t * hw), loc(0, s * hw), loc(l, s * hw), loc(l, far), loc(0, far), loc(0, t * (hw + o))]; g.partir = () => sectores(O, path, 1, 4, e.pz, g.riser); }
        S(s).push(loc(l, s * hw), loc(l, far), loc(0, far));
        (t > 0 ? L : R).push([loc(0, t * (hw + o))]);
        pz.push({ x0: x, x1: x + l - hw, p0: P0, d: D0 });
        pz.push({ x0: x + l - hw, x1: x + l - hw + w + o, p0: loc(l - hw, 0), d: mul(n, t) });
        pz.push({ x0: x + l - hw + w + o, x1: x + 2 * l + o, p0: loc(l - hw, t * (w + o)), d: mul(D0, -1) });
        p = loc(0, t * (w + o)); d = mul(D0, -1); x += 2 * l + o;
      }
    } else { g.xa = x; g.cen = P0; }
    g.xb = x;
    if (e.t === 'd' && e.pz > 1 && g.partir) {
      // descanso con peldaños: cada parte es un escalón con su propio contrapaso
      const partes = g.partir(), Ld = g.xb - g.xa;
      partes.forEach((q, j) => {
        if (j > 0) { y += e.cs[j - 1]; nro++; }
        const cen = mul(q.poly.reduce((a, b) => add(a, b), [0, 0]), 1 / q.poly.length);
        const gj = Object.assign({}, g, { parte: j, poly: q.poly, cen, riser: q.riser, xr: g.xa + Ld * j / e.pz, xa: g.xa + Ld * j / e.pz, xb: g.xa + Ld * (j + 1) / e.pz, y0: j ? els[els.length - 1].y1 : g.y0, y1: y, c: j ? e.cs[j - 1] : e.c, nro: j ? nro : g.nro });
        delete gj.partir; els.push(gj);
      });
    } else { delete g.partir; els.push(g); }
  });
  return { els, pz, L, R, xEnd: x, yTop: y, pEnd: p, dEnd: d, w, hw, n0: P.n0 };
}
// parte un descanso que gira en k escalones en abanico desde el punto O (esquina interior)
function sectores(O, path, iA, iB, k, riser0){
  const ang = v => Math.atan2(v[1], v[0]), v0 = sub(path[iA], O), v1 = sub(path[iB], O);
  let dA = ang(v1) - ang(v0); while (dA > Math.PI) dA -= 2 * Math.PI; while (dA < -Math.PI) dA += 2 * Math.PI;
  const cortes = [];
  for (let j = 1; j < k; j++) {
    const a = ang(v0) + dA * j / k, r = [Math.cos(a), Math.sin(a)]; let best = null;
    for (let q = 0; q < path.length - 1; q++) {
      const A = path[q], e = sub(path[q + 1], A), den = r[0] * e[1] - r[1] * e[0]; if (Math.abs(den) < 1e-12) continue;
      const w = sub(A, O), u = (w[0] * e[1] - w[1] * e[0]) / den, v = (w[0] * r[1] - w[1] * r[0]) / den;
      if (u > 1e-6 && v >= -1e-9 && v <= 1 + 1e-9 && (!best || u < best.u)) best = { u, s: q, v: Math.max(0, Math.min(1, v)), p: add(O, mul(r, u)) };
    }
    cortes.push(best || { s: iA, v: 0, p: path[iA] });
  }
  cortes.sort((a, b) => a.s - b.s || a.v - b.v);
  const pts = [{ s: 0, v: 0, p: path[0] }].concat(cortes, [{ s: path.length - 2, v: 1, p: path[path.length - 1] }]), out = [];
  for (let j = 0; j < k; j++) {
    const a = pts[j], b = pts[j + 1], poly = [O, a.p];
    for (let q = a.s + 1; q <= b.s; q++) poly.push(path[q]);
    poly.push(b.p);
    const lim = []; poly.forEach(p => { if (!lim.length || len(sub(p, lim[lim.length - 1])) > 1e-6) lim.push(p); }); if (lim.length > 2 && len(sub(lim[0], lim[lim.length - 1])) < 1e-6) lim.pop();
    out.push({ poly: lim, riser: j ? [O, a.p] : riser0 });
  }
  return out;
}
const elDe = (G, id) => G.els.find(g => g.id === id);
// punto de la línea de huella a una distancia x del arranque
function enX(G, x){
  const pz = G.pz;
  if (!pz.length || x <= 0) { const q = pz[0] || { p0: [0, 0], d: [0, 1], x0: 0 }; return { p: add(q.p0, mul(q.d, x - q.x0)), d: q.d }; }
  for (const q of pz) if (x <= q.x1 + 1e-9) return { p: add(q.p0, mul(q.d, x - q.x0)), d: q.d };
  return { p: add(G.pEnd, mul(G.dEnd, x - G.xEnd)), d: G.dEnd };
}
// franja de la planta entre dos distancias del recorrido (para vigas y losa)
function franja(G, xa, xb, half){
  const out = [];
  const seg = (a, b, p0, d, x0) => { const n = rot(d), pa = add(p0, mul(d, a - x0)), pb = add(p0, mul(d, b - x0)); out.push([sub(pa, mul(n, half)), sub(pb, mul(n, half)), add(pb, mul(n, half)), add(pa, mul(n, half))]); };
  const q0 = G.pz[0] || { p0: [0, 0], d: [0, 1], x0: 0 };
  if (xa < 0) seg(xa, Math.min(xb, 0), q0.p0, q0.d, 0);
  for (const q of G.pz) { const a = Math.max(xa, q.x0), b = Math.min(xb, q.x1); if (b > a + 1e-9) seg(a, b, q.p0, q.d, q.x0); }
  if (xb > G.xEnd) seg(Math.max(xa, G.xEnd), xb, G.pEnd, G.dEnd, G.xEnd);
  return out;
}
// muros: la orilla de la escalera desplazada hacia afuera (esquinas a inglete)
function desplazar(pts, dist){
  const Q0 = []; pts.forEach(p => { if (!Q0.length || len(sub(p, Q0[Q0.length - 1])) > 1e-6) Q0.push(p); });
  if (Q0.length < 2) return null;
  // sin puntos intermedios en línea recta (un muro por tramo, no uno por paso)
  const Q = [Q0[0]];
  for (let i = 1; i < Q0.length - 1; i++) { const a = sub(Q0[i], Q[Q.length - 1]), b = sub(Q0[i + 1], Q0[i]); if (Math.abs(a[0] * b[1] - a[1] * b[0]) > 1e-9 * len(a) * len(b) + 1e-12 || dot(a, b) < 0) Q.push(Q0[i]); }
  Q.push(Q0[Q0.length - 1]);
  const u = []; for (let i = 0; i < Q.length - 1; i++) { const v = sub(Q[i + 1], Q[i]); u.push(mul(v, 1 / len(v))); }
  const O = Q.map((p, i) => {
    if (i === 0) return add(p, mul(rot(u[0]), dist));
    if (i === Q.length - 1) return add(p, mul(rot(u[i - 1]), dist));
    const u1 = u[i - 1], u2 = u[i], cr = u1[0] * u2[1] - u1[1] * u2[0];
    if (Math.abs(cr) < 1e-6) return add(p, mul(rot(u1), dist));
    const a1 = add(p, mul(rot(u1), dist)), a2 = add(p, mul(rot(u2), dist)), dd = sub(a2, a1);
    return add(a1, mul(u1, (dd[0] * u2[1] - dd[1] * u2[0]) / cr));
  });
  return { P: Q, O };
}
// muro con sus esquinas unidas (a inglete) con los muros que tocan sus extremos
function muroPoly(G, m, todos){
  const q = muroBase(G, m); if (!q.L) return q;
  todos = todos || (ST.P && ST.P.murosL) || [];
  const u = mul(sub(m.b, m.a), 1 / q.L), o = mul(q.n, q.s * m.e);
  const cruce = (p1, d1, p2, d2) => { const cr = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(cr) < 1e-4) return null; const dd = sub(p2, p1); return add(p1, mul(d1, (dd[0] * d2[1] - dd[1] * d2[0]) / cr)); };
  [['a', 3], ['b', 2]].forEach(([k, idx]) => {
    const P0 = m[k];
    for (const w of todos) {
      if (w === m || w.id === m.id || !w.a || !w.b) continue;
      const kk = len(sub(w.a, P0)) < 0.03 ? 'a' : len(sub(w.b, P0)) < 0.03 ? 'b' : null; if (!kk) continue;
      const r = muroBase(G, w); if (!r.L) continue;
      const uw = mul(sub(w.b, w.a), 1 / r.L), ow = mul(r.n, r.s * w.e);
      const x = cruce(add(P0, o), u, add(w[kk], ow), uw);
      if (x && len(sub(x, P0)) < 4 * Math.max(m.e, w.e) + 0.05) { q.poly[idx] = x; break; }
    }
  });
  return q;
}
function muroBase(G, m){
  const v = sub(m.b, m.a), L = len(v), u = mul(v, 1 / L), n = rot(u), mid = mul(add(m.a, m.b), 0.5);
  let s;
  const dentro = q => G.els.some(g => g.poly && enPoli(q, g.poly));
  if (dentro(add(mid, mul(n, 0.03)))) s = -1; else if (dentro(add(mid, mul(n, -0.03)))) s = 1;
  else { const cs = G.els.filter(g => g.cen), c = cs.length ? mul(cs.reduce((a, g) => add(a, g.cen), [0, 0]), 1 / cs.length) : [0, 0]; s = dot(n, sub(mid, c)) >= 0 ? 1 : -1; }
  if (m.flip) s = -s;
  const o = mul(n, s * m.e);
  return { poly: [m.a, m.b, add(m.b, o), add(m.a, o)], s, n, L };
}
// columna: rectángulo a × b centrado en su punto, girado ang grados
function colPoly(c){
  const t = (c.ang || 0) * Math.PI / 180, u = [Math.cos(t), Math.sin(t)], n = rot(u), ha = c.a / 2, hb = c.b / 2;
  return [add(add(c.p, mul(u, -ha)), mul(n, -hb)), add(add(c.p, mul(u, ha)), mul(n, -hb)), add(add(c.p, mul(u, ha)), mul(n, hb)), add(add(c.p, mul(u, -ha)), mul(n, hb))];
}
// viga dibujada: franja de ancho b centrada en la línea a–b
// (a y b son los extremos; w es el ancho)
function vlPoly(v){
  const d = sub(v.b, v.a), L = len(d) || 1, n = mul(rot(mul(d, 1 / L)), (v.w || 0.25) / 2);
  return [add(v.a, n), add(v.b, n), sub(v.b, n), sub(v.a, n)];
}
const altoCol = (P, G, c) => c.alto > 0 ? c.alto : (G.yTop - P.n0) + 0.90;
const fondoVL = (P, G, v) => v.fondo > 0 || v.fondo < 0 ? v.fondo : P.n0 + (G.yTop - P.n0) + 0.90 - v.h;   // sin medir: arriba, a ras de los muros
// muro a todo lo largo de un lado: un tramo editable por cada lado recto de la orilla
function muroLargo(G, P, sd, M){
  const s = lados(sd); M = M || { e: 0.15, alto: 0 };
  (s > 0 ? G.L : G.R).forEach(pl => { const q = desplazar(pl, 0); if (!q) return; for (let i = 0; i < q.P.length - 1; i++) P.murosL.push({ id: uid(), a: q.P[i].slice(), b: q.P[i + 1].slice(), e: M.e || 0.15, alto: M.alto || 0 }); });
}
// dónde cae un punto de la planta en el corte (x del recorrido y de qué lado está)
function proyectar(G, p){
  let best = null;
  G.pz.forEach((q, i) => { const L = q.x1 - q.x0, t0 = dot(sub(p, q.p0), q.d), t = Math.max(i === 0 ? -50 : 0, Math.min(i === G.pz.length - 1 ? L + 50 : L, t0)), c = add(q.p0, mul(q.d, t)), dd = len(sub(p, c)); if (!best || dd < best.dd) best = { dd, x: q.x0 + t, lado: dot(sub(p, c), rot(q.d)) >= 0 ? 1 : -1 }; });
  return best || { x: 0, lado: 1 };
}
const altoMuro = (P, G, M) => M.alto > 0 ? M.alto : (G.yTop - P.n0) + 0.90; // sin medir: hasta un poco más arriba de la llegada
const lados = s => s === 'izq' ? 1 : -1;
// la losa de la escalera (garganta) vista en corte: línea de abajo
function losaInf(P, G){
  const t = P.garganta || 0, n0 = P.n0, E = G.els;
  if (t <= 0) return null;
  const pl = [];
  for (let i = 0; i < E.length;) {
    const enRun = g => g.t === 'p' || g.parte != null;
    if (enRun(E[i])) {
      // los peldaños del abanico (o de un tramo curvo) llevan su propia pendiente, aparte de los pasos rectos
      const tipo = g => g.parte != null && !g.tv ? 'w' : 'p', t0 = tipo(E[i]);
      let j = i; while (j < E.length && enRun(E[j]) && tipo(E[j]) === t0) j++;
      const cs = []; for (let k = i; k <= Math.min(j, E.length - 1); k++) cs.push([E[k].xr, E[k].y0]);
      const a = cs[0], b = cs[cs.length - 1], m = b[0] - a[0] > 1e-6 ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
      let bb = Infinity; cs.forEach(c => { bb = Math.min(bb, c[1] - m * c[0]); });
      pl.push({ m, b: bb - t * Math.sqrt(1 + m * m), xs: a[0], xe: b[0] }); i = j;
    } else { if (E[i].t === 'd') pl.push({ m: 0, b: E[i].y1 - t, xs: E[i].xa, xe: E[i].xb }); i++; }
  }
  if (!pl.length) return null;
  const yU = G.yTop - (P.losa.e || 0.20), f = (q, x) => q.m * x + q.b, pts = [];
  const q0 = pl[0];
  if (q0.m > 1e-6) { const xi = Math.max(0, Math.min((n0 - q0.b) / q0.m, q0.xe)); pts.push([xi, n0]); if (f(q0, xi) > n0 + 1e-4) pts.push([xi, f(q0, xi)]); }
  else pts.push([q0.xs, n0], [q0.xs, q0.b]);
  for (let k = 0; k < pl.length - 1; k++) {
    const A = pl[k], B = pl[k + 1];
    let xi = Math.abs(A.m - B.m) > 1e-6 ? (B.b - A.b) / (A.m - B.m) : B.xs;
    xi = Math.max(A.xs, Math.min(B.xe, xi));
    const ya = f(A, xi), yb = f(B, xi); pts.push([xi, ya]); if (Math.abs(ya - yb) > 1e-4) pts.push([xi, yb]);
  }
  // la losa inclinada sigue subiendo hasta encontrarse con la losa del piso de arriba (aunque pase el último contrapaso)
  const Z = pl[pl.length - 1]; let xFin = G.xEnd + 0.6;
  if (Z.m > 1e-6) { const xe = Math.max(Z.xs, (yU - Z.b) / Z.m); pts.push([xe, yU]); xFin = Math.max(xFin, xe + 0.15); }
  else pts.push([G.xEnd, Z.b], [G.xEnd, yU]);
  pts.forEach(p => { p[1] = Math.max(n0, p[1]); });
  const fx = x => {
    if (x <= pts[0][0]) return n0;
    for (let k = 1; k < pts.length; k++) { const a = pts[k - 1], b = pts[k]; if (x <= b[0]) return b[0] - a[0] < 1e-9 ? Math.max(a[1], b[1]) : a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); }
    return yU;
  };
  return { pts, f: fx, yU, xFin };
}
// lo más alto de la escalera debajo de un tramo del recorrido (para la altura libre)
function supEn(G, xa, xb){
  let y = -Infinity, xm = (xa + xb) / 2;
  G.els.forEach(g => { if (g.t === 'f') { if (xb >= g.xr - 1e-6) { if (g.y1 > y) { y = g.y1; xm = Math.max(xa, g.xr); } } return; } if (g.xa < xb && g.xb > xa && g.y1 > y) { y = g.y1; xm = Math.min(xb, Math.max(xa, g.xb)) - 0.02; } });
  if (y === -Infinity) { y = xa > G.xEnd ? G.yTop : G.n0; }
  return { y, x: xm };
}
// el techo (losa superior) es una sola losa rectangular que tapa toda la zona cubierta, no una franja que sigue los giros
function losaPlanta(P, G, extra){
  const R = P.losa.rect; if (R && R.length === 4) return [[[R[0], R[1]], [R[2], R[1]], [R[2], R[3]], [R[0], R[3]]]];
  const r = rangoLosa(P, G), q = franja(G, r[0], r[1], G.hw + (extra || 0) + (P.losa.extra || 0));
  if (!q.length) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  q.forEach(z => z.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
  return [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
}
const rangoLosa = (P, G) => { const L = P.losa, fin = L.cubre === 'final';
  const a = isFinite(L.x0) ? L.x0 : fin ? L.borde : -0.6, b = isFinite(L.x1) ? L.x1 : fin ? G.xEnd + 0.6 : L.borde;
  return [Math.min(a, b), Math.max(a, b)]; };
// fija los dos extremos del techo; el «borde» es el extremo que da hacia la escalera
// si la losa ya fue estirada a mano en la planta, lo que se cambia en el corte la corre por el mismo lado
function seguirRect(P, G, r0){
  const R = P.losa.rect; if (!R) return; const r = rangoLosa(P, G), d = (G.pz[0] || { d: [0, 1] }).d, d0 = r[0] - r0[0], d1 = r[1] - r0[1];
  if (Math.abs(d[1]) > 0.99) { if (d[1] > 0) { R[1] = r05(R[1] + d0); R[3] = r05(R[3] + d1); } else { R[3] = r05(R[3] - d0); R[1] = r05(R[1] - d1); } }
  else if (Math.abs(d[0]) > 0.99) { if (d[0] > 0) { R[0] = r05(R[0] + d0); R[2] = r05(R[2] + d1); } else { R[2] = r05(R[2] - d0); R[0] = r05(R[0] - d1); } }
  else delete P.losa.rect;
}
function fijarRango(P, a, b){ const L = P.losa; if (b < a) [a, b] = [b, a]; if (b - a < 0.1) b = a + 0.1; L.x0 = r05(a); L.x1 = r05(b); L.borde = L.cubre === 'final' ? L.x0 : L.x1; }
function moverRango(P, G, dx){ const r = rangoLosa(P, G); fijarRango(P, r[0] + dx, r[1] + dx); }
function libreViga(P, G, v){ const s = supEn(G, v.x, v.x + v.b); return { libre: v.fondo - s.y, x: s.x, y: s.y }; }
function libreLosa(P, G){ const r = rangoLosa(P, G), s = supEn(G, Math.max(0, r[0]), r[1]); return { libre: P.losa.fondo - s.y, x: s.x, y: s.y }; }

/* ===================== REVISIÓN (observaciones) ===================== */
function revisar(P, G){
  const obs = [], ps = G.els.filter(g => g.t === 'p'), cps = G.els.map(g => g.c);
  if (cps.length) {
    const mn = Math.min(...cps), mx = Math.max(...cps);
    if (mx - mn >= 0.01) obs.push({ n: 'alerta', t: `Los contrapasos varían de ${cm(mn)} a ${cm(mx)} cm (diferencia ${cm(mx - mn)} cm).` });
  }
  const altos = G.els.filter(g => g.c > 0.18).map(g => g.nro), cortos = ps.filter(g => g.e.h < 0.25).map(g => g.nro);
  const fuera = ps.filter(g => { const b = 2 * g.e.c + g.e.h; return b < 0.60 || b > 0.64; }).map(g => g.nro);
  if (altos.length) obs.push({ n: 'alerta', t: `Contrapaso mayor a 18 cm en: ${lista(altos)}.` });
  if (cortos.length) obs.push({ n: 'alerta', t: `Paso menor a 25 cm en: ${lista(cortos)}.` });
  if (fuera.length) obs.push({ n: 'info', t: `2CP + P fuera de 60–64 cm en: ${lista(fuera)}.` });
  if (P.ancho < 0.9) obs.push({ n: 'alerta', t: `Ancho de ${m2(P.ancho)} m (menor a 0.90 m).` });
  P.vigas.forEach((v, i) => { const l = libreViga(P, G, v).libre; if (l < LIBRE_MIN) obs.push({ n: 'alerta', t: `Viga V-${i + 1}: altura libre ${m2(l)} m (menor a ${m2(LIBRE_MIN)} m).` }); });
  if (P.losa.on) { const l = libreLosa(P, G).libre; if (l < LIBRE_MIN) obs.push({ n: 'alerta', t: `Losa superior: altura libre ${m2(l)} m (menor a ${m2(LIBRE_MIN)} m).` });
    const dif = P.losa.fondo + P.losa.e - G.yTop; if (Math.abs(dif) >= 0.01 && Math.abs(dif) <= 0.30) obs.push({ n: 'alerta', t: `La losa superior termina en NPT ${nivelTxt(P.losa.fondo + P.losa.e)} y la llegada está en NPT ${nivelTxt(G.yTop)}: queda ${cm(Math.abs(dif))} cm ${dif < 0 ? 'más abajo' : 'más arriba'}. Si es el mismo piso, toca «A nivel de la llegada» en Entorno.` }); }
  if (!obs.length) obs.push({ n: 'ok', t: 'Sin observaciones en pasos, contrapasos ni alturas libres.' });
  return obs;
}
function lista(a){ if (a.length > 8) return 'pasos ' + a.slice(0, 8).join(', ') + '… (' + a.length + ')'; return (a.length > 1 ? 'pasos ' : 'paso ') + a.join(', '); }
function resumen(P, G){
  const nCP = G.els.length, nP = G.els.filter(g => g.t === 'p').length, nD = G.els.filter(g => g.t === 'd').length;
  const cps = G.els.map(g => g.c), prom = cps.reduce((a, b) => a + b, 0) / (cps.length || 1);
  return { nCP, nP, nD, alto: G.yTop - P.n0, des: G.xEnd, prom };
}

/* ===================== ESTADO ===================== */
const ST = { P: null, G: null, U: null, sel: null, vista: 'todo', tab: 'med', hist: [], redo: [], root: null, tools: null, visible: false, lista: [], ver: 0, snap: null };
const V = {}; // vistas: planta, corte, 3d
let tGuardar = null;
function recalcular(){ ST.G = geo(ST.P);
  if (ST.P.muros.izq.on || ST.P.muros.der.on) { ['izq', 'der'].forEach(sd => { if (ST.P.muros[sd].on) { muroLargo(ST.G, ST.P, sd, ST.P.muros[sd]); ST.P.muros[sd].on = false; } }); guardar(); } ST.U = losaInf(ST.P, ST.G); ST.ver++; pedir(); }
function guardar(){ clearTimeout(tGuardar); const P = ST.P; tGuardar = setTimeout(() => { if (!P) return; P.mod = Date.now(); BD.poner(P).catch(() => aviso('No se pudo guardar en la tableta')); }, 350); }
const foto = () => JSON.stringify(Object.assign({}, ST.P, { fotos: undefined }));
function historia(snap){ ST.hist.push(snap || foto()); if (ST.hist.length > 80) ST.hist.shift(); ST.redo = []; barra(); }
function cambiar(fn, o){
  o = o || {};
  if (o.hist !== false) historia(o.snap);
  fn(); normalizar(ST.P); recalcular(); guardar();
  if (o.panel !== false) panel(); else refrescarPanel();
}
function deshacer(){ if (!ST.hist.length) return; ST.redo.push(foto()); const f = ST.P.fotos; ST.P = normalizar(Object.assign(JSON.parse(ST.hist.pop()), { fotos: f })); validarSel(); recalcular(); guardar(); panel(); barra(); }
function rehacer(){ if (!ST.redo.length) return; ST.hist.push(foto()); const f = ST.P.fotos; ST.P = normalizar(Object.assign(JSON.parse(ST.redo.pop()), { fotos: f })); validarSel(); recalcular(); guardar(); panel(); barra(); }
function verCorte(id){ ST.P.corteVer = id; guardar(); const v = V.corte; if (v) { v.auto = true; encajar('corte'); } marcarCortes(); pedir(); }
function marcarCortes(){
  const c = ST.root && ST.root.querySelector('#vxCortes'); if (!c || !ST.P) return; const P = ST.P;
  c.innerHTML = [{ id: 'A', n: 'A' }].concat(P.cortes || []).map(k => `<button data-vc="${k.id}" class="${P.corteVer === k.id ? 'on' : ''}">${k.n}-${k.n}</button>`).join('');
  c.querySelectorAll('[data-vc]').forEach(b => b.onclick = () => verCorte(b.dataset.vc));
  ST.root.querySelectorAll('[data-lc]').forEach(b => b.style.display = P.corteVer === 'A' ? '' : 'none');
}
function validarSel(){ const s = ST.sel; if (!s) return; if (s.t === 'k' && !todosCortes(ST.P).some(k => k.id === s.id)) ST.sel = null; if (s.t === 'w' && !ST.P.murosL.some(m => m.id === s.id)) ST.sel = null; if (s.t === 'e' && !ST.P.els.some(e => e.id === s.id)) ST.sel = null; if (s.t === 'v' && !ST.P.vigas.some(v => v.id === s.id)) ST.sel = null; if (s.t === 'c' && !ST.P.columnas.some(v => v.id === s.id)) ST.sel = null; if (s.t === 'b' && !ST.P.vigasL.some(v => v.id === s.id)) ST.sel = null; }
const esSel = g => ST.sel && ST.sel.t === 'e' && ST.sel.id === g.id;
function seleccionar(s, desdeVista){
  ST.sel = s; ST.pad3 = false; pedir();
  if (desdeVista && s) {
    if (s.t === 'e' && ST.tab !== 'med') { ST.tab = 'med'; panel(); }
    else if ((s.t === 'v' || s.t === 'l' || s.t === 'w' || s.t === 'c' || s.t === 'b') && ST.tab !== 'ent') { ST.tab = 'ent'; panel(); }
    else marcarSel();
    const fila = ST.root.querySelector(s.t === 'e' ? `[data-fila="${s.id}"]` : s.t === 'v' ? `[data-viga="${s.id}"]` : s.t === 'w' ? `[data-muro="${s.id}"]` : s.t === 'c' ? `[data-col="${s.id}"]` : s.t === 'b' ? `[data-vl="${s.id}"]` : '[data-losa]');
    if (fila) fila.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } else marcarSel();
}

/* ===================== DIBUJO 2D (común) ===================== */
function pincel(x, T){
  const S = p => [T.ox + p[0] * T.k, T.oy - p[1] * T.k];
  const D = {
    S,
    pl(pts, cerrar){ x.beginPath(); pts.forEach((p, i) => { const s = S(p); i ? x.lineTo(s[0], s[1]) : x.moveTo(s[0], s[1]); }); if (cerrar) x.closePath(); },
    ln(a, b){ const A = S(a), B = S(b); x.beginPath(); x.moveTo(A[0], A[1]); x.lineTo(B[0], B[1]); x.stroke(); },
    tx(t, p, o){
      o = o || {}; const s = S(p);
      x.save(); x.translate(s[0] + (o.dx || 0) * T.u, s[1] + (o.dy || 0) * T.u); if (o.ang) x.rotate(o.ang);
      x.font = `${o.w || 500} ${T.fs * (o.s || 1)}px Inter, "Segoe UI", Roboto, system-ui, sans-serif`;
      x.textAlign = o.al || 'center'; x.textBaseline = o.bl || 'middle';
      if (o.fondo) { const m = x.measureText(t).width, h = T.fs * (o.s || 1); const ax = o.al === 'left' ? 0 : o.al === 'right' ? -m : -m / 2; x.fillStyle = o.fondo; x.fillRect(ax - 2 * T.u, -h * 0.62, m + 4 * T.u, h * 1.24); }
      x.fillStyle = o.c || INK; x.fillText(t, 0, 0); x.restore();
    },
    ancho(t, s){ x.font = `500 ${T.fs * (s || 1)}px Inter, "Segoe UI", Roboto, system-ui, sans-serif`; return x.measureText(t).width; }
  };
  return D;
}
// cota alineada: off = distancia (m) hacia la izquierda de A→B
function cota(x, T, D, A, B, off, txt, o){
  o = o || {};
  const v = sub(B, A), L = len(v); if (L < 1e-6) return;
  const e = mul(v, 1 / L), nn = rot(e), sg = off >= 0 ? 1 : -1, px = 1 / T.k;
  const a = add(A, mul(nn, off)), b = add(B, mul(nn, off));
  x.strokeStyle = o.c || GRIS; x.lineWidth = 0.75 * T.u;
  if (Math.abs(off) > 4 * px * T.u) { D.ln(add(A, mul(nn, sg * 3 * px * T.u)), add(a, mul(nn, sg * 3 * px * T.u))); D.ln(add(B, mul(nn, sg * 3 * px * T.u)), add(b, mul(nn, sg * 3 * px * T.u))); }
  D.ln(add(a, mul(e, -3 * px * T.u)), add(b, mul(e, 3 * px * T.u)));
  const tk = mul(add(e, nn), 3.2 * px * T.u / Math.SQRT2); x.lineWidth = 1.3 * T.u;
  D.ln(sub(a, tk), add(a, tk)); D.ln(sub(b, tk), add(b, tk));
  if (!txt) return;
  const tw = D.ancho(txt, o.s || 0.92);
  if (L * T.k < tw + 2 * T.u && !o.forzar) return;
  let ang = -Math.atan2(e[1], e[0]); if (ang > Math.PI / 2 + 1e-3) ang -= Math.PI; if (ang < -Math.PI / 2 - 1e-3) ang += Math.PI;
  const m = add(mul(add(a, b), 0.5), mul(nn, sg * T.fs * 0.62 / T.k));
  D.tx(txt, m, { ang, s: o.s || 0.92, c: o.c || GRIS, w: o.w || 600 });
}
const tramas = new Map();
function trama(x, tipo, u){
  const key = tipo + '|' + Math.round(u * 10);
  let c = tramas.get(key);
  if (!c) {
    const t = Math.max(4, Math.round((tipo === 'concreto' ? 7 : tipo === 'viga' ? 5 : 6) * u));
    c = document.createElement('canvas'); c.width = c.height = t; const g = c.getContext('2d');
    g.fillStyle = tipo === 'muro' ? '#D9DDDF' : tipo === 'viga' ? '#B9BFC3' : tipo === 'tierra' ? '#E6E2D8' : '#E3E1DA'; g.fillRect(0, 0, t, t);
    g.strokeStyle = tipo === 'viga' ? '#5B646B' : '#8C9499'; g.lineWidth = Math.max(0.6, 0.7 * u);
    g.beginPath(); g.moveTo(0, t); g.lineTo(t, 0); g.moveTo(-1, 1); g.lineTo(1, -1); g.moveTo(t - 1, t + 1); g.lineTo(t + 1, t - 1); g.stroke();
    if (tipo === 'concreto') { g.fillStyle = '#9AA1A6'; g.fillRect(t * 0.2, t * 0.25, Math.max(1, u), Math.max(1, u)); }
    tramas.set(key, c);
  }
  return x.createPattern(c, 'repeat');
}
function marcaNivel(x, T, D, p, txt, o){
  o = o || {}; const s = D.S(p), u = T.u;
  x.fillStyle = o.c || INK; x.strokeStyle = o.c || INK; x.lineWidth = 0.9 * u;
  x.beginPath(); x.moveTo(s[0], s[1]); x.lineTo(s[0] - 4.5 * u, s[1] - 7 * u); x.lineTo(s[0] + 4.5 * u, s[1] - 7 * u); x.closePath(); x.stroke();
  x.beginPath(); x.moveTo(s[0] - 4.5 * u, s[1] - 7 * u); x.lineTo(s[0] + 4.5 * u, s[1] - 7 * u); x.lineTo(s[0], s[1]); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(s[0] - 7 * u, s[1]); x.lineTo(s[0] + 7 * u, s[1]); x.stroke();
  D.tx(txt, p, { dx: 7, dy: -9, al: 'left', bl: 'middle', s: 0.85, w: 650, c: o.c || INK });
}
function insignia(x, T, D, p, n, V){
  const s = D.S(p), r = 9 * T.u;
  x.fillStyle = INK; x.beginPath(); x.arc(s[0], s[1], r, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 1.2 * T.u;
  x.strokeRect(s[0] - 4.5 * T.u, s[1] - 3 * T.u, 9 * T.u, 6.5 * T.u); x.beginPath(); x.arc(s[0], s[1] + 0.3 * T.u, 1.8 * T.u, 0, Math.PI * 2); x.stroke();
  if (n > 1) { x.fillStyle = ACC; x.beginPath(); x.arc(s[0] + r * 0.8, s[1] - r * 0.8, 6 * T.u, 0, Math.PI * 2); x.fill(); x.fillStyle = INK; x.font = `700 ${8.5 * T.u}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, s[0] + r * 0.8, s[1] - r * 0.8 + 0.5); }
  if (V) V.insignias.push({ x: s[0], y: s[1], r: r + 4 });
}
const COLOR_NOTA = '#FF7A2F';
function dibNotas(x, T, D, vista, Vv){
  const P = ST.P; if (!P.notas) return;
  P.notas.filter(q => q.vista === vista).forEach(q => {
    const s = D.S([q.x, q.y]), r = 9 * T.u, sel = Vv && ST.notaSel === q.id;
    x.save(); x.fillStyle = sel ? INK : COLOR_NOTA; x.strokeStyle = '#fff'; x.lineWidth = 1.4 * T.u;
    x.beginPath(); x.moveTo(s[0], s[1]); x.lineTo(s[0] - r * 0.62, s[1] - r * 1.1); x.arc(s[0], s[1] - r * 1.75, r, Math.PI * 0.78, Math.PI * 2.22); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = '#fff'; x.font = `700 ${r * 1.05}px Inter, Roboto, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(q.n), s[0], s[1] - r * 1.72);
    if (q.foto) { x.fillStyle = INK; x.beginPath(); x.arc(s[0] + r * 0.9, s[1] - r * 2.5, r * 0.5, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = T.u; x.strokeRect(s[0] + r * 0.65, s[1] - r * 2.62, r * 0.5, r * 0.32); }
    x.restore();
    if (Vv) Vv.pines.push({ id: q.id, x: s[0], y: s[1] - r * 1.6, r: r * 1.6 });
  });
}
function fotosPorRef(){ const m = new Map(); ST.P.fotos.forEach(f => { if (!f.ref || f.ref === 'g') return; m.set(f.ref, (m.get(f.ref) || []).concat(f)); }); return m; }

/* ===================== PLANTA ===================== */
function cajaPlanta(P, G, mg){
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const ver = p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  G.L.concat(G.R).forEach(pl => pl.forEach(ver)); G.els.forEach(g => g.poly && g.poly.forEach(ver)); (P.murosL || []).forEach(m => muroPoly(G, m).poly.forEach(ver)); (P.columnas || []).forEach(c => colPoly(c).forEach(ver)); (P.vigasL || []).forEach(v => vlPoly(v).forEach(ver)); ver(add(G.pEnd, mul(G.dEnd, 0.5)));
  const m = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0) + (mg || 1.0);
  return [x0 - m, y0 - m, x1 + m, y1 + m];
}
function dibPlanta(x, T, o){
  o = o || {};
  const P = ST.P, G = ST.G, D = pincel(x, T), u = T.u, hw = G.hw;
  const eMax = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0);
  // muros
  ['izq', 'der'].forEach(sd => {
    const M = P.muros[sd]; if (!M.on) return; const s = lados(sd);
    (s > 0 ? G.L : G.R).forEach(pl => {
      const of = desplazar(pl, s * M.e); if (!of) return;
      x.fillStyle = trama(x, 'muro', u);
      for (let i = 0; i < of.P.length - 1; i++) { D.pl([of.P[i], of.P[i + 1], of.O[i + 1], of.O[i]], true); x.fill(); }
      x.strokeStyle = INK; x.lineWidth = 1.5 * u; D.pl(of.O); x.stroke();
      if (o.ui) { const i = Math.floor((of.P.length - 1) / 2); V.planta.muros.push({ sd, poly: [of.P[i], of.P[i + 1], of.O[i + 1], of.O[i]] }); }
    });
  });
  // muros libres (dibujados por el usuario)
  P.murosL.forEach((m, i) => {
    const q = muroPoly(G, m), sel = o.ui && ST.sel && ST.sel.t === 'w' && ST.sel.id === m.id;
    D.pl(q.poly, true); x.fillStyle = trama(x, 'muro', u); x.fill(); x.strokeStyle = sel ? ACC : INK; x.lineWidth = (sel ? 2.6 : 1.5) * u; x.stroke();
    if (o.cotas !== false) cota(x, T, D, m.a, m.b, q.s * m.e / 2, m2(q.L), { w: 700, c: INK });
    if (o.ui) V.planta.murosL.push({ id: m.id, poly: q.poly });
  });
  // pasos y descansos
  G.els.forEach(g => { if (!g.poly) return; D.pl(g.poly, true); x.fillStyle = esSel(g) && o.ui ? ACC_A + '.30)' : g.t === 'd' ? '#F0EEE7' : '#F7F5EF'; x.fill(); });
  // llegada (piso superior)
  const ll = G.els[G.els.length - 1];
  { const n = rot(G.dEnd), a = sub(G.pEnd, mul(n, hw)), b = add(G.pEnd, mul(n, hw)), c = add(b, mul(G.dEnd, 0.45)), d = add(a, mul(G.dEnd, 0.45));
    x.setLineDash([5 * u, 4 * u]); x.strokeStyle = GRIS; x.lineWidth = 0.8 * u; D.pl([b, c, d, a]); x.stroke(); x.setLineDash([]);
    if (esSel(ll) && o.ui) { D.pl([a, b, c, d], true); x.fillStyle = ACC_A + '.22)'; x.fill(); } }
  // contrapasos
  x.strokeStyle = INK;
  // convención de planta: se corta a ~1.20 m; lo que está más arriba va en punteado
  const yc = P.n0 + (P.hCorte || 1.2), conCorte = P.cortePlanta !== false && G.els.some(g => g.t !== 'f' && g.y1 > yc + 1e-6);
  const arriba = g => conCorte && g.y1 > yc + 1e-6;
  G.els.forEach(g => { x.lineWidth = (g.t === 'f' ? 2 : 1.1) * u; if (arriba(g)) { x.setLineDash([4 * u, 3 * u]); x.strokeStyle = GRIS; x.lineWidth = 0.8 * u; } D.ln(g.riser[0], g.riser[1]); x.setLineDash([]); x.strokeStyle = INK; });
  // orillas
  const orillas = () => G.L.concat(G.R).forEach(pl => { if (pl.length > 1) { D.pl(pl); x.stroke(); } });
  if (!conCorte) { x.lineWidth = 1.6 * u; orillas(); }
  else {
    // zona cortada (pasos bajo el plano de corte): orilla llena; el resto: punteada
    const zona = () => { x.beginPath(); G.els.forEach(g => { if (!g.poly || arriba(g)) return; const c = mul(g.poly.reduce((a, q) => add(a, q), [0, 0]), 1 / g.poly.length), f = 1 + Math.max(0.03, 4 / (T.k * 0.3)); g.poly.forEach((q, i) => { const sp = D.S(add(c, mul(sub(q, c), f))); i ? x.lineTo(sp[0], sp[1]) : x.moveTo(sp[0], sp[1]); }); x.closePath(); }); };
    x.save(); zona(); x.clip(); x.strokeStyle = INK; x.lineWidth = 1.6 * u; orillas(); x.restore();
    x.save(); zona(); x.rect(-1e5, -1e5, 2e5, 2e5); x.clip('evenodd'); x.strokeStyle = GRIS; x.lineWidth = 0.9 * u; x.setLineDash([5 * u, 3.5 * u]); orillas(); x.restore();
    x.setLineDash([]); x.strokeStyle = INK;
    // línea de corte quebrada sobre el primer paso que queda arriba
    const gb = G.els.find(g => g.t !== 'f' && arriba(g) && g.poly);
    if (gb) {
      const a = gb.riser[0], b = gb.riser[1], dd = gb.d, nn = gb.n, l = Math.min(gb.largo || 0.25, 0.5);
      const A = add(add(a, mul(nn, -0.12)), mul(dd, -0.04)), B = add(add(b, mul(nn, 0.12)), mul(dd, l * 0.9)), M = mul(add(A, B), 0.5), v = sub(B, A), L = len(v), e = mul(v, 1 / L), o = rot(e);
      const pts = [A, add(M, mul(e, -0.06)), add(add(M, mul(e, -0.02)), mul(o, 0.07)), add(add(M, mul(e, 0.02)), mul(o, -0.07)), add(M, mul(e, 0.06)), B];
      x.strokeStyle = '#fff'; x.lineWidth = 5 * u; D.pl(pts); x.stroke(); x.strokeStyle = INK; x.lineWidth = 1.4 * u; D.pl(pts); x.stroke();
    }
  }
  // baranda (línea doble por dentro)
  if (P.baranda.on) {
    const s = lados(P.baranda.lado);
    (s > 0 ? G.L : G.R).forEach(pl => { [0.035, 0.07].forEach(dd => { const of = desplazar(pl, -s * dd); if (!of) return; x.strokeStyle = GRIS; x.lineWidth = 0.7 * u; D.pl(of.O); x.stroke(); }); });
  }
  // losa superior y vigas (están arriba: línea punteada)
  x.setLineDash([7 * u, 4 * u]);
  if (P.losa.on) {
    const q = losaPlanta(P, G, eMax + 0.05);
    x.strokeStyle = o.ui && ST.sel && ST.sel.t === 'l' ? ACC : '#7A848A'; x.lineWidth = 1 * u;
    q.forEach(z => { D.pl(z, true); x.stroke(); });
    if (q.length) { const z = q[q.length - 1 > 0 && P.losa.cubre === 'inicio' ? q.length - 1 : 0]; const c = mul(add(add(z[0], z[1]), add(z[2], z[3])), 0.25); D.tx('LOSA SUPERIOR (proy.)', c, { s: 0.8, c: '#7A848A', w: 700, fondo: 'rgba(255,255,255,.75)' }); }
    if (o.ui) V.planta.losa = q;
  }
  P.vigas.forEach((v, i) => {
    const q = franja(G, v.x, v.x + v.b, hw + eMax + 0.10); const sel = o.ui && ST.sel && ST.sel.t === 'v' && ST.sel.id === v.id;
    x.strokeStyle = sel ? ACC : INK; x.lineWidth = (sel ? 2 : 1.1) * u;
    q.forEach(z => { D.pl(z, true); x.stroke(); });
    if (q.length) { const z = q[0], c = mul(add(add(z[0], z[1]), add(z[2], z[3])), 0.25), n = rot(enX(G, v.x).d); D.tx('V-' + (i + 1), add(c, mul(n, hw * 0.55)), { s: 0.85, w: 800, fondo: 'rgba(255,255,255,.85)' }); }
    if (o.ui) V.planta.vigas.push({ id: v.id, q });
  });
  (P.vigasL || []).forEach((v, i) => {
    const q = vlPoly(v), sel = o.ui && ST.sel && ST.sel.t === 'b' && ST.sel.id === v.id;
    x.strokeStyle = sel ? ACC : INK; x.lineWidth = (sel ? 2 : 1.1) * u; D.pl(q, true); x.stroke();
    D.tx('V-' + (P.vigas.length + i + 1) + ' ' + cm(v.w) + '×' + cm(v.h), mul(add(v.a, v.b), 0.5), { s: 0.8, w: 800, fondo: 'rgba(255,255,255,.85)' });
    if (o.ui) V.planta.vigasL.push({ id: v.id, poly: q });
  });
  x.setLineDash([]);
  (P.columnas || []).forEach((c, i) => {
    const q = colPoly(c), sel = o.ui && ST.sel && ST.sel.t === 'c' && ST.sel.id === c.id;
    D.pl(q, true); x.fillStyle = '#6F777C'; x.fill(); x.strokeStyle = sel ? ACC : INK; x.lineWidth = (sel ? 2.6 : 1.5) * u; x.stroke();
    D.tx('C-' + (i + 1), add(c.p, [0, -(Math.max(c.a, c.b) / 2 + 0.12)]), { s: 0.8, w: 800, fondo: 'rgba(255,255,255,.85)' });
    if (o.ui) V.planta.cols.push({ id: c.id, poly: q });
  });
  // línea de huella y SUBE
  { const pts = [enX(G, 0.12).p]; G.pz.forEach(q => pts.push(add(q.p0, mul(q.d, q.x1 - q.x0)))); pts.push(add(G.pEnd, mul(G.dEnd, 0.30)));
    x.strokeStyle = INK; x.lineWidth = 0.9 * u; D.pl(pts); x.stroke();
    const s0 = D.S(pts[0]); x.fillStyle = INK; x.beginPath(); x.arc(s0[0], s0[1], 2.6 * u, 0, Math.PI * 2); x.fill();
    const a = D.S(pts[pts.length - 2]), b = D.S(pts[pts.length - 1]), an = Math.atan2(b[1] - a[1], b[0] - a[0]), hl = 8 * u;
    x.beginPath(); x.moveTo(b[0], b[1]); x.lineTo(b[0] - hl * Math.cos(an - 0.38), b[1] - hl * Math.sin(an - 0.38)); x.lineTo(b[0] - hl * Math.cos(an + 0.38), b[1] - hl * Math.sin(an + 0.38)); x.closePath(); x.fill();
    const d0 = G.pz[0] ? G.pz[0].d : [0, 1];
    D.tx('SUBE', add(enX(G, 0.12).p, mul(rot(d0), hw * 0.62)), { s: 0.75, w: 800 }); // más hacia el borde: no se monta sobre el número del paso 1
  }
  // números de paso
  G.els.forEach(g => { if (g.t !== 'p' || !g.cen || g.largo * T.k < T.fs * 0.95) return; D.tx(String(g.nro), sub(g.cen, mul(g.n, G.hw * 0.5)), { s: 0.78, w: 650, c: GRIS }); });
  // niveles
  { const d0 = G.pz[0] ? G.pz[0].d : [0, 1], eD = P.muros.der.on ? P.muros.der.e : 0; marcaNivel(x, T, D, add(enX(G, 0).p, add(mul(d0, -0.30), mul(rot(d0), -(hw + eD + 0.95)))), 'NPT ' + nivelTxt(P.n0)); }
  G.els.forEach(g => { if (g.t !== 'd') return; if (g.parte != null) { D.tx(nivelTxt(g.y1), g.cen, { s: 0.72, w: 700, fondo: 'rgba(247,245,239,.85)' }); return; } const t = 'DESCANSO  NPT ' + nivelTxt(g.y1), cab = D.ancho(t, 0.8) < Math.max(G.w, g.largo) * T.k; D.tx(cab ? t : nivelTxt(g.y1), g.cen, { s: 0.8, w: 700, fondo: 'rgba(247,245,239,.85)' }); });
  D.tx('LLEGA  NPT ' + nivelTxt(G.yTop), add(G.pEnd, mul(G.dEnd, 0.62)), { s: 0.85, w: 750, fondo: 'rgba(255,255,255,.85)' });
  // cotas
  if (o.cotas !== false) cotasPlanta(x, T, D, o.ui);
  if (P.marcasCorte !== false) marcasCorte(x, T, D, o);
  dibNotas(x, T, D, 'planta', o.ui ? V.planta : null);
  // fotos y manija
  if (o.ui) {
    const F = fotosPorRef();
    F.forEach((fs, ref) => { const p = anclaPlanta(ref); if (p) { insignia(x, T, D, p, fs.length, V.planta); V.planta.insignias[V.planta.insignias.length - 1].ref = ref; } });
    manijaPlanta(x, T, D);
  }
}
// cota editable: se guarda dónde quedó su texto en pantalla (A y B en coordenadas del dibujo, off como en cota)
function cotaEd(v, D, A, B, off, datos){
  if (!v || !v.cotasEd) return; const d = sub(B, A), l = len(d); if (l < 1e-6) return;
  const m = add(mul(add(A, B), 0.5), mul(rot(mul(d, 1 / l)), off)), sp = D.S(m); v.cotasEd.push(Object.assign({ x: sp[0], y: sp[1] }, datos));
}
function cotasPlanta(x, T, D, ui){
  const VP = ui ? V.planta : null;
  const P = ST.P, G = ST.G, hw = G.hw, eL0 = P.murosL.reduce((m, q) => Math.max(m, q.e), 0), eD = Math.max(P.muros.der.on ? P.muros.der.e : 0, eL0), eI = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, eL0);
  const E = G.els;
  // ancho, antes del arranque
  if (E[0]) cota(x, T, D, E[0].riser[0], E[0].riser[1], 0.32, m2(G.w), { forzar: true });
  for (let i = 0; i < E.length;) {
    const g = E[i];
    if (g.t === 'p' && !g.tv) {
      let j = i; while (j < E.length && E[j].t === 'p' && !E[j].tv) j++;
      // las cotas van por el lado de afuera del giro más cercano
      const giroDe = k => k >= 0 && k < E.length && E[k].t === 'd' && E[k].giro ? Math.sign(E[k].giro) : 0;
      let gAnt = 0; for (let k = i - 1; k >= 0 && !gAnt; k--) gAnt = giroDe(k);
      let gSig = 0; for (let k = j; k < E.length && !gSig; k++) gSig = giroDe(k);
      const lado = -(gAnt || gSig || 1), eL = lado > 0 ? eI : eD, off = lado * (eL + 0.25);
      for (let k = i; k < j; k++) { const q = E[k], A = add(q.p0, mul(q.n, lado * hw)), B = add(A, mul(q.d, q.e.h)); cota(x, T, D, A, B, off, cm(q.e.h), { s: 0.85 }); if (q.parte == null) cotaEd(VP, D, A, B, off, { tipo: 'paso', id: q.id }); }
      const A = add(g.p0, mul(g.n, lado * hw)), last = E[j - 1], B = add(add(last.p0, mul(last.n, lado * hw)), mul(last.d, last.e.h));
      if (i > 0) { const mid = E[Math.floor((i + j - 1) / 2)], a1 = add(mid.p0, mul(mid.d, mid.e.h / 2)); cota(x, T, D, sub(a1, mul(mid.n, hw)), add(a1, mul(mid.n, hw)), 0, m2(G.w), { w: 700, c: INK, forzar: true }); }
      cota(x, T, D, A, B, off + lado * 0.34, m2(E.slice(i, j).reduce((a, q) => a + q.e.h, 0)), { w: 750, c: INK, forzar: true });
      i = j;
    } else {
      if (g.t === 'd' && !(g.parte > 0)) {
        const t = Math.sign(g.giro || 0), s = g.giro ? -t : -1, e = s > 0 ? eI : eD;
        const A = add(g.p0, mul(g.n, s * (g.ancho2 ? (s > 0 ? g.ancho2[1] : -g.ancho2[0]) : hw))), B = add(A, mul(g.d, g.largo));
        cota(x, T, D, A, B, s * (e + 0.25), m2(g.largo), { w: 750, c: INK, forzar: true }); if (g.parte == null) cotaEd(VP, D, A, B, s * (e + 0.25), { tipo: 'paso', id: g.id });
        if (g.ancho2) { const a2 = add(add(g.p0, mul(g.d, g.largo)), mul(g.n, g.ancho2[0])), b2 = add(add(g.p0, mul(g.d, g.largo)), mul(g.n, g.ancho2[1])); cota(x, T, D, a2, b2, -(Math.max(eI, eD) + 0.25), m2(g.ancho2[1] - g.ancho2[0]), { forzar: true }); }
      }
      i++;
    }
  }
}
function anclaPlanta(ref){
  const P = ST.P, G = ST.G;
  if (ref.startsWith('e:')) { const g = elDe(G, ref.slice(2)); if (!g) return null; return g.t === 'f' ? add(G.pEnd, mul(G.dEnd, 0.22)) : add(g.cen, mul(g.n, G.hw * 0.45)); }
  if (ref.startsWith('v:')) { const v = P.vigas.find(q => q.id === ref.slice(2)); if (!v) return null; const e = enX(G, v.x + v.b / 2); return sub(e.p, mul(rot(e.d), G.hw * 0.5)); }
  if (ref.startsWith('m:')) { const s = lados(ref.slice(2)), pl = (s > 0 ? G.L : G.R)[0]; if (!pl || pl.length < 2) return null; const i = Math.floor((pl.length - 1) / 2); const e = enX(G, G.xEnd / 2); return add(mul(add(pl[i], pl[i + 1]), 0.5), mul(rot(e.d), s * 0.22)); }
  if (ref === 'l') { const r = rangoLosa(P, G); return enX(G, Math.max(0, (Math.max(0, r[0]) + Math.min(G.xEnd, r[1])) / 2)).p; }
  if (ref === 'b') { const s = lados(P.baranda.lado), e = enX(G, G.xEnd * 0.3); return add(e.p, mul(rot(e.d), s * G.hw * 0.7)); }
  return null;
}
// manijas de lo que está marcado (sirven en la planta y en el 3D): w = punto en planta, y = altura
function manijasSel(){
  const s = ST.sel, P = ST.P, G = ST.G; if (!s || !P) return [];
  const out = [], M = (w, k, forma, y) => out.push({ w, k, forma, h3: y, kind: s.t, id: s.id });
  const eMax = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0);
  if (s.t === 'w') { const m = P.murosL.find(q => q.id === s.id); if (!m) return []; const q = muroPoly(G, m), mid = mul(add(m.a, m.b), 0.5), y = P.n0 + altoMuro(P, G, m);
    M(m.a, 'a', 'pt', y); M(m.b, 'b', 'pt', y); M(add(mid, mul(q.n, q.s * (m.e + 0.14))), 'e', 'cuad', y); M(add(mid, mul(sub(m.b, m.a), 0.18 / (q.L || 1))), 'mov', 'mov', y);
    M(q.poly[2], 'k2', 'esq', y); M(q.poly[3], 'k3', 'esq', y); }
  if (s.t === 'c') { const c = P.columnas.find(q => q.id === s.id); if (!c) return []; const t = (c.ang || 0) * Math.PI / 180, uu = [Math.cos(t), Math.sin(t)], nn = rot(uu), y = P.n0 + altoCol(P, G, c);
    M(add(c.p, mul(uu, c.a / 2 + 0.12)), 'a', 'cuad', y); M(add(c.p, mul(nn, c.b / 2 + 0.12)), 'b', 'cuad', y); M(c.p, 'mov', 'mov', y);
    colPoly(c).forEach((q, i) => M(q, 'k' + i, 'esq', y)); }
  if (s.t === 'b') { const v = P.vigasL.find(q => q.id === s.id); if (!v) return []; const d = sub(v.b, v.a), L = len(d) || 1, nn = rot(mul(d, 1 / L)), mid = mul(add(v.a, v.b), 0.5), y = fondoVL(P, G, v) + v.h;
    M(v.a, 'a', 'pt', y); M(v.b, 'b', 'pt', y); M(add(mid, mul(nn, v.w / 2 + 0.12)), 'w', 'cuad', y); M(add(mid, mul(d, 0.25 / L * Math.min(1, L))), 'mov', 'mov', y); }
  if (s.t === 'v') { const v = P.vigas.find(q => q.id === s.id); if (!v) return []; const e = enX(G, v.x + v.b / 2), n = rot(e.d), y = v.fondo + v.h;
    M(e.p, 'mov', 'mov', y); M(add(enX(G, v.x + v.b).p, mul(n, G.hw * 0.5)), 'vb', 'cuad', y); }
  if (s.t === 'k') { const k = todosCortes(P).find(q => q.id === s.id); if (!k) return []; const L = lineaCorte(P, G, k); M(L.a, 'a', 'pt', P.n0); M(L.b, 'b', 'pt', P.n0); const s0 = L.pts[0], s1 = L.pts[1]; M(add(mul(add(s0, s1), 0.5), mul(sub(s1, s0), 0.12)), 'mov', 'mov', P.n0); return out; }
  if (s.t === 'l' && P.losa.on) { const z = losaPlanta(P, G, eMax + 0.05)[0]; if (!z) return out; const y = P.losa.fondo + P.losa.e, x0 = z[0][0], y0 = z[0][1], x1 = z[2][0], y1 = z[2][1], cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    // lados (cuadritos) y esquinas (círculos): cada uno estira solo su lado
    M([x0 - 0.12, cy], 'L', 'cuad', y); M([x1 + 0.12, cy], 'R', 'cuad', y); M([cx, y0 - 0.12], 'B', 'cuad', y); M([cx, y1 + 0.12], 'T', 'cuad', y);
    M([x0, y0], 'LB', 'pt', y); M([x1, y0], 'RB', 'pt', y); M([x1, y1], 'RT', 'pt', y); M([x0, y1], 'LT', 'pt', y); M([cx, cy], 'mov', 'mov', y); }
  return out;
}
// aplica el arrastre de una manija: w = punto en planta donde está ahora la manija
function moverManija(h, ini, w, im){
  const P = ST.P, G = ST.G, d = sub(w, h.w), sn = q => im ? im(q) : [r05(q[0]), r05(q[1])];
  if (h.kind === 'l') {
    const L = P.losa, z0 = ini.box;
    if (z0) {
      let [x0, y0, x1, y1] = z0; const k = h.k, rad = im ? 0.12 : 0.06;
      const sn = (val, eje) => { const c = encajeEsquinas([eje === 0 ? [val, (y0 + y1) / 2] : [(x0 + x1) / 2, val]], 99); return val; };
      if (k === 'mov') { let dx = d[0], dy = d[1]; const aj = encajeEsquinas([[x0 + dx, y0 + dy], [x1 + dx, y0 + dy], [x1 + dx, y1 + dy], [x0 + dx, y1 + dy]], rad); if (aj) { dx += aj[0]; dy += aj[1]; } x0 += dx; x1 += dx; y0 += dy; y1 += dy; }
      else {
        if (k.includes('L')) x0 = Math.min(x1 - 0.1, z0[0] + d[0]); if (k.includes('R')) x1 = Math.max(x0 + 0.1, z0[2] + d[0]);
        if (k.includes('B')) y0 = Math.min(y1 - 0.1, z0[1] + d[1]); if (k.includes('T')) y1 = Math.max(y0 + 0.1, z0[3] + d[1]);
        // la esquina o el lado que jalas encaja con esquinas de muros, columnas o la escalera
        const pe = [k.includes('L') ? x0 : k.includes('R') ? x1 : null, k.includes('B') ? y0 : k.includes('T') ? y1 : null];
        const pts = ptsIman(); let bx = rad, by = rad;
        pts.forEach(p => { if (pe[0] != null && Math.abs(p[0] - pe[0]) < bx) { bx = Math.abs(p[0] - pe[0]); if (k.includes('L')) x0 = p[0]; else x1 = p[0]; } if (pe[1] != null && Math.abs(p[1] - pe[1]) < by) { by = Math.abs(p[1] - pe[1]); if (k.includes('B')) y0 = p[1]; else y1 = p[1]; } });
      }
      L.rect = [r05(x0), r05(y0), r05(x1), r05(y1)];
      // el corte y la altura libre siguen la parte de la losa que está sobre la escalera
      const xs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(q => proyectar(G, q).x); fijarRango(P, Math.min(...xs), Math.max(...xs));
      return 'Losa ' + m2(L.rect[2] - L.rect[0]) + ' × ' + m2(L.rect[3] - L.rect[1]) + ' m';
    }
    const r0 = ini.r, px = proyectar(G, w).x, px0 = proyectar(G, h.w).x;
    if (h.k === 'x0') fijarRango(P, Math.min(px, r0[1] - 0.1), r0[1]);
    else if (h.k === 'x1') fijarRango(P, r0[0], Math.max(px, r0[0] + 0.1));
    else if (h.k === 'mov') fijarRango(P, r0[0] + px - px0, r0[1] + px - px0);
    else { const n = rot(enX(G, (r0[0] + r0[1]) / 2).d); L.extra = Math.max(0, r05((ini.o.extra || 0) + dot(d, n))); return 'Sobresale ' + cm(L.extra) + ' cm a cada lado'; }
    const r = rangoLosa(P, G); return 'Largo ' + m2(r[1] - r[0]) + ' m';
  }
  if (h.kind === 'k') {
    const o = todosCortes(P).find(q => q.id === h.id); if (!o) return ''; const L0 = ini.linea || lineaCorte(P, G, ini.o);
    if (h.k === 'mov') { const dd = [r05(d[0]), r05(d[1])]; o.a = add(L0.a, dd); o.b = add(L0.b, dd); }
    else if (/^q\d+$/.test(h.k)) { const i = +h.k.slice(1); if (o.q && o.q[i]) { const prev = i === 0 ? o.a : o.q[i - 1]; o.q[i] = im ? im(w, prev) : [r05(w[0]), r05(w[1])]; } }
    else { const otro = h.k === 'a' ? 'b' : 'a'; if (!o.a || !o.b) { o.a = L0.a.slice(); o.b = L0.b.slice(); } o[h.k] = im ? im(w, o[otro]) : [r05(w[0]), r05(w[1])]; }
    delete o.x; delete o.f; if (P.corteVer === o.id) { V.corte.auto = true; encajar('corte'); }
    const pp = [o.a].concat(o.q || [], [o.b]); let tot = 0; for (let i = 0; i < pp.length - 1; i++) tot += len(sub(pp[i + 1], pp[i]));
    return 'Corte ' + o.n + '-' + o.n + ' · largo ' + m2(tot) + ' m';
  }
  const lista = { w: P.murosL, c: P.columnas, b: P.vigasL, v: P.vigas }[h.kind], o = lista.find(q => q.id === h.id), I = ini.o; if (!o) return '';
  if (h.kind === 'v') {
    const px = proyectar(G, w).x, px0 = proyectar(G, h.w).x;
    if (h.k === 'mov') { o.x = r05(I.x + px - px0); return 'Sobre el paso ' + elDeX(o.x).nro; }
    o.b = Math.max(0.05, r05(I.b + px - px0)); return 'Ancho ' + cm(o.b) + ' cm';
  }
  if (h.k === 'mov' || /^k\d$/.test(h.k)) {
    // se mueve entero; si cualquiera de sus esquinas cae cerca de otra esquina, encaja
    const rad = im ? 0.12 : 0.06, poly0 = h.kind === 'c' ? colPoly(I) : h.kind === 'b' ? vlPoly(I) : muroPoly(G, I, []).poly;
    let dd = [r05(d[0]), r05(d[1])];
    const lista0 = /^k\d$/.test(h.k) ? [poly0[+h.k[1]]] : poly0.concat(h.kind === 'c' ? [I.p] : [I.a, I.b]);
    const aj = encajeEsquinas(lista0.map(q => add(q, dd)), rad); if (aj) dd = add(dd, aj);
    if (h.kind === 'c') { o.p = add(I.p, dd); return 'Columna en ' + m2(o.p[0]) + ', ' + m2(o.p[1]) + (aj ? ' · encajada' : ''); }
    o.a = add(I.a, dd); o.b = add(I.b, dd); return 'Moviendo ' + m2(len(dd)) + ' m' + (aj ? ' · encajado' : '');
  }
  if (h.kind === 'c') {
    const t = (o.ang || 0) * Math.PI / 180, uu = h.k === 'a' ? [Math.cos(t), Math.sin(t)] : rot([Math.cos(t), Math.sin(t)]);
    const borde = sub(I.p, mul(uu, I[h.k] / 2)), val = Math.max(0.05, r05(dot(sub(w, borde), uu) - 0.12));
    o[h.k] = val; o.p = add(borde, mul(uu, val / 2)); return 'Columna ' + cm(o.a) + ' × ' + cm(o.b) + ' cm';
  }
  if (h.k === 'w' || h.k === 'e') {
    const dd = sub(I.b, I.a), nn = rot(mul(dd, 1 / (len(dd) || 1)));
    if (h.k === 'w') { o.w = Math.max(0.05, r05(2 * Math.abs(dot(sub(w, mul(add(I.a, I.b), 0.5)), nn)) - 0.24)); return 'Ancho ' + cm(o.w) + ' cm'; }
    const q = muroPoly(G, I, []); o.e = Math.max(0.03, Math.min(1.5, r05(I.e + dot(d, mul(q.n, q.s))))); return 'Espesor ' + cm(o.e) + ' cm';
  }
  const otro = h.k === 'a' ? 'b' : 'a'; o[h.k] = im ? im(w, o[otro]) : [r05(w[0]), r05(w[1])]; return 'Largo ' + m2(len(sub(o.b, o.a))) + ' m';
}
function agarrarManija(h, aPlanta, p, im){
  const P = ST.P, w0 = aPlanta(p); if (!w0) return null;
  const lista = { w: P.murosL, c: P.columnas, b: P.vigasL, v: P.vigas, k: todosCortes(P), l: null }[h.kind], o = h.kind === 'l' ? P.losa : lista.find(q => q.id === h.id); if (!o) return null;
  const eMax = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0), zl = h.kind === 'l' ? losaPlanta(P, ST.G, eMax + 0.05)[0] : null;
  const snap = foto(), ini = { o: JSON.parse(JSON.stringify(o)), r: h.kind === 'l' ? rangoLosa(P, ST.G) : null, box: zl ? [zl[0][0], zl[0][1], zl[2][0], zl[2][1]] : null, linea: h.kind === 'k' ? lineaCorte(P, ST.G, o) : null };
  const restaurar = () => { Object.assign(o, JSON.parse(JSON.stringify(ini.o))); delete o._mov; };
  o._mov = true;
  return {
    mover(z, v){ const w = aPlanta(z); if (!w) return; const etq = moverManija(h, ini, add(h.w, sub(w, w0)), im); if (v) v.drag = { sx: z[0], sy: z[1], etq }; ST.ver++; recalcular(); refrescarPanel(); pedir(); },
    fin(movio, v){ delete o._mov; if (v) v.drag = null; if (movio && !(o.a && o.b && len(sub(o.b, o.a)) < 0.02)) { historia(snap); guardar(); panel(); } else restaurar(); ST.ver++; recalcular(); pedir(); },
    cancelar(v){ restaurar(); if (v) v.drag = null; ST.ver++; recalcular(); pedir(); }
  };
}
function dibManija(x, sp, forma, u){
  x.fillStyle = forma === 'mov' ? ACC : '#fff'; x.strokeStyle = forma === 'mov' ? '#fff' : ACC; x.lineWidth = 2.5 * u; x.beginPath();
  if (forma === 'esq') { x.fillStyle = ACC; x.strokeStyle = '#fff'; x.lineWidth = 2 * u; x.beginPath(); x.arc(sp[0], sp[1], 6.5 * u, 0, Math.PI * 2); x.fill(); x.stroke(); return; }
  if (forma === 'cuad') x.rect(sp[0] - 7 * u, sp[1] - 7 * u, 14 * u, 14 * u); else x.arc(sp[0], sp[1], (forma === 'mov' ? 9 : 8) * u, 0, Math.PI * 2); x.fill(); x.stroke();
  if (forma === 'mov') { x.strokeStyle = '#fff'; x.lineWidth = 1.6 * u; x.beginPath(); x.moveTo(sp[0] - 5 * u, sp[1]); x.lineTo(sp[0] + 5 * u, sp[1]); x.moveTo(sp[0], sp[1] - 5 * u); x.lineTo(sp[0], sp[1] + 5 * u); x.stroke(); }
}
function manijaPlanta(x, T, D){
  V.planta.manija = null; V.planta.manijasMuro = []; V.planta.mover = null;
  if (ST.modoMuro && ST.modoMuro.a) { const s0 = D.S(ST.modoMuro.a); x.fillStyle = ACC; x.strokeStyle = '#fff'; x.lineWidth = 2 * T.u; x.beginPath(); x.arc(s0[0], s0[1], 7 * T.u, 0, Math.PI * 2); x.fill(); x.stroke(); }
  V.planta.manijasX = manijasSel().map(h => { const sp = D.S(h.w); dibManija(x, sp, h.forma, T.u); return Object.assign({ x: sp[0], y: sp[1] }, h); });
  const s = ST.sel; if (!s || s.t !== 'e') return; const g = elDe(ST.G, s.id); if (!g || g.t === 'f' || !g.fin) return;
  const p = g.fin, sp = D.S(p);
  x.fillStyle = '#fff'; x.strokeStyle = ACC; x.lineWidth = 2.5 * T.u; x.beginPath(); x.arc(sp[0], sp[1], 9 * T.u, 0, Math.PI * 2); x.fill(); x.stroke();
  const dp = D.S(add(p, g.d)), an = Math.atan2(dp[1] - sp[1], dp[0] - sp[0]);
  x.fillStyle = ACC; [0, Math.PI].forEach(k => { const a = an + k, c = [sp[0] + Math.cos(a) * 15 * T.u, sp[1] + Math.sin(a) * 15 * T.u]; x.beginPath(); x.moveTo(c[0] + Math.cos(a) * 5 * T.u, c[1] + Math.sin(a) * 5 * T.u); x.lineTo(c[0] + Math.cos(a + 2.2) * 5 * T.u, c[1] + Math.sin(a + 2.2) * 5 * T.u); x.lineTo(c[0] + Math.cos(a - 2.2) * 5 * T.u, c[1] + Math.sin(a - 2.2) * 5 * T.u); x.fill(); });
  V.planta.manija = { x: sp[0], y: sp[1], g };
}

/* ===================== CORTE (desarrollado) ===================== */
function topes(P, G){
  let top = Math.max(G.yTop + 0.6, P.n0 + 2.4);
  ['izq', 'der'].forEach(s => { if (P.muros[s].on && s === P.ladoCorte) top = Math.max(top, P.n0 + altoMuro(P, G, P.muros[s])); });
  (P.murosL || []).forEach(m => { top = Math.max(top, P.n0 + altoMuro(P, G, m)); });
  P.vigas.forEach(v => { top = Math.max(top, v.fondo + v.h + 0.3); });
  (P.columnas || []).forEach(c => { top = Math.max(top, P.n0 + altoCol(P, G, c)); }); (P.vigasL || []).forEach(v => { top = Math.max(top, fondoVL(P, G, v) + v.h + 0.3); });
  if (P.losa.on) top = Math.max(top, P.losa.fondo + P.losa.e + 0.3);
  return top;
}
function cajaCorte(P, G){ const U = losaInf(P, G); return [-1.1, P.n0 - 1.15, (U ? Math.max(U.xFin - 0.6, G.xEnd) : G.xEnd) + 2.0, topes(P, G) + 0.2]; }
// ===== cortes transversales (B-B, C-C…) =====
// sin posición guardada: a media altura del primer tramo de pasos (antes del primer descanso)
const xCorte = (G, k) => { if (k.x != null && isFinite(k.x)) return k.x; const d0 = G.els.find(g => g.t === 'd'); if (d0 && d0.xr > 0.5) return r05(d0.xr * 0.5); return r05(G.xEnd * (k.f != null ? k.f : 0.5)); };
const tieneGiro = G => esCurva(G) || G.pz.some(q => dot(q.d, (G.pz[0] || q).d) < 0.999);
// A-A: en escaleras rectas sin tocar, el corte clásico (con cotas de cada paso); si la escalera gira o moviste la línea, corte recto por la línea
const aRecto = (P, G) => !!P.corteA && (tieneGiro(G) || !!(P.corteA.a && P.corteA.b));
const todosCortes = P => [P.corteA].concat(P.cortes || []).filter(Boolean);
const corteSel = () => { const P = ST.P; if (!P) return null; if (P.corteVer === 'A') return aRecto(P, ST.G) ? P.corteA : null; return (P.cortes || []).find(k => k.id === P.corteVer) || null; };
// línea del corte B-B en la planta: de a a b (se puede mover y alargar). Sin línea guardada: de muro a muro, a lo ancho
function lineaCorte(P, G, k){
  const L = lineaCorteBase(P, G, k); if (k.a && k.b) return L;
  // por defecto: que llegue hasta el final de todo lo que cruza (escalera, muros, columnas, vigas, losa)
  const d = sub(L.b, L.a), l = len(d) || 1, uu = mul(d, 1 / l), nn = rot(uu); let s0 = 0, s1 = l;
  solidos(P, G, ST.U || losaInf(P, G), true).forEach(q => { const r = cortarPoly(q.base, L.a, nn, uu); if (!r.corta) return; if (r.corta[1] - r.corta[0] > 12) return; s0 = Math.min(s0, r.corta[0] - 0.25); s1 = Math.max(s1, r.corta[1] + 0.25); });
  const A = add(L.a, mul(uu, s0)), B = add(L.a, mul(uu, s1)); return { a: A, b: B, pts: [A, B] };
}
function lineaCorteBase(P, G, k){
  if (k.a && k.b && len(sub(k.b, k.a)) > 0.05) return { a: k.a, b: k.b, pts: [k.a, k.b] };
  if (k.id === 'A') {
    // por el eje del primer tramo (en curvas, por el centro), de punta a punta de la planta
    const q = G.pz[0] || { p0: [0, 0], d: [0, 1] }, d = q.d, bx = cajaPlanta(P, G), c0 = esCurva(G) ? [(bx[0] + bx[2]) / 2, (bx[1] + bx[3]) / 2] : q.p0;
    const ts = [[bx[0], bx[1]], [bx[2], bx[1]], [bx[2], bx[3]], [bx[0], bx[3]]].map(z => dot(sub(z, c0), d));
    const A = add(c0, mul(d, Math.min(-0.4, Math.min(...ts) + 0.4))), B = add(c0, mul(d, Math.max(0.5, Math.max(...ts) - 0.4))); return { a: A, b: B, pts: [A, B] };
  }
  if (esCurva(G)) { const bx = cajaPlanta(P, G); return lineaCentro(P, G, bx[2] - bx[0] >= bx[3] - bx[1]); }
  const e = enX(G, xCorte(G, k)), n = rot(e.d); let e1 = G.hw + 0.45, e2 = G.hw + 0.45;
  // de muro a muro: llega hasta los muros y columnas que cruza (hasta 3 m a cada lado)
  objetosCorte(P, G).forEach(ob => { if (ob.nom === 'LOSA' || /^V-/.test(ob.nom)) return; const r = cortarPoly(ob.poly, e.p, e.d, n); if (!r.corta) return; if (r.corta[0] > 0 && r.corta[1] < G.hw + 3) e1 = Math.max(e1, r.corta[1] + 0.25); if (r.corta[1] < 0 && r.corta[0] > -G.hw - 3) e2 = Math.max(e2, -r.corta[0] + 0.25); });
  const A = add(e.p, mul(n, e1)), B = add(e.p, mul(n, -e2)); return { a: A, b: B, pts: [A, B] };
}
const esCurva = G => G.els.some(g => g.tv);
function tramoRecto(G){ const q = G.pz[0]; if (!q) return 0; let j = 0; while (j + 1 < G.pz.length && dot(G.pz[j + 1].d, q.d) > 0.999) j++; return (j === G.pz.length - 1 ? G.xEnd : G.pz[j].x1) - q.x0; }
// en curvas y caracoles, el corte de lado a lado pasa por el centro
function lineaCentro(P, G, vertical){ const bx = cajaPlanta(P, G), cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2;
  const L = vertical ? { a: [r05(cx), r05(bx[3] - 0.3)], b: [r05(cx), r05(bx[1] + 0.3)] } : { a: [r05(bx[0] + 0.3), r05(cy)], b: [r05(bx[2] - 0.3), r05(cy)] }; L.pts = [L.a, L.b]; return L; }
// marco del corte: u va de a a b; se mira hacia v (por defecto, a la izquierda de a→b); en pantalla, x = distancia sobre la línea
function marcoCorte(P, G, k){
  const L = lineaCorte(P, G, k), d = sub(L.b, L.a), largo = len(d) || 1, u = mul(d, 1 / largo), v = mul(rot(u), k.flip ? -1 : 1);
  const sx = q => { const s = dot(sub(q, L.a), u); return k.flip ? largo - s : s; };
  return { a: L.a, b: L.b, u, v, largo, sx };
}
// qué parte de un polígono corta la línea (rango en s) y qué tan lejos está lo que queda adelante
function cortarPoly(poly, c, d, n){
  const ts = []; let delante = Infinity, detras = -Infinity, t0 = Infinity, t1 = -Infinity;
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a1 = dot(sub(p, c), d), a2 = dot(sub(q, c), d), b1 = dot(sub(p, c), n), b2 = dot(sub(q, c), n);
    delante = Math.min(delante, a1); detras = Math.max(detras, a1); t0 = Math.min(t0, b1); t1 = Math.max(t1, b1);
    if ((a1 <= 0 && a2 > 0) || (a1 > 0 && a2 <= 0)) ts.push(b1 + (b2 - b1) * (-a1) / (a2 - a1)); });
  return { corta: ts.length >= 2 ? [Math.min(...ts), Math.max(...ts)] : null, aMin: delante, aMax: detras, t: [t0, t1] };
}
// en el marco del corte: rango cortado (en s, recortado al largo de la línea) o lo que se ve más allá
function enMarco(M, poly){
  const r = cortarPoly(poly, M.a, M.v, M.u);
  const rec = q => { if (!q) return null; const a0 = Math.max(0, q[0]), a1 = Math.min(M.largo, q[1]); return a1 - a0 > 0.003 ? [a0, a1] : null; };
  const cut = rec(r.corta), vista = rec(r.t);
  const conv = q => q ? (M.flipX ? [M.largo - q[1], M.largo - q[0]] : q) : null;
  return { corta: conv(cut), vista: conv(vista), aMin: r.aMin };
}
function objetosCorte(P, G){
  const eMax = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0), L = [];
  P.murosL.forEach(m => L.push({ poly: muroPoly(G, m).poly, y0: P.n0, y1: P.n0 + altoMuro(P, G, m), tipo: 'muro', nom: 'MURO' }));
  (P.columnas || []).forEach((c, i) => L.push({ poly: colPoly(c), y0: P.n0, y1: P.n0 + altoCol(P, G, c), tipo: 'concreto', nom: 'C-' + (i + 1) }));
  (P.vigasL || []).forEach((v, i) => { const f = fondoVL(P, G, v); L.push({ poly: vlPoly(v), y0: f, y1: f + v.h, tipo: 'concreto', nom: 'V-' + (P.vigas.length + i + 1) }); });
  P.vigas.forEach((v, i) => franja(G, v.x, v.x + v.b, G.hw + eMax).forEach(q => L.push({ poly: q, y0: v.fondo, y1: v.fondo + v.h, tipo: 'concreto', nom: 'V-' + (i + 1) })));
  if (P.losa.on) losaPlanta(P, G, eMax + 0.05).forEach(q => L.push({ poly: q, y0: P.losa.fondo, y1: P.losa.fondo + P.losa.e, tipo: 'concreto', nom: 'LOSA' }));
  return L;
}
function tramosCorte(P, G, k){
  let pts = lineaCorte(P, G, k).pts.filter((q, i, A) => i === 0 || len(sub(q, A[i - 1])) > 0.02); if (k.id === 'A' ? P.ladoCorte === 'der' : k.flip) pts = pts.slice().reverse();
  const T = []; let S = 0;
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], d = sub(b, a), largo = len(d) || 1, u = mul(d, 1 / largo); T.push({ a, b, u, v: rot(u), largo, S }); S += largo; }
  return { T, total: S, pts };
}
function cajaCorteT(P, G, k){
  const Tr = tramosCorte(P, G, k);
  return [-0.6, P.n0 - 1.1, Tr.total + 1.6, topes(P, G) + 0.2];
}
// corta un sólido (base en planta + fondo + tope) con el plano vertical de la línea: rango en s y fondo en cada punta
function cortarSolido(M, base, yb){
  const n = base.length, Y = i => Array.isArray(yb) ? yb[i] : yb, X = [];
  let aMin = Infinity, t0 = Infinity, t1 = -Infinity, ybMin = Infinity;
  for (let i = 0; i < n; i++) {
    const p = base[i], q = base[(i + 1) % n], a1 = dot(sub(p, M.a), M.v), a2 = dot(sub(q, M.a), M.v), s1 = dot(sub(p, M.a), M.u), s2 = dot(sub(q, M.a), M.u);
    aMin = Math.min(aMin, a1); t0 = Math.min(t0, s1); t1 = Math.max(t1, s1); ybMin = Math.min(ybMin, Y(i));
    if ((a1 <= 0 && a2 > 0) || (a1 > 0 && a2 <= 0)) { const f = -a1 / (a2 - a1); X.push([s1 + (s2 - s1) * f, Y(i) + (Y((i + 1) % n) - Y(i)) * f]); }
  }
  let corta = null;
  if (X.length >= 2) {
    X.sort((p, q) => p[0] - q[0]); const A = X[0], B = X[X.length - 1], fy = s => B[0] - A[0] > 1e-9 ? A[1] + (B[1] - A[1]) * (s - A[0]) / (B[0] - A[0]) : Math.min(A[1], B[1]);
    const s0 = Math.max(0, A[0]), s1 = Math.min(M.largo, B[0]); if (s1 - s0 > 0.003) corta = { s0, s1, b0: fy(s0), b1: fy(s1) };
  }
  const v0 = Math.max(0, t0), v1 = Math.min(M.largo, t1);
  return { corta, vista: v1 - v0 > 0.003 ? [v0, v1] : null, aMin, ybMin };
}
function dibCorteT(x, T, o, k){
  o = o || {};
  const P = ST.P, G = ST.G, U = ST.U, D = pincel(x, T), u = T.u, M = tramosCorte(P, G, k).T[0], PROF = 12;
  if (o.ui) { V.corte.manija = null; V.corte.mover = null; V.corte.puntas = []; V.corte.vigas = []; V.corte.losa = null; }
  if (!M) return;
  const R = (s0, s1, y0, y1) => [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
  // los mismos sólidos del 3D
  const SOL = solidos(P, G, U, true).map(q => Object.assign(q, { c: cortarSolido(M, q.base, q.yb) }));
  const esc = SOL.filter(q => q.esc), otros = SOL.filter(q => !q.esc);
  // 1) lo que se ve más allá: primero lo del fondo (muros, vigas, losa), luego los escalones encima
  const lejos = q => !q.c.corta && q.c.vista && q.c.aMin > 0 && q.c.aMin < PROF;
  otros.filter(lejos).forEach(q => { D.pl(R(q.c.vista[0], q.c.vista[1], q.c.ybMin, q.yt), true); x.fillStyle = '#EEF1F2'; x.fill(); x.strokeStyle = '#AEB6BB'; x.lineWidth = 0.8 * u; x.stroke(); });
  esc.filter(lejos).forEach(q => { const g = q.g || {}, y0 = g.y0 != null ? g.y0 : q.c.ybMin;
    D.pl(R(q.c.vista[0], q.c.vista[1], y0, q.yt), true); x.fillStyle = q.llegada ? '#E6E3DA' : g.t === 'd' ? '#ECEAE2' : '#F3F1EA'; x.fill(); x.strokeStyle = '#7A848A'; x.lineWidth = 0.9 * u; x.stroke();
    x.strokeStyle = INK; x.lineWidth = 1.2 * u; D.ln([q.c.vista[0], q.yt], [q.c.vista[1], q.yt]);
    if (g.nro && (q.yt - y0) * T.k > 9 && (q.c.vista[1] - q.c.vista[0]) * T.k > 14) D.tx(String(g.nro), [(q.c.vista[0] + q.c.vista[1]) / 2, (y0 + q.yt) / 2], { s: 0.6, w: 700, c: '#7A848A' }); });
  // 2) piso
  x.fillStyle = trama(x, 'tierra', u); D.pl(R(-0.6, M.largo + 0.6, P.n0 - 0.10, P.n0), true); x.fill();
  x.strokeStyle = INK; x.lineWidth = 1.6 * u; D.ln([-0.6, P.n0], [M.largo + 0.6, P.n0]);
  // 3) la escalera cortada: un solo perfil (pasos, contrapasos, garganta, descansos y llegada)
  const piezas = esc.filter(q => q.c.corta && q.c.corta.s1 - q.c.corta.s0 > 0.015).map(q => ({ g: q.g || {}, s0: q.c.corta.s0, s1: q.c.corta.s1, b0: q.c.corta.b0, b1: q.c.corta.b1, top: q.yt, llegada: !!q.llegada }));
  piezas.sort((p1, p2) => p1.s0 - p2.s0 || p1.top - p2.top);
  piezas.forEach(q => { D.pl([[q.s0, q.b0], [q.s1, q.b1], [q.s1, q.top], [q.s0, q.top]], true); x.fillStyle = trama(x, 'concreto', u); x.fill(); });
  x.strokeStyle = INK; x.lineWidth = 1.9 * u;
  piezas.forEach((q, i) => {
    D.ln([q.s0, q.top], [q.s1, q.top]); D.ln([q.s0, q.b0], [q.s1, q.b1]);
    const ant = piezas[i - 1], sig = piezas[i + 1];
    if (!ant || q.s0 - ant.s1 > 0.01) D.ln([q.s0, q.b0], [q.s0, q.top]); else { D.ln([q.s0, ant.top], [q.s0, q.top]); if (Math.abs(ant.b1 - q.b0) > 0.005) D.ln([q.s0, ant.b1], [q.s0, q.b0]); }
    if (!sig || sig.s0 - q.s1 > 0.01) D.ln([q.s1, q.b1], [q.s1, q.top]);
  });
  // 4) muros, columnas, vigas y losa cortados (con trama)
  const usados = [], cortados = otros.filter(q => q.c.corta);
  cortados.forEach(q => { const c = q.c.corta, y0 = Math.min(c.b0, c.b1);
    D.pl(R(c.s0, c.s1, y0, q.yt), true); x.fillStyle = trama(x, q.tipo || 'concreto', u); x.fill(); x.strokeStyle = INK; x.lineWidth = 1.8 * u; x.stroke();
    const w = c.s1 - c.s0, hh = q.yt - y0, px = (c.s0 + c.s1) / 2; let py = q.yt + 0.12;
    while (usados.some(z => Math.abs(z[0] - px) < 0.75 && Math.abs(z[1] - py) < 0.16)) py += 0.18; usados.push([px, py]);
    D.tx((q.nom || '') + ' ' + (hh > 1.5 ? cm(w) + ' cm' : cm(w) + '×' + cm(hh)), [px, py], { s: 0.72, w: 800, fondo: 'rgba(255,255,255,.85)' }); });
  // 5) medidas
  const cotas = o.cotas !== false, pasos = piezas.filter(q => !q.llegada);
  if (piezas.length) {
    const s0 = piezas[0].s0, s1 = piezas[piezas.length - 1].s1, xd = s1 + 0.45;
    // ancho de cada paso cortado y total
    if (cotas) { pasos.forEach(q => { if (q.s1 - q.s0 > 0.08) { cota(x, T, D, [q.s0, P.n0], [q.s1, P.n0], -0.22, cm(q.s1 - q.s0), { s: 0.78 }); if (o.ui && q.g.id && q.g.parte == null && q.g.d && Math.abs(dot(q.g.d, M.u)) > 0.98) cotaEd(V.corte, D, [q.s0, P.n0], [q.s1, P.n0], -0.22, { tipo: 'paso', id: q.g.id }); } }); if (s1 - s0 > 0.1) cota(x, T, D, [s0, P.n0], [s1, P.n0], -0.5, m2(s1 - s0), { w: 700, c: INK }); }
    // contrapasos (de nivel a nivel) y altura total
    const niv = [P.n0].concat(piezas.map(q => q.top)).map(v => Math.round(v * 1000) / 1000).filter((v, i, A) => A.indexOf(v) === i).sort((a, b) => a - b);
    if (cotas && niv.length > 1) {
      if (niv.length <= 30) for (let i = 0; i < niv.length - 1; i++) { cota(x, T, D, [xd, niv[i]], [xd, niv[i + 1]], 0, cm(niv[i + 1] - niv[i]), { s: 0.72 });
        const due = piezas.find(q => Math.abs(q.top - niv[i + 1]) < 0.002 && q.g.id && q.g.parte == null); if (o.ui && due && Math.abs((due.g.y0 != null ? due.g.y0 : -9) - niv[i]) < 0.002) cotaEd(V.corte, D, [xd, niv[i]], [xd, niv[i + 1]], 0, { tipo: 'cp', id: due.g.id }); }
      cota(x, T, D, [xd + 0.3, niv[0]], [xd + 0.3, niv[niv.length - 1]], 0, nivelTxt(Math.max(...piezas.map(q => q.top)) - P.n0).replace(/^[+±]/, ''), { w: 700, c: INK }); if (o.ui) cotaEd(V.corte, D, [xd + 0.3, niv[0]], [xd + 0.3, niv[niv.length - 1]], 0, { tipo: 'alto' });
    }
  }
  // fondo de losa y vigas, y su altura libre sobre la escalera
  cortados.filter(q => q.ref.t === 'l' || q.ref.t === 'v' || q.ref.t === 'b').forEach(q => { const c = q.c.corta, f = Math.min(c.b0, c.b1);
    D.tx('fondo NPT ' + nivelTxt(f) + ' · arriba NPT ' + nivelTxt(q.yt), [c.s0 + 0.04, f - 0.06], { al: 'left', bl: 'top', s: 0.68, w: 700, c: '#4A5359', fondo: 'rgba(255,255,255,.8)' });
    const deb = piezas.filter(z => z.s1 > c.s0 && z.s0 < c.s1 && z.top < f - 0.05); if (!deb.length || !cotas) return;
    const z = deb.sort((a, b) => b.top - a.top)[0], sx = Math.max(c.s0, Math.min(c.s1, (z.s0 + z.s1) / 2));
    x.save(); x.strokeStyle = '#C0392B'; cota(x, T, D, [sx, z.top], [sx, f], 0, 'libre ' + m2(f - z.top), { c: '#C0392B', w: 700 }); x.restore();
    if (o.ui) cotaEd(V.corte, D, [sx, z.top], [sx, f], 0, { tipo: 'libreG', base: z.top, ref: q.ref }); });
  // niveles
  marcaNivel(x, T, D, [M.largo + 0.15, P.n0], 'NPT ' + nivelTxt(P.n0));
  const pocos = pasos.filter(q => q.g.t === 'p').length <= 2, ya = new Set(), puestos = [];
  piezas.filter(q => (q.g.t === 'd' && q.g.parte == null) || q.llegada || (pocos && q.g.t === 'p')).forEach(q => { const key = nivelTxt(q.top); if (ya.has(key)) return; ya.add(key);
    const px = q.s1 + 0.1; if (puestos.some(z => Math.abs(z[0] - px) < 0.9 && Math.abs(z[1] - q.top) < 0.22)) return; puestos.push([px, q.top]);
    marcaNivel(x, T, D, [px, q.top], (q.llegada ? 'LLEGA ' : '') + 'NPT ' + key); });
  D.tx('CORTE ' + k.n + '-' + k.n + ' · largo de la línea ' + m2(M.largo) + ' m', [-0.55, P.n0 - 0.85], { al: 'left', bl: 'top', s: 0.78, w: 700, c: '#6F777C' });
}
const dibCorteV = (x, T, o) => { const k = corteSel(); return k ? dibCorteT(x, T, o, k) : dibCorte(x, T, o); };
const cajaCorteV = (P, G) => { const k = corteSel(); return k ? cajaCorteT(P, G, k) : cajaCorte(P, G); };
// marcas de corte en la planta (A-A a lo largo; B-B donde pongas la línea)
function marcasCorte(x, T, D, o){
  const P = ST.P, G = ST.G, u = T.u;
  const flecha = (p, dir, letra, on) => {
    const s = D.S(p), a = [dir[0], -dir[1]], r = 11 * u; x.save();
    x.fillStyle = on ? ACC : INK; x.beginPath(); x.arc(s[0], s[1], r, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(s[0] + a[0] * (r + 8 * u), s[1] + a[1] * (r + 8 * u)); x.lineTo(s[0] + a[0] * r - a[1] * 6 * u, s[1] + a[1] * r + a[0] * 6 * u); x.lineTo(s[0] + a[0] * r + a[1] * 6 * u, s[1] + a[1] * r - a[0] * 6 * u); x.closePath(); x.fill();
    x.fillStyle = '#fff'; x.font = `800 ${12 * u}px Inter, system-ui, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(letra, s[0], s[1] + 0.5 * u); x.restore(); };
  x.save(); x.setLineDash([12 * u, 4 * u, 2 * u, 4 * u]); x.lineWidth = 1.1 * u;
  if (o.ui) V.planta.cortesM = [];
  if (!aRecto(P, G)) {
    const sA = lados(P.ladoCorte), onA = P.corteVer === 'A';
    const p0 = enX(G, -0.5), p1 = enX(G, G.xEnd + 1.0), cad = [p0.p, p1.p];
    x.strokeStyle = onA ? ACC : '#5E676D'; D.pl(cad); x.stroke(); x.setLineDash([]);
    flecha(p0.p, mul(rot(p0.d), sA), 'A', onA); flecha(p1.p, mul(rot(p1.d), sA), 'A', onA);
    if (o.ui) V.planta.cortesM.push({ id: 'A', pts: cad });
  }
  x.setLineDash([]);
  (aRecto(P, G) ? todosCortes(P) : P.cortes || []).forEach(k => {
    const Tr = tramosCorte(P, G, k), M0 = Tr.T[0], M1 = Tr.T[Tr.T.length - 1], on = P.corteVer === k.id || (ST.sel && ST.sel.t === 'k' && ST.sel.id === k.id); if (!M0) return;
    x.setLineDash([12 * u, 4 * u, 2 * u, 4 * u]); x.strokeStyle = on ? ACC : '#5E676D'; x.lineWidth = (on ? 1.8 : 1.1) * u; D.pl(Tr.pts); x.stroke(); x.setLineDash([]);
    flecha(add(M0.a, mul(M0.u, -0.2)), M0.v, k.n, on); flecha(add(M1.b, mul(M1.u, 0.2)), M1.v, k.n, on);
    if (o.ui) V.planta.cortesM.push({ id: k.id, pts: Tr.pts });
  });
  x.restore();
}
function dibCorte(x, T, o){
  o = o || {};
  const P = ST.P, G = ST.G, U = ST.U, D = pincel(x, T), u = T.u, n0 = P.n0, xe = G.xEnd, yt = G.yTop, eL = P.losa.e || 0.2;
  // muro del costado, en vista
  const sLC = lados(P.ladoCorte);
  const cortados = [];
  P.murosL.forEach(m => {
    const pa = proyectar(G, m.a), pb = proyectar(G, m.b), pm = proyectar(G, mul(add(m.a, m.b), 0.5));
    // el muro cruza el eje de la escalera: se corta (se dibuja con trama, al final)
    if (pa.lado !== pb.lado && Math.min(pa.dd, pb.dd) < G.hw + 2.5) { const xs = muroPoly(G, m).poly.map(q => proyectar(G, q).x); cortados.push({ m, x0: Math.min(...xs), x1: Math.max(...xs) }); return; }
    if (pm.lado !== sLC || pm.dd > G.hw + m.e + 3) return;
    const x0 = Math.min(pa.x, pb.x), x1 = Math.max(pa.x, pb.x); if (x1 - x0 < 0.02) return;
    const top = n0 + altoMuro(P, G, m);
    D.pl([[x0, n0], [x1, n0], [x1, top], [x0, top]], true); x.fillStyle = '#EEF1F2'; x.fill(); x.strokeStyle = '#AEB6BB'; x.lineWidth = 0.8 * u; x.stroke();
    D.tx('MURO (EN VISTA) · ' + m2(x1 - x0) + ' × h ' + m2(top - n0), [x0 + 0.08, top - 0.08], { al: 'left', bl: 'top', s: 0.75, w: 700, c: '#8A9399' });
  });
  const M = P.muros[P.ladoCorte];
  if (M && M.on) {
    const top = n0 + altoMuro(P, G, M);
    D.pl([[0, n0], [xe + 0.6, n0], [xe + 0.6, top], [0, top]], true); x.fillStyle = '#EEF1F2'; x.fill(); x.strokeStyle = '#AEB6BB'; x.lineWidth = 0.8 * u; x.stroke();
    D.tx('MURO ' + (P.ladoCorte === 'izq' ? 'IZQUIERDO' : 'DERECHO') + ' (EN VISTA)', [0.1, top - 0.08], { al: 'left', bl: 'top', s: 0.8, w: 700, c: '#8A9399' });
  }
  const yaCol = [];
  const enCorte = (poly, y0, y1, ref) => {
    const pr = poly.map(q => proyectar(G, q)), xs = pr.map(q => q.x), x0 = Math.min(...xs), x1 = Math.max(...xs), cruza = pr.some(q => q.lado > 0) && pr.some(q => q.lado < 0);
    const lado = pr.reduce((s, q) => s + q.lado, 0) >= 0 ? 1 : -1, dd = Math.min(...pr.map(q => q.dd));
    if (cruza && dd < G.hw + 2.5) { yaCol.push({ x0, x1, y0, y1, ref }); return; }
    if (lado !== sLC || dd > G.hw + 3) return;
    D.pl([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true); x.fillStyle = '#E2E6E8'; x.fill(); x.strokeStyle = '#8A9399'; x.lineWidth = 0.9 * u; x.stroke();
    D.tx(ref + ' (en vista)', [x0 + 0.04, y1 - 0.06], { al: 'left', bl: 'top', s: 0.7, w: 700, c: '#6F777C' });
  };
  (P.columnas || []).forEach((c, i) => enCorte(colPoly(c), n0, n0 + altoCol(P, G, c), 'C-' + (i + 1)));
  (P.vigasL || []).forEach((v, i) => { const f = fondoVL(P, G, v); enCorte(vlPoly(v), f, f + v.h, 'V-' + (P.vigas.length + i + 1)); });
  ST._cortados = cortados; ST._cortadosCV = yaCol;
  // piso de arranque
  x.fillStyle = trama(x, 'tierra', u); D.pl([[-1.0, n0], [0, n0], [0, n0 - 0.10], [-1.0, n0 - 0.10]], true); x.fill();
  x.strokeStyle = INK; x.lineWidth = 1.8 * u; D.ln([-1.0, n0], [0, n0]);
  // escalera
  const perfil = [[0, n0]];
  G.els.forEach(g => { perfil.push([g.xr, g.y0], [g.xr, g.y1]); if (g.xb > g.xr) perfil.push([g.xb, g.y1]); });
  if (U) {
    const pol = perfil.concat([[U.xFin, yt], [U.xFin, U.yU]], U.pts.slice().reverse());
    D.pl(pol, true); x.fillStyle = trama(x, 'concreto', u); x.fill(); x.strokeStyle = INK; x.lineWidth = 1.9 * u; x.stroke();
  } else {
    // cada escalón: contrapaso (plancha) que nace del paso de abajo + paso
    G.els.forEach(g => {
      const xb = Math.max(g.xb, g.xr + 0.06), pr = [[g.xr, g.y0], [g.xr, g.y1], [xb, g.y1], [xb, g.y1 - 0.045], [g.xr + 0.025, g.y1 - 0.045], [g.xr + 0.025, g.y0]];
      D.pl(pr, true); x.fillStyle = '#8A7560'; x.fill(); x.strokeStyle = INK; x.lineWidth = 1.2 * u; x.stroke();
    });
    D.pl([[xe, yt], [xe + 0.6, yt], [xe + 0.6, yt - eL], [xe, yt - eL]], true); x.fillStyle = trama(x, 'concreto', u); x.fill(); x.strokeStyle = INK; x.lineWidth = 1.6 * u; x.stroke();
  }
  // seleccionado
  if (o.ui && ST.sel && ST.sel.t === 'e') G.els.filter(q => q.id === ST.sel.id).forEach(g => { { x.strokeStyle = ACC; x.lineWidth = 4.5 * u; x.lineJoin = 'round'; D.pl(g.xb > g.xr ? [[g.xr, g.y0], [g.xr, g.y1], [g.xb, g.y1]] : [[g.xr, g.y0], [g.xr, g.y1], [g.xr + 0.25, g.y1]]); x.stroke(); x.lineJoin = 'miter'; } });
  // losa superior
  if (P.losa.on) {
    const r = rangoLosa(P, G), sel = o.ui && ST.sel && ST.sel.t === 'l';
    D.pl([[r[0], P.losa.fondo], [r[1], P.losa.fondo], [r[1], P.losa.fondo + P.losa.e], [r[0], P.losa.fondo + P.losa.e]], true);
    x.fillStyle = trama(x, 'concreto', u); x.fill(); x.strokeStyle = sel ? ACC : INK; x.lineWidth = (sel ? 2.5 : 1.6) * u; x.stroke();
    const L = libreLosa(P, G); if (L.libre > 0.05) { cota(x, T, D, [L.x, L.y], [L.x, P.losa.fondo], 0, m2(L.libre), { c: L.libre < LIBRE_MIN ? '#D64545' : '#2E8B57', w: 800, forzar: true }); if (o.ui) { const sp = D.S([L.x, (L.y + P.losa.fondo) / 2]); V.corte.cotasEd.push({ x: sp[0], y: sp[1], tipo: 'libre' }); } }
    // del piso (NPT de arranque) al fondo del techo
    { const xp = r[0] < -0.2 ? Math.max(r[0] + 0.25, -0.45) : Math.min(r[1], G.xEnd + 0.5) - 0.25;
      if (P.losa.fondo - n0 > 0.05) { cota(x, T, D, [xp, n0], [xp, P.losa.fondo], 0, m2(P.losa.fondo - n0), { c: INK, w: 800, forzar: true }); D.tx('piso a techo', [xp, n0 + (P.losa.fondo - n0) * 0.5], { dx: 10, dy: 14, al: 'left', s: 0.7, c: GRIS, fondo: 'rgba(255,255,255,.8)' }); if (o.ui) { const sp = D.S([xp, (n0 + P.losa.fondo) / 2]); V.corte.cotasEd.push({ x: sp[0], y: sp[1], tipo: 'piso' }); } } }
    if (o.ui) V.corte.losa = [r[0], P.losa.fondo, r[1], P.losa.fondo + P.losa.e];
  }
  // vigas
  P.vigas.forEach((v, i) => {
    const sel = o.ui && ST.sel && ST.sel.t === 'v' && ST.sel.id === v.id;
    D.pl([[v.x, v.fondo], [v.x + v.b, v.fondo], [v.x + v.b, v.fondo + v.h], [v.x, v.fondo + v.h]], true);
    x.fillStyle = trama(x, 'viga', u); x.fill(); x.strokeStyle = sel ? ACC : INK; x.lineWidth = (sel ? 2.6 : 1.7) * u; x.stroke();
    D.tx('V-' + (i + 1), [v.x + v.b / 2, v.fondo + v.h], { dy: -8, s: 0.85, w: 800 });
    const L = libreViga(P, G, v); if (L.libre > 0.05) { cota(x, T, D, [v.x + v.b / 2, L.y], [v.x + v.b / 2, v.fondo], 0, m2(L.libre), { c: L.libre < LIBRE_MIN ? '#D64545' : '#2E8B57', w: 800, forzar: true }); if (o.ui) { const sp = D.S([v.x + v.b / 2, (L.y + v.fondo) / 2]); V.corte.cotasEd.push({ x: sp[0], y: sp[1], tipo: 'vlibre', id: v.id }); } }
    if (o.ui) V.corte.vigas.push({ id: v.id, r: [v.x, v.fondo, v.x + v.b, v.fondo + v.h] });
  });
  // baranda
  if (P.baranda.on) {
    const a = P.baranda.alto, pts = [];
    G.els.forEach(g => { pts.push([g.xr, g.y1 + a]); if (g.t === 'd') pts.push([g.xb, g.y1 + a]); });
    x.strokeStyle = '#4A5359'; x.lineWidth = 1.6 * u; D.pl(pts); x.stroke(); x.lineWidth = 1 * u;
    const ps = [pts[0], pts[pts.length - 1]]; let ult = 0;
    G.els.forEach(g => { if (g.xr - ult >= 1.1 && g.xr < xe - 0.3) { ps.push([g.xr, g.y1 + a]); ult = g.xr; } });
    ps.forEach(p => D.ln(p, [p[0], p[1] - a]));
    D.tx('BARANDA h=' + m2(a), pts[Math.min(pts.length - 1, 1)], { dy: -9, al: 'left', s: 0.8, w: 700, c: '#4A5359' });
  }
  // números de contrapaso
  G.els.forEach(g => { if (g.t === 'f' || (g.xb - g.xr) * T.k < T.fs * 1.1) return; D.tx(String(g.nro), [g.xr + Math.min(0.06, (g.xb - g.xr) / 3), g.y1], { dy: -8, al: 'left', s: 0.75, w: 650, c: GRIS }); });
  // cotas
  if (o.cotas !== false) {
    G.els.forEach(g => { if (g.xb > g.xa) { cota(x, T, D, [g.xa, n0], [g.xb, n0], -0.32, g.t === 'p' ? cm(g.e.h) : m2(g.xb - g.xa), { w: g.t === 'd' ? 750 : 600, s: g.t === 'p' ? 0.85 : 0.92 }); if (o.ui && g.parte == null && g.t !== 'f') cotaEd(V.corte, D, [g.xa, n0], [g.xb, n0], -0.32, { tipo: 'paso', id: g.id }); } });
    cota(x, T, D, [0, n0], [xe, n0], -0.68, m2(xe), { c: INK, w: 750, forzar: true });
    const xD = U ? U.xFin : xe + 0.6;
    G.els.forEach(g => { cota(x, T, D, [xD, g.y0], [xD, g.y1], -0.30, cm(g.c), { s: 0.8 }); if (o.ui && g.parte == null) cotaEd(V.corte, D, [xD, g.y0], [xD, g.y1], -0.30, { tipo: 'cp', id: g.id }); });
    cota(x, T, D, [xD, n0], [xD, yt], -0.70, m2(yt - n0), { c: INK, w: 750, forzar: true }); if (o.ui) cotaEd(V.corte, D, [xD, n0], [xD, yt], -0.70, { tipo: 'alto' });
  }
  // niveles
  marcaNivel(x, T, D, [-0.75, n0], 'NPT ' + nivelTxt(n0));
  G.els.forEach(g => { if (g.t === 'd') marcaNivel(x, T, D, [(g.xa + g.xb) / 2, g.y1], nivelTxt(g.y1)); });
  marcaNivel(x, T, D, [xe + 0.12, yt], 'NPT ' + nivelTxt(yt));
  // muros que el corte atraviesa: con trama, su espesor y su alto
  (ST._cortados || []).forEach(({ m, x0, x1 }) => {
    const top = n0 + altoMuro(P, G, m); if (x1 - x0 < 0.02) x1 = x0 + m.e;
    D.pl([[x0, n0], [x1, n0], [x1, top], [x0, top]], true); x.fillStyle = trama(x, 'muro', u); x.fill(); x.strokeStyle = INK; x.lineWidth = 1.8 * u; x.stroke();
    D.tx('MURO e=' + cm(m.e) + ' · h=' + m2(top - n0), [x1 + 0.06, top - 0.08], { al: 'left', bl: 'top', s: 0.75, w: 700, c: INK });
  });
  (ST._cortadosCV || []).forEach((z, i) => {
    D.pl([[z.x0, z.y0], [z.x1, z.y0], [z.x1, z.y1], [z.x0, z.y1]], true); x.fillStyle = trama(x, 'concreto', u); x.fill(); x.strokeStyle = INK; x.lineWidth = 1.8 * u; x.stroke();
    D.tx(z.ref + ' ' + (z.y1 - z.y0 > 1.5 ? cm(z.x1 - z.x0) + ' cm · h=' + m2(z.y1 - z.y0) + ' m' : cm(z.x1 - z.x0) + '×' + cm(z.y1 - z.y0)), [z.x1 + 0.05, z.y1 - 0.30 - 0.20 * i], { al: 'left', bl: 'top', s: 0.72, w: 800, c: INK });
  });
  dibNotas(x, T, D, 'corte', o.ui ? V.corte : null);
  if (G.els.some(g => g.t === 'd' && g.giro)) D.tx('Corte desarrollado: sigue la línea de huella', [0, n0 - 1.02], { al: 'left', s: 0.8, c: '#8A9399' });
  if (o.ui) {
    const F = fotosPorRef();
    F.forEach((fs, ref) => { const p = anclaCorte(ref); if (p) { insignia(x, T, D, p, fs.length, V.corte); V.corte.insignias[V.corte.insignias.length - 1].ref = ref; } });
    manijaCorte(x, T, D);
  }
}
function anclaCorte(ref){
  const P = ST.P, G = ST.G;
  if (ref.startsWith('e:')) { const g = elDe(G, ref.slice(2)); if (!g) return null; return [g.t === 'f' ? g.xr + 0.2 : (g.xa + g.xb) / 2, g.y1 + 0.32]; }
  if (ref.startsWith('v:')) { const v = P.vigas.find(q => q.id === ref.slice(2)); return v ? [v.x + v.b / 2, v.fondo + v.h + 0.3] : null; }
  if (ref.startsWith('m:')) return ref.slice(2) === P.ladoCorte && P.muros[P.ladoCorte].on ? [G.xEnd * 0.5, P.n0 + altoMuro(P, G, P.muros[P.ladoCorte]) - 0.3] : null;
  if (ref === 'l' && P.losa.on) { const r = rangoLosa(P, G); return [(Math.max(-0.3, r[0]) + Math.min(G.xEnd, r[1])) / 2, P.losa.fondo + P.losa.e + 0.25]; }
  if (ref === 'b' && P.baranda.on) { const g = G.els[Math.floor(G.els.length / 2)]; return [g.xr, g.y1 + P.baranda.alto + 0.25]; }
  return null;
}
function manijaMover(x, T, sp){
  const r = 13 * T.u; x.fillStyle = '#fff'; x.strokeStyle = ACC; x.lineWidth = 2.5 * T.u; x.beginPath(); x.arc(sp[0], sp[1], r, 0, Math.PI * 2); x.fill(); x.stroke();
  x.fillStyle = ACC; [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach(a => { const c = [sp[0] + Math.cos(a) * r * 0.55, sp[1] + Math.sin(a) * r * 0.55]; x.beginPath(); x.moveTo(c[0] + Math.cos(a) * 4 * T.u, c[1] + Math.sin(a) * 4 * T.u); x.lineTo(c[0] + Math.cos(a + 2.2) * 4 * T.u, c[1] + Math.sin(a + 2.2) * 4 * T.u); x.lineTo(c[0] + Math.cos(a - 2.2) * 4 * T.u, c[1] + Math.sin(a - 2.2) * 4 * T.u); x.fill(); });
}
function objMovible(){ const s = ST.sel; if (!s) return null; if (s.t === 'l' && ST.P.losa.on) return { t: 'l', o: ST.P.losa }; if (s.t === 'v') { const v = ST.P.vigas.find(q => q.id === s.id); if (v) return { t: 'v', o: v }; } return null; }
function manijaCorte(x, T, D){
  V.corte.manija = null; V.corte.mover = null; V.corte.puntas = [];
  const mv = objMovible();
  if (mv && mv.t === 'l') { const r = rangoLosa(ST.P, ST.G), ym = mv.o.fondo + mv.o.e / 2; [r[0], r[1]].forEach((xx, k) => { const sp = D.S([xx, ym]), h = 8 * T.u; x.fillStyle = '#fff'; x.strokeStyle = ACC; x.lineWidth = 2.5 * T.u; x.fillRect(sp[0] - h, sp[1] - h, 2 * h, 2 * h); x.strokeRect(sp[0] - h, sp[1] - h, 2 * h, 2 * h); x.fillStyle = ACC; x.fillRect(sp[0] - 2 * T.u, sp[1] - 5 * T.u, 4 * T.u, 10 * T.u); V.corte.puntas.push({ x: sp[0], y: sp[1], k }); }); }
  if (mv) {
    let p;
    if (mv.t === 'l') { const r = rangoLosa(ST.P, ST.G), a = Math.max(r[0], 0), b = Math.min(r[1], ST.G.xEnd); p = [(a + b) / 2, mv.o.fondo]; }
    else p = [mv.o.x + mv.o.b / 2, mv.o.fondo];
    const sp = D.S(p); manijaMover(x, T, sp); V.corte.mover = { x: sp[0], y: sp[1], mv };
  }
  const s = ST.sel; if (!s || s.t !== 'e') return; const g = elDe(ST.G, s.id); if (!g) return;
  const p = g.t === 'f' ? [g.xr, g.y1] : [g.xb, g.y1], sp = D.S(p);
  x.fillStyle = '#fff'; x.strokeStyle = ACC; x.lineWidth = 2.5 * T.u; x.beginPath(); x.arc(sp[0], sp[1], 9 * T.u, 0, Math.PI * 2); x.fill(); x.stroke();
  x.fillStyle = ACC; x.beginPath(); x.arc(sp[0], sp[1], 3 * T.u, 0, Math.PI * 2); x.fill();
  V.corte.manija = { x: sp[0], y: sp[1], g };
}

/* ===================== 3D ===================== */
const v3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cr: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nor: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };
const W3 = (p, h) => [p[0], h, -p[1]];
function prisma(F, base, yb, yt, col, a, ref, o){
  const n = base.length, B = base.map((p, i) => W3(p, Array.isArray(yb) ? yb[i] : yb)), Tp = base.map(p => W3(p, yt));
  const cen = v3.mul([...B, ...Tp].reduce((s, q) => v3.add(s, q), [0, 0, 0]), 1 / (2 * n));
  const cara = pts => F.push({ pts, col, a, ref, cen, solido: a >= 0.99 || (o && o.solido), linea: o && o.linea });
  cara(Tp); cara(B.slice().reverse());
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; cara([Tp[i], Tp[j], B[j], B[i]]); }
}
// todos los sólidos de la escalera y su entorno: base en planta, fondo (número o uno por vértice), tope, color y referencia.
// El 3D los dibuja y los cortes los cortan: así el corte es exactamente el 3D.
function solidos(P, G, U, conMuros){
  const n0 = P.n0, hw = G.hw, t = P.garganta || 0, out = [], piedra = [214, 210, 202], suelo = [233, 231, 225];
  const S = (base, yb, yt, col, a, ref, o, extra) => out.push(Object.assign({ base, yb, yt, col, a, ref, o }, extra || {}));
  G.els.forEach(g => {
    const ref = { t: 'e', id: g.id };
    // con losa: cada escalón baja por delante hasta el paso anterior (el contrapaso nace del paso de abajo)
    if (g.t === 'p') {
      const fb = U ? Math.min(g.y0, g.y1 - 0.03, Math.max(n0, U.f(g.xa))) : g.y1 - 0.04, bb = U ? Math.min(g.y1 - 0.03, Math.max(n0, U.f(g.xb))) : g.y1 - 0.04;
      S(g.poly, g.poly.length === 4 ? [fb, fb, bb, bb] : Math.min(fb, bb), g.y1, piedra, 1, ref, null, { g, esc: true });
    } else if (g.t === 'd') S(g.poly, U ? Math.max(n0, Math.min(g.y0, g.y1 - t, U.f(g.xa))) : g.y1 - 0.06, g.y1, piedra, 1, ref, null, { g, esc: true });
    // sin losa (metálica o de madera): contrapaso como plancha, del paso de abajo al de arriba
    if (!U && g.riser) {
      const a = g.riser[0], b = g.riser[1], v = sub(b, a), L = len(v); if (L < 1e-6) return;
      let nr = rot(mul(v, 1 / L)); const c = g.cen || add(a, g.d); if (dot(nr, sub(c, a)) < 0) nr = mul(nr, -1);
      S([a, b, add(b, mul(nr, 0.025)), add(a, mul(nr, 0.025))], g.y0, g.y1 - 0.02, piedra, 1, ref, null, { g, esc: true });
    }
  });
  // piso superior (llegada): por debajo, la losa inclinada sigue subiendo hasta encontrarse con la losa del piso
  { const n = rot(G.dEnd), a = sub(G.pEnd, mul(n, hw)), b = add(G.pEnd, mul(n, hw)), gf = G.els[G.els.length - 1], eL = G.yTop - (P.losa.e || 0.2);
    const yf = U ? Math.max(n0, Math.min(eL, U.f(G.xEnd))) : Math.min(eL, gf.y0), yt = U ? Math.max(n0, Math.min(eL, U.f(G.xEnd + 0.8))) : yf;
    S([a, b, add(b, mul(G.dEnd, 0.8)), add(a, mul(G.dEnd, 0.8))], [yf, yf, yt, yt], G.yTop, suelo, 1, { t: 'e', id: gf.id }, null, { esc: true, llegada: true, g: { t: 'f', y1: G.yTop } }); }
  const eMax = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0);
  P.vigas.forEach((v, i) => franja(G, v.x, v.x + v.b, hw + eMax).forEach(q => S(q, v.fondo, v.fondo + v.h, [176, 182, 186], 1, { t: 'v', id: v.id }, null, { nom: 'V-' + (i + 1), tipo: 'concreto' })));
  if (P.losa.on) losaPlanta(P, G, eMax + 0.05).forEach(q => S(q, P.losa.fondo, P.losa.fondo + P.losa.e, [196, 200, 203], 0.55, { t: 'l' }, { solido: true }, { nom: 'LOSA', tipo: 'concreto' }));
  if (conMuros) ['izq', 'der'].forEach(sd => {
    const M = P.muros[sd]; if (!M.on) return; const sl = lados(sd), alto = altoMuro(P, G, M);
    (sl > 0 ? G.L : G.R).forEach(pl => { const of = desplazar(pl, sl * M.e); if (!of) return; for (let i = 0; i < of.P.length - 1; i++) S([of.P[i], of.P[i + 1], of.O[i + 1], of.O[i]], n0, n0 + alto, [205, 212, 216], 0.24, { t: 'm', sd }, { solido: true }, { nom: 'MURO', tipo: 'muro' }); });
  });
  (P.columnas || []).forEach((c, i) => S(colPoly(c), n0, n0 + altoCol(P, G, c), [150, 158, 163], 1, { t: 'c', id: c.id }, null, { nom: 'C-' + (i + 1), tipo: 'concreto' }));
  (P.vigasL || []).forEach((v, i) => { const f = fondoVL(P, G, v); S(vlPoly(v), f, f + v.h, [176, 182, 186], 1, { t: 'b', id: v.id }, null, { nom: 'V-' + (P.vigas.length + i + 1), tipo: 'concreto' }); });
  if (conMuros) P.murosL.forEach(m => S(muroPoly(G, m).poly, n0, n0 + altoMuro(P, G, m), [205, 212, 216], 0.45, { t: 'w', id: m.id }, { solido: true }, { nom: 'MURO', tipo: 'muro' }));
  return out;
}
function escena(){
  const P = ST.P, G = ST.G, U = ST.U, F = [], L = [], n0 = P.n0, hw = G.hw;
  solidos(P, G, U, !(V.d3 && V.d3.muros === false)).forEach(q => prisma(F, q.base, q.yb, q.yt, q.col, q.a, q.ref, q.o));
  if (P.baranda.on) {
    const s = lados(P.baranda.lado), a = P.baranda.alto, rail = [];
    G.els.forEach(g => {
      if (g.parte > 0 && !g.tv) return;
      const pa = add(g.riser[s > 0 ? 1 : 0], mul(g.n, -s * 0.05)); rail.push(W3(pa, g.y1 + a)); L.push([W3(pa, g.y1), W3(pa, g.y1 + a)]);
      if (g.t !== 'd' || !g.poly) return;
      // la baranda rodea el descanso por su borde (esquinas incluidas)
      const k = 0.05, hw = G.hw, w = G.w, o = P.ojo || 0, l = g.largo, Lc = (aa, cc) => add(add(g.p0, mul(g.d, aa)), mul(g.n, cc));
      const t = Math.sign(g.giro || 0); let pts;
      if (!t) pts = [Lc(l, s * (hw - k))];
      else if (Math.abs(g.giro) === 90) pts = s === -t ? [Lc(l - k, s * (hw - k)), Lc(l - k, t * hw)] : [Lc(Math.max(0, l - w) + k, t * (hw - k))];
      else pts = s === -t ? [Lc(l - k, s * (hw - k)), Lc(l - k, t * (1.5 * w + o - k)), Lc(0, t * (1.5 * w + o - k))] : [];
      const partes = G.els.filter(q => q.id === g.id), y0 = partes[0].y1, y1 = partes[partes.length - 1].y1;
      pts.forEach((q, i) => { const yy = pts.length > 1 ? y0 + (y1 - y0) * i / (pts.length - 1) : y0; rail.push(W3(q, yy + a)); L.push([W3(q, yy), W3(q, yy + a)]); });
    });
    for (let i = 0; i < rail.length - 1; i++) L.push([rail[i], rail[i + 1]]);
  }
  return { F, L };
}
function camaraInicial(){
  const G = ST.G, b = cajaPlanta(ST.P, G), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, h = (G.yTop + ST.P.n0) / 2;
  const diag = Math.hypot(b[2] - b[0] - 2, b[3] - b[1] - 2, G.yTop - ST.P.n0);
  return { yaw: -0.75, pitch: 0.5, dist: Math.max(3, diag * 1.9), tgt: [cx, h, -cy] };
}
function dib3D(x, W, H, cam, o){
  o = o || {};
  const P = ST.P, G = ST.G;
  x.fillStyle = o.fondo || '#F3F5F2'; x.fillRect(0, 0, W, H);
  const { yaw, pitch, dist, tgt } = cam;
  const eye = v3.add(tgt, v3.mul([Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw)], dist));
  const f = v3.nor(v3.sub(tgt, eye)), r = v3.nor(v3.cr(f, [0, 1, 0])), up = v3.cr(r, f), Fo = (H / 2) / Math.tan(0.38);
  const pr = p => { const v = v3.sub(p, eye), z = v3.dot(v, f); return [W / 2 + Fo * v3.dot(v, r) / z, H / 2 - Fo * v3.dot(v, up) / z, z]; };
  // piso
  const b = cajaPlanta(P, G), piso = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(p => pr(W3(p, P.n0)));
  if (eye[1] > P.n0 && piso.every(q => q[2] > 0.05)) { x.beginPath(); piso.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); x.fillStyle = '#E2E5E0'; x.fill(); x.strokeStyle = 'rgba(29,34,38,.12)'; x.lineWidth = 1; x.stroke(); }
  if (!V.d3c || V.d3c.ver !== ST.ver || V.d3c.muros !== (V.d3 && V.d3.muros)) V.d3c = Object.assign(escena(), { ver: ST.ver, muros: V.d3 && V.d3.muros });
  const { F, L } = V.d3c, luz = v3.nor([0.45, 0.85, 0.32]), lista = [];
  F.forEach(c => {
    const a = c.pts[0], nn = v3.nor(v3.cr(v3.sub(c.pts[1], a), v3.sub(c.pts[2], a)));
    let n = nn; const cc = v3.mul(c.pts.reduce((s, q) => v3.add(s, q), [0, 0, 0]), 1 / c.pts.length);
    if (v3.dot(n, v3.sub(cc, c.cen)) < 0) n = v3.mul(n, -1);
    if (c.solido && v3.dot(n, v3.sub(eye, cc)) <= 0) return;
    const q = c.pts.map(pr); if (q.some(z => z[2] < 0.05)) return;
    lista.push({ q, z: v3.dot(v3.sub(cc, eye), f), c, k: 0.6 + 0.4 * Math.max(0, v3.dot(n, luz)) });
  });
  L.forEach(l => { const q = l.map(pr); if (q.some(z => z[2] < 0.05)) return; lista.push({ q, z: (q[0][2] + q[1][2]) / 2 - 0.02, linea: true }); });
  lista.sort((a, b) => b.z - a.z);
  const u = o.u || 1; V.d3hits = [];
  lista.forEach(it => {
    if (it.linea) { x.strokeStyle = '#4A5359'; x.lineWidth = 1.6 * u; x.beginPath(); x.moveTo(it.q[0][0], it.q[0][1]); x.lineTo(it.q[1][0], it.q[1][1]); x.stroke(); return; }
    const c = it.c, sel = o.ui && ST.sel && ST.sel.t === c.ref.t && (ST.sel.id === c.ref.id || c.ref.t === 'l');
    const col = sel ? [61, 184, 224] : c.col;
    x.beginPath(); it.q.forEach((p, i) => i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.closePath();
    x.fillStyle = `rgba(${Math.round(col[0] * it.k)},${Math.round(col[1] * it.k)},${Math.round(col[2] * it.k)},${c.a})`; x.fill();
    x.strokeStyle = c.a < 0.99 ? 'rgba(29,34,38,.18)' : 'rgba(29,34,38,.45)'; x.lineWidth = 0.8 * u; x.stroke();
    if (o.ui) V.d3hits.push({ q: it.q, ref: c.ref });
  });
  V.d3man = [];
  if (o.ui) manijasSel().forEach(h => { const q = pr(W3(h.w, h.h3)); if (q[2] <= 0.05) return; dibManija(x, q, h.forma, 1); V.d3man.push(Object.assign({ x: q[0], y: q[1] }, h)); });
}

/* ===================== VISTAS EN PANTALLA ===================== */
let raf = null;
function pedir(){ if (raf || !ST.visible || !ST.P) return; raf = requestAnimationFrame(() => { raf = null; dibujarTodo(); }); }
function dibujarTodo(){
  if (!ST.P || !ST.G) return;
  ['planta', 'corte', 'd3'].forEach(k => {
    const v = V[k]; if (!v || !v.cv.offsetParent) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1), w = v.cv.clientWidth, h = v.cv.clientHeight;
    if (!w || !h) return;
    if (v.cv.width !== Math.round(w * dpr) || v.cv.height !== Math.round(h * dpr)) { v.cv.width = Math.round(w * dpr); v.cv.height = Math.round(h * dpr); }
    if (v.w !== w || v.h !== h) { v.w = w; v.h = h; if (v.auto) encajar(k); }
    const x = v.cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (k === 'd3') { if (!v.cam) v.cam = camaraInicial(); dib3D(x, w, h, v.cam, { ui: true }); padMover(); return; }
    x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    v.insignias = []; v.vigas = []; v.muros = []; v.losa = null; v.pines = []; v.murosL = []; v.cols = []; v.vigasL = []; v.manijasMuro = []; v.cotasEd = [];
    const T = { k: v.k, ox: v.ox, oy: v.oy, fs: 11.5, u: 1 };
    if (k === 'planta') dibPlanta(x, T, { ui: true }); else dibCorteV(x, T, { ui: true });
    if (v.drag && v.drag.etq) { x.font = '700 13px system-ui'; const t = v.drag.etq, m = x.measureText(t).width; x.fillStyle = INK; x.fillRect(v.drag.sx + 16, v.drag.sy - 34, m + 16, 24); x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(t, v.drag.sx + 24, v.drag.sy - 22); }
  });
}
function padMover(){
  const pad = ST.root.querySelector('#pad3'); if (!pad) return; const mv = objMovible();
  const ver = !!mv && !!ST.pad3; pad.classList.toggle('oculto', !ver); if (!ver) return;
  const L = mv.t === 'l' ? libreLosa(ST.P, ST.G).libre : libreViga(ST.P, ST.G, mv.o).libre, sb = elDeX(mv.t === 'l' ? mv.o.borde : mv.o.x);
  ST.root.querySelector('#pad3t').textContent = mv.t === 'l' ? 'MOVER TECHO' : 'MOVER VIGA V-' + (ST.P.vigas.indexOf(mv.o) + 1);
  ST.root.querySelector('#pad3l').innerHTML = `paso ${sb.nro}<br>libre ${m2(L)}`;
}
function encajar(k){
  const v = V[k]; if (!v || !v.w) return;
  if (k === 'd3') { v.cam = camaraInicial(); return; }
  const b = k === 'planta' ? cajaPlanta(ST.P, ST.G) : cajaCorteV(ST.P, ST.G), bw = b[2] - b[0], bh = b[3] - b[1];
  v.k = Math.max(5, Math.min((v.w - 16) / bw, (v.h - 34) / bh)); v.ox = v.w / 2 - (b[0] + bw / 2) * v.k; v.oy = (v.h + 22) / 2 + (b[1] + bh / 2) * v.k;
}
function encajarTodo(){ ['planta', 'corte', 'd3'].forEach(k => { if (V[k]) { V[k].auto = true; encajar(k); } }); pedir(); }
const aMundo = (v, sx, sy) => [(sx - v.ox) / v.k, (v.oy - sy) / v.k];

function gestos(cv, h){
  const pts = new Map(); let pinch = null, drag = null, movido = 0, multi = false;
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => {
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    const p = pos(e); pts.set(e.pointerId, p);
    if (pts.size === 1) { movido = 0; multi = false; drag = h.agarrar ? h.agarrar(p) : null; }
    else if (pts.size === 2) { if (drag && drag.cancelar) drag.cancelar(); drag = null; multi = true; const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; }
  });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; const p = pos(e), ant = pts.get(e.pointerId); pts.set(e.pointerId, p);
    if (pts.size === 1) { movido += Math.hypot(p[0] - ant[0], p[1] - ant[1]); if (drag) drag.mover(p); else if (movido > 4 || multi) h.mover(p[0] - ant[0], p[1] - ant[1], 1); }
    else if (pts.size === 2 && pinch) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; h.zoom(d / (pinch.d || 1), c); h.mover(c[0] - pinch.c[0], c[1] - pinch.c[1], 2); pinch = { d, c }; }
  });
  const fin = e => {
    if (!pts.has(e.pointerId)) return; const p = pts.get(e.pointerId); pts.delete(e.pointerId);
    if (pts.size === 0) { if (drag) { drag.fin(movido > 3); drag = null; if (movido <= 3 && h.tocar) h.tocar(p); } else if (!multi && movido <= 6 && h.tocar) h.tocar(p); pinch = null; }
    else if (pts.size === 1) pinch = null;
  };
  cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
  cv.addEventListener('wheel', e => { e.preventDefault(); const p = pos(e); h.zoom(Math.exp(-e.deltaY * 0.0015), p); }, { passive: false });
  cv.addEventListener('dblclick', () => h.doble && h.doble());
}
function preparar2D(k){
  const v = V[k];
  gestos(v.cv, {
    mover(dx, dy){ v.ox += dx; v.oy += dy; v.auto = false; pedir(); },
    zoom(f, c){ const w = aMundo(v, c[0], c[1]); v.k = Math.max(5, Math.min(4000, v.k * f)); v.ox = c[0] - w[0] * v.k; v.oy = c[1] + w[1] * v.k; v.auto = false; pedir(); },
    doble(){ v.auto = true; encajar(k); pedir(); },
    agarrar(p){
      // estirar el techo desde sus puntas
      const pu = k === 'corte' && (v.puntas || []).find(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= 24);
      if (pu) {
        const snap = foto(), L = ST.P.losa, ini = { x0: L.x0, x1: L.x1, borde: L.borde }, r0 = rangoLosa(ST.P, ST.G);
        const R0 = L.rect ? L.rect.slice() : null;
        return { mover(z){ const w = aMundo(v, z[0], z[1]); const ra = rangoLosa(ST.P, ST.G); if (pu.k === 0) fijarRango(ST.P, Math.min(w[0], r0[1] - 0.1), r0[1]); else fijarRango(ST.P, r0[0], Math.max(w[0], r0[0] + 0.1)); seguirRect(ST.P, ST.G, ra); const r = rangoLosa(ST.P, ST.G); v.drag = { sx: z[0], sy: z[1], etq: 'Largo ' + m2(r[1] - r[0]) + ' m · libre ' + m2(libreLosa(ST.P, ST.G).libre) + ' m' }; recalcular(); refrescarPanel(); },
          fin(movio){ v.drag = null; if (movio) { historia(snap); guardar(); panel(); } pedir(); }, cancelar(){ Object.assign(L, ini); if (R0) L.rect = R0; v.drag = null; recalcular(); refrescarPanel(); } };
      }
      // mover techo (losa superior) o viga arrastrando en el corte
      if (k === 'corte' && v.mover && Math.hypot(p[0] - v.mover.x, p[1] - v.mover.y) <= 30) {
        const mv = v.mover.mv, o = mv.o, snap = foto(), ini = { x: o.x, borde: o.borde, fondo: o.fondo, x0: o.x0, x1: o.x1, rect: o.rect ? o.rect.slice() : undefined }, r0 = mv.t === 'l' ? rangoLosa(ST.P, ST.G) : null, w0 = aMundo(v, p[0], p[1]);
        return {
          mover(z){ const w = aMundo(v, z[0], z[1]), dx = w[0] - w0[0], dy = w[1] - w0[1];
            if (mv.t === 'l') { const ra = rangoLosa(ST.P, ST.G); fijarRango(ST.P, r0[0] + dx, r0[1] + dx); seguirRect(ST.P, ST.G, ra); o.fondo = r05(ini.fondo + dy); } else { o.x = r05(ini.x + dx); o.fondo = r05(ini.fondo + dy); }
            const L = mv.t === 'l' ? libreLosa(ST.P, ST.G).libre : libreViga(ST.P, ST.G, o).libre, sb = elDeX(mv.t === 'l' ? o.borde : o.x);
            v.drag = { sx: z[0], sy: z[1], etq: `Sobre el paso ${sb.nro} · libre ${m2(L)} m` }; recalcular(); refrescarPanel(); },
          fin(movio){ v.drag = null; if (movio) { historia(snap); guardar(); panel(); } pedir(); },
          cancelar(){ Object.assign(o, ini); v.drag = null; recalcular(); refrescarPanel(); }
        };
      }
      // en la planta: correr el borde del techo o la viga a lo largo de la escalera
      if (k === 'planta' && v.mover && Math.hypot(p[0] - v.mover.x, p[1] - v.mover.y) <= 30) {
        const mv = v.mover.mv, o = mv.o, snap = foto(), ini = { x: o.x, borde: o.borde, x0: o.x0, x1: o.x1 }, r0 = mv.t === 'l' ? rangoLosa(ST.P, ST.G) : null, b0 = o.borde;
        return {
          mover(z){ const px = proyectar(ST.G, aMundo(v, z[0], z[1])).x; if (mv.t === 'l') fijarRango(ST.P, r0[0] + px - b0, r0[1] + px - b0); else o.x = r05(px - o.b / 2);
            const sb = elDeX(mv.t === 'l' ? o.borde : o.x); v.drag = { sx: z[0], sy: z[1], etq: `Sobre el paso ${sb.nro}` }; recalcular(); refrescarPanel(); },
          fin(movio){ v.drag = null; if (movio) { historia(snap); guardar(); panel(); } pedir(); },
          cancelar(){ Object.assign(o, ini); v.drag = null; recalcular(); refrescarPanel(); }
        };
      }
      const mx = k === 'planta' && (v.manijasX || []).filter(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= 24).sort((a, b) => Math.hypot(p[0] - a.x, p[1] - a.y) - Math.hypot(p[0] - b.x, p[1] - b.y))[0];
      if (mx) { const g = agarrarManija(mx, z => aMundo(v, z[0], z[1]), p, (q, a) => iman(v, q, a)); if (g) return { mover: z => g.mover(z, v), fin: m => g.fin(m, v), cancelar: () => g.cancelar(v) }; }
      if (k === 'planta' && !ST.modoMuro && !ST.modoNota) {
        const w = aMundo(v, p[0], p[1]);
        const cerca = (a, b) => { const ab = sub(b, a), L = len(ab) || 1, t = Math.max(0, Math.min(L, dot(sub(w, a), ab) / L)); return len(sub(w, add(a, mul(ab, t / L)))) < 16 / v.k; };
        const lin = (v.cortesM || []).find(m => m.pts.some((q, i) => i < m.pts.length - 1 && cerca(q, m.pts[i + 1])));
        if (lin) { const g = agarrarManija({ kind: 'k', id: lin.id, k: 'mov', w }, z => aMundo(v, z[0], z[1]), p); if (g) return { mover: z => { if (ST.P.corteVer !== lin.id) { ST.P.corteVer = lin.id; ST.sel = { t: 'k', id: lin.id }; marcarCortes(); } g.mover(z, v); }, fin: m => g.fin(m, v), cancelar: () => g.cancelar(v) }; }
      }
      const mm = (v.manijasMuro || []).find(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= 24);
      if (mm) {
        const m = ST.P.murosL.find(q => q.id === mm.id); if (!m) return null; const snap = foto(), ini = m[mm.k].slice(), otro = mm.k === 'a' ? 'b' : 'a';
        return { mover(z){ m[mm.k] = iman(v, aMundo(v, z[0], z[1]), m[otro]); v.drag = { sx: z[0], sy: z[1], etq: 'Largo ' + m2(len(sub(m.b, m.a))) + ' m' }; pedir(); },
          fin(movio){ v.drag = null; if (movio && len(sub(m.b, m.a)) > 0.02) { historia(snap); guardar(); panel(); } else m[mm.k] = ini; pedir(); }, cancelar(){ m[mm.k] = ini; v.drag = null; pedir(); } };
      }
      const pin = (v.pines || []).slice().reverse().find(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= b.r + 6);
      if (pin) {
        const q = ST.P.notas.find(n => n.id === pin.id); if (!q) return null;
        const snap = foto(), ini = [q.x, q.y], w0 = aMundo(v, p[0], p[1]);
        return { mover(z){ const w = aMundo(v, z[0], z[1]); q.x = ini[0] + w[0] - w0[0]; q.y = ini[1] + w[1] - w0[1]; pedir(); },
          fin(movio){ if (movio) { historia(snap); guardar(); } else { q.x = ini[0]; q.y = ini[1]; } pedir(); }, cancelar(){ q.x = ini[0]; q.y = ini[1]; pedir(); } };
      }
      const m = v.manija; if (!m || Math.hypot(p[0] - m.x, p[1] - m.y) > 26) return null;
      const g = m.g, e = ST.P.els.find(q => q.id === g.id); if (!e) return null;
      const snap = foto(), ini = { c: e.c, h: e.h, l: e.l };
      return {
        mover(q){
          const w = aMundo(v, q[0], q[1]);
          if (k === 'planta') { const L = r05(Math.max(0.05, dot(sub(w, g.p0), g.d))); if (e.t === 'p') e.h = Math.min(1.5, L); else { e.l = Math.min(8, Math.max(0.3, L)); e.lAuto = false; } v.drag = { sx: q[0], sy: q[1], etq: e.t === 'p' ? 'Paso ' + cm(e.h) + ' cm' : 'Largo ' + m2(e.l) + ' m' }; }
          else {
            const c = r05(Math.min(0.6, Math.max(0.01, w[1] - g.y0)));
            if (e.t !== 'f' && e.t !== 'v') { const L = r05(Math.max(0.05, w[0] - g.xa)); if (e.t === 'p') e.h = Math.min(1.5, L); else if (e.t === 'd' && !e.g && !(e.pz > 1)) e.l = Math.min(8, Math.max(0.3, L)); }
            e.c = c; v.drag = { sx: q[0], sy: q[1], etq: 'CP ' + cm(e.c) + (e.t === 'p' ? '  ·  P ' + cm(e.h) : e.t === 'd' ? '  ·  ' + m2(e.l) + ' m' : '') };
          }
          recalcular(); refrescarPanel();
        },
        fin(movio){ v.drag = null; if (movio && (e.c !== ini.c || e.h !== ini.h || e.l !== ini.l)) { historia(snap); guardar(); panel(); } pedir(); },
        cancelar(){ Object.assign(e, ini); v.drag = null; recalcular(); refrescarPanel(); }
      };
    },
    tocar(p){
      const pin = (v.pines || []).slice().reverse().find(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= b.r + 6);
      if (pin) return editarNota(pin.id);
      const ce = (v.cotasEd || []).filter(b => Math.abs(p[0] - b.x) <= 28 && Math.abs(p[1] - b.y) <= 28).sort((a, b) => Math.hypot(p[0] - a.x, p[1] - a.y) - Math.hypot(p[0] - b.x, p[1] - b.y))[0];
      if (ce) return editarCota(ce);
      if (ST.modoNota) { const w = aMundo(v, p[0], p[1]); ST.modoNota = false; barra(); return nuevaNota(k, w); }
      if (ST.modoMuro && ST.modoMuro.tipo === 'col') {
        if (k !== 'planta') return aviso('Las columnas se ponen en la planta');
        const w = iman(v, aMundo(v, p[0], p[1])); ST.modoMuro = null; barra();
        const id = uid(); cambiar(() => { ST.P.columnas.push({ id, p: w, a: 0.25, b: 0.25, ang: 0, alto: 0 }); ST.sel = { t: 'c', id }; ST.tab = 'ent'; });
        return aviso('Columna puesta: ajusta su sección y alto en Entorno');
      }
      if (ST.modoMuro && ST.modoMuro.tipo === 'viga') {
        if (k !== 'planta') return aviso('Las vigas se dibujan en la planta');
        const w = iman(v, aMundo(v, p[0], p[1]), ST.modoMuro.a);
        if (!ST.modoMuro.a) { ST.modoMuro.a = w; aviso('Ahora toca dónde termina la viga'); return pedir(); }
        const a = ST.modoMuro.a; ST.modoMuro = null; barra();
        if (len(sub(w, a)) < 0.05) { aviso('La viga es muy corta'); return pedir(); }
        const id = uid(); cambiar(() => { ST.P.vigasL.push({ id, a, b: w, w: 0.25, h: 0.40, fondo: 0 }); ST.sel = { t: 'b', id }; ST.tab = 'ent'; });
        return aviso('Viga dibujada: ajusta su sección y altura en Entorno');
      }
      if (ST.modoMuro) {
        if (k !== 'planta') return aviso('Los muros se dibujan en la planta');
        const w = iman(v, aMundo(v, p[0], p[1]), ST.modoMuro.a);
        if (!ST.modoMuro.a) { ST.modoMuro.a = w; aviso('Ahora toca dónde termina el muro'); return pedir(); }
        const a = ST.modoMuro.a; ST.modoMuro = null; barra();
        if (len(sub(w, a)) < 0.05) { aviso('El muro es muy corto'); return pedir(); }
        const id = uid(); cambiar(() => { ST.P.murosL.push({ id, a, b: w, e: 0.15, alto: 0 }); ST.sel = { t: 'w', id }; ST.tab = 'ent'; });
        return aviso('Muro dibujado: ajusta su espesor y alto en Entorno');
      }
      const ins = (v.insignias || []).find(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= b.r);
      if (ins) { const f = ST.P.fotos.filter(q => q.ref === ins.ref); if (f.length) verFoto(f[0].id); return; }
      const w = aMundo(v, p[0], p[1]);
      seleccionar(k === 'planta' ? tocarPlanta(w) : corteSel() ? null : tocarCorte(w), true);
    }
  });
}
function ptsIman(){
  const pts = []; ST.G.L.concat(ST.G.R).forEach(pl => pl.forEach(p => pts.push(p))); ST.G.els.forEach(g => g.poly && g.poly.forEach(p => pts.push(p)));
  ST.P.murosL.forEach(m => { if (!m._mov) muroPoly(ST.G, m).poly.forEach(p => pts.push(p)); });
  (ST.P.columnas || []).forEach(c => { if (c._mov) return; pts.push(c.p); colPoly(c).forEach(p => pts.push(p)); }); (ST.P.vigasL || []).forEach(q => { if (!q._mov) vlPoly(q).concat([q.a, q.b]).forEach(p => pts.push(p)); });
  if (ST.P.losa.on && !ST.P.losa._mov) losaPlanta(ST.P, ST.G, 0.05).forEach(z => z.forEach(p => pts.push(p)));
  return pts;
}
// mueve un grupo de esquinas: si alguna cae cerca de una esquina de otro objeto, encaja justo ahí
function encajeEsquinas(esq, radio){
  const pts = ptsIman(); let best = null, bd = radio;
  esq.forEach(e => pts.forEach(p => { const d = len(sub(p, e)); if (d < bd) { bd = d; best = sub(p, e); } }));
  return best;
}
function iman(v, w, a){
  const pts = ptsIman();
  let best = null, bd = 22 / v.k; pts.forEach(p => { const d = len(sub(p, w)); if (d < bd) { bd = d; best = p; } });
  if (best) return [best[0], best[1]];
  if (a) { const d = sub(w, a); if (Math.abs(d[0]) < Math.abs(d[1]) * 0.12) return [a[0], w[1]]; if (Math.abs(d[1]) < Math.abs(d[0]) * 0.12) return [w[0], a[1]]; }
  return [r05(w[0]), r05(w[1])];
}
function tocarPlanta(w){
  const G = ST.G, v = V.planta;
  for (const m of v.cortesM || []) for (let i = 0; i < m.pts.length - 1; i++) { const a = m.pts[i], b = m.pts[i + 1], ab = sub(b, a), L = len(ab) || 1, t = Math.max(0, Math.min(L, dot(sub(w, a), ab) / L)); if (len(sub(w, add(a, mul(ab, t / L)))) < 10 / v.k) { verCorte(m.id); return { t: 'k', id: m.id }; } }
  for (const b of v.vigas) if (b.q.some(z => enPoli(w, z))) return { t: 'v', id: b.id };
  for (const c of v.cols || []) if (enPoli(w, c.poly)) return { t: 'c', id: c.id };
  for (const b of v.vigasL || []) if (enPoli(w, b.poly)) return { t: 'b', id: b.id };
  for (const g of G.els) if (g.poly && enPoli(w, g.poly)) return { t: 'e', id: g.id };
  for (const m of v.murosL || []) if (enPoli(w, m.poly)) return { t: 'w', id: m.id };
  const n = rot(G.dEnd), a = sub(G.pEnd, mul(n, G.hw)), b = add(G.pEnd, mul(n, G.hw));
  if (enPoli(w, [a, b, add(b, mul(G.dEnd, 0.45)), add(a, mul(G.dEnd, 0.45))])) return { t: 'e', id: G.els[G.els.length - 1].id };
  if (v.losa && v.losa.some(z => enPoli(w, z))) return { t: 'l' };
  return null;
}
function tocarCorte(w){
  const G = ST.G, U = ST.U, v = V.corte, tol = 6 / v.k;
  for (const b of v.vigas) { const r = b.r; if (w[0] >= r[0] - tol && w[0] <= r[2] + tol && w[1] >= r[1] - tol && w[1] <= r[3] + tol) return { t: 'v', id: b.id }; }
  if (v.losa) { const r = v.losa; if (w[0] >= r[0] && w[0] <= r[2] && w[1] >= r[1] - tol && w[1] <= r[3] + tol) return { t: 'l' }; }
  for (const g of G.els) {
    if (g.t === 'f') { if (Math.abs(w[0] - g.xr) < 0.12 + tol && w[1] > g.y0 - tol && w[1] < g.y1 + 0.15) return { t: 'e', id: g.id }; continue; }
    const bajo = Math.min(U ? U.f(g.xa) : g.y1 - 0.25, g.y0) - 0.05;
    if (w[0] >= g.xr - tol && w[0] <= g.xb + tol && w[1] >= bajo && w[1] <= g.y1 + 0.18) return { t: 'e', id: g.id };
  }
  return null;
}
function preparar3D(){
  const v = V.d3;
  gestos(v.cv, {
    mover(dx, dy, n){
      if (!v.cam) return; const c = v.cam;
      if (n === 1) { c.yaw -= dx * 0.008; c.pitch = Math.max(-0.15, Math.min(1.5, c.pitch + dy * 0.007)); }
      else { const s = c.dist * 0.0016, r = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)]; c.tgt = v3.add(c.tgt, v3.add(v3.mul(r, -dx * s), [0, dy * s, 0])); }
      pedir();
    },
    zoom(f){ if (v.cam) { v.cam.dist = Math.max(1, Math.min(200, v.cam.dist / f)); pedir(); } },
    doble(){ v.cam = camaraInicial(); pedir(); },
    agarrar(p){
      if (!v.cam) return null;
      const rayoY = y => z => { const c = v.cam, eye = v3.add(c.tgt, v3.mul([Math.cos(c.pitch) * Math.sin(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch) * Math.cos(c.yaw)], c.dist));
        const f = v3.nor(v3.sub(c.tgt, eye)), r = v3.nor(v3.cr(f, [0, 1, 0])), up = v3.cr(r, f), Fo = (v.h / 2) / Math.tan(0.38);
        const d = v3.nor(v3.add(f, v3.add(v3.mul(r, (z[0] - v.w / 2) / Fo), v3.mul(up, -(z[1] - v.h / 2) / Fo))));
        if (Math.abs(d[1]) < 1e-4) return null; const t = (y - eye[1]) / d[1]; if (t <= 0) return null; const q = v3.add(eye, v3.mul(d, t)); return [q[0], -q[2]]; };
      const mh = (V.d3man || []).filter(b => Math.hypot(p[0] - b.x, p[1] - b.y) <= 26).sort((a, b) => Math.hypot(p[0] - a.x, p[1] - a.y) - Math.hypot(p[0] - b.x, p[1] - b.y))[0];
      if (mh) { const g = agarrarManija(mh, rayoY(mh.h3), p); if (g) return { mover: z => g.mover(z, v), fin: m => g.fin(m, v), cancelar: () => g.cancelar(v) }; }
      const s = ST.sel; if (!s || !['c', 'b', 'w'].includes(s.t)) return null;
      const hs = V.d3hits || []; let toca = false; for (let i = hs.length - 1; i >= 0; i--) if (enPoli(p, hs[i].q)) { toca = hs[i].ref.t === s.t && hs[i].ref.id === s.id; break; }
      if (!toca) return null;
      const L = s.t === 'c' ? ST.P.columnas : s.t === 'b' ? ST.P.vigasL : ST.P.murosL, o = L.find(q => q.id === s.id); if (!o) return null;
      const y = s.t === 'b' ? fondoVL(ST.P, ST.G, o) + o.h / 2 : ST.P.n0 + (s.t === 'c' ? altoCol(ST.P, ST.G, o) : altoMuro(ST.P, ST.G, o)) / 2;
      const rayo = z => { const c = v.cam, eye = v3.add(c.tgt, v3.mul([Math.cos(c.pitch) * Math.sin(c.yaw), Math.sin(c.pitch), Math.cos(c.pitch) * Math.cos(c.yaw)], c.dist));
        const f = v3.nor(v3.sub(c.tgt, eye)), r = v3.nor(v3.cr(f, [0, 1, 0])), up = v3.cr(r, f), Fo = (v.h / 2) / Math.tan(0.38);
        const d = v3.nor(v3.add(f, v3.add(v3.mul(r, (z[0] - v.w / 2) / Fo), v3.mul(up, -(z[1] - v.h / 2) / Fo))));
        if (Math.abs(d[1]) < 1e-4) return null; const t = (y - eye[1]) / d[1]; if (t <= 0) return null; const q = v3.add(eye, v3.mul(d, t)); return [q[0], -q[2]]; };
      const w0 = rayo(p); if (!w0) return null;
      const snap = foto(), ini = JSON.parse(JSON.stringify(o));
      return {
        mover(z){ const w = rayo(z); if (!w) return; const dd = [r05(w[0] - w0[0]), r05(w[1] - w0[1])];
          if (s.t === 'c') o.p = add(ini.p, dd); else { o.a = add(ini.a, dd); o.b = add(ini.b, dd); }
          v.drag = { sx: z[0], sy: z[1], etq: 'Moviendo ' + m2(len(dd)) + ' m' }; ST.ver++; pedir(); },
        fin(movio){ v.drag = null; if (movio) { historia(snap); guardar(); panel(); } else Object.assign(o, ini); ST.ver++; pedir(); },
        cancelar(){ Object.assign(o, ini); v.drag = null; ST.ver++; pedir(); }
      };
    },
    tocar(p){ if (ST.modoNota) return aviso('Pon la nota tocando en la planta o en el corte'); const hs = V.d3hits || []; for (let i = hs.length - 1; i >= 0; i--) if (enPoli(p, hs[i].q)) { const r = hs[i].ref; seleccionar(r.t === 'm' ? null : r, true); ST.pad3 = r.t === 'l' || r.t === 'v'; return pedir(); } seleccionar(null); }
  });
}

/* ===================== INTERFAZ ===================== */
const ICO = {
  gal: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  planta: '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M4 7h16M4 11h16M4 15h16M12 21V8"/><path d="m10 10 2-2 2 2"/>',
  corte: '<path d="M3 21h4v-4h4v-4h4V9h4V5h2"/><path d="M3 21 21 7"/>',
  d3: '<path d="M12 3 20 7.5v9L12 21 4 16.5v-9z"/><path d="M12 12 20 7.5M12 12v9M12 12 4 7.5"/>',
  todo: '<rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><rect x="3" y="13" width="18" height="7" rx="1"/>',
  des: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  reh: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  foto: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pdf: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
  m3d: '<path d="M12 3 20 7.5v9L12 21 4 16.5v-9z"/><path d="M12 12v9M12 12l8-4.5M12 12 4 7.5"/><path d="M16 2h5v5"/>',
  muro: '<path d="M3 8h18v8H3z"/><path d="M3 12h18M9 8v4M15 12v4"/>',
  nota: '<path d="M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z"/><path d="M10 10h4M12 8v4"/>',
  nueva: '<path d="M12 5v14M5 12h14"/>',
  abrir: '<path d="M4 5h6l2 2h8v12H4z"/><path d="M12 11v5M9.5 13.5 12 11l2.5 2.5"/>'
};
const svg = k => `<svg viewBox="0 0 24 24">${ICO[k]}</svg>`;
function barra(el){
  if (el) ST.tools = el; const t = ST.tools; if (!t || !ST.visible) return;
  const CORTO_E = { nueva: 'Nueva', abrir: 'Abrir', gal: 'Escaleras', planta: 'Planta', corte: 'Corte', d3: '3D', todo: 'Todo', des: 'Deshacer', reh: 'Rehacer', fit: 'Encajar', muro: 'Muro', nota: 'Nota', foto: 'Foto', pdf: 'Informe', m3d: 'A 3D' };
  const B = (id, nom, on, dis) => `<button class="tool${on ? ' on' : ''}" data-et="${id}" data-tip="${nom}" aria-label="${nom}"${dis ? ' disabled' : ''}><span class="ic">${svg(id)}</span><small>${CORTO_E[id] || ''}</small></button>`, sep = '<div class="sep"></div>';
  // en la galería: accesos para empezar (la barra no queda vacía)
  if (!ST.P) {
    t.innerHTML = B('abrir', 'Abrir copia .json');
    t.querySelector('[data-et="abrir"]').onclick = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = () => i.files[0] && importar(i.files[0]); i.click(); };
    return;
  }
  t.innerHTML = B('gal', 'Mis escaleras') + sep + B('planta', 'Solo planta', ST.vista === 'planta') + B('corte', 'Solo corte', ST.vista === 'corte') + B('d3', 'Solo 3D', ST.vista === 'd3') + B('todo', 'Planta, corte y 3D juntos', ST.vista === 'todo') + sep +
    B('des', 'Deshacer', false, !ST.hist.length) + B('reh', 'Rehacer', false, !ST.redo.length) + B('fit', 'Encajar los dibujos') + sep + B('muro', 'Dibujar un muro en la planta', !!ST.modoMuro && !ST.modoMuro.tipo) + B('nota', 'Nota con descripción y foto: toca un punto de la planta o el corte', ST.modoNota) + B('foto', 'Tomar foto') + B('pdf', 'Informe PDF, imagen o CAD') + (window.ArkiPro && window.ArkiPro.aModelo3D ? B('m3d', 'Pasar la escalera al Modelo 3D') : '');
  t.querySelectorAll('[data-et]').forEach(b => b.onclick = () => {
    const k = b.dataset.et;
    if (k === 'gal') return cerrarEscalera();
    if (['planta', 'corte', 'd3', 'todo'].includes(k)) { ST.vista = k; ST.root.querySelector('.ev').dataset.v = k; marcarVistas(); try { localStorage.setItem('arkipro-esc-vista', k); } catch (e) {} barra(); return setTimeout(encajarTodo, 30); }
    if (k === 'des') return deshacer(); if (k === 'reh') return rehacer(); if (k === 'fit') return encajarTodo();
    if (k === 'foto') return ST.root.querySelector('#efCam').click();
    if (k === 'muro') { ST.tab = 'ent'; return clicPanel({ target: { closest: s => s === '[data-acc]' ? { dataset: { acc: 'muro' } } : null } }); }
    if (k === 'nota') { ST.modoNota = !ST.modoNota; barra(); if (ST.modoNota) aviso('Toca el punto de la planta o del corte donde va la nota'); return; }
    if (k === 'pdf') return exportar();
    if (k === 'm3d') return aModelo3D();
  });
}
function marcarVistas(){ ST.root.querySelectorAll('.vw').forEach(w => w.classList.toggle('on', ST.vista === 'todo' || w.dataset.t === ST.vista)); pedir(); }

const CSS = `
#vEscalera{position:absolute;inset:0;display:none;background:#DDE1DD;color:var(--ink)}
#vEscalera.on{display:block}
#vEscalera input,#vEscalera select,#vEscalera textarea{-webkit-user-select:text;user-select:text}
.eg{position:absolute;inset:0;overflow:auto;padding:22px 22px 40px;background:var(--ui);color:var(--tx)}
.eg h2{margin:0 0 2px;font-size:21px;letter-spacing:-.01em}
.eg .sub{margin:0 0 18px;color:var(--tx2);max-width:640px}
.eg-lista{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:14px}
.eg-c{position:relative;background:var(--ui2);border:1px solid var(--line);border-radius:14px;overflow:hidden;text-align:left;color:var(--tx)}
.eg-c canvas{display:block;width:100%;height:150px;background:#F7F8F5}
.eg-c .i{padding:10px 12px 12px}.eg-c b{display:block;font-size:14.5px}.eg-c span{font-size:12px;color:var(--tx2)}
.eg-c .x{position:absolute;top:8px;right:8px;width:32px;height:32px;border-radius:9px;background:rgba(29,34,38,.75);color:#fff;font-size:19px;line-height:1}
.eg-c .x.mas{font-size:20px;letter-spacing:1px;padding-bottom:6px}
.eg-c .tagc{display:inline-flex;gap:5px;align-items:center;margin-top:6px;padding:3px 8px;border-radius:99px;background:rgba(70,90,255,.14);color:#A9B2FF;font-size:11.5px}
.eg-c .tagc.nv{background:rgba(138,207,0,.16);color:#B5E35A}
.eg-rec h3{margin:6px 0 10px;font-size:16px}.eg-rec{margin-bottom:22px;padding:14px;border-radius:14px;background:rgba(70,90,255,.08);border:1px solid rgba(70,90,255,.35)}
.eg-menu{display:flex;flex-direction:column;gap:6px;margin-top:6px}.eg-menu button{text-align:left;padding:12px 14px;border-radius:10px;background:var(--ui2);border:1px solid var(--line);color:var(--tx);font-size:14px}.eg-menu button small{display:block;color:var(--tx3);font-size:12px;margin-top:2px}.eg-menu .peligro{color:#FF8A80}
.eq-lista{display:flex;flex-direction:column;gap:6px;max-height:40vh;overflow:auto;margin:8px 0}
.dlgm .eq-per input{width:22px;height:22px;min-width:0;padding:0;flex:none;accent-color:#162EEA;box-shadow:none;border:0}.dlgm .eq-per>span:last-child{flex:1;text-align:left}.dlgm .eq-per{justify-content:flex-start;margin:0;padding:8px 10px;border-radius:10px;background:var(--ui2);border:1px solid var(--line)}.eq-per small{display:block;color:var(--tx3);font-size:11.5px}
.eq-av{width:32px;height:32px;border-radius:50%;background:#162EEA;color:#fff;display:grid;place-items:center;font-weight:700;flex:none}
.eq-otro{display:flex;flex-direction:column;gap:6px;margin-top:10px;font-size:13px;color:var(--tx2)}.dlgm .eq-otro input{width:100%;box-sizing:border-box;text-align:left;height:44px;border-radius:10px;border:1px solid var(--line);background:var(--ui2);color:var(--tx);padding:0 12px;font-size:15px}
.eg-n{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:212px;border:2px dashed rgba(70,90,255,.55);background:rgba(70,90,255,.06)}
.eg-n i{width:46px;height:46px;border-radius:50%;background:#162EEA;color:#fff;font-style:normal;font-size:28px;display:grid;place-items:center;font-weight:700}
.eg-n b{font-size:15px}
.eg-of{margin-top:22px;font-size:12.5px;color:var(--tx3);display:flex;gap:8px;align-items:center}
.eg-of i{width:8px;height:8px;border-radius:50%;background:#8ACF00}
.ee{position:absolute;inset:0;display:grid;grid-template-columns:minmax(0,1fr) 340px}
.ev{position:relative;display:grid;gap:6px;padding:6px;min-width:0;min-height:0;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.ev[data-v="todo"]{grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr) minmax(0,1fr)}
.ev[data-v="todo"] .vw[data-t="corte"]{grid-column:1/-1}
.vw{position:relative;background:#fff;border-radius:10px;overflow:hidden;min-height:0;display:none}
.vw.on{display:block}
.vw canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;display:block}
.vw .vt{position:absolute;left:10px;top:7px;font-size:11px;font-weight:800;letter-spacing:.08em;color:#5B646B;pointer-events:none;background:rgba(255,255,255,.8);padding:2px 6px;border-radius:5px}
.vw .vx{position:absolute;right:7px;top:6px;display:flex;gap:4px}
.vw .vx button{height:28px;padding:0 10px;border-radius:7px;background:rgba(29,34,38,.07);font-size:12px;font-weight:650;color:#1D2226}
.vw .vx button.on{background:#1D2226;color:#fff}
.pad3{position:absolute;right:8px;bottom:8px;background:rgba(29,34,38,.92);color:#fff;border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;align-items:center;gap:6px;box-shadow:0 6px 20px rgba(0,0,0,.25)}
.pad3.oculto{display:none}
.pad3 b{font-size:12px;letter-spacing:.04em}
.pad3 .pg{display:grid;grid-template-columns:repeat(3,44px);grid-template-rows:repeat(3,40px);gap:4px;align-items:center;justify-items:center}
.pad3 .pg button{width:44px;height:40px;border-radius:9px;background:#162EEA;color:#fff;font-size:18px;font-weight:800}
.pad3 .pg small{font-size:10.5px;text-align:center;line-height:1.15;color:#cfd6da}
.pad3p{display:flex;gap:3px}.pad3p button{height:26px;padding:0 7px;border-radius:6px;background:rgba(255,255,255,.12);color:#fff;font-size:11.5px;font-weight:700}.pad3p button.on{background:#fff;color:#1D2226}
.ep{background:var(--ui2);color:var(--tx);border-left:1px solid var(--line);display:flex;flex-direction:column;min-height:0;min-width:0}
.ep-tabs{display:flex;gap:3px;padding:8px;border-bottom:1px solid var(--line);flex-shrink:0}
.ep-tabs button{flex:1;height:34px;border-radius:9px;font-size:12px;padding:0 2px;font-weight:700;color:var(--tx2)}
.ep-tabs button.on{background:#162EEA;color:#fff}
.ep-c{flex:1;overflow-y:auto;padding:12px 12px 40px;overscroll-behavior:contain}
.ep h4{margin:16px 0 8px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--tx3);display:flex;justify-content:space-between;align-items:center}
.ep h4:first-child{margin-top:2px}
.ep-g{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ep-g.t3{grid-template-columns:1fr 1fr 1fr}
.ep label.f{display:flex;flex-direction:column;gap:3px;font-size:11.5px;color:var(--tx2);min-width:0}
.ep input[type=text],.ep input:not([type]),.ep select,.ep textarea{width:100%;height:38px;background:var(--ui);border:1px solid var(--line);border-radius:9px;padding:0 9px;color:var(--tx);font-size:15px;font-weight:650;outline:none}
.ep input[inputmode=decimal]{text-align:right}
.ep textarea{height:90px;padding:8px 9px;font-weight:500;font-size:14px;resize:vertical}
.ep input:focus,.ep select:focus,.ep textarea:focus{border-color:#162EEA;box-shadow:0 0 0 2px rgba(70,90,255,.25)}
.ep input.mal{border-color:#ff8a7a}
.ep .res{margin-top:10px;padding:10px 12px;border-radius:11px;background:var(--ui);font-size:13px;line-height:1.5}
.ep .res b{color:#8C98FF}
.ep-tab{width:100%;border-collapse:separate;border-spacing:0 4px;margin-top:4px}
.ep-tab th{font-size:11px;color:var(--tx3);font-weight:700;text-align:left;padding:0 3px}
.ep-tab td{padding:0 2px;vertical-align:middle}
.ep-tab tr.fila td:first-child{border-radius:9px 0 0 9px}.ep-tab tr.fila td:last-child{border-radius:0 9px 9px 0}
.ep-tab tr.fila td{background:var(--ui);height:44px}
.ep-tab tr.fila.sel td{background:rgba(70,90,255,.2)}
.ep-tab tr.fila.mal .nn{color:#ff8a7a}
.ep-tab .nn{width:34px;text-align:center;font-weight:800;font-size:13px;cursor:pointer}
.ep-tab .tp{font-size:12px;color:var(--tx2);cursor:pointer;width:58px;line-height:1.15}
.ep-tab input{height:34px!important;font-size:15px!important;padding:0 6px!important}
.ep-tab select{height:34px!important;font-size:12.5px!important;padding:0 4px!important}
.ep-tab .xx{width:28px;height:30px;border-radius:7px;color:var(--tx3);font-size:18px}
.ep-tab .sub td{background:transparent!important;height:auto;padding-bottom:4px}
.ep-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.ep-b{height:38px;padding:0 12px;border-radius:9px;border:1px solid var(--line);font-weight:700;font-size:13px;color:var(--tx);background:var(--ui3)}
.ep-b.pri{background:#162EEA;color:#fff;border-color:transparent}
.ep-b.full{width:100%;margin-top:8px}
.ep-b.peligro{color:#ff8a7a}
.ep .obs{margin:6px 0 0;padding:0;list-style:none;font-size:12.5px;line-height:1.45}
.ep .obs li{padding:7px 10px;border-radius:9px;margin-bottom:5px;background:var(--ui)}
.ep .obs li.alerta{box-shadow:inset 3px 0 0 #F2B33D}.ep .obs li.info{box-shadow:inset 3px 0 0 #6666FF}.ep .obs li.ok{box-shadow:inset 3px 0 0 #8ACF00}
.ep .tar{background:var(--ui);border-radius:11px;padding:10px;margin-bottom:8px;border:1px solid transparent}
.ep .tar.sel{border-color:#162EEA}
.ep .tar .cab{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-weight:800;font-size:13.5px}
.ep .chk{display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:650;color:var(--tx)}
.ep .chk input{width:20px;height:20px;accent-color:#162EEA}
.ep .nota{font-size:12px;color:var(--tx3);margin:6px 0 0;line-height:1.4}
.tiposEsc{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin:4px 0 8px}
.tiposEsc button{display:flex;flex-direction:column;align-items:center;gap:2px;padding:6px 4px;border-radius:10px;background:var(--ui2);color:var(--tx2);font-size:12px;font-weight:700;line-height:1.15;text-align:center}
.tiposEsc button.on{background:#162EEA;color:#fff}
.ep .seg2{display:flex;gap:3px;padding:3px;border-radius:9px;background:var(--ui)}
.ep .seg2 button{flex:1;height:32px;border-radius:7px;font-size:12.5px;font-weight:700;color:var(--tx2)}
.ep .seg2 button.on{background:#162EEA;color:#fff}
.ef-g{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
.ef-g button{position:relative;aspect-ratio:4/3;border-radius:10px;overflow:hidden;background:#000 center/cover no-repeat}
.ef-g button span{position:absolute;left:0;right:0;bottom:0;padding:14px 7px 5px;font-size:11px;font-weight:700;color:#fff;background:linear-gradient(transparent,rgba(0,0,0,.75));text-align:left}
.ef-ver{position:fixed;inset:0;z-index:85;background:rgba(8,10,12,.94);display:grid;grid-template-columns:1fr 320px}
.ef-ver .im{display:grid;place-items:center;padding:16px;min-width:0;min-height:0}
.ef-ver img{max-width:100%;max-height:100%;object-fit:contain;border-radius:6px}
.ef-ver .lat{background:var(--ui);color:var(--tx);padding:18px;display:flex;flex-direction:column;gap:10px;overflow-y:auto}
@media (max-width:900px){.ee{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr) 44%}.ep{border-left:0;border-top:1px solid var(--line)}.ef-ver{grid-template-columns:1fr;grid-template-rows:1fr auto}}
`;

function montar(root){
  ST.root = root;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  root.innerHTML = `
  <div class="eg" id="eGal">
    <h2>Levantamiento de escaleras</h2>
    <p class="sub">Mide en obra paso por paso: la planta, el corte y el 3D se dibujan solos con las mismas medidas. Agrega muros, vigas, losa, baranda y fotos. Funciona sin internet y se respalda en tu nube.</p>
    <div id="eRec"></div>
    <div id="eNube"></div>
    <div class="eg-lista" id="eLista"></div>
    <div class="eg-of"><i></i><span>Funciona sin conexión. Cada escalera se guarda en este equipo y, al salir de ella con internet, también en tu nube.</span></div>
  </div>
  <div class="ee oculto" id="eEd">
    <div class="ev" data-v="todo">
      <div class="vw on" data-t="planta"><canvas id="cvPlanta"></canvas><span class="vt">PLANTA</span></div>
      <div class="vw on" data-t="d3"><canvas id="cv3d"></canvas><span class="vt">3D</span><div class="vx"><button id="b3Muros" class="on">Muros</button></div>
        <div class="pad3 oculto" id="pad3"><button id="pad3x" aria-label="Cerrar" style="position:absolute;top:4px;right:6px;width:28px;height:28px;border-radius:7px;color:#fff;font-size:18px;line-height:1">×</button><b id="pad3t" style="padding-right:22px">Techo</b><div class="pg"><span></span><button data-m="arr" aria-label="Subir">▲</button><span></span><button data-m="atr" aria-label="Hacia el arranque">◀</button><small id="pad3l"></small><button data-m="ade" aria-label="Hacia la llegada">▶</button><span></span><button data-m="aba" aria-label="Bajar">▼</button><span></span></div><div class="pad3p"><button data-p="1">1 cm</button><button data-p="5" class="on">5 cm</button><button data-p="25">25 cm</button></div></div></div>
      <div class="vw on" data-t="corte"><canvas id="cvCorte"></canvas><span class="vt">CORTE</span><div class="vx"><span id="vxCortes" style="display:flex;gap:4px;margin-right:6px"></span><button data-lc="izq">Ver muro izq.</button><button data-lc="der">Ver muro der.</button></div></div>
    </div>
    <aside class="ep">
      <div class="ep-tabs" id="eTabs"><button data-tab="med">Medidas</button><button data-tab="ent">Entorno</button><button data-tab="not">Notas</button><button data-tab="fot">Fotos</button><button data-tab="dat">Datos</button></div>
      <div class="ep-c" id="ePanel"></div>
    </aside>
  </div>
  <input type="file" id="efCam" accept="image/*" capture="environment" hidden>
  <input type="file" id="efGal" accept="image/*" multiple hidden>`;
  V.planta = { cv: root.querySelector('#cvPlanta'), tipo: 'planta', auto: true, k: 100, ox: 0, oy: 0, insignias: [], vigas: [], muros: [] };
  V.corte = { cv: root.querySelector('#cvCorte'), tipo: 'corte', auto: true, k: 100, ox: 0, oy: 0, insignias: [], vigas: [] };
  V.d3 = { cv: root.querySelector('#cv3d'), auto: true, muros: true };
  preparar2D('planta'); preparar2D('corte'); preparar3D();
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => pedir()); root.querySelectorAll('.vw').forEach(w => ro.observe(w)); }
  addEventListener('resize', pedir);
  root.querySelector('#eTabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (!b) return; ST.tab = b.dataset.tab; panel(); };
  root.querySelector('#pad3x').onclick = () => { ST.pad3 = false; pedir(); };
  let paso3 = 0.05;
  root.querySelectorAll('#pad3 [data-p]').forEach(b => b.onclick = () => { paso3 = +b.dataset.p / 100; root.querySelectorAll('#pad3 [data-p]').forEach(q => q.classList.toggle('on', q === b)); });
  root.querySelectorAll('#pad3 [data-m]').forEach(b => b.onclick = () => { const mv = objMovible(); if (!mv) return; const o = mv.o, d = b.dataset.m;
    cambiar(() => { if (d === 'arr') o.fondo = r05(o.fondo + paso3); else if (d === 'aba') o.fondo = r05(o.fondo - paso3); else { const k = d === 'ade' ? 1 : -1; if (mv.t === 'l') { const ra = rangoLosa(ST.P, ST.G); moverRango(ST.P, ST.G, k * paso3); seguirRect(ST.P, ST.G, ra); } else o.x = r05(o.x + k * paso3); } }, { panel: false }); });
  root.querySelector('#b3Muros').onclick = e => { V.d3.muros = !V.d3.muros; e.currentTarget.classList.toggle('on', V.d3.muros); pedir(); };
  root.querySelectorAll('[data-lc]').forEach(b => b.onclick = () => cambiar(() => { ST.P.ladoCorte = b.dataset.lc; }));
  root.querySelector('#efCam').onchange = e => { agregarFotos([...e.target.files]); e.target.value = ''; };
  root.querySelector('#efGal').onchange = e => { agregarFotos([...e.target.files]); e.target.value = ''; };
  const pc = root.querySelector('#ePanel');
  pc.addEventListener('focusin', e => { if (e.target.matches('[data-b]')) ST.snap = foto(); });
  pc.addEventListener('input', e => { if (e.target.matches('[data-b]')) aplicar(e.target, false); });
  pc.addEventListener('change', e => { if (e.target.matches('[data-b]')) aplicar(e.target, true); });
  pc.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input[data-b]')) { const ins = [...pc.querySelectorAll('input[data-b]:not([type=checkbox])')], i = ins.indexOf(e.target); (ins[i + 1] || e.target).focus(); if (ins[i + 1]) ins[i + 1].select(); } });
  pc.addEventListener('click', clicPanel);
  try { const v = localStorage.getItem('arkipro-esc-vista'); if (['planta', 'corte', 'd3', 'todo'].includes(v)) ST.vista = v; } catch (e) {}
}

/* ---------- galería ---------- */
async function galeria(){
  const g = ST.root.querySelector('#eGal'), ed = ST.root.querySelector('#eEd');
  g.classList.remove('oculto'); ed.classList.add('oculto');
  titulo('Mis escaleras');
  try { ST.lista = (await BD.todas()).map(normalizar).sort((a, b) => b.mod - a.mod); } catch (e) { ST.lista = []; aviso('No se pudo leer las escaleras guardadas'); }
  const L = ST.root.querySelector('#eLista');
  L.innerHTML = `<button class="eg-c eg-n" id="eNueva"><i>+</i><b>Nueva escalera</b><span>Recta, L, U, curva o caracol</span></button>` +
    ST.lista.map(P => { const r = resumen(P, geo(P)); return `<div class="eg-c" data-abrir="${P.id}" role="button" tabindex="0"><canvas data-min="${P.id}"></canvas><div class="i"><b>${escH(P.nombre)}</b><span>${r.nCP} contrapasos · ${m2(r.alto)} m de alto · ${P.fotos.length} foto${P.fotos.length === 1 ? '' : 's'}<br>${new Date(P.mod).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })}${P.datos.lugar ? ' · ' + escH(P.datos.lugar) : ''}</span>${Comp.etiqueta(P)}</div><button class="x mas" data-menu="${P.id}" aria-label="Opciones">⋯</button></div>`; }).join('');
  L.querySelector('#eNueva').onclick = asistente;
  L.querySelectorAll('[data-abrir]').forEach(c => c.onclick = e => { if (e.target.closest('[data-menu]')) return; Comp.abrirEsc(ST.lista.find(p => p.id === c.dataset.abrir)); });
  L.querySelectorAll('[data-menu]').forEach(b => b.onclick = e => { e.stopPropagation(); menuEscalera(ST.lista.find(p => p.id === b.dataset.menu)); });
  Comp.pintarRecibidas(); NubeEsc.pintar();
  requestAnimationFrame(() => L.querySelectorAll('[data-min]').forEach(cv => miniatura(cv, ST.lista.find(p => p.id === cv.dataset.min))));
  barra();
}
async function borrarLocal(P){
  for (const f of P.fotos.concat((P.notas || []).filter(q => q.foto).map(q => ({ id: q.foto })))) { try { await BD.quitarFoto(f.id); } catch (e) {} }
  await BD.quitar(P.id);
}
function menuEscalera(P){
  if (!P) return;
  const rec = Comp.esRecibida(P);
  dialogo(`<h3>${escH(P.nombre)}</h3><div class="eg-menu">
    ${rec ? `<button data-o="info">Compartida por ${escH(Comp.corto(P.comp.dueno))}<small>${escH(P.comp.dueno)} · solo quien la creó elige con quién compartirla</small></button>`
      : `<button data-o="comp">${P.comp ? 'Compartir con… (cambiar personas)' : 'Compartir con…'}<small>${P.comp ? 'Ahora: ' + escH(Comp.para(P)) : 'Otra persona con cuenta RAIKI la verá y podrá editarla'}</small></button>`}
    ${P.comp && !rec ? '<button data-o="dejar">Dejar de compartir</button>' : ''}
    <button data-o="dup">Duplicar</button>
    <button data-o="bor" class="peligro">${rec ? 'Quitar de mis escaleras' : 'Borrar'}</button></div>
    <div class="fila"><button class="btn" data-o="x">Cerrar</button></div>`, (v, fin) => {
    v.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
      const o = b.dataset.o; if (o === 'info') return; fin();
      if (o === 'comp') Comp.compartirCon(P);
      else if (o === 'dejar') Comp.dejar(P);
      else if (o === 'dup') { const C = normalizar(JSON.parse(JSON.stringify(P))); delete C.comp; C.id = 'E' + Date.now().toString(36) + uid().slice(0, 3); C.nombre = P.nombre + ' (copia)'; C.fotos = []; C.notas.forEach(q => { q.foto = null; q.th = null; }); C.creado = C.mod = Date.now(); await BD.poner(C); aviso('Copia creada (sin fotos)'); galeria(); }
      else if (o === 'bor') {
        if (!confirm(rec ? `¿Quitar «${P.nombre}» de tus escaleras?\nDejarás de recibir sus cambios.` : `¿Borrar «${P.nombre}» y sus ${P.fotos.length} fotos de esta tableta${NubeEsc.en(P.id) ? ' y de tu nube' : ''}?${P.comp ? '\nTambién dejará de estar compartida.' : ''}\nNo se puede deshacer.`)) return;
        await Comp.alBorrar(P); if (!rec) await NubeEsc.quitar(P.id); await borrarLocal(P); galeria();
      }
    });
  });
}

/* ---------- compartir con otras cuentas RAIKI ---------- */
const Comp = (() => {
  const A = () => window.OxenAuth, BK = 'escaleras', K_FILAS = 'arkipro-esc-compartidas';
  const yo = () => (((A() && A().sesion()) || {}).email || '').toLowerCase();
  const leerLS = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  let filas = leerLS(K_FILAS) || [], companeros = null;
  const corto = c => { const n = String(c || '').split('@')[0].replace(/[._-]+/g, ' ').trim(); return n ? n[0].toUpperCase() + n.slice(1) : c; };
  const hace = f => { const x = (Date.now() - new Date(f)) / 1000; if (x < 90) return 'hace un momento'; if (x < 3600) return 'hace ' + Math.round(x / 60) + ' min'; if (x < 86400) return 'hace ' + Math.round(x / 3600) + ' h'; return new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }); };
  const huellaTxt = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + t.length.toString(36); };
  const huella = P => { const { mod, comp, nube, ...r } = P; return huellaTxt(JSON.stringify(r)); };
  const idLocal = (dueno, esc) => dueno === yo() ? esc : 'C' + huellaTxt(dueno) + '_' + esc;
  const fila = c => c && filas.find(f => f.dueno === c.dueno && f.esc_id === c.esc);
  const esRecibida = P => !!(P && P.comp && P.comp.dueno !== yo());
  const para = P => { const f = fila(P.comp); return f ? f.para.map(corto).join(', ') : ''; };
  const conSesion = () => !!(A() && A().sesion());
  const errRed = e => e && (e.red || /Failed to fetch|NetworkError|network/i.test(String(e.message || e)));

  async function refrescar(){
    if (!conSesion()) return;
    try { filas = (await A().tabla('esc_compartidos?select=*&order=actualizado.desc')) || []; localStorage.setItem(K_FILAS, JSON.stringify(filas)); } catch (e) {}
  }
  // paquete: la escalera con sus fotos dentro (como la copia de respaldo)
  async function paquete(P){
    const Q = JSON.parse(JSON.stringify(P)); delete Q.comp;
    for (const f of Q.fotos) { try { const r = await BD.foto(f.id); if (r) f.data = r.data; } catch (e) {} }
    for (const q of Q.notas || []) { if (q.foto) { try { const r = await BD.foto(q.foto); if (r) q.fotoData = r.data; } catch (e) {} } }
    return new Blob([JSON.stringify({ arkiproEscalera: 1, P: Q })], { type: 'application/json' });
  }
  const ruta = (dueno, esc, v) => `${dueno}/${esc}/${v}/escalera.json`;
  const subir = async (dueno, esc, v, P) => A().subirArchivo(ruta(dueno, esc, v), await paquete(P), 'application/json', BK);
  const borrarVersion = (dueno, esc, v) => v && A().borrarArchivos([ruta(dueno, esc, v)], BK).catch(() => {});
  async function bajar(f){
    const blob = await A().bajarArchivo(ruta(f.dueno, f.esc_id, f.version), BK);
    const o = JSON.parse(await blob.text()), P = normalizar(o.P || o);
    P.id = idLocal(f.dueno, f.esc_id); P.nombre = f.nombre || P.nombre; P.mod = Date.now();
    const viejo = (await BD.todas()).find(x => x.id === P.id);
    if (viejo) for (const ft of viejo.fotos.concat((viejo.notas || []).filter(q => q.foto).map(q => ({ id: q.foto })))) { try { await BD.quitarFoto(ft.id); } catch (e) {} }
    for (const ft of P.fotos) { if (ft.data) { await BD.ponerFoto({ id: ft.id, pid: P.id, data: ft.data }); delete ft.data; } }
    for (const q of P.notas) { if (q.fotoData) { await BD.ponerFoto({ id: q.foto, pid: P.id, data: q.fotoData }); delete q.fotoData; } }
    P.comp = { dueno: f.dueno, esc: f.esc_id, version: f.version };
    P.comp.hash = huella(P);
    await BD.poner(P);
    return P;
  }

  const subiendo = new Set();
  async function publicar(P, silencio){
    const c = P.comp; if (!c || subiendo.has(P.id)) return false;
    const h = huella(P); if (h === c.hash) return true;
    subiendo.add(P.id);
    try {
      const v = Date.now().toString(36);
      await subir(c.dueno, c.esc, v, P);
      let res = await A().rpc('esc_publicar', { p_dueno: c.dueno, p_esc: c.esc, p_nombre: c.dueno === yo() ? P.nombre : '', p_version: v, p_base: c.version, p_forzar: false });
      if (res && res.conflicto) {
        if (silencio) { borrarVersion(c.dueno, c.esc, v); return false; }
        const el = await preguntarConflicto(P, res);
        if (el === 'mia') res = await A().rpc('esc_publicar', { p_dueno: c.dueno, p_esc: c.esc, p_nombre: '', p_version: v, p_base: null, p_forzar: true });
        else {
          borrarVersion(c.dueno, c.esc, v);
          if (el === 'copia') { const C = JSON.parse(JSON.stringify(P)); delete C.comp; C.id = 'E' + Date.now().toString(36) + uid().slice(0, 3); C.nombre = P.nombre + ' (mi versión)'; C.fotos = []; C.notas.forEach(q => { q.foto = null; q.th = null; }); C.mod = Date.now(); await BD.poner(C); }
          await refrescar(); const f = fila(c); if (f) await bajar(f);
          aviso(el === 'copia' ? 'Tu versión quedó como copia; tienes la última de la otra persona' : 'Tienes la última versión');
          return false;
        }
      }
      if (res && res.error) { borrarVersion(c.dueno, c.esc, v); if (!silencio) aviso(res.error === 'no_compartido' ? 'Esta escalera ya no está compartida' : 'Ya no tienes acceso a esta escalera'); return false; }
      const anterior = c.version;
      P.comp = Object.assign({}, c, { version: v, hash: h });
      await BD.poner(P);
      if (anterior && anterior !== v) borrarVersion(c.dueno, c.esc, anterior);
      await refrescar();
      return true;
    } finally { subiendo.delete(P.id); }
  }
  function preguntarConflicto(P, res){
    return new Promise(ok => dialogo(`<h3>Hay una versión más nueva</h3>
      <p><b>${escH(corto(res.editado_por))}</b> guardó cambios en «${escH(P.nombre)}» ${escH(hace(res.actualizado))}, mientras tú también la modificabas.</p>
      <div class="eg-menu"><button data-o="suya">Traer su versión (pierdo mis cambios)</button><button data-o="copia">Traer su versión y guardar la mía como copia</button><button data-o="mia">Quedarme con la mía (reemplaza la suya)</button></div>`, (v, fin) => {
      v.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { fin(); ok(b.dataset.o); });
    }));
  }

  // al cerrar la escalera: si está compartida y cambió, se sube
  async function alCerrar(P){
    if (!P || !P.comp || huella(P) === P.comp.hash) return;
    try { if (await publicar(P)) { aviso(esRecibida(P) ? corto(P.comp.dueno) + ' ya ve tus cambios' : 'Las personas con quienes la compartes ya ven la última versión'); galeriaSiVisible(); } }
    catch (e) { aviso(errRed(e) ? 'Sin internet: se compartirá al reconectar' : 'No se pudo subir la escalera compartida'); if (!errRed(e)) console.error(e); }
  }
  const galeriaSiVisible = () => { if (!ST.visible) return; if (!ST.P) galeria(); else { try { panel(); } catch (e) {} } };
  let alDia = false;
  async function ponerAlDia(){
    if (alDia || !navigator.onLine || !conSesion()) return; alDia = true; let n = 0;
    try { for (const P of await BD.todas()) if (P.comp && !(ST.P && ST.P.id === P.id) && huella(normalizar(P)) !== P.comp.hash) { if (await publicar(normalizar(P), true)) n++; } }
    catch (e) {} finally { alDia = false; }
    if (n) { aviso(n === 1 ? 'Se subió 1 escalera compartida' : `Se subieron ${n} escaleras compartidas`); galeriaSiVisible(); }
  }
  addEventListener('online', () => setTimeout(ponerAlDia, 1500));
  // nuevas compartidas conmigo: aviso una sola vez y punto en el botón Escalera
  const K_VISTAS = 'arkipro-esc-vistas';
  function pendientes(){ const y = yo(); return filas.filter(f => f.dueno !== y && (f.para || []).includes(y)); }
  async function revisarNuevas(){
    await refrescar();
    const vistas = new Set(leerLS(K_VISTAS) || []), pend = pendientes();
    const nuevas = pend.filter(f => !vistas.has(f.dueno + '|' + f.esc_id + '|' + f.version));
    if (nuevas.length && !ST.visible) {
      const f = nuevas[0];
      aviso(nuevas.length === 1 ? `${corto(f.dueno)} te compartió «${f.nombre || 'una escalera'}»: ábrela en el modo Escalera` : `Te compartieron ${nuevas.length} escaleras: ábrelas en el modo Escalera`);
    }
    marcarBoton(nuevas.length);
    galeriaSiVisible();
  }
  function marcarBoton(n){
    const b = document.querySelector('.modo[data-m="esc"]'); if (!b) return;
    b.style.position = 'relative';
    let d = b.querySelector('.esc-punto');
    if (!n) { if (d) d.remove(); return; }
    if (!d) { d = document.createElement('i'); d.className = 'esc-punto'; d.style.cssText = 'position:absolute;top:4px;right:6px;width:10px;height:10px;border-radius:50%;background:#162EEA;box-shadow:0 0 0 2px #1D2226'; b.appendChild(d); }
  }
  function marcarVistas(){
    const vistas = new Set(leerLS(K_VISTAS) || []);
    pendientes().forEach(f => vistas.add(f.dueno + '|' + f.esc_id + '|' + f.version));
    localStorage.setItem(K_VISTAS, JSON.stringify([...vistas].slice(-200))); marcarBoton(0);
  }
  setTimeout(() => { ponerAlDia(); revisarNuevas(); }, 5000);
  setInterval(() => { if (navigator.onLine && conSesion() && !document.hidden) revisarNuevas(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine && conSesion()) revisarNuevas(); });

  // abrir: antes trae la versión más nueva si la hay
  async function abrirEsc(P){
    if (!P) return;
    if (P.comp && navigator.onLine && conSesion()) {
      await refrescar();
      const f = fila(P.comp);
      if (!f && esRecibida(P)) aviso('Esta escalera ya no está compartida contigo; queda tu copia');
      else if (f && f.version !== P.comp.version) {
        if (huella(P) === P.comp.hash) { try { aviso('Trayendo la última versión…'); P = await bajar(f); } catch (e) { aviso('No se pudo traer la última; abres la que tenías'); } }
        else { try { await publicar(P); P = (await BD.todas()).find(x => x.id === P.id) || P; } catch (e) {} }
      }
    }
    abrir(P);
  }
  async function abrirRecibida(dueno, esc){
    const f = filas.find(x => x.dueno === dueno && x.esc_id === esc); if (!f) return;
    try { aviso('Descargando la escalera…'); const P = await bajar(f); abrir(P); }
    catch (e) { aviso(errRed(e) ? 'Necesitas internet para traer esta escalera' : 'No se pudo descargar: ' + (e.message || e)); }
  }

  // compartir (dueño)
  async function compartirCon(P){
    if (!conSesion()) return aviso('Entra con tu cuenta RAIKI para compartir');
    if (esRecibida(P)) return aviso('Solo quien creó la escalera elige con quién compartirla');
    let lista;
    try { aviso('Buscando personas…'); [lista] = await Promise.all([A().rpc('esc_companeros'), refrescar()]); lista = lista || []; companeros = lista; }
    catch (e) { return aviso(errRed(e) ? 'Necesitas internet para compartir' : 'No se pudo cargar la lista: ' + (e.message || e)); }
    const actual = fila(P.comp), marcados = new Set(actual ? actual.para : []);
    const todos = lista.concat([...marcados].filter(x => !lista.includes(x)));
    dialogo(`<h3>Compartir «${escH(P.nombre)}»</h3>
      <p>Las personas que elijas la verán en <b>Compartidas conmigo</b> (modo Escalera de ArkiPro), con sus fotos y notas, y podrán seguir editándola. Cada vez que alguien la cierra, los demás reciben la última versión.</p>
      ${todos.length ? `<div class="eq-lista">${todos.map(c => `<label class="eq-per"><input type="checkbox" data-c="${escH(c)}" ${marcados.has(c) ? 'checked' : ''}><span class="eq-av">${escH((corto(c) || '?')[0])}</span><span><b>${escH(corto(c))}</b><small>${escH(c)}</small></span></label>`).join('')}</div>` : ''}
      <div class="eq-otro"><span>Agregar por correo</span><input type="email" id="eqMail" placeholder="correo@ejemplo.com" autocomplete="off" inputmode="email"></div>
      <p style="font-size:12.5px;color:var(--tx3)">Cualquier persona con cuenta RAIKI (la misma de ArkiPro, OXEN PRO, Kivo o Flexio).</p>
      <div class="fila">${actual ? '<button class="btn" id="eqQuitar" style="color:#FF8A80">Dejar de compartir</button><span style="flex:1"></span>' : ''}<button class="btn" id="eqNo">Cancelar</button><button class="btn pri" id="eqSi" style="background:#162EEA;color:#fff">${actual ? 'Guardar' : 'Compartir'}</button></div>`, (v, fin) => {
      v.querySelector('#eqNo').onclick = fin;
      if (actual) v.querySelector('#eqQuitar').onclick = () => { fin(); dejar(P); };
      v.querySelector('#eqSi').onclick = async () => {
        const per = [...v.querySelectorAll('.eq-lista input:checked')].map(x => x.dataset.c);
        const extra = (v.querySelector('#eqMail').value || '').trim().toLowerCase();
        if (extra) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(extra)) return aviso('Revisa el correo'); if (!per.includes(extra)) per.push(extra); }
        if (!per.length) return aviso('Elige al menos una persona o escribe su correo');
        fin(); aviso('Compartiendo…');
        const esc = (P.comp && P.comp.esc) || P.id, v2 = Date.now().toString(36);
        const cambios = !P.comp || huella(P) !== P.comp.hash;
        try {
          if (cambios) await subir(yo(), esc, v2, P);
          const res = await A().rpc('esc_compartir', { p_esc: esc, p_nombre: P.nombre, p_version: cambios ? v2 : P.comp.version, p_para: per });
          if (cambios && P.comp && P.comp.version && P.comp.version !== v2) borrarVersion(yo(), esc, P.comp.version);
          P.comp = { dueno: yo(), esc, version: res.version }; P.comp.hash = huella(P);
          await BD.poner(P); if (ST.P && ST.P.id === P.id) ST.P.comp = P.comp;
          await refrescar(); galeriaSiVisible();
          aviso('Compartida con ' + res.para.map(corto).join(', '));
        } catch (e) {
          const m = String(e.message || e);
          if (cambios && !errRed(e)) borrarVersion(yo(), esc, v2);
          if (m.includes('sin_cuenta')) dialogo(`<h3>No se pudo compartir</h3><p><b>${escH(m.split('sin_cuenta:')[1] || 'Ese correo')}</b> no tiene cuenta RAIKI. Que entre una vez a ArkiPro, OXEN PRO, Kivo o Flexio (o créale la cuenta en el panel) y vuelve a compartir.</p><div class="fila"><button class="btn pri" id="ok">Entendido</button></div>`, (w, f2) => { w.querySelector('#ok').onclick = f2; });
          else if (m.includes('sin_personas')) aviso('Elige al menos una persona');
          else aviso(errRed(e) ? 'Necesitas internet para compartir' : 'No se pudo compartir: ' + m);
        }
      };
    });
  }
  async function dejar(P){
    try {
      await A().rpc('esc_dejar', { p_esc: P.comp.esc });
      const f = fila(P.comp); if (f) borrarVersion(f.dueno, f.esc_id, f.version);
      delete P.comp; await BD.poner(P); if (ST.P && ST.P.id === P.id) delete ST.P.comp;
      await refrescar(); galeriaSiVisible(); aviso('Ya no está compartida');
    } catch (e) { aviso(errRed(e) ? 'Necesitas internet' : 'No se pudo: ' + (e.message || e)); }
  }
  async function alBorrar(P){
    if (!P.comp || !conSesion()) return;
    try { if (esRecibida(P)) await A().rpc('esc_salir', { p_dueno: P.comp.dueno, p_esc: P.comp.esc }); else await dejar(P); } catch (e) {}
  }

  function etiqueta(P){
    if (!P.comp) return '';
    const f = fila(P.comp); if (!f) return '';
    const nuevo = f.version !== P.comp.version ? '<span class="tagc nv">Nueva versión</span> ' : '';
    return `<br>${nuevo}<span class="tagc">${esRecibida(P) ? 'De ' + escH(corto(f.dueno)) : 'Con ' + escH(f.para.map(corto).join(', '))}</span>`;
  }
  function pintarRecibidas(){
    const box = ST.root.querySelector('#eRec'); if (!box) return;
    const locales = new Set(ST.lista.map(P => P.id));
    const pend = filas.filter(f => f.dueno !== yo() && f.para.includes(yo()) && !locales.has(idLocal(f.dueno, f.esc_id)));
    if (ST.visible) marcarVistas();
    if (!pend.length) { box.innerHTML = ''; box.className = ''; return; }
    box.className = 'eg-rec';
    box.innerHTML = `<h3>Compartidas conmigo</h3><div class="eg-lista">${pend.map(f => `<div class="eg-c" data-rec="${escH(f.dueno)}|${escH(f.esc_id)}" role="button" tabindex="0" style="display:flex;align-items:center;gap:12px;padding:14px"><span class="eq-av">${escH((corto(f.dueno) || '?')[0])}</span><div><b>${escH(f.nombre || 'Escalera')}</b><span>De ${escH(corto(f.dueno))} · ${escH(hace(f.actualizado))}<br>Toca para descargarla</span></div></div>`).join('')}</div>`;
    box.querySelectorAll('[data-rec]').forEach(c => c.onclick = () => { const [d, e] = c.dataset.rec.split('|'); abrirRecibida(d, e); });
  }
  return { revisarNuevas, etiqueta, pintarRecibidas, abrirEsc, compartirCon, dejar, alBorrar, alCerrar, esRecibida, corto, para, refrescar, paquete, huella, yo, hace };
})();

/* ---------- nube: cada escalera se respalda en la cuenta RAIKI (como los bocetos) ----------
   Archivo: correo/escalera/nube/escalera.json (con sus fotos) + un índice correo/_nube/indice.json */
const NubeEsc = (() => {
  const A = () => window.OxenAuth, BK = 'escaleras', K_IDX = 'arkipro-esc-nube';
  const ruta = id => `${Comp.yo()}/${id}/nube/escalera.json`, rIdx = () => `${Comp.yo()}/_nube/indice.json`;
  const conSesion = () => !!(A() && A().sesion() && Comp.yo());
  let idx = (() => { try { return JSON.parse(localStorage.getItem(K_IDX) || '[]'); } catch (e) { return []; } })();
  const guardarIdx = () => { try { localStorage.setItem(K_IDX, JSON.stringify(idx)); } catch (e) {} };
  const subirTxt = (r, txt) => A().subirArchivo(r, new Blob([txt], { type: 'application/octet-stream' }), 'application/octet-stream', BK);
  async function leerIdx(){
    if (!conSesion() || !navigator.onLine) return idx;
    try { idx = JSON.parse(await (await A().bajarArchivo(rIdx(), BK)).text()) || []; } catch (e) { if (e && e.status && e.status !== 400 && e.status !== 404) return idx; idx = idx || []; }
    guardarIdx(); return idx;
  }
  async function escribirIdx(cambio){
    await leerIdx(); cambio(idx); idx.sort((a, b) => b.mod - a.mod); guardarIdx();
    await subirTxt(rIdx(), JSON.stringify(idx));
  }
  const subiendo = new Set();
  // respalda si cambió desde la última vez (las compartidas por otros no: esas viven en la cuenta de su dueño)
  async function respaldar(P){
    if (!P || Comp.esRecibida(P) || !conSesion() || !navigator.onLine || subiendo.has(P.id)) return false;
    const h = Comp.huella(P); if (P.nube && P.nube.h === h) return true;
    subiendo.add(P.id);
    try {
      await A().subirArchivo(ruta(P.id), await Comp.paquete(P), 'application/octet-stream', BK);
      await escribirIdx(L => { const i = L.findIndex(x => x.id === P.id), e = { id: P.id, nombre: P.nombre, mod: P.mod || Date.now() }; if (i >= 0) L[i] = e; else L.push(e); });
      P.nube = { h, t: Date.now() }; const Q = (await BD.todas()).find(x => x.id === P.id); if (Q) { Q.nube = P.nube; await BD.poner(Q); }
      return true;
    } catch (e) { return false; } finally { subiendo.delete(P.id); }
  }
  async function respaldarTodo(){ let n = 0; for (const P of (await BD.todas()).map(normalizar)) if (await respaldar(P)) n++; return n; }
  async function quitar(id){
    if (!conSesion()) return;
    try { await A().borrarArchivos([ruta(id)], BK); } catch (e) {}
    try { await escribirIdx(L => { const i = L.findIndex(x => x.id === id); if (i >= 0) L.splice(i, 1); }); } catch (e) {}
  }
  async function traer(e){
    const o = JSON.parse(await (await A().bajarArchivo(ruta(e.id), BK)).text()), P = normalizar(o.P || o);
    P.id = e.id; P.nombre = e.nombre || P.nombre; delete P.comp;
    for (const f of P.fotos) { if (f.data) { await BD.ponerFoto({ id: f.id, pid: P.id, data: f.data }); delete f.data; } }
    for (const q of P.notas) { if (q.fotoData) { await BD.ponerFoto({ id: q.foto, pid: P.id, data: q.fotoData }); delete q.fotoData; } }
    P.nube = { h: Comp.huella(P), t: Date.now() };
    await BD.poner(P); return P;
  }
  // en la galería: las que están en la nube pero no en esta tableta (otro equipo, o reinstalaste la app)
  async function pintar(){
    const box = ST.root.querySelector('#eNube'); if (!box) return;
    await leerIdx();
    const locales = new Set((ST.lista || []).map(P => P.id)), pend = idx.filter(e => !locales.has(e.id));
    if (!pend.length) { box.innerHTML = ''; box.className = ''; return; }
    box.className = 'eg-rec';
    box.innerHTML = `<h3>En tu nube <small>(no están en este equipo)</small></h3><div class="eg-lista">${pend.map(e => `<div class="eg-c" data-nube="${escH(e.id)}" role="button" tabindex="0" style="display:flex;align-items:center;gap:12px;padding:14px"><span class="eq-av">☁</span><div><b>${escH(e.nombre || 'Escalera')}</b><span>${escH(Comp.hace(e.mod))}<br>Toca para traerla a este equipo</span></div></div>`).join('')}</div>`;
    box.querySelectorAll('[data-nube]').forEach(c => c.onclick = async () => {
      const e = idx.find(x => x.id === c.dataset.nube); if (!e) return;
      if (!navigator.onLine) return aviso('Necesitas internet para traerla de la nube');
      c.style.opacity = .5; aviso('Trayendo «' + (e.nombre || 'Escalera') + '» de tu nube…');
      try { const P = await traer(e); await galeria(); abrir(P); } catch (err) { console.error(err); c.style.opacity = 1; aviso('No se pudo traer de la nube. Intenta otra vez.'); }
    });
  }
  addEventListener('online', () => respaldarTodo().then(() => { if (ST.visible && !ST.P) pintar(); }));
  return { respaldar, respaldarTodo, quitar, pintar, en: id => idx.some(e => e.id === id) };
})();

function miniatura(cv, P){
  const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, devicePixelRatio || 1); if (!w || !P) return;
  cv.width = w * dpr; cv.height = h * dpr; const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
  const viejo = { P: ST.P, G: ST.G, U: ST.U, sel: ST.sel };
  ST.P = P; ST.G = geo(P); ST.U = losaInf(P, ST.G); ST.sel = null;
  x.fillStyle = '#F7F8F5'; x.fillRect(0, 0, w, h);
  const b1 = cajaPlanta(P, ST.G), b2 = cajaCorte(P, ST.G), half = w / 2;
  const enc = (b, x0, ww) => { const k = Math.min((ww - 10) / (b[2] - b[0]), (h - 10) / (b[3] - b[1])); return { k, ox: x0 + ww / 2 - (b[0] + b[2]) / 2 * k, oy: h / 2 + (b[1] + b[3]) / 2 * k, fs: 0.1, u: 0.6 }; };
  try { dibPlanta(x, enc(b1, 0, half * 0.8), { cotas: false }); dibCorte(x, enc(b2, half * 0.8, w - half * 0.8), { cotas: false }); } catch (e) { console.error(e); }
  Object.assign(ST, viejo);
}
function titulo(t){ const e = document.getElementById('proyecto'); if (e && ST.visible) e.textContent = t; }

function dialogo(html, al){
  const velo = document.createElement('div'); velo.className = 'velo'; velo.innerHTML = `<div class="dlgm" role="dialog" style="max-height:92vh;overflow-y:auto">${html}</div>`;
  document.body.appendChild(velo);
  const fin = () => velo.remove();
  velo.addEventListener('pointerdown', e => { if (e.target === velo) fin(); });
  al && al(velo, fin);
  return velo;
}
function asistente(){
  let forma = 'recta', giro = 'der';
  dialogo(`<h3>Nueva escalera</h3><p>Pon lo que ves a simple vista. Luego corriges cada paso con lo que mides con la wincha.</p>
    <label><span>Nombre</span><span class="med"><input id="aNom" type="text" value="Escalera ${ST.lista.length + 1}" style="width:170px;text-align:left"></span></label>
    <div style="margin:6px 0 2px;font-size:13px;color:var(--tx2)">Forma</div>
    <div class="tiposEsc" id="aForma"><button data-v="recta" class="on"><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="15" y="3" width="10" height="34"/><path d="M15 9h10M15 15h10M15 21h10M15 27h10M15 33h10"/></svg><span>Recta</span></button><button data-v="recta-d" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="15" y="3" width="10" height="34"/><path d="M15 8h10M15 12h10M15 16h10M15 24h10M15 28h10M15 32h10"/></svg><span>Con descanso</span></button><button data-v="l" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M8 37V8h29v10H18v19z"/><path d="M8 24h10M8 29h10M8 33h10M23 8v10M28 8v10M33 8v10M8 18h10"/></svg><span>En L</span></button><button data-v="l-ab" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M8 37V8h29v10H18v19z"/><path d="M8 25h10M8 31h10M24 8v10M30 8v10M18 18 8 8M18 18 8 14M18 18 13 8"/></svg><span>En L compensada</span></button><button data-v="u" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 37V5h30v32h-10V15H15v22z"/><path d="M5 15h30M5 22h10M5 29h10M25 22h10M25 29h10"/></svg><span>En U</span></button><button data-v="u-ab" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 37V5h30v32h-10V15H15v22z"/><path d="M5 23h10M5 30h10M25 23h10M25 30h10M20 15 5 9M20 15 12 5M20 15 28 5M20 15 35 9"/></svg><span>En U compensada</span></button><button data-v="tres" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 37V5h34v32h-9V14H12v23z"/><path d="M3 14h9M28 14h9M3 22h9M3 29h9M28 22h9M28 29h9M17 5v9M23 5v9"/></svg><span>Tres tramos</span></button><button data-v="curva" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M5 37V20a15 15 0 0 1 30 0v17h-9V20a6 6 0 0 0-12 0v17z"/><path d="M5 28h9M26 28h9M7 12l7 5M33 12l-7 5M20 5v9"/></svg><span>Curva</span></button><button data-v="caracol" class=""><svg viewBox="0 0 40 40" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><circle cx="20" cy="20" r="16"/><circle cx="20" cy="20" r="2.5"/><path d="M20 4v13.5M36 20H22.5M20 36v-13.5M8.7 8.7l9.5 9.5M31.3 31.3l-9.5-9.5M31.3 8.7l-9.5 9.5"/></svg><span>Caracol</span></button></div>
    <label id="aRiW" class="oculto"><span>Radio interior<small>Del centro al borde de adentro</small></span><span class="med"><input id="aRi" type="text" inputmode="decimal" value="0.30"> m</span></label>
    <div class="seg oculto" id="aGiro"><button data-v="izq">Gira a la izquierda</button><button data-v="der" class="on">Gira a la derecha</button></div>
    <label><span>Contrapasos<small>Cuántas veces subes el pie</small></span><span class="med"><input id="aN" type="text" inputmode="numeric" value="15"></span></label>
    <label><span>Contrapaso<small>Alto de cada escalón</small></span><span class="med"><input id="aC" type="text" inputmode="decimal" value="17.5"> cm</span></label>
    <label><span>Paso<small>Fondo de cada escalón</small></span><span class="med"><input id="aP" type="text" inputmode="decimal" value="25"> cm</span></label>
    <label><span>Ancho</span><span class="med"><input id="aW" type="text" inputmode="decimal" value="0.90"> m</span></label>
    <div class="fila"><button class="btn" id="aCero">Empezar en blanco</button><button class="btn" id="aNo">Cancelar</button><button class="btn pri" id="aSi" style="background:#162EEA;color:#fff">Crear</button></div>`, (v, fin) => {
    const q = s => v.querySelector(s);
    const segs = (id, fn) => q(id).querySelectorAll('button').forEach(b => b.onclick = () => { q(id).querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); });
    segs('#aForma', f => { forma = f; q('#aGiro').classList.toggle('oculto', ['recta', 'recta-d'].includes(f)); q('#aRiW').classList.toggle('oculto', f !== 'curva'); if (f === 'caracol' && num(q('#aW').value) > 0.85) q('#aW').value = '0.75'; });
    segs('#aGiro', g => { giro = g; });
    v.querySelectorAll('.seg button.on').forEach(b => { b.style.background = '#162EEA'; });
    v.addEventListener('click', () => v.querySelectorAll('.seg button, .tiposEsc button').forEach(b => { b.style.background = b.classList.contains('on') ? '#162EEA' : ''; b.style.color = b.classList.contains('on') ? '#fff' : ''; }));
    const crear = f => { const o = { nombre: q('#aNom').value.trim() || 'Escalera', forma: f || forma, giro, n: Math.round(num(q('#aN').value)) || 15, cp: (num(q('#aC').value) || 17.5) / 100, p: (num(q('#aP').value) || 25) / 100, ancho: num(q('#aW').value) || 0.9, ri: num(q('#aRi').value) || 0.3 };
      if (!(o.cp > 0.05 && o.cp < 0.4 && o.p > 0.1 && o.p < 0.8 && o.ancho > 0.3 && o.ancho < 5 && o.n >= 2 && o.n < 200)) return aviso('Revisa las medidas: contrapaso y paso en cm, ancho en metros');
      fin(); const P = nueva(o); BD.poner(P).catch(() => {}); abrir(P); };
    q('#aSi').onclick = () => crear(); q('#aCero').onclick = () => crear('cero'); q('#aNo').onclick = fin;
  });
}
function abrir(P){
  if (!P) return;
  ST.P = normalizar(P); ST.sel = null; ST.hist = []; ST.redo = [];
  ST.root.querySelector('#eGal').classList.add('oculto'); ST.root.querySelector('#eEd').classList.remove('oculto');
  ST.root.querySelector('.ev').dataset.v = ST.vista; marcarVistas();
  ['planta', 'corte', 'd3'].forEach(k => { V[k].auto = true; V[k].w = 0; V[k].cam = null; });
  titulo(P.nombre); recalcular(); panel(); barra();
  try { localStorage.setItem('arkipro-esc-ultima', P.id); } catch (e) {}
}
function cerrarEscalera(){ const P = ST.P; if (P) { clearTimeout(tGuardar); P.mod = Date.now(); BD.poner(P).catch(() => {}); } ST.P = null; ST.sel = null; galeria(); if (P && P.comp) Comp.alCerrar(P); if (P) NubeEsc.respaldar(P).then(ok => { if (ok && ST.visible && !ST.P) galeria(); }); }

/* ---------- panel de la derecha ---------- */
function opcionesRef(sel){
  const P = ST.P, G = ST.G, o = [['g', 'General (sin ubicar)']];
  G.els.forEach(g => g.parte > 0 || o.push(['e:' + g.id, g.t === 'p' ? `Paso ${g.nro}` : g.t === 'd' ? `Descanso (contrapaso ${g.nro})` : 'Llegada']));
  P.vigas.forEach((v, i) => o.push(['v:' + v.id, 'Viga V-' + (i + 1)]));
  o.push(['m:izq', 'Muro izquierdo'], ['m:der', 'Muro derecho'], ['l', 'Losa superior'], ['b', 'Baranda']);
  return o.map(([v, t]) => `<option value="${v}"${v === sel ? ' selected' : ''}>${escH(t)}</option>`).join('');
}
function nomRef(ref){ const s = document.createElement('select'); s.innerHTML = opcionesRef(ref); const o = [...s.options].find(q => q.value === ref); return o ? o.textContent : 'General'; }
const inp = (b, u, extra) => `<input type="text" inputmode="decimal" data-b="${b}" data-u="${u}"${extra || ''}>`;
function panel(){
  if (!ST.P) return;
  const c = ST.root.querySelector('#ePanel'), top = c.scrollTop, P = ST.P, G = ST.G;
  ST.root.querySelectorAll('#eTabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === ST.tab));
  ST.root.querySelectorAll('[data-lc]').forEach(b => b.classList.toggle('on', b.dataset.lc === P.ladoCorte));
  marcarCortes();
  let h = '';
  if (ST.tab === 'med') {
    const hay180 = P.els.some(e => e.t === 'd' && Math.abs(e.g) === 180);
    h += `<h4>Escalera</h4><div class="ep-g ${hay180 ? 't3' : ''}"><label class="f">Ancho (m)${inp('ancho', 'm')}</label><label class="f">NPT de arranque${inp('n0', 'm')}</label>${hay180 ? `<label class="f">Ojo (m)${inp('ojo', 'm')}</label>` : ''}</div>
      <div class="res" id="eRes"></div>
      <h4>Paso por paso <span style="text-transform:none;letter-spacing:0">de abajo hacia arriba</span></h4>
      <table class="ep-tab"><thead><tr><th>N°</th><th></th><th>Contrap. cm</th><th>Paso cm</th><th></th></tr></thead><tbody>`;
    G.els.forEach(g => {
      if (g.parte > 0) return; const i = g.i;
      const s = ST.sel && ST.sel.t === 'e' && ST.sel.id === g.id ? ' sel' : '';
      if (g.tv) {
        const ev = P.els[i], partes = G.els.filter(q => q.id === g.id);
        h += `<tr class="fila${s}" data-fila="${g.id}"><td class="nn">${g.nro}</td><td class="tp">Tramo curvo</td><td>${inp(`els.${i}.c`, 'cm')}</td><td>${inp(`els.${i}.n`, 'n', ' title="Cuántos escalones tiene el tramo curvo"')}</td><td><button class="xx" data-quitar="${g.id}" aria-label="Quitar">×</button></td></tr>
        <tr class="sub"><td></td><td colspan="3" style="font-size:11.5px;color:var(--tx3);padding:0 4px 4px">↑ contrapaso (cm) · escalones del tramo → del ${g.nro} al ${partes[partes.length - 1].nro}</td><td></td></tr>
        <tr class="sub"><td></td><td colspan="3"><div style="display:grid;grid-template-columns:1fr 1fr;gap:6px"><label class="f" style="font-size:11px">Radio interior (m)${inp(`els.${i}.ri`, 'm')}</label><label class="f" style="font-size:11px">Gira<select data-b="els.${i}.ang" data-u="n">${[90, 180, 270, 360].map(a => `<option value="${a}">${a}° a la izq.</option><option value="${-a}">${a}° a la der.</option>`).join('')}${[90, 180, 270, 360].includes(Math.abs(ev.ang)) ? '' : `<option value="${ev.ang}">${Math.abs(ev.ang)}° a la ${ev.ang > 0 ? 'izq.' : 'der.'}</option>`}</select></label></div></td><td></td></tr>
        <tr class="sub"><td></td><td colspan="3" style="font-size:11.5px;color:var(--tx3);padding:0 4px 6px">Paso en la línea de huella: ${cm(g.largo)} cm${ev.ri < 0.2 ? ' (caracol)' : ''}</td><td></td></tr>`;
        return;
      }
      if (g.t === 'p') h += `<tr class="fila${s}" data-fila="${g.id}"><td class="nn">${g.nro}</td><td class="tp">Paso</td><td>${inp(`els.${i}.c`, 'cm')}</td><td>${inp(`els.${i}.h`, 'cm')}</td><td><button class="xx" data-quitar="${g.id}" aria-label="Quitar">×</button></td></tr>`;
      else if (g.t === 'd') h += `<tr class="fila${s}" data-fila="${g.id}"><td class="nn">${g.nro}</td><td class="tp">Des&shy;canso</td><td>${inp(`els.${i}.c`, 'cm')}</td><td>${inp(`els.${i}.l`, 'm', ' title="Largo del descanso (m)"')}</td><td><button class="xx" data-quitar="${g.id}" aria-label="Quitar">×</button></td></tr>
        <tr class="sub"><td></td><td colspan="3"><select data-b="els.${i}.g" data-u="n"><option value="0">Sigue recto (largo en m)</option><option value="90">Gira a la izquierda (L)</option><option value="-90">Gira a la derecha (L)</option><option value="180">Da la vuelta a la izquierda (U)</option><option value="-180">Da la vuelta a la derecha (U)</option></select></td><td></td></tr>
        ${g.e.g ? `<tr class="sub"><td></td><td colspan="3" style="font-size:11.5px;color:var(--tx3);padding:0 4px 6px">${g.e.lAuto ? 'Largo del descanso = ancho de la escalera (automático)' : `Largo medido a mano · <button class="ep-b" data-acc="lauto" data-id="${g.id}" style="height:28px;padding:0 8px;font-size:12px">Igualar al ancho</button>`}</td><td></td></tr>` : ''}
        <tr class="sub"><td></td><td colspan="3"><select data-b="els.${i}.pz" data-u="n"><option value="1">Descanso plano</option><option value="2">Con 1 peldaño dentro</option><option value="3">Con 2 peldaños dentro</option><option value="4">Con 3 peldaños dentro</option><option value="5">Con 4 peldaños dentro</option><option value="6">Con 5 peldaños dentro</option></select></td><td></td></tr>
        ${(g.e.cs || []).map((c, j) => `<tr class="sub"><td class="nn" style="font-size:12px;color:var(--tx3)">${g.nro + j + 1}</td><td class="tp" style="cursor:default">Peldaño</td><td>${inp(`els.${i}.cs.${j}`, 'cm')}</td><td style="font-size:11px;color:var(--tx3);padding-left:6px">${g.giro ? 'en abanico' : 'a lo largo'}</td><td></td></tr>`).join('')}`;
      else h += `<tr class="fila${s}" data-fila="${g.id}"><td class="nn">${g.nro}</td><td class="tp">Llegada</td><td>${inp(`els.${i}.c`, 'cm')}</td><td style="font-size:11.5px;color:var(--tx3);padding-left:6px">piso de arriba</td><td></td></tr>`;
    });
    h += `</tbody></table>
      <div class="ep-btns"><button class="ep-b pri" data-acc="paso">+ Paso</button><button class="ep-b" data-acc="varios">+ Varios pasos</button><button class="ep-b" data-acc="desc">+ Descanso</button><button class="ep-b" data-acc="curvo">+ Tramo curvo</button><button class="ep-b" data-acc="igualar">Igualar…</button></div>
      <p class="nota">Si el descanso tiene un escalón dentro, elige «Con 1 peldaño dentro» debajo del descanso: en L o U se parte en abanico desde la esquina interior; si es recto, a lo largo. Toca un paso en la planta, el corte o el 3D para marcarlo. Arrastra el círculo celeste para cambiar su medida (en el corte cambias contrapaso y paso a la vez). Los nuevos pasos se agregan después del marcado.</p>
      <h4>Observaciones</h4><ul class="obs" id="eObs"></ul>`;
  } else if (ST.tab === 'ent') {
    const sv = ST.sel && ST.sel.t === 'v' ? ST.sel.id : null;
    h += `<h4>Planta <label class="chk"><input type="checkbox" data-b="cortePlanta" data-u="chk"> Línea de corte</label></h4><div class="ep-g"><label class="f">Altura del corte (m)${inp('hCorte', 'm')}</label><div class="nota" style="align-self:end">Como en los planos: lo que queda más arriba del corte va en punteado.</div></div>`;
    h += `<h4>Garganta (losa de la escalera)</h4><div class="ep-g"><label class="f">Espesor (cm)${inp('garganta', 'cm')}</label><div class="nota" style="align-self:end">0 = escalera sin losa (metálica o de madera).</div></div>`;
    const sw = ST.sel && ST.sel.t === 'w' ? ST.sel.id : null;
    h += `<h4>Muros (dibújalos donde están)</h4><button class="ep-b pri full" data-acc="muro" style="margin-top:0">${ST.modoMuro && !ST.modoMuro.tipo ? (ST.modoMuro.a ? 'Toca el final del muro…' : 'Toca el inicio del muro en la planta…') : '+ Dibujar muro en la planta'}</button>
      <p class="nota">Toca en la planta dónde empieza y dónde termina el muro: se pega a las esquinas de la escalera. El espesor crece hacia afuera. Para cambiarlo, tócalo y arrastra sus extremos.</p>`;
    P.murosL.forEach((m, i) => { h += `<div class="tar${sw === m.id ? ' sel' : ''}" data-muro="${m.id}"><div class="cab"><span>Muro ${i + 1} · ${m2(len(sub(m.b, m.a)))} m</span><span style="flex:1"></span><button class="ep-b" data-acc="derecho" data-k="murosL" data-id="${m.id}" style="height:30px;padding:0 9px;font-size:12px;margin-right:6px">Poner derecho</button><button class="ep-b" data-acc="voltear" data-id="${m.id}" style="height:30px;padding:0 9px;font-size:12px;margin-right:6px">Voltear espesor</button><button class="xx" data-quitarm="${m.id}" style="width:30px;height:30px;color:var(--tx3);font-size:18px">×</button></div>
      <div class="ep-g"><label class="f">Largo interior (m)${inp(`murosL.${i}.largo`, 'm')}</label><label class="f">Espesor (cm)${inp(`murosL.${i}.e`, 'cm')}</label><label class="f">Alto total (m)${inp(`murosL.${i}.alto`, 'm0', ' placeholder="auto"')}</label></div>
      <p class="nota" style="margin:4px 0 0">Exterior: ${m2(len(sub(muroPoly(ST.G, m).poly[2], muroPoly(ST.G, m).poly[3])))} m · el largo se cambia desde el inicio (punto 1); los muros pegados al final se mueven con él.</p></div>`; });
    h += `<div class="ep-btns" style="margin-top:6px"><button class="ep-b" data-acc="lado" data-s="izq" style="flex:1">+ Muro a todo el lado izq.</button><button class="ep-b" data-acc="lado" data-s="der" style="flex:1">+ Muro a todo el lado der.</button></div>
      `;
    h += `<p class="nota">«Izquierdo» y «derecho» son mirando hacia arriba, como cuando subes. Cada lado recto queda como un muro aparte: borra los que no van.</p>`;
    const sc = ST.sel && ST.sel.t === 'c' ? ST.sel.id : null, sb = ST.sel && ST.sel.t === 'b' ? ST.sel.id : null, mm = ST.modoMuro;
    h += `<h4>Cortes <label class="chk"><input type="checkbox" data-b="marcasCorte" data-u="chk"> Ver en la planta</label></h4>
      <p class="nota">Los dos cortes son rectos. En la planta, arrastra la línea para moverla y jala sus puntas para alargarla, acortarla o girarla. Las flechas indican hacia dónde se mira.</p>`;
    { const k = P.corteA, rec = aRecto(P, G); h += `<div class="tar${ST.sel && ST.sel.t === 'k' && ST.sel.id === 'A' ? ' sel' : ''}"><div class="cab"><span>Corte A-A</span><span style="flex:1"></span><button class="ep-b" data-acc="vercorte" data-id="A" style="height:30px;padding:0 9px;font-size:12px">${P.corteVer === 'A' ? 'Viendo' : 'Ver'}</button></div>
      <p class="nota" style="margin:4px 0 0">${rec ? 'Recto, por el eje del primer tramo. Muévelo o alárgalo en la planta; «Ver muro izq./der.» cambia hacia dónde mira.' : 'Recto, por el eje de la escalera, con la medida de cada paso. «Ver muro izq./der.» cambia hacia dónde mira. Si mueves su línea en la planta, pasa a ser un corte por esa línea.'}</p>
      ${k && k.a ? `<div class="ep-btns" style="margin-top:6px"><button class="ep-b" data-acc="resetA" style="flex:1">Volver al eje de la escalera</button></div>` : ''}</div>`; }
    (P.cortes || []).forEach((k, i) => { h += `<div class="tar${ST.sel && ST.sel.t === 'k' && ST.sel.id === k.id ? ' sel' : ''}" data-cor="${k.id}"><div class="cab"><span>Corte ${k.n}-${k.n}</span><span style="flex:1"></span><button class="ep-b" data-acc="vercorte" data-id="${k.id}" style="height:30px;padding:0 9px;font-size:12px">${P.corteVer === k.id ? 'Viendo' : 'Ver'}</button></div>
      <div class="ep-g"><label class="f">Largo de la línea (m)${inp(`cortes.${i}.largo`, 'm')}</label></div>
      <div class="ep-btns" style="margin-top:6px"><button class="ep-b" data-acc="voltearcorte" data-id="${k.id}" style="flex:1">Mirar al otro lado</button><button class="ep-b" data-acc="anchocorte" data-id="${k.id}" style="flex:1">De lado a lado</button><button class="ep-b" data-acc="largocorte" data-id="${k.id}" style="flex:1">A lo largo</button></div></div>`; });
    h += `<h4>Columnas</h4><button class="ep-b pri full" data-acc="col" style="margin-top:0">${mm && mm.tipo === 'col' ? 'Toca en la planta dónde va la columna…' : '+ Poner columna en la planta'}</button>
      <p class="nota">Toca su centro en la planta: se pega a las esquinas de los muros. Luego pon su sección y su alto.</p>`;
    P.columnas.forEach((c, i) => { h += `<div class="tar${sc === c.id ? ' sel' : ''}" data-col="${c.id}"><div class="cab"><span>C-${i + 1} · ${cm(c.a)} × ${cm(c.b)} cm</span><span style="flex:1"></span><button class="xx" data-quitarc="${c.id}" style="width:30px;height:30px;color:var(--tx3);font-size:18px">×</button></div>
      <div class="ep-g"><label class="f">Lado a (cm)${inp(`columnas.${i}.a`, 'cm')}</label><label class="f">Lado b (cm)${inp(`columnas.${i}.b`, 'cm')}</label><label class="f">Giro (°)${inp(`columnas.${i}.ang`, 'n')}</label><label class="f">Alto (m)${inp(`columnas.${i}.alto`, 'm0', ' placeholder="auto"')}</label></div></div>`; });
    h += `<h4>Vigas dibujadas</h4><button class="ep-b pri full" data-acc="vigaL" style="margin-top:0">${mm && mm.tipo === 'viga' ? (mm.a ? 'Toca el final de la viga…' : 'Toca el inicio de la viga en la planta…') : '+ Dibujar viga en la planta'}</button>
      <p class="nota">Para vigas en cualquier dirección (sobre muros o entre columnas). Toca su inicio y su final en la planta. Fondo vacío = a ras de lo alto de los muros.</p>`;
    P.vigasL.forEach((v, i) => { h += `<div class="tar${sb === v.id ? ' sel' : ''}" data-vl="${v.id}"><div class="cab"><span>V-${P.vigas.length + i + 1} · ${m2(len(sub(v.b, v.a)))} m</span><span style="flex:1"></span><button class="ep-b" data-acc="derecho" data-k="vigasL" data-id="${v.id}" style="height:30px;padding:0 9px;font-size:12px;margin-right:6px">Poner derecho</button><button class="xx" data-quitarvl="${v.id}" style="width:30px;height:30px;color:var(--tx3);font-size:18px">×</button></div>
      <div class="ep-g"><label class="f">Largo (m)${inp(`vigasL.${i}.largo`, 'm')}</label><label class="f">Ancho b (cm)${inp(`vigasL.${i}.w`, 'cm')}</label><label class="f">Peralte h (cm)${inp(`vigasL.${i}.h`, 'cm')}</label><label class="f">Fondo de viga (NPT)${inp(`vigasL.${i}.fondo`, 'm0', ' placeholder="auto"')}</label></div>
      <p class="nota" style="margin:4px 0 0">Altura libre desde el piso de arranque: ${m2(fondoVL(P, ST.G, v) - P.n0)} m</p></div>`; });
    h += `<h4>Vigas <button class="ep-b" data-acc="viga" style="height:30px">+ Viga</button></h4>`;
    if (!P.vigas.length) h += `<p class="nota">Si pasa una viga sobre la escalera, agrégala: marca sobre qué paso está y mide la altura libre desde ese paso hasta el fondo de la viga.</p>`;
    P.vigas.forEach((v, i) => {
      h += `<div class="tar${sv === v.id ? ' sel' : ''}" data-viga="${v.id}"><div class="cab"><span>V-${i + 1}</span><button class="xx" data-quitarv="${v.id}" style="width:30px;height:30px;color:var(--tx3);font-size:18px">×</button></div>
        <div class="ep-g"><label class="f">Sobre el paso<select data-b="vigas.${i}.paso" data-u="n">${G.els.filter(g => !(g.parte > 0)).map(g => `<option value="${g.id}">${g.t === 'p' ? 'Paso ' + g.nro : g.t === 'd' ? 'Descanso' : 'Llegada'}</option>`).join('')}</select></label><label class="f">Desde su borde (m)${inp(`vigas.${i}.desp`, 'm')}</label>
        <label class="f">Altura libre (m)${inp(`vigas.${i}.libre`, 'm')}</label><label class="f">Fondo de viga (NPT)${inp(`vigas.${i}.fondo`, 'm')}</label>
        <label class="f">Ancho b (cm)${inp(`vigas.${i}.b`, 'cm')}</label><label class="f">Peralte h (cm)${inp(`vigas.${i}.h`, 'cm')}</label></div></div>`;
    });
    h += `<h4>Losa superior <label class="chk"><input type="checkbox" data-b="losa.on" data-u="chk"> Hay losa encima</label></h4>
      <div class="tar${ST.sel && ST.sel.t === 'l' ? ' sel' : ''}" data-losa><div class="seg2" style="margin-bottom:8px"><button data-cubre="inicio" class="${P.losa.cubre === 'inicio' ? 'on' : ''}">Tapa el arranque</button><button data-cubre="final" class="${P.losa.cubre === 'final' ? 'on' : ''}">Tapa la llegada</button></div>
      <div class="ep-g" style="margin-bottom:8px"><label class="f">El borde está sobre el paso<select data-b="losa.paso" data-u="n">${G.els.filter(g => !(g.parte > 0)).map(g => `<option value="${g.id}">${g.t === 'p' ? 'Paso ' + g.nro : g.t === 'd' ? 'Descanso' : 'Llegada'}</option>`).join('')}</select></label><div class="nota" style="align-self:end">O tócalo en el corte y arrástralo con el dedo hasta donde está.</div></div>
      <div class="ep-g"><label class="f">Borde a (m del arranque)${inp('losa.borde', 'm')}</label><label class="f">Espesor (cm)${inp('losa.e', 'cm')}</label><label class="f">Empieza en (m)${inp('losa.x0', 'm')}</label><label class="f">Termina en (m)${inp('losa.x1', 'm')}</label><label class="f">Fondo de losa (NPT)${inp('losa.fondo', 'm')}</label><label class="f">Altura libre (m)${inp('losa.libre', 'm')}</label><label class="f">Sobresale a los lados (cm)${inp('losa.extra', 'cm')}</label></div>
      ${Math.abs(P.losa.fondo + P.losa.e - G.yTop) >= 0.005 ? `<div class="ep-btns" style="margin:6px 0"><button class="ep-b" data-acc="losanivel" style="flex:1">A nivel de la llegada (arriba en NPT ${nivelTxt(G.yTop)})</button></div><p class="nota" style="margin:0 0 6px">Ahora la losa termina en NPT ${nivelTxt(P.losa.fondo + P.losa.e)}.</p>` : `<p class="nota" style="margin:6px 0">La losa está a nivel de la llegada (NPT ${nivelTxt(G.yTop)}).</p>`}
      <p class="nota">En el corte: arrastra el círculo para mover el techo y los cuadraditos de sus puntas para alargarlo o acortarlo. Toca una cota (altura libre o piso a techo) para escribir la medida real.</p></div>
      <h4>Baranda <label class="chk"><input type="checkbox" data-b="baranda.on" data-u="chk"> Hay baranda</label></h4>
      <div class="ep-g"><label class="f">Lado<select data-b="baranda.lado" data-u="s"><option value="izq">Izquierdo</option><option value="der">Derecho</option></select></label><label class="f">Alto (m)${inp('baranda.alto', 'm')}</label></div>`;
  } else if (ST.tab === 'not') {
    const N = P.notas.slice().sort((a, b) => a.n - b.n);
    h += `<button class="ep-b pri full" data-acc="nota" style="margin-top:0">${ST.modoNota ? 'Toca la planta o el corte…' : '+ Nueva nota'}</button>
      <p class="nota">Como en Boceto: toca un punto de la planta o del corte y escribe la descripción; puedes agregarle una foto. Arrastra el punto naranja para moverlo.</p>
      <div style="display:grid;gap:8px;margin-top:10px">${N.map(q => `<button class="tar" data-nota="${q.id}" style="display:flex;gap:10px;align-items:center;text-align:left;width:100%;color:var(--tx)">
        <b style="flex:none;width:28px;height:28px;border-radius:50%;background:${COLOR_NOTA};color:#fff;display:grid;place-items:center;font-size:13px">${q.n}</b>
        ${q.th ? `<span style="flex:none;width:54px;height:42px;border-radius:7px;background:#000 url('${q.th}') center/cover"></span>` : ''}
        <span style="flex:1;min-width:0;font-size:13px;line-height:1.35">${q.texto ? escH(q.texto) : '<i style="color:var(--tx3)">Sin descripción</i>'}<br><small style="color:var(--tx3)">En ${q.vista === 'planta' ? 'la planta' : 'el corte'}</small></span></button>`).join('')}</div>
      ${N.length ? '' : '<p class="nota" style="margin-top:12px">Todavía no hay notas.</p>'}`;
  } else if (ST.tab === 'fot') {
    const sel = refSel();
    h += `<div class="ep-btns" style="margin-top:0"><button class="ep-b pri" data-acc="cam" style="flex:1">Tomar foto</button><button class="ep-b" data-acc="galfoto" style="flex:1">Desde la galería</button></div>
      <p class="nota">${sel !== 'g' ? 'La foto quedará ubicada en: <b>' + escH(nomRef(sel)) + '</b> (lo que tienes marcado).' : 'Marca un paso, una viga o un muro antes de tomar la foto y quedará ubicada ahí; si no, queda como general.'} Toca una foto para escribirle una nota o cambiar dónde va.</p>
      <div class="ef-g">${P.fotos.slice().reverse().map(f => `<button data-foto="${f.id}" style="background-image:url('${f.th}')"><span>${escH(nomRef(f.ref))}${f.nota ? ' · ' + escH(f.nota.slice(0, 40)) : ''}</span></button>`).join('')}</div>
      ${P.fotos.length ? '' : '<p class="nota" style="margin-top:14px">Todavía no hay fotos.</p>'}`;
  } else {
    const r = resumen(P, G);
    h += `<h4>Datos del levantamiento</h4>
      <label class="f">Nombre<input data-b="nombre" data-u="t"></label>
      <label class="f" style="margin-top:8px">Lugar o dirección<input data-b="datos.lugar" data-u="t"></label>
      <div class="ep-g" style="margin-top:8px"><label class="f">Levantó<input data-b="datos.autor" data-u="t"></label><label class="f">Acabado del paso<input data-b="datos.acabado" data-u="t" placeholder="cemento, cerámico…"></label></div>
      <label class="f" style="margin-top:8px">Notas (estado, fisuras, lo que falte medir)<textarea data-b="datos.notas" data-u="t"></textarea></label>
      <h4>Resumen</h4><div class="res">${r.nCP} contrapasos (${r.nP} pasos${r.nD ? ', ' + r.nD + ' descanso' + (r.nD > 1 ? 's' : '') : ''})<br>Altura a subir: <b>${m2(r.alto)} m</b> · contrapaso promedio ${cm(r.prom)} cm<br>Recorrido por la línea de huella: <b>${m2(r.des)} m</b><br>Llega a NPT ${nivelTxt(G.yTop)} · ${P.fotos.length} fotos</div>
      <h4>Exportar</h4><button class="ep-b pri full" data-acc="pdf">Informe PDF (planta, corte, 3D, medidas y fotos)</button><button class="ep-b full" data-acc="png">Imagen de lo que ves (PNG)</button><button class="ep-b full" data-acc="dxf">Planta y corte para AutoCAD (DXF)</button><button class="ep-b full" data-acc="m3d">Pasar al Modelo 3D</button><button class="ep-b full" data-acc="json">Copia de respaldo (.json)</button>
      <h4>Otros</h4><button class="ep-b pri full" data-acc="compartir">${P.comp ? (Comp.esRecibida(P) ? 'Compartida por ' + escH(Comp.corto(P.comp.dueno)) : 'Compartida con ' + escH(Comp.para(P) || '…') + ' · cambiar') : 'Compartir con otra persona…'}</button><button class="ep-b full" data-acc="duplicar">Duplicar esta escalera</button><button class="ep-b full" data-acc="importar">Abrir una copia de respaldo</button><input type="file" id="eJson" accept=".json,application/json" hidden>`;
  }
  c.innerHTML = h; c.scrollTop = top;
  refrescarPanel();
}
function refSel(){ const s = ST.sel; if (!s) return 'g'; return s.t === 'e' ? 'e:' + s.id : s.t === 'v' ? 'v:' + s.id : s.t === 'l' ? 'l' : 'g'; }
function marcarSel(){
  const c = ST.root.querySelector('#ePanel'); if (!c) return;
  c.querySelectorAll('[data-fila]').forEach(f => f.classList.toggle('sel', !!ST.sel && ST.sel.t === 'e' && ST.sel.id === f.dataset.fila));
  c.querySelectorAll('[data-muro]').forEach(f => f.classList.toggle('sel', !!ST.sel && ST.sel.t === 'w' && ST.sel.id === f.dataset.muro));
  c.querySelectorAll('[data-col]').forEach(f => f.classList.toggle('sel', !!ST.sel && ST.sel.t === 'c' && ST.sel.id === f.dataset.col));
  c.querySelectorAll('[data-vl]').forEach(f => f.classList.toggle('sel', !!ST.sel && ST.sel.t === 'b' && ST.sel.id === f.dataset.vl));
  c.querySelectorAll('[data-viga]').forEach(f => f.classList.toggle('sel', !!ST.sel && ST.sel.t === 'v' && ST.sel.id === f.dataset.viga));
  const l = c.querySelector('[data-losa]'); if (l) l.classList.toggle('sel', !!ST.sel && ST.sel.t === 'l');
  if (ST.tab === 'fot') panel();
}
// lectura y escritura de los campos (rutas tipo "els.3.c")
function leer(path){
  const P = ST.P, k = path.split('.');
  if (k[0] === 'vigas' && ['libre', 'paso', 'desp'].includes(k[2])) {
    const v = P.vigas[+k[1]]; if (!v) return '';
    if (k[2] === 'libre') return libreViga(P, ST.G, v).libre;
    const g = elDeX(v.x); if (k[2] === 'paso') return g.id; return v.x - g.xr;
  }
  if (path === 'losa.libre') return libreLosa(P, ST.G).libre;
  if (path === 'losa.paso') return elDeX(P.losa.borde).id;
  if (path === 'losa.x0') return rangoLosa(P, ST.G)[0];
  if (path === 'losa.x1') return rangoLosa(P, ST.G)[1];
  if (/^els\.\d+\.l$/.test(path)) { const e = P.els[+k[1]]; if (e && e.g && e.lAuto) return P.ancho; }
  if (/^murosL\.\d+\.largo$/.test(path)) { const m = P.murosL[+k[1]]; return m ? len(sub(m.b, m.a)) : ''; }
  if (/^vigasL\.\d+\.largo$/.test(path)) { const m = P.vigasL[+k[1]]; return m ? len(sub(m.b, m.a)) : ''; }
  if (/^cortes\.\d+\.largo$/.test(path)) { const c = P.cortes[+k[1]]; if (!c) return ''; const pp = lineaCorte(P, ST.G, c).pts; let t = 0; for (let i = 0; i < pp.length - 1; i++) t += len(sub(pp[i + 1], pp[i])); return t; }
  let o = P; for (const q of k) { if (o == null) return ''; o = o[q]; } return o;
}
function elDeX(x){ const E = ST.G.els; let r = E[0]; for (const g of E) if (g.xr <= x + 1e-6) r = g; return r; }
function escribir(path, v){
  const P = ST.P, k = path.split('.');
  if (/^cortes\.\d+\.largo$/.test(path)) { const c = P.cortes[+k[1]]; if (c && v > 0.1) { const L = lineaCorte(P, ST.G, c), pp = L.pts, a0 = pp[pp.length - 2], d = sub(L.b, a0), l = len(d) || 1; let antes = 0; for (let i = 0; i < pp.length - 2; i++) antes += len(sub(pp[i + 1], pp[i])); const resto = Math.max(0.1, v - antes); c.a = L.a.slice(); c.b = add(a0, mul(d, resto / l)); delete c.x; delete c.f; } return; }
  if (/^vigasL\.\d+\.largo$/.test(path)) { const m = P.vigasL[+k[1]]; if (!m || !(v > 0.04)) return; const L0 = len(sub(m.b, m.a)); if (L0 > 1e-6) m.b = add(m.a, mul(sub(m.b, m.a), v / L0)); return; }
  // largo interior de un muro: se mueve su final (y los muros pegados a ese final)
  if (/^murosL\.\d+\.largo$/.test(path)) {
    const m = P.murosL[+k[1]]; if (!m || !(v > 0.04)) return;
    const L0 = len(sub(m.b, m.a)); if (L0 < 1e-6) return;
    const vieja = m.b.slice(), nueva = add(m.a, mul(sub(m.b, m.a), v / L0)), d = sub(nueva, vieja);
    P.murosL.forEach(w => { if (w === m) return; ['a', 'b'].forEach(q => { if (len(sub(w[q], vieja)) < 0.03) {
      // si el muro vecino sigue en la misma dirección, se corre entero; si dobla, solo se mueve la punta pegada
      const otro = q === 'a' ? 'b' : 'a', dw = sub(w[otro], w[q]), Lw = len(dw), par = Lw > 1e-6 && Math.abs((dw[0] * d[1] - dw[1] * d[0]) / (Lw * (len(d) || 1))) > 0.99;
      if (par) { const ve = w[otro].slice(); w[otro] = add(w[otro], d); P.murosL.forEach(z => { if (z !== m && z !== w) ['a', 'b'].forEach(t => { if (len(sub(z[t], ve)) < 0.03) z[t] = w[otro].slice(); }); }); }
      w[q] = nueva.slice();
    } }); });
    m.b = nueva; return;
  }
  if (k[0] === 'vigas' && ['libre', 'paso', 'desp'].includes(k[2])) {
    const vg = P.vigas[+k[1]]; if (!vg) return;
    if (k[2] === 'libre') { vg.fondo = r05(supEn(ST.G, vg.x, vg.x + vg.b).y + v); return; }
    const g = elDeX(vg.x), desp = vg.x - g.xr;
    if (k[2] === 'paso') { const n = elDe(ST.G, v); if (n) vg.x = n.xr + Math.min(desp, Math.max(0, n.xb - n.xr)); return; }
    vg.x = g.xr + v; return;
  }
  if (['losa.paso', 'losa.borde', 'losa.x0', 'losa.x1', 'losa.extra'].includes(path)) delete P.losa.rect;
  if (path === 'losa.libre') { P.losa.fondo = r05(libreLosa(P, ST.G).y + v); return; }
  // el borde (lado que da a la escalera) se mueve solo; la otra punta se queda
  const ponerBorde = b => { const r = rangoLosa(P, ST.G); if (P.losa.cubre === 'final') fijarRango(P, b, Math.max(r[1], b + 0.1)); else fijarRango(P, Math.min(r[0], b - 0.1), b); };
  if (path === 'losa.paso') { const g = elDe(ST.G, v); if (g) ponerBorde(g.xr); return; }
  if (path === 'losa.borde') { ponerBorde(v); return; }
  if (path === 'losa.x0' || path === 'losa.x1') { const r = rangoLosa(P, ST.G); if (path === 'losa.x0') fijarRango(P, v, r[1]); else fijarRango(P, r[0], v); return; }
  if (/^els\.\d+\.l$/.test(path)) { const e = P.els[+k[1]]; if (e) e.lAuto = false; }
  let o = P; for (let i = 0; i < k.length - 1; i++) o = o[k[i]]; o[k[k.length - 1]] = v;
}
const RANGOS = { x: [-2, 80], extra: [0, 5], largo: [0.05, 60], w: [0.05, 2], a: [0.05, 3], ang: [-360, 360], ri: [0.03, 8], hCorte: [0.3, 6], x0: [-5, 60], x1: [-5, 60], c: [0.005, 0.6], h: [0.03, 2], l: [0.2, 10], ancho: [0.3, 6], n0: [-100, 300], ojo: [0, 3], garganta: [0, 0.8], e: [0.02, 2], alto: [0, 40], b: [0.05, 2], fondo: [-100, 300], libre: [0.1, 20], borde: [-5, 50], desp: [-1, 5] };
function aplicar(el, fin){
  const u = el.dataset.u, path = el.dataset.b, k = /\.cs\.\d+$/.test(path) ? 'c' : path.split('.').pop();
  let v;
  if (u === 'chk') v = el.checked;
  else if (u === 't' || u === 's') v = el.value;
  else if (u === 'n') v = isNaN(+el.value) ? el.value : +el.value;
  else {
    v = num(el.value);
    if (u === 'm0' && (el.value.trim() === '' || v === 0)) v = 0;
    else {
      if (isNaN(v)) { el.classList.add('mal'); return; }
      if (u === 'cm') v = v / 100;
      const r = RANGOS[k] || (k === 'h' ? RANGOS.h : null);
      if (r && (v < r[0] || v > r[1]) && !(k === 'h' && path.startsWith('vigas'))) { el.classList.add('mal'); return; }
    }
  }
  el.classList.remove('mal');
  if (path === 'losa.on' && v) ST.sel = { t: 'l' };
  if (path === 'losa.on' && v && !ST.P.losa.on && !(ST.P.losa.fondo > ST.P.n0 + 0.5)) { ST.P.losa.fondo = r05(ST.G.yTop - (ST.P.losa.e || 0.2)); ST.P.losa.borde = r05(Math.max(0.6, ST.G.xEnd * 0.4)); }
  if (u === 't') { escribir(path, v); if (path === 'nombre') titulo(v || 'Escalera'); guardar(); return; }
  if (!fin && (u === 'chk' || u === 'n' || u === 's')) return;
  const estructural = u === 'chk' || path.endsWith('.g') || path.endsWith('.pz') || path.endsWith('.n') || path.endsWith('.ang') || path === 'losa.on' || path.endsWith('.largo');
  if (fin) cambiar(() => escribir(path, v), { snap: ST.snap || foto(), panel: estructural });
  else { escribir(path, v); normalizar(ST.P); recalcular(); refrescarPanel(el); }
  if (fin) ST.snap = foto();
}
const G_c = g => Math.max(...ST.G.els.filter(q => q.id === g.id).map(q => q.c));
function refrescarPanel(activo){
  const c = ST.root && ST.root.querySelector('#ePanel'); if (!c || !ST.P) return;
  c.querySelectorAll('[data-b]').forEach(el => {
    if (el === activo || el === document.activeElement) return;
    const u = el.dataset.u, v = leer(el.dataset.b);
    if (u === 'chk') el.checked = !!v;
    else if (u === 't' || u === 's' || u === 'n') el.value = v == null ? '' : v;
    else if (u === 'cm') el.value = isFinite(v) ? cm(v) : '';
    else if (u === 'm0') el.value = v > 0 ? m2(v) : '';
    else el.value = isFinite(v) ? m2(v) : '';
  });
  const r = c.querySelector('#eRes');
  if (r) { const s = resumen(ST.P, ST.G); r.innerHTML = `<b>${s.nCP} contrapasos</b> · sube <b>${m2(s.alto)} m</b> (de ${nivelTxt(ST.P.n0)} a ${nivelTxt(ST.G.yTop)})<br>Recorrido ${m2(s.des)} m · contrapaso promedio ${cm(s.prom)} cm`; }
  const o = c.querySelector('#eObs');
  if (o) o.innerHTML = revisar(ST.P, ST.G).map(q => `<li class="${q.n}">${escH(q.t)}</li>`).join('');
  c.querySelectorAll('[data-fila]').forEach(f => { const g = elDe(ST.G, f.dataset.fila); f.classList.toggle('mal', !!g && (G_c(g) > 0.18 || (g.t === 'p' && g.e.h < 0.25))); });
}
function nuevoElemento(t){
  const P = ST.P, s = ST.sel && ST.sel.t === 'e' ? P.els.findIndex(e => e.id === ST.sel.id) : -1;
  const pos = s >= 0 && P.els[s].t !== 'f' ? s + 1 : P.els.length - 1;
  const ref = [...P.els.slice(0, pos)].reverse().find(e => e.t === 'p') || P.els.find(e => e.t === 'p') || { c: 0.175, h: 0.25 };
  return { pos, ref };
}
function clicPanel(e){
  const P = ST.P; if (!P) return;
  const fila = e.target.closest('[data-fila]');
  if (fila && !e.target.closest('input,select,button')) seleccionar({ t: 'e', id: fila.dataset.fila });
  else if (fila && e.target.matches('input,select')) { if (!ST.sel || ST.sel.id !== fila.dataset.fila) { ST.sel = { t: 'e', id: fila.dataset.fila }; marcarSel(); pedir(); } }
  const tv = e.target.closest('[data-viga]'); if (tv && !e.target.closest('[data-quitarv]') && (!ST.sel || ST.sel.id !== tv.dataset.viga)) { ST.sel = { t: 'v', id: tv.dataset.viga }; marcarSel(); pedir(); }
  const tl = e.target.closest('[data-losa]'); if (tl && (!ST.sel || ST.sel.t !== 'l')) { ST.sel = { t: 'l' }; marcarSel(); pedir(); }
  const q = e.target.closest('[data-quitar]');
  if (q) { const id = q.dataset.quitar; if (P.els.filter(x => x.t !== 'f').length <= 1) return aviso('La escalera necesita al menos un paso'); return cambiar(() => { P.els = P.els.filter(x => x.id !== id); if (ST.sel && ST.sel.id === id) ST.sel = null; }); }
  const qm = e.target.closest('[data-quitarm]'); if (qm) return cambiar(() => { P.murosL = P.murosL.filter(m => m.id !== qm.dataset.quitarm); if (ST.sel && ST.sel.id === qm.dataset.quitarm) ST.sel = null; });
  const tm = e.target.closest('[data-muro]'); if (tm && !qm && !e.target.closest('input') && (!ST.sel || ST.sel.id !== tm.dataset.muro)) { ST.sel = { t: 'w', id: tm.dataset.muro }; marcarSel(); pedir(); }
  const qk = e.target.closest('[data-quitark]'); if (qk) return cambiar(() => { P.cortes = P.cortes.filter(c => c.id !== qk.dataset.quitark); if (P.corteVer === qk.dataset.quitark) P.corteVer = 'A'; });
  const qc = e.target.closest('[data-quitarc]'); if (qc) return cambiar(() => { P.columnas = P.columnas.filter(c => c.id !== qc.dataset.quitarc); });
  const qvl = e.target.closest('[data-quitarvl]'); if (qvl) return cambiar(() => { P.vigasL = P.vigasL.filter(c => c.id !== qvl.dataset.quitarvl); });
  const tc = e.target.closest('[data-col]'); if (tc && !e.target.closest('input') && (!ST.sel || ST.sel.id !== tc.dataset.col)) { ST.sel = { t: 'c', id: tc.dataset.col }; marcarSel(); pedir(); }
  const tvl = e.target.closest('[data-vl]'); if (tvl && !e.target.closest('input') && (!ST.sel || ST.sel.id !== tvl.dataset.vl)) { ST.sel = { t: 'b', id: tvl.dataset.vl }; marcarSel(); pedir(); }
  const qv = e.target.closest('[data-quitarv]'); if (qv) return cambiar(() => { P.vigas = P.vigas.filter(v => v.id !== qv.dataset.quitarv); });
  const cb = e.target.closest('[data-cubre]'); if (cb) return cambiar(() => { P.losa.cubre = cb.dataset.cubre; delete P.losa.x0; delete P.losa.x1; });
  const f = e.target.closest('[data-foto]'); if (f) return verFoto(f.dataset.foto);
  const nb = e.target.closest('[data-nota]'); if (nb) { const q = P.notas.find(n => n.id === nb.dataset.nota); if (q && ST.vista !== 'todo' && ST.vista !== q.vista) { ST.vista = q.vista; ST.root.querySelector('.ev').dataset.v = q.vista; marcarVistas(); barra(); } return editarNota(nb.dataset.nota); }
  const a = e.target.closest('[data-acc]'); if (!a) return;
  const k = a.dataset.acc;
  if (k === 'paso') { const { pos, ref } = nuevoElemento(); const id = uid(); cambiar(() => { P.els.splice(pos, 0, { id, t: 'p', c: ref.c, h: ref.h }); ST.sel = { t: 'e', id }; }); const fi = ST.root.querySelector(`[data-fila="${id}"]`); if (fi) fi.scrollIntoView({ block: 'nearest' }); }
  else if (k === 'varios') varios();
  else if (k === 'desc') { const { pos, ref } = nuevoElemento(); const id = uid(); cambiar(() => { P.els.splice(pos, 0, { id, t: 'd', c: ref.c, l: P.ancho, g: 0 }); ST.sel = { t: 'e', id }; }); }
  else if (k === 'curvo') { const { pos, ref } = nuevoElemento(); const id = uid(); cambiar(() => { P.els.splice(pos, 0, { id, t: 'v', c: ref.c, n: 6, ri: 0.30, ang: 90 }); ST.sel = { t: 'e', id }; }); }
  else if (k === 'igualar') igualar();
  else if (k === 'viga') { const g = ST.sel && ST.sel.t === 'e' ? elDe(ST.G, ST.sel.id) : ST.G.els[Math.floor(ST.G.els.length * 0.6)], id = uid(); cambiar(() => { P.vigas.push({ id, x: g.xr, b: 0.25, h: 0.40, fondo: r05(g.y1 + 2.2) }); ST.sel = { t: 'v', id }; }); }
  else if (k === 'lauto') { const id = a.dataset.id; cambiar(() => { const e = P.els.find(q => q.id === id); if (e) e.lAuto = true; }); }
  else if (k === 'lado') { const sd = a.dataset.s; cambiar(() => { muroLargo(ST.G, P, sd); }); aviso('Muro agregado: borra o arrastra los tramos que no van'); }
  else if (k === 'voltearcorte' || k === 'anchocorte' || k === 'largocorte') { const o = P.cortes.find(q => q.id === a.dataset.id); if (!o) return; const G = ST.G;
    cambiar(() => {
      if (k !== 'voltearcorte') delete o.q;
      if (k === 'voltearcorte') o.flip = !o.flip;
      else if (k === 'anchocorte' && esCurva(G)) { delete o.a; delete o.b; delete o.x; delete o.f; o.flip = false; }
      else if (k === 'anchocorte') { const L = lineaCorte(P, G, o), mid = mul(add(L.a, L.b), 0.5); o.x = r05(Math.max(0, Math.min(G.xEnd, proyectar(G, mid).x))); delete o.a; delete o.b; delete o.f; o.flip = false; }
      else if (esCurva(G) || tramoRecto(G) < 1.0) {
        // curva o caracol: por el centro, de lado a lado de toda la planta (se ven los peldaños subiendo a cada lado)
        const bx = cajaPlanta(P, G), cx = (bx[0] + bx[2]) / 2, cy = (bx[1] + bx[3]) / 2, ancho = bx[2] - bx[0] >= bx[3] - bx[1];
        o.a = ancho ? [r05(bx[0] + 0.3), r05(cy)] : [r05(cx), r05(bx[1] + 0.3)]; o.b = ancho ? [r05(bx[2] - 0.3), r05(cy)] : [r05(cx), r05(bx[3] - 0.3)]; o.flip = false; delete o.x; delete o.f; }
      else { // a lo largo del primer tramo, por el costado que se ve, mirando hacia la escalera
        const q = G.pz[0] || { p0: [0, 0], d: [0, 1], x0: 0, x1: G.xEnd }, n = rot(q.d), off = G.hw * 0.5;
        // hasta donde el tramo sigue recto
        let j = 0; while (j + 1 < G.pz.length && dot(G.pz[j + 1].d, q.d) > 0.999) j++; const fin = j === G.pz.length - 1 ? G.xEnd + 0.8 : G.pz[j].x1;
        o.a = add(add(q.p0, mul(q.d, -0.5)), mul(n, off)); o.b = add(add(q.p0, mul(q.d, fin - q.x0)), mul(n, off)); o.flip = false; delete o.x; delete o.f; }
    }); verCorte(o.id); }
  else if (k === 'losanivel') { cambiar(() => { P.losa.fondo = r05(ST.G.yTop - P.losa.e); }); aviso('Losa a nivel de la llegada'); }
  else if (k === 'resetA') { cambiar(() => { delete P.corteA.a; delete P.corteA.b; }); verCorte('A'); }
  else if (k === 'siguecorte') { const o = P.cortes.find(q => q.id === a.dataset.id); if (!o) return; const G = ST.G;
    // por la línea de huella, corrida hacia un costado, quebrando donde gira la escalera (L, U, tres tramos)
    cambiar(() => { const base = [enX(G, -0.4).p]; G.pz.forEach((q, i) => { if (i && dot(q.d, G.pz[i - 1].d) < 0.999) base.push(q.p0); }); base.push(add(G.pEnd, mul(G.dEnd, 0.6)));
      const of = desplazar(base, G.hw * 0.5), pts = (of ? of.O : base).map(q => [r05(q[0]), r05(q[1])]);
      o.a = pts[0]; o.b = pts[pts.length - 1]; o.q = pts.slice(1, -1); o.flip = false; delete o.x; delete o.f; ST.sel = { t: 'k', id: o.id }; });
    verCorte(o.id); }
  else if (k === 'quiebre' || k === 'sinquiebre') { const o = P.cortes.find(q => q.id === a.dataset.id); if (!o) return;
    cambiar(() => { const L = lineaCorte(P, ST.G, o); o.a = L.a.slice(); o.b = L.b.slice(); delete o.x; delete o.f;
      if (k === 'sinquiebre') { delete o.q; return; }
      // el último tramo se parte en dos y dobla en ángulo recto (forma de L); luego se ajusta jalando el cuadrito
      const pp = L.pts, a0 = pp[pp.length - 2], b0 = pp[pp.length - 1], d = sub(b0, a0), l = len(d) || 1, uu = mul(d, 1 / l), mid = add(a0, mul(uu, l / 2));
      o.q = (o.q || []).concat([[r05(mid[0]), r05(mid[1])]]); const nb = add(mid, mul(rot(uu), -(o.flip ? -1 : 1) * l / 2)); o.b = [r05(nb[0]), r05(nb[1])]; ST.sel = { t: 'k', id: o.id }; });
    verCorte(o.id); }
  else if (k === 'vercorte') { verCorte(a.dataset.id); panel(); }
  else if (k === 'derecho') { const id = a.dataset.id, L = P[a.dataset.k]; cambiar(() => { const o = L.find(q => q.id === id); if (!o) return; const d = sub(o.b, o.a), l = len(d);
      // al ángulo recto más cercano (0°, 90°, 180°, 270°), con el mismo largo; el inicio se queda
      const ang = Math.round(Math.atan2(d[1], d[0]) / (Math.PI / 2)) * (Math.PI / 2); o.b = [r05(o.a[0] + Math.cos(ang) * l), r05(o.a[1] + Math.sin(ang) * l)]; }); aviso('Quedó derecho'); }
  else if (k === 'voltear') { const id = a.dataset.id; cambiar(() => { const m = P.murosL.find(q => q.id === id); if (m) m.flip = !m.flip; }); }
  else if (k === 'col' || k === 'vigaL') { const t = k === 'col' ? 'col' : 'viga'; ST.modoMuro = ST.modoMuro && ST.modoMuro.tipo === t ? null : { a: null, tipo: t }; ST.modoNota = false; if (ST.modoMuro && !['planta', 'todo'].includes(ST.vista)) { ST.vista = 'planta'; ST.root.querySelector('.ev').dataset.v = 'planta'; marcarVistas(); setTimeout(encajarTodo, 30); } barra(); panel(); pedir(); if (ST.modoMuro) aviso(t === 'col' ? 'Toca en la planta dónde va la columna' : 'Toca en la planta dónde empieza la viga'); }
  else if (k === 'muro') { ST.modoMuro = ST.modoMuro && !ST.modoMuro.tipo ? null : { a: null }; ST.modoNota = false; if (ST.modoMuro && !['planta', 'todo'].includes(ST.vista)) { ST.vista = 'planta'; ST.root.querySelector('.ev').dataset.v = 'planta'; marcarVistas(); setTimeout(encajarTodo, 30); } barra(); panel(); pedir(); if (ST.modoMuro) aviso('Toca en la planta dónde empieza el muro'); }
  else if (k === 'nota') { ST.modoNota = !ST.modoNota; barra(); panel(); if (ST.modoNota) aviso('Toca el punto de la planta o del corte donde va la nota'); }
  else if (k === 'cam') ST.root.querySelector('#efCam').click();
  else if (k === 'galfoto') ST.root.querySelector('#efGal').click();
  else if (k === 'pdf') informe();
  else if (k === 'png') imagenActual();
  else if (k === 'dxf') entregar(new Blob([dxf()], { type: 'application/dxf' }), nombreArchivo('dxf'));
  else if (k === 'json') respaldo();
  else if (k === 'm3d') aModelo3D();
  else if (k === 'compartir') { if (Comp.esRecibida(P)) return aviso('Solo ' + Comp.corto(P.comp.dueno) + ' (quien la creó) elige con quién compartirla'); clearTimeout(tGuardar); P.mod = Date.now(); BD.poner(P).then(() => Comp.compartirCon(P)); }
  else if (k === 'duplicar') { const C = normalizar(JSON.parse(JSON.stringify(P))); delete C.comp; C.id = 'E' + Date.now().toString(36) + uid().slice(0, 3); C.nombre = P.nombre + ' (copia)'; C.fotos = []; C.notas.forEach(q => { q.foto = null; q.th = null; }); C.creado = C.mod = Date.now(); BD.poner(C).then(() => { aviso('Copia creada (sin fotos)'); abrir(C); }); }
  else if (k === 'importar') { const i = ST.root.querySelector('#eJson'); i.onchange = () => importar(i.files[0]); i.click(); }
}
function varios(){
  const { pos, ref } = nuevoElemento();
  dialogo(`<h3>Agregar varios pasos iguales</h3><p>Útil cuando un tramo tiene pasos parecidos; después corriges el que salga distinto.</p>
    <label><span>Cuántos pasos</span><span class="med"><input id="vN" type="text" inputmode="numeric" value="5"></span></label>
    <label><span>Contrapaso</span><span class="med"><input id="vC" type="text" inputmode="decimal" value="${cm(ref.c)}"> cm</span></label>
    <label><span>Paso</span><span class="med"><input id="vP" type="text" inputmode="decimal" value="${cm(ref.h)}"> cm</span></label>
    <div class="fila"><button class="btn" id="vNo">Cancelar</button><button class="btn pri" id="vSi" style="background:#162EEA;color:#fff">Agregar</button></div>`, (v, fin) => {
    v.querySelector('#vNo').onclick = fin;
    v.querySelector('#vSi').onclick = () => { const n = Math.round(num(v.querySelector('#vN').value)), c = num(v.querySelector('#vC').value) / 100, h = num(v.querySelector('#vP').value) / 100;
      if (!(n >= 1 && n <= 100 && c > 0.01 && c < 0.6 && h > 0.03 && h < 2)) return aviso('Revisa las medidas');
      fin(); cambiar(() => { ST.P.els.splice(pos, 0, ...Array.from({ length: n }, () => ({ id: uid(), t: 'p', c, h }))); }); };
  });
}
function igualar(){
  const ps = ST.P.els.filter(e => e.t === 'p'); if (!ps.length) return;
  const prom = k => ps.reduce((a, e) => a + e[k], 0) / ps.length;
  dialogo(`<h3>Igualar pasos</h3><p>Pone la misma medida en todos los pasos. Deja vacío lo que no quieras cambiar. Los descansos no se tocan.</p>
    <label><span>Contrapaso<small>Incluye descansos y llegada</small></span><span class="med"><input id="iC" type="text" inputmode="decimal" placeholder="${cm(prom('c'))}"> cm</span></label>
    <label><span>Paso</span><span class="med"><input id="iP" type="text" inputmode="decimal" placeholder="${cm(prom('h'))}"> cm</span></label>
    <div class="fila"><button class="btn" id="iNo">Cancelar</button><button class="btn pri" id="iSi" style="background:#162EEA;color:#fff">Igualar</button></div>`, (v, fin) => {
    v.querySelector('#iNo').onclick = fin;
    v.querySelector('#iSi').onclick = () => { const c = num(v.querySelector('#iC').value) / 100, h = num(v.querySelector('#iP').value) / 100; fin();
      cambiar(() => ST.P.els.forEach(e => { if (c > 0.01 && c < 0.6) e.c = c; if (e.t === 'p' && h > 0.03 && h < 2) e.h = h; })); };
  });
}

/* ---------- fotos ---------- */
const leerImg = f => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = typeof f === 'string' ? f : URL.createObjectURL(f); });
function reducir(img, max, q){ const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); const r = c.toDataURL('image/jpeg', q); c.width = c.height = 1; return r; }
async function agregarFotos(files){
  if (!ST.P || !files.length) return;
  const P = ST.P, ref = refSel(); let n = 0;
  aviso(files.length > 1 ? 'Guardando ' + files.length + ' fotos…' : 'Guardando la foto…');
  for (const f of files) {
    try {
      const img = await leerImg(f), id = 'F' + Date.now().toString(36) + uid().slice(0, 4);
      const data = reducir(img, 1800, 0.82), th = reducir(img, 280, 0.7);
      if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src);
      await BD.ponerFoto({ id, pid: P.id, data });
      P.fotos.push({ id, th, ref, nota: '', t: Date.now() }); n++;
    } catch (e) { console.error(e); }
  }
  if (!n) return aviso('No se pudo guardar la foto');
  guardar(); ST.tab = 'fot'; panel(); pedir();
  aviso(n === 1 ? 'Foto guardada' + (ref !== 'g' ? ' en ' + nomRef(ref) : '') : n + ' fotos guardadas');
}
async function verFoto(id){
  const P = ST.P, f = P.fotos.find(q => q.id === id); if (!f) return;
  let data = f.th; try { const r = await BD.foto(id); if (r) data = r.data; } catch (e) {}
  const d = document.createElement('div'); d.className = 'ef-ver';
  d.innerHTML = `<div class="im"><img alt="Foto del levantamiento" src="${data}"></div><div class="lat"><b style="font-size:16px">Foto ${P.fotos.indexOf(f) + 1} de ${P.fotos.length}</b>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--tx2)">Dónde va<select class="in" id="fvRef" style="height:42px">${opcionesRef(f.ref)}</select></label>
    <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--tx2)">Nota<textarea class="in" id="fvNota" style="height:120px;padding:10px;font-size:14px" placeholder="Ej.: fisura en el contrapaso, mide 2 mm">${escH(f.nota)}</textarea></label>
    <div style="display:flex;gap:8px;margin-top:auto"><button class="btn" id="fvAnt">‹</button><button class="btn" id="fvSig">›</button><button class="btn" id="fvBorrar" style="color:#ff8a7a">Borrar</button><button class="btn btn-acc" id="fvOk" style="margin-left:auto;background:#162EEA;color:#fff">Listo</button></div></div>`;
  document.body.appendChild(d);
  const cerrar = () => { f.ref = d.querySelector('#fvRef').value; f.nota = d.querySelector('#fvNota').value.trim(); d.remove(); guardar(); if (ST.tab === 'fot') panel(); pedir(); };
  d.querySelector('#fvOk').onclick = cerrar;
  const mover = k => { cerrar(); const i = P.fotos.indexOf(f), n = P.fotos[(i + k + P.fotos.length) % P.fotos.length]; if (n && n !== f) verFoto(n.id); };
  d.querySelector('#fvAnt').onclick = () => mover(-1); d.querySelector('#fvSig').onclick = () => mover(1);
  d.querySelector('#fvBorrar').onclick = async () => { if (!confirm('¿Borrar esta foto?')) return; P.fotos = P.fotos.filter(q => q !== f); d.remove(); try { await BD.quitarFoto(f.id); } catch (e) {} guardar(); panel(); pedir(); };
}

/* ---------- tocar una cota y escribir la medida real ---------- */
// tocar una cota: escribir la medida real; se corrige en todo (planta, cortes, 3D, informe y CAD)
function editarCota(ce){
  const P = ST.P, G = ST.G, vg = ce.tipo === 'vlibre' ? P.vigas.find(q => q.id === ce.id) : null, e = ce.id ? P.els.find(q => q.id === ce.id) : null, g = ce.id ? G.els.find(q => q.id === ce.id && q.parte == null) : null;
  const objG = ce.tipo === 'libreG' ? (ce.ref.t === 'l' ? P.losa : ce.ref.t === 'v' ? P.vigas.find(q => q.id === ce.ref.id) : ce.ref.t === 'b' ? P.vigasL.find(q => q.id === ce.ref.id) : null) : null;
  const fondoDe = o => ce.ref.t === 'b' ? fondoVL(P, G, o) : o.fondo;
  let val, tit, ayuda, cmUn = false;
  if (ce.tipo === 'piso') { val = P.losa.fondo - P.n0; tit = 'Del piso al techo'; ayuda = 'Mide con la wincha desde el piso de abajo (NPT ' + nivelTxt(P.n0) + ') hasta el fondo del techo. El techo se acomoda solo.'; }
  else if (ce.tipo === 'libre') { val = libreLosa(P, G).libre; tit = 'Altura libre bajo el techo'; ayuda = 'Mide en vertical desde el escalón de abajo hasta el fondo del techo. El techo se acomoda solo.'; }
  else if (ce.tipo === 'vlibre') { if (!vg) return; val = libreViga(P, G, vg).libre; tit = 'Altura libre bajo la viga'; ayuda = 'Mide en vertical desde el escalón de abajo hasta el fondo de la viga.'; }
  else if (ce.tipo === 'libreG') { if (!objG) return; val = fondoDe(objG) - ce.base; tit = 'Altura libre'; ayuda = 'Desde el escalón de abajo hasta el fondo ' + (ce.ref.t === 'l' ? 'de la losa' : 'de la viga') + '. Se sube o baja en todo el dibujo.'; }
  else if (ce.tipo === 'paso') { if (!e || !g) return; val = g.t === 'p' ? g.e.h : g.largo; cmUn = g.t === 'p'; tit = g.t === 'p' ? 'Paso ' + g.nro : 'Largo del descanso'; ayuda = g.t === 'p' ? 'Fondo de la huella, en cm.' : 'Largo del descanso, en metros.'; }
  else if (ce.tipo === 'cp') { if (!e || !g) return; val = g.c; cmUn = true; tit = 'Contrapaso ' + (g.nro || ''); ayuda = 'Alto de este escalón, en cm. Todo lo de arriba sube o baja con él.'; }
  else if (ce.tipo === 'alto') { val = G.yTop - P.n0; tit = 'Altura total'; ayuda = 'Del piso de abajo al piso de llegada. Se reparte igual entre todos los contrapasos (' + G.els.length + ').'; }
  else return;
  const mostrar = cmUn ? cm(val) : m2(val);
  dialogo(`<h3>${tit}</h3><p>${ayuda}</p>
    <label><span>Medida</span><span class="med"><input id="ceV" type="text" inputmode="decimal" value="${mostrar}"> ${cmUn ? 'cm' : 'm'}</span></label>
    <div class="fila"><button class="btn" id="ceNo">Cancelar</button><button class="btn pri" id="ceSi" style="background:#162EEA;color:#fff">Aplicar</button></div>`, (v, fin) => {
    const i = v.querySelector('#ceV'); setTimeout(() => { i.focus(); i.select(); }, 60);
    const ok = () => {
      let n = num(i.value); if (!isFinite(n)) return aviso('Escribe un número');
      if (cmUn) { if (n > 2) n = n / 100; } else if (n > 15) n = n / 100;   // 25 → 0.25 m
      if (!(n > 0.02 && n < 40)) return aviso('Esa medida no se puede usar');
      fin();
      cambiar(() => {
        if (ce.tipo === 'piso') P.losa.fondo = r05(P.n0 + n);
        else if (ce.tipo === 'libre') P.losa.fondo = r05(libreLosa(P, G).y + n);
        else if (ce.tipo === 'vlibre') vg.fondo = r05(libreViga(P, G, vg).y + n);
        else if (ce.tipo === 'libreG') { const f = r05(ce.base + n); if (ce.ref.t === 'b') objG.fondo = f; else objG.fondo = f; }
        else if (ce.tipo === 'paso') { if (g.t === 'p') e.h = r05(n); else { e.l = r05(n); e.lAuto = false; } }
        else if (ce.tipo === 'cp') e.c = r05(n);
        else if (ce.tipo === 'alto') { const c = n / Math.max(1, G.els.length); P.els.forEach(q => { q.c = Math.round(c * 10000) / 10000; if (Array.isArray(q.cs)) q.cs = q.cs.map(() => Math.round(c * 10000) / 10000); }); }
      }, { panel: true });
      aviso('Medida corregida en todo el dibujo');
    };
    v.querySelector('#ceSi').onclick = ok; v.querySelector('#ceNo').onclick = fin; i.addEventListener('keydown', ev => { if (ev.key === 'Enter') ok(); });
  });
}

/* ---------- notas (punto + descripción + foto) ---------- */
function nuevaNota(vista, w){
  const P = ST.P, n = P.notas.reduce((m, q) => Math.max(m, q.n), 0) + 1, q = { id: 'N' + Date.now().toString(36) + uid().slice(0, 3), n, vista, x: w[0], y: w[1], texto: '', foto: null, th: null };
  editarNota(null, q);
}
async function editarNota(id, nueva){
  const P = ST.P, q = nueva || P.notas.find(n => n.id === id); if (!q) return;
  ST.notaSel = q.id; pedir();
  let foto = null, fotoId = q.foto, th = q.th, cambioFoto = false;
  if (fotoId) { try { const r = await BD.foto(fotoId); if (r) foto = r.data; } catch (e) {} if (!foto) foto = th; }
  dialogo(`<h3>Nota ${q.n} <small style="font-weight:500;color:var(--tx3);font-size:13px">· ${q.vista === 'planta' ? 'en la planta' : 'en el corte'}</small></h3>
    <textarea id="nTxt" class="in" style="width:100%;height:96px;padding:10px;font-size:15px;border-radius:10px;resize:vertical" placeholder="Ej.: fisura en el contrapaso · falta pasamanos · humedad a 0.80 m">${escH(q.texto)}</textarea>
    <div id="nFoto" style="margin-top:10px"></div>
    <div class="fila">${nueva ? '' : '<button class="btn" id="nBor" style="color:#ff8a7a">Eliminar</button>'}<span style="flex:1"></span><button class="btn" id="nNo">Cancelar</button><button class="btn pri" id="nSi" style="background:#162EEA;color:#fff">Guardar</button></div>`, (v, fin) => {
    const txt = v.querySelector('#nTxt'); setTimeout(() => txt.focus(), 80);
    const pedirFoto = cam => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; if (cam) i.setAttribute('capture', 'environment');
      i.onchange = async () => { const f = i.files[0]; if (!f) return; try { const img = await leerImg(f); foto = reducir(img, 1800, 0.82); th = reducir(img, 280, 0.7); if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src); cambioFoto = true; zona(); } catch (e) { aviso('No se pudo leer la foto'); } }; i.click(); };
    const zona = () => {
      const z = v.querySelector('#nFoto');
      z.innerHTML = (foto ? `<img src="${foto}" alt="Foto de la nota" style="display:block;width:100%;max-height:34vh;object-fit:contain;border-radius:10px;background:#000;margin-bottom:8px;cursor:zoom-in" id="nImg">` : '') +
        `<div style="display:flex;gap:8px"><button class="btn" id="nCam" style="flex:1">📷 ${foto ? 'Otra foto' : 'Tomar foto'}</button><button class="btn" id="nGal" style="flex:1">Desde la galería</button>${foto ? '<button class="btn" id="nQui">Quitar</button>' : ''}</div>`;
      z.querySelector('#nCam').onclick = () => pedirFoto(true); z.querySelector('#nGal').onclick = () => pedirFoto(false);
      if (z.querySelector('#nQui')) z.querySelector('#nQui').onclick = () => { foto = null; th = null; cambioFoto = true; zona(); };
      if (z.querySelector('#nImg')) z.querySelector('#nImg').onclick = () => { const d = document.createElement('div'); d.className = 'ef-ver'; d.style.gridTemplateColumns = '1fr'; d.innerHTML = `<div class="im"><img src="${foto}" alt="Foto de la nota"></div>`; d.onclick = () => d.remove(); document.body.appendChild(d); };
    };
    zona();
    const cerrar = () => { ST.notaSel = null; fin(); pedir(); };
    v.querySelector('#nNo').onclick = cerrar;
    if (!nueva) v.querySelector('#nBor').onclick = async () => { if (!confirm('¿Eliminar la nota ' + q.n + '?')) return; cerrar(); if (q.foto) { try { await BD.quitarFoto(q.foto); } catch (e) {} } cambiar(() => { ST.P.notas = ST.P.notas.filter(n => n.id !== q.id); }, { panel: true }); };
    v.querySelector('#nSi').onclick = async () => {
      const t = txt.value.trim();
      if (nueva && !t && !foto) return cerrar();
      let nuevoId = q.foto;
      if (cambioFoto) {
        if (q.foto) { try { await BD.quitarFoto(q.foto); } catch (e) {} }
        nuevoId = null;
        if (foto) { nuevoId = 'F' + Date.now().toString(36) + uid().slice(0, 4); try { await BD.ponerFoto({ id: nuevoId, pid: P.id, data: foto }); } catch (e) { aviso('No se pudo guardar la foto'); nuevoId = null; th = null; } }
      }
      cerrar();
      cambiar(() => { const o = nueva ? q : ST.P.notas.find(n => n.id === q.id); if (!o) return; o.texto = t; o.foto = nuevoId; o.th = nuevoId ? th : null; if (nueva) ST.P.notas.push(o); });
      if (ST.tab !== 'not') { ST.tab = 'not'; panel(); }
      aviso('Nota ' + q.n + ' guardada');
    };
  });
}

/* ---------- al Modelo 3D ---------- */
function carasModelo(){
  const muros = V.d3 ? V.d3.muros : true; if (V.d3) V.d3.muros = true;
  const { F } = escena(); if (V.d3) V.d3.muros = muros; V.d3c = null;
  const out = [];
  F.forEach(c => {
    // de la escena (X, alto, −Y) a Flexio (X, Y, Z arriba), con la cara mirando hacia afuera del sólido
    let pts = c.pts.map(q => [q[0], -q[2], q[1]]); const cen = [c.cen[0], -c.cen[2], c.cen[1]];
    const a = pts[0], b = pts[1], d = pts[2], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const nn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], cc = pts.reduce((s2, q) => [s2[0] + q[0], s2[1] + q[1], s2[2] + q[2]], [0, 0, 0]).map(v => v / pts.length);
    if (nn[0] * (cc[0] - cen[0]) + nn[1] * (cc[1] - cen[1]) + nn[2] * (cc[2] - cen[2]) < 0) pts = pts.reverse();
    out.push({ pts, mat: c.ref && c.ref.t === 'e' ? 21 : 0 });
  });
  return out;
}
function aModelo3D(){
  if (!ST.P) return;
  if (!(window.ArkiPro && window.ArkiPro.aModelo3D)) return aviso('Esto funciona dentro de ArkiPro');
  window.ArkiPro.aModelo3D(carasModelo(), ST.P.nombre);
}

/* ===================== EXPORTAR ===================== */
function nombreArchivo(ext){ return ((ST.P.nombre || 'Escalera').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '_') || 'Escalera') + '.' + ext; }
async function entregar(blob, nombre){
  if (window.ArkiPro && window.ArkiPro.entregar) return window.ArkiPro.entregar(blob, nombre);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
function exportar(){
  if (!ST.P) return aviso('Primero abre o crea una escalera');
  dialogo(`<h3>Exportar «${escH(ST.P.nombre)}»</h3><p>Se guarda en Documentos/ArkiPro y puedes compartirlo. Funciona sin internet.</p>
    <div style="display:grid;gap:8px"><button class="btn" data-x="pdf" style="height:48px;justify-content:flex-start;background:#162EEA;color:#fff">Informe PDF: planta, corte, 3D, medidas y fotos</button>
    <button class="btn" data-x="png" style="height:44px;justify-content:flex-start">Imagen de lo que ves (PNG)</button>
    <button class="btn" data-x="dxf" style="height:44px;justify-content:flex-start">Planta y corte para AutoCAD (DXF)</button>
    <button class="btn" data-x="json" style="height:44px;justify-content:flex-start">Copia de respaldo (.json)</button></div>
    <p style="margin:12px 0 0">Para armar una lámina a escala con tu rótulo, ve a <b>Láminas</b> y elige «Escalera».</p>
    <div class="fila"><button class="btn" data-x="no">Cerrar</button></div>`, (v, fin) => {
    v.querySelectorAll('[data-x]').forEach(b => b.onclick = () => { fin(); const k = b.dataset.x; if (k === 'pdf') informe(); else if (k === 'png') imagenActual(); else if (k === 'dxf') entregar(new Blob([dxf()], { type: 'application/dxf' }), nombreArchivo('dxf')); else if (k === 'json') respaldo(); });
  });
}
async function respaldo(){
  const P = JSON.parse(JSON.stringify(ST.P));
  for (const f of P.fotos) { try { const r = await BD.foto(f.id); if (r) f.data = r.data; } catch (e) {} }
  for (const q of P.notas) { if (q.foto) { try { const r = await BD.foto(q.foto); if (r) q.fotoData = r.data; } catch (e) {} } }
  await entregar(new Blob([JSON.stringify({ arkiproEscalera: 1, P })], { type: 'application/json' }), nombreArchivo('json'));
}
async function importar(file){
  if (!file) return;
  try {
    const o = JSON.parse(await file.text()); const P = normalizar(o.P || o);
    if (!P.els || !P.els.length) throw new Error('sin datos');
    P.id = 'E' + Date.now().toString(36) + uid().slice(0, 3); P.mod = Date.now(); delete P.comp;
    for (const f of P.fotos) { if (f.data) { await BD.ponerFoto({ id: f.id, pid: P.id, data: f.data }); delete f.data; } }
    for (const q of P.notas) { if (q.fotoData) { await BD.ponerFoto({ id: q.foto, pid: P.id, data: q.fotoData }); delete q.fotoData; } }
    await BD.poner(P); aviso('Escalera abierta desde la copia'); abrir(P);
  } catch (e) { console.error(e); aviso('Ese archivo no es una copia de escalera de ArkiPro'); }
}
function imagenActual(){
  const k = ST.vista === 'todo' ? null : ST.vista;
  const c = document.createElement('canvas');
  if (k) { const v = V[k]; c.width = v.cv.width; c.height = v.cv.height; c.getContext('2d').drawImage(v.cv, 0, 0); }
  else { const r = ST.root.querySelector('.ev').getBoundingClientRect(), dpr = V.planta.cv.width / (V.planta.cv.clientWidth || 1); c.width = r.width * dpr; c.height = r.height * dpr; const x = c.getContext('2d'); x.fillStyle = '#DDE1DD'; x.fillRect(0, 0, c.width, c.height); ['planta', 'd3', 'corte'].forEach(q => { const b = V[q].cv.getBoundingClientRect(); x.drawImage(V[q].cv, (b.left - r.left) * dpr, (b.top - r.top) * dpr, b.width * dpr, b.height * dpr); }); }
  c.toBlob(b => entregar(b, nombreArchivo('png')), 'image/png');
}
// imagen a escala para Láminas
async function imagen(tipo, id){
  if (id && (!ST.P || ST.P.id !== id)) { const P = (await BD.todas()).find(p => p.id === id); if (!P) return null; return conProyecto(normalizar(P), () => imagen(tipo)); }
  if (!ST.P) { let id = null; try { id = localStorage.getItem('arkipro-esc-ultima'); } catch (e) {} const L = (await BD.todas()).map(normalizar).sort((a, b) => b.mod - a.mod); const P = L.find(p => p.id === id) || L[0]; if (!P) return null; return conProyecto(P, () => imagen(tipo)); }
  const P = ST.P, G = ST.G, sel = ST.sel; ST.sel = null;
  try {
    if (tipo === '3d') { const c = document.createElement('canvas'); c.width = 1800; c.height = 1300; dib3D(c.getContext('2d'), c.width, c.height, (V.d3 && V.d3.cam) || camaraInicial(), { u: 2, fondo: '#ffffff' }); return { img: c.toDataURL('image/jpeg', 0.92), mPorPx: null, tit: 'Escalera · vista 3D' }; }
    const kT = String(tipo).startsWith('corte:') ? (P.cortes || []).find(q => q.id === tipo.slice(6)) : tipo === 'corte' && aRecto(P, G) ? P.corteA : null;
    if (String(tipo).startsWith('corte:') && !kT) return null;
    const b = tipo === 'planta' ? cajaPlanta(P, G) : kT ? cajaCorteT(P, G, kT) : cajaCorte(P, G), k = 200, W = Math.min(4200, Math.ceil((b[2] - b[0]) * k)), H = Math.min(4200, Math.ceil((b[3] - b[1]) * k)), kk = Math.min(k, W / (b[2] - b[0]), H / (b[3] - b[1]));
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    const T = { k: kk, ox: -b[0] * kk, oy: b[3] * kk, fs: 0.10 * kk, u: 0.009 * kk };
    if (tipo === 'planta') dibPlanta(x, T, {}); else if (kT) dibCorteT(x, T, {}, kT); else dibCorte(x, T, {});
    return { img: c.toDataURL('image/jpeg', 0.93), mPorPx: 1 / kk, tit: tipo === 'planta' ? 'Planta de escalera' : kT ? 'Corte ' + kT.n + '-' + kT.n + ' de escalera' : 'Corte A-A de escalera' };
  } finally { ST.sel = sel; }
}
function conProyecto(P, fn){ const viejo = { P: ST.P, G: ST.G, U: ST.U, sel: ST.sel }; ST.P = P; ST.G = geo(P); ST.U = losaInf(P, ST.G); ST.sel = null; return Promise.resolve(fn()).finally(() => Object.assign(ST, viejo)); }

// ----- DXF (metros, por capas) -----
function dxf(){
  const P = ST.P, G = ST.G, U = ST.U, out = ['0', 'SECTION', '2', 'ENTITIES'];
  const sinT = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '');
  const L = (c, a, b) => out.push('0', 'LINE', '8', c, '10', a[0].toFixed(4), '20', a[1].toFixed(4), '30', '0', '11', b[0].toFixed(4), '21', b[1].toFixed(4), '31', '0');
  const PL = (c, pts, cerrar) => { for (let i = 0; i < pts.length - 1; i++) L(c, pts[i], pts[i + 1]); if (cerrar && pts.length > 2) L(c, pts[pts.length - 1], pts[0]); };
  const TX = (c, p, h, t) => out.push('0', 'TEXT', '8', c, '10', p[0].toFixed(4), '20', p[1].toFixed(4), '30', '0', '40', h.toFixed(3), '1', sinT(t));
  // planta
  G.els.forEach(g => { L('ESC-PASOS', g.riser[0], g.riser[1]); if (g.t === 'p' && g.cen) TX('ESC-TEXTO', sub(g.cen, mul(g.n, G.hw * 0.5)), 0.07, String(g.nro)); });
  G.L.concat(G.R).forEach(pl => PL('ESC-CONTORNO', pl));
  ['izq', 'der'].forEach(sd => { const M = P.muros[sd]; if (!M.on) return; (lados(sd) > 0 ? G.L : G.R).forEach(pl => { const of = desplazar(pl, lados(sd) * M.e); if (of) { PL('ESC-MUROS', of.O); L('ESC-MUROS', of.P[0], of.O[0]); L('ESC-MUROS', of.P[of.P.length - 1], of.O[of.O.length - 1]); } }); });
  P.murosL.forEach(m => PL('ESC-MUROS', muroPoly(G, m).poly, true));
  (P.columnas || []).forEach((c, i) => { PL('ESC-COLUMNAS', colPoly(c), true); TX('ESC-TEXTO', c.p, 0.1, 'C-' + (i + 1)); });
  (P.vigasL || []).forEach((v, i) => { PL('ESC-VIGAS', vlPoly(v), true); TX('ESC-TEXTO', mul(add(v.a, v.b), 0.5), 0.1, 'V-' + (P.vigas.length + i + 1)); });
  const eMax = Math.max(P.muros.izq.on ? P.muros.izq.e : 0, P.muros.der.on ? P.muros.der.e : 0);
  P.vigas.forEach((v, i) => franja(G, v.x, v.x + v.b, G.hw + eMax + 0.1).forEach(q => { PL('ESC-VIGAS', q, true); TX('ESC-TEXTO', q[0], 0.1, 'V-' + (i + 1)); }));
  if (P.losa.on) losaPlanta(P, G, eMax + 0.05).forEach(q => PL('ESC-LOSA', q, true));
  TX('ESC-TEXTO', add(enX(G, -0.4).p, [0.05, 0]), 0.1, 'NPT ' + nivelTxt(P.n0)); TX('ESC-TEXTO', add(G.pEnd, mul(G.dEnd, 0.5)), 0.1, 'LLEGA NPT ' + nivelTxt(G.yTop));
  // corte, a la derecha de la planta
  const bp = cajaPlanta(P, G), ox = bp[2] + 1.5 + 1.0, oy = -P.n0 + bp[1] + 1.0, C = p => [p[0] + ox, p[1] + oy];
  const perfil = [[0, P.n0]]; G.els.forEach(g => { perfil.push([g.xr, g.y0], [g.xr, g.y1]); if (g.xb > g.xr) perfil.push([g.xb, g.y1]); });
  const xF = U ? U.xFin : G.xEnd + 0.6; perfil.push([xF, G.yTop]);
  PL('ESC-CORTE', perfil.map(C));
  if (U) { PL('ESC-CORTE', U.pts.map(C)); L('ESC-CORTE', C([xF, G.yTop]), C([xF, U.yU])); L('ESC-CORTE', C(U.pts[U.pts.length - 1]), C([xF, U.yU])); }
  L('ESC-CORTE', C([-1, P.n0]), C([0, P.n0]));
  P.vigas.forEach((v, i) => { PL('ESC-VIGAS', [[v.x, v.fondo], [v.x + v.b, v.fondo], [v.x + v.b, v.fondo + v.h], [v.x, v.fondo + v.h]].map(C), true); TX('ESC-TEXTO', C([v.x, v.fondo + v.h + 0.08]), 0.1, 'V-' + (i + 1)); });
  if (P.losa.on) { const r = rangoLosa(P, G); PL('ESC-LOSA', [[r[0], P.losa.fondo], [r[1], P.losa.fondo], [r[1], P.losa.fondo + P.losa.e], [r[0], P.losa.fondo + P.losa.e]].map(C), true); }
  G.els.forEach(g => { if (g.t === 'p') TX('ESC-TEXTO', C([g.xa + 0.02, g.y1 + 0.03]), 0.05, `${g.nro}: CP ${cm(g.e.c)} P ${cm(g.e.h)}`); });
  TX('ESC-TEXTO', C([-0.9, P.n0 + 0.05]), 0.1, 'NPT ' + nivelTxt(P.n0)); TX('ESC-TEXTO', C([G.xEnd + 0.1, G.yTop + 0.05]), 0.1, 'NPT ' + nivelTxt(G.yTop));
  TX('ESC-TEXTO', C([0, P.n0 - 0.4]), 0.12, 'CORTE ' + sinT(P.nombre));
  out.push('0', 'ENDSEC', '0', 'EOF');
  return out.join('\r\n');
}

// ----- PDF -----
function pdfDe(canvases){
  const enc = new TextEncoder(), partes = [], ofs = []; let n = 0;
  const poner = v => { const b = typeof v === 'string' ? enc.encode(v) : v; partes.push(b); n += b.length; };
  const obj = (i, cuerpo) => { ofs[i] = n; poner(`${i} 0 obj\n`); cuerpo(); poner('\nendobj\n'); };
  return (async () => {
    poner('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    const N = canvases.length, kids = canvases.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
    obj(1, () => poner('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => poner(`<< /Type /Pages /Kids [${kids}] /Count ${N} >>`));
    for (let i = 0; i < N; i++) {
      const { cv, mm } = canvases[i];
      const jpg = new Uint8Array(await (await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.9))).arrayBuffer());
      const W = (mm[0] / 25.4 * 72).toFixed(2), H = (mm[1] / 25.4 * 72).toFixed(2), b = 3 + i * 3, cont = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
      obj(b, () => poner(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${b + 1} 0 R >> >> /Contents ${b + 2} 0 R >>`));
      obj(b + 1, () => { poner(`<< /Type /XObject /Subtype /Image /Width ${cv.width} /Height ${cv.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); poner(jpg); poner('\nendstream'); });
      obj(b + 2, () => poner(`<< /Length ${cont.length} >>\nstream\n${cont}\nendstream`));
      cv.width = cv.height = 1;
    }
    const xr = n, tot = 3 + N * 3;
    let tabla = `xref\n0 ${tot}\n0000000000 65535 f \n`; for (let i = 1; i < tot; i++) tabla += String(ofs[i]).padStart(10, '0') + ' 00000 n \n';
    poner(`${tabla}trailer\n<< /Size ${tot} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF`);
    return new Blob(partes, { type: 'application/pdf' });
  })();
}
const ESC_LISTA = [10, 20, 25, 50, 75, 100, 125, 150, 200, 250];
async function informe(){
  if (!ST.P) return;
  aviso('Preparando el informe…');
  const P = ST.P, G = ST.G, sel = ST.sel; ST.sel = null;
  try {
    const Wm = 420, Hm = 297, s = 150 / 25.4, mm = v => v * s, paginas = [];
    const hoja = () => { const cv = document.createElement('canvas'); cv.width = Math.round(Wm * s); cv.height = Math.round(Hm * s); const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); return { cv, x }; };
    const fuente = (x, t, p, w) => { x.font = `${w || 400} ${mm(t)}px Inter, "Segoe UI", Roboto, system-ui, sans-serif`; };
    const texto = (x, t, px, py, tam, peso, col, al) => { fuente(x, tam, null, peso); x.fillStyle = col || INK; x.textAlign = al || 'left'; x.textBaseline = 'alphabetic'; x.fillText(t, mm(px), mm(py)); };
    const rotulo = (x, pag, tot) => {
      const y = Hm - 10 - 16; x.strokeStyle = INK; x.lineWidth = mm(0.5); x.strokeRect(mm(10), mm(10), mm(Wm - 20), mm(Hm - 20)); x.beginPath(); x.moveTo(mm(10), mm(y)); x.lineTo(mm(Wm - 10), mm(y)); x.stroke();
      const cols = [[0.28, 'PROYECTO', P.nombre], [0.24, 'LUGAR', P.datos.lugar || '—'], [0.13, 'LEVANTÓ', P.datos.autor || '—'], [0.10, 'FECHA', new Date().toLocaleDateString('es-PE')], [0.19, 'CONTENIDO', 'Levantamiento de escalera'], [0.06, 'HOJA', pag + '/' + tot]];
      let cx = 10; cols.forEach(([f, et, val]) => { const cw = (Wm - 20) * f; if (cx > 10) { x.lineWidth = mm(0.25); x.beginPath(); x.moveTo(mm(cx), mm(y)); x.lineTo(mm(cx), mm(Hm - 10)); x.stroke(); } texto(x, et, cx + 3, y + 5, 2.2, 600, '#777'); let t = String(val); fuente(x, 3.4, null, 700); while (t.length > 3 && x.measureText(t).width > mm(cw - 6)) t = t.slice(0, -2) + '…'; texto(x, t, cx + 3, y + 11.5, 3.4, 700); cx += cw; });
    };
    const vista = (x, tipo, r, tit) => {
      const kT = tipo.startsWith('corteT:') ? P.cortes.find(q => q.id === tipo.slice(7)) : tipo === 'corte' && aRecto(P, G) ? P.corteA : null;
      const b = tipo === 'planta' ? cajaPlanta(P, G, 0.75) : kT ? cajaCorteT(P, G, kT) : cajaCorte(P, G), bw = b[2] - b[0], bh = b[3] - b[1], aw = r[2] - 6, ah = r[3] - 14;
      const E = ESC_LISTA.find(e => bw * 1000 / e <= aw && bh * 1000 / e <= ah) || 250, k = 1000 / E * s;
      const ox = mm(r[0] + 3 + (aw - bw * 1000 / E) / 2) - b[0] * k, oy = mm(r[1] + 3 + (ah - bh * 1000 / E) / 2) + b[3] * k;
      x.save(); x.beginPath(); x.rect(mm(r[0]), mm(r[1]), mm(r[2]), mm(r[3] - 9)); x.clip();
      const T = { k, ox, oy, fs: mm(2.1), u: mm(0.2) };
      if (tipo === 'planta') dibPlanta(x, T, {}); else if (kT) dibCorteT(x, T, {}, kT); else dibCorte(x, T, {});
      x.restore(); tituloVista(x, tit, 'ESC. 1:' + E, r);
    };
    const tituloVista = (x, tit, esc, r) => { const ty = r[1] + r[3] - 3; texto(x, tit, r[0] + 3, ty, 3.6, 800); fuente(x, 3.6, null, 800); const tw = x.measureText(tit).width / s; x.strokeStyle = INK; x.lineWidth = mm(0.35); x.beginPath(); x.moveTo(mm(r[0] + 3), mm(ty + 1.3)); x.lineTo(mm(r[0] + 3 + tw), mm(ty + 1.3)); x.stroke(); if (esc) texto(x, esc, r[0] + 6 + tw, ty, 2.8, 400, '#555'); };
    const items = P.notas.slice().sort((a, b) => a.n - b.n).map(q => ({ nota: q })).concat(P.fotos.map(f => ({ f })));
    const pagsFoto = Math.ceil(items.length / 6), pagsCortes = Math.ceil((P.cortes || []).length / 3), tot = 1 + pagsCortes + pagsFoto;
    // hoja 1
    { const { cv, x } = hoja();
      vista(x, 'planta', [12, 12, 160, 140], 'PLANTA'); vista(x, 'corte', [12, 154, 246, 103], 'CORTE A-A');
      x.strokeStyle = 'rgba(29,34,38,.25)'; x.lineWidth = mm(0.2); x.beginPath(); x.moveTo(mm(174), mm(12)); x.lineTo(mm(174), mm(152)); x.moveTo(mm(12), mm(153)); x.lineTo(mm(260), mm(153)); x.moveTo(mm(260), mm(12)); x.lineTo(mm(260), mm(257)); x.stroke();
      // 3D
      { const r = [176, 12, 82, 140], c = document.createElement('canvas'); c.width = Math.round(mm(r[2])); c.height = Math.round(mm(r[3] - 10)); dib3D(c.getContext('2d'), c.width, c.height, (V.d3 && V.d3.cam) || camaraInicial(), { u: 2.2, fondo: '#ffffff' }); x.drawImage(c, mm(r[0]), mm(r[1])); tituloVista(x, 'VISTA 3D', '', r); }
      // cuadro de pasos
      { let y = 18; const x0 = 264; texto(x, 'CUADRO DE PASOS', x0, y, 3.4, 800); y += 6;
        const filas = G.els.map(g => [String(g.nro), g.t === 'p' ? (g.tv ? 'Paso curvo' : 'Paso') : g.t === 'd' ? (g.parte > 0 ? '  peldaño desc.' : 'Descanso' + (g.giro ? (g.giro > 0 ? ' izq.' : ' der.') : '')) : 'Llegada', cm(g.c), g.t === 'p' ? cm(g.e.h) : g.t === 'd' ? (g.parte > 0 ? '—' : m2(g.largo) + ' m') : '—', g.t === 'p' ? cm(2 * g.e.c + g.e.h) : '', nivelTxt(g.y1)]);
        const dosCol = filas.length > 26, porCol = dosCol ? Math.ceil(filas.length / 2) : filas.length, ws = [7, 17, 11, 12, 9, 13], cab = ['N°', 'Tipo', 'CP cm', 'P cm', '2CP+P', 'Nivel'];
        const tabla = (fs, xx, yy) => { let cx = xx; cab.forEach((c, i) => { texto(x, c, cx, yy, 2.3, 700, '#666'); cx += ws[i]; }); yy += 1.5; x.strokeStyle = INK; x.lineWidth = mm(0.25); x.beginPath(); x.moveTo(mm(xx), mm(yy)); x.lineTo(mm(xx + 69), mm(yy)); x.stroke(); yy += 4;
          fs.forEach(f => { let cx = xx; const g = G.els[+f[0] - 1], mal = g && (g.c > 0.18 || (g.t === 'p' && g.e.h < 0.25)); f.forEach((c, i) => { texto(x, c, cx, yy, 2.5, i === 0 ? 700 : 400, i > 1 && i < 4 && mal ? '#C0392B' : INK); cx += ws[i]; }); yy += 4.2; }); return yy; };
        let yf;
        if (!dosCol) yf = tabla(filas, x0, y); else { const y1 = tabla(filas.slice(0, porCol), x0, y); x.save(); const y2 = tabla(filas.slice(porCol), x0, y1 + 3); x.restore(); yf = y2; }
        y = Math.max(yf, y) + 3;
        const r = resumen(P, G);
        [`${r.nCP} contrapasos · altura ${m2(r.alto)} m`, `Recorrido ${m2(r.des)} m · ancho ${m2(P.ancho)} m`, `CP promedio ${cm(r.prom)} cm · garganta ${P.garganta > 0 ? cm(P.garganta) + ' cm' : 'sin losa'}`, P.datos.acabado ? 'Acabado: ' + P.datos.acabado : ''].filter(Boolean).forEach(t => { texto(x, t, x0, y, 2.7, 600); y += 4.3; });
        y += 2; texto(x, 'OBSERVACIONES', x0, y, 3, 800); y += 5;
        const parrafo = (t, w) => { fuente(x, 2.5, null, 400); const pal = t.split(' '); let l = ''; pal.forEach(p => { if (x.measureText(l + ' ' + p).width > mm(w) && l) { texto(x, l, x0, y, 2.5); y += 3.7; l = p; } else l = l ? l + ' ' + p : p; }); if (l) { texto(x, l, x0, y, 2.5); y += 3.7; } };
        revisar(P, G).forEach(o => { if (y < 250) parrafo('• ' + o.t, 140); });
        if (P.datos.notas && y < 245) { y += 2; texto(x, 'NOTAS', x0, y, 3, 800); y += 5; P.datos.notas.split('\n').forEach(t => { if (y < 254) parrafo(t, 140); }); }
      }
      rotulo(x, 1, tot); paginas.push({ cv, mm: [Wm, Hm] });
    }
    // hojas de cortes transversales (hasta 3 por hoja)
    for (let pc = 0; pc < pagsCortes; pc++) {
      const { cv, x } = hoja(), ks = P.cortes.slice(pc * 3, pc * 3 + 3), w = (Wm - 24) / 3;
      ks.forEach((k, i) => vista(x, 'corteT:' + k.id, [12 + i * w, 14, w - 4, 238], 'CORTE ' + k.n + '-' + k.n));
      rotulo(x, 2 + pc, tot); paginas.push({ cv, mm: [Wm, Hm] });
    }
    // hojas de fotos
    for (let pg = 0; pg < pagsFoto; pg++) {
      const { cv, x } = hoja(); texto(x, P.notas.length ? 'NOTAS Y FOTOS DEL LEVANTAMIENTO' : 'FOTOS DEL LEVANTAMIENTO', 14, 19, 4, 800);
      const fs = items.slice(pg * 6, pg * 6 + 6), cw = (Wm - 28 - 16) / 3, ch = (Hm - 20 - 16 - 16 - 10) / 2;
      for (let i = 0; i < fs.length; i++) {
        const it = fs[i], cx = 14 + (i % 3) * (cw + 8), cy = 25 + Math.floor(i / 3) * (ch + 6);
        if (it.nota) {
          const q = it.nota; let data = null; if (q.foto) { try { const r = await BD.foto(q.foto); data = r ? r.data : q.th; } catch (e) { data = q.th; } }
          x.fillStyle = COLOR_NOTA; x.beginPath(); x.arc(mm(cx + 3.5), mm(cy + 3.5), mm(3.5), 0, Math.PI * 2); x.fill(); texto(x, String(q.n), cx + 3.5, cy + 4.7, 3.4, 800, '#fff', 'center');
          texto(x, `Nota ${q.n} · en ${q.vista === 'planta' ? 'la planta' : 'el corte'}`, cx + 9, cy + 4.7, 3, 800);
          let yT = cy + 11;
          if (data) { try { const im = await leerImg(data), alto = ch - 34, k = Math.min(cw / im.width, alto / im.height); x.drawImage(im, mm(cx + (cw - im.width * k) / 2), mm(yT), mm(im.width * k), mm(im.height * k)); yT += im.height * k + 5; } catch (e) {} }
          fuente(x, 2.8); const pal = (q.texto || 'Sin descripción').replace(/\s+/g, ' ').split(' '); let l = '', lineas = 0;
          for (const w of pal) { if (x.measureText(l + ' ' + w).width > mm(cw) && l) { if (yT > cy + ch - 2) break; texto(x, l, cx, yT, 2.8); yT += 4; l = w; lineas++; } else l = l ? l + ' ' + w : w; }
          if (l && yT <= cy + ch) texto(x, l, cx, yT, 2.8);
          continue;
        }
        const f = it.f;
        let data = f.th; try { const r = await BD.foto(f.id); if (r) data = r.data; } catch (e) {}
        try { const im = await leerImg(data), k = Math.min(cw / im.width, (ch - 12) / im.height); x.drawImage(im, mm(cx + (cw - im.width * k) / 2), mm(cy), mm(im.width * k), mm(im.height * k)); } catch (e) {}
        const n = P.fotos.indexOf(f) + 1; let t = `Foto ${n} · ${nomRef(f.ref)}`; texto(x, t, cx, cy + ch - 7, 2.9, 800);
        if (f.nota) { fuente(x, 2.5); let nt = f.nota.replace(/\s+/g, ' '); while (nt.length > 3 && x.measureText(nt).width > mm(cw)) nt = nt.slice(0, -2); if (nt !== f.nota.replace(/\s+/g, ' ')) nt += '…'; texto(x, nt, cx, cy + ch - 2.5, 2.5, 400, '#444'); }
      }
      rotulo(x, 2 + pagsCortes + pg, tot); paginas.push({ cv, mm: [Wm, Hm] });
    }
    const pdf = await pdfDe(paginas);
    await entregar(pdf, nombreArchivo('pdf'));
  } catch (e) { console.error(e); aviso('No se pudo crear el informe'); }
  finally { ST.sel = sel; pedir(); }
}

/* ===================== API PARA ARKIPRO ===================== */
window.ArkiEsc = {
  montar,
  mostrar(){ ST.visible = true; if (ST.P) { titulo(ST.P.nombre); barra(); pedir(); setTimeout(pedir, 60); } else { galeria(); if (navigator.onLine) Comp.revisarNuevas(); } },
  ocultar(){ ST.visible = false; if (ST.P) { clearTimeout(tGuardar); BD.poner(ST.P).catch(() => {}); } },
  barra, exportar, imagen, carasModelo,
  asistente: () => { if (!ST.root) return; if (ST.P) cerrarEscalera(); setTimeout(asistente, 120); },
  lista: async () => (await BD.todas()).map(normalizar).sort((a, b) => b.mod - a.mod).map(P => { const r = resumen(P, geo(P)); return { id: P.id, nombre: P.nombre, mod: P.mod, nCP: r.nCP, alto: r.alto, lugar: P.datos.lugar, abierta: !!ST.P && ST.P.id === P.id, cortes: (P.cortes || []).map(k => ({ id: k.id, n: k.n })) }; }),
  // fotos de todas las escaleras (y de sus notas) para ponerlas en Láminas
  fotos: async () => {
    const L = (await BD.todas()).map(normalizar).sort((a, b) => b.mod - a.mod), out = [];
    for (const P of L) {
      const fs = [];
      await conProyecto(P, () => {
        // notas (con o sin foto) y fotos sueltas, con su descripción completa
        P.notas.slice().sort((a, b) => a.n - b.n).forEach(q => fs.push({ tipo: 'nota', n: q.n, id: q.foto && q.th ? q.foto : null, th: q.th || null, tit: ('Nota ' + q.n + (q.texto ? ': ' + q.texto : '')).slice(0, 60), titulo: 'Nota ' + q.n, texto: q.texto || '' }));
        P.fotos.forEach((f, i) => fs.push({ tipo: 'foto', n: i + 1, id: f.id, th: f.th, tit: ('Foto ' + (i + 1) + ' · ' + nomRef(f.ref) + (f.nota ? ': ' + f.nota : '')).slice(0, 60), titulo: 'Foto ' + (i + 1) + ' · ' + nomRef(f.ref), texto: f.nota || '' }));
      });
      if (fs.length) out.push({ id: P.id, nombre: P.nombre, fotos: fs });
    }
    return out;
  },
  fotoData: async id => { try { const r = await BD.foto(id); return r ? r.data : null; } catch (e) { return null; } },
  dxfTexto: async id => { if (id && (!ST.P || ST.P.id !== id)) { const P = (await BD.todas()).find(p => p.id === id); return P ? conProyecto(normalizar(P), () => dxf()) : null; } return ST.P ? dxf() : null; },
  abierta: () => !!ST.P,
  _st: ST, _v: V // para pruebas
};
})();
