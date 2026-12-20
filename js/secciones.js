// Secciones editables (contactos, servicios, razones sociales, sedes y tareas).
// Se usan igual en el modo visita y en la ficha del cliente.
// Guardado automático: cada cambio se guarda solo, sin botón de "Guardar".

import * as db from './db.js';
import { icon } from './icons.js';
import { esc, analizarNit, sumarDias, hoyISO, crearICS, descargar, fmtFecha } from './util.js';
import { TIPOS_SERVICIO, OPERADORES } from './modelo.js';
import { $, $$, toast, guardando, guardado } from './ui.js';

// ---------- Guardado automático ----------
const pendientes = new Map();
let tGuardar = null;

export function programar(store, id, k, v) {
  const clave = `${store}:${id}`;
  const p = pendientes.get(clave) || { store, id, cambios: {} };
  p.cambios[k] = v;
  pendientes.set(clave, p);
  guardando();
  clearTimeout(tGuardar);
  tGuardar = setTimeout(guardarPendientes, 400);
}

export async function guardarPendientes() {
  clearTimeout(tGuardar);
  if (!pendientes.size) return;
  const lote = [...pendientes.values()];
  pendientes.clear();
  for (const p of lote) await db.cambiar(p.store, p.id, p.cambios, { silencioso: true });
  guardado();
  window.dispatchEvent(new CustomEvent('datos', { detail: { edicion: true } }));
}

