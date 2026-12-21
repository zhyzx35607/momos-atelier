import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import CommissionBriefForm from './CommissionBriefForm.vue'

const storageKey = 'momo-commission-brief-draft-v1'

let mounted = []

async function mountForm() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ name: 'commission', path: '/commission', component: { render: () => null } }],
  })
  await router.push('/commission')
  await router.isReady()
  const app = createApp(CommissionBriefForm)
  const container = document.createElement('div')
  document.body.appendChild(container)
  app.use(router)
  app.mount(container)
  const mountedForm = { app, container, router }
  mounted.push(mountedForm)
  return mountedForm
}

function byTestId(container, id) {
  return container.querySelector(`[data-testid="${id}"]`)
}

async function flush() {
  await Promise.resolve()
  await Promise.resolve()
}

async function waitForElement(container, selector) {
  await vi.waitFor(() => {
    if (!container.querySelector(selector)) throw new Error(`Waiting for ${selector}`)
  })
  return container.querySelector(selector)
}

function input(container, testId, value) {
  const element = byTestId(container, testId)
  element.value = value
  element.dispatchEvent(new Event('input', { bubbles: true }))
  return element
}

function select(container, testId, value) {
  const element = byTestId(container, testId)
  element.value = value
  element.dispatchEvent(new Event('change', { bubbles: true }))
  return element
}

function chooseArtworkType(container, value) {
  const element = container.querySelector(`input[name="artworkType"][value="${value}"]`)
  element.click()
  return element
}

function validDraft(overrides = {}) {
  return {
    format: 'momo-commission-brief-draft',
    version: 1,
    draft: {
      artworkType: 'scene',
      size: 'large',
      usage: 'commercial',
      deadline: 'rush',
      idea: '导入的星光花园需求说明',
      referenceText: 'https://import.example/reference',
      ...overrides,
    },
  }
}

async function chooseFile(container, content, name = 'draft.json') {
  const file = new File([typeof content === 'string' ? content : JSON.stringify(content)], name, {
    type: 'application/json',
  })
  const fileInput = byTestId(container, 'commission-draft-file-input')
  Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] })
  fileInput.dispatchEvent(new Event('change', { bubbles: true }))
  return file
}

async function importAndPreview(container, payload) {
  await chooseFile(container, payload)
  return waitForElement(container, '[data-testid="commission-import-preview"]')
}

function currentEditableSnapshot(container) {
  return {
    artworkType: container.querySelector('input[name="artworkType"]:checked')?.value,
    size: byTestId(container, 'commission-size').value,
    usage: byTestId(container, 'commission-usage').value,
    deadline: byTestId(container, 'commission-deadline').value,
    idea: byTestId(container, 'commission-idea').value,
    referenceText: byTestId(container, 'commission-references').value,
    name: byTestId(container, 'commission-name').value,
    email: byTestId(container, 'commission-email').value,
  }
}

beforeEach(() => {
  localStorage.clear()
  mounted = []
  vi.restoreAllMocks()
})

afterEach(() => {
  for (const { app, container } of mounted.splice(0)) {
    app.unmount()
    container.remove()
  }
  vi.restoreAllMocks()
})

