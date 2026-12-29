// Flexio — cámara y dibujo con WebGL (caras sombreadas, aristas nítidas de grosor real, ejes).
(function (G) {
  'use strict';
  const { V, ejesPlano } = G.R3;

  // ---------------- matrices 4x4 (columnas) ----------------
  const M4 = {
    mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
    persp(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; },
    orto(w, h, n, f) { const o = new Float32Array(16); o[0] = 2 / w; o[5] = 2 / h; o[10] = -2 / (f - n); o[14] = -(f + n) / (f - n); o[15] = 1; return o; },
    mirar(eye, fwd, up) {
      const z = V.norm(V.neg(fwd)), x = V.norm(V.cross(up, z)), y = V.cross(z, x), o = new Float32Array(16);
      o[0] = x[0]; o[4] = x[1]; o[8] = x[2]; o[1] = y[0]; o[5] = y[1]; o[9] = y[2]; o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
      o[12] = -V.dot(x, eye); o[13] = -V.dot(y, eye); o[14] = -V.dot(z, eye); o[15] = 1; return o;
    }
  };

  // ---------------- cámara (Z arriba) ----------------
  class Camara {
    constructor() { this.eye = [12, -16, 10]; this.yaw = 0; this.pitch = 0; this.fov = 35 * Math.PI / 180; this.orto = false; this.altoOrto = 12; this.w = 1; this.h = 1; this.apuntar([0, 0, 1]); }
    apuntar(p) { const d = V.sub(p, this.eye); this.yaw = Math.atan2(d[1], d[0]); this.pitch = Math.atan2(d[2], Math.hypot(d[0], d[1])); }
    adelante() { const c = Math.cos(this.pitch); return [Math.cos(this.yaw) * c, Math.sin(this.yaw) * c, Math.sin(this.pitch)]; }
    derecha() { return V.norm(V.cross(this.adelante(), [0, 0, 1])); }
    arriba() { return V.cross(this.derecha(), this.adelante()); }
    matrices() {
      const f = this.adelante();
      const up = Math.abs(f[2]) > 0.9999 ? [Math.cos(this.yaw), Math.sin(this.yaw), 0] : [0, 0, 1];
      const vista = M4.mirar(this.eye, f, up);
      const asp = this.w / this.h;
      const dist = this.distRef || 20;
      const near = Math.max(0.01, Math.min(0.5, dist * 0.004)), far = Math.max(2000, dist * 200);
      const proy = this.orto ? M4.orto(this.altoOrto * asp, this.altoOrto, -far, far) : M4.persp(this.fov, asp, near, far);
      this.vista = vista; this.proy = proy; this.vp = M4.mul(proy, vista);
      this._f = f; this._r = V.norm(V.cross(f, up)); this._u = V.cross(this._r, f);
      return this.vp;
    }
    // rayo desde un punto de pantalla (px CSS)
    rayo(x, y) {
      if (!this.vp) this.matrices();
      const nx = (x / this.w) * 2 - 1, ny = 1 - (y / this.h) * 2, asp = this.w / this.h;
      const f = this._f, r = this._r, u = this._u;
      if (this.orto) {
        const o = V.add(V.add(this.eye, V.mul(r, nx * this.altoOrto * asp / 2)), V.mul(u, ny * this.altoOrto / 2));
        return { o: V.sub(o, V.mul(f, 1000)), d: f };
      }
      const t = Math.tan(this.fov / 2);
      return { o: this.eye.slice(), d: V.norm(V.add(V.add(f, V.mul(r, nx * t * asp)), V.mul(u, ny * t))) };
    }
    // proyectar punto 3D a pantalla: [x, y, profundidad] (null si queda detrás)
    proyectar(p) {
      const m = this.vp; const x = m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], y = m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
      if (w <= 1e-6) return null;
      return [(x / w + 1) / 2 * this.w, (1 - y / w) / 2 * this.h, w];
    }
    profundidad(p) { return V.dot(V.sub(p, this.eye), this._f || this.adelante()); }
    // píxeles por metro a una distancia
    pxPorM(p) { if (this.orto) return this.h / this.altoOrto; const d = Math.max(0.01, this.profundidad(p)); return this.h / (2 * d * Math.tan(this.fov / 2)); }
    orbitar(pivote, dYaw, dPitch) {
      const np = Math.max(-1.55, Math.min(1.55, this.pitch + dPitch)); dPitch = np - this.pitch;
      let rel = V.sub(this.eye, pivote);
      // girar alrededor de Z
      const c = Math.cos(dYaw), s = Math.sin(dYaw);
      rel = [rel[0] * c - rel[1] * s, rel[0] * s + rel[1] * c, rel[2]];
      this.yaw += dYaw;
      // girar alrededor del eje derecho
      const r = this.derecha();
      rel = rotarEje(rel, r, dPitch);
      this.pitch = np;
      this.eye = V.add(pivote, rel);
    }
    desplazar(dx, dy, ref) {
      const k = 1 / this.pxPorM(ref);
      this.matrices();
      this.eye = V.add(this.eye, V.add(V.mul(this._r, -dx * k), V.mul(this._u, dy * k)));
    }
    // acercar hacia un punto (factor <1 acerca)
    zoom(p, factor) {
      if (this.orto) {
        const antes = this.altoOrto; this.altoOrto = Math.max(0.05, Math.min(5000, this.altoOrto * factor));
        const k = 1 - this.altoOrto / antes; this.matrices();
        // mantener el punto bajo el dedo
        const rel = V.sub(p, this.eye), pr = V.sub(rel, V.mul(this._f, V.dot(rel, this._f)));
        this.eye = V.add(this.eye, V.mul(pr, k));
        return;
      }
      const d = V.sub(this.eye, p);
      let nd = V.mul(d, factor);
      if (V.len(nd) < 0.05) nd = V.mul(V.norm(d), 0.05);
      this.eye = V.add(p, nd);
    }
  }
  function rotarEje(v, k, a) {
    const c = Math.cos(a), s = Math.sin(a), d = V.dot(k, v), kv = V.cross(k, v);
    return [v[0] * c + kv[0] * s + k[0] * d * (1 - c), v[1] * c + kv[1] * s + k[1] * d * (1 - c), v[2] * c + kv[2] * s + k[2] * d * (1 - c)];
  }

  // ---------------- materiales ----------------
  const MATERIALES = [
    { id: 0, nombre: 'Predeterminado', color: '#f4f4f1', reverso: '#a8b4c4' },
    { id: 1, nombre: 'Blanco', color: '#ffffff' },
    { id: 2, nombre: 'Gris claro', color: '#c9cbcd' },
    { id: 3, nombre: 'Gris oscuro', color: '#5b5f63' },
    { id: 4, nombre: 'Negro', color: '#222326' },
    { id: 5, nombre: 'Arena', color: '#e3d3b4' },
    { id: 6, nombre: 'Terracota', color: '#c7714a' },
    { id: 7, nombre: 'Verde oliva', color: '#7f8f5a' },
    { id: 8, nombre: 'Verde RAIKI', color: '#b6fd0e' },
    { id: 9, nombre: 'Azul', color: '#4d7fc4' },
    { id: 10, nombre: 'Celeste', color: '#a9d3ea' },
    { id: 11, nombre: 'Amarillo', color: '#f2c94c' },
    { id: 12, nombre: 'Rojo', color: '#c94a42' },
    { id: 13, nombre: 'Vidrio', color: '#9fd0e8', alfa: 0.35 },
    { id: 20, nombre: 'Ladrillo', color: '#ffffff', tex: 'ladrillo', tam: 0.6 },
    { id: 21, nombre: 'Concreto', color: '#ffffff', tex: 'concreto', tam: 1.5 },
    { id: 22, nombre: 'Madera', color: '#ffffff', tex: 'madera', tam: 1.2 },
    { id: 23, nombre: 'Parquet', color: '#ffffff', tex: 'parquet', tam: 1.2 },
    { id: 24, nombre: 'Porcelanato', color: '#ffffff', tex: 'porcelanato', tam: 1.2 },
    { id: 25, nombre: 'Piedra', color: '#ffffff', tex: 'piedra', tam: 1.5 },
    { id: 26, nombre: 'Pasto', color: '#ffffff', tex: 'pasto', tam: 2 },
    { id: 27, nombre: 'Agua', color: '#ffffff', tex: 'agua', tam: 3, alfa: 0.85 },
    { id: 28, nombre: 'Mármol', color: '#ffffff', tex: 'marmol', tam: 1.5 },
    { id: 29, nombre: 'Tejas', color: '#ffffff', tex: 'tejas', tam: 0.8 }
  ];
  const MAT = new Map(MATERIALES.map(m => [m.id, m]));
  function hexRGB(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }

  // Texturas dibujadas a mano (sin imágenes externas)
  function rnd(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
  function texCanvas(tipo) {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); const r = rnd(tipo.length * 7919);
    const ruido = (base, var_, n = 9000, tam = 2) => { x.fillStyle = base; x.fillRect(0, 0, S, S); for (let i = 0; i < n; i++) { const v = (r() - 0.5) * var_; x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v)})`; x.fillRect(r() * S, r() * S, tam, tam); } };
    if (tipo === 'ladrillo') {
      x.fillStyle = '#d8d2c6'; x.fillRect(0, 0, S, S);
      const fh = S / 8, fw = S / 4;
      for (let f = 0; f < 8; f++) for (let k = -1; k < 5; k++) {
        const o = f % 2 ? fw / 2 : 0, h = 18 + r() * 14;
        x.fillStyle = `hsl(${h},${45 + r() * 15}%,${36 + r() * 10}%)`; x.fillRect(k * fw + o + 3, f * fh + 3, fw - 6, fh - 6);
      }
      for (let i = 0; i < 6000; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.12})`; x.fillRect(r() * S, r() * S, 2, 2); }
    } else if (tipo === 'concreto') { ruido('#a9a8a3', 0.18, 26000, 2); for (let i = 0; i < 60; i++) { x.fillStyle = 'rgba(60,60,60,.25)'; x.beginPath(); x.arc(r() * S, r() * S, 1 + r() * 2, 0, 7); x.fill(); } }
    else if (tipo === 'madera' || tipo === 'parquet') {
      x.fillStyle = '#b07d4f'; x.fillRect(0, 0, S, S);
      const tablas = tipo === 'parquet' ? 8 : 4, tw = S / tablas;
      for (let t = 0; t < tablas; t++) {
        x.fillStyle = `hsl(${26 + r() * 6},${42 + r() * 10}%,${40 + r() * 10}%)`; x.fillRect(t * tw, 0, tw, S);
        for (let l = 0; l < 26; l++) { x.strokeStyle = `rgba(70,40,20,${0.08 + r() * 0.14})`; x.lineWidth = 1 + r() * 2; x.beginPath(); const xx = t * tw + r() * tw; x.moveTo(xx, 0); x.bezierCurveTo(xx + (r() - .5) * 20, S / 3, xx + (r() - .5) * 20, 2 * S / 3, xx + (r() - .5) * 10, S); x.stroke(); }
        x.fillStyle = 'rgba(40,20,10,.5)'; x.fillRect(t * tw, 0, 2, S);
        if (tipo === 'parquet') { const y0 = r() * S; x.fillRect(t * tw, y0, tw, 2); }
      }
    } else if (tipo === 'porcelanato') {
      ruido('#e7e3dc', 0.05, 8000, 2); x.strokeStyle = '#b9b4ab'; x.lineWidth = 3;
      for (let i = 0; i <= 2; i++) { x.beginPath(); x.moveTo(i * S / 2, 0); x.lineTo(i * S / 2, S); x.stroke(); x.beginPath(); x.moveTo(0, i * S / 2); x.lineTo(S, i * S / 2); x.stroke(); }
    } else if (tipo === 'piedra') {
      x.fillStyle = '#8f8a82'; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 40; i++) { x.fillStyle = `hsl(${30 + r() * 20},${8 + r() * 10}%,${45 + r() * 20}%)`; x.beginPath(); const cx = r() * S, cy = r() * S, rr = 30 + r() * 45; for (let k = 0; k < 7; k++) { const a = k / 7 * 6.283, q = rr * (0.7 + r() * 0.3); x.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); } x.closePath(); x.fill(); x.strokeStyle = 'rgba(40,40,40,.4)'; x.lineWidth = 3; x.stroke(); }
    } else if (tipo === 'pasto') { ruido('#5f8a3a', 0.25, 30000, 2); for (let i = 0; i < 5000; i++) { x.strokeStyle = `hsla(${85 + r() * 25},45%,${25 + r() * 25}%,.6)`; x.beginPath(); const a = r() * S, b = r() * S; x.moveTo(a, b); x.lineTo(a + (r() - .5) * 4, b - 4 - r() * 6); x.stroke(); } }
    else if (tipo === 'agua') { const gr = x.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#4f9fc9'); gr.addColorStop(1, '#2f7aa8'); x.fillStyle = gr; x.fillRect(0, 0, S, S); for (let i = 0; i < 200; i++) { x.strokeStyle = 'rgba(255,255,255,.18)'; x.lineWidth = 2; x.beginPath(); const a = r() * S, b = r() * S; x.moveTo(a, b); x.quadraticCurveTo(a + 20, b - 6, a + 40, b); x.stroke(); } }
    else if (tipo === 'marmol') { ruido('#efedea', 0.04, 6000, 2); for (let i = 0; i < 18; i++) { x.strokeStyle = `rgba(120,120,125,${0.1 + r() * 0.2})`; x.lineWidth = 1 + r() * 2.5; x.beginPath(); let a = r() * S, b = 0; x.moveTo(a, b); while (b < S) { a += (r() - .5) * 40; b += 20 + r() * 30; x.lineTo(a, b); } x.stroke(); } }
    else if (tipo === 'tejas') { x.fillStyle = '#9b4a2c'; x.fillRect(0, 0, S, S); const fh = S / 6; for (let f = 0; f < 6; f++) for (let k = -1; k < 7; k++) { const o = f % 2 ? S / 12 : 0; const gx = x.createLinearGradient(0, f * fh, 0, f * fh + fh); gx.addColorStop(0, `hsl(${15 + r() * 6},55%,${42 + r() * 6}%)`); gx.addColorStop(1, `hsl(${12 + r() * 6},55%,${28 + r() * 6}%)`); x.fillStyle = gx; x.beginPath(); x.ellipse(k * S / 6 + o + S / 12, f * fh + fh * 0.55, S / 13, fh * 0.6, 0, 0, Math.PI); x.fill(); } }
    return c;
  }

  // ---------------- dibujo ----------------
  const VS_CARA = `
    attribute vec3 aP; attribute vec3 aN; attribute vec2 aUV; attribute vec4 aT;
    uniform mat4 uVP; uniform float uFlip; uniform mat4 uLS;
    varying vec3 vN; varying vec2 vUV; varying vec4 vT; varying vec3 vP; varying vec4 vLS;
    void main(){ vN = aN * uFlip; vUV = aUV; vT = aT; vP = aP; vLS = uLS * vec4(aP,1.0); gl_Position = uVP * vec4(aP,1.0); }`;
  const FS_CARA = `
    precision mediump float;
    varying vec3 vN; varying vec2 vUV; varying vec4 vT; varying vec3 vP; varying vec4 vLS;
    uniform vec4 uC; uniform sampler2D uTex; uniform float uUsaTex; uniform vec3 uLuz; uniform float uRayos; uniform vec3 uOjo;
    uniform vec4 uPlano; uniform float uCorta; uniform float uPoche; uniform vec3 uColPoche;
    uniform sampler2D uSombra; uniform float uConSol; uniform float uSoloSombra; uniform float uTexel;
    float prof(vec2 uv){ vec4 c = texture2D(uSombra, uv); return dot(c, vec4(1.0, 1.0/255.0, 1.0/65025.0, 1.0/16581375.0)); }
    // 0 = al sol, 1 = en sombra (con borde suave)
    float sombra(vec3 n){
      vec3 q = vLS.xyz / vLS.w * 0.5 + 0.5;
      if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0 || q.z > 1.0) return 0.0;
      float b = max(0.0025 * (1.0 - dot(n, uLuz)), 0.0008), s = 0.0;
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += (q.z - b > prof(q.xy + vec2(float(i), float(j)) * uTexel)) ? 1.0 : 0.0;
      return s / 9.0;
    }
    void main(){
      // plano de sección: se quita lo que queda delante del plano
      if (uCorta > 0.5 && dot(vP, uPlano.xyz) < uPlano.w - 0.0005) discard;
      // relleno del corte (lo que se ve del interior de muros y losas cortados)
      if (uPoche > 0.5) { gl_FragColor = vec4(uColPoche, 1.0); return; }
      if (uSoloSombra > 0.5) { gl_FragColor = vec4(0.05, 0.06, 0.09, sombra(vec3(0.0,0.0,1.0)) * 0.32); return; }
      vec4 b = uC;
      if (uUsaTex > 0.5) b *= texture2D(uTex, vUV);
      vec3 n = normalize(vN);
      float l = 0.62 + 0.30 * max(dot(n, uLuz), 0.0) + 0.08 * max(dot(n, normalize(vec3(-0.4,-0.2,0.6))), 0.0);
      if (uConSol > 0.5) { float d = max(dot(n, uLuz), 0.0); float sh = d > 0.0 ? sombra(n) : 1.0; l = 0.50 + 0.12 * max(n.z, 0.0) + 0.55 * d * (1.0 - 0.85 * sh); }
      vec3 c = b.rgb * l;
      c = mix(c, vT.rgb, vT.a);
      float a = b.a * (uRayos > 0.5 ? 0.45 : 1.0);
      gl_FragColor = vec4(c, a);
    }`;
  // profundidad vista desde el sol (para las sombras), guardada en RGBA
  const VS_SOM = `attribute vec3 aP; uniform mat4 uLS; void main(){ gl_Position = uLS * vec4(aP,1.0); }`;
  const FS_SOM = `precision highp float;
    void main(){ vec4 e = fract(vec4(1.0, 255.0, 65025.0, 16581375.0) * gl_FragCoord.z); e -= e.yzww * vec4(1.0/255.0, 1.0/255.0, 1.0/255.0, 0.0); gl_FragColor = e; }`;
  // líneas con grosor en píxeles: cada arista es un rectángulo que mira a la cámara
  const VS_LIN = `
    attribute vec3 aA; attribute vec3 aB; attribute vec2 aL; attribute vec4 aC;
    uniform mat4 uVP; uniform vec2 uRes; uniform float uAncho; uniform float uSesgo;
    varying vec4 vC; varying vec3 vW;
    void main(){
      vW = aL.y < 0.5 ? aA : aB;
      vec4 a = uVP * vec4(aA,1.0); vec4 b = uVP * vec4(aB,1.0);
      float e = 0.0001;
      if (a.w < e) { a = mix(a, b, (e - a.w) / (b.w - a.w)); }
      if (b.w < e) { b = mix(b, a, (e - b.w) / (a.w - b.w)); }
      vec4 p = aL.y < 0.5 ? a : b;
      vec2 sa = a.xy / a.w * uRes, sb = b.xy / b.w * uRes;
      vec2 d = sb - sa; float L = length(d); d = L > 0.0001 ? d / L : vec2(1.0, 0.0);
      vec2 nrm = vec2(-d.y, d.x);
      float w = uAncho * aC.a; // alfa del color guarda el grosor relativo
      p.xy += nrm * aL.x * w / uRes * p.w;
      p.z -= uSesgo * p.w;
      gl_Position = p; vC = vec4(aC.rgb, 1.0);
    }`;
  const FS_LIN = `precision mediump float; varying vec4 vC; varying vec3 vW; uniform float uAlfa; uniform vec4 uPlano; uniform float uCorta;
    void main(){ if (uCorta > 0.5 && dot(vW, uPlano.xyz) < uPlano.w - 0.0005) discard; gl_FragColor = vec4(vC.rgb, uAlfa); }`;

  class Visor {
    constructor(canvas) {
      this.cv = canvas;
      const op = { antialias: true, alpha: true, premultipliedAlpha: false, preserveDrawingBuffer: false };
      const gl = canvas.getContext('webgl', op) || canvas.getContext('experimental-webgl', op);
      if (!gl) throw new Error('Este equipo no tiene WebGL');
      this.gl = gl;
      this.pC = this._prog(VS_CARA, FS_CARA); this.pL = this._prog(VS_LIN, FS_LIN); this.pS = this._prog(VS_SOM, FS_SOM);
      this.sol = null; this._caja = null; // sol = { dir:[x,y,z] hacia el sol }
      this.bufCaras = []; this.bufLin = null; this.bufEjes = null; this.texs = new Map();
      this.rayos = false; this.verEjes = true; this.dpr = 1;
      this.corte = null; this.bufCorte = null; // corte = { n:[x,y,z], d } (se ve lo que cumple n·p >= d)
      gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
      this._ejes();
    }
    _prog(vs, fs) {
      const gl = this.gl, mk = (t, s) => { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); return sh; };
      const p = gl.createProgram(); gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES), m = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); p.a = {}; p.u = {};
      for (let i = 0; i < n; i++) { const a = gl.getActiveAttrib(p, i); p.a[a.name] = gl.getAttribLocation(p, a.name); }
      for (let i = 0; i < m; i++) { const u = gl.getActiveUniform(p, i); p.u[u.name] = gl.getUniformLocation(p, u.name); }
      return p;
    }
    tex(tipo) {
      if (this.texs.has(tipo)) return this.texs.get(tipo);
      const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, texCanvas(tipo));
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic'); if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      this.texs.set(tipo, t); return t;
    }
    _buf(data) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
    _lineas(segs) { // segs: [ax,ay,az,bx,by,bz,r,g,b,grosor]... (en bloques, como las caras)
      const n = segs.length / 10;
      if (n > 10000) { const partes = []; for (let i = 0; i < n; i += 10000) partes.push(this._lineas(segs.subarray ? segs.subarray(i * 10, Math.min(n, i + 10000) * 10) : segs.slice(i * 10, Math.min(n, i + 10000) * 10))); return { partes, b: null, n: 0 }; }
      const d = new Float32Array(n * 6 * 12); let o = 0;
      const esq = [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]];
      for (let i = 0; i < n; i++) {
        const s = i * 10;
        for (const [l, e] of esq) { d[o++] = segs[s]; d[o++] = segs[s + 1]; d[o++] = segs[s + 2]; d[o++] = segs[s + 3]; d[o++] = segs[s + 4]; d[o++] = segs[s + 5]; d[o++] = l; d[o++] = e; d[o++] = segs[s + 6]; d[o++] = segs[s + 7]; d[o++] = segs[s + 8]; d[o++] = segs[s + 9]; }
      }
      return { b: this._buf(d), n: n * 6 };
    }
    _ejes() {
      const L = 2000, s = [];
      const ej = [[1, 0, 0, [0.85, 0.2, 0.2]], [0, 1, 0, [0.2, 0.62, 0.25]], [0, 0, 1, [0.2, 0.35, 0.9]]];
      for (const [x, y, z, c] of ej) {
        s.push(0, 0, 0, x * L, y * L, z * L, c[0], c[1], c[2], 1);
        // parte negativa punteada
        for (let k = 0; k < 400; k++) { const a = -k * 0.5 - 0.1, b = a - 0.25; s.push(x * a, y * a, z * a, x * b, y * b, z * b, c[0], c[1], c[2], 0.8); }
      }
      this._borrarLin(this.bufEjes);
      this.bufEjes = this._lineas(s);
    }
    // Construye los búferes a partir del modelo (solo cuando cambia la geometría).
    // La selección, el resaltado, el grupo abierto y el corte NO pasan por aquí: van en estado(), que solo
    // reescribe el color de las caras que cambiaron y las líneas. Así seleccionar o pasar el lápiz por
    // encima no vuelve a armar todo el modelo (en modelos pesados eso tomaba medio segundo o más).
    // est: {selCaras:Set, selAristas:Set, selGrupos:Set, contexto, verSuaves, corte}
    construir(m, est) {
      const gl = this.gl;
      // un mismo búfer puede servir a las dos caras (frente y reverso): se borra una sola vez
      for (const b of new Set(this.bufCaras.map(x => x.b))) gl.deleteBuffer(b);
      for (const b of new Set(this.bufCaras.map(x => x.t))) if (b) gl.deleteBuffer(b);
      this.bufCaras = []; this._bloques = []; this._claveCorte = null; this._cajaN = null;
      // Memoria: los datos se escriben directo en Float32Array (sin listas intermedias) y,
      // cuando el frente y el reverso usan la misma escala de textura, comparten el mismo búfer.
      const matDe = id => MAT.get(id) || MAT.get(0);
      const grupos = new Map();
      // claves numéricas (más rápidas que armar textos por cada cara)
      const grupo = (k, lados) => { let g = grupos.get(k); if (!g) grupos.set(k, g = { lados, caras: [], n: 0, tam: 1 }); return g; };
      for (const f of m.f.values()) {
        if (m.oculto(f)) continue;
        const tri = m.triangulos(f), nt = tri.length; if (!nt) continue;
        const A = matDe(f.mat), B = matDe(f.matB), ta = A.tam || 1, tb = B.tam || 1;
        if (ta === tb) { const g = grupo(A.id * 100003 + B.id, null); if (!g.lados) g.lados = [[1, A], [-1, B]]; g.tam = ta; g.caras.push(f); g.n += nt; }
        else {
          const g1 = grupo(-(A.id * 2 + 1), null); if (!g1.lados) g1.lados = [[1, A]]; g1.tam = ta; g1.caras.push(f); g1.n += nt;
          const g2 = grupo(-(B.id * 2 + 2), null); if (!g2.lados) g2.lados = [[-1, B]]; g2.tam = tb; g2.caras.push(f); g2.n += nt;
        }
      }
      // normales suaves por grupo de suavizado: en arreglos por número de vértice (casi siempre un solo grupo
      // por vértice); los vértices compartidos por dos grupos distintos van aparte.
      const S = m.sig + 1, sgV = new Int32Array(S), nS = new Float32Array(S * 3); let extra = null;
      for (const f of m.f.values()) {
        const sg = f.sg; if (!sg || m.oculto(f)) continue; const n = f.n;
        for (const L of f.loops) for (const v of L) {
          if (v >= S) continue;
          const s0 = sgV[v];
          if (s0 === 0 || s0 === sg) { sgV[v] = sg; const i = v * 3; nS[i] += n[0]; nS[i + 1] += n[1]; nS[i + 2] += n[2]; }
          else {
            if (!extra) extra = new Map(); let mm = extra.get(sg); if (!mm) extra.set(sg, mm = new Map());
            const a = mm.get(v); if (a) { a[0] += n[0]; a[1] += n[1]; a[2] += n[2]; } else mm.set(v, [n[0], n[1], n[2]]);
          }
        }
      }
      for (let v = 0; v < S; v++) if (sgV[v]) { const i = v * 3, l = Math.hypot(nS[i], nS[i + 1], nS[i + 2]) || 1; nS[i] /= l; nS[i + 1] /= l; nS[i + 2] /= l; }
      if (extra) for (const mm of extra.values()) for (const a of mm.values()) { const l = Math.hypot(a[0], a[1], a[2]) || 1; a[0] /= l; a[1] /= l; a[2] /= l; }
      // en bloques de hasta ~60 mil vértices: las tarjetas gráficas de tabletas sencillas
      // fallan o se quedan sin memoria con un búfer gigante
      const LIM = 60000, bloques = [];
      for (const g of grupos.values()) {
        let b = null;
        for (const f of g.caras) { const t = m.triangulos(f).length; if (!b || b.n + t > LIM) bloques.push(b = { lados: g.lados, tam: g.tam, caras: [], n: 0 }); b.caras.push(f); b.n += t; }
      }
      for (const g of bloques) {
        // geometría (posición, normal, coordenadas de textura): 8 números por vértice
        const d = new Float32Array(g.n * 8); let o = 0; const tam = g.tam;
        const ini = new Int32Array(g.caras.length + 1); let vi = 0;
        for (let k = 0; k < g.caras.length; k++) {
          const f = g.caras[k], tri = m.triangulos(f), sg = f.sg, fn = f.n;
          ini[k] = vi; vi += tri.length;
          const [u, v] = ejesPlano(fn), mm = sg && extra ? extra.get(sg) : null;
          for (let i = 0; i < tri.length; i++) {
            const id = tri[i], p = m.P(id);
            let nx = fn[0], ny = fn[1], nz = fn[2];
            if (sg) { if (id < S && sgV[id] === sg) { const j = id * 3; nx = nS[j]; ny = nS[j + 1]; nz = nS[j + 2]; } else if (mm) { const a = mm.get(id); if (a) { nx = a[0]; ny = a[1]; nz = a[2]; } } }
            d[o++] = p[0]; d[o++] = p[1]; d[o++] = p[2]; d[o++] = nx; d[o++] = ny; d[o++] = nz;
            d[o++] = (p[0] * u[0] + p[1] * u[1] + p[2] * u[2]) / tam; d[o++] = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / tam;
          }
        }
        ini[g.caras.length] = vi;
        for (let q = 0; q < d.length; q += 8) { const c = this._cajaN || (this._cajaN = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]); for (let a = 0; a < 3; a++) { if (d[q + a] < c[a]) c[a] = d[q + a]; if (d[q + a] > c[a + 3]) c[a + 3] = d[q + a]; } }
        const buf = this._buf(d);
        // color de resaltado (selección, fuera del grupo abierto): búfer aparte, se actualiza sin tocar la geometría
        const B = { caras: g.caras, ini, tinte: new Uint8Array(g.caras.length), t: null };
        B.t = this._buf(new Float32Array(g.n * 4)); gl.bindBuffer(gl.ARRAY_BUFFER, B.t);
        this._bloques.push(B);
        for (const [lado, mat] of g.lados) this.bufCaras.push({ b: buf, t: B.t, n: g.n, mat, lado });
      }
      this._tintes(m, est, true);
      this._lineasDe(m, est);
      this._caja = this._cajaN; this._cajaN = null; this._somVer = -1;
    }
    // mapa de sombras: el modelo visto desde el sol (solo se rehace si cambia el sol o la geometría)
    _mapaSol() {
      const gl = this.gl, S = 2048, c = this._caja; if (!c || !this.sol) return null;
      if (!this._fb) {
        this._fb = gl.createFramebuffer(); this._tS = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this._tS);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, S, S);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this._fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this._tS, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      }
      const clave = this.sol.dir.join() + '|' + c.join();
      if (this._somClave === clave && this._somVer === 0) return this._LS;
      const ctr = [(c[0] + c[3]) / 2, (c[1] + c[4]) / 2, (c[2] + c[5]) / 2], r = Math.max(1, Math.hypot(c[3] - c[0], c[4] - c[1], c[5] - c[2]) / 2) * 1.6;
      const d = V.norm(this.sol.dir), up = Math.abs(d[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1];
      const LS = M4.mul(M4.orto(2 * r, 2 * r, 0.01, 4 * r), M4.mirar(V.add(ctr, V.mul(d, 2 * r)), V.neg(d), up));
      gl.bindFramebuffer(gl.FRAMEBUFFER, this._fb); gl.viewport(0, 0, S, S);
      gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.clearColor(0, 0, 0, 0);
      const p = this.pS; gl.useProgram(p); gl.uniformMatrix4fv(p.u.uLS, false, LS);
      gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.enableVertexAttribArray(p.a.aP);
      const hechos = new Set();
      for (const b of this.bufCaras) { if (hechos.has(b.b) || (b.mat.alfa && b.mat.alfa < 0.6)) continue; hechos.add(b.b); gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.vertexAttribPointer(p.a.aP, 3, gl.FLOAT, false, 32, 0); gl.drawArrays(gl.TRIANGLES, 0, b.n); }
      gl.disableVertexAttribArray(p.a.aP); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      this._somClave = clave; this._somVer = 0; this._LS = LS; this._somR = r; this._somC = ctr; return LS;
    }
    // Solo cambió la selección, el resaltado, el grupo abierto, el corte o cómo se ven las aristas.
    estado(m, est) { this._tintes(m, est, false); this._lineasDe(m, est); }
    _tintes(m, est, todo) {
      const gl = this.gl, sel = est.selCaras, sg = est.selGrupos, ctx = est.contexto;
      const COL = [null, new Float32Array([0.25, 0.45, 0.95, 0.38]), new Float32Array([1, 1, 1, 0.55])];
      for (const B of this._bloques || []) {
        const C = B.caras, T = B.tinte; let a = -1;
        gl.bindBuffer(gl.ARRAY_BUFFER, B.t);
        // escribe juntas las caras seguidas que cambiaron
        const volcar = hasta => {
          if (a < 0) return;
          const v0 = B.ini[a], v1 = B.ini[hasta], arr = new Float32Array((v1 - v0) * 4);
          for (let k = a; k < hasta; k++) { const c = COL[T[k]]; if (!c) continue; for (let v = B.ini[k] - v0, e = B.ini[k + 1] - v0; v < e; v++) arr.set(c, v * 4); }
          gl.bufferSubData(gl.ARRAY_BUFFER, v0 * 16, arr); a = -1;
        };
        for (let k = 0; k < C.length; k++) {
          const f = C[k];
          const t = sel.has(f.id) || (sg && sg.has(f.g)) ? 1 : (ctx && f.g !== ctx ? 2 : 0);
          if (t !== T[k] || (todo && t)) { T[k] = t; if (a < 0) a = k; }
          else volcar(k);
        }
        volcar(C.length);
      }
    }
    _lineasDe(m, est) {
      this._borrarLin(this.bufLin); this.bufLin = null;
      const ctx = est.contexto;
      // aristas
      const selE = est.selAristas;
      // modo liviano (modelos muy pesados): solo las aristas elegidas
      const verArista = e => !(e.s && !est.verSuaves) && !m.oculto(e) && (!this.liviano || selE.has(e.id) || (est.selGrupos && est.selGrupos.has(e.g)));
      let ne = 0; for (const e of m.e.values()) if (verArista(e)) ne++;
      const s = new Float32Array(ne * 10); let o = 0;
      for (const e of m.e.values()) {
        if (!verArista(e)) continue;
        const enCtx = ctx ? e.g === ctx : true;
        const marcada = selE.has(e.id) || (est.selGrupos && est.selGrupos.has(e.g));
        const a = m.P(e.a), b = m.P(e.b);
        let c0 = 0.1, c1 = 0.1, c2 = 0.12, w = 1;
        if (marcada) { c0 = 0.15; c1 = 0.4; c2 = 1; w = 2; }
        else if (!enCtx) { c0 = 0.55; c1 = 0.56; c2 = 0.6; w = 0.85; }
        else if (e.s) { c0 = 0.55; c1 = 0.55; c2 = 0.6; w = 0.7; }
        else if (!m.ef.get(e.id).size) { w = 1.15; }
        s[o++] = a[0]; s[o++] = a[1]; s[o++] = a[2]; s[o++] = b[0]; s[o++] = b[1]; s[o++] = b[2]; s[o++] = c0; s[o++] = c1; s[o++] = c2; s[o++] = w;
      }
      this.bufLin = ne ? this._lineas(s) : null;
      // contorno grueso donde el plano de sección corta las caras (solo si el corte cambió o la geometría)
      const ct = est.corte || null, clave = ct ? ct.n.join(',') + '|' + ct.d + '|' + m.cambio : '';
      if (clave !== this._claveCorte || !ct) {
        if (this.bufCorte) { this._borrarLin(this.bufCorte); this.bufCorte = null; }
        if (ct) { const sc = segmentosCorte(m, ct); if (sc.length) this.bufCorte = this._lineas(sc); }
        this._claveCorte = clave;
      }
      this.corte = ct;
    }
    _borrarLin(b) { if (!b) return; if (b.partes) b.partes.forEach(x => this._borrarLin(x)); else if (b.b) this.gl.deleteBuffer(b.b); }
    tamano(w, h, dpr) {
      this.dpr = dpr; const W = Math.round(w * dpr), Hh = Math.round(h * dpr);
      if (this.cv.width !== W || this.cv.height !== Hh) { this.cv.width = W; this.cv.height = Hh; }
    }
    dibujar(cam) {
      const gl = this.gl, vp = cam.matrices();
      const LS = this.sol && !this.rayos ? this._mapaSol() : null;
      gl.viewport(0, 0, this.cv.width, this.cv.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // caras
      const p = this.pC; gl.useProgram(p);
      gl.uniformMatrix4fv(p.u.uVP, false, vp);
      gl.uniform3fv(p.u.uLuz, LS ? V.norm(this.sol.dir) : V.norm([0.35, -0.55, 0.75]));
      gl.uniform1f(p.u.uConSol, LS ? 1 : 0); gl.uniform1f(p.u.uSoloSombra, 0);
      if (LS) { gl.uniformMatrix4fv(p.u.uLS, false, LS); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this._tS); gl.uniform1i(p.u.uSombra, 1); gl.uniform1f(p.u.uTexel, 1 / 2048); gl.activeTexture(gl.TEXTURE0); }
      else gl.uniformMatrix4fv(p.u.uLS, false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
      gl.uniform1f(p.u.uRayos, this.rayos ? 1 : 0);
      const ct = this.corte;
      gl.uniform1f(p.u.uCorta, ct ? 1 : 0);
      if (ct) gl.uniform4f(p.u.uPlano, ct.n[0], ct.n[1], ct.n[2], ct.d);
      gl.uniform3f(p.u.uColPoche, 0.24, 0.24, 0.27);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
      gl.enable(gl.CULL_FACE);
      const stride = 32;
      const dib = (b) => {
        const mat = b.mat, lado = b.lado;
        gl.cullFace(lado > 0 ? gl.BACK : gl.FRONT);
        gl.uniform1f(p.u.uFlip, lado);
        const poche = ct && lado < 0 && !this.rayos;
        gl.uniform1f(p.u.uPoche, poche ? 1 : 0);
        // lo cortado gana si coincide con otra cara (un mueble pegado al muro): si no, el muro lo tapa
        if (poche) gl.polygonOffset(-1, -1); else gl.polygonOffset(1, 1);
        const c = hexRGB(lado < 0 && mat.id === 0 ? mat.reverso : mat.color);
        gl.uniform4f(p.u.uC, c[0], c[1], c[2], mat.alfa || 1);
        if (mat.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex(mat.tex)); gl.uniform1i(p.u.uTex, 0); gl.uniform1f(p.u.uUsaTex, 1); } else gl.uniform1f(p.u.uUsaTex, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.b);
        gl.enableVertexAttribArray(p.a.aP); gl.vertexAttribPointer(p.a.aP, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(p.a.aN); gl.vertexAttribPointer(p.a.aN, 3, gl.FLOAT, false, stride, 12);
        gl.enableVertexAttribArray(p.a.aUV); gl.vertexAttribPointer(p.a.aUV, 2, gl.FLOAT, false, stride, 24);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.t);
        gl.enableVertexAttribArray(p.a.aT); gl.vertexAttribPointer(p.a.aT, 4, gl.FLOAT, false, 16, 0);
        gl.drawArrays(gl.TRIANGLES, 0, b.n);
      };
      const transp = b => this.rayos || (b.mat.alfa && b.mat.alfa < 1);
      gl.disable(gl.BLEND); gl.depthMask(true);
      for (const b of this.bufCaras) if (!transp(b)) dib(b);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      for (const b of this.bufCaras) if (transp(b)) dib(b);
      // sombra sobre el suelo (donde no hay piso modelado): un plano que solo oscurece
      if (LS) {
        const c = this._somC, r = this._somR * 1.4, z = (this._caja ? this._caja[2] : 0) - 0.003;
        if (!this._suelo || this._sueloK !== c.join() + r) {
          if (this._suelo) gl.deleteBuffer(this._suelo);
          const P = [[c[0] - r, c[1] - r], [c[0] + r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] - r], [c[0] + r, c[1] + r], [c[0] - r, c[1] + r]], d = new Float32Array(6 * 8);
          P.forEach((q, i) => d.set([q[0], q[1], z, 0, 0, 1, 0, 0], i * 8)); this._suelo = this._buf(d); this._sueloK = c.join() + r;
          if (!this._sueloT) this._sueloT = this._buf(new Float32Array(6 * 4));
        }
        gl.uniform1f(p.u.uSoloSombra, 1); gl.uniform1f(p.u.uFlip, 1); gl.uniform1f(p.u.uPoche, 0); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2, 2);
        gl.bindBuffer(gl.ARRAY_BUFFER, this._suelo);
        gl.vertexAttribPointer(p.a.aP, 3, gl.FLOAT, false, stride, 0); gl.vertexAttribPointer(p.a.aN, 3, gl.FLOAT, false, stride, 12); gl.vertexAttribPointer(p.a.aUV, 2, gl.FLOAT, false, stride, 24);
        gl.bindBuffer(gl.ARRAY_BUFFER, this._sueloT); gl.vertexAttribPointer(p.a.aT, 4, gl.FLOAT, false, 16, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6); gl.uniform1f(p.u.uSoloSombra, 0);
      }
      gl.depthMask(true); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.CULL_FACE);
      for (const k of ['aP', 'aN', 'aUV', 'aT']) gl.disableVertexAttribArray(p.a[k]);
      // líneas
      const q = this.pL; gl.useProgram(q);
      gl.uniformMatrix4fv(q.u.uVP, false, vp);
      gl.uniform2f(q.u.uRes, this.cv.width / 2, this.cv.height / 2);
      const linea = (b, ancho, sesgo, alfa, corta) => {
        if (!b) return;
        if (b.partes) { for (const x of b.partes) linea(x, ancho, sesgo, alfa, corta); return; }
        gl.uniform1f(q.u.uCorta, corta && ct ? 1 : 0);
        if (ct) gl.uniform4f(q.u.uPlano, ct.n[0], ct.n[1], ct.n[2], ct.d);
        gl.uniform1f(q.u.uAncho, ancho * this.dpr / 2); gl.uniform1f(q.u.uSesgo, sesgo); gl.uniform1f(q.u.uAlfa, alfa);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.b); const st = 48;
        gl.enableVertexAttribArray(q.a.aA); gl.vertexAttribPointer(q.a.aA, 3, gl.FLOAT, false, st, 0);
        gl.enableVertexAttribArray(q.a.aB); gl.vertexAttribPointer(q.a.aB, 3, gl.FLOAT, false, st, 12);
        gl.enableVertexAttribArray(q.a.aL); gl.vertexAttribPointer(q.a.aL, 2, gl.FLOAT, false, st, 24);
        gl.enableVertexAttribArray(q.a.aC); gl.vertexAttribPointer(q.a.aC, 4, gl.FLOAT, false, st, 32);
        gl.drawArrays(gl.TRIANGLES, 0, b.n);
      };
      gl.enable(gl.BLEND);
      if (this.verEjes) linea(this.bufEjes, 1.4, 0.00002, 0.9);
      linea(this.bufLin, 1.5, 0.00004, 1, true);
      if (ct) linea(this.bufCorte, 1.5, 0.00008, 1, false);
      for (const k of ['aA', 'aB', 'aL', 'aC']) gl.disableVertexAttribArray(q.a[k]);
    }
  }

  // Segmentos donde un plano corta las caras del modelo (para el contorno grueso del corte)
  function segmentosCorte(m, ct) {
    const n = ct.n, d = ct.d, s = [], W = 2.3, eps = 1e-7;
    for (const f of m.f.values()) {
      if (m.oculto(f)) continue;
      const dir = V.cross(f.n, n); const Ld = V.len(dir); if (Ld < 1e-6) continue; // cara paralela al plano
      const u = V.mul(dir, 1 / Ld), pts = [];
      for (const L of f.loops) for (let i = 0; i < L.length; i++) {
        const A = m.P(L[i]), B = m.P(L[(i + 1) % L.length]);
        const da = V.dot(A, n) - d, db = V.dot(B, n) - d;
        if ((da > eps && db > eps) || (da < -eps && db < -eps)) continue;
        if (Math.abs(da - db) < 1e-12) continue; // arista sobre el plano
        // regla semiabierta para no contar dos veces un vértice sobre el plano
        if (!((da <= 0 && db > 0) || (db <= 0 && da > 0))) continue;
        const t = da / (da - db), P = V.add(A, V.mul(V.sub(B, A), t));
        pts.push([V.dot(P, u), P]);
      }
      if (pts.length < 2) continue;
      pts.sort((a, b) => a[0] - b[0]);
      for (let i = 0; i + 1 < pts.length; i += 2) { const a = pts[i][1], b = pts[i + 1][1]; s.push(a[0], a[1], a[2], b[0], b[1], b[2], 0.05, 0.05, 0.07, W); }
    }
    return s;
  }

  Object.assign(G.R3, { segmentosCorte, Camara, Visor, MATERIALES, MAT, texCanvas, hexRGB, M4 });
})(window);
