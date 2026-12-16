import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'
import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('../', import.meta.url))
const samplePath = join(root, 'public/artwork-palette-smoke.svg')
const sampleText = await readFile(samplePath, 'utf8')
const sampleBytes = Buffer.from(sampleText)
const sampleLicense = await readFile(`${samplePath.slice(0, -4)}.LICENSE.txt`, 'utf8')
assert.match(sampleLicense, /CC0 1\.0/i, 'The sample artwork has a clear open-license attribution')

function suppliedAppUrl() {
  const argumentIndex = process.argv.indexOf('--base-url')
  return process.env.ARTWORK_PALETTES_BASE_URL || (argumentIndex >= 0 ? process.argv[argumentIndex + 1] : '')
}

function appUrl(supplied, port) {
  const url = new URL(supplied || `http://127.0.0.1:${port}/momos-atelier/`)
  const path = url.pathname.replace(/\/+$/, '')
  if (!path.endsWith('/momos-atelier')) url.pathname = `${path}/momos-atelier/`.replace(/^\/+/, '/')
  else url.pathname = `${path}/`
  return url.toString()
}

async function unusedPort() {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', resolve)
  })
  const { port } = probe.address()
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()))
  return port
}

function rgbFromHex(hex) {
  return hex.slice(1).match(/.{2}/g).map((part) => Number.parseInt(part, 16))
}

async function paletteRows(page) {
  return page.locator('[data-testid^="palette-color-"]').count()
}

async function swatches(page) {
  const count = await paletteRows(page)
  const values = []
  for (let index = 0; index < count; index++) {
    values.push(await page.getByTestId(`palette-color-${index}`).inputValue())
  }
  return values.map((hex) => hex.toLowerCase())
}

async function swatchNames(page) {
  const count = await paletteRows(page)
  const names = []
  for (let index = 0; index < count; index++) {
    names.push(await page.getByTestId(`palette-name-${index}`).inputValue())
  }
  return names
}

async function setColor(locator, hex) {
  await locator.evaluate((input, value) => {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, hex)
}

async function clickSwatch(page, expectedHex) {
  const canvas = page.getByTestId('palette-image')
  const pixel = await canvas.evaluate((element) => {
    const x = Math.floor(element.width * 0.75)
    const y = Math.floor(element.height * 0.25)
    const [red, green, blue, alpha] = element.getContext('2d').getImageData(x, y, 1, 1).data
    return { x, y, red, green, blue, alpha, width: element.width, height: element.height }
  })
  assert.deepEqual([pixel.red, pixel.green, pixel.blue, pixel.alpha], [...rgbFromHex(expectedHex), 255], 'The eyedropper target is the expected opaque sample pixel')

  const bounds = await canvas.boundingBox()
  assert.ok(bounds && bounds.width > 0 && bounds.height > 0, 'The artwork canvas is visible for eyedropper selection')
  const before = await paletteRows(page)
  await canvas.click({ position: { x: bounds.width * 0.75, y: bounds.height * 0.25 } })
  await page.waitForFunction((count) => document.querySelectorAll('[data-testid^="palette-color-"]').length === count + 1, before)
  const colors = await swatches(page)
  assert.equal(colors.at(-1), expectedHex.toLowerCase(), 'Eyedropper adds the exact sampled pixel color')
}

async function readPngColors(page, bytes, expectedHexes) {
  const encoded = Buffer.from(bytes).toString('base64')
  return page.evaluate(async ({ encoded, expectedHexes }) => {
    const raw = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0))
    const image = await createImageBitmap(new Blob([raw], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, image.width, image.height).data
    const present = expectedHexes.map((hex) => {
      const red = Number.parseInt(hex.slice(1, 3), 16)
      const green = Number.parseInt(hex.slice(3, 5), 16)
      const blue = Number.parseInt(hex.slice(5, 7), 16)
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index] === red && pixels[index + 1] === green && pixels[index + 2] === blue && pixels[index + 3] === 255) return true
      }
      return false
    })
    image.close()
    return present
  }, { encoded, expectedHexes })
}

async function download(page, testId) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.getByTestId(testId).click(),
  ])
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}

