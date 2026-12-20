import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test.use({ reducedMotion: 'reduce' })

test('两组实际修订图片均支持并排查看和鼠标或触屏滑动对比', async ({ page }, testInfo) => {
  test.setTimeout(240_000)
  const clientName = `版本对比客户-${Date.now()}`
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))

  await page.goto('./#/commission')
  await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill('compare@example.test')
  await page.getByTestId('commission-idea').fill('请绘制花园插画，并依照校稿意见调整花朵与构图。')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByTestId('commission-submit-status')).toContainText('已保存')

  await page.getByRole('link', { name: /画室工作台/ }).click()
  await expect(page).toHaveURL(/#\/commission-inbox$/, { timeout: 20_000 })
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
    await expect(galleryImage).toHaveAttribute('alt', fileName, { timeout: 15_000 })
  }

  const versionIds = await board.getByTestId('revision-version-select').locator('option').evaluateAll((options) =>
    options.map((option) => option.value).filter(Boolean),
  )
  expect(versionIds).toHaveLength(4)
  await board.getByTestId('version-compare-open').click()
  const comparison = board.getByTestId('artwork-version-compare')
  const beforeSelect = comparison.getByTestId('version-compare-before')
  const afterSelect = comparison.getByTestId('version-compare-after')

  const pairs = [
    { label: '同尺寸花朵修订', offset: 0, sizes: [[320, 220], [320, 220]], defaultMode: 'slider' },
    { label: '异尺寸构图修订', offset: 2, sizes: [[280, 200], [420, 260]], defaultMode: 'side-by-side' },
  ]

  for (const { label, offset, sizes, defaultMode } of pairs) {
    await test.step(label, async () => {
      await beforeSelect.selectOption(versionIds[offset])
      await afterSelect.selectOption(versionIds[offset + 1])
      await expect(comparison.getByTestId(`comparison-mode-${defaultMode}`)).toHaveAttribute('aria-pressed', 'true')
      await expect(beforeSelect.locator('option:checked')).toContainText(`版本 ${offset + 1}`)
      await expect(afterSelect.locator('option:checked')).toContainText(`版本 ${offset + 2}`)
      await expect(comparison.locator('figcaption time')).toHaveCount(2)
      await expect(comparison.locator('figcaption time').first()).toHaveText(/\d{1,2}:\d{2}/)
      await expect(comparison.getByTestId('comparison-fit-note')).toHaveCount(offset === 2 ? 1 : 0)

      await comparison.getByTestId('comparison-mode-side-by-side').click()
      await expect(comparison.getByTestId('comparison-side-by-side')).toBeVisible()
      await expect(comparison.getByTestId('comparison-slider-view')).toHaveCount(0)
      const images = [comparison.getByTestId('comparison-before-image'), comparison.getByTestId('comparison-after-image')]
      for (const [index, image] of images.entries()) {
        // Check the real upload bytes and decoded dimensions, rather than a placeholder or mocked image.
        const original = await readFile(`e2e/fixtures/${imageFiles[offset + index]}`)
        await expect(image).toHaveAttribute('src', `data:image/svg+xml;base64,${original.toString('base64')}`)
        await expect
          .poll(() => image.evaluate((element) => [element.naturalWidth, element.naturalHeight]), { timeout: 15_000 })
          .toEqual(sizes[index])
        const renderedSize = await image.boundingBox()
        expect(Math.abs(renderedSize.width / renderedSize.height - sizes[index][0] / sizes[index][1])).toBeLessThan(0.02)
      }
      expect((await images[0].screenshot()).equals(await images[1].screenshot())).toBe(false)
      await testInfo.attach(`${label}-并排`, { body: await comparison.getByTestId('comparison-side-by-side').screenshot(), contentType: 'image/png' })

      await comparison.getByTestId('comparison-mode-slider').click()
      await expect(comparison.getByTestId('comparison-mode-slider')).toHaveAttribute('aria-pressed', 'true')
      const slider = comparison.getByTestId('version-compare-slider')
      const stage = comparison.getByTestId('comparison-slider-view').locator('.compare-slider-stage')
      await slider.scrollIntoViewIfNeeded()
      await expect(slider).toHaveValue('50')
      const beforeDragPixels = await stage.screenshot()
      const bounds = await slider.boundingBox()
      const y = bounds.y + bounds.height / 2
      const startX = bounds.x + bounds.width * 0.25
      const endX = bounds.x + bounds.width * 0.72
      const drag = async (from, to) => {
        if (testInfo.project.use.hasTouch) {
          const session = await page.context().newCDPSession(page)
          await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...from }] })
          for (let step = 1; step <= 5; step += 1) {
            await session.send('Input.dispatchTouchEvent', {
              type: 'touchMove',
              touchPoints: [{ id: 1, x: from.x + (to.x - from.x) * step / 5, y: from.y + (to.y - from.y) * step / 5 }],
            })
          }
          await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
          await session.detach()
        } else {
          await page.mouse.move(from.x, from.y)
          await page.mouse.down()
          await page.mouse.move(to.x, to.y, { steps: 5 })
          await page.mouse.up()
        }
      }
      await drag({ x: startX, y }, { x: endX, y })
      // Narrow touch screens can round pointer coordinates by 1–2%.
      await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThanOrEqual(70)
      const position = Number(await slider.inputValue())
      expect(position).toBeLessThanOrEqual(74)
      await expect(comparison.locator('.after-layer')).toHaveAttribute('style', new RegExp(`${position}%`))
      await expect(comparison.locator('.compare-divider')).toHaveAttribute('style', new RegExp(`${position}%`))
      const afterDragPixels = await stage.screenshot()
      expect(beforeDragPixels.equals(afterDragPixels)).toBe(false)
      await testInfo.attach(`${label}-拖动后`, { body: afterDragPixels, contentType: 'image/png' })

      const canvases = comparison.locator('.image-canvas')
      const transforms = () => canvases.evaluateAll((elements) => elements.map((element) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform)
        return { scale: matrix.a, x: matrix.e, y: matrix.f }
      }))
      const initialTransforms = await transforms()
      const zoom = comparison.getByTestId('comparison-zoom')
      await zoom.scrollIntoViewIfNeeded()
      const zoomBounds = await zoom.boundingBox()
      const zoomY = zoomBounds.y + zoomBounds.height / 2
      await drag(
        { x: zoomBounds.x + 8, y: zoomY },
        { x: zoomBounds.x + zoomBounds.width / 2, y: zoomY },
      )
      await expect(zoom).toHaveValue('200')
      await expect.poll(async () => (await transforms()).map((value) => value.scale)).toEqual([2, 2])

      const beforePan = await transforms()
      const panToggle = comparison.getByTestId('comparison-pan-toggle')
      await panToggle.click()
      await expect(panToggle).toHaveAttribute('aria-pressed', 'true')
      await stage.scrollIntoViewIfNeeded()
      const stageBounds = await stage.boundingBox()
      await drag(
        { x: stageBounds.x + stageBounds.width * 0.35, y: stageBounds.y + stageBounds.height * 0.4 },
        { x: stageBounds.x + stageBounds.width * 0.6, y: stageBounds.y + stageBounds.height * 0.6 },
      )
      const afterPan = await transforms()
      for (let index = 0; index < 2; index += 1) {
        expect(afterPan[index].x - beforePan[index].x).toBeGreaterThan(20)
        expect(afterPan[index].y - beforePan[index].y).toBeGreaterThan(20)
      }
      expect(Math.abs((afterPan[0].x - beforePan[0].x) - (afterPan[1].x - beforePan[1].x))).toBeLessThan(1)
      expect(Math.abs((afterPan[0].y - beforePan[0].y) - (afterPan[1].y - beforePan[1].y))).toBeLessThan(1)
      await testInfo.attach(`${label}-同步缩放与平移`, { body: await stage.screenshot(), contentType: 'image/png' })

      await comparison.getByTestId('comparison-reset').click()
      await expect(zoom).toHaveValue('100')
      await expect(slider).toHaveValue('50')
      await expect(panToggle).toHaveAttribute('aria-pressed', 'false')
      await expect.poll(transforms).toEqual(initialTransforms)
    })
  }

  const selectedGalleryImage = await galleryImage.getAttribute('src')
  await board.getByTestId('version-compare-open').click()
  await expect(comparison).toHaveCount(0)
  await expect(board.getByTestId('version-compare-open')).toHaveAttribute('aria-expanded', 'false')
  await expect(galleryImage).toBeVisible()
  await expect(galleryImage).toHaveAttribute('src', selectedGalleryImage)
  expect(pageErrors).toEqual([])
})
