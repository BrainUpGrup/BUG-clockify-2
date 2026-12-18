# NOTAS DEL PROYECTO • Brain Up Hub / Clockify

**Guía Viva para el Usuario Final (Brain Up Grup)**  
*Última actualización estructural: 2026-12-18*

> **Nota de mantenimiento para el equipo técnico / agentes:**  
> Este documento debe actualizarse obligatoriamente cada vez que se realice un **cambio estructural** en el proyecto (nuevos módulos, cambios de flujo entre pantallas, nuevos roles o permisos, cambios en cómo se registran datos o reorganización de apartados). Debe mantenerse siempre redactado en lenguaje sencillo, claro y útil para cualquier persona del equipo sin conocimientos técnicos, y **sin emojis** (DM-01).

---

## 1. Qué es este sistema y cuál es su idea principal

**Brain Up Hub / Clockify** es la oficina digital interna de **Brain Up Grup**. Reúne en un solo sitio las herramientas diarias de la agencia:

- Apuntar cuánto tiempo se dedica a cada empresa cliente.
- Vigilar si a los clientes con cuota mensual les faltan horas, les sobran o van exactos.
- Organizar entregas, reuniones y recordatorios en calendario y post-its.
- Hablar por canales ordenados por cliente sin perder mensajes importantes.
- Controlar fechas de caducidad de dominios y servidores (hostings).
- Subir archivos para revisión interna y compartir entregas validadas con los clientes.

**Regla básica que lo ordena todo:** en la agencia **no trabajamos por proyectos sueltos**. Todo (horas, archivos, canales de chat o tareas) se clasifica directamente bajo el nombre de la **Empresa / Cliente**.

---

## 2. Cómo se entra y qué puede hacer cada persona

Al iniciar sesión se llega al **Hub**, que es la pantalla de entrada con todas las herramientas disponibles. Cada usuario puede marcar sus herramientas favoritas con una estrella para encontrarlas antes —guardadas en la nube para verlas igual desde cualquier ordenador—, revisar su **Centro de Notificaciones** sincronizado y gestionar su foto y datos básicos en **Mi Perfil**.

Existen **4 niveles de acceso** organizados en pirámide:

1. **Empleado / Trabajador**
   - Solo puede entrar cuando coordinación o administración ha activado su cuenta.
   - Registra sus propias horas y usa las herramientas del Hub que coordinación le haya activado.
   - Nunca ve el rendimiento económico, las claves ni el registro de horas de otros compañeros.

2. **Coordinador / Coordinadora (Doble papel automático)**
   - Conserva su vista personal de **Trabajador** para seguir fichando sus propias horas como cualquier miembro del equipo.
   - Además, accede al **Panel de Coordinación**, desde donde supervisa las horas de toda la agencia, aprueba o rechaza nuevas cuentas de empleados, gestiona clientes, revisa entregables, decide qué herramientas ve cada trabajador y genera informes para clientes.

3. **Admin — Amo de llaves (`/dashboard/admin`)**
   - Rol dedicado exclusivamente a la gestión de accesos, cuentas y contraseñas: da de alta empleados y coordinadores, asigna contraseñas directas o claves temporales de un solo uso (OTP), activa/desactiva cuentas y consulta la auditoría y el estado técnico del sistema.
   - Por seguridad y separación de funciones, **no tiene acceso** a la Torre de Control / Radar, al Panel de Coordinación ni a los datos operativos de empresas, horas, chat, calendario, hosting o archivos, y tampoco puede modificar cuentas de nivel Admin ni Superadmin.

4. **Superadmin — Administrador Supremo (Cuenta única: Manu)**
   - **Solo puede existir un único Superadmin en toda la plataforma** (`desarrollo@brainupgrup.com` — Manu); el sistema bloquea la creación o promoción de un segundo Superadmin y protege su cuenta contra borrado o degradación.
   - Tiene acceso total y sin restricciones a **todos los apartados de la plataforma**: la **Torre de Control / Radar (`/dashboard/executive`)** (exclusiva de Superadmin), el **Panel de Coordinación (`/dashboard/coordinator`)**, el **Panel Admin de Claves y Cuentas (`/dashboard/admin`)**, el **Hub** y todas las herramientas operativas.
   - Puede eliminar cualquier otra cuenta de usuario (empleados, coordinadores o admins) manteniendo intacto el registro histórico inmutable de auditoría (WORM).

### Cómo entra una persona nueva al equipo
1. La coordinadora copia y envía el **enlace oficial de invitación** de registro (`/register`).
2. La persona nueva rellena su nombre, correo y contraseña.
3. Su cuenta queda guardada en espera (**estado pendiente**) y **no puede entrar todavía**.
4. Solo cuando la coordinadora pulsa **"Aceptar Empleado"** en su panel, la persona ya puede iniciar sesión con normalidad.

