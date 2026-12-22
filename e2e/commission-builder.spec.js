import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('artist pricing flows into a saved client brief, download, and owner inbox', async ({ page }) => {
  await page.goto('./#/commission-inbox')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  await page.getByTestId('pricing-artwork-portrait').fill('800')
  await page.getByTestId('pricing-artwork-character').fill('1400')
  await page.getByTestId('pricing-save').click()
  await expect(page.getByRole('status')).toContainText('saved in this browser')

  await page.goto('./#/')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  if (await page.evaluate(() => window.innerWidth < 1160)) {
    await page.getByRole('button', { name: 'Open menu' }).click()
  }
  await page.getByRole('link', { name: 'Commission', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Build your commission brief' })).toBeVisible({ timeout: 15_000 })
  await page.locator('input[name="artworkType"][value="character"]').check()
  await page.getByTestId('commission-size').selectOption('medium')
  await page.getByTestId('commission-usage').selectOption('commercial')
  await page.getByTestId('commission-deadline').selectOption('rush')
  await page.getByTestId('commission-name').fill('Demo Client')
  await page.getByTestId('commission-email').fill('demo@example.test')
  await page.getByTestId('commission-idea').fill('A moonlit traveler beneath pink cherry blossoms.')
  await page.getByTestId('commission-references').fill('https://example.test/moodboard')
  await expect(page.getByTestId('commission-estimate')).toContainText('3,640')

  await page.getByTestId('submit-commission').click()
  await expect(page.getByTestId('commission-submit-status')).toContainText('Saved to the studio inbox')

  const downloadEvent = page.waitForEvent('download')
  await page.getByTestId('download-brief').click()
  const download = await downloadEvent
  expect(download.suggestedFilename()).toBe('Demo-Client.md')
  const contents = await readFile(await download.path(), 'utf8')
  for (const detail of [
    'Demo Client', 'demo@example.test', 'Character illustration', 'Medium',
    'Commercial use', 'Rush', 'A moonlit traveler beneath pink cherry blossoms.',
    'https://example.test/moodboard', '3,640', 'Indicative estimate only',
  ]) expect(contents).toContain(detail)

  await page.goto('./#/commission-inbox')
  await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  const brief = page.getByTestId('commission-inbox-item')
  await expect(brief).toContainText('Demo Client')
  await expect(brief).toContainText('demo@example.test')
  await expect(brief).toContainText('3,640')
  const status = page.getByTestId(/inbox-status-commission-/)
  await expect(page.getByTestId('inbox-filter-pending-confirmation')).toHaveAttribute('aria-selected', 'true')
  await status.selectOption('discussing')
  await expect(brief).toContainText('Discussing')
  await status.selectOption('accepted')
  await expect(brief).toHaveCount(0)
  await page.getByTestId('inbox-filter-in-progress').click()
  await expect(page.getByTestId('inbox-filter-in-progress')).toHaveAttribute('aria-selected', 'true')
  await expect(brief).toContainText('Accepted')
})
