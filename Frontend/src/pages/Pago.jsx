import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ordersApi, paymentsApi } from '../api'
import { errorMessage } from '../api/client'
import { IconCheck, IconShield } from '../components/Icons'
import { formatDate, formatPrice } from '../utils/files'
import { itemName, itemPrice, METHODS, orderItems, orderTotal } from '../utils/orders'
import { loadShipments } from '../utils/shipments'

const METHOD_MARKS = { card: 'TC', cash: '$', transfer: 'TR' }

export default function Pago() {
  const { orderId } = useParams()
  const location = useLocation()
  const routeOrder = location.state?.order ?? null
  const [page, setPage] = useState({ orderId: null, order: null, paid: null, error: '' })
  const [method, setMethod] = useState('card')
  const [acceptedOrder, setAcceptedOrder] = useState(null)
  const [confirmOrder, setConfirmOrder] = useState(null)
  const [saving, setSaving] = useState(false)
  const loading = page.orderId !== orderId
  const order = loading ? null : page.order
  const paid = loading ? null : page.paid
  const error = loading ? '' : page.error
  const accepted = acceptedOrder?.orderId === orderId && acceptedOrder.value
  const confirming = confirmOrder === orderId

  useEffect(() => {
    let active = true
    const suppliedOrder = routeOrder && String(routeOrder.id) === String(orderId) ? routeOrder : null

    Promise.all([
      suppliedOrder ? Promise.resolve(null) : ordersApi.mine(),
      paymentsApi.mine(),
    ])
      .then(([orders, payments]) => {
        if (!active) return
        const found = suppliedOrder ?? orders.find((item) => String(item.id) === String(orderId))
        if (!found) {
          setPage({
            orderId,
            order: null,
            paid: null,
            error: 'No encontramos ese pedido en tu cuenta.',
          })
          return
        }
        const payment = payments.find((item) => String(item.orderId ?? item.order?.id) === String(orderId))
        setPage({
          orderId,
          order: found,
          paid: payment ?? (found.status === 'paid' ? { status: 'paid' } : null),
          error: '',
        })
      })
      .catch((err) => active && setPage({
        orderId,
        order: suppliedOrder,
        paid: null,
        error: errorMessage(err),
      }))

    return () => {
      active = false
    }
  }, [orderId, routeOrder])

  const pagar = async (e) => {
    e.preventDefault()
    if (!accepted) return
    setSaving(true)
    try {
      const payment = await paymentsApi.create(Number(orderId), method)
      setPage((current) => current.orderId === orderId
        ? { ...current, paid: payment, error: '' }
        : current)
      setConfirmOrder(null)
    } catch (err) {
      setPage((current) => current.orderId === orderId
        ? { ...current, error: errorMessage(err) }
        : current)
    } finally {
      setSaving(false)
    }
  }

  const total = orderTotal(order)
  const shipment = loadShipments()[String(orderId)]
  const canceled = order?.status === 'cancelled'

  if (loading) {
    return (
      <div className="page payment-page">
        <p className="muted" role="status">Cargando los detalles de tu pedido…</p>
      </div>
    )
  }

  if (error && !order) {
    return (
      <div className="page payment-page">
        <section className="card payment-empty">
          <span className="payment-kicker">PAGO DEL PEDIDO</span>
          <h1>No pudimos abrir el pago</h1>
          <p className="muted">{error}</p>
          <Link to="/pedidos" className="btn btn-dark">Volver a mis pedidos</Link>
        </section>
      </div>
    )
  }

  if (paid) {
    const paymentMethod = paid.method ? METHODS[paid.method] : null
    return (
      <div className="page payment-page">
        <div className="payment-stepper" aria-label="Proceso de compra">
          <span className="complete"><IconCheck size={16} /> Pedido</span>
          <span className="complete"><IconCheck size={16} /> Pago</span>
          <span className="current">Confirmación</span>
        </div>
        <section className="card payment-receipt" role="status">
          <span className="payment-success-icon"><IconCheck size={30} /></span>
          <span className="payment-kicker">PAGO REGISTRADO</span>
          <h1>¡Gracias por tu compra!</h1>
          <p className="muted">Tu pago de demostración se registró correctamente.</p>
          <div className="receipt-details">
            <div><span>Pedido</span><strong>#{orderId}</strong></div>
            <div><span>Método</span><strong>{paymentMethod?.label ?? 'Pago registrado'}</strong></div>
            <div><span>Fecha</span><strong>{formatDate(paid.createdAt ?? order?.createdAt) || 'Hoy'}</strong></div>
            <div><span>Total</span><strong>{formatPrice(paid.amount ?? total)}</strong></div>
          </div>
          <div className="payment-demo-note">
            <IconShield size={18} />
            <span>Esta tienda usa pagos simulados para la demostración. No se realizó ningún cargo real.</span>
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <Link to="/pedidos" className="btn btn-dark">Ver mis pedidos</Link>
            <Link to="/seguimiento" className="btn btn-outline">Seguir envío</Link>
            <Link to="/" className="btn btn-outline">Seguir comprando</Link>
          </div>
        </section>
      </div>
    )
  }

  if (canceled) {
    return (
      <div className="page payment-page">
        <section className="card payment-empty">
          <span className="payment-kicker">PEDIDO CANCELADO</span>
          <h1>Este pedido no se puede pagar</h1>
          <p className="muted">El pedido #{orderId} está cancelado. Si necesitas ayuda, escríbenos.</p>
          <Link to="/mensajes" className="btn btn-dark">Contactar a la tienda</Link>
        </section>
      </div>
    )
  }

  return (
    <div className="page payment-page">
      <div className="payment-stepper" aria-label="Proceso de compra">
        <span className="complete"><IconCheck size={16} /> Pedido</span>
        <span className="current">Pago</span>
        <span>Confirmación</span>
      </div>

      <header className="payment-heading">
        <div>
          <span className="payment-kicker">PAGO SEGURO · DEMOSTRACIÓN</span>
          <h1>Completa tu compra</h1>
          <p className="muted">Elige cómo registrar el pago del pedido #{orderId}.</p>
        </div>
        <div className="payment-security"><IconShield size={19} /> Sin datos bancarios</div>
      </header>

      {error && (
        <div className="alert alert-error" role="alert">
          <strong>No se pudo registrar el pago</strong>
          {error}
        </div>
      )}

      <div className="payment-layout">
        <form className="card payment-form" onSubmit={pagar}>
          <div className="payment-section-heading">
            <span className="payment-section-number">1</span>
            <div>
              <h2>Selecciona un método</h2>
              <p className="muted">No te pediremos información de tarjeta o banco.</p>
            </div>
          </div>

          <fieldset className="methods">
            <legend className="sr-only">Método de pago</legend>
            {Object.entries(METHODS).map(([value, details]) => (
              <label key={value} className={`method payment-method ${method === value ? 'selected' : ''}`}>
                <input
                  type="radio"
                  name="method"
                  value={value}
                  checked={method === value}
                  onChange={() => setMethod(value)}
                />
                <span className="method-mark" aria-hidden="true">{METHOD_MARKS[value]}</span>
                <span className="payment-method-copy">
                  <strong>{details.label}</strong>
                  <span>{details.hint}</span>
                </span>
                <span className="payment-method-check" aria-hidden="true">{method === value ? '✓' : ''}</span>
              </label>
            ))}
          </fieldset>

          <div className="payment-demo-note">
            <IconShield size={18} />
            <span>Pago simulado: el sistema registra el método elegido, pero no procesa cobros reales. No ingreses datos de tarjeta.</span>
          </div>

          {confirming ? (
            <div className="payment-confirm">
              <h3>Confirma el pago</h3>
              <p>Registrarás <strong>{formatPrice(total)}</strong> para este pedido con <strong>{METHODS[method].label}</strong>.</p>
              <label className="payment-acknowledge">
                <input
                  type="checkbox"
                  checked={accepted}
                  onChange={(e) => setAcceptedOrder({ orderId, value: e.target.checked })}
                />
                Entiendo que es una demostración y no se realizará un cargo real.
              </label>
              <div className="row">
                <button className="btn btn-dark" disabled={saving || !accepted}>
                  {saving && <span className="spinner" aria-hidden="true" />}
                  {saving ? 'Registrando…' : `Confirmar ${formatPrice(total)}`}
                </button>
                <button type="button" className="btn btn-outline" onClick={() => setConfirmOrder(null)} disabled={saving}>
                  Volver
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-dark btn-block payment-continue"
              onClick={() => {
                setAcceptedOrder({ orderId, value: false })
                setConfirmOrder(orderId)
              }}
            >
              Continuar · {formatPrice(total)}
            </button>
          )}
        </form>

        <aside className="card payment-summary">
          <div className="payment-summary-top">
            <span className="payment-kicker">RESUMEN</span>
            <span className="payment-order-id">Pedido #{orderId}</span>
          </div>
          <h2>Tu pedido</h2>
          <div className="payment-items">
            {orderItems(order).map((item, index) => (
              <div key={`${item.productId ?? itemName(item)}-${index}`} className="payment-item">
                <span className="payment-item-quantity">{item.quantity ?? 1}</span>
                <span className="payment-item-name">{itemName(item)}</span>
                <strong>{formatPrice(itemPrice(item) * Number(item.quantity ?? 1))}</strong>
              </div>
            ))}
          </div>
          <div className="payment-total-line"><span>Subtotal</span><span>{formatPrice(total)}</span></div>
          <div className="payment-total-line"><span>Envío</span><span className="muted">Coordinado por la tienda</span></div>
          <div className="summary-total payment-grand-total">
            <span>Total a pagar</span>
            <strong>{formatPrice(total)}</strong>
          </div>
          {shipment && (
            <div className="payment-destination">
              <span className="payment-kicker">DESTINO DEL ENVÍO</span>
              <strong>{shipment.city ? `${shipment.city}, ` : ''}{shipment.province}</strong>
              {shipment.address && <span className="muted">{shipment.address}</span>}
            </div>
          )}
          <Link to="/carrito" className="payment-back-link">← Volver al carrito</Link>
        </aside>
      </div>
    </div>
  )
}
