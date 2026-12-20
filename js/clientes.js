// Lista de clientes con buscador y ficha del cliente con pestañas.

import * as db from './db.js';
import { icon } from './icons.js';
import { esc, norm, fmtRelativo, fmtFechaHora, iniciales } from './util.js';
import { $, barra, conTabs, abrirHoja, cerrarHoja, confirmar, toast, vacio, indicadorGuardado } from './ui.js';
import { seccionHTML, montar, guardarPendientes, datalistOperadores } from './secciones.js';
import { nuevaVisita } from './visita.js';

// ---------- Lista ----------
let ultimaBusqueda = '';

export async function vistaClientes(cont) {
  conTabs(true);
  const [clientes, razones, contactos] = await Promise.all([db.todos('clientes'), db.todos('razones'), db.todos('contactos')]);
  const idx = new Map(clientes.map((c) => [c.id, { texto: norm(c.nombre), nit: '', nContactos: 0 }]));
  for (const r of razones) {
    const i = idx.get(r.clienteId); if (!i) continue;
    i.texto += ` ${norm(r.nit)} ${(r.nit || '').replace(/\D/g, '')} ${norm(r.razonSocial)}`;
    if (!i.nit && r.nit) i.nit = r.nit;
  }
  for (const c of contactos) { const i = idx.get(c.clienteId); if (i) { i.texto += ` ${norm(c.nombre)}`; i.nContactos++; } }
  clientes.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', 'es'));
  if (!cont.isConnected) return;

  barra({
    titulo: 'Clientes',
    sub: clientes.length ? `${clientes.length} ${clientes.length === 1 ? 'cliente' : 'clientes'}` : '',
    derecha: `<button type="button" class="btn-icono" id="nuevo-cliente" aria-label="Nuevo cliente">${icon('user-plus', 22)}</button>`,
    extra: clientes.length ? `<input class="ctrl" type="search" id="buscar-clientes" placeholder="Buscar por nombre, NIT o contacto" autocomplete="off" value="${esc(ultimaBusqueda)}">` : '',
  });

  if (!clientes.length) {
    cont.innerHTML = vacio({
      icono: 'building-2', titulo: 'Aún no tienes clientes',
      texto: 'Crea uno al empezar una visita o importa tu Excel actual.',
      boton: `<div style="display:grid;gap:8px;max-width:280px;margin:0 auto">
        <button type="button" class="btn btn-primario" data-nueva>${icon('plus', 20)}Nueva visita</button>
        <a class="btn" href="#/importar">${icon('upload', 20)}Importar Excel</a></div>`,
    });
    cont.querySelector('[data-nueva]').onclick = () => nuevaVisita();
  } else {
    cont.innerHTML = `<ul class="lista" id="lista-clientes"></ul><p class="vacio-mini" id="sin-resultados" hidden>No hay clientes con esa búsqueda.</p>`;
    const ul = $('#lista-clientes', cont);
    const pintar = () => {
      const q = norm(ultimaBusqueda);
      const lista = q ? clientes.filter((c) => idx.get(c.id).texto.includes(q)) : clientes;
      ul.innerHTML = lista.map((c) => {
        const i = idx.get(c.id);
        const sub = [i.nit && `NIT ${i.nit}`, i.nContactos && `${i.nContactos} ${i.nContactos === 1 ? 'contacto' : 'contactos'}`, c.ultimaVisita ? `Visita: ${fmtRelativo(c.ultimaVisita)}` : 'Sin visitas'].filter(Boolean).join(' · ');
        return `<li><a class="item" href="#/cliente/${esc(c.id)}">
          <span class="avatar">${esc(iniciales(c.nombre))}</span>
          <span class="item-cuerpo"><span class="item-titulo">${esc(c.nombre || 'Sin nombre')}</span><span class="item-sub">${esc(sub)}</span></span>
          ${c.estado !== 'cliente' ? '<span class="etiqueta">Prospecto</span>' : ''}
          ${icon('chevron-right', 20, 'class="ic chev"')}</a></li>`;
      }).join('');
      ul.hidden = !lista.length;
      $('#sin-resultados', cont).hidden = !!lista.length;
    };
    pintar();
    $('#buscar-clientes')?.addEventListener('input', (e) => { ultimaBusqueda = e.target.value; pintar(); });
  }
  $('#nuevo-cliente').onclick = () => crearCliente();
}

function crearCliente() {
  const d = abrirHoja({
    titulo: 'Nuevo cliente',
    cuerpo: `<label class="campo"><span>Nombre del cliente</span><input class="ctrl" id="nombre-nuevo" autocomplete="off" placeholder="Empresa S.A.S." enterkeyhint="done"></label>`,
    pie: `<button type="button" class="btn" data-cerrar2>Cancelar</button><button type="button" class="btn btn-primario" data-crear>Crear</button>`,
  });
  const inp = $('#nombre-nuevo', d);
  const crear = async () => {
    const nombre = inp.value.trim();
    if (!nombre) { inp.focus(); return; }
    const c = await db.guardar('clientes', { nombre, estado: 'prospecto', notas: '', ultimaVisita: '' });
    cerrarHoja();
    location.hash = `#/cliente/${c.id}`;
  };
  d.querySelector('[data-crear]').onclick = crear;
  d.querySelector('[data-cerrar2]').onclick = () => cerrarHoja();
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); crear(); } });
  setTimeout(() => inp.focus(), 120);
}

