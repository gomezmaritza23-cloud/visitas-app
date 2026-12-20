// Importar el Excel actual (con mapeo de columnas) y exportar todo a .xlsx.
// El archivo se lee en el celular: no se sube a ningún servidor.

import * as db from './db.js';
import { icon } from './icons.js';
import { ENTIDADES, ORDEN_ENTIDADES, columnasExcel, TIPOS_SERVICIO } from './modelo.js';
import { esc, norm, hoyISO, descargar, fechaDesdeCelda, analizarNit, uuid } from './util.js';
import { $, $$, barra, conTabs, toast } from './ui.js';

const cargados = new Map();
export function cargarScript(src) {
  if (!cargados.has(src)) {
    cargados.set(src, new Promise((ok, mal) => {
      const s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = () => { cargados.delete(src); mal(new Error(`No se pudo cargar ${src}`)); };
      document.head.appendChild(s);
    }));
  }
  return cargados.get(src);
}

// ---------- Exportar ----------
const vacioANull = (v) => (v === '' || v === undefined ? null : v);

export async function exportarExcel() {
  await cargarScript('vendor/write-excel-file.min.js');
  const datos = {};
  for (const e of ORDEN_ENTIDADES) datos[e] = await db.todos(e, { incluirArchivados: true });
  const nCliente = new Map(datos.clientes.map((c) => [c.id, c.nombre || '']));
  const nSede = new Map(datos.sedes.map((s) => [s.id, s.nombre || s.direccion || '']));
  const nContacto = new Map(datos.contactos.map((c) => [c.id, c.nombre || '']));

  const celda = (r, col) => {
    if (col.k === '_cliente') return vacioANull(nCliente.get(r.clienteId));
    if (col.k === '_sede') return vacioANull(nSede.get(r.sedeId));
    if (col.k === '_contactos') return vacioANull((r.contactosIds || []).map((i) => nContacto.get(i)).filter(Boolean).join(', '));
    const v = r[col.k];
    if (col.tipo === 'bool') return v === true ? 'Sí' : v === false || v == null ? (col.k === 'archivado' ? 'No' : null) : String(v);
    if (col.tipo === 'lista') return vacioANull((v || []).join(', '));
    if (col.tipo === 'numero') return v === '' || v == null || isNaN(Number(v)) ? null : Number(v);
    if (v == null || v === '') return null;
    return String(v);
  };

  const hojas = ORDEN_ENTIDADES.map((e) => {
    const cols = columnasExcel(e);
    const filas = datos[e].map((r) => cols.map((c) => celda(r, c)));
    return {
      sheet: ENTIDADES[e].hoja,
      data: [cols.map((c) => ({ value: c.t, fontWeight: 'bold' })), ...filas],
      columns: cols.map((c) => ({ width: c.k === 'id' || c.k.endsWith('Id') || c.k === 'regla' ? 14 : ['notas', 'descripcion', '_contactos'].includes(c.k) ? 48 : 22 })),
      stickyRowsCount: 1,
    };
  });
  const blob = await writeXlsxFile(hojas).toBlob();
  descargar(blob, `Visitas-clientes-${hoyISO()}.xlsx`);
  await db.ponerMeta('ultimoExport', new Date().toISOString());
  window.dispatchEvent(new CustomEvent('datos', { detail: { exportado: true } }));
  return blob;
}

