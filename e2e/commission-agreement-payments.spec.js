import { expect, test } from '@playwright/test'

test('登记定金、修正尾款并在客户页面隐藏内部备注', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop-chromium', '本流程在桌面 Chromium 中检查。')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/commission-inbox')
  await page.getByTestId('add-quote-example').click()

  const project = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(project).toBeVisible()
  const clientUrl = await project.getByTestId('share-link').inputValue()
  expect(clientUrl).toContain('#/client-portal/')

  await project.getByTestId('payment-total').fill('300')
  await project.getByTestId('payment-total-save').click()
  await recordPayment(project, 'deposit', '100', '定金', '定金内部备注')
  await expect(project.getByTestId('payments-received-total')).toHaveText('¥100.00')
  await expect(project.getByTestId('payments-remaining')).toHaveText('¥200.00')
  await expect(project.getByTestId('payments-status')).toHaveText('部分收款')
  await recordPayment(project, 'final', '180', '尾款', '尾款内部备注')
  await expect(project.getByTestId('payments-received-total')).toHaveText('¥280.00')
  await expect(project.getByTestId('payments-remaining')).toHaveText('¥20.00')

  const finalPayment = project.getByTestId('payment-row').filter({ hasText: '尾款' })
  await finalPayment.getByRole('button', { name: /编辑/ }).click()
  await project.getByTestId('payment-amount').fill('200')
  await project.getByTestId('payment-note').fill('仅创作者可见的收款备注')
  await project.getByTestId('payment-save').click()

  await expect(project.getByTestId('payments-received-total')).toHaveText('¥300.00')
  await expect(project.getByTestId('payments-remaining')).toHaveText('¥0.00')
  await expect(project.getByTestId('payments-status')).toHaveText('已收齐')

  await page.reload()
  const refreshedProject = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(refreshedProject.getByTestId('payments-received-total')).toHaveText('¥300.00')
  await expect(refreshedProject.getByTestId('payments-remaining')).toHaveText('¥0.00')
  await expect(refreshedProject.getByTestId('payments-status')).toHaveText('已收齐')
  await expect(refreshedProject.getByTestId('payment-row').filter({ hasText: '尾款' })).toContainText('¥200.00')

  await page.goto(clientUrl)
  await expect(page.getByTestId('client-portal')).toBeVisible()
  await expect(page.getByTestId('client-portal')).toContainText('小满（示例客户）')
  await expect(page.getByText('仅创作者可见的收款备注', { exact: true })).toHaveCount(0)
  await expect(page.getByText('定金内部备注', { exact: true })).toHaveCount(0)
  await expect(page.getByTestId('payment-note')).toHaveCount(0)
})

async function recordPayment(project, type, amount, label, note) {
  await project.getByTestId('payment-type').selectOption(type)
  await project.getByTestId('payment-date').fill('2026-12-11')
  await project.getByTestId('payment-amount').fill(amount)
  await project.getByTestId('payment-note').fill(note)
  await project.getByTestId('payment-save').click()
  await expect(project.getByTestId('payment-row').filter({ hasText: label })).toContainText(`¥${Number(amount).toFixed(2)}`)
}
