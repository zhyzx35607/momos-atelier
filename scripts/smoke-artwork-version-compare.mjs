import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const port = Number(process.env.ARTWORK_VERSION_COMPARE_PORT || 4193)
const appUrl = `http://127.0.0.1:${port}/momos-atelier/`
const clientName = 'Artwork Compare Smoke Client'
const pinNote = 'Keep this highlight on the first version.'

function svg(width, height, fill, detail) {
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${fill}"/><circle cx="${width / 2}" cy="${height / 2}" r="${Math.min(width, height) / 4}" fill="${detail}"/><text x="12" y="24" font-size="16" fill="#24202c">${width} × ${height}</text></svg>`)
}

function startApp() {
  const server = spawn(process.execPath, [
    'node_modules/vite/bin/vite.js',
    '--host', '127.0.0.1',
    '--port', String(port),
    '--strictPort',
  ], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  let output = ''
  server.stdout.setEncoding('utf8').on('data', chunk => { output += chunk })
  server.stderr.setEncoding('utf8').on('data', chunk => { output += chunk })
  return { server, getOutput: () => output }
}

async function waitForApp(server, getOutput) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite stopped before starting.\n${getOutput()}`)
    try {
      const response = await fetch(appUrl)
      if (response.ok) return
    } catch { /* Vite is still starting. */ }
    await delay(250)
  }
  throw new Error(`Vite did not start at ${appUrl}.\n${getOutput()}`)
}

async function selectEnglish(page) {
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
}

async function exerciseComparison(page, board, firstVersionId, secondVersionId, testSlider = true) {
  await board.getByTestId('version-compare-open').click()
  const compare = board.getByTestId('artwork-version-compare')
  await expect(compare).toBeVisible()

  const before = compare.getByTestId('version-compare-before')
  const after = compare.getByTestId('version-compare-after')
  await before.selectOption(firstVersionId)
  await after.selectOption(secondVersionId)
  await expect(compare).toContainText('Version 1')
  await expect(compare).toContainText('Version 2')
  const beforeImage = compare.getByTestId('comparison-before-image')
  const afterImage = compare.getByTestId('comparison-after-image')
  await beforeImage.evaluate(image => image.decode())
  await afterImage.evaluate(image => image.decode())
  assert.deepEqual(await beforeImage.evaluate(image => [image.naturalWidth, image.naturalHeight]), [320, 200])
  assert.deepEqual(await afterImage.evaluate(image => [image.naturalWidth, image.naturalHeight]), [200, 320])

  const fit = compare.getByTestId('version-compare-fit')
  await expect(fit).toBeVisible()
  const fitOptions = await fit.locator('option').evaluateAll(options => options.map(option => option.value).filter(Boolean))
  assert.ok(fitOptions.length >= 2, 'Unequal image dimensions should expose an explicit fit mode.')
  const currentFit = await fit.inputValue()
  const alternateFit = fitOptions.find(value => value !== currentFit)
  await fit.selectOption(alternateFit)
  await expect(fit).toHaveValue(alternateFit)

  await compare.getByTestId('comparison-mode-side-by-side').click()
  const sideBySide = compare.getByTestId('comparison-side-by-side')
  await expect(sideBySide).toBeVisible()
  await expect(sideBySide.locator('figcaption time')).toHaveCount(2)
  await expect(sideBySide.locator('figure').nth(0).locator('.compare-pin')).toHaveCount(1)
  await expect(sideBySide.locator('figure').nth(1).locator('.compare-pin')).toHaveCount(0)
  await compare.getByTestId('comparison-mode-slider').click()
  await expect(compare.getByTestId('comparison-slider-view')).toBeVisible()

  if (!testSlider) return
  const slider = compare.getByTestId('version-compare-slider')
  await expect(slider).toBeVisible()
  const startValue = Number(await slider.inputValue())
  await slider.focus()
  await slider.press('ArrowRight')
  const keyboardValue = Number(await slider.inputValue())
  assert.ok(keyboardValue > startValue, `ArrowRight should move the comparison slider (${startValue} → ${keyboardValue}).`)

  const clickBounds = await slider.boundingBox()
  assert.ok(clickBounds?.width > 20, 'The comparison slider should have a draggable track.')
  await slider.click({ position: { x: clickBounds.width * 0.3, y: clickBounds.height / 2 } })
  const dragStart = Number(await slider.inputValue())
  const dragBounds = await slider.boundingBox()
  assert.ok(dragBounds?.width > 20, 'The comparison slider should remain draggable after scrolling into view.')
  await pageMouseDrag(page, dragBounds, 0.3, 0.8)
  const dragEnd = Number(await slider.inputValue())
  assert.ok(dragEnd > dragStart, `Dragging the slider right should reveal more of the after image (${dragStart} → ${dragEnd}).`)
}

async function pageMouseDrag(page, bounds, from, to) {
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(bounds.x + bounds.width * from, y)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * to, y, { steps: 8 })
  await page.mouse.up()
}

let browser
let serverProcess

try {
  const app = startApp()
  serverProcess = app.server
  await waitForApp(app.server, app.getOutput)
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  await page.goto(`${appUrl}#/commission`)
  await selectEnglish(page)
  await page.locator('input[name="artworkType"][value="character"]').check()
  await page.getByTestId('commission-size').selectOption('medium')
  await page.getByTestId('commission-usage').selectOption('personal')
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill('artwork-compare-smoke@example.test')
  await page.getByTestId('commission-idea').fill('A small garden study with two versions to compare.')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByRole('status')).toContainText('Saved to the studio inbox')

  await page.getByRole('link', { name: /Artist workspace/ }).click()
  await page.waitForURL(/#\/commission-inbox$/)
  await selectEnglish(page)
  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await expect(brief).toBeVisible()
  await brief.getByTestId('quote-title').fill('Garden comparison study')
  await brief.getByTestId('quote-scope').fill('Two artwork versions for client review.')
  await brief.getByTestId('quote-estimate').fill('300')
  await brief.getByTestId('quote-currency').fill('USD')
  await brief.getByTestId('quote-deadline').fill('2027-04-30')
  await brief.getByTestId('quote-revisions').fill('2')
  await brief.getByTestId('quote-send').click()
  const clientPortalLink = await brief.getByTestId('share-link').inputValue()

  const artistBoard = brief.getByTestId('revision-pin-board')
  const upload = artistBoard.getByTestId('revision-version-upload')
  await upload.setInputFiles({ name: 'compare-before.svg', mimeType: 'image/svg+xml', buffer: svg(320, 200, '#f3b6c6', '#80566b') })
  await expect(artistBoard.getByTestId('revision-artwork-image')).toBeVisible()
  await upload.setInputFiles({ name: 'compare-after.svg', mimeType: 'image/svg+xml', buffer: svg(200, 320, '#a8d8c0', '#54765e') })

  const versionSelect = artistBoard.getByTestId('revision-version-select')
  await expect(versionSelect.locator('option')).toHaveCount(2)
  const versionIds = await versionSelect.locator('option').evaluateAll(options => options.map(option => option.value))
  const [firstVersionId, secondVersionId] = versionIds

  await versionSelect.selectOption(firstVersionId)
  const image = artistBoard.getByTestId('revision-artwork-image')
  const imageBounds = await image.boundingBox()
  await image.click({ position: { x: imageBounds.width * 0.35, y: imageBounds.height * 0.4 } })
  await artistBoard.getByTestId('revision-comment-input').fill(pinNote)
  await artistBoard.getByTestId('revision-comment-submit').click()
  await expect(artistBoard.getByTestId('revision-pin')).toHaveCount(1)
  await versionSelect.selectOption(secondVersionId)
  await expect(artistBoard.getByTestId('revision-pin')).toHaveCount(0)
  await versionSelect.selectOption(firstVersionId)
  await expect(artistBoard.getByTestId('revision-pin')).toHaveCount(1)

  await exerciseComparison(page, artistBoard, firstVersionId, secondVersionId)

  const clientPage = await context.newPage()
  await clientPage.goto(clientPortalLink)
  await selectEnglish(clientPage)
  const clientBoard = clientPage.getByTestId('client-revision-history').getByTestId('revision-pin-board')
  await expect(clientBoard.getByTestId('revision-version-select').locator('option')).toHaveCount(2)
  await clientBoard.getByTestId('revision-version-select').selectOption(firstVersionId)
  await expect(clientBoard.getByTestId('revision-pin')).toHaveCount(1)
  await exerciseComparison(clientPage, clientBoard, firstVersionId, secondVersionId)

  await brief.getByTestId(/^delivery-editor-/).click()
  await page.waitForURL(/#\/delivery-editor\/[^/?]+$/)
  const editor = page.getByTestId('delivery-editor')
  await editor.getByTestId('delivery-load-example').click()
  await editor.getByTestId('delivery-file-final').check()
  await editor.getByTestId('delivery-publish').click()
  await expect(editor.getByRole('status')).toContainText(/saved in this browser|published/i)
  const deliveryLink = await editor.getByTestId('delivery-share-link').inputValue()

  await clientPage.goto(deliveryLink)
  await selectEnglish(clientPage)
  const galleryBoard = clientPage.getByTestId('client-revision-review').getByTestId('revision-pin-board')
  await expect(galleryBoard.getByTestId('revision-version-select').locator('option')).toHaveCount(2)
  await exerciseComparison(clientPage, galleryBoard, firstVersionId, secondVersionId, false)

  console.log('Artwork version comparison smoke passed for the artist, authorized client portal, and published client gallery, including unequal-size fit, linked version pins, and pointer and keyboard slider controls.')
  await clientPage.close()
  await context.close()
} finally {
  await browser?.close()
  if (serverProcess && serverProcess.exitCode === null) {
    serverProcess.kill('SIGTERM')
    await Promise.race([
      new Promise(resolve => serverProcess.once('exit', resolve)),
      delay(5_000),
    ])
    if (serverProcess.exitCode === null) serverProcess.kill('SIGKILL')
  }
}
