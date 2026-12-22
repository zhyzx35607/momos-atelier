import { expect, test } from '@playwright/test'

async function expectFirstClientProgress(clientPage) {
  const clientStorage = await clientPage.evaluate(() => ({
    briefs: JSON.parse(localStorage.getItem('momo-commission-briefs-v1') || '[]'),
    portals: JSON.parse(localStorage.getItem('momo-client-portals-v1') || '[]'),
  }))
  expect(clientStorage.briefs).toEqual([])
  expect(clientStorage.portals).toEqual([])

  await expect(clientPage.getByTestId('client-portal')).toBeVisible()
  await expect(clientPage.locator('#brief-title')).toHaveText('小满（示例客户）')
  await expect(clientPage.getByTestId('current-stage-value')).toHaveText('线稿绘制中')
  await expect(clientPage.getByTestId('progress-description-value')).toHaveText('已完成构图和色彩方案，正在绘制角色线稿。')
  await expect(clientPage.getByTestId('next-step-value')).toHaveText('完成线稿后发给你确认')

  const customerStages = clientPage.getByTestId('project-stage-list')
  const stageRows = customerStages.getByTestId('project-stage-row')
  await expect(stageRows).toHaveCount(2)
  await expect(stageRows.locator('h3')).toHaveText(['最终交付', '草稿'])
  await expect(clientPage.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  await expect(clientPage.getByTestId('stage-next-step')).toContainText('草稿')

  const delivery = stageRows.nth(0)
  await expect(delivery).toContainText('已完成')
  await expect(delivery).toContainText('整理高分辨率文件并发送交付链接。')
  await expect(delivery.locator('time')).toHaveAttribute('datetime', '2027-03-19')

  const draft = stageRows.nth(1)
  await expect(draft).toContainText('待进行')
  await expect(draft).toContainText('完成首轮草图并发送客户确认。')
  await expect(draft.locator('time')).toHaveAttribute('datetime', '2027-03-05')
}

test('创作者更新委托阶段后，独立客户会话从共享 API 读取最新进度', async ({ browser, page }) => {
  test.setTimeout(120_000)
  test.skip(!process.env.VITE_COMMISSION_APPROVALS_API_URL, '需要委托共享 API；通过 npm run smoke:commission-milestones 实跑。')
  const runtimeErrors = []
  function trackRuntimeErrors(targetPage) {
    targetPage.on('console', message => {
      if (message.type() === 'error') runtimeErrors.push(`console.error: ${message.text()}`)
    })
    targetPage.on('pageerror', error => runtimeErrors.push(`pageerror: ${error.message}`))
    targetPage.on('response', response => {
      if (response.status() >= 500 && response.status() < 600) {
        runtimeErrors.push(`HTTP ${response.status()}: ${response.url()}`)
      }
    })
  }
  trackRuntimeErrors(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/commission-inbox')
  await page.getByTestId('add-quote-example').click()

  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(brief).toBeVisible()
  const editor = brief.getByTestId('commission-stages')
  await editor.getByTestId('current-stage-input').fill('线稿绘制中')
  await editor.getByTestId('progress-description-input').fill('已完成构图和色彩方案，正在绘制角色线稿。')
  await editor.getByTestId('next-step-input').fill('完成线稿后发给你确认')

  await editor.getByTestId('stage-add').click()
  await editor.getByTestId('stage-name-0').fill('草稿')
  await editor.getByTestId('stage-date-0').fill('2027-03-05')
  await editor.getByTestId('stage-note-0').fill('完成首轮草图并发送客户确认。')

  await editor.getByTestId('stage-add').click()
  await editor.getByTestId('stage-name-1').fill('客户审核')
  await editor.getByTestId('stage-date-1').fill('2027-03-19')
  await editor.getByTestId('stage-note-1').fill('确认修改意见后准备最终文件。')

  await editor.getByTestId('stage-name-1').fill('最终交付')
  await editor.getByTestId('stage-note-1').fill('整理高分辨率文件并发送交付链接。')
  await editor.getByTestId('stage-up-1').click()
  await editor.getByTestId('stage-status-0').selectOption('complete')
  await editor.getByTestId('stage-save').click()
  await expect(editor.getByTestId('stage-save-state')).toContainText('阶段已同步到共享委托')

  await expect(editor.getByTestId('stage-progress-count')).toHaveText('已完成 1 / 2')
  await expect(editor.getByTestId('stage-name-0')).toHaveValue('最终交付')
  await expect(editor.getByTestId('stage-date-0')).toHaveValue('2027-03-19')
  await expect(editor.getByTestId('stage-note-0')).toHaveValue('整理高分辨率文件并发送交付链接。')
  await expect(editor.getByTestId('stage-status-0')).toHaveValue('complete')
  await expect(editor.getByTestId('stage-name-1')).toHaveValue('草稿')
  await expect(editor.getByTestId('stage-date-1')).toHaveValue('2027-03-05')
  await expect(editor.getByTestId('stage-note-1')).toHaveValue('完成首轮草图并发送客户确认。')

  await page.reload()
  const refreshedBrief = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  const refreshedEditor = refreshedBrief.getByTestId('commission-stages')
  await expect(refreshedEditor.getByTestId('stage-progress-count')).toHaveText('已完成 1 / 2')
  await expect(refreshedEditor.getByTestId('stage-name-0')).toHaveValue('最终交付')
  await expect(refreshedEditor.getByTestId('stage-date-0')).toHaveValue('2027-03-19')
  await expect(refreshedEditor.getByTestId('stage-note-0')).toHaveValue('整理高分辨率文件并发送交付链接。')
  await expect(refreshedEditor.getByTestId('stage-status-0')).toHaveValue('complete')
  await expect(refreshedEditor.getByTestId('stage-name-1')).toHaveValue('草稿')
  await expect(refreshedEditor.getByTestId('stage-date-1')).toHaveValue('2027-03-05')
  await expect(refreshedEditor.getByTestId('stage-note-1')).toHaveValue('完成首轮草图并发送客户确认。')

  const shareUrl = await refreshedBrief.getByTestId('share-link').inputValue()
  const clientContext = await browser.newContext()
  try {
    const clientPage = await clientContext.newPage()
    trackRuntimeErrors(clientPage)
    await clientPage.goto(shareUrl)
    await expectFirstClientProgress(clientPage)
    await test.step('客户刷新后仍能读取已保存的进度与下一步安排', async () => {
      await clientPage.reload()
      await expectFirstClientProgress(clientPage)
    })
  } finally {
    await clientContext.close()
  }

  const reopenedClientContext = await browser.newContext()
  try {
    const reopenedClientPage = await reopenedClientContext.newPage()
    trackRuntimeErrors(reopenedClientPage)
    await test.step('关闭客户会话后重新打开仍能读取共享进度', async () => {
      await reopenedClientPage.goto(shareUrl)
      await expectFirstClientProgress(reopenedClientPage)
    })
  } finally {
    await reopenedClientContext.close()
  }

  const secondClientName = '林间旅人（示例客户）'
  await page.goto('./#/commission')
  await page.locator('input[name="artworkType"][value="character"]').check()
  await page.getByTestId('commission-size').selectOption('medium')
  await page.getByTestId('commission-usage').selectOption('personal')
  await page.getByTestId('commission-deadline').selectOption('standard')
  await page.getByTestId('commission-name').fill(secondClientName)
  await page.getByTestId('commission-email').fill('lin@example.test')
  await page.getByTestId('commission-idea').fill('为森林中的旅人绘制一张安静的原创插画。')
  await page.getByTestId('submit-commission').click()
  await expect(page.getByTestId('commission-submit-status')).toContainText('已保存到画室收件箱')

  await page.goto('./#/commission-inbox')
  const secondBrief = page.getByTestId('commission-inbox-item').filter({
    has: page.getByRole('heading', { name: secondClientName, exact: true }),
  })
  await expect(secondBrief).toBeVisible()
  const secondEditor = secondBrief.getByTestId('commission-stages')
  await secondEditor.getByTestId('current-stage-input').fill('等待补充参考')
  await secondEditor.getByTestId('progress-description-input').fill('已整理创作方向，正在等待客户补充配色参考。')
  await secondEditor.getByTestId('next-step-input').fill('收到参考后开始构图草稿')
  await secondEditor.getByTestId('stage-add').click()
  await secondEditor.getByTestId('stage-name-0').fill('参考素材确认')
  await secondEditor.getByTestId('stage-date-0').fill('2027-04-02')
  await secondEditor.getByTestId('stage-note-0').fill('确认配色和氛围参考后开始草稿构图。')
  await secondEditor.getByTestId('stage-save').click()
  await expect(secondEditor.getByTestId('stage-save-state')).toContainText('阶段已同步到共享委托')

  await page.reload()
  const refreshedSecondBrief = page.getByTestId('commission-inbox-item').filter({
    has: page.getByRole('heading', { name: secondClientName, exact: true }),
  })
  const refreshedSecondEditor = refreshedSecondBrief.getByTestId('commission-stages')
  await expect(refreshedSecondEditor.getByTestId('current-stage-input')).toHaveValue('等待补充参考')
  await expect(refreshedSecondEditor.getByTestId('progress-description-input')).toHaveValue('已整理创作方向，正在等待客户补充配色参考。')
  await expect(refreshedSecondEditor.getByTestId('next-step-input')).toHaveValue('收到参考后开始构图草稿')
  await expect(refreshedSecondEditor.getByTestId('stage-name-0')).toHaveValue('参考素材确认')
  await expect(refreshedSecondEditor.getByTestId('stage-date-0')).toHaveValue('2027-04-02')
  await expect(refreshedSecondEditor.getByTestId('stage-note-0')).toHaveValue('确认配色和氛围参考后开始草稿构图。')

  const secondShareUrl = await refreshedSecondBrief.getByTestId('share-link').inputValue()
  const secondClientContext = await browser.newContext()
  try {
    const secondClientPage = await secondClientContext.newPage()
    trackRuntimeErrors(secondClientPage)
    await secondClientPage.goto(secondShareUrl)
    await expect(secondClientPage.getByTestId('client-portal')).toBeVisible()
    await expect(secondClientPage.locator('#brief-title')).toHaveText(secondClientName)
    await expect(secondClientPage.getByTestId('current-stage-value')).toHaveText('等待补充参考')
    await expect(secondClientPage.getByTestId('progress-description-value')).toHaveText('已整理创作方向，正在等待客户补充配色参考。')
    await expect(secondClientPage.getByTestId('next-step-value')).toHaveText('收到参考后开始构图草稿')
    const secondStageRows = secondClientPage.getByTestId('project-stage-row')
    await expect(secondStageRows).toHaveCount(1)
    await expect(secondStageRows.locator('h3')).toHaveText(['参考素材确认'])
    await expect(secondStageRows).toContainText('确认配色和氛围参考后开始草稿构图。')
  } finally {
    await secondClientContext.close()
  }
  expect(runtimeErrors, '创作者与客户页面不得出现控制台异常、页面异常或 HTTP 5xx').toEqual([])
})
