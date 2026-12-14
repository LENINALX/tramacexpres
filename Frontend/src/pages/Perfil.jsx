import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { authApi } from '../api'
import { errorMessage } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { formatDate } from '../utils/files'

export default function Perfil() {
  const { user } = useAuth()
  const [profile, setProfile] = useState(user)
  const [error, setError] = useState('')

  useEffect(() => {
    authApi
      .me()
      .then(setProfile)
      .catch((err) => setError(errorMessage(err)))
  }, [])

  if (!profile) return null

  return (
    <div className="page page-narrow">
      <div className="title">
        <h1>Mi perfil</h1>
        <p className="muted">Información de tu sesión actual</p>
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <section className="card" style={{ display: 'grid', gap: 16 }}>
        <div>
          <span className="field-label">Nombre</span>
          <strong style={{ display: 'block', fontSize: 20 }}>{profile.name}</strong>
        </div>
        <div>
          <span className="field-label">Correo</span>
          <strong style={{ display: 'block' }}>{profile.email}</strong>
        </div>
        <div>
          <span className="field-label">Rol</span>
          <span className={`tag ${profile.role === 'admin' ? 'tag-rose' : ''}`}>{profile.role}</span>
        </div>
        {profile.createdAt && (
          <div>
            <span className="field-label">Registrado</span>
            <span>{formatDate(profile.createdAt)}</span>
          </div>
        )}
      </section>
      <div className="row">
        <Link to="/pedidos" className="btn btn-dark">Mis pedidos</Link>
        <Link to="/mensajes" className="btn btn-outline">Mis mensajes</Link>
      </div>
    </div>
  )
}
