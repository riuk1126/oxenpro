// Flexio — aplicación: herramientas, inferencias, gestos (lápiz / dedos / ratón), interfaz y archivos.
(function () {
  'use strict';
  const { V, Modelo, Camara, Visor, MATERIALES, MAT, ejesPlano, texCanvas, Archivos } = R3;
  const $ = id => document.getElementById(id);
  const ES_APP = !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform());
  const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
  const COL = { x: '#d63c3c', y: '#2f9b48', z: '#3157d6', extremo: '#18a84a', medio: '#14a3b8', arista: '#d63c3c', cara: '#2f6bff', paralela: '#c03fd1', eje: '#666', centro: '#18a84a' };

  // ---------------- ajustes ----------------
  const K_AJ = 'r3d-ajustes';
  const AJ = Object.assign({ unidad: 'm', lapiz: 'auto', decimales: 2, ejes: true, aristasSuaves: false, dosDedos: 'orbitar' }, leerLS(K_AJ) || {});
  function leerLS(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function guardarAjustes() { try { localStorage.setItem(K_AJ, JSON.stringify(AJ)); } catch (e) {} }

  // ---------------- estado ----------------
  const m = new Modelo();
  const cam = new Camara();
  const cvGL = $('gl'), cvOV = $('ov'), ov = cvOV.getContext('2d');
  let vis = null;
  try { vis = new Visor(cvGL); } catch (e) { setTimeout(() => alert('Tu equipo no puede mostrar 3D (WebGL): ' + e.message), 300); }
  const est = { selCaras: new Set(), selAristas: new Set(), selGrupos: new Set(), selCotas: new Set(), contexto: 0, hoverCara: 0 };
  let doc = { id: null, nombre: 'Sin título' };
  let herr = null, nombreHerr = 'seleccionar';
  let construido = -1, estVer = 0, estVerHecho = -1, pedido = false;
  let ultimoInf = null, pantallaW = 1, pantallaH = 1;
  let matActual = 1;
  const pila = [], rehacer = [];
  let modoLapiz = AJ.lapiz === 'siempre';

  function registrarMatsModelo() { for (const mm of m.mats || []) MAT.set(mm.id, mm); }

  // ---------------- unidades ----------------
  function fmt(x) {
    const u = AJ.unidad, s = x < 0 ? '-' : ''; x = Math.abs(x);
    if (u === 'cm') return s + (x * 100).toFixed(1).replace(/\.0$/, '') + ' cm';
    if (u === 'mm') return s + Math.round(x * 1000) + ' mm';
    return s + x.toFixed(AJ.decimales) + ' m';
  }
  function leerMedida(t) {
    t = String(t).trim().toLowerCase().replace(/\s+/g, '');
    const mm = t.match(/^(-?[\d.]+)(mm|cm|m)?$/); if (!mm) return NaN;
    let v = parseFloat(mm[1]); if (isNaN(v)) return NaN;
    const u = mm[2] || AJ.unidad;
    return u === 'mm' ? v / 1000 : u === 'cm' ? v / 100 : v;
  }
  // "3;4"  "3x4"  "3*4"  "3 4"  o "3,4"
  function leerPar(t) {
    t = String(t).trim().replace(/,(?=\d)/g, (t.includes(';') || t.includes('x') || t.includes('*') || /\d\s+\d/.test(t)) ? '.' : ';');
    const p = t.split(/[;x*\s]+/).filter(Boolean);
    return p.map(leerMedida);
  }

  // ---------------- historial ----------------
  function guardarDeshacer(antes) { m.asignarNuevos(); pila.push(antes); if (pila.length > 60) pila.shift(); rehacer.length = 0; cambio(); }
  function operacion(fn) { const antes = m.clonarDatos(); try { fn(); } catch (e) { console.error(e); m.cargar(JSON.parse(antes)); avisar('No se pudo: ' + e.message); return; } guardarDeshacer(antes); }
  function deshacer() { if (herr && herr.activa && herr.activa()) { herr.cancelar(); return; } if (!pila.length) return avisar('Nada que deshacer'); rehacer.push(m.clonarDatos()); m.cargar(JSON.parse(pila.pop())); registrarMatsModelo(); limpiarSel(); cambio(); avisar('Deshecho'); }
  function rehacerOp() { if (!rehacer.length) return; pila.push(m.clonarDatos()); m.cargar(JSON.parse(rehacer.pop())); registrarMatsModelo(); limpiarSel(); cambio(); avisar('Rehecho'); }
  let tGuardar = 0;
  function cambio() { pedir(); estVer++; if (!$('pCortes').classList.contains('oculto')) pintarCortes(); pintarEscenas(); clearTimeout(tGuardar); tGuardar = setTimeout(guardar, 1200); pintarBotones(); }

  // ---------------- dibujo ----------------
  function pedir() { if (!pedido) { pedido = true; requestAnimationFrame(cuadro); } }
  // resolución de la pantalla 3D: en modo liviano o con modelos muy grandes se baja (ahorra memoria de video)
  let liviano = false;
  function dprPantalla() { const d = window.devicePixelRatio || 1; if (liviano) return 1; return Math.min(d, m.f.size > 40000 ? 1.25 : m.f.size > 15000 ? 1.5 : 2); }
  function tamano() {
    const r = cvGL.getBoundingClientRect(), dpr = dprPantalla();
    pantallaW = r.width || innerWidth; pantallaH = r.height || innerHeight;
    cam.w = pantallaW; cam.h = pantallaH;
    if (vis) vis.tamano(pantallaW, pantallaH, dpr);
    const W = Math.round(pantallaW * dpr), H = Math.round(pantallaH * dpr);
    if (cvOV.width !== W || cvOV.height !== H) { cvOV.width = W; cvOV.height = H; }
    ov.setTransform(dpr, 0, 0, dpr, 0, 0);
    pedir();
  }
  addEventListener('resize', tamano);
  function cuadro() {
    pedido = false;
    if ($('editor').classList.contains('oculto')) return;
    const bb = m.caja(); cam.distRef = bb ? Math.max(5, V.dist(bb[0], bb[1]) + V.dist(cam.eye, V.mul(V.add(bb[0], bb[1]), 0.5))) : 30;
    if (vis) {
      // La geometría se vuelve a armar solo si cambió el modelo; si solo cambió la selección, el resaltado,
      // el grupo abierto o el corte, se actualizan los colores y las líneas (mucho más rápido en modelos pesados).
      const geo = construido !== m.cambio || m.todoSucio;
      if (geo || estVerHecho !== estVer) {
        const hov = new Set(est.selCaras); if (est.hoverCara) hov.add(est.hoverCara);
        vis.verEjes = AJ.ejes;
        const e = { selCaras: hov, selAristas: est.selAristas, selGrupos: est.selGrupos, contexto: est.contexto, verSuaves: AJ.aristasSuaves, corte: corteVis() };
        if (geo) vis.construir(m, e); else vis.estado(m, e);
        construido = m.cambio; estVerHecho = estVer; m.todoSucio = false;
      }
      vis.dibujar(cam);
      if (abriendo) { abriendo = false; try { localStorage.removeItem(K_ABRIENDO); } catch (e) {} ocultarCargando(); }
    } else cam.matrices();
    dibujarOverlay();
  }
  function dibujarOverlay() {
    ov.clearRect(0, 0, pantallaW, pantallaH);
    dibujarPlanosCorte();
    dibujarCotas();
    if (herr && herr.dibujar) herr.dibujar(ov);
    if (cajaSel) { const { x0, y0, x1, y1 } = cajaSel; ov.save(); ov.strokeStyle = '#2f6bff'; ov.fillStyle = '#2f6bff14'; ov.lineWidth = 1; if (x1 < x0) ov.setLineDash([5, 4]); ov.fillRect(x0, y0, x1 - x0, y1 - y0); ov.strokeRect(x0, y0, x1 - x0, y1 - y0); ov.restore(); }
    if (ultimoInf && ultimoInf.marca && herr && herr.muestraInf !== false) marcaInf(ultimoInf);
  }
  const pr = p => cam.proyectar(p);
  function lineaOV(a, b, color, ancho = 1.6, punteado) {
    const A = pr(a), B = pr(b); if (!A || !B) return;
    ov.save(); ov.strokeStyle = color; ov.lineWidth = ancho; if (punteado) ov.setLineDash(punteado); ov.beginPath(); ov.moveTo(A[0], A[1]); ov.lineTo(B[0], B[1]); ov.stroke(); ov.restore();
  }
  function poliOV(P, color, relleno, ancho = 1.6) {
    const S = P.map(pr); if (S.some(s => !s)) return;
    ov.save(); ov.beginPath(); S.forEach((s, i) => i ? ov.lineTo(s[0], s[1]) : ov.moveTo(s[0], s[1])); ov.closePath();
    if (relleno) { ov.fillStyle = relleno; ov.fill(); }
    ov.strokeStyle = color; ov.lineWidth = ancho; ov.stroke(); ov.restore();
  }
  function textoOV(p, t, sx, sy) {
    const S = sx != null ? [sx, sy] : pr(p); if (!S) return;
    ov.save(); ov.font = '600 12px -apple-system,Segoe UI,Roboto,sans-serif';
    const w = ov.measureText(t).width + 12;
    ov.fillStyle = '#18191bdd'; roundRect(S[0] + 12, S[1] + 12, w, 22, 6); ov.fill();
    ov.fillStyle = '#fff'; ov.fillText(t, S[0] + 18, S[1] + 27); ov.restore();
  }
  function roundRect(x, y, w, h, r) { ov.beginPath(); ov.moveTo(x + r, y); ov.arcTo(x + w, y, x + w, y + h, r); ov.arcTo(x + w, y + h, x, y + h, r); ov.arcTo(x, y + h, x, y, r); ov.arcTo(x, y, x + w, y, r); ov.closePath(); }
  function marcaInf(inf) {
    const S = pr(inf.p); if (!S) return;
    ov.save(); ov.lineWidth = 2;
    const c = inf.color || '#333';
    if (inf.tipo === 'extremo') { ov.fillStyle = c; ov.strokeStyle = '#fff'; ov.beginPath(); ov.arc(S[0], S[1], 6, 0, 7); ov.fill(); ov.stroke(); }
    else if (inf.tipo === 'medio') { ov.fillStyle = c; ov.strokeStyle = '#fff'; ov.beginPath(); ov.moveTo(S[0], S[1] - 7); ov.lineTo(S[0] + 6, S[1] + 5); ov.lineTo(S[0] - 6, S[1] + 5); ov.closePath(); ov.fill(); ov.stroke(); }
    else if (inf.tipo === 'arista') { ov.fillStyle = '#fff'; ov.strokeStyle = c; ov.beginPath(); ov.rect(S[0] - 5, S[1] - 5, 10, 10); ov.fill(); ov.stroke(); }
    else if (inf.tipo === 'cara') { ov.strokeStyle = c; ov.beginPath(); ov.moveTo(S[0] - 6, S[1] + 4); ov.lineTo(S[0], S[1] - 6); ov.lineTo(S[0] + 6, S[1] + 4); ov.closePath(); ov.stroke(); }
    else if (inf.tipo === 'centro') { ov.strokeStyle = c; ov.beginPath(); ov.arc(S[0], S[1], 6, 0, 7); ov.moveTo(S[0] - 9, S[1]); ov.lineTo(S[0] + 9, S[1]); ov.moveTo(S[0], S[1] - 9); ov.lineTo(S[0], S[1] + 9); ov.stroke(); }
    else { ov.fillStyle = c; ov.beginPath(); ov.arc(S[0], S[1], 3.5, 0, 7); ov.fill(); }
    ov.restore();
    if (inf.texto) textoOV(null, inf.texto, S[0], S[1]);
  }
  function dibujarCotas() {
    for (let i = 0; i < m.cotas.length; i++) {
      const c = m.cotas[i], sel = est.selCotas.has(i), col = sel ? '#2f6bff' : '#2a2c30';
      const a2 = V.add(c.a, c.o), b2 = V.add(c.b, c.o);
      lineaOV(c.a, V.add(c.a, V.mul(c.o, 1.08)), col, 1); lineaOV(c.b, V.add(c.b, V.mul(c.o, 1.08)), col, 1);
      lineaOV(a2, b2, col, 1.3);
      const A = pr(a2), B = pr(b2); if (!A || !B) continue;
      for (const [P, Q] of [[A, B], [B, A]]) { const d = Math.atan2(Q[1] - P[1], Q[0] - P[0]); ov.save(); ov.fillStyle = col; ov.beginPath(); ov.moveTo(P[0], P[1]); ov.lineTo(P[0] + Math.cos(d + .3) * 9, P[1] + Math.sin(d + .3) * 9); ov.lineTo(P[0] + Math.cos(d - .3) * 9, P[1] + Math.sin(d - .3) * 9); ov.fill(); ov.restore(); }
      const t = fmt(V.dist(c.a, c.b)), mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
      ov.save(); ov.font = '600 12.5px -apple-system,Segoe UI,Roboto,sans-serif'; const w = ov.measureText(t).width + 10;
      ov.fillStyle = '#fff'; ov.fillRect(mx - w / 2, my - 9, w, 18); ov.fillStyle = col; ov.textAlign = 'center'; ov.textBaseline = 'middle'; ov.fillText(t, mx, my + 1); ov.restore();
      c._s = [mx, my];
    }
  }

  // ---------------- elegir e inferir ----------------
  const visible = g => !est.contexto || true;
  function cacheCara(f) {
    if (f._cv === m.cambio && f._bb) return f;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const v of f.loops[0]) { const p = m.P(v); for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); } }
    f._bb = [mn, mx]; f._cv = m.cambio; return f;
  }
  function golpeCara(ray, excluir) {
    let best = null, bt = Infinity;
    for (const f of m.f.values()) {
      if ((excluir && excluir.has(f.id)) || m.oculto(f)) continue;
      const den = V.dot(f.n, ray.d); if (Math.abs(den) < 1e-9) continue;
      const t = (f.d - V.dot(f.n, ray.o)) / den; if (t <= 1e-6 || t >= bt) continue;
      const p = V.add(ray.o, V.mul(ray.d, t)); cacheCara(f);
      const [mn, mx] = f._bb, e = 1e-4;
      if (p[0] < mn[0] - e || p[1] < mn[1] - e || p[2] < mn[2] - e || p[0] > mx[0] + e || p[1] > mx[1] + e || p[2] > mx[2] + e) continue;
      if (ocultoPorCorte(p)) continue;
      if (m.puntoEnCara(f, p)) { bt = t; best = { f, p, t, atras: den > 0 }; }
    }
    return best;
  }
  // Posición en pantalla de cada vértice: se calcula una sola vez mientras no cambien la cámara ni el modelo.
  // La inferencia y la selección corren en cada movimiento del lápiz y antes proyectaban todo el modelo cada vez.
  const PV = { k: '', c: -1, x: null, y: null };
  function pantallaVerts() {
    const vp = cam.vp || cam.matrices();
    let k = cam.w + ',' + cam.h; for (let i = 0; i < 16; i++) k += ',' + vp[i];
    if (PV.c === m.cambio && PV.k === k && PV.x && PV.x.length > m.sig) return PV;
    const n = m.sig + 1; if (!PV.x || PV.x.length < n) { PV.x = new Float32Array(n + 1024); PV.y = new Float32Array(n + 1024); }
    const X = PV.x, Y = PV.y, W = cam.w, Hh = cam.h;
    for (const v of m.v.values()) {
      const p = v.p, w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
      if (w <= 1e-6 || m.oculto(v)) { X[v.id] = NaN; continue; }
      X[v.id] = ((vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w + 1) / 2 * W;
      Y[v.id] = (1 - (vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w) / 2 * Hh;
    }
    PV.k = k; PV.c = m.cambio; return PV;
  }
  function tolerancia(tipo) { return tipo === 'pen' ? 16 : tipo === 'touch' ? 24 : 10; }
  // punto más cercano de una recta (o, d) a un rayo
  function cercanoRecta(o, d, ray) {
    const w0 = V.sub(o, ray.o), b = V.dot(d, ray.d), dd = V.dot(d, w0), e = V.dot(ray.d, w0), den = 1 - b * b;
    if (Math.abs(den) < 1e-9) return null;
    const s = (b * e - dd) / den; return V.add(o, V.mul(d, s));
  }
  function planoRayo(n, p0, ray) { const den = V.dot(n, ray.d); if (Math.abs(den) < 1e-9) return null; const t = V.dot(n, V.sub(p0, ray.o)) / den; if (t <= 0) return null; return V.add(ray.o, V.mul(ray.d, t)); }
  let aristaReciente = null, tAristaReciente = 0;
  // Inferencia: extremos, puntos medios, aristas, caras, ejes desde un punto, plano de trabajo
  function inferir(sx, sy, tipo, o = {}) {
    const ray = cam.rayo(sx, sy), tol = tolerancia(tipo);
    const golpe = golpeCara(ray, o.excluirCaras);
    const tFace = golpe ? golpe.t : Infinity;
    const vis_ = t => t <= tFace * 1.002 + 0.002;
    let mejor = null, bd = tol;
    const exV = o.excluirVerts, PS = pantallaVerts(), PX = PS.x, PY = PS.y;
    // extremos
    for (const v of m.v.values()) {
      const vx = PX[v.id]; if (vx !== vx) continue; // detrás de la cámara
      const d = Math.hypot(vx - sx, PY[v.id] - sy); if (d >= bd) continue;
      if (exV && exV.has(v.id)) continue;
      if (ocultoPorCorte(v.p)) continue;
      const t = V.dot(V.sub(v.p, ray.o), ray.d); if (!vis_(t)) continue;
      bd = d; mejor = { p: v.p.slice(), tipo: 'extremo', color: COL.extremo, texto: 'Extremo', vert: v.id };
    }
    // puntos medios y aristas
    let enArista = null, bdA = tol;
    if (!mejor || bd > tol * 0.5) for (const e of m.e.values()) {
      if (exV && (exV.has(e.a) || exV.has(e.b))) continue;
      const ax = PX[e.a], ay = PY[e.a], bx = PX[e.b], by = PY[e.b];
      if (ax !== ax || bx !== bx) continue;
      // descarte rápido: el puntero no está cerca del segmento en pantalla
      if (sx < Math.min(ax, bx) - bdA - 1 && sx < Math.min(ax, bx) - bd - 1) continue;
      if (sx > Math.max(ax, bx) + bdA + 1 && sx > Math.max(ax, bx) + bd + 1) continue;
      if (sy < Math.min(ay, by) - bdA - 1 && sy < Math.min(ay, by) - bd - 1) continue;
      if (sy > Math.max(ay, by) + bdA + 1 && sy > Math.max(ay, by) + bd + 1) continue;
      const A = m.P(e.a), B = m.P(e.b);
      if (ocultoPorCorte(A) && ocultoPorCorte(B)) continue;
      const SA = [ax, ay], SB = [bx, by];
      const dm = Math.hypot((ax + bx) / 2 - sx, (ay + by) / 2 - sy);
      if (dm < bd && !e.s) { const mid = V.lerp(A, B, 0.5), t = V.dot(V.sub(mid, ray.o), ray.d); if (vis_(t)) { bd = dm; mejor = { p: mid, tipo: 'medio', color: COL.medio, texto: 'Punto medio', arista: e.id }; } }
      const dx = SB[0] - SA[0], dy = SB[1] - SA[1], L2 = dx * dx + dy * dy; if (L2 < 1) continue;
      let u = ((sx - SA[0]) * dx + (sy - SA[1]) * dy) / L2; u = Math.max(0, Math.min(1, u));
      const ds = Math.hypot(SA[0] + u * dx - sx, SA[1] + u * dy - sy); if (ds >= bdA) continue;
      const q = cercanoRecta(A, V.norm(V.sub(B, A)), ray); if (!q) continue;
      const tt = V.dot(V.sub(q, A), V.sub(B, A)) / V.dot(V.sub(B, A), V.sub(B, A)); if (tt < 0 || tt > 1) continue;
      const t = V.dot(V.sub(q, ray.o), ray.d); if (!vis_(t)) continue;
      bdA = ds; enArista = { p: q, tipo: 'arista', color: COL.arista, texto: e.s ? 'En superficie' : 'En arista', arista: e.id };
    }
    if (!mejor && enArista) mejor = enArista;
    if (enArista) { aristaReciente = enArista.arista; tAristaReciente = Date.now(); }
    const fuerte = mejor && (mejor.tipo === 'extremo' || mejor.tipo === 'medio');
    if (!mejor && golpe) mejor = { p: golpe.p, tipo: 'cara', color: COL.cara, texto: golpe.f.g && golpe.f.g !== est.contexto ? 'En grupo' : 'En cara', cara: golpe.f.id, atras: golpe.atras };
    if (mejor && mejor.tipo !== 'cara' && golpe) { mejor.caraDebajo = golpe.f.id; }
    if (golpe && !mejor.cara) mejor.cara0 = golpe.f.id;
    // plano de trabajo (rectángulo, círculo...)
    if (o.plano) {
      const { n, p0 } = o.plano;
      if (fuerte) { const p = V.sub(mejor.p, V.mul(n, V.dot(V.sub(mejor.p, p0), n))); mejor = Object.assign({}, mejor, { p, plano: true }); }
      else { const p = planoRayo(n, p0, ray); if (p) mejor = { p, tipo: mejor && mejor.tipo === 'arista' && Math.abs(V.dot(V.sub(mejor.p, p0), n)) < 1e-4 ? 'arista' : 'libre', color: '#333', texto: '' }; }
    }
    // bloqueo de eje
    if (o.desde && o.bloqueo) {
      const d = o.bloqueo.d;
      const p = fuerte ? V.add(o.desde, V.mul(d, V.dot(V.sub(mejor.p, o.desde), d))) : cercanoRecta(o.desde, d, ray);
      if (p) mejor = { p, tipo: 'eje', color: o.bloqueo.color, texto: (fuerte ? 'Desde ' + mejor.texto.toLowerCase() + ' · ' : '') + o.bloqueo.nombre, eje: o.bloqueo, bloqueado: true };
    } else if (o.desde && !fuerte) {
      // ejes y paralela/perpendicular a la última arista tocada
      const dirs = [[X, 'Eje rojo', COL.x], [Y, 'Eje verde', COL.y], [Z, 'Eje azul', COL.z]];
      if (o.planoEjes) for (let i = dirs.length - 1; i >= 0; i--) if (Math.abs(V.dot(dirs[i][0], o.planoEjes)) > 0.99) dirs.splice(i, 1);
      if (aristaReciente && Date.now() - tAristaReciente < 4000 && m.e.has(aristaReciente)) {
        const E = m.e.get(aristaReciente), d = V.norm(V.sub(m.P(E.b), m.P(E.a)));
        if (Math.max(Math.abs(d[0]), Math.abs(d[1]), Math.abs(d[2])) < 0.999) dirs.push([d, 'Paralela a arista', COL.paralela]);
      }
      let be = tol * 1.2, eje = null;
      for (const [d, nombre, color] of dirs) {
        const q = cercanoRecta(o.desde, d, ray); if (!q) continue;
        if (o.planoEjes && Math.abs(V.dot(V.sub(q, o.desde), o.planoEjes)) > 1e-4) continue;
        const S = pr(q); if (!S) continue;
        const ds = Math.hypot(S[0] - sx, S[1] - sy);
        if (ds < be && V.dist(q, o.desde) > 1e-4) { be = ds; eje = { p: q, tipo: 'eje', color, texto: nombre, eje: { d, color, nombre } }; }
      }
      if (eje && (!mejor || mejor.tipo === 'cara' || mejor.tipo === 'libre' || mejor.tipo === 'suelo' || mejor.tipo === 'arista')) {
        // si además toca una arista, intersección con el eje
        mejor = eje;
      }
    }
    if (!mejor) {
      const p0 = o.desde || [0, 0, 0];
      let p = planoRayo(Z, [0, 0, o.desde ? o.desde[2] : 0], ray);
      if (!p || V.dist(p, cam.eye) > cam.distRef * 6) p = V.add(ray.o, V.mul(ray.d, Math.max(1, V.dist(cam.eye, p0) * 0.9)));
      mejor = { p, tipo: 'suelo', color: '#555', texto: '' };
    }
    mejor.marca = mejor.tipo !== 'libre' && mejor.tipo !== 'suelo';
    mejor.golpe = golpe; mejor.sx = sx; mejor.sy = sy; mejor.tipoPuntero = tipo;
    if (fuerte && mejor.marca === undefined) mejor.marca = true;
    return mejor;
  }
  // entidad bajo el puntero para seleccionar / borrar / pintar
  function elegir(sx, sy, tipo, soloAristas) {
    const ray = cam.rayo(sx, sy), tol = tolerancia(tipo);
    const golpe = golpeCara(ray), tF = golpe ? golpe.t : Infinity;
    // cotas
    for (let i = 0; i < m.cotas.length; i++) { const s = m.cotas[i]._s; if (s && Math.hypot(s[0] - sx, s[1] - sy) < tol + 6) return { tipo: 'cota', id: i }; }
    let best = null, bd = tol; const PS = pantallaVerts(), PX = PS.x, PY = PS.y;
    for (const e of m.e.values()) {
      if (e.s && !AJ.aristasSuaves) continue;
      const ax = PX[e.a], bx = PX[e.b]; if (ax !== ax || bx !== bx) continue;
      const ay = PY[e.a], by = PY[e.b];
      if ((sx < ax - bd && sx < bx - bd) || (sx > ax + bd && sx > bx + bd) || (sy < ay - bd && sy < by - bd) || (sy > ay + bd && sy > by + bd)) continue;
      const A = m.P(e.a), B = m.P(e.b), SA = [ax, ay], SB = [bx, by];
      const dx = SB[0] - SA[0], dy = SB[1] - SA[1], L2 = dx * dx + dy * dy || 1;
      let u = ((sx - SA[0]) * dx + (sy - SA[1]) * dy) / L2; u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(SA[0] + u * dx - sx, SA[1] + u * dy - sy); if (d >= bd) continue;
      const q = V.lerp(A, B, u); const t = V.dot(V.sub(q, ray.o), ray.d); if (t > tF * 1.003 + 0.003) continue;
      bd = d; best = { tipo: 'arista', id: e.id, g: e.g };
    }
    if (!best && golpe && !soloAristas) best = { tipo: 'cara', id: golpe.f.id, g: golpe.f.g, atras: golpe.atras, p: golpe.p };
    if (best && m.bloqueado(best.tipo === 'arista' ? m.e.get(best.id) : m.f.get(best.id))) return null; // capa bloqueada: se ve pero no se toca
    if (best && best.g && best.g !== est.contexto) return { tipo: 'grupo', id: best.g, sub: best };
    if (best && est.contexto && best.g !== est.contexto) return null;
    return best;
  }

  // ---------------- selección ----------------
  function limpiarSel() { est.selCaras.clear(); est.selAristas.clear(); est.selGrupos.clear(); est.selCotas.clear(); estVer++; pintarSelBar(); pedir(); }
  function haySel() { return est.selCaras.size + est.selAristas.size + est.selGrupos.size + est.selCotas.size > 0; }
  function seleccionar(ent, modo) { // modo: 'nuevo' | 'agregar' | 'alternar'
    if (modo === 'nuevo') { est.selCaras.clear(); est.selAristas.clear(); est.selGrupos.clear(); est.selCotas.clear(); }
    if (!ent) { estVer++; pintarSelBar(); pedir(); return; }
    const set = ent.tipo === 'cara' ? est.selCaras : ent.tipo === 'arista' ? est.selAristas : ent.tipo === 'grupo' ? est.selGrupos : est.selCotas;
    if (modo === 'alternar' && set.has(ent.id)) set.delete(ent.id); else set.add(ent.id);
    estVer++; pintarSelBar(); pedir();
  }
  function seleccionarCaraYBordes(fid) { const f = m.f.get(fid); if (!f) return; est.selCaras.add(fid); for (const e of m.aristasCara(f)) est.selAristas.add(e); estVer++; pintarSelBar(); }
  function seleccionarConectado(ent) {
    const g = ent.tipo === 'cara' ? m.f.get(ent.id).g : m.e.get(ent.id).g;
    const pendV = []; const vistos = new Set();
    if (ent.tipo === 'cara') for (const v of m.vertsCara(m.f.get(ent.id))) pendV.push(v); else { const E = m.e.get(ent.id); pendV.push(E.a, E.b); }
    while (pendV.length) { const v = pendV.pop(); if (vistos.has(v)) continue; vistos.add(v); for (const e of m.ve.get(v)) { const E = m.e.get(e); if (E.g !== g) continue; est.selAristas.add(e); for (const f of m.ef.get(e)) est.selCaras.add(f); pendV.push(E.a === v ? E.b : E.a); } }
    estVer++; pintarSelBar();
  }
  // vértices afectados por la selección (o por una entidad)
  function vertsDe(sel) {
    const s = new Set();
    for (const f of sel.caras || []) { const F = m.f.get(f); if (F) for (const v of m.vertsCara(F)) s.add(v); }
    for (const e of sel.aristas || []) { const E = m.e.get(e); if (E) { s.add(E.a); s.add(E.b); } }
    for (const g of sel.grupos || []) for (const v of m.v.values()) if (v.g === g) s.add(v.id);
    for (const v of sel.verts || []) s.add(v);
    return s;
  }
  function selActual() { return { caras: [...est.selCaras], aristas: [...est.selAristas], grupos: [...est.selGrupos] }; }
  function selDeEntidad(ent, inf) {
    if (!ent) return null;
    if (ent.tipo === 'grupo') return { grupos: [ent.id] };
    if (inf && inf.vert && inf.tipo === 'extremo') return { verts: [inf.vert] };
    if (ent.tipo === 'cara') return { caras: [ent.id] };
    if (ent.tipo === 'arista') { const E = m.e.get(ent.id); if (E && E.c) return { aristas: [...m.e.values()].filter(x => x.c === E.c && x.g === E.g).map(x => x.id) }; return { aristas: [ent.id] }; }
    return null;
  }

  // ---------------- planos de dibujo ----------------
  function planoInicial(inf) {
    const fid = inf.cara || (inf.tipo !== 'cara' ? null : null);
    if (inf.cara && m.f.has(inf.cara)) { const f = m.f.get(inf.cara); return { n: f.n.slice(), p0: inf.p.slice(), cara: f.id }; }
    // vista casi horizontal: plano vertical que mira a la cámara
    const f = cam.adelante();
    if (Math.abs(f[2]) < 0.26) { const n = Math.abs(f[0]) > Math.abs(f[1]) ? [Math.sign(f[0]) || 1, 0, 0] : [0, Math.sign(f[1]) || 1, 0]; return { n, p0: inf.p.slice() }; }
    return { n: [0, 0, 1], p0: inf.p.slice() };
  }
  function ejesDe(n) { return ejesPlano(n); }
  const hacia = () => cam.adelante();

  // ---------------- herramientas ----------------
  // Cada herramienta maneja: abajo(inf, ev), mover(inf, ev, presionado), arriba(inf, ev, arrastre), vcb(texto), cancelar(), dibujar()
  // Patrón de dos puntos: tocar-tocar o arrastrar-soltar.
  function DosPuntos(conf) {
    return Object.assign({
      pts: [], cur: null, recien: false,
      activa() { return this.pts.length > 0; },
      cancelar() { this.pts = []; this.cur = null; this.alCancelar && this.alCancelar(); pista(); pedir(); },
      abajo(inf) { if (!this.pts.length) { if (this.puedeEmpezar && !this.puedeEmpezar(inf)) return; this.pts.push(inf.p.slice()); this.empezar && this.empezar(inf); this.recien = true; } else this.recien = false; this.cur = inf; pista(); },
      mover(inf) { this.cur = inf; this.actualizar && this.actualizar(inf); },
      arriba(inf, ev, arrastre) { if (!this.pts.length) return; if (this.recien && !arrastre) { this.recien = false; return; } this.recien = false; this.cur = inf; this.siguiente(inf); pista(); pedir(); },
      opt() { return {}; }
    }, conf);
  }
  const ejeBloq = { v: null };
  const EJES = { x: { d: X, color: COL.x, nombre: 'Bloqueado en rojo' }, y: { d: Y, color: COL.y, nombre: 'Bloqueado en verde' }, z: { d: Z, color: COL.z, nombre: 'Bloqueado en azul' } };

  const H = {};
  H.seleccionar = {
    pista: () => est.contexto ? 'Editando el grupo. Toca afuera o «Cerrar grupo» para salir.' : 'Toca para elegir · dos toques: cara y bordes · tres: todo lo unido · arrastra para un recuadro',
    agregar: false, ultimo: 0, cuenta: 0, ini: null, muestraInf: false,
    abajo(inf, ev) { this.ini = [inf.sx, inf.sy]; },
    mover(inf, ev, pres) { if (pres && this.ini && Math.hypot(inf.sx - this.ini[0], inf.sy - this.ini[1]) > 10) { cajaSel = { x0: this.ini[0], y0: this.ini[1], x1: inf.sx, y1: inf.sy }; pedir(); } },
    arriba(inf, ev, arrastre) {
      if (cajaSel) { seleccionCaja(cajaSel, this.agregar); cajaSel = null; this.ini = null; pedir(); return; }
      this.ini = null;
      const ent = elegir(inf.sx, inf.sy, inf.tipoPuntero);
      const t = Date.now(); this.cuenta = (t - this.ultimo < 380 && this.uEnt && ent && ent.id === this.uEnt.id) ? this.cuenta + 1 : 1; this.ultimo = t; this.uEnt = ent;
      if (!ent) { if (!this.agregar) { if (est.contexto && !haySel()) salirContexto(); limpiarSel(); } return; }
      if (this.cuenta === 2) {
        if (ent.tipo === 'grupo') return entrarContexto(ent.id);
        if (ent.tipo === 'cara') { seleccionarCaraYBordes(ent.id); return pedir(); }
        if (ent.tipo === 'arista') { const E = m.e.get(ent.id); for (const f of m.ef.get(ent.id)) est.selCaras.add(f); estVer++; pintarSelBar(); return pedir(); }
      }
      if (this.cuenta >= 3 && (ent.tipo === 'cara' || ent.tipo === 'arista')) { seleccionarConectado(ent); return pedir(); }
      if (ent.tipo === 'arista') { const E = m.e.get(ent.id); if (E.c) { if (!this.agregar) seleccionar(null, 'nuevo'); for (const x of m.e.values()) if (x.c === E.c && x.g === E.g) est.selAristas.add(x.id); estVer++; pintarSelBar(); return pedir(); } }
      seleccionar(ent, this.agregar ? 'alternar' : 'nuevo');
    },
    opciones() { return [{ t: 'Agregar a la selección', on: this.agregar, fn: () => { this.agregar = !this.agregar; pintarOpciones(); } }, { t: 'Todo', fn: seleccionarTodo }]; }
  };
  let cajaSel = null;
  function seleccionCaja(c, agregar) {
    if (!agregar) { est.selCaras.clear(); est.selAristas.clear(); est.selGrupos.clear(); est.selCotas.clear(); }
    const x0 = Math.min(c.x0, c.x1), x1 = Math.max(c.x0, c.x1), y0 = Math.min(c.y0, c.y1), y1 = Math.max(c.y0, c.y1);
    const ventana = c.x1 >= c.x0; // izquierda→derecha: todo adentro; derecha→izquierda: lo que cruce
    const dentro = p => { const s = pr(p); return s && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1; };
    const vIn = new Map(); for (const v of m.v.values()) vIn.set(v.id, dentro(v.p));
    const segCruza = (a, b) => { const A = pr(a), B = pr(b); if (!A || !B) return false; if (vIn.get) {} return lineaRect(A, B, x0, y0, x1, y1); };
    const gruposOk = new Map();
    const fuera = x => m.oculto(x) || m.bloqueado(x);
    for (const e of m.e.values()) {
      if (fuera(e)) continue;
      const ok = ventana ? (vIn.get(e.a) && vIn.get(e.b)) : (vIn.get(e.a) || vIn.get(e.b) || segCruza(m.P(e.a), m.P(e.b)));
      if (e.g && e.g !== est.contexto) { if (!gruposOk.has(e.g)) gruposOk.set(e.g, ventana); gruposOk.set(e.g, ventana ? gruposOk.get(e.g) && ok : gruposOk.get(e.g) || ok); continue; }
      if (est.contexto && e.g !== est.contexto) continue;
      if (ok) est.selAristas.add(e.id);
    }
    for (const f of m.f.values()) {
      if (f.g && f.g !== est.contexto) continue; if (est.contexto && f.g !== est.contexto) continue; if (fuera(f)) continue;
      const vs = m.vertsCara(f); const ok = ventana ? vs.every(v => vIn.get(v)) : vs.some(v => vIn.get(v));
      if (ok) est.selCaras.add(f.id);
    }
    if (!est.contexto) for (const [g, ok] of gruposOk) if (ok) est.selGrupos.add(g);
    estVer++; pintarSelBar();
  }
  function lineaRect(A, B, x0, y0, x1, y1) {
    const ins = p => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1; if (ins(A) || ins(B)) return true;
    const segs = [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]];
    const cr = (p, q, r, s) => { const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (!d) return false; const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d; return t >= 0 && t <= 1 && u >= 0 && u <= 1; };
    return segs.some(([r, s]) => cr(A, B, r, s));
  }
  function seleccionarTodo() {
    limpiarSel();
    const fuera = x => m.oculto(x) || m.bloqueado(x);
    for (const f of m.f.values()) if (f.g === est.contexto && !fuera(f)) est.selCaras.add(f.id);
    for (const e of m.e.values()) if (e.g === est.contexto && !fuera(e)) est.selAristas.add(e.id);
    if (!est.contexto) for (const G of m.grupos.values()) if (!fuera({ g: G.id })) est.selGrupos.add(G.id);
    estVer++; pintarSelBar(); pedir();
  }
  function entrarContexto(g) { est.contexto = g; limpiarSel(); $('contexto').classList.remove('oculto'); $('ctxNombre').textContent = (m.grupos.get(g) || {}).nombre || 'Grupo'; estVer++; pista(); pedir(); }
  function salirContexto() { est.contexto = 0; $('contexto').classList.add('oculto'); estVer++; pista(); pedir(); }

  H.borrar = {
    pista: () => 'Toca una arista, cara o grupo para borrarlo · arrastra sobre varias aristas',
    lista: null, muestraInf: false,
    abajo(inf) { this.lista = new Map(); this._add(inf); },
    _add(inf) { const ent = elegir(inf.sx, inf.sy, inf.tipoPuntero); if (!ent) return; const k = ent.tipo + ent.id; if (this.lista.has(k)) return; if (this.lista.size && ent.tipo === 'cara') return; this.lista.set(k, ent); if (ent.tipo === 'arista') est.selAristas.add(ent.id); if (ent.tipo === 'grupo') est.selGrupos.add(ent.id); if (ent.tipo === 'cara') est.selCaras.add(ent.id); estVer++; pedir(); },
    mover(inf, ev, pres) { if (pres && this.lista) { const ent = elegir(inf.sx, inf.sy, inf.tipoPuntero, true); if (ent && (ent.tipo === 'arista' || ent.tipo === 'grupo')) this._add(inf); } },
    arriba() {
      if (!this.lista || !this.lista.size) { this.lista = null; return; }
      const L = [...this.lista.values()]; this.lista = null; limpiarSel();
      operacion(() => {
        const cotas = L.filter(x => x.tipo === 'cota').map(x => x.id).sort((a, b) => b - a); for (const i of cotas) m.cotas.splice(i, 1);
        for (const x of L) {
          if (x.tipo === 'arista') m.borrarArista(x.id);
          else if (x.tipo === 'cara' && L.length === 1) m.borrarCara(x.id);
          else if (x.tipo === 'grupo') borrarGrupo(x.id);
        }
      });
    },
    cancelar() { this.lista = null; limpiarSel(); },
    activa() { return !!this.lista; }
  };
  function borrarGrupo(g) { const E = m.entidadesGrupo(g); for (const f of E.caras) m.quitarCara(f); for (const e of E.aristas) if (m.e.has(e)) m.quitarArista(e); for (const v of E.verts) m.quitarVertSiSuelto(v); m.grupos.delete(g); }

  H.pintar = {
    pista: () => $('matGotero').checked ? 'Toca una cara para tomar su material' : 'Toca una cara para pintarla · en un grupo pinta todo el grupo · elige el material en el panel',
    muestraInf: false, gotero: false,
    abajo() {}, mover() {},
    arriba(inf) {
      const ent = elegir(inf.sx, inf.sy, inf.tipoPuntero);
      if ($('matGotero').checked) { let f = ent && ent.tipo === 'cara' ? m.f.get(ent.id) : ent && ent.tipo === 'grupo' && ent.sub && ent.sub.tipo === 'cara' ? m.f.get(ent.sub.id) : null; if (f) { matActual = (ent.atras || (ent.sub && ent.sub.atras)) ? f.matB : f.mat; $('matGotero').checked = false; pintarMateriales(); avisar('Material tomado'); pista(); } return; }
      if (!ent) return;
      operacion(() => {
        if (ent.tipo === 'cara') {
          const f = m.f.get(ent.id);
          if (est.selCaras.has(ent.id) && est.selCaras.size > 1) { for (const c of est.selCaras) { const F = m.f.get(c); if (ent.atras) F.matB = matActual; else F.mat = matActual; } }
          else if (ent.atras) f.matB = matActual; else f.mat = matActual;
        } else if (ent.tipo === 'grupo') { for (const f of m.f.values()) if (f.g === ent.id) { f.mat = matActual; } }
        m.todoSucio = true; m.cambio++;
      });
    }
  };

  H.linea = DosPuntos({
    pista() { return this.pts.length ? 'Toca el final · escribe un largo · flechas o X/Y/Z para bloquear un eje' : 'Toca el punto de inicio de la línea'; },
    opt() { return this.pts.length ? { desde: this.pts[this.pts.length - 1], bloqueo: ejeBloq.v } : {}; },
    etiqueta: 'Longitud',
    siguiente(inf) { this.hacer(inf.p); },
    hacer(p) {
      const a = this.pts[this.pts.length - 1]; if (V.dist(a, p) < 1e-5) return;
      let caras = [];
      operacion(() => { const es = m.linea(a, p, est.contexto); caras = m.buscarCaras(es, est.contexto, hacia()); });
      if (caras.length) { this.pts = []; avisar(caras.length > 1 ? caras.length + ' caras nuevas' : 'Cara nueva'); }
      else this.pts = [p.slice()];
      ejeBloq.v = null; pintarOpciones();
    },
    valor() { if (!this.pts.length || !this.cur) return ''; return fmt(V.dist(this.pts[this.pts.length - 1], this.cur.p)); },
    vcb(t) {
      if (!this.pts.length || !this.cur) return false; const L = leerMedida(t); if (!(L > 0)) return false;
      const a = this.pts[this.pts.length - 1], d = V.norm(V.sub(this.cur.p, a)); if (!V.len(V.sub(this.cur.p, a))) return false;
      this.hacer(V.add(a, V.mul(d, L))); return true;
    },
    dibujar() {
      if (!this.pts.length || !this.cur) return;
      const a = this.pts[this.pts.length - 1], b = this.cur.p;
      const c = this.cur.tipo === 'eje' ? this.cur.color : '#18191b';
      lineaOV(a, b, c, 2);
      if (this.cur.tipo !== 'eje' && !this.cur.marca) textoOV(b, fmt(V.dist(a, b)));
    }
  });

  H.rectangulo = DosPuntos({
    pista() { return this.pts.length ? 'Toca la esquina opuesta · escribe ancho;largo (por ejemplo 3;4)' : 'Toca la primera esquina (sobre una cara dibuja en esa cara)'; },
    etiqueta: 'Dimensiones',
    empezar(inf) { this.plano = planoInicial(inf); [this.u, this.v] = ejesDe(this.plano.n); },
    opt() { return this.pts.length ? { plano: this.plano } : {}; },
    esquinas(p) {
      const a = this.pts[0], d = V.sub(p, a), w = V.dot(d, this.u), h = V.dot(d, this.v);
      return [a, V.add(a, V.mul(this.u, w)), V.add(V.add(a, V.mul(this.u, w)), V.mul(this.v, h)), V.add(a, V.mul(this.v, h))];
    },
    medidas(p) { const d = V.sub(p, this.pts[0]); return [V.dot(d, this.u), V.dot(d, this.v)]; },
    siguiente(inf) { this.hacer(this.esquinas(inf.p)); },
    hacer(P) {
      const [w, h] = [V.dist(P[0], P[1]), V.dist(P[1], P[2])]; if (w < 1e-4 || h < 1e-4) return;
      operacion(() => { const es = []; for (let i = 0; i < 4; i++) es.push(...m.linea(P[i], P[(i + 1) % 4], est.contexto, { forzar: true })); m.buscarCaras(es, est.contexto, hacia()); });
      this.pts = [];
    },
    valor() { if (!this.pts.length || !this.cur) return ''; const [w, h] = this.medidas(this.cur.p); return fmt(Math.abs(w)) + ' ; ' + fmt(Math.abs(h)); },
    vcb(t) {
      if (!this.pts.length) return false; const [a, b] = leerPar(t); if (!(a > 0) || !(b > 0)) return false;
      const [w, h] = this.cur ? this.medidas(this.cur.p) : [1, 1];
      const p = V.add(V.add(this.pts[0], V.mul(this.u, a * (Math.sign(w) || 1))), V.mul(this.v, b * (Math.sign(h) || 1)));
      this.hacer(this.esquinas(p)); return true;
    },
    dibujar() {
      if (!this.pts.length || !this.cur) return;
      const P = this.esquinas(this.cur.p); const [w, h] = this.medidas(this.cur.p);
      const cuad = Math.abs(Math.abs(w) - Math.abs(h)) < 1e-3 && Math.abs(w) > 1e-3;
      poliOV(P, cuad ? COL.paralela : '#18191b', '#2f6bff14', 1.8);
      if (cuad) textoOV(P[2], 'Cuadrado');
    }
  });

  function circuloPts(c, n, r, u, v, lados) { const P = []; for (let i = 0; i < lados; i++) { const a = i / lados * Math.PI * 2; P.push(V.add(c, V.add(V.mul(u, Math.cos(a) * r), V.mul(v, Math.sin(a) * r)))); } return P; }
  function HCirculo(esPoligono) {
    return DosPuntos({
      lados: esPoligono ? 6 : 24,
      pista() { return this.pts.length ? 'Toca para el radio · escribe el radio, o «' + (esPoligono ? '8' : '36') + 'l» para cambiar los lados' : 'Toca el centro' + (esPoligono ? ' del polígono' : ' del círculo'); },
      etiqueta: 'Radio',
      empezar(inf) { this.plano = planoInicial(inf); },
      opt() { return this.pts.length ? { plano: this.plano } : {}; },
      ejes(p) { const n = this.plano.n; let d = V.sub(p, this.pts[0]); d = V.sub(d, V.mul(n, V.dot(d, n))); let u = V.len(d) > 1e-6 ? V.norm(d) : ejesDe(n)[0]; if (!esPoligono) u = ejesDe(n)[0]; return [u, V.cross(n, u)]; },
      siguiente(inf) { this.hacer(V.dist(this.pts[0], inf.p), inf.p); },
      hacer(r, p) {
        if (r < 1e-4) return; const [u, v] = this.ejes(p || V.add(this.pts[0], ejesDe(this.plano.n)[0]));
        const P = circuloPts(this.pts[0], 0, r, u, v, this.lados), c = m.id();
        operacion(() => { const es = []; for (let i = 0; i < P.length; i++) es.push(...m.linea(P[i], P[(i + 1) % P.length], est.contexto, { c, forzar: true })); m.buscarCaras(es, est.contexto, hacia()); });
        this.pts = [];
      },
      valor() { return this.pts.length && this.cur ? fmt(V.dist(this.pts[0], this.cur.p)) : this.lados + ' lados'; },
      vcb(t) {
        const l = String(t).trim().match(/^(\d+)\s*[ls]$/i); if (l) { this.lados = Math.max(3, Math.min(360, +l[1])); avisar(this.lados + ' lados'); pintarOpciones(); return true; }
        if (!this.pts.length) return false; const r = leerMedida(t); if (!(r > 0)) return false; this.hacer(r, this.cur && this.cur.p); return true;
      },
      opciones() { return (esPoligono ? [3, 5, 6, 8] : [12, 24, 48, 96]).map(n => ({ t: n + ' lados', on: this.lados === n, fn: () => { this.lados = n; pintarOpciones(); } })); },
      dibujar() {
        if (!this.pts.length || !this.cur) return; const r = V.dist(this.pts[0], this.cur.p); if (r < 1e-5) return;
        const [u, v] = this.ejes(this.cur.p); poliOV(circuloPts(this.pts[0], 0, r, u, v, this.lados), '#18191b', '#2f6bff14', 1.8);
        lineaOV(this.pts[0], this.cur.p, '#18191b88', 1, [4, 4]);
      }
    });
  }
  H.circulo = HCirculo(false); H.poligono = HCirculo(true);

  H.arco = DosPuntos({
    lados: 12,
    pista() { return this.pts.length === 0 ? 'Toca el inicio del arco' : this.pts.length === 1 ? 'Toca el final del arco' : 'Mueve para la flecha (curvatura) y toca · escribe la flecha'; },
    etiqueta: 'Flecha',
    empezar(inf) { this.plano = planoInicial(inf); },
    opt() { return this.pts.length === 1 ? { desde: this.pts[0], bloqueo: ejeBloq.v } : this.pts.length === 2 ? { plano: { n: this.plano.n, p0: this.pts[0] } } : {}; },
    siguiente(inf) {
      if (this.pts.length === 1) { if (V.dist(inf.p, this.pts[0]) < 1e-4) return; this.pts.push(inf.p.slice());
        const d = V.sub(this.pts[1], this.pts[0]); if (Math.abs(V.dot(V.norm(d), this.plano.n)) > 0.99) this.plano.n = Math.abs(d[2]) > 0.9 ? V.norm(V.cross(d, cam.derecha())) : [0, 0, 1];
        else this.plano.n = V.norm(V.sub(this.plano.n, V.mul(V.norm(d), V.dot(this.plano.n, V.norm(d)))));
        return; }
      this.hacer(this.flecha(inf.p));
    },
    flecha(p) { const a = this.pts[0], b = this.pts[1], mid = V.lerp(a, b, 0.5), perp = V.norm(V.cross(this.plano.n, V.sub(b, a))); return V.dot(V.sub(p, mid), perp); },
    puntos(h) {
      const a = this.pts[0], b = this.pts[1], c = V.dist(a, b) / 2, mid = V.lerp(a, b, 0.5), perp = V.norm(V.cross(this.plano.n, V.sub(b, a)));
      if (Math.abs(h) < 1e-5) return [a, b];
      const R = (c * c + h * h) / (2 * h), C = V.add(mid, V.mul(perp, h - R));
      const ua = V.sub(a, C), ub = V.sub(b, C), ang0 = 0, n = this.plano.n;
      const ux = V.norm(ua), uy = V.cross(n, ux);
      let tot = Math.atan2(V.dot(ub, uy), V.dot(ub, ux)); const apex = V.add(mid, V.mul(perp, h));
      const t = Math.atan2(V.dot(V.sub(apex, C), uy), V.dot(V.sub(apex, C), ux));
      // elegir el sentido que pasa por el vértice del arco
      const norm = x => (x % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
      if (!(norm(t) < norm(tot))) tot = norm(tot) - 2 * Math.PI; else tot = norm(tot);
      const P = []; const r = Math.abs(R) || V.len(ua);
      for (let i = 0; i <= this.lados; i++) { const q = tot * i / this.lados; P.push(V.add(C, V.add(V.mul(ux, Math.cos(q) * V.len(ua)), V.mul(uy, Math.sin(q) * V.len(ua))))); }
      P[0] = a; P[P.length - 1] = b; return P;
    },
    hacer(h) {
      const P = this.puntos(h), c = m.id();
      operacion(() => { const es = []; for (let i = 0; i + 1 < P.length; i++) es.push(...m.linea(P[i], P[i + 1], est.contexto, { c, forzar: true })); m.buscarCaras(es, est.contexto, hacia()); });
      this.pts = [];
    },
    valor() { return this.pts.length === 2 && this.cur ? fmt(Math.abs(this.flecha(this.cur.p))) : this.pts.length === 1 && this.cur ? fmt(V.dist(this.pts[0], this.cur.p)) : ''; },
    vcb(t) { const l = String(t).trim().match(/^(\d+)\s*[ls]$/i); if (l) { this.lados = Math.max(2, +l[1]); return true; } if (this.pts.length !== 2) return false; const h = leerMedida(t); if (isNaN(h)) return false; const s = this.cur ? Math.sign(this.flecha(this.cur.p)) || 1 : 1; this.hacer(h * s); return true; },
    dibujar() {
      if (!this.cur) return;
      if (this.pts.length === 1) lineaOV(this.pts[0], this.cur.p, this.cur.tipo === 'eje' ? this.cur.color : '#18191b', 1.6, [5, 4]);
      if (this.pts.length === 2) { const P = this.puntos(this.flecha(this.cur.p)); for (let i = 0; i + 1 < P.length; i++) lineaOV(P[i], P[i + 1], '#18191b', 2); }
    }
  });

  // ---------- empujar / tirar ----------
  let ultimoEmpuje = 0;
  H.empujar = {
    pista() { return this.fid ? (this.tope != null ? 'Empuja hasta el otro lado y el vano se abre solo · o escribe la distancia' : 'Sube y toca para fijar · o elige el alto abajo (2.40, 2.60… u «Otra medida»)') : 'Toca una cara para empujarla o tirar de ella · dos toques repite la última distancia'; },
    // caras horizontales: se trabaja con el ALTO real (del piso o de la cara de abajo hasta la cara), no con lo que se movió
    get etiqueta() { return (this.fid ? this.alto0 : this.ultimoAlto0) != null ? 'Alto' : 'Distancia'; },
    fid: 0, base: null, dist: 0, ultimoToque: 0, recien: false, alto0: null, ultimoAlto0: null,
    activa() { return !!this.fid; },
    hover(inf) { const c = inf.golpe && inf.golpe.f; const id = c && (c.g === est.contexto) && !m.bloqueado(c) ? c.id : 0; if (id !== est.hoverCara) { est.hoverCara = id; estVer++; pedir(); } },
    abajo(inf) {
      if (this.fid) { this.recien = false; return; }
      const c = inf.golpe && inf.golpe.f; if (!c || c.g !== est.contexto || m.bloqueado(c)) return;
      const t = Date.now();
      if (t - this.ultimoToque < 380 && this.uf === c.id && ultimoEmpuje) { this.uf = 0; return; }
      this.ultimoToque = t; this.uf = c.id;
      this.fid = c.id; this.n = c.n.slice(); this.p0 = inf.golpe.p.slice(); this.baseTxt = m.clonarDatos(); this.base = JSON.parse(this.baseTxt); this.dist = 0; this.recien = true;
      // ¿hay una cara paralela detrás (el otro lado del muro)? al llegar a ella se abre el vano solo
      this.prev = null; this.tope = null; this.iman = 0;
      this.alto0 = null;
      if (Math.abs(c.n[2]) > 0.99) { const fb = m.fondoDe(c.id); this.alto0 = fb ? fb.dist : c.n[2] > 0 ? this.p0[2] : null; }
      if (m.tipoEmpuje(c.id) === 'sacar') { const fo = m.fondoDe(c.id); if (fo) { this.tope = -fo.dist; this.iman = Math.min(0.03, fo.dist * 0.25); } }
      est.hoverCara = 0; estVer++; pista();
    },
    // lo que se está moviendo no sirve de referencia (si no, la cara se "pega" a sí misma)
    opt() {
      if (!this.fid) return {};
      const P = this.prev;
      if (P && P.verts && !P.excl) {
        const vs = new Set(P.verts.map(x => x[0])), cs = new Set([this.fid]);
        for (const v of vs) for (const e of m.ve.get(v) || []) for (const c of m.ef.get(e)) cs.add(c);
        P.excl = { excluirCaras: cs, excluirVerts: vs };
      }
      return P && P.excl ? P.excl : { excluirCaras: new Set([this.fid]) };
    },
    mover(inf, ev, pres) {
      if (!this.fid) return this.hover(inf);
      const ray = cam.rayo(inf.sx, inf.sy); const q = cercanoRecta(this.p0, this.n, ray); if (!q) return;
      let d = V.dot(V.sub(q, this.p0), this.n);
      // imán: extremos, puntos medios y caras paralelas cercanas al puntero
      // imán como en SketchUp: si el lápiz está sobre un punto, una arista o una cara paralela, la cara llega exacto a su nivel
      const punto = inf.tipo === 'extremo' || inf.tipo === 'medio' || inf.tipo === 'arista';
      const paralela = inf.tipo === 'cara' && m.f.get(inf.cara) && Math.abs(V.dot(m.f.get(inf.cara).n, this.n)) > 0.999;
      if (punto || paralela) {
        const di = V.dot(V.sub(inf.p, this.p0), this.n), px = cam.pxPorM(q);
        const ok = punto || Math.abs(di - d) * px < 40;
        if (ok && !(this.tope != null && Math.abs(di - this.tope) < 1e-4)) { d = di; this.ref = inf; } else this.ref = null; // el otro lado del muro tiene su propio imán
      } else this.ref = null;
      this.aplicar(d);
    },
    // La extrusión se arma una sola vez y al arrastrar solo se mueven sus vértices (rápido también en modelos grandes).
    aplicar(d, exacto) {
      // imán hacia el otro lado del muro (y un poco más fuerte para salir de él, así no parpadea)
      if (this.tope != null && d <= this.tope + (exacto ? 1e-4 : this.prev && this.prev.modo === 'perf' ? this.iman * 2.5 : this.iman)) d = this.tope;
      this.dist = d;
      const modo = Math.abs(d) < 1e-5 ? 'cero' : (this.tope != null && d === this.tope) ? 'perf' : d > 0 ? '+' : '-';
      const P = this.prev;
      if (P && P.verts && (modo === '+' || modo === '-') && (P.modo === modo || (P.tipo !== 'libre' && (P.modo === '+' || P.modo === '-')))) { P.modo = modo; m.moverPrevia(P, d); return pedir(); }
      if (P && P.modo === modo && (modo === 'cero' || modo === 'perf')) return;
      if (P) m.cargar(structuredClone(this.base));
      this.prev = { modo };
      try {
        if (modo === 'perf') m.perforar(this.fid, hacia());
        else if (modo !== 'cero') { const o = { previa: true, modo }; m.empujar(this.fid, d, o); this.prev = o; }
      } catch (e) { console.error(e); }
      pedir();
    },
    arriba(inf, ev, arrastre) {
      if (!this.fid) {
        // doble toque: repetir
        const c = inf.golpe && inf.golpe.f;
        if (c && Date.now() - this.ultimoToque < 400 && ultimoEmpuje && !arrastre && this.uf === 0) { const id = c.id; operacion(() => { const fo = ultimoEmpuje < 0 && m.tipoEmpuje(id) === 'sacar' ? m.fondoDe(id) : null; if (fo && -ultimoEmpuje >= fo.dist - 1e-4) m.perforar(id, hacia()); else m.empujar(id, ultimoEmpuje); }); avisar('Repetido: ' + fmt(ultimoEmpuje)); }
        return;
      }
      if (this.recien && !arrastre) { this.recien = false; return; }
      this.fin();
    },
    fin() {
      const d = this.dist, perf = this.tope != null && d === this.tope;
      if (this.prev) m.cargar(structuredClone(this.base));
      if (Math.abs(d) > 1e-5) {
        try { if (perf) m.perforar(this.fid, hacia()); else m.empujar(this.fid, d); } catch (e) { console.error(e); m.cargar(structuredClone(this.base)); avisar('No se pudo: ' + e.message); this.fid = 0; this.base = null; this.prev = null; return; }
        ultimoEmpuje = d; this.ultimaBase = this.baseTxt; this.ultimaCara = this.fid; this.ultimoAlto0 = this.alto0; guardarDeshacer(this.baseTxt);
        if (perf) avisar('Vano abierto');
      }
      this.fid = 0; this.base = null; this.prev = null; pista(); pedir();
    },
    // altos de un toque (y «Otra medida») al levantar una cara; después de soltar, «Cambiar alto»
    opciones() {
      if (this.fid) {
        const alto = this.alto0 != null;
        const s = () => Math.sign(this.dist) || (this.tope != null ? -1 : 1);
        const poner = v => { if (!this.fid) return; this.aplicar(alto ? v - this.alto0 : v * s(), true); this.fin(); pintarOpciones(); pintarVcb(); };
        const actual = alto ? this.alto0 + this.dist : Math.abs(this.dist);
        return (alto ? [2.4, 2.6, 2.8, 3] : []).map(v => ({ t: v.toFixed(2) + ' m', fn: () => poner(v) })).concat([{ t: alto ? 'Escribir alto…' : 'Escribir distancia…', ico: 'teclado', fn: () => pedirMedida(alto ? 'Alto' : 'Distancia', actual > 1e-3 ? actual : 2.6, [], 0.001, 500, poner) }]);
      }
      if (this.ultimaBase && pila[pila.length - 1] === this.ultimaBase) {
        const alto = this.ultimoAlto0 != null, actual = alto ? this.ultimoAlto0 + ultimoEmpuje : Math.abs(ultimoEmpuje);
        return [{ t: (alto ? 'Cambiar alto · ' : 'Cambiar distancia · ') + fmt(actual), ico: 'lapiz', fn: () => pedirMedida(alto ? 'Alto' : 'Distancia', actual, alto ? [2.4, 2.6, 2.8, 3] : [], 0.001, 500, v => { this.vcb(v + 'm'); pintarOpciones(); pintarVcb(); }) }];
      }
      return [];
    },
    valor() { return this.fid ? fmt(this.alto0 != null ? this.alto0 + this.dist : this.dist) : ''; },
    vcb(t) {
      const d = leerMedida(t); if (isNaN(d)) return false;
      if (this.fid) {
        if (this.alto0 != null) { if (d <= 0) { avisar('El alto tiene que ser mayor que 0'); return true; } this.aplicar(d - this.alto0, true); this.fin(); return true; }
        const s = Math.sign(this.dist) || (this.tope != null ? -1 : 1); this.aplicar(d * s, true); this.fin(); return true;
      }
      if (this.ultimaBase && pila[pila.length - 1] === this.ultimaBase && this.ultimoAlto0 != null) {
        if (d <= 0) { avisar('El alto tiene que ser mayor que 0'); return true; }
        m.cargar(JSON.parse(this.ultimaBase)); const nd = d - this.ultimoAlto0;
        if (Math.abs(nd) > 1e-5) m.empujar(this.ultimaCara, nd); ultimoEmpuje = nd; cambio(); return true;
      }
      if (this.ultimaBase && pila[pila.length - 1] === this.ultimaBase) { const s = Math.sign(ultimoEmpuje) || 1; m.cargar(JSON.parse(this.ultimaBase)); const fo = d * s < 0 && m.tipoEmpuje(this.ultimaCara) === 'sacar' ? m.fondoDe(this.ultimaCara) : null; if (fo && -d * s >= fo.dist - 1e-4) { m.perforar(this.ultimaCara, hacia()); ultimoEmpuje = -fo.dist; } else { m.empujar(this.ultimaCara, d * s); ultimoEmpuje = d * s; } cambio(); return true; }
      return false;
    },
    cancelar() { if (this.fid) { m.cargar(structuredClone(this.base)); this.fid = 0; this.base = null; this.prev = null; pedir(); } est.hoverCara = 0; estVer++; },
    dibujar() {
      if (!this.fid || Math.abs(this.dist) < 1e-5) return;
      if (this.ref) lineaOV(this.ref.p, V.add(this.p0, V.mul(this.n, this.dist)), '#6666ff', 1.4, [4, 4]); // a qué nivel se alineó
      const txt = this.tope != null && this.dist === this.tope ? 'atraviesa el muro' : this.alto0 != null ? 'Alto ' + fmt(this.alto0 + this.dist) : fmt(this.dist);
      textoOV(V.add(this.p0, V.mul(this.n, this.dist)), txt + (this.ref ? ' · alineado' : ''));
    }
  };

  // ---------- mover / rotar / escalar (transforman vértices) ----------
  function Transformar(conf) {
    return Object.assign({
      copiar: false, pts: [], sel: null, orig: null, recien: false, copias: 1, ultimo: null,
      activa() { return !!this.sel; },
      tomar(inf) {
        let s = haySel() ? selActual() : selDeEntidad(elegir(inf.sx, inf.sy, inf.tipoPuntero), inf);
        if (!s) return false;
        if (s.caras && !s.aristas) { s.aristas = []; }
        this.sel = s; this.verts = vertsDe(s); this.orig = new Map([...this.verts].map(v => [v, m.P(v).slice()]));
        this.baseTxt = m.clonarDatos();
        if (!haySel()) { if (s.grupos) s.grupos.forEach(g => est.selGrupos.add(g)); if (s.caras) s.caras.forEach(c => est.selCaras.add(c)); if (s.aristas) s.aristas.forEach(e => est.selAristas.add(e)); this.temporal = true; estVer++; }
        return true;
      },
      restaurar() { for (const [v, p] of this.orig) if (m.v.has(v)) m.moverVert(v, p); for (const v of this.verts) for (const e of m.ve.get(v) || []) for (const c of m.ef.get(e)) m.calcNormal(m.f.get(c)); },
      aplicarFn(fn) {
        for (const [v, p] of this.orig) m.moverVert(v, fn(p));
        const cs = new Set(); for (const v of this.verts) for (const e of m.ve.get(v)) for (const c of m.ef.get(e)) cs.add(c);
        for (const c of cs) m.calcNormal(m.f.get(c));
        pedir();
      },
      opt() { return this.sel ? { excluirVerts: this.copiar ? null : this.verts, desde: this.pts[this.pts.length - 1], bloqueo: ejeBloq.v } : {}; },
      abajo(inf) {
        if (!this.sel) { if (!this.tomar(inf)) return avisar('Toca algo para ' + conf.verbo); this.pts = [inf.p.slice()]; this.recien = true; this.alEmpezar && this.alEmpezar(inf); pista(); return; }
        this.recien = false;
      },
      mover(inf) { this.cur = inf; if (this.sel) this.previa(inf); },
      arriba(inf, ev, arrastre) { if (!this.sel) return; if (this.recien && !arrastre) { this.recien = false; return; } this.recien = false; this.paso(inf); pista(); },
      terminar(fn) {
        // fn: transformación final de un punto
        this.restaurar();
        const sel = this.sel, base = this.baseTxt;
        let ok = true;
        try {
          if (this.copiar) {
            const n = this.copias || 1; this.ultimo = { sel, fn, base };
            for (let k = 1; k <= n; k++) this.copiarCon(sel, k === 1 ? fn : (this.fnK ? this.fnK(k) : fn));
          } else {
            m.transformar([...this.verts], fn);
            m.fusionarVertices([...this.verts].filter(v => m.v.has(v)));
            this.ultimo = { sel, fn, base };
          }
        } catch (e) { console.error(e); ok = false; m.cargar(JSON.parse(base)); }
        if (ok) guardarDeshacer(base);
        this.sel = null; this.pts = []; this.copias = 1;
        if (this.temporal) { limpiarSel(); this.temporal = false; }
        ejeBloq.v = null; pintarOpciones(); pedir();
      },
      copiarCon(sel, fn) {
        if (sel.grupos && sel.grupos.length) {
          for (const g of sel.grupos) { const E = m.entidadesGrupo(g); const ng = m.id(); m.grupos.set(ng, { id: ng, nombre: (m.grupos.get(g) || {}).nombre || 'Grupo' }); const d = m.duplicar(E.caras, E.aristas, ng); m.transformar(d.verts, fn); }
        }
        const caras = sel.caras || [], aristas = new Set(sel.aristas || []);
        for (const c of caras) { const F = m.f.get(c); if (F) for (const e of m.aristasCara(F)) aristas.add(e); }
        if (sel.verts && !caras.length && !aristas.size) return;
        if (caras.length || aristas.size) { const d = m.duplicar(caras, [...aristas], est.contexto); m.transformar(d.verts, fn); m.fusionarVertices(d.verts); }
      },
      cancelar() { if (this.sel) { this.restaurar(); this.sel = null; this.pts = []; if (this.temporal) { limpiarSel(); this.temporal = false; } pedir(); } },
      opciones() { return [{ t: 'Copiar', ico: 'copiar', on: this.copiar, fn: () => { this.copiar = !this.copiar; pintarOpciones(); pista(); } }].concat(conf.ejesOp ? ['x', 'y', 'z'].map(k => ({ t: k.toUpperCase(), cls: k, on: ejeBloq.v === EJES[k], fn: () => { ejeBloq.v = ejeBloq.v === EJES[k] ? null : EJES[k]; pintarOpciones(); } })) : []); }
    }, conf);
  }
  // ---------- mover una puerta o ventana: el vano se va con ella ----------
  // Cierra el vano donde estaba, abre uno nuevo donde se suelta y la vuelve a poner con sus mismas medidas.
  const vanoDe = gid => { const G = m.grupos.get(gid); return G && G.vano ? G.vano : null; };
  const itemDeVano = v => Comp.FABRICA.find(x => x.id === v.it) || bib.propios.find(x => x.id === v.it);
  function conVano(v, it, fn) {
    const guard = [bib.item, bib.par, bib.ajustar, bib.centrar];
    bib.item = it; bib.par = { w: v.w, h: v.h, alf: v.alf }; bib.ajustar = v.aj; bib.centrar = false;
    try { return fn(); } finally { [bib.item, bib.par, bib.ajustar, bib.centrar] = guard; }
  }
  // ¿a dónde va? si se suelta sobre otro muro, a ese muro; si no, se desliza por el mismo muro
  function destinoVano(gid, inf, d) {
    const v = vanoDe(gid), cen0 = V.add(v.O, V.add(V.mul(v.u, v.w / 2), [0, 0, v.h / 2]));
    const enHueco = p => { const q = V.sub(p, v.O), a = V.dot(q, v.u), b = -V.dot(q, v.n); return a > -0.01 && a < v.w + 0.01 && q[2] > -0.01 && q[2] < v.h + 0.01 && b > -0.01 && b < (v.T || 0) + 0.01; };
    const gp = inf && inf.sx != null ? golpeCara(cam.rayo(inf.sx, inf.sy), new Set(m.entidadesGrupo(gid).caras)) : null;
    if (gp && Math.abs(gp.f.n[2]) < 0.02 && !enHueco(gp.p)) {
      const mismo = V.dot(gp.f.n, v.n) > 0.999 && Math.abs(V.dot(v.n, V.sub(gp.p, v.O))) < 0.01;
      if (!mismo) return { otro: true, p: gp.p.slice(), n: gp.f.n.slice(), g: gp.f.g, f: gp.f };
    }
    const k = V.dot(d, v.u);
    return { otro: false, k, p: V.add(cen0, V.mul(v.u, k)), n: v.n, g: v.g };
  }
  H.mover = Transformar({
    verbo: 'moverlo', ejesOp: true, etiqueta: 'Distancia',
    pista() { return this.vano ? 'Llévala por el muro o a otro muro y suelta: el vano se mueve con ella · o escribe la distancia' : this.sel ? 'Toca el destino · escribe la distancia · después de copiar: «x3» repite, «/3» divide' : (this.copiar ? 'Copiar: ' : '') + 'Toca lo que quieres mover (o la selección) en un punto de referencia'; },
    alEmpezar() {
      const s = this.sel, g = s && s.grupos && s.grupos.length === 1 && !(s.caras || []).length && !(s.aristas || []).length ? s.grupos[0] : null;
      this.vano = g && vanoDe(g) ? g : null; this.dest = null;
    },
    previa(inf) {
      const d = V.sub(inf.p, this.pts[0]); this.d = d;
      if (!this.vano) return this.aplicarFn(p => V.add(p, d));
      const D = destinoVano(this.vano, inf, d), v = vanoDe(this.vano); this.dest = D; this.marco = null;
      if (D.otro) {
        this.aplicarFn(p => V.add(p, d));
        const it = itemDeVano(v); if (it) this.marco = conVano(v, it, () => H.colocar.enMuro(D.f, D.p, null));
      } else { const t = V.mul(v.u, D.k); this.aplicarFn(p => V.add(p, t)); }
    },
    paso(inf) {
      const d = V.sub(inf.p, this.pts[0]); if (V.len(d) < 1e-6) return;
      if (this.vano) return this.terminarVano(destinoVano(this.vano, inf, d));
      this.dUlt = d; this.fnK = k => p => V.add(p, V.mul(d, k)); this.terminar(p => V.add(p, d));
    },
    terminarVano(D) {
      this.restaurar();
      const gid = this.vano, v = vanoDe(gid), it = itemDeVano(v), base = this.baseTxt, copiar = this.copiar; let error = '';
      if (!D.otro && Math.abs(D.k) < 1e-4) error = 'no se movió';
      else try {
        if (!it) throw new Error('este componente ya no está en tu biblioteca');
        if (!copiar) { m.cerrarVano(v.g, v.O, v.u, v.n, v.w, v.h, v.T); borrarGrupo(gid); }
        const f = m._caraEn(D.p, D.n, D.g); if (!f) throw new Error('no se encontró el muro');
        const c = conVano(v, it, () => H.colocar.enMuro(f, D.p, null));
        if (!c.ok) throw new Error(c.msg.replace(/^Aquí choca/, 'Ahí choca'));
        if (!conVano(v, it, () => H.colocar.poner(c, 'editar'))) throw new Error('no se pudo colocar');
        this.colocado = c;
      } catch (e) { console.error(e); error = e.message; }
      if (error) { m.cargar(JSON.parse(base)); registrarMatsModelo(); if (error !== 'no se movió') avisar('No se movió: ' + error); }
      else { guardarDeshacer(base); avisar((copiar ? 'Copiada' : 'Movida') + ` · a ${fmt(this.colocado.izq)} del borde del muro`); }
      this.sel = null; this.pts = []; this.copias = 1; this.vano = null; this.dest = null; this.marco = null; this.temporal = false; this.ultimo = null;
      limpiarSel(); ejeBloq.v = null; pintarOpciones(); pista(); pedir();
    },
    cancelar() { this.vano = null; this.dest = null; this.marco = null; Transformar({}).cancelar.call(this); },
    valor() { return this.sel && this.d ? fmt(this.vano && this.dest && !this.dest.otro ? Math.abs(this.dest.k) : V.len(this.d)) : ''; },
    vcb(t) {
      if (this.vano && this.sel && this.d) {
        const L = leerMedida(t); if (!(L > 0)) return false;
        const v = vanoDe(this.vano), sg = Math.sign(V.dot(this.d, v.u)) || 1;
        this.terminarVano(destinoVano(this.vano, null, V.mul(v.u, sg * L))); return true;
      }
      const arr = String(t).trim().match(/^[x*](\d+)$/i), div = String(t).trim().match(/^\/(\d+)$/);
      if ((arr || div) && this.ultimo && this.dUlt && pila[pila.length - 1] === this.ultimo.base) {
        const n = +(arr || div)[1]; if (n < 1 || n > 500) return false; const d = div ? V.mul(this.dUlt, 1 / n) : this.dUlt;
        m.cargar(JSON.parse(this.ultimo.base)); pila.pop();
        const base = this.ultimo.base;
        for (let k = 1; k <= n; k++) this.copiarCon(this.ultimo.sel, p => V.add(p, V.mul(d, k)));
        guardarDeshacer(base); this.ultimo.base = base; avisar(n + ' copias'); return true;
      }
      if (!this.sel || !this.d) return false; const L = leerMedida(t); if (!(L > 0)) return false;
      const d = V.mul(V.norm(this.d), L); this.dUlt = d; this.terminar(p => V.add(p, d)); return true;
    },
    dibujar() {
      if (!this.sel || !this.cur) return;
      if (this.marco && this.marco.R) { const ok = this.marco.ok, col = ok ? '#6666ff' : '#d64545'; poliOV(this.marco.R, col, ok ? '#6666ff2e' : '#d6454526', 2); if (!ok && this.marco.msg) textoOV(this.marco.cen, this.marco.msg.replace(/^Aquí choca/, 'Choca')); }
      if (this.vano) return;
      lineaOV(this.pts[0], this.cur.p, this.cur.tipo === 'eje' ? this.cur.color : '#18191b99', 1.4, [5, 4]);
    }
  });
  H.rotar = Transformar({
    verbo: 'girarlo', etiqueta: 'Ángulo',
    pista() { return !this.sel ? 'Toca el centro de giro (el plano se toma de la cara bajo el lápiz)' : this.pts.length === 1 ? 'Toca el punto de referencia (inicio del ángulo)' : 'Mueve para girar y toca · escribe el ángulo en grados'; },
    alEmpezar(inf) { this.n = ejeBloq.v ? ejeBloq.v.d.slice() : (inf.golpe && inf.golpe.f ? inf.golpe.f.n.slice() : [0, 0, 1]); this.ang = 0; },
    opt() { return this.sel ? { excluirVerts: this.copiar ? null : this.verts, plano: { n: this.n, p0: this.pts[0] } } : {}; },
    angulo(p) {
      const c = this.pts[0], n = this.n; const a = V.sub(this.pts[1], c), b = V.sub(p, c);
      let ang = Math.atan2(V.dot(V.cross(a, b), n), V.dot(a, b));
      const g = ang * 180 / Math.PI, s = Math.round(g / 15) * 15; if (Math.abs(g - s) < 2.5) ang = s * Math.PI / 180;
      return ang;
    },
    rot(ang) { const c = this.pts[0], n = this.n; return p => { const v = V.sub(p, c), co = Math.cos(ang), si = Math.sin(ang), d = V.dot(n, v), k = V.cross(n, v); return V.add(c, [v[0] * co + k[0] * si + n[0] * d * (1 - co), v[1] * co + k[1] * si + n[1] * d * (1 - co), v[2] * co + k[2] * si + n[2] * d * (1 - co)]); }; },
    previa(inf) { if (this.pts.length < 2) return; this.ang = this.angulo(inf.p); this.aplicarFn(this.rot(this.ang)); },
    paso(inf) {
      if (this.pts.length === 1) { if (V.dist(inf.p, this.pts[0]) < 1e-5) return; this.pts.push(inf.p.slice()); return; }
      const a = this.angulo(inf.p); this.aUlt = a; this.fnK = k => this.rot(a * k); this.terminar(this.rot(a));
    },
    valor() { return this.sel && this.pts.length === 2 ? (this.ang * 180 / Math.PI).toFixed(1) + '°' : ''; },
    vcb(t) {
      const arr = String(t).trim().match(/^[x*](\d+)$/i);
      if (arr && this.ultimo && this.aUlt != null && pila[pila.length - 1] === this.ultimo.base) { const n = +arr[1]; m.cargar(JSON.parse(this.ultimo.base)); pila.pop(); const base = this.ultimo.base, c0 = this.pts0, a = this.aUlt; for (let k = 1; k <= n; k++) this.copiarCon(this.ultimo.sel, this.rotC(this.cUlt, this.nUlt, a * k)); guardarDeshacer(base); this.ultimo.base = base; return true; }
      if (!this.sel || this.pts.length < 2) return false; const g = parseFloat(String(t).replace(',', '.')); if (isNaN(g)) return false;
      const a = g * Math.PI / 180; this.aUlt = a; this.terminar(this.rot(a)); return true;
    },
    rotC(c, n, ang) { const s = this.pts, nn = this.n; this.pts = [c]; this.n = n; const f = this.rot(ang); this.pts = s; this.n = nn; return f; },
    terminarBase: null,
    dibujar() {
      if (!this.sel) { if (this.cur) { const n = ejeBloq.v ? ejeBloq.v.d : (this.cur.golpe && this.cur.golpe.f ? this.cur.golpe.f.n : Z); const [u, v] = ejesDe(n); const r = 26 / cam.pxPorM(this.cur.p); poliOV(circuloPts(this.cur.p, 0, r, u, v, 36), '#3157d6', null, 1.4); } return; }
      this.cUlt = this.pts[0]; this.nUlt = this.n;
      const [u, v] = ejesDe(this.n); const r = 40 / cam.pxPorM(this.pts[0]);
      poliOV(circuloPts(this.pts[0], 0, r, u, v, 48), '#3157d6', '#3157d610', 1.4);
      if (this.pts.length === 2) { lineaOV(this.pts[0], this.pts[1], '#3157d6', 1.2, [5, 4]); if (this.cur) lineaOV(this.pts[0], this.cur.p, '#18191b', 1.4); }
    }
  });
  H.escalar = Transformar({
    verbo: 'escalarlo', ejesOp: true, etiqueta: 'Escala',
    pista() { return !this.sel ? 'Toca el punto fijo (ancla) de lo que vas a escalar' : this.pts.length === 1 ? 'Toca un punto de referencia' : 'Mueve para escalar y toca · escribe el factor (2 = doble, 0.5 = mitad)'; },
    alEmpezar() { this.k = 1; this.eje = ejeBloq.v; },
    opt() { return this.sel ? { excluirVerts: this.verts, desde: this.pts[this.pts.length === 2 ? 0 : 0] } : {}; },
    factor(p) { const a = this.pts[0], r = V.sub(this.pts[1], a), L = V.len(r); if (L < 1e-6) return 1; return V.dot(V.sub(p, a), r) / (L * L); },
    esc(k) { const a = this.pts[0], e = this.eje; return p => { const v = V.sub(p, a); if (!e) return V.add(a, V.mul(v, k)); const d = V.dot(v, e.d); return V.add(p, V.mul(e.d, d * (k - 1))); }; },
    previa(inf) { if (this.pts.length < 2) return; this.k = this.factor(inf.p); if (Math.abs(this.k) < 0.01) this.k = 0.01 * Math.sign(this.k || 1); this.aplicarFn(this.esc(this.k)); },
    paso(inf) { if (this.pts.length === 1) { if (V.dist(inf.p, this.pts[0]) < 1e-5) return; this.pts.push(inf.p.slice()); this.eje = ejeBloq.v; return; } this.terminar(this.esc(this.k)); },
    valor() { return this.sel && this.pts.length === 2 ? this.k.toFixed(3) : ''; },
    vcb(t) { if (!this.sel || this.pts.length < 2) return false; const k = parseFloat(String(t).replace(',', '.')); if (!(k > 0)) return false; this.terminar(this.esc(k)); return true; },
    dibujar() { if (this.sel && this.pts.length === 2 && this.cur) { lineaOV(this.pts[0], this.cur.p, '#18191b', 1.4, [5, 4]); } }
  });

  H.equidistancia = {
    pista() { return this.fid ? 'Mueve hacia adentro o afuera y toca · escribe la distancia' : 'Toca una cara para hacer su contorno equidistante'; },
    etiqueta: 'Distancia', fid: 0, d: 0,
    activa() { return !!this.fid; },
    abajo(inf) { if (this.fid) { this.recien = false; return; } const c = inf.golpe && inf.golpe.f; if (!c || c.g !== est.contexto || m.bloqueado(c)) return; this.fid = c.id; this.p0 = inf.golpe.p; this.recien = true; this.d = 0; },
    mover(inf) {
      if (!this.fid) { const c = inf.golpe && inf.golpe.f; const id = c && c.g === est.contexto && !m.bloqueado(c) ? c.id : 0; if (id !== est.hoverCara) { est.hoverCara = id; estVer++; pedir(); } return; }
      const f = m.f.get(this.fid); const ray = cam.rayo(inf.sx, inf.sy); const p = planoRayo(f.n, this.p0, ray) || inf.p;
      const c = m.puntoInterior(f), dir = V.sub(c, this.p0), mov = V.sub(p, this.p0);
      this.d = V.len(mov) * Math.sign(V.dot(mov, dir) || 1); pedir();
    },
    arriba(inf, ev, arrastre) { if (!this.fid) return; if (this.recien && !arrastre) { this.recien = false; return; } this.hacer(this.d); },
    hacer(d) { const fid = this.fid; this.fid = 0; est.hoverCara = 0; estVer++; if (Math.abs(d) < 1e-4) return; operacion(() => m.equidistancia(fid, d, hacia())); this.ultimo = d; pista(); },
    valor() { return this.fid ? fmt(this.d) : ''; },
    vcb(t) { if (!this.fid) return false; const d = leerMedida(t); if (isNaN(d)) return false; this.hacer(d * (Math.sign(this.d) || 1)); return true; },
    cancelar() { this.fid = 0; est.hoverCara = 0; estVer++; pedir(); },
    dibujar() { if (!this.fid || Math.abs(this.d) < 1e-4) return; const P = m.puntosEquidistancia(this.fid, this.d); if (P) poliOV(P, '#2f6bff', null, 1.8); }
  };

  H.medir = DosPuntos({
    pista() { return this.pts.length ? 'Toca el segundo punto' : 'Toca el primer punto para medir'; },
    etiqueta: 'Distancia',
    opt() { return this.pts.length ? { desde: this.pts[0], bloqueo: ejeBloq.v } : {}; },
    siguiente(inf) { const d = V.dist(this.pts[0], inf.p); this.res = [this.pts[0], inf.p.slice()]; avisar('Distancia: ' + fmt(d)); this.pts = []; },
    valor() { if (this.pts.length && this.cur) return fmt(V.dist(this.pts[0], this.cur.p)); return this.res ? fmt(V.dist(this.res[0], this.res[1])) : ''; },
    dibujar() {
      if (this.pts.length && this.cur) { lineaOV(this.pts[0], this.cur.p, this.cur.tipo === 'eje' ? this.cur.color : '#18191b', 1.6, [6, 4]); textoOV(this.cur.p, fmt(V.dist(this.pts[0], this.cur.p))); }
      else if (this.res) { lineaOV(this.res[0], this.res[1], '#2f6bff', 1.6, [6, 4]); }
    }
  });
  H.cota = DosPuntos({
    pista() { return this.pts.length === 0 ? 'Toca el primer punto de la cota' : this.pts.length === 1 ? 'Toca el segundo punto' : 'Aleja la cota y toca para dejarla'; },
    etiqueta: 'Cota',
    opt() { return this.pts.length === 1 ? { desde: this.pts[0], bloqueo: ejeBloq.v } : {}; },
    siguiente(inf) {
      if (this.pts.length === 1) { if (V.dist(inf.p, this.pts[0]) < 1e-5) return; this.pts.push(inf.p.slice()); return; }
      const o = this.offset(inf); const a = this.pts[0], b = this.pts[1];
      operacion(() => m.cotas.push({ a, b, o })); this.pts = [];
    },
    offset(inf) {
      const a = this.pts[0], b = this.pts[1], d = V.norm(V.sub(b, a));
      const ray = cam.rayo(inf.sx, inf.sy);
      // plano que contiene la cota y mira a la cámara
      let n = V.cross(d, V.cross(cam.adelante(), d)); if (V.len(n) < 1e-6) n = Z; n = V.norm(n);
      const p = planoRayo(n, a, ray) || inf.p; let o = V.sub(p, a); o = V.sub(o, V.mul(d, V.dot(o, d))); return o;
    },
    valor() { return this.pts.length ? fmt(V.dist(this.pts[0], this.pts[1] || (this.cur ? this.cur.p : this.pts[0]))) : ''; },
    dibujar() {
      if (!this.cur || !this.pts.length) return;
      if (this.pts.length === 1) { lineaOV(this.pts[0], this.cur.p, '#18191b', 1.3, [5, 4]); return; }
      const o = this.offset(this.cur), a = this.pts[0], b = this.pts[1];
      lineaOV(a, V.add(a, o), '#18191b', 1); lineaOV(b, V.add(b, o), '#18191b', 1); lineaOV(V.add(a, o), V.add(b, o), '#18191b', 1.4);
      textoOV(V.lerp(V.add(a, o), V.add(b, o), 0.5), fmt(V.dist(a, b)));
    }
  });
  // navegación con herramienta (para ratón o dedo)
  H.orbitar = { pista: () => 'Arrastra para girar la vista', muestraInf: false, abajo(inf) { this.u = [inf.sx, inf.sy]; this.piv = pivoteEn(inf.sx, inf.sy); }, mover(inf, ev, pres) { if (pres && this.u) { cam.orbitar(this.piv, -(inf.sx - this.u[0]) * 0.008, -(inf.sy - this.u[1]) * 0.008); this.u = [inf.sx, inf.sy]; pedir(); } }, arriba() { this.u = null; } };
  H.desplazar = { pista: () => 'Arrastra para desplazar la vista', muestraInf: false, abajo(inf) { this.u = [inf.sx, inf.sy]; this.piv = pivoteEn(inf.sx, inf.sy); }, mover(inf, ev, pres) { if (pres && this.u) { cam.desplazar(inf.sx - this.u[0], inf.sy - this.u[1], this.piv); this.u = [inf.sx, inf.sy]; pedir(); } }, arriba() { this.u = null; } };

  // =================================================================
  //  BIBLIOTECA ARQUITECTÓNICA (barra derecha)
  //  · Ventanas, puertas y vanos paramétricos: se colocan sobre un muro, lo cortan de lado a lado
  //    y se adaptan a su espesor. Ancho, alto y alféizar se escriben en el panel.
  //  · Componentes propios (guardados desde la selección) o importados (.skp .dae .obj .stl):
  //    se colocan a la medida que se les dé; los de puertas y ventanas también abren su vano.
  // =================================================================
  const Comp = R3.Comp;
  const bib = { cat: null, item: null, par: null, propios: [], centrar: false, giro: 0, ajustar: false, mem: new Map() };
  H.colocar = {
    muestraInf: false, pos: null, ultimo: null, etiqueta: 'Dist. al borde',
    pista() {
      const it = bib.item; if (!it) return 'Elige una ventana, puerta o componente en la barra de la derecha';
      return it.vano ? 'Toca el muro donde va y arrastra para ubicarlo · después puedes escribir la distancia exacta al borde izquierdo' : 'Toca el piso o un muro para colocarlo · arrastra para ubicarlo';
    },
    activa() { return false; },
    cancelar() { this.pos = null; pedir(); },
    cancelarToque() { this.pos = null; pedir(); },
    abajo(inf) { this.pos = this.calcular(inf); },
    mover(inf) { this.pos = this.calcular(inf); },
    arriba(inf) { const c = this.calcular(inf); this.pos = null; if (!c) return; if (!c.ok) return avisar(c.msg); this.poner(c); },
    calcular(inf) {
      const it = bib.item; if (!it || !bib.par) return null;
      const gp = inf.golpe;
      if (!it.vano) return this.libre(inf);
      if (!gp) return { ok: false, msg: 'Toca un muro para colocar «' + it.nombre + '»' };
      return this.enMuro(gp.f, gp.p, null);
    },
    // rectángulo del vano sobre la cara f, cerca del punto p. izq: distancia exacta al borde izquierdo (o null)
    enMuro(f, p, izq) {
      if (Math.abs(f.n[2]) > 0.02) return { ok: false, msg: 'Va en un muro: toca una cara vertical' };
      const n = V.norm([f.n[0], f.n[1], 0]), u = V.cross(Z, n);
      let s0 = Infinity, s1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const v of f.loops[0]) { const q = m.P(v), s = V.dot(q, u); s0 = Math.min(s0, s); s1 = Math.max(s1, s); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
      const L = s1 - s0, { w, h, alf } = bib.par;
      if (w > L + 1e-6) return { ok: false, msg: `No cabe: el muro mide ${fmt(L)} de largo y el vano ${fmt(w)}` };
      if (alf + h > z1 - z0 + 1e-6) return { ok: false, msg: `No cabe: el muro tiene ${fmt(z1 - z0)} de alto` };
      let x = izq != null ? izq : Math.round((V.dot(p, u) - s0 - w / 2) / 0.05) * 0.05;
      if (izq == null && (bib.centrar || Math.abs(x - (L - w) / 2) < 0.04)) x = (L - w) / 2;
      x = Math.max(0, Math.min(L - w, x));
      let O = V.add(V.add(p, V.mul(u, s0 + x - V.dot(p, u))), [0, 0, z0 + alf - p[2]]);
      O = V.sub(O, V.mul(f.n, V.dot(f.n, O) - f.d));
      const R = [O, V.add(O, V.mul(u, w)), V.add(V.add(O, V.mul(u, w)), [0, 0, h]), V.add(O, [0, 0, h])];
      const cen = V.add(O, V.add(V.mul(u, w / 2), [0, 0, h / 2]));
      const base = { f: f.id, O, u, n, w, h, R, cen, izq: x, der: L - w - x, alf };
      let libre = m.puntoEnCara(f, cen) && R.every(q => m.puntoEnCaraOBorde(f, q));
      if (libre) for (const Lp of f.loops) for (const v of Lp) { const q = m.P(v), s = V.dot(q, u) - s0 - x, z = q[2] - z0 - alf; if (s > 1e-4 && s < w - 1e-4 && z > 1e-4 && z < h - 1e-4) { libre = false; break; } }
      if (!libre) return Object.assign(base, { ok: false, msg: 'Aquí choca con otro vano o con el borde del muro' });
      return Object.assign(base, { ok: true });
    },
    libre(inf) {
      const { w, d, h, alt } = bib.par, gp = inf.golpe, k = bib.giro;
      const muro = gp && Math.abs(gp.f.n[2]) < 0.02;
      let n = null, a0 = 0, C = inf.p.slice(), zb = inf.p[2];
      if (muro) {
        n = V.norm([gp.f.n[0], gp.f.n[1], 0]); if (gp.atras) n = V.neg(n);
        const u = V.cross(Z, n); a0 = Math.atan2(u[1], u[0]);
        zb = Infinity; for (const v of gp.f.loops[0]) zb = Math.min(zb, m.P(v)[2]);
        C = V.add(gp.p, V.mul(n, (k % 2 ? w : d) / 2));
      }
      const a = a0 + k * Math.PI / 2, x = [Math.cos(a), Math.sin(a), 0], y = [-Math.sin(a), Math.cos(a), 0];
      // piezas que van sobre un mesón (lavatorios, encimera, microondas…): si se toca una superficie
      // horizontal que no es el piso, se apoyan encima de ella; en el piso o en un muro usan su altura
      const sobre = bib.item.apoyo && gp && !muro && gp.f.n[2] > 0.9 && inf.p[2] > 0.3;
      const O = V.sub(V.sub(C, V.mul(x, w / 2)), V.mul(y, d / 2)); O[2] = sobre ? inf.p[2] : zb + alt;
      return { ok: true, libre: true, O, x, y, w, d, h };
    },
    poner(c, reemplazo) {
      const it = bib.item, antes = m.clonarDatos(); let aviso = it.nombre + ' colocado';
      try {
        if (c.libre) Comp.insertar(m, it, { O: c.O, x: c.x, y: c.y }, [c.w / it.dim[0], c.d / it.dim[1], c.h / it.dim[2]], colorAMat);
        else {
          const g = m.f.get(c.f).g, R = c.R; let es = [];
          for (let i = 0; i < 4; i++) es.push(...m.linea(R[i], R[(i + 1) % 4], g, { forzar: true }));
          m.buscarCaras(es, g, hacia());
          const reg = m._caraEn(c.cen, c.n, g);
          if (!reg || !m._sobreContorno(reg, R)) throw new Error('no se pudo abrir el vano aquí');
          const fo = m.fondoDe(reg.id); let T = 0;
          if (fo) { T = fo.dist; m.perforar(reg.id, hacia()); }
          else { m.quitarCara(reg.id); aviso += ' · el muro no tiene espesor aquí: solo se abrió esta cara'; }
          const mk = { O: c.O, x: c.u, y: V.neg(c.n) };
          let gid;
          if (it.fabrica) gid = Comp.construirFabrica(m, it, mk, c.w, c.h, T);
          else {
            const sy = bib.ajustar && T > 0 ? T / it.dim[1] : 1, dy = (T - it.dim[1] * sy) / 2;
            gid = Comp.insertar(m, it, { O: V.add(c.O, V.mul(mk.y, dy)), x: mk.x, y: mk.y }, [c.w / it.dim[0], sy, c.h / it.dim[2]], colorAMat);
          }
          // con esto se puede volver a editar (ancho, alto, alféizar, distancia) o quitar tapando el muro
          if (gid && m.grupos.get(gid)) m.grupos.get(gid).vano = { it: it.id, g, O: c.O, u: c.u, n: c.n, w: c.w, h: c.h, T, alf: c.alf, izq: c.izq, aj: !!bib.ajustar };
          if (T) aviso += ` · muro de ${fmt(T)} · a ${fmt(c.izq)} del borde`;
        }
      } catch (e) { console.error(e); m.cargar(JSON.parse(antes)); registrarMatsModelo(); pedir(); avisar('No se pudo colocar: ' + e.message); return false; }
      registrarMatsModelo();
      if (reemplazo === 'editar') { this.ultimo = null; return true; }
      const base = reemplazo ? this.ultimo.base : antes;
      if (reemplazo) cambio(); else guardarDeshacer(antes);
      this.ultimo = c.libre ? null : { c, base, item: it.id };
      bib.mem.set(it.id, Object.assign({}, bib.par));
      avisar(aviso); pintarVcb(); return true;
    },
    // vuelve a colocar el último vano con otras medidas u otra distancia (mientras no se haya hecho otra cosa)
    reaplicar(izq) {
      const U = this.ultimo; if (!U || !bib.item || U.item !== bib.item.id || pila[pila.length - 1] !== U.base) return false;
      const actual = m.clonarDatos();
      m.cargar(JSON.parse(U.base)); registrarMatsModelo();
      const f = m.f.get(U.c.f), c = f && this.enMuro(f, U.c.O, izq != null ? izq : U.c.izq);
      if (c && c.ok && this.poner(c, true)) return true;
      m.cargar(JSON.parse(actual)); registrarMatsModelo(); pedir();
      avisar(c && c.msg ? c.msg : 'No se pudo cambiar'); return true;
    },
    valor() { const c = this.pos && this.pos.R ? this.pos : this.ultimo && this.ultimo.c; return c ? fmt(c.izq) : ''; },
    vcb(t) { const d = leerMedida(t); if (isNaN(d) || d < 0) return false; return this.reaplicar(d); },
    opciones() {
      const it = bib.item; if (!it) return [];
      const L = [];
      if (it.vano) L.push({ t: 'Centrar en el muro', on: bib.centrar, fn: () => { bib.centrar = !bib.centrar; pintarOpciones(); } });
      if (it.vano && !it.fabrica) L.push({ t: 'Ajustar al espesor del muro', on: bib.ajustar, fn: () => { bib.ajustar = !bib.ajustar; pintarOpciones(); } });
      if (!it.vano) L.push({ t: 'Girar 90°', ico: 'girar', fn: () => { bib.giro = (bib.giro + 1) % 4; pedir(); } });
      L.push({ t: 'Terminar', fn: () => usar('seleccionar') });
      return L;
    },
    dibujar() {
      const c = this.pos; if (!c) return;
      if (c.R) {
        const col = c.ok ? '#6666ff' : '#d64545';
        poliOV(c.R, col, c.ok ? '#6666ff2e' : '#d6454526', 2);
        if (c.ok) {
          const mid = V.add(c.O, [0, 0, c.h / 2]), mid2 = V.add(mid, V.mul(c.u, c.w));
          if (c.izq > 1e-4) { lineaOV(mid, V.sub(mid, V.mul(c.u, c.izq)), col, 1.2, [4, 3]); textoOV(V.sub(mid, V.mul(c.u, c.izq / 2)), fmt(c.izq)); }
          if (c.der > 1e-4) { lineaOV(mid2, V.add(mid2, V.mul(c.u, c.der)), col, 1.2, [4, 3]); textoOV(V.add(mid2, V.mul(c.u, c.der / 2)), fmt(c.der)); }
        }
      } else if (c.libre) {
        const B = [c.O, V.add(c.O, V.mul(c.x, c.w)), V.add(V.add(c.O, V.mul(c.x, c.w)), V.mul(c.y, c.d)), V.add(c.O, V.mul(c.y, c.d))], T = B.map(p => V.add(p, [0, 0, c.h]));
        poliOV(B, '#6666ff', '#6666ff2e', 2); poliOV(T, '#6666ff', null, 1.4);
        for (let i = 0; i < 4; i++) lineaOV(B[i], T[i], '#6666ff', 1.4);
        lineaOV(V.lerp(B[0], B[1], 0.5), V.sub(V.lerp(B[0], B[1], 0.5), V.mul(c.y, Math.min(0.25, c.d))), '#6666ff', 2.4); // marca el frente
      }
    }
  };
  // Editar una ventana o puerta ya colocada: tapa su vano y la vuelve a poner con las medidas nuevas.
  function editarVano(gid) {
    const G = m.grupos.get(gid), v = G && G.vano; if (!v) return;
    const it = Comp.FABRICA.find(x => x.id === v.it) || bib.propios.find(x => x.id === v.it);
    const campo = (id, t, val) => `<label>${t}<input type="text" inputmode="decimal" id="${id}" value="${+val.toFixed(3)}"></label>`;
    dialogo(`<h3>${esc(G.nombre)}</h3><p>Medidas en metros.</p>${it ? `<div class="dos">${campo('eW', 'Ancho', v.w)}${campo('eH', 'Alto', v.h)}${campo('eA', 'Alféizar (desde el piso)', v.alf)}${campo('eI', 'Distancia al borde izquierdo', v.izq)}</div>` : '<p class="nota">Este componente ya no está en tu biblioteca: solo se puede quitar.</p>'}
      <div class="fila"><button class="peligro" id="eQ" style="margin-right:auto">Quitar y tapar</button><button id="dNo">Cancelar</button>${it ? '<button class="pri" id="dSi">Aplicar</button>' : ''}</div>`, () => {
      $('dlgCaja').querySelectorAll('input').forEach(i => i.onfocus = () => i.select());
      const hacer = quitar => {
        const num = id => parseFloat(String($(id).value).replace(',', '.'));
        const par = quitar ? null : { w: num('eW'), h: num('eH'), alf: num('eA') }, izq = quitar ? 0 : num('eI');
        if (par && (!(par.w >= 0.02) || !(par.h >= 0.02) || !(par.alf >= 0) || !(izq >= 0))) return avisar('Revisa las medidas');
        cerrarDlg(); limpiarSel();
        const antes = m.clonarDatos(), guard = [bib.item, bib.par, bib.ajustar]; let error = '';
        try {
          m.cerrarVano(v.g, v.O, v.u, v.n, v.w, v.h, v.T); borrarGrupo(gid);
          if (!quitar) {
            const cen = V.add(v.O, V.add(V.mul(v.u, v.w / 2), [0, 0, v.h / 2])), f = m._caraEn(cen, v.n, v.g);
            if (!f) throw new Error('no se encontró el muro');
            bib.item = it; bib.par = par; bib.ajustar = v.aj;
            const c = H.colocar.enMuro(f, v.O, izq);
            if (!c.ok) error = c.msg; else if (!H.colocar.poner(c, 'editar')) error = 'no se pudo colocar';
          }
        } catch (e) { console.error(e); error = e.message; }
        [bib.item, bib.par, bib.ajustar] = guard;
        if (error) { m.cargar(JSON.parse(antes)); registrarMatsModelo(); pedir(); return avisar('No se cambió: ' + error); }
        guardarDeshacer(antes); avisar(quitar ? 'Quitado: el muro quedó tapado' : 'Medidas cambiadas');
      };
      $('dNo').onclick = cerrarDlg; $('eQ').onclick = () => hacer(true); if ($('dSi')) $('dSi').onclick = () => hacer(false);
    });
  }
  const catDe = id => Comp.CATS.find(x => x.id === id);
  const dimTxt = it => it.vano ? `${(it.w || it.dim[0]).toFixed(2)} × ${(it.h || it.dim[2]).toFixed(2)}` : it.dim.map(x => x.toFixed(2)).join(' × ');
  async function cargarPropios() { try { bib.propios = await Comp.Almacen.todos(); } catch (e) { console.error(e); bib.propios = []; } }
  function itemsDe(cat) { return Comp.FABRICA.filter(x => x.cat === cat).concat(bib.propios.filter(x => x.cat === cat).sort((a, b) => a.nombre.localeCompare(b.nombre))); }
  function pintarBibBarra() {
    const el = $('biblio');
    el.innerHTML = Comp.CATS.map(c => `<button class="ib" data-c="${c.id}" title="${c.nombre}">${icono(c.ico)}</button>`).join('') + `<div class="sep"></div><button class="ib" data-c="+" title="Importar modelos a la biblioteca">${icono('importar')}</button>`
      + (window.EN_ARKIPRO ? `<button class="ib" id="bEscalera" title="Escalera"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h4v-4h4v-4h4V8h4V4"/><path d="M3 20V16M7 16v-4M11 12V8M15 8V4"/></svg></button><div class="sep"></div><button class="ib" id="bCapas" title="Capas"><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 3 8l9 5 9-5z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></svg></button>` : '');
    const bc = $('bCapas'); if (bc) bc.onclick = () => { try { window.parent.ArkiPro.capas(); } catch (e) {} };
    const be = $('bEscalera'); if (be) be.onclick = () => { try { window.parent.ArkiPro.escalera(); } catch (e) {} };
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => b.dataset.c === '+' ? elegirArchivosBib() : abrirBib(b.dataset.c));
  }
  function marcarBib() { const ab = !$('pBib').classList.contains('oculto'); document.querySelectorAll('#biblio [data-c]').forEach(b => b.classList.toggle('on', ab && b.dataset.c === bib.cat)); }
  function cerrarBib() { $('pBib').classList.add('oculto'); marcarBib(); }
  function abrirBib(cat) {
    if (bib.cat === cat && !$('pBib').classList.contains('oculto')) return cerrarBib();
    bib.cat = cat; $('pMat').classList.add('oculto'); $('pCortes').classList.add('oculto'); $('pBib').classList.remove('oculto'); pintarBib(); marcarBib();
  }
  function pintarBib() {
    const c = catDe(bib.cat); if (!c) return;
    $('bibTit').textContent = c.nombre;
    const L = itemsDe(bib.cat), el = $('bibLista');
    el.innerHTML = L.length ? L.map(it => `<div class="bib-it${bib.item && bib.item.id === it.id ? ' on' : ''}"><button data-it="${it.id}">${it.mini ? `<img src="${it.mini}" alt="">` : `<span class="bib-ico">${icono(c.ico)}</span>`}<b>${esc(it.nombre)}</b><small>${dimTxt(it)} m</small></button>${it.fabrica ? '' : `<button class="mas" data-mas="${it.id}">⋯</button>`}</div>`).join('')
      : `<div class="bib-vacia">Todavía no tienes nada en <b>${c.nombre}</b>.<br><br>Toca <b>Importar modelos</b> para traer tus archivos de SketchUp (.skp), o modela algo aquí, selecciónalo y toca <b>«A la biblioteca»</b>.</div>`;
    el.querySelectorAll('[data-it]').forEach(b => b.onclick = () => elegirItem(L.find(x => x.id === b.dataset.it)));
    el.querySelectorAll('[data-mas]').forEach(b => b.onclick = () => opcionesComp(L.find(x => x.id === b.dataset.mas)));
    pintarBibPar();
  }
  function elegirItem(it) {
    if (!it) return;
    bib.item = it; bib.giro = 0; H.colocar.ultimo = null; H.colocar.pos = null;
    bib.par = Object.assign({}, bib.mem.get(it.id) || (it.vano ? { w: it.w || it.dim[0], h: it.h || it.dim[2], alf: it.alf || 0 } : { w: it.dim[0], d: it.dim[1], h: it.dim[2], alt: it.alt || 0 }));
    usar('colocar'); pintarBib();
  }
  function pintarBibPar() {
    const el = $('bibPar'), it = bib.item, p = bib.par;
    if (!it || !p || it.cat !== bib.cat) { el.innerHTML = ''; return; }
    const campos = it.vano ? [['w', 'Ancho'], ['h', 'Alto'], ['alf', 'Alféizar (desde el piso)']] : [['w', 'Ancho'], ['d', 'Fondo'], ['h', 'Alto'], ['alt', 'Altura sobre el piso']];
    el.innerHTML = `<div class="bib-par-tit">${esc(it.nombre)}<small>medidas en metros</small></div>` + campos.map(([k, t]) => `<label>${t}<input type="text" inputmode="decimal" enterkeyhint="done" data-k="${k}" value="${+p[k].toFixed(3)}"></label>`).join('') + (it.fabrica && it.vano ? '' : `<button class="chip bib-orig" id="bibOrig">Tamaño original</button>`);
    el.querySelectorAll('[data-k]').forEach(i => {
      i.onfocus = () => i.select();
      i.onkeydown = e => { if (e.key === 'Enter') i.blur(); };
      i.onchange = () => {
        const k = i.dataset.k, v = parseFloat(String(i.value).replace(',', '.')), min = k === 'alf' || k === 'alt' ? 0 : 0.02;
        if (!(v >= min) || v > 60) { i.value = +p[k].toFixed(3); return avisar('Medida no válida'); }
        p[k] = v; i.value = +v.toFixed(3); bib.mem.set(it.id, Object.assign({}, p));
        if (nombreHerr !== 'colocar') usar('colocar'); else H.colocar.reaplicar(null);
        pedir();
      };
    });
    if ($('bibOrig')) $('bibOrig').onclick = () => { bib.mem.delete(it.id); elegirItem(it); };
  }
  const opcCats = (sel, conVanos) => Comp.CATS.filter(c => conVanos || c.id !== 'vanos').map(c => `<option value="${c.id}"${c.id === sel ? ' selected' : ''}>${c.nombre}</option>`).join('');
  function opcionesComp(it) {
    if (!it) return;
    dialogo(`<h3>${esc(it.nombre)}</h3><label>Nombre</label><input type="text" id="cNom" value="${esc(it.nombre)}"><label>Categoría</label><select id="cCat">${opcCats(it.cat)}</select>
      <label class="chk" style="margin-top:12px;color:inherit"><input type="checkbox" id="cVano" ${it.vano ? 'checked' : ''}> Abre un vano en el muro al colocarlo (puertas y ventanas)</label>
      <div class="fila"><button class="peligro" id="cBorrar" style="margin-right:auto">Eliminar</button><button id="dNo">Cancelar</button><button class="pri" id="dSi">Guardar</button></div>`, () => {
      $('dNo').onclick = cerrarDlg;
      $('dSi').onclick = async () => { it.nombre = $('cNom').value.trim() || it.nombre; it.cat = $('cCat').value; it.vano = $('cVano').checked; if (it.vano && it.alf == null) it.alf = 0; await Comp.Almacen.guardar(it); cerrarDlg(); if (bib.item && bib.item.id === it.id) { bib.item = null; bib.par = null; if (nombreHerr === 'colocar') usar('seleccionar'); } bib.cat = it.cat; pintarBib(); marcarBib(); };
      $('cBorrar').onclick = async () => { await Comp.Almacen.borrar(it.id); cerrarDlg(); if (bib.item && bib.item.id === it.id) { bib.item = null; bib.par = null; if (nombreHerr === 'colocar') usar('seleccionar'); } await cargarPropios(); pintarBib(); avisar('Eliminado de la biblioteca'); };
    });
  }
  // de un modelo suelto (selección o archivo) a un registro de la biblioteca
  function componenteDe(tmp, nombre, cat, vano) {
    if (vano == null) vano = cat === 'ventanas' || cat === 'puertas';
    const r = Comp.normalizar(tmp, vano); if (!r || (!r.datos.f.length && !r.datos.e.length)) throw new Error('sin geometría');
    const dim = r.dim.map(x => Math.max(x, 0.001));
    return { id: Comp.nuevoId(), nombre, cat, vano, dim, alf: cat === 'ventanas' ? 0.9 : 0, datos: JSON.stringify(r.datos), mini: Comp.miniatura(r.datos), fecha: Date.now() };
  }
  function guardarSelEnBiblioteca() {
    const s = selActual(), caras = new Set(s.caras), aristas = new Set(s.aristas);
    for (const g of s.grupos) { const E = m.entidadesGrupo(g); E.caras.forEach(c => caras.add(c)); E.aristas.forEach(e => aristas.add(e)); }
    if (!caras.size && !aristas.size) return;
    const nomDef = s.grupos.length === 1 && !s.caras.length ? (m.grupos.get(s.grupos[0]) || {}).nombre || 'Mi componente' : 'Mi componente';
    const porNombre = Comp.categoriaPorNombre(nomDef), catDef = porNombre !== 'otros' ? porNombre : (bib.cat && bib.cat !== 'vanos' && !$('pBib').classList.contains('oculto') ? bib.cat : 'otros');
    dialogo(`<h3>Guardar en la biblioteca</h3><label>Nombre</label><input type="text" id="cNom" value="${esc(nomDef)}"><label>Categoría</label><select id="cCat">${opcCats(catDef)}</select>
      <label class="chk" style="margin-top:12px;color:inherit"><input type="checkbox" id="cVano"> Abre un vano en el muro al colocarlo (puertas y ventanas)</label>
      <p class="nota" style="margin-top:12px">Queda en la barra derecha. Al colocarlo le das el ancho y el alto que necesites y se adapta.</p>
      <div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Guardar</button></div>`, () => {
      const sync = () => { const c = $('cCat').value; $('cVano').checked = c === 'ventanas' || c === 'puertas'; };
      sync(); $('cCat').onchange = sync; $('dNo').onclick = cerrarDlg;
      $('dSi').onclick = async () => {
        try {
          const tmp = new Modelo(), vm = new Map(), nv = v => { if (!vm.has(v)) vm.set(v, tmp.crearVert(m.P(v), 0)); return vm.get(v); };
          for (const c of caras) { const F = m.f.get(c); if (F) tmp.cara(F.loops.map(L => L.map(nv)), 0, { mat: F.mat, matB: F.matB, sg: F.sg }); }
          for (const c of caras) { const F = m.f.get(c); if (F) for (const e of m.aristasCara(F)) aristas.add(e); }
          for (const e of aristas) { const E = m.e.get(e); if (!E) continue; const a = nv(E.a), b = nv(E.b), id = tmp.aristaEntre(a, b) || tmp.arista(a, b, 0); const N = tmp.e.get(id); if (N) { N.s = E.s; N.c = E.c; } }
          tmp.mats = (m.mats || []).slice();
          const comp = componenteDe(tmp, $('cNom').value.trim() || nomDef, $('cCat').value, $('cVano').checked);
          await Comp.Almacen.guardar(comp); await cargarPropios(); cerrarDlg();
          bib.cat = comp.cat; $('pMat').classList.add('oculto'); $('pBib').classList.remove('oculto'); pintarBib(); marcarBib();
          avisar('Guardado en ' + catDe(comp.cat).nombre);
        } catch (e) { console.error(e); cerrarDlg(); avisar('No se pudo guardar: ' + e.message); }
      };
    });
  }
  // ----- importar archivos a la biblioteca (varios a la vez) -----
  function elegirArchivosBib() { const i = $('archivoBib'); i.value = ''; i.click(); }
  $('archivoBib').onchange = () => {
    const fs = [...$('archivoBib').files]; if (!fs.length) return;
    const def = bib.cat && bib.cat !== 'vanos' && !$('pBib').classList.contains('oculto') ? bib.cat : '';
    dialogo(`<h3>Importar a la biblioteca</h3><p>${fs.length === 1 ? esc(fs[0].name) : fs.length + ' archivos'}. Cada archivo queda como un componente para colocar en tus modelos.</p>
      <label>Categoría</label><select id="cCat"><option value="">Automática, por el nombre del archivo</option>${opcCats(def)}</select>
      ${fs.some(f => /\.(obj|stl)$/i.test(f.name)) ? '<label>Unidades de los .obj y .stl</label><select id="cUni"><option value="0">Automáticas</option><option value="1">Metros</option><option value="0.01">Centímetros</option><option value="0.001">Milímetros</option><option value="0.0254">Pulgadas</option></select>' : ''}
      <p class="nota" style="margin-top:12px">Los de <b>Puertas</b> y <b>Ventanas</b> abren su vano en el muro y se adaptan al ancho, alto y alféizar que les des.</p>
      <div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Importar</button></div>`, () => {
      $('dNo').onclick = cerrarDlg; $('dSi').onclick = () => { const c = $('cCat').value, u = $('cUni') ? +$('cUni').value : 0; cerrarDlg(); importarABiblioteca(fs, c, u); };
    });
  };
  async function archivoAComponente(f, cat, unidad) {
    const ext = (f.name.split('.').pop() || '').toLowerCase(), nombre = f.name.replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim() || 'Componente';
    const tmp = new Modelo(); tmp.mats = [];
    if (ext === 'r3d' || ext === 'json') { const d = JSON.parse(await f.text()); tmp.cargar(d.modelo || d); }
    else {
      let datos;
      if (ext === 'skp') datos = await R3.CAD.leerSKP(await f.arrayBuffer());
      else if (ext === 'dae') datos = Archivos.leerDAE(await f.text());
      else if (ext === 'obj') datos = Archivos.leerOBJ(await f.text());
      else if (ext === 'stl') datos = Archivos.leerSTL(await f.arrayBuffer());
      else throw new Error('formato no soportado');
      if (!datos.polis.length) throw new Error('sin geometría');
      let escala = datos.unidad || unidad || 0;
      // sin unidades en el archivo: un mueble o una puerta no miden más de unos metros
      if (!escala) { let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (const p of datos.polis) for (const q of p.p) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], q[k]); mx[k] = Math.max(mx[k], q[k]); } const t = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]); escala = t > 1500 ? 0.001 : t > 12 ? 0.01 : 1; }
      const col = hex => { let x = tmp.mats.find(y => y.color === hex) || MATERIALES.find(y => y.color === hex && !y.tex); if (x) return x.id; x = { id: 101 + tmp.mats.length, nombre: 'Color ' + hex.slice(1), color: hex }; tmp.mats.push(x); return x.id; };
      Archivos.aModelo(tmp, datos, escala, datos.yArriba, nombre, col);
    }
    return componenteDe(tmp, nombre, cat || Comp.categoriaPorNombre(nombre));
  }
  async function importarABiblioteca(fs, cat, unidad) {
    let ok = 0, ultima = null; const mal = [];
    for (let i = 0; i < fs.length; i++) {
      avisar(`Importando ${i + 1} de ${fs.length}: ${fs[i].name}`); await new Promise(r => setTimeout(r, 40));
      try { const c = await archivoAComponente(fs[i], cat, unidad); await Comp.Almacen.guardar(c); ok++; ultima = c.cat; }
      catch (e) { console.error(e); mal.push(fs[i].name); }
    }
    await cargarPropios();
    if (ultima) { bib.cat = ultima; $('pMat').classList.add('oculto'); $('pBib').classList.remove('oculto'); pintarBib(); marcarBib(); }
    if (mal.length) dialogo(`<h3>${ok} importados, ${mal.length} sin abrir</h3><p>No se pudieron leer: ${mal.map(esc).join(', ')}.</p><p class="nota">${navigator.onLine ? 'Si es un .skp, en SketchUp expórtalo como COLLADA (.dae) y vuelve a intentarlo.' : 'La primera vez que abres un .skp necesitas internet para descargar el lector.'}</p><div class="fila"><button class="pri" id="dOk">Entendido</button></div>`, () => $('dOk').onclick = cerrarDlg);
    else avisar(ok === 1 ? 'Importado a la biblioteca' : ok + ' componentes importados');
  }

  // una medida a la vez, sin salir del modelo. rapidos: valores de un toque
  function pedirMedida(titulo, valor, rapidos, min, max, alListo) {
    dialogo(`<h3>${titulo}</h3>${rapidos.length ? `<div class="rapidos">${rapidos.map(r => `<button data-r="${r}"${Math.abs(r - valor) < 1e-6 ? ' class="on"' : ''}>${r.toFixed(2)}</button>`).join('')}</div>` : ''}
      <label>En metros</label><input type="text" inputmode="decimal" enterkeyhint="done" id="pmV" value="${+valor.toFixed(3)}">
      <div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Listo</button></div>`, () => {
      const i = $('pmV'), ok = v => { v = parseFloat(String(v).replace(',', '.')); if (!(v >= min && v <= max)) return avisar('Medida no válida'); cerrarDlg(); alListo(v); pintarOpciones(); pista(); pedir(); };
      i.onfocus = () => i.select(); i.onkeydown = e => { if (e.key === 'Enter') ok(i.value); };
      $('dNo').onclick = cerrarDlg; $('dSi').onclick = () => ok(i.value);
      $('dlgCaja').querySelectorAll('[data-r]').forEach(b => b.onclick = () => ok(b.dataset.r));
    });
  }

  const LISTA_H = [
    ['seleccionar', 'Seleccionar', 'Espacio'], ['borrar', 'Borrador', 'E'], ['pintar', 'Pintar', 'B'], '-',
    ['linea', 'Línea', 'L'], ['arco', 'Arco', 'A'], ['rectangulo', 'Rectángulo', 'R'], ['circulo', 'Círculo', 'C'], ['poligono', 'Polígono', 'G'], '-',
    ['empujar', 'Empujar / tirar', 'P'], ['mover', 'Mover', 'M'], ['rotar', 'Rotar', 'Q'], ['escalar', 'Escala', 'S'], ['equidistancia', 'Equidistancia', 'F'], '-',
    ['medir', 'Cinta métrica', 'T'], ['cota', 'Cota', 'D'], ['cortar', 'Plano de sección', 'K'], '-',
    ['orbitar', 'Órbita', 'O'], ['desplazar', 'Desplazar', 'H']
  ];
  const QUE_HACE = {
    seleccionar: 'Toca una cara, línea o grupo para elegirlo. Toca dos veces un grupo para editarlo.',
    borrar: 'Pasa sobre las líneas que quieras borrar.',
    pintar: 'Elige un color o textura y toca las caras.',
    linea: 'Toca el inicio y luego el final. Al cerrar una figura se forma la cara.',
    arco: 'Toca los dos extremos y luego cuánto se curva.',
    rectangulo: 'Toca una esquina y luego la esquina opuesta. Escribe 3;4 para medidas exactas.',
    circulo: 'Toca el centro y luego el radio.',
    poligono: 'Toca el centro y luego el radio. Escribe 6l para 6 lados.',
    empujar: 'Toca una cara y arrástrala para darle altura (muros, losas, volúmenes).',
    mover: 'Elige algo, toca un punto y llévalo. Con «Copiar» deja el original.',
    rotar: 'Toca el centro del giro, luego el inicio y el ángulo.',
    escalar: 'Elige algo y arrastra un punto para agrandar o achicar.',
    equidistancia: 'Toca una cara para dibujar un borde paralelo hacia dentro o afuera.',
    medir: 'Toca dos puntos para ver la distancia, o crea guías.',
    cota: 'Toca dos puntos y luego dónde va la cota.',
    cortar: 'Toca un muro o una losa y el corte se pone paralelo a ella. Muévelo con + y − en el panel de cortes.',
    orbitar: 'Arrastra para girar la vista alrededor del modelo.',
    desplazar: 'Arrastra para mover la vista sin girarla.'
  };
  function mostrarNombre(n) {
    const b = document.querySelector('#herramientas [data-h="' + n + '"]'), el = $('herrNombre');
    const h = LISTA_H.find(x => x[0] === n); if (!b || !h || $('editor').classList.contains('oculto')) return;
    const r = b.getBoundingClientRect(); el.innerHTML = `<b>${h[1]}</b>${QUE_HACE[n] || ''}`;
    el.style.top = Math.max(8, Math.min(innerHeight - 90, r.top + r.height / 2 - 20)) + 'px';
    el.classList.add('ver'); clearTimeout(mostrarNombre.t); mostrarNombre.t = setTimeout(() => el.classList.remove('ver'), 3200);
  }
  function usar(n, silencio) {
    if (herr && herr.cancelar) herr.cancelar();
    if (!silencio && n !== nombreHerr) setTimeout(() => mostrarNombre(n), 0);
    nombreHerr = n; herr = H[n]; ejeBloq.v = null; est.hoverCara = 0; estVer++;
    document.querySelectorAll('#herramientas [data-h]').forEach(b => b.classList.toggle('on', b.dataset.h === n));
    if (n === 'pintar') { $('pMat').classList.remove('oculto'); $('pCortes').classList.add('oculto'); cerrarBib(); }
    if (!$('pCortes').classList.contains('oculto')) pintarCortes();
    marcarBib(); cerrarVcb(); pintarOpciones(); pista(); pedir();
  }
  function pista() {
    const t = herr && herr.pista ? herr.pista() : '';
    $('pista').textContent = t;
    $('vcbEt').textContent = (herr && herr.etiqueta) || 'Medidas';
    pintarVcb();
  }
  function pintarVcb() { if (vcbEdit !== null) { $('vcbVal').textContent = vcbEdit + '▏'; return; } $('vcbVal').textContent = herr && herr.valor ? herr.valor() : ''; }
  function pintarOpciones() {
    const op = $('opciones'); let L = herr && herr.opciones ? herr.opciones() : [];
    if (herr && (nombreHerr === 'linea' || nombreHerr === 'medir' || nombreHerr === 'cota' || nombreHerr === 'arco') && herr.pts && herr.pts.length) L = L.concat(['x', 'y', 'z'].map(k => ({ t: k.toUpperCase(), cls: k, on: ejeBloq.v === EJES[k], fn: () => { ejeBloq.v = ejeBloq.v === EJES[k] ? null : EJES[k]; pintarOpciones(); } })));
    if (herr && herr.activa && herr.activa()) L = L.concat([{ t: 'Cancelar', fn: () => { herr.cancelar(); pintarOpciones(); } }]);
    op.classList.toggle('oculto', !L.length);
    op.innerHTML = L.map((o, i) => `<button class="chip ${o.cls || ''}${o.on ? ' on' : ''}" data-i="${i}">${o.ico ? icono(o.ico) : ''}${o.t}</button>`).join('');
    op.querySelectorAll('[data-i]').forEach(b => b.onclick = () => L[+b.dataset.i].fn());
  }

  // ---------------- teclado de medidas (VCB) ----------------
  let vcbEdit = null;
  function abrirVcb(ini) { vcbEdit = ini || ''; $('vcb').classList.add('edit'); if (!ini && ini !== '' || !hayTecladoFisico) $('teclado').classList.remove('oculto'); pintarTeclado(); pintarVcb(); }
  let hayTecladoFisico = false;
  function cerrarVcb() { vcbEdit = null; $('vcb').classList.remove('edit'); $('teclado').classList.add('oculto'); pintarVcb(); }
  function aceptarVcb() {
    const t = (vcbEdit || '').trim(); cerrarVcb(); if (!t) return;
    const ok = herr && herr.vcb ? herr.vcb(t) : false;
    if (!ok) avisar('Ahora no se puede usar «' + t + '»'); pintarOpciones(); pista(); pedir();
  }
  function pintarTeclado() {
    const T = $('teclado');
    const k = ['7', '8', '9', '⌫', '4', '5', '6', ';', '1', '2', '3', 'x', '0', '.', '-', 'cm'];
    T.innerHTML = `<div class="ent">${vcbEdit || ''}</div>` + k.map(x => `<button data-k="${x}">${x}</button>`).join('') + `<button data-k="m">m</button><button data-k="esc">Cerrar</button><button class="ok" data-k="ok" style="grid-column:span 2">Aceptar</button>`;
    T.querySelectorAll('[data-k]').forEach(b => b.onpointerdown = e => {
      e.preventDefault(); const x = b.dataset.k;
      if (x === 'ok') return aceptarVcb(); if (x === 'esc') return cerrarVcb();
      if (x === '⌫') vcbEdit = vcbEdit.slice(0, -1); else vcbEdit += x;
      pintarTeclado(); pintarVcb();
    });
  }
  $('vcb').onclick = () => vcbEdit === null ? abrirVcb('') : aceptarVcb();

  // ---------------- gestos ----------------
  const punteros = new Map();
  let toolPtr = null, gesto = null, tInicioToques = 0, movioToques = false, maxToques = 0;
  function pos(ev) { const r = cvGL.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
  function pivoteEn(sx, sy) {
    const ray = cam.rayo(sx, sy), g = golpeCara(ray); if (g) return g.p;
    const p = planoRayo(Z, [0, 0, 0], ray); if (p && V.dist(p, cam.eye) < cam.distRef * 3) return p;
    const bb = m.caja(); return bb ? V.mul(V.add(bb[0], bb[1]), 0.5) : V.add(cam.eye, V.mul(cam.adelante(), 10));
  }
  function infoDe(ev, x, y) { return inferir(x, y, ev.pointerType, herr && herr.opt ? herr.opt() : {}); }
  function esNav(ev) {
    if (ev.pointerType === 'mouse') return ev.button === 1 || ev.button === 2 ? (ev.shiftKey || ev.button === 1 && ev.shiftKey ? 'pan' : 'orbita') : null;
    if (ev.pointerType === 'touch') return modoLapiz || toolPtr === null && punteros.size > 0 || gesto ? 'toque' : null;
    return null;
  }
  cvGL.addEventListener('contextmenu', e => e.preventDefault());
  cvGL.addEventListener('pointerdown', ev => {
    try { cvGL.setPointerCapture(ev.pointerId); } catch (e) {}
    const [x, y] = pos(ev);
    if (ev.pointerType === 'pen' && AJ.lapiz !== 'nunca' && !modoLapiz) { modoLapiz = true; avisar('Lápiz detectado: el lápiz dibuja y los dedos mueven la vista'); }
    if (ev.pointerType === 'touch' && toolPtr && toolPtr.tipo === 'pen') return; // palma mientras dibuja
    const rec = { id: ev.pointerId, tipo: ev.pointerType, x, y, x0: x, y0: y, t0: Date.now() };
    punteros.set(ev.pointerId, rec);
    let nav = esNav(ev);
    if (ev.pointerType === 'touch' && !modoLapiz && toolPtr && toolPtr.tipo === 'touch' && toolPtr.id !== ev.pointerId) {
      // segundo dedo: era un gesto, no una herramienta
      const t = punteros.get(toolPtr.id); if (herr && herr.cancelarToque) herr.cancelarToque();
      if (herr && herr.recien && herr.cancelar) herr.cancelar();
      if (cajaSel) cajaSel = null;
      toolPtr = null; nav = 'toque';
    }
    if (nav) {
      rec.nav = nav; ultimoInf = null;
      if (nav === 'toque') { iniciarGestoToque(); }
      else gesto = { tipo: nav, u: [x, y], piv: pivoteEn(x, y) };
      return;
    }
    if (toolPtr) return;
    toolPtr = rec;
    const inf = infoDe(ev, x, y); ultimoInf = inf;
    if (herr && herr.abajo) herr.abajo(inf, ev);
    pintarOpciones(); pintarVcb(); pedir();
  });
  function iniciarGestoToque() {
    const T = [...punteros.values()].filter(p => p.tipo === 'touch');
    if (!gesto || gesto.tipo !== 'toque') { tInicioToques = Date.now(); movioToques = false; maxToques = 0; }
    maxToques = Math.max(maxToques, T.length);
    const c = centro(T);
    gesto = { tipo: 'toque', n: T.length, c, sep: separacion(T, c), piv: pivoteEn(c[0], c[1]) };
  }
  const centro = T => [T.reduce((s, p) => s + p.x, 0) / T.length, T.reduce((s, p) => s + p.y, 0) / T.length];
  const separacion = (T, c) => T.length < 2 ? 0 : T.reduce((s, p) => s + Math.hypot(p.x - c[0], p.y - c[1]), 0) / T.length;
  cvGL.addEventListener('pointermove', ev => {
    const [x, y] = pos(ev); const rec = punteros.get(ev.pointerId);
    if (!rec) { // lápiz flotando / ratón sin presionar
      if (ev.pointerType === 'touch') return;
      if (toolPtr) return;
      const inf = infoDe(ev, x, y); ultimoInf = inf;
      if (herr && herr.mover) herr.mover(inf, ev, false);
      pintarVcb(); pedir(); return;
    }
    rec.x = x; rec.y = y;
    if (Math.hypot(x - rec.x0, y - rec.y0) > 8) rec.movio = true;
    if (rec.nav === 'toque' && gesto && gesto.tipo === 'toque') return moverGestoToque();
    if (rec.nav && gesto) {
      const dx = x - gesto.u[0], dy = y - gesto.u[1]; gesto.u = [x, y];
      if (gesto.tipo === 'orbita') cam.orbitar(gesto.piv, -dx * 0.008, -dy * 0.008); else cam.desplazar(dx, dy, gesto.piv);
      return pedir();
    }
    if (toolPtr && toolPtr.id === ev.pointerId) {
      const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : null; // solo usamos el último: la inferencia es la que manda
      const inf = infoDe(ev, x, y); ultimoInf = inf;
      if (herr && herr.mover) herr.mover(inf, ev, true);
      pintarVcb(); pedir();
    }
  });
  function moverGestoToque() {
    const T = [...punteros.values()].filter(p => p.tipo === 'touch'); if (!T.length) return;
    if (T.length !== gesto.n) return iniciarGestoToque();
    const c = centro(T), sep = separacion(T, c), dx = c[0] - gesto.c[0], dy = c[1] - gesto.c[1];
    if (Math.hypot(dx, dy) > 1 || Math.abs(sep - gesto.sep) > 1) movioToques = movioToques || T.some(p => p.movio);
    // 2 dedos giran (órbita) y hacen zoom; 1 dedo (con lápiz) o 3 dedos desplazan. En Ajustes se puede invertir.
    const dosGira = AJ.dosDedos !== 'desplazar';
    const orbita = T.length === 2 ? dosGira : T.length === 1 ? !dosGira : false;
    if (orbita) cam.orbitar(gesto.piv, -dx * 0.007, -dy * 0.007); else cam.desplazar(dx, dy, gesto.piv);
    if (T.length >= 2 && gesto.sep > 10 && sep > 10) { const f = gesto.sep / sep; if (Math.abs(f - 1) > 0.002) { const zp = pivoteEn(c[0], c[1]); cam.zoom(gesto.zoomP || (gesto.zoomP = zp), f); } }
    gesto.c = c; gesto.sep = sep; pedir();
  }
  function finPuntero(ev, cancelado) {
    const rec = punteros.get(ev.pointerId); punteros.delete(ev.pointerId);
    if (!rec) return;
    if (rec.nav === 'toque') {
      const quedan = [...punteros.values()].filter(p => p.tipo === 'touch').length;
      if (!quedan) {
        const rapido = Date.now() - tInicioToques < 280 && !movioToques;
        if (rapido && !cancelado) { if (maxToques === 2) deshacer(); else if (maxToques === 3) rehacerOp(); }
        gesto = null;
      } else iniciarGestoToque();
      return;
    }
    if (rec.nav) { gesto = null; return; }
    if (toolPtr && toolPtr.id === ev.pointerId) {
      toolPtr = null;
      if (cancelado) return;
      const [x, y] = pos(ev);
      const inf = infoDe(ev, x, y); ultimoInf = inf;
      if (herr && herr.arriba) herr.arriba(inf, ev, !!rec.movio);
      pintarOpciones(); pintarVcb(); pedir();
      if (ev.pointerType === 'touch') setTimeout(() => { if (!toolPtr && herr && !(herr.activa && herr.activa())) { ultimoInf = null; pedir(); } }, 600);
    }
  }
  cvGL.addEventListener('pointerup', ev => finPuntero(ev, false));
  cvGL.addEventListener('pointercancel', ev => finPuntero(ev, true));
  cvGL.addEventListener('pointerleave', ev => { if (ev.pointerType === 'pen' && !punteros.has(ev.pointerId)) { ultimoInf = null; pedir(); } });
  cvGL.addEventListener('wheel', ev => {
    ev.preventDefault(); const [x, y] = pos(ev);
    cam.zoom(pivoteEn(x, y), Math.exp(ev.deltaY * 0.0015)); pedir();
    if (herr && herr.mover && !toolPtr) { const inf = infoDe(ev, x, y); ultimoInf = inf; herr.mover(inf, ev, false); }
  }, { passive: false });

  // ---------------- teclado físico ----------------
  const ATAJOS = { ' ': 'seleccionar', e: 'borrar', b: 'pintar', l: 'linea', a: 'arco', r: 'rectangulo', c: 'circulo', g: 'poligono', p: 'empujar', m: 'mover', q: 'rotar', s: 'escalar', f: 'equidistancia', t: 'medir', d: 'cota', k: 'cortar', o: 'orbitar', h: 'desplazar' };
  addEventListener('keydown', ev => {
    if ($('editor').classList.contains('oculto') || !$('dialogo').classList.contains('oculto')) return;
    if (ev.target && /INPUT|TEXTAREA|SELECT/.test(ev.target.tagName)) return;
    hayTecladoFisico = true;
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'z') { ev.preventDefault(); return ev.shiftKey ? rehacerOp() : deshacer(); }
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'y') { ev.preventDefault(); return rehacerOp(); }
    if ((ev.ctrlKey || ev.metaKey) && k.toLowerCase() === 'a') { ev.preventDefault(); return seleccionarTodo(); }
    if (vcbEdit !== null) {
      if (k === 'Enter') { ev.preventDefault(); return aceptarVcb(); }
      if (k === 'Escape') return cerrarVcb();
      if (k === 'Backspace') { vcbEdit = vcbEdit.slice(0, -1); pintarTeclado(); return pintarVcb(); }
      if (k.length === 1) { vcbEdit += k; pintarTeclado(); return pintarVcb(); }
      return;
    }
    if (/^[0-9.\-*\/]$/.test(k) || (k === 'x' && herr && herr.ultimo)) { vcbEdit = k; $('vcb').classList.add('edit'); pintarVcb(); return; }
    if (k === 'Escape') { if (herr && herr.cancelar) herr.cancelar(); else limpiarSel(); pintarOpciones(); return; }
    if (k === 'Delete' || k === 'Backspace') { if (haySel()) borrarSeleccion(); return; }
    if (k === 'ArrowRight') { ejeBloq.v = ejeBloq.v === EJES.x ? null : EJES.x; return pintarOpciones(); }
    if (k === 'ArrowLeft') { ejeBloq.v = ejeBloq.v === EJES.y ? null : EJES.y; return pintarOpciones(); }
    if (k === 'ArrowUp' || k === 'ArrowDown') { ejeBloq.v = ejeBloq.v === EJES.z ? null : EJES.z; return pintarOpciones(); }
    if (k === 'Control' || k === 'Alt') { if (herr && 'copiar' in herr) { herr.copiar = !herr.copiar; pintarOpciones(); } return; }
    if (k === 'Shift' && herr && herr.cur && herr.cur.eje && !ejeBloq.v) { ejeBloq.v = herr.cur.eje; pintarOpciones(); return; }
    if (k.toLowerCase() === 'z' && ev.shiftKey) return verTodo();
    const n = ATAJOS[k.toLowerCase()]; if (n && !ev.ctrlKey && !ev.metaKey) { ev.preventDefault(); usar(n); }
  });
  addEventListener('keyup', ev => { if (ev.key === 'Shift' && ejeBloq.v && herr && herr.cur) { ejeBloq.v = null; pintarOpciones(); } });

  // ---------------- acciones de selección ----------------
  function borrarSeleccion() {
    const s = selActual(), cotas = [...est.selCotas].sort((a, b) => b - a); limpiarSel();
    operacion(() => { for (const i of cotas) m.cotas.splice(i, 1); for (const g of s.grupos) borrarGrupo(g); for (const f of s.caras) m.quitarCara(f); for (const e of s.aristas) if (m.e.has(e)) m.quitarArista(e); });
  }
  function pintarSelBar() {
    const b = $('selBar'); const n = est.selCaras.size, a = est.selAristas.size, g = est.selGrupos.size, c = est.selCotas.size;
    if (!(n + a + g + c) || (herr && herr.temporal)) { b.classList.add('oculto'); return; }
    const partes = []; if (g) partes.push(g + (g > 1 ? ' grupos' : ' grupo')); if (n) partes.push(n + (n > 1 ? ' caras' : ' cara')); if (a) partes.push(a + (a > 1 ? ' aristas' : ' arista')); if (c) partes.push(c + (c > 1 ? ' cotas' : ' cota'));
    let area = 0; for (const f of est.selCaras) { const F = m.f.get(f); if (F) area += m.areaCara(F); }
    let largo = 0; for (const e of est.selAristas) { const E = m.e.get(e); if (E) largo += V.dist(m.P(E.a), m.P(E.b)); }
    const extra = n ? ' · ' + area.toFixed(2) + ' m²' : a === 1 || (a && !n) ? ' · ' + fmt(largo) : '';
    const acc = [];
    if (n || a) acc.push(['grupo', 'Agrupar', hacerGrupoSel]);
    if (n || a || g) acc.push(['biblioteca', 'A la biblioteca', guardarSelEnBiblioteca]);
    if (g === 1 && !n && !a && (m.grupos.get([...est.selGrupos][0]) || {}).vano) acc.push(['lapiz', 'Editar medidas', () => editarVano([...est.selGrupos][0])]);
    if (g === 1 && !n && !a) acc.push(['explotar', 'Explotar', explotarSel], ['grupo', 'Editar', () => entrarContexto([...est.selGrupos][0])]);
    if (n) acc.push(['invertir', 'Invertir caras', invertirSel]);
    acc.push(['papelera', 'Borrar', borrarSeleccion], ['cerrar', '', limpiarSel]);
    b.innerHTML = `<span class="cnt">${partes.join(', ')}${extra}</span>` + acc.map((x, i) => `<button class="chip" data-a="${i}" title="${x[1]}">${icono(x[0])}${x[1]}</button>`).join('');
    b.querySelectorAll('[data-a]').forEach(x => x.onclick = () => acc[+x.dataset.a][2]());
    b.classList.remove('oculto');
  }
  function hacerGrupoSel() { const s = selActual(); if (!s.caras.length && !s.aristas.length) return; let g; operacion(() => { g = m.hacerGrupo(s.caras, s.aristas); }); limpiarSel(); if (g) { est.selGrupos.add(g); estVer++; pintarSelBar(); } avisar('Grupo creado'); }
  function explotarSel() { const g = [...est.selGrupos][0]; limpiarSel(); operacion(() => m.explotar(g)); avisar('Grupo explotado'); }
  function invertirSel() { const s = [...est.selCaras]; operacion(() => s.forEach(f => m.invertirCara(f))); }

  // ---------------- vistas ----------------
  function verTodo(anim) {
    const bb = m.caja(); const c = bb ? V.mul(V.add(bb[0], bb[1]), 0.5) : [0, 0, 1];
    const r = bb ? Math.max(1.5, V.dist(bb[0], bb[1]) / 2) : 8;
    const f = cam.adelante(); const d = r / Math.sin(cam.fov / 2) * 1.05 * Math.max(1, cam.h / cam.w);
    cam.eye = V.sub(c, V.mul(f, d)); cam.altoOrto = r * 2.3; pedir();
  }
  function vista(nombre) {
    const D = { iso: [Math.PI / 4 + Math.PI, -0.6155], superior: [-Math.PI / 2, -1.5707], frontal: [Math.PI / 2, 0], posterior: [-Math.PI / 2, 0], derecha: [Math.PI, 0], izquierda: [0, 0], inferior: [-Math.PI / 2, 1.5707] }[nombre];
    if (!D) return; cam.yaw = D[0] + (nombre === 'iso' ? 0 : 0); cam.pitch = D[1]; if (nombre === 'superior') cam.yaw = Math.PI / 2;
    // ojo mirando hacia el centro
    cam.yaw = nombre === 'iso' ? Math.PI / 4 : nombre === 'frontal' ? Math.PI / 2 : nombre === 'posterior' ? -Math.PI / 2 : nombre === 'derecha' ? Math.PI : nombre === 'izquierda' ? 0 : Math.PI / 2;
    cam.pitch = nombre === 'iso' ? -0.55 : nombre === 'superior' ? -1.5706 : nombre === 'inferior' ? 1.5706 : 0;
    verTodo();
  }


  // ---------------- cortes (planos de sección) y elevaciones ----------------
  // Cada corte: { id, num, p:[x,y,z], n:[x,y,z] }. Se ve lo que queda detrás del plano (n·x >= n·p); n mira hacia el modelo.
  if (AJ.verPlanos === undefined) AJ.verPlanos = true;
  const corteDe = id => (m.cortes || []).find(c => c.id === id);
  function corteVis() { const c = corteDe(m.corteActivo); return c ? { n: c.n, d: V.dot(c.n, c.p) } : null; }
  function ocultoPorCorte(p) { if (!m.corteActivo) return false; const c = corteDe(m.corteActivo); return !!c && V.dot(c.n, p) < V.dot(c.n, c.p) - 5e-4; }
  function nombreCorte(c) {
    if (c.n[2] < -0.99) return `Corte ${c.num} · Planta a ${fmt(c.p[2])}`;
    if (c.n[2] > 0.99) return `Corte ${c.num} · Cielo raso a ${fmt(c.p[2])}`;
    const ax = Math.abs(c.n[0]) > 0.99 ? 'transversal' : Math.abs(c.n[1]) > 0.99 ? 'longitudinal' : 'vertical';
    return `Corte ${c.num} · ${ax}`;
  }
  function nuevoCorte(p, n, alinear, sinActivar) {
    m.cortes = m.cortes || [];
    const c = { id: m.id(), num: 1 + Math.max(0, ...m.cortes.map(x => x.num || 0)), p: p.map(x => +x.toFixed(4)), n: V.norm(n) };
    const antes = m.clonarDatos(); m.cortes.push(c); if (!sinActivar) m.corteActivo = c.id;
    // cada corte trae su vista (pestaña de arriba), mirando el corte de frente
    crearEscena(null, camAlineada(c), c.id, c.id);
    guardarDeshacer(antes);
    estVer++; if (alinear) irEscena(escenaDe(c.id).id); pintarCortes(); pedir();
    return c;
  }
  function activarCorte(id) { m.corteActivo = m.corteActivo === id ? 0 : id; estVer++; cambio(); pintarCortes(); }
  function moverCorte(c, dist) { const antes = m.clonarDatos(); c.p = V.add(c.p, V.mul(c.n, dist)).map(x => +x.toFixed(4)); m.corteActivo = c.id; guardarDeshacer(antes); estVer++; pintarCortes(); }
  function invertirCorte(c) { const antes = m.clonarDatos(); c.n = V.neg(c.n); m.corteActivo = c.id; guardarDeshacer(antes); estVer++; pintarCortes(); }
  function borrarCorte(c) { const antes = m.clonarDatos(); m.cortes = m.cortes.filter(x => x !== c); m.escenas = (m.escenas || []).filter(s => s.de !== c.id); if (m.corteActivo === c.id) m.corteActivo = 0; guardarDeshacer(antes); estVer++; pintarCortes(); pintarEscenas(); }
  // mira el corte de frente, sin perspectiva (como un plano)
  function alinearCorte(c) {
    const n = c.n; cam.orto = true;
    if (Math.abs(n[2]) > 0.99) { cam.yaw = Math.PI / 2; cam.pitch = n[2] < 0 ? -1.5706 : 1.5706; }
    else { cam.yaw = Math.atan2(n[1], n[0]); cam.pitch = Math.max(-1.5706, Math.min(1.5706, Math.asin(n[2]))); }
    verTodo();
  }
  function cajaOSuelo() { return m.caja() || [[-5, -5, 0], [5, 5, 3]]; }
  function cortePreset(tipo) {
    const bb = cajaOSuelo(), cen = V.mul(V.add(bb[0], bb[1]), 0.5);
    if (tipo === 'planta') return pedirMedida('Planta: altura del corte', 'Desde el nivel 0. Lo usual es 1.20 m (corta puertas y ventanas).', fmt(Math.min(1.2, bb[1][2] - 0.01 || 1.2)), h => nuevoCorte([cen[0], cen[1], h], [0, 0, -1], true));
    if (tipo === 'long' || tipo === 'trans' || tipo === 'libre') return iniciarColocar(tipo);
  }
  function pedirMedida(tit, ayuda, ini, fn) {
    dialogo(`<h3>${tit}</h3>${ayuda ? `<p class="dlg-ayuda">${ayuda}</p>` : ''}<input type="text" id="dMed" inputmode="decimal" value="${esc(String(ini).replace(/\s*m$/, ''))}"><div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Aceptar</button></div>`, () => {
      const i = $('dMed'); i.focus(); i.select();
      const ok = () => { const v = leerMedida(i.value.replace(',', '.')); if (isNaN(v)) return avisar('Escribe una medida, por ejemplo 1.20'); cerrarDlg(); fn(v); };
      $('dSi').onclick = ok; $('dNo').onclick = cerrarDlg; i.onkeydown = e => { if (e.key === 'Enter') ok(); };
    });
  }
  function moverCorteDlg(c) {
    if (Math.abs(c.n[2]) > 0.99) return pedirMedida('Altura del corte', 'Desde el nivel 0.', fmt(c.p[2]), h => moverCorte(c, (h - c.p[2]) * (c.n[2] < 0 ? -1 : 1)));
    pedirMedida('Mover el corte', 'Positivo: hacia adentro del modelo (en la dirección de la flecha). Negativo: hacia afuera.', '0.50', d => moverCorte(c, d));
  }
  const NOMBRE_ELEV = { frontal: 'Elevación frontal', posterior: 'Elevación posterior', derecha: 'Elevación derecha', izquierda: 'Elevación izquierda', superior: 'Techos' };
  function elevacion(nombre) {
    const antes = camEstado(); cam.orto = true; vista(nombre); const c = camEstado(); ponerCam(antes);
    const s = crearEscena(NOMBRE_ELEV[nombre], c, 0, 'e-' + nombre); irEscena(s.id);
  }

  // ---------------- vistas guardadas (pestañas de arriba, como las escenas de SketchUp) ----------------
  // Cada vista: { id, nombre, cam:{eye,yaw,pitch,orto,alto}, corte, de }. "de" = corte o elevación que la creó.
  let escenaActual = 0;
  const camEstado = () => ({ eye: cam.eye.slice(), yaw: cam.yaw, pitch: cam.pitch, orto: cam.orto, alto: cam.altoOrto });
  function ponerCam(s) { cam.eye = s.eye.slice(); cam.yaw = s.yaw; cam.pitch = s.pitch; cam.orto = s.orto; cam.altoOrto = s.alto || cam.altoOrto; pedir(); }
  function camAlineada(c) { const a = camEstado(); alinearCorte(c); const r = camEstado(); ponerCam(a); return r; }
  const escenaDe = de => (m.escenas || []).find(s => s.de === de);
  function nombreEscena(s) { if (s.nombre) return s.nombre; const c = corteDe(s.de); return c ? nombreCorte(c).replace(/^Corte (\d+) · /, 'Corte $1 – ') : 'Vista'; }
  function crearEscena(nombre, camS, corte, de) {
    m.escenas = m.escenas || [];
    let s = de ? escenaDe(de) : null;
    if (s) { s.cam = camS; s.corte = corte; }
    else { s = { id: m.id(), nombre: nombre || null, cam: camS, corte: corte || 0, de: de || 0 }; m.escenas.push(s); }
    pintarEscenas(); return s;
  }
  function irEscena(id) {
    const s = (m.escenas || []).find(x => x.id === id); if (!s) return;
    ponerCam(s.cam); m.corteActivo = s.corte && corteDe(s.corte) ? s.corte : 0;
    escenaActual = id; estVer++; cambio(); pintarEscenas(); pintarCortes();
  }
  function pintarEscenas() {
    const el = $('escenas'); if (!el) return;
    const L = m.escenas || [];
    el.innerHTML = L.map(s => `<button class="esc${s.id === escenaActual ? ' on' : ''}" data-esc="${s.id}">${esc(nombreEscena(s))}</button>`).join('') + `<button class="esc mas" id="escMas" title="Guardar la vista actual">${icono('mas')}Vista</button>`;
    el.querySelectorAll('[data-esc]').forEach(b => b.onclick = () => { const id = +b.dataset.esc; if (id === escenaActual) menuEscena(id); else irEscena(id); });
    $('escMas').onclick = nuevaEscenaDlg;
  }
  function nuevaEscenaDlg() {
    const n = (m.escenas || []).length + 1;
    pedirTextoEsc('Guardar esta vista', 'Queda como pestaña arriba, con la cámara y el corte que ves ahora.', 'Vista ' + n, nombre => {
      const s = crearEscena(nombre, camEstado(), m.corteActivo, 0); escenaActual = s.id; pintarEscenas(); cambio(); avisar('Vista guardada');
    });
  }
  function pedirTextoEsc(tit, ayuda, ini, fn) {
    dialogo(`<h3>${tit}</h3>${ayuda ? `<p class="dlg-ayuda">${ayuda}</p>` : ''}<input type="text" id="dTxt" value="${esc(ini)}"><div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Guardar</button></div>`, () => {
      const i = $('dTxt'); i.focus(); i.select();
      const ok = () => { const v = i.value.trim(); if (!v) return; cerrarDlg(); fn(v); };
      $('dSi').onclick = ok; $('dNo').onclick = cerrarDlg; i.onkeydown = e => { if (e.key === 'Enter') ok(); };
    });
  }
  function menuEscena(id) {
    const s = (m.escenas || []).find(x => x.id === id); if (!s) return;
    dialogo(`<h3>${esc(nombreEscena(s))}</h3><div class="opc">
      <button id="eRen">${icono('lapiz')} Renombrar</button>
      <button id="eAct">${icono('girar')} Actualizar con lo que veo ahora</button>
      <button id="ePng">${icono('exportar')} Guardar como imagen</button>
      <button id="eBor" style="color:#d64545">${icono('papelera')} Quitar esta vista</button></div>
      <div class="fila"><button id="dNo">Cerrar</button></div>`, () => {
      $('dNo').onclick = cerrarDlg;
      $('eRen').onclick = () => pedirTextoEsc('Nombre de la vista', '', nombreEscena(s), v => { s.nombre = v; pintarEscenas(); cambio(); });
      $('eAct').onclick = () => { cerrarDlg(); s.cam = camEstado(); s.corte = m.corteActivo; pintarEscenas(); cambio(); avisar('Vista actualizada'); };
      $('ePng').onclick = () => { cerrarDlg(); exportar('png'); };
      $('eBor').onclick = () => { cerrarDlg(); m.escenas = m.escenas.filter(x => x !== s); if (escenaActual === id) escenaActual = 0; pintarEscenas(); cambio(); };
    });
  }

  // ---------------- colocar cortes en planta (longitudinal, transversal o libre) ----------------
  function ponerEnPlanta() {
    const f = cam.adelante();
    const enPlanta = cam.orto && f[2] < -0.98;
    // si hay un corte de planta, se usa (se ve la planta cortada a su altura)
    const cp = (m.cortes || []).find(c => c.n[2] < -0.99);
    const act = corteDe(m.corteActivo);
    if (!act || Math.abs(act.n[2]) < 0.99) { m.corteActivo = cp ? cp.id : 0; estVer++; }
    if (!enPlanta) { cam.orto = true; cam.yaw = Math.PI / 2; cam.pitch = -1.5706; verTodo(); }
    escenaActual = (cp && escenaDe(cp.id) && m.corteActivo === cp.id && enPlanta) ? escenaActual : 0; pintarEscenas();
  }
  function iniciarColocar(modo) { H.colocarCorte.modo = modo; ponerEnPlanta(); usar('colocarCorte'); pintarCortes(); }
  // plano del corte a partir de los puntos tocados en planta
  function planoColocado(modo, a, b, inv) {
    const bb = cajaOSuelo(), z = (bb[0][2] + bb[1][2]) / 2;
    let n;
    if (modo === 'long') n = [0, 1, 0];
    else if (modo === 'trans') n = [-1, 0, 0];
    else { if (!b) return null; const d = V.sub([b[0], b[1], 0], [a[0], a[1], 0]); if (V.len(d) < 0.05) return null; const u = V.norm(d); n = [-u[1], u[0], 0]; }
    if (inv) n = V.neg(n);
    return { p: [a[0], a[1], z], n };
  }
  function puntoPlanta(inf) {
    if (inf && inf.p && inf.tipo !== 'libre' && inf.tipo !== 'suelo') return inf.p;
    if (!inf) return null;
    const bb = cajaOSuelo(); return planoRayo(Z, [0, 0, bb[0][2]], cam.rayo(inf.sx, inf.sy));
  }
  H.colocarCorte = {
    modo: 'long', pts: [], cur: null, inv: false, muestraInf: true,
    pista() {
      if (this.modo === 'libre') return this.pts.length ? 'Toca el segundo punto de la línea de corte' : 'Toca el primer punto de la línea de corte (cualquier dirección)';
      return this.modo === 'long' ? 'Toca por dónde pasa el corte longitudinal · puedes poner varios' : 'Toca por dónde pasa el corte transversal · puedes poner varios';
    },
    abajo() {}, hover(inf) { this.mover(inf); },
    mover(inf) { this.cur = puntoPlanta(inf); pedir(); },
    arriba(inf) {
      const p = puntoPlanta(inf); if (!p) return;
      if (this.modo === 'libre' && !this.pts.length) { this.pts = [p]; pista(); pintarOpciones(); return pedir(); }
      const pl = this.modo === 'libre' ? planoColocado('libre', this.pts[0], p, this.inv) : planoColocado(this.modo, p, null, this.inv);
      this.pts = []; if (!pl) return avisar('La línea es muy corta');
      const c = nuevoCorte(pl.p, pl.n, false, true);
      avisar(`Corte ${c.num} listo · su vista quedó arriba`); pista(); pintarOpciones(); pintarCortes();
    },
    dibujar() {
      const a = this.modo === 'libre' && this.pts.length ? this.pts[0] : this.cur; if (!a) return;
      const pl = this.modo === 'libre' ? (this.pts.length && this.cur ? planoColocado('libre', this.pts[0], this.cur, this.inv) : null) : planoColocado(this.modo, a, null, this.inv);
      if (this.modo === 'libre' && this.pts.length) { const S = pr(this.pts[0]); if (S) { ov.save(); ov.fillStyle = '#e07b12'; ov.beginPath(); ov.arc(S[0], S[1], 5, 0, 7); ov.fill(); ov.restore(); } }
      if (pl) marcaCorte({ p: pl.p, n: pl.n, num: 1 + Math.max(0, ...(m.cortes || []).map(x => x.num || 0)) }, '#e07b12', true);
    },
    opciones() {
      return [
        { t: 'Longitudinal', ico: 'corteL', on: this.modo === 'long', fn: () => { this.modo = 'long'; this.pts = []; pista(); pintarOpciones(); pedir(); } },
        { t: 'Transversal', ico: 'corteT', on: this.modo === 'trans', fn: () => { this.modo = 'trans'; this.pts = []; pista(); pintarOpciones(); pedir(); } },
        { t: 'Libre', ico: 'linea', on: this.modo === 'libre', fn: () => { this.modo = 'libre'; this.pts = []; pista(); pintarOpciones(); pedir(); } },
        { t: 'Mirar al otro lado', ico: 'invertir', on: this.inv, fn: () => { this.inv = !this.inv; pintarOpciones(); pedir(); } },
        { t: 'Listo', fn: () => usar('seleccionar') }
      ];
    },
    cancelar() { this.pts = []; this.cur = null; },
    activa() { return this.pts.length > 0; }
  };
  // marca de corte en planta: línea de eje con número y flecha a cada lado (como en un plano)
  function marcaCorte(c, color, punteada) {
    const u = V.norm(V.cross(c.n, Z)), bb = cajaOSuelo(); let a0 = Infinity, a1 = -Infinity;
    for (let i = 0; i < 4; i++) { const q = [bb[i & 1][0], bb[i >> 1 & 1][1], c.p[2]]; const t = V.dot(V.sub(q, c.p), u); a0 = Math.min(a0, t); a1 = Math.max(a1, t); }
    const mg = 0.9, A = V.add(c.p, V.mul(u, a0 - mg)), B = V.add(c.p, V.mul(u, a1 + mg));
    const SA = pr(A), SB = pr(B); if (!SA || !SB) return;
    ov.save(); ov.strokeStyle = color; ov.fillStyle = color; ov.lineWidth = 1.6;
    ov.setLineDash(punteada ? [8, 5] : [16, 4, 3, 4]); ov.beginPath(); ov.moveTo(SA[0], SA[1]); ov.lineTo(SB[0], SB[1]); ov.stroke(); ov.setLineDash([]);
    for (const [P, S] of [[A, SA], [B, SB]]) {
      const Q = pr(V.add(P, V.mul(c.n, 1))); if (!Q) continue;
      let dx = Q[0] - S[0], dy = Q[1] - S[1]; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
      // flecha hacia donde mira el corte
      ov.beginPath(); ov.moveTo(S[0] + dx * 26, S[1] + dy * 26); ov.lineTo(S[0] + dx * 12 - dy * 8, S[1] + dy * 12 + dx * 8); ov.lineTo(S[0] + dx * 12 + dy * 8, S[1] + dy * 12 - dx * 8); ov.closePath(); ov.fill();
      ov.beginPath(); ov.arc(S[0], S[1], 12, 0, 7); ov.fillStyle = '#fff'; ov.fill(); ov.lineWidth = 2; ov.stroke();
      ov.fillStyle = color; ov.font = '700 12px -apple-system,Segoe UI,Roboto,sans-serif'; ov.textAlign = 'center'; ov.textBaseline = 'middle'; ov.fillText(String(c.num), S[0], S[1] + 0.5);
      ov.fillStyle = color;
    }
    ov.restore();
  }
  // contorno del plano de sección sobre el modelo
  function rectPlano(c, margen) {
    const bb = cajaOSuelo(), n = c.n, [u, v] = ejesPlano(n);
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let i = 0; i < 8; i++) { const q = [bb[i & 1][0], bb[i >> 1 & 1][1], bb[i >> 2 & 1][2]], r = V.sub(q, c.p); const a = V.dot(r, u), b = V.dot(r, v); a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    a0 -= margen; b0 -= margen; a1 += margen; b1 += margen;
    const P = (a, b) => V.add(c.p, V.add(V.mul(u, a), V.mul(v, b)));
    return [P(a0, b0), P(a1, b0), P(a1, b1), P(a0, b1)];
  }
  function dibujarPlanosCorte() {
    if (!AJ.verPlanos || !(m.cortes || []).length) return;
    const f = cam.adelante(), enPlanta = cam.orto && f[2] < -0.98;
    if (enPlanta) for (const c of m.cortes) if (Math.abs(c.n[2]) < 0.1) marcaCorte(c, c.id === m.corteActivo ? '#e07b12' : '#2b2d31', false);
    for (const c of m.cortes) {
      const act = c.id === m.corteActivo; if (!act) continue;
      if (enPlanta && Math.abs(c.n[2]) < 0.1) continue;
      if (Math.abs(V.dot(f, c.n)) > 0.995) continue; // mirando de frente: el plano no estorba
      const R = rectPlano(c, 0.35), S = R.map(pr); if (S.some(x => !x)) continue;
      ov.save(); ov.beginPath(); S.forEach((q, i) => i ? ov.lineTo(q[0], q[1]) : ov.moveTo(q[0], q[1])); ov.closePath();
      ov.fillStyle = act ? '#f08a2414' : '#8a8f9608'; ov.fill();
      ov.strokeStyle = act ? '#e07b12' : '#9aa0a6'; ov.lineWidth = act ? 1.6 : 1; if (!act) ov.setLineDash([6, 5]); ov.stroke();
      // flechas que muestran hacia dónde mira el corte
      const cen = V.mul(V.add(R[0], R[2]), 0.5);
      for (const q of [R[0], R[1], R[2], R[3]]) {
        const base = V.lerp(q, cen, 0.12), A = pr(base), B = pr(V.add(base, V.mul(c.n, 0.6))); if (!A || !B) continue;
        ov.setLineDash([]); ov.beginPath(); ov.moveTo(A[0], A[1]); ov.lineTo(B[0], B[1]); ov.stroke();
        const d = Math.atan2(B[1] - A[1], B[0] - A[0]); ov.beginPath(); ov.moveTo(B[0], B[1]); ov.lineTo(B[0] - Math.cos(d - .4) * 8, B[1] - Math.sin(d - .4) * 8); ov.lineTo(B[0] - Math.cos(d + .4) * 8, B[1] - Math.sin(d + .4) * 8); ov.closePath(); ov.fillStyle = ov.strokeStyle; ov.fill();
      }
      ov.font = '700 12px -apple-system,Segoe UI,Roboto,sans-serif'; ov.fillStyle = act ? '#e07b12' : '#8a8f96'; ov.fillText('C-' + c.num, S[3][0] + 6, S[3][1] - 6);
      ov.restore();
    }
  }
  H.cortar = {
    pista: () => 'Toca un muro, piso o techo: el corte se pone paralelo a esa cara y mira hacia adentro',
    muestraInf: false,
    hover(inf) { const c = inf.golpe && inf.golpe.f; const id = c ? c.id : 0; this.g = inf.golpe || null; if (id !== est.hoverCara) { est.hoverCara = id; estVer++; } pedir(); },
    abajo() {}, mover(inf) { this.hover(inf); },
    arriba(inf) {
      const g = inf.golpe; if (!g) return avisar('Toca una cara del modelo');
      const n = g.atras ? g.f.n : V.neg(g.f.n);
      est.hoverCara = 0; this.g = null;
      nuevoCorte(g.p, n, false); usar('seleccionar', true); abrirCortes();
      avisar('Corte creado · con + y − lo mueves hacia adentro');
    },
    dibujar() {
      if (!this.g) return; const f = this.g.f, n = this.g.atras ? f.n : V.neg(f.n);
      const R = rectPlano({ p: this.g.p, n }, 0.35), S = R.map(pr); if (S.some(x => !x)) return;
      ov.save(); ov.beginPath(); S.forEach((q, i) => i ? ov.lineTo(q[0], q[1]) : ov.moveTo(q[0], q[1])); ov.closePath(); ov.fillStyle = '#f08a241c'; ov.fill(); ov.strokeStyle = '#e07b12'; ov.setLineDash([6, 4]); ov.lineWidth = 1.4; ov.stroke(); ov.restore();
    },
    cancelar() { this.g = null; est.hoverCara = 0; }
  };
  function abrirCortes() { $('pMat').classList.add('oculto'); cerrarBib(); $('pCortes').classList.remove('oculto'); pintarCortes(); }
  function pintarCortes() {
    const el = $('cortesCuerpo'); if (!el) return;
    const L = m.cortes || [];
    const b = (ico, t, a, cls = '') => `<button class="cor-b ${cls}" data-a="${a}">${icono(ico)}<span>${t}</span></button>`;
    el.innerHTML = `
      <div class="cor-tit">Nuevo corte</div>
      <div class="cor-grid">${b('planta', 'Planta', 'planta')}${b('corteL', 'Longitudinal', 'long', nombreHerr === 'colocarCorte' && H.colocarCorte.modo === 'long' ? 'on' : '')}${b('corteT', 'Transversal', 'trans', nombreHerr === 'colocarCorte' && H.colocarCorte.modo === 'trans' ? 'on' : '')}${b('linea', 'Libre', 'libre', nombreHerr === 'colocarCorte' && H.colocarCorte.modo === 'libre' ? 'on' : '')}${b('corte', 'En una cara', 'cara', nombreHerr === 'cortar' ? 'on' : '')}</div>
      <p class="cor-vacio">Longitudinal, transversal y libre: se ponen tocando la planta. Cada corte crea su vista en las pestañas de arriba.</p>
      <div class="cor-tit">Cortes del modelo</div>
      ${L.length ? L.map(c => `<div class="cor-item${c.id === m.corteActivo ? ' on' : ''}">
          <button class="cor-nom" data-act="${c.id}"><i></i>${esc(nombreCorte(c))}</button>
          <div class="cor-acc">
            <button data-c="${c.id}" data-o="ver" title="Ver de frente">${icono('ojo')}Ver</button>
            <button data-c="${c.id}" data-o="menos" title="Mover 10 cm hacia afuera">−</button>
            <button data-c="${c.id}" data-o="mas" title="Mover 10 cm hacia adentro">+</button>
            <button data-c="${c.id}" data-o="mover" title="Mover una medida exacta">${icono('lapiz')}</button>
            <button data-c="${c.id}" data-o="inv" title="Mirar al otro lado">${icono('invertir')}</button>
            <button data-c="${c.id}" data-o="borrar" title="Borrar corte">${icono('papelera')}</button>
          </div></div>`).join('') : '<p class="cor-vacio">Aún no hay cortes.</p>'}
      ${L.length ? `<label class="chk cor-chk"><input type="checkbox" id="corPlanos" ${AJ.verPlanos ? 'checked' : ''}> Mostrar el plano del corte</label>
      ${m.corteActivo ? '<button class="cor-quitar" data-a="ninguno">Ver el modelo completo (sin corte)</button>' : ''}` : ''}
      <div class="cor-tit">Elevaciones</div>
      <div class="cor-grid">${b('elevacion', 'Frontal', 'e-frontal')}${b('elevacion', 'Posterior', 'e-posterior')}${b('elevacion', 'Derecha', 'e-derecha')}${b('elevacion', 'Izquierda', 'e-izquierda')}${b('planta', 'Techos', 'e-superior')}</div>
      <div class="cor-tit">Guardar</div>
      <button class="cor-quitar" data-a="png">${icono('exportar')} Guardar esta vista como imagen</button>`;
    el.querySelectorAll('[data-a]').forEach(x => x.onclick = () => {
      const a = x.dataset.a;
      if (a === 'cara') { usar('cortar'); pintarCortes(); }
      else if (a === 'ninguno') { m.corteActivo = 0; estVer++; cambio(); pintarCortes(); }
      else if (a === 'png') exportar('png');
      else if (a.startsWith('e-')) elevacion(a.slice(2));
      else cortePreset(a);
    });
    el.querySelectorAll('[data-act]').forEach(x => x.onclick = () => activarCorte(+x.dataset.act));
    el.querySelectorAll('[data-o]').forEach(x => x.onclick = () => {
      const c = corteDe(+x.dataset.c); if (!c) return; const o = x.dataset.o;
      if (o === 'ver') { const s = escenaDe(c.id); if (s) irEscena(s.id); else { m.corteActivo = c.id; estVer++; alinearCorte(c); cambio(); pintarCortes(); } }
      else if (o === 'mas') moverCorte(c, 0.1); else if (o === 'menos') moverCorte(c, -0.1);
      else if (o === 'mover') moverCorteDlg(c); else if (o === 'inv') invertirCorte(c); else if (o === 'borrar') borrarCorte(c);
    });
    const ch = $('corPlanos'); if (ch) ch.onchange = () => { AJ.verPlanos = ch.checked; guardarAjustes(); pedir(); };
  }

  // ---------------- interfaz ----------------
  function pintarHerramientas() {
    $('herramientas').innerHTML = LISTA_H.map(h => h === '-' ? '<div class="sep"></div>' : `<button class="ib" data-h="${h[0]}" title="${h[1]} (${h[2]})">${icono(h[0])}</button>`).join('');
    $('herramientas').querySelectorAll('[data-h]').forEach(b => b.onclick = () => usar(b.dataset.h));
  }
  function pintarBotones() { $('bDeshacer').disabled = !pila.length; $('bRehacer').disabled = !rehacer.length; $('bRayos').classList.toggle('on', !!(vis && vis.rayos)); }
  function pintarMateriales() {
    const L = MATERIALES.concat((m.mats || []).filter(x => !MATERIALES.some(y => y.id === x.id)));
    $('matLista').innerHTML = L.map(x => `<button class="mat${x.id === matActual ? ' on' : ''}" data-m="${x.id}"><i style="${muestra(x)}"></i>${x.nombre}</button>`).join('');
    $('matLista').querySelectorAll('[data-m]').forEach(b => b.onclick = () => { matActual = +b.dataset.m; pintarMateriales(); if (nombreHerr !== 'pintar') usar('pintar'); });
  }
  const urlTex = new Map();
  function muestra(x) {
    if (x.tex) { if (!urlTex.has(x.tex)) { const c = texCanvas(x.tex), s = document.createElement('canvas'); s.width = s.height = 96; s.getContext('2d').drawImage(c, 0, 0, 96, 96); urlTex.set(x.tex, s.toDataURL()); } return `background-image:url(${urlTex.get(x.tex)})`; }
    if (x.id === 0) return `background:linear-gradient(135deg,${x.color} 50%,${x.reverso} 50%)`;
    return `background:${x.color}${x.alfa ? ';opacity:.6' : ''}`;
  }
  $('matColor').onchange = () => {
    const c = $('matColor').value; let x = (m.mats || []).find(y => y.color === c);
    if (!x) { const id = 100 + Math.max(0, ...(m.mats || []).map(y => y.id - 100)) + 1; x = { id, nombre: 'Color ' + c.slice(1), color: c }; m.mats.push(x); MAT.set(id, x); }
    matActual = x.id; pintarMateriales(); if (nombreHerr !== 'pintar') usar('pintar');
  };
  $('matGotero').onchange = pista;
  function colorAMat(hex) {
    let x = (m.mats || []).find(y => y.color === hex) || MATERIALES.find(y => y.color === hex && !y.tex); if (x) return x.id;
    const id = 100 + Math.max(0, ...(m.mats || []).map(y => y.id - 100)) + 1; x = { id, nombre: 'Importado ' + hex.slice(1), color: hex }; m.mats.push(x); MAT.set(id, x); return id;
  }

  function menu(id, items) {
    const el = $(id), abierto = !el.classList.contains('oculto');
    document.querySelectorAll('.menu').forEach(x => x.classList.add('oculto')); if (abierto) return;
    el.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : it.tit ? `<div class="tit">${it.tit}</div>` : `<button data-i="${i}" class="${it.on ? 'on' : ''}">${it.ico ? icono(it.ico) : ''}${it.t}</button>`).join('');
    el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { el.classList.add('oculto'); items[+b.dataset.i].fn(); });
    el.classList.remove('oculto');
  }
  document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu') && !e.target.closest('#bVistas,#bMenu')) document.querySelectorAll('.menu').forEach(x => x.classList.add('oculto')); }, true);
  $('bVistas').onclick = () => menu('menuVistas', [
    { tit: 'Vistas' }, { t: 'Cortes y elevaciones…', ico: 'corte', fn: abrirCortes }, '-', { t: 'Isométrica', ico: 'cubo', fn: () => vista('iso') }, { t: 'Superior (planta)', fn: () => vista('superior') }, { t: 'Frontal', fn: () => vista('frontal') }, { t: 'Derecha', fn: () => vista('derecha') }, { t: 'Posterior', fn: () => vista('posterior') }, { t: 'Izquierda', fn: () => vista('izquierda') }, '-',
    { t: 'Perspectiva', on: !cam.orto, fn: () => { cam.orto = false; pedir(); } }, { t: 'Proyección paralela', on: cam.orto, fn: () => { cam.orto = true; const bb = m.caja(); cam.altoOrto = bb ? Math.max(2, V.dist(cam.eye, V.mul(V.add(bb[0], bb[1]), .5)) * 0.62) : 12; pedir(); } }, '-',
    { t: 'Mostrar ejes', on: AJ.ejes, fn: () => { AJ.ejes = !AJ.ejes; guardarAjustes(); estVer++; pedir(); } },
    { t: 'Mostrar aristas suaves', on: AJ.aristasSuaves, fn: () => { AJ.aristasSuaves = !AJ.aristasSuaves; guardarAjustes(); estVer++; pedir(); } }
  ]);
  $('bCortes').onclick = () => { if ($('pCortes').classList.contains('oculto')) abrirCortes(); else $('pCortes').classList.add('oculto'); };
  $('bRayos').onclick = () => { if (vis) { vis.rayos = !vis.rayos; pintarBotones(); pedir(); } };
  $('bExt').onclick = () => verTodo();
  $('bMat').onclick = () => { $('pCortes').classList.add('oculto'); $('pMat').classList.toggle('oculto'); cerrarBib(); pintarMateriales(); };
  document.querySelectorAll('[data-cerrar]').forEach(b => { b.innerHTML = icono('cerrar'); b.onclick = () => { $(b.dataset.cerrar).classList.add('oculto'); marcarBib(); }; });
  $('bDeshacer').onclick = deshacer; $('bRehacer').onclick = rehacerOp;
  $('ctxSalir').onclick = () => { limpiarSel(); salirContexto(); };
  $('bMenu').onclick = () => menu('menuPpal', [
    { tit: 'Modelo' },
    { t: 'Importar (SketchUp, AutoCAD, .dae .obj .stl)', ico: 'importar', fn: () => elegirArchivo(false) },
    { t: 'Exportar…', ico: 'exportar', fn: dlgExportar },
    { t: 'Guardar en la nube ahora', ico: 'nube', fn: async () => { await guardar(); Nube.subirAhora(doc.id); } },
    { t: 'Compartir con mi equipo…', ico: 'equipo', fn: async () => { await guardar(); const r = await Archivos.Almacen.leer(doc.id); if (r) Eq.compartirCon(r); } },
    { t: 'Renombrar', ico: 'lapiz', fn: renombrar },
    { t: 'Seleccionar todo', ico: 'todo', fn: seleccionarTodo },
    { t: 'Información del modelo', ico: 'ayuda', fn: infoModelo },
    { t: liviano ? 'Ver aristas (salir del modo liviano)' : 'Modo liviano (modelos pesados)', ico: 'rayos', fn: () => { liviano = !liviano; ponerLiviano(doc.id, liviano); if (vis) vis.liviano = liviano; estVer++; tamano(); avisar(liviano ? 'Modo liviano activado' : 'Modo normal'); } }, '-',
    { tit: 'App' },
    { t: 'Ajustes', ico: 'ajustes', fn: dlgAjustes },
    { t: 'Tutorial', ico: 'ayuda', fn: () => verTutorial() },
    { t: 'Gestos y atajos', ico: 'ayuda', fn: dlgAyuda },
    { t: 'Mi cuenta RAIKI', ico: 'cuenta', fn: () => window.RaikiAcceso && RaikiAcceso.verCuenta() },
    { t: 'Buscar actualizaciones', ico: 'importar', fn: () => buscarActualizacion(true) }
  ]);
  $('bAtras').onclick = async () => { if (herr && herr.cancelar) herr.cancelar(); await guardar(); const id = doc.id; irGaleria(); Eq.alSalir(id); Nube.alSalir(id); };
  $('bNombre').onclick = renombrar;

  function avisar(t) { const a = $('aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(avisar.t); avisar.t = setTimeout(() => a.classList.remove('ver'), 2200); }
  function dialogo(html, alPintar) { $('dlgCaja').innerHTML = html; $('dialogo').classList.remove('oculto'); if (alPintar) alPintar(); }
  function cerrarDlg() { $('dialogo').classList.add('oculto'); }
  $('dialogo').addEventListener('pointerdown', e => { if (e.target.id === 'dialogo') cerrarDlg(); });
  function renombrar() {
    dialogo(`<h3>Nombre del modelo</h3><input type="text" id="dNom" value="${esc(doc.nombre)}"><div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Guardar</button></div>`, () => {
      const i = $('dNom'); i.focus(); i.select();
      const ok = () => { doc.nombre = i.value.trim() || 'Sin título'; $('bNombre').textContent = doc.nombre; cerrarDlg(); guardar(); };
      $('dSi').onclick = ok; $('dNo').onclick = cerrarDlg; i.onkeydown = e => { if (e.key === 'Enter') ok(); };
    });
  }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function infoModelo() {
    const bb = m.caja(); let area = 0; for (const f of m.f.values()) area += m.areaCara(f);
    dialogo(`<h3>${esc(doc.nombre)}</h3><p>${m.f.size} caras · ${m.e.size} aristas · ${m.grupos.size} grupos · ${m.cotas.length} cotas</p>
      ${bb ? `<p>Tamaño: ${fmt(bb[1][0] - bb[0][0])} × ${fmt(bb[1][1] - bb[0][1])} × ${fmt(bb[1][2] - bb[0][2])} (alto)<br>Área de todas las caras: ${area.toFixed(2)} m²</p>` : ''}
      <div class="fila"><button class="pri" id="dOk">Listo</button></div>`, () => $('dOk').onclick = cerrarDlg);
  }
  function dlgAjustes() {
    dialogo(`<h3>Ajustes</h3>
      <label>Unidades</label><select id="aU"><option value="m">Metros</option><option value="cm">Centímetros</option><option value="mm">Milímetros</option></select>
      <label>Decimales (metros)</label><select id="aD"><option>2</option><option>3</option></select>
      <label>Lápiz</label><select id="aL"><option value="auto">Automático: si hay lápiz, el lápiz dibuja y los dedos mueven la vista</option><option value="siempre">Siempre en modo lápiz</option><option value="nunca">Sin lápiz: el dedo también dibuja</option></select>
      <label>Mover la vista con los dedos</label><select id="aG"><option value="orbitar">2 dedos giran (órbita) · 1 dedo con lápiz o 3 dedos desplazan</option><option value="desplazar">2 dedos desplazan · 1 dedo con lápiz gira</option></select>
      <div class="fila"><button class="pri" id="dOk">Listo</button></div>`, () => {
      $('aG').value = AJ.dosDedos || 'orbitar';
      $('aU').value = AJ.unidad; $('aD').value = String(AJ.decimales); $('aL').value = AJ.lapiz;
      $('dOk').onclick = () => { AJ.unidad = $('aU').value; AJ.decimales = +$('aD').value; AJ.lapiz = $('aL').value; AJ.dosDedos = $('aG').value; modoLapiz = AJ.lapiz === 'siempre' || (AJ.lapiz === 'auto' && modoLapiz); if (AJ.lapiz === 'nunca') modoLapiz = false; guardarAjustes(); cerrarDlg(); pista(); pintarSelBar(); pedir(); };
    });
  }
  function dlgAyuda() {
    dialogo(`<h3>Gestos y atajos</h3><ul class="ayuda">
      <li><b>Con lápiz:</b> el lápiz usa la herramienta; <b>2 dedos giran la vista (órbita) y hacen zoom</b>; 1 dedo o 3 dedos la desplazan.</li>
      <li><b>Sin lápiz:</b> 1 dedo usa la herramienta; 2 dedos giran y hacen zoom; 3 dedos desplazan.</li>
      <li>En <b>Ajustes</b> puedes cambiar qué hacen los 2 dedos.</li>
      <li><b>Vanos:</b> dibuja un rectángulo en el muro y empújalo hasta el otro lado: se abre solo. O usa las <b>ventanas, puertas y vanos</b> de la barra derecha.</li>
      <li><b>Toque con 2 dedos</b> = deshacer · <b>con 3 dedos</b> = rehacer.</li>
      <li>Las herramientas funcionan <b>tocando dos veces</b> (inicio y fin) o <b>arrastrando</b>.</li>
      <li><b>Medidas:</b> mientras dibujas, toca la caja de abajo a la derecha y escribe el valor exacto (3;4 para un rectángulo, 36l para los lados de un círculo, x3 para repetir copias).</li>
      <li><b>Ejes:</b> la línea se pone roja, verde o azul cuando va paralela a un eje; usa los botones X Y Z para bloquearla.</li>
      <li><b>Grupos:</b> selecciona y toca «Agrupar». Dos toques sobre un grupo para editarlo por dentro.</li>
      <li>Teclado: L línea · R rectángulo · C círculo · A arco · G polígono · P empujar · M mover · Q rotar · S escala · F equidistancia · T cinta · D cota · E borrador · B pintar · Espacio seleccionar · Ctrl+Z deshacer · flechas bloquean ejes.</li>
    </ul><div class="fila"><button class="pri" id="dOk">Entendido</button></div>`, () => $('dOk').onclick = cerrarDlg);
  }
  function dlgExportar() {
    dialogo(`<h3>Exportar</h3><p>Para abrir en SketchUp u otro programa usa COLLADA (.dae).</p><div class="opc">
      <button data-f="dae">${icono('exportar')} COLLADA (.dae) — SketchUp, Blender, Revit</button>
      <button data-f="obj">${icono('exportar')} OBJ (.obj)</button>
      <button data-f="stl">${icono('exportar')} STL (.stl) — impresión 3D</button>
      <button data-f="r3d">${icono('exportar')} Flexio (.r3d) — copia completa</button>
      <button data-f="png">${icono('exportar')} Imagen (.png)</button></div>
      <div class="fila"><button id="dNo">Cerrar</button></div>`, () => {
      $('dNo').onclick = cerrarDlg;
      document.querySelectorAll('#dlgCaja [data-f]').forEach(b => b.onclick = async () => { cerrarDlg(); await exportar(b.dataset.f); });
    });
  }
  const nombreArchivo = ext => (doc.nombre || 'Modelo').replace(/[^\w\- áéíóúñÁÉÍÓÚÑ]/g, '').trim().replace(/\s+/g, '_') + '.' + ext;
  async function exportar(f) {
    let blob;
    if (f === 'dae') blob = Archivos.aDAE(m, doc.nombre);
    else if (f === 'obj') blob = Archivos.aOBJ(m, doc.nombre);
    else if (f === 'stl') blob = Archivos.aSTL(m);
    else if (f === 'r3d') blob = new Blob([JSON.stringify({ nombre: doc.nombre, modelo: m.serializar() })], { type: 'application/json' });
    else if (f === 'png') blob = await captura(2);
    await Archivos.entregar(blob, nombreArchivo(f), avisar);
  }
  function captura(escala, ancho) {
    return new Promise(ok => {
      cuadro();
      const c = document.createElement('canvas'); const w = ancho || cvGL.width, h = ancho ? Math.round(ancho * cvGL.height / cvGL.width) : cvGL.height;
      c.width = w; c.height = h; const x = c.getContext('2d');
      const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fbfcfd'); gr.addColorStop(.58, '#eef1f4'); gr.addColorStop(1, '#e4e7ea'); x.fillStyle = gr; x.fillRect(0, 0, w, h);
      x.drawImage(cvGL, 0, 0, w, h); x.drawImage(cvOV, 0, 0, w, h);
      c.toBlob(b => ok(b), 'image/png');
    });
  }
  async function miniatura() {
    if (!vis) return null;
    const ojo = cam.eye.slice(), y = cam.yaw, p = cam.pitch, o = cam.orto;
    cuadro();
    const c = document.createElement('canvas'); c.width = 360; c.height = 270; const x = c.getContext('2d');
    x.fillStyle = '#f2f4f6'; x.fillRect(0, 0, 360, 270);
    const s = Math.max(360 / cvGL.width, 270 / cvGL.height), w = cvGL.width * s, h = cvGL.height * s;
    x.drawImage(cvGL, (360 - w) / 2, (270 - h) / 2, w, h);
    return c.toDataURL('image/jpeg', 0.8);
  }

  // ---------------- archivos ----------------
  let importarEnNuevo = false;
  function elegirArchivo(nuevo) { importarEnNuevo = nuevo; const i = $('archivo'); i.value = ''; i.click(); }
  $('archivo').onchange = async () => {
    const f = $('archivo').files[0]; if (!f) return;
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    try {
      if (ext === 'r3d' || ext === 'json') {
        const d = JSON.parse(await f.text()); const mod = d.modelo || d;
        if (importarEnNuevo || !doc.id) { await abrirNuevo(d.nombre || f.name.replace(/\.\w+$/, ''), mod); avisar('Modelo abierto'); }
        else { operacion(() => { const otro = new Modelo(); otro.cargar(mod); fusionarModelo(otro); }); avisar('Modelo insertado'); }
        return;
      }
      if (ext === 'dwg' || ext === 'dxf') return importarPlano(f, ext);
      let datos;
      if (ext === 'skp') {
        avisar('Abriendo archivo de SketchUp…'); await new Promise(r => setTimeout(r, 30));
        try { datos = await R3.CAD.leerSKP(await f.arrayBuffer()); }
        catch (e) { console.error(e); return dialogo(`<h3>No se pudo abrir el .skp</h3><p>${navigator.onLine ? 'Este archivo de SketchUp no se pudo leer.' : 'La primera vez que abres un .skp necesitas internet para descargar el lector.'}</p><p>Si sigue sin abrir, en SketchUp usa <b>Archivo → Exportar → Modelo 3D → COLLADA (.dae)</b> y abre ese archivo aquí.</p><div class="fila"><button class="pri" id="dOk">Entendido</button></div>`, () => $('dOk').onclick = cerrarDlg); }
      }
      else if (ext === 'stl') datos = Archivos.leerSTL(await f.arrayBuffer());
      else if (ext === 'obj') datos = Archivos.leerOBJ(await f.text());
      else if (ext === 'dae') datos = Archivos.leerDAE(await f.text());
      else return avisar('Formato no soportado: .' + ext);
      if (!datos.polis.length) return avisar('El archivo no tiene geometría');
      const nombre = f.name.replace(/\.\w+$/, '');
      const seguir = async (escala, yArriba) => {
        if (importarEnNuevo || !doc.id) await abrirNuevo(nombre, null);
        avisar('Importando ' + datos.polis.length + ' caras…');
        await new Promise(r => setTimeout(r, 30));
        let res; operacion(() => { res = Archivos.aModelo(m, datos, escala, yArriba, nombre, colorAMat); });
        registrarMatsModelo(); verTodo(); avisar('Importado: ' + nombre); guardar();
      };
      if (ext === 'dae' || ext === 'skp') return seguir(datos.unidad || 1, datos.yArriba);
      // OBJ/STL: preguntar unidades
      let mx = 0; for (const p of datos.polis) for (const q of p.p) mx = Math.max(mx, Math.abs(q[0]), Math.abs(q[1]), Math.abs(q[2]));
      const sug = mx > 2000 ? 'mm' : mx > 300 ? 'cm' : mx > 120 ? 'in' : 'm';
      dialogo(`<h3>Importar ${esc(f.name)}</h3><p>¿En qué unidades está el archivo?</p><select id="iU"><option value="m">Metros</option><option value="cm">Centímetros</option><option value="mm">Milímetros</option><option value="in">Pulgadas</option></select>
        <label class="chk" style="margin-top:12px;color:inherit"><input type="checkbox" id="iY" ${datos.yArriba ? 'checked' : ''}> El archivo usa Y hacia arriba</label>
        <div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Importar</button></div>`, () => {
        $('iU').value = sug; $('dNo').onclick = cerrarDlg;
        $('dSi').onclick = () => { const u = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254 }[$('iU').value]; const ya = $('iY').checked; cerrarDlg(); seguir(u, ya); };
      });
    } catch (e) { console.error(e); avisar('No se pudo abrir: ' + e.message); }
  };
  // Plano de AutoCAD (.dwg / .dxf): sus líneas entran como un grupo en el suelo, listo para levantar muros
  async function importarPlano(f, ext) {
    avisar('Leyendo el plano…'); await new Promise(r => setTimeout(r, 30));
    let datos;
    try { datos = await R3.CAD.leerCAD(await f.arrayBuffer(), ext); }
    catch (e) {
      console.error(e);
      return dialogo(`<h3>No se pudo abrir el plano</h3><p>${navigator.onLine ? 'Este archivo de AutoCAD no se pudo leer (' + esc(e.message || 'error') + ').' : 'La primera vez que abres un .dwg necesitas internet para descargar el lector.'}</p><p>Si sigue sin abrir, en AutoCAD guárdalo como <b>DXF</b> (Guardar como → DXF) y ábrelo aquí.</p><div class="fila"><button class="pri" id="dOk">Entendido</button></div>`, () => $('dOk').onclick = cerrarDlg);
    }
    if (!datos.segs.length) return avisar('El plano no tiene líneas');
    const nombre = f.name.replace(/\.\w+$/, '');
    const claves = { 1: 'm', 0.01: 'cm', 0.001: 'mm', 0.0254: 'in', 0.3048: 'ft', 0.1: 'dm' };
    const sug = (datos.unidad && claves[datos.unidad]) || R3.CAD.sugerirUnidad(datos.segs);
    const muchas = datos.segs.length > 6000;
    dialogo(`<h3>Abrir plano ${esc(f.name)}</h3>
      <p>${datos.segs.length.toLocaleString('es')} líneas. ${datos.unidad ? 'El plano dice que está en:' : '¿En qué unidades se dibujó el plano?'}</p>
      <select id="pU"><option value="m">Metros</option><option value="cm">Centímetros</option><option value="mm">Milímetros</option><option value="in">Pulgadas</option><option value="ft">Pies</option></select>
      <label class="chk" style="margin-top:12px;color:inherit"><input type="checkbox" id="pC" ${muchas ? '' : 'checked'}> Formar caras en las áreas cerradas (para levantar muros con <b>Empujar / tirar</b>)</label>
      ${muchas ? '<p class="nota">El plano es grande: formar las caras puede tardar. Mejor fórmalas tú trazando encima con Línea.</p>' : ''}
      <p class="nota">Los textos, cotas y achurados no se traen; solo las líneas, arcos y bloques.</p>
      <div class="fila"><button id="dNo">Cancelar</button><button class="pri" id="dSi">Abrir plano</button></div>`, () => {
      $('pU').value = sug; $('dNo').onclick = cerrarDlg;
      $('dSi').onclick = async () => {
        const u = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048 }[$('pU').value]; const caras = $('pC').checked; cerrarDlg();
        if (importarEnNuevo || !doc.id) await abrirNuevo(nombre, null);
        avisar('Colocando el plano…'); await new Promise(r => setTimeout(r, 30));
        let res; operacion(() => { res = R3.CAD.planoAModelo(m, datos, u, 'Plano ' + nombre, caras); });
        if (!res) return;
        registrarMatsModelo(); vista('iso');
        entrarContexto(res.gid);
        avisar(`Plano listo: ${res.ancho.toFixed(2)} × ${res.largo.toFixed(2)} m` + (res.caras ? ` · ${res.caras} caras` : ''));
        guardar();
      };
    });
  }
  // ---------------- muros desde el boceto (ArkiPro) ----------------
  // datos.muros: [{ a:[x,y], u:[ux,uy], L, e, huecos:[[t0,t1,'puerta'|'ventana']] }] en metros (ejes del boceto)
  // op: { h, hp, alf, aberturas, piso, techo }  · esquinas unidas a inglete, encuentros en T recortados
  const X2 = (a, b) => a[0] * b[1] - a[1] * b[0];
  function cruce(p, d, q, e) { const den = X2(d, e); if (Math.abs(den) < 1e-9) return null; const t = X2([q[0] - p[0], q[1] - p[1]], e) / den; return [p[0] + d[0] * t, p[1] + d[1] * t]; }
  function planMuros(muros) {
    const W = muros.map(w => { const h = w.e / 2, A = w.a, B = [A[0] + w.u[0] * w.L, A[1] + w.u[1] * w.L], n = [-w.u[1], w.u[0]]; return { ...w, h, A, B, n }; });
    const lado = (w, s) => [w.A[0] + w.n[0] * w.h * s, w.A[1] + w.n[1] * w.h * s];
    const d2 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    for (const w of W) w.fin = [0, 1].map(k => {
      const P = k ? w.B : w.A, di = k ? [-w.u[0], -w.u[1]] : w.u; // di: hacia adentro del muro
      const tol = Math.max(w.e, 0.05);
      const esquinas = W.filter(o => o !== w && (d2(o.A, P) < tol || d2(o.B, P) < tol));
      if (esquinas.length === 1) { // L: inglete por la bisectriz
        const o = esquinas[0], dj = d2(o.A, P) < d2(o.B, P) ? o.u : [-o.u[0], -o.u[1]];
        let b = [di[0] + dj[0], di[1] + dj[1]]; const lb = Math.hypot(b[0], b[1]);
        if (lb > 1e-3) { b = [b[0] / lb, b[1] / lb]; const r = [1, -1].map(s => cruce(lado(w, s), w.u, P, b)); if (r[0] && r[1] && d2(r[0], P) < 4 * Math.max(w.h, o.h) + 0.01) return r; }
      }
      if (!esquinas.length) for (const o of W) { // T: el extremo toca el medio de otro muro
        if (o === w) continue;
        const t = (P[0] - o.A[0]) * o.u[0] + (P[1] - o.A[1]) * o.u[1], dist = (P[0] - o.A[0]) * o.n[0] + (P[1] - o.A[1]) * o.n[1];
        if (t > -o.h && t < o.L + o.h && Math.abs(dist) < o.h + tol) {
          const M = [P[0] + di[0] * (o.h + w.h + 0.01), P[1] + di[1] * (o.h + w.h + 0.01)], s = Math.sign((M[0] - o.A[0]) * o.n[0] + (M[1] - o.A[1]) * o.n[1]) || 1;
          const cara = [o.A[0] + o.n[0] * o.h * s, o.A[1] + o.n[1] * o.h * s];
          const r = [1, -1].map(sg => cruce(lado(w, sg), w.u, cara, o.u)); if (r[0] && r[1]) return r;
        }
      }
      const ext = esquinas.length > 1 ? w.h : 0; // tres o más muros: se prolonga y se encima
      return [1, -1].map(s => { const L = lado(w, s), t = k ? w.L + ext : -ext; return [L[0] + w.u[0] * t, L[1] + w.u[1] * t]; });
    });
    W.lado = lado; return W;
  }
  // contornos cerrados de los ejes (para piso y techo): caras del grafo plano
  function contornos(W) {
    const nodos = [], id = p => { let i = nodos.findIndex(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.06); if (i < 0) { nodos.push(p); i = nodos.length - 1; } return i; };
    const ar = []; for (const w of W) { const a = id(w.A), b = id(w.B); if (a !== b) ar.push([a, b], [b, a]); }
    const sale = nodos.map((_, i) => ar.filter(x => x[0] === i));
    const ang = (a, b) => Math.atan2(nodos[b][1] - nodos[a][1], nodos[b][0] - nodos[a][0]);
    const usado = new Set(), polys = [];
    for (const h of ar) {
      const k0 = h.join(); if (usado.has(k0)) continue;
      const P = []; let c = h, ok = false;
      for (let it = 0; it < 200; it++) {
        usado.add(c.join()); P.push(nodos[c[0]]);
        const vuelta = ang(c[1], c[0]), op = sale[c[1]].filter(x => x[1] !== c[0] || sale[c[1]].length === 1);
        if (!op.length) break;
        // siguiente: la que más gira a la izquierda desde la de vuelta
        op.sort((x, y) => ((ang(x[0], x[1]) - vuelta + 4 * Math.PI) % (2 * Math.PI)) - ((ang(y[0], y[1]) - vuelta + 4 * Math.PI) % (2 * Math.PI)));
        c = op[0]; if (c.join() === k0) { ok = true; break; } if (usado.has(c.join())) break;
      }
      if (!ok || P.length < 3) continue;
      let A = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A += p[0] * q[1] - q[0] * p[1]; }
      polys.push({ P, A: A / 2 });
    }
    return polys;
  }
  function desplazarPoly(P, d) { // contorno antihorario, d > 0 hacia afuera
    const n = P.length, out = [];
    for (let i = 0; i < n; i++) {
      const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n];
      const u1 = V.norm([b[0] - a[0], b[1] - a[1], 0]), u2 = V.norm([c[0] - b[0], c[1] - b[1], 0]);
      const n1 = [u1[1], -u1[0]], n2 = [u2[1], -u2[0]];
      const r = cruce([a[0] + n1[0] * d, a[1] + n1[1] * d], u1, [b[0] + n2[0] * d, b[1] + n2[1] * d], u2);
      out.push(r || [b[0] + n2[0] * d, b[1] + n2[1] * d]);
    }
    return out;
  }
  function firmaMuros(datos) { return JSON.stringify(datos.muros.map(w => [w.a, w.u, w.L, w.e, w.huecos])); }
  async function levantarMuros(datos, op) {
    op = Object.assign({ aberturas: true, piso: true, techo: false }, op);
    const H = op.h, hp = Math.min(op.hp, H), alf = Math.min(op.alf, hp);
    if (!doc.id) await abrirNuevo(datos.nombre || 'Boceto', null);
    // si este modelo ya vino de este boceto, se reemplaza lo generado antes (lo que agregaste tú se queda)
    const previo = m.origen && m.origen.id === datos.id ? m.origen : null;
    let cx, cy;
    if (previo) { cx = previo.cx; cy = previo.cy; }
    else { let a = [Infinity, Infinity, -Infinity, -Infinity]; for (const w of datos.muros) for (const p of [w.a, [w.a[0] + w.u[0] * w.L, w.a[1] + w.u[1] * w.L]]) a = [Math.min(a[0], p[0]), Math.min(a[1], p[1]), Math.max(a[2], p[0]), Math.max(a[3], p[1])]; cx = (a[0] + a[2]) / 2; cy = (a[1] + a[3]) / 2; }
    const muros = datos.muros.map(w => ({ ...w, a: [w.a[0] - cx, w.a[1] - cy] }));
    const W = planMuros(muros), nuevos = [];
    operacion(() => {
      if (previo) for (const g of previo.grupos || []) if (m.grupos.has(g)) borrarGrupo(g);
      const cM = capaPorNombre('Muros'), cA = op.aberturas ? capaPorNombre('Puertas y ventanas') : 0, cP = op.piso ? capaPorNombre('Piso') : 0, cT = op.techo ? capaPorNombre('Techo') : 0;
      const nuevoG = (nombre, capa) => { const g = m.id(); m.grupos.set(g, { id: g, nombre, capa }); nuevos.push(g); return g; };
      const prisma = (g, P2, z0, z1, mat) => {
        if (z1 - z0 < 0.004) return;
        const es = []; for (let i = 0; i < P2.length; i++) es.push(...m.linea([P2[i][0], P2[i][1], z0], [P2[(i + 1) % P2.length][0], P2[(i + 1) % P2.length][1], z0], g, { forzar: true }));
        const f = m.buscarCaras(es, g, [0, 0, -1])[0]; if (!f) return;
        const F = m.f.get(f); m.empujar(f, (F.n[2] >= 0 ? 1 : -1) * (z1 - z0));
        if (mat) for (const x of m.f.values()) if (x.g === g) { x.mat = mat; x.matB = mat; }
      };
      const pt = (w, s, t) => { const L = W.lado(w, s); return [L[0] + w.u[0] * t, L[1] + w.u[1] * t]; };
      // caja dentro del espesor del muro: de t0 a t1, entre las caras s0..s1 (fracción del espesor, -1 a 1)
      const cajaEn = (g, w, t0, t1, q0, q1, z0, z1, mat) => {
        const P = (t, q) => [w.A[0] + w.u[0] * t + w.n[0] * w.h * q, w.A[1] + w.u[1] * t + w.n[1] * w.h * q];
        prisma(g, [P(t0, q0), P(t1, q0), P(t1, q1), P(t0, q1)], z0, z1, mat);
      };
      W.forEach((w, i) => {
        const hs = w.huecos.filter(x => x[1] - x[0] > 0.05).sort((x, y) => x[0] - y[0]);
        let ini = null; // null = arranca en la esquina
        const tramo = (t0, t1, z0, z1, nombre) => {
          const S = t0 == null ? [w.fin[0][0], w.fin[0][1]] : [pt(w, 1, t0), pt(w, -1, t0)];
          const E = t1 == null ? [w.fin[1][0], w.fin[1][1]] : [pt(w, 1, t1), pt(w, -1, t1)];
          prisma(nuevoG(nombre, cM), [S[0], E[0], E[1], S[1]], z0, z1, 1);
        };
        for (const [h0, h1, tipo] of hs) {
          tramo(ini, h0, 0, H, 'Muro ' + (i + 1));
          if (tipo === 'ventana') tramo(h0, h1, 0, alf, 'Alféizar');
          tramo(h0, h1, hp, H, 'Dintel');
          if (op.aberturas) {
            const mc = 0.05, g = nuevoG(tipo === 'ventana' ? 'Ventana' : 'Puerta', cA);
            if (tipo === 'ventana') {
              cajaEn(g, w, h0, h0 + mc, -0.6, 0.6, alf, hp, 3); cajaEn(g, w, h1 - mc, h1, -0.6, 0.6, alf, hp, 3);
              cajaEn(g, w, h0 + mc, h1 - mc, -0.6, 0.6, alf, alf + mc, 3); cajaEn(g, w, h0 + mc, h1 - mc, -0.6, 0.6, hp - mc, hp, 3);
              cajaEn(g, w, h0 + mc, h1 - mc, -0.08, 0.08, alf + mc, hp - mc, 13);
            } else {
              cajaEn(g, w, h0, h0 + mc, -1, 1, 0, hp, 22); cajaEn(g, w, h1 - mc, h1, -1, 1, 0, hp, 22); cajaEn(g, w, h0 + mc, h1 - mc, -1, 1, hp - mc, hp, 22);
              cajaEn(g, w, h0 + mc + 0.005, h1 - mc - 0.005, 0.2, 0.2 + Math.min(0.5, 0.04 / w.h), 0.01, hp - mc - 0.005, 22);
            }
          }
          ini = h1;
        }
        tramo(ini, null, 0, H, 'Muro ' + (i + 1));
      });
      if (op.piso || op.techo) {
        const polys = contornos(W);
        const ext = polys.sort((a, b) => Math.abs(b.A) - Math.abs(a.A))[0]; // el contorno exterior es el de mayor área
        const hMax = Math.max(...W.map(w => w.h));
        if (ext) {
          const P = ext.A > 0 ? ext.P.slice() : ext.P.slice().reverse(), afuera = desplazarPoly(P, hMax);
          if (op.piso) prisma(nuevoG('Piso', cP), afuera, -0.1, 0, 24);
          if (op.techo) prisma(nuevoG('Losa de techo', cT), afuera, H, H + 0.15, 21);
        } else if (op.piso) {
          avisar('Para el piso y el techo los muros tienen que cerrar un ambiente');
        }
      }
      m.origen = { id: datos.id, nombre: datos.nombre, firma: firmaMuros(datos), alt: { h: op.h, hp: op.hp, alf: op.alf, aberturas: op.aberturas, piso: op.piso, techo: op.techo }, grupos: nuevos, cx, cy };
    });
    if (!previo) { vista('iso'); verTodo(); }
    await guardar();
    avisar(previo ? 'Muros actualizados desde el boceto' : `${datos.muros.length} muros levantados a ${fmt(H)}`);
    return nuevos.length;
  }
  // ---------------- escalera (ArkiPro): recta, maciza, con contrapasos iguales ----------------
  function escalera(op) {
    const n = Math.max(2, Math.round(op.alto / (op.cp || 0.175))), cp = op.alto / n, p = op.paso, A = op.ancho;
    // dónde va: en el piso, al centro de lo que estás mirando
    let o = [0, 0];
    try { const r = cam.rayo(cam.w / 2, cam.h / 2); if (Math.abs(r.d[2]) > 1e-3) { const t = -r.o[2] / r.d[2]; if (t > 0 && t < 500) o = [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t]; } } catch (e) {}
    o = [Math.round(o[0] * 10) / 10 - n * p / 2, Math.round(o[1] * 10) / 10 - A / 2];
    let g = 0;
    operacion(() => {
      g = m.id(); m.grupos.set(g, { id: g, nombre: `Escalera ${n} pasos`, capa: m.capaActiva || undefined });
      if (!m.grupos.get(g).capa) delete m.grupos.get(g).capa;
      const P = [[0, 0]]; for (let i = 0; i < n; i++) { P.push([i * p, (i + 1) * cp]); P.push([(i + 1) * p, (i + 1) * cp]); } P.push([n * p, 0]);
      const Q = P.map(([x, z]) => [o[0] + x, o[1], z]);
      const es = []; for (let i = 0; i < Q.length; i++) es.push(...m.linea(Q[i], Q[(i + 1) % Q.length], g, { forzar: true }));
      const f = m.buscarCaras(es, g, [0, -1, 0])[0]; if (!f) throw new Error('escalera');
      const F = m.f.get(f); m.empujar(f, (F.n[1] >= 0 ? 1 : -1) * A);
      for (const x of m.f.values()) if (x.g === g) { x.mat = 21; x.matB = 21; }
    });
    if (!g) return null;
    limpiarSel(); est.selGrupos.add(g); estVer++; pintarSelBar(); usar('mover'); pedir();
    avisar(`Escalera: ${n} contrapasos de ${(cp * 100).toFixed(1)} cm y pasos de ${(p * 100).toFixed(0)} cm · muévela a su lugar`);
    return { n, cp };
  }
  // ---------------- importar sólidos (ArkiPro: escalera levantada) ----------------
  // caras: [{ pts: [[x, y, z], ...] (metros, z arriba, ya orientadas hacia afuera), mat }]
  function importarSolidos(caras, nombre) {
    if (!caras || !caras.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity;
    caras.forEach(c => c.pts.forEach(p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); z0 = Math.min(z0, p[2]); }));
    let o = [0, 0];
    try { const r = cam.rayo(cam.w / 2, cam.h / 2); if (Math.abs(r.d[2]) > 1e-3) { const t = -r.o[2] / r.d[2]; if (t > 0 && t < 500) o = [r.o[0] + r.d[0] * t, r.o[1] + r.d[1] * t]; } } catch (e) {}
    const dx = Math.round(o[0] * 10) / 10 - (x0 + x1) / 2, dy = Math.round(o[1] * 10) / 10 - (y0 + y1) / 2, dz = -Math.min(0, z0);
    let g = 0;
    operacion(() => {
      g = m.id(); m.grupos.set(g, { id: g, nombre: nombre || 'Escalera', capa: m.capaActiva || undefined });
      if (!m.grupos.get(g).capa) delete m.grupos.get(g).capa;
      for (const c of caras) {
        const ids = []; for (const p of c.pts) { const id = m.vert([p[0] + dx, p[1] + dy, p[2] + dz], g); if (ids[ids.length - 1] !== id) ids.push(id); }
        if (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
        if (new Set(ids).size >= 3) m.cara([ids], g, { mat: c.mat || 0, matB: c.mat || 0 });
      }
    });
    if (!g) return null;
    limpiarSel(); est.selGrupos.add(g); estVer++; pintarSelBar(); usar('mover'); pedir();
    avisar((nombre || 'Escalera') + ' puesta en el modelo · muévela a su lugar');
    return g;
  }
  // ---------------- para Láminas (ArkiPro): vistas guardadas, captura con escala real y DXF de la vista ----------------
  function conVista(id, fn) {
    const antes = camEstado(), ca = m.corteActivo, ea = escenaActual, ej = AJ.ejes;
    if (id) irEscena(id);
    AJ.ejes = false; estVer++; cuadro(); cam.matrices(); // en la lámina no van los ejes de colores
    try { return fn(); }
    finally { AJ.ejes = ej; estVer++; if (id) { ponerCam(antes); m.corteActivo = ca; escenaActual = ea; cambio(); pintarEscenas(); pintarCortes(); } pedir(); }
  }
  const delante = (p, ct) => !ct || V.dot(p, ct.n) >= ct.d - 1e-4;
  async function capturaVista(id, ancho) {
    const w = ancho || 1800;
    let info = null, pr = null;
    conVista(id, () => {
      const h = Math.round(w * cvGL.height / cvGL.width), s = w / cam.w, ct = corteVis();
      info = { orto: !!cam.orto, mPorPx: cam.orto ? cam.altoOrto / h : null, w, h, nombre: id ? nombreEscena((m.escenas || []).find(x => x.id === id) || {}) : 'Vista del modelo' };
      if (cam.orto) { // extremos de lo que se ve, para las cotas generales
        let a = [Infinity, Infinity, -Infinity, -Infinity];
        for (const v of m.v.values()) { if (m.oculto(v) || !delante(v.p, ct)) continue; const q = cam.proyectar(v.p); if (!q) continue; const x = q[0] * s, y = q[1] * s; a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }
        if (isFinite(a[0])) info.caja = a;
      }
      pr = captura(1, w);
    });
    info.blob = await pr; return info;
  }
  function dxfVista(id) {
    return conVista(id, () => {
      const r = cam._r, u = cam._u, o = cam.eye, ct = corteVis(), out = [], capas = new Set();
      const nomCapa = x => { const c = (m.capas || []).find(k => k.id === m.capaDe(x)); return (c ? c.nombre : 'General').toUpperCase().replace(/[^A-Z0-9_\-]/g, '_').slice(0, 30) || 'GENERAL'; };
      const P = p => [V.dot(V.sub(p, o), r), V.dot(V.sub(p, o), u)];
      for (const e of m.e.values()) {
        if (e.s || m.oculto(e)) continue;
        const a = m.P(e.a), b = m.P(e.b); if (!delante(a, ct) || !delante(b, ct)) continue;
        const A = P(a), B = P(b); if (Math.hypot(A[0] - B[0], A[1] - B[1]) < 1e-4) continue;
        const L = nomCapa(e); capas.add(L);
        out.push(`0\nLINE\n8\n${L}\n10\n${A[0].toFixed(4)}\n20\n${A[1].toFixed(4)}\n30\n0\n11\n${B[0].toFixed(4)}\n21\n${B[1].toFixed(4)}\n31\n0`);
      }
      if (!out.length) return null;
      const tabla = [...capas].map((c, i) => `0\nLAYER\n2\n${c}\n70\n0\n62\n${(i % 6) + 1}\n6\nCONTINUOUS`).join('\n');
      return `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n6\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${capas.size}\n${tabla}\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${out.join('\n')}\n0\nENDSEC\n0\nEOF\n`;
    });
  }
  const escenasLista = () => (m.escenas || []).map(s => ({ id: s.id, nombre: nombreEscena(s), orto: !!(s.cam && s.cam.orto) }));
  const origen = () => m.origen ? { id: m.origen.id, nombre: m.origen.nombre, firma: m.origen.firma, alt: m.origen.alt } : null;
  // ---------------- capas ----------------
  function capasLista() { if (!m.capas.some(c => c.id === 0)) m.capas.unshift({ id: 0, nombre: 'General', ver: true }); return m.capas; }
  function capaPorNombre(nombre) { const L = capasLista(); let c = L.find(x => x.nombre === nombre); if (!c) { c = { id: Math.max(0, ...L.map(x => x.id)) + 1, nombre, ver: true }; L.push(c); } return c.id; }
  const capaSel = id => capasLista().find(x => x.id === id);
  const capas = {
    lista() {
      const cuenta = new Map(), suma = c => cuenta.set(c, (cuenta.get(c) || 0) + 1);
      for (const G of m.grupos.values()) suma(G.capa || 0);
      for (const f of m.f.values()) if (!f.g) suma(f.capa || 0);
      return capasLista().map(c => ({ id: c.id, nombre: c.nombre, ver: c.ver !== false, bloq: !!c.bloq, activa: (m.capaActiva || 0) === c.id, cosas: cuenta.get(c.id) || 0 }));
    },
    activa: () => m.capaActiva || 0,
    activaNombre: () => (capaSel(m.capaActiva || 0) || {}).nombre || 'General',
    // la capa en la que trabajas: todo lo que dibujes, empujes o insertes queda en ella
    activar(id) {
      const c = capaSel(id); if (!c) return '';
      if (c.ver === false) c.ver = true; if (c.bloq) c.bloq = false;
      m.capaActiva = id; m._marca = m.sig; m.refrescarCapas(); pedir(); guardar(); return c.nombre;
    },
    nueva(nombre) { const id = capaPorNombre(nombre || 'Capa ' + capasLista().length); capas.activar(id); return id; },
    ver(id, si) {
      const c = capaSel(id); if (!c) return 'no';
      if (!si && (m.capaActiva || 0) === id) return 'activa';
      c.ver = !!si; if (!si) limpiarSel(); m.refrescarCapas(); pedir(); guardar(); return 'ok';
    },
    bloquear(id, si) {
      const c = capaSel(id); if (!c) return 'no';
      if (si && (m.capaActiva || 0) === id) return 'activa';
      c.bloq = !!si; if (si) limpiarSel(); m.refrescarCapas(); pedir(); guardar(); return 'ok';
    },
    solo(id) { for (const c of capasLista()) c.ver = c.id === id; m.capaActiva = id; capaSel(id).bloq = false; limpiarSel(); m.refrescarCapas(); pedir(); guardar(); },
    todas() { for (const c of capasLista()) c.ver = true; m.refrescarCapas(); pedir(); guardar(); },
    renombrar(id, nombre) { const c = capaSel(id); if (c && nombre) { c.nombre = nombre; guardar(); } },
    borrar(id) {
      if (!id) return;
      for (const G of m.grupos.values()) if (G.capa === id) delete G.capa;
      for (const M of [m.v, m.e, m.f]) for (const x of M.values()) if (x.capa === id) delete x.capa;
      m.capas = m.capas.filter(c => c.id !== id); if (m.capaActiva === id) m.capaActiva = 0;
      m.refrescarCapas(); pedir(); guardar();
    },
    // lo seleccionado pasa a la capa (grupos enteros, y caras y líneas sueltas con sus puntos)
    asignar(id) {
      let n = 0;
      if (est.contexto) { const G = m.grupos.get(est.contexto); if (G) { if (id) G.capa = id; else delete G.capa; n++; } }
      for (const g of est.selGrupos) { const G = m.grupos.get(g); if (G) { if (id) G.capa = id; else delete G.capa; n++; } }
      const pon = x => { if (!x || x.g) return; if (id) x.capa = id; else delete x.capa; };
      for (const f of est.selCaras) { const F = m.f.get(f); if (F && !F.g) { pon(F); for (const e of m.aristasCara(F)) pon(m.e.get(e)); for (const L of F.loops) for (const v of L) pon(m.v.get(v)); n++; } }
      for (const e of est.selAristas) { const E = m.e.get(e); if (E && !E.g) { pon(E); pon(m.v.get(E.a)); pon(m.v.get(E.b)); n++; } }
      if (n) { m.refrescarCapas(); limpiarSel(); pedir(); guardar(); }
      return n;
    }
  };
  function fusionarModelo(otro) {
    const d = otro.serializar(), mapa = new Map(); const nid = x => { if (!mapa.has(x)) mapa.set(x, m.id()); return mapa.get(x); };
    for (const g of d.grupos) m.grupos.set(nid(g[0]), { id: nid(g[0]), nombre: g[1] });
    const gid = m.id(); m.grupos.set(gid, { id: gid, nombre: 'Insertado' });
    const gm = g => g ? nid(g) : gid;
    const vmap = new Map(); for (const v of d.v) vmap.set(v[0], m.crearVert([v[1], v[2], v[3]], gm(v[4])));
    for (const e of d.e) { const id = m.arista(vmap.get(e[1]), vmap.get(e[2]), gm(e[3]), { s: e[4], c: e[5] }); }
    for (const f of d.f) m.cara(f[1].map(L => L.map(v => vmap.get(v))), gm(f[2]), { mat: f[3], matB: f[4], sg: f[5] });
    for (const mm of d.mats || []) if (!m.mats.some(x => x.id === mm.id)) { m.mats.push(mm); MAT.set(mm.id, mm); }
  }

  // ---------------- guardar / abrir ----------------
  let guardando = false;
  async function guardar() {
    if (!doc.id || guardando) return; guardando = true;
    try {
      const reg = { id: doc.id, nombre: doc.nombre, fecha: Date.now(), datos: m.clonarDatos(), cam: { eye: cam.eye, yaw: cam.yaw, pitch: cam.pitch, orto: cam.orto, alto: cam.altoOrto } };
      if (doc.comp) reg.comp = doc.comp;
      reg.mini = await miniatura();
      await Archivos.Almacen.guardar(reg);
    } catch (e) { console.error(e); }
    guardando = false;
  }
  addEventListener('pagehide', () => { guardar().then(() => { Eq.alSalir(doc.id, true); Nube.alSalir(doc.id); }); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { const id = doc.id; guardar().then(() => Nube.alSalir(id)); } });
  async function abrirNuevo(nombre, datos) {
    doc = { id: 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), nombre: nombre || 'Sin título' };
    m.limpiar(); if (datos) m.cargar(datos); registrarMatsModelo();
    liviano = false; if (vis) vis.liviano = false;
    pila.length = 0; rehacer.length = 0;
    cam.eye = [9, -12, 7]; cam.apuntar([0, 0, 1]); cam.orto = false;
    mostrarEditor(); if (datos) verTodo(); await guardar();
  }
  // Si Flexio se cierra mientras abre un modelo (memoria de la tableta), la próxima vez se ofrece el modo liviano
  const K_ABRIENDO = 'flexio-abriendo', K_LIVIANOS = 'flexio-livianos';
  let abriendo = false;
  const livianos = () => leerLS(K_LIVIANOS) || [];
  function ponerLiviano(id, si) { let L = livianos().filter(x => x !== id); if (si) L.push(id); try { localStorage.setItem(K_LIVIANOS, JSON.stringify(L.slice(-50))); } catch (e) {} }
  function mostrarCargando(t) { let el = $('cargando'); if (!el) { el = document.createElement('div'); el.id = 'cargando'; document.body.appendChild(el); } el.innerHTML = `<div class="carg-caja"><i class="carg-rueda"></i><span>${esc(t)}</span></div>`; el.classList.remove('oculto'); }
  function ocultarCargando() { const el = $('cargando'); if (el) el.classList.add('oculto'); }
  const espera = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
  async function abrir(id, forzarLiviano) {
    const reg = await Archivos.Almacen.leer(id); if (!reg) return;
    const kb = Math.round((reg.datos || '').length / 1024);
    liviano = forzarLiviano === undefined ? livianos().includes(id) : !!forzarLiviano;
    if (forzarLiviano !== undefined) ponerLiviano(id, liviano);
    mostrarCargando(kb > 1500 ? `Abriendo “${reg.nombre}” (${(kb / 1024).toFixed(1)} MB)…` : 'Abriendo…'); await espera();
    try { localStorage.setItem(K_ABRIENDO, JSON.stringify({ id, nombre: reg.nombre, t: Date.now() })); } catch (e) {}
    abriendo = true;
    doc = { id: reg.id, nombre: reg.nombre, comp: reg.comp };
    try { m.cargar(JSON.parse(reg.datos)); }
    catch (e) { console.error(e); abriendo = false; try { localStorage.removeItem(K_ABRIENDO); } catch (x) {} ocultarCargando(); return dialogo(`<h3>No se pudo abrir “${esc(reg.nombre)}”</h3><p>${esc(e.message || e)}</p><div class="fila"><button class="pri" id="dNo">Cerrar</button></div>`, () => { $('dNo').onclick = cerrarDlg; }); }
    if (vis) vis.liviano = liviano;
    registrarMatsModelo(); pila.length = 0; rehacer.length = 0;
    mostrarEditor();
    if (liviano) avisar('Modo liviano: sin aristas y menos resolución (Menú → Ver aristas para volver)');
    if (reg.cam) { cam.eye = reg.cam.eye; cam.yaw = reg.cam.yaw; cam.pitch = reg.cam.pitch; cam.orto = reg.cam.orto; cam.altoOrto = reg.cam.alto || 12; } else verTodo();
    pedir();
  }
  function mostrarEditor() {
    $('galeria').classList.add('oculto'); $('editor').classList.remove('oculto');
    $('bNombre').textContent = doc.nombre; limpiarSel(); salirContexto(); escenaActual = 0; pintarEscenas();
    tamano(); usar(nombreHerr === 'orbitar' || nombreHerr === 'desplazar' ? 'seleccionar' : (nombreHerr || 'seleccionar'), true); pintarBotones(); pintarMateriales();
    construido = -1; pedir();
    if (!R3.Tutorial.visto()) setTimeout(verTutorial, 450);
  }
  async function irGaleria() {
    $('editor').classList.add('oculto'); $('galeria').classList.remove('oculto');
    let L = []; try { L = await Archivos.Almacen.todos(); } catch (e) {}
    L.sort((a, b) => b.fecha - a.fecha);
    const g = $('gLista');
    pintarEjemplos();
    Eq.pintar(L);
    Nube.pintar(L);
    L = L.filter(r => !Eq.esRecibido(r));
    if (!L.length) { g.innerHTML = `<div class="gal-vacia">Todavía no tienes modelos.<br>Toca <b>Nuevo modelo</b> para empezar, abre un <b>ejemplo</b> de abajo o <b>Importa</b> un archivo de SketchUp o AutoCAD.</div>`; return; }
    g.innerHTML = L.map(r => `<div class="tarjeta"><button data-abrir="${r.id}" style="display:block;width:100%;text-align:left">${r.mini ? `<img class="mini" src="${r.mini}" alt="">` : '<span class="mini"></span>'}<div class="inf"><b>${esc(r.nombre)}</b><small>${new Date(r.fecha).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })}</small>${Eq.etiqueta(r)}${Nube.etiqueta(r)}</div></button><button class="mas" data-mas="${r.id}">⋯</button></div>`).join('');
    g.querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => Eq.abrir(b.dataset.abrir));
    g.querySelectorAll('[data-mas]').forEach(b => b.onclick = () => opcionesModelo(L.find(r => r.id === b.dataset.mas)));
  }
  function opcionesModelo(r) {
    dialogo(`<h3>${esc(r.nombre)}</h3><div class="opc"><button id="oAbrir">${icono('cubo')} Abrir</button><button id="oLiv">${icono('rayos')} Abrir en modo liviano</button>${Eq.itemsMenu(r)}${Nube.esMio(r) ? `<button id="oNube">${icono('nube')} Guardar en la nube ahora</button>` : ''}<button id="oDup">${icono('copiar')} Duplicar</button><button id="oExp">${icono('exportar')} Guardar copia (.r3d)</button><button id="oBorrar" style="color:#d64545">${icono('papelera')} Eliminar</button></div><div class="fila"><button id="dNo">Cerrar</button></div>`, () => {
      $('dNo').onclick = cerrarDlg; $('oAbrir').onclick = () => { cerrarDlg(); Eq.abrir(r.id); };
      $('oLiv').onclick = () => { cerrarDlg(); ponerLiviano(r.id, true); Eq.abrir(r.id); };
      Eq.enlazarMenu(r);
      if ($('oNube')) $('oNube').onclick = () => { cerrarDlg(); Nube.subirAhora(r.id); };
      $('oDup').onclick = async () => { cerrarDlg(); const c = Object.assign({}, r, { id: 'm' + Date.now().toString(36), nombre: r.nombre + ' (copia)', fecha: Date.now() }); delete c.comp; await Archivos.Almacen.guardar(c); irGaleria(); };
      $('oExp').onclick = async () => { cerrarDlg(); await Archivos.entregar(new Blob([JSON.stringify({ nombre: r.nombre, modelo: JSON.parse(r.datos) })], { type: 'application/json' }), r.nombre.replace(/\s+/g, '_') + '.r3d', avisar); };
      $('oBorrar').onclick = () => {
        if (Nube.estaEnNube(r.id)) return dialogo(`<h3>Eliminar “${esc(r.nombre)}”</h3><p>Este modelo también está en tu nube.</p><div class="opc"><button id="dEq">${icono('papelera')} Solo de este equipo <small>(lo recuperas desde ☁ Nube)</small></button><button id="dTodo" style="color:#d64545">${icono('papelera')} De este equipo y de la nube <small>(no se puede recuperar)</small></button></div><div class="fila"><button id="dNo">Cancelar</button></div>`, () => {
          $('dNo').onclick = cerrarDlg;
          $('dEq').onclick = async () => { await Archivos.Almacen.borrar(r.id); cerrarDlg(); irGaleria(); };
          $('dTodo').onclick = async () => { try { await Nube.alBorrar(r.id); } catch (e) { return avisar(e.red ? 'Necesitas internet para quitarlo de la nube' : 'No se pudo: ' + e.message); } await Eq.alBorrar(r); await Archivos.Almacen.borrar(r.id); cerrarDlg(); irGaleria(); };
        });
        dialogo(`<h3>¿Eliminar “${esc(r.nombre)}”?</h3><p>No se puede deshacer.</p><div class="fila"><button id="dNo">Cancelar</button><button class="peligro" id="dSi">Eliminar</button></div>`, () => { $('dNo').onclick = cerrarDlg; $('dSi').onclick = async () => { await Eq.alBorrar(r); await Archivos.Almacen.borrar(r.id); cerrarDlg(); irGaleria(); }; });
      };
    });
  }

  // =================================================================
  //  MODELOS COMPARTIDOS CON EL EQUIPO
  //  · El dueño elige personas de su equipo (cuenta RAIKI); ellas lo ven en "Compartidos conmigo"
  //    y pueden seguir modelándolo. Al salir del modelo se sube la última versión para todos.
  //  · Archivos en el depósito "flexio": <correo-dueño>/<modelo>/<versión>/modelo.json + mini.jpg
  //  · Si dos personas guardan a la vez, se avisa y se elige: quedarse con la propia o traer la otra.
  // =================================================================
  const Eq = (() => {
    const A = window.RaikiAuth, BK = 'flexio', K_FILAS = 'flexio-compartidos';
    const yo = () => ((A && A.sesion() || {}).email || '').toLowerCase();
    const leerLS = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    let filas = leerLS(K_FILAS) || [];      // filas de flexio_compartidos que veo
    let companeros = null;
    const corto = c => { const n = String(c || '').split('@')[0].replace(/[._-]+/g, ' ').trim(); return n ? n[0].toUpperCase() + n.slice(1) : c; };
    const hace = f => { const x = (Date.now() - new Date(f)) / 1000; if (x < 90) return 'hace un momento'; if (x < 3600) return 'hace ' + Math.round(x / 60) + ' min'; if (x < 86400) return 'hace ' + Math.round(x / 3600) + ' h'; return new Date(f).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }); };
    const huella = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + t.length.toString(36); };
    const idLocal = (dueno, modelo) => dueno === yo() ? modelo : 'c' + huella(dueno) + '_' + modelo;
    const fila = c => filas.find(f => f.dueno === c.dueno && f.modelo_id === c.modelo);
    const esRecibido = r => !!(r && r.comp && r.comp.dueno !== yo());

    async function refrescar() {
      if (!A || !A.sesion()) return;
      try { filas = (await A.tabla('flexio_compartidos?select=*&order=actualizado.desc')) || []; localStorage.setItem(K_FILAS, JSON.stringify(filas)); } catch (e) {}
    }
    async function cargarCompaneros() {
      try { companeros = (await A.rpc('flexio_companeros')) || []; } catch (e) { if (companeros === null) companeros = []; if (e.red) throw e; }
      return companeros;
    }

    // ---------- subir / bajar ----------
    const dataURLaBlob = u => fetch(u).then(r => r.blob());
    async function subirArchivos(dueno, modelo, v, r) {
      const base = `${dueno}/${modelo}/${v}/`;
      await A.subirArchivo(base + 'modelo.json', new Blob([JSON.stringify({ nombre: r.nombre, datos: r.datos, cam: r.cam || null })], { type: 'application/json' }), 'application/json', BK);
      if (r.mini) await A.subirArchivo(base + 'mini.jpg', await dataURLaBlob(r.mini), 'image/jpeg', BK);
    }
    const borrarVersion = (dueno, modelo, v) => v && A.borrarArchivos([`${dueno}/${modelo}/${v}/modelo.json`, `${dueno}/${modelo}/${v}/mini.jpg`], BK).catch(() => {});
    async function bajar(f) {
      const blob = await A.bajarArchivo(`${f.dueno}/${f.modelo_id}/${f.version}/modelo.json`, BK);
      const d = JSON.parse(await blob.text());
      let mini = null;
      try { const b = await A.bajarArchivo(`${f.dueno}/${f.modelo_id}/${f.version}/mini.jpg`, BK); mini = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }); } catch (e) {}
      const id = idLocal(f.dueno, f.modelo_id), previo = await Archivos.Almacen.leer(id);
      const reg = { id, nombre: f.nombre || d.nombre, fecha: Date.now(), datos: d.datos, cam: (previo && previo.cam) || d.cam, mini: mini || (previo && previo.mini) || null,
        comp: { dueno: f.dueno, modelo: f.modelo_id, version: f.version, hash: huella(d.datos) } };
      await Archivos.Almacen.guardar(reg);
      return reg;
    }

    // Publica la versión local de un modelo compartido. Devuelve true si quedó arriba.
    const subiendo = new Set();
    async function publicar(r, silencio) {
      const c = r.comp; if (!c || subiendo.has(r.id)) return false;
      const h = huella(r.datos); if (h === c.hash) return true;
      subiendo.add(r.id);
      try {
        const v = Date.now().toString(36);
        await subirArchivos(c.dueno, c.modelo, v, r);
        let res = await A.rpc('flexio_publicar', { p_dueno: c.dueno, p_modelo: c.modelo, p_nombre: c.dueno === yo() ? r.nombre : '', p_version: v, p_base: c.version, p_forzar: false });
        if (res && res.conflicto) {
          if (silencio) { borrarVersion(c.dueno, c.modelo, v); return false; }
          const eleccion = await preguntarConflicto(r, res);
          if (eleccion === 'mia') res = await A.rpc('flexio_publicar', { p_dueno: c.dueno, p_modelo: c.modelo, p_nombre: '', p_version: v, p_base: null, p_forzar: true });
          else {
            borrarVersion(c.dueno, c.modelo, v);
            if (eleccion === 'copia') { const cp = Object.assign({}, r, { id: 'm' + Date.now().toString(36), nombre: r.nombre + ' (mi versión)', fecha: Date.now() }); delete cp.comp; await Archivos.Almacen.guardar(cp); }
            await refrescar(); const f = fila(c); if (f) await bajar(f);
            avisar(eleccion === 'copia' ? 'Tu versión quedó como copia; abriste la última del equipo' : 'Tienes la última versión del equipo');
            return false;
          }
        }
        if (res && res.error) { borrarVersion(c.dueno, c.modelo, v); if (!silencio) avisar(res.error === 'no_compartido' ? 'Este modelo ya no está compartido' : 'Ya no tienes acceso a este modelo'); return false; }
        const anterior = c.version;
        r.comp = Object.assign({}, c, { version: v, hash: h });
        const actual = await Archivos.Almacen.leer(r.id);
        if (actual) { actual.comp = r.comp; await Archivos.Almacen.guardar(actual); }
        if (doc.id === r.id) doc.comp = r.comp;
        if (anterior && anterior !== v) borrarVersion(c.dueno, c.modelo, anterior);
        await refrescar();
        return true;
      } finally { subiendo.delete(r.id); }
    }
    function preguntarConflicto(r, res) {
      return new Promise(ok => dialogo(`<h3>Hay una versión más nueva</h3>
        <p><b>${esc(corto(res.editado_por))}</b> guardó cambios en “${esc(r.nombre)}” ${esc(hace(res.actualizado))}, mientras tú también lo modificabas.</p>
        <div class="opc"><button id="cTraer">${icono('importar')} Traer su versión (pierdo mis cambios)</button>
        <button id="cCopia">${icono('copiar')} Traer su versión y guardar la mía como copia</button>
        <button id="cMia">${icono('exportar')} Quedarme con la mía (reemplaza la suya)</button></div>`, () => {
        $('cTraer').onclick = () => { cerrarDlg(); ok('suya'); };
        $('cCopia').onclick = () => { cerrarDlg(); ok('copia'); };
        $('cMia').onclick = () => { cerrarDlg(); ok('mia'); };
      }));
    }

    // Al salir del editor: si es compartido y cambió, se sube para el equipo
    async function alSalir(id, silencio) {
      if (!id) return;
      const r = await Archivos.Almacen.leer(id); if (!r || !r.comp) return;
      if (huella(r.datos) === r.comp.hash) return;
      try { if (await publicar(r, silencio)) { if (!silencio) avisar('Tu equipo ya ve la última versión'); irGaleriaSiVisible(); } }
      catch (e) { if (!silencio) avisar(e.red ? 'Sin internet: se compartirá al reconectar' : 'No se pudo subir para tu equipo'); if (!e.red) console.error(e); }
    }
    function irGaleriaSiVisible() { if (!$('galeria').classList.contains('oculto')) irGaleria(); }
    // Lo que se modeló sin internet se sube solo al volver la señal (o al abrir Flexio con internet)
    let alDia = false;
    async function ponerAlDia() {
      if (alDia || !navigator.onLine || !A || !A.sesion()) return; alDia = true; let n = 0;
      try { for (const r of await Archivos.Almacen.todos()) if (r.comp && huella(r.datos) !== r.comp.hash && !(doc && r.id === doc.id)) { if (await publicar(r, true)) n++; } }
      catch (e) {} finally { alDia = false; }
      if (n) { avisar(n === 1 ? 'Tu equipo ya ve la última versión' : `Se compartieron ${n} modelos con tu equipo`); irGaleriaSiVisible(); }
    }
    addEventListener('online', () => setTimeout(ponerAlDia, 1500));
    document.addEventListener('raiki-listo', () => setTimeout(ponerAlDia, 4000), { once: true });

    // Abrir: antes trae la versión del equipo si hay una más nueva
    async function abrirModelo(id) {
      const r = await Archivos.Almacen.leer(id);
      if (r && r.comp) {
        await refrescar();
        const f = fila(r.comp);
        if (!f && esRecibido(r)) { avisar('Este modelo ya no está compartido contigo; queda tu copia'); }
        else if (f && f.version !== r.comp.version) {
          const cambiosMios = huella(r.datos) !== r.comp.hash;
          if (!cambiosMios) { try { avisar('Trayendo la última versión…'); await bajar(f); } catch (e) { avisar('Sin internet: abres la última que tenías'); } }
          else { try { await publicar(r); } catch (e) {} }
        }
      }
      return abrir(id);
    }
    async function abrirRecibido(dueno, modelo) {
      const f = filas.find(x => x.dueno === dueno && x.modelo_id === modelo); if (!f) return;
      const id = idLocal(dueno, modelo), local = await Archivos.Almacen.leer(id);
      if (local) return abrirModelo(id);
      try { avisar('Descargando el modelo…'); await bajar(f); return abrir(id); }
      catch (e) { avisar(e.red ? 'Necesitas internet para traer este modelo' : 'No se pudo descargar: ' + e.message); }
    }

    // ---------- compartir (dueño) ----------
    async function compartirCon(r) {
      if (!A || !A.sesion()) return avisar('Entra con tu cuenta RAIKI para compartir');
      if (esRecibido(r)) return avisar('Solo quien creó el modelo elige con quién compartirlo');
      let lista;
      try { avisar('Buscando a tu equipo…'); lista = await cargarCompaneros(); await refrescar(); }
      catch (e) { return avisar('Necesitas internet para compartir'); }
      const actual = r.comp ? fila(r.comp) : null, marcados = new Set(actual ? actual.para : []);
      const otros = [...marcados].filter(x => !lista.includes(x));
      const todos = lista.concat(otros);
      dialogo(`<h3>Compartir “${esc(r.nombre)}”</h3>
        <p>Las personas que elijas lo verán en <b>Compartidos conmigo</b> y podrán seguir modelándolo. Cada vez que alguien sale del modelo, los demás reciben la última versión.</p>
        ${todos.length ? `<div class="eq-lista">${todos.map(c => `<label class="eq-per"><input type="checkbox" data-c="${esc(c)}" ${marcados.has(c) ? 'checked' : ''}><span class="eq-av">${esc(corto(c)[0] || '?')}</span><span><b>${esc(corto(c))}</b><small>${esc(c)}</small></span></label>`).join('')}</div>`
          : '<p class="nota">Aún no hay más personas en tu equipo.</p>'}
        <label class="eq-otro">Agregar por correo<input type="email" id="eqMail" placeholder="correo@ejemplo.com" autocomplete="off"></label>
        <p class="nota">Cualquier persona con cuenta RAIKI (la misma de OXEN PRO, Kivo o Flexio). Escribe su correo si no aparece arriba.</p>
        <div class="fila">${actual ? '<button id="eqQuitar" class="peligro-txt">Dejar de compartir</button><span style="flex:1"></span>' : ''}<button id="dNo">Cancelar</button><button class="pri" id="dSi">${actual ? 'Guardar' : 'Compartir'}</button></div>`, () => {
        $('dNo').onclick = cerrarDlg;
        if (actual) $('eqQuitar').onclick = async () => { cerrarDlg(); await dejar(r); };
        $('dSi').onclick = async () => {
          const para = [...document.querySelectorAll('.eq-lista input:checked')].map(x => x.dataset.c);
          const extra = ($('eqMail').value || '').trim().toLowerCase();
          if (extra) { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(extra)) return avisar('Revisa el correo'); if (!para.includes(extra)) para.push(extra); }
          if (!para.length) return avisar('Elige al menos una persona');
          cerrarDlg(); avisar('Compartiendo…');
          const modelo = (r.comp && r.comp.modelo) || r.id, v = Date.now().toString(36);
          const hayCambios = !r.comp || huella(r.datos) !== r.comp.hash;
          try {
            if (hayCambios) await subirArchivos(yo(), modelo, v, r);
            const res = await A.rpc('flexio_compartir', { p_modelo: modelo, p_nombre: r.nombre, p_version: hayCambios ? v : r.comp.version, p_para: para });
            if (hayCambios && r.comp && r.comp.version && r.comp.version !== v) borrarVersion(yo(), modelo, r.comp.version);
            const comp = { dueno: yo(), modelo, version: res.version, hash: huella(r.datos) };
            const act = await Archivos.Almacen.leer(r.id) || r; act.comp = comp; await Archivos.Almacen.guardar(act);
            if (doc.id === r.id) doc.comp = comp;
            await refrescar(); irGaleriaSiVisible();
            avisar('Compartido con ' + res.para.map(corto).join(', '));
          } catch (e) {
            const m = String(e.message || '');
            if (hayCambios && !e.red) borrarVersion(yo(), modelo, v);
            if (m.includes('sin_cuenta')) dialogo(`<h3>No se pudo compartir</h3><p><b>${esc(m.split(':')[1] || 'Ese correo')}</b> no tiene cuenta RAIKI. Créale una en el panel de clientes (o que entre a OXEN PRO, Kivo o Flexio) y vuelve a compartir.</p><div class="fila"><button class="pri" id="dNo">Entendido</button></div>`, () => { $('dNo').onclick = cerrarDlg; });
            else if (m.includes('no_es_del_equipo')) avisar((m.split(':')[1] || 'Ese correo') + ' no está en tu equipo');
            else if (m.includes('sin_personas')) avisar('Elige al menos una persona');
            else avisar(e.red ? 'Necesitas internet para compartir' : 'No se pudo compartir: ' + m);
          }
        };
      });
    }
    async function dejar(r) {
      try {
        await A.rpc('flexio_dejar', { p_modelo: r.comp.modelo });
        const f = fila(r.comp); if (f) borrarVersion(f.dueno, f.modelo_id, f.version);
        const act = await Archivos.Almacen.leer(r.id); if (act) { delete act.comp; await Archivos.Almacen.guardar(act); }
        if (doc.id === r.id) doc.comp = undefined;
        await refrescar(); irGaleriaSiVisible(); avisar('Ya no está compartido');
      } catch (e) { avisar(e.red ? 'Necesitas internet' : 'No se pudo: ' + e.message); }
    }
    async function alBorrar(r) {
      if (!r.comp) return;
      try { if (esRecibido(r)) await A.rpc('flexio_salir', { p_dueno: r.comp.dueno, p_modelo: r.comp.modelo }); else await dejar(r); } catch (e) {}
    }

    // ---------- galería ----------
    function etiqueta(r) {
      if (!r.comp) return '';
      const f = fila(r.comp); if (!f) return '';
      const nuevo = f.version !== r.comp.version ? '<i class="eq-nuevo">Nueva versión</i>' : '';
      return `<span class="eq-tag">${icono('equipo')} ${esRecibido(r) ? 'De ' + esc(corto(f.dueno)) : 'Con ' + esc(f.para.map(corto).join(', '))}</span>${nuevo}`;
    }
    function itemsMenu(r) {
      if (esRecibido(r)) return '';
      return `<button id="oComp">${icono('equipo')} ${r.comp ? 'Compartir con… (cambiar personas)' : 'Compartir con…'}</button>`;
    }
    function enlazarMenu(r) { const b = $('oComp'); if (b) b.onclick = () => { cerrarDlg(); compartirCon(r); }; }
    async function pintar(locales) {
      const caja = $('gComp'), tit = $('gCompTit'); if (!caja) return;
      const dibujar = () => {
        const mios = yo(), recibidas = filas.filter(f => f.dueno !== mios);
        tit.classList.toggle('oculto', !recibidas.length); caja.classList.toggle('oculto', !recibidas.length);
        caja.innerHTML = recibidas.map(f => {
          const loc = locales.find(r => r.id === idLocal(f.dueno, f.modelo_id));
          const nuevo = !loc || loc.comp.version !== f.version;
          return `<div class="tarjeta"><button data-rec="${esc(f.dueno)}|${esc(f.modelo_id)}" style="display:block;width:100%;text-align:left">${loc && loc.mini ? `<img class="mini" src="${loc.mini}" alt="">` : `<span class="mini eq-mini">${icono('cubo')}</span>`}<div class="inf"><b>${esc(f.nombre)}</b><small>De ${esc(corto(f.dueno))} · ${f.editado_por && f.editado_por !== f.dueno ? 'editado por ' + esc(corto(f.editado_por)) + ' ' : ''}${esc(hace(f.actualizado))}</small>${nuevo ? `<i class="eq-nuevo">${loc ? 'Nueva versión' : 'Nuevo'}</i>` : ''}</div></button>${loc ? `<button class="mas" data-mas-rec="${esc(loc.id)}">⋯</button>` : ''}</div>`;
        }).join('');
        caja.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => { const [d, mo] = b.dataset.rec.split('|'); abrirRecibido(d, mo); });
        caja.querySelectorAll('[data-mas-rec]').forEach(b => b.onclick = () => opcionesModelo(locales.find(r => r.id === b.dataset.masRec)));
      };
      dibujar();
      const antes = JSON.stringify(filas); await refrescar();
      if (JSON.stringify(filas) !== antes && !$('galeria').classList.contains('oculto')) irGaleria();
    }
    return { pintar, etiqueta, itemsMenu, enlazarMenu, compartirCon, alSalir, alBorrar, abrir: abrirModelo, esRecibido, refrescar };
  })();

  // =================================================================
  //  NUBE: respaldo privado de cada cuenta RAIKI
  //  · Al salir de un modelo se sube su última versión (por detrás, sin esperar).
  //  · Al abrir la galería se sube lo que falte o haya cambiado (también lo modelado sin internet).
  //  · En la galería, "En la nube" muestra los modelos que no están en este equipo: un toque los trae.
  //  · Archivos en el depósito "respaldos": <correo>/flexio/<modelo>/<versión>/modelo.json + mini.jpg
  // =================================================================
  const Nube = (() => {
    const A = window.RaikiAuth, B = 'respaldos', K = 'flexio-nube', KH = 'flexio-nube-hash';
    const yo = () => ((A && A.sesion() || {}).email || '').toLowerCase();
    const leerLS = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
    let filas = leerLS(K) || [], hashes = leerLS(KH) || {}, sinServidor = false;
    const guardarLS = () => { try { localStorage.setItem(K, JSON.stringify(filas)); localStorage.setItem(KH, JSON.stringify(hashes)); } catch (e) {} };
    const huella = t => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + t.length.toString(36); };
    const firma = r => huella((r.nombre || '') + '|' + (r.datos || ''));
    const mias = () => filas.filter(f => f.dueno === yo());
    const fila = id => mias().find(f => f.modelo_id === id);
    const esMio = r => r && (!r.comp || r.comp.dueno === yo());
    const pendiente = r => esMio(r) && hashes[yo() + '|' + r.id] !== firma(r);
    const carpeta = (f, v) => `${f.dueno}/flexio/${f.modelo_id}/${v || f.version}/`;
    const activa = () => !!(A && A.sesion()) && !sinServidor;

    async function refrescar() {
      if (!A || !A.sesion()) return false;
      try { filas = (await A.tabla('flexio_respaldos?select=*&order=actualizado.desc')) || []; sinServidor = false; guardarLS(); return true; }
      catch (e) { if (e.status === 404 || /flexio_respaldos/.test(e.message || '')) sinServidor = true; return false; }
    }
    const dataURLaBlob = u => fetch(u).then(r => r.blob());
    async function subir(id) {
      const r = await Archivos.Almacen.leer(id); if (!r || !esMio(r)) return;
      const dueno = yo(), v = Date.now().toString(36), previo = fila(id), base = carpeta({ dueno, modelo_id: id }, v);
      const json = new Blob([JSON.stringify({ nombre: r.nombre, datos: r.datos, cam: r.cam || null })], { type: 'application/json' });
      await A.subirArchivo(base + 'modelo.json', json, 'application/json', B); let bytes = json.size;
      if (r.mini) { const b = await dataURLaBlob(r.mini); await A.subirArchivo(base + 'mini.jpg', b, 'image/jpeg', B); bytes += b.size; }
      const nueva = await A.tabla('flexio_respaldos?on_conflict=dueno,modelo_id', 'POST',
        { dueno, modelo_id: id, nombre: r.nombre, version: v, bytes, actualizado: new Date(Math.max(Date.now(), r.fecha || 0)).toISOString() }, 'resolution=merge-duplicates');
      if (previo && previo.version !== v) A.borrarArchivos([carpeta(previo) + 'modelo.json', carpeta(previo) + 'mini.jpg'], B).catch(() => {});
      filas = filas.filter(f => !(f.modelo_id === id && f.dueno === dueno)).concat(nueva && nueva[0] ? nueva[0] : []);
      hashes[dueno + '|' + id] = firma(r); guardarLS();
    }
    const cola = new Set(); let corriendo = false, subidos = 0;
    function encolar(id) { if (!id) return; cola.add(id); correr(); }
    async function correr() {
      if (corriendo || !activa() || !navigator.onLine) return; corriendo = true;
      try {
        while (cola.size) {
          const id = cola.values().next().value;
          try { await subir(id); cola.delete(id); subidos++; }
          catch (e) { if (e.red) break; if (e.status === 404) { sinServidor = true; break; } console.error(e); cola.delete(id); }
        }
      } finally { corriendo = false; if (subidos && !$('galeria').classList.contains('oculto')) pintarEtiquetas(); }
    }
    async function ponerAlDia() {
      if (!A || !A.sesion() || !navigator.onLine) return;
      await refrescar(); if (sinServidor) return;
      let L = []; try { L = await Archivos.Almacen.todos(); } catch (e) {}
      for (const r of L) if (pendiente(r)) cola.add(r.id);
      correr();
    }
    addEventListener('online', () => setTimeout(ponerAlDia, 2000));
    document.addEventListener('raiki-listo', () => setTimeout(ponerAlDia, 5000), { once: true });

    async function descargar(f) {
      const blob = await A.bajarArchivo(carpeta(f) + 'modelo.json', B), d = JSON.parse(await blob.text());
      let mini = null;
      try { const b = await A.bajarArchivo(carpeta(f) + 'mini.jpg', B); mini = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); }); } catch (e) {}
      const reg = { id: f.modelo_id, nombre: f.nombre || d.nombre, fecha: Date.parse(f.actualizado) || Date.now(), datos: d.datos, cam: d.cam, mini };
      await Archivos.Almacen.guardar(reg); hashes[yo() + '|' + reg.id] = firma(reg); guardarLS();
      return reg;
    }
    async function quitar(f) {
      await A.tabla('flexio_respaldos?dueno=eq.' + encodeURIComponent(f.dueno) + '&modelo_id=eq.' + encodeURIComponent(f.modelo_id), 'DELETE');
      A.borrarArchivos([carpeta(f) + 'modelo.json', carpeta(f) + 'mini.jpg'], B).catch(() => {});
      filas = filas.filter(x => x !== f); delete hashes[f.dueno + '|' + f.modelo_id]; guardarLS();
    }

    // ---------- galería ----------
    const minis = new Map();
    function etiqueta(r) {
      if (!esMio(r) || !fila(r.id)) return '';
      return `<span class="eq-tag nube-tag">${icono('nube')} ${pendiente(r) ? 'Nube: por subir cambios' : 'En la nube'}</span>`;
    }
    function pintarEtiquetas() { if (!$('galeria').classList.contains('oculto')) irGaleria(); }
    async function pintar(locales) {
      const ids = new Set(locales.map(r => r.id));
      const dibujar = () => {
        const sec = $('gNube'), tit = $('gNubeTit'); if (!sec) return;
        const faltan = mias().filter(f => !ids.has(f.modelo_id));
        tit.classList.toggle('oculto', !faltan.length); sec.classList.toggle('oculto', !faltan.length);
        sec.innerHTML = faltan.map(f => `<div class="tarjeta"><button data-nube="${esc(f.modelo_id)}" style="display:block;width:100%;text-align:left">${minis.get(f.modelo_id) ? `<img class="mini" src="${minis.get(f.modelo_id)}" alt="">` : `<span class="mini eq-mini">${icono('nube')}</span>`}<div class="inf"><b>${esc(f.nombre || 'Modelo')}</b><small>En la nube · ${new Date(f.actualizado).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })}</small><i class="eq-nuevo">Tocar para traer</i></div></button></div>`).join('');
        sec.querySelectorAll('[data-nube]').forEach(b => b.onclick = () => traerYAbrir(b.dataset.nube));
        for (const f of faltan) if (!minis.has(f.modelo_id)) { minis.set(f.modelo_id, ''); A.bajarArchivo(carpeta(f) + 'mini.jpg', B).then(b => { minis.set(f.modelo_id, URL.createObjectURL(b)); dibujar(); }).catch(() => {}); }
      };
      dibujar();
      if (!A || !A.sesion() || !navigator.onLine) return;
      const antes = JSON.stringify(filas); await refrescar(); if (sinServidor) return;
      if (JSON.stringify(filas) !== antes) dibujar();
      let n = 0; for (const r of locales) if (pendiente(r)) { cola.add(r.id); n++; }
      if (n) correr();
    }
    async function traerYAbrir(id) {
      const f = fila(id); if (!f) return;
      try { avisar('Trayendo de la nube…'); await descargar(f); await abrir(id); }
      catch (e) { avisar(e.red ? 'Necesitas internet para traerlo de la nube' : 'No se pudo traer: ' + e.message); }
    }

    // ---------- pantalla ☁ ----------
    async function pantalla() {
      if (!A || !A.sesion()) return avisar('Entra con tu cuenta RAIKI para usar la nube');
      dialogo('<h3>' + (window.EN_ARKIPRO ? 'Tu nube' : 'Nube de Flexio') + '</h3><p class="nota">Revisando tu nube…</p>');
      const ok = await refrescar();
      let L = []; try { L = await Archivos.Almacen.todos(); } catch (e) {}
      const locales = new Map(L.map(r => [r.id, r]));
      const mios = L.filter(esMio), pend = mios.filter(pendiente);
      const nube = mias();
      const estado = sinServidor ? '<p class="nota" style="color:#d64545">La nube todavía no está activada en el servidor.</p>'
        : !ok && !navigator.onLine ? '<p class="nota">Sin internet: se mostrará lo último que se vio. Lo que modeles se sube solo al volver la señal.</p>'
        : `<p class="nota">${nube.length} ${nube.length === 1 ? 'modelo' : 'modelos'} en tu nube · ${pend.length ? pend.length + ' por subir' : 'todo al día'} · cuenta ${esc(yo())}</p>`;
      dialogo(`<h3>${window.EN_ARKIPRO ? 'Tu nube' : 'Nube de Flexio'}</h3>
        <p>Cada modelo tuyo se guarda en tu cuenta RAIKI al salir de él. Así lo recuperas en otra tableta o si se borra la app.</p>
        ${estado}
        <div class="nube-lista">${nube.map(f => `<div class="nube-fila"><span><b>${esc(f.nombre || 'Modelo')}</b><small>${new Date(f.actualizado).toLocaleString('es-PE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${locales.has(f.modelo_id) ? ' · también en este equipo' : ''}</small></span>
          <button data-ab="${esc(f.modelo_id)}">${locales.has(f.modelo_id) ? 'Abrir' : 'Traer'}</button><button class="ib" data-qu="${esc(f.modelo_id)}" title="Quitar de la nube">${icono('papelera')}</button></div>`).join('') || '<p class="nota">Todavía no hay modelos en tu nube.</p>'}</div>
        <div class="fila"><button id="dNo">Cerrar</button>${!sinServidor ? `<button class="pri" id="nSubir">Subir ${pend.length ? 'pendientes (' + pend.length + ')' : 'todo'} ahora</button>` : ''}</div>`, () => {
        $('dNo').onclick = cerrarDlg;
        const bS = $('nSubir'); if (bS) bS.onclick = async () => {
          if (!navigator.onLine) return avisar('Sin internet: se subirá solo al volver la señal');
          const lista = pend.length ? pend : mios; lista.forEach(r => cola.add(r.id)); subidos = 0;
          bS.disabled = true; bS.textContent = 'Subiendo…'; await correr();
          avisar(cola.size ? 'Quedaron modelos por subir; se intentará otra vez' : 'Listo: tu nube está al día'); pantalla();
        };
        document.querySelectorAll('#dlgCaja [data-ab]').forEach(b => b.onclick = async () => { const id = b.dataset.ab; cerrarDlg(); if (locales.has(id)) Eq.abrir(id); else traerYAbrir(id); });
        document.querySelectorAll('#dlgCaja [data-qu]').forEach(b => b.onclick = () => {
          const f = fila(b.dataset.qu); if (!f) return;
          dialogo(`<h3>¿Quitar “${esc(f.nombre)}” de la nube?</h3><p>${locales.has(f.modelo_id) ? 'Sigue en este equipo.' : 'No está en este equipo: se perderá.'}</p><div class="fila"><button id="dNo">Cancelar</button><button class="peligro" id="dSi">Quitar</button></div>`, () => {
            $('dNo').onclick = pantalla; $('dSi').onclick = async () => { try { await quitar(f); avisar('Quitado de la nube'); } catch (e) { avisar(e.red ? 'Necesitas internet' : 'No se pudo: ' + e.message); } pantalla(); irGaleriaSiVisible2(); };
          });
        });
      });
    }
    function irGaleriaSiVisible2() { if (!$('galeria').classList.contains('oculto')) irGaleria(); }

    // ---------- ganchos ----------
    function alSalir(id) { Archivos.Almacen.leer(id).then(r => { if (r && pendiente(r) && activa()) encolar(id); }).catch(() => {}); }
    async function subirAhora(id) {
      if (!A || !A.sesion()) return avisar('Entra con tu cuenta RAIKI');
      if (!navigator.onLine) return avisar('Sin internet: se subirá solo al volver la señal');
      try { avisar('Subiendo a la nube…'); await subir(id); avisar('Guardado en la nube'); irGaleriaSiVisible2(); }
      catch (e) { avisar(e.status === 404 ? 'La nube todavía no está activada en el servidor' : e.red ? 'Sin internet' : 'No se pudo: ' + e.message); }
    }
    const estaEnNube = id => !!fila(id);
    async function alBorrar(id) { const f = fila(id); if (f) await quitar(f); }
    return { pintar, etiqueta, pantalla, alSalir, subirAhora, estaEnNube, alBorrar, esMio };
  })();
  $('gNuevo').innerHTML = icono('mas') + 'Nuevo modelo'; $('gImportar').innerHTML = icono('importar') + 'Importar'; $('gTutorial').innerHTML = icono('ayuda') + 'Tutorial';
  $('gCuenta').innerHTML = icono('cuenta'); $('gAjustes').innerHTML = icono('ajustes'); $('gNubeBtn').innerHTML = icono('nube') + 'Nube'; $('gNubeBtn').onclick = () => Nube.pantalla();
  $('gNuevo').onclick = () => abrirNuevo('Modelo ' + new Date().toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }), null);

  // ---------------- ejemplos ----------------
  const ILUS = {
    casa: '<path d="M20 62 60 82l40-20V40L60 20 20 40z" fill="#fff"/><path d="M20 40l40 20 40-20M60 60v22" /><path d="M14 40 60 14l46 26-46 26z" fill="#c7714a" opacity=".85"/><path d="M60 66v16l-8-4V62z" fill="#a0784f"/><path d="M78 58l12-6v10l-12 6z" fill="#9fd0e8"/>',
    mesa: '<path d="M22 50 60 32l38 18-38 18z" fill="#c69a6b"/><path d="M22 50v4l38 18 38-18v-4" fill="#a87d52"/><path d="M28 56v22M92 56v22M60 72v18" stroke-width="3"/><path d="M14 66l12-6 12 6-12 6z" fill="#5b5f63"/><path d="M14 66V48l4-2v18" fill="#5b5f63"/><path d="M84 30l12-6 12 6-12 6z" fill="#5b5f63"/>',
    escalera: '<path d="M20 82h14V72h14V62h14V52h14V42h14V32h12v50z" fill="#d6d6d2"/><path d="M20 82h14V72h14V62h14V52h14V42h14V32h12"/>',
    plano: '<path d="M18 22h84v58H18z" fill="#f0e8dc"/><path d="M18 22h84v58H18zM22 26h76v50H22z" fill="none"/><path d="M58 26v20M58 58v18" stroke-width="4"/><path d="M60 46a10 10 0 0 1 10 10" stroke-dasharray="2 2"/>'
  };
  function pintarEjemplos() {
    const c = $('gEjemplos'); if (!c || !R3.Ejemplos) return;
    c.innerHTML = R3.Ejemplos.lista.map(e => `<button class="tarjeta ejemplo" data-ej="${e.id}"><svg class="mini" viewBox="0 0 120 96" fill="none" stroke="#18191b" stroke-width="1.6" stroke-linejoin="round">${ILUS[e.id] || ''}</svg><div class="inf"><b>${esc(e.nombre)}</b><small>${esc(e.desc)}</small></div></button>`).join('');
    c.querySelectorAll('[data-ej]').forEach(b => b.onclick = () => abrirEjemplo(b.dataset.ej));
  }
  async function abrirEjemplo(id) {
    const e = R3.Ejemplos.lista.find(x => x.id === id); if (!e) return;
    await abrirNuevo(e.nombre + ' (ejemplo)', null);
    try { e.construir(m); } catch (err) { console.error(err); }
    m.todoSucio = true; m.cambio++; registrarMatsModelo();
    cam.orto = false; vista('iso'); estVer++; pedir();
    avisar(e.id === 'plano' ? 'Elige Empujar / tirar y sube los muros' : 'Ejemplo abierto: gíralo y explóralo');
    if (e.id === 'plano') usar('empujar');
    await guardar();
  }

  // ---------------- tutorial ----------------
  const GESTOS = `<div class="tuto-gestos">
    <div><b>${icono('lapiz')} Con lápiz</b><span>El lápiz dibuja</span><span>2 dedos: girar y zoom</span><span>1 dedo desplaza</span></div>
    <div><b><svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V12m0-1a1.5 1.5 0 0 1 3 0v3.5a6 6 0 0 1-6 6h-.6a5 5 0 0 1-4-2L5 15.5a1.5 1.5 0 0 1 2.3-1.9L9 15"/></svg> Sin lápiz</b><span>1 dedo dibuja</span><span>2 dedos: girar y zoom</span><span>3 dedos desplazan</span></div>
  </div><p class="tuto-mini">Toque con 2 dedos = deshacer · con 3 dedos = rehacer</p>`;
  function verTutorial() {
    if ($('editor').classList.contains('oculto')) { abrirEjemplo('casa').then(() => setTimeout(verTutorial, 300)); return; }
    cerrarDlg(); usar('seleccionar', true);
    R3.Tutorial.iniciar([
      { tit: 'Bienvenido a Flexio', ilus: '<img src="marca.svg" alt="" style="height:46px">', txt: 'En unos pasos aprendes lo básico para modelar. Puedes volver a verlo cuando quieras en <b>Menú → Tutorial</b>.' },
      { sel: '#herramientas', tit: 'Tus herramientas', txt: 'Toca una y aparece su <b>nombre y cómo se usa</b>. La que está activa se pinta de <b style="color:#6666ff">morado</b> y lleva una <b>línea al costado</b>.' },
      { tit: 'Mover la vista', ilus: GESTOS, txt: '' },
      { sel: '#herramientas [data-h="orbitar"]', antes: () => { const b = document.querySelector('#herramientas [data-h="orbitar"]'); if (b) b.scrollIntoView({ block: 'nearest' }); }, tit: 'Órbita', txt: 'Si prefieres no usar gestos: con <b>Órbita</b> arrastras y la vista <b>gira alrededor del modelo</b>, como si caminaras a su alrededor. La <b>mano</b> de abajo mueve la vista sin girarla.' },
      { sel: '#herramientas [data-h="rectangulo"]', antes: () => { const b = document.querySelector('#herramientas [data-h="rectangulo"]'); if (b) b.scrollIntoView({ block: 'nearest' }); }, tit: 'Dibuja en el suelo', txt: 'Elige <b>Rectángulo</b>, toca una esquina y luego la opuesta. Toda figura cerrada forma una <b>cara</b>.' },
      { sel: '#herramientas [data-h="empujar"]', antes: () => { const b = document.querySelector('#herramientas [data-h="empujar"]'); if (b) b.scrollIntoView({ block: 'nearest' }); }, tit: 'Dale volumen', txt: 'Con <b>Empujar / tirar</b> toca una cara y súbela. Así levantas muros, losas y muebles. Si empujas un rectángulo dibujado en un muro hasta el otro lado, <b>el vano se abre solo</b>.' },
      { sel: '#vcb', tit: 'Medidas exactas', txt: 'Mientras dibujas, toca esta caja y escribe la medida: <b>2.5</b> (metros), <b>250cm</b>, o <b>3;4</b> para un rectángulo de 3 × 4.' },
      { sel: '.barra-sup .grupo:last-child', tit: 'Vistas y materiales', txt: 'Cambia a planta, frente o isométrica; mira a través con <b>Rayos X</b>; <b>Ver todo</b> encuadra el modelo; y <b>Materiales</b> para pintar con colores y texturas.' },
      { sel: '#biblio', tit: 'Ventanas, puertas y vanos', txt: 'En esta barra eliges una <b>ventana, puerta o vano</b>, le pones <b>ancho, alto y alféizar</b> y tocas el muro: se corta solo y se adapta a su espesor. También guardas aquí <b>tus propios modelos</b> (inodoros, muebles…) o los importas de SketchUp.' },
      { sel: '#bMenu', tit: 'Abre tus archivos', txt: 'En <b>Menú → Importar</b> abres modelos de <b>SketchUp (.skp)</b> y planos de <b>AutoCAD (.dwg / .dxf)</b>. El plano llega al suelo, listo para levantar los muros.' },
      { tit: '¡Listo para modelar!', txt: 'En la galería tienes <b>modelos de ejemplo</b> (casa, comedor, escalera y un plano para levantar). Ábrelos, gíralos y cámbialos sin miedo: siempre puedes deshacer.', fin: '¡Empezar!' }
    ]);
  }
  $('gTutorial').onclick = () => verTutorial();
  $('gImportar').onclick = () => elegirArchivo(true);
  $('gCuenta').onclick = () => window.RaikiAcceso && RaikiAcceso.verCuenta();
  $('gAjustes').onclick = dlgAjustes;
  for (const [id, ic] of [['bAtras', 'atras'], ['bDeshacer', 'deshacer'], ['bRehacer', 'rehacer'], ['bVistas', 'vistas'], ['bCortes', 'corte'], ['bRayos', 'rayos'], ['bExt', 'extension'], ['bMat', 'materiales'], ['bMenu', 'menu']]) $(id).innerHTML = icono(ic);

  // ---------------- actualizaciones (app de Android) ----------------
  const N = () => ES_APP && Capacitor.Plugins && Capacitor.Plugins.RaikiNative;
  async function buscarActualizacion(visible) {
    try {
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw 0; const v = await r.json();
      const n = N();
      if (n) {
        const inf = await n.info(); const inst = inf.version || '';
        if (v.apk && cmpVer(v.apk, inst) > 0) {
          return dialogo(`<h3>Nueva versión ${esc(v.apk)}</h3><p>Se descarga dentro de la app y Android te pedirá confirmar «Actualizar». Tus modelos se conservan.</p><div class="fila"><button id="dNo">Luego</button><button class="pri" id="dSi">Actualizar</button></div>`, () => {
            $('dNo').onclick = cerrarDlg;
            $('dSi').onclick = async () => { cerrarDlg(); await guardar(); let h; try { h = await n.addListener('updProgress', d => avisar('Descargando… ' + d.p + '%')); } catch (e) {}
              try { const res = await n.installUpdate({ url: 'https://github.com/riuk1126/oxenpro/releases/download/flexio-v' + v.apk + '/Flexio.apk' }); if (res && res.status === 'permission') avisar('Permite instalar apps de Flexio y vuelve a tocar Actualizar'); } catch (e) { avisar('No se pudo descargar la actualización'); }
              if (h && h.remove) h.remove(); };
          });
        }
      }
      // la app carga la web publicada: si hay una más nueva que la que está en pantalla (caché), se recarga sola
      const aqui = window.R3D_VERSION || '';
      if (v.version && aqui && aqui.indexOf('__') < 0 && v.version !== aqui) {
        const enGaleria = $('editor').classList.contains('oculto');
        if (visible || enGaleria) { avisar(window.EN_ARKIPRO ? 'Actualizando…' : 'Actualizando Flexio…'); await guardar(); setTimeout(() => location.replace(location.pathname + '?v=' + encodeURIComponent(v.version)), 500); return; }
        return avisar('Hay una mejora lista: sal a «Mis modelos» y se actualiza sola');
      }
      if (visible) avisar('Tienes la última versión (' + (v.version || '') + ')');
    } catch (e) { if (visible) avisar('No se pudo comprobar (¿sin internet?)'); }
  }
  const cmpVer = (a, b) => { const A = String(a).split('.').map(Number), B = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) - (B[i] || 0); } return 0; };

  // ---------------- inicio ----------------
  pintarHerramientas(); pintarMateriales(); pintarBibBarra(); cargarPropios();
  $('bibImportar').innerHTML = icono('importar') + ' Importar modelos'; $('bibImportar').onclick = elegirArchivosBib;
  herr = H.seleccionar;
  irGaleria();
  (() => {
    const a = leerLS(K_ABRIENDO); try { localStorage.removeItem(K_ABRIENDO); } catch (e) {}
    if (!a || Date.now() - a.t > 15 * 60000) return;
    setTimeout(() => dialogo(`<h3>Flexio se cerró al abrir “${esc(a.nombre)}”</h3>
      <p>Suele pasar con modelos muy pesados en tabletas con poca memoria. En <b>modo liviano</b> se muestra sin las líneas de las aristas y con menos resolución, y usa mucha menos memoria. Puedes volver al modo normal desde el menú.</p>
      <div class="fila"><button id="dNo">Ahora no</button><button class="pri" id="dSi">Abrir en modo liviano</button></div>`, () => {
      $('dNo').onclick = cerrarDlg; $('dSi').onclick = () => { cerrarDlg(); abrir(a.id, true); };
    }), 600);
  })();
  document.addEventListener('raiki-listo', () => setTimeout(() => buscarActualizacion(false), 3000), { once: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') buscarActualizacion(false); });
  // invitaciones a las otras apps RAIKI (Kivo y OXEN PRO) y registro de este equipo
  document.addEventListener('raiki-listo', () => {
    if (!window.RaikiInvitar || !window.RaikiAuth || !RaikiAuth.sesion()) return;
    let disp = leerLS('r3d-dispositivo'); if (!disp) { disp = (crypto.randomUUID ? crypto.randomUUID() : 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2)); try { localStorage.setItem('r3d-dispositivo', JSON.stringify(disp)); } catch (e) {} }
    RaikiInvitar.iniciar({ app: 'flexio', rpc: (n, x) => RaikiAuth.rpc(n, x), contenedor: () => $('gInv'), dispositivo: disp, version: window.R3D_VERSION, nativo: N, avisar, email: () => (RaikiAuth.sesion() || {}).email || '' });
  }, { once: true });
  window.R3D = { m, cam, H, usar, inferir, abrirNuevo, verTodo, vista, est, operacion, pedir, guardar, exportar, avisar, bib, elegirItem, abrirBib, archivoAComponente, cargarPropios, captura, importarPlano, levantarMuros, origen, firmaMuros, escalera, importarSolidos, capturaVista, dxfVista, escenas: escenasLista, sol(op) {
      // op: null = sin sol · { hora: 6..18, norte: grados (hacia dónde queda el norte), lat: latitud (Lima ≈ -12) }
      if (!op) { vis.sol = null; pedir(); return; }
      const lat = (op.lat == null ? -12 : op.lat) * Math.PI / 180, ha = (op.hora - 12) * 15 * Math.PI / 180, dec = (op.dec || 0) * Math.PI / 180;
      // posición del sol (este = x, norte = y antes de girar)
      const alt = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha));
      let az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(lat) - Math.sin(lat) * Math.cos(ha)); // desde el norte, hacia el este
      const nr = (op.norte || 0) * Math.PI / 180, a2 = az + nr;
      const d = [Math.sin(a2) * Math.cos(alt), Math.cos(a2) * Math.cos(alt), Math.max(0.05, Math.sin(alt))];
      vis.sol = { dir: d }; pedir(); return { alt: alt * 180 / Math.PI };
    }, nube: () => Nube.pantalla(), nubeAhora: async () => { if (doc && doc.id) { await guardar(); Nube.subirAhora(doc.id); } }, capas, cortePreset, elevacion, ver3d() { m.corteActivo = 0; cam.orto = false; escenaActual = 0; vista('iso'); estVer++; pintarCortes(); pintarEscenas(); pedir(); }, vistaActual: () => ({ orto: cam.orto, corte: m.corteActivo ? ((m.cortes.find(c => c.id === m.corteActivo) || {}).n || [0, 0, 0]) : null }), nombre: () => doc && doc.nombre, abierto: () => !!doc.id }; // para pruebas y para las Láminas de ArkiPro
})();
