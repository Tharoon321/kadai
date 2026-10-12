// Display helpers only. All money and distance maths happens in the backend.

export const rupees = (value) =>
  `₹${Number(value).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

export const km = (value) => `${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 1 })} km`

export const words = (value) => (value || '').replaceAll('_', ' ')

// "07:00:00" -> "7:00 AM"
export function clock(time) {
  if (!time) return ''
  const [h, m] = time.split(':').map(Number)
  const suffix = h < 12 ? 'AM' : 'PM'
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`
}

export const dateTime = (iso) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })

export const MODE_LABELS = {
  pickup: 'Self pickup',
  store_delivery: 'Shop delivers',
  app_delivery: 'Kadai delivery partner',
}

// Status steps per delivery mode (same as backend/app/services/orders.py).
export const FLOWS = {
  pickup: ['placed', 'confirmed', 'packed', 'picked_up'],
  store_delivery: ['placed', 'confirmed', 'packed', 'out_for_delivery', 'delivered'],
  app_delivery: ['placed', 'confirmed', 'packed', 'picked_up', 'out_for_delivery', 'delivered'],
}

export const STEP_LABELS = {
  placed: 'Order placed',
  confirmed: 'Shop confirmed',
  packed: 'Packed',
  picked_up: 'Picked up',
  out_for_delivery: 'On the way',
  delivered: 'Delivered',
}

export const isFinished = (order) =>
  order.status === 'cancelled' || order.status === FLOWS[order.delivery_mode].at(-1)
