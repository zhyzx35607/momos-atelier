import { expect, test } from '@playwright/test'

test('独立客户会话可提交共享方案修改，创作者读取意见并生成修订分享', async ({ browser, page }) => {
  test.skip(!process.env.VITE_COMMISSION_APPROVALS_API_URL, '需要共享审批 API；通过 npm run smoke:commission-approvals-shared 实跑。')

  await page.goto('./#/commission-inbox')
  await page.getByTestId('add-quote-example').click()

  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(brief).toBeVisible()
  await brief.getByTestId(/quote-editor-/).click()
  await page.getByTestId('quote-item-name-0').fill('樱花旅人角色插画')
  await page.getByTestId('quote-item-price-0').fill('1280')
  await page.getByTestId('quote-note').fill('包含两轮小幅修改，确认后 14 天内交付。')
  await page.getByTestId('quote-generate').click()

  await page.goto('./#/commission-inbox')
  const manager = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await manager.getByTestId('approval-solution-title').fill('樱花旅人插画方案')
  await manager.getByTestId('approval-solution-description').fill('旅人置身淡粉樱花雨中，以雾紫和暖粉营造安静的春日氛围。')
  await expect(manager.getByTestId('approval-quote-version')).toHaveValue(/.+/)
  await manager.getByTestId('approval-create-share').click()
  await expect(manager.getByRole('status')).toContainText('方案确认页面已生成')
  const shareUrl = await manager.getByTestId('approval-share-url').inputValue()

  const customerContext = await browser.newContext()
  try {
    const customerPage = await customerContext.newPage()
    await customerPage.goto('./')
    const clientStorage = await customerPage.evaluate(() => ({
      briefs: localStorage.getItem('momo-commission-briefs-v1'),
      quotes: localStorage.getItem('momo-commission-quotes-v1'),
    }))
    expect(clientStorage).toEqual({ briefs: null, quotes: null })

    await customerPage.goto(shareUrl)
    const customerApproval = customerPage.getByTestId('customer-approval')
    await expect(customerApproval).toContainText('樱花旅人插画方案')
    await expect(customerApproval).toContainText('第 1 版报价')
    await expect(customerApproval).toContainText('樱花旅人角色插画')

    const changeRequest = '希望把背景改成室内窗边，并将交付时间延后一周。'
    await customerPage.getByTestId('approval-change-request').fill(changeRequest)
    await customerPage.getByTestId('approval-submit-change').click()
    await expect(customerPage.getByTestId('approval-result')).toContainText(changeRequest)

    await expect(manager.locator('.approval-status')).toContainText('客户提出修改', { timeout: 20_000 })
    await expect(manager.locator('.approval-history')).toContainText('第 1 版')
    await expect(manager.locator('.approval-history')).toContainText(changeRequest)

    await manager.getByTestId('approval-solution-title').fill('樱花旅人插画方案（修改版）')
    await manager.getByTestId('approval-solution-description').fill('根据意见将场景调整为室内窗边，并把交付时间延后一周。')
    await manager.getByTestId('approval-create-share').click()
    const revisedShareUrl = await manager.getByTestId('approval-share-url').inputValue()
    expect(revisedShareUrl).not.toBe(shareUrl)
    await customerPage.goto(revisedShareUrl)
    await expect(customerPage.getByTestId('customer-approval')).toContainText('樱花旅人插画方案（修改版）')
    await expect(customerPage.getByTestId('customer-approval')).toContainText('场景调整为室内窗边')
  } finally {
    await customerContext.close()
  }
})
