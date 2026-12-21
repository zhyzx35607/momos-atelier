import { beforeEach, describe, expect, it } from 'vitest'
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import CommissionInbox from './CommissionInbox.vue'

async function renderInbox(referenceFields) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:pathMatch(.*)*', component: { render: () => null } }],
  })
  await router.push('/')
  const app = createSSRApp(CommissionInbox, {
    briefs: [{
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
})
