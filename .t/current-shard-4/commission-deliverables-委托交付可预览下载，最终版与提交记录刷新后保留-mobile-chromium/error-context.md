# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: commission-deliverables.spec.js >> 委托交付可预览下载，最终版与提交记录刷新后保留
- Location: e2e/commission-deliverables.spec.js:5:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户-1797220404320' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户-1797220404320' }) with timeout 5000ms
  - waiting for getByTestId('commission-inbox-item').filter({ hasText: '交付验收客户-1797220404320' })

```

```yaml
- link "跳到正文":
  - /url: "#main-content"
- banner:
  - navigation "主导航":
    - link "回到首页":
      - /url: "#/"
      - text: 饿饿的画室
    - combobox "语言":
      - option "简体中文" [selected]
      - option "English"
      - option "日本語"
    - button "快速搜索": ⌕
    - button "切换到梦境夜模式"
    - button "打开菜单"
- main:
  - link "画室工作台 · 委托收件箱 →":
    - /url: "#/commission-inbox"
  - text: ✦ 一起把灵感变成画
  - heading "定制一幅属于你的画" [level=1]
  - paragraph: 告诉我你想画什么，几步整理好需求，并即时查看参考估价。
  - region "这幅画是什么？":
    - text: "01"
    - heading "这幅画是什么？" [level=2]
    - paragraph: 选择最接近你构想的类型、尺寸与用途。
    - group "画作类型":
      - text: 画作类型
      - radio "Portrait" [checked] [disabled]
      - strong: Portrait
      - radio "Character illustration" [disabled]
      - strong: Character illustration
      - radio "Full scene" [disabled]
      - strong: Full scene
    - text: 画布尺寸
    - combobox "画布尺寸" [disabled]:
      - option "Small" [selected]
      - option "Medium"
      - option "Large"
    - text: 使用方式
    - combobox "使用方式" [disabled]:
      - option "Personal use" [selected]
      - option "Commercial use"
    - text: 期望交付时间
    - combobox "期望交付时间" [disabled]:
      - option "Flexible schedule" [selected]
      - option "Rush"
  - region "描述你的灵感":
    - text: "02"
    - heading "描述你的灵感" [level=2]
    - paragraph: 人物、氛围、颜色或任何细节都很有帮助。
    - text: 创意说明
    - textbox "创意说明 23/2000" [disabled]:
      - /placeholder: 比如：想画一位在樱花雨中读书的旅人，整体温柔、带一点梦幻感……
      - text: 绘制一位在云端花园漫步的旅人，请交付最终插画。
    - text: 23/2000 参考链接（选填）
    - textbox "参考链接（选填）" [disabled]:
      - /placeholder: 每行粘贴一个链接
  - region "留下联系方式":
    - text: "03"
    - heading "留下联系方式" [level=2]
    - paragraph: 提交后会先进入讨论，不会自动成为正式报价。
    - text: 称呼
    - textbox "称呼" [disabled]: 交付验收客户-1797220404320
    - text: 邮箱
    - textbox "邮箱" [disabled]: delivery@example.test
  - complementary "费用参考":
    - paragraph: 实时预估
    - heading "费用参考" [level=2]
    - paragraph: 根据当前所选项目即时计算
    - text: Portrait
    - strong: ¥600.00
    - text: Size — Small
    - strong: "-¥150.00"
    - text: Usage — Personal use
    - strong: ¥0.00
    - text: Deadline — Flexible schedule
    - strong: ¥0.00
    - text: 预估总额
    - strong: ¥450.00
    - paragraph: Indicative estimate only. The final quote is confirmed after the brief is reviewed. 这是沟通前的参考估价，艺术家确认需求并接受后才会提供正式报价。
    - button "需求已提交" [disabled]
    - button "下载需求简报 .md"
    - status: 已保存到画室收件箱。艺术家回复前，这只是需求简报与参考估价。