---

## 3. Apartados y herramientas de la plataforma

### 3.1. Brain Time — Control Horario y Cronómetro Flotante
Es el apartado diario para imputar el tiempo trabajado por cliente.

- **Selección visual de cliente:** Arriba se elige la empresa con su logotipo.
- **Autocompletado inteligente por cliente:** Al escribir la descripción (por ejemplo, poniendo `D`), sugiere automáticamente las tareas que sueles hacer para ese cliente (como `Diseño`), junto con las actividades de su cuota y sus tareas abiertas de TaskFlow. Pulsando `Tab` se completa en el acto sin usar el ratón, y con el campo vacío muestra en un clic las tareas más habituales de esa empresa (con opción `x` para ocultar sugerencias antiguas del historial).
- **Dos maneras de apuntar el tiempo:**
  1. **Cronómetro en directo:** se pulsa iniciar, sigue contando mientras trabajas y al parar queda guardado. También se puede abrir en **ventana flotante** (una ventanita pequeña aparte para tenerla a la vista en una esquina de la pantalla).
  2. **Escritura rápida sin reloj (para trabajo ya hecho):** permite poner tramo horario (`inicio - fin`) o escribir números cortos para ir rápido:
     - `3` equivale a **3 horas**.
     - `330` equivale a **3 horas y 30 minutos**.
     - `145` equivale a **1 hora y 45 minutos**.
     - `45m` equivale a **45 minutos**.
- **Horas de Cuota vs. Trabajos Puntuales:** Cuando un cliente tiene una bolsa mensual fija de horas, el trabajador elige si el registro entra dentro de esa **Cuota mensual** o si es un **Trabajo Puntual / Extra**.
- **Lista diaria limpia y editable en el acto:**
  - Los días anteriores se muestran plegados para no llenar la pantalla de información.
  - En cada registro aparece arriba el **logo y nombre grande de la empresa**, justo al lado la **franja horaria con su icono de lápiz** para corregir día o tramo horario, y debajo la **descripción de la tarea realizada**.
  - Haciendo clic encima del texto o del tiempo se edita al instante; a la derecha hay una papelera con aviso de confirmación por si hay que eliminar un registro duplicado o erróneo.

---

### 3.2. Panel de Coordinación — Cuotas, Estadísticas, Informes y Equipo
Es el centro de control para dirección y coordinación.

- **Control al milímetro de Clientes Cuota vs. Puntuales:**
  - Para clientes con cuota mensual fija (ej. 15h/mes), muestra siempre el estado unificado en 7 fases claras con el mismo vocabulario en toda la aplicación (`Cuota pactada`, `Consumidas a cuota`, `Horas Puntuales / Extras` y `Trabajo general total`):
    - **"En proceso · quedan Xh Ym"** / **"En ritmo · quedan Xh Ym"** / **"Alerta · quedan Xh Ym"** / **"Al límite · quedan Xh Ym"** durante el transcurso del mes.
    - **"Perfecto · ahorro Xh Ym"** cuando el mes se cierra por debajo de lo pactado.
    - **"Cuota cumplida · 100% exacto"** cuando cuadra exacto al minuto.
    - **"PASADOS · +Xh Ym"** cuando se supera la cuota pactada.
  - Para clientes puntuales, registra todas las horas bajo demanda sin bolsa mensual.
- **3 vistas de lectura para analizar el mes:**
  1. **General:** visión global de toda la agencia, reparto entre cuota y puntual y estado de cada empresa.
  2. **Por Empresa / Cliente:** ficha comercial del cliente, balance exacto de sus horas, personas que han trabajado en él y listado de tareas.
  3. **Por Empleado:** dedicación individual de cada persona repartida en porcentajes por cliente y detalle cronológico.
- **Informes listos para enviar:**
  - **PDF Vertical (A4):** documento elegante con ficha completa del cliente (razón social, NIF/CIF, contacto, responsable de cuenta, modelo comercial), gráfico visual de cuota y listado de trabajos.
  - **Excel (`.xlsx`) humano:** archivo organizado en pestañas separadas (*Balance Cuotas Clientes*, *Registro Detallado* y *Rendimiento por Empleado*) con formatos de horas fáciles de leer.
- **Gestión de Empresas, Logos, Desglose de Cuota y Equipo:** alta/edición de clientes, activación o desactivación de clientes inactivos, subida o asignación de logotipos, lista de actividades en las que se dedica la cuota de cada empresa (visible al pasar el ratón por las horas pactadas en el listado), validación de cuentas pendientes, asignación de contraseñas y matriz para elegir qué apps del Hub puede usar cada empleado.

---

### 3.3. Brain Schedule (`TaskFlow`) — Calendario, Tareas y Post-its
El planificador visual de entregas, citas y notas rápidas de la agencia.

