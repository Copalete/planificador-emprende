// Planificador Emprende — PWA. Todo se guarda en el dispositivo (localStorage).
const KEY = 'planificador-v1';
const $ = (s) => document.querySelector(s);
const blank = { perfil: { marca: '', vende: '', nombre: '', usuario: '', inicio: '' }, hechos: {}, textos: {} };
const esObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
function cargar() { // solo acepta datos con la forma esperada: un valor corrupto no debe dejar la app en blanco
  let r = {};
  try { r = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
  if (!esObj(r)) r = {};
  const perfil = {};
  for (const k of Object.keys(blank.perfil)) perfil[k] = esObj(r.perfil) && typeof r.perfil[k] === 'string' ? r.perfil[k] : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(perfil.inicio) || isNaN(new Date(perfil.inicio + 'T00:00:00'))) perfil.inicio = '';
  const textos = {};
  if (esObj(r.textos)) for (const k of Object.keys(r.textos)) if (typeof r.textos[k] === 'string') textos[k] = r.textos[k];
  const out = { perfil, hechos: esObj(r.hechos) ? r.hechos : {}, textos };
  if (typeof r.clave === 'string') out.clave = r.clave;
  return out;
}
let S = cargar();
// Devuelve true si se guardó. Si no hay espacio o el almacenamiento está bloqueado, avisa en vez de aparentar éxito.
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { toast('No se pudo guardar: sin espacio en el teléfono', 4000); return false; } };
let tab = 'hoy', sel = null;

const hoyISO = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const dayNumber = () => { // 1..30, o <1 si aún no empezó, >30 si terminó
  if (!S.perfil.inicio) return 1;
  const a = new Date(S.perfil.inicio + 'T00:00:00'), b = new Date(hoyISO() + 'T00:00:00');
  return Math.round((b - a) / 864e5) + 1;
};
const clamp = (n) => Math.min(30, Math.max(1, n));

// ---- Licencia: los días de pago vienen cifrados en data.js; la clave los abre ----
let PREM = null;
const bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (u) => Array.from(u, (b) => b.toString(16).padStart(2, '0')).join('');
async function desbloquear(clave) {
  if (!(window.crypto && crypto.subtle)) return 'nocrypto';
  try {
    const norm = clave.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (norm.length < 8) return false;
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', enc.encode(norm), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SAL), iterations: ITER, hash: 'SHA-256' }, base, 320));
    const w = LIC[hex(bits.slice(0, 8))];
    if (!w) return false;
    const wb = bin(w);
    const kek = await crypto.subtle.importKey('raw', bits.slice(8, 40), 'AES-GCM', false, ['decrypt']);
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: wb.slice(0, 12) }, kek, wb.slice(12));
    const K = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const pb = bin(PREMIUM);
    const pl = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: pb.slice(0, 12) }, K, pb.slice(12));
    PREM = JSON.parse(new TextDecoder().decode(pl));
    return true;
  } catch (e) { return false; }
}
const dia = (n) => (PREM && PREM[n] ? { ...DIAS[n - 1], ...PREM[n] } : DIAS[n - 1]);
const bloqueado = (n) => n > FREE && !PREM;
const esc = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function rellenar(t) {
  const p = S.perfil;
  const m = { 'Marca': p.marca, 'qué vendes': p.vende, 'qué haces': p.vende, 'tu nombre': p.nombre };
  t = t.replace(/@\[tumarca\]/g, p.usuario ? '@' + p.usuario.replace(/^@/, '') : '@[tumarca]');
  return t.replace(/\[([^\]]+)\]/g, (x, k) => (m[k] ? m[k] : x));
}
const textoDe = (d) => (S.textos[d.d] != null ? S.textos[d.d] : rellenar(d.texto));
const faltan = (t) => (t.match(/\[[^\]]+\]/g) || []).length;
const textoFaltan = (f) => 'Te faltan ' + f + ' dato' + (f === 1 ? '' : 's') + ' por completar: lo que está entre [corchetes].';

function racha() {
  let n = 0, d = Math.min(dayNumber(), 30);
  if (d < 1) return 0;
  if (!S.hechos[d]) d--; // si hoy aún no se marcó, contar desde ayer
  for (; d >= 1; d--) {
    if (S.hechos[d]) n++;
    else if (!DIAS[d - 1].rest) break;
  }
  return n;
}
let toastT;
function toast(m, ms = 1800) { const t = $('#toast'); t.textContent = m; t.classList.add('v'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('v'), ms); }

