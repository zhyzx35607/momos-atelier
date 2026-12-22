import { beforeEach, describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import { submitDeliveryFeedback } from '../client-delivery-gallery/store.js'
import { DELIVERIES_KEY } from '../delivery-gallery/store.js'
import CommissionInbox from './CommissionInbox.vue'

async function renderInbox(referenceFields = {}, options = {}) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/delivery/:id', name: 'delivery-gallery', component: { render: () => null } },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
  await router.push(options.path || '/')
  const app = createSSRApp(CommissionInbox, {
    briefs: options.briefs || [{
      id: 'commission-artwork-test',
      clientName: 'Mina',
      email: 'mina@example.com',
      idea: 'A traveler reading beneath cherry blossoms.',
      references: ['https://example.com/mood'],
      ...referenceFields,
    }],
  })
  app.use(router)
  const container = document.createElement('div')
  container.innerHTML = await renderToString(app)
  return container
}

describe('artwork references in the commission inbox', () => {
  beforeEach(() => localStorage.clear())

  it('displays the named artwork with its detail URL separately from free-form links', async () => {
    const workReference = {
      id: 'cloud-tea',
      title: '云朵茶会',
      url: 'https://example.com/momos-atelier/#/works?work=cloud-tea',
    }
    const container = await renderInbox({ workReference })
    const link = container.querySelector('[data-testid="commission-inbox-work-reference-link"]')

    expect(link.textContent).toContain(workReference.title)
    expect(link.textContent).toContain(workReference.url)
    expect(link.getAttribute('href')).toBe(workReference.url)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.relList.contains('noopener')).toBe(true)
    expect(link.relList.contains('noreferrer')).toBe(true)
    expect([...container.querySelectorAll('.brief-references a')].map(reference => reference.href))
      .toEqual(['https://example.com/mood'])
  })

  it.each([{}, { workReference: null }])('omits artwork for legacy or explicitly cleared briefs: %j', async referenceFields => {
    const container = await renderInbox(referenceFields)

    expect(container.querySelector('[data-testid="commission-inbox-work-reference"]')).toBeNull()
    expect(container.querySelector('.brief-references a').href).toBe('https://example.com/mood')
  })

  it('groups briefs into the four progress phases, using published delivery approval as completion', async () => {
    const briefs = [
      { id: 'new', clientName: 'New client', status: 'new' },
      { id: 'discussing', clientName: 'Discussing client', status: 'discussing' },
      { id: 'in-progress', clientName: 'In-progress client', status: 'accepted' },
      { id: 'awaiting', clientName: 'Awaiting client', status: 'accepted' },
      { id: 'approved', clientName: 'Approved client', status: 'accepted' },
      { id: 'completed', clientName: 'Completed client', status: 'completed' },
    ]
    localStorage.setItem(DELIVERIES_KEY, JSON.stringify({
      awaiting: { projectId: 'awaiting', published: true },
      approved: { projectId: 'approved', published: true },
    }))
    submitDeliveryFeedback({ projectId: 'approved', decision: 'approved' })

    const cases = [
      ['pending-confirmation', '待确认', ['New client', 'Discussing client']],
      ['in-progress', '制作中', ['In-progress client']],
      ['awaiting-acceptance', '待验收', ['Awaiting client']],
      ['completed', '已完成', ['Approved client', 'Completed client']],
    ]
    for (const [phase, expectedLabel, expectedClients] of cases) {
      const container = await renderInbox({}, { briefs, path: `/?phase=${phase}` })
      const clients = [...container.querySelectorAll('.brief-client h3')].map(heading => heading.textContent)
      const phaseFilter = container.querySelector(`[data-testid="inbox-filter-${phase}"]`)

      expect(clients).toEqual(expectedClients)
      expect(phaseFilter.getAttribute('aria-selected')).toBe('true')
      expect(phaseFilter.textContent).toContain(expectedLabel)
      expect(container.querySelector('.inbox-tabs[role="tablist"]').getAttribute('aria-label')).toBe('按制作阶段筛选')
    }
  })

  it('restores the phase from the route query and links each result to its client progress page', async () => {
    const container = await renderInbox({}, {
      briefs: [{ id: 'phase-client-1', clientName: 'Mina', status: 'accepted' }],
      path: '/commission-inbox?phase=in-progress',
    })

    expect(container.querySelector('[data-testid="inbox-filter-in-progress"]').getAttribute('aria-selected')).toBe('true')
    expect(container.querySelector('[data-testid="commission-progress-phase-client-1"]').getAttribute('href'))
      .toBe('/commission-progress/phase-client-1')
  })

  it('shows the selected result count and distinguishes an empty inbox from an unmatched filter', async () => {
    const emptyInbox = await renderInbox({}, { briefs: [] })
    expect(emptyInbox.querySelector('[data-testid="commission-inbox-result-count"]').dataset.count).toBe('0')
    expect(emptyInbox.querySelector('[data-testid="commission-inbox-empty"] h3').textContent).toContain('这里暂时很安静')

    const noMatches = await renderInbox({}, {
      briefs: [{ id: 'pending-only', status: 'new' }],
      path: '/?phase=completed',
    })
    expect(noMatches.querySelector('[data-testid="commission-inbox-result-count"]').dataset.count).toBe('0')
    expect(noMatches.querySelector('[data-testid="commission-inbox-empty"] h3').textContent).toContain('没有符合筛选条件的委托')
  })
})
