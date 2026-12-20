// Utilidades: ids, texto, fechas, NIT, descargas y calendario (.ics).

export function uuid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// Sin tildes y en minúsculas, para buscar ("camara" encuentra "Cámara").
export function norm(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function iniciales(nombre) {
  const p = String(nombre || '?').trim().split(/\s+/).filter((w) => w.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(w));
  return ((p[0]?.[0] || '?') + (p[1]?.[0] || '')).toUpperCase();
}

export function debounce(fn, ms) {
  let t;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(t); fn(...a); };
  return d;
}

// ---------- Fechas (siempre en hora local del celular) ----------
const pad = (n) => String(n).padStart(2, '0');
export const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function isoLocal(d) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function hoyISO() { return isoLocal(new Date()); }
export function ahoraLocal() { const d = new Date(); return `${isoLocal(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; }
export function ahoraISO() { return new Date().toISOString(); }

export function parseISO(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0));
}
export function sumarDias(iso, n) { const d = parseISO(iso) || new Date(); d.setDate(d.getDate() + n); return isoLocal(d); }
export function diasHasta(iso) {
  const d = parseISO(iso); if (!d) return null;
  const h = parseISO(hoyISO());
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - h) / 86400000);
}
export function fmtFecha(iso, conAnio = true) {
  const d = parseISO(iso); if (!d) return '';
  const anio = conAnio && d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : '';
  return `${d.getDate()} ${MESES[d.getMonth()]}${anio}`;
}
export function fmtHora(d) {
  let h = d.getHours(); const m = pad(d.getMinutes());
  const ampm = h >= 12 ? 'p. m.' : 'a. m.'; h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}
export function fmtFechaHora(s) {
  if (!s) return '';
  const d = String(s).includes('Z') || /[+-]\d{2}:\d{2}$/.test(s) ? new Date(s) : parseISO(s);
  if (!d || isNaN(d)) return '';
  return `${fmtFecha(isoLocal(d))}, ${fmtHora(d)}`;
}
export function fmtLargo(d = new Date()) {
  const t = `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES_LARGOS[d.getMonth()]}`;
  return t[0].toUpperCase() + t.slice(1);
}
export function fmtRelativo(iso) {
  const n = diasHasta(iso);
  if (n === null) return '';
  if (n === 0) return 'Hoy';
  if (n === 1) return 'Mañana';
  if (n === -1) return 'Ayer';
  if (n > 1 && n < 7) return `En ${n} días`;
  if (n < -1 && n > -7) return `Hace ${-n} días`;
  return fmtFecha(iso);
}
export function proximoDiaSemana(dia) { // 0=domingo … 6=sábado; siempre una fecha futura
  const d = new Date(); let n = (dia - d.getDay() + 7) % 7; if (n === 0) n = 7;
  d.setDate(d.getDate() + n); return isoLocal(d);
}

// Convierte una celda de Excel en fecha ISO (Date, número de serie, "31/12/2026", "2026-12-31").
export function fechaDesdeCelda(v) {
  if (v == null || v === '') return '';
  if (v instanceof Date && !isNaN(v)) return isoLocal(new Date(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000);
    return isoLocal(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${pad(m[2])}-${pad(m[1])}`; }
  return '';
}

// ---------- NIT (dígito de verificación de la DIAN) ----------
const PESOS = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
export function nitDV(base) {
  const d = String(base).replace(/\D/g, '');
  if (!d || d.length > 15) return null;
  let suma = 0;
  for (let i = 0; i < d.length; i++) suma += Number(d[d.length - 1 - i]) * PESOS[i];
  const r = suma % 11;
  return r > 1 ? 11 - r : r;
}
// "900.123.456-7" → { base: '900123456', dv: 7, dvCalc: 7, ok: true }
export function analizarNit(texto) {
  const s = String(texto || '').trim();
  if (!s) return null;
  const m = s.match(/^([\d.\s]+?)\s*[-–]\s*(\d)\s*$/);
  const base = (m ? m[1] : s).replace(/\D/g, '');
  if (base.length < 6) return { base, dv: null, dvCalc: null, ok: null };
  const dv = m ? Number(m[2]) : null;
  const dvCalc = nitDV(base);
  return { base, dv, dvCalc, ok: dv === null ? null : dv === dvCalc };
}

// ---------- Descargas ----------
export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.rel = 'noopener';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------- Calendario (.ics) ----------
function icsTexto(s) { return String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`); }
function icsFecha(local) { // "2026-12-21T08:00" → "20261221T080000" (hora local del celular)
  const d = parseISO(local); if (!d) return null;
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
}
function icsPlegar(linea) { // líneas de máximo 75 caracteres
  const out = []; let l = linea;
  while (l.length > 74) { out.push(l.slice(0, 74)); l = ' ' + l.slice(74); }
  out.push(l); return out.join('\r\n');
}
export function crearICS({ uid, titulo, descripcion, inicio, minutos = 30 }) {
  const ini = icsFecha(inicio);
  const finD = parseISO(inicio); finD.setMinutes(finD.getMinutes() + minutos);
  const fin = icsFecha(`${isoLocal(finD)}T${pad(finD.getHours())}:${pad(finD.getMinutes())}`);
  const sello = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lineas = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Visitas//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT', `UID:${uid}@visitas`, `DTSTAMP:${sello}`, `DTSTART:${ini}`, `DTEND:${fin}`,
    `SUMMARY:${icsTexto(titulo)}`, `DESCRIPTION:${icsTexto(descripcion)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsTexto(titulo)}`, 'TRIGGER:-PT0M', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return new Blob([lineas.map(icsPlegar).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' });
}
