import { expect, test } from '@playwright/test'

test('客户可查看选定方案和报价版本并提交修改意见，委托详情会显示处理状态', async ({ page }) => {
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
  await page.goto(shareUrl)
  const customerPage = page.getByTestId('customer-approval')
  await expect(customerPage).toContainText('樱花旅人插画方案')
  await expect(customerPage).toContainText('旅人置身淡粉樱花雨中')
  await expect(customerPage).toContainText('第 1 版报价')
  await expect(customerPage).toContainText('樱花旅人角色插画')
  await expect(page.getByTestId('approval-quote-total')).toContainText('¥1,280.00')

  const changeRequest = '希望把背景改成室内窗边，并将交付时间延后一周。'
  await page.getByTestId('approval-change-request').fill(changeRequest)
  await page.getByTestId('approval-submit-change').click()
  await expect(page.getByTestId('approval-result')).toContainText(changeRequest)

  await page.goto('./#/commission-inbox')
  const updatedManager = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(updatedManager.locator('.approval-status')).toContainText('客户提出修改')
  await expect(updatedManager.locator('.approval-history')).toContainText('第 1 版')
  await expect(updatedManager.locator('.approval-history')).toContainText(changeRequest)

  await updatedManager.getByTestId('approval-solution-title').fill('樱花旅人插画方案（确认版）')
  await updatedManager.getByTestId('approval-create-share').click()
  const confirmationUrl = await updatedManager.getByTestId('approval-share-url').inputValue()
  await page.goto(confirmationUrl)
  await page.getByTestId('approval-confirm').click()
  await expect(page.getByTestId('approval-result')).toContainText('你已确认这份方案')

  await page.goto('./#/commission-inbox')
  const confirmedManager = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(confirmedManager.locator('.approval-status')).toContainText('客户已确认')
  await expect(confirmedManager.locator('.approval-history')).toContainText('客户提出修改')
  await expect(confirmedManager.locator('[data-testid^="confirmed-quote-"]')).toContainText('¥1,280.00')
  await page.reload()
  const refreshedManager = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(refreshedManager.locator('[data-testid^="confirmed-quote-"]')).toContainText('¥1,280.00')
})
