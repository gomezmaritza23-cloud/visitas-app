// Motor de sugerencias de tareas. Funciona sin internet y sin enviar datos a nadie.
// Fase 3 (opcional): se puede conectar una IA reemplazando o complementando generarSugerencias(),
// siempre que la empresa apruebe enviar notas de clientes a ese servicio.

import { norm, hoyISO, sumarDias, diasHasta, fmtFecha, proximoDiaSemana, isoLocal, analizarNit } from './util.js';

const DISPARADORES = [
  'cotiz', 'propuesta', 'llamar', 'llamada', 'enviar', 'envia', 'mandar', 'manda', 'reunion', 'agendar', 'cita',
  'demo', 'demostracion', 'visitar', 'volver a', 'seguimiento', 'presentar', 'presentacion', 'revisar',
  'confirmar', 'pendiente', 'quedo en', 'quede en', 'compromiso', 'escribir', 'correo a', 'whatsapp',
];

const NUMEROS = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30 };
const DIAS_SEMANA = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// Busca una fecha en una frase ya normalizada (sin tildes, minúsculas).
export function detectarFecha(n) {
  const hoy = hoyISO();
  if (/\bpasado manana\b/.test(n)) return sumarDias(hoy, 2);
  if (/\bmanana\b/.test(n) && !/\b(la|en la|por la|de la|esta)\s+manana\b/.test(n)) return sumarDias(hoy, 1);
  if (/\bhoy\b/.test(n)) return hoy;
  let m = n.match(/\ben\s+(\d{1,3}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|quince|veinte|treinta)\s+(dia|dias|semana|semanas|mes|meses)\b/);
  if (m) {
    const k = /^\d+$/.test(m[1]) ? Number(m[1]) : NUMEROS[m[1]];
    const f = m[2].startsWith('dia') ? 1 : m[2].startsWith('semana') ? 7 : 30;
    return sumarDias(hoy, k * f);
  }
  if (/\b(proxima semana|semana que viene|otra semana|siguiente semana|semana entrante)\b/.test(n)) return proximoDiaSemana(1);
  if (/\b(proximo mes|mes que viene|siguiente mes|mes entrante)\b/.test(n)) return sumarDias(hoy, 30);
  if (/\bfin de mes\b|\bfinal de mes\b/.test(n)) { const d = new Date(); return isoLocal(new Date(d.getFullYear(), d.getMonth() + 1, 0)); }
  m = n.match(/\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/);
  if (m) {
    const d = new Date(); let f = new Date(d.getFullYear(), MESES.indexOf(m[2]), Number(m[1]));
    if (isoLocal(f) < hoy) f = new Date(d.getFullYear() + 1, MESES.indexOf(m[2]), Number(m[1]));
    return isoLocal(f);
  }
  m = n.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if (m && Number(m[2]) <= 12) {
    const d = new Date(); let f = new Date(d.getFullYear(), Number(m[2]) - 1, Number(m[1]));
    if (isoLocal(f) < hoy) f = new Date(d.getFullYear() + 1, Number(m[2]) - 1, Number(m[1]));
    return isoLocal(f);
  }
  for (const [nombre, num] of Object.entries(DIAS_SEMANA)) if (new RegExp(`\\b${nombre}\\b`).test(n)) return proximoDiaSemana(num);
  return null;
}

function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
const mayus = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const corto = (s, n = 140) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
const nombreServicio = (s) => [s.tipo || 'Servicio', s.operador ? `con ${s.operador}` : ''].filter(Boolean).join(' ');

