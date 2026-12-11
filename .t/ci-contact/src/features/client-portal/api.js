const apiBase = String(import.meta.env.VITE_COMMISSION_APPROVALS_API_URL || '').replace(/\/$/, '')
const EDITOR_KEYS_STORAGE_KEY = 'momo-client-portal-editor-keys-v1'

export const sharedClientPortalsEnabled = Boolean(apiBase)

function readEditorKeys() {
  try {
    const parsed = JSON.parse(localStorage.getItem(EDITOR_KEYS_STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function getEditorKey(briefId) {
  return String(readEditorKeys()[briefId] || '')
}

function saveEditorKey(briefId, editorKey) {
  const editorKeys = readEditorKeys()
  editorKeys[briefId] = editorKey
  localStorage.setItem(EDITOR_KEYS_STORAGE_KEY, JSON.stringify(editorKeys))
}

async function request(path, options = {}) {
  if (!sharedClientPortalsEnabled) throw new Error('委托阶段共享服务尚未配置。')
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    const error = new Error(result.error || `委托阶段请求失败（${response.status}）`)
    error.status = response.status
    throw error
  }
  return response.json()
}

function createEditorKey() {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function createSharedClientPortal(portal, editorKey) {
  const result = await request('/api/client-portals', {
    method: 'POST',
    headers: { 'X-Client-Portal-Editor-Key': editorKey },
    body: JSON.stringify(portal),
  })
  return result.portal
}

export async function fetchSharedClientPortal(briefId) {
  const result = await request(`/api/client-portals/${encodeURIComponent(briefId)}`)
  return result.portal
}

export async function updateSharedClientPortal(briefId, portal, editorKey) {
  const result = await request(`/api/client-portals/${encodeURIComponent(briefId)}`, {
    method: 'PUT',
    headers: { 'X-Client-Portal-Editor-Key': editorKey },
    body: JSON.stringify(portal),
  })
  return result.portal
}

export async function saveSharedClientPortal(portal) {
  let editorKey = getEditorKey(portal.briefId)
  if (!editorKey) {
    editorKey = createEditorKey()
    saveEditorKey(portal.briefId, editorKey)
    return createSharedClientPortal(portal, editorKey)
  }
  try {
    return await updateSharedClientPortal(portal.briefId, portal, editorKey)
  } catch (error) {
    if (error.status !== 404) throw error
    return createSharedClientPortal(portal, editorKey)
  }
}