- **Calendario flexible con múltiples vistas:** semana laboral (**Lunes a Viernes**), vista de **día** (tramos de 08:00 a 20:00), **mes completo**, vista **anual** panorámica, tablero **Kanban** por columnas y vista en **lista**.
- **Tiras de colores y listas temáticas:** permite crear listas propias (*General*, *Diseño*, *Web & SEO*, *Reuniones*, etc.) y elegir libremente cualquier color de tira para distinguir entregas al instante.
- **Prioridades claras:** Alta / Urgente (rojo), Media (ámbar) y Baja o completada (verde).
- **Auto-desplazamiento de tareas pendientes:** si se activa en una tarea y no se completa en el día previsto, salta sola hacia delante (`+1 día`, `+2 días`, etc.) para que no quede olvidada.
- **Mural de Post-its:** tablón visual con notas adhesivas rápidas, avisos y recordatorios.
- **Conexión directa con el cronómetro y calendarios externos:** desde cualquier tarea puedes arrancar el cronómetro de **Brain Time** con un clic (ya rellenado con la empresa y la tarea) o exportarla a **Google Calendar**, **Outlook** o **Apple Calendar** (`.ics`).

---

### 3.4. Brain Chat — Comunicación por Clientes sin Ruido
Mensajería interna inspirada en Slack, ordenada para que el trabajo importante no se pierda entre conversaciones.

- **Organización clara:** canales propios para cada **Cliente**, canales de **Grupos internos** y **Mensajes directos** entre compañeros.
- **Portada "Mi Resumen / Lo Importante de Hoy":** nada más entrar reúne en una vista rápida solo las tareas pendientes asignadas a ti, mensajes fijados importantes y actividad reciente en tus clientes.
- **Mensajes convertibles en tarea:** cualquier mensaje del chat se puede marcar como tarea para ti o para un compañero, con prioridad (*Normal* o *Urgente*) y botón directo para marcarlo como *Hecho*.

---

### 3.5. Hosting Control — Dominios, Servidores y Avisos de Renovación
Panel centralizado para llevar al día los alojamientos web y dominios de los clientes.

- **Inventario completo:** guarda el dominio o servicio, tipo (*Hosting*, *Dominio*, etc.), proveedor, cliente asociado, renovación automática o manual, método de pago, fecha de caducidad, coste y precio al cliente.
- **Alertas automáticas escalonadas:** avisa por tramos cuando faltan **90, 60, 30, 15 y 7 días** antes del vencimiento para evitar caducidades inesperadas.
- **Importación, exportación y avisos por correo:** admite carga y descarga rápida en CSV y envío/gestión de avisos por email para coordinación.

---

### 3.6. Brain Storage y Área de Clientes V3 (`Archivos` y `/clientes`)
Sistema completo de entrega de archivos conectado al Google Drive corporativo de 5 TB de la agencia, con control total de la Project Manager antes de que nada llegue al cliente.

- **Vista simplificada para Trabajadores (solo envío):**
  - El trabajador elige el cliente (nombre, logotipo y código `BU-xxx`), arrastra archivos o carpetas completas y los envía directamente a la **cola privada de la Project Manager**.
  - Por privacidad, no ve entregas anteriores, ni datos fiscales, ni la cola de otros compañeros.
- **Panel de Gestión para Project Managers y Dirección (`/apps/archivos`):**
  - Tres vistas claras arriba: **Clientes** (cartera con código `BU-xxx` que coloca primero las empresas con cola o descargas pendientes y las devuelve al orden alfabético al quedar al día), **Cola de archivos** (aviso superior con todo lo pendiente que los clientes todavía no ven) y **Accesos clientes** (panel central para crear o cambiar la contraseña de cualquier empresa usando su correo vinculado, copiar las credenciales en un clic para entregárselas y **retirar o reactivar su acceso al instante** en caso de impagos o bajas).
  - Dentro de cada cliente hay 3 pestañas:
    1. **Archivos:** cola privada a la izquierda + carpetas compartidas y archivos publicados a la derecha. Al publicar (uno o varios archivos a la vez), la PM escribe una **descripción clara (1 a 300 caracteres)**, elige la **caducidad** (`24 horas`, `7 días`, `1 mes` o `Indefinido`) y ve la **vista previa exacta del correo** antes de enviarlo. También puede retirar archivos, cambiar su caducidad, republicar caducados o reenviar el aviso.
    2. **Movimientos:** historial completo en hora oficial de España (`Europe/Madrid`) con filtros y exportación directa a **Excel** y **PDF**.
    3. **Ficha:** datos fiscales de la empresa, gestión del interlocutor único (si cambia el correo, la persona anterior pierde el acceso al instante) y separación entre el correo de acceso, el correo de avisos de archivos y el buzón interno de Brain Up.
