// ArkiPro / OXEN PRO — señalización de seguridad (INDECI · NTP 399.010-1)
// Cada señal se dibuja a todo color en una caja de 1 × 1 (centro en 0,0); en el plano mide «mm» milímetros de papel.
// También dibuja la leyenda (tabla) y los detalles de instalación que van en las láminas.
'use strict';

const Senales = (() => {
  const VERDE = '#00843D', ROJO = '#D3202A', AZUL = '#0B4EA2', AMAR = '#FFCC00', NEGRO = '#1A1A1A', BL = '#FFFFFF', NAR = '#F28C00';
  const F = 'Arial, Helvetica, sans-serif';
  // ayudas de dibujo (en unidades de la señal)
  const caja = (c, x, y, w, h, r, fill, stroke, lw) => {
    c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h);
    if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.03; c.stroke(); }
  };
  const circ = (c, x, y, r, fill, stroke, lw) => { c.beginPath(); c.arc(x, y, r, 0, 6.2832); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.03; c.stroke(); } };
  const pol = (c, pts, fill, stroke, lw) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.03; c.stroke(); } };
  const lin = (c, pts, color, lw) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.strokeStyle = color; c.lineWidth = lw; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); };
  const txt = (c, t, x, y, tam, color, peso = 700, ancho) => {
    c.font = `${peso} ${tam}px ${F}`; c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (ancho) { const w = c.measureText(t).width; if (w > ancho) { c.save(); c.translate(x, y); c.scale(ancho / w, 1); c.fillText(t, 0, 0); c.restore(); return; } }
    c.fillText(t, x, y);
  };
  const flecha = (c, x0, x1, y, alto, color) => { // flecha gruesa → (o ← si x1 < x0)
    const d = Math.sign(x1 - x0), cab = alto * 0.9;
    pol(c, [[x0, y - alto * 0.22], [x1 - d * cab, y - alto * 0.22], [x1 - d * cab, y - alto * 0.5], [x1, y], [x1 - d * cab, y + alto * 0.5], [x1 - d * cab, y + alto * 0.22], [x0, y + alto * 0.22]], color);
  };
  // personas (pictogramas)
  const hombre = (c, x, y, s, col) => { // de pie, centro en (x,y), alto ≈ s
    circ(c, x, y - s * 0.4, s * 0.1, col);
    caja(c, x - s * 0.17, y - s * 0.27, s * 0.34, s * 0.36, s * 0.06, col);
    caja(c, x - s * 0.15, y + 0.05 * s, s * 0.13, s * 0.42, s * 0.03, col); caja(c, x + s * 0.02, y + 0.05 * s, s * 0.13, s * 0.42, s * 0.03, col);
    caja(c, x - s * 0.25, y - s * 0.25, s * 0.07, s * 0.3, s * 0.03, col); caja(c, x + s * 0.18, y - s * 0.25, s * 0.07, s * 0.3, s * 0.03, col);
  };
  const mujer = (c, x, y, s, col) => {
    circ(c, x, y - s * 0.4, s * 0.1, col);
    pol(c, [[x - s * 0.1, y - s * 0.27], [x + s * 0.1, y - s * 0.27], [x + s * 0.24, y + s * 0.14], [x - s * 0.24, y + s * 0.14]], col);
    caja(c, x - s * 0.12, y + s * 0.12, s * 0.09, s * 0.35, s * 0.03, col); caja(c, x + s * 0.03, y + s * 0.12, s * 0.09, s * 0.35, s * 0.03, col);
    lin(c, [[x - s * 0.13, y - s * 0.22], [x - s * 0.26, y + s * 0.02]], col, s * 0.06); lin(c, [[x + s * 0.13, y - s * 0.22], [x + s * 0.26, y + s * 0.02]], col, s * 0.06);
  };
  const corredor = (c, x, y, s, col) => { // persona corriendo hacia la derecha
    circ(c, x + s * 0.12, y - s * 0.4, s * 0.09, col); const g = s * 0.1;
    lin(c, [[x + s * 0.06, y - s * 0.26], [x - s * 0.04, y + s * 0.02]], col, g * 1.3);
    lin(c, [[x - s * 0.04, y + s * 0.02], [x + s * 0.14, y + s * 0.2], [x + s * 0.1, y + s * 0.42]], col, g);
    lin(c, [[x - s * 0.04, y + s * 0.02], [x - s * 0.16, y + s * 0.24], [x - s * 0.34, y + s * 0.26]], col, g);
    lin(c, [[x + s * 0.06, y - s * 0.24], [x + s * 0.24, y - s * 0.1], [x + s * 0.34, y - s * 0.2]], col, g * 0.8);
    lin(c, [[x + s * 0.04, y - s * 0.22], [x - s * 0.14, y - s * 0.16], [x - s * 0.24, y - s * 0.02]], col, g * 0.8);
  };
  const prohibido = (c, r = 0.42) => { c.save(); c.strokeStyle = ROJO; c.lineWidth = r * 0.2; c.beginPath(); c.arc(0, -0.04, r, 0, 6.2832); c.stroke(); c.beginPath(); c.moveTo(-r * 0.7, -0.04 - r * 0.7); c.lineTo(r * 0.7, -0.04 + r * 0.7); c.stroke(); c.restore(); };
  const rect = (fondo, borde) => c => caja(c, -0.5, -0.34, 1, 0.68, 0.04, fondo, borde, 0.025); // 312 × 212 mm (proporción)
  const cuad = fondo => c => caja(c, -0.42, -0.42, 0.84, 0.84, 0.05, fondo);

  const lista = [
    { id: 'sn_extintor', nombre: 'Extintor', desc: 'EXTINTOR DE INCENDIOS PQS / CO2 / CLASE K', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      cuad(ROJO)(c);
      caja(c, -0.1, -0.22, 0.2, 0.42, 0.07, BL); caja(c, -0.05, -0.3, 0.1, 0.08, 0.01, BL);
      lin(c, [[0.04, -0.28], [0.2, -0.3], [0.24, -0.12], [0.2, 0.08]], BL, 0.045); caja(c, -0.17, -0.31, 0.12, 0.04, 0.01, BL);
      caja(c, -0.06, -0.08, 0.12, 0.16, 0.01, ROJO);
      txt(c, 'EXTINTOR', 0, 0.32, 0.11, BL, 800, 0.74);
    } },
    { id: 'sn_humo', nombre: 'Detector de humo', desc: 'DETECTOR DE HUMO FOTOELÉCTRICO', mat: '--', dim: '--', alt: 'TECHO', draw(c) {
      circ(c, 0, 0, 0.4, BL, NAR, 0.09); txt(c, 'H', 0, 0.02, 0.44, NAR, 800);
    } },
    { id: 'sn_temp', nombre: 'Detector de temperatura', desc: 'DETECTOR DE TEMPERATURA', mat: '--', dim: '--', alt: 'TECHO', draw(c) {
      circ(c, 0, 0, 0.4, BL, NEGRO, 0.07); txt(c, 'T', 0, 0.02, 0.44, NEGRO, 800);
    } },
    { id: 'sn_gabinete', nombre: 'Estación de alarma / gabinete', desc: 'ESTACIÓN DE ALARMA CONTRA INCENDIO CON PROTECCIÓN Y GABINETE CLASE III', mat: 'ACERO / VIDRIO', dim: '800 x 800 mm', alt: '1.70 m', draw(c) {
      caja(c, -0.46, -0.24, 0.92, 0.48, 0.02, BL, AZUL, 0.05);
      caja(c, -0.38, -0.16, 0.3, 0.32, 0.02, BL, AZUL, 0.045); caja(c, 0.08, -0.16, 0.3, 0.32, 0.02, BL, AZUL, 0.045);
      txt(c, 'F', -0.23, 0.01, 0.26, AZUL, 800); txt(c, 'F', 0.23, 0.01, 0.26, AZUL, 800);
    } },
    { id: 'sn_alarma', nombre: 'Alarma sonora con luz estroboscópica', desc: 'ALARMA SONORA CON LUZ ESTROBOSCÓPICA', mat: '--', dim: '--', alt: '2.40 m', draw(c) {
      cuad(ROJO)(c);
      caja(c, -0.3, -0.3, 0.6, 0.36, 0.02, null, BL, 0.04);
      caja(c, -0.2, -0.18, 0.12, 0.12, 0.01, BL); pol(c, [[-0.1, -0.2], [0.06, -0.28], [0.06, 0.04], [-0.1, -0.04]], BL);
      c.save(); c.strokeStyle = BL; c.lineWidth = 0.03; for (const r of [0.08, 0.14]) { c.beginPath(); c.arc(0.08, -0.12, r, -0.7, 0.7); c.stroke(); } c.restore();
      txt(c, 'ALARMA', 0, 0.18, 0.1, BL, 800, 0.74); txt(c, 'SONORA', 0, 0.31, 0.1, BL, 800, 0.74);
    } },
    { id: 'sn_rociador', nombre: 'Rociador automático', desc: 'ROCIADOR AUTOMÁTICO', mat: '--', dim: '--', alt: 'TECHO', draw(c) {
      circ(c, 0, 0, 0.36, BL, ROJO, 0.08); circ(c, 0, 0, 0.14, ROJO);
    } },
    { id: 'sn_pulsador', nombre: 'Pulsador de alarma', desc: 'SEÑAL DE PULSADOR DE ALARMA CONTRA INCENDIOS', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      cuad(NEGRO)(c);
      caja(c, -0.33, -0.33, 0.34, 0.34, 0.03, BL); circ(c, -0.16, -0.16, 0.08, ROJO);
      lin(c, [[0.0, -0.02], [-0.12, -0.12]], BL, 0.06); caja(c, -0.05, -0.06, 0.18, 0.14, 0.04, BL);
      // llama
      c.beginPath(); c.moveTo(0.24, -0.02); c.quadraticCurveTo(0.38, -0.12, 0.28, -0.32); c.quadraticCurveTo(0.26, -0.18, 0.2, -0.2); c.quadraticCurveTo(0.22, -0.28, 0.14, -0.34); c.quadraticCurveTo(0.12, -0.12, 0.08, -0.08); c.quadraticCurveTo(0.12, 0.02, 0.24, -0.02); c.fillStyle = BL; c.fill();
      txt(c, 'PULSADOR DE', 0, 0.2, 0.075, BL, 800, 0.74); txt(c, 'ALARMA', 0, 0.31, 0.075, BL, 800, 0.74);
    } },
    { id: 'sn_aforo', nombre: 'Cartel de aforo', desc: 'CARTEL DE AFORO', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c, n) {
      rect(AZUL)(c); caja(c, -0.46, -0.3, 0.92, 0.6, 0.03, null, BL, 0.02);
      txt(c, 'AFORO', 0, -0.15, 0.2, BL, 900, 0.8); txt(c, 'CAPACIDAD MÁXIMA', 0, 0.02, 0.085, BL, 800, 0.84);
      caja(c, -0.34, 0.1, 0.68, 0.14, 0.02, BL); txt(c, (n ? n : '___') + ' PERSONAS', 0, 0.175, 0.085, AZUL, 800, 0.6);
    } },
    { id: 'sn_salida', nombre: 'Salida de emergencia', desc: 'SALIDA DE EMERGENCIA', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      rect(VERDE)(c); caja(c, -0.46, -0.3, 0.92, 0.6, 0.03, null, BL, 0.02);
      txt(c, 'SALIDA', 0, -0.07, 0.27, BL, 900, 0.84); txt(c, 'DE EMERGENCIA', 0, 0.18, 0.09, BL, 800, 0.8);
    } },
    { id: 'sn_plano', nombre: 'Plano de evacuación', desc: 'CARTEL DE PLANO DE EVACUACIÓN', mat: 'ACRÍLICO', dim: '600 x 400 mm', alt: 'H: 1.40 m', draw(c) {
      caja(c, -0.46, -0.32, 0.92, 0.64, 0.02, BL, NEGRO, 0.04); caja(c, -0.44, -0.3, 0.88, 0.12, 0, VERDE);
      txt(c, 'PLANO DE', 0, -0.03, 0.1, NEGRO, 800, 0.8); txt(c, 'EVACUACIÓN', 0, 0.12, 0.1, NEGRO, 800, 0.8);
    } },
    { id: 'sn_zonasegura', nombre: 'Zona segura en caso de sismo', desc: 'ZONA SEGURA EN CASO DE SISMO', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      cuad(VERDE)(c); txt(c, 'S', 0, -0.06, 0.62, BL, 900);
      caja(c, -0.36, 0.24, 0.72, 0.13, 0.01, null, BL, 0.02);
      for (const d of [-1, 1]) flecha(c, d * 0.05, d * 0.32, 0.305, 0.08, BL);
      txt(c, 'ZONA SEGURA', 0, 0.305, 0.055, BL, 800, 0.3);
    } },
    { id: 'sn_luz', nombre: 'Luz de emergencia', desc: 'LUZ DE EMERGENCIA, BATERÍA AUTÓNOMA 16 HRS. DE RESPALDO', mat: 'PLÁSTICO', dim: '--', alt: 'TECHO / PARED', draw(c) {
      caja(c, -0.22, 0.04, 0.44, 0.3, 0.04, '#2E9DA8', ROJO, 0.05);
      for (const x of [-0.2, 0.2]) { circ(c, x, -0.16, 0.16, BL, ROJO, 0.06); circ(c, x, -0.16, 0.07, '#2E9DA8'); }
      caja(c, -0.06, -0.2, 0.12, 0.08, 0.01, ROJO); caja(c, -0.12, 0.14, 0.24, 0.08, 0.02, BL);
    } },
    { id: 'sn_botiquin', nombre: 'Botiquín', desc: 'BOTIQUÍN DE PRIMEROS AUXILIOS', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      cuad(VERDE)(c); caja(c, -0.07, -0.33, 0.14, 0.42, 0.01, BL); caja(c, -0.21, -0.19, 0.42, 0.14, 0.01, BL);
      txt(c, 'BOTIQUÍN', 0, 0.28, 0.11, BL, 800, 0.74);
    } },
    { id: 'sn_electrico', nombre: 'Riesgo eléctrico', desc: 'RIESGO ELÉCTRICO - TABLERO ELÉCTRICO', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      c.save(); c.lineJoin = 'round'; pol(c, [[0, -0.43], [0.46, 0.33], [-0.46, 0.33]], AMAR, NEGRO, 0.06); c.restore();
      pol(c, [[0.04, -0.24], [-0.13, 0.04], [0.0, 0.04], [-0.06, 0.26], [0.14, -0.04], [0.02, -0.04], [0.1, -0.24]], NEGRO);
      txt(c, 'RIESGO ELÉCTRICO', 0, 0.44, 0.075, NEGRO, 800, 0.9);
    } },
    { id: 'sn_escalera', nombre: 'Salida por escalera (bajada)', desc: 'SALIDA POR ESCALERA EN BAJADA', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      cuad(VERDE)(c);
      pol(c, [[-0.36, 0.14], [-0.36, 0.06], [-0.22, 0.06], [-0.22, -0.02], [-0.08, -0.02], [-0.08, -0.1], [0.06, -0.1], [0.06, 0.14]], BL);
      corredor(c, -0.12, -0.08, 0.36, BL);
      lin(c, [[0.16, -0.32], [0.32, -0.16]], BL, 0.05); pol(c, [[0.36, -0.12], [0.22, -0.13], [0.35, -0.26]], BL);
      txt(c, 'BAJADA', 0, 0.3, 0.12, BL, 800, 0.74);
    } },
    { id: 'sn_banoh', nombre: 'Baño de hombres', desc: 'BAÑO DE HOMBRES', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) { cuad(AZUL)(c); hombre(c, 0, 0.02, 0.72, BL); } },
    { id: 'sn_banom', nombre: 'Baño de mujeres', desc: 'BAÑO DE MUJERES', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) { cuad(AZUL)(c); mujer(c, 0, 0.02, 0.72, BL); } },
    { id: 'sn_banod', nombre: 'Baño para discapacitados', desc: 'BAÑO PARA DISCAPACITADOS', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      cuad(AZUL)(c);
      circ(c, -0.05, -0.31, 0.065, BL); lin(c, [[-0.07, -0.22], [-0.08, 0.0], [0.12, 0.0], [0.2, 0.17], [0.26, 0.14]], BL, 0.07); lin(c, [[-0.075, -0.12], [0.08, -0.12]], BL, 0.05);
      c.save(); c.strokeStyle = BL; c.lineWidth = 0.05; c.beginPath(); c.arc(-0.06, 0.08, 0.17, -1.0, 4.0); c.stroke(); c.restore();
      txt(c, 'PERSONAS', 0, 0.33, 0.08, BL, 800, 0.74);
    } },
    { id: 'sn_ascensor', nombre: 'No usar ascensor', desc: 'EN CASO DE EMERGENCIA NO USAR ASCENSOR', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      caja(c, -0.42, -0.46, 0.84, 0.92, 0.04, BL);
      caja(c, -0.22, -0.3, 0.44, 0.52, 0.02, NEGRO); caja(c, -0.18, -0.2, 0.36, 0.38, 0.01, BL);
      hombre(c, -0.08, 0.0, 0.3, NEGRO); hombre(c, 0.08, 0.0, 0.3, NEGRO);
      pol(c, [[-0.06, -0.24], [0, -0.28], [0.06, -0.24]], BL); pol(c, [[-0.06, -0.24], [0, -0.2], [0.06, -0.24]], BL);
      prohibido(c, 0.36); txt(c, 'NO UTILIZAR EN CASO', 0, 0.38, 0.055, ROJO, 800, 0.8); txt(c, 'DE EMERGENCIA', 0, 0.44, 0.055, ROJO, 800, 0.8);
    } },
    { id: 'sn_fumar', nombre: 'Prohibido fumar', desc: 'SEÑAL DE PROHIBIDO FUMAR', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', draw(c) {
      caja(c, -0.42, -0.46, 0.84, 0.92, 0.04, BL);
      caja(c, -0.27, -0.08, 0.44, 0.1, 0.01, BL, NEGRO, 0.02); caja(c, 0.17, -0.08, 0.1, 0.1, 0.01, NEGRO);
      c.save(); c.strokeStyle = '#888'; c.lineWidth = 0.025; c.beginPath(); c.moveTo(0.22, -0.12); c.bezierCurveTo(0.16, -0.2, 0.28, -0.24, 0.2, -0.32); c.stroke(); c.restore();
      prohibido(c, 0.36); txt(c, 'PROHIBIDO FUMAR', 0, 0.42, 0.07, ROJO, 800, 0.8);
    } },
    { id: 'sn_salida_izq', nombre: 'Salida (izquierda)', desc: 'SALIDA DE PEATONES A LA IZQUIERDA / DERECHA', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', grupo: 'sn_salida_lado', draw(c) {
      rect(VERDE)(c); caja(c, -0.46, -0.3, 0.92, 0.6, 0.03, null, BL, 0.02);
      caja(c, -0.42, -0.16, 0.32, 0.32, 0.03, BL); flecha(c, -0.14, -0.38, 0, 0.22, VERDE);
      txt(c, 'SALIDA', 0.15, 0.01, 0.2, BL, 900, 0.52);
    } },
    { id: 'sn_salida_der', nombre: 'Salida (derecha)', desc: 'SALIDA DE PEATONES A LA IZQUIERDA / DERECHA', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', grupo: 'sn_salida_lado', draw(c) {
      rect(VERDE)(c); caja(c, -0.46, -0.3, 0.92, 0.6, 0.03, null, BL, 0.02);
      caja(c, 0.1, -0.16, 0.32, 0.32, 0.03, BL); flecha(c, 0.14, 0.38, 0, 0.22, VERDE);
      txt(c, 'SALIDA', -0.15, 0.01, 0.2, BL, 900, 0.52);
    } },
    { id: 'sn_reunion', nombre: 'Punto de reunión', desc: 'ZONA SEGURA EXTERNA / PUNTO DE REUNIÓN EN CASO DE EMERGENCIA', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', g: 'evac', draw(c) {
      cuad(VERDE)(c);
      for (const [x, y] of [[-0.12, -0.04], [0.12, -0.04], [0, 0.04]]) hombre(c, x, y, 0.26, BL);
      for (const [a, b] of [[[-0.36, -0.36], [-0.2, -0.2]], [[0.36, -0.36], [0.2, -0.2]], [[-0.36, 0.2], [-0.24, 0.1]], [[0.36, 0.2], [0.24, 0.1]]]) { lin(c, [a, b], BL, 0.04); const an = Math.atan2(b[1] - a[1], b[0] - a[0]); pol(c, [[b[0] + Math.cos(an) * 0.05, b[1] + Math.sin(an) * 0.05], [b[0] + Math.cos(an + 2.3) * 0.07, b[1] + Math.sin(an + 2.3) * 0.07], [b[0] + Math.cos(an - 2.3) * 0.07, b[1] + Math.sin(an - 2.3) * 0.07]], BL); }
      txt(c, 'PUNTO DE REUNIÓN', 0, 0.32, 0.075, BL, 800, 0.78);
    } },
    { id: 'sn_camilla', nombre: 'Camilla / primeros auxilios', desc: 'CAMILLA DE PRIMEROS AUXILIOS', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', g: 'seg', draw(c) {
      cuad(VERDE)(c); caja(c, -0.3, -0.04, 0.6, 0.07, 0.02, BL); lin(c, [[-0.33, 0.0], [-0.38, -0.06]], BL, 0.04); lin(c, [[0.33, 0.0], [0.38, -0.06]], BL, 0.04);
      for (const x of [-0.22, 0.22]) { lin(c, [[x, 0.03], [x, 0.12]], BL, 0.035); circ(c, x, 0.14, 0.03, BL); }
      caja(c, -0.06, -0.33, 0.12, 0.2, 0.01, BL); caja(c, -0.1, -0.29, 0.2, 0.12, 0.01, BL);
      txt(c, 'CAMILLA', 0, 0.3, 0.11, BL, 800, 0.74);
    } },
    { id: 'sn_gas', nombre: 'Riesgo de gas / inflamable', desc: 'PELIGRO: RIESGO DE INCENDIO, GAS O MATERIAL INFLAMABLE', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', g: 'seg', draw(c) {
      c.save(); c.lineJoin = 'round'; pol(c, [[0, -0.43], [0.46, 0.33], [-0.46, 0.33]], AMAR, NEGRO, 0.06); c.restore();
      c.beginPath(); c.moveTo(0, 0.22); c.bezierCurveTo(-0.16, 0.2, -0.17, 0.02, -0.06, -0.08); c.bezierCurveTo(-0.05, 0.0, -0.02, 0.02, 0.0, 0.03); c.bezierCurveTo(-0.02, -0.08, 0.04, -0.18, 0.04, -0.24); c.bezierCurveTo(0.14, -0.14, 0.18, 0.02, 0.14, 0.12); c.bezierCurveTo(0.12, 0.18, 0.07, 0.22, 0, 0.22); c.fillStyle = NEGRO; c.fill();
      txt(c, 'PELIGRO GAS', 0, 0.44, 0.075, NEGRO, 800, 0.9);
    } },
    { id: 'sn_glp', nombre: 'Balón de gas GLP', desc: 'UBICACIÓN DE BALÓN DE GAS GLP (ZONA VENTILADA)', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', g: 'seg', draw(c) {
      rect(AMAR, NEGRO)(c);
      caja(c, -0.38, -0.2, 0.22, 0.36, 0.08, ROJO, NEGRO, 0.02); caja(c, -0.32, -0.27, 0.1, 0.08, 0.02, NEGRO);
      txt(c, 'GLP', 0.13, -0.08, 0.2, NEGRO, 900, 0.5); txt(c, 'BALÓN DE GAS', 0.13, 0.12, 0.08, NEGRO, 800, 0.5);
    } },
    { id: 'sn_noobstruir', nombre: 'No obstruir', desc: 'PROHIBIDO OBSTRUIR SALIDAS, PASADIZOS Y EQUIPOS', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.80 m', g: 'evac', draw(c) {
      caja(c, -0.42, -0.46, 0.84, 0.92, 0.04, BL);
      caja(c, -0.22, -0.16, 0.2, 0.2, 0.01, '#8A5A2B', NEGRO, 0.02); caja(c, 0.0, -0.08, 0.2, 0.12, 0.01, '#A9743F', NEGRO, 0.02); caja(c, -0.12, -0.32, 0.18, 0.16, 0.01, '#B8834D', NEGRO, 0.02);
      prohibido(c, 0.36); txt(c, 'NO OBSTRUIR', 0, 0.42, 0.08, ROJO, 800, 0.8);
    } },
    { id: 'sn_telefonos', nombre: 'Teléfonos de emergencia', desc: 'CARTEL DE TELÉFONOS DE EMERGENCIA', mat: 'POLIESTIRENO', dim: '312 x 212 mm', alt: '1.50 m', g: 'seg', draw(c) {
      rect(BL, ROJO)(c); caja(c, -0.5, -0.34, 1, 0.2, 0.03, ROJO);
      txt(c, 'TELÉFONOS DE EMERGENCIA', 0, -0.24, 0.075, BL, 800, 0.92);
      [['BOMBEROS', '116'], ['POLICÍA', '105'], ['SAMU', '106']].forEach(([a, n], i) => { txt(c, a, -0.2, -0.04 + i * 0.12, 0.07, NEGRO, 700, 0.4); txt(c, n, 0.25, -0.04 + i * 0.12, 0.09, ROJO, 900, 0.3); });
    } },
    // ruta de evacuación: se arrastra de punta a punta (como un muro); sus tramos se van uniendo
    { id: 'sn_ruta', nombre: 'Ruta de evacuación', desc: 'RUTA DE EVACUACIÓN (SENTIDO DE SALIDA)', mat: '--', dim: '--', alt: 'EN PLANO', g: 'evac', ruta: true, draw(c) {
      c.save(); c.setLineDash([0.12, 0.08]); lin(c, [[-0.45, 0.1], [0.3, 0.1]], VERDE, 0.07); c.restore(); pol(c, [[0.46, 0.1], [0.24, -0.04], [0.24, 0.24]], VERDE);
      txt(c, 'RUTA', -0.05, -0.18, 0.16, VERDE, 900, 0.7);
    } },
  ];
  // grupo de cada señal: evacuación (plano de evacuación) o seguridad (equipos); los baños van en los dos
  const G = { sn_salida: 'evac', sn_salida_izq: 'evac', sn_salida_der: 'evac', sn_escalera: 'evac', sn_zonasegura: 'evac', sn_luz: 'evac', sn_plano: 'evac', sn_aforo: 'evac', sn_ascensor: 'evac',
    sn_banoh: 'gen', sn_banom: 'gen', sn_banod: 'gen' };
  for (const x of lista) x.g = x.g || G[x.id] || 'seg';
  const de = id => lista.find(s => s.id === id);

  // dibuja una señal en (x,y) con «tam» píxeles de lado
  function icono(c, s, x, y, tam) { c.save(); c.translate(x, y); c.scale(tam, tam); s.draw(c); c.restore(); }

  // filas de la leyenda: [{ s, n }] — las de izquierda y derecha van juntas en una fila
  function filas(ids) {
    const m = new Map();
    for (const id of ids) { const s = de(id); if (!s) continue; const k = s.grupo || s.id; if (!m.has(k)) m.set(k, { s, ss: [], n: 0 }); const f = m.get(k); f.n++; if (!f.ss.includes(s)) f.ss.push(s); }
    const orden = lista.map(s => s.grupo || s.id);
    return [...m.entries()].sort((a, b) => orden.indexOf(a[0]) - orden.indexOf(b[0])).map(e => e[1]);
  }
  // tabla «SEÑALIZACIÓN: LEYENDA» — mm = píxeles por milímetro; devuelve [ancho, alto] en px
  const COLS = [['SÍMBOLO', 16], ['DESCRIPCIÓN', 66], ['MATERIAL', 24], ['DIMENSIONES / ALTURA', 27], ['CANT.', 11]];
  function medidaLeyenda(n, mm, conCant = true) { const cols = conCant ? COLS : COLS.slice(0, 4); return [cols.reduce((s, c) => s + c[1], 0) * mm, (9 + 6 + Math.max(1, n) * 11) * mm]; }
  function leyenda(c, x0, y0, mm, F0, opc = {}) {
    const conCant = opc.cant !== false, cols = conCant ? COLS : COLS.slice(0, 4), W = cols.reduce((s, q) => s + q[1], 0) * mm, fh = 11 * mm, H = (9 + 6 + Math.max(1, F0.length) * 11) * mm;
    const tinta = opc.color || NEGRO;
    c.save(); c.textBaseline = 'middle';
    c.fillStyle = opc.papel || BL; c.fillRect(x0, y0, W, H);
    c.strokeStyle = tinta; c.lineWidth = Math.max(1, 0.25 * mm); c.strokeRect(x0, y0, W, H);
    const lw = Math.max(1, 0.15 * mm);
    const t = (s, x, y, tam, peso, al = 'center', ancho) => { c.font = `${peso} ${tam * mm}px ${F}`; c.fillStyle = tinta; c.textAlign = al; let ss = s; if (ancho) { while (c.measureText(ss).width > ancho * mm && ss.length > 3) ss = ss.slice(0, -2) + '…'; } c.fillText(ss, x, y); };
    t('SEÑALIZACIÓN: LEYENDA', x0 + W / 2, y0 + 4.5 * mm, 3.4, 700);
    c.lineWidth = lw; c.beginPath(); c.moveTo(x0, y0 + 9 * mm); c.lineTo(x0 + W, y0 + 9 * mm); c.moveTo(x0, y0 + 15 * mm); c.lineTo(x0 + W, y0 + 15 * mm);
    for (let i = 1; i < F0.length; i++) { const y = y0 + (15 + i * 11) * mm; c.moveTo(x0, y); c.lineTo(x0 + W, y); }
    let xx = x0; for (let i = 0; i < cols.length - 1; i++) { xx += cols[i][1] * mm; c.moveTo(xx, y0 + 9 * mm); c.lineTo(xx, y0 + H); } c.stroke();
    xx = x0; cols.forEach(([n, w]) => { if (n.includes('/')) { t('DIMENSIONES /', xx + w * mm / 2, y0 + 10.9 * mm, 1.9, 600); t('ALTURA', xx + w * mm / 2, y0 + 13.1 * mm, 1.9, 600); } else t(n, xx + w * mm / 2, y0 + 12 * mm, 2, 600); xx += w * mm; });
    if (!F0.length) t('Aún no hay señales en el plano', x0 + W / 2, y0 + 20.5 * mm, 2.4, 500);
    F0.forEach((f, i) => {
      const yc = y0 + (15 + i * 11 + 5.5) * mm, s = f.s;
      if (f.ss.length > 1) { icono(c, f.ss[0], x0 + 8 * mm, yc - 2.4 * mm, 6.4 * mm); icono(c, f.ss[1], x0 + 8 * mm, yc + 2.4 * mm, 6.4 * mm); }
      else icono(c, s, x0 + 8 * mm, yc, 8.6 * mm);
      // descripción en una o dos líneas
      c.font = `500 ${2.1 * mm}px ${F}`; const palabras = s.desc.split(' '), lineas = ['']; for (const p of palabras) { const prueba = (lineas[lineas.length - 1] + ' ' + p).trim(); if (c.measureText(prueba).width > 62 * mm && lineas[lineas.length - 1]) lineas.push(p); else lineas[lineas.length - 1] = prueba; }
      lineas.slice(0, 2).forEach((l, k, a) => t(l, x0 + 18 * mm, yc + (k - (a.length - 1) / 2) * 2.8 * mm, 2.1, 500, 'left'));
      let xc = x0 + (16 + 66) * mm; t(s.mat, xc + 12 * mm, yc, 2.1, 500); xc += 24 * mm;
      t(s.dim, xc + 13.5 * mm, yc - 1.4 * mm, 2.1, 500); t(s.alt, xc + 13.5 * mm, yc + 1.4 * mm, 2.1, 500); xc += 27 * mm;
      if (conCant) t(s.ruta ? '—' : String(f.n), xc + 5.5 * mm, yc, 2.4, 700);
    });
    c.restore();
    return [W, H];
  }
  // leyenda sola como imagen (para Láminas): ids de las señales puestas (o todas si no hay ninguna)
  function imagenLeyenda(ids, pxmm = 8, grupo) {
    const todas = !ids || !ids.length, ok = id => !grupo || (de(id) && (de(id).g === grupo || de(id).g === 'gen'));
    const F0 = filas((todas ? lista.map(s => s.id) : ids).filter(ok)), [W, H] = medidaLeyenda(F0.length, pxmm, !todas);
    const cv = document.createElement('canvas'); cv.width = Math.ceil(W) + 2; cv.height = Math.ceil(H) + 2;
    leyenda(cv.getContext('2d'), 1, 1, pxmm, F0, { cant: !todas }); return cv;
  }

  // ---------------- CÁLCULO DE AFORO (tabla) ----------------
  // datos = { piso, filas:[{n, area, uso, k, p}], otros:[{piso, area, total}], checks:[{t, ok}], nota }
  function tablaAforo(c, x0, y0, mm, D, opc = {}) {
    const cols = [['AMBIENTE', 30], ['ÁREA (m²)', 17], ['USO (RNE)', 44], ['m²/PERS.', 14], ['AFORO', 13]], fh = 5 * mm, W = cols.reduce((s, x) => s + x[1], 0) * mm;
    const FI = D.filas || [], O = D.otros || [], K = D.checks || [], tinta = opc.color || NEGRO;
    const area = FI.reduce((s, r) => s + r.area, 0), tot = FI.reduce((s, r) => s + r.p, 0), totL = tot + O.reduce((s, r) => s + r.total, 0);
    const nF = FI.length + 3 + (O.length ? O.length + 2 : 0), H = fh * (nF + 1.2) + K.length * 4.2 * mm + (K.length ? 1.5 * mm : 0);
    c.save(); c.textBaseline = 'middle'; c.fillStyle = opc.papel || BL; c.fillRect(x0, y0, W, H);
    c.strokeStyle = c.fillStyle = tinta; c.lineWidth = Math.max(1, 0.2 * mm); c.strokeRect(x0, y0, W, H);
    const fnt = (p, t) => { c.font = `${p} ${t * mm}px ${F}`; };
    fnt(700, 2.8); c.textAlign = 'center'; c.fillText('CÁLCULO DE AFORO' + (D.piso ? ' · ' + D.piso.toUpperCase() : ''), x0 + W / 2, y0 + fh / 2);
    const corta = (s, w) => { s = String(s); while (c.measureText(s).width > w - 1.5 * mm && s.length > 3) s = s.slice(0, -2) + '…'; return s; };
    const fila = (vals, i, peso, rojo) => { let xx = x0; const y = y0 + fh * (i + 0.5); fnt(peso, 2.1); c.fillStyle = tinta; vals.forEach((v, j) => { c.fillText(corta(v, cols[j][1] * mm), xx + cols[j][1] * mm / 2, y); xx += cols[j][1] * mm; }); };
    const raya = i => { c.beginPath(); c.moveTo(x0, y0 + fh * i); c.lineTo(x0 + W, y0 + fh * i); c.stroke(); };
    const cols5 = (i0, i1) => { let xx = x0; c.beginPath(); for (let j = 0; j < cols.length - 1; j++) { xx += cols[j][1] * mm; c.moveTo(xx, y0 + fh * i0); c.lineTo(xx, y0 + fh * i1); } c.stroke(); };
    c.lineWidth = Math.max(1, 0.15 * mm);
    for (let i = 1; i <= FI.length + 2; i++) raya(i); cols5(1, FI.length + 3);
    fila(cols.map(q => q[0]), 1, 700);
    FI.forEach((r, i) => fila([r.n, r.area.toFixed(2), r.k ? r.uso : 'No se cuenta', r.k ? r.k.toFixed(1) : '—', r.k ? r.p : '—'], i + 2, 500));
    fila(['TOTAL' + (O.length ? ' DEL PISO' : ''), area.toFixed(2), '', '', tot], FI.length + 2, 800);
    let i = FI.length + 3;
    if (O.length) { raya(i); fnt(700, 2.1); c.textAlign = 'left'; c.fillText('OTROS PISOS DEL LOCAL', x0 + 2 * mm, y0 + fh * (i + 0.5)); c.textAlign = 'center'; i++;
      raya(i); O.forEach(r => { fila([r.piso || 'Piso', r.area.toFixed(2), '', '', r.total], i, 500); i++; raya(i); }); cols5(FI.length + 4, i); }
    raya(i); fnt(700, 2.6); c.textAlign = 'left'; c.fillStyle = tinta;
    c.fillText(`AFORO MÁXIMO${O.length ? ' DEL LOCAL' : ''}: ${totL} PERSONA${totL === 1 ? '' : 'S'}`, x0 + 2 * mm, y0 + fh * (i + 0.6));
    fnt(500, 1.7); c.textAlign = 'right'; c.globalAlpha = 0.7; c.fillText(D.nota || 'Área ÷ coeficiente · RNE A.070 (RM 061-2021-VIVIENDA)', x0 + W - 2 * mm, y0 + fh * (i + 0.6)); c.globalAlpha = 1;
    let yk = y0 + fh * (i + 1.2) + 1 * mm; c.textAlign = 'left';
    for (const k of K) { fnt(600, 1.75); c.fillStyle = k.ok == null ? tinta : k.ok ? '#1C7C3A' : '#C62828'; c.fillText((k.ok == null ? '• ' : k.ok ? '✓ ' : '✗ ') + corta(k.t, W - 2.5 * mm), x0 + 2 * mm, yk + 1.6 * mm); yk += 4.2 * mm; }
    c.restore();
    return [W, H];
  }
  function imagenAforo(D, pxmm = 8) {
    const c0 = document.createElement('canvas').getContext('2d'), [W, H] = tablaAforo(c0, 0, 0, pxmm, D);
    const cv = document.createElement('canvas'); cv.width = Math.ceil(W) + 4; cv.height = Math.ceil(H) + 4; tablaAforo(cv.getContext('2d'), 2, 2, pxmm, D); return cv;
  }

  // ---------------- DETALLES DE INSTALACIÓN (para Láminas) ----------------
  // se dibujan en milímetros de un lienzo de 260 × 120 «unidades» (1 unidad = px)
  const DETALLES = [
    { id: 'pared', n: 'Detalle general – señalética adosada a pared', d: 'Vista frontal, lateral y elevación (h = 1.80 m)' },
    { id: 'gabinete', n: 'Detalle de estación de alarma contra incendio', d: 'Gabinete clase III 0.80 × 0.80 m, h = 1.70 m' },
    { id: 'plano', n: 'Detalle de cartel de plano de evacuación', d: 'Acrílico 0.60 × 0.40 m, h = 1.40 m' },
    { id: 'aforo', n: 'Detalle de cartel de aforo', d: 'Poliestireno 0.312 × 0.212 m, h = 1.80 m' },
  ];
  function detalle(id, U = 10, num) {
    const D = DETALLES.find(x => x.id === id) || DETALLES[0], W = 260, H = 124;
    const cv = document.createElement('canvas'); cv.width = W * U; cv.height = H * U; const c = cv.getContext('2d');
    c.scale(U, U); c.lineJoin = 'round';
    c.fillStyle = BL; c.fillRect(0, 0, W, H);
    // marco y título
    c.strokeStyle = NEGRO; c.lineWidth = 0.5; c.strokeRect(1, 1, W - 2, H - 2);
    c.fillStyle = '#E6E6E6'; c.fillRect(1, 1, W - 2, 11); c.beginPath(); c.moveTo(1, 12); c.lineTo(W - 1, 12); c.stroke();
    c.font = `700 5px ${F}`; c.fillStyle = NEGRO; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(((num ? num + '. ' : '') + D.n).toUpperCase(), 5, 6.8);
    const T = (t, x, y, tam = 2.6, peso = 400, al = 'center', col = NEGRO) => { c.font = `${peso} ${tam}px ${F}`; c.fillStyle = col; c.textAlign = al; c.textBaseline = 'middle'; c.fillText(t, x, y); };
    const titulo = (t, esc, x) => { T(t, x, 18, 3, 700); T(esc, x, 22, 2.3); };
    const cota = (x1, y1, x2, y2, t, lado = -1) => { // cota con flechas; lado: hacia dónde va el texto
      c.strokeStyle = NEGRO; c.lineWidth = 0.18; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      const an = Math.atan2(y2 - y1, x2 - x1);
      for (const [px, py, s] of [[x1, y1, 1], [x2, y2, -1]]) { c.beginPath(); c.moveTo(px, py); c.lineTo(px + s * Math.cos(an + 0.35) * 1.4, py + s * Math.sin(an + 0.35) * 1.4); c.lineTo(px + s * Math.cos(an - 0.35) * 1.4, py + s * Math.sin(an - 0.35) * 1.4); c.closePath(); c.fillStyle = NEGRO; c.fill(); }
      c.save(); c.translate((x1 + x2) / 2, (y1 + y2) / 2); c.rotate(Math.abs(an) > 1.2 ? -Math.PI / 2 : 0); T(t, 0, lado * 1.8, 2.2); c.restore();
    };
    const piso = (x0, x1, y) => { c.strokeStyle = NEGRO; c.lineWidth = 0.4; c.beginPath(); c.moveTo(x0, y); c.lineTo(x1, y); c.stroke(); c.lineWidth = 0.15; c.beginPath(); for (let x = x0 + 1; x < x1; x += 3) { c.moveTo(x, y); c.lineTo(x - 2, y + 2); } c.stroke(); };
    const persona = (x, y, h) => { // silueta en línea, pies en (x,y), alto h
      const s = h / 1.7; c.strokeStyle = NEGRO; c.lineWidth = 0.25; c.fillStyle = BL;
      c.beginPath(); c.arc(x, y - 1.58 * s, 0.11 * s, 0, 6.2832); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(x - 0.06 * s, y - 1.46 * s); c.lineTo(x - 0.22 * s, y - 1.38 * s); c.lineTo(x - 0.26 * s, y - 0.82 * s); c.lineTo(x - 0.2 * s, y - 0.82 * s); c.lineTo(x - 0.17 * s, y - 1.2 * s);
      c.lineTo(x - 0.15 * s, y - 0.9 * s); c.lineTo(x - 0.12 * s, y); c.lineTo(x - 0.02 * s, y); c.lineTo(x, y - 0.75 * s); c.lineTo(x + 0.02 * s, y); c.lineTo(x + 0.12 * s, y); c.lineTo(x + 0.15 * s, y - 0.9 * s);
      c.lineTo(x + 0.17 * s, y - 1.2 * s); c.lineTo(x + 0.2 * s, y - 0.82 * s); c.lineTo(x + 0.26 * s, y - 0.82 * s); c.lineTo(x + 0.22 * s, y - 1.38 * s); c.lineTo(x + 0.06 * s, y - 1.46 * s); c.closePath(); c.fill(); c.stroke();
    };
    // elevación común: muro a la derecha, piso, persona, señal a una altura
    const elevacion = (x0, alt, dibujaSenal, notaArriba, anchoMuro = 4) => {
      const yP = 112, k = 25; // unidades del lienzo por metro
      piso(x0 - 10, x0 + 70, yP);
      c.fillStyle = '#E3E3E3'; c.strokeStyle = NEGRO; c.lineWidth = 0.3; c.fillRect(x0 + 52, yP - 2.6 * k, anchoMuro, 2.6 * k); c.strokeRect(x0 + 52, yP - 2.6 * k, anchoMuro, 2.6 * k);
      persona(x0 + 12, yP, 1.7 * k);
      const yS = yP - alt * k; dibujaSenal(x0 + 52, yS, k, yP);
      cota(x0 + 48, yP, x0 + 48, yS, alt.toFixed(2) + ' m', -1);
      T('N.P.T. ±0.00', x0 + 52, yP - 2, 2, 400, 'right');
      if (notaArriba) { T(notaArriba[0], x0 + 46, yP - 2.45 * k, 2, 400, 'right'); if (notaArriba[1]) T(notaArriba[1], x0 + 46, yP - 2.45 * k + 2.6, 2, 400, 'right'); }
    };
    if (id === 'pared') {
      titulo('VISTA FRONTAL', 'Esc. 1:5', 40); titulo('VISTA LATERAL', 'Esc. 1:10', 105); titulo('ELEVACIÓN DE INSTALACIÓN', 'Esc. 1:25', 200);
      const sw = 44, sh = sw * 212 / 312; icono(c, de('sn_salida_der'), 40, 58, sw);
      cota(40 - sw / 2, 58 - sh / 2 - 5, 40 + sw / 2, 58 - sh / 2 - 5, '0.312 m'); cota(40 - sw / 2 - 5, 58 - sh / 2, 40 - sw / 2 - 5, 58 + sh / 2, '0.212 m');
      T('Lámina de poliestireno 3 mm,', 40, 82, 2.2); T('vinil fotoluminiscente', 40, 85, 2.2); T('(NTP 399.010-1)', 40, 88, 2.2);
      c.fillStyle = '#DADADA'; c.fillRect(98, 28, 8, 80); c.strokeStyle = NEGRO; c.lineWidth = 0.3; c.strokeRect(98, 28, 8, 80);
      c.save(); c.translate(102, 33); c.rotate(Math.PI / 2); T('Muro', 0, 0, 2); c.restore();
      c.fillStyle = VERDE; c.fillRect(106, 58, 1.2, 22); c.strokeStyle = NEGRO; c.lineWidth = 0.4; c.beginPath(); c.moveTo(104, 62); c.lineTo(110, 62); c.moveTo(104, 76); c.lineTo(110, 76); c.stroke();
      T('Tarugo y tornillo', 112, 66, 2, 400, 'left'); T('autorroscante 1"', 112, 68.6, 2, 400, 'left'); T('Señal e=3 mm', 112, 79, 2, 400, 'left');
      elevacion(165, 1.8, (x, y, k) => { const w = 0.312 * k * 2.2, h = w * 0.68; icono(c, de('sn_salida_der'), x - w / 2 - 0.6, y, w); }, ['Señalización', '(312 x 212 mm)']);
    } else if (id === 'gabinete') {
      titulo('VISTA FRONTAL', 'Esc. 1:10', 40); titulo('VISTA LATERAL', 'Esc. 1:10', 105); titulo('ELEVACIÓN DE INSTALACIÓN', 'Esc. 1:25', 200);
      const gab = (x, y, s) => { c.fillStyle = ROJO; c.fillRect(x, y, s, s); c.fillStyle = BL; c.fillRect(x + s * 0.06, y + s * 0.06, s * 0.88, s * 0.88); c.strokeStyle = ROJO; c.lineWidth = Math.max(0.2, s * 0.012);
        c.beginPath(); c.arc(x + s * 0.42, y + s * 0.55, s * 0.26, 0, 6.2832); c.stroke(); c.beginPath(); c.arc(x + s * 0.42, y + s * 0.55, s * 0.14, 0, 6.2832); c.stroke();
        c.fillStyle = ROJO; c.fillRect(x + s * 0.72, y + s * 0.14, s * 0.13, s * 0.13); T('F', x + s * 0.785, y + s * 0.21, s * 0.1, 700, 'center', BL); };
      gab(22, 32, 36); cota(22, 28, 58, 28, '0.80 m'); cota(17, 32, 17, 68, '0.80 m');
      T('Gabinete clase III: manguera 30 m,', 40, 75, 2.2); T('válvulas 1 1/2" y 2 1/2", puerta de vidrio', 40, 78, 2.2);
      c.fillStyle = '#DADADA'; c.fillRect(92, 30, 7, 75); c.strokeStyle = NEGRO; c.lineWidth = 0.3; c.strokeRect(92, 30, 7, 75); c.save(); c.translate(95.5, 35); c.rotate(Math.PI / 2); T('Muro', 0, 0, 2); c.restore();
      c.fillStyle = ROJO; c.fillRect(99, 40, 12, 36); c.strokeStyle = NEGRO; c.strokeRect(99, 40, 12, 36); cota(99, 36, 111, 36, '0.25 m');
      elevacion(165, 1.7, (x, y, k, yP) => { const s = 0.8 * k; c.fillStyle = '#EDEDED'; gab(x - s - 1, y - s / 2, s); const yp = yP - 1.4 * k; c.fillStyle = ROJO; c.fillRect(x - s - 6, yp - 1.2, 2.4, 2.4); T('Pulsador', x - s - 7, yp - 1.2, 1.8, 400, 'right'); T('h=1.40 m', x - s - 7, yp + 1.2, 1.8, 400, 'right'); }, null);
    } else if (id === 'plano') {
      titulo('VISTA FRONTAL', 'Esc. 1:10', 60); titulo('ELEVACIÓN DE INSTALACIÓN', 'Esc. 1:25', 200);
      const w = 60, h = 40, x = 30, y = 38; c.fillStyle = BL; c.fillRect(x, y, w, h); c.strokeStyle = NEGRO; c.lineWidth = 0.4; c.strokeRect(x, y, w, h);
      c.fillStyle = VERDE; c.fillRect(x, y, w, 6); T('PLANO DE EVACUACIÓN', x + w / 2, y + 3, 2.4, 700, 'center', BL);
      c.lineWidth = 0.25; c.strokeRect(x + 3, y + 10, 16, 18); c.strokeRect(x + 21, y + 10, 10, 8); c.strokeRect(x + 21, y + 20, 10, 8); c.strokeRect(x + 37, y + 10, 18, 24); T('LEYENDA', x + 46, y + 13, 1.6);
      c.strokeStyle = VERDE; c.lineWidth = 0.5; c.beginPath(); c.moveTo(x + 10, y + 24); c.lineTo(x + 26, y + 24); c.lineTo(x + 26, y + 30); c.stroke();
      cota(x, y - 5, x + w, y - 5, '0.60 m'); cota(x - 5, y, x - 5, y + h, '0.40 m');
      T('Acrílico 3 mm, impresión a color', x + w / 2, y + h + 6, 2.2); T('ubicado en ingresos y vestíbulos', x + w / 2, y + h + 9, 2.2);
      elevacion(165, 1.4, (xx, yy, k) => { const ww = 0.6 * k * 1.4, hh = ww * 0.66; c.fillStyle = BL; c.fillRect(xx - ww - 0.6, yy - hh / 2, ww, hh); c.strokeStyle = NEGRO; c.lineWidth = 0.3; c.strokeRect(xx - ww - 0.6, yy - hh / 2, ww, hh); c.fillStyle = VERDE; c.fillRect(xx - ww - 0.6, yy - hh / 2, ww, hh * 0.18); T('(al eje)', xx - ww - 2, yy, 1.8, 400, 'right'); }, null);
    } else {
      titulo('VISTA FRONTAL', 'Esc. 1:5', 60); titulo('ELEVACIÓN DE INSTALACIÓN', 'Esc. 1:25', 200);
      const sw = 46, sh = sw * 0.68; icono(c, de('sn_aforo'), 60, 60, sw);
      cota(60 - sw / 2, 60 - sh / 2 - 5, 60 + sw / 2, 60 - sh / 2 - 5, '0.312 m'); cota(60 - sw / 2 - 5, 60 - sh / 2, 60 - sw / 2 - 5, 60 + sh / 2, '0.212 m');
      T('Indicar N° de personas', 60, 84, 2.2); T('según cálculo de aforo', 60, 87, 2.2);
      elevacion(165, 1.8, (x, y, k) => { const w = 0.312 * k * 2.2; icono(c, de('sn_aforo'), x - w / 2 - 0.6, y, w); }, null);
    }
    return cv;
  }

  return { lista, de, icono, filas, leyenda, medidaLeyenda, imagenLeyenda, tablaAforo, imagenAforo, DETALLES, detalle };
})();

