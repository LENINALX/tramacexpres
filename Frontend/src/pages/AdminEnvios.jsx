import { useEffect, useState } from 'react'
import { ordersApi } from '../api'
import { errorMessage } from '../api/client'
import AdminTabs from '../components/AdminTabs'
import { ECUADOR_PROVINCES, loadShipments, saveShipment, SHIPMENT_STAGES } from '../utils/shipments'

export default function AdminEnvios() {
  const [orders, setOrders] = useState(null)
  const [shipments, setShipments] = useState(loadShipments)
  const [drafts, setDrafts] = useState({})
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    ordersApi.all()
      .then((items) => {
        setOrders(items)
        const stored = loadShipments()
        setShipments(stored)
        setDrafts(Object.fromEntries(
          items.map((order) => [
            String(order.id),
            stored[String(order.id)] ?? {
              province: '',
              city: '',
              address: '',
              stage: 'received',
            },
          ]),
        ))
      })
      .catch((err) => setError(errorMessage(err)))
  }, [])

  const updateDraft = (orderId, field, value) => {
    setDrafts((items) => ({
      ...items,
      [String(orderId)]: {
        ...(items[String(orderId)] ?? {}),
        [field]: value,
      },
    }))
  }

  const save = (orderId) => {
    const draft = drafts[String(orderId)]
    if (!draft?.province || !draft.city.trim() || !draft.address.trim()) {
      setError('Completa provincia, ciudad y dirección antes de guardar.')
      return
    }
    const updated = saveShipment(orderId, draft)
    setShipments((items) => ({ ...items, [String(orderId)]: updated }))
    setDrafts((items) => ({ ...items, [String(orderId)]: updated }))
    setError('')
    setNotice(`Pedido #${orderId} actualizado: ${draft.stage ? SHIPMENT_STAGES.find((stage) => stage.id === draft.stage)?.label : ''}`)
  }

  return (
    <div className="page">
      <div className="title">
        <h1>Administración</h1>
        <p className="muted">Actualización visual de envíos para las provincias del Ecuador</p>
      </div>
      <AdminTabs />
      {notice && <div className="alert alert-ok" role="status">{notice}</div>}
      {error && <div className="alert alert-error" role="alert">{error}</div>}

      {orders?.length === 0 && <section className="empty"><h2>No hay pedidos</h2></section>}

      {orders?.length > 0 && (
        <section className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Provincia</th>
                <th>Ciudad</th>
                <th>Dirección</th>
                <th>Estado del envío</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => {
                const tracking = drafts[String(order.id)] ?? shipments[String(order.id)] ?? {
                  province: '',
                  city: '',
                  address: '',
                  stage: 'received',
                }
                return (
                  <tr key={order.id}>
                    <td><strong>#{order.id}</strong></td>
                    <td>
                      <select className="select" value={tracking.province} onChange={(e) => updateDraft(order.id, 'province', e.target.value)}>
                        <option value="">Seleccionar</option>
                        {ECUADOR_PROVINCES.map((province) => <option key={province}>{province}</option>)}
                      </select>
                    </td>
                    <td><input className="table-input" value={tracking.city} onChange={(e) => updateDraft(order.id, 'city', e.target.value)} /></td>
                    <td><input className="table-input" value={tracking.address} onChange={(e) => updateDraft(order.id, 'address', e.target.value)} /></td>
                    <td>
                      <select className="select" value={tracking.stage} onChange={(e) => updateDraft(order.id, 'stage', e.target.value)}>
                        {SHIPMENT_STAGES.map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
                      </select>
                      <button type="button" className="btn btn-dark btn-sm" style={{ marginTop: 8 }} onClick={() => save(order.id)}>
                        Guardar envío
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  )
}
