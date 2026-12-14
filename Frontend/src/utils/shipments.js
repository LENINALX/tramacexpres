export const ECUADOR_PROVINCES = [
  'Azuay', 'Bolívar', 'Cañar', 'Carchi', 'Chimborazo', 'Cotopaxi',
  'El Oro', 'Esmeraldas', 'Galápagos', 'Guayas', 'Imbabura',
  'Loja', 'Los Ríos', 'Manabí', 'Morona Santiago', 'Napo',
  'Orellana', 'Pastaza', 'Pichincha', 'Santa Elena', 'Santo Domingo de los Tsáchilas',
  'Sucumbíos', 'Tungurahua', 'Zamora Chinchipe',
]

export const SHIPMENT_STAGES = [
  { id: 'received', label: 'Pedido recibido' },
  { id: 'preparing', label: 'Preparando en almacén' },
  { id: 'in_transit', label: 'En ruta provincial' },
  { id: 'out_for_delivery', label: 'En reparto local' },
  { id: 'delivered', label: 'Entregado' },
]

const KEY = 'shipment_tracking'

export function loadShipments() {
  try {
    const value = JSON.parse(localStorage.getItem(KEY))
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

export function saveShipment(orderId, data) {
  const shipments = loadShipments()
  shipments[String(orderId)] = {
    province: data.province,
    city: data.city?.trim() ?? '',
    address: data.address?.trim() ?? '',
    stage: data.stage ?? 'received',
    updatedAt: new Date().toISOString(),
  }
  localStorage.setItem(KEY, JSON.stringify(shipments))
  window.dispatchEvent(new CustomEvent('shipment:changed', {
    detail: { orderId: String(orderId), shipment: shipments[String(orderId)] },
  }))
  return shipments[String(orderId)]
}

export function shipmentStage(stageId) {
  const stage = SHIPMENT_STAGES.find((item) => item.id === stageId)
  return stage?.index ?? SHIPMENT_STAGES.findIndex((item) => item.id === stageId)
}
