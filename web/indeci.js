// ArkiPro — Levantamiento de señalización (INDECI): leyenda que se arma sola y cálculo de aforo.
// · Leyenda = { tipo:'leyendaSenal', x, y }: lista las señales puestas en el plano, con su cantidad (se actualiza al poner o quitar).
// · Aforo   = { tipo:'cuadroAforo', x, y, uso, area, usos:{ idAmbiente: uso } }: área ÷ coeficiente de la Norma A.070.
'use strict';

// Coeficientes de ocupación (m² por persona). RNE A.070 «Comercio», modificada por RM 061-2021-VIVIENDA (Art. 8);
// oficinas: A.080; aulas: A.040; bares y discotecas: A.100. Lo no listado usa el uso más parecido (A.070 Art. 8.2).
const USOS_AFORO = [
  { id: 'tienda1', n: 'Tienda / bodega / botica / farmacia (1.er piso)', k: 2.8, nor: 'A.070' },
  { id: 'tienda2', n: 'Tienda en 2.º piso', k: 5.6, nor: 'A.070' },
  { id: 'tienda12', n: 'Tienda interconectada de dos niveles', k: 3.7, nor: 'A.070' },
  { id: 'minimarket', n: 'Minimarket / supermercado / autoservicio', k: 2.5, nor: 'A.070' },
  { id: 'deptos', n: 'Tienda por departamentos / ferretería grande', k: 3.0, nor: 'A.070' },
  { id: 'mesas', n: 'Restaurante, cafetería, comida rápida (área de mesas)', k: 1.5, nor: 'A.070' },
  { id: 'cocina', n: 'Cocina de restaurante o comida rápida', k: 9.3, nor: 'A.070' },
  { id: 'belleza', n: 'Barbería / salón de belleza', k: 2.4, nor: 'A.070' },
  { id: 'spa', n: 'Spa, sauna, baño turco', k: 3.4, nor: 'A.070' },
  { id: 'gymMaq', n: 'Gimnasio (área con máquinas)', k: 4.6, nor: 'A.070' },
  { id: 'gymLibre', n: 'Gimnasio (área sin máquinas: baile, aeróbicos)', k: 1.4, nor: 'A.070' },
  { id: 'juegos', n: 'Juegos, recreo, salas de videojuegos / bowling', k: 4.0, nor: 'A.070' },
  { id: 'banco', n: 'Banco, caja, agencia financiera', k: 5.0, nor: 'A.070' },
  { id: 'galeria', n: 'Galería comercial / feria / mercado minorista', k: 2.0, nor: 'A.070' },
  { id: 'mayorista', n: 'Mercado mayorista', k: 5.0, nor: 'A.070' },
  { id: 'deposito', n: 'Depósito / almacén', k: 27.9, nor: 'A.070' },
  { id: 'estac', n: 'Estacionamiento', k: 27.5, nor: 'A.070' },
  { id: 'taller', n: 'Venta o lavado de vehículos / taller', k: 37.7, nor: 'A.070' },
  { id: 'oficina', n: 'Oficina', k: 9.5, nor: 'A.080' },
  { id: 'aula', n: 'Aula / academia', k: 1.5, nor: 'A.040' },
  { id: 'bar', n: 'Bar, discoteca, karaoke (de pie)', k: 1.0, nor: 'A.100' },
  { id: 'nocuenta', n: 'No se cuenta (baño, pasillo, escalera)', k: 0, nor: '—' },
];
const usoAforo = id => USOS_AFORO.find(u => u.id === id) || USOS_AFORO[0];
const NO_CUENTA = /ba[ñn]o|ss\.?hh|s\.s\.|servicio higi|pasillo|hall|escalera|circulaci/i;

// filas del cálculo: cada ambiente con nombre (con su área real) o, si no hay, el área escrita a mano
function filasAforo(o) {
  const amb = doc.objetos.filter(x => x.tipo === 'ambiente').map(a => ({ a, f: typeof figuraEn === 'function' ? figuraEn(a) : null })).filter(r => r.f);
  const usos = o.usos || {};
  if (amb.length && !o.manual) return amb.map(({ a, f }, i) => { const u = usoAforo(usos[a.id] || (NO_CUENTA.test(a.nombre || '') ? 'nocuenta' : o.uso)); return { id: a.id, n: (a.nombre || 'Ambiente ' + (i + 1)).toUpperCase(), area: f.area, u, p: u.k ? Math.floor(f.area / u.k + 1e-9) : 0 }; });
  const u = usoAforo(o.uso), area = +o.area || 0;
  return [{ id: null, n: 'ÁREA ÚTIL', area, u, p: u.k ? Math.floor(area / u.k + 1e-9) : 0 }];
}
const aforoTotal = () => { const o = doc && doc.objetos.find(x => x.tipo === 'cuadroAforo'); return o ? filasAforo(o).reduce((s, r) => s + r.p, 0) : null; };

