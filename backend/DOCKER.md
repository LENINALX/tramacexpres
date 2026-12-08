# Backend L3 en contenedores (Docker)

Cómo construir la imagen del backend NestJS **desde el repositorio**, ejecutar **dos instancias** y probar el **mismo endpoint** en ambas.

- Imagen base: `node:24-alpine`
- Dependencias: `npm ci` (todas para compilar; solo producción, `--omit=dev`, en la imagen final)
- Comando de arranque: `node dist/main.js`
- Puerto del contenedor: `3001/TCP` · en el host: **3001** (backend-1) y **3002** (backend-2)
- Archivos: [`Dockerfile`](Dockerfile) y [`.dockerignore`](.dockerignore)

## 1. Requisitos

- Docker Desktop (Windows/macOS) o Docker Engine 24+ (Linux), encendido.
- Puertos 3001 y 3002 libres en el equipo.
- Los comandos están escritos para **PowerShell**. En Linux/macOS (bash) cambia el acento grave `` ` `` del final de línea por `\` y `curl.exe` por `curl`.

## 2. Variables de entorno

| Variable | ¿Obligatoria? | Valor por defecto | Para qué sirve |
|---|---|---|---|
| `DB_HOST` | Sí | `localhost` | Host de PostgreSQL (L4). En la red de Docker: `tramacexpres-db`. |
| `DB_PORT` | No | `5432` | Puerto de PostgreSQL. |
| `DB_USER` | Sí | `postgres` | Usuario de PostgreSQL. |
| `DB_PASSWORD` | Sí | *(vacío)* | Contraseña de PostgreSQL. |
| `DB_NAME` | Sí | `ecommerce_dev` | Nombre de la base de datos. |
| `JWT_SECRET` | Sí | `cambia-este-secreto` | Secreto de los tokens. **Debe ser el mismo en las dos instancias.** |
| `INSTANCE_NAME` | Por instancia | `backend-1` | Nombre que devuelve `/api/health` y el header `X-Backend-Instance`. |
| `DB_SYNC` | Por instancia | `false` | `true` solo en **una** instancia: crea las tablas y el usuario admin. |
| `PORT` | No | `3001` | Puerto en el que escucha la API dentro del contenedor. |
| `JWT_EXPIRES_SECONDS` | No | `86400` | Duración del token (segundos). |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | No | `admin@tienda.com` / `Admin123!` | Administrador inicial (lo crea la instancia con `DB_SYNC=true`). |
| `FILES_MODE` | No | `local` | `local` = imágenes en `/app/uploads` · `remote` = se envían a L5. |
| `UPLOADS_DIR` | No | `uploads` | Carpeta de imágenes en modo `local`. |
| `FILES_URL`, `FILES_UPLOAD_PATH`, `FILES_HEALTH_PATH` | Solo si `FILES_MODE=remote` | `http://192.168.10.15`, `/upload`, `/` | Servidor de archivos (L5). |
| `RABBITMQ_URL` | No | `amqp://guest:guest@localhost:5672` | Broker de mensajería. Si no está, la API funciona igual y reintenta cada 5 s. |
| `OUTBOX_POLL_MS`, `MQ_MAX_RETRIES`, `MQ_RETRY_DELAY_MS` | No | `2000`, `3`, `1000` | Ajustes de la mensajería asíncrona. |

Las contraseñas **no** están dentro de la imagen: se pasan con `-e` al ejecutar `docker run`.

## 3. Puertos

| Contenedor | Puerto interno | Puerto publicado en el host | URL de prueba |
|---|---|---|---|
| `tramacexpres-backend-1` | 3001 | 3001 | `http://localhost:3001/api/health` |
| `tramacexpres-backend-2` | 3001 | 3002 | `http://localhost:3002/api/health` |
| `tramacexpres-db` (PostgreSQL) | 5432 | — (solo red interna) | — |
| `tramacexpres-mq` (RabbitMQ) | 5672 | — (solo red interna) | — |

Ambas instancias usan **la misma imagen y el mismo puerto interno**; solo cambian el nombre de la instancia y el puerto publicado en el host.

