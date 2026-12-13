const apiBase = String(import.meta.env.VITE_COMMISSION_APPROVALS_API_URL || '').replace(/\/$/, '')

export const sharedApprovalsEnabled = Boolean(apiBase)

async function request(path, options) {
  const response = await fetch(`${apiBase}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!response.ok) {
    const result = await response.json().catch(() => ({}))
    throw new Error(result.error || `共享服务请求失败（${response.status}）`)
  }
  return response.json()
}

export async function createSharedApproval(approval) {
  const result = await request('/api/approvals', { method: 'POST', body: JSON.stringify(approval) })
  return result.approval
}

export async function fetchSharedApproval(token) {
  const result = await request(`/api/approvals/${encodeURIComponent(token)}`)
  return result.approval
}

export async function submitSharedApproval(token, decision, note = '') {
  const result = await request(`/api/approvals/${encodeURIComponent(token)}/decision`, {
    method: 'POST',
    body: JSON.stringify({ decision, note }),
  })
  return result.approval
}
