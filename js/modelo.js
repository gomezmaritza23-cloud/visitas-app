// Modelo de datos: una sola definición que usan la base local, el Excel exportado y la sincronización.
// Cada registro lleva id (UUID), creado, actualizado y archivado. Los hijos llevan clienteId.

export const TIPOS_SERVICIO = [
  'Líneas móviles',
  'Líneas fijas',
  'Internet fijo',
  'Licencias Office',
  'Servicios de seguridad',
  'Equipos de seguridad',
  'Aplicaciones o desarrollos propios',
  'Otro',
];

// Sugerencias para el campo "operador" (se suman los que ya hayas escrito).
export const OPERADORES = ['Claro', 'Movistar', 'Tigo', 'WOM', 'ETB'];

export const ENTIDADES = {
  clientes: {
    hoja: 'Clientes', tabla: 'AppClientes', singular: 'Cliente', plural: 'Clientes', hijo: false,
    campos: [
      { k: 'nombre', t: 'Nombre del cliente' },
      { k: 'estado', t: 'Estado' },
      { k: 'ultimaVisita', t: 'Última visita', tipo: 'fecha' },
      { k: 'notas', t: 'Notas generales' },
    ],
  },
  razones: {
    hoja: 'Razones sociales', tabla: 'AppRazonesSociales', singular: 'Razón social', plural: 'Razones sociales', hijo: true,
    campos: [
      { k: 'nit', t: 'NIT' },
      { k: 'razonSocial', t: 'Razón social' },
    ],
  },
  contactos: {
    hoja: 'Contactos', tabla: 'AppContactos', singular: 'Contacto', plural: 'Contactos', hijo: true,
    campos: [
      { k: 'nombre', t: 'Nombre' },
      { k: 'cargo', t: 'Cargo' },
      { k: 'celular', t: 'Celular' },
      { k: 'correo', t: 'Correo' },
    ],
  },
  sedes: {
    hoja: 'Sedes', tabla: 'AppSedes', singular: 'Sede', plural: 'Sedes', hijo: true,
    campos: [
      { k: 'nombre', t: 'Sede' },
      { k: 'direccion', t: 'Dirección' },
      { k: 'ciudad', t: 'Ciudad' },
    ],
  },
  servicios: {
    hoja: 'Servicios', tabla: 'AppServicios', singular: 'Servicio', plural: 'Servicios', hijo: true,
    campos: [
      { k: 'tipo', t: 'Servicio' },
      { k: 'operador', t: 'Operador actual' },
      { k: 'cantidad', t: 'Cantidad', tipo: 'numero' },
      { k: 'fechaFin', t: 'Fin de contrato', tipo: 'fecha' },
      { k: 'sedeId', t: 'Sede ID', tecnico: true },
      { k: 'notas', t: 'Notas' },
    ],
  },
  visitas: {
    hoja: 'Visitas', tabla: 'AppVisitas', singular: 'Visita', plural: 'Visitas', hijo: true,
    campos: [
      { k: 'fecha', t: 'Fecha y hora', tipo: 'fechahora' },
      { k: 'notas', t: 'Notas de la conversación' },
      { k: 'cerrada', t: 'Cerrada', tipo: 'bool' },
      { k: 'contactosIds', t: 'Contactos IDs', tipo: 'lista', tecnico: true },
    ],
  },
  tareas: {
    hoja: 'Tareas', tabla: 'AppTareas', singular: 'Tarea', plural: 'Tareas', hijo: true,
    campos: [
      { k: 'descripcion', t: 'Tarea' },
      { k: 'fechaLimite', t: 'Fecha límite', tipo: 'fecha' },
      { k: 'recordatorio', t: 'Recordatorio', tipo: 'fechahora' },
      { k: 'estado', t: 'Estado' },
      { k: 'origen', t: 'Origen' },
      { k: 'visitaId', t: 'Visita ID', tecnico: true },
      { k: 'regla', t: 'Regla', tecnico: true },
      { k: 'todoId', t: 'To Do ID', tecnico: true },
    ],
  },
};

export const ORDEN_ENTIDADES = ['clientes', 'razones', 'contactos', 'sedes', 'servicios', 'visitas', 'tareas'];

// Columnas del Excel para una entidad: ID, Cliente ID, Cliente, campos visibles, campos técnicos, control.
export function columnasExcel(entidad) {
  const def = ENTIDADES[entidad];
  const cols = [{ k: 'id', t: 'ID' }];
  if (def.hijo) cols.push({ k: 'clienteId', t: 'Cliente ID' }, { k: '_cliente', t: 'Cliente', derivado: true });
  for (const c of def.campos.filter((c) => !c.tecnico)) cols.push(c);
  if (entidad === 'servicios') cols.push({ k: '_sede', t: 'Sede', derivado: true });
  if (entidad === 'visitas') cols.push({ k: '_contactos', t: 'Contactos presentes', derivado: true });
  for (const c of def.campos.filter((c) => c.tecnico)) cols.push(c);
  cols.push({ k: 'archivado', t: 'Archivado', tipo: 'bool' }, { k: 'creado', t: 'Creado', tipo: 'fechahora' }, { k: 'actualizado', t: 'Actualizado', tipo: 'fechahora' });
  return cols;
}
