# Proyecto Integración – E-commerce en arquitectura de 5 nodos

Rama **`feature/servidor-archivos-l5`**: implementación del **Nodo L5 – Servidor de archivos**.

L5 guarda y sirve los archivos binarios de la tienda: fotos de productos, comprobantes de pago y adjuntos de mensajes. El backend (L3) sube y borra archivos, y NGINX (L1) los entrega al navegador. Todo el trabajo de esta rama está en [`servidor-archivos/`](servidor-archivos/).

## L5 dentro de la arquitectura

| Nodo | Componente | Relación con L5 |
|---|---|---|
| L1 | NGINX / balanceador | Entrega los archivos al navegador con `GET /files/...` |
| L2 | Frontend React/Vite | No se conecta a L5; muestra las imágenes que entrega L1 |
| L3 | Backend NestJS | Sube, consulta y borra archivos (con clave `x-api-key`) |
| L4 | PostgreSQL | Guarda los metadatos de cada archivo (schema `storage`) |
| **L5** | **Servidor de archivos: Node.js + Express + Multer en Docker** | **Este nodo**: `192.168.10.15:8080` |

```
Navegador ──► L1 NGINX ──┬──► L3 Backend (/api) ──┬──► L4 PostgreSQL (metadatos)
                         │                        └──► L5 Archivos (subir / borrar)
                         └──► L5 Archivos (/files, descarga)
```

L5 solo guarda el archivo. El nombre original, el tamaño y a qué producto o pago pertenece los registra L3 en L4.

## Inicio rápido

Requisito: Docker con Docker Compose v2 (Docker Desktop en Windows).

```bash
cd servidor-archivos
cp .env.example .env              # cambiar FILES_API_KEY: la misma clave la usa L3
docker compose up -d --build
curl http://localhost:8080/health # debe responder {"status":"ok","node":"L5",...}
```

- Panel en vivo con las últimas conexiones y los archivos guardados: <http://localhost:8080/panel>
- Para levantar también los contenedores que simulan L1 (`l1-sim`, `.11`) y L3 (`l3-sim`, `.13`) y tomar las evidencias: `docker compose --profile pruebas up -d --build`
- Para detener: `docker compose --profile pruebas down` (los archivos se conservan en el volumen `l5_storage`)

## API resumida

| Método | Ruta | Requiere `x-api-key` | Uso |
|---|---|---|---|
| GET | `/health` | No | Estado del nodo e IP de quien consulta |
| GET | `/panel` | No | Panel de conexiones (se actualiza cada 3 s) |
| POST | `/upload` | Sí | Subir un archivo (formato acordado con L3) |
| GET | `/files/<archivo>` | No | Descargar un archivo |
| DELETE | `/files/<archivo>` | Sí | Borrar un archivo |

También acepta carpetas (`products`, `payments`, `users`, `messages`, `general`) con `POST /files?folder=<carpeta>` y `GET`/`DELETE /files/<carpeta>/<archivo>`.
Tipos permitidos: JPG, PNG, WEBP y PDF, hasta 10 MB. La tabla completa, con respuestas y códigos de error, está en [servidor-archivos/README.md](servidor-archivos/README.md#api).

## Contenido de la rama

| Ruta (dentro de `servidor-archivos/`) | Qué contiene |
|---|---|
| [`README.md`](servidor-archivos/README.md) | Documentación completa del nodo: API, evidencias y qué pasa si L5 falla |
| [`l5-file-server/`](servidor-archivos/l5-file-server/) | Código del servidor ([`src/server.js`](servidor-archivos/l5-file-server/src/server.js)) y su `Dockerfile` |
| [`docker-compose.yml`](servidor-archivos/docker-compose.yml) | L5 en la red `red_nodos` (`192.168.10.0/24`) y los simuladores del perfil `pruebas` |
| [`.env.example`](servidor-archivos/.env.example) | Variables: clave compartida, tamaño máximo, URL pública y puerto |
| [`docs/contrato-L3-L5.md`](servidor-archivos/docs/contrato-L3-L5.md) | Contrato con el backend: `POST /upload`, flujo de carga y ejemplo en NestJS |
| [`docs/nginx-L1-files.conf`](servidor-archivos/docs/nginx-L1-files.conf) | Bloque de NGINX para que L1 enrute `/files/` hacia L5 (solo lectura) |
| [`docs/db/`](servidor-archivos/docs/db/) | Scripts SQL del schema `storage` para L4 y su [diagrama entidad-relación](servidor-archivos/docs/db/erd-storage.png) |
| [`docs/img/diagrama-fisico-L5.png`](servidor-archivos/docs/img/diagrama-fisico-L5.png) | Diagrama físico del nodo |
| [`evidencias-l5.ps1`](servidor-archivos/evidencias-l5.ps1) | Script que muestra cada evidencia de la práctica en su propia pantalla |
| [`Informe_Nodo_L5.docx`](servidor-archivos/Informe_Nodo_L5.docx) | Informe del nodo con las capturas explicadas |
| [`Documento_detallado_arquitectura_5_nodos.docx`](servidor-archivos/Documento_detallado_arquitectura_5_nodos.docx) | Documento de arquitectura de los 5 nodos |
