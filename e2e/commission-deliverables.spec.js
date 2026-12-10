import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

test('委托交付可预览下载，最终版与提交记录刷新后保留', async ({ page }) => {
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
  await page.getByTestId(`delivery-editor-${projectId}`).click()

  const artworkPath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
  const artworkContent = await readFile(artworkPath)
  const textContent = Buffer.from('第二版说明：请以标记为最终版本的插画为准。\n')
  await page.getByTestId('delivery-upload-input').setInputFiles([
    { name: 'artwork-delivery-example.svg', mimeType: 'image/svg+xml', buffer: artworkContent },
    { name: '版本说明.txt', mimeType: 'text/plain', buffer: textContent },
  ])
  const artwork = page.locator('.deliverable-edit-card').filter({ hasText: 'artwork-delivery-example.svg' })
  const document = page.locator('.deliverable-edit-card').filter({ hasText: '版本说明.txt' })
  await artwork.getByTestId('delivery-file-note').fill('最终定稿：供个人收藏使用，保留原始尺寸。')
  await document.getByTestId('delivery-file-note').fill('包含本次交付的版本说明。')
  await document.getByTestId('delivery-file-final').check()
  await artwork.getByTestId('delivery-file-final').check()
  await expect(document.getByTestId('delivery-file-final')).not.toBeChecked()
  await page.getByTestId('delivery-publish').click()
  await expect(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  await expect(page.getByTestId('delivery-client-view')).toBeVisible()

  await page.goto('./#/commission-inbox')
  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户' })
  await expect(brief.getByTestId('commission-delivery-status')).toContainText('已交付 · 2 个文件')
  await page.goto(`./#/client-portal/${projectId}`)
  const list = page.getByTestId('client-delivery-list')
  await expect(list.getByTestId('client-deliverable')).toHaveCount(2)
  const deliveredArtwork = list.getByTestId('client-deliverable').filter({ hasText: 'artwork-delivery-example.svg' })
  await expect(deliveredArtwork).toContainText('最终定稿：供个人收藏使用，保留原始尺寸。')
  await expect(deliveredArtwork.getByTestId('client-deliverable-final')).toHaveText('最终版本')
  await expect(list.getByTestId('client-deliverable-final')).toHaveCount(1)
  await expect.poll(() => deliveredArtwork.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
  const submittedAt = await deliveredArtwork.locator('time').getAttribute('datetime')
  expect(Number.isFinite(Date.parse(submittedAt))).toBe(true)

  for (const [name, contents] of [
    ['artwork-delivery-example.svg', artworkContent],
    ['版本说明.txt', textContent],
  ]) {
    const card = list.getByTestId('client-deliverable').filter({ hasText: name })
    const downloadEvent = page.waitForEvent('download')
    await card.getByTestId('client-deliverable-download').click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toBe(name)
    expect(await readFile(await download.path())).toEqual(contents)
  }

  await page.reload()
  await expect(deliveredArtwork.locator('time')).toHaveAttribute('datetime', submittedAt)
  await expect(deliveredArtwork.getByTestId('client-deliverable-final')).toBeVisible()
  await expect(list.getByTestId('client-deliverable')).toHaveCount(2)
  await page.goto(`./#/delivery-editor/${projectId}`)
  await artwork.getByTestId('delivery-file-note').fill('最终定稿：补充使用说明，原文件保持不变。')
  await page.getByTestId('delivery-publish').click()
  await expect(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  await page.goto(`./#/client-portal/${projectId}`)
  await expect(deliveredArtwork).toContainText('补充使用说明')
  await expect(deliveredArtwork.locator('time')).toHaveAttribute('datetime', submittedAt)
  await page.goto(`./#/client-portal/${otherId}`)
  await expect(page.getByTestId('client-deliverable')).toHaveCount(0)
  await expect(page.getByTestId('client-delivery-list')).toContainText('尚未交付')
})
