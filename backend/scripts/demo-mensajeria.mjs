#!/usr/bin/env node
/**
 * Script de demostración de la práctica de mensajería asíncrona.
 * Funciona en Windows, Linux y Mac (Node 20+). No modifica el código del backend.
 *
 *   node scripts/demo-mensajeria.mjs pedidos 5      → crea 5 pedidos y mide cuánto tarda la API
 *   node scripts/demo-mensajeria.mjs notificaciones → lista las notificaciones del cliente demo
 *   node scripts/demo-mensajeria.mjs estado         → estado de RabbitMQ, outbox y colas
 *   node scripts/demo-mensajeria.mjs duplicado      → publica el MISMO mensaje 2 veces (idempotencia)
 *
 * Variables opcionales:  API_URL (por defecto http://localhost:3001/api)
 *                        RABBITMQ_URL (por defecto amqp://guest:guest@localhost:5672)
 */
const API = process.env.API_URL ?? 'http://localhost:3001/api';
const AMQP = process.env.RABBITMQ_URL ?? 'amqp://guest:guest@localhost:5672';
const ADMIN = { email: 'admin@tienda.com', password: 'Admin123!' };
const DEMO = { name: 'Cliente Demo', email: 'demo@tienda.com', password: '123456' };

async function http(method, path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}

async function loginAdmin() {
  return (await http('POST', '/auth/login', null, ADMIN)).access_token;
}
async function loginDemo() {
  try {
    return await http('POST', '/auth/login', null, { email: DEMO.email, password: DEMO.password });
  } catch {
    return http('POST', '/auth/register', null, DEMO);
  }
}
async function ensureProduct(adminToken) {
  const list = await http('GET', '/catalog/products');
  const items = Array.isArray(list) ? list : (list.items ?? []);
  const withStock = items.find((p) => p.stock > 5);
  if (withStock) return withStock.id;
  const p = await http('POST', '/products', adminToken, {
    name: 'Producto demo', description: 'Para la práctica', price: 10, stock: 1000,
  });
  return p.id;
}

const commands = {
  async pedidos(n = '3') {
    const admin = await loginAdmin();
    const { access_token: token } = await loginDemo();
    const productId = await ensureProduct(admin);
    for (let i = 1; i <= Number(n); i++) {
      const t0 = performance.now();
      const order = await http('POST', '/orders', token, { items: [{ productId, quantity: 1 }] });
      console.log(`Pedido #${order.id} creado en ${(performance.now() - t0).toFixed(0)} ms (la notificación llega después, de forma asíncrona)`);
    }
  },

  async notificaciones() {
    const { access_token: token } = await loginDemo();
    const list = await http('GET', '/notifications', token);
    console.log(`El cliente demo tiene ${list.length} notificaciones:`);
    for (const x of list.slice(0, 15)) console.log(`  #${x.id}  ${x.message}`);
  },

  async estado() {
    const admin = await loginAdmin();
    console.log(JSON.stringify(await http('GET', '/messaging/status', admin), null, 2));
  },

  async duplicado() {
    const { connect } = await import('amqplib');
    const { access_token: token, user } = await loginDemo();
    const orderId = 9000 + Math.floor(Math.random() * 999); // número de pedido inventado, para identificar el mensaje
    const messageId = crypto.randomUUID();
    const conn = await connect(AMQP);
    const ch = await conn.createConfirmChannel();
    const payload = Buffer.from(JSON.stringify({ orderId, userId: user.id, total: 1 }));
    for (let i = 1; i <= 2; i++) {
      await new Promise((ok, fail) =>
        ch.publish('ecommerce.events', 'order.created', payload,
          { persistent: true, messageId, contentType: 'application/json' },
          (e) => (e ? fail(e) : ok())));
      console.log(`Publicado el mensaje ${messageId} (envío ${i} de 2)`);
    }
    await ch.close(); await conn.close();
    await new Promise((r) => setTimeout(r, 3000));
    const list = await http('GET', '/notifications', token);
    const created = list.filter((n) => n.message.includes(`#${orderId} `)).length;
    console.log(`Notificaciones del pedido #${orderId}: ${created} (esperado: 1, aunque el mensaje llegó 2 veces)`);
  },
};

const [cmd, ...args] = process.argv.slice(2);
if (!commands[cmd]) {
  console.log('Uso: node scripts/demo-mensajeria.mjs <pedidos [n] | notificaciones | estado | duplicado>');
  process.exit(1);
}
await commands[cmd](...args).catch((e) => { console.error('ERROR:', e.message); process.exit(1); });
