export const pricingStorageKey = 'momo-commission-pricing-v1'

export const defaultPricing = {
  currency: 'CNY',
  artworkTypes: [
    { id: 'portrait', label: 'Portrait', basePrice: 600 },
    { id: 'character', label: 'Character illustration', basePrice: 1100 },
    { id: 'scene', label: 'Full scene', basePrice: 1900 },
  ],
  sizes: [
    { id: 'small', label: 'Small', multiplier: 0.75 },
    { id: 'medium', label: 'Medium', multiplier: 1 },
    { id: 'large', label: 'Large', multiplier: 1.5 },
  ],
  usages: [
    { id: 'personal', label: 'Personal use', multiplier: 1 },
    { id: 'commercial', label: 'Commercial use', multiplier: 2 },
  ],
  deadlines: [
    { id: 'standard', label: 'Flexible schedule', multiplier: 1 },
    { id: 'rush', label: 'Rush', multiplier: 1.3 },
  ],
}

function copyDefaults() {
  return JSON.parse(JSON.stringify(defaultPricing))
}

function mergeOptions(defaults, incoming, priceKey) {
  return defaults.map(option => {
    const saved = Array.isArray(incoming) ? incoming.find(item => item?.id === option.id) : null
    const value = Number(saved?.[priceKey])
    return {
      id: option.id,
      label: typeof saved?.label === 'string' && saved.label.trim() ? saved.label.trim() : option.label,
      [priceKey]: Number.isFinite(value) && value >= 0 ? value : option[priceKey],
    }
  })
}

function normalizePricing(value) {
  const defaults = copyDefaults()
  return {
    currency: typeof value?.currency === 'string' && /^[A-Z]{3}$/.test(value.currency) ? value.currency : defaults.currency,
    artworkTypes: mergeOptions(defaults.artworkTypes, value?.artworkTypes, 'basePrice'),
    sizes: mergeOptions(defaults.sizes, value?.sizes, 'multiplier'),
    usages: mergeOptions(defaults.usages, value?.usages, 'multiplier'),
    deadlines: mergeOptions(defaults.deadlines, value?.deadlines, 'multiplier'),
  }
}

export function loadPricing(storage = globalThis.localStorage) {
  try {
    return normalizePricing(JSON.parse(storage.getItem(pricingStorageKey)))
  } catch {
    return copyDefaults()
  }
}

export function savePricing(pricing, storage = globalThis.localStorage) {
  const normalized = normalizePricing(pricing)
  storage.setItem(pricingStorageKey, JSON.stringify(normalized))
  return normalized
}

export function estimateCommission(brief, pricing = defaultPricing) {
  const options = normalizePricing(pricing)
  const artwork = options.artworkTypes.find(option => option.id === brief?.artworkType) ?? options.artworkTypes[0]
  const size = options.sizes.find(option => option.id === brief?.size) ?? options.sizes[1]
  const usage = options.usages.find(option => option.id === brief?.usage) ?? options.usages[0]
  const deadline = options.deadlines.find(option => option.id === brief?.deadline) ?? options.deadlines[0]

  const base = artwork.basePrice
  const sizeAmount = Math.round(base * (size.multiplier - 1))
  const afterSize = base + sizeAmount
  const usageAmount = Math.round(afterSize * (usage.multiplier - 1))
  const afterUsage = afterSize + usageAmount
  const deadlineAmount = Math.round(afterUsage * (deadline.multiplier - 1))

  return {
    currency: options.currency,
    total: afterUsage + deadlineAmount,
    acceptedQuote: false,
    note: 'Indicative estimate only. The final quote is confirmed after the brief is reviewed.',
    lineItems: [
      { key: 'artwork', label: artwork.label, amount: base },
      { key: 'size', label: `Size — ${size.label}`, amount: sizeAmount },
      { key: 'usage', label: `Usage — ${usage.label}`, amount: usageAmount },
      { key: 'deadline', label: `Deadline — ${deadline.label}`, amount: deadlineAmount },
    ],
  }
}
