// Visitas — app principal: rutas, inicio, tareas, ajustes, estado y modo sin internet.

import * as db from './db.js';
import * as sync from './sync.js';
import { CONFIG, m365Configurado } from './config.js';
import { icon } from './icons.js';
import { esc, fmtLargo, fmtRelativo, fmtFecha, fmtFechaHora, diasHasta, hoyISO, iniciales } from './util.js';
import { $, $$, barra, conTabs, toast, abrirHoja, cerrarHoja, confirmar, vacio, guardado } from './ui.js';
import { guardarPendientes, descargarTareaICS } from './secciones.js';
import { nuevaVisita, vistaVisita, vistaCierre } from './visita.js';
import { vistaClientes, vistaCliente } from './clientes.js';
import { vistaImportar, exportarExcel } from './excel.js';

let refrescar = null; // función de la vista actual para repintar cuando cambian los datos
let instalar = null;  // evento para instalar la app (Android/Chrome)

// Cada pantalla se pinta en un <main> nuevo, para que no se acumulen escuchas de eventos.
function nuevaVista() {
  const v = document.createElement('main');
  v.id = 'vista'; v.className = 'vista'; v.tabIndex = -1;
  $('#vista').replaceWith(v);
  return v;
}

// ---------- Rutas ----------
const RUTAS = [
  [/^#?\/?(inicio)?$/, () => vistaInicio(), true],
  [/^#\/visita\/([\w-]+)\/cierre$/, (m) => vistaCierre(nuevaVista(), m[1])],
  [/^#\/visita\/([\w-]+)$/, (m) => vistaVisita(nuevaVista(), m[1])],
  [/^#\/clientes$/, () => vistaClientes(nuevaVista()), true],
  [/^#\/cliente\/([\w-]+)(?:\/(\w+))?$/, (m) => vistaCliente(nuevaVista(), m[1], m[2] || 'datos')],
  [/^#\/tareas$/, () => vistaTareas(), true],
  [/^#\/ajustes$/, () => vistaAjustes(), true],
  [/^#\/importar$/, () => vistaImportar(nuevaVista())],
];

async function navegar() {
  if (sync.esRespuestaDeInicio()) return; // MSAL está procesando el regreso del inicio de sesión
  await guardarPendientes();
  cerrarHoja();
  const h = location.hash || '#/inicio';
  refrescar = null;
  for (const [re, fn, refresca] of RUTAS) {
    const m = h.match(re);
    if (m) {
      try {
        await fn(m);
        if (refresca) refrescar = async () => { const y = scrollY; await fn(m); scrollTo(0, y); };
      } catch (e) {
        console.error(e);
        $('#vista').innerHTML = `<div class="aviso-caja">${icon('triangle-alert', 18)}<span>Algo falló al abrir esta pantalla: ${esc(e.message)}</span></div>`;
      }
      pintarTabs();
      window.scrollTo(0, 0);
      return;
    }
  }
  location.hash = '#/inicio';
}

// ---------- Pestañas inferiores ----------
async function pintarTabs() {
  const h = location.hash || '#/inicio';
  const activa = h.startsWith('#/cliente') ? 'clientes' : h.startsWith('#/tareas') ? 'tareas' : h.startsWith('#/ajustes') ? 'ajustes' : 'inicio';
  const vencidas = (await tareasActivas()).filter((t) => t.estado !== 'hecha' && t.fechaLimite && diasHasta(t.fechaLimite) < 0).length;
  const tab = (k, ic, t, extra = '') => `<a class="tab" href="#/${k}" ${activa === k ? 'aria-current="page"' : ''}>${icon(ic, 22)}<span>${t}</span>${extra}</a>`;
  $('#tabs').innerHTML = `<div class="tabs-in">
    ${tab('inicio', 'house', 'Inicio')}
    ${tab('clientes', 'building-2', 'Clientes')}
    <div class="tab-fab"><button type="button" class="fab" id="fab" aria-label="Nueva visita">${icon('plus', 28)}</button></div>
    ${tab('tareas', 'list-checks', 'Tareas', vencidas ? `<span class="badge-tab num">${vencidas}</span>` : '')}
    ${tab('ajustes', 'settings', 'Ajustes')}
  </div>`;
  $('#fab').onclick = () => nuevaVisita();
}

// Tareas de clientes que no están eliminados.
async function tareasActivas() {
  const [tareas, clientes] = await Promise.all([db.todos('tareas'), db.todos('clientes')]);
  const vivos = new Set(clientes.map((c) => c.id));
  return tareas.filter((t) => !t.clienteId || vivos.has(t.clienteId));
}

// ---------- Estado (guardado / Excel) ----------
async function estadoDatos() {
  if (m365Configurado()) return sync.estado();
  const n = await db.cambiosSinExportar();
  const ultimo = await db.meta('ultimoExport', '');
  if (!(await db.hayDatos())) return { tipo: 'ok', texto: 'Guardado en este dispositivo' };
  if (n) return { tipo: 'pendiente', texto: `${n} ${n === 1 ? 'cambio' : 'cambios'} sin exportar a Excel` };
  return { tipo: 'ok', texto: ultimo ? `Exportado a Excel ${fmtRelativo(ultimo.slice(0, 10)).toLowerCase()}` : 'Guardado en este dispositivo' };
}
async function chipEstado() {
  const e = await estadoDatos();
  const ic = e.tipo === 'error' ? 'triangle-alert' : !navigator.onLine ? 'wifi-off' : e.tipo === 'pendiente' ? 'cloud-off' : 'cloud';
  return `<a class="estado ${e.tipo}" href="#/ajustes">${icon(ic, 14)}${esc(e.texto)}</a>`;
}

// ---------- Inicio ----------
async function vistaInicio() {
  const vista = nuevaVista();
  conTabs(true);
  const chip = await chipEstado();
  const [clientes, servicios, visitas, tareas] = await Promise.all([db.todos('clientes'), db.todos('servicios'), db.todos('visitas'), tareasActivas()]);
  const nombre = new Map(clientes.map((c) => [c.id, c.nombre]));
  const enCurso = visitas.filter((v) => !v.cerrada && nombre.has(v.clienteId)).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const pendientes = tareas.filter((t) => t.estado !== 'hecha');
  const paraHoy = pendientes.filter((t) => t.fechaLimite && diasHasta(t.fechaLimite) <= 0).sort((a, b) => a.fechaLimite.localeCompare(b.fechaLimite));
  const diasRen = await db.meta('diasRenovacion', CONFIG.DIAS_RENOVACION);
  const porVencer = servicios.filter((s) => nombre.has(s.clienteId) && s.fechaFin && diasHasta(s.fechaFin) <= diasRen && diasHasta(s.fechaFin) >= -30)
    .sort((a, b) => a.fechaFin.localeCompare(b.fechaFin));
  const persistente = await navigator.storage?.persisted?.();
  if (!vista.isConnected) return; // ya se abrió otra pantalla
  barra({ titulo: CONFIG.NOMBRE_APP, derecha: `<span id="chip-estado">${chip}</span>` });

  const filaTarea = (t) => {
    const d = t.fechaLimite ? diasHasta(t.fechaLimite) : null;
    return `<li class="${t.estado === 'hecha' ? 'tarea-hecha' : ''}"><div class="item">
      <button type="button" class="tarea-check" role="checkbox" aria-checked="${t.estado === 'hecha'}" data-check="${esc(t.id)}" aria-label="Marcar como hecha"><span class="aro">${t.estado === 'hecha' ? icon('check', 14) : ''}</span></button>
      <button type="button" class="item-cuerpo" style="background:none;border:0;text-align:left;padding:0" data-editar="${esc(t.id)}">
        <span class="item-titulo multi">${esc(t.descripcion || 'Tarea sin descripción')}</span>
        <span class="item-sub"><span class="${d !== null && d < 0 ? 'vencida' : ''}">${esc(t.fechaLimite ? fmtRelativo(t.fechaLimite) : 'Sin fecha')}</span>${nombre.get(t.clienteId) ? ` · ${esc(nombre.get(t.clienteId))}` : ''}</span>
      </button></div></li>`;
  };

  vista.innerHTML = `
    <div class="saludo"><h2>${esc(fmtLargo())}</h2>
      <p>${paraHoy.length ? `${paraHoy.length} ${paraHoy.length === 1 ? 'tarea para hoy o vencida' : 'tareas para hoy o vencidas'}` : 'Nada vencido. Buen día para visitar.'}</p></div>

    ${window.self !== window.top ? `<div class="aviso-caja">${icon('info', 18)}<span><strong>Vista previa.</strong> Aquí no funcionan exportar a Excel, el calendario ni el modo sin internet, y lo que escribas queda solo en este navegador. Para usarla con clientes reales, publícala en GitHub Pages (ver README).</span></div>` : ''}
    ${!clientes.length ? `<div class="info-caja">${icon('info', 18)}<span>Empieza con <strong>Nueva visita</strong> o carga los clientes que ya tienes en Excel.</span></div>` : ''}
    ${persistente === false && clientes.length ? `<div class="aviso-caja">${icon('triangle-alert', 18)}<span>Instala la app en la pantalla de inicio para que el navegador no borre los datos guardados. <a href="#/ajustes" style="color:inherit;font-weight:700">Cómo hacerlo</a></span></div>` : ''}

    ${enCurso.map((v) => `<a class="en-curso" href="#/visita/${esc(v.id)}">${icon('clock', 22)}<span class="item-cuerpo"><strong>Visita en curso: ${esc(nombre.get(v.clienteId) || '')}</strong><span class="peq">Empezó ${esc(fmtFechaHora(v.fecha))} · Continuar</span></span>${icon('chevron-right', 20)}</a>`).join('')}

    <div style="display:grid;gap:8px">
      <button type="button" class="btn btn-primario btn-grande" id="nueva-visita">${icon('plus', 22)}Nueva visita</button>
      ${!clientes.length ? `<a class="btn btn-bloque" href="#/importar">${icon('upload', 20)}Importar mi Excel de clientes</a>` : ''}
    </div>

    <h2 class="titulo">Para hoy <a href="#/tareas">Ver todas</a></h2>
    ${paraHoy.length ? `<ul class="lista" id="lista-hoy">${paraHoy.slice(0, 6).map(filaTarea).join('')}</ul>${paraHoy.length > 6 ? `<p class="peq suave" style="margin:8px 4px">y ${paraHoy.length - 6} más en Tareas</p>` : ''}`
      : `<div class="lista vacio-mini">${pendientes.length ? `Tienes ${pendientes.length} ${pendientes.length === 1 ? 'tarea próxima' : 'tareas próximas'}, ninguna para hoy.` : 'Sin tareas pendientes.'}</div>`}

    <h2 class="titulo">Contratos por vencer <span class="xs suave" style="text-transform:none;letter-spacing:0;font-weight:500">próximos ${diasRen} días</span></h2>
    ${porVencer.length ? `<ul class="lista">${porVencer.slice(0, 8).map((s) => {
        const d = diasHasta(s.fechaFin);
        return `<li><a class="item" href="#/cliente/${esc(s.clienteId)}/servicios">
          <span class="avatar">${esc(iniciales(nombre.get(s.clienteId)))}</span>
          <span class="item-cuerpo"><span class="item-titulo">${esc(nombre.get(s.clienteId) || '')}</span>
          <span class="item-sub">${esc([s.tipo || 'Servicio', s.operador].filter(Boolean).join(' · '))}</span></span>
          <span class="etiqueta ${d < 0 ? 'peligro' : d <= 30 ? 'aviso' : ''}">${d < 0 ? `Venció ${fmtFecha(s.fechaFin)}` : d === 0 ? 'Vence hoy' : `${d} días`}</span></a></li>`;
      }).join('')}</ul>`
      : `<div class="lista vacio-mini">Ningún contrato vence en los próximos ${diasRen} días.</div>`}`;

  $('#nueva-visita', vista).onclick = () => nuevaVisita();
  montarListaTareas(vista);
}

// Marcar hecha / editar desde cualquier lista de tareas.
function montarListaTareas(cont) {
  cont.addEventListener('click', async (e) => {
    const chk = e.target.closest('[data-check]');
    if (chk) {
      const t = await db.get('tareas', chk.dataset.check);
      const nuevo = t.estado === 'hecha' ? 'pendiente' : 'hecha';
      chk.setAttribute('aria-checked', String(nuevo === 'hecha'));
      chk.querySelector('.aro').innerHTML = nuevo === 'hecha' ? icon('check', 14) : '';
      chk.closest('li')?.classList.toggle('tarea-hecha', nuevo === 'hecha');
      await db.cambiar('tareas', t.id, { estado: nuevo }, { silencioso: true });
      toast(nuevo === 'hecha' ? 'Tarea hecha' : 'Tarea pendiente otra vez', {
        accion: 'Deshacer', alHacer: async () => { await db.cambiar('tareas', t.id, { estado: t.estado }); },
      });
      setTimeout(() => { if (refrescar) refrescar(); pintarTabs(); }, 900);
      return;
    }
    const ed = e.target.closest('[data-editar]');
    if (ed) editarTarea(ed.dataset.editar);
  });
}

// ---------- Tareas ----------
let filtroTareas = { ver: 'pendientes', cliente: '' };

async function vistaTareas() {
  const vista = nuevaVista();
  conTabs(true);
  const [tareas, clientes] = await Promise.all([tareasActivas(), db.todos('clientes')]);
  const nombre = new Map(clientes.map((c) => [c.id, c.nombre]));
  const deCliente = filtroTareas.cliente ? tareas.filter((t) => t.clienteId === filtroTareas.cliente) : tareas;
  const pend = deCliente.filter((t) => t.estado !== 'hecha');
  const hechas = deCliente.filter((t) => t.estado === 'hecha').sort((a, b) => (b.actualizado || '').localeCompare(a.actualizado || ''));
  const grupos = [
    ['Vencidas', pend.filter((t) => t.fechaLimite && diasHasta(t.fechaLimite) < 0)],
    ['Hoy', pend.filter((t) => t.fechaLimite && diasHasta(t.fechaLimite) === 0)],
    ['Próximas', pend.filter((t) => t.fechaLimite && diasHasta(t.fechaLimite) > 0)],
    ['Sin fecha', pend.filter((t) => !t.fechaLimite)],
  ].map(([t, l]) => [t, l.sort((a, b) => (a.fechaLimite || '').localeCompare(b.fechaLimite || ''))]);
  if (!vista.isConnected) return;

  barra({
    titulo: 'Tareas',
    sub: `${pend.length} ${pend.length === 1 ? 'pendiente' : 'pendientes'}`,
    derecha: `<button type="button" class="btn-icono" id="nueva-tarea" aria-label="Nueva tarea">${icon('plus', 24)}</button>`,
    extra: `<div style="display:flex;gap:8px;align-items:center">
      <div class="chips" style="flex:none">
        <button type="button" class="chip" data-ver="pendientes" aria-pressed="${filtroTareas.ver === 'pendientes'}">Pendientes <span class="cuenta">${pend.length}</span></button>
        <button type="button" class="chip" data-ver="hechas" aria-pressed="${filtroTareas.ver === 'hechas'}">Hechas <span class="cuenta">${hechas.length}</span></button>
      </div>
      <select class="ctrl" id="filtro-cliente" style="min-height:36px;padding-top:4px;padding-bottom:4px;font-size:var(--t-sm)" aria-label="Filtrar por cliente">
        <option value="">Todos los clientes</option>
        ${[...clientes].sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es')).map((c) => `<option value="${esc(c.id)}" ${filtroTareas.cliente === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
      </select></div>`,
  });

  const fila = (t) => {
    const d = t.fechaLimite ? diasHasta(t.fechaLimite) : null;
    return `<li class="${t.estado === 'hecha' ? 'tarea-hecha' : ''}"><div class="item">
      <button type="button" class="tarea-check" role="checkbox" aria-checked="${t.estado === 'hecha'}" data-check="${esc(t.id)}" aria-label="Marcar como hecha"><span class="aro">${t.estado === 'hecha' ? icon('check', 14) : ''}</span></button>
      <button type="button" class="item-cuerpo" style="background:none;border:0;text-align:left;padding:0" data-editar="${esc(t.id)}">
        <span class="item-titulo multi">${esc(t.descripcion || 'Tarea sin descripción')}</span>
        <span class="item-sub"><span class="${d !== null && d < 0 && t.estado !== 'hecha' ? 'vencida' : d === 0 ? 'pronto' : ''}">${esc(t.fechaLimite ? fmtRelativo(t.fechaLimite) : 'Sin fecha')}</span>${t.recordatorio && t.estado !== 'hecha' ? ` · ${icon('clock', 12, 'style="display:inline;vertical-align:-1px"')}` : ''}${nombre.get(t.clienteId) ? ` · ${esc(nombre.get(t.clienteId))}` : ''}</span>
      </button></div></li>`;
  };

  if (filtroTareas.ver === 'hechas') {
    vista.innerHTML = hechas.length ? `<ul class="lista" style="margin-top:8px">${hechas.map(fila).join('')}</ul>` : vacio({ icono: 'circle-check', titulo: 'Aún no hay tareas hechas' });
  } else if (!pend.length) {
    vista.innerHTML = vacio({ icono: 'list-checks', titulo: 'Sin tareas pendientes', texto: 'Las tareas salen de tus visitas o las creas con el botón +.' });
  } else {
    vista.innerHTML = grupos.filter(([, l]) => l.length).map(([t, l]) => `<h2 class="titulo">${t} <span class="xs suave num" style="text-transform:none">${l.length}</span></h2><ul class="lista">${l.map(fila).join('')}</ul>`).join('');
  }

  $$('[data-ver]').forEach((b) => (b.onclick = () => { filtroTareas.ver = b.dataset.ver; vistaTareas(); }));
  $('#filtro-cliente').onchange = (e) => { filtroTareas.cliente = e.target.value; vistaTareas(); };
  $('#nueva-tarea').onclick = () => editarTarea(null);
  montarListaTareas(vista);
}

async function editarTarea(id) {
  const t = id ? await db.get('tareas', id) : { descripcion: '', fechaLimite: '', recordatorio: '', estado: 'pendiente', origen: 'manual', clienteId: filtroTareas.cliente || '' };
  const clientes = (await db.todos('clientes')).sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
  const cliente = clientes.find((c) => c.id === t.clienteId);
  const d = abrirHoja({
    titulo: id ? 'Tarea' : 'Nueva tarea',
    cuerpo: `
      <label class="campo"><span>Tarea</span><textarea class="ctrl" id="t-desc" rows="3" placeholder="Ej: Llamar a Ana para confirmar la demo">${esc(t.descripcion)}</textarea></label>
      <label class="campo"><span>Cliente</span><select class="ctrl" id="t-cliente"><option value="">Sin cliente</option>
        ${clientes.map((c) => `<option value="${esc(c.id)}" ${c.id === t.clienteId ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <label class="campo"><span>Fecha límite</span><input class="ctrl" type="date" id="t-fecha" value="${esc(t.fechaLimite)}"></label>
        <label class="campo"><span>Recordatorio</span><input class="ctrl" type="datetime-local" id="t-rec" value="${esc(t.recordatorio)}"></label>
      </div>
      <div class="rapidas">
        <button type="button" class="chip" data-dias="0">Hoy</button><button type="button" class="chip" data-dias="1">Mañana</button>
        <button type="button" class="chip" data-dias="3">En 3 días</button><button type="button" class="chip" data-dias="7">En 1 semana</button></div>
      ${id ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
        <button type="button" class="btn btn-peq" id="t-ics">${icon('calendar-plus', 18)}Agregar al calendario</button>
        ${cliente ? `<a class="btn btn-peq" href="#/cliente/${esc(cliente.id)}/tareas" id="t-ir">${icon('building-2', 18)}Ir al cliente</a>` : ''}
        <button type="button" class="btn btn-peq btn-fantasma btn-peligro" id="t-borrar">${icon('trash-2', 18)}Eliminar</button></div>` : ''}
      ${t.origen === 'sugerida' ? `<p class="ayuda">${icon('lightbulb', 14, 'style="display:inline;vertical-align:-2px"')} Sugerida por la app al cerrar una visita.</p>` : ''}`,
    pie: `<button type="button" class="btn" data-cancelar>Cancelar</button><button type="button" class="btn btn-primario" data-guardar>${id ? 'Guardar' : 'Crear tarea'}</button>`,
  });
  const fecha = $('#t-fecha', d), rec = $('#t-rec', d);
  const ponerFecha = (f) => { const auto = !rec.value || rec.value.slice(0, 10) === fecha.value; fecha.value = f; if (auto) rec.value = `${f}T08:00`; };
  fecha.addEventListener('change', () => { if (!rec.value && fecha.value) rec.value = `${fecha.value}T08:00`; });
  $$('[data-dias]', d).forEach((b) => (b.onclick = () => { const x = new Date(); x.setDate(x.getDate() + Number(b.dataset.dias)); ponerFecha(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`); }));
  d.querySelector('[data-cancelar]').onclick = () => cerrarHoja();
  d.querySelector('[data-guardar]').onclick = async () => {
    const desc = $('#t-desc', d).value.trim();
    if (!desc) { $('#t-desc', d).focus(); return; }
    await db.guardar('tareas', { ...t, descripcion: desc, clienteId: $('#t-cliente', d).value, fechaLimite: fecha.value, recordatorio: rec.value });
    cerrarHoja(); toast(id ? 'Tarea guardada' : 'Tarea creada');
    refrescar?.(); pintarTabs();
  };
  $('#t-ics', d)?.addEventListener('click', async () => {
    await db.guardar('tareas', { ...t, descripcion: $('#t-desc', d).value.trim() || t.descripcion, fechaLimite: fecha.value, recordatorio: rec.value }, { silencioso: true });
    descargarTareaICS(await db.get('tareas', id), cliente?.nombre);
  });
  $('#t-ir', d)?.addEventListener('click', () => cerrarHoja());
  $('#t-borrar', d)?.addEventListener('click', async () => {
    await db.archivar('tareas', id, true); cerrarHoja();
    toast('Tarea eliminada', { accion: 'Deshacer', alHacer: () => db.archivar('tareas', id, false) });
  });
  if (!id) setTimeout(() => $('#t-desc', d).focus(), 120);
}

// ---------- Ajustes ----------
async function vistaAjustes() {
  const vista = nuevaVista();
  conTabs(true);
  const diasRen = await db.meta('diasRenovacion', CONFIG.DIAS_RENOVACION);
  const ultimoExport = await db.meta('ultimoExport', '');
  const sinExportar = await db.cambiosSinExportar();
  const persistente = await navigator.storage?.persisted?.();
  const uso = await navigator.storage?.estimate?.();
  const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const m365 = m365Configurado();
  const est = m365 ? await sync.estado() : null;
  const ultimaSync = await db.meta('m365.ultimaSync', '');
  if (!vista.isConnected) return;
  barra({ titulo: 'Ajustes' });

  vista.innerHTML = `
    <h2 class="titulo">Excel</h2>
    <ul class="lista">
      <li><a class="item" href="#/importar">${icon('upload', 22)}<span class="item-cuerpo"><span class="item-titulo">Importar Excel</span><span class="item-sub">Carga los clientes que ya tienes</span></span>${icon('chevron-right', 20, 'class="ic chev"')}</a></li>
      <li><button type="button" class="item" id="exportar">${icon('download', 22)}<span class="item-cuerpo"><span class="item-titulo">Exportar a Excel</span>
        <span class="item-sub">${sinExportar ? `${sinExportar} ${sinExportar === 1 ? 'cambio' : 'cambios'} desde el último` : 'Sin cambios nuevos'}${ultimoExport ? ` · último: ${esc(fmtFechaHora(ultimoExport))}` : ''}</span></span></button></li>
    </ul>
    <p class="ayuda" style="margin:8px 4px 0">El archivo trae una hoja por tipo de dato (Clientes, Contactos, Servicios, Tareas…), con un ID por fila para no duplicar.</p>

    <h2 class="titulo">Microsoft 365</h2>
    <div class="tarjeta">
      ${!m365 ? `<div style="display:flex;gap:10px">${icon('cloud-off', 22, 'class="ic suave"')}<div>
          <strong>Aún no está conectado</strong>
          <p class="peq suave" style="margin:4px 0 0">Para que la app escriba sola en el Excel de la empresa y cree las tareas en Microsoft To Do, TI tiene que registrarla. Mientras tanto todo funciona aquí y exportas con un botón. Los pasos están en <code>docs/solicitud-ti.md</code>.</p></div></div>`
      : !sync.conSesion() ? `<p class="peq" style="margin:0 0 12px">La app está configurada. Inicia sesión con tu cuenta de la empresa.</p>
          ${est?.tipo === 'error' ? `<div class="aviso-caja">${icon('triangle-alert', 18)}<span>${esc(est.texto)}</span></div>` : ''}
          <button type="button" class="btn btn-primario btn-bloque" id="m365-entrar">${icon('log-in', 20)}Iniciar sesión con Microsoft</button>`
      : `<div style="display:grid;gap:10px">
          <div class="peq">Conectado como <strong>${esc(sync.usuario())}</strong></div>
          <div><span class="estado ${est.tipo}">${icon(est.tipo === 'error' ? 'triangle-alert' : 'cloud', 14)}${esc(est.texto)}</span></div>
          ${ultimaSync ? `<div class="xs suave">Última sincronización: ${esc(fmtFechaHora(ultimaSync))}</div>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-peq" id="m365-sync">${icon('refresh-cw', 18)}Sincronizar ahora</button>
            <button type="button" class="btn btn-peq btn-fantasma" id="m365-salir">${icon('log-out', 18)}Cerrar sesión</button></div></div>`}
    </div>

    <h2 class="titulo">Renovaciones</h2>
    <div class="lista"><div class="ajuste">${icon('calendar-clock', 22)}
      <label class="item-cuerpo" for="dias-ren"><span class="item-titulo multi">Avisar antes del fin de contrato</span><span class="item-sub multi">Días de anticipación para la tarea de renovación</span></label>
      <input class="ctrl num" type="number" id="dias-ren" min="0" max="730" inputmode="numeric" value="${esc(diasRen)}"></div></div>

    <h2 class="titulo">Este dispositivo</h2>
    <ul class="lista">
      <li><div class="item">${icon(persistente ? 'hard-drive' : 'triangle-alert', 22, persistente ? '' : 'style="color:var(--aviso)"')}<span class="item-cuerpo"><span class="item-titulo">${persistente ? 'Almacenamiento protegido' : 'Almacenamiento sin proteger'}</span>
        <span class="item-sub multi">${persistente ? 'El navegador no borrará los datos por falta de espacio.' : 'Instala la app en la pantalla de inicio para que el navegador no borre los datos.'}${uso?.usage ? ` Usando ${(uso.usage / 1048576).toFixed(1)} MB.` : ''}</span></span></div></li>
      ${!instalada ? `<li><div class="item">${icon('smartphone', 22)}<span class="item-cuerpo"><span class="item-titulo">Instalar la app</span>
        <span class="item-sub multi">${esIOS ? 'En Safari: botón Compartir → “Agregar a inicio”.' : instalar ? 'Queda como una app más, y abre sin internet.' : 'En Chrome: menú ⋮ → “Instalar app” o “Agregar a la pantalla principal”.'}</span></span>
        ${instalar ? '<button type="button" class="btn btn-peq btn-primario" id="instalar">Instalar</button>' : ''}</div></li>` : ''}
      <li><button type="button" class="item" id="borrar-todo" style="color:var(--peligro)">${icon('trash-2', 22)}<span class="item-cuerpo"><span class="item-titulo">Borrar los datos de este dispositivo</span>
        <span class="item-sub">No toca ningún Excel</span></span></button></li>
    </ul>

    <p class="xs suave" style="text-align:center;margin:24px 0 0">${esc(CONFIG.NOMBRE_APP)} ${esc(CONFIG.VERSION)} · Funciona sin internet<br>Tus datos solo quedan en este dispositivo${m365 ? ' y en el Microsoft 365 de la empresa' : ''}.</p>`;

  $('#exportar', vista).onclick = async () => {
    try { await guardarPendientes(); await exportarExcel(); toast('Excel descargado'); vistaAjustes(); }
    catch (e) { toast(`No se pudo exportar: ${e.message}`); }
  };
  $('#dias-ren', vista).onchange = async (e) => {
    const v = Math.max(0, Math.min(730, Number(e.target.value) || 0));
    e.target.value = v; await db.ponerMeta('diasRenovacion', v); toast('Guardado');
  };
  $('#instalar')?.addEventListener('click', async () => { instalar.prompt(); await instalar.userChoice; instalar = null; vistaAjustes(); });
  $('#borrar-todo', vista).onclick = async () => {
    const pend = m365 ? (await db.cola()).length : await db.cambiosSinExportar();
    const ok = await confirmar({
      titulo: 'Borrar los datos de este dispositivo',
      texto: `${pend ? `<strong>Hay ${pend} ${pend === 1 ? 'cambio que no está' : 'cambios que no están'} en ningún Excel.</strong> Si sigues, se pierden. ` : ''}Se borran clientes, visitas y tareas de este dispositivo. El Excel no se toca.`,
      si: 'Borrar todo', peligro: true,
    });
    if (!ok) return;
    await db.borrarTodo(); toast('Datos borrados'); location.hash = '#/inicio';
  };
  $('#m365-entrar')?.addEventListener('click', () => sync.iniciarSesion().catch((e) => toast(e.message)));
  $('#m365-sync')?.addEventListener('click', async () => { await sync.sincronizar(); vistaAjustes(); });
  $('#m365-salir')?.addEventListener('click', async () => {
    const pend = (await db.cola()).length;
    if (pend && !(await confirmar({ titulo: 'Cerrar sesión', texto: `Hay ${pend} cambios sin subir al Excel. Quedan guardados en este dispositivo y se suben cuando vuelvas a entrar.`, si: 'Cerrar sesión' }))) return;
    sync.cerrarSesion();
  });
}

// ---------- Repintar cuando cambian los datos ----------
let tRefresco;
addEventListener('datos', (e) => {
  if (e.detail?.edicion) return; // mientras se escribe no se repinta la pantalla
  clearTimeout(tRefresco);
  tRefresco = setTimeout(() => { refrescar?.(); pintarTabs(); }, 250);
});
addEventListener('sync', async () => {
  const c = $('#chip-estado'); if (c) c.innerHTML = await chipEstado();
  if ((location.hash || '').startsWith('#/ajustes')) vistaAjustes();
});
addEventListener('online', async () => { const c = $('#chip-estado'); if (c) c.innerHTML = await chipEstado(); });
addEventListener('offline', async () => { const c = $('#chip-estado'); if (c) c.innerHTML = await chipEstado(); });

// ---------- Instalación y modo sin internet ----------
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instalar = e; });

let actualizando = false;
function registrarServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const avisar = (w) => {
      const a = $('#aviso-version');
      a.innerHTML = `<span>Hay una versión nueva</span><button type="button">Actualizar</button>`;
      a.hidden = false;
      a.querySelector('button').onclick = async () => { await guardarPendientes(); actualizando = true; w.postMessage('actualizar'); };
    };
    if (reg.waiting && navigator.serviceWorker.controller) avisar(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) avisar(w); });
    });
  }).catch(() => { /* sin service worker la app igual funciona mientras haya conexión */ });
  // Solo se recarga cuando el usuario tocó "Actualizar" (no en la primera instalación).
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (actualizando) { actualizando = false; location.reload(); } });
}

async function arrancar() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* el navegador decide */ }
  if (m365Configurado()) {
    const volviendo = sync.esRespuestaDeInicio();
    await sync.iniciar();
    if (volviendo) { history.replaceState(null, '', location.pathname + '#/ajustes'); }
  }
  addEventListener('hashchange', navegar);
  await navegar();
  registrarServiceWorker();
}

arrancar();