async function runProfile(browser, profile) {
  const mobile = profile === 'mobile'
  const context = await browser.newContext({
    acceptDownloads: true,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 960 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  const page = await context.newPage()
  const base = appBaseUrl
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin })
  await page.goto(`${base}#/works`)
  await page.getByRole('combobox', { name: /语言|Language|言語/ }).selectOption('en-US')
  await page.locator('button[data-testid="work-card-sakura-dream"]').click()
  await page.getByTestId('open-artwork-colors').click()
  await page.getByTestId('palette-editor').waitFor({ state: 'visible' })
  await page.getByTestId('palette-image-file').setInputFiles(samplePath)
  const colorInputs = page.locator('[data-testid^="palette-color-"]')
  await colorInputs.first().waitFor({ state: 'visible' })
  await page.waitForFunction(() => {
    const canvas = document.querySelector('[data-testid="palette-image"]')
    return canvas instanceof HTMLCanvasElement && canvas.width === 320 && canvas.height === 200
  })

  const extracted = await swatches(page)
  assert.ok(extracted.length >= 2, 'The uploaded artwork produces an extracted starting palette')
  assert.ok(extracted.includes('#d85b72') || extracted.includes('#4a8e73'), 'The extracted palette includes a flat color from the sample artwork')
  await clickSwatch(page, '#4a8e73')

  const originalCount = await paletteRows(page)
  await page.getByTestId('palette-add').click()
  await page.waitForFunction((count) => document.querySelectorAll('[data-testid^="palette-color-"]').length === count + 1, originalCount)
  const addedIndex = originalCount
  await setColor(page.getByTestId(`palette-color-${addedIndex}`), '#1268ab')
  await page.getByTestId(`palette-name-${addedIndex}`).fill('Studio Blue')
  await page.getByTestId(`palette-move-up-${addedIndex}`).click()
  let names = await swatchNames(page)
  assert.equal(names.at(-2), 'Studio Blue', 'The new swatch can be reordered')
  assert.equal((await swatches(page)).at(-2), '#1268ab', 'The edited swatch color moves with its name')

  const reorderedCount = await paletteRows(page)
  await page.getByTestId('palette-add').click()
  await page.waitForFunction((count) => document.querySelectorAll('[data-testid^="palette-color-"]').length === count + 1, reorderedCount)
  await page.getByTestId(`palette-remove-${reorderedCount}`).click()
  await page.waitForFunction((count) => document.querySelectorAll('[data-testid^="palette-color-"]').length === count, reorderedCount)

  const savedSwatches = await swatches(page)
  names = await swatchNames(page)
  assert.ok(savedSwatches.includes('#1268ab'), 'Swatch editing is reflected before saving')
  await page.getByTestId('palette-name').fill(`Palette Smoke ${profile}`)
  await page.getByTestId('palette-save').click()
  await page.waitForFunction((label) => [...document.querySelector('[data-testid="palette-open"]').options].some((option) => option.textContent.includes(label)), `Palette Smoke ${profile}`)
  await page.getByTestId('palette-new').click()
  await page.getByTestId('palette-name').fill(`Palette Archive ${profile}`)
  await page.getByTestId('palette-save').click()
  await page.waitForFunction((label) => [...document.querySelector('[data-testid="palette-open"]').options].some((option) => option.textContent.includes(label)), `Palette Archive ${profile}`)

  await page.reload()
  await page.getByTestId('open-artwork-colors').click()
  await page.getByTestId('palette-editor').waitFor({ state: 'visible' })
  const savedOption = page.getByTestId('palette-open').locator('option').filter({ hasText: `Palette Smoke ${profile}` }).first()
  const savedId = await savedOption.getAttribute('value')
  assert.ok(savedId, 'The saved palette is available after reloading the artwork')
  await page.getByTestId('palette-open').selectOption(savedId)
  await page.waitForFunction((hex) => [...document.querySelectorAll('[data-testid^="palette-color-"]')].some((input) => input.value.toLowerCase() === hex), '#1268ab')
  assert.deepEqual(await swatches(page), savedSwatches, 'The saved palette reopens with its edited swatch order and colors')
  assert.deepEqual(await swatchNames(page), names, 'Swatch names persist with the saved palette')
  assert.equal(await page.getByTestId('palette-name').inputValue(), `Palette Smoke ${profile}`)
  for (let index = 0; index < savedSwatches.length; index++) {
    assert.equal((await page.getByTestId(`palette-rgb-${index}`).textContent()).trim(), `RGB ${rgbFromHex(savedSwatches[index]).join(', ')}`, 'Visible RGB values match each HEX swatch')
  }
  const blueIndex = names.indexOf('Studio Blue')
  assert.ok(blueIndex >= 0, 'The edited swatch name remains available for copying')
  await page.getByTestId(`palette-copy-${blueIndex}`).click()
  assert.equal(await page.evaluate(() => navigator.clipboard.readText()), '#1268AB', 'One-click copy places the swatch HEX value on the clipboard')

  const expected = savedSwatches
  const png = await download(page, 'palette-export-png')
  const css = await download(page, 'palette-export-css')
  const json = await download(page, 'palette-export-json')
  assert.match(png.name, /\.png$/i)
  assert.match(css.name, /\.css$/i)
  assert.match(json.name, /\.json$/i)
  const jsonPalette = JSON.parse(json.bytes.toString('utf8'))
  assert.deepEqual(jsonPalette.swatches.map((swatch) => swatch.hex.toLowerCase()), expected, 'JSON export colors match the saved palette order')
  jsonPalette.swatches.forEach((swatch, index) => assert.deepEqual(swatch.rgb, rgbFromHex(expected[index]), 'JSON RGB channels match each HEX value'))
  assert.match(css.bytes.toString('utf8'), /--color-studio-blue:\s*#1268ab/i, 'CSS exports the edited swatch under its normalized name')
  for (const hex of expected) assert.match(css.bytes.toString('utf8'), new RegExp(`${hex}\\b`, 'i'), `CSS includes ${hex}`)
  assert.ok((await readPngColors(page, png.bytes, expected)).every(Boolean), 'PNG card pixels contain each saved swatch color')

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('momo-artwork-palettes') || '{}'))
  assert.equal(stored.version, 1, 'The saved palette uses the versioned project store')
  const projectPalettes = stored.projects?.['sakura-dream'] || []
  assert.ok(projectPalettes.some((palette) => palette.name === `Palette Smoke ${profile}`), 'The edited palette persists in project storage')
  assert.ok(projectPalettes.some((palette) => palette.name === `Palette Archive ${profile}`), 'A second named palette can also be saved for the project')

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  assert.equal(overflow, false, `${profile} palette editor fits its viewport without horizontal overflow`)
  await page.getByRole('button', { name: /close palette editor/i }).click()
  await page.getByRole('button', { name: /close work details/i }).click()
  if (mobile) await page.getByRole('button', { name: /open menu/i }).click()
  await page.getByRole('link', { name: 'Palettes' }).click()
  await page.getByRole('button', { name: `Open Palette Smoke ${profile}` }).click()
  await page.getByTestId('palette-editor').waitFor({ state: 'visible' })
  assert.equal(await page.getByTestId('palette-open').inputValue(), savedId, 'The reopened palette is selected in the saved-palettes control')
  assert.deepEqual(await swatches(page), savedSwatches, 'The saved-palettes route reopens the edited palette')
  assert.equal(await page.getByTestId('palette-name').inputValue(), `Palette Smoke ${profile}`)
  await context.close()
  process.stdout.write(`${profile}: artwork extraction, eyedropper, editing, persistence, and PNG/CSS/JSON exports passed\n`)
}

