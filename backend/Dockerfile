# syntax=docker/dockerfile:1
# =============================================================================
#  Backend L3 (NestJS) - Proyecto Integración · E-commerce en 5 nodos
# =============================================================================
#
#  IMAGEN BASE ........... node:24-alpine  (Node.js 24 sobre Alpine Linux)
#  DEPENDENCIAS .......... npm ci  (versiones exactas de package-lock.json)
#                          - etapa "build": todas, para compilar TypeScript
#                          - etapa "deps":  solo producción (--omit=dev)
#  COMANDO DE ARRANQUE ... node dist/main.js
#  PUERTO ................ 3001/TCP dentro del contenedor (variable PORT).
#                          Cada instancia se publica en un puerto distinto
#                          del host: backend-1 -> 3001, backend-2 -> 3002.
#
#  VARIABLES DE ENTORNO (se pasan con -e o --env-file en "docker run")
#  ---------------------------------------------------------------------------
#  Obligatorias:
#    DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME   conexión a PostgreSQL (L4)
#    JWT_SECRET            secreto de los tokens; IGUAL en todas las instancias
#  Por instancia:
#    INSTANCE_NAME         backend-1 / backend-2 (sale en /api/health y en
#                          el header X-Backend-Instance)
#    DB_SYNC               true solo en UNA instancia: crea tablas y el admin
#  Opcionales (tienen valor por defecto):
#    PORT=3001  JWT_EXPIRES_SECONDS=86400  ADMIN_EMAIL  ADMIN_PASSWORD
#    FILES_MODE=local|remote  UPLOADS_DIR=uploads  FILES_URL  FILES_UPLOAD_PATH
#    RABBITMQ_URL  OUTBOX_POLL_MS  MQ_MAX_RETRIES  MQ_RETRY_DELAY_MS
#  Las contraseñas NO se guardan en la imagen: se entregan al ejecutarla.
#
#  Construir:  docker build -t tramacexpres-backend:1.0 ./backend
#  Desde el repositorio (sin clonar):
#    docker build -t tramacexpres-backend:1.0 \
#      https://github.com/LENINALX/tramacexpres.git#feature/contenerizacion-backend:backend
#  Instrucciones completas para dos instancias: backend/DOCKER.md
# =============================================================================

# ---------- Etapa 1: compilar TypeScript -> dist/ ----------
FROM node:24-alpine AS build
WORKDIR /app
# Primero solo los manifiestos: Docker reutiliza esta capa si no cambian las dependencias.
COPY package.json package-lock.json ./
RUN npm ci
COPY nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

# ---------- Etapa 2: dependencias de producción ----------
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---------- Etapa 3: imagen final (solo lo necesario para ejecutar) ----------
FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3001 \
    INSTANCE_NAME=backend-1 \
    DB_PORT=5432 \
    DB_SYNC=false \
    FILES_MODE=local \
    UPLOADS_DIR=uploads
WORKDIR /app
# package.json es necesario en ejecución: declara "type": "module" (ESM).
COPY --chown=node:node package.json ./
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
RUN mkdir -p uploads && chown node:node uploads
# Se ejecuta con el usuario sin privilegios que trae la imagen oficial de Node.
USER node
EXPOSE 3001
# Docker marca el contenedor como "healthy" cuando la API responde.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" > /dev/null || exit 1
CMD ["node", "dist/main.js"]
