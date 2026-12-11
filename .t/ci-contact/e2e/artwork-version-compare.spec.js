import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('委托校稿可用滑块对比同尺寸修订稿，并排查看异尺寸版本', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  const clientName = `版本对比客户-${Date.now()}`

  await page.goto('./#/commission')
  await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill('compare@example.test')
  await page.getByTestId('commission-idea').fill('请绘制花园插画，并依照校稿意见调整花朵与构图。')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByRole('status')).toContainText('已保存')

  await page.getByRole('link', { name: /画室工作台/ }).click()
  await expect(page).toHaveURL(/#\/commission-inbox$/)
  const commission = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  await expect(commission).toBeVisible()
  const board = commission.getByTestId('revision-pin-board')
  const galleryImage = board.getByTestId('revision-artwork-image')
  const upload = board.getByTestId('revision-version-upload')
  const imageFiles = [
    'revision-compare-before.svg',
    'revision-compare-after.svg',
    'revision-compare-different-size-before.svg',
    'revision-compare-different-size-after.svg',
  ]

  for (const fileName of imageFiles) {
    await upload.setInputFiles(`e2e/fixtures/${fileName}`)
    await expect(galleryImage).toHaveAttribute('alt', fileName)
  }

  const versionIds = await board.getByTestId('revision-version-select').locator('option').evaluateAll((options) =>
    options.map((option) => option.value).filter(Boolean),
  )
  expect(versionIds).toHaveLength(4)
  await board.getByTestId('version-compare-open').click()
  const comparison = board.getByTestId('artwork-version-compare')
  const beforeSelect = comparison.getByTestId('version-compare-before')
  const afterSelect = comparison.getByTestId('version-compare-after')

  await beforeSelect.selectOption(versionIds[0])
  await afterSelect.selectOption(versionIds[1])
  await expect(comparison.getByTestId('comparison-mode-slider')).toHaveAttribute('aria-pressed', 'true')
  await expect(beforeSelect.locator('option:checked')).toContainText('版本 1')
  await expect(afterSelect.locator('option:checked')).toContainText('版本 2')
  await expect(comparison.locator('figcaption time')).toHaveCount(2)
  await expect(comparison.locator('figcaption time').first()).toHaveText(/\d{1,2}:\d{2}/)
  await expect(comparison.locator('figcaption time').last()).toHaveText(/\d{1,2}:\d{2}/)

  const beforeImage = comparison.getByTestId('comparison-before-image')
  const afterImage = comparison.getByTestId('comparison-after-image')
  await expect.poll(() => beforeImage.evaluate((image) => image.naturalWidth)).toBe(320)
  await expect.poll(() => afterImage.evaluate((image) => image.naturalWidth)).toBe(320)
  for (const [image, fileName] of [[beforeImage, imageFiles[0]], [afterImage, imageFiles[1]]]) {
    const original = await readFile(`e2e/fixtures/${fileName}`)
    await expect(image).toHaveAttribute('src', `data:image/svg+xml;base64,${original.toString('base64')}`)
  }
  await comparison.getByTestId('comparison-mode-side-by-side').click()
  const beforeImagePixels = await beforeImage.screenshot()
  const afterImagePixels = await afterImage.screenshot()
  expect(beforeImagePixels.equals(afterImagePixels)).toBe(false)
  await comparison.getByTestId('comparison-mode-slider').click()

  const slider = comparison.getByTestId('version-compare-slider')
  await slider.scrollIntoViewIfNeeded()
  const sliderBounds = await slider.boundingBox()
  const dragY = sliderBounds.y + sliderBounds.height / 2
  const startX = sliderBounds.x + sliderBounds.width * 0.25
  const endX = sliderBounds.x + sliderBounds.width * 0.72
  if (testInfo.project.name === 'mobile-chromium') {
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: startX, y: dragY }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: endX, y: dragY }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await session.detach()
  } else {
    await page.mouse.move(startX, dragY)
    await page.mouse.down()
    await page.mouse.move(endX, dragY, { steps: 5 })
    await page.mouse.up()
  }
  await expect(slider).toHaveValue('72')
  await expect(comparison.locator('.after-layer')).toHaveAttribute('style', /72%/)

  const zoom = comparison.getByTestId('comparison-zoom')
  await zoom.focus()
  await zoom.press('ArrowRight')
  await zoom.press('ArrowRight')
  await expect(zoom).toHaveValue('150')
  await expect(beforeImage.locator('xpath=..')).toHaveAttribute('style', /scale\(1\.5\)/)
  await expect(afterImage.locator('xpath=..')).toHaveAttribute('style', /scale\(1\.5\)/)

  await comparison.getByTestId('comparison-pan-toggle').click()
  const stage = comparison.getByTestId('comparison-slider-view').locator('.compare-slider-stage')
  await stage.scrollIntoViewIfNeeded()
  const stageBounds = await stage.boundingBox()
  const panStartX = stageBounds.x + stageBounds.width / 2
  const panStartY = stageBounds.y + stageBounds.height / 2
  if (testInfo.project.name === 'mobile-chromium') {
    const session = await page.context().newCDPSession(page)
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: panStartX, y: panStartY }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: panStartX + 24, y: panStartY + 16 }] })
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await session.detach()
  } else {
    await page.mouse.move(panStartX, panStartY)
    await page.mouse.down()
    await page.mouse.move(panStartX + 24, panStartY + 16)
    await page.mouse.up()
  }
  await expect(beforeImage.locator('xpath=..')).toHaveAttribute('style', /translate\(24px, 16px\)/)
  await expect(afterImage.locator('xpath=..')).toHaveAttribute('style', /translate\(24px, 16px\)/)
  await comparison.getByTestId('comparison-reset').click()
  await expect(zoom).toHaveValue('100')
  await expect(slider).toHaveValue('50')
  await expect(beforeImage.locator('xpath=..')).toHaveAttribute('style', /translate\(0px, 0px\) scale\(1\)/)
  await expect(afterImage.locator('xpath=..')).toHaveAttribute('style', /translate\(0px, 0px\) scale\(1\)/)
  await testInfo.attach('同尺寸花朵修订滑动对比', { body: await stage.screenshot(), contentType: 'image/png' })

  await beforeSelect.selectOption(versionIds[2])
  await afterSelect.selectOption(versionIds[3])
  await expect(comparison.getByTestId('comparison-mode-side-by-side')).toHaveAttribute('aria-pressed', 'true')
  await expect(comparison.getByTestId('comparison-side-by-side')).toBeVisible()
  await expect(comparison.getByTestId('comparison-fit-note')).toBeVisible()
  await expect(comparison.getByTestId('comparison-slider-view')).toHaveCount(0)
  const differentlySizedImages = [
    comparison.getByTestId('comparison-before-image'),
    comparison.getByTestId('comparison-after-image'),
  ]
  for (const image of differentlySizedImages) {
    await expect.poll(() => image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0)
    const naturalSize = await image.evaluate((element) => ({ width: element.naturalWidth, height: element.naturalHeight }))
    const renderedSize = await image.boundingBox()
    expect(Math.abs(renderedSize.width / renderedSize.height - naturalSize.width / naturalSize.height)).toBeLessThan(0.02)
  }
  await testInfo.attach('异尺寸构图修订并排查看', { body: await comparison.getByTestId('comparison-side-by-side').screenshot(), contentType: 'image/png' })

  const selectedGalleryImage = await galleryImage.getAttribute('src')
  await board.getByTestId('version-compare-open').click()
  await expect(comparison).toHaveCount(0)
  await expect(board.getByTestId('version-compare-open')).toHaveAttribute('aria-expanded', 'false')
  await expect(galleryImage).toBeVisible()
  await expect(galleryImage).toHaveAttribute('src', selectedGalleryImage)
})