// las señales también aparecen en la biblioteca de símbolos del boceto (categoría «Señalización»)
if (typeof Simbolos !== 'undefined') {
  for (const s of Senales.lista) {
    if (s.ruta) { Simbolos.lista.push({ id: s.id, nombre: s.nombre, cat: 'Señalización', tipo: 'abertura', libre: true, def: 3, senal: true, draw(c, w, h, t, k) {
      // línea verde discontinua con flechas cada metro, en el sentido del arrastre (tamaño fijo en el papel)
      const mmU = k ? (typeof doc !== 'undefined' && doc ? doc.pxmm : 6) / k : 0.02; // metros que mide 1 mm del papel
      c.save(); c.strokeStyle = c.fillStyle = '#00843D'; c.lineWidth = 0.7 * mmU; c.setLineDash([3 * mmU, 2 * mmU]);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.stroke(); c.setLineDash([]);
      const paso = Math.max(4 * mmU, Math.min(w / 2, 1)); for (let x = Math.min(paso, w); x <= w + 1e-6; x += paso) { const a = 1.8 * mmU; c.beginPath(); c.moveTo(x, 0); c.lineTo(x - a * 1.4, -a); c.lineTo(x - a * 1.4, a); c.closePath(); c.fill(); }
      c.restore(); } }); continue; }
    Simbolos.lista.push({ id: s.id, nombre: s.nombre, cat: 'Señalización', tipo: 'papel', mm: 7, senal: true, caja: [-0.55, -0.55, 0.55, 0.55], draw(c, w, h, t) { c.save(); s.draw(c, t); c.restore(); } });
  }
  if (!Simbolos.CATS.includes('Señalización')) Simbolos.CATS.push('Señalización');
}
