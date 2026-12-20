// Fase 2: sincronización con Microsoft 365 (Excel en OneDrive/SharePoint y Microsoft To Do).
// Se activa solo cuando js/config.js tiene CLIENT_ID, TENANT_ID y el libro. Mientras tanto no hace nada.
//
// Cómo funciona:
// - Inicio de sesión con MSAL.js por redirección (flujo de código con PKCE para aplicaciones de una sola página).
// - Todo cambio queda en la cola local. Al haber señal se sube al libro, en tablas propias de la app
//   (hojas "App Clientes", "App Contactos", …). La app no toca las demás hojas del libro.
// - Si la fila ya existe (mismo ID) se actualiza; si no, se agrega. Nunca se borran filas.
// - En las columnas que la app no maneja (si agregas columnas a sus tablas) se conserva lo que haya.
// - Cada tarea se crea también en Microsoft To Do con recordatorio. Si la marcas como completada allá,
//   se marca como hecha en la app y en el Excel.
//
// NOTA: este módulo sigue la documentación de Microsoft Graph y MSAL, pero no se ha probado contra el
// Microsoft 365 de la empresa (eso requiere que TI registre la app). Pruébalo primero con un libro de prueba.

import * as db from './db.js';
import { CONFIG, m365Configurado, permisosM365 } from './config.js';
import { ENTIDADES, ORDEN_ENTIDADES, columnasExcel } from './modelo.js';
import { cargarScript } from './excel.js';

const GRAPH = 'https://graph.microsoft.com/v1.0';
let pca = null;
let cuenta = null;
let ocupado = false;
let ultimoError = '';
let tSync = null;

export const configurado = () => m365Configurado();
export const conSesion = () => !!cuenta;
export const usuario = () => cuenta?.username || '';

const emitir = () => dispatchEvent(new CustomEvent('sync'));

