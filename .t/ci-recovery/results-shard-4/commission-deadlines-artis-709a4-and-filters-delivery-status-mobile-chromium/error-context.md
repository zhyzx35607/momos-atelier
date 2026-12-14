# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: commission-deadlines.spec.js >> artist saves and changes commission deadlines, sorts projects, and filters delivery status
- Location: e2e/commission-deadlines.spec.js:3:1

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: locator.click: Test timeout of 60000ms exceeded.
Call log:
  - waiting for getByTestId('delivery-filter-overdue')
    - locator resolved to <button role="tab" type="button" class="inbox-tab" data-v-ed4de239="" aria-selected="false" data-testid="delivery-filter-overdue">…</button>
  - attempting click action
    2 × waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <span class="tab-count" data-v-ed4de239="">1</span> from <button role="tab" type="button" data-v-ed4de239="" aria-selected="true" class="inbox-tab active" data-testid="delivery-filter-upcoming">…</button> subtree intercepts pointer events
    - retrying click action
    - waiting 20ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <div data-v-ed4de239="" class="inbox-heading">…</div> intercepts pointer events
  2 × retrying click action
      - waiting 100ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <nav data-v-c3ceb15a="" class="nav container" aria-label="Main navigation">…</nav> from <header class="nav-wrap" data-v-c3ceb15a="">…</header> subtree intercepts pointer events
  6 × retrying click action
      - waiting 500ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <span class="tab-count" data-v-ed4de239="">1</span> from <button role="tab" type="button" data-v-ed4de239="" aria-selected="true" class="inbox-tab active" data-testid="delivery-filter-upcoming">…</button> subtree intercepts pointer events
    - retrying click action
      - waiting 500ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <div data-v-ed4de239="" class="inbox-heading">…</div> intercepts pointer events
    - retrying click action
      - waiting 500ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <nav data-v-c3ceb15a="" class="nav container" aria-label="Main navigation">…</nav> from <header class="nav-wrap" data-v-c3ceb15a="">…</header> subtree intercepts pointer events
    - retrying click action
      - waiting 500ms
      - waiting for element to be visible, enabled and stable
      - element is visible, enabled and stable
      - scrolling into view if needed
      - done scrolling
      - <nav data-v-c3ceb15a="" class="nav container" aria-label="Main navigation">…</nav> from <header class="nav-wrap" data-v-c3ceb15a="">…</header> subtree intercepts pointer events
  - retrying click action
    - waiting 500ms
    - waiting for element to be visible, enabled and stable
    - element is visible, enabled and stable
    - scrolling into view if needed
    - done scrolling
    - <span class="tab-count" data-v-ed4de239="">1</span> from <button role="tab" type="button" data-v-ed4de239="" aria-selected="true" class="inbox-tab active" data-testid="delivery-filter-upcoming">…</button> subtree intercepts pointer events
  - retrying click action
    - waiting 500ms
    - waiting for element to be visible, enabled and stable