// ---------- Ficha ----------
const PESTANAS = [
  ['datos', 'Datos'], ['contactos', 'Contactos'], ['servicios', 'Servicios'], ['sedes', 'Sedes'], ['visitas', 'Visitas'], ['tareas', 'Tareas'],
];

export async function vistaCliente(cont, id, pestana = 'datos') {
  await guardarPendientes();
  const p = await db.paquete(id);
  if (!p.cliente) { location.hash = '#/clientes'; return; }
  const c = p.cliente;
  if (!cont.isConnected) return;
  conTabs(true);
  const ctx = { clienteId: c.id, cliente: c, sedes: p.sedes };
  const cuentas = {
    contactos: p.contactos.length, servicios: p.servicios.length, sedes: p.sedes.length,
    visitas: p.visitas.length, tareas: p.tareas.filter((t) => t.estado !== 'hecha').length,
  };

  barra({
    titulo: c.nombre || 'Cliente',
    sub: `${c.estado === 'cliente' ? 'Cliente' : 'Prospecto'}${c.ultimaVisita ? ` · última visita ${fmtRelativo(c.ultimaVisita).toLowerCase()}` : ''}`,
    atras: '#/clientes',
    derecha: `${indicadorGuardado()}<button type="button" class="btn btn-peq btn-primario" id="visitar">${icon('plus', 18)}Visita</button>`,
  });

  let cuerpo = '';
  if (pestana === 'datos') {
    cuerpo = `
      <section class="tarjeta" data-store="clientes" data-id="${esc(c.id)}">
        <div style="display:grid;gap:12px">
          <label class="campo"><span>Nombre del cliente</span><input class="ctrl" data-k="nombre" value="${esc(c.nombre)}" autocomplete="off"></label>
          <div class="segmentado" role="group" aria-label="Estado del cliente">
            <button type="button" data-accion="estado-cliente" data-valor="prospecto" aria-pressed="${c.estado !== 'cliente'}">Prospecto</button>
            <button type="button" data-accion="estado-cliente" data-valor="cliente" aria-pressed="${c.estado === 'cliente'}">Cliente</button>
          </div>
          <label class="campo"><span>Notas generales</span><textarea class="ctrl" data-k="notas" rows="3" placeholder="Contexto del cliente que sirve en cualquier visita">${esc(c.notas)}</textarea></label>
        </div>
      </section>
      ${seccionHTML('razones', p.razones, ctx)}
      <button type="button" class="btn btn-fantasma btn-peligro btn-bloque" id="archivar">${icon('trash-2', 18)}Eliminar cliente</button>`;
  } else if (['contactos', 'servicios', 'sedes'].includes(pestana)) {
    cuerpo = seccionHTML(pestana, p[pestana], ctx) + (pestana === 'servicios' ? datalistOperadores(p.servicios.map((s) => s.operador)) : '');
  } else if (pestana === 'tareas') {
    const orden = [...p.tareas].sort((a, b) => (a.estado === 'hecha') - (b.estado === 'hecha') || (a.fechaLimite || '9').localeCompare(b.fechaLimite || '9'));
    cuerpo = seccionHTML('tareas', orden, ctx);
  } else if (pestana === 'visitas') {
    const vs = [...p.visitas].sort((a, b) => b.fecha.localeCompare(a.fecha));
    cuerpo = vs.length ? `<ul class="lista">${vs.map((v) => `<li><a class="item" href="#/visita/${esc(v.id)}">
        <span class="item-cuerpo"><span class="item-titulo">${esc(fmtFechaHora(v.fecha))}</span>
        <span class="item-sub">${esc((v.notas || 'Sin notas').slice(0, 90))}</span></span>
        ${v.cerrada ? '' : '<span class="etiqueta acento">En curso</span>'}
        ${icon('chevron-right', 20, 'class="ic chev"')}</a></li>`).join('')}</ul>`
      : vacio({ icono: 'calendar-clock', titulo: 'Sin visitas todavía', texto: 'Empieza una con el botón “Visita”.' });
  }

  cont.innerHTML = `
    <nav class="pestanas" aria-label="Secciones del cliente">
      ${PESTANAS.map(([k, t]) => `<a href="#/cliente/${esc(c.id)}/${k}" ${k === pestana ? 'aria-current="page"' : ''}>${t}${cuentas[k] ? ` <span class="cuenta">${cuentas[k]}</span>` : ''}</a>`).join('')}
    </nav>
    ${cuerpo}`;

  montar(cont, { ...ctx, alCambiarNombre: (v) => { const h = $('#barra h1'); if (h) h.textContent = v || 'Cliente'; } });
  $('#visitar').onclick = () => nuevaVisita(c.id);
  $('#archivar', cont)?.addEventListener('click', async () => {
    const ok = await confirmar({ titulo: 'Eliminar cliente', texto: `«${esc(c.nombre)}» deja de aparecer en la app. En el Excel queda marcado como archivado, no se borra.`, si: 'Eliminar', peligro: true });
    if (!ok) return;
    await db.archivar('clientes', c.id, true);
    toast('Cliente eliminado', { accion: 'Deshacer', alHacer: async () => { await db.archivar('clientes', c.id, false); location.hash = `#/cliente/${c.id}`; } });
    location.hash = '#/clientes';
  });
}
