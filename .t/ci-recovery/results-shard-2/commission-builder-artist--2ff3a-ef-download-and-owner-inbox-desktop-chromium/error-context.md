# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: commission-builder.spec.js >> artist pricing flows into a saved client brief, download, and owner inbox
- Location: e2e/commission-builder.spec.js:4:1

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: 'Build your commission brief' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByRole('heading', { name: 'Build your commission brief' }) with timeout 5000ms
  - waiting for getByRole('heading', { name: 'Build your commission brief' })

```

```yaml
- link "Skip to content":
  - /url: "#main-content"
- banner:
  - navigation "Main navigation":
    - link "Back home":
      - /url: "#/"
      - text: Momo’s Atelier
    - list:
      - listitem:
        - link "Home":
          - /url: "#/"
      - listitem:
        - link "Works":
          - /url: "#/works"
      - listitem:
        - link "Palettes":
          - /url: "#/artwork-palettes"
      - listitem:
        - link "Journal":
          - /url: "#/blog"
      - listitem:
        - link "Commission":
          - /url: "#/commission"
      - listitem:
        - link "Sketchbook":
          - /url: "#/sketchbook"
      - listitem:
        - link "Artwork Review":
          - /url: "#/artwork-review"
      - listitem:
        - link "About":
          - /url: "#/about"
    - combobox "Language":
      - option "简体中文"
      - option "English" [selected]
      - option "日本語"
    - button "Quick search": ⌕
    - button "Switch to night mode"
- main:
  - link "Artist workspace · Commission inbox →":
    - /url: "#/commission-inbox"
  - text: ✦ LET’S MAKE YOUR IDEA REAL
  - heading "Build your commission brief" [level=1]
  - paragraph: Share what you have in mind, shape a clear request, and see an indicative estimate as you go.
  - region "What are we making?":
    - text: "01"
    - heading "What are we making?" [level=2]
    - paragraph: Choose the closest fit for your idea, format, and usage.
    - group "Artwork type":
      - text: Artwork type
      - radio "Portrait" [checked]
      - strong: Portrait
      - radio "Character illustration"
      - strong: Character illustration
      - radio "Full scene"
      - strong: Full scene
    - text: Canvas size
    - combobox "Canvas size":
      - option "Small" [selected]
      - option "Medium"
      - option "Large"
    - text: Usage
    - combobox "Usage":
      - option "Personal use" [selected]
      - option "Commercial use"
    - text: Preferred deadline
    - combobox "Preferred deadline":
      - option "Flexible schedule" [selected]
      - option "Rush"
  - region "Tell me about your idea":
    - text: "02"
    - heading "Tell me about your idea" [level=2]
    - paragraph: Characters, mood, colors, and little details are all helpful.
    - text: A few words about the artwork
    - textbox "A few words about the artwork 0/2000":
      - /placeholder: "For example: a traveler reading beneath falling cherry blossoms, soft and a little dreamy…"
    - text: 0/2000 Reference links (optional)
    - textbox "Reference links (optional)":
      - /placeholder: Paste one link per line
  - region "Where can I reach you?":
    - text: "03"
    - heading "Where can I reach you?" [level=2]
    - paragraph: Your request starts a conversation; it is not an accepted quote.
    - text: Your name
    - textbox "Your name"
    - text: Email address
    - textbox "Email address"
  - complementary "Your estimate":
    - paragraph: LIVE ESTIMATE
    - heading "Your estimate" [level=2]
    - paragraph: Calculated from your current selections
    - text: Portrait
    - strong: CN¥800.00
    - text: Size — Small
    - strong: "-CN¥200.00"
    - text: Usage — Personal use
    - strong: CN¥0.00
    - text: Deadline — Flexible schedule
    - strong: CN¥0.00
    - text: Estimated total
    - strong: CN¥600.00
    - paragraph: Indicative estimate only. The final quote is confirmed after the brief is reviewed. This is an indicative estimate. The artist will confirm the scope and send a quote for acceptance.
    - button "Send my brief"
    - button "Download brief .md"
