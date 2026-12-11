const apiBase = String(import.meta.env.VITE_COMMISSION_APPROVALS_API_URL || '').replace(/\/$/, '')

export const sharedDeliveryGalleryEnabled = Boolean(apiBase)
export const SHARED_DELIVERY_MAX_REQUEST_BYTES = 20 * 1024 * 1024

async function request(path, options = {}) {
  if (!sharedDeliveryGalleryEnabled) throw new Error('共享交付画廊服务尚未配置。')
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error || `交付画廊请求失败（${response.status}）`)
  }
  return response.json()
}

export async function createSharedDelivery(gallery) {
  const result = await request('/api/deliveries', { method: 'POST', body: JSON.stringify(gallery) })
  return { ...result.delivery, editorKey: result.editorKey }
}

export async function fetchSharedDelivery(token) {
  return (await request(`/api/deliveries/${encodeURIComponent(token)}`)).delivery
}

export async function fetchSharedDeliveryFeedback(token) {
  const result = await request(`/api/deliveries/${encodeURIComponent(token)}/feedback`)
  return result.feedback
}

export async function updateSharedDelivery(token, gallery, editorKey) {
  return (await request(`/api/deliveries/${encodeURIComponent(token)}`, {
    method: 'PUT',
    headers: { 'X-Delivery-Editor-Key': editorKey },
    body: JSON.stringify(gallery),
  })).delivery
}

export async function submitSharedDeliveryFeedback(token, decision, feedback = '') {
  return (await request(`/api/deliveries/${encodeURIComponent(token)}/feedback`, {
    method: 'POST',
    body: JSON.stringify({ decision, feedback }),
  })).delivery
}
