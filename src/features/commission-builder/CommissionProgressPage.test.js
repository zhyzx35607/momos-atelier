import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('../client-portal/api.js', () => ({
  fetchSharedClientPortal: vi.fn(),
}))

import { fetchSharedClientPortal } from '../client-portal/api.js'
import CommissionProgressView from './CommissionProgressPage.vue'

const mounted = []

async function mountPage(path = '/commission-progress/brief-1') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/commission-progress/:id', component: CommissionProgressView }],
  })
  await router.push(path)
  await router.isReady()
  const container = document.createElement('div')
  document.body.appendChild(container)
  const app = createApp({ template: '<router-view />' })
  app.use(router)
  app.mount(container)
  mounted.push({ app, container })
  return container
}

async function waitFor(container, selector) {
  await vi.waitFor(() => {
    if (!container.querySelector(selector)) throw new Error(`Waiting for ${selector}`)
  })
  return container.querySelector(selector)
}

beforeEach(() => vi.resetAllMocks())

afterEach(() => {
  for (const { app, container } of mounted.splice(0)) {
    app.unmount()
    container.remove()
  }
})

describe('commission progress customer page', () => {
  it('shows only customer-visible timeline and progress fields', async () => {
    fetchSharedClientPortal.mockResolvedValue({
      briefId: 'brief-1',
      editorKey: 'secret-editor-key',
      internalNote: 'secret portal note',
      brief: { clientName: 'Private Name', email: 'private@example.com' },
      currentStage: '线稿绘制',
      progressDescription: '线稿已完成，正在整理细节。',
      nextStep: '完成上色后发送预览。',
      updatedAt: '2026-12-21T10:30:00.000Z',
      projectStages: [
        { id: 'brief', name: '需求确认', status: 'complete', description: '已确认方向。', date: '2026-12-18', internalNote: 'secret stage note' },
        { id: 'sketch', name: '线稿绘制', status: 'pending', description: '绘制主要轮廓。', privateDetail: 'secret detail' },
      ],
    })
    const container = await mountPage()

    await waitFor(container, '[data-testid="commission-progress-next-step"]')

    expect(fetchSharedClientPortal).toHaveBeenCalledWith('brief-1')
    expect(container.querySelectorAll('[data-testid="commission-progress-phase"]')).toHaveLength(2)
    expect(container.querySelector('[data-testid="commission-progress-latest-update"]').textContent).toContain('线稿已完成，正在整理细节。')
    expect(container.querySelector('[data-testid="commission-progress-next-step"]').textContent).toContain('完成上色后发送预览。')
    expect(container.textContent).not.toContain('secret-editor-key')
    expect(container.textContent).not.toContain('secret portal note')
    expect(container.textContent).not.toContain('secret stage note')
    expect(container.textContent).not.toContain('secret detail')
    expect(container.textContent).not.toContain('private@example.com')
  })

  it('shows a loading state while the shared portal is pending', async () => {
    let resolvePortal
    fetchSharedClientPortal.mockReturnValue(new Promise(resolve => { resolvePortal = resolve }))
    const container = await mountPage()

    expect(await waitFor(container, '[data-testid="commission-progress-loading"]')).not.toBeNull()

    resolvePortal(null)
    await waitFor(container, '[data-testid="commission-progress-not-found"]')
  })

  it('shows not found for an unknown commission', async () => {
    const error = new Error('not found')
    error.status = 404
    fetchSharedClientPortal.mockRejectedValue(error)
    const container = await mountPage()

    expect(await waitFor(container, '[data-testid="commission-progress-not-found"]').then(el => el.textContent))
      .toContain('找不到这份委托进度')
    expect(container.querySelector('[data-testid="commission-progress-unavailable"]')).toBeNull()
  })
})
