// RAIKI — aviso de cambio a ArkiPro. Este mismo archivo va en OXEN PRO (web/) y en Flexio (modelo3d/web/).
// Cada vez que se abre OXEN PRO o Flexio, avisa que dejan de funcionar el 11 de marzo de 2027 y ofrece instalar ArkiPro.
// No aparece cuando OXEN PRO o Flexio se abren dentro de ArkiPro.
(function () {
  'use strict';
  const FIN = new Date('2027-03-11T23:59:59-05:00');
  const APK = 'https://github.com/riuk1126/oxenpro/releases/download/arkipro-v0.2.0/ArkiPro.apk';
  const WEB = 'https://riuk1126.github.io/oxenpro/arkipro/';
  const ICONO = 'https://riuk1126.github.io/oxenpro/arkipro/icono-192.png?v=2';
  try { if (window.top !== window) return; } catch (e) { return; }   // dentro de ArkiPro
  const ES_FLEXIO = /\/flexio(\/|$)/.test(location.pathname) || !!window.R3D_VERSION;
  const APP = ES_FLEXIO ? 'Flexio' : 'OXEN PRO';
  const ANDROID = /Android/i.test(navigator.userAgent);
  const nativo = () => { try { const P = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform() && Capacitor.Plugins; return P && (P.OxenNative || P.RaikiNative); } catch (e) { return null; } };

  function mostrar() {
    if (document.getElementById('avArk')) return;
    const dias = Math.max(0, Math.ceil((FIN - Date.now()) / 864e5));
    const fecha = FIN.toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' });
    const css = document.createElement('style');
    css.textContent = `#avArk{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(10,10,12,.62);font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#1d1d1f}
#avArk .c{background:#fff;border-radius:22px;max-width:460px;width:100%;max-height:92vh;overflow:auto;padding:26px 24px 20px;box-shadow:0 30px 80px rgba(0,0,0,.35)}
#avArk .cab{display:flex;align-items:center;gap:14px;margin-bottom:14px}#avArk .cab img{width:56px;height:56px;border-radius:14px;flex:none}
#avArk h2{margin:0;font-size:21px;line-height:1.2}#avArk .tag{display:inline-block;margin-top:4px;font-size:12.5px;font-weight:700;color:#b42318;background:#fdecea;border-radius:999px;padding:3px 10px}
#avArk p{margin:0 0 12px;font-size:15px;line-height:1.45}#avArk ol,#avArk ul{margin:0 0 14px;padding-left:20px;font-size:14.5px;line-height:1.5}
#avArk .nota{font-size:13px;opacity:.7}#avArk .bs{display:flex;flex-direction:column;gap:8px;margin-top:16px}
#avArk button,#avArk a{border:0;border-radius:12px;padding:13px 16px;font-family:inherit;font-size:15px;font-weight:600;cursor:pointer;text-align:center;text-decoration:none}
#avArk .p{background:#162EEA;color:#fff}#avArk .s{background:#f1f1f3;color:#1d1d1f}#avArk .l{background:none;color:#1d1d1f;opacity:.6;padding:8px}
#avArk button:disabled{opacity:.6}`;
    document.head.appendChild(css);
    const d = document.createElement('div'); d.id = 'avArk'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
    d.innerHTML = `<div class="c">
      <div class="cab"><img src="${ICONO}" alt="" onerror="this.style.display='none'"><div><h2>${APP} ahora es ArkiPro</h2><span class="tag">${dias > 0 ? 'Quedan ' + dias + ' día' + (dias === 1 ? '' : 's') : 'Último aviso'}</span></div></div>
      <p>El <b>${fecha}</b> OXEN PRO y Flexio dejarán de funcionar. Todo sigue en <b>ArkiPro</b>, una sola app con todo lo que ya usas y más:</p>
      <ul><li><b>Boceto</b>: todo OXEN PRO, con tus lápices, texturas y levantamientos.</li><li><b>Modelo 3D</b>: todo Flexio.</li><li><b>Láminas</b> para armar tus presentaciones y <b>levantamiento de escaleras</b>.</li></ul>
      <p>Cámbiate en tres pasos:</p>
      <ol><li>Abre la nube ☁ y revisa que <b>todo esté subido</b>. Lo que no subas se pierde al desinstalar.</li><li>Instala <b>ArkiPro</b> y entra con tu <b>misma cuenta RAIKI</b>. Tus trabajos de la nube aparecen ahí.</li><li>Cuando los veas en ArkiPro, <b>desinstala ${APP}</b>.</li></ol>
      <div class="bs">${ANDROID ? '<button class="p" id="avArkIns">Instalar ArkiPro</button>' : `<a class="p" href="${WEB}" target="_blank" rel="noopener">Abrir ArkiPro</a><a class="s" href="${APK}" target="_blank" rel="noopener">Descargar ArkiPro para Android</a>`}
        <button class="l" id="avArkNo">Seguir en ${APP} por ahora</button></div></div>`;
    document.body.appendChild(d);
    document.getElementById('avArkNo').onclick = () => d.remove();
    const b = document.getElementById('avArkIns');
    if (b) b.onclick = async () => {
      const N = nativo();
      if (!(N && N.installUpdate)) { location.href = APK; return; }
      const t0 = b.textContent; let h = null; b.disabled = true; b.textContent = 'Descargando…';
      try { h = await N.addListener('updProgress', x => { b.textContent = 'Descargando… ' + x.p + '%'; }); } catch (e) {}
      try {
        const r = await N.installUpdate({ url: APK });
        b.textContent = r && r.status === 'permission' ? 'Permite «instalar apps» y vuelve a tocar aquí' : 'Toca «Instalar» y abre ArkiPro';
      } catch (e) { b.textContent = 'No se pudo descargar. Revisa tu internet y toca otra vez'; }
      finally { try { h && h.remove(); } catch (e) {} b.disabled = false; setTimeout(() => { if (document.body.contains(b)) b.textContent = t0; }, 6000); }
    };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(mostrar, 1200));
  else setTimeout(mostrar, 1200);
})();
