// Piezas de interfaz compartidas: barra superior, hoja inferior, avisos y confirmaciones.

import { icon } from './icons.js';
import { esc } from './util.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// ---------- Barra superior ----------
export function barra({ titulo, sub = '', atras = '', derecha = '', extra = '' }) {
  $('#barra').innerHTML = `
    <div class="barra-in ${atras ? 'con-atras' : ''}">
      ${atras ? `<a class="btn-icono atras" href="${atras}" aria-label="Volver">${icon('chevron-left', 24)}</a>` : ''}
      <div class="barra-titulo"><h1>${esc(titulo)}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
      ${derecha}
    </div>
    ${extra ? `<div class="barra-extra">${extra}</div>` : ''}`;
  document.title = titulo ? `${titulo} · Visitas` : 'Visitas';
}

export function conTabs(si) { document.body.classList.toggle('sin-tabs', !si); }

// ---------- Indicador de guardado ----------
export function guardando() {
  const g = $('.guardado'); if (!g) return;
  g.classList.add('guardando'); g.innerHTML = `${icon('clock', 14)}Guardando…`;
}
export function guardado() {
  const g = $('.guardado'); if (!g) return;
  g.classList.remove('guardando'); g.innerHTML = `${icon('check', 14)}Guardado`;
}
export const indicadorGuardado = () => `<span class="guardado" aria-live="polite">${icon('check', 14)}Guardado</span>`;

// ---------- Aviso (toast) ----------
let tToast;
export function toast(texto, { accion, alHacer, ms = 4500 } = {}) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(texto)}</span>${accion ? `<button type="button">${esc(accion)}</button>` : ''}`;
  if (accion) t.querySelector('button').onclick = () => { t.classList.remove('visible'); alHacer?.(); };
  t.classList.add('visible');
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove('visible'), ms);
}

// ---------- Hoja inferior (diálogo) ----------
export function abrirHoja({ titulo, cuerpo, pie = '', alCerrar }) {
  const d = $('#hoja');
  d.innerHTML = `
    <div class="hoja-cab"><h2>${esc(titulo)}</h2>
      <button type="button" class="btn-icono" data-cerrar aria-label="Cerrar">${icon('x', 22)}</button></div>
    <div class="hoja-cuerpo">${cuerpo}</div>
    ${pie ? `<div class="hoja-pie">${pie}</div>` : ''}`;
  d.querySelector('[data-cerrar]').onclick = () => cerrarHoja();
  d.onclick = (e) => { if (e.target === d) cerrarHoja(); };
  d.onclose = () => { alCerrar?.(); };
  if (!d.open) d.showModal();
  return d;
}
export function cerrarHoja() { const d = $('#hoja'); if (d.open) d.close(); }

export function confirmar({ titulo, texto, si = 'Aceptar', no = 'Cancelar', peligro = false }) {
  return new Promise((ok) => {
    let r = false;
    const d = abrirHoja({
      titulo,
      cuerpo: `<p style="margin:0">${texto}</p>`,
      pie: `<button type="button" class="btn" data-no>${esc(no)}</button>
            <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-primario'}" data-si>${esc(si)}</button>`,
      alCerrar: () => ok(r),
    });
    d.querySelector('[data-no]').onclick = () => cerrarHoja();
    d.querySelector('[data-si]').onclick = () => { r = true; cerrarHoja(); };
  });
}

export function vacio({ icono = 'info', titulo, texto = '', boton = '' }) {
  return `<div class="vacio">${icon(icono, 40)}<h3>${esc(titulo)}</h3>${texto ? `<p>${texto}</p>` : ''}${boton}</div>`;
}
