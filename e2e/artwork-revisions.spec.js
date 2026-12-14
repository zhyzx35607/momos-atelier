import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const example = fileURLToPath(new URL('../public/artwork-review-example.svg', import.meta.url))
const briefId = 'commission-revision-interaction'

test.use({ reducedMotion: 'reduce' })

test('project revision pins stay on their version and support keyboard review', async ({ page }) => {
  test.setTimeout(90_000)
  await page.addInitScript(({ id }) => {
    localStorage.setItem('momo-locale', 'en-US')
    localStorage.setItem('momo-commission-briefs-v1', JSON.stringify([{
      id,
      clientName: 'Revision Interaction Client',
      email: 'revision-interaction@example.test',
      idea: 'A quiet flower garden illustration.',
      artworkType: 'character',
      size: 'medium',
      usage: 'personal',
      deadline: 'standard',
    }]))
  }, { id: briefId })

  await page.goto('./#/artwork-review')
  const artistBoard = page.getByTestId('revision-pin-board')
  const upload = artistBoard.getByTestId('revision-version-upload')
  await upload.setInputFiles(example)
  await expect(artistBoard.getByTestId('revision-artwork-image')).toBeVisible()
  await upload.setInputFiles({ name: 'second-version.svg', mimeType: 'image/svg+xml', buffer: await readFile(example) })

  const versionSelect = artistBoard.getByTestId('revision-version-select')
  const [firstVersion, secondVersion] = await versionSelect.locator('option').evaluateAll((options) => options.map((option) => option.value).filter(Boolean))
  const clientPage = await page.context().newPage()
  await clientPage.goto(`./#/client-portal/${briefId}`)
  const clientBoard = clientPage.getByTestId('revision-pin-board')
  const image = clientBoard.getByTestId('revision-artwork-image')
  await expect(image).toBeVisible()
  const imageBox = await image.boundingBox()
  await image.click({ position: { x: 0.25 * imageBox.width, y: 0.3 * imageBox.height } })
  await clientBoard.getByTestId('revision-comment-input').fill('Adjust the left petal edge.')
  await clientBoard.getByTestId('revision-comment-submit').click()
  await image.click({ position: { x: 0.7 * imageBox.width, y: 0.6 * imageBox.height } })
  await clientBoard.getByTestId('revision-comment-input').fill('Keep the glow soft here.')
  await clientBoard.getByTestId('revision-comment-submit').click()
  await expect(clientBoard.getByTestId('revision-pin')).toHaveCount(2)
  await clientPage.reload()
  await expect(clientPage.getByTestId('revision-pin')).toHaveCount(2)

  const requestList = clientPage.getByTestId('revision-list-item')
  await requestList.first().focus()
  await clientPage.keyboard.press('ArrowDown')
  await expect(requestList.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(requestList.nth(1)).toBeFocused()

  await page.reload()
  const artistReview = page.getByTestId('revision-pin-board')
  const artistVersions = artistReview.getByTestId('revision-version-select')
  await expect(artistReview.getByTestId('revision-pin')).toHaveCount(2)
  await artistVersions.selectOption(firstVersion)
  await expect(artistReview.getByTestId('revision-pin')).toHaveCount(0)
  await artistVersions.selectOption(secondVersion)
  await expect(artistReview.getByTestId('revision-pin')).toHaveCount(2)
  await artistReview.getByTestId('revision-status-toggle').click()
  await artistReview.getByTestId('revision-filter-all').click()
  await artistReview.getByTestId('revision-list-item').first().click()
  await expect(artistReview.getByTestId('revision-thread')).toContainText('Resolved')
  await clientPage.reload()
  await clientPage.getByTestId('revision-list-item').first().click()
  await expect(clientPage.getByTestId('revision-thread')).toContainText(/resolved/i)
})
