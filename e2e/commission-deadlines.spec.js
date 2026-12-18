import { expect, test } from '@playwright/test'

test('artist saves and changes commission deadlines, sorts projects, and filters delivery status', async ({ page }) => {
  test.setTimeout(120_000)
  const clientName = 'Deadline Client'
  const laterClientName = 'Later Deadline Client'

  const dates = await page.evaluate(() => {
    const offsetDate = (offset) => {
      const date = new Date()
      date.setDate(date.getDate() + offset)
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    }

    return { upcoming: offsetDate(2), later: offsetDate(5), overdue: offsetDate(-2) }
  })

  await page.goto('./#/commission')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  const createCommission = async (name, email) => {
    await page.locator('input[name="artworkType"][value="character"]').check()
    await page.getByTestId('commission-size').selectOption('medium')
    await page.getByTestId('commission-usage').selectOption('personal')
    await page.getByTestId('commission-deadline').selectOption('standard')
    await page.getByTestId('commission-name').fill(name)
    await page.getByTestId('commission-email').fill(email)
    await page.getByTestId('commission-idea').fill('A moonlit traveler beneath pink cherry blossoms.')
    await page.getByTestId('submit-commission').click()
    await expect(page.getByRole('status')).toContainText('Saved to the studio inbox')
  }

  await createCommission(clientName, 'deadlines@example.test')
  await page.goto('./#/commission-inbox')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await expect(page.getByRole('heading', { name: 'Commission workspace', exact: true })).toBeVisible({ timeout: 30_000 })
  const brief = page.getByTestId('commission-inbox-item').filter({ has: page.getByRole('heading', { name: clientName, exact: true }) })
  await expect(brief).toBeVisible()

  await page.goto('./#/commission')
  await createCommission(laterClientName, 'later-deadlines@example.test')
  await page.goto('./#/commission-inbox')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await expect(page.getByRole('heading', { name: 'Commission workspace', exact: true })).toBeVisible({ timeout: 30_000 })
  const laterBrief = page.getByTestId('commission-inbox-item').filter({ has: page.getByRole('heading', { name: laterClientName, exact: true }) })
  await expect(laterBrief).toBeVisible()

  const dateInput = brief.locator('[data-testid^="delivery-date-input-"]')
  const saveDate = brief.locator('[data-testid^="save-delivery-date-"]')
  const deliveryStatus = brief.getByTestId(/^delivery-status-/)
  const deliveryDateLabel = brief.locator('.delivery-deadline-summary time')
  const deliveryRemaining = brief.getByTestId(/^delivery-remaining-/)
  await dateInput.fill(dates.upcoming)
  await saveDate.click()
  await expect(dateInput).toHaveValue(dates.upcoming)
  await expect(deliveryDateLabel).toHaveAttribute('datetime', dates.upcoming)
  const originalDateLabel = await deliveryDateLabel.textContent()
  await expect(deliveryRemaining).toContainText('2 days remaining')
  await expect(deliveryStatus).toContainText('Due soon')

  const laterDateInput = laterBrief.locator('[data-testid^="delivery-date-input-"]')
  await laterDateInput.fill(dates.later)
  await laterBrief.locator('[data-testid^="save-delivery-date-"]').click()
  await expect(laterBrief.locator('.delivery-deadline-summary time')).toHaveAttribute('datetime', dates.later)

  const visibleClientNames = () => page.getByTestId('commission-inbox-item').evaluateAll(cards =>
    cards.map(card => card.querySelector('.brief-client h3').textContent.trim()),
  )
  await page.getByTestId('delivery-sort').selectOption('asc')
  await expect.poll(visibleClientNames).toEqual([clientName, laterClientName])
  await page.getByTestId('delivery-sort').selectOption('desc')
  await expect.poll(visibleClientNames).toEqual([laterClientName, clientName])

  await page.getByTestId('delivery-filter-upcoming').click()
  await expect(brief).toBeVisible()
  await page.getByTestId('delivery-filter-all').click()
  await dateInput.fill(dates.overdue)
  await saveDate.click()
  await expect(deliveryDateLabel).toHaveAttribute('datetime', dates.overdue)
  await expect(deliveryDateLabel).not.toHaveText(originalDateLabel)
  await expect(deliveryRemaining).toContainText('2 days overdue')

  await page.getByTestId('delivery-filter-upcoming').click()
  await expect(brief).toBeHidden()

  await page.getByTestId('delivery-filter-overdue').click()
  await expect(brief).toBeVisible()
  await expect(deliveryStatus).toContainText('Overdue')

  const projectId = (await dateInput.getAttribute('data-testid')).replace('delivery-date-input-', '')
  await page.evaluate(({ id }) => {
    localStorage.setItem('momo-client-delivery-feedback-v1', JSON.stringify([{
      projectId: id,
      status: 'approved',
      feedback: '',
      submittedAt: new Date().toISOString(),
      submissions: [{ decision: 'approved', feedback: '', submittedAt: new Date().toISOString() }],
    }]))
  }, { id: projectId })
  await page.reload()
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('delivery-filter-completed').click()
  await expect(brief).toBeVisible()
  await expect(deliveryStatus).toContainText('Completed')
})
