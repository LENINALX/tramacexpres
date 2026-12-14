# Cómo se configuró el backend de Tramacexpres

El nodo L3 ejecuta una API REST con NestJS y TypeScript. En desarrollo se puede usar una sola instancia con PostgreSQL y RabbitMQ en Docker. En la arquitectura de cinco nodos, NGINX (L1) reparte las peticiones de `/api/` entre dos procesos de la misma aplicación. Ambos consultan PostgreSQL (L4) y pueden enviar imágenes al servidor de archivos (L5).

## 1. Preparar el entorno local

Con Node.js 24.15 o superior y Docker Desktop en ejecución, abre PowerShell en la raíz del repositorio.

```powershell
Set-Location backend
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm run db:up
docker compose ps
```

`npm ci` instala las versiones de `package-lock.json`. El script `db:up` ejecuta `docker compose up -d` y levanta los dos servicios definidos en [docker-compose.yml](docker-compose.yml). NestJS se ejecuta en el equipo anfitrión.

| Servicio | Dirección desde el equipo | Uso |
| --- | --- | --- |
| PostgreSQL 17 | `localhost:5434` | Docker redirige las conexiones al puerto 5432 del contenedor. |
| RabbitMQ | `localhost:5672` | La API publica y consume eventos mediante AMQP. |
| Panel de RabbitMQ | `http://localhost:15672` | Permite consultar las colas y los mensajes. |

Revisa el archivo `.env` antes del primer arranque. Usa [la plantilla](.env.example) como referencia y conserva el archivo con tus credenciales fuera de Git. Sustituye `JWT_SECRET` y `ADMIN_PASSWORD` por valores propios.

## 2. Qué ocurre al iniciar la aplicación

1. [AppModule](src/app.module.ts) carga las variables de entorno mediante `ConfigModule` y configura TypeORM. Para la base local, usa `DB_HOST=localhost`, `DB_PORT=5434` y `DB_NAME=ecommerce_dev`. Los valores de `DB_USER` y `DB_PASSWORD` deben coincidir con los de PostgreSQL.
2. Con `DB_SYNC=true`, TypeORM sincroniza las tablas con las entidades registradas. Después, [UsersService](src/users/users.service.ts) crea el administrador si aún no existe el correo de `ADMIN_EMAIL`. Cambiar `ADMIN_PASSWORD` en el archivo no modifica una cuenta existente.
3. [El archivo de arranque](src/main.ts) configura el prefijo `/api`, habilita CORS y activa la validación global. Las solicitudes con campos adicionales en los DTO validados se rechazan. Swagger queda disponible en `/api/docs`.
4. Con `FILES_MODE=local`, NestJS crea la carpeta indicada en `UPLOADS_DIR` y sirve su contenido en `/files/`, fuera del prefijo de la API.

Desde la carpeta `backend`, inicia la API con `npm run start:dev`. En otra terminal, comprueba el resultado.

```powershell
Invoke-RestMethod http://localhost:3001/api/health
```

Con la plantilla local se espera obtener `instance=backend-1`, `status=ok`, `database=up` y `files=up`. Si falla la conexión a PostgreSQL, revisa el puerto publicado y consulta `docker compose logs postgres` desde la carpeta del backend.

## 3. Verificar la mensajería

El [módulo de mensajería](src/messaging/) usa `RABBITMQ_URL` para conectarse al broker. Con los valores de la plantilla, el publicador consulta cada dos segundos los eventos pendientes en PostgreSQL (`OUTBOX_POLL_MS=2000`). Los consumidores procesan eventos para notificaciones y auditoría. Mantén `SIMULATE_CONSUMER_FAILURE=false` durante el uso normal.

El [control de salud](src/health/health.controller.ts) comprueba PostgreSQL y archivos. Para verificar RabbitMQ, abre [Swagger](http://localhost:3001/api/docs), inicia sesión como administrador y usa **Authorize** con el token JWT. Ejecuta `GET /api/messaging/status` y comprueba que `rabbitmq` devuelva `up`. El campo `outbox.pendientesDePublicar` indica cuántos eventos quedan por publicar.

## 4. Ejecutar dos instancias y conectar los nodos

Detén la instancia de desarrollo con **Ctrl+C** para liberar el puerto 3001. Desde `backend`, ejecuta `npm run start:instancias`. El [script](package.json) compila una vez y arranca dos procesos.

| Instancia | Puerto | Sincronización de tablas |
| --- | --- | --- |
| `backend-1` | 3001 | Usa el valor de `DB_SYNC` del entorno. |
| `backend-2` | 3002 | Fuerza `DB_SYNC=false` para evitar cambios simultáneos. |

Ambas instancias deben compartir la base de datos y el mismo `JWT_SECRET` para que un token emitido por una sea válido en la otra. Para probar con los demás nodos, ajusta el entorno antes de iniciar los procesos.

- **L4.** Configura `DB_HOST` con la dirección de PostgreSQL, `DB_PORT` con su puerto real (normalmente 5432) y las credenciales de esa base. Si el esquema ya está preparado, usa `DB_SYNC=false` para evitar cambios automáticos.
- **L5.** Selecciona `FILES_MODE=remote`, configura `FILES_URL` y confirma las rutas de subida y de salud en `FILES_UPLOAD_PATH` y `FILES_HEALTH_PATH`.
- **L1.** Configura NGINX para conservar el prefijo `/api/` al reenviar solicitudes a L3 en los puertos 3001 y 3002. En modo remoto, dirige `/files/` a L5.

Comprueba primero cada proceso desde L3.

```powershell
foreach ($puerto in 3001, 3002) {
    Invoke-RestMethod "http://localhost:$puerto/api/health" |
        Select-Object instance, port, status, database, files
}
```

Después, consulta varias veces `http://<IP-de-L1>/api/health`. Si aparecen ambos nombres en `instance` o en la cabecera `X-Backend-Instance`, las solicitudes están llegando a los dos procesos.

Para cerrar el entorno local, detén NestJS con **Ctrl+C** y ejecuta `npm run db:down`. Docker Compose conserva los datos en los volúmenes `pgdata` y `rabbitdata`.