export function esRespuestaDeInicio() {
  return /[#&?](code|error)=/.test(location.hash) && /state=/.test(location.hash);
}

export async function iniciar() {
  if (!configurado()) return;
  try {
    await cargarScript('vendor/msal-browser.min.js');
    pca = new msal.PublicClientApplication({
      auth: {
        clientId: CONFIG.CLIENT_ID,
        authority: `https://login.microsoftonline.com/${CONFIG.TENANT_ID}`,
        redirectUri: location.origin + location.pathname,
      },
      cache: { cacheLocation: 'localStorage' },
    });
    await pca.initialize();
    const r = await pca.handleRedirectPromise();
    cuenta = r?.account || pca.getActiveAccount() || pca.getAllAccounts()[0] || null;
    if (cuenta) pca.setActiveAccount(cuenta);
  } catch (e) {
    ultimoError = `No se pudo iniciar sesión: ${e.errorCode || e.message}`;
    emitir();
    return;
  }
  addEventListener('online', () => programar(1500));
  addEventListener('datos', () => programar(4000));
  emitir();
  programar(800);
}

export function programar(ms = 4000) {
  if (!cuenta) return;
  clearTimeout(tSync);
  tSync = setTimeout(() => sincronizar(), ms);
}

export async function iniciarSesion() {
  if (!pca) await iniciar();
  if (!pca) throw new Error(ultimoError || 'Falta configurar Microsoft 365');
  await pca.loginRedirect({ scopes: permisosM365() });
}

export async function cerrarSesion() {
  if (!pca || !cuenta) return;
  await pca.logoutRedirect({ account: cuenta, postLogoutRedirectUri: location.origin + location.pathname });
}

// Estado para el indicador de la app.
export async function estado() {
  const pendientes = (await db.cola()).length;
  if (!cuenta) return { tipo: 'pendiente', texto: 'Inicia sesión con Microsoft' };
  if (ocupado) return { tipo: 'pendiente', texto: 'Sincronizando…' };
  if (ultimoError) return { tipo: 'error', texto: `Error: ${ultimoError}`, pendientes };
  if (!navigator.onLine) return { tipo: pendientes ? 'pendiente' : 'ok', texto: pendientes ? `Sin conexión · ${pendientes} ${pendientes === 1 ? 'cambio pendiente' : 'cambios pendientes'}` : 'Sin conexión · todo guardado' };
  if (pendientes) return { tipo: 'pendiente', texto: `${pendientes} ${pendientes === 1 ? 'cambio pendiente' : 'cambios pendientes'}` };
  return { tipo: 'ok', texto: 'Todo guardado en Excel' };
}

// ---------- Graph ----------
async function token() {
  const req = { scopes: permisosM365(), account: cuenta };
  try {
    return (await pca.acquireTokenSilent(req)).accessToken;
  } catch (e) {
    // Sesión vencida u otro motivo: se pide de nuevo por redirección (la app vuelve sola).
    await pca.acquireTokenRedirect(req);
    throw new Error('Hay que volver a iniciar sesión');
  }
}

const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function graph(metodo, ruta, cuerpo, { sesion } = {}) {
  const tk = await token();
  for (let intento = 0; intento < 5; intento++) {
    const r = await fetch(ruta.startsWith('http') ? ruta : GRAPH + ruta, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${tk}`,
        'Content-Type': 'application/json',
        ...(sesion ? { 'workbook-session-id': sesion } : {}),
      },
      body: cuerpo === undefined || cuerpo === null ? undefined : JSON.stringify(cuerpo),
    });
    if ([429, 503, 504].includes(r.status)) {
      await esperar((Number(r.headers.get('Retry-After')) || 2 ** intento) * 1000);
      continue;
    }
    if (!r.ok) {
      let msg = r.statusText;
      try { msg = (await r.json()).error?.message || msg; } catch { /* sin cuerpo */ }
      const err = new Error(`${r.status} ${msg}`); err.status = r.status; throw err;
    }
    return r.status === 204 ? null : r.json();
  }
  throw new Error('Microsoft está limitando las solicitudes. Intenta en unos minutos.');
}

function base64url(s) {
  return btoa(unescape(encodeURIComponent(s))).replace(/=+$/, '').replace(/\//g, '_').replace(/\+/g, '-');
}

async function libro() {
  let l = await db.meta('m365.libro');
  const origen = CONFIG.LIBRO_RUTA + '|' + CONFIG.LIBRO_ENLACE;
  if (l && l.origen === origen) return `/drives/${l.driveId}/items/${l.itemId}/workbook`;
  const item = !/^pendiente$/i.test(CONFIG.LIBRO_RUTA)
    ? await graph('GET', `/me/drive/root:${encodeURI(CONFIG.LIBRO_RUTA.startsWith('/') ? CONFIG.LIBRO_RUTA : '/' + CONFIG.LIBRO_RUTA)}`)
    : await graph('GET', `/shares/u!${base64url(CONFIG.LIBRO_ENLACE)}/driveItem`);
  l = { driveId: item.parentReference.driveId, itemId: item.id, origen };
  await db.ponerMeta('m365.libro', l);
  return `/drives/${l.driveId}/items/${l.itemId}/workbook`;
}

const letra = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const nombreHoja = (e) => `App ${ENTIDADES[e].hoja}`.slice(0, 31);

// Crea las hojas y tablas de la app si no existen. No toca las demás hojas.
async function asegurarTablas(base, sesion) {
  const tablas = (await graph('GET', `${base}/tables?$select=name`, null, { sesion })).value.map((t) => t.name);
  const hojas = (await graph('GET', `${base}/worksheets?$select=name`, null, { sesion })).value.map((h) => h.name);
  for (const e of ORDEN_ENTIDADES) {
    const tabla = ENTIDADES[e].tabla;
    if (tablas.includes(tabla)) continue;
    const hoja = nombreHoja(e);
    if (!hojas.includes(hoja)) await graph('POST', `${base}/worksheets/add`, { name: hoja }, { sesion });
    const enc = columnasExcel(e).map((c) => c.t);
    const dir = `A1:${letra(enc.length - 1)}1`;
    await graph('PATCH', `${base}/worksheets/${encodeURIComponent(hoja)}/range(address='${dir}')`, { values: [enc] }, { sesion });
    const t = await graph('POST', `${base}/tables/add`, { address: `'${hoja}'!${dir}`, hasHeaders: true }, { sesion });
    await graph('PATCH', `${base}/tables/${encodeURIComponent(t.id)}`, { name: tabla, style: 'TableStyleLight9' }, { sesion });
  }
}

function valorParaExcel(r, col, mapas) {
  if (col.k === '_cliente') return mapas.cliente.get(r.clienteId) || '';
  if (col.k === '_sede') return mapas.sede.get(r.sedeId) || '';
  if (col.k === '_contactos') return (r.contactosIds || []).map((i) => mapas.contacto.get(i)).filter(Boolean).join(', ');
  const v = r[col.k];
  if (col.tipo === 'bool') return v === true ? 'Sí' : 'No';
  if (col.tipo === 'lista') return (v || []).join(', ');
  if (v === undefined || v === null) return '';
  return typeof v === 'number' ? v : String(v);
}

async function subirEntidad(base, sesion, e, registros, mapas) {
  const tabla = encodeURIComponent(ENTIDADES[e].tabla);
  const enc = (await graph('GET', `${base}/tables/${tabla}/headerRowRange?$select=values`, null, { sesion })).values[0].map(String);
  const cuerpo = (await graph('GET', `${base}/tables/${tabla}/dataBodyRange?$select=values`, null, { sesion })).values || [];
  const iId = enc.indexOf('ID');
  if (iId < 0) throw new Error(`La tabla ${ENTIDADES[e].tabla} no tiene la columna ID`);
  const filaDe = new Map();
  const vacias = [];
  cuerpo.forEach((f, i) => { if (f[iId]) filaDe.set(String(f[iId]), i); else if (f.every((x) => x === '' || x === null)) vacias.push(i); });
  const cols = columnasExcel(e);
  const porTitulo = new Map(cols.map((c) => [c.t, c]));
  const nuevas = [];
  for (const r of registros) {
    const i = filaDe.has(r.id) ? filaDe.get(r.id) : vacias.length ? vacias.shift() : -1;
    const actual = i >= 0 ? cuerpo[i] : enc.map(() => '');
    const fila = enc.map((t, j) => (porTitulo.has(t) ? valorParaExcel(r, porTitulo.get(t), mapas) : actual[j] ?? ''));
    if (i >= 0) await graph('PATCH', `${base}/tables/${tabla}/rows/itemAt(index=${i})`, { values: [fila] }, { sesion });
    else nuevas.push(fila);
  }
  for (let k = 0; k < nuevas.length; k += 100) {
    await graph('POST', `${base}/tables/${tabla}/rows/add`, { index: null, values: nuevas.slice(k, k + 100) }, { sesion });
  }
}

// ---------- Microsoft To Do ----------
async function listaToDo() {
  const id = await db.meta('m365.listaToDo');
  if (id) return id;
  const listas = (await graph('GET', '/me/todo/lists')).value;
  const l = listas.find((x) => x.displayName === CONFIG.LISTA_TODO) || await graph('POST', '/me/todo/lists', { displayName: CONFIG.LISTA_TODO });
  await db.ponerMeta('m365.listaToDo', l.id);
  return l.id;
}
const utc = (local) => { // "2026-12-21T08:00" (hora del celular) → fecha/hora en UTC para Graph
  const m = String(local).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  return { dateTime: new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).toISOString().replace('Z', ''), timeZone: 'UTC' };
};

async function sincronizarToDo(idsTareas, mapas) {
  const lista = await listaToDo();
  for (const id of idsTareas) {
    const t = await db.get('tareas', id);
    if (!t) continue;
    if (t.archivado) {
      if (t.todoId) await graph('DELETE', `/me/todo/lists/${lista}/tasks/${t.todoId}`).catch((e) => { if (e.status !== 404) throw e; });
      continue;
    }
    const cuerpo = {
      title: t.descripcion || 'Tarea',
      status: t.estado === 'hecha' ? 'completed' : 'notStarted',
      body: { content: `Cliente: ${mapas.cliente.get(t.clienteId) || '—'}`, contentType: 'text' },
      dueDateTime: t.fechaLimite ? utc(`${t.fechaLimite}T12:00`) : null,
      isReminderOn: !!t.recordatorio && t.estado !== 'hecha',
      reminderDateTime: t.recordatorio ? utc(t.recordatorio) : null,
    };
    let todoId = t.todoId;
    if (todoId) {
      try { await graph('PATCH', `/me/todo/lists/${lista}/tasks/${todoId}`, cuerpo); }
      catch (e) { if (e.status === 404) todoId = ''; else throw e; }
    }
    if (!todoId) {
      const n = await graph('POST', `/me/todo/lists/${lista}/tasks`, cuerpo);
      // Se guarda sin pasar por la cola: el Excel lo recibe en esta misma sincronización.
      await db.guardar('tareas', { ...t, todoId: n.id }, { silencioso: true, sinCola: true, conservarFechas: true });
    }
  }
  // Lo que completaste en To Do se marca como hecho aquí.
  const hechas = new Set((await graph('GET', `/me/todo/lists/${lista}/tasks?$filter=status eq 'completed'&$select=id&$top=200`)).value.map((x) => x.id));
  for (const t of await db.todos('tareas')) {
    if (t.todoId && t.estado !== 'hecha' && hechas.has(t.todoId)) await db.cambiar('tareas', t.id, { estado: 'hecha' }, { silencioso: true });
  }
}

// ---------- Sincronizar ----------
export async function sincronizar() {
  if (!pca || !cuenta || ocupado) return;
  if (!navigator.onLine) { emitir(); return; }
  ocupado = true; ultimoError = ''; emitir();
  try {
    const [clientes, sedes, contactos] = await Promise.all([db.todos('clientes', { incluirArchivados: true }), db.todos('sedes', { incluirArchivados: true }), db.todos('contactos', { incluirArchivados: true })]);
    const mapas = {
      cliente: new Map(clientes.map((c) => [c.id, c.nombre || ''])),
      sede: new Map(sedes.map((s) => [s.id, s.nombre || s.direccion || ''])),
      contacto: new Map(contactos.map((c) => [c.id, c.nombre || ''])),
    };
    const antes = await db.cola();
    await sincronizarToDo(antes.filter((x) => x.entidad === 'tareas').map((x) => x.id), mapas);

    const entradas = await db.cola();
    if (entradas.length) {
      const base = await libro();
      const sesion = (await graph('POST', `${base}/createSession`, { persistChanges: true }))?.id;
      try {
        await asegurarTablas(base, sesion);
        for (const e of ORDEN_ENTIDADES) {
          const ids = [...new Set(entradas.filter((x) => x.entidad === e).map((x) => x.id))];
          if (!ids.length) continue;
          const regs = (await Promise.all(ids.map((id) => db.get(e, id)))).filter(Boolean);
          await subirEntidad(base, sesion, e, regs, mapas);
        }
      } finally {
        if (sesion) await graph('POST', `${base}/closeSession`, {}, { sesion }).catch(() => {});
      }
      await db.limpiarCola(entradas);
    }
    await db.ponerMeta('m365.ultimaSync', new Date().toISOString());
  } catch (e) {
    ultimoError = e.message || String(e);
  } finally {
    ocupado = false;
    emitir();
  }
}
