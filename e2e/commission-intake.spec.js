import { expect, test } from '@playwright/test'

test('客户提交委托需求后，创作者可查看回答并保存内部备注', async ({ browser, page }) => {
  test.skip(test.info().project.name !== 'desktop-chromium', '委托需求收集流程在桌面 Chromium 中检查。')
  test.skip(!process.env.VITE_COMMISSION_APPROVALS_API_URL, '需要启动委托共享 API；通过 npm run smoke:commission-intake 实跑。')

  await page.goto('./#/commission-inbox')
  await page.getByTestId('intake-settings').click()
  await page.getByTestId('intake-type').selectOption('character')
  await page.getByTestId('intake-question-label-0').fill('你最希望画面呈现怎样的氛围？')
  await page.getByTestId('intake-template-save').click()

  await page.getByTestId('add-quote-example').click()
  const commission = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(commission).toBeVisible()
  await commission.getByTestId('intake-create').click()
  const shareUrlInput = commission.getByTestId('intake-share-url')
  await expect(shareUrlInput).toBeVisible()
  const shareUrl = await shareUrlInput.inputValue()
  expect(shareUrl).toMatch(/https?:\/\//)

  const clientContext = await browser.newContext()
  try {
    const clientPage = await clientContext.newPage()
    await clientPage.goto(shareUrl)
    const answer = clientPage.locator('[data-testid^="intake-answer-"]').first()
    await expect(answer).toBeVisible()
    const answerTestId = await answer.getAttribute('data-testid')
    expect(answerTestId).toMatch(/^intake-answer-.+/)
    const questionId = answerTestId.slice('intake-answer-'.length)
    const clientAnswer = '安静、温暖，带一点春日的期待。'
    await answer.fill(clientAnswer)
    await clientPage.getByTestId('intake-submit').click()

    const updatedCommission = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
    await expect(updatedCommission.getByTestId(`intake-answer-value-${questionId}`)).toContainText(clientAnswer, { timeout: 15_000 })
    const notes = '客户希望保留温暖的春日氛围。'
    await updatedCommission.getByTestId('intake-internal-notes').fill(notes)
    await updatedCommission.getByTestId('intake-notes-save').click()
    const savedCommission = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
    await expect(savedCommission.getByTestId('intake-internal-notes')).toHaveValue(notes, { timeout: 10_000 })
  } finally {
    await clientContext.close()
  }
})
