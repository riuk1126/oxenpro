// Le cuenta al panel que está dentro del programa de escritorio (para ocultar "Descargar el programa")
const { contextBridge, ipcRenderer } = require('electron');
const arg = (process.argv || []).find(a => a.startsWith('--raiki-version='));
contextBridge.exposeInMainWorld('raikiEscritorio', {
  version: arg ? arg.split('=')[1] : '',
  reintentar: () => ipcRenderer.send('reintentar')
});
