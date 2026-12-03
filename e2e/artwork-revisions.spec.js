import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const example = fileURLToPath(new URL('../public/artwork-review-example.svg', import.meta.url))

test('artwork review pins persist, resolve, and round-trip through portable exports', async ({ page }, testInfo) => {
  await page.goto('/#/artwork-review')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('artwork-upload-input').setInputFiles(example)

  const image = page.getByTestId('artwork-image')
  await expect(image).toBeVisible()
  const box = await image.boundingBox()
  await image.click({ position: { x: box.width * 0.28, y: box.height * 0.34 } })
  await image.click({ position: { x: box.width * 0.72, y: box.height * 0.68 } })
  await expect(page.getByTestId('artwork-pin')).toHaveCount(2)
  await page.getByTestId('request-note').nth(0).fill('Move the left sleeve seam inward.')
  await page.getByTestId('request-note').nth(1).fill('Keep this highlight softer.')

  await page.reload()
  await expect(page.getByTestId('artwork-pin')).toHaveCount(2)
  await expect(page.getByTestId('request-note').nth(0)).toHaveValue('Move the left sleeve seam inward.')
  const firstPin = page.getByTestId('artwork-pin').first()
  const normalizedPosition = await firstPin.getAttribute('style')
  const originalViewport = page.viewportSize()
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(firstPin).toHaveAttribute('style', normalizedPosition)
  await page.setViewportSize(originalViewport)
  await page.getByTestId('mark-addressed').nth(0).click()
  await expect(page.getByTestId('request-status').nth(0)).toHaveText('Addressed')

  const bundleDownload = page.waitForEvent('download')
  await page.getByTestId('export-bundle').click()
  const bundleFile = await bundleDownload
  const bundleText = await readFile(await bundleFile.path(), 'utf8')
  const bundle = JSON.parse(bundleText)
  expect(bundle.image.name).toBe('artwork-review-example.svg')
  expect(bundle.requests).toHaveLength(2)
  expect(bundle.requests.filter(request => request.status === 'addressed')).toHaveLength(1)

  const sheetDownload = page.waitForEvent('download')
  await page.getByTestId('export-sheet').click()
  const sheetFile = await sheetDownload
  const sheet = await readFile(await sheetFile.path(), 'utf8')
  expect(sheet).toContain('artwork-review-example.svg')
  expect(sheet).toContain('Move the left sleeve seam inward.')
  expect(sheet).toMatch(/Addressed|addressed/)
  expect(sheet).toContain('<img')
  await page.getByTestId('request-note').nth(1).fill('Changed after the exported review.')
  await page.getByTestId('import-bundle-input').setInputFiles({
    name: 'review-bundle.json',
    mimeType: 'application/json',
    buffer: Buffer.from(bundleText),
  })
  await expect(page.getByTestId('request-note').nth(1)).toHaveValue('Keep this highlight softer.')
  await expect(page.getByTestId('request-status').nth(0)).toHaveText('Addressed')
  await expect(page.getByTestId('artwork-pin')).toHaveCount(2)
  await page.setContent(sheet)
  await expect(page.locator('.artwork img')).toBeVisible()
  await expect(page.locator('.requests article')).toHaveCount(2)
  await page.screenshot({ path: testInfo.outputPath('artwork-review-sheet.png'), fullPage: true })
})