function vistaHoy() {
  const real = dayNumber();
  if (!S.perfil.inicio) return vistaPerfil(true);
  if (sel == null) sel = clamp(real);
  if (bloqueado(sel)) return vistaBloqueo(real);
  const d = dia(sel), txt = textoDe(d), f = faltan(txt);
  const nota = real < 1 ? `<div class="aviso">Tu mes empieza el ${S.perfil.inicio}. Puedes adelantarte.</div>`
    : real > 30 ? `<div class="aviso">¡Terminaste el mes! Repite con fotos y productos nuevos.</div>` : '';
  const hist = d.historias.map((h) => `<span class="tag c">${esc(h)}</span>`).join('');
  return `
  ${nota}
  <div class="nav"><button class="sec" id="prev" aria-label="Día anterior" ${sel <= 1 ? 'disabled' : ''}>←</button>
    <strong>Día ${d.d} de 30${d.d === real ? ' · hoy' : ''}</strong>
    <button class="sec" id="next" aria-label="Día siguiente" ${sel >= 30 ? 'disabled' : ''}>→</button></div>
  <div class="card">
    <div class="sem">${esc(d.semana)} · objetivo: ${esc(d.objetivo)}</div>
    ${d.rest ? `<h2>Día de descanso</h2><div class="rest-box">Hoy solo historias.</div>` : `<h2>${esc(d.feed)}</h2>`}
    <div><span class="sem">Historias:</span><br>${hist}</div>
    ${d.rest ? '' : `
    <label for="txt">Texto para el post (puedes editarlo)</label>
    <textarea id="txt">${esc(txt)}</textarea>
    <div class="aviso" id="faltan" role="status" ${f ? '' : 'hidden'}>${textoFaltan(f)}</div>
    <div class="btns"><button id="copiar">Copiar texto</button><button class="sec" id="wa">Enviar por WhatsApp</button></div>`}
    <div class="btns"><button class="${S.hechos[d.d] ? 'ok' : 'c'}" id="hecho">${S.hechos[d.d] ? '✓ Hecho (toca para desmarcar)' : 'Marcar como hecho'}</button></div>
  </div>
  ${d.rest ? '' : `<div class="card sem">Para la imagen del post usa la plantilla "${esc(d.feed)}" del Kit Emprende.</div>`}`;
}

function cajaClave() {
  return `<label for="f-clave">Clave de licencia</label>
    <input id="f-clave" placeholder="PLAN-XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off" spellcheck="false">
    <div class="aviso" id="clave-msg" role="status" hidden></div>
    <div class="btns"><button id="activar">Activar</button></div>`;
}
function vistaBloqueo(real) {
  const d = DIAS[sel - 1];
  return `<div class="nav"><button class="sec" id="prev" aria-label="Día anterior" ${sel <= 1 ? 'disabled' : ''}>←</button>
    <strong>Día ${d.d} de 30${d.d === real ? ' · hoy' : ''}</strong>
    <button class="sec" id="next" aria-label="Día siguiente" ${sel >= 30 ? 'disabled' : ''}>→</button></div>
  <div class="card">
    <div class="sem">${esc(d.semana)} · objetivo: ${esc(d.objetivo)}</div>
    <h2><span aria-hidden="true">🔒</span> ${d.rest ? 'Día de descanso' : 'Contenido completo'}</h2>
    <div class="sem">Los primeros ${FREE} días son gratis. Ingresa la clave que recibiste con tu compra para abrir los 30 días.</div>
    ${cajaClave()}
  </div>`;
}

function vistaMes() {
  const real = dayNumber(), hechos = Object.keys(S.hechos).filter((k) => S.hechos[k]).length;
  let g = '';
  DIAS.forEach((d) => {
    const blq = bloqueado(d.d), hec = S.hechos[d.d];
    const est = [blq ? 'requiere licencia' : '', d.rest ? 'descanso' : '', hec ? 'hecho' : '', d.d === real ? 'hoy' : ''].filter(Boolean).join(', ');
    g += `<button class="dia ${d.rest ? 'rest' : ''} ${hec ? 'hecho' : ''} ${d.d === real ? 'hoy' : ''}" data-d="${d.d}" aria-label="Día ${d.d}${est ? ', ' + est : ''}"${d.d === real ? ' aria-current="date"' : ''}>${d.d}<small aria-hidden="true">${blq ? '🔒' : hec ? '✓' : d.rest ? '☾' : ''}</small></button>`;
  });
  return `<div class="card"><strong>${hechos} de 30 días hechos</strong>
    <div class="prog" role="progressbar" aria-label="Días hechos" aria-valuemin="0" aria-valuemax="30" aria-valuenow="${hechos}"><i style="width:${hechos / 30 * 100}%"></i></div>
    <span class="sem">✓ hecho · ☾ descanso · 🔒 requiere licencia · borde coral = hoy</span></div>
    <div class="grid">${g}</div>`;
}

