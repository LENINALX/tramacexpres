import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ordersApi } from '../api'
import { errorMessage } from '../api/client'
import { formatDate, formatPrice } from '../utils/files'
import { loadShipments, SHIPMENT_STAGES } from '../utils/shipments'
import { orderSummary, orderTotal } from '../utils/orders'

export default function Seguimiento() {
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState('')
  const [shipments, setShipments] = useState(loadShipments)

  useEffect(() => {
    let active = true
    ordersApi
      .mine()
      .then((items) => active && setOrders([...items].sort((a, b) => b.id - a.id)))
      .catch((err) => active && setError(errorMessage(err)))
    return () => active = false
  }, [])

  useEffect(() => {
    const refresh = () => setShipments(loadShipments())
    window.addEventListener('shipment:changed', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener('shipment:changed', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  return (
    <div className="page">
      <div className="title">
        <h1>Seguimiento de envíos</h1>
        <p className="muted">Consulta el avance de tus pedidos dentro de Ecuador.</p>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {!orders && !error && <p className="muted">Cargando pedidos…</p>}

      {orders?.length === 0 && (
        <section className="empty">
          <h2>Todavía no tienes envíos</h2>
          <Link to="/" className="btn btn-dark">Ir al catálogo</Link>
        </section>
      )}

      {orders?.map((order) => {
        const shipment = shipments[String(order.id)]
        const shipmentIndex = SHIPMENT_STAGES.findIndex((stage) => stage.id === shipment?.stage)
        const backendStage = order.status === 'paid' ? 1 : 0
        const stageIndex = shipmentIndex >= 0 ? shipmentIndex : backendStage
        const stage = SHIPMENT_STAGES[stageIndex]

        return (
          <article key={order.id} className="card" style={{ display: 'grid', gap: 18 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div>
                <strong style={{ fontSize: 20 }}>Pedido n.º {order.id}</strong>
                {order.createdAt && <span className="muted" style={{ display: 'block', fontSize: 14 }}>{formatDate(order.createdAt)}</span>}
              </div>
              <strong>{formatPrice(orderTotal(order))}</strong>
            </div>

            {shipment ? (
              <span className="muted">
                {shipment.city ? `${shipment.city}, ` : ''}{shipment.province}
                {shipment.address ? ` · ${shipment.address}` : ''}
              </span>
            ) : (
              <span className="muted">Destino pendiente de registrar</span>
            )}

            <div className="shipment-progress" aria-label={`Estado actual: ${stage.label}`}>
              {SHIPMENT_STAGES.map((item, index) => (
                <div key={item.id} className={`shipment-step ${index <= stageIndex ? 'active' : ''}`}>
                  <span className="shipment-dot">{index <= stageIndex ? '✓' : index + 1}</span>
                  <strong>{item.label}</strong>
                </div>
              ))}
            </div>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="tag tag-ok">
                <span className="dot" />
                {stage.label}
              </span>
              <span className="muted" style={{ fontSize: 14 }}>{orderSummary(order).names}</span>
            </div>
          </article>
        )
      })}
    </div>
  )
}
