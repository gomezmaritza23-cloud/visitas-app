// Base de datos local (IndexedDB). Todo se guarda primero en el celular.
// Cada cambio queda en la "cola" para sincronizar con Excel (fase 2) y cuenta como "sin exportar" (fase 1).

import { uuid, ahoraISO } from './util.js';
import { ORDEN_ENTIDADES } from './modelo.js';

const NOMBRE = 'visitas-app';
const VERSION = 1;
let dbP = null;

function abrir() {
  if (dbP) return dbP;
  dbP = new Promise((ok, mal) => {
    const req = indexedDB.open(NOMBRE, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const e of ORDEN_ENTIDADES) {
        if (!db.objectStoreNames.contains(e)) {
          const s = db.createObjectStore(e, { keyPath: 'id' });
          if (e !== 'clientes') s.createIndex('clienteId', 'clienteId');
        }
      }
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
      if (!db.objectStoreNames.contains('cola')) db.createObjectStore('cola', { keyPath: 'clave' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { db.close(); location.reload(); };
      ok(db);
    };
    req.onerror = () => mal(req.error);
    req.onblocked = () => mal(new Error('La base de datos está abierta en otra pestaña. Ciérrala y vuelve a intentar.'));
  });
  return dbP;
}

function prom(req) { return new Promise((ok, mal) => { req.onsuccess = () => ok(req.result); req.onerror = () => mal(req.error); }); }
function fin(tx) { return new Promise((ok, mal) => { tx.oncomplete = () => ok(); tx.onerror = () => mal(tx.error); tx.onabort = () => mal(tx.error || new Error('Transacción cancelada')); }); }

function avisar(detalle) { window.dispatchEvent(new CustomEvent('datos', { detail: detalle })); }

export async function get(store, id) {
  if (!id) return null;
  const db = await abrir();
  return (await prom(db.transaction(store).objectStore(store).get(id))) || null;
}

export async function todos(store, { incluirArchivados = false } = {}) {
  const db = await abrir();
  const r = await prom(db.transaction(store).objectStore(store).getAll());
  return incluirArchivados ? r : r.filter((x) => !x.archivado);
}

export async function deCliente(store, clienteId, { incluirArchivados = false } = {}) {
  const db = await abrir();
  const r = await prom(db.transaction(store).objectStore(store).index('clienteId').getAll(clienteId));
  return incluirArchivados ? r : r.filter((x) => !x.archivado);
}

// Guarda un registro (crea o actualiza). Marca fechas y lo deja en la cola de sincronización.
export async function guardar(store, obj, { silencioso = false, conservarFechas = false, sinCola = false } = {}) {
  const db = await abrir();
  const ahora = ahoraISO();
  const reg = { ...obj };
  if (!reg.id) reg.id = uuid();
  reg.creado = reg.creado || ahora;
  reg.actualizado = conservarFechas && reg.actualizado ? reg.actualizado : ahora;
  const tx = db.transaction([store, 'cola'], 'readwrite');
  tx.objectStore(store).put(reg);
  if (!sinCola) tx.objectStore('cola').put({ clave: `${store}:${reg.id}`, entidad: store, id: reg.id, ts: ahora });
  await fin(tx);
  if (!silencioso) avisar({ store, id: reg.id });
  return reg;
}

// Guarda muchos registros en una sola transacción (importar Excel).
export async function guardarVarios(lista, { conservarFechas = false } = {}) {
  const db = await abrir();
  const ahora = ahoraISO();
  const stores = [...new Set(lista.map((x) => x.store)), 'cola'];
  const tx = db.transaction(stores, 'readwrite');
  for (const { store, obj } of lista) {
    const reg = { ...obj };
    if (!reg.id) reg.id = uuid();
    reg.creado = reg.creado || ahora;
    reg.actualizado = conservarFechas && reg.actualizado ? reg.actualizado : ahora;
    tx.objectStore(store).put(reg);
    tx.objectStore('cola').put({ clave: `${store}:${reg.id}`, entidad: store, id: reg.id, ts: ahora });
  }
  await fin(tx);
  avisar({ varios: true });
}

// Actualiza solo algunos campos.
export async function cambiar(store, id, cambios, opts) {
  const actual = await get(store, id);
  if (!actual) return null;
  return guardar(store, { ...actual, ...cambios }, opts);
}

// "Eliminar" = archivar. Nunca se borran filas del Excel.
export async function archivar(store, id, valor = true) { return cambiar(store, id, { archivado: valor }); }

// ---------- Meta (ajustes y marcas de tiempo) ----------
export async function meta(k, def = null) {
  const db = await abrir();
  const r = await prom(db.transaction('meta').objectStore('meta').get(k));
  return r ? r.v : def;
}
export async function ponerMeta(k, v) {
  const db = await abrir();
  const tx = db.transaction('meta', 'readwrite');
  tx.objectStore('meta').put({ k, v });
  await fin(tx);
}

// ---------- Cola de cambios ----------
export async function cola() {
  const db = await abrir();
  return prom(db.transaction('cola').objectStore('cola').getAll());
}
// Quita de la cola solo lo que ya quedó en Excel y no volvió a cambiar mientras se sincronizaba.
export async function limpiarCola(entradas) {
  const db = await abrir();
  const tx = db.transaction('cola', 'readwrite');
  const st = tx.objectStore('cola');
  for (const e of entradas) {
    const req = st.get(e.clave);
    req.onsuccess = () => { if (req.result && req.result.ts === e.ts) st.delete(e.clave); };
  }
  await fin(tx);
}

// Cambios desde el último Excel exportado (fase 1).
export async function cambiosSinExportar() {
  const desde = await meta('ultimoExport', '');
  let n = 0;
  for (const e of ORDEN_ENTIDADES) {
    const r = await todos(e, { incluirArchivados: true });
    n += r.filter((x) => !desde || x.actualizado > desde).length;
  }
  return n;
}

export async function hayDatos() {
  const db = await abrir();
  return (await prom(db.transaction('clientes').objectStore('clientes').count())) > 0;
}

// Borra todo lo guardado en este dispositivo.
export async function borrarTodo() {
  const db = await abrir();
  const stores = [...ORDEN_ENTIDADES, 'meta', 'cola'];
  const tx = db.transaction(stores, 'readwrite');
  for (const s of stores) tx.objectStore(s).clear();
  await fin(tx);
  avisar({ borrado: true });
}

// Todo el paquete de un cliente.
export async function paquete(clienteId) {
  const [cliente, razones, contactos, sedes, servicios, visitas, tareas] = await Promise.all([
    get('clientes', clienteId), deCliente('razones', clienteId), deCliente('contactos', clienteId), deCliente('sedes', clienteId),
    deCliente('servicios', clienteId), deCliente('visitas', clienteId), deCliente('tareas', clienteId),
  ]);
  return { cliente, razones, contactos, sedes, servicios, visitas, tareas };
}
