import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('the illustrated long-scroll home page loads without browser errors', async ({ page }) => {
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('./#/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.locator('.scene')).toHaveCount(4)
  await expect(page.getByRole('link', { name: /作品|Works/ }).first()).toBeVisible()
  expect(errors).toEqual([])
})

test('theme and locale preferences persist', async ({ page }) => {
  await page.goto('./#/')
  await page.getByTestId('theme-toggle').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'night')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
})

test('gallery opens comparison lightbox from a work deep link', async ({ page }) => {
  await page.goto('./#/works?work=sakura-dream')
  await expect(page.getByTestId('work-lightbox')).toBeVisible()
  await expect(page.getByTestId('compare-slider')).toBeVisible()
  await page.getByTestId('compare-slider').fill('72')
  await expect(page.getByTestId('compare-slider')).toHaveValue('72')
  await page.getByTestId('work-zoom').fill('2')
  await expect(page.getByTestId('work-zoom')).toHaveValue('2')
})

test('canvas supports drawing, export, and journal markdown stays escaped', async ({ page }) => {
  await page.goto('./#/sketchbook')
  const canvas = page.getByTestId('drawing-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } })
  await expect(page.getByTestId('export-transparent')).toBeEnabled()
  const download = page.waitForEvent('download')
  await page.getByTestId('export-transparent').click()
  expect((await download).suggestedFilename()).toMatch(/\.png$/)
  await page.goto('./#/journal-editor')
  await page.getByTestId('journal-title').fill('Safe test')
  await page.getByTestId('journal-markdown').fill('**Safe preview**')
  await expect(page.locator('.markdown-body strong')).toHaveText('Safe preview')
  await page.getByTestId('save-journal').click()
  await expect(page.getByTestId('journal-save-status')).toContainText(/保存在|Saved|保存/)
  await expect(page.getByRole('link', { name: /阅读文章|Read entry|記事を読む/ })).toBeVisible()
})

test('journal saves selectable versions and displays a safe text diff', async ({ page }) => {
  await page.goto('./#/journal-editor')
  await page.getByTestId('journal-title').fill('First title')
  await page.getByTestId('journal-markdown').fill('Anchor one\nRemoved draft line\nAnchor two\nOld body text\nAnchor three')
  await page.getByTestId('save-journal').click()
  await expect(page.getByTestId('journal-version-diff-message')).toContainText('至少保存两个版本')

  await page.getByTestId('journal-title').fill('Updated title')
  await page.getByTestId('journal-markdown').fill('Anchor one\nAnchor two\nUpdated body text\nAnchor three\nAdded draft line')
  await page.getByTestId('save-journal').click()
  const comparison = page.getByTestId('journal-version-comparison')
  const versionA = comparison.getByTestId('journal-version-a')
  const versionB = comparison.getByTestId('journal-version-b')
  await expect(versionA.locator('option')).toHaveCount(2)
  await expect(versionB.locator('option')).toHaveCount(2)
  await expect(comparison.getByTestId('journal-version-diff')).toBeVisible()
  await expect(comparison.locator('.diff-deleted')).toContainText('Removed draft line')
  await expect(comparison.locator('.diff-added')).toContainText('Added draft line')
  await expect(comparison.locator('.diff-rewritten')).toContainText('Old body text')
  await expect(comparison.locator('.diff-rewritten')).toContainText('Updated body text')
  await expect(comparison.locator('.diff-rewritten')).toContainText('First title')
  await expect(comparison.locator('.diff-rewritten')).toContainText('Updated title')

  const savedBeforeComparison = await page.evaluate(() => localStorage.getItem('momo-journal-v2'))
  await versionA.selectOption('2')
  await versionB.selectOption('2')
  await expect(comparison.getByTestId('journal-version-diff-message')).toContainText('没有文字差异')
  await versionA.selectOption('1')
  await versionB.selectOption('2')
  expect(await page.evaluate(() => localStorage.getItem('momo-journal-v2'))).toBe(savedBeforeComparison)

  await page.evaluate(() => localStorage.setItem('momo-journal-v2', JSON.stringify([{
    id: 'local-empty-revisions',
    title: '',
    markdown: '',
    date: '2026-01-01',
    versions: [
      { id: '1', number: 1, title: '', markdown: '', date: '2026-01-01' },
      { id: '2', number: 2, title: '', markdown: '', date: '2026-01-02' },
    ],
  }])))
  await page.goto('./#/journal-editor/local-empty-revisions')
  await page.reload()
  await expect(page.getByTestId('journal-version-diff-message')).toHaveText('这两个版本都没有可比较的文字内容。')
})

test('375px layout has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('./#/')
  const sizes = await page.evaluate(() => ({ body: document.body.scrollWidth, viewport: window.innerWidth }))
  expect(sizes.body).toBeLessThanOrEqual(sizes.viewport)
  await page.getByRole('button', { name: /打开菜单|Open menu/ }).click()
  await expect(page.getByRole('link', { name: /画板|Sketchbook/ })).toBeVisible()
})