// Si se cierra la app, se apaga la pantalla o se cambia de vista, se guarda lo que falte.
addEventListener('pagehide', () => { guardarPendientes(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') guardarPendientes(); });

// ---------- Campos ----------
function campo({ k, t, v = '', tipo = 'text', ph = '', ancho = false, modo = '', auto = 'off', lista = '', extra = '' }) {
  return `<label class="campo ${ancho ? 'ancho' : ''}"><span>${esc(t)}</span>
    <input class="ctrl" type="${tipo}" data-k="${k}" value="${esc(v)}" placeholder="${esc(ph)}"
      ${modo ? `inputmode="${modo}"` : ''} autocomplete="${auto}" ${lista ? `list="${lista}"` : ''} ${extra}></label>`;
}
function selector({ k, t, v = '', opciones, vacio = 'Elegir…', ancho = false }) {
  const ops = [...opciones];
  if (v && !ops.some((o) => (o.v ?? o) === v)) ops.push(v);
  return `<label class="campo ${ancho ? 'ancho' : ''}"><span>${esc(t)}</span>
    <select class="ctrl" data-k="${k}"><option value="">${esc(vacio)}</option>
      ${ops.map((o) => { const val = o.v ?? o; const txt = o.t ?? o; return `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(txt)}</option>`; }).join('')}
    </select></label>`;
}

function ayudaNit(nit) {
  const a = analizarNit(nit);
  if (!a || a.dvCalc === null) return '';
  if (a.ok === true) return `<span class="ayuda bien">Dígito de verificación correcto</span>`;
  if (a.ok === false) return `<span class="ayuda mal">El dígito de verificación debería ser ${a.dvCalc}</span>`;
  return `<span class="ayuda">Dígito de verificación: ${a.dvCalc}</span>`;
}

// ---------- Definición de cada sección ----------
export const SECCIONES = {
  contactos: {
    icono: 'users', titulo: 'Contactos clave', agregar: 'Contacto',
    vacio: 'Quién toma las decisiones: nombre, cargo, celular y correo.',
    nuevo: () => ({ nombre: '', cargo: '', celular: '', correo: '' }),
    fila: (r, ctx) => `
      ${campo({ k: 'nombre', t: 'Nombre', v: r.nombre, auto: 'off' })}
      ${campo({ k: 'cargo', t: 'Cargo', v: r.cargo })}
      ${campo({ k: 'celular', t: 'Celular', v: r.celular, tipo: 'tel', modo: 'tel', ph: '300 000 0000' })}
      ${campo({ k: 'correo', t: 'Correo', v: r.correo, tipo: 'email', modo: 'email', ph: 'nombre@empresa.com' })}
      ${ctx.visita ? `<label class="check ancho"><input type="checkbox" data-presente value="${esc(r.id)}" ${(ctx.visita.contactosIds || []).includes(r.id) ? 'checked' : ''}> Estuvo en esta visita</label>` : ''}`,
  },
  servicios: {
    icono: 'briefcase', titulo: 'Servicios actuales', agregar: 'Servicio',
    vacio: 'Qué tiene hoy el cliente, con qué operador y cuándo se le vence el contrato.',
    nuevo: () => ({ tipo: '', operador: '', cantidad: '', fechaFin: '', sedeId: '', notas: '' }),
    fila: (r, ctx) => `
      ${selector({ k: 'tipo', t: 'Servicio', v: r.tipo, opciones: TIPOS_SERVICIO, ancho: true })}
      ${campo({ k: 'operador', t: 'Operador actual', v: r.operador, lista: 'lista-operadores', ph: 'Claro, Movistar…' })}
      ${campo({ k: 'cantidad', t: 'Cantidad', v: r.cantidad, tipo: 'number', modo: 'numeric', ph: 'Ej: 40', extra: 'min="0"' })}
      ${campo({ k: 'fechaFin', t: 'Fin de contrato', v: r.fechaFin, tipo: 'date' })}
      ${selector({ k: 'sedeId', t: 'Sede', v: r.sedeId, opciones: (ctx.sedes || []).map((s) => ({ v: s.id, t: s.nombre || s.direccion || 'Sede sin nombre' })), vacio: 'Todas / no aplica' })}
      ${campo({ k: 'notas', t: 'Notas', v: r.notas, ancho: true, ph: 'Plan, valor, inconformidades…' })}`,
  },
  razones: {
    icono: 'hash', titulo: 'NIT y razones sociales', agregar: 'NIT',
    vacio: 'Un cliente puede tener varias razones sociales. Escribe el NIT con su dígito de verificación.',
    nuevo: () => ({ nit: '', razonSocial: '' }),
    fila: (r) => `
      <div style="display:grid;gap:4px;min-width:0"><label class="campo"><span>NIT</span>
        <input class="ctrl" type="text" data-k="nit" value="${esc(r.nit)}" inputmode="numeric" placeholder="900123456-7" autocomplete="off"></label>
        <span data-ayuda-nit>${ayudaNit(r.nit)}</span></div>
      ${campo({ k: 'razonSocial', t: 'Razón social', v: r.razonSocial, ph: 'Empresa S.A.S.' })}`,
  },
  sedes: {
    icono: 'map-pin', titulo: 'Sedes', agregar: 'Sede',
    vacio: 'Dónde opera el cliente: nombre de la sede, dirección y ciudad.',
    nuevo: () => ({ nombre: '', direccion: '', ciudad: '' }),
    fila: (r) => `
      ${campo({ k: 'nombre', t: 'Sede', v: r.nombre, ph: 'Principal, Planta, Bodega…' })}
      ${campo({ k: 'ciudad', t: 'Ciudad', v: r.ciudad })}
      ${campo({ k: 'direccion', t: 'Dirección', v: r.direccion, ancho: true, ph: 'Calle 100 # 10-20' })}`,
  },
  tareas: {
    icono: 'list-checks', titulo: 'Tareas', agregar: 'Tarea',
    vacio: 'Lo que quedaste de hacer con este cliente.',
    nuevo: (ctx) => ({ descripcion: '', fechaLimite: '', recordatorio: '', estado: 'pendiente', origen: 'manual', visitaId: ctx.visita?.id || '' }),
    fila: (r) => `
      <label class="campo ancho"><span>Tarea</span>
        <textarea class="ctrl" data-k="descripcion" rows="2" placeholder="Ej: Enviar cotización de 40 líneas">${esc(r.descripcion)}</textarea></label>
      ${campo({ k: 'fechaLimite', t: 'Fecha límite', v: r.fechaLimite, tipo: 'date' })}
      ${campo({ k: 'recordatorio', t: 'Recordatorio', v: r.recordatorio, tipo: 'datetime-local' })}
      <div class="rapidas ancho">
        <button type="button" class="chip" data-accion="rapida" data-dias="1">Mañana</button>
        <button type="button" class="chip" data-accion="rapida" data-dias="3">En 3 días</button>
        <button type="button" class="chip" data-accion="rapida" data-dias="7">En 1 semana</button>
        <button type="button" class="chip" data-accion="ics">${icon('calendar-plus', 16)}Al calendario</button>
      </div>
      <label class="check ancho"><input type="checkbox" data-k="estado" data-si="hecha" data-no="pendiente" ${r.estado === 'hecha' ? 'checked' : ''}> Hecha</label>`,
  },
};

function filaHTML(store, r, ctx) {
  const def = SECCIONES[store];
  return `<div class="fila" data-store="${store}" data-id="${esc(r.id)}">
    <div class="fila-campos">${def.fila(r, ctx)}</div>
    <button type="button" class="btn-icono" data-accion="borrar" aria-label="Eliminar ${esc(ENTIDAD_SINGULAR[store])}">${icon('trash-2', 18)}</button>
  </div>`;
}
const ENTIDAD_SINGULAR = { contactos: 'contacto', servicios: 'servicio', razones: 'NIT', sedes: 'sede', tareas: 'tarea' };
const ELIMINADO = { contactos: 'Contacto eliminado', servicios: 'Servicio eliminado', razones: 'NIT eliminado', sedes: 'Sede eliminada', tareas: 'Tarea eliminada' };

export function seccionHTML(store, registros, ctx, { titulo } = {}) {
  const def = SECCIONES[store];
  return `<section class="seccion" id="sec-${store}" data-seccion="${store}">
    <div class="seccion-cab">${icon(def.icono, 20)}
      <h2>${esc(titulo || def.titulo)} <span class="cuenta" data-cuenta>${registros.length || ''}</span></h2>
      <button type="button" class="btn btn-peq btn-fantasma" data-accion="agregar" data-store="${store}">${icon('plus', 18)}${esc(def.agregar)}</button>
    </div>
    <div data-filas>${registros.map((r) => filaHTML(store, r, ctx)).join('')}</div>
    <p class="seccion-vacia" data-vacia ${registros.length ? 'hidden' : ''}>${esc(def.vacio)}</p>
  </section>`;
}

export const datalistOperadores = (extra = []) =>
  `<datalist id="lista-operadores">${[...new Set([...OPERADORES, ...extra.filter(Boolean)])].map((o) => `<option value="${esc(o)}">`).join('')}</datalist>`;

function actualizarCuenta(sec) {
  const n = $$('.fila', sec).length;
  sec.querySelector('[data-cuenta]').textContent = n || '';
  sec.querySelector('[data-vacia]').hidden = n > 0;
}

function valorDe(el) {
  if (el.type === 'checkbox') return el.checked ? (el.dataset.si ?? true) : (el.dataset.no ?? false);
  if (el.type === 'number') return el.value === '' ? '' : Number(el.value);
  return el.value;
}

// Conecta un contenedor: escucha cambios y acciones de todas las secciones que tenga dentro.
// ctx = { clienteId, visita, sedes, cliente }
export function montar(cont, ctx) {
  const alCambiar = (e) => {
    const el = e.target;
    if (el.matches('[data-presente]')) {
      const ids = $$('[data-presente]', cont).filter((x) => x.checked).map((x) => x.value);
      ctx.visita.contactosIds = ids;
      programar('visitas', ctx.visita.id, 'contactosIds', ids);
      return;
    }
    const k = el.dataset.k;
    const reg = el.closest('[data-store][data-id]');
    if (!k || !reg) return;
    const v = valorDe(el);
    programar(reg.dataset.store, reg.dataset.id, k, v);

    if (reg.dataset.store === 'razones' && k === 'nit') reg.querySelector('[data-ayuda-nit]').innerHTML = ayudaNit(v);
    if (reg.dataset.store === 'tareas' && k === 'fechaLimite' && e.type === 'change') sugerirRecordatorio(reg, v);
    if (reg.dataset.store === 'sedes' && (k === 'nombre' || k === 'direccion')) refrescarSedes(cont, ctx);
    if (reg.dataset.store === 'clientes' && k === 'nombre') ctx.alCambiarNombre?.(v);
  };
  cont.addEventListener('input', alCambiar);
  cont.addEventListener('change', (e) => { if (e.target.type === 'checkbox' || e.target.tagName === 'SELECT' || e.target.type === 'date' || e.target.type === 'datetime-local') alCambiar(e); });

  cont.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-accion]');
    if (!b || !cont.contains(b)) return;
    const accion = b.dataset.accion;

    if (accion === 'agregar') { await agregarFila(cont, b.dataset.store, ctx); return; }

    if (accion === 'estado-cliente') {
      const grupo = b.closest('[data-store][data-id]');
      $$('[data-accion="estado-cliente"]', grupo).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      programar('clientes', grupo.dataset.id, 'estado', b.dataset.valor);
      return;
    }

    const fila = b.closest('.fila');
    if (!fila) return;
    const { store, id } = fila.dataset;

    if (accion === 'borrar') {
      await guardarPendientes();
      await db.archivar(store, id, true);
      const sec = fila.closest('.seccion');
      const html = fila.outerHTML; const siguiente = fila.nextElementSibling; const padre = fila.parentElement;
      fila.remove(); actualizarCuenta(sec);
      if (store === 'sedes') refrescarSedes(cont, ctx);
      toast(ELIMINADO[store], {
        accion: 'Deshacer',
        alHacer: async () => {
          await db.archivar(store, id, false);
          const tmp = document.createElement('div'); tmp.innerHTML = html;
          padre.insertBefore(tmp.firstElementChild, siguiente && siguiente.isConnected ? siguiente : null);
          actualizarCuenta(sec);
          if (store === 'sedes') refrescarSedes(cont, ctx);
        },
      });
      return;
    }

    if (accion === 'rapida') {
      const f = sumarDias(hoyISO(), Number(b.dataset.dias));
      const inp = fila.querySelector('[data-k="fechaLimite"]');
      inp.value = f; programar(store, id, 'fechaLimite', f);
      sugerirRecordatorio(fila, f, true);
      return;
    }

    if (accion === 'ics') {
      await guardarPendientes();
      const t = await db.get('tareas', id);
      await descargarTareaICS(t, ctx.cliente?.nombre);
    }
  });
}