- contentinfo:
  - text: 饿饿的云端画室 モモのくもアトリエ
  - paragraph: 用画笔收集世界上所有温柔的颜色。
  - navigation "社交媒体链接":
    - link "Bilibili":
      - /url: https://space.bilibili.com
    - link "X / Twitter":
      - /url: https://x.com
    - link "Pixiv":
      - /url: https://www.pixiv.net
    - link "Email":
      - /url: mailto:momo@example.com
  - paragraph: © 2026 Momo · 用 ♥ 与樱花绘制 · 本站插画均为原创程序绘制
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test'
  2  | import { readFile } from 'node:fs/promises'
  3  | import { fileURLToPath } from 'node:url'
  4  | 
  5  | test('委托交付可预览下载，最终版与提交记录刷新后保留', async ({ page }) => {
  6  |   await page.emulateMedia({ reducedMotion: 'reduce' })
  7  | 
  8  |   const clientName = `交付验收客户-${Date.now()}`
  9  |   await page.goto('./#/commission')
  10 |   await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  11 |   await page.getByTestId('commission-name').fill(clientName)
  12 |   await page.getByTestId('commission-email').fill('delivery@example.test')
  13 |   await page.getByTestId('commission-idea').fill('绘制一位在云端花园漫步的旅人，请交付最终插画。')
  14 |   await page.getByTestId('submit-commission').click()
  15 |   await expect(page.getByRole('status')).toContainText('已保存')
  16 | 
  17 |   await page.getByRole('link', { name: /画室工作台 · 委托收件箱/ }).click()
> 18 |   await expect(page.getByTestId('commission-inbox-item').filter({ hasText: clientName })).toBeVisible()
     |                                                                                           ^ Error: expect(locator).toBeVisible() failed
  19 |   const brief = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  20 |   const editorLink = brief.locator('[data-testid^="delivery-editor-"]')
  21 |   const projectId = (await editorLink.getAttribute('href')).split('/').at(-1)
  22 | 
  23 |   const artworkPath = fileURLToPath(new URL('../public/artwork-delivery-example.svg', import.meta.url))
  24 |   const artworkContent = await readFile(artworkPath)
  25 |   await page.goto('./#/artwork-review')
  26 |   await page.getByTestId('revision-project-select').selectOption(projectId)
  27 |   const revisionBoard = page.getByTestId('revision-pin-board')
  28 |   const revisionUpload = revisionBoard.getByTestId('revision-version-upload')
  29 |   await revisionUpload.setInputFiles({ name: 'artwork-delivery-example.svg', mimeType: 'image/svg+xml', buffer: artworkContent })
  30 |   await expect(revisionBoard.getByTestId('revision-artwork-image')).toBeVisible()
  31 | 
  32 |   await page.goto(`./#/delivery-editor/${projectId}`)
  33 |   const finalFile = page.getByRole('checkbox', { name: /artwork-delivery-example\.svg/ })
  34 |   await expect(finalFile).toBeVisible()
  35 |   await finalFile.check()
  36 |   const artwork = page.locator('.deliverable-edit-card').filter({ hasText: 'artwork-delivery-example.svg' })
  37 |   await artwork.getByTestId('delivery-file-note').fill('最终定稿：供个人收藏使用，保留原始尺寸。')
  38 |   const deliveryNote = '感谢委托！请下载原尺寸插画，并将文件仅用于个人收藏。'
  39 |   await page.getByTestId('delivery-note').fill(deliveryNote)
  40 |   await artwork.getByTestId('delivery-file-final').check()
  41 |   await page.getByTestId('delivery-publish').click()
  42 |   await expect(page.getByRole('status')).toContainText(/已发布|已保存在此浏览器/)
  43 |   await expect(page.getByTestId('delivery-client-view')).toBeVisible()
  44 | 
  45 |   await page.getByRole('link', { name: /返回工作台/ }).click()
  46 |   await brief.getByTestId('commission-delivery-open-customer').click()
  47 |   await expect.poll(() => new URL(page.url()).hash.split('?')[0]).toBe(`#/delivery/${projectId}`)
  48 |   const gallery = page.getByTestId('delivery-gallery')
  49 |   await expect(gallery.getByTestId('delivery-published-status')).toContainText('已交付 1 个文件')
  50 |   await expect(gallery.locator('.gallery-note')).toContainText(deliveryNote)
  51 |   await expect(gallery.locator('.gallery-item')).toHaveCount(1)
  52 |   const deliveredArtwork = gallery.locator('.gallery-item').filter({ hasText: 'artwork-delivery-example.svg' })
  53 |   await expect(deliveredArtwork).toContainText('最终定稿：供个人收藏使用，保留原始尺寸。')
  54 |   await expect(deliveredArtwork.getByTestId('delivery-item-final')).toHaveText('最终版本')
  55 |   await expect(gallery.getByTestId('delivery-item-final')).toHaveCount(1)
  56 |   await expect.poll(() => deliveredArtwork.locator('img').evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true)
  57 | 
  58 |   const downloadEvent = page.waitForEvent('download')
  59 |   await deliveredArtwork.getByTestId('delivery-item-download').click()
  60 |   const download = await downloadEvent
  61 |   expect(download.suggestedFilename()).toBe('artwork-delivery-example.svg')
  62 |   expect(await readFile(await download.path())).toEqual(artworkContent)
  63 | 
  64 |   await page.goBack()
  65 |   const completedBrief = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  66 |   await expect(completedBrief).toBeVisible()
  67 |   await expect(completedBrief.getByTestId('commission-delivery-panel').getByTestId('commission-delivery-published')).toContainText('已发布 1 个文件')
  68 |   await completedBrief.getByTestId('commission-delivery-panel').getByTestId('commission-delivery-mark-complete').click()
  69 |   await expect(completedBrief).toHaveCount(0)
  70 |   await page.getByTestId('inbox-filter-completed').click()
  71 |   const completedProject = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  72 |   await expect(completedProject.getByTestId(`inbox-status-${projectId}`)).toHaveValue('completed')
  73 |   await expect(completedProject.getByTestId('commission-delivery-complete')).toContainText('项目已完成')
  74 | 
  75 |   await page.reload({ waitUntil: 'domcontentloaded' })
  76 |   await page.getByTestId('inbox-filter-completed').click()
  77 |   const persistedProject = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
  78 |   await expect(persistedProject.getByTestId(`inbox-status-${projectId}`)).toHaveValue('completed')
  79 |   await expect(persistedProject.getByTestId('commission-delivery-complete')).toContainText('项目已完成')
  80 | })
  81 | 
```