```

# Page snapshot

```yaml
- generic [ref=e3]:
  - link "Skip to content" [ref=e4] [cursor=pointer]:
    - /url: "#main-content"
  - banner [ref=e5]:
    - navigation "Main navigation" [ref=e6]:
      - link "Back home" [ref=e7] [cursor=pointer]:
        - /url: "#/"
        - generic [ref=e10]: Momo’s Atelier
      - generic [ref=e11]:
        - combobox "Language" [ref=e12]:
          - option "简体中文"
          - option "English" [selected]
          - option "日本語"
        - button "Quick search" [ref=e13] [cursor=pointer]: ⌕
        - button "Switch to night mode" [ref=e14] [cursor=pointer]
        - button "Open menu" [ref=e19] [cursor=pointer]
  - main [ref=e23]:
    - generic [ref=e24]:
      - generic [ref=e25]:
        - generic [ref=e26]:
          - text: ARTIST WORKSPACE
          - heading "Commission workspace" [level=1] [ref=e27]
          - paragraph [ref=e28]: Set the public estimate, then review incoming briefs.
        - link "View client form →" [ref=e29] [cursor=pointer]:
          - /url: "#/commission"
      - button "Add the original “Cherry-blossom traveler” example" [ref=e30] [cursor=pointer]:
        - generic [aria-hidden] [ref=e31]: ✿
        - text: Add the original “Cherry-blossom traveler” example
      - region "Estimate pricing" [ref=e32]:
        - generic [ref=e33]:
          - generic [ref=e34]:
            - text: ARTIST-EDITABLE
            - heading "Estimate pricing" [level=2] [ref=e35]
            - paragraph [ref=e36]: These prices update the client form and remain indicative until you send a quote.
          - button "Save pricing" [ref=e37] [cursor=pointer]
        - generic [ref=e38]:
          - group "Artwork type 1" [ref=e39]:
            - generic [ref=e41]:
              - text: Option name
              - textbox "Option name" [ref=e42]: Portrait
            - generic [ref=e43]:
              - text: Base price (CNY)
              - spinbutton "Base price (CNY)" [ref=e44]: "600"
          - group "Artwork type 2" [ref=e45]:
            - generic [ref=e47]:
              - text: Option name
              - textbox "Option name" [ref=e48]: Character illustration
            - generic [ref=e49]:
              - text: Base price (CNY)
              - spinbutton "Base price (CNY)" [ref=e50]: "1100"
          - group "Artwork type 3" [ref=e51]:
            - generic [ref=e53]:
              - text: Option name
              - textbox "Option name" [ref=e54]: Full scene
            - generic [ref=e55]:
              - text: Base price (CNY)
              - spinbutton "Base price (CNY)" [ref=e56]: "1900"
        - generic [ref=e57]:
          - group "Size multipliers" [ref=e58]:
            - generic [ref=e60]:
              - text: Option name
              - textbox "Option name ×" [ref=e61]: Small
              - generic [ref=e62]:
                - spinbutton [ref=e63]: "0.75"
                - text: ×
            - generic [ref=e64]:
              - text: Option name
              - textbox "Option name ×" [ref=e65]: Medium
              - generic [ref=e66]:
                - spinbutton [ref=e67]: "1"
                - text: ×
            - generic [ref=e68]:
              - text: Option name
              - textbox "Option name ×" [ref=e69]: Large
              - generic [ref=e70]:
                - spinbutton [ref=e71]: "1.5"
                - text: ×
          - group "Usage multipliers" [ref=e72]:
            - generic [ref=e74]:
              - text: Option name
              - textbox "Option name ×" [ref=e75]: Personal use
              - generic [ref=e76]:
                - spinbutton [ref=e77]: "1"
                - text: ×
            - generic [ref=e78]:
              - text: Option name
              - textbox "Option name ×" [ref=e79]: Commercial use
              - generic [ref=e80]:
                - spinbutton [ref=e81]: "2"
                - text: ×
          - group "Deadline multipliers" [ref=e82]:
            - generic [ref=e84]:
              - text: Option name
              - textbox "Option name ×" [ref=e85]: Flexible schedule
              - generic [ref=e86]:
                - spinbutton [ref=e87]: "1"
                - text: ×
            - generic [ref=e88]:
              - text: Option name
              - textbox "Option name ×" [ref=e89]: Rush
              - generic [ref=e90]:
                - spinbutton [ref=e91]: "1.3"
                - text: ×
      - region "Commission inbox" [ref=e92]:
        - generic [ref=e93]:
          - generic [ref=e94]:
            - text: STUDIO DESK
            - heading "Commission inbox" [level=2] [ref=e95]
          - paragraph [ref=e96]: Review incoming ideas and keep each request moving.
        - generic [ref=e98]:
          - generic [ref=e99]:
            - heading "Client intake forms" [level=3] [ref=e100]
            - paragraph [ref=e101]: Save questions by commission type, then share a form with each client.
          - button "Set intake questions" [ref=e102] [cursor=pointer]
        - tablist "Filter by status" [ref=e103]:
          - tab "New 2" [selected] [ref=e104] [cursor=pointer]:
            - text: New
            - generic [ref=e105]: "2"
          - tab "Discussing 0" [ref=e106] [cursor=pointer]:
            - text: Discussing
            - generic [ref=e107]: "0"
          - tab "Accepted 0" [ref=e108] [cursor=pointer]:
            - text: Accepted
            - generic [ref=e109]: "0"
          - tab "Completed 0" [ref=e110] [cursor=pointer]:
            - text: Completed
            - generic [ref=e111]: "0"
        - generic [ref=e112]:
          - tablist "Filter by delivery status" [ref=e113]:
            - tab "All delivery statuses 2" [ref=e114] [cursor=pointer]:
              - text: All delivery statuses
              - generic [ref=e115]: "2"
            - tab "Due soon 1" [active] [selected] [ref=e116] [cursor=pointer]:
              - text: Due soon
              - generic [ref=e117]: "1"
            - tab "Overdue 1" [ref=e118] [cursor=pointer]:
              - text: Overdue
              - generic [ref=e119]: "1"
            - tab "Completed 0" [ref=e120] [cursor=pointer]:
              - text: Completed
              - generic [ref=e121]: "0"
          - generic [ref=e122]:
            - generic [ref=e123]: Sort by delivery date
            - combobox "Sort by delivery date" [ref=e124]:
              - option "Soonest first"
              - option "Latest first" [selected]
        - article [ref=e126]:
          - generic [ref=e127]:
            - generic [ref=e128]:
              - generic [aria-hidden] [ref=e129]: L
              - generic [ref=e130]:
                - heading "Later Deadline Client" [level=3] [ref=e131]
                - link "later-deadlines@example.test" [ref=e132] [cursor=pointer]:
                  - /url: mailto:later-deadlines@example.test
            - generic [ref=e133]:
              - generic [ref=e134]: 未完成修改 0 条
              - generic [ref=e135]: New
          - paragraph [ref=e136]: A moonlit traveler beneath pink cherry blossoms.
          - generic [ref=e137]:
            - generic [ref=e138]:
              - term [ref=e139]: Artwork
              - definition [ref=e140]: Character illustration
            - generic [ref=e141]:
              - term [ref=e142]: Size
              - definition [ref=e143]: Medium
            - generic [ref=e144]:
              - term [ref=e145]: Usage
              - definition [ref=e146]: Personal use
            - generic [ref=e147]:
              - term [ref=e148]: Wanted by
              - definition [ref=e149]: Flexible schedule
          - generic [ref=e150]:
            - generic [ref=e151]:
              - generic [ref=e152]:
                - strong [ref=e153]: Agreed delivery date
                - time [ref=e154]: Dec 19, 2026
              - generic [ref=e155]: Due soon
            - paragraph [ref=e156]: 5 days remaining
            - region "Delivery status" [ref=e157]:
              - generic [ref=e158]:
                - strong [ref=e159]: Client delivery
                - generic [ref=e160]: No delivery page yet
              - link "Prepare delivery page →" [ref=e162] [cursor=pointer]:
                - /url: "#/delivery-editor/commission-8b680a82-bd64-4e0f-8c0f-1dd524092419"
            - generic [ref=e163]:
              - generic [ref=e164]: Set or change the delivery date
              - textbox "Set or change the delivery date" [ref=e165]: 2026-12-19
              - button "Save date" [ref=e166] [cursor=pointer]
          - generic [ref=e167]:
            - generic [ref=e168]:
              - generic [ref=e169]: Indicative estimate
              - strong [ref=e170]: CN¥1,100.00
              - generic [ref=e171]: To discuss and confirm; not an accepted quote
              - list [ref=e172]:
                - listitem [ref=e173]:
                  - generic [ref=e174]: Character illustration
                  - generic [ref=e175]: CN¥1,100.00
                - listitem [ref=e176]:
                  - generic [ref=e177]: Size — Medium
                  - generic [ref=e178]: CN¥0.00
                - listitem [ref=e179]:
                  - generic [ref=e180]: Usage — Personal use
                  - generic [ref=e181]: CN¥0.00
                - listitem [ref=e182]:
                  - generic [ref=e183]: Deadline — Flexible schedule
                  - generic [ref=e184]: CN¥0.00
            - generic [ref=e185]:
              - generic [ref=e186]: Update status
              - 'combobox "Update status for: Later Deadline Client" [ref=e187]':
                - option "New" [selected]
                - option "Discussing"
                - option "Accepted"
                - option "Completed"
            - link "Edit itemized quote →" [ref=e188] [cursor=pointer]:
              - /url: "#/commission-quotes/commission-8b680a82-bd64-4e0f-8c0f-1dd524092419"
            - link "Payment records →" [ref=e189] [cursor=pointer]:
              - /url: "#/commission-payments/commission-8b680a82-bd64-4e0f-8c0f-1dd524092419"
            - link "Create invoice →" [ref=e190] [cursor=pointer]:
              - /url: "#/commission-invoices/commission-8b680a82-bd64-4e0f-8c0f-1dd524092419"
            - link "制作选图册 →" [ref=e191] [cursor=pointer]:
              - /url: "#/contact-sheet?projectId=commission-8b680a82-bd64-4e0f-8c0f-1dd524092419&projectName=Later+Deadline+Client"
          - generic [ref=e193]:
            - paragraph [ref=e194]: Create a private form for the client to clarify their creative direction and delivery needs.
            - button "Create intake form →" [ref=e195] [cursor=pointer]
          - time [ref=e196]: Received · Dec 14, 2026
          - region "校稿画廊反馈" [ref=e197]:
            - generic [ref=e198]:
              - heading "校稿画廊" [level=4] [ref=e199]
              - link "创建校稿画廊 →" [ref=e200] [cursor=pointer]:
                - /url: "#/proof-gallery-editor/commission-8b680a82-bd64-4e0f-8c0f-1dd524092419"
            - paragraph [ref=e201]: 从委托作品附件中选择候选图，生成客户校稿页面。
          - region "客户修改意见" [ref=e202]:
            - generic [ref=e203]:
              - generic [ref=e204]:
                - heading "客户修改意见" [level=4] [ref=e205]
                - paragraph [ref=e206]: 集中记录客户提出的修改，并逐条跟进。
              - generic [ref=e207]: 未完成 0 条
            - generic [ref=e208]:
              - generic [ref=e209]: 修改内容
              - textbox "修改内容" [ref=e210]:
                - /placeholder: 记录客户希望调整的内容。
              - generic [ref=e211]:
                - generic [ref=e212]: 关联校稿作品
                - combobox "关联校稿作品" [disabled] [ref=e213]:
                  - option "不关联作品" [selected]
                - button "添加意见" [disabled] [ref=e214]
              - paragraph [ref=e215]: 尚无可关联的校稿作品。可先在校稿画廊中添加委托作品。
            - paragraph [ref=e216]: 还没有记录修改意见。
          - region "Client quote portal" [ref=e217]:
            - generic [ref=e218]:
              - generic [ref=e219]:
                - text: QUOTE & PAYMENT
                - heading "Client quote portal" [level=4] [ref=e220]
              - generic [ref=e221]: draft
            - generic [ref=e222]:
              - generic [ref=e223]:
                - text: Quote title
                - textbox "Quote title" [ref=e224]: Later Deadline Client commission quote
              - generic [ref=e225]:
                - text: Scope of work
                - textbox "Scope of work" [ref=e226]: A moonlit traveler beneath pink cherry blossoms.
              - generic [ref=e227]:
                - generic [ref=e228]:
                  - text: Quote amount
                  - spinbutton "Quote amount" [ref=e229]: "1100"
                - generic [ref=e230]:
                  - text: Currency
                  - textbox "Currency" [ref=e231]: CNY
                - generic [ref=e232]:
                  - text: Deadline or schedule
                  - textbox "Deadline or schedule" [ref=e233]: Flexible schedule
                - generic [ref=e234]:
                  - text: Included revisions
                  - spinbutton "Included revisions" [ref=e235]
              - button "Send quote →" [ref=e236] [cursor=pointer]
            - generic [ref=e237]:
              - generic [ref=e238]:
                - text: Client share link
                - textbox "Client share link" [ref=e239]: http://127.0.0.1:4190/momos-atelier/#/client-portal/commission-8b680a82-bd64-4e0f-8c0f-1dd524092419
              - button "Copy link" [ref=e240] [cursor=pointer]
            - region "Payment & delivery milestones" [ref=e241]:
              - generic [ref=e242]:
                - generic [ref=e243]:
                  - heading "Payment & delivery milestones" [level=5] [ref=e244]
                  - paragraph [ref=e245]: Milestones and notes appear in the client portal.
                - button "＋ Add milestone" [ref=e246] [cursor=pointer]
              - paragraph [ref=e247]: No payment or delivery milestones yet.
              - button "Save milestone updates" [ref=e249] [cursor=pointer]
          - generic [ref=e250]:
            - generic [ref=e252]:
              - text: 项目进度
              - heading "委托阶段" [level=2] [ref=e253]
            - paragraph [ref=e254]: 添加并排序阶段，保存后客户可查看更新。
            - paragraph [ref=e255]: 还没有阶段，添加后即可安排草稿、审核和交付等进度。
            - generic [ref=e256]:
              - button "添加阶段" [ref=e257] [cursor=pointer]
              - button "保存阶段" [ref=e258] [cursor=pointer]
          - region "分享方案与报价" [ref=e259]:
            - generic [ref=e261]:
              - text: 客户方案确认
              - heading "分享方案与报价" [level=3] [ref=e262]
              - paragraph [ref=e263]: 选择一版已生成的报价，并写清本次要客户确认的方案。
            - generic [ref=e264]:
              - generic [ref=e265]:
                - text: 方案标题
                - textbox "方案标题" [ref=e266]:
                  - /placeholder: 例如：春日角色插画方案
                  - text: 委托方案
              - generic [ref=e267]:
                - text: 方案说明
                - textbox "方案说明" [ref=e268]:
                  - /placeholder: 说明画面构思、色彩和交付范围。
                  - text: A moonlit traveler beneath pink cherry blossoms.
              - generic [ref=e269]:
                - text: 报价版本
                - combobox "报价版本" [disabled] [ref=e270]:
                  - option "请选择报价版本" [disabled] [selected]
              - paragraph [ref=e271]: 请先为此委托生成一版报价。
              - button "生成客户确认页面" [disabled] [ref=e272]
          - region "Artwork revision review" [ref=e273]:
            - generic [ref=e274]:
              - generic [ref=e275]:
                - heading "Artwork revisions" [level=3] [ref=e276]
                - paragraph [ref=e277]: 0 open request(s)
              - generic [ref=e279] [cursor=pointer]:
                - generic [ref=e280]: Upload artwork
                - button "Upload artwork" [ref=e281]
            - paragraph [ref=e282]: Upload an artwork version so the client can leave feedback directly on it.
          - region "Client shortlists" [ref=e283]:
            - generic [ref=e285]:
              - text: CLIENT CONFIRMATION
              - heading "Client shortlist" [level=4] [ref=e286]
            - paragraph [ref=e287]: Submitted choices will appear here, grouped by the gallery link and kept for comparison.
  - contentinfo [ref=e288]:
    - generic [ref=e289]:
      - generic [ref=e290]:
        - text: Momo’s Atelier
        - generic [ref=e291]: モモのくもアトリエ
        - paragraph [ref=e292]: Collecting the world’s gentlest colors, one brushstroke at a time.
      - navigation "Social media links" [ref=e293]:
        - link "Bilibili" [ref=e294] [cursor=pointer]:
          - /url: https://space.bilibili.com
        - link "X / Twitter" [ref=e297] [cursor=pointer]:
          - /url: https://x.com
        - link "Pixiv" [ref=e300] [cursor=pointer]:
          - /url: https://www.pixiv.net
        - link "Email" [ref=e303] [cursor=pointer]:
          - /url: mailto:momo@example.com
      - paragraph [ref=e306]: © 2026 Momo · Drawn with ♥ and sakura. Every illustration is original procedural art.
