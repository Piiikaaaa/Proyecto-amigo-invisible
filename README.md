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

El navegador **nunca** habla con Supabase: solo el backend, con la clave secreta. Por eso nadie puede ver quién regala a quién.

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

3. **Ojo con las URLs:** Render te las muestra al crear cada servicio. Si no coinciden con las que escribiste (el nombre ya estaba cogido), corrige `API_URL` y `CORS_ORIGINS` en *Environment* y **redespliega** (en el frontend es obligatorio redesplegar: la URL se incrusta al construir).
4. Abre la URL del frontend. Listo.

> Comprobación rápida: `https://TU-API.onrender.com/api/health` debe responder `{"status":"ok"}`.

### Cosas a tener en cuenta (planes gratuitos)

- **El backend gratuito de Render se duerme** tras un rato sin uso y la primera petición tarda (hasta ~1 minuto). El frontend muestra un aviso «Despertando al servidor…». Con un plan de pago no pasa.
- **Supabase pausa los proyectos gratuitos sin actividad** durante un tiempo. Si pasa, reactívalo desde su panel antes de usarlo (por ejemplo, a principios de diciembre). Comprueba los límites vigentes en la web de cada servicio.
- Los sorteos se borran solos a los **120 días** (`AMIGO_RETENTION_DAYS`).

---

## Desarrollo en local

Necesitas JDK 17+ y cualquier servidor de ficheros estáticos (Python sirve).

```sh
# Terminal 1: API (guarda en un fichero, sin Supabase)
cd backend && ./run.sh            # Windows: run.bat     → http://localhost:8080

# Terminal 2: frontend
cd frontend && python3 -m http.server 5173     → http://localhost:5173
```

`frontend/config.js` apunta por defecto a `http://localhost:8080`, y `run.sh` permite el origen `http://localhost:5173` por CORS.

Para probar contra tu Supabase real en local:

```sh
SUPABASE_URL=https://xxxx.supabase.co SUPABASE_SECRET_KEY=sb_secret_... ./run.sh
```

Tests del sorteo: `cd backend && ./test.sh`

Para ver cómo queda el build de producción: `cd frontend && API_URL=http://localhost:8080 sh build.sh` (genera `frontend/dist`).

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
| `CORS_ORIGINS` | – | Orígenes del frontend permitidos, separados por comas (`*` solo para pruebas) |
| `STORAGE` | auto | `supabase` o `file` (fichero, solo desarrollo) |
| `AMIGO_RETENTION_DAYS` | `120` | Días que se conserva un sorteo (`0` = siempre) |
| `TRUST_PROXY` | `false` | `true` en Render (para el límite de sorteos por IP) |

## API

| Método | Ruta | Descripción |
|---|---|---|
| `GET` | `/api/health` | Comprobación de salud (no toca la base de datos) |
| `GET` | `/api/keepalive` | Hace una consulta mínima a Supabase (200, o 503 si falla) |
| `POST` | `/api/games` | Crea un sorteo (`title, mode, participants, themes, budgetMin, budgetMax`) → `{id, adminToken}` |
| `GET` | `/api/games/{id}` | Datos públicos (nunca el reparto) |
| `POST` | `/api/games/{id}/draw` | `{participantId, token?}` → resultado (409 si ya abierto sin token válido) |
| `GET` | `/api/games/{id}/admin` | Estado para el organizador (cabecera `X-Admin-Token`) |
| `POST` | `/api/games/{id}/admin/allow-review` | `{participantId}` permite volver a ver (cabecera `X-Admin-Token`) |

## Enlaces

Los enlaces usan `#` (`https://tu-sitio/#/g/abc123`). Así funcionan en cualquier hosting estático sin reglas de reescritura, y el token del organizador nunca llega a los logs del servidor del frontend.

## Límites conocidos

- Quien conozca el enlace puede elegir el nombre de otra persona antes que ella; el organizador puede usar «Permitir ver de nuevo». Se puede añadir un PIN por participante si hace falta.
- Hay un límite de 20 sorteos por hora y por IP.
