import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

test('委托修改意见关联校稿、更新状态并在移除作品后保留正文', async ({ page }) => {
  test.setTimeout(90_000)
  const consoleErrors = []
  const routerWarnings = []
  const pageErrors = []
  const http5xx = []
  page.on('console', message => {
    if (message.type() === 'error') consoleErrors.push(message.text())
    if (message.type() === 'warning' && /Couldn't find element using selector/.test(message.text())) routerWarnings.push(message.text())
  })
  page.on('pageerror', error => pageErrors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 500 && response.status() < 600) http5xx.push(`${response.status()} ${response.url()}`)
  })
  await page.emulateMedia({ reducedMotion: 'reduce' })

  const clientName = `修改意见验收客户-${Date.now()}`
  await page.goto('./#/commission', { waitUntil: 'domcontentloaded' })
  const languageSelector = page.getByTestId('language-selector')
  await expect(languageSelector).toBeVisible()
  await languageSelector.selectOption('en-US')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await languageSelector.selectOption('zh-CN')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill('feedback@example.test')
  await page.getByTestId('commission-idea').fill('创建真实委托，用于检查客户修改意见的校稿关联和处理状态。')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByRole('status')).toContainText('已保存')

  await page.getByRole('link', { name: /画室工作台/ }).click()
  await expect(page).toHaveURL(/#\/commission-inbox$/, { timeout: 30_000 })
  const projectCard = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  const editorLink = projectCard.locator('[data-testid^="delivery-editor-"]')
  await editorLink.click()
  await expect(page.getByTestId('delivery-editor')).toBeVisible()
  const projectId = decodeURIComponent(new URL(page.url()).hash.split('/').at(-1))

  const artworkPath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
  const artworkBuffer = await readFile(artworkPath)
  await page.getByTestId('delivery-upload-input').setInputFiles([
    { name: '校稿第一版.svg', mimeType: 'image/svg+xml', buffer: artworkBuffer },
    { name: '校稿第二版.svg', mimeType: 'image/svg+xml', buffer: artworkBuffer },
  ])
  await expect(page.locator('.deliverable-edit-card')).toHaveCount(2)
  const artworkIds = await page.evaluate((id) => {
    const projects = JSON.parse(localStorage.getItem('momo-delivery-files-v1') || '{}')
    return (projects[id] || []).map((file) => file.id)
  }, projectId)
  expect(artworkIds).toHaveLength(2)

  await page.goto(`./#/proof-gallery-editor/${projectId}`, { waitUntil: 'domcontentloaded' })
  await page.getByTestId(`gallery-item-${artworkIds[0]}`).check()
  await page.getByTestId(`gallery-item-${artworkIds[1]}`).check()
  await page.getByTestId('proof-gallery-save').click()
  await expect(page.getByRole('status')).toContainText('画廊已保存在此浏览器')

  await page.goto('./#/commission-inbox', { waitUntil: 'domcontentloaded' })
  const feedbackPanel = page.getByTestId(`client-feedback-${projectId}`)
  await expect(feedbackPanel).toBeVisible()
  const addFeedback = async (text, artworkId) => {
    await feedbackPanel.getByTestId(`client-feedback-content-${projectId}`).fill(text)
    const artworkSelect = feedbackPanel.getByTestId(`client-feedback-artwork-${projectId}`)
    await artworkSelect.selectOption(artworkId)
    await feedbackPanel.getByTestId(`client-feedback-add-${projectId}`).click()
    const item = feedbackPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: text })
    await expect(item).toBeVisible()
    return item
  }

  const firstText = '请把第一版人物的袖口收窄一些。'
  const secondText = '第二版背景的云朵请改成暖色。'
  const firstItem = await addFeedback(firstText, artworkIds[0])
  const secondItem = await addFeedback(secondText, artworkIds[1])
  await expect(firstItem.getByTestId(/client-feedback-status-/)).toHaveValue('pending')
  await expect(secondItem.getByTestId(/client-feedback-status-/)).toHaveValue('pending')
  await expect(firstItem.getByTestId(/client-feedback-open-artwork-/)).toContainText('校稿第一版.svg')
  await expect(secondItem.getByTestId(/client-feedback-open-artwork-/)).toContainText('校稿第二版.svg')
  await expect(feedbackPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 2 条')
  await expect(projectCard.getByTestId(`client-feedback-card-count-${projectId}`)).toHaveText('未完成修改 2 条')

  await firstItem.getByTestId(/client-feedback-status-/).selectOption('in-progress')
  await expect(firstItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(feedbackPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toHaveText('未完成 2 条')
  for (const [status, openCount] of [['completed', 1], ['pending', 2], ['in-progress', 2]]) {
    await firstItem.getByTestId(/client-feedback-status-/).selectOption(status)
    await expect(firstItem.getByTestId(/client-feedback-status-/)).toHaveValue(status)
    await expect(feedbackPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toHaveText(`未完成 ${openCount} 条`)
    await expect(projectCard.getByTestId(`client-feedback-card-count-${projectId}`)).toHaveText(`未完成修改 ${openCount} 条`)
  }
  await secondItem.getByTestId(/client-feedback-status-/).selectOption('completed')
  await expect(secondItem.getByTestId(/client-feedback-status-/)).toHaveValue('completed')
  await expect(feedbackPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')
  await expect(projectCard.getByTestId(`client-feedback-card-count-${projectId}`)).toHaveText('未完成修改 1 条')
  await page.reload()

  const persistedPanel = page.getByTestId(`client-feedback-${projectId}`)
  const persistedFirstItem = persistedPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: firstText })
  const persistedSecondItem = persistedPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: secondText })
  await expect(persistedFirstItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(persistedSecondItem.getByTestId(/client-feedback-status-/)).toHaveValue('completed')
  await expect(persistedPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')
  await expect(projectCard.getByTestId(`client-feedback-card-count-${projectId}`)).toHaveText('未完成修改 1 条')

  await persistedFirstItem.getByTestId(/client-feedback-open-artwork-/).click()
  const linkedArtwork = page.locator(`#proof-artwork-${artworkIds[0]}`)
  await expect(linkedArtwork).toBeVisible()
  await expect.poll(() => linkedArtwork.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThan(-32)
  await expect.poll(() => linkedArtwork.evaluate(element => element.getBoundingClientRect().top)).toBeLessThan(60)

  // 从已发布校稿画廊中移除第一版，确保意见正文不依赖作品文件存在。
  await page.goto(`./#/proof-gallery-editor/${projectId}`, { waitUntil: 'domcontentloaded' })
  await page.getByTestId(`gallery-item-${artworkIds[0]}`).uncheck()
  await expect(page.getByTestId(`gallery-item-${artworkIds[1]}`)).toBeChecked()
  await page.getByTestId('proof-gallery-save').click()
  await expect(page.getByRole('status')).toContainText('画廊已保存在此浏览器')

  await page.goto('./#/commission-inbox', { waitUntil: 'domcontentloaded' })
  const finalPanel = page.getByTestId(`client-feedback-${projectId}`)
  const retainedItem = finalPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: firstText })
  await expect(retainedItem.getByTestId(/client-feedback-text-/)).toHaveText(firstText)
  await expect(retainedItem.getByTestId(/client-feedback-removed-artwork-/)).toContainText('已移除')
  await expect(retainedItem.getByTestId(/client-feedback-removed-artwork-/)).toContainText('校稿第一版.svg')
  await expect(retainedItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(finalPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')

  await page.reload()
  const refreshedPanel = page.getByTestId(`client-feedback-${projectId}`)
  const refreshedItem = refreshedPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: firstText })
  await expect(refreshedItem.getByTestId(/client-feedback-text-/)).toHaveText(firstText)
  await expect(refreshedItem.getByTestId(/client-feedback-removed-artwork-/)).toContainText('校稿第一版.svg')
  await expect(refreshedItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(refreshedPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')
  expect(consoleErrors).toEqual([])
  expect(routerWarnings).toEqual([])
  expect(pageErrors).toEqual([])
  expect(http5xx).toEqual([])
})
