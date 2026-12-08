# Práctica individual: intercambio semántico de pedidos

**Estudiante:** ______________________________  
**Curso / paralelo:** 8.º nivel / A  
**Fecha:** ______________________________  
**Módulo individual:** `src/orders` y `src/orders/orders-contract.e2e-spec.ts`

> Adaptación técnica: el backend del proyecto está implementado en NestJS con TypeScript y TypeORM, no en Laravel. Se conserva el propósito de la guía usando el contrato HTTP/JSON real del backend. NestJS responde `400 Bad Request` para errores del `ValidationPipe`; `422` corresponde al ejemplo de Laravel, no a la configuración actual del proyecto.

## 1. Proceso y actores

- **Proceso:** crear un pedido de productos en la tienda.
- **Actores:** cliente web o aplicación móvil, API NestJS y servicio de pedidos conectado a PostgreSQL.
- **Endpoint:** `POST /api/orders`.
- **Autenticación:** encabezado `Authorization: Bearer <token>` obtenido desde `POST /api/auth/login`.
- **Éxito:** `201 Created`. El servicio calcula el total con los precios vigentes, descuenta el inventario dentro de una transacción y devuelve el pedido.
- **Errores:** `400 Bad Request` por campos inválidos o stock insuficiente, `401 Unauthorized` si falta o no es válido el token, `404 Not Found` si no existe un producto.

## 2. Contrato de solicitud

`Content-Type: application/json`

```json
{
  "items": [
    {
      "productId": 14,
      "quantity": 2
    }
  ]
}
```

| Campo | Tipo JSON | Obligatorio | Significado |
|---|---|---:|---|
| `items` | arreglo de objetos | Sí, mínimo 1 elemento | Productos incluidos en el pedido. |
| `items[].productId` | entero | Sí | Identificador de un producto existente. |
| `items[].quantity` | entero | Sí, mínimo 1 | Unidades solicitadas de ese producto. |

El usuario no envía `userId`, precio, total, estado ni fecha: el usuario se obtiene del token y los demás valores los calcula o asigna el servidor. El `ValidationPipe` transforma los datos compatibles, rechaza propiedades desconocidas y valida cada elemento anidado.

## 3. Contrato de respuesta

Ejemplo representativo de `201 Created` (los identificadores, precios y fecha dependen de la base de datos):

```json
{
  "id": 501,
  "userId": 25,
  "status": "pending",
  "total": 71,
  "items": [
    {
      "id": 801,
      "productId": 14,
      "productName": "Teclado de prueba",
      "unitPrice": 35.5,
      "quantity": 2
    }
  ],
  "createdAt": "2026-11-15T12:00:00.000Z"
}
```

| Campo | Tipo JSON | Presencia | Significado |
|---|---|---|---|
| `id` | entero | Siempre | Identificador del pedido creado. |
| `userId` | entero | Siempre | Usuario autenticado propietario del pedido. |
| `status` | string | Siempre | Estado inicial; normalmente `pending`. |
| `total` | número | Siempre | Importe calculado por el backend. |
| `items` | arreglo | Siempre | Detalle de productos del pedido. |
| `items[].productId` | entero | Siempre | Identificador del producto comprado. |
| `items[].productName` | string | Siempre | Nombre guardado como detalle de compra. |
| `items[].unitPrice` | número | Siempre | Precio unitario usado al crear el pedido. |
| `items[].quantity` | entero | Siempre | Unidades compradas. |
| `createdAt` | string ISO 8601 | Siempre | Fecha y hora de creación con zona horaria. |

## 4. Serialización y deserialización

El cliente serializa su objeto de pedido como JSON UTF-8 y lo envía con `Content-Type: application/json`. NestJS/Express deserializa el cuerpo; `ValidationPipe` transforma y valida los campos contra `CreateOrderDto` y `OrderItemDto`. Solo después el controlador entrega el DTO validado al `OrdersService`. El servicio guarda el pedido y responde con el objeto de pedido, que NestJS serializa como JSON para que web y móvil puedan interpretarlo con el mismo contrato.

Ante errores de validación, la respuesta usa la estructura de NestJS, por ejemplo:

```json
{
  "message": ["items.0.quantity must be an integer number"],
  "error": "Bad Request",
  "statusCode": 400
}
```

## 5. Comprobación del contrato

### Pruebas automatizadas

Desde `backend/`, ejecutar:

```powershell
npm run test:e2e -- src/orders/orders-contract.e2e-spec.ts
```

La prueba HTTP usa un `OrdersService` simulado y autenticación de prueba. Así comprueba el endpoint, la validación y la serialización sin escribir pedidos ni cambiar el inventario de la base real.

| Caso | Entrada | Resultado comprobado |
|---|---|---|
| P1 | `items` con `productId: 14` y `quantity: 2` | `201`, respuesta JSON con datos del pedido; el controlador llama al servicio con el usuario autenticado. |
| P2 | Falta `quantity` | `400`, detalle de validación; el servicio no se ejecuta. |
| P3 | `quantity` es el texto `"muchos"` | `400`, detalle de tipo; el servicio no se ejecuta. |

### Prueba manual con Postman

1. Inicia el backend y PostgreSQL según `backend/README.md`.
2. Inicia sesión con un usuario de desarrollo y usa el `access_token` devuelto como Bearer token. No incluyas contraseñas ni tokens reales en capturas o en la entrega.
3. Para P1, asegúrate de que exista un producto con stock disponible y sustituye `14` por su ID. Envía el JSON de solicitud a `http://localhost:3001/api/orders`; registra status y respuesta.
4. Para P2, elimina `quantity`; para P3, usa `"quantity": "muchos"`. En ambos casos registra el status y el JSON de error.
5. Para los casos inválidos, confirma que no se creó un pedido ni cambió el inventario. No uses un payload válido más de una vez si no deseas crear varios pedidos.

### Evidencias que debe adjuntar el estudiante

Guarda tres capturas de Postman con datos ficticios: P1 (`201`), P2 (`400`) y P3 (`400`). El test automatizado acredita el contrato HTTP/validación local, pero no sustituye esas capturas ni la prueba manual contra la base de datos.

## 6. Flujo de información

```text
Cliente web / móvil
        | JSON + Bearer token
        v
POST /api/orders (Controller + DTO)
        | DTO validado
        v
OrdersService -> transacción TypeORM -> PostgreSQL
        | pedido calculado
        v
Respuesta JSON 201 -> Cliente web / móvil
```

## 7. Interpretaciones evitadas por el contrato

Sin esta definición, un cliente podría enviar `userId` aunque debe derivarse del token, tratar `quantity` como texto, asumir que puede decidir el precio o interpretar `createdAt` como una fecha local. También podría esperar `422` por seguir el ejemplo Laravel, aunque este backend comunica la validación incorrecta con `400`.

## 8. Reflexión individual

- **¿Qué problema de integración resolví?** Definí un formato compartido para que web y móvil envíen productos y cantidades, y reciban los mismos nombres, tipos y significados.
- **¿Qué decisión técnica tomé y por qué?** Reutilicé el DTO y endpoint de pedidos existentes en NestJS, sin añadir campos que el servidor no acepta; documenté el `400` real de NestJS en vez de prometer el `422` de Laravel.
- **¿Cómo verifiqué que funciona?** Ejecuté pruebas HTTP automatizadas para una respuesta correcta y dos entradas inválidas; además, las pruebas manuales de Postman permiten verificar el flujo conectado a PostgreSQL.