## 4. Paso a paso

### 4.1 Construir la imagen desde el repositorio

```powershell
docker build -t tramacexpres-backend:1.0 "https://github.com/LENINALX/tramacexpres.git#feature/contenerizacion-backend:backend"
```

Docker descarga la rama `feature/contenerizacion-backend` y usa la carpeta `backend` como contexto. No hace falta clonar.
Alternativa con el repositorio clonado: `docker build -t tramacexpres-backend:1.0 ./backend`

### 4.2 Red y servicios de apoyo (PostgreSQL y RabbitMQ)

```powershell
docker network create tramacexpres-net

docker run -d --name tramacexpres-db --network tramacexpres-net `
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres123 -e POSTGRES_DB=ecommerce `
  postgres:17-alpine

docker run -d --name tramacexpres-mq --network tramacexpres-net `
  -e RABBITMQ_DEFAULT_USER=tramac -e RABBITMQ_DEFAULT_PASS=tramac123 `
  rabbitmq:3-alpine
```

Espera unos 10 segundos a que PostgreSQL acepte conexiones: `docker exec tramacexpres-db pg_isready -U postgres` debe decir `accepting connections`.

### 4.3 Instancia 1 (crea las tablas y el admin)

```powershell
docker run -d --name tramacexpres-backend-1 --network tramacexpres-net -p 3001:3001 `
  -e INSTANCE_NAME=backend-1 -e DB_SYNC=true `
  -e DB_HOST=tramacexpres-db -e DB_PORT=5432 -e DB_USER=postgres -e DB_PASSWORD=postgres123 -e DB_NAME=ecommerce `
  -e JWT_SECRET=tramacexpres-secreto-compartido `
  -e RABBITMQ_URL=amqp://tramac:tramac123@tramacexpres-mq:5672 `
  tramacexpres-backend:1.0
```

### 4.4 Instancia 2 (misma imagen, otro nombre y otro puerto del host)

```powershell
docker run -d --name tramacexpres-backend-2 --network tramacexpres-net -p 3002:3001 `
  -e INSTANCE_NAME=backend-2 -e DB_SYNC=false `
  -e DB_HOST=tramacexpres-db -e DB_PORT=5432 -e DB_USER=postgres -e DB_PASSWORD=postgres123 -e DB_NAME=ecommerce `
  -e JWT_SECRET=tramacexpres-secreto-compartido `
  -e RABBITMQ_URL=amqp://tramac:tramac123@tramacexpres-mq:5672 `
  tramacexpres-backend:1.0
```

Comprueba que las dos están `healthy` (tarda unos 20 s):

```powershell
docker ps --filter "name=tramacexpres-backend" --format "table {{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}"
```

### 4.5 Probar el mismo endpoint en ambas instancias

```powershell
curl.exe -i http://localhost:3001/api/health
curl.exe -i http://localhost:3002/api/health
```

Resultado esperado: `HTTP/1.1 200 OK` en las dos, con `"status":"ok"`, `"database":"up"` y `"instance"` igual a `backend-1` o `backend-2`. El header `X-Backend-Instance` y el campo `host` (ID del contenedor) muestran qué contenedor respondió.

### 4.6 Prueba adicional: token de una instancia aceptado por la otra

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:3001/api/auth/login `
  -ContentType "application/json" -Body '{"email":"admin@tienda.com","password":"Admin123!"}'
Invoke-RestMethod -Uri http://localhost:3002/api/auth/me -Headers @{ Authorization = "Bearer $($login.access_token)" }
```

El login se hace en **backend-1** y el perfil se consulta en **backend-2**: funciona porque comparten la base de datos y el `JWT_SECRET`. Por eso NGINX (L1) puede repartir las peticiones entre las dos sin que el usuario pierda la sesión.

### 4.7 Apagar y limpiar

```powershell
docker rm -f tramacexpres-backend-1 tramacexpres-backend-2 tramacexpres-mq tramacexpres-db
docker network rm tramacexpres-net
```

## 5. Respuestas obtenidas

*(Se completa con la salida real de la prueba.)*
