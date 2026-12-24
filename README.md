# 🎄 Amigo Invisible

Web para organizar el amigo invisible de Navidad, en tres piezas independientes:

| Pieza | Tecnología | Dónde vive |
|---|---|---|
| `frontend/` | HTML + CSS + JavaScript puro (sin build de framework) | Render **Static Site** |
| `backend/` | Java 17+ **sin dependencias** (solo el JDK) | Render **Web Service** (Docker) |
| `supabase/` | Postgres (tablas + seguridad RLS) | **Supabase** |

```
Navegador ──► Static Site (Render) ──(fetch)──► API Java (Render) ──(REST + clave secreta)──► Supabase
```

Los datos del sorteo (y el reparto) solo los toca el backend, con la clave secreta: el navegador **nunca** lee ni escribe las tablas. La única parte que el navegador sí comparte con Supabase es el **inicio de sesión** (Supabase Auth), con la clave *publicable*, que es pública por diseño.

## Cuentas y panel de administración

- **Organizadores:** necesitan cuenta (correo + contraseña, o Google) para crear sorteos y ver «Mis sorteos» (editar, eliminar). Los **participantes no necesitan cuenta**: entran con el enlace.
- **Administrador:** una única cuenta, la del correo indicado en `ADMIN_EMAIL`. Ve todos los sorteos activos en `#/admin`, puede editarlos, eliminarlos y **ver quién regala a quién** (oculto por defecto hasta pulsar «Mostrar a quién le toca»). Para ser administrador el correo debe estar **confirmado**.
- **Qué se puede editar** (organizador y administrador): título, gasto mínimo/máximo, corregir el texto de los temas y corregir nombres. No se pueden añadir ni quitar personas ni temas, y **el reparto nunca cambia**, así nadie pierde su resultado.
- Los sorteos creados antes de existir las cuentas siguen funcionando con su enlace de organizador; solo el administrador los ve en el panel.

### Configurar las cuentas (una vez)

