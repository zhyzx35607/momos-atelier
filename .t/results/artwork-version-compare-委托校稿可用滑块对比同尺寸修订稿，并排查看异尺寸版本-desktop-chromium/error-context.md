# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: artwork-version-compare.spec.js >> 委托校稿可用滑块对比同尺寸修订稿，并排查看异尺寸版本
- Location: e2e/artwork-version-compare.spec.js:4:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByTestId('commission-inbox-item').filter({ hasText: '版本对比客户-1797028945415' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByTestId('commission-inbox-item').filter({ hasText: '版本对比客户-1797028945415' }) with timeout 5000ms
  - waiting for getByTestId('commission-inbox-item').filter({ hasText: '版本对比客户-1797028945415' })

```

```yaml
- link "跳到正文":
  - /url: "#main-content"
- banner:
  - navigation "主导航":
    - link "回到首页":
      - /url: "#/"
      - text: 饿饿的画室
    - list:
      - listitem:
        - link "首页":
          - /url: "#/"
      - listitem:
        - link "作品集":
          - /url: "#/works"
      - listitem:
        - link "调色盘":
          - /url: "#/artwork-palettes"
      - listitem:
        - link "手帐":
          - /url: "#/blog"
      - listitem:
        - link "委托":
          - /url: "#/commission"
      - listitem:
        - link "画板":
          - /url: "#/sketchbook"
      - listitem:
        - link "作品审阅":
          - /url: "#/artwork-review"
      - listitem:
        - link "关于":
          - /url: "#/about"
    - combobox "语言":
      - option "简体中文" [selected]
      - option "English"
      - option "日本語"
    - button "快速搜索": ⌕
    - button "切换到梦境夜模式"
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
      - text: 请绘制花园插画，并依照校稿意见调整花朵与构图。
    - text: 23/2000 参考链接（选填）
    - textbox "参考链接（选填）" [disabled]:
      - /placeholder: 每行粘贴一个链接
  - region "留下联系方式":
    - text: "03"
    - heading "留下联系方式" [level=2]
    - paragraph: 提交后会先进入讨论，不会自动成为正式报价。
    - text: 称呼
    - textbox "称呼" [disabled]: 版本对比客户-1797028945415
    - text: 邮箱
    - textbox "邮箱" [disabled]: compare@example.test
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
  1   | import { expect, test } from '@playwright/test'
  2   | import { readFile } from 'node:fs/promises'
  3   | 
  4   | test('委托校稿可用滑块对比同尺寸修订稿，并排查看异尺寸版本', async ({ page }, testInfo) => {
  5   |   test.setTimeout(90_000)
  6   |   const clientName = `版本对比客户-${Date.now()}`
  7   | 
  8   |   await page.goto('./#/commission')
  9   |   await page.getByLabel(/语言|Language|言語/).selectOption('zh-CN')
  10  |   await page.getByTestId('commission-name').fill(clientName)
  11  |   await page.getByTestId('commission-email').fill('compare@example.test')
  12  |   await page.getByTestId('commission-idea').fill('请绘制花园插画，并依照校稿意见调整花朵与构图。')
  13  |   await page.getByTestId('submit-commission').click()
  14  |   await expect(page.getByRole('status')).toContainText('已保存')
  15  | 
  16  |   await page.goto('./#/commission-inbox')
  17  |   const commission = page.getByTestId('commission-inbox-item').filter({ hasText: clientName })
> 18  |   await expect(commission).toBeVisible()
      |                            ^ Error: expect(locator).toBeVisible() failed
  19  |   const projectLink = commission.locator('[data-testid^="delivery-editor-"]')
  20  |   const projectId = (await projectLink.getAttribute('href')).split('/').at(-1)
  21  | 
  22  |   await page.goto('./#/artwork-review')
  23  |   await page.getByTestId('revision-project-select').selectOption(projectId)
  24  |   const board = page.getByTestId('revision-pin-board')
  25  |   const galleryImage = board.getByTestId('revision-artwork-image')
  26  |   const upload = board.getByTestId('revision-version-upload')
  27  |   const imageFiles = [
  28  |     'revision-compare-before.svg',
  29  |     'revision-compare-after.svg',
  30  |     'revision-compare-different-size-before.svg',
  31  |     'revision-compare-different-size-after.svg',
  32  |   ]
  33  | 
  34  |   for (const fileName of imageFiles) {
  35  |     await upload.setInputFiles(`e2e/fixtures/${fileName}`)
  36  |     await expect(galleryImage).toHaveAttribute('alt', fileName)
  37  |   }
  38  | 
  39  |   const versionIds = await board.getByTestId('revision-version-select').locator('option').evaluateAll((options) =>
  40  |     options.map((option) => option.value).filter(Boolean),
  41  |   )
  42  |   expect(versionIds).toHaveLength(4)
  43  |   await board.getByTestId('version-compare-open').click()
  44  |   const comparison = board.getByTestId('artwork-version-compare')
  45  |   const beforeSelect = comparison.getByTestId('version-compare-before')
  46  |   const afterSelect = comparison.getByTestId('version-compare-after')
  47  | 
  48  |   await beforeSelect.selectOption(versionIds[0])
  49  |   await afterSelect.selectOption(versionIds[1])
  50  |   await expect(comparison.getByTestId('comparison-mode-slider')).toHaveAttribute('aria-pressed', 'true')
  51  |   await expect(beforeSelect.locator('option:checked')).toContainText('版本 1')
  52  |   await expect(afterSelect.locator('option:checked')).toContainText('版本 2')
  53  |   await expect(comparison.locator('figcaption time')).toHaveCount(2)
  54  |   await expect(comparison.locator('figcaption time').first()).toHaveText(/\d{1,2}:\d{2}/)
  55  |   await expect(comparison.locator('figcaption time').last()).toHaveText(/\d{1,2}:\d{2}/)
  56  | 
  57  |   const beforeImage = comparison.getByTestId('comparison-before-image')
  58  |   const afterImage = comparison.getByTestId('comparison-after-image')
  59  |   await expect.poll(() => beforeImage.evaluate((image) => image.naturalWidth)).toBe(320)
  60  |   await expect.poll(() => afterImage.evaluate((image) => image.naturalWidth)).toBe(320)
  61  |   for (const [image, fileName] of [[beforeImage, imageFiles[0]], [afterImage, imageFiles[1]]]) {
  62  |     const original = await readFile(`e2e/fixtures/${fileName}`)
  63  |     await expect(image).toHaveAttribute('src', `data:image/svg+xml;base64,${original.toString('base64')}`)
  64  |   }
  65  |   await comparison.getByTestId('comparison-mode-side-by-side').click()
  66  |   const beforeImagePixels = await beforeImage.screenshot()
  67  |   const afterImagePixels = await afterImage.screenshot()
  68  |   expect(beforeImagePixels.equals(afterImagePixels)).toBe(false)
  69  |   await comparison.getByTestId('comparison-mode-slider').click()
  70  | 
  71  |   const slider = comparison.getByTestId('version-compare-slider')
  72  |   await slider.scrollIntoViewIfNeeded()
  73  |   const sliderBounds = await slider.boundingBox()
  74  |   const dragY = sliderBounds.y + sliderBounds.height / 2
  75  |   const startX = sliderBounds.x + sliderBounds.width * 0.25
  76  |   const endX = sliderBounds.x + sliderBounds.width * 0.72
  77  |   if (testInfo.project.name === 'mobile-chromium') {
  78  |     const session = await page.context().newCDPSession(page)
  79  |     await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: startX, y: dragY }] })
  80  |     await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: endX, y: dragY }] })
  81  |     await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  82  |     await session.detach()
  83  |   } else {
  84  |     await page.mouse.move(startX, dragY)
  85  |     await page.mouse.down()
  86  |     await page.mouse.move(endX, dragY, { steps: 5 })
  87  |     await page.mouse.up()
  88  |   }
  89  |   await expect(slider).toHaveValue('72')
  90  |   await expect(comparison.locator('.after-layer')).toHaveAttribute('style', /72%/)
  91  | 
  92  |   const zoom = comparison.getByTestId('comparison-zoom')
  93  |   await zoom.focus()
  94  |   await zoom.press('ArrowRight')
  95  |   await zoom.press('ArrowRight')
  96  |   await expect(zoom).toHaveValue('150')
  97  |   await expect(beforeImage.locator('xpath=..')).toHaveAttribute('style', /scale\(1\.5\)/)
  98  |   await expect(afterImage.locator('xpath=..')).toHaveAttribute('style', /scale\(1\.5\)/)
  99  | 
  100 |   await comparison.getByTestId('comparison-pan-toggle').click()
  101 |   const stage = comparison.getByTestId('comparison-slider-view').locator('.compare-slider-stage')
  102 |   await stage.scrollIntoViewIfNeeded()
  103 |   const stageBounds = await stage.boundingBox()
  104 |   const panStartX = stageBounds.x + stageBounds.width / 2
  105 |   const panStartY = stageBounds.y + stageBounds.height / 2
  106 |   if (testInfo.project.name === 'mobile-chromium') {
  107 |     const session = await page.context().newCDPSession(page)
  108 |     await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x: panStartX, y: panStartY }] })
  109 |     await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x: panStartX + 24, y: panStartY + 16 }] })
  110 |     await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  111 |     await session.detach()
  112 |   } else {
  113 |     await page.mouse.move(panStartX, panStartY)
  114 |     await page.mouse.down()
  115 |     await page.mouse.move(panStartX + 24, panStartY + 16)
  116 |     await page.mouse.up()
  117 |   }
  118 |   await expect(beforeImage.locator('xpath=..')).toHaveAttribute('style', /translate\(24px, 16px\)/)
```