function dibujarCuadroAforo(c, o) {
  const mm = doc.pxmm, F = filasAforo(o), cols = [['AMBIENTE', 30], ['ÁREA (m²)', 17], ['USO (RNE)', 44], ['m²/PERS.', 14], ['AFORO', 13]], fh = 5 * mm, W = cols.reduce((s, x) => s + x[1], 0) * mm;
  const H = fh * (F.length + 4.2), tinta = o.color || '#1d1d1f', area = F.reduce((s, r) => s + r.area, 0), tot = F.reduce((s, r) => s + r.p, 0);
  c.save(); c.textBaseline = 'middle'; c.fillStyle = papelDe(doc.papel).color; c.fillRect(o.x, o.y, W, H);
  c.strokeStyle = c.fillStyle = tinta; c.lineWidth = Math.max(1, 0.2 * mm); c.strokeRect(o.x, o.y, W, H);
  c.font = `700 ${2.8 * mm}px -apple-system,Roboto,sans-serif`; c.textAlign = 'center'; c.fillText('CÁLCULO DE AFORO', o.x + W / 2, o.y + fh / 2);
  c.beginPath(); for (let i = 1; i <= F.length + 2; i++) { c.moveTo(o.x, o.y + fh * i); c.lineTo(o.x + W, o.y + fh * i); }
  let x = o.x; for (let i = 0; i < cols.length - 1; i++) { x += cols[i][1] * mm; c.moveTo(x, o.y + fh); c.lineTo(x, o.y + fh * (F.length + 3)); } c.stroke();
  const corta = (s, w) => { s = String(s); while (c.measureText(s).width > w - 1.5 * mm && s.length > 3) s = s.slice(0, -2) + '…'; return s; };
  const fila = (vals, y, peso) => { let xx = o.x; c.font = `${peso} ${2.1 * mm}px -apple-system,Roboto,sans-serif`; vals.forEach((v, i) => { c.fillText(corta(v, cols[i][1] * mm), xx + cols[i][1] * mm / 2, y); xx += cols[i][1] * mm; }); };
  fila(cols.map(q => q[0]), o.y + fh * 1.5, 700);
  F.forEach((r, i) => fila([r.n, r.area.toFixed(2), r.u.k ? r.u.n : 'No se cuenta', r.u.k ? r.u.k.toFixed(1) : '—', r.u.k ? r.p : '—'], o.y + fh * (i + 2.5), 500));
  fila(['TOTAL', area.toFixed(2), '', '', tot], o.y + fh * (F.length + 2.5), 800);
  c.font = `700 ${2.6 * mm}px -apple-system,Roboto,sans-serif`; c.textAlign = 'left';
  c.fillText(`AFORO MÁXIMO: ${tot} PERSONA${tot === 1 ? '' : 'S'}`, o.x + 2 * mm, o.y + fh * (F.length + 3.6));
  c.font = `500 ${1.7 * mm}px -apple-system,Roboto,sans-serif`; c.textAlign = 'right'; c.globalAlpha = 0.7;
  c.fillText('Área ÷ coeficiente · RNE A.070 (RM 061-2021-VIVIENDA)', o.x + W - 2 * mm, o.y + fh * (F.length + 3.6));
  o._bb = [o.x, o.y, o.x + W, o.y + H];
  c.restore();
}
function dibujarLeyendaSenal(c, o) {
  const mm = doc.pxmm, F = Senales.filas(doc.objetos.filter(x => x.tipo === 'simbolo' && Senales.de(x.sid)).map(x => x.sid));
  const [W, H] = Senales.leyenda(c, o.x, o.y, mm * 0.7, F, { color: o.color || '#1d1d1f', papel: papelDe(doc.papel).color });
  o._bb = [o.x, o.y, o.x + W, o.y + H];
}
function insertarLeyendaSenal(silencio) {
  if (!aEscala()) return avisar('Disponible en hojas a escala (levantamiento, planta)');
  if (doc.objetos.some(o => o.tipo === 'leyendaSenal')) return silencio || avisar('La hoja ya tiene su leyenda de señalización (arrástrala para moverla)');
  const antes = snapObj(), mm = doc.pxmm, W = Senales.medidaLeyenda(1, mm * 0.7)[0];
  doc.objetos.push({ tipo: 'leyendaSenal', x: doc.w - W - 8 * mm, y: 8 * mm, id: Date.now() + Math.random() });
  if (!silencio) { histObj(antes); avisar('Leyenda agregada: se llena sola al poner cada señal · arrástrala para moverla'); }
}
function insertarCuadroAforo() {
  if (!aEscala()) return avisar('Disponible en hojas a escala (levantamiento, planta)');
  const ya = doc.objetos.find(o => o.tipo === 'cuadroAforo'); if (ya) return dialogoAforo(ya);
  const mm = doc.pxmm, o = { tipo: 'cuadroAforo', x: 8 * mm, y: 8 * mm, uso: aj.usoAforo || 'tienda1', area: 0, usos: {}, id: Date.now() + Math.random() };
  dialogoAforo(o, true);
}
function dialogoAforo(o, nuevo) {
  const amb = doc.objetos.filter(x => x.tipo === 'ambiente' && figuraEn(x));
  const opc = sel => USOS_AFORO.map(u => `<option value="${u.id}" ${u.id === sel ? 'selected' : ''}>${escapar(u.n)}${u.k ? ' — ' + u.k + ' m²/pers.' : ''}</option>`).join('');
  modal(`<h3>Cálculo de aforo</h3>
    <p>Aforo = área ÷ coeficiente de la Norma A.070 según el tipo de negocio. Se actualiza solo si cambias muros o áreas.</p>
    <div class="etq">Tipo de negocio</div><select id="afUso" class="af-sel">${opc(o.uso)}</select>
    ${amb.length ? `<label class="interruptor"><input type="checkbox" id="afMan" ${o.manual ? 'checked' : ''}><span></span>Escribir el área a mano (no usar los ambientes del plano)</label>` : ''}
    <div id="afArea" class="${amb.length && !o.manual ? 'oculto' : ''}"><div class="etq">Área útil (m²)</div><input type="text" id="afA" inputmode="decimal" value="${o.area ? o.area : ''}" placeholder="Ej.: 45.60"></div>
    <div id="afAmb" class="${amb.length && !o.manual ? '' : 'oculto'}"><div class="etq">Uso de cada ambiente</div>${amb.map((a, i) => `<div class="af-fila"><b>${escapar(a.nombre || 'Ambiente ' + (i + 1))}</b><small>${fmtArea(figuraEn(a).area)}</small><select data-a="${a.id}" class="af-sel"><option value="">Igual al negocio</option>${opc((o.usos || {})[a.id] || (NO_CUENTA.test(a.nombre || '') ? 'nocuenta' : ''))}</select></div>`).join('')}</div>
    <div class="af-res" id="afRes"></div>
    <div class="modal-btns">${nuevo ? '' : '<button class="rojo" id="afBor">Quitar</button>'}<span style="flex:1"></span><button id="mNo">Cancelar</button><button class="ok" id="mSi">${nuevo ? 'Poner en el plano' : 'Listo'}</button></div>`, cerrar => {
    const leer = () => { const x = JSON.parse(JSON.stringify(o)); x.uso = $('afUso').value; x.manual = !!($('afMan') && $('afMan').checked); x.area = parseFloat(String($('afA').value).replace(',', '.')) || 0; x.usos = {};
      document.querySelectorAll('#afAmb select').forEach(s => { if (s.value) x.usos[s.dataset.a] = s.value; }); return x; };
    const res = () => { const x = leer(); $('afArea').classList.toggle('oculto', !!amb.length && !x.manual); $('afAmb').classList.toggle('oculto', !amb.length || x.manual);
      const F = filasAforo(x), t = F.reduce((s, r) => s + r.p, 0), a = F.reduce((s, r) => s + r.area, 0); $('afRes').innerHTML = `Área <b>${a.toFixed(2)} m²</b> · Aforo <b>${t} persona${t === 1 ? '' : 's'}</b>`; };
    document.querySelectorAll('.af-sel, #afA, #afMan').forEach(el => { el.oninput = res; el.onchange = res; }); res();
    $('mNo').onclick = cerrar;
    if ($('afBor')) $('afBor').onclick = () => { cerrar(); const antes = snapObj(); doc.objetos.splice(doc.objetos.indexOf(o), 1); histObj(antes); };
    $('mSi').onclick = () => { const x = leer(); cerrar(); const antes = snapObj(); Object.assign(o, { uso: x.uso, manual: x.manual, area: x.area, usos: x.usos }); aj.usoAforo = x.uso; guardarAjustes();
      if (nuevo) doc.objetos.push(o); histObj(antes); avisar('Aforo: ' + aforoTotal() + ' personas · el cartel de aforo del plano muestra este número'); };
  });
}
function dialogoLeyenda(o) {
  confirmar('Leyenda de señalización', 'Se llena sola con las señales que pones en el plano. Para moverla, arrástrala. ¿Quitarla de la hoja?', 'Quitar', () => { const antes = snapObj(); doc.objetos.splice(doc.objetos.indexOf(o), 1); histObj(antes); renderObjetos(); });
}
// hoja nueva de señalización: levantamiento arquitectónico + leyenda + biblioteca de señales lista
function prepararHojaSenal() {
  doc.senal = true; doc.info.plano = 'Plano de señalización y evacuación';
  doc.nombre = doc.nombre.replace(/^Levantamiento arquitectónico/, 'Señalización INDECI');
  insertarLeyendaSenal(true);
  const mm = doc.pxmm; doc.objetos.push({ tipo: 'cuadroAforo', x: 8 * mm, y: 8 * mm, uso: aj.usoAforo || 'tienda1', area: 0, usos: {}, id: Date.now() + Math.random() });
  doc.cambio = true; renderObjetos();
  avisar('Dibuja los muros · luego, en Símbolos → Señalización, pon extintores, salidas, aforo… · la leyenda se llena sola');
}