const suppliedBase = suppliedAppUrl()
const appPort = suppliedBase ? null : process.env.ARTWORK_PALETTES_SMOKE_PORT || await unusedPort()
const appBaseUrl = appUrl(suppliedBase, appPort)
const server = suppliedBase ? null : spawn(process.execPath, [
  'node_modules/vite/bin/vite.js',
  '--host', '127.0.0.1',
  '--port', String(appPort),
  '--strictPort',
  '--bypass-lock',
], {
  cwd: root,
  stdio: ['ignore', 'pipe', 'inherit'],
})
let startupOutput = ''
let startupError
server?.once('error', error => { startupError = error })
server?.stdout.on('data', chunk => {
  process.stdout.write(chunk)
  startupOutput += stripVTControlCharacters(chunk.toString())
})
let browser

try {
  const deadline = Date.now() + 30_000
  let ready = false
  while (Date.now() < deadline) {
    if (startupError) throw startupError
    if (server && (server.exitCode !== null || server.signalCode !== null)) {
      throw new Error(`Vite exited with code ${server.exitCode ?? server.signalCode}`)
    }
    if (!server || startupOutput.includes(appBaseUrl)) {
      try {
        const response = await fetch(appBaseUrl, { signal: AbortSignal.timeout(1000) })
        if (response.ok) {
          ready = true
          break
        }
      } catch {}
    }
    await delay(100)
  }
  assert.equal(ready, true, `The booted app is reachable at ${appBaseUrl}`)
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox'],
  })
  await runProfile(browser, 'desktop')
  await runProfile(browser, 'mobile')
  process.stdout.write(`Palette smoke passed. The uploaded sample is ${sampleBytes.length} bytes and licensed under CC0 1.0.\n`)
} finally {
  await browser?.close()
  if (server?.exitCode === null) {
    server.kill('SIGTERM')
    await Promise.race([
      new Promise((resolve) => server.once('exit', resolve)),
      delay(5_000),
    ])
    if (server.exitCode === null) server.kill('SIGKILL')
  }
}
