import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const briefId = 'commission-shortlist-smoke'
const artwork = [
  { id: 'cover-v1', name: '封面插画 v1', title: '春日封面', versionId: 'cover-version-001', versionLabel: '第一版' },
  { id: 'garden-v1', name: '花园插画 v1', title: '午后花园', versionId: 'garden-v1' },
  { id: 'portrait-v1', name: '人物插画 v1', title: '窗边人物', versionId: 'portrait-v1' },
  { id: 'cover-v2', name: '封面插画 v2', title: '春日封面新版', versionId: 'cover-v2' },
].map((file) => ({
  ...file,
  type: 'image/svg+xml',
  size: 64,
  dataUrl: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2 2"%3E%3Crect width="2" height="2" fill="%23f8c"/%3E%3C/svg%3E',
}))

test('客户可保存并提交选片，艺术家能导出名单并核对作品版本', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('./#/')
  await page.evaluate(({ projectId, files }) => {
    localStorage.setItem('momo-commission-briefs-v1', JSON.stringify([{
      id: projectId,
      clientName: '选片测试客户',
      email: '',
      idea: '验证客户画廊选片单。',
      artworkType: 'character',
      size: 'medium',
      usage: 'personal',
      deadline: 'standard',
      status: 'accepted',
      createdAt: new Date().toISOString(),
    }]))
    localStorage.setItem('momo-delivery-files-v1', JSON.stringify({ [projectId]: files }))
    localStorage.setItem('momo-deliveries-v1', JSON.stringify({
      [projectId]: {
        projectId,
        title: '客户交付画廊',
        note: '选片流程测试。',
        published: true,
        deliverables: files.slice(0, 3),
      },
    }))
  }, { projectId: briefId, files: artwork })

  const artistPage = await page.context().newPage()
  await artistPage.goto('./#/commission-inbox')
  await expect(artistPage.getByRole('heading', { name: /^(委托工作台|Commission workspace|依頼ワークスペース)$/ })).toBeVisible({ timeout: 30_000 })
  await artistPage.getByTestId('inbox-filter-accepted').click()
  const artistProject = artistPage.getByTestId('commission-inbox-item').filter({ hasText: '选片测试客户' })
  const creatorPanel = artistProject.getByTestId('client-shortlists')
  await expect(creatorPanel.getByTestId('shortlist-submission-0')).toHaveCount(0)

  await page.goto(`./#/delivery/${briefId}`)
  await expect(page.getByTestId('client-shortlist')).toBeVisible({ timeout: 30_000 })
  const first = page.getByTestId('shortlist-artwork-cover-v1')
  const second = page.getByTestId('shortlist-artwork-garden-v1')
  const third = page.getByTestId('shortlist-artwork-portrait-v1')
  await first.check()
  await second.check()
  await third.check()
  await second.uncheck()
  await expect(page.getByTestId('shortlist-count')).toContainText('2')
  const onlySelected = page.getByTestId('shortlist-only-selected')
  await onlySelected.check()
  await expect(first).toBeVisible()
  await expect(third).toBeVisible()
  await expect(second).toHaveCount(0)
  await onlySelected.uncheck()
  const clientNote = '=HYPERLINK("https://example.test","公式")；整体偏好暖色'
  await page.getByTestId('shortlist-note').fill(clientNote)
  await page.getByTestId('shortlist-save').click()
  await page.reload()
  await expect(page.getByTestId('client-shortlist')).toBeVisible({ timeout: 30_000 })
  await expect(first).toBeChecked()
  await expect(second).not.toBeChecked()
  await expect(third).toBeChecked()
  await expect(page.getByTestId('shortlist-note')).toHaveValue(clientNote)
  await page.getByTestId('shortlist-submit').click()
  await expect(page.getByTestId('shortlist-history')).toContainText('1')
  await expect(creatorPanel.getByTestId('shortlist-submission-0')).toBeVisible()

  await page.goto(`./#/delivery/${briefId}?preview=1`)
  await expect(page.getByTestId('client-shortlist')).toHaveCount(0)
  await page.goto('./#/delivery/unknown-shortlist-gallery')
  await expect(page.getByTestId('client-shortlist')).toHaveCount(0)

  await expect(creatorPanel).toBeVisible()
  const submitted = creatorPanel.getByTestId('shortlist-submission-0')
  await expect(submitted).toContainText('春日封面')
  await expect(submitted).toContainText('窗边人物')
  await expect(submitted).not.toContainText('午后花园')
  await expect(submitted).toContainText('cover-v1')
  await expect(submitted).toContainText(clientNote)

  await page.goto(`./#/delivery/${briefId}`)
  await expect(page.getByTestId('client-shortlist')).toBeVisible({ timeout: 30_000 })
  const secondClientNote = '第二轮确认：请保留人物作品。'
  await first.uncheck()
  await second.check()
  await page.getByTestId('shortlist-note').fill(secondClientNote)
  await page.getByTestId('shortlist-save').click()
  await page.reload()
  await expect(page.getByTestId('client-shortlist')).toBeVisible({ timeout: 30_000 })
  await expect(first).not.toBeChecked()
  await expect(second).toBeChecked()
  await expect(third).toBeChecked()
  await expect(page.getByTestId('shortlist-note')).toHaveValue(secondClientNote)
  await page.getByTestId('shortlist-submit').click()
  await expect(page.getByTestId('shortlist-history')).toContainText('2')
  const firstHistory = creatorPanel.getByTestId('shortlist-submission-0')
  const secondHistory = creatorPanel.getByTestId('shortlist-submission-1')
  await expect(firstHistory).toContainText('春日封面')
  await expect(firstHistory).not.toContainText('午后花园')
  await expect(firstHistory).toContainText(clientNote)
  await expect(secondHistory).toContainText('午后花园')
  await expect(secondHistory).toContainText(secondClientNote)
  await expect(secondHistory).not.toContainText('春日封面')

  const csvEvent = artistPage.waitForEvent('download')
  await creatorPanel.getByTestId('shortlist-export-csv').click()
  const csv = await csvEvent
  const csvText = await readFile(await csv.path(), 'utf8')
  expect(csvText).toContain('春日封面')
  expect(csvText).toContain('cover-v1')
  expect(csvText).toContain('cover-version-001')
  expect(csvText).toContain('garden-v1')
  expect(csvText).toContain('整体偏好暖色')
  expect(csvText).toContain("'=HYPERLINK")
  expect(csvText).toContain('第二轮确认')
  expect(csvText).not.toContain('cover-v2')

  const printPageEvent = artistPage.waitForEvent('popup')
  await creatorPanel.getByTestId('shortlist-print').click()
  const printPage = await printPageEvent
  await printPage.waitForFunction(() => document.title.includes('选片单'))
  await expect(printPage.locator('body')).toContainText('春日封面')
  await expect(printPage.locator('body')).toContainText('cover-v1')
  await expect(printPage.locator('body')).toContainText('cover-version-001')
  await expect(printPage.locator('body')).toContainText(clientNote)
  await expect(printPage.locator('body')).toContainText('午后花园')
  await expect(printPage.locator('body')).toContainText(secondClientNote)

  await artistPage.getByTestId('shortlist-locate-cover-v1').click()
  await expect(artistPage).toHaveURL(/#artwork-cover-v1$/)
  await expect(artistPage.locator('#artwork-cover-v1')).toBeInViewport()

  await page.goto(`./#/delivery-editor/${briefId}`)
  await page.getByTestId('delivery-file-select').nth(3).check()
  await page.goto(`./#/delivery/${briefId}`)
  await expect(page.getByTestId('shortlist-artwork-cover-v2')).toBeVisible()
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem('momo-client-shortlists-v1') || '[]')[0])
  const original = record.submissions[0].items.find((item) => item.artworkId === 'cover-v1')
  expect(original.versionId).toBe('cover-version-001')
  expect(original.versionLabel).toBe('第一版')
  expect(record.submissions[0].items.some((item) => item.artworkId === 'cover-v2')).toBe(false)
})