// ---------- Mapeo genérico de columnas ----------
const CAMPOS_IMPORTAR = [
  { grupo: 'Cliente', k: 'cliente.nombre', t: 'Nombre del cliente', sin: ['cliente', 'nombre cliente', 'empresa', 'nombre empresa', 'cuenta', 'grupo empresarial', 'nombre'] },
  { grupo: 'Cliente', k: 'cliente.estado', t: 'Estado', sin: ['estado', 'tipo cliente'] },
  { grupo: 'Cliente', k: 'cliente.notas', t: 'Notas', sin: ['notas', 'observaciones', 'observacion', 'comentarios'] },
  { grupo: 'NIT y razón social', k: 'razon.nit', t: 'NIT', sin: ['nit', 'nit empresa', 'identificacion', 'documento'] },
  { grupo: 'NIT y razón social', k: 'razon.razonSocial', t: 'Razón social', sin: ['razon social', 'razon'] },
  { grupo: 'Contacto', k: 'contacto.nombre', t: 'Nombre del contacto', sin: ['contacto', 'nombre contacto', 'contacto clave', 'persona de contacto'] },
  { grupo: 'Contacto', k: 'contacto.cargo', t: 'Cargo', sin: ['cargo', 'puesto'] },
  { grupo: 'Contacto', k: 'contacto.celular', t: 'Celular', sin: ['celular', 'telefono', 'movil', 'tel', 'numero de contacto'] },
  { grupo: 'Contacto', k: 'contacto.correo', t: 'Correo', sin: ['correo', 'email', 'e-mail', 'mail', 'correo electronico'] },
  { grupo: 'Sede', k: 'sede.nombre', t: 'Sede', sin: ['sede', 'nombre sede', 'sucursal'] },
  { grupo: 'Sede', k: 'sede.direccion', t: 'Dirección', sin: ['direccion', 'direccion sede'] },
  { grupo: 'Sede', k: 'sede.ciudad', t: 'Ciudad', sin: ['ciudad', 'municipio'] },
  { grupo: 'Servicio', k: 'servicio.tipo', t: 'Servicio', sin: ['servicio', 'tipo servicio', 'tipo de servicio', 'producto'] },
  { grupo: 'Servicio', k: 'servicio.operador', t: 'Operador actual', sin: ['operador', 'operador actual', 'proveedor', 'compania'] },
  { grupo: 'Servicio', k: 'servicio.cantidad', t: 'Cantidad', sin: ['cantidad', 'lineas', 'numero de lineas', 'cant'] },
  { grupo: 'Servicio', k: 'servicio.fechaFin', t: 'Fin de contrato', sin: ['fin contrato', 'fecha fin', 'fin de contrato', 'fecha fin contrato', 'vencimiento', 'vence', 'fecha vencimiento'] },
];

