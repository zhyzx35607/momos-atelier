import { describe, expect, it } from 'vitest'
import { guardRoute, routes, scrollBehavior } from './router/index.js'

describe('routes and navigation safety', () => {
  it('includes the editor and sketchbook in the route table', () => {
    expect(routes.map(route => route.path)).toContain('/sketchbook')
    expect(routes.map(route => route.path)).toContain('/artwork-review')
    expect(routes.map(route => route.path)).toContain('/artwork-export')
    expect(routes.map(route => route.path)).toContain('/contact-sheet')
    expect(routes.map(route => route.path)).toContain('/journal-editor/:id?')
    expect(routes.map(route => route.path)).toContain('/commission-invoices/:id')
    expect(routes.map(route => route.path)).toContain('/commission-invoices/:id/print')
    expect(routes.map(route => route.path)).toContain('/commission-progress/:id')
    expect(routes.find(route => route.path === '/commission-calendar')).toMatchObject({ name: 'commission-calendar' })
  })
  it('keeps customer commission progress accessible without a login guard', () => {
    expect(guardRoute({ name: 'commission-progress', params: { id: 'commission-123' } })).toBeUndefined()
  })
  it('accepts local journal ids and redirects unknown storage ids', () => {
    expect(guardRoute({ name: 'journal-editor', params: { id: 'local-abc-123' } })).toBeUndefined()
    expect(guardRoute({ name: 'journal-editor', params: { id: 'remote' } })).toEqual({ name: 'journal-editor', replace: true })
  })
  it('does not scroll to top when query selects another work', () => expect(scrollBehavior({ path: '/works', name: 'works' }, { path: '/works', name: 'works' })).toBe(false))
  it('lets gallery views scroll to hash targets after rendering', () => {
    expect(scrollBehavior({ name: 'client-proof-gallery', hash: '#proof-artwork-123' }, {})).toBe(false)
    expect(scrollBehavior({ name: 'delivery-gallery', hash: '#delivery-artwork-123' }, {})).toBe(false)
  })
  it('restores browser scroll position', () => {
    const saved = { left: 0, top: 240 }
    expect(scrollBehavior({}, {}, saved)).toBe(saved)
  })
  it('starts new route views at the top', () => expect(scrollBehavior({ path: '/blog' }, { path: '/works' })).toEqual({ top: 0 }))
})
