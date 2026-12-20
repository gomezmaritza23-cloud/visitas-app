// Modo visita (registrar mientras se conversa), cierre con resumen y sugerencias, y "Nueva visita".

import * as db from './db.js';
import { icon } from './icons.js';
import { esc, norm, ahoraLocal, fmtFechaHora, fmtRelativo, parseISO, isoLocal, iniciales } from './util.js';
import { $, $$, barra, conTabs, toast, abrirHoja, cerrarHoja, indicadorGuardado } from './ui.js';
import { seccionHTML, montar, guardarPendientes, irASeccion, datalistOperadores, programar } from './secciones.js';
import { generarSugerencias, calcularFaltantes } from './sugerencias.js';

// ---------- Nueva visita ----------
export async function nuevaVisita(clienteId = null) {
  if (clienteId) return iniciarVisita(clienteId);
  const [clientes, razones, contactos] = await Promise.all([db.todos('clientes'), db.todos('razones'), db.todos('contactos')]);
  const texto = new Map(clientes.map((c) => [c.id, norm(c.nombre)]));
  for (const r of razones) texto.set(r.clienteId, `${texto.get(r.clienteId) || ''} ${norm(r.nit)} ${(r.nit || '').replace(/\D/g, '')} ${norm(r.razonSocial)}`);
  for (const c of contactos) texto.set(c.clienteId, `${texto.get(c.clienteId) || ''} ${norm(c.nombre)}`);
  const recientes = [...clientes].sort((a, b) => (b.ultimaVisita || b.actualizado || '').localeCompare(a.ultimaVisita || a.actualizado || ''));

  const d = abrirHoja({
    titulo: 'Nueva visita',
    cuerpo: `
      <label class="campo"><span>¿A qué cliente visitas?</span>
        <input class="ctrl" type="search" id="buscar-visita" placeholder="Nombre, NIT o contacto" autocomplete="off" enterkeyhint="go"></label>
      <div id="resultados-visita"></div>`,
  });
  const inp = $('#buscar-visita', d);
  const res = $('#resultados-visita', d);
  const pintar = () => {
    const q = norm(inp.value);
    const lista = (q ? recientes.filter((c) => (texto.get(c.id) || '').includes(q)) : recientes).slice(0, 8);
    const nuevo = inp.value.trim();
    res.innerHTML = `
      ${nuevo ? `<button type="button" class="btn btn-primario btn-bloque" data-crear style="margin-bottom:12px">${icon('plus', 20)}Crear cliente «${esc(nuevo)}»</button>` : ''}
      ${lista.length ? `<p class="xs suave" style="margin:4px 4px 8px">${q ? 'Coincidencias' : 'Recientes'}</p>
      <ul class="lista">${lista.map((c) => `<li><button type="button" class="item" data-id="${esc(c.id)}">
        <span class="avatar">${esc(iniciales(c.nombre))}</span>
        <span class="item-cuerpo"><span class="item-titulo">${esc(c.nombre || 'Sin nombre')}</span>
        <span class="item-sub">${c.ultimaVisita ? `Última visita: ${fmtRelativo(c.ultimaVisita)}` : 'Sin visitas'}</span></span>
        ${icon('chevron-right', 20, 'class="ic chev"')}</button></li>`).join('')}</ul>`
        : (!nuevo ? `<p class="vacio-mini">Escribe el nombre del cliente para crearlo.</p>` : '')}`;
  };
  pintar();
  inp.addEventListener('input', pintar);
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); (res.querySelector('[data-id]') || res.querySelector('[data-crear]'))?.click(); }
  });
  res.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    let id = b.dataset.id;
    if (b.hasAttribute('data-crear')) {
      const c = await db.guardar('clientes', { nombre: inp.value.trim(), estado: 'prospecto', notas: '', ultimaVisita: '' });
      id = c.id;
    }
    cerrarHoja();
    iniciarVisita(id);
  });
  setTimeout(() => inp.focus(), 120);
}

async function iniciarVisita(clienteId) {
  const abiertas = (await db.deCliente('visitas', clienteId)).filter((v) => !v.cerrada);
  if (abiertas.length) {
    abiertas.sort((a, b) => b.fecha.localeCompare(a.fecha));
    toast('Continúas la visita que estaba abierta');
    location.hash = `#/visita/${abiertas[0].id}`;
    return;
  }
  const v = await db.guardar('visitas', { clienteId, fecha: ahoraLocal(), notas: '', cerrada: false, contactosIds: [], descartadas: [] });
  location.hash = `#/visita/${v.id}`;
}

// ---------- Modo visita ----------
export async function vistaVisita(cont, id) {
  const visita = await db.get('visitas', id);
  if (!visita) { location.hash = '#/inicio'; return; }
  const p = await db.paquete(visita.clienteId);
  if (!p.cliente) { location.hash = '#/inicio'; return; }
  const c = p.cliente;
  if (!cont.isConnected) return;
  conTabs(false);

  const tareasVisita = p.tareas.filter((t) => t.visitaId === visita.id);
  const otrasPendientes = p.tareas.filter((t) => t.visitaId !== visita.id && t.estado !== 'hecha').length;
  const ctx = { clienteId: c.id, cliente: c, visita, sedes: p.sedes };

  barra({
    titulo: c.nombre || 'Visita',
    sub: `${visita.cerrada ? 'Visita cerrada' : 'Visita en curso'} · ${fmtFechaHora(visita.fecha)}`,
    atras: '#/inicio',
    derecha: indicadorGuardado(),
  });

  cont.innerHTML = `
    <div class="atajos"><div class="chips chips-add" role="toolbar" aria-label="Agregar rápido">
      <button type="button" class="chip" data-ir="notas">${icon('notebook-pen', 16)}Notas</button>
      <button type="button" class="chip" data-ir="contactos">${icon('user-plus', 16)}Contacto</button>
      <button type="button" class="chip" data-ir="servicios">${icon('briefcase', 16)}Servicio</button>
      <button type="button" class="chip" data-ir="razones">${icon('hash', 16)}NIT</button>
      <button type="button" class="chip" data-ir="sedes">${icon('map-pin', 16)}Sede</button>
      <button type="button" class="chip" data-ir="tareas">${icon('list-checks', 16)}Tarea</button>
    </div></div>

    <section class="tarjeta" data-store="clientes" data-id="${esc(c.id)}">
      <div style="display:grid;gap:12px">
        <label class="campo"><span>Cliente</span>
          <input class="ctrl" data-k="nombre" value="${esc(c.nombre)}" placeholder="Nombre del cliente" autocomplete="off"></label>
        <div class="segmentado" role="group" aria-label="Estado del cliente">
          <button type="button" data-accion="estado-cliente" data-valor="prospecto" aria-pressed="${c.estado !== 'cliente'}">Prospecto</button>
          <button type="button" data-accion="estado-cliente" data-valor="cliente" aria-pressed="${c.estado === 'cliente'}">Cliente</button>
        </div>
      </div>
    </section>

    <section class="seccion" id="sec-notas" data-store="visitas" data-id="${esc(visita.id)}">
      <div class="seccion-cab">${icon('notebook-pen', 20)}<h2>Notas de la conversación</h2></div>
      <div style="padding:0 16px 16px">
        <textarea class="ctrl notas" data-k="notas" placeholder="Escribe o dicta lo que va diciendo el cliente. Ej: Quedé en enviar cotización de 40 líneas el lunes.">${esc(visita.notas)}</textarea>
        <p class="ayuda" style="margin:6px 2px 0">Al cerrar la visita, la app te propone tareas a partir de estas notas.</p>
      </div>
    </section>

    ${seccionHTML('contactos', p.contactos, ctx)}
    ${seccionHTML('servicios', p.servicios, ctx)}
    ${seccionHTML('razones', p.razones, ctx)}
    ${seccionHTML('sedes', p.sedes, ctx)}
    ${seccionHTML('tareas', tareasVisita, ctx, { titulo: 'Tareas de esta visita' })}
    ${otrasPendientes ? `<p class="peq suave" style="margin:0 4px 12px">${icon('info', 16, 'style="display:inline;vertical-align:-3px"')} ${otrasPendientes} ${otrasPendientes === 1 ? 'tarea pendiente' : 'tareas pendientes'} de visitas anteriores. <a href="#/cliente/${esc(c.id)}/tareas" style="color:var(--acento-texto)">Ver</a></p>` : ''}
    ${datalistOperadores(p.servicios.map((s) => s.operador))}

    <div class="pie-fijo"><div class="pie-fijo-in">
      <a class="btn btn-primario btn-grande" href="#/visita/${esc(visita.id)}/cierre">${icon('circle-check', 22)}${visita.cerrada ? 'Ver resumen' : 'Cerrar visita'}</a>
    </div></div>`;

  montar(cont, { ...ctx, alCambiarNombre: (v) => { const h = $('#barra h1'); if (h) h.textContent = v || 'Visita'; } });

  // Notas que crecen con el texto
  const notas = $('textarea.notas', cont);
  const crecer = () => { notas.style.height = 'auto'; notas.style.height = Math.max(160, notas.scrollHeight + 2) + 'px'; };
  notas.addEventListener('input', crecer); crecer();

  $('.atajos', cont).addEventListener('click', (e) => {
    const b = e.target.closest('[data-ir]'); if (b) irASeccion(cont, b.dataset.ir, ctx);
  });

  // Visita nueva y vacía: empezar escribiendo en las notas
  if (!visita.notas && !p.contactos.length && !visita.cerrada) setTimeout(() => notas.focus({ preventScroll: true }), 300);
}

