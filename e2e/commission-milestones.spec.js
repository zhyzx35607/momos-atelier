import { expect, test } from '@playwright/test'

test('创作者更新委托阶段后，客户门户显示相同的顺序、日期、说明和完成状态', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('./#/commission-inbox')
  await page.getByTestId('add-quote-example').click()

  const brief = page.getByTestId('commission-inbox-item').filter({ hasText: '小满（示例客户）' })
  await expect(brief).toBeVisible()
  const editor = brief.getByTestId('commission-stages')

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
  await page.goto(shareUrl)

  const customerStages = page.getByTestId('project-stage-list')
  const stageRows = customerStages.getByTestId('project-stage-row')
  await expect(stageRows).toHaveCount(2)
  await expect.poll(() => stageRows.locator('h3').allTextContents()).toEqual(['最终交付', '草稿'])
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50')
  await expect(page.getByTestId('stage-next-step')).toContainText('草稿')

  const delivery = stageRows.nth(0)
  await expect(delivery).toContainText('已完成')
  await expect(delivery).toContainText('整理高分辨率文件并发送交付链接。')
  await expect(delivery.locator('time')).toHaveAttribute('datetime', '2027-03-19')

  const draft = stageRows.nth(1)
  await expect(draft).toContainText('待进行')
  await expect(draft).toContainText('完成首轮草图并发送客户确认。')
  await expect(draft.locator('time')).toHaveAttribute('datetime', '2027-03-05')
})
