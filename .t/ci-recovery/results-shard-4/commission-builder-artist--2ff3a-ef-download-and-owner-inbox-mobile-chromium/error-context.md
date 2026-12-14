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
    - combobox "Language":
      - option "简体中文"
      - option "English" [selected]
      - option "日本語"
    - button "Quick search": ⌕
    - button "Switch to night mode"
    - button "Open menu"
- main:
  - text: ARTIST WORKSPACE
  - heading "Commission workspace" [level=1]
  - paragraph: Set the public estimate, then review incoming briefs.
  - link "View client form →":
    - /url: "#/commission"
  - button "Add the original “Cherry-blossom traveler” example"
  - region "Estimate pricing":
    - text: ARTIST-EDITABLE
    - heading "Estimate pricing" [level=2]
    - paragraph: These prices update the client form and remain indicative until you send a quote.
    - button "Save pricing"
    - group "Artwork type 1":
      - text: Artwork type 1 Option name
      - textbox "Option name": Portrait
      - text: Base price (CNY)
      - spinbutton "Base price (CNY)": "800"
    - group "Artwork type 2":
      - text: Artwork type 2 Option name
      - textbox "Option name": Character illustration
      - text: Base price (CNY)
      - spinbutton "Base price (CNY)": "1400"
    - group "Artwork type 3":
      - text: Artwork type 3 Option name
      - textbox "Option name": Full scene
      - text: Base price (CNY)
      - spinbutton "Base price (CNY)": "1900"
    - group "Size multipliers":
      - text: Size multipliers Option name
      - textbox "Option name ×": Small
      - spinbutton: "0.75"
      - text: × Option name
      - textbox "Option name ×": Medium
      - spinbutton: "1"
      - text: × Option name
      - textbox "Option name ×": Large
      - spinbutton: "1.5"
      - text: ×
    - group "Usage multipliers":
      - text: Usage multipliers Option name
      - textbox "Option name ×": Personal use
      - spinbutton: "1"
      - text: × Option name
      - textbox "Option name ×": Commercial use
      - spinbutton: "2"
      - text: ×
    - group "Deadline multipliers":
      - text: Deadline multipliers Option name
      - textbox "Option name ×": Flexible schedule
      - spinbutton: "1"
      - text: × Option name
      - textbox "Option name ×": Rush
      - spinbutton: "1.3"
      - text: ×
  - region "Commission inbox":
    - text: STUDIO DESK
    - heading "Commission inbox" [level=2]
    - paragraph: Review incoming ideas and keep each request moving.
    - heading "Client intake forms" [level=3]
    - paragraph: Save questions by commission type, then share a form with each client.
    - button "Set intake questions"
    - tablist "Filter by status":
      - tab "New 0" [selected]
      - tab "Discussing 0"
      - tab "Accepted 0"
      - tab "Completed 0"
    - tablist "Filter by delivery status":
      - tab "All delivery statuses 0" [selected]
      - tab "Due soon 0"
      - tab "Overdue 0"
      - tab "Completed 0"
    - text: Sort by delivery date
    - combobox "Sort by delivery date":
      - option "Soonest first" [selected]
      - option "Latest first"
    - heading "Nothing here yet" [level=3]
    - paragraph: New commission requests will appear here.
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