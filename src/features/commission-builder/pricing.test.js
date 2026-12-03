import { beforeEach, describe, expect, it } from 'vitest'
import { defaultPricing, estimateCommission, loadPricing, pricingStorageKey, savePricing } from './pricing.js'

describe('commission pricing', () => {
  beforeEach(() => localStorage.clear())

  it('breaks down an estimate from artist-editable price options', () => {
    const pricing = structuredClone(defaultPricing)
    pricing.artworkTypes[0].basePrice = 1000
    const estimate = estimateCommission({ artworkType: 'portrait', size: 'large', usage: 'commercial', deadline: 'rush' }, pricing)

    expect(estimate.total).toBe(3900)
    expect(estimate.lineItems.map(item => item.amount)).toEqual([1000, 500, 1500, 900])
    expect(estimate.acceptedQuote).toBe(false)
  })

  it('persists editable prices and falls back cleanly for invalid stored data', () => {
    const pricing = structuredClone(defaultPricing)
    pricing.artworkTypes[1].basePrice = 1450
    savePricing(pricing)
    expect(loadPricing().artworkTypes[1].basePrice).toBe(1450)

    localStorage.setItem(pricingStorageKey, '{bad json')
    expect(loadPricing().artworkTypes[1].basePrice).toBe(defaultPricing.artworkTypes[1].basePrice)
  })
})