// Lo que le falta a la ficha de un cliente, en frases cortas.
export function calcularFaltantes(p) {
  const f = [];
  const razones = p.razones || [];
  if (!razones.some((r) => (r.nit || '').trim())) f.push('NIT y razón social');
  for (const r of razones) {
    const a = analizarNit(r.nit);
    if (a && a.ok === false) f.push(`revisar el dígito de verificación del NIT ${r.nit}`);
    if ((r.nit || '').trim() && !(r.razonSocial || '').trim()) f.push(`razón social del NIT ${r.nit}`);
  }
  const contactos = p.contactos || [];
  if (!contactos.length) f.push('al menos un contacto clave');
  for (const c of contactos) {
    const quien = (c.nombre || '').trim() || 'un contacto';
    if (!(c.nombre || '').trim()) f.push('nombre de un contacto');
    if (!(c.cargo || '').trim()) f.push(`cargo de ${quien}`);
    if (!(c.celular || '').trim()) f.push(`celular de ${quien}`);
    if (!(c.correo || '').trim()) f.push(`correo de ${quien}`);
  }
  const servicios = p.servicios || [];
  if (!servicios.length) f.push('servicios que tiene hoy');
  for (const s of servicios) {
    const t = s.tipo || 'un servicio';
    if (!s.tipo) f.push('tipo de un servicio');
    if (!(s.operador || '').trim()) f.push(`operador de ${t}`);
    if (!s.fechaFin) f.push(`fin de contrato de ${t}`);
  }
  const sedes = p.sedes || [];
  if (!sedes.length) f.push('sedes y direcciones');
  for (const s of sedes) if (!(s.direccion || '').trim()) f.push(`dirección de la sede ${s.nombre || 'sin nombre'}`);
  return f;
}

// Devuelve tareas propuestas. Nunca se guardan solas: el usuario las aprueba, edita o descarta.
export function generarSugerencias(p, visita, { diasRenovacion = 90 } = {}) {
  const hoy = hoyISO();
  const nombre = (p.cliente?.nombre || '').trim() || 'cliente';
  const yaExisten = new Set((p.tareasTodas || p.tareas || []).map((t) => t.regla).filter(Boolean));
  const descartadas = new Set(visita?.descartadas || []);
  const out = [];
  const agregar = (s) => { if (!yaExisten.has(s.regla) && !descartadas.has(s.regla) && !out.some((o) => o.regla === s.regla)) out.push(s); };

  // 1) Contratos por vencer
  for (const s of p.servicios || []) {
    if (!s.fechaFin) continue;
    const dias = diasHasta(s.fechaFin);
    if (dias === null) continue;
    if (dias < 0) {
      agregar({
        regla: `vencido:${s.id}:${s.fechaFin}`, motivo: 'Contrato vencido',
        descripcion: `Confirmar qué pasó con el contrato vencido de ${nombreServicio(s)} – ${nombre} (venció el ${fmtFecha(s.fechaFin)})`,
        fechaLimite: sumarDias(hoy, 1),
      });
    } else {
      const alerta = sumarDias(s.fechaFin, -diasRenovacion);
      agregar({
        regla: `renovacion:${s.id}:${s.fechaFin}`, motivo: `Vence en ${dias} ${dias === 1 ? 'día' : 'días'}`,
        descripcion: `Preparar propuesta de renovación de ${nombreServicio(s)} – ${nombre}. El contrato vence el ${fmtFecha(s.fechaFin)}`,
        fechaLimite: alerta < hoy ? sumarDias(hoy, 1) : alerta,
      });
    }
  }

  // 2) Datos incompletos
  if (visita) {
    const falta = calcularFaltantes(p);
    if (falta.length) {
      const lista = falta.slice(0, 4).join(', ') + (falta.length > 4 ? ` y ${falta.length - 4} más` : '');
      agregar({ regla: `completar:${visita.id}`, motivo: 'Datos incompletos', descripcion: `Completar datos de ${nombre}: ${lista}`, fechaLimite: sumarDias(hoy, 2) });
    }
  }

  // 3) Compromisos escritos en las notas
  if (visita?.notas) {
    const frases = visita.notas.split(/[\n.;!?]+/).map((x) => x.trim()).filter((x) => x.length >= 6);
    for (const frase of frases) {
      const n = norm(frase);
      if (!DISPARADORES.some((d) => n.includes(d))) continue;
      agregar({
        regla: `nota:${visita.id}:${hash(n)}`, motivo: 'De tus notas',
        descripcion: `${corto(mayus(frase.replace(/^[-•*\s]+/, '')))} – ${nombre}`,
        fechaLimite: detectarFecha(n) || sumarDias(hoy, 1),
      });
    }
  }

  return out.map((s) => ({ ...s, recordatorio: `${s.fechaLimite}T08:00` }));
}