function vistaPerfil(primera) {
  const p = S.perfil;
  return `<div class="card">
    <h2>${primera ? 'Bienvenido/a <span aria-hidden="true">👋</span>' : 'Mi negocio'}</h2>
    <div class="sem">${primera ? 'Cuéntanos de tu emprendimiento y completamos los textos por ti.' : 'Estos datos rellenan los textos automáticamente.'}</div>
    <label for="f-marca">Nombre de tu marca</label><input id="f-marca" autocomplete="organization" value="${esc(p.marca)}" placeholder="Ej: Dulce Hogar">
    <label for="f-vende">Qué vendes (corto)</label><input id="f-vende" value="${esc(p.vende)}" placeholder="Ej: tortas artesanales">
    <label for="f-nombre">Tu nombre</label><input id="f-nombre" autocomplete="given-name" value="${esc(p.nombre)}" placeholder="Ej: Sofía">
    <label for="f-usuario">Usuario de Instagram (sin @)</label><input id="f-usuario" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(p.usuario)}" placeholder="dulcehogar">
    <label for="f-inicio">Fecha de inicio de tu mes</label><input id="f-inicio" type="date" value="${p.inicio || hoyISO()}">
    <div class="btns"><button id="guardar">${primera ? 'Empezar mi mes' : 'Guardar'}</button></div>
    ${primera ? '' : `<div class="btns"><button class="sec" id="reiniciar">Reiniciar progreso</button></div>`}
  </div>
  ${primera ? '' : `<div class="card"><strong>Licencia</strong>${PREM ? '<div class="aviso ok">✓ Activa: tienes los 30 días.</div>' : cajaClave()}</div>`}
  <div class="card sem">Todo se guarda solo en este teléfono. Funciona sin internet.</div>`;
}

function render() {
  const app = $('#app'), act = document.activeElement, dentro = app.contains(act), idFoco = dentro ? act.id : '';
  document.querySelectorAll('#nav button').forEach((b) => {
    const on = b.dataset.t === tab; b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#racha').textContent = S.perfil.inicio ? '🔥 ' + racha() + (racha() === 1 ? ' día' : ' días') : '';
  app.innerHTML = tab === 'hoy' ? vistaHoy() : tab === 'mes' ? vistaMes() : vistaPerfil(false);
  enlazar();
  if (dentro) { // innerHTML destruye el control enfocado: devolver el foco al equivalente o al contenido
    const e = idFoco && document.getElementById(idFoco);
    (e && !e.disabled ? e : app).focus({ preventScroll: true });
  }
}

function enlazar() {
  const on = (id, fn) => { const e = $(id); if (e) e.onclick = fn; };
  on('#prev', () => { sel--; render(); });
  on('#next', () => { sel++; render(); });
  const txt = $('#txt');
  if (txt) txt.oninput = () => {
    S.textos[sel] = txt.value; save();
    const n = faltan(txt.value), a = $('#faltan');
    if (a) { a.hidden = !n; a.textContent = textoFaltan(n); }
  };
  on('#copiar', async () => {
    try { await navigator.clipboard.writeText(txt.value); toast('Texto copiado'); }
    catch (e) { txt.select(); document.execCommand('copy'); toast('Texto copiado'); }
  });
  on('#wa', () => window.open('https://wa.me/?text=' + encodeURIComponent(txt.value), '_blank'));
  on('#hecho', () => { S.hechos[sel] = !S.hechos[sel]; const ok = save(); render(); if (ok && S.hechos[sel]) toast('¡Muy bien! 🎉'); });
  document.querySelectorAll('.dia').forEach((b) => (b.onclick = () => { sel = +b.dataset.d; tab = 'hoy'; render(); }));
  on('#guardar', () => {
    const v = (i) => $(i).value.trim();
    S.perfil = { marca: v('#f-marca'), vende: v('#f-vende'), nombre: v('#f-nombre'), usuario: v('#f-usuario'), inicio: v('#f-inicio') || hoyISO() };
    // S.textos se conserva: son ediciones del usuario. Los textos sin editar se rellenan solos con los datos nuevos.
    const ok = save(); sel = null; tab = 'hoy'; render(); if (ok) toast('Guardado');
  });
  on('#activar', async () => {
    const msg = $('#clave-msg'), v = $('#f-clave').value;
    msg.hidden = false; msg.textContent = 'Verificando…';
    const r = await desbloquear(v);
    if (r === true) { S.clave = v; const ok = save(); render(); if (ok) toast('¡Licencia activada! 🎉'); }
    else msg.textContent = r === 'nocrypto' ? 'Abre la app desde la dirección https para activar la clave.' : 'Clave no válida. Revisa que esté escrita igual que en tu compra.';
  });
  on('#reiniciar', () => {
    const b = $('#reiniciar');
    if (b.dataset.seguro) { S.hechos = {}; S.textos = {}; const ok = save(); sel = null; tab = 'hoy'; render(); if (ok) toast('Progreso reiniciado'); }
    else { b.dataset.seguro = 1; b.textContent = 'Toca de nuevo para confirmar'; }
  });
}

document.querySelectorAll('#nav button').forEach((b) => (b.onclick = () => { tab = b.dataset.t; if (tab === 'hoy') sel = null; render(); }));
render();
if (S.clave) desbloquear(S.clave).then((ok) => { if (ok === true) render(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
