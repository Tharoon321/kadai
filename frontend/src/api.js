// Every call to the Kadai backend lives here.
import { supabase } from './supabase'

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '')

export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

async function authHeader() {
  if (!supabase) return {}
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return token ? { Authorization: `Bearer ${token}` } : {}
}

// Turn a FastAPI error body into one sentence a person can read.
function errorMessage(status, body) {
  const detail = body?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    const fields = [...new Set(detail.map((d) => d.loc?.slice(1).join(' ')).filter(Boolean))]
    return fields.length ? `Please check: ${fields.join(', ')}.` : 'Some details are not valid.'
  }
  if (status === 401) return 'Please log in first.'
  if (status === 403) return "You don't have permission to do that."
  if (status === 404) return "We couldn't find that."
  return 'Something went wrong on our side. Please try again.'
}

async function request(path, { method = 'GET', body, params } = {}) {
  const url = new URL(API_URL + path)
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value)
  }
  const headers = await authHeader()
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let response
  try {
    response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError("Can't reach Kadai right now. Check your internet connection and try again.", 0)
  }
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new ApiError(errorMessage(response.status, data), response.status)
  return data
}

// ---------- account ----------
export const getMe = () => request('/me')

// ---------- market dashboard ----------
export const getInsights = () => request('/insights')

// ---------- search and stores ----------
export const searchProducts = ({ q, lat, lng, radiusKm = 5, sortBy = 'distance' }) =>
  request('/search', { params: { q, lat, lng, radius_km: radiusKm, sort_by: sortBy } })

export const getStore = (storeId) => request(`/stores/${storeId}`)
export const getStoreProducts = (storeId) => request(`/stores/${storeId}/products`)

// ---------- basket ----------
// items: [{ name, qty, unit? }]
export const compareBasket = ({ items, lat, lng, radiusKm = 5 }) =>
  request('/basket/compare', {
    method: 'POST',
    body: {
      items: items.map((item) => ({ product_name: item.name, qty: item.qty, unit: item.unit || null })),
      lat,
      lng,
      radius_km: radiusKm,
    },
  })

// The price a customer sees in an online app. Used in comparisons for 7 days.
export const addOnlinePrice = ({ platformId, name, unit, price }) =>
  request('/online/prices', { method: 'POST', body: { platform_id: platformId, name, unit, price } })

// ---------- orders ----------
// items: [{ productId, qty }]
export const placeOrder = ({ storeId, deliveryMode, items }) =>
  request('/orders', {
    method: 'POST',
    body: {
      store_id: storeId,
      delivery_mode: deliveryMode,
      items: items.map((item) => ({ product_id: item.productId, qty: item.qty })),
    },
  })

export const myOrders = () => request('/orders/mine')
export const getOrder = (orderId) => request(`/orders/${orderId}`)
export const changeOrderStatus = (orderId, status, pickupCode) =>
  request(`/orders/${orderId}/status`, {
    method: 'PUT',
    body: { status, ...(pickupCode ? { pickup_code: pickupCode } : {}) },
  })

// ---------- price reports ----------
export const fileComplaint = ({ productId, claimedPrice, photoUrl }) =>
  request('/complaints', {
    method: 'POST',
    body: { product_id: productId, claimed_price: claimedPrice, photo_url: photoUrl || null },
  })

export const myComplaints = () => request('/complaints/mine')

// ---------- notifications ----------
export const getNotifications = () => request('/notifications')
export const getUnreadCount = () => request('/notifications?limit=0').then((data) => data.unread)
// Tells the bell in the menu to count again.
export const NOTIFICATIONS_READ = 'kadai:notifications-read'
export async function markAllNotificationsRead() {
  await request('/notifications/read-all', { method: 'PUT' })
  window.dispatchEvent(new Event(NOTIFICATIONS_READ))
}

// ---------- shopkeeper ----------
// store: { name, phone, address, lat, lng, open_time, close_time }
export const myStores = () => request('/stores/mine')
export const createStore = (store) => request('/stores', { method: 'POST', body: store })
export const updateStore = (storeId, changes) => request(`/stores/${storeId}`, { method: 'PATCH', body: changes })
export const storeReports = (storeId) => request(`/stores/${storeId}/reports`)

export const parseListing = (text) => request('/products/parse', { method: 'POST', body: { text } })
// product: { name_raw, unit, price, quantity }
export const addProduct = (storeId, product) =>
  request(`/stores/${storeId}/products`, { method: 'POST', body: product })
export const updateProduct = (productId, changes) =>
  request(`/products/${productId}`, { method: 'PATCH', body: changes })
export const deleteProduct = (productId) => request(`/products/${productId}`, { method: 'DELETE' })

export const assignPartner = (orderId) => request(`/orders/${orderId}/assign-partner`, { method: 'POST' })

// ---------- admin ----------
export const adminComplaints = (status = 'pending') => request('/admin/complaints', { params: { status } })
export const decideComplaint = (complaintId, status) =>
  request(`/admin/complaints/${complaintId}`, { method: 'PUT', body: { status } })
// penalty: { complaint_id?, store_id?, type, fine_amount?, suspend_days? }
export const applyPenalty = (penalty) => request('/admin/penalties', { method: 'POST', body: penalty })
export const adminStores = (status = 'all') => request('/admin/stores', { params: { status } })
export const reinstateStore = (storeId) => request(`/admin/stores/${storeId}/reinstate`, { method: 'POST' })

// ---------- delivery partner ----------
export const deliveryMe = () => request('/delivery/me')
export const updateDeliveryMe = ({ isAvailable, lat, lng }) =>
  request('/delivery/me', { method: 'PUT', body: { is_available: isAvailable, lat, lng } })
export const deliveryJobs = () => request('/delivery/jobs')
