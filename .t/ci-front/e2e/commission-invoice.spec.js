import { expect, test } from '@playwright/test'

test('从示例委托生成收款单、编辑付款备注并核对打印版', async ({ page }) => {
  test.setTimeout(120_000)
  test.skip(test.info().project.name !== 'desktop-chromium', '收款单打印版在桌面 Chromium 中检查。')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/commission-inbox')
  await page.getByTestId('add-quote-example').click()

  const commission = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(commission).toBeVisible()

  const stages = commission.getByTestId('commission-stages')
  await stages.getByTestId('stage-add').click()
  await stages.getByTestId('stage-name-0').fill('草稿确认')
  await stages.getByTestId('stage-note-0').fill('完成草稿并与客户确认。')
  await stages.getByTestId('stage-save').click()

  const quoteEditor = commission.getByTestId(/quote-editor-/)
  const quoteEditorHref = await quoteEditor.getAttribute('href')
  const projectId = decodeURIComponent(quoteEditorHref?.match(/\/commission-quotes\/([^/?#]+)/)?.[1] || '')
  expect(projectId).not.toBe('')
  await quoteEditor.click()
  await page.getByTestId('quote-item-name-0').fill('角色立绘')
  await page.getByTestId('quote-item-price-0').fill('1000.00')
  await page.getByTestId('quote-generate').click()
  await expect(page.getByTestId('quote-print-document')).toContainText('¥1,000.00')
  await page.getByRole('link', { name: /返回报价编辑/ }).click()
  await page.getByRole('link', { name: /返回委托工作台/ }).click()

  const commissionAgain = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await commissionAgain.getByTestId(`commission-invoice-link-${projectId}`).click()

  await expect(page.getByTestId('invoice-client-name')).toContainText('小满（示例客户）')
  await expect(page.getByTestId('invoice-project-name')).toContainText('樱花雨中读书的旅人')
  await expect(page.getByTestId('invoice-amount')).toHaveValue(/1000(?:\.0+)?/)
  await expect(page.getByTestId('invoice-date')).toHaveValue(/\d{4}-\d{2}-\d{2}/)

  const paymentNote = '请于草稿确认后转账，并备注委托编号。'
  await page.getByTestId('invoice-note').fill(paymentNote)
  await page.getByTestId('invoice-save').click()
  await expect(page.getByRole('status')).toContainText('收款单')

  await page.getByTestId('invoice-print').click()
  const printDocument = page.getByTestId('invoice-print-document')
  await expect(printDocument).toContainText('小满（示例客户）')
  await expect(printDocument).toContainText('樱花雨中读书的旅人')
  await expect(printDocument).toContainText('¥1,000.00')
  await expect(printDocument).toContainText('草稿确认')
  await expect(printDocument).toContainText(paymentNote)

  await page.emulateMedia({ media: 'print' })
  await expect(printDocument).toBeVisible()
  const printLayout = await printDocument.evaluate(element => {
    const { width, height } = element.getBoundingClientRect()
    return { width, height, printMedia: window.matchMedia('print').matches }
  })
  expect(printLayout.printMedia).toBe(true)
  expect(printLayout.width).toBeGreaterThan(0)
  expect(printLayout.height).toBeGreaterThan(0)

  await page.emulateMedia({ media: 'screen' })
  await page.getByTestId('invoice-print-edit').click()
  await expect(page.getByTestId('invoice-note')).toHaveValue(paymentNote)
  await page.getByRole('link', { name: /返回委托工作台/ }).click()

  const reopenedCommission = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await reopenedCommission.getByTestId(`commission-invoice-link-${projectId}`).click()
  await expect(page.getByTestId('invoice-note')).toHaveValue(paymentNote)
})
