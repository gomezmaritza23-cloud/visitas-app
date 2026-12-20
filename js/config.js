// Configuración de la app, en un solo lugar.
// Todo lo que diga "PENDIENTE" desactiva la conexión con Microsoft 365:
// mientras tanto la app funciona completa en modo local (fase 1) y exportas a Excel con un botón.

export const CONFIG = {
  NOMBRE_APP: 'Visitas',
  VERSION: '1.0.0',

  // Días antes del fin de contrato para sugerir la tarea de renovación (se puede cambiar en Ajustes).
  DIAS_RENOVACION: 90,

  // ---------- Fase 2: Microsoft 365 ----------
  // Estos dos datos los entrega TI cuando registre la app en Microsoft Entra ID (ver docs/solicitud-ti.md).
  CLIENT_ID: 'PENDIENTE', // "Id. de aplicación (cliente)"
  TENANT_ID: 'PENDIENTE', // "Id. de directorio (inquilino)"

  // El libro de Excel donde la app guarda los datos. Llena SOLO UNA de las dos opciones:
  // a) Ruta dentro de tu OneDrive de la empresa, por ejemplo: '/Comercial/Clientes.xlsx'
  LIBRO_RUTA: 'PENDIENTE',
  // b) Enlace para compartir del archivo (OneDrive o SharePoint). Requiere el permiso Files.ReadWrite.All.
  LIBRO_ENLACE: 'PENDIENTE',

  // Lista de Microsoft To Do donde se crean las tareas con recordatorio.
  LISTA_TODO: 'Visitas',
};

export const pendiente = (v) => !v || String(v).trim() === '' || String(v).trim().toUpperCase() === 'PENDIENTE';

export function m365Configurado() {
  return !pendiente(CONFIG.CLIENT_ID) && !pendiente(CONFIG.TENANT_ID) &&
    (!pendiente(CONFIG.LIBRO_RUTA) || !pendiente(CONFIG.LIBRO_ENLACE));
}

// Permisos delegados mínimos. Files.ReadWrite.All solo si el libro se abre por enlace compartido o está en SharePoint.
export function permisosM365() {
  const archivos = pendiente(CONFIG.LIBRO_ENLACE) ? 'Files.ReadWrite' : 'Files.ReadWrite.All';
  return ['User.Read', archivos, 'Tasks.ReadWrite'];
}
