# Visitas — registro de visitas a clientes empresa

App web para el celular que reemplaza el bloc de notas y la agenda en las visitas a clientes empresa:

- **Modo visita:** registras mientras conversas, en el orden que vaya saliendo: notas, contactos clave, servicios (operador, cantidad, fin de contrato), NIT y razones sociales, sedes y tareas.
- **Guardado automático** en cada cambio. Si se cierra la app, se apaga el celular o se va la señal, no se pierde nada.
- **Funciona sin internet** (es una PWA instalable).
- **Tareas sugeridas** al cerrar la visita: renovación de contratos que vencen, datos que faltan y compromisos escritos en tus notas ("enviar cotización el lunes", "llamar en 8 días"). Solo se guardan las que apruebes.
- **Recordatorios:** cada tarea se puede agregar al calendario del celular (.ics con alarma).
- **Excel:** importas tu Excel actual (con detección de columnas) y exportas todo a .xlsx con un botón.
- **Microsoft 365 (fase 2):** cuando TI registre la app, escribe sola en un Excel de OneDrive/SharePoint de la empresa y crea las tareas en Microsoft To Do con aviso.

Sin servidores propios ni servicios de terceros: los datos quedan en tu celular y, en la fase 2, en el Microsoft 365 de la empresa.

---

## 1. Publicarla (GitHub Pages)

1. Crea un repositorio nuevo en GitHub, por ejemplo `visitas`.
2. Sube **el contenido** de esta carpeta (no la carpeta): `index.html`, `sw.js`, `manifest.webmanifest` y las carpetas `css`, `js`, `vendor`, `icons` y `docs`.
   - En GitHub: **Add file → Upload files**, arrastra todo y **Commit changes**.
3. Ve a **Settings → Pages**. En "Branch" elige `main` y la carpeta `/ (root)`. Guarda.
4. En 1 o 2 minutos queda en `https://TU-USUARIO.github.io/visitas/`.

> En el plan gratis de GitHub, Pages exige que el repositorio sea público. El **código** queda público, pero los **datos de clientes no**: nunca salen del celular (ni en la fase 2, que guarda en el Microsoft 365 de la empresa). El `.gitignore` evita subir archivos .xlsx por error.

## 2. Instalarla en el celular

- **Android (Chrome):** abre el enlace → menú ⋮ → **Instalar app** (o "Agregar a la pantalla principal"). También aparece un botón en Ajustes.
- **iPhone (Safari):** abre el enlace → botón Compartir → **Agregar a inicio**.

Instalarla es importante: así el navegador protege los datos guardados y la app abre sin señal. En Ajustes → "Este dispositivo" ves si el almacenamiento quedó protegido.

## 3. Uso diario

1. **Nueva visita** (botón + abajo): buscas el cliente por nombre, NIT o contacto, o lo creas escribiendo el nombre.
2. En la visita, los botones de arriba (Notas, Contacto, Servicio, NIT, Sede, Tarea) agregan una fila donde estés. Ningún campo es obligatorio.
3. El NIT muestra si el dígito de verificación está bien (cálculo de la DIAN).
4. **Cerrar visita** muestra lo que registraste, lo que falta y las tareas sugeridas. Agregas, editas o descartas cada una.
5. En **Inicio** ves las tareas de hoy o vencidas y los contratos que vencen pronto. En **Tareas** marcas hechas con un toque.

## 4. Excel

- **Importar** (Ajustes → Importar Excel): eliges tu .xlsx. La app propone qué columna es cada dato (NIT, razón social, contacto, celular, operador, fecha fin de contrato…) y tú lo corriges. Una fila puede traer cliente, NIT, contacto, sede y servicio a la vez. No duplica lo que ya existe.
  - Si el archivo está en OneDrive: ábrelo en la app de OneDrive o Excel, usa "Descargar" o "Guardar una copia" y elige esa copia.
- **Exportar** (Ajustes → Exportar a Excel): descarga un .xlsx con una hoja por tipo de dato (Clientes, Razones sociales, Contactos, Sedes, Servicios, Visitas, Tareas). Cada fila lleva su ID.
  - Si importas un archivo exportado por la app, se **restaura** por ID (sirve de copia de seguridad o para pasar los datos a otro celular).
- Lo "eliminado" en la app no se borra: queda con "Archivado = Sí".

## 5. Fase 2: conexión con Microsoft 365

1. Envía a TI la solicitud de [`docs/solicitud-ti.md`](docs/solicitud-ti.md).
2. Cuando TI te entregue los datos, abre `js/config.js` y llena:
   - `CLIENT_ID` y `TENANT_ID`.
   - **Una** de estas: `LIBRO_RUTA` (ruta en tu OneDrive, ej. `'/Comercial/Clientes.xlsx'`) o `LIBRO_ENLACE` (enlace para compartir del archivo).
