import { beforeEach, describe, expect, it } from 'vitest'
import {
  CLIENT_PORTAL_KEY,
  decideQuote,
  exportReceipt,
  getPortal,
  portals,
  readPortals,
  saveMilestones,
  saveProjectStages,
  sendQuote,
  updatePortal,
} from './store.js'

const brief = {
  id: 'commission-demo',
  clientName: 'Demo Client',
  email: 'private@example.test',
  idea: 'A moonlit traveler beneath cherry blossoms.',
  artworkType: 'character',
  size: 'medium',
  usage: 'personal',
  deadline: 'standard',
}

function clearStore() {
  localStorage.removeItem(CLIENT_PORTAL_KEY)
  portals.splice(0, portals.length)
}

describe('client quote and milestone store', () => {
  beforeEach(clearStore)

  it('persists quote decisions and milestone updates in an exportable receipt', () => {
    sendQuote(brief, {
      title: 'Character illustration',
      scope: 'One character with a soft floral background',
      estimate: 840,
      currency: 'USD',
      deadline: '2027-04-30',
      revisions: 2,
    })
    expect(getPortal(brief.id).quote).toMatchObject({ status: 'sent', estimate: 840, revisions: 2 })

    decideQuote(brief.id, 'change-requested', 'Please include a blue cloak.')
    expect(getPortal(brief.id).quote).toMatchObject({ status: 'change-requested', changeRequest: 'Please include a blue cloak.' })
    expect(decideQuote(brief.id, 'approved')).toBe(false)
    sendQuote(brief, {
      title: 'Character illustration update',
      scope: 'One character with a soft floral background and blue cloak',
      estimate: 840,
      currency: 'USD',
      deadline: '2027-04-30',
      revisions: 2,
    })
    decideQuote(brief.id, 'approved')
    saveMilestones(brief.id, [{ id: 'deposit', name: 'Deposit', amount: 420, currency: 'USD', dueDate: '2027-04-04', status: 'pending', clientNote: 'Due to begin sketching' }])
    saveMilestones(brief.id, [{ id: 'deposit', name: 'Deposit', amount: 420, currency: 'USD', dueDate: '2027-04-04', status: 'paid', clientNote: 'Received' }])
    saveMilestones(brief.id, [{ id: 'deposit', name: 'Deposit', amount: 420, currency: 'USD', dueDate: '2027-04-04', status: 'paid', clientNote: 'Received' }])

    const stored = readPortals()
    expect(stored[0]).toMatchObject({
      briefId: brief.id,
      quote: { status: 'approved' },
      milestones: [{ id: 'deposit', status: 'paid', clientNote: 'Received' }],
    })
    expect(stored[0].activity.map((event) => event.type)).toEqual([
      'quote-sent', 'quote-change-requested', 'quote-sent', 'quote-approved', 'milestone-updated', 'milestone-updated',
    ])

    const receipt = JSON.parse(exportReceipt(brief.id))
    expect(receipt).toMatchObject({ format: 'momos-client-approval-receipt', quote: { status: 'approved' } })
    expect(receipt.brief).toMatchObject({ clientName: 'Demo Client', idea: brief.idea })
    expect(JSON.stringify(receipt)).not.toContain('private@example.test')
  })

  it('normalizes older records with missing quote and activity fields', () => {
    localStorage.setItem(CLIENT_PORTAL_KEY, JSON.stringify([{
      briefId: 'commission-older',
      brief: { id: 'commission-older', name: 'Older Client', email: 'private@example.test', idea: 'Old request' },
      quote: { estimate: '125' },
      milestones: [{ name: 'Final delivery', amount: '125' }],
    }]))

    expect(readPortals()[0]).toMatchObject({
      brief: { clientName: 'Older Client', idea: 'Old request' },
      quote: { estimate: 125, currency: 'USD', status: 'draft' },
      milestones: [{ id: 'milestone-1', amount: 125, status: 'pending' }],
      activity: [],
      currentStage: '',
      progressDescription: '',
      nextStep: '',
    })
  })

  it('persists progress fields and normalizes invalid patch values', () => {
    updatePortal(brief.id, {
      currentStage: 'Sketching',
      progressDescription: 'Preparing the first draft.',
      nextStep: 'Client review',
    })

    expect(getPortal(brief.id)).toMatchObject({
      currentStage: 'Sketching',
      progressDescription: 'Preparing the first draft.',
      nextStep: 'Client review',
    })

    updatePortal(brief.id, { currentStage: 42, progressDescription: null })
    expect(readPortals()[0]).toMatchObject({
      currentStage: '',
      progressDescription: '',
      nextStep: 'Client review',
    })
  })

  it('persists progress fields on the first project stage save', () => {
    saveProjectStages(
      brief.id,
      [{ id: 'sketch', name: 'Sketch', date: '2027-04-10', description: 'First draft', status: 'complete' }],
      brief,
      {
        currentStage: 'Sketch',
        progressDescription: 'Preparing the first draft.',
        nextStep: 'Client review',
      },
    )

    expect(getPortal(brief.id)).toMatchObject({
      projectStages: [{ id: 'sketch', status: 'complete' }],
      currentStage: 'Sketch',
      progressDescription: 'Preparing the first draft.',
      nextStep: 'Client review',
    })
  })
})
