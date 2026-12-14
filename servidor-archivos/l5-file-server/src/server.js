// Nodo L5 - Servidor de archivos
// Almacena y sirve archivos binarios. Las cargas llegan desde el backend (L3);
// las descargas pueden llegar desde L3 o directamente desde NGINX (L1) por /files/.
const express = require('express');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0'; // escuchar en todas las interfaces, no solo en localhost
const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || path.join(__dirname, '..', 'storage'));
const TMP_DIR = path.join(STORAGE_DIR, '.tmp');
const API_KEY = process.env.FILES_API_KEY || '';
const MAX_FILE_SIZE_MB = Number(process.env.MAX_FILE_SIZE_MB) || 10;
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || 'http://192.168.10.11/files').replace(/\/+$/, '');

// Carpetas lógicas según el objeto del dominio al que pertenece el archivo
const FOLDERS = ['products', 'payments', 'users', 'messages', 'general'];

// Tipos permitidos -> extensión con la que se guarda (no se confía en el nombre original)
const MIME_TYPES = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

// storage_key = <carpeta>/<uuid><ext>
const KEY_NAME_RE = /^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

fs.mkdirSync(TMP_DIR, { recursive: true });
for (const folder of FOLDERS) fs.mkdirSync(path.join(STORAGE_DIR, folder), { recursive: true });

const app = express();
app.disable('x-powered-by');

function clientIp(req) {
  return (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

// Quién hace la solicitud: NGINX añade X-Real-IP; el backend usa axios/fetch de Node; el navegador, Mozilla
function originOf(req) {
  const ua = req.get('user-agent') || '';
  if (req.get('x-real-ip') || req.get('x-forwarded-for')) return 'NGINX (L1)';
  if (/axios|node|undici|got|nestjs/i.test(ua)) return 'Backend (L3)';
  if (/curl/i.test(ua)) return 'curl';
  if (/postman|insomnia/i.test(ua)) return 'Postman';
  if (/mozilla/i.test(ua)) return 'Navegador';
  return 'Otro';
}

// IP del contenedor en la red Docker (192.168.10.15 según docker-compose.yml)
function nodeIp() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) return a.address;
  }
  return '192.168.10.15';
}
const NODE_IP = nodeIp();

function storageWritable() {
  try {
    fs.accessSync(STORAGE_DIR, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

// Últimas solicitudes y contadores desde que arrancó el nodo, para el panel /panel
const RECENT_MAX = 60;
const recent = [];
const STARTED_AT = new Date();
const stats = { total: 0, uploads: 0, downloads: 0, deletes: 0, errors: 0, unauthorized: 0 };
const originStats = {}; // origen -> { count, last }
let requestSeq = 0;

function countRequest(e) {
  stats.total++;
  if (e.method === 'POST' && e.status === 201) stats.uploads++;
  else if ((e.method === 'GET' || e.method === 'HEAD') && e.url.startsWith('/files/') && e.status < 400) stats.downloads++;
  else if (e.method === 'DELETE' && e.status === 204) stats.deletes++;
  if (e.status >= 400) stats.errors++;
  if (e.status === 401) stats.unauthorized++;
  const o = (originStats[e.origin] ||= { count: 0, last: null });
  o.count++;
  o.last = e;
}

// Registro de cada solicitud con la IP de origen (útil como evidencia de conectividad)
app.use((req, res, next) => {
  const start = Date.now();
  if (req.path === '/health' && clientIp(req) === '127.0.0.1') return next(); // healthcheck interno de Docker
  if (/^\/panel(\/|$)/.test(req.path)) return next(); // el panel no se registra a sí mismo
  res.on('finish', () => {
    const entry = {
      id: ++requestSeq,
      time: new Date(),
      ip: clientIp(req),
      realIp: req.get('x-real-ip') || req.get('x-forwarded-for') || '',
      origin: originOf(req),
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      ms: Date.now() - start,
    };
    recent.unshift(entry);
    if (recent.length > RECENT_MAX) recent.pop();
    countRequest(entry);
    console.log(`[L5] ${entry.time.toISOString()} ${entry.ip} ${entry.method} ${entry.url} -> ${entry.status} (${entry.ms} ms) [${entry.origin}]`);
  });
  next();
});

// Operaciones de escritura: solo el backend (L3), que conoce la clave compartida
function requireApiKey(req, res, next) {
  if (!API_KEY) return next();
  const provided = req.get('x-api-key') || '';
  const ok = provided.length === API_KEY.length &&
    crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(API_KEY));
  if (!ok) return res.status(401).json({ error: 'API key inválida o ausente' });
  next();
}

// folder vacío = archivo en la raíz del almacenamiento (claves simples de POST /upload)
function resolveKey(folder, name) {
  if (!KEY_NAME_RE.test(name)) return null;
  if (folder === undefined) return path.join(STORAGE_DIR, name);
  if (!FOLDERS.includes(folder)) return null;
  return path.join(STORAGE_DIR, folder, name);
}

const upload = multer({
  dest: TMP_DIR,
  limits: { fileSize: MAX_FILE_SIZE_MB * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (MIME_TYPES[file.mimetype]) return cb(null, true);
    const err = new Error(`Tipo de archivo no permitido: ${file.mimetype}`);
    err.status = 415;
    cb(err);
  },
});

app.get('/', (req, res) => {
  res.json({
    node: 'L5',
    service: 'file-server',
    endpoints: ['GET /health', 'GET /panel', 'POST /upload', 'GET /files/:name', 'DELETE /files/:name', 'POST /files', 'GET /files/:folder/:name', 'DELETE /files/:folder/:name'],
  });
});

app.get('/health', (req, res) => {
  const writable = storageWritable();
  res.status(writable ? 200 : 503).json({
    status: writable ? 'ok' : 'error',
    node: 'L5',
    service: 'file-server',
    hostname: os.hostname(),
    storage_writable: writable,
    uptime_s: Math.round(process.uptime()),
    request_from: clientIp(req),
    timestamp: new Date().toISOString(),
  });
});

// Panel en vivo para mostrar las conexiones al nodo L5.
// /panel entrega la página (src/panel.html) y esta consulta /panel/data cada 3 s sin recargar.
async function listStoredFiles() {
  const files = [];
  for (const dir of ['', ...FOLDERS]) {
    let names = [];
    try { names = await fs.promises.readdir(path.join(STORAGE_DIR, dir)); } catch {}
    for (const name of names) {
      if (!KEY_NAME_RE.test(name)) continue;
      try {
        const st = await fs.promises.stat(path.join(STORAGE_DIR, dir, name));
        files.push({ key: dir ? `${dir}/${name}` : name, folder: dir, size: st.size, mtime: st.mtime });
      } catch {} // borrado entre readdir y stat
    }
  }
  return files.sort((a, b) => b.mtime - a.mtime);
}

app.get('/panel', (req, res) => {
  res.set('Cache-Control', 'no-store').sendFile(path.join(__dirname, 'panel.html'));
});

app.get('/panel/data', async (req, res, next) => {
  try {
    const files = await listStoredFiles();
    res.set('Cache-Control', 'no-store').json({
      now: new Date().toISOString(),
      node: {
        hostname: os.hostname(),
        ip: NODE_IP,
        port: PORT,
        started_at: STARTED_AT.toISOString(),
        api_key: Boolean(API_KEY),
        max_file_mb: MAX_FILE_SIZE_MB,
        storage_writable: storageWritable(),
      },
      stats,
      origins: originStats,
      recent,
      files: {
        total: files.length,
        bytes: files.reduce((sum, f) => sum + f.size, 0),
        latest: files.slice(0, 24),
      },
    });
  } catch (err) {
    next(err);
  }
});

// Miniaturas del panel: el mismo archivo que /files/..., pero sin registrarse como solicitud
app.get('/panel/thumb/:name', sendStored);
app.get('/panel/thumb/:folder/:name', sendStored);

// Carga en el formato acordado con L3: multipart/form-data, campo "file".
// Responde { storage_key: "<uuid>.png", url: "/files/<uuid>.png" }; NGINX (L1) enruta /files/ hacia L5.
app.post('/upload', requireApiKey, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Falta el campo "file"' });

    const name = crypto.randomUUID() + MIME_TYPES[req.file.mimetype];
    await fs.promises.rename(req.file.path, path.join(STORAGE_DIR, name));

    res.status(201).json({
      storage_key: name,
      url: `/files/${name}`,
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      size: req.file.size,
    });
  } catch (err) {
    next(err);
  }
});

