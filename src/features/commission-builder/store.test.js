import { beforeEach, describe, expect, it } from 'vitest'
import { commissionStorageKey, briefs, readBriefs, saveBrief, updateBriefStatus } from './store.js'

describe('commission brief submission', () => {
  beforeEach(() => {
    localStorage.clear()
    briefs.splice(0, briefs.length)
  })

  it('saves the submitted brief and estimate for the owner inbox', () => {
    const workReference = {
      id: 'cloud-tea',
      title: '云朵茶会',
      url: 'https://example.com/momos-atelier/#/works?work=cloud-tea',
    }
    const submitted = saveBrief({
      clientName: 'Mina',
      email: 'mina@example.com',
      idea: 'A traveler reading beneath cherry blossoms.',
      artworkType: 'portrait',
      size: 'large',
      usage: 'personal',
      deadline: 'standard',
      workReference,
      references: ['https://example.com/reference'],
      estimate: { currency: 'CNY', total: 1200, acceptedQuote: false },
    })

    expect(briefs[0]).toMatchObject({
      ...submitted,
      status: 'new',
      workReference,
      references: ['https://example.com/reference'],
      estimate: { total: 1200, acceptedQuote: false },
    })
    expect(readBriefs()).toEqual([submitted])
    expect(JSON.parse(localStorage.getItem(commissionStorageKey))).toEqual([submitted])
  })

  it('preserves explicit artwork removal and reads older briefs without artwork references', () => {
    const legacy = saveBrief({ clientName: 'Mina', email: 'mina@example.com', idea: 'An older commission idea.' })
    const withoutArtwork = saveBrief({
      clientName: 'Mina',
      email: 'mina@example.com',
      idea: 'A new idea without an artwork reference.',
      workReference: null,
      references: ['https://example.com/mood'],
    })

    expect(readBriefs()).toEqual([withoutArtwork, legacy])
    expect(readBriefs()[0]).toMatchObject({ workReference: null, references: ['https://example.com/mood'] })
    expect(readBriefs()[1]).not.toHaveProperty('workReference')
  })

  it('moves inbox briefs through the supported statuses and rejects unknown briefs', () => {
    const submitted = saveBrief({ clientName: 'Mina', email: 'mina@example.com', idea: 'A clear commission idea.' })

    expect(updateBriefStatus(submitted.id, 'discussing')).toBe(true)
    expect(updateBriefStatus(submitted.id, 'accepted')).toBe(true)
    expect(updateBriefStatus('missing', 'new')).toBe(false)
    expect(updateBriefStatus(submitted.id, 'quoted')).toBe(false)
    expect(readBriefs()[0].status).toBe('accepted')
  })
})
