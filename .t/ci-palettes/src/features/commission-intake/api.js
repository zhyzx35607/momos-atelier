const apiBase = String(import.meta.env.VITE_COMMISSION_APPROVALS_API_URL || '').replace(/\/$/, '')

export function isIntakeApiConfigured() {
  return Boolean(apiBase)
}

async function request(path, options = {}) {
  if (!isIntakeApiConfigured()) throw new Error('需求表共享服务尚未配置。')
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error || `需求表请求失败（${response.status}）`)
  }
  return response.json()
}

export async function createIntake({ briefId, clientName, artworkType, questions }) {
  if (!isIntakeApiConfigured()) throw new Error('需求表共享服务尚未配置，无法生成客户填写页面。')
  return request('/api/intakes', {
    method: 'POST',
    body: JSON.stringify({ briefId, clientName, artworkType, questions }),
  })
}

export async function getIntake(token, { owner = false, editorKey = '' } = {}) {
  const path = `/api/intakes/${encodeURIComponent(token)}${owner ? '/owner' : ''}`
  return request(path, {
    headers: owner ? { 'X-Intake-Editor-Key': editorKey } : {},
  })
}

export async function submitIntake(token, answers) {
  return request(`/api/intakes/${encodeURIComponent(token)}/answers`, {
    method: 'POST',
    body: JSON.stringify({ answers }),
  })
}

export async function saveIntakeNotes(token, editorKey, notes) {
  return request(`/api/intakes/${encodeURIComponent(token)}/owner`, {
    method: 'PUT',
    headers: { 'X-Intake-Editor-Key': editorKey },
    body: JSON.stringify({ notes }),
  })
}