3. Sube el `config.js` cambiado a GitHub. (Este archivo siempre se descarga de nuevo, no hace falta cambiar la versión.)
4. En la app: Ajustes → **Iniciar sesión con Microsoft**.

Qué hace al sincronizar:
- Crea en el libro sus propias hojas y tablas ("App Clientes", "App Contactos", …). **No toca tus hojas actuales.**
- Si la fila ya existe (mismo ID) la actualiza; si no, la agrega. Nunca borra filas. Si agregas columnas propias a esas tablas, se respetan.
- Cada tarea se crea en la lista **Visitas** de Microsoft To Do con recordatorio. Si la completas en To Do, queda hecha en la app y en el Excel.
- Sincroniza sola al volver la señal y unos segundos después de cada cambio. El estado se ve arriba en Inicio.

> **Pruébala primero con una copia del Excel.** Este módulo sigue la documentación de Microsoft Graph y MSAL, pero no se ha probado contra el Microsoft 365 de tu empresa (requiere el registro de TI).

Detalle técnico: usa MSAL Browser 5.32 solo con flujos por **redirección** (inicio de sesión y renovación de token). No usa ventanas emergentes ni iframes, así que no necesita la página "redirect bridge" de MSAL 5. La URI de redirección es la dirección de la app.

## 6. Publicar cambios

Cada vez que cambies cualquier archivo (menos `js/config.js`), sube el número de `VERSION` en `sw.js` (por ejemplo `visitas-1.0.1`). Al abrir la app, aparece "Hay una versión nueva · Actualizar".

## 7. Lista de pruebas

- [ ] Crear una visita en **modo avión**: notas, contacto, servicio con fecha fin, NIT con dígito errado, tarea con "En 3 días".
- [ ] Cerrar la app a mitad de visita y volver a abrirla: todo sigue ahí, y en Inicio aparece "Visita en curso".
- [ ] Cerrar la visita: aparecen la renovación del contrato, los datos que faltan y las tareas de las notas. Agregar algunas.
- [ ] Inicio muestra el contrato por vencer y las tareas. Marcar una como hecha y deshacer.
- [ ] "Al calendario" en una tarea: el aviso aparece en el calendario del celular.
- [ ] Importar tu Excel actual y revisar el mapeo de columnas.
- [ ] Exportar a Excel y abrir el archivo.
- [ ] Buscar un cliente por NIT y por nombre sin tildes.

## 8. Limitaciones conocidas

- **Recordatorios en la fase 1:** dependen del calendario del celular. En iPhone el .ics abre directo "Agregar al calendario". En Android depende de la app de calendario (Samsung Calendar lo abre; Google Calendar a veces no abre archivos .ics). En la fase 2 los avisos llegan por Microsoft To Do / Outlook.
- **Datos en el celular:** se guardan sin cifrado adicional, como el bloc de notas. Protege el celular con bloqueo de pantalla. En Ajustes puedes borrar los datos del dispositivo.
- **Un solo usuario y un solo dispositivo a la vez:** si usas dos celulares, pasa los datos con Exportar → Importar (restaurar), o usa la fase 2.
- **iPhone sin instalar:** Safari puede borrar los datos de sitios no instalados que no se abren en semanas. Instálala en la pantalla de inicio.

## 9. Estructura

```
index.html            Página única
manifest.webmanifest  Datos para instalarla
sw.js                 Modo sin internet (subir VERSION al cambiar archivos)
css/app.css           Estilos (claro y oscuro según el sistema)
js/config.js          Configuración (Microsoft 365, días de renovación)
js/app.js             Rutas, Inicio, Tareas, Ajustes
js/visita.js          Nueva visita, modo visita y cierre
js/clientes.js        Lista y ficha de clientes
js/secciones.js       Filas editables con guardado automático
js/sugerencias.js     Tareas sugeridas por reglas (sin internet)
js/excel.js           Importar y exportar .xlsx
js/sync.js            Fase 2: Microsoft Graph (Excel y To Do)
js/db.js              Base local (IndexedDB) y cola de cambios
js/modelo.js          Modelo de datos y columnas del Excel
js/util.js            Fechas, NIT, calendario, utilidades
js/ui.js, js/icons.js Piezas de interfaz e íconos
vendor/               Librerías locales con versión fija (ver abajo)
docs/                 Solicitud para TI y especificación original
```

## 10. Librerías (copiadas en `vendor/`, sin CDN, para que funcione sin internet)

| Librería | Versión | Uso | Licencia |
|---|---|---|---|
| read-excel-file | 9.3.30 | Leer .xlsx | MIT |
| write-excel-file | 4.1.21 | Escribir .xlsx | MIT |
| @azure/msal-browser | 5.32.0 | Inicio de sesión Microsoft (fase 2) | MIT |
| Lucide (íconos, copiados en `js/icons.js`) | 1.94.0 | Íconos | ISC |

Los textos de licencia están en `vendor/licencias/`.