```

# Test source

```ts
  1   | import { expect, test } from '@playwright/test'
  2   | 
  3   | test('artist saves and changes commission deadlines, sorts projects, and filters delivery status', async ({ page }) => {
  4   |   const clientName = 'Deadline Client'
  5   |   const laterClientName = 'Later Deadline Client'
  6   | 
  7   |   const dates = await page.evaluate(() => {
  8   |     const offsetDate = (offset) => {
  9   |       const date = new Date()
  10  |       date.setDate(date.getDate() + offset)
  11  |       return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  12  |     }
  13  | 
  14  |     return { upcoming: offsetDate(2), later: offsetDate(5), overdue: offsetDate(-2) }
  15  |   })
  16  | 
  17  |   await page.goto('./#/commission')
  18  |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  19  |   const createCommission = async (name, email) => {
  20  |     await page.locator('input[name="artworkType"][value="character"]').check()
  21  |     await page.getByTestId('commission-size').selectOption('medium')
  22  |     await page.getByTestId('commission-usage').selectOption('personal')
  23  |     await page.getByTestId('commission-deadline').selectOption('standard')
  24  |     await page.getByTestId('commission-name').fill(name)
  25  |     await page.getByTestId('commission-email').fill(email)
  26  |     await page.getByTestId('commission-idea').fill('A moonlit traveler beneath pink cherry blossoms.')
  27  |     await page.getByTestId('submit-commission').click()
  28  |     await expect(page.getByRole('status')).toContainText('Saved to the studio inbox')
  29  |   }
  30  | 
  31  |   await createCommission(clientName, 'deadlines@example.test')
  32  |   await page.goto('./#/commission-inbox')
  33  |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  34  |   const briefFor = name => page.getByTestId('commission-inbox-item').filter({
  35  |     has: page.getByRole('heading', { name, exact: true }),
  36  |   })
  37  |   const brief = briefFor(clientName)
  38  |   await expect(brief).toBeVisible()
  39  | 
  40  |   await page.goto('./#/commission')
  41  |   await createCommission(laterClientName, 'later-deadlines@example.test')
  42  |   await page.goto('./#/commission-inbox')
  43  |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  44  |   const laterBrief = briefFor(laterClientName)
  45  |   await expect(laterBrief).toBeVisible()
  46  | 
  47  |   const dateInput = brief.locator('[data-testid^="delivery-date-input-"]')
  48  |   const saveDate = brief.locator('[data-testid^="save-delivery-date-"]')
  49  |   const deliveryStatus = brief.getByTestId(/^delivery-status-/)
  50  |   const deliveryDateLabel = brief.locator('.delivery-deadline-summary time')
  51  |   const deliveryRemaining = brief.getByTestId(/^delivery-remaining-/)
  52  |   await dateInput.fill(dates.upcoming)
  53  |   await saveDate.click()
  54  |   await expect(dateInput).toHaveValue(dates.upcoming)
  55  |   await expect(deliveryDateLabel).toHaveAttribute('datetime', dates.upcoming)
  56  |   const originalDateLabel = await deliveryDateLabel.textContent()
  57  |   await expect(deliveryRemaining).toContainText('2 days remaining')
  58  |   await expect(deliveryStatus).toContainText('Due soon')
  59  | 
  60  |   const laterDateInput = laterBrief.locator('[data-testid^="delivery-date-input-"]')
  61  |   await laterDateInput.fill(dates.later)
  62  |   await laterBrief.locator('[data-testid^="save-delivery-date-"]').click()
  63  |   await expect(laterBrief.locator('.delivery-deadline-summary time')).toHaveAttribute('datetime', dates.later)
  64  | 
  65  |   const visibleClientNames = () => page.getByTestId('commission-inbox-item').evaluateAll(cards =>
  66  |     cards.map(card => card.querySelector('.brief-client h3').textContent.trim()),
  67  |   )
  68  |   await page.getByTestId('delivery-sort').selectOption('asc')
  69  |   await expect.poll(visibleClientNames).toEqual([clientName, laterClientName])
  70  |   await page.getByTestId('delivery-sort').selectOption('desc')
  71  |   await expect.poll(visibleClientNames).toEqual([laterClientName, clientName])
  72  | 
  73  |   await page.getByTestId('delivery-filter-upcoming').click()
  74  |   await expect(brief).toBeVisible()
  75  |   await page.getByTestId('delivery-filter-all').click()
  76  |   await dateInput.fill(dates.overdue)
  77  |   await saveDate.click()
  78  |   await expect(deliveryDateLabel).toHaveAttribute('datetime', dates.overdue)
  79  |   await expect(deliveryDateLabel).not.toHaveText(originalDateLabel)
  80  |   await expect(deliveryRemaining).toContainText('2 days overdue')
  81  | 
  82  |   await page.getByTestId('delivery-filter-upcoming').click()
  83  |   await expect(brief).toBeHidden()
  84  | 
> 85  |   await page.getByTestId('delivery-filter-overdue').click()
      |                                                     ^ Error: locator.click: Test timeout of 60000ms exceeded.
  86  |   await expect(brief).toBeVisible()
  87  |   await expect(deliveryStatus).toContainText('Overdue')
  88  | 
  89  |   const projectId = (await dateInput.getAttribute('data-testid')).replace('delivery-date-input-', '')
  90  |   await page.evaluate(({ id }) => {
  91  |     localStorage.setItem('momo-client-delivery-feedback-v1', JSON.stringify([{
  92  |       projectId: id,
  93  |       status: 'approved',
  94  |       feedback: '',
  95  |       submittedAt: new Date().toISOString(),
  96  |       submissions: [{ decision: 'approved', feedback: '', submittedAt: new Date().toISOString() }],
  97  |     }]))
  98  |   }, { id: projectId })
  99  |   await page.reload()
  100 |   await page.getByLabel(/语言|Language|言語/).selectOption('en-US')
  101 |   await page.getByTestId('delivery-filter-completed').click()
  102 |   await expect(brief).toBeVisible()
  103 |   await expect(deliveryStatus).toContainText('Completed')
  104 | })
  105 | 
```