function adivinarMapeo(encabezados) {
  const h = encabezados.map((x) => norm(x).replace(/[_.:#]/g, ' ').replace(/\s+/g, ' ').trim());
  const usado = new Set();
  const mapa = {};
  // Primero coincidencias exactas, luego parciales.
  for (const pasada of ['exacta', 'parcial']) {
    for (const c of CAMPOS_IMPORTAR) {
      if (mapa[c.k] !== undefined) continue;
      const i = h.findIndex((x, j) => !usado.has(j) && x && c.sin.some((s) => (pasada === 'exacta' ? x === s : x.includes(s) && s.length > 3)));
      if (i >= 0) { mapa[c.k] = i; usado.add(i); }
    }
  }
  return mapa;
}

function filaEncabezados(data) {
  for (let i = 0; i < Math.min(10, data.length); i++) {
    if ((data[i] || []).filter((c) => typeof c === 'string' && c.trim()).length >= 2) return i;
  }
  return 0;
}

function tipoServicio(v) {
  const n = norm(v);
  if (!n) return '';
  const exacto = TIPOS_SERVICIO.find((t) => norm(t) === n);
  if (exacto) return exacto;
  if (n.includes('movil') || n.includes('celular')) return 'Líneas móviles';
  if (n.includes('internet') || n.includes('fibra') || n.includes('banda ancha')) return 'Internet fijo';
  if ((n.includes('linea') || n.includes('telefon')) && n.includes('fij')) return 'Líneas fijas';
  if (n.includes('office') || n.includes('licenc') || n.includes('microsoft 365')) return 'Licencias Office';
  if (n.includes('equipo') && n.includes('segur')) return 'Equipos de seguridad';
  if (n.includes('segur') || n.includes('camara') || n.includes('vigilancia')) return 'Servicios de seguridad';
  if (n.includes('aplicac') || n.includes('desarroll') || n.includes('software')) return 'Aplicaciones o desarrollos propios';
  return String(v).trim();
}

const txt = (v) => (v == null ? '' : v instanceof Date ? fechaDesdeCelda(v) : String(v).trim());

// Convierte las hojas mapeadas en registros nuevos, sin duplicar lo que ya existe.
async function prepararImportacion(confs) {
  const [clientes, razones, contactos, sedes, servicios] = await Promise.all(['clientes', 'razones', 'contactos', 'sedes', 'servicios'].map((s) => db.todos(s)));
  const porNombre = new Map(clientes.map((c) => [norm(c.nombre), c.id]));
  const porNit = new Map();
  for (const r of razones) { const a = analizarNit(r.nit); if (a?.base) porNit.set(a.base, r.clienteId); }
  const claves = new Set([
    ...razones.map((r) => `r|${r.clienteId}|${analizarNit(r.nit)?.base || norm(r.razonSocial)}`),
    ...contactos.map((c) => `c|${c.clienteId}|${norm(c.nombre)}|${(c.celular || '').replace(/\D/g, '')}`),
    ...sedes.map((s) => `s|${s.clienteId}|${norm(s.nombre)}|${norm(s.direccion)}`),
    ...servicios.map((s) => `v|${s.clienteId}|${s.tipo}|${norm(s.operador)}|${s.fechaFin || ''}`),
  ]);
  const ops = [];
  const r = { clientes: 0, razones: 0, contactos: 0, sedes: 0, servicios: 0, omitidas: 0, filas: 0 };

  for (const conf of confs) {
    for (const fila of conf.filas) {
      const v = (k) => (conf.mapa[k] === undefined || conf.mapa[k] === '' ? '' : txt(fila[conf.mapa[k]]));
      if (!fila.some((x) => x !== null && x !== undefined && String(x).trim() !== '')) continue;
      r.filas++;
      const nombre = v('cliente.nombre') || v('razon.razonSocial');
      const nit = v('razon.nit');
      const base = nit ? analizarNit(nit)?.base : '';
      let clienteId = (base && porNit.get(base)) || (nombre && porNombre.get(norm(nombre)));
      if (!clienteId) {
        if (!nombre) { r.omitidas++; continue; }
        const est = norm(v('cliente.estado'));
        const c = { id: uuid(), nombre, estado: est.includes('client') || est.includes('activo') ? 'cliente' : 'prospecto', notas: v('cliente.notas'), ultimaVisita: '' };
        ops.push({ store: 'clientes', obj: c }); r.clientes++;
        clienteId = c.id; porNombre.set(norm(nombre), c.id);
      }
      if (base) porNit.set(base, clienteId);

      const rs = v('razon.razonSocial');
      if (nit || rs) {
        const k = `r|${clienteId}|${base || norm(rs)}`;
        if (!claves.has(k)) { claves.add(k); ops.push({ store: 'razones', obj: { clienteId, nit, razonSocial: rs } }); r.razones++; }
      }
      const cn = v('contacto.nombre'), cc = v('contacto.celular'), ce = v('contacto.correo');
      if (cn || cc || ce) {
        const k = `c|${clienteId}|${norm(cn)}|${cc.replace(/\D/g, '')}`;
        if (!claves.has(k)) { claves.add(k); ops.push({ store: 'contactos', obj: { clienteId, nombre: cn, cargo: v('contacto.cargo'), celular: cc, correo: ce } }); r.contactos++; }
      }
      const sn = v('sede.nombre'), sd = v('sede.direccion');
      if (sn || sd) {
        const k = `s|${clienteId}|${norm(sn)}|${norm(sd)}`;
        if (!claves.has(k)) { claves.add(k); ops.push({ store: 'sedes', obj: { clienteId, nombre: sn, direccion: sd, ciudad: v('sede.ciudad') } }); r.sedes++; }
      }
      const tipo = tipoServicio(v('servicio.tipo')), op = v('servicio.operador');
      const fechaFin = conf.mapa['servicio.fechaFin'] === undefined ? '' : fechaDesdeCelda(fila[conf.mapa['servicio.fechaFin']]);
      const cantRaw = v('servicio.cantidad'); const cantidad = cantRaw && !isNaN(Number(cantRaw)) ? Number(cantRaw) : '';
      if (tipo || op || fechaFin || cantidad !== '') {
        const k = `v|${clienteId}|${tipo}|${norm(op)}|${fechaFin}`;
        if (!claves.has(k)) { claves.add(k); ops.push({ store: 'servicios', obj: { clienteId, tipo, operador: op, cantidad, fechaFin, sedeId: '', notas: cantRaw && cantidad === '' ? cantRaw : '' } }); r.servicios++; }
      }
    }
  }
  return { ops, resumen: r };
}

// ¿Es un archivo exportado por esta misma app? Entonces se restaura tal cual (por ID).
function esCopiaDeLaApp(hojas) {
  const nombres = new Set(hojas.map((h) => h.sheet));
  return ORDEN_ENTIDADES.every((e) => nombres.has(ENTIDADES[e].hoja)) &&
    hojas.every((h) => !nombres.has(h.sheet) || (h.data[0] || [])[0] === 'ID');
}

async function prepararRestauracion(hojas) {
  const ops = []; const r = {};
  for (const e of ORDEN_ENTIDADES) {
    const h = hojas.find((x) => x.sheet === ENTIDADES[e].hoja);
    if (!h || !h.data.length) continue;
    const enc = h.data[0].map((x) => String(x ?? ''));
    const cols = columnasExcel(e).filter((c) => !c.derivado);
    const actuales = new Map((await db.todos(e, { incluirArchivados: true })).map((x) => [x.id, x]));
    r[e] = 0;
    for (const fila of h.data.slice(1)) {
      const obj = {};
      for (const c of cols) {
        const i = enc.indexOf(c.t); if (i < 0) continue;
        let v = fila[i];
        if (c.tipo === 'bool') v = v === 'Sí' || v === true;
        else if (c.tipo === 'lista') v = v ? String(v).split(',').map((x) => x.trim()).filter(Boolean) : [];
        else if (c.tipo === 'numero') v = v === null || v === '' || isNaN(Number(v)) ? '' : Number(v);
        else if (c.tipo === 'fecha') v = fechaDesdeCelda(v);
        else v = v == null ? '' : v instanceof Date ? fechaDesdeCelda(v) : String(v);
        obj[c.k] = v;
      }
      if (!obj.id) continue;
      if (e === 'visitas' && obj.contactosIds === undefined) obj.contactosIds = [];
      const local = actuales.get(obj.id);
      if (local && local.actualizado >= (obj.actualizado || '')) continue; // lo del dispositivo es igual o más nuevo
      ops.push({ store: e, obj: { ...(local || {}), ...obj } }); r[e]++;
    }
  }
  return { ops, resumen: r };
}

// ---------- Vista Importar ----------
export async function vistaImportar(cont) {
  conTabs(false);
  barra({ titulo: 'Importar Excel', atras: '#/ajustes' });
  let hojas = null;
  let confs = [];

  const paso1 = () => {
    cont.innerHTML = `
      <div class="pasos"><span class="hecho"></span><span></span><span></span></div>
      <section class="tarjeta">
        <h2 style="margin:0 0 6px;font-size:var(--t-lg)">Carga tu Excel de clientes</h2>
        <p class="suave peq" style="margin:0 0 16px">Elige el archivo .xlsx. Se lee aquí mismo, en tu dispositivo: no se sube a ningún servidor. Nada se borra ni se reemplaza: solo se agregan los clientes y datos que no existan.</p>
        <label class="btn btn-primario btn-bloque">${icon('file-spreadsheet', 20)}Elegir archivo .xlsx
          <input type="file" id="archivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" class="sr"></label>
        <p class="ayuda" style="margin:12px 0 0">¿Está en OneDrive? Ábrelo en la app de OneDrive o de Excel y usa “Descargar” o “Guardar una copia”, y elige esa copia aquí.</p>
      </section>
      <div id="error-importar"></div>`;
    $('#archivo', cont).addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      $('#error-importar', cont).innerHTML = `<div class="cargando"><span></span><span></span><span></span></div>`;
      try {
        await cargarScript('vendor/read-excel-file.min.js');
        hojas = (await readXlsxFile(f)).filter((h) => h.data && h.data.length);
        if (!hojas.length) throw new Error('El archivo no tiene datos.');
        esCopiaDeLaApp(hojas) ? pasoRestaurar() : paso2();
      } catch (err) {
        $('#error-importar', cont).innerHTML = `<div class="aviso-caja">${icon('triangle-alert', 18)}<span>No se pudo leer el archivo. ¿Es un .xlsx? (${esc(err.message)})</span></div>`;
      }
    });
  };

  const pasoRestaurar = async () => {
    const { ops, resumen } = await prepararRestauracion(hojas);
    cont.innerHTML = `
      <div class="pasos"><span class="hecho"></span><span class="hecho"></span><span></span></div>
      <section class="tarjeta">
        <h2 style="margin:0 0 6px;font-size:var(--t-lg)">Es una copia exportada desde esta app</h2>
        <p class="suave peq" style="margin:0 0 12px">Se restaura tal cual, por ID. Si algo cambió después en este dispositivo, se conserva la versión más nueva.</p>
        <div class="resumen-grid">${ORDEN_ENTIDADES.map((e) => `<div><strong>${resumen[e] || 0}</strong><span>${ENTIDADES[e].plural}</span></div>`).join('')}</div>
      </section>
      ${ops.length ? `<button type="button" class="btn btn-primario btn-grande" id="hacer">${icon('upload', 20)}Restaurar ${ops.length} ${ops.length === 1 ? 'registro' : 'registros'}</button>`
        : `<div class="info-caja">${icon('circle-check', 18)}<span>Todo está al día: este dispositivo ya tiene lo mismo o algo más nuevo.</span></div><a class="btn btn-bloque" href="#/inicio">Ir al inicio</a>`}`;
    $('#hacer', cont)?.addEventListener('click', async () => { await db.guardarVarios(ops, { conservarFechas: true }); terminado(`Se restauraron ${ops.length} registros.`); });
  };

  let escuchando = false;
  const paso2 = () => {
    if (!confs.length) confs = hojas.map((h) => {
      const fe = filaEncabezados(h.data);
      const enc = (h.data[fe] || []).map((x, i) => (x == null || String(x).trim() === '' ? `Columna ${i + 1}` : String(x).trim()));
      const mapa = adivinarMapeo(enc);
      return { hoja: h.sheet, enc, filas: h.data.slice(fe + 1), mapa, usar: Object.keys(mapa).length > 0 };
    });
    const grupos = [...new Set(CAMPOS_IMPORTAR.map((c) => c.grupo))];
    cont.innerHTML = `
      <div class="pasos"><span class="hecho"></span><span class="hecho"></span><span></span></div>
      <p class="suave peq" style="margin:0 4px 12px">Revisa qué columna de tu Excel corresponde a cada dato. Ya propuse las que reconocí por el nombre. Una misma fila puede traer cliente, NIT, contacto, sede y servicio.</p>
      ${confs.map((c, ci) => `
        <section class="tarjeta" data-conf="${ci}">
          <label class="check" style="margin-bottom:8px"><input type="checkbox" data-usar ${c.usar ? 'checked' : ''}> <strong style="color:var(--texto)">Hoja «${esc(c.hoja)}»</strong> · ${c.filas.length} filas</label>
          <div class="tabla-previa"><table><thead><tr>${c.enc.map((x) => `<th>${esc(x)}</th>`).join('')}</tr></thead>
            <tbody>${c.filas.slice(0, 3).map((f) => `<tr>${c.enc.map((_, i) => `<td>${esc(txt(f[i]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          <div class="mapeo" style="margin-top:8px">
            ${grupos.map((g) => `<div class="grupo">${esc(g)}</div>` + CAMPOS_IMPORTAR.filter((x) => x.grupo === g).map((x) => `
              <label for="m-${ci}-${x.k}">${esc(x.t)}</label>
              <select class="ctrl" id="m-${ci}-${x.k}" data-campo="${x.k}">
                <option value="">— No importar —</option>
                ${c.enc.map((e, i) => `<option value="${i}" ${c.mapa[x.k] === i ? 'selected' : ''}>${esc(e)}</option>`).join('')}
              </select>`).join('')).join('')}
          </div>
        </section>`).join('')}
      <div id="aviso-mapeo"></div>
      <button type="button" class="btn btn-primario btn-grande" id="revisar">Revisar antes de importar</button>`;
    if (!escuchando) escuchando = true, cont.addEventListener('change', (e) => {
      const sec = e.target.closest('[data-conf]'); if (!sec) return;
      const c = confs[sec.dataset.conf];
      if (e.target.matches('[data-usar]')) c.usar = e.target.checked;
      if (e.target.matches('[data-campo]')) { const v = e.target.value; if (v === '') delete c.mapa[e.target.dataset.campo]; else c.mapa[e.target.dataset.campo] = Number(v); }
    });
    $('#revisar', cont).onclick = async () => {
      const usar = confs.filter((c) => c.usar);
      if (!usar.some((c) => c.mapa['cliente.nombre'] !== undefined || c.mapa['razon.razonSocial'] !== undefined || c.mapa['razon.nit'] !== undefined)) {
        $('#aviso-mapeo', cont).innerHTML = `<div class="aviso-caja">${icon('triangle-alert', 18)}<span>Elige al menos la columna del nombre del cliente, la razón social o el NIT, para saber a qué cliente pertenece cada fila.</span></div>`;
        return;
      }
      paso3(await prepararImportacion(usar));
    };
  };

  const paso3 = ({ ops, resumen: r }) => {
    cont.innerHTML = `
      <div class="pasos"><span class="hecho"></span><span class="hecho"></span><span class="hecho"></span></div>
      <section class="tarjeta">
        <h2 style="margin:0 0 12px;font-size:var(--t-lg)">Esto se va a agregar</h2>
        <div class="resumen-grid">
          <div><strong>${r.clientes}</strong><span>Clientes nuevos</span></div>
          <div><strong>${r.razones}</strong><span>NIT</span></div>
          <div><strong>${r.contactos}</strong><span>Contactos</span></div>
          <div><strong>${r.sedes}</strong><span>Sedes</span></div>
          <div><strong>${r.servicios}</strong><span>Servicios</span></div>
          <div><strong>${r.filas}</strong><span>Filas leídas</span></div>
        </div>
        ${r.omitidas ? `<p class="peq" style="margin:12px 0 0;color:var(--aviso)">${r.omitidas} ${r.omitidas === 1 ? 'fila se omite porque no tiene' : 'filas se omiten porque no tienen'} nombre de cliente, razón social ni NIT.</p>` : ''}
        <p class="peq suave" style="margin:12px 0 0">Lo que ya existía en la app no se duplica.</p>
      </section>
      <div style="display:grid;gap:8px">
        <button type="button" class="btn btn-primario btn-grande" id="hacer" ${ops.length ? '' : 'disabled'}>${icon('upload', 20)}Importar</button>
        <button type="button" class="btn" id="volver">Cambiar columnas</button>
      </div>`;
    $('#volver', cont).onclick = paso2;
    $('#hacer', cont).onclick = async () => { await db.guardarVarios(ops); terminado(`Se importaron ${r.clientes} clientes nuevos y ${ops.length - r.clientes} datos más.`); };
  };

  const terminado = (texto) => {
    toast('Importación lista');
    cont.innerHTML = `<div class="vacio">${icon('circle-check', 44)}<h3>Listo</h3><p>${esc(texto)}</p>
      <div style="display:grid;gap:8px;max-width:280px;margin:0 auto"><a class="btn btn-primario" href="#/clientes">Ver clientes</a><a class="btn" href="#/inicio">Ir al inicio</a></div></div>`;
  };

  paso1();
}