describe('commission brief draft transfer', () => {
  it('resumes a valid saved draft after mounting', async () => {
    localStorage.setItem(storageKey, JSON.stringify({
      version: 1,
      artworkType: 'scene',
      size: 'large',
      usage: 'commercial',
      deadline: 'rush',
      idea: 'Saved commission idea',
      referenceText: 'https://saved.example/reference',
    }))
    const { container } = await mountForm()

    const resumeButton = byTestId(container, 'commission-resume-draft')
    expect(resumeButton.disabled).toBe(false)
    resumeButton.click()
    await flush()

    expect(currentEditableSnapshot(container)).toMatchObject({
      artworkType: 'scene',
      size: 'large',
      usage: 'commercial',
      deadline: 'rush',
      idea: 'Saved commission idea',
      referenceText: 'https://saved.example/reference',
      name: '',
      email: '',
    })
  })

  it('keeps malformed stored drafts clearable without enabling resume', async () => {
    localStorage.setItem(storageKey, '{not-json')
    const { container } = await mountForm()

    expect(byTestId(container, 'commission-resume-draft')).toBeNull()
    expect(byTestId(container, 'commission-clear-draft')).not.toBeNull()

    input(container, 'commission-idea', 'New unsaved content')
    await flush()
    expect(byTestId(container, 'commission-resume-draft').disabled).toBe(true)

    byTestId(container, 'commission-clear-draft').click()
    await flush()

    expect(localStorage.getItem(storageKey)).toBeNull()
    expect(byTestId(container, 'commission-clear-draft')).toBeNull()
  })

  it('exports only editable commission content and uses the latest values', async () => {
    const { container } = await mountForm()
    chooseArtworkType(container, 'scene')
    select(container, 'commission-size', 'large')
    select(container, 'commission-usage', 'commercial')
    select(container, 'commission-deadline', 'rush')
    input(container, 'commission-idea', 'A current idea that has not been saved yet.')
    input(container, 'commission-references', 'https://current.example/mood')
    input(container, 'commission-name', 'Current Client')
    input(container, 'commission-email', 'current@example.com')

    let exportedBlob
    vi.spyOn(URL, 'createObjectURL').mockImplementation(blob => {
      exportedBlob = blob
      return 'blob:commission-draft'
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    byTestId(container, 'commission-export-draft').click()
    const envelope = JSON.parse(await exportedBlob.text())

    expect(envelope).toEqual({
      format: 'momo-commission-brief-draft',
      version: 1,
      draft: {
        artworkType: 'scene',
        size: 'large',
        usage: 'commercial',
        deadline: 'rush',
        idea: 'A current idea that has not been saved yet.',
        referenceText: 'https://current.example/mood',
      },
    })
    expect(envelope.draft).not.toHaveProperty('clientName')
    expect(envelope.draft).not.toHaveProperty('email')
  })

  it('shows a valid import preview without changing form or local storage', async () => {
    const { container } = await mountForm()
    input(container, 'commission-idea', 'Current editable content')
    input(container, 'commission-references', 'https://current.example')
    input(container, 'commission-name', 'Keep this name')
    input(container, 'commission-email', 'keep@example.com')
    byTestId(container, 'commission-save-draft').click()
    const before = currentEditableSnapshot(container)
    const storedBefore = localStorage.getItem(storageKey)

    await importAndPreview(container, validDraft())

    expect(currentEditableSnapshot(container)).toEqual(before)
    expect(localStorage.getItem(storageKey)).toBe(storedBefore)
    expect(byTestId(container, 'commission-import-preview').textContent).toContain('导入的星光花园需求说明')
    expect(byTestId(container, 'commission-draft-import-status').textContent).toContain('请确认')
  })

  it('cancels a preview without changing form or storage', async () => {
    const { container } = await mountForm()
    input(container, 'commission-idea', 'Current editable content')
    byTestId(container, 'commission-save-draft').click()
    const before = currentEditableSnapshot(container)
    const storedBefore = localStorage.getItem(storageKey)

    await importAndPreview(container, validDraft())
    byTestId(container, 'commission-cancel-import').click()
    await flush()

    expect(byTestId(container, 'commission-import-preview')).toBeNull()
    expect(currentEditableSnapshot(container)).toEqual(before)
    expect(localStorage.getItem(storageKey)).toBe(storedBefore)
    expect(byTestId(container, 'commission-draft-import-status').textContent).toContain('已取消导入')
  })

  it('applies a confirmed import, saves it, and keeps contact fields out of the draft', async () => {
    const { container } = await mountForm()
    chooseArtworkType(container, 'portrait')
    select(container, 'commission-size', 'small')
    input(container, 'commission-idea', 'Current content before transfer')
    input(container, 'commission-name', 'Existing contact')
    input(container, 'commission-email', 'existing@example.com')
    const imported = validDraft({ workReferenceId: 'sakura-dream' })

    await importAndPreview(container, imported)
    byTestId(container, 'commission-confirm-import').click()
    await flush()

    expect(byTestId(container, 'commission-import-preview')).toBeNull()
    expect(currentEditableSnapshot(container)).toMatchObject({
      artworkType: 'scene',
      size: 'large',
      usage: 'commercial',
      deadline: 'rush',
      idea: '导入的星光花园需求说明',
      referenceText: 'https://import.example/reference',
      name: 'Existing contact',
      email: 'existing@example.com',
    })
    expect(container.querySelector('[data-testid="commission-work-reference"]')).not.toBeNull()
    expect(localStorage.getItem(storageKey)).toBe(JSON.stringify({
      version: 1,
      ...imported.draft,
    }))
    expect(byTestId(container, 'commission-draft-import-status').textContent).toContain('草稿已导入并保存')
  })

  it('rejects malformed, unsupported, incomplete, overlong, and unexpected-field imports', async () => {
    const { container } = await mountForm()
    chooseArtworkType(container, 'portrait')
    input(container, 'commission-idea', 'Original content stays here')
    input(container, 'commission-references', 'https://original.example')
    byTestId(container, 'commission-save-draft').click()
    const before = currentEditableSnapshot(container)
    const storedBefore = localStorage.getItem(storageKey)
    const cases = [
      ['invalid JSON', '{not-json'],
      ['wrong format', { ...validDraft(), format: 'other-format' }],
      ['wrong version', { ...validDraft(), version: 2 }],
      ['missing field', validDraft({ idea: undefined })],
      ['wrong type', validDraft({ idea: 123 })],
      ['unknown artwork type', validDraft({ artworkType: 'unknown' })],
      ['unknown size', validDraft({ size: 'unknown' })],
      ['unknown usage', validDraft({ usage: 'unknown' })],
      ['unknown deadline', validDraft({ deadline: 'unknown' })],
      ['overlong idea', validDraft({ idea: 'x'.repeat(2001) })],
      ['overlong references', validDraft({ referenceText: 'x'.repeat(1201) })],
      ['unexpected contact field', { ...validDraft(), draft: { ...validDraft().draft, clientName: 'must reject' } }],
    ]

    for (const [label, payload] of cases) {
      await chooseFile(container, payload, `${label}.json`)
      const status = await waitForElement(container, '[data-testid="commission-draft-import-status"]')
      expect(status.getAttribute('role'), label).toBe('alert')
      expect(byTestId(container, 'commission-import-preview'), label).toBeNull()
      expect(currentEditableSnapshot(container), label).toEqual(before)
      expect(localStorage.getItem(storageKey), label).toBe(storedBefore)
    }
  })

  it('clears an earlier preview when a subsequent invalid file is selected', async () => {
    const { container } = await mountForm()
    await importAndPreview(container, validDraft())
    await chooseFile(container, { ...validDraft(), version: 99 }, 'invalid.json')
    const status = await waitForElement(container, '[data-testid="commission-draft-import-status"]')

    expect(status.getAttribute('role')).toBe('alert')
    expect(byTestId(container, 'commission-import-preview')).toBeNull()
  })

  it('warns about an unresolved artwork and drops it after confirmation', async () => {
    const { container } = await mountForm()
    await importAndPreview(container, validDraft({ workReferenceId: 'missing-work-id' }))

    expect(byTestId(container, 'commission-import-preview').textContent).toContain('无法恢复')
    byTestId(container, 'commission-confirm-import').click()
    await flush()

    expect(container.querySelector('[data-testid="commission-work-reference"]')).toBeNull()
    expect(JSON.parse(localStorage.getItem(storageKey))).not.toHaveProperty('workReferenceId')
  })

  it('preserves the current form and pending preview when saving the import fails', async () => {
    const { container } = await mountForm()
    input(container, 'commission-idea', 'Keep current content')
    const before = currentEditableSnapshot(container)
    const storedBefore = localStorage.getItem(storageKey)
    await importAndPreview(container, validDraft())
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })

    byTestId(container, 'commission-confirm-import').click()
    await flush()

    expect(currentEditableSnapshot(container)).toEqual(before)
    expect(localStorage.getItem(storageKey)).toBe(storedBefore)
    expect(byTestId(container, 'commission-import-preview')).not.toBeNull()
    expect(byTestId(container, 'commission-draft-import-status').getAttribute('role')).toBe('alert')
    expect(byTestId(container, 'commission-draft-import-status').textContent).toContain('导入失败')
  })

  it('reports a file read failure without mutating the form', async () => {
    const { container } = await mountForm()
    input(container, 'commission-idea', 'Readable current content')
    const file = await chooseFile(container, validDraft())
    Object.defineProperty(file, 'text', {
      configurable: true,
      value: () => Promise.reject(new Error('read failed')),
    })
    const fileInput = byTestId(container, 'commission-draft-file-input')
    Object.defineProperty(fileInput, 'files', { configurable: true, value: [file] })
    fileInput.dispatchEvent(new Event('change', { bubbles: true }))
    const status = await waitForElement(container, '[data-testid="commission-draft-import-status"]')

    expect(status.getAttribute('role')).toBe('alert')
    expect(currentEditableSnapshot(container).idea).toBe('Readable current content')
  })
})
