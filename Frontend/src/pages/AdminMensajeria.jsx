import { useCallback, useEffect, useState } from 'react'
import { messagingApi } from '../api'
import { errorMessage } from '../api/client'
import AdminTabs from '../components/AdminTabs'

export default function AdminMensajeria() {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      setStatus(await messagingApi.status())
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const label = (value) => (value === 'up' ? 'Disponible' : value === 'down' ? 'No disponible' : 'Sin datos')
  const tag = (value) => value === 'up' ? 'tag-ok' : value === 'down' ? 'tag-err' : ''

  return (
    <div className="page">
      <div className="title">
        <h1>Administración</h1>
        <p className="muted">Estado de RabbitMQ y del registro transactional outbox</p>
      </div>
      <AdminTabs />
      <div className="page-head">
        <h2 style={{ fontSize: 22 }}>Mensajería asíncrona</h2>
        <button className="btn btn-dark" onClick={load} disabled={loading}>
          {loading ? 'Consultando…' : 'Actualizar estado'}
        </button>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      {status && (
        <section className="nodes" aria-label="Estado de mensajería">
          <div className="node">
            <span className="node-tag">RABBITMQ</span>
            <strong>Broker de mensajes</strong>
            <span className={`tag ${tag(status.rabbitmq)}`}>
              <span className="dot" />
              {label(status.rabbitmq)}
            </span>
          </div>
          <div className="node">
            <span className="node-tag">OUTBOX</span>
            <strong>{status.outbox?.pendientesDePublicar ?? 0} pendientes</strong>
            <span className="muted">{status.outbox?.total ?? 0} eventos totales</span>
          </div>
          <div className="node">
            <span className="node-tag">COLAS</span>
            {status.colas ? (
              Object.entries(status.colas).map(([name, count]) => (
                <div className="summary-row" key={name}>
                  <span>{name}</span>
                  <strong>{count}</strong>
                </div>
              ))
            ) : (
              <span className="muted">Sin datos de colas</span>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
