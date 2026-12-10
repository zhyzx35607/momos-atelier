const apiBase = String(import.meta.env.VITE_COMMISSION_APPROVALS_API_URL || '').replace(/\/$/, '')

export const sharedProofGalleriesEnabled = Boolean(apiBase)
export const SHARED_PROOF_GALLERY_MAX_REQUEST_BYTES = 20 * 1024 * 1024

async function request(path, options = {}) {
  if (!sharedProofGalleriesEnabled) throw new Error('共享委托服务尚未配置。')
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error || `校稿画廊请求失败（${response.status}）`)
  }
  return response.json()
}

export async function createSharedProofGallery(gallery) {
  const result = await request('/api/proof-galleries', { method: 'POST', body: JSON.stringify(gallery) })
  return { ...result.gallery, editorKey: result.editorKey }
}

export async function fetchSharedProofGallery(token) {
  return (await request(`/api/proof-galleries/${encodeURIComponent(token)}`)).gallery
}

export async function fetchSharedProofGalleryFeedback(token) {
  return (await request(`/api/proof-galleries/${encodeURIComponent(token)}/feedback`)).feedback
}

export async function updateSharedProofGallery(token, gallery, editorKey) {
  const result = await request(`/api/proof-galleries/${encodeURIComponent(token)}`, {
    method: 'PUT',
    headers: { 'X-Proof-Gallery-Editor-Key': editorKey },
    body: JSON.stringify(gallery),
  })
  return result.gallery
}

export async function submitSharedProofGalleryFeedback(token, artworkId, status) {
  return (await request(`/api/proof-galleries/${encodeURIComponent(token)}/feedback`, {
    method: 'POST',
    body: JSON.stringify({ artworkId, status }),
  })).gallery
}
