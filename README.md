# Visitas (Fase 1)

App web para registrar visitas a clientes empresa. Funciona sin internet y sin permisos de TI. Los datos viven solo en el celular; se llevan al Excel con **Exportar**.

## Publicar en GitHub Pages
1. Crea un repositorio (privado si tu plan lo permite) y sube todo el contenido de esta carpeta.
2. Settings > Pages > Source: rama `main`, carpeta `/ (root)`.
3. Abre la URL `https://TU-USUARIO.github.io/TU-REPO/` en el celular.

## Instalar en el celular
- **Android (Chrome):** menú de los tres puntos > "Instalar aplicación".
- **iPhone (Safari):** Compartir > "Agregar a pantalla de inicio".
Abre la app una vez con internet para que quede guardada para uso sin señal.

## Configurar `js/config.js`
Déjalo en `"PENDIENTE"` en la Fase 1. En la Fase 2 se llenan `CLIENT_ID`, `TENANT_ID`, el libro y los nombres de tablas.

## Excel
- **Exportar:** genera un .xlsx con las hojas Clientes, RazonesSociales, Contactos, Sedes, Servicios, Visitas y Tareas (las filas archivadas llevan "Archivado").
- **Importar:** lee un .xlsx con esas mismas hojas y columnas (fechas como texto AAAA-MM-DD). El mapeo con tu Excel actual está **PENDIENTE** hasta que compartas sus encabezados.
- Librería: SheetJS 0.20.2 desde cdn.sheetjs.com (se guarda en el caché la primera vez que abres la app con internet).

## Lista de pruebas
1. **Visita sin señal:** abre la app, activa modo avión, crea un cliente nuevo, agrega NIT, contacto y servicio. Debe decir "Sin conexión · todo guardado aquí".
2. **Cerrar la app a mitad de visita:** escribe notas, cierra la app desde multitarea, reábrela y entra a Clientes: todo debe estar.
3. **Cerrar visita:** revisa el resumen, aprueba una tarea sugerida y confirma que aparece en Tareas.
4. **Recordatorio:** en una tarea con fecha, toca "Agregar al calendario" y abre el .ics.
5. **Exportar:** Ajustes > Exportar .xlsx y abre el archivo en el computador.
6. **Importar:** Ajustes > Borrar datos, luego Importar el mismo .xlsx: deben volver los datos sin duplicados.

## Limitaciones
- Avisos con la app cerrada: en Fase 1 salen del calendario (.ics). En iPhone una web no puede programar notificaciones propias.
- Falta (Fase 2): `js/sync.js`, conexión con Microsoft 365, To Do y `docs/solicitud-ti.md`.
- Datos reales: no los subas al repositorio (`.xlsx` está en `.gitignore`).
