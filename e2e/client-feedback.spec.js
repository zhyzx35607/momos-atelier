import { expect, test } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

test('委托修改意见关联校稿、更新状态并在移除作品后保留正文', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const evidenceDirectory = process.env.PROOF_GALLERY_EVIDENCE_DIR
    ? resolve(process.env.PROOF_GALLERY_EVIDENCE_DIR, testInfo.project.name)
    : testInfo.outputPath()
  await mkdir(evidenceDirectory, { recursive: true })
  const screenshots = []
  const captureEvidence = async (name, subject = page) => {
    await subject.screenshot({ path: join(evidenceDirectory, name), animations: 'disabled' })
    screenshots.push(name)
  }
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

  const clientName = '脱敏校稿验收客户'
  await page.goto('./#/commission', { waitUntil: 'domcontentloaded' })
  const languageSelector = page.getByTestId('language-selector')
  await expect(languageSelector).toBeVisible()
  await languageSelector.selectOption('en-US')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
  await languageSelector.selectOption('zh-CN')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await page.getByTestId('commission-name').fill(clientName)
  await page.getByTestId('commission-email').fill('feedback@example.test')
  await page.getByTestId('commission-idea').fill('纯合成本地委托，用于检查校稿关联与修改意见，不含真实客户信息。')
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

  await page.getByRole('link', { name: '返回工作台 →', exact: true }).click()
  const proofSummary = projectCard.getByTestId(`proof-feedback-summary-${projectId}`)
  const proofEditorLink = proofSummary.getByTestId(`proof-gallery-create-${projectId}`)
  await expect(proofEditorLink).toHaveText('创建校稿画廊 →')
  await proofEditorLink.scrollIntoViewIfNeeded()
  await captureEvidence('proof-gallery-01-commission-entry.png')
  await proofEditorLink.click()
  await expect(page.getByTestId('proof-gallery-editor')).toBeVisible()
  await page.getByTestId(`gallery-item-${artworkIds[0]}`).check()
  await page.getByTestId(`gallery-item-${artworkIds[1]}`).check()
  await page.getByTestId('proof-gallery-save').click()
  await expect(page.getByRole('status')).toContainText('画廊已保存在此浏览器')

  await page.getByRole('link', { name: '返回委托工作台 →', exact: true }).click()
  await expect(proofEditorLink).toHaveText('管理校稿画廊 →')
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
  await expect(page.getByRole('heading', { name: '委托工作台', exact: true })).toBeVisible({ timeout: 30_000 })

  const persistedPanel = page.getByTestId(`client-feedback-${projectId}`)
  const persistedFirstItem = persistedPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: firstText })
  const persistedSecondItem = persistedPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: secondText })
  await expect(persistedFirstItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(persistedSecondItem.getByTestId(/client-feedback-status-/)).toHaveValue('completed')
  await expect(persistedPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')
  await expect(projectCard.getByTestId(`client-feedback-card-count-${projectId}`)).toHaveText('未完成修改 1 条')

  await persistedFirstItem.getByTestId(/client-feedback-open-artwork-/).click()
  await expect(page).toHaveURL(/#\/proof-gallery\/[^#]+#proof-artwork-/)
  const linkedArtwork = page.locator(`#proof-artwork-${artworkIds[0]}`)
  await expect(linkedArtwork).toBeVisible()
  await expect.poll(() => linkedArtwork.evaluate(element => element.getBoundingClientRect().top)).toBeGreaterThan(-32)
  await expect.poll(() => linkedArtwork.evaluate(element => element.getBoundingClientRect().top)).toBeLessThan(60)
  const linkedArtworkTop = await linkedArtwork.evaluate(element => element.getBoundingClientRect().top)
  const changesRequested = linkedArtwork.getByTestId(`proof-status-${artworkIds[0]}-changes-requested`)
  await changesRequested.click()
  await expect(changesRequested).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('status')).toContainText('反馈已保存')
  await captureEvidence('proof-gallery-02-linked-artwork.png')

  await page.goBack()
  await expect(page).toHaveURL(/#\/commission-inbox$/)
  await expect(proofSummary.getByTestId(`proof-feedback-status-${artworkIds[0]}`)).toHaveText('需修改')
  await proofEditorLink.click()
  await expect(page.getByTestId('proof-gallery-editor')).toBeVisible()
  await page.getByTestId(`gallery-item-${artworkIds[0]}`).uncheck()
  await expect(page.getByTestId(`gallery-item-${artworkIds[1]}`)).toBeChecked()
  await page.getByTestId('proof-gallery-save').click()
  await expect(page.getByRole('status')).toContainText('画廊已保存在此浏览器')

  await page.getByRole('link', { name: '返回委托工作台 →', exact: true }).click()
  const finalPanel = page.getByTestId(`client-feedback-${projectId}`)
  const retainedItem = finalPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: firstText })
  await expect(retainedItem.getByTestId(/client-feedback-text-/)).toHaveText(firstText)
  await expect(retainedItem.getByTestId(/client-feedback-removed-artwork-/)).toContainText('已移除')
  await expect(retainedItem.getByTestId(/client-feedback-removed-artwork-/)).toContainText('校稿第一版.svg')
  await expect(retainedItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(finalPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')

  await page.reload()
  const refreshedPanel = page.getByTestId(`client-feedback-${projectId}`)
  await expect(page.getByRole('heading', { name: '委托工作台', exact: true })).toBeVisible({ timeout: 30_000 })
  const refreshedItem = refreshedPanel.locator('[data-testid^="client-feedback-item-"]').filter({ hasText: firstText })
  await expect(refreshedItem.getByTestId(/client-feedback-text-/)).toHaveText(firstText)
  await expect(refreshedItem.getByTestId(/client-feedback-removed-artwork-/)).toContainText('校稿第一版.svg')
  await expect(refreshedItem.getByTestId(/client-feedback-status-/)).toHaveValue('in-progress')
  await expect(refreshedPanel.getByTestId(`client-feedback-open-count-${projectId}`)).toContainText('未完成 1 条')
  await captureEvidence('proof-gallery-03-retained-feedback.png', refreshedPanel)
  expect(consoleErrors).toEqual([])
  expect(routerWarnings).toEqual([])
  expect(pageErrors).toEqual([])
  expect(http5xx).toEqual([])
  await writeFile(join(evidenceDirectory, 'proof-gallery-result.json'), JSON.stringify({
    result: 'passed',
    project: testInfo.project.name,
    syntheticData: { clientName, email: 'feedback@example.test', artwork: 'public/artwork-delivery-example.svg' },
    navigation: '委托表单 → 委托卡片详情 → 交付编辑器上传 → 返回详情 → 创建校稿 → 返回详情 → 关联作品 → 浏览器返回 → 管理校稿 → 返回详情',
    linkedArtworkTop,
    verified: ['真实界面创建与上传', '详情入口创建和管理校稿', '关联作品锚点定位', '画廊标记需修改并回显', '三种修改意见状态与未完成数量', '刷新持久化', '移除选稿后正文与状态保留'],
    errors: { consoleErrors, routerWarnings, pageErrors, http5xx },
    screenshots,
  }, null, 2) + '\n')
})