// ---------- Cierre de visita ----------
export async function vistaCierre(cont, id) {
  await guardarPendientes();
  const visita = await db.get('visitas', id);
  if (!visita) { location.hash = '#/inicio'; return; }
  const p = await db.paquete(visita.clienteId);
  p.tareasTodas = await db.deCliente('tareas', visita.clienteId, { incluirArchivados: true });
  const c = p.cliente;
  conTabs(false);
  const diasRenovacion = await db.meta('diasRenovacion', 90);
  const sugerencias = generarSugerencias(p, visita, { diasRenovacion });
  const falta = calcularFaltantes(p);
  const tareasVisita = p.tareas.filter((t) => t.visitaId === visita.id);
  const palabras = (visita.notas || '').trim().split(/\s+/).filter(Boolean).length;
  const presentes = p.contactos.filter((x) => (visita.contactosIds || []).includes(x.id)).map((x) => x.nombre).filter(Boolean);
  if (!cont.isConnected) return;

  barra({ titulo: visita.cerrada ? 'Resumen de la visita' : 'Cerrar visita', sub: esc(c.nombre || ''), atras: `#/visita/${visita.id}` });

  const estado = new Map(); // regla → 'si' | 'no'
  cont.innerHTML = `
    <section class="tarjeta">
      <h2 style="margin:0 0 12px;font-size:var(--t-md)">Lo que registraste</h2>
      <div class="resumen-grid">
        <div><strong>${p.contactos.length}</strong><span>Contactos</span></div>
        <div><strong>${p.servicios.length}</strong><span>Servicios</span></div>
        <div><strong>${p.razones.length}</strong><span>NIT</span></div>
        <div><strong>${p.sedes.length}</strong><span>Sedes</span></div>
        <div><strong>${tareasVisita.length}</strong><span>Tareas</span></div>
        <div><strong>${palabras}</strong><span>Palabras en notas</span></div>
      </div>
      ${presentes.length ? `<p class="peq suave" style="margin:12px 0 0">En la visita: ${esc(presentes.join(', '))}</p>` : ''}
    </section>

    <section class="tarjeta">
      <h2 style="margin:0 0 12px;font-size:var(--t-md)">${falta.length ? `Lo que falta (${falta.length})` : 'Ficha completa'}</h2>
      ${falta.length ? `<ul class="faltantes">${falta.map((f) => `<li>${icon('triangle-alert', 16)}<span>${esc(f[0].toUpperCase() + f.slice(1))}</span></li>`).join('')}</ul>
        <a class="btn btn-peq" style="margin-top:12px" href="#/visita/${esc(visita.id)}">${icon('chevron-left', 18)}Volver a completar</a>`
        : `<p class="peq suave" style="margin:0">Tiene NIT, contactos con celular y correo, servicios con operador y fecha fin, y sedes con dirección.</p>`}
    </section>

    <section class="seccion">
      <div class="seccion-cab">${icon('lightbulb', 20)}<h2>Tareas sugeridas <span class="cuenta">${sugerencias.length || ''}</span></h2>
        ${sugerencias.length > 1 ? `<button type="button" class="btn btn-peq btn-fantasma" data-todas>Agregar todas</button>` : ''}</div>
      ${sugerencias.length ? sugerencias.map((s, i) => `
        <div class="sugerencia" data-i="${i}">
          ${icon('lightbulb', 18, 'class="ic ic-sug"')}
          <div class="sugerencia-cuerpo">
            <span class="etiqueta aviso" style="justify-self:start">${esc(s.motivo)}</span>
            <textarea class="ctrl" rows="2" data-desc aria-label="Descripción de la tarea">${esc(s.descripcion)}</textarea>
            <label class="campo"><span>Fecha límite</span><input class="ctrl" type="date" data-fecha value="${esc(s.fechaLimite)}"></label>
            <div class="sugerencia-acciones">
              <button type="button" class="btn btn-peq" data-si>${icon('plus', 16)}Agregar</button>
              <button type="button" class="btn btn-peq btn-fantasma" data-no>Descartar</button>
            </div>
          </div>
        </div>`).join('') : `<p class="seccion-vacia">No hay sugerencias nuevas para esta visita.</p>`}
    </section>
    <p class="ayuda" style="margin:0 4px 16px">Las sugerencias solo se guardan si las agregas. Las que no toques quedan disponibles la próxima vez.</p>

    <div class="pie-fijo"><div class="pie-fijo-in">
      <button type="button" class="btn btn-primario btn-grande" data-terminar>${icon('check', 22)}<span data-txt-terminar>${visita.cerrada ? 'Guardar cambios' : 'Terminar visita'}</span></button>
    </div></div>`;

  const pintarEstado = (div) => {
    const e = estado.get(sugerencias[div.dataset.i].regla);
    div.classList.toggle('aprobada', e === 'si');
    div.classList.toggle('descartada', e === 'no');
    div.querySelector('[data-si]').innerHTML = e === 'si' ? `${icon('check', 16)}Agregada` : `${icon('plus', 16)}Agregar`;
    div.querySelector('[data-si]').classList.toggle('btn-primario', e === 'si');
    div.querySelector('[data-no]').textContent = e === 'no' ? 'Descartada' : 'Descartar';
    const n = [...estado.values()].filter((x) => x === 'si').length;
    $('[data-txt-terminar]', cont).textContent = `${visita.cerrada ? 'Guardar cambios' : 'Terminar visita'}${n ? ` y crear ${n} ${n === 1 ? 'tarea' : 'tareas'}` : ''}`;
  };
  cont.addEventListener('click', async (e) => {
    const div = e.target.closest('.sugerencia');
    if (div && e.target.closest('[data-si],[data-no]')) {
      const regla = sugerencias[div.dataset.i].regla;
      const v = e.target.closest('[data-si]') ? 'si' : 'no';
      estado.set(regla, estado.get(regla) === v ? undefined : v);
      pintarEstado(div);
      return;
    }
    if (e.target.closest('[data-todas]')) {
      $$('.sugerencia', cont).forEach((d) => { estado.set(sugerencias[d.dataset.i].regla, 'si'); pintarEstado(d); });
      return;
    }
    const term = e.target.closest('[data-terminar]');
    if (term) {
      term.disabled = true;
      let creadas = 0;
      const descartadas = new Set(visita.descartadas || []);
      for (const d of $$('.sugerencia', cont)) {
        const s = sugerencias[d.dataset.i];
        const e2 = estado.get(s.regla);
        if (e2 === 'si') {
          const fecha = d.querySelector('[data-fecha]').value;
          await db.guardar('tareas', {
            clienteId: c.id, visitaId: visita.id, descripcion: d.querySelector('[data-desc]').value.trim() || s.descripcion,
            fechaLimite: fecha, recordatorio: fecha ? `${fecha}T08:00` : '', estado: 'pendiente', origen: 'sugerida', regla: s.regla,
          }, { silencioso: true });
          creadas++;
        } else if (e2 === 'no') descartadas.add(s.regla);
      }
      const fechaVisita = isoLocal(parseISO(visita.fecha) || new Date());
      await db.cambiar('visitas', visita.id, { cerrada: true, descartadas: [...descartadas] }, { silencioso: true });
      if (!c.ultimaVisita || fechaVisita > c.ultimaVisita) await db.cambiar('clientes', c.id, { ultimaVisita: fechaVisita }, { silencioso: true });
      window.dispatchEvent(new CustomEvent('datos', { detail: { cierre: true } }));
      toast(creadas ? `Visita guardada · ${creadas} ${creadas === 1 ? 'tarea nueva' : 'tareas nuevas'}` : 'Visita guardada');
      location.hash = '#/inicio';
    }
  });
}