// ---- áreas automáticas: en la hoja de señalización cada recinto cerrado muestra su área apenas se cierra ----
function recintos() {
  const F = caras().map(f => ({ f, A: Math.abs(areaSigno(f.pts)) })).filter(x => x.A > 1).sort((a, b) => a.A - b.A), vistos = new Set(), r = [];
  const clave = f => f.pts.map(p => Math.round(p.x) + ',' + Math.round(p.y)).sort().join(';');
  const punto = p => { // un punto dentro del polígono (centroide, o junto a un lado si es una L)
    let cx = 0, cy = 0, a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length], k = p[i].x * q.y - q.x * p[i].y; a += k; cx += (p[i].x + q.x) * k; cy += (p[i].y + q.y) * k; }
    const c = a ? { x: cx / (3 * a), y: cy / (3 * a) } : p[0]; if (dentro(c, p)) return c;
    for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length], m = { x: (p[i].x + q.x) / 2, y: (p[i].y + q.y) / 2 }, L = Math.hypot(q.x - p[i].x, q.y - p[i].y) || 1;
      for (const s of [1, -1]) { const t = { x: m.x - s * (q.y - p[i].y) / L * pxDeMetros(0.4), y: m.y + s * (q.x - p[i].x) / L * pxDeMetros(0.4) }; if (dentro(t, p)) return t; } }
    return c; };
  for (const x of F) { const k = clave(x.f); if (vistos.has(k)) continue; vistos.add(k); x.pt = punto(x.f.pts);
    // la cara de afuera encierra a otras y su área es la suma de ellas: no es un ambiente
    const adentro = r.filter(y => dentro(y.pt, x.f.pts)).reduce((s, y) => s + y.A, 0);
    if (adentro > x.A * 0.97) continue; r.push(x); }
  return r;
}
let firmaMuros = '';
function autoAmbientes() {
  if (!doc || !doc.senal) return;
  const firma = doc.objetos.filter(o => o.tipo === 'muro' || (o.tipo === 'cota' && (o.auto || o.lid != null || o.borde))).map(o => [o.a.x, o.a.y, o.b.x, o.b.y, o.e].map(v => Math.round(v || 0)).join(',')).join('|');
  if (firma === firmaMuros) return; firmaMuros = firma;
  const R0 = recintos(); let cambio = false;
  for (const r of R0) if (!doc.objetos.some(a => a.tipo === 'ambiente' && dentro(a, r.f.pts))) { doc.objetos.push({ tipo: 'ambiente', x: r.pt.x, y: r.pt.y, nombre: '', auto: true, id: Date.now() + Math.random(), color: '#1d1d1f' }); cambio = true; }
  // un área automática sin nombre cuyo recinto ya no existe se quita sola
  for (let i = doc.objetos.length - 1; i >= 0; i--) { const a = doc.objetos[i]; if (a.tipo === 'ambiente' && a.auto && !a.nombre && !R0.some(r => dentro(a, r.f.pts))) { doc.objetos.splice(i, 1); cambio = true; } }
  if (cambio) { doc.cambio = true; if (typeof marcarCambio === 'function') marcarCambio(); }
}

// ---- para Láminas: solo el plano (sin leyenda, aforo, cuadro de vanos ni rótulo) y la caja de lo dibujado ----
let soloPlano = false;
function componerPlano(k) {
  const g = doc.grano, pa = doc.papel; soloPlano = true; doc.grano = false; doc.papel = 'blanco'; renderObjetos(); // papel blanco y liso, como en una lámina
  try { return componer(k); } finally { soloPlano = false; doc.grano = g; doc.papel = pa; renderObjetos(); }
}
function cajaPlano() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const P = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const o of doc.objetos) {
    if (o.tipo === 'muro' || o.tipo === 'cota') { P(o.a.x, o.a.y); P(o.b.x, o.b.y); }
    else if (o.tipo === 'simbolo' || o.tipo === 'ambiente' || o.tipo === 'texto') P(o.x, o.y);
  }
  if (!isFinite(x0)) return null;
  const m = pxDeMetros(1.2); return [Math.max(0, x0 - m), Math.max(0, y0 - m), Math.min(doc.w, x1 + m), Math.min(doc.h, y1 + m)];
}