- **Área privada del Cliente (`/clientes` / `clientes.brainupgrup.com`):**
  - Acceso por **invitación y contraseña personal** (sin chat, sin aprobaciones ni tareas complejas).
  - **4 apartados claros:** *Inicio* (resumen separado de archivos **Nuevos** vs **Pendientes de descarga**), *Mis archivos* (carpetas con aviso de novedades, vista previa que retira *Nuevo* sin quitar *Pendiente de descarga*, botón **Descargar** siempre visible y descarga múltiple o de carpetas completas en ZIP), *Material del cliente* (subida de archivos y carpetas conservando subcarpetas, más creación/renombrado de subcarpetas propias) y *Mi empresa* (datos fiscales en solo lectura y edición rápida de teléfono y cargo).
  - **Avisos y caducidades automáticas:** mientras el cliente no termine de descargar un archivo vigente, recibe un recordatorio agrupado cada 24 horas ordenado por vencimiento más próximo; al completarse la descarga o al llegar la hora exacta de caducidad, el sistema actualiza el estado automáticamente.

---

### 3.7. Brain Subtitles *(Pausado temporalmente)*
Módulo integrado para generar subtítulos automáticos de vídeos médicos o corporativos. Se mantiene visible en el Hub en estado de **Mantenimiento / Pausado** de forma intencionada para evitar consumos mientras no haya proyectos continuos de subtitulado.

---

### 3.8. Torre de Control — Panel Ejecutivo y Radar en Vivo (`/dashboard/executive`)
Espacio visual de supervisión rápida exclusivo para **Superadmin**:

- **Radar en Vivo:** muestra en tiempo real qué compañeros tienen el cronómetro en marcha, en qué cliente, en qué tarea y cuánto tiempo llevan contando, actualizado automáticamente sin recargar la página.
- **Empresas Desatendidas:** identifica qué clientes llevan **7, 15 o 30 días** sin actividad registrada, destacando primero los clientes con cuota mensual activa y los marcados en seguimiento.
- **Semáforo de Cuotas y Tendencia Mensual:** gráfico visual de salud de cartera con las 7 fases oficiales de cuota, comparativa del mes actual frente al anterior y ranking real de **Clientes con Más Horas** segmentable en desplegable por **General**, **Cuota** o **Puntual** (del Top 1 al Top 10 real, sin clientes ficticios).
- **Alertas Transversales del Ecosistema:** resume en un único lugar hostings próximos a caducar, entregas pendientes en Brain Storage y tareas vencidas de Brain Schedule.
- **Acciones Rápidas:** permite marcar cualquier empresa en **Seguimiento prioritario** con nota interna y enviar **Avisos a Coordinación** que llegan directamente a las notificaciones de las coordinadoras activas.

---

## 4. Diseño visual y forma de trabajar ("La Abuela" y Mínimo Scroll)

Toda la aplicación comparte las mismas reglas visuales para que resulte cómoda tras horas frente a la pantalla:

- **Estética luminosa "La Abuela":** fondo blanco limpio con tonos lila suave, acentos en ciruela corporativo y verde para acciones de exportación a Excel. **No utiliza modo oscuro** ni **emojis** en ningún punto de la interfaz.
- **Política de Mínimo Scroll:** las pantallas y las ventanas emergentes para crear o editar datos se organizan en columnas compactas para que todo quepa de un vistazo en pantalla sin estar subiendo y bajando continuamente con el ratón.
- **Aprovechamiento al 100% del monitor:** la interfaz se adapta de lado a lado tanto en portátiles como en monitores grandes.

---

## 5. Seguridad y privacidad en términos simples

- **Acceso validado antes de entrar:** ninguna cuenta nueva puede acceder hasta que la coordinadora la aprueba manualmente. Además, el sistema bloquea temporalmente intentos repetidos con contraseña errónea de forma persistente aunque cambie de servidor.
- **Aislamiento según rol y permisos reales de herramientas:** cada empleado accede exclusivamente a sus horas y a las herramientas que la coordinadora le haya activado en la matriz del Hub; esos permisos se guardan en la nube y se comprueban también en el servidor (no solo en pantalla), aplicándose en cualquier ordenador desde el que entre.
- **Controles en el servidor antes de mostrar o guardar datos:** todas las lecturas y guardados de horas, empresas, perfiles, tareas de calendario, servicios de hosting, Brain Chat, notificaciones y auditoría pasan primero por filtros del servidor que verifican quién está pidiendo la información y si tiene permiso real antes de tocar la base de datos.
- **Protección de contraseñas:** las contraseñas (incluidas las claves temporales de primer acceso) se almacenan únicamente en la bóveda protegida de la base de datos en producción y nunca se muestran ni se envían en las listas de usuarios.
