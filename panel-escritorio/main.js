// Panel RAIKI — programa de escritorio.
// Abre el panel publicado en GitHub Pages, así cada mejora llega sola sin reinstalar.
// Si no hay internet, muestra una pantalla para reintentar.
const { app, BrowserWindow, shell, Menu, ipcMain } = require('electron');
const path = require('path');

const PANEL = 'https://riuk1126.github.io/oxenpro/panel.html';
const ORIGEN = new URL(PANEL).origin;
let win = null;

if (!app.requestSingleInstanceLock()) { app.quit(); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
app.setAppUserModelId('com.raiki.panel');   // para que Windows muestre las notificaciones de instalaciones

function cargarPanel() {
  // ?v=… evita que se quede con una versión vieja guardada
  win.loadURL(PANEL + '?v=' + Date.now(), { extraHeaders: 'pragma: no-cache\n' });
}

function crear() {
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: 900, minHeight: 600,
    title: 'Panel RAIKI', backgroundColor: '#1D2226', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false,
      additionalArguments: ['--raiki-version=' + app.getVersion()] }
  });
  win.once('ready-to-show', () => win.show());

  // enlaces externos (WhatsApp, descargas de GitHub) en el navegador de siempre
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.startsWith('file:')) return;
    if (!url.startsWith(ORIGEN + '/oxenpro/panel')) { e.preventDefault(); shell.openExternal(url); }
  });

  // sin internet: pantalla para reintentar
  win.webContents.on('did-fail-load', (e, codigo, desc, url, principal) => {
    if (principal && codigo !== -3) win.loadFile(path.join(__dirname, 'sin-conexion.html'));
  });

  // F5 / Ctrl+R recargan, Ctrl+Shift+I abre las herramientas (por si hace falta revisar algo)
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F5' || (i.control && i.key.toLowerCase() === 'r')) { e.preventDefault(); cargarPanel(); }
    if (i.control && i.shift && i.key.toLowerCase() === 'i') win.webContents.toggleDevTools();
  });

  cargarPanel();
}

ipcMain.on('reintentar', () => { if (win) cargarPanel(); });

app.whenReady().then(crear);
app.on('window-all-closed', () => app.quit());