- contentinfo:
  - text: Momo’s Atelier モモのくもアトリエ
  - paragraph: Collecting the world’s gentlest colors, one brushstroke at a time.
  - navigation "Social media links":
    - link "Bilibili":
      - /url: https://space.bilibili.com
    - link "X / Twitter":
      - /url: https://x.com
    - link "Pixiv":
      - /url: https://www.pixiv.net
    - link "Email":
      - /url: mailto:momo@example.com
  - paragraph: © 2026 Momo · Drawn with ♥ and sakura. Every illustration is original procedural art.
```

# Test source

```ts
  1  | import { expect, test } from '@playwright/test'
  2  | import { readFile } from 'node:fs/promises'
  3  | 
  4  | test('artist pricing flows into a saved client brief, download, and owner inbox', async ({ page }) => {
  5  |   await page.goto('./#/commission-inbox')
  6  |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  7  |   await page.getByTestId('pricing-artwork-portrait').fill('800')
  8  |   await page.getByTestId('pricing-artwork-character').fill('1400')
  9  |   await page.getByTestId('pricing-save').click()
  10 |   await expect(page.getByRole('status')).toContainText('saved in this browser')
  11 | 
  12 |   await page.goto('./#/')
  13 |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  14 |   if (await page.evaluate(() => window.innerWidth < 1160)) {
  15 |     await page.getByRole('button', { name: 'Open menu' }).click()
  16 |   }
  17 |   await page.getByRole('link', { name: 'Commission', exact: true }).click()
> 18 |   await expect(page.getByRole('heading', { name: 'Build your commission brief' })).toBeVisible()
     |                                                                                    ^ Error: expect(locator).toBeVisible() failed
  19 |   await page.locator('input[name="artworkType"][value="character"]').check()
  20 |   await page.getByTestId('commission-size').selectOption('medium')
  21 |   await page.getByTestId('commission-usage').selectOption('commercial')
  22 |   await page.getByTestId('commission-deadline').selectOption('rush')
  23 |   await page.getByTestId('commission-name').fill('Demo Client')
  24 |   await page.getByTestId('commission-email').fill('demo@example.test')
  25 |   await page.getByTestId('commission-idea').fill('A moonlit traveler beneath pink cherry blossoms.')
  26 |   await page.getByTestId('commission-references').fill('https://example.test/moodboard')
  27 |   await expect(page.getByTestId('commission-estimate')).toContainText('3,640')
  28 | 
  29 |   await page.getByTestId('submit-commission').click()
  30 |   await expect(page.getByRole('status')).toContainText('Saved to the studio inbox')
  31 | 
  32 |   const downloadEvent = page.waitForEvent('download')
  33 |   await page.getByTestId('download-brief').click()
  34 |   const download = await downloadEvent
  35 |   expect(download.suggestedFilename()).toBe('Demo-Client.md')
  36 |   const contents = await readFile(await download.path(), 'utf8')
  37 |   for (const detail of [
  38 |     'Demo Client', 'demo@example.test', 'Character illustration', 'Medium',
  39 |     'Commercial use', 'Rush', 'A moonlit traveler beneath pink cherry blossoms.',
  40 |     'https://example.test/moodboard', '3,640', 'Indicative estimate only',
  41 |   ]) expect(contents).toContain(detail)
  42 | 
  43 |   await page.goto('./#/commission-inbox')
  44 |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  45 |   const brief = page.getByTestId('commission-inbox-item')
  46 |   await expect(brief).toContainText('Demo Client')
  47 |   await expect(brief).toContainText('demo@example.test')
  48 |   await expect(brief).toContainText('3,640')
  49 |   const status = page.getByTestId(/inbox-status-commission-/)
  50 |   await status.selectOption('discussing')
  51 |   await page.getByTestId('inbox-filter-discussing').click()
  52 |   await expect(brief).toContainText('Discussing')
  53 |   await status.selectOption('accepted')
  54 |   await page.getByTestId('inbox-filter-accepted').click()
  55 |   await expect(brief).toContainText('Accepted')
  56 | })
  57 | 
```