// Carga: multipart/form-data con el campo "file"; carpeta opcional por ?folder= o campo "folder"
app.post('/files', requireApiKey, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Falta el campo "file"' });

    const folder = req.query.folder || req.body.folder || 'general';
    if (!FOLDERS.includes(folder)) {
      await fs.promises.rm(req.file.path, { force: true });
      return res.status(400).json({ error: `Carpeta no válida. Use: ${FOLDERS.join(', ')}` });
    }

    const name = crypto.randomUUID() + MIME_TYPES[req.file.mimetype];
    const storageKey = `${folder}/${name}`;
    await fs.promises.rename(req.file.path, path.join(STORAGE_DIR, folder, name));

    res.status(201).json({
      storage_key: storageKey,
      url: `${PUBLIC_BASE_URL}/${storageKey}`,
      original_name: req.file.originalname,
      mime_type: req.file.mimetype,
      size: req.file.size,
      stored_at: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

// Descarga (lectura pública, también accesible por L1 -> /files/)
function sendStored(req, res) {
  const filePath = resolveKey(req.params.folder, req.params.name);
  if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ error: 'Archivo no encontrado' });
  res.sendFile(filePath, { headers: { 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' } });
}
app.get('/files/:name', sendStored);
app.get('/files/:folder/:name', sendStored);

// Eliminación (solo L3)
async function deleteStored(req, res) {
  const filePath = resolveKey(req.params.folder, req.params.name);
  if (!filePath || !fs.existsSync(filePath)) return res.status(404).json({ error: 'Archivo no encontrado' });
  await fs.promises.unlink(filePath);
  res.status(204).end();
}
app.delete('/files/:name', requireApiKey, deleteStored);
app.delete('/files/:folder/:name', requireApiKey, deleteStored);

app.use((req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

app.use((err, req, res, next) => {
  if (req.file) fs.promises.rm(req.file.path, { force: true }).catch(() => {});
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: err.code === 'LIMIT_FILE_SIZE' ? `El archivo supera ${MAX_FILE_SIZE_MB} MB` : err.message });
  }
  console.error('[L5] Error:', err);
  res.status(err.status || 500).json({ error: err.status ? err.message : 'Error interno del servidor' });
});

app.listen(PORT, HOST, () => {
  console.log(`[L5] Servidor de archivos escuchando en http://${HOST}:${PORT}`);
  console.log(`[L5] Almacenamiento: ${STORAGE_DIR} | Máx: ${MAX_FILE_SIZE_MB} MB | API key: ${API_KEY ? 'activada' : 'DESACTIVADA'}`);
});
