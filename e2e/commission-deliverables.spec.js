import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

test('委托交付可预览下载，最终版与提交记录刷新后保留', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  async function createCommission(clientName) {
    await page.goto('./#/commission')
    await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
    await page.getByTestId('commission-name').fill(clientName)
    await page.getByTestId('commission-email').fill('delivery@example.test')
    await page.getByTestId('commission-idea').fill('绘制一位在云端花园漫步的旅人，交付插画和版本说明。')
    await page.getByTestId('submit-commission').click()
    await expect(page.getByRole('status')).toContainText('已保存')
    await page.goto('./#/commission-inbox')
    const brief = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
    const editorLink = brief.locator('[data-testid^="delivery-editor-"]')
    return (await editorLink.getAttribute('href')).split('/').at(-1)
  }

  const otherId = await createCommission('独立委托客户')
  const projectId = await createCommission('交付验收客户')
  const artworkPath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
  const artworkContent = await readFile(artworkPath)
  const textContent = Buffer.from('第二版说明：请以标记为最终版本的插画为准。\n')

  await page.goto('./#/artwork-review')
  await page.getByTestId('revision-project-select').selectOption(projectId)
  const revisionBoard = page.getByTestId('revision-pin-board')
  const revisionUpload = revisionBoard.getByTestId('revision-version-upload')
  await revisionUpload.setInputFiles({ name: '草稿版本.svg', mimeType: 'image/svg+xml', buffer: artworkContent })
  await expect(revisionBoard.getByTestId('revision-artwork-image')).toBeVisible()
  await revisionUpload.setInputFiles({ name: 'artwork-delivery-example.svg', mimeType: 'image/svg+xml', buffer: artworkContent })
  await expect(revisionBoard.getByTestId('revision-version-select').locator('option')).toHaveCount(2)

  await page.goto(`./#/delivery-editor/${projectId}`)
  const draftFile = page.getByRole('checkbox', { name: /草稿版本\.svg/ })
  const finalFile = page.getByRole('checkbox', { name: /artwork-delivery-example\.svg/ })
  await expect(draftFile).toBeVisible()
  await expect(finalFile).toBeVisible()
  await finalFile.check()
  await page.getByTestId('delivery-upload-input').setInputFiles([
    { name: '版本说明.txt', mimeType: 'text/plain', buffer: textContent },
  ])
  const artwork = page.locator('.deliverable-edit-card').filter({ hasText: 'artwork-delivery-example.svg' })
  const document = page.locator('.deliverable-edit-card').filter({ hasText: '版本说明.txt' })
  await expect(page.getByTestId('delivery-publish')).toBeDisabled()
  await expect(page.getByTestId('delivery-final-required')).toBeVisible()
  await artwork.getByTestId('delivery-file-note').fill('最终定稿：供个人收藏使用，保留原始尺寸。')
  await document.getByTestId('delivery-file-note').fill('包含本次交付的版本说明。')
  await document.locator('.deliverable-final-toggle').click()
  await artwork.locator('.deliverable-final-toggle').click()
  await expect(document.getByTestId('delivery-file-final')).not.toBeChecked()
  const deliveryNote = '感谢委托！请下载原尺寸插画，并将文件仅用于个人收藏。'
  await page.getByTestId('delivery-note').fill(deliveryNote)
  await page.getByTestId('delivery-publish').click()
  await expect(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  await expect(page.getByTestId('delivery-client-view')).toBeVisible()

  await page.goto('./#/commission-inbox')
  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户' })
  await expect(brief.getByTestId('commission-delivery-panel').getByTestId('commission-delivery-published')).toContainText('已发布 2 个文件')
  await brief.getByTestId('commission-delivery-open-customer').click()
  await expect.poll(() => new URL(page.url()).hash.split('?')[0]).toBe(`#/delivery/${projectId}`)
  const gallery = page.getByTestId('delivery-gallery')
  await expect(gallery.getByTestId('delivery-published-status')).toContainText('已交付 2 个文件')
  await expect(gallery.locator('.gallery-note')).toContainText(deliveryNote)
  await expect(gallery.locator('.gallery-item')).toHaveCount(2)
  await expect(gallery.locator('.gallery-item').filter({ hasText: '草稿版本.svg' })).toHaveCount(0)
  const deliveredArtwork = gallery.locator('.gallery-item').filter({ hasText: 'artwork-delivery-example.svg' })
  await expect(deliveredArtwork).toContainText('最终定稿：供个人收藏使用，保留原始尺寸。')
  await expect(deliveredArtwork.getByTestId('delivery-item-final')).toHaveText('最终版本')
  await expect(gallery.getByTestId('delivery-item-final')).toHaveCount(1)
  await expect.poll(() => deliveredArtwork.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
  const submittedAt = await deliveredArtwork.getByTestId('delivery-item-submitted-at').getAttribute('datetime')
  expect(Number.isFinite(Date.parse(submittedAt))).toBe(true)

  for (const [name, contents] of [
    ['artwork-delivery-example.svg', artworkContent],
    ['版本说明.txt', textContent],
  ]) {
    const card = gallery.locator('.gallery-item').filter({ hasText: name })
    const downloadEvent = page.waitForEvent('download')
    await card.getByTestId('delivery-item-download').click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toBe(name)
    expect(await readFile(await download.path())).toEqual(contents)
  }

  await page.reload()
  await expect(deliveredArtwork.getByTestId('delivery-item-submitted-at')).toHaveAttribute('datetime', submittedAt)
  await expect(deliveredArtwork.getByTestId('delivery-item-final')).toBeVisible()
  await expect(gallery.locator('.gallery-item')).toHaveCount(2)
  await page.goto(`./#/delivery-editor/${projectId}`)
  await artwork.getByTestId('delivery-file-note').fill('最终定稿：补充使用说明，原文件保持不变。')
  await page.getByTestId('delivery-publish').click()
  await expect(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  await page.getByTestId('delivery-client-view').click()
  await expect(page.getByTestId('delivery-gallery').locator('.gallery-item').filter({ hasText: 'artwork-delivery-example.svg' })).toContainText('补充使用说明')
  await expect(page.getByTestId('delivery-gallery').locator('.gallery-item').filter({ hasText: 'artwork-delivery-example.svg' }).getByTestId('delivery-item-submitted-at')).toHaveAttribute('datetime', submittedAt)
  await page.goto(`./#/delivery/${otherId}`)
  await expect(page.getByTestId('delivery-gallery')).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('这个画廊暂不可用')

  await page.goto('./#/commission-inbox')
  const completedBrief = page.getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户' })
  await completedBrief.getByTestId('commission-delivery-panel').getByTestId('commission-delivery-mark-complete').click()
  await expect(completedBrief).toHaveCount(0)
  await page.getByTestId('inbox-filter-completed').click()
  const completedProject = page.getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户' })
  await expect(completedProject.getByTestId(`inbox-status-${projectId}`)).toHaveValue('completed')
  await expect(completedProject.getByTestId('commission-delivery-complete')).toContainText('项目已完成')
  await expect(completedProject.getByTestId(`delivery-status-${projectId}`)).toContainText('已完成')
  await expect(completedProject.getByTestId(`delivery-remaining-${projectId}`)).toContainText('项目已交付完成')

  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByTestId('inbox-filter-completed').click()
  const persistedProject = page.getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户' })
  await expect(persistedProject.getByTestId(`inbox-status-${projectId}`)).toHaveValue('completed')
  await expect(persistedProject.getByTestId('commission-delivery-complete')).toContainText('项目已完成')
  await expect(persistedProject.getByTestId(`delivery-status-${projectId}`)).toContainText('已完成')
  await expect(persistedProject.getByTestId(`delivery-remaining-${projectId}`)).toContainText('项目已交付完成')
})
