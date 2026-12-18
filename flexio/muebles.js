// Flexio — mobiliario de fábrica para la biblioteca (sillones, cocina y baño): modelos 3D hechos por código.
// Cada pieza es un sólido cerrado con las caras hacia afuera, así en un corte se rellena como lo cortado
// y en planta se ve desde arriba. Se generan una sola vez (al abrir la categoría Muebles) y pesan poco.
(function (G) {
  'use strict';
  const R3 = G.R3, Comp = R3.Comp;

  // ---------------- malla ----------------
  // P: posiciones · F: caras {L: índices, mat, sg (1 = suave), parte} · duro: aristas que siempre se dibujan
  function Malla() { this.P = []; this.F = []; this.duro = new Set(); this.parte = 0; }
  Malla.prototype.v = function (p) { this.P.push(p); return this.P.length - 1; };
  Malla.prototype.f = function (L, mat, sg) {
    const l = []; for (const i of L) if (l[l.length - 1] !== i) l.push(i);
    if (l.length > 1 && l[0] === l[l.length - 1]) l.pop();
    if (l.length >= 3) this.F.push({ L: l, mat, sg: sg ? 1 : 0, parte: this.parte });
  };
  Malla.prototype.marcarDuro = function (a, b) { this.duro.add(a < b ? a + ',' + b : b + ',' + a); };
  // empieza una pieza nueva; al cerrar la anterior se corrige su orientación (caras hacia afuera)
  Malla.prototype.pieza = function () { this.orientar(this.parte); this.parte++; };
  Malla.prototype.orientar = function (parte) {
    let vol = 0;
    for (const f of this.F) {
      if (f.parte !== parte) continue;
      const a = this.P[f.L[0]];
      for (let i = 1; i + 1 < f.L.length; i++) {
        const b = this.P[f.L[i]], c = this.P[f.L[i + 1]];
        vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
      }
    }
    if (vol < 0) for (const f of this.F) if (f.parte === parte) f.L.reverse();
  };

  // ---------------- vectores ----------------
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const lerp = (a, b, t) => a + (b - a) * t;
  const suaveT = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const spow = (c, e) => Math.sign(c) * Math.pow(Math.abs(c), e);
  // giro: tilt alrededor de x (inclinar hacia atrás), yaw alrededor de z
  function girar(p, tilt, yaw) {
    let [x, y, z] = p;
    if (tilt) { const c = Math.cos(tilt), s = Math.sin(tilt); [y, z] = [y * c - z * s, y * s + z * c]; }
    if (yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); [x, y] = [x * c - y * s, x * s + y * c]; }
    return [x, y, z];
  }
  // superelipse en planta: punto unitario para el ángulo t (n mayor = más cuadrada)
  const superE = (t, n) => [spow(Math.cos(t), 2 / n), spow(Math.sin(t), 2 / n)];

  // ---------------- primitivas ----------------
  // Rejilla de cuadriláteros entre filas de índices (cada fila del mismo largo). cerrada: une la última columna con la primera.
  function rejilla(M, filas, cerrada, mat, sg) {
    for (let i = 0; i + 1 < filas.length; i++) {
      const A = filas[i], B = filas[i + 1], n = A.length;
      for (let j = 0; j < (cerrada ? n : n - 1); j++) {
        const k = (j + 1) % n;
        M.f([A[j], A[k], B[k], B[j]], mat, typeof sg === 'function' ? sg(i, j) : sg);
      }
    }
  }
  // Caja redondeada (cojines, almohadas): radio r en las aristas y "bulto" (inflado) en cada cara.
  // h: medias medidas [x, y, z]. xf: transforma cada punto (giro y posición).
  function cajaRedonda(M, h, r, bulto, mat, xf, pasos) {
    const S = h.map(hk => {
      const c = Math.min(0.98, r / hk), e = pasos || [0, 0.35, 0.7, 1], mid = 4, s = [];
      for (const t of e) s.push(-1 + c * t);
      for (let i = 1; i < mid; i++) s.push(lerp(-1 + c, 1 - c, i / mid));
      for (let i = e.length - 1; i >= 0; i--) s.push(1 - c * e[i]);
      return s;
    });
    const idx = new Map();
    const punto = (ii) => {
      const key = ii.join(','); if (idx.has(key)) return idx.get(key);
      const s = ii.map((i, k) => S[k][i]), X = s.map((sk, k) => sk * h[k]);
      const inn = X.map((x, k) => Math.max(-(h[k] - r), Math.min(h[k] - r, x)));
      const d = sub(X, inn), l = len(d); let p = l > 1e-9 ? add(inn, mul(d, r / l)) : X;
      for (let k = 0; k < 3; k++) {
        if (!bulto[k]) continue;
        const a = (k + 1) % 3, b = (k + 2) % 3, w = Math.pow(Math.abs(s[k]), 8);
        p[k] += Math.sign(s[k]) * bulto[k] * w * Math.max(0, 1 - s[a] * s[a]) * Math.max(0, 1 - s[b] * s[b]);
      }
      const id = M.v(xf(p)); idx.set(key, id); return id;
    };
    for (let k = 0; k < 3; k++) for (const lado of [0, 1]) {
      const a = (k + 1) % 3, b = (k + 2) % 3, na = S[a].length, nb = S[b].length, fijo = lado ? S[k].length - 1 : 0;
      for (let i = 0; i + 1 < na; i++) for (let j = 0; j + 1 < nb; j++) {
        const q = (di, dj) => { const ii = [0, 0, 0]; ii[k] = fijo; ii[a] = i + di; ii[b] = j + dj; return punto(ii); };
        const L = [q(0, 0), q(1, 0), q(1, 1), q(0, 1)];
        M.f(lado ? L : L.reverse(), mat, 1);
      }
    }
    M.pieza();
  }
  // Pata cónica (tronco de cono) de A a B, con tapas planas.
  function pata(M, A, B, rA, rB, mat, n) {
    n = n || 12;
    const ax = norm(sub(B, A)), ref = Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], u = norm(cross(ax, ref)), w = cross(ax, u);
    const anillo = (C, r) => { const L = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; L.push(M.v(add(C, add(mul(u, Math.cos(t) * r), mul(w, Math.sin(t) * r))))); } return L; };
    const a = anillo(A, rA), b = anillo(B, rB);
    rejilla(M, [a, b], true, mat, 1);
    M.f(a.slice().reverse(), mat, 0); M.f(b, mat, 0);
    M.pieza();
  }
  // Listón de madera (sección rectangular) de A a B. ancho a lo largo de "lado", grueso en la otra dirección.
  function liston(M, A, B, anchoA, gruesoA, anchoB, gruesoB, lado, mat) {
    const ax = norm(sub(B, A)), u = norm(sub(lado, mul(ax, ax[0] * lado[0] + ax[1] * lado[1] + ax[2] * lado[2]))), w = cross(ax, u);
    const sec = (C, an, gr) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => M.v(add(C, add(mul(u, i * an / 2), mul(w, j * gr / 2)))));
    const a = sec(A, anchoA, gruesoA), b = sec(B, anchoB, gruesoB);
    rejilla(M, [a, b], true, mat, 0);
    M.f(a.slice().reverse(), mat, 0); M.f(b, mat, 0);
    M.pieza();
  }
  // Placa con el contorno de una superelipse (base, tapa del asiento), de z0 a z1.
  function placa(M, cx, cy, a, b, n, z0, z1, mat, N) {
    N = N || 48;
    const bajo = [], alto = [];
    for (let i = 0; i < N; i++) { const [x, y] = superE(i / N * Math.PI * 2, n); bajo.push(M.v([cx + a * x, cy + b * y, z0])); alto.push(M.v([cx + a * x, cy + b * y, z1])); }
    rejilla(M, [bajo, alto], true, mat, 1);
    M.f(bajo.slice().reverse(), mat, 0); M.f(alto, mat, 0);
    M.pieza();
  }
  // Prisma con un contorno cualquiera en planta (puntos [x, y] en orden), de z0 a z1.
  function prisma(M, pts, z0, z1, mat) {
    const bajo = pts.map(([x, y]) => M.v([x, y, z0])), alto = pts.map(([x, y]) => M.v([x, y, z1]));
    rejilla(M, [bajo, alto], true, mat, 1);
    M.f(bajo.slice().reverse(), mat, 0); M.f(alto, mat, 0);
    M.pieza();
  }
  // Contorno metido hacia adentro una distancia d (a lo largo de su normal; no escalado, que en curvas cerradas se sale)
  function encoger(pts, d) {
    let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; }
    const n = pts.length;
    return pts.map((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      let nx = dy / l, ny = -dx / l; if (nx * (p[0] - cx) + ny * (p[1] - cy) < 0) { nx = -nx; ny = -ny; }
      return [p[0] - nx * d, p[1] - ny * d];
    });
  }
  // Cojín con un contorno cualquiera en planta (estrellado respecto a su centro): cantos redondeados de radio r
  // y la cara de arriba inflada (bulto). Sirve para cojines que calzan justo dentro de un casco curvo.
  function cojinContorno(M, pts, z0, z1, r, bulto, mat) {
    let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x / pts.length; cy += y / pts.length; }
    const n = pts.length, N = pts.map((p, i) => {
      const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
      let nx = dy / l, ny = -dx / l; if (nx * (p[0] - cx) + ny * (p[1] - cy) < 0) { nx = -nx; ny = -ny; } return [nx, ny];
    });
    const anillo = (ins, z) => pts.map(([x, y], i) => M.v([x - N[i][0] * ins, y - N[i][1] * ins, z]));
    const filas = [];
    for (let i = 0; i <= 3; i++) { const ph = i / 3 * Math.PI / 2; filas.push(anillo(r - r * Math.sin(ph), z0 + r - r * Math.cos(ph))); } // canto de abajo
    for (let i = 1; i <= 3; i++) { const ph = i / 3 * Math.PI / 2; filas.push(anillo(r - r * Math.cos(ph), z1 - r + r * Math.sin(ph))); } // canto de arriba
    // cara de arriba inflada: anillos hacia el centro
    const base = pts.map(([x, y], i) => [x - N[i][0] * r, y - N[i][1] * r]);
    for (const k of [0.82, 0.6, 0.36, 0.14]) filas.push(base.map(([x, y]) => M.v([cx + (x - cx) * k, cy + (y - cy) * k, z1 + bulto * (1 - k * k)])));
    rejilla(M, filas, true, mat, 1);
    M.f(filas[0].slice().reverse(), mat, 0);
    M.f(filas[filas.length - 1], mat, 1);
    M.pieza();
  }
  // Barrido de un perfil cerrado a lo largo de un recorrido en planta (cascos de sillones).
  // estaciones: [{ O:[x,y] (borde exterior), I:[x,y] (borde interior), perfil:[[t, z, suave], …] }]
  // t = 0 en el borde exterior y 1 en el interior. Todas las estaciones con la misma cantidad de puntos.
  // duroEn(i): si las aristas del perfil en la estación i se dibujan (líneas de capitoné).
  function barrido(M, est, cerrado, mat, duroEn) {
    const filas = est.map(s => s.perfil.map(([t, z]) => M.v([lerp(s.O[0], s.I[0], t), lerp(s.O[1], s.I[1], t), z])));
    const np = filas[0].length, ne = filas.length;
    for (let i = 0; i < (cerrado ? ne : ne - 1); i++) {
      const A = filas[i], B = filas[(i + 1) % ne];
      for (let k = 0; k < np; k++) {
        const k2 = (k + 1) % np, sg = est[i].perfil[k][2];
        M.f([A[k], B[k], B[k2], A[k2]], mat, sg);
      }
    }
    if (duroEn) for (let i = 0; i < ne; i++) {
      const lim = duroEn(i); if (!lim) continue;
      for (let k = lim[0]; k < lim[1]; k++) M.marcarDuro(filas[i][k], filas[i][k + 1]);
    }
    if (!cerrado) { M.f(filas[0].slice(), mat, 0); M.f(filas[ne - 1].slice().reverse(), mat, 0); }
    M.pieza();
  }
  // Perfil de casco: pared exterior (con panza), borde redondo arriba, pared interior y fondo plano.
  // th: espesor, h: alto del borde, zb: fondo, panza: cuánto sale la pared exterior a media altura.
  function perfilCasco(th, h, zb, panza, recogido) {
    const R = Math.min(th / 2, (h - zb) / 2.2), P = [];
    const subir = [0, 0.1, 0.3, 0.55, 0.8, 1];
    for (const u of subir) { const z = lerp(zb, h - R, u); P.push([(recogido * Math.pow(1 - u, 3) - panza * Math.sin(Math.PI * u)) / th, z, 1]); }
    for (let i = 1; i < 8; i++) { const ph = i / 8 * Math.PI; P.push([(R - R * Math.cos(ph)) / th, h - R + R * Math.sin(ph), 1]); }
    const bajar = [0, 0.4, 0.8, 1];
    for (let i = 0; i < bajar.length; i++) { const z = lerp(h - R, zb, bajar[i]); P.push([1, z, i === bajar.length - 1 ? 0 : 1]); }
    return P; // el último segmento (del interior al exterior por el fondo) es plano
  }

  // Loft: une anillos horizontales (superelipses) de abajo hacia arriba, o subiendo por fuera y bajando por dentro
  // (lavatorios, tazas de inodoro). Anillo: { a, b (medias medidas), z, cx, cy, e (exponente: 2 = elipse, más = más cuadrado), s: 0 = arista viva }.
  // Un anillo con a = b = 0 es un polo (punta). Si el primero o el último no es polo se tapa con una cara plana.
  function loft(M, anillos, N, mat, xf) {
    xf = xf || (p => p);
    const filas = anillos.map(r => {
      const cx = r.cx || 0, cy = r.cy || 0;
      if (r.a <= 1e-6 && r.b <= 1e-6) { const id = M.v(xf([cx, cy, r.z])); return new Array(N).fill(id); }
      const L = []; for (let i = 0; i < N; i++) { const [ux, uy] = superE(-Math.PI / 2 + i / N * Math.PI * 2, r.e || 2); L.push(M.v(xf([cx + r.a * ux, cy + r.b * uy, r.z]))); }
      return L;
    });
    for (let i = 0; i + 1 < filas.length; i++) {
      const A = filas[i], B = filas[i + 1];
      for (let j = 0; j < N; j++) { const k = (j + 1) % N; M.f([A[j], A[k], B[k], B[j]], mat, 1); }
    }
    // s: 0 → el anillo se dibuja como línea (canto vivo)
    anillos.forEach((r, i) => { if (r.s === 0 && (r.a > 1e-6 || r.b > 1e-6)) for (let j = 0; j < N; j++) M.marcarDuro(filas[i][j], filas[i][(j + 1) % N]); });
    const pr = anillos[0], ul = anillos[anillos.length - 1];
    if (pr.a > 1e-6 || pr.b > 1e-6) M.f(filas[0].slice().reverse(), mat, 0);
    if (ul.a > 1e-6 || ul.b > 1e-6) M.f(filas[filas.length - 1].slice(), mat, 0);
    M.pieza();
  }
  // Tubo redondo por una polilínea (barras de ducha, mangueras, jaladores). Tapas planas en los extremos.
  function tubo(M, pts, r, mat, n) {
    n = n || 10;
    const dirs = pts.map((p, i) => norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])));
    let u = norm(cross(dirs[0], Math.abs(dirs[0][2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const filas = [];
    for (let i = 0; i < pts.length; i++) {
      const d = dirs[i]; u = norm(sub(u, mul(d, u[0] * d[0] + u[1] * d[1] + u[2] * d[2]))); const w = cross(d, u);
      const L = []; for (let j = 0; j < n; j++) { const t = j / n * Math.PI * 2; L.push(M.v(add(pts[i], add(mul(u, Math.cos(t) * r), mul(w, Math.sin(t) * r))))); }
      filas.push(L);
    }
    rejilla(M, filas, true, mat, 1);
    M.f(filas[0].slice().reverse(), mat, 0); M.f(filas[filas.length - 1].slice(), mat, 0);
    M.pieza();
  }
  // Caja de aristas vivas (cuerpos de electrodomésticos, puertas, placas).
  function caja(M, x0, y0, z0, x1, y1, z1, mat) {
    const q = (i, j, k) => M.v([i ? x1 : x0, j ? y1 : y0, k ? z1 : z0]);
    const v = [q(0, 0, 0), q(1, 0, 0), q(1, 1, 0), q(0, 1, 0), q(0, 0, 1), q(1, 0, 1), q(1, 1, 1), q(0, 1, 1)];
    for (const L of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]) M.f(L.map(i => v[i]), mat, 0);
    M.pieza();
  }
  // Cilindro (perilla, disco, pata recta) de A a B
  const cilindro = (M, A, B, r, mat, n) => pata(M, A, B, r, r, mat, n || 16);
  // Arco de puntos (para mangueras y brazos curvos): curva de Bézier cuadrática
  function bezier(a, b, c, n) { n = n || 14; const L = []; for (let i = 0; i <= n; i++) { const t = i / n, s = 1 - t; L.push([s * s * a[0] + 2 * s * t * b[0] + t * t * c[0], s * s * a[1] + 2 * s * t * b[1] + t * t * c[1], s * s * a[2] + 2 * s * t * b[2] + t * t * c[2]]); } return L; }

  // ---------------- los sillones ----------------
  // Sistema: x a lo ancho, y de adelante (negativo) hacia atrás, z hacia arriba. Al final se apoya en el origen.
  const C = {
    crema: '#e6dfd0', crema2: '#efe9de', camel: '#c79b62', nogal: '#5a3d2a',
    ocre: '#c8892f', ocre2: '#d0953a', roble: '#b9824a',
    gris: '#6a6a6c', gris2: '#77777a', teca: '#9a4c25'
  };

  // 1) Sillón Nube: casco envolvente tapizado (crema) con capitoné vertical, base y patas de nogal, cojines.
  function sillonNube(M) {
    const MAD = C.nogal, TEL = C.crema;
    // patas y zócalo de madera
    for (const [x, y] of [[-0.39, -0.3], [0.39, -0.3], [-0.39, 0.31], [0.39, 0.31]]) pata(M, [x * 1.07, y * 1.1, 0], [x, y, 0.16], 0.016, 0.026, MAD, 12);
    placa(M, 0, 0.005, 0.47, 0.435, 3, 0.14, 0.17, MAD, 56);
    // casco
    const a = 0.5, b = 0.46, n = 3, N = 72, est = [];
    for (let i = 0; i < N; i++) {
      const t = -Math.PI / 2 + i / N * Math.PI * 2, [ux, uy] = superE(t, n), x = a * ux, y = b * uy;
      const atras = Math.max(0, uy), adelante = Math.max(0, -uy), brazo = suaveT(0.29, 0.37, Math.abs(x));
      let h = 0.665 + 0.135 * atras * atras, th = 0.2 + 0.02 * atras;
      if (adelante > 0) { const k = suaveT(0.55, 0.95, adelante) * (1 - brazo); h = lerp(h, 0.4, k); th = lerp(th, 0.1, k); }
      est.push({ O: [x, y], I: [(a - th) * ux, (b - th) * uy], perfil: perfilCasco(th, h, 0.17, 0.025, 0.035), h });
    }
    // líneas de capitoné (como el tapiz con costuras verticales) en brazos y respaldo
    barrido(M, est, true, TEL, i => (i % 4 === 2 && est[i].h > 0.6) ? [1, 12] : null);
    // tapa del asiento: llena justo el hueco del casco (sin montarse sobre él, así el corte queda limpio)
    const hueco = est.map(s => s.I);
    prisma(M, encoger(hueco, 0.002), 0.172, 0.4, TEL);
    // cojín del asiento: calza justo en el hueco del casco
    const cojin = encoger(hueco, 0.006);
    cojinContorno(M, cojin, 0.401, 0.545, 0.055, 0.025, C.crema2);
    // almohadas
    // apoyadas sobre el cojín y contra el respaldo, sin atravesarlos (para que los cortes salgan limpios)
    const almohada = (hx, hz, c, tilt, yaw, col) => cajaRedonda(M, [hx, 0.055, hz], 0.035, [0, 0.035, 0], col, p => add(girar(p, tilt, yaw), c), [0, 0.5, 1]);
    almohada(0.135, 0.135, [-0.15, 0.11, 0.725], -0.3, 0.1, C.camel);
    almohada(0.14, 0.14, [0.16, 0.11, 0.73], -0.3, -0.1, C.crema2);
    almohada(0.11, 0.1, [0.02, -0.075, 0.67], -0.2, -0.05, C.crema2);
  }

  // 2) Butaca Ocre: casco curvo de cuero mostaza que baja hacia los brazos, cojín y estructura de roble.
  function butacaOcre(M) {
    const MAD = C.roble, TEL = C.ocre;
    const a = 0.345, b = 0.37, n = 2.4, N = 44, t0 = Math.PI + 0.62, t1 = -0.62, est = [];
    const sEnd = Math.sin(t1);
    for (let i = 0; i <= N; i++) {
      const t = lerp(t0, t1, i / N), [ux, uy] = superE(t, n), w = Math.max(0, Math.min(1, (Math.sin(t) - sEnd) / (1 - sEnd)));
      const h = 0.585 + 0.175 * Math.pow(w, 1.25), th = 0.055;
      est.push({ O: [a * ux, b * uy + 0.03], I: [(a - th) * ux, (b - th) * uy + 0.03], perfil: perfilCasco(th, h, 0.37, 0.006, 0.004) });
    }
    barrido(M, est, false, TEL);
    // asiento: base tapizada y cojín
    // siguen la curva interior del casco atrás y salen rectos hacia adelante (así no lo atraviesan)
    const borde = est.map(s => s.I).filter(([, y]) => y > -0.16);
    const asiento = encoger([[-0.275, -0.335], ...borde.map(([x, y]) => [Math.max(-0.275, Math.min(0.275, x)), y]), [0.275, -0.335]], 0.006);
    prisma(M, asiento, 0.33, 0.41, TEL);
    cojinContorno(M, encoger(asiento, 0.004), 0.411, 0.52, 0.045, 0.016, C.ocre2);
    // estructura de madera: patas en "A" a cada lado, travesaños del asiento
    for (const s of [-1, 1]) {
      liston(M, [s * 0.35, -0.37, 0], [s * 0.312, -0.235, 0.575], 0.035, 0.045, 0.05, 0.05, [1, 0, 0], MAD);   // pata delantera hasta el brazo
      liston(M, [s * 0.33, 0.37, 0], [s * 0.31, 0.2, 0.37], 0.035, 0.045, 0.045, 0.05, [1, 0, 0], MAD);    // pata trasera
      liston(M, [s * 0.315, -0.3, 0.315], [s * 0.315, 0.27, 0.315], 0.03, 0.06, 0.03, 0.06, [1, 0, 0], MAD); // larguero lateral
    }
    liston(M, [-0.3, -0.31, 0.315], [0.3, -0.31, 0.315], 0.03, 0.06, 0.03, 0.06, [0, 1, 0], MAD);
    liston(M, [-0.3, 0.24, 0.315], [0.3, 0.24, 0.315], 0.03, 0.06, 0.03, 0.06, [0, 1, 0], MAD);
  }

  // 3) Sillón Huevo: casco envolvente gris (respaldo alto que baja y sube en los brazos), cojín y patas cónicas de teca.
  function sillonHuevo(M) {
    const TEL = C.gris;
    const a = 0.475, b = 0.39, n = 2.2, N = 60, t0 = Math.PI + 0.3, t1 = -0.3, est = [];
    for (let i = 0; i <= N; i++) {
      const t = lerp(t0, t1, i / N), [ux, uy] = superE(t, n), lado = Math.abs(Math.cos(t));
      // alto: centro del respaldo alto, baja hacia los costados y sube un poco en la punta del brazo
      const atras = Math.max(0, Math.sin(t));
      const h = 0.56 + 0.17 * Math.pow(atras, 3) + 0.025 * suaveT(0.8, 1, lado) * (Math.sin(t) < 0.3 ? 1 : 0);
      const th = 0.075;
      est.push({ O: [a * ux, b * uy], I: [(a - th) * ux, (b - th) * uy], perfil: perfilCasco(th, h, 0.27, 0.035, 0.03) });
    }
    barrido(M, est, false, TEL);
    // panza bajo el asiento (cierra el huevo por debajo) y cojín
    cajaRedonda(M, [0.39, 0.3, 0.07], 0.065, [0, 0, -0.02], TEL, p => add(p, [0, -0.02, 0.31]));
    cajaRedonda(M, [0.36, 0.28, 0.055], 0.05, [0, 0, 0.02], C.gris2, p => add(p, [0, -0.06, 0.425]));
    // patas abiertas
    for (const [xt, yt, xb, yb] of [[-0.25, -0.15, -0.35, -0.3], [0.25, -0.15, 0.35, -0.3], [-0.22, 0.19, -0.3, 0.32], [0.22, 0.19, 0.3, 0.32]])
      pata(M, [xb, yb, 0], [xt, yt, 0.27], 0.013, 0.024, C.teca, 12);
  }

  // ======================= COCINA =======================
  const K = { inox: '#c3c6c9', inox2: '#a9adb1', negro: '#1d1f22', hierro: '#2c2d30', cromo: '#dadde0', quemador: '#8d9196', plastico: '#eceae6', gris: '#6d7074', vidrio: 'vidrio' };

  // Encimera a gas de 4 hornillas (vidrio negro, parrillas de fierro). Va sobre el mesón.
  function encimera(M) {
    caja(M, -0.3, -0.26, 0, 0.3, 0.26, 0.008, K.negro);
    const H = [[-0.14, 0.15, 0.072], [0.14, 0.15, 0.055], [-0.14, -0.035, 0.06], [0.14, -0.035, 0.06]];
    for (const [x, y, r] of H) {
      cilindro(M, [x, y, 0.008], [x, y, 0.02], r, K.quemador, 20);
      cilindro(M, [x, y, 0.02], [x, y, 0.032], r * 0.55, K.cromo, 18);
      // parrilla: marco cuadrado y cuatro dedos hacia el centro
      const hx = 0.13, hy = 0.088, z = 0.05, g = 0.012;
      const P = [[x - hx, y - hy], [x + hx, y - hy], [x + hx, y + hy], [x - hx, y + hy]];
      for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; liston(M, [a[0], a[1], z], [b[0], b[1], z], g, g, g, g, [0, 0, 1], K.hierro); }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) liston(M, [x + dx * hx, y + dy * hy, z], [x + dx * r * 0.7, y + dy * r * 0.7, z + 0.004], g, g, g, g, [0, 0, 1], K.hierro);
      for (const [a, b] of P) cilindro(M, [a, b, 0.008], [a, b, z], 0.006, K.hierro, 6);
    }
    for (const x of [-0.105, -0.035, 0.035, 0.105]) cilindro(M, [x, -0.2, 0.008], [x, -0.2, 0.03], 0.018, K.cromo, 18);
  }

  // Cocina de pie con horno, 5 hornillas, plancha, panel de perillas, puerta con visor y cajón.
  function cocinaHorno(M) {
    for (const [x, y] of [[-0.34, -0.27], [0.34, -0.27], [-0.34, 0.27], [0.34, 0.27]]) caja(M, x - 0.03, y - 0.03, 0, x + 0.03, y + 0.03, 0.03, K.negro);
    caja(M, -0.38, -0.31, 0.03, 0.38, 0.31, 0.9, K.inox);
    caja(M, -0.38, 0.27, 0.9, 0.38, 0.31, 1.1, K.inox);                 // respaldo
    caja(M, -0.36, -0.29, 0.9, 0.36, 0.27, 0.905, K.inox2);              // mesa de hornillas
    caja(M, -0.12, 0.0, 0.905, 0.12, 0.25, 0.925, K.inox2);              // plancha
    for (const [x, y, r] of [[-0.24, 0.13, 0.05], [0.24, 0.13, 0.05], [-0.24, -0.15, 0.055], [0.24, -0.15, 0.05], [0, -0.16, 0.06]]) {
      cilindro(M, [x, y, 0.905], [x, y, 0.92], r, K.quemador, 18);
      cilindro(M, [x, y, 0.92], [x, y, 0.932], r * 0.6, K.cromo, 16);
      for (const a of [0.785, -0.785]) { const c = Math.cos(a) * 0.095, s = Math.sin(a) * 0.095; liston(M, [x - c, y - s, 0.94], [x + c, y + s, 0.94], 0.012, 0.012, 0.012, 0.012, [0, 0, 1], K.hierro); }
    }
    for (let i = 0; i < 7; i++) { const x = -0.27 + i * 0.09; cilindro(M, [x, -0.31, 0.83], [x, -0.345, 0.83], 0.021, K.negro, 16); }
    caja(M, -0.34, -0.325, 0.26, 0.34, -0.31, 0.76, K.inox);              // puerta del horno
    caja(M, -0.25, -0.332, 0.35, 0.25, -0.325, 0.66, K.negro);            // visor
    tubo(M, [[-0.29, -0.325, 0.71], [-0.29, -0.36, 0.71], [0.29, -0.36, 0.71], [0.29, -0.325, 0.71]], 0.011, K.cromo, 10);
    caja(M, -0.34, -0.325, 0.06, 0.34, -0.31, 0.24, K.inox);              // cajón
    caja(M, -0.08, -0.34, 0.19, 0.08, -0.325, 0.215, K.inox2);
  }

  function microondas(M) {
    cajaRedonda(M, [0.25, 0.19, 0.145], 0.015, [0, 0, 0], K.inox, p => add(p, [0, 0, 0.145]), [0, 0.5, 1]);
    caja(M, -0.235, -0.198, 0.03, 0.11, -0.19, 0.26, K.negro);           // puerta
    caja(M, -0.205, -0.202, 0.06, 0.07, -0.198, 0.23, K.gris);           // visor
    caja(M, 0.13, -0.196, 0.03, 0.235, -0.19, 0.26, K.inox2);             // panel
    for (const z of [0.2, 0.13]) cilindro(M, [0.182, -0.196, z], [0.182, -0.21, z], 0.018, K.negro, 14);
    tubo(M, [[0.095, -0.198, 0.07], [0.095, -0.215, 0.08], [0.095, -0.215, 0.21], [0.095, -0.198, 0.22]], 0.006, K.cromo, 8);
  }

  function licuadora(M) {
    cajaRedonda(M, [0.085, 0.095, 0.065], 0.03, [0, 0, 0], K.plastico, p => add(p, [0, 0, 0.065]), [0, 0.5, 1]);
    cilindro(M, [0, -0.095, 0.07], [0, -0.11, 0.07], 0.018, K.inox, 14);
    loft(M, [{ a: 0.055, b: 0.055, z: 0.13, e: 3 }, { a: 0.06, b: 0.06, z: 0.15, e: 3 }, { a: 0.085, b: 0.085, z: 0.38, e: 3 }], 28, K.vidrio);
    loft(M, [{ a: 0.088, b: 0.088, z: 0.38, e: 3 }, { a: 0.088, b: 0.088, z: 0.4, e: 3 }, { a: 0.06, b: 0.06, z: 0.405, e: 3 }], 28, K.negro);
    tubo(M, [[0.08, 0, 0.34], [0.13, 0, 0.33], [0.13, 0, 0.2], [0.07, 0, 0.18]], 0.012, K.plastico, 10);
  }

  function cafetera(M) {
    caja(M, -0.11, -0.14, 0, 0.11, 0.14, 0.02, K.negro);                  // base
    caja(M, -0.11, 0.04, 0.02, 0.11, 0.14, 0.36, K.plastico);             // torre
    caja(M, -0.11, -0.12, 0.29, 0.11, 0.04, 0.36, K.plastico);            // cabezal
    caja(M, -0.09, -0.115, 0.32, -0.02, -0.12, 0.345, K.negro);           // panel
    loft(M, [{ a: 0.06, b: 0.06, z: 0.022 }, { a: 0.075, b: 0.075, z: 0.08 }, { a: 0.07, b: 0.07, z: 0.17 }, { a: 0.06, b: 0.06, z: 0.2 }], 24, K.vidrio, p => add(p, [0, -0.04, 0]));
    loft(M, [{ a: 0.062, b: 0.062, z: 0.2 }, { a: 0.062, b: 0.062, z: 0.215 }, { a: 0.02, b: 0.02, z: 0.225 }], 24, K.negro, p => add(p, [0, -0.04, 0]));
    tubo(M, [[0.07, -0.04, 0.17], [0.11, -0.04, 0.16], [0.11, -0.04, 0.07], [0.075, -0.04, 0.06]], 0.011, K.negro, 10);
  }

  function hervidor(M) {
    cilindro(M, [0, 0, 0], [0, 0, 0.02], 0.085, K.negro, 24);
    loft(M, [{ a: 0.08, b: 0.08, z: 0.02 }, { a: 0.085, b: 0.085, z: 0.08 }, { a: 0.075, b: 0.075, z: 0.2 }, { a: 0.06, b: 0.06, z: 0.225 }, { a: 0.03, b: 0.03, z: 0.235 }, { a: 0, b: 0, z: 0.238 }], 28, K.inox);
    tubo(M, [[0.055, 0, 0.215], [0.12, 0, 0.2], [0.125, 0, 0.08], [0.075, 0, 0.05]], 0.014, K.negro, 10);
    tubo(M, [[-0.07, 0, 0.17], [-0.105, 0, 0.2], [-0.115, 0, 0.215]], 0.012, K.inox, 8);   // pico
  }

  // Refrigeradora de dos puertas (congelador arriba)
  function refriDos(M) {
    for (const [x, y] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) caja(M, x - 0.025, y - 0.025, 0, x + 0.025, y + 0.025, 0.03, K.negro);
    cajaRedonda(M, [0.35, 0.33, 0.835], 0.02, [0, 0, 0], K.inox2, p => add(p, [0, 0.01, 0.865]), [0, 0.5, 1]);
    caja(M, -0.35, -0.345, 1.19, 0.35, -0.32, 1.69, K.inox);
    caja(M, -0.35, -0.345, 0.04, 0.35, -0.32, 1.175, K.inox);
    tubo(M, [[-0.28, -0.345, 1.25], [-0.28, -0.375, 1.26], [-0.28, -0.375, 1.44], [-0.28, -0.345, 1.45]], 0.012, K.cromo, 10);
    tubo(M, [[-0.28, -0.345, 0.82], [-0.28, -0.375, 0.83], [-0.28, -0.375, 1.11], [-0.28, -0.345, 1.12]], 0.012, K.cromo, 10);
  }

  // Refrigeradora de puertas francesas con dispensador y cajón congelador abajo
  function refriFrancesa(M) {
    for (const [x, y] of [[-0.4, -0.33], [0.4, -0.33], [-0.4, 0.33], [0.4, 0.33]]) caja(M, x - 0.03, y - 0.03, 0, x + 0.03, y + 0.03, 0.03, K.negro);
    cajaRedonda(M, [0.45, 0.36, 0.875], 0.02, [0, 0, 0], K.inox2, p => add(p, [0, 0.01, 0.905]), [0, 0.5, 1]);
    caja(M, -0.45, -0.38, 0.65, -0.004, -0.35, 1.77, K.inox);
    caja(M, 0.004, -0.38, 0.65, 0.45, -0.35, 1.77, K.inox);
    caja(M, -0.45, -0.38, 0.04, 0.45, -0.35, 0.635, K.inox);
    caja(M, -0.34, -0.384, 1.08, -0.2, -0.38, 1.33, K.inox2);               // dispensador
    caja(M, -0.32, -0.386, 1.1, -0.22, -0.384, 1.24, K.hierro);
    caja(M, -0.31, -0.388, 1.27, -0.23, -0.384, 1.31, K.negro);
    for (const x of [-0.04, 0.04]) tubo(M, [[x, -0.38, 0.98], [x, -0.415, 0.99], [x, -0.415, 1.58], [x, -0.38, 1.59]], 0.012, K.cromo, 10);
    tubo(M, [[-0.32, -0.38, 0.56], [-0.31, -0.415, 0.56], [0.31, -0.415, 0.56], [0.32, -0.38, 0.56]], 0.012, K.cromo, 10);
  }

  // ======================= BAÑO =======================
  const B = { loza: '#f4f4f2', loza2: '#e9e9e6', cromo: '#d6d9dc', dorado: '#c9a14a', negro: '#2b2c30', grisMate: '#6b6d70', beige: '#ead3b0', caraDucha: '#cbbf98' };

  // taza de inodoro: sube por fuera hasta el borde y baja por dentro
  const tazaAbierta = (cy) => [
    { a: 0.11, b: 0.17, cy: cy + 0.1, z: 0, s: 0 }, { a: 0.11, b: 0.17, cy: cy + 0.1, z: 0.02 }, { a: 0.1, b: 0.15, cy: cy + 0.07, z: 0.17 },
    { a: 0.15, b: 0.21, cy: cy - 0.01, z: 0.31 }, { a: 0.18, b: 0.245, cy: cy - 0.035, z: 0.38 }, { a: 0.18, b: 0.245, cy: cy - 0.035, z: 0.395 },
    { a: 0.165, b: 0.23, cy: cy - 0.035, z: 0.405 }, { a: 0.145, b: 0.205, cy: cy - 0.035, z: 0.4 }, { a: 0.12, b: 0.16, cy: cy - 0.025, z: 0.32 },
    { a: 0.065, b: 0.08, cy: cy, z: 0.22 }, { a: 0, b: 0, cy: cy + 0.01, z: 0.2 }];
  const tazaCerrada = (cy, e) => [
    { a: 0.11, b: 0.17, cy: cy + 0.1, z: 0, s: 0, e }, { a: 0.11, b: 0.17, cy: cy + 0.1, z: 0.02, e }, { a: 0.1, b: 0.15, cy: cy + 0.07, z: 0.17, e },
    { a: 0.15, b: 0.21, cy: cy - 0.01, z: 0.31, e }, { a: 0.18, b: 0.245, cy: cy - 0.035, z: 0.38, e }, { a: 0.18, b: 0.245, cy: cy - 0.035, z: 0.395, e }];
  const tapa = (M, a, b, cy, z, e, col) => loft(M, [{ a, b, cy, z, e, s: 0 }, { a, b, cy, z: z + 0.012, e }, { a: a * 0.96, b: b * 0.96, cy, z: z + 0.025, e }, { a: a * 0.8, b: b * 0.8, cy, z: z + 0.03, e }], 36, col || B.loza);

  function inodoroDos(M) {
    loft(M, tazaAbierta(0), 36, B.loza);
    cajaRedonda(M, [0.24, 0.095, 0.18], 0.035, [0, 0.012, 0], B.loza, p => add(p, [0, 0.245, 0.6]), [0, 0.5, 1]);
    cajaRedonda(M, [0.25, 0.105, 0.016], 0.014, [0, 0, 0.004], B.loza, p => add(p, [0, 0.245, 0.795]), [0, 0.5, 1]);
    tubo(M, [[-0.17, 0.148, 0.71], [-0.17, 0.13, 0.71], [-0.12, 0.125, 0.705]], 0.008, B.cromo, 8);
  }
  function inodoroUna(M) {
    loft(M, tazaCerrada(0, 2), 36, B.loza);
    tapa(M, 0.175, 0.24, -0.035, 0.395, 2);
    // cuerpo de atrás que une la taza con el tanque bajo
    loft(M, [{ a: 0.15, b: 0.1, cy: 0.2, z: 0.05, e: 2.6 }, { a: 0.18, b: 0.11, cy: 0.21, z: 0.3, e: 2.6 }, { a: 0.2, b: 0.11, cy: 0.22, z: 0.44, e: 3 }], 36, B.loza);
    cajaRedonda(M, [0.21, 0.105, 0.11], 0.05, [0, 0, 0.012], B.loza, p => add(p, [0, 0.225, 0.55]), [0, 0.5, 1]);
    cilindro(M, [0, 0.23, 0.66], [0, 0.23, 0.675], 0.03, B.cromo, 18);
  }
  function inodoroHuevo(M) {
    const cuerpo = [{ a: 0.14, b: 0.2, cy: 0.05, z: 0, s: 0 }, { a: 0.14, b: 0.2, cy: 0.05, z: 0.01 }, { a: 0.19, b: 0.27, cy: 0.02, z: 0.1 }, { a: 0.215, b: 0.305, cy: 0, z: 0.24 }, { a: 0.21, b: 0.3, cy: 0, z: 0.36 }, { a: 0.2, b: 0.29, cy: 0, z: 0.4 }];
    loft(M, cuerpo, 40, B.loza);
    tapa(M, 0.185, 0.26, -0.02, 0.4, 2);
    // domo de atrás (tanque)
    const domo = [{ a: 0.2, b: 0.13, cy: 0.16, z: 0.395 }, { a: 0.205, b: 0.135, cy: 0.165, z: 0.52 }, { a: 0.185, b: 0.12, cy: 0.17, z: 0.64 }, { a: 0.13, b: 0.085, cy: 0.18, z: 0.73 }, { a: 0.05, b: 0.035, cy: 0.185, z: 0.775 }, { a: 0, b: 0, cy: 0.185, z: 0.782 }];
    loft(M, domo, 40, B.loza);
    // filete dorado (una sola línea, como el modelo): baja por el borde del domo y sigue por el costado del cuerpo
    const en = (an, z, t, fuera) => { let i = 0; while (i + 2 < an.length && an[i + 1].z < z) i++; const A = an[i], C = an[i + 1], k = Math.max(0, Math.min(1, (z - A.z) / (C.z - A.z))); const a = lerp(A.a, C.a, k), b = lerp(A.b, C.b, k), cy = lerp(A.cy, C.cy, k); return [(a + fuera) * Math.cos(t), cy + (b + fuera) * Math.sin(t), z]; };
    for (const s of [1]) {
      const P = [];
      for (let i = 0; i <= 8; i++) { const z = lerp(0.77, 0.42, i / 8); P.push(en(domo, z, -Math.PI / 2 + s * (0.25 + 1.0 * i / 8), 0.004)); }
      for (let i = 1; i <= 6; i++) { const z = lerp(0.4, 0.1, i / 6); P.push(en(cuerpo, z, -Math.PI / 2 + s * (1.25 - 0.55 * i / 6), 0.004)); }
      tubo(M, P, 0.005, B.dorado, 8);
    }
  }
  // inodoro suspendido (va colgado del muro); con placa de descarga en el muro
  function inodoroSusp(M, e, curvo) {
    const an = curvo
      ? [{ a: 0.1, b: 0.1, cy: 0.17, z: 0, e }, { a: 0.15, b: 0.2, cy: 0.07, z: 0.08, e }, { a: 0.18, b: 0.26, cy: 0.01, z: 0.24, e }, { a: 0.18, b: 0.265, cy: 0.005, z: 0.33, e }]
      : [{ a: 0.13, b: 0.16, cy: 0.11, z: 0, e }, { a: 0.165, b: 0.23, cy: 0.04, z: 0.1, e }, { a: 0.18, b: 0.265, cy: 0.005, z: 0.28, e }, { a: 0.18, b: 0.265, cy: 0.005, z: 0.33, e }];
    an[0].s = 0;
    loft(M, an, 40, B.loza);
    tapa(M, 0.175, 0.26, 0.005, 0.33, e, B.loza2);
    caja(M, -0.12, 0.262, 0.68, 0.12, 0.272, 0.84, B.cromo);
    for (const x of [-0.035, 0.035]) cilindro(M, [x, 0.262, 0.76], [x, 0.258, 0.76], 0.028, B.loza2, 18);
  }
  // lavatorio de sobreponer (va sobre el mesón)
  function lavatorio(M, ext, int, col) {
    loft(M, ext.concat(int), 44, col);
    const zf = int[int.length - 1].z;
    cilindro(M, [0, 0, zf], [0, 0, zf + 0.006], 0.026, B.cromo, 18);
  }
  function lavOvalado(M) {
    lavatorio(M, [{ a: 0.17, b: 0.1, z: 0, s: 0 }, { a: 0.17, b: 0.1, z: 0.01 }, { a: 0.27, b: 0.165, z: 0.07 }, { a: 0.3, b: 0.19, z: 0.125 }, { a: 0.297, b: 0.187, z: 0.135 }],
      [{ a: 0.285, b: 0.175, z: 0.133 }, { a: 0.255, b: 0.145, z: 0.07 }, { a: 0.19, b: 0.09, z: 0.025 }, { a: 0, b: 0, z: 0.02 }], B.negro);
  }
  function lavRedondo(M) {
    lavatorio(M, [{ a: 0.1, b: 0.1, z: 0, s: 0 }, { a: 0.1, b: 0.1, z: 0.02 }, { a: 0.165, b: 0.165, z: 0.05 }, { a: 0.2, b: 0.2, z: 0.12 }, { a: 0.205, b: 0.205, z: 0.15 }, { a: 0.2, b: 0.2, z: 0.155 }],
      [{ a: 0.188, b: 0.188, z: 0.15 }, { a: 0.17, b: 0.17, z: 0.08 }, { a: 0.1, b: 0.1, z: 0.035 }, { a: 0, b: 0, z: 0.03 }], B.grisMate);
  }
  function lavCilindro(M) {
    lavatorio(M, [{ a: 0.2, b: 0.2, z: 0, s: 0 }, { a: 0.2, b: 0.2, z: 0.145 }, { a: 0.197, b: 0.197, z: 0.15 }],
      [{ a: 0.183, b: 0.183, z: 0.148 }, { a: 0.18, b: 0.18, z: 0.06 }, { a: 0.14, b: 0.14, z: 0.025 }, { a: 0, b: 0, z: 0.02 }], B.beige);
    cilindro(M, [-0.09, 0.14, 0.148], [-0.09, 0.14, 0.152], 0.016, B.negro, 14);    // agujero de grifería
  }
  // duchas: van en el muro (la parte de atrás es la que toca el muro)
  function duchaColumna(M) {
    tubo(M, [[-0.16, 0, 0], [0.16, 0, 0]], 0.028, B.cromo, 18);                               // mezcladora
    for (const x of [-0.16, 0.16]) cilindro(M, [x, 0, 0], [x, 0.06, 0], 0.025, B.cromo, 14);  // codos al muro
    tubo(M, [[0.13, 0, 0.03], [0.13, 0, 1.08], [0.13, -0.03, 1.14], [0.13, -0.09, 1.16], [0.13, -0.3, 1.16]], 0.013, B.cromo, 12);
    cilindro(M, [0.13, 0, 0.75], [0.13, 0.06, 0.75], 0.012, B.cromo, 10);                      // soporte al muro
    cilindro(M, [0.13, -0.3, 1.16], [0.13, -0.3, 1.13], 0.011, B.cromo, 10);
    cilindro(M, [0.13, -0.3, 1.13], [0.13, -0.3, 1.115], 0.11, B.cromo, 32);                  // cabezal
    caja(M, 0.11, -0.035, 0.62, 0.15, -0.012, 0.66, B.cromo);                                  // deslizador
    tubo(M, [[0.11, -0.04, 0.55], [0.105, -0.045, 0.72], [0.09, -0.06, 0.78]], 0.013, B.cromo, 10); // mango
    cilindro(M, [0.09, -0.06, 0.78], [0.085, -0.085, 0.8], 0.038, B.cromo, 20);               // teléfono
    tubo(M, bezier([0.11, -0.04, 0.55], [0.06, -0.06, -0.35], [-0.05, -0.02, -0.025]), 0.008, B.cromo, 8); // manguera
  }
  function duchaCabezal(M) {
    cilindro(M, [0, 0.03, 0.1], [0, 0.0, 0.1], 0.04, B.cromo, 22);                              // roseta en el muro
    tubo(M, [[0, 0.0, 0.1]].concat(bezier([0, -0.02, 0.1], [0, -0.3, 0.2], [0, -0.33, 0.04], 8)), 0.012, B.cromo, 12);
    cilindro(M, [0, -0.33, 0.045], [0, -0.33, 0.022], 0.035, B.cromo, 18);
    cilindro(M, [0, -0.33, 0.022], [0, -0.33, 0.004], 0.1, B.cromo, 36);                        // cabezal
    cilindro(M, [0, -0.33, 0.004], [0, -0.33, 0.0], 0.088, B.caraDucha, 36);                    // cara con los chorros
  }

  // ---------------- a formato de componente ----------------
  function aDatos(M) {
    M.orientar(M.parte);
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of M.P) for (let k = 0; k < 3; k++) { if (p[k] < mn[k]) mn[k] = p[k]; if (p[k] > mx[k]) mx[k] = p[k]; }
    const mats = [], matId = new Map();
    const mid = col => { if (col === 'vidrio') return 13; if (!matId.has(col)) { const id = 101 + mats.length; matId.set(col, id); mats.push({ id, nombre: col, color: col }); } return matId.get(col); };
    const v = M.P.map((p, i) => [i + 1, +(p[0] - mn[0]).toFixed(5), +(p[1] - mn[1]).toFixed(5), +(p[2] - mn[2]).toFixed(5), 0]);
    // arista suave si todas sus caras son suaves y de la misma pieza (y no está marcada como dura)
    // o si las caras casi no forman ángulo (menos de 25°): así los cilindros y bandas no se llenan de rayas
    const E = new Map(), nrm = f => { let x = 0, y = 0, z = 0; const P = f.L.map(i => M.P[i]); for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; x += (p[1] - q[1]) * (p[2] + q[2]); y += (p[2] - q[2]) * (p[0] + q[0]); z += (p[0] - q[0]) * (p[1] + q[1]); } const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
    for (const f of M.F) {
      const n = nrm(f);
      for (let i = 0; i < f.L.length; i++) {
        const a = f.L[i], b = f.L[(i + 1) % f.L.length], k = a < b ? a + ',' + b : b + ',' + a;
        let e = E.get(k); if (!e) { E.set(k, { a, b, suave: !!f.sg, parte: f.parte, n }); continue; }
        const plano = e.n[0] * n[0] + e.n[1] * n[1] + e.n[2] * n[2] > 0.906;
        e.suave = e.parte === f.parte && ((e.suave && f.sg) || plano);
      }
    }
    const e = []; let id = M.P.length + 1;
    for (const [k, x] of E) e.push([id++, x.a + 1, x.b + 1, 0, x.suave && !M.duro.has(k) ? 1 : 0, 0]);
    const f = M.F.map(x => [id++, [x.L.map(i => i + 1)], 0, mid(x.mat), mid(x.mat), x.sg]);
    return { datos: { formato: 'flexio', version: 1, v, e, f, mats, grupos: [], cotas: [] }, dim: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]] };
  }

  // Miniatura sombreada (vista isométrica desde adelante a la izquierda), pintando de atrás hacia adelante.
  function miniatura(d) {
    try {
      const T = 140, cv = document.createElement('canvas'); cv.width = cv.height = T; const x = cv.getContext('2d');
      const col = new Map(d.mats.map(m => [m.id, m.color]));
      const P = new Map(d.v.map(v => [v[0], [v[1], v[2], v[3]]]));
      // vista: cámara adelante-izquierda-arriba (el frente del mueble es y = 0)
      const ca = Math.cos(-0.6), sa = Math.sin(-0.6), el = 0.5;
      const pr = p => { const X = p[0] * ca - p[1] * sa, Y = p[0] * sa + p[1] * ca; return [X, -(p[2] * Math.cos(el) + Y * Math.sin(el)), Y * Math.cos(el) - p[2] * Math.sin(el)]; };
      const Q = new Map(); let a = Infinity, b = Infinity, A = -Infinity, B = -Infinity;
      for (const [k, p] of P) { const q = pr(p); Q.set(k, q); a = Math.min(a, q[0]); A = Math.max(A, q[0]); b = Math.min(b, q[1]); B = Math.max(B, q[1]); }
      const s = (T - 16) / Math.max(A - a, B - b), ox = (T - (A - a) * s) / 2, oy = (T - (B - b) * s) / 2;
      const luz = norm([-0.3, -0.6, 0.75]), caras = [];
      for (const f of d.f) {
        const L = f[1][0], ps = L.map(i => P.get(i)), qs = L.map(i => Q.get(i));
        let nx = 0, ny = 0, nz = 0;
        for (let i = 0; i < ps.length; i++) { const p = ps[i], q = ps[(i + 1) % ps.length]; nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
        const nl = Math.hypot(nx, ny, nz) || 1, n = [nx / nl, ny / nl, nz / nl];
        let z = 0; for (const q of qs) z += q[2]; z /= qs.length;
        const l = 0.6 + 0.4 * Math.max(0, n[0] * luz[0] + n[1] * luz[1] + n[2] * luz[2]);
        caras.push({ qs, z, c: col.get(f[3]) || '#cccccc', l });
      }
      caras.sort((u, v) => v.z - u.z);
      for (const c of caras) {
        const rgb = parseInt(c.c.slice(1), 16), r = Math.min(255, (rgb >> 16 & 255) * c.l), g = Math.min(255, (rgb >> 8 & 255) * c.l), bb = Math.min(255, (rgb & 255) * c.l);
        x.fillStyle = x.strokeStyle = `rgb(${r | 0},${g | 0},${bb | 0})`; x.lineWidth = 0.6;
        x.beginPath(); c.qs.forEach((q, i) => { const X = ox + (q[0] - a) * s, Y = oy + (q[1] - b) * s; i ? x.lineTo(X, Y) : x.moveTo(X, Y); }); x.closePath(); x.fill(); x.stroke();
      }
      return cv.toDataURL('image/png');
    } catch (e) { return ''; }
  }

  // ---------------- registro en la biblioteca ----------------
  // alt: altura sobre el piso al ponerlo en el piso o contra un muro · apoyo: si se toca un mesón, va encima de él
  const MODELOS = [
    { id: 'f-sillon-nube', cat: 'muebles', nombre: 'Sillón Nube', fn: sillonNube },
    { id: 'f-butaca-ocre', cat: 'muebles', nombre: 'Butaca Ocre', fn: butacaOcre },
    { id: 'f-sillon-huevo', cat: 'muebles', nombre: 'Sillón Huevo', fn: sillonHuevo },
    { id: 'f-encimera', cat: 'cocina', nombre: 'Encimera a gas 4 hornillas', fn: encimera, alt: 0.9, apoyo: true },
    { id: 'f-cocina-horno', cat: 'cocina', nombre: 'Cocina con horno', fn: cocinaHorno },
    { id: 'f-refri-dos', cat: 'cocina', nombre: 'Refrigeradora 2 puertas', fn: refriDos },
    { id: 'f-refri-francesa', cat: 'cocina', nombre: 'Refrigeradora puertas francesas', fn: refriFrancesa },
    { id: 'f-microondas', cat: 'cocina', nombre: 'Microondas', fn: microondas, alt: 0.9, apoyo: true },
    { id: 'f-licuadora', cat: 'cocina', nombre: 'Licuadora', fn: licuadora, alt: 0.9, apoyo: true },
    { id: 'f-cafetera', cat: 'cocina', nombre: 'Cafetera', fn: cafetera, alt: 0.9, apoyo: true },
    { id: 'f-hervidor', cat: 'cocina', nombre: 'Hervidor eléctrico', fn: hervidor, alt: 0.9, apoyo: true },
    { id: 'f-inodoro-dos', cat: 'bano', nombre: 'Inodoro dos piezas', fn: inodoroDos },
    { id: 'f-inodoro-una', cat: 'bano', nombre: 'Inodoro una pieza', fn: inodoroUna },
    { id: 'f-inodoro-huevo', cat: 'bano', nombre: 'Inodoro huevo con filete dorado', fn: inodoroHuevo },
    { id: 'f-inodoro-susp', cat: 'bano', nombre: 'Inodoro suspendido', fn: M => inodoroSusp(M, 3, false), alt: 0.08 },
    { id: 'f-inodoro-susp-r', cat: 'bano', nombre: 'Inodoro suspendido redondeado', fn: M => inodoroSusp(M, 2.2, true), alt: 0.08 },
    { id: 'f-lav-ovalado', cat: 'bano', nombre: 'Lavatorio ovalado negro', fn: lavOvalado, alt: 0.85, apoyo: true },
    { id: 'f-lav-redondo', cat: 'bano', nombre: 'Lavatorio redondo gris', fn: lavRedondo, alt: 0.85, apoyo: true },
    { id: 'f-lav-cilindro', cat: 'bano', nombre: 'Lavatorio cilíndrico beige', fn: lavCilindro, alt: 0.85, apoyo: true },
    { id: 'f-ducha-columna', cat: 'bano', nombre: 'Ducha de columna con teléfono', fn: duchaColumna, alt: 0.95 },
    { id: 'f-ducha-cabezal', cat: 'bano', nombre: 'Ducha cabezal con brazo', fn: duchaCabezal, alt: 1.95 }
  ];
  function generar(it) {
    if (it._g) return it._g;
    const M = new Malla(); it._fn(M);
    const r = aDatos(M); r.mini = miniatura(r.datos);
    return (it._g = r);
  }
  for (const x of MODELOS) {
    const it = { id: x.id, cat: x.cat, nombre: x.nombre, fabrica: true, vano: false, mueble: true, alt: x.alt || 0, apoyo: !!x.apoyo, _fn: x.fn };
    Object.defineProperty(it, 'dim', { get() { return generar(this).dim; } });
    Object.defineProperty(it, 'datos', { get() { return generar(this).datos; } });
    Object.defineProperty(it, 'mini', { get() { return generar(this).mini; } });
    Comp.FABRICA.push(it);
  }
  Comp.Muebles = { Malla, generar, MODELOS };
})(typeof window !== 'undefined' ? window : globalThis);