1. **Supabase → SQL Editor:** ejecuta de nuevo `supabase/schema.sql` (añade las columnas `owner_id` y `owner_email`; no borra nada).
2. **Supabase → Authentication → Providers → Email:** activado, y deja activada la opción **Confirm email**. (Sin ella, cualquiera podría registrarse con el correo del administrador; el backend además exige correo confirmado.)
3. **Supabase → Authentication → URL Configuration:** *Site URL* = la URL del frontend (`https://tu-frontend.onrender.com`) y, en *Redirect URLs*, esa misma URL (y `http://localhost:5173` si pruebas en local).
4. **Google:** en [Google Cloud Console](https://console.cloud.google.com/) → *APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth* → tipo **Aplicación web**. En *URI de redireccionamiento autorizados* pega la *Callback URL* que te muestra Supabase en *Authentication → Providers → Google* (`https://xxxx.supabase.co/auth/v1/callback`). Copia el *Client ID* y el *Client secret* a esa misma pantalla de Supabase y activa el proveedor.
5. **Correos:** el servidor de correo por defecto de Supabase es solo para pruebas (muy limitado y, normalmente, solo envía a miembros de tu proyecto). Para que los usuarios reales reciban el correo de confirmación configura un SMTP propio en *Authentication → SMTP Settings* (Brevo, Resend, etc.). Google no necesita correos.
6. **Render:** añade las variables nuevas (tabla de abajo) y **redespliega** backend y frontend.

## Temas por época del año

La web cambia de aspecto según la fecha (colores, guirnalda de arriba, partículas, emojis y tipografía):

| Tema | Cuándo es el predeterminado |
|---|---|
| 🎄 Navidad | 1 dic – 6 ene (y de 7 ene a 19 mar, que es invierno) |
| 🌸 Primavera | 20 mar – 20 jun |
| ☀️ Verano | 21 jun – 22 sep |
| 🍂 Otoño | 23 sep – 14 oct y 3 nov – 30 nov |
| 🎃 Halloween | 15 oct – 2 nov |

Cualquiera puede elegir otro con el botón 🎨 de la barra superior (o volver a «Automático»). La elección se recuerda en ese navegador. Todo está en `frontend/js/theme.js` (fechas, textos, emojis) y en los bloques `[data-theme=…]` de `frontend/css/styles.css` (colores).

## Perfil y foto

Desde el menú de la cuenta → **Mi perfil** se puede cambiar el nombre y subir o quitar la foto. La foto se recorta en cuadrado y se reduce a 256 px en el navegador, y se guarda en Supabase Storage (bucket público `avatars`, una carpeta por usuario, máx. 512 KB). **Hay que ejecutar de nuevo `supabase/schema.sql`** (SQL Editor) para crear el bucket y sus políticas: cada persona solo puede subir, cambiar o borrar su propia foto. Con Google se usa la foto de Google hasta que se suba otra.

Desde **Mi perfil** también se puede **cambiar el correo** y la **contraseña** (ambos piden la contraseña actual). El cambio de correo no se aplica hasta abrir el enlace que llega al correo nuevo. No se puede cambiar el correo de la cuenta de **administrador** ni el de las cuentas que entran con Google (que sí pueden crear una contraseña). Plantilla de correo para ese cambio: `supabase/emails/cambiar-correo.html` (Supabase → Authentication → Emails → *Change email address*).

## Los dos modos

| Modo | Qué pide el organizador | Qué ve cada participante |
|---|---|---|
| **Clásico** | Nombre, participantes y gasto mínimo/máximo (opcional) | A quién regala + el rango de gasto |
| **Con tema de regalo** | Lo anterior + uno o varios temas | A quién regala + el tema + el rango de gasto |

Con varios temas se reparten de forma equilibrada y aleatoria. El gasto se muestra como «Entre 10 € y 20 €», «Hasta 20 €» o «Desde 10 €».

### Por qué nunca se repite un nombre

El reparto se calcula **una sola vez, al crear el sorteo**, como una permutación sin puntos fijos (*derangement*) con `SecureRandom`: nadie se toca a sí mismo, cada persona regala a una y recibe de una, y la última persona nunca se queda sin opciones. Además, abrir un regalo es una operación **atómica** en la base de datos (`UPDATE … WHERE token IS NULL`): si dos dispositivos abren el mismo nombre a la vez, solo uno lo consigue.

---

## Despliegue paso a paso

### 1. Supabase (base de datos)

1. Crea un proyecto en <https://supabase.com>.
2. **SQL Editor → New query**, pega el contenido de [`supabase/schema.sql`](supabase/schema.sql) y pulsa **Run**.
3. **Project Settings → API Keys**: copia la **Project URL** (`https://xxxx.supabase.co`) y crea/copia una **secret key** (`sb_secret_…`). *No uses la publishable.*

### 2. Sube el proyecto a GitHub

Sube esta carpeta tal cual (con `render.yaml` en la raíz) a un repositorio.

### 3. Render con el Blueprint

1. Render → **New → Blueprint** → elige el repositorio. Crea dos servicios: `amigo-invisible-api` y `amigo-invisible`.
2. Te pide los valores. Rellénalos así:

| Variable | Servicio | Valor |
|---|---|---|
| `SUPABASE_URL` | api | `https://xxxx.supabase.co` |
| `SUPABASE_SECRET_KEY` | api | tu `sb_secret_…` |
| `API_URL` | frontend | URL pública del backend, p. ej. `https://amigo-invisible-api.onrender.com` |
| `CORS_ORIGINS` | api | URL pública del frontend, p. ej. `https://amigo-invisible.onrender.com` |
| `SUPABASE_PUBLISHABLE_KEY` | api **y** frontend | tu `sb_publishable_…` (Supabase → Settings → API Keys). Es pública |
| `ADMIN_EMAIL` | api | tu correo: esa cuenta es la administradora |
| `SUPABASE_URL` | frontend | la misma URL de Supabase (también en el frontend, para el inicio de sesión) |

3. **Ojo con las URLs:** Render te las muestra al crear cada servicio. Si no coinciden con las que escribiste (el nombre ya estaba cogido), corrige `API_URL` y `CORS_ORIGINS` en *Environment* y **redespliega** (en el frontend es obligatorio redesplegar: la URL se incrusta al construir).
4. Abre la URL del frontend. Listo.

> Comprobación rápida: `https://TU-API.onrender.com/api/health` debe responder `{"status":"ok"}`.

### Cosas a tener en cuenta (planes gratuitos)

- **El backend gratuito de Render se duerme** tras un rato sin uso y la primera petición tarda (hasta ~1 minuto). El frontend muestra un aviso «Despertando al servidor…». Con un plan de pago no pasa.
- **Supabase pausa los proyectos gratuitos sin actividad** durante un tiempo. Si pasa, reactívalo desde su panel antes de usarlo (por ejemplo, a principios de diciembre). Comprueba los límites vigentes en la web de cada servicio.
- Los sorteos se borran solos a los **120 días** (`AMIGO_RETENTION_DAYS`).

---

## Desarrollo en local

Necesitas JDK 17+, cualquier servidor de ficheros estáticos (Python sirve) y, para crear sorteos, **un proyecto de Supabase** (las cuentas viven en Supabase Auth; sin él no hay inicio de sesión).

```sh
# Terminal 1: API contra tu Supabase
cd backend
export SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SECRET_KEY=sb_secret_... \
       SUPABASE_PUBLISHABLE_KEY=sb_publishable_... ADMIN_EMAIL=tu@correo.com
./run.sh                          # Windows: run.bat     → http://localhost:8080

# Terminal 2: frontend (edita antes frontend/config.js: pon AMIGO_SUPABASE_URL y AMIGO_SUPABASE_KEY)
cd frontend && python3 -m http.server 5173     → http://localhost:5173
```

`frontend/config.js` apunta por defecto a `http://localhost:8080`, y `run.sh` permite el origen `http://localhost:5173` por CORS. Añade `http://localhost:5173` a *Redirect URLs* en Supabase (Authentication → URL Configuration) para que Google y los correos puedan volver a tu máquina.

Tests (sorteo, cuentas, permisos y panel de administración): `cd backend && ./test.sh`

Para ver cómo queda el build de producción: `cd frontend && API_URL=http://localhost:8080 SUPABASE_URL=https://xxxx.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_... sh build.sh` (genera `frontend/dist`).

## Mantenerlo despierto (planes gratuitos)

- **Supabase** pausa los proyectos gratuitos tras un periodo sin actividad. La tarea de GitHub `.github/workflows/keepalive.yml` llama cada 2 días a `/api/keepalive`, que hace una consulta mínima a la base de datos.
  Configuración (una vez): GitHub → *Settings → Secrets and variables → Actions → Variables → New repository variable* → nombre `API_URL`, valor la URL del backend (`https://TU-API.onrender.com`). Puedes probarla a mano desde la pestaña *Actions → Keepalive → Run workflow*.
- **Render** duerme el backend gratuito tras unos 15 minutos sin visitas. Para evitarlo, crea un monitor gratuito en [UptimeRobot](https://uptimerobot.com) (tipo *HTTP(s)*) con la URL `https://TU-API.onrender.com/api/health` y un intervalo de 10 minutos o menos.
- Aviso: GitHub desactiva las tareas programadas de un repositorio público si pasan 60 días sin actividad en él. Si ocurre, se reactivan desde la pestaña *Actions*. Comprueba también las condiciones vigentes de los planes gratuitos de Render y Supabase.

## Configuración del backend (variables de entorno)

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `8080` | Render lo define solo |
| `SUPABASE_URL` | – | Activa el almacenamiento en Supabase |
| `SUPABASE_SECRET_KEY` | – | Clave secreta. Solo en el backend |
| `SUPABASE_PUBLISHABLE_KEY` | clave secreta | Clave publicable, para validar las sesiones de usuario |
| `ADMIN_EMAIL` | – | Correo(s) del administrador (separados por comas). Sin él, nadie entra al panel |
| `AUTH` | auto | `supabase`, o `dev` (solo pruebas locales: el token es `dev:correo`) |
| `CORS_ORIGINS` | – | Orígenes del frontend permitidos, separados por comas (`*` solo para pruebas) |
| `STORAGE` | auto | `supabase` o `file` (fichero, solo desarrollo) |
| `AMIGO_RETENTION_DAYS` | `120` | Días que se conserva un sorteo (`0` = siempre) |
| `TRUST_PROXY` | `false` | `true` en Render (para el límite de sorteos por IP) |

## API

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/health` | Comprobación de salud (no toca la base de datos) |
| `GET` | `/api/keepalive` | Hace una consulta mínima a Supabase (200, o 503 si falla) |
| `GET` | `/api/me` | 🔑 Mi cuenta y si soy administrador |
| `GET` | `/api/my/games` | 🔑 Mis sorteos |
| `POST` | `/api/games` | 🔑 Crea un sorteo (`title, mode, participants, themes, budgetMin, budgetMax`) → `{id, adminToken}` |
| `PATCH` | `/api/games/{id}` | 🔑 Edita título, gasto, temas (solo renombrar) y nombres (`names: {id: nuevo}`). Propietario o administrador |
| `DELETE` | `/api/games/{id}` | 🔑 Elimina el sorteo. Propietario o administrador |
| `GET` | `/api/admin/games` | 🛡️ Todos los sorteos |
| `GET` | `/api/admin/games/{id}` | 🛡️ Detalle con el reparto |
| `GET` | `/api/games/{id}` | Datos públicos (nunca el reparto) |
| `POST` | `/api/games/{id}/draw` | `{participantId, token?}` → resultado (409 si ya abierto sin token válido) |
| `GET` | `/api/games/{id}/admin` | Estado para el organizador (cabecera `X-Admin-Token`) |
| `POST` | `/api/games/{id}/admin/allow-review` | `{participantId}` permite volver a ver (cabecera `X-Admin-Token`) |

🔑 = cabecera `Authorization: Bearer <token de sesión de Supabase>`; 🛡️ = además solo el administrador. El backend valida cada token preguntando a Supabase Auth (`/auth/v1/user`) y lo recuerda 60 s.

## Enlaces

Los enlaces usan `#` (`https://tu-sitio/#/g/abc123`). Así funcionan en cualquier hosting estático sin reglas de reescritura, y el token del organizador nunca llega a los logs del servidor del frontend.

## Límites conocidos

- Quien conozca el enlace puede elegir el nombre de otra persona antes que ella; el organizador puede usar «Permitir ver de nuevo». Se puede añadir un PIN por participante si hace falta.
- Hay un límite de 20 sorteos por hora y por cuenta.
- El administrador puede ver quién regala a quién (por eso el panel lo oculta hasta pedirlo). Los participantes no ven ningún aviso al respecto.
- Si cambias el correo de la cuenta administradora en Supabase, actualiza `ADMIN_EMAIL`.