function sugerirRecordatorio(fila, fecha, forzar = false) {
  const r = fila.querySelector('[data-k="recordatorio"]');
  if (!r || !fecha) return;
  if (forzar || !r.value || r.dataset.auto === '1') {
    r.value = `${fecha}T08:00`; r.dataset.auto = '1';
    programar(fila.dataset.store, fila.dataset.id, 'recordatorio', r.value);
  }
}

async function refrescarSedes(cont, ctx) {
  await guardarPendientes();
  if (!ctx.clienteId) return;
  ctx.sedes = await db.deCliente('sedes', ctx.clienteId);
  for (const sel of $$('[data-store="servicios"] select[data-k="sedeId"]', cont)) {
    const v = sel.value;
    sel.innerHTML = `<option value="">Todas / no aplica</option>` +
      ctx.sedes.map((s) => `<option value="${esc(s.id)}" ${s.id === v ? 'selected' : ''}>${esc(s.nombre || s.direccion || 'Sede sin nombre')}</option>`).join('');
  }
}

async function agregarFila(cont, store, ctx) {
  await guardarPendientes();
  const def = SECCIONES[store];
  const reg = await db.guardar(store, { clienteId: ctx.clienteId, ...def.nuevo(ctx) }, { silencioso: true });
  const sec = $(`#sec-${store}`, cont);
  if (!sec) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = filaHTML(store, reg, ctx);
  const fila = tmp.firstElementChild;
  fila.classList.add('nueva');
  sec.querySelector('[data-filas]').appendChild(fila);
  actualizarCuenta(sec);
  fila.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const primero = fila.querySelector('input:not([type=checkbox]), textarea, select');
  setTimeout(() => primero?.focus({ preventScroll: true }), 250);
}

export async function irASeccion(cont, store, ctx) {
  if (store === 'notas') {
    const n = $('#sec-notas', cont);
    n?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setTimeout(() => n?.querySelector('textarea')?.focus({ preventScroll: true }), 300);
    return;
  }
  await agregarFila(cont, store, ctx);
}

export async function descargarTareaICS(t, nombreCliente = '') {
  if (!t) return;
  const inicio = t.recordatorio || (t.fechaLimite ? `${t.fechaLimite}T08:00` : '');
  if (!inicio) { toast('Primero ponle fecha a la tarea'); return; }
  const blob = crearICS({
    uid: t.id, titulo: t.descripcion || 'Tarea',
    descripcion: [nombreCliente && `Cliente: ${nombreCliente}`, t.fechaLimite && `Fecha límite: ${fmtFecha(t.fechaLimite)}`].filter(Boolean).join('\n'),
    inicio,
  });
  descargar(blob, `tarea-${(t.fechaLimite || 'sin-fecha')}.ics`);
  toast('Abre el archivo para agregarlo a tu calendario');
}
