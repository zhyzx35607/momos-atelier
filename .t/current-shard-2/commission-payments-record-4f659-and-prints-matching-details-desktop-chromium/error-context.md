# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: commission-payments.spec.js >> records, edits, and deletes receipts and refunds, preserves them after reload, and prints matching details
- Location: e2e/commission-payments.spec.js:3:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByTestId('payment-print-document')
Expected substring: "小满（示例客户）"
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toContainText" getByTestId('payment-print-document') with timeout 5000ms
  - waiting for getByTestId('payment-print-document')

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
  - main:
    - paragraph: 原创插画委托
    - heading "收款记录" [level=1]
    - paragraph: 角色插画 · 小满（示例客户）
    - navigation "收款记录操作":
      - link "查看报价":
        - /url: "#/commission-quotes/commission-454b5864-cb24-4897-8860-1805ee40b959"
      - link "打印收款记录":
        - /url: "#/commission-payments/commission-454b5864-cb24-4897-8860-1805ee40b959/print"
      - link "返回委托工作台":
        - /url: "#/commission-inbox"
    - region "委托约定总额":
      - heading "委托约定总额" [level=2]
      - paragraph: 按约定币种登记总额和收款，报价功能可以稍后再使用。
      - text: 总额
      - textbox "总额":
        - /placeholder: 例如 300.00
        - text: "1000.00"
      - text: 币种
      - combobox "币种":
        - option "人民币（CNY）" [selected]
        - option "美元（USD）"
        - option "欧元（EUR）"
        - option "英镑（GBP）"
        - option "澳元（AUD）"
        - option "加元（CAD）"
      - button "保存总额"
    - region "收款汇总":
      - text: 关联报价版本（可选）
      - combobox "关联报价版本（可选）":
        - option "不关联报价"
        - option "第 1 版 · ¥1,000.00" [selected]
        - option "第 2 版 · ¥1,200.00"
      - term: 约定总额
      - definition: ¥1,000.00
      - term: 已收金额
      - definition: ¥900.00
      - term: 累计退款
      - definition: ¥100.00
      - term: 净实收
      - definition: ¥800.00
      - term: 待收余额
      - definition: ¥200.00
      - paragraph: 部分收款
      - paragraph: 收款状态按委托约定总额和净实收计算。报价版本仅用于关联和打印参考明细。
      - paragraph: 这里仅供创作者登记已发生的收退款，不接入在线支付。
    - heading "新增收退款记录" [level=2]
    - paragraph: 金额使用 CNY 计价。
    - text: 款项类型
    - combobox "款项类型":
      - option "定金" [selected]
      - option "阶段款"
      - option "尾款"
      - option "退款"
    - text: 日期
    - textbox "日期": 2026-12-14
    - text: 金额（元）
    - textbox "金额（元）":
      - /placeholder: 例如 300.00
    - text: 收退款方式
    - combobox "收退款方式":
      - option "银行转账" [selected]
      - option "支付宝"
      - option "微信支付"
      - option "现金"
      - option "其他"
    - text: 备注
    - textbox "备注":
      - /placeholder: 记录款项用途或调整原因
    - button "保存记录"
    - region "收退款明细":
      - heading "收退款明细" [level=2]
      - paragraph: 按记录日期排列，随时更新或删除。
      - text: 4 条
      - list:
        - listitem:
          - time: 2026-11-20
          - strong: 尾款
          - text: 银行转账
          - strong: ¥50.00
          - text: 备注：交付前结清
          - button "编辑"
          - button "删除"
        - listitem:
          - time: 2026-11-20
          - strong: 定金
          - text: 银行转账
          - strong: ¥300.00
          - text: 备注：确认档期
          - button "编辑"
          - button "删除"
        - listitem:
          - time: 2026-11-20
          - strong: 退款
          - text: 银行转账
          - strong: ¥100.00
          - text: 备注：调整委托内容
          - button "编辑"
          - button "删除"
        - listitem:
          - time: 2026-11-20
          - strong: 阶段款
          - text: 银行转账
          - strong: ¥550.00
          - text: 备注：草稿确认后调整金额
          - button "编辑"
          - button "删除"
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
  21  |   await expect(page.getByTestId('quote-print-document')).toContainText('第 1 版')
  22  |   await expect(page.getByTestId('quote-print-document')).toContainText('¥1,000.00')
  23  | 
  24  |   await page.getByRole('link', { name: '返回报价编辑' }).click()
  25  |   await expect(page.getByTestId('quote-item-price-0')).toBeVisible()
  26  |   await page.getByRole('link', { name: /返回委托工作台/ }).click()
  27  |   const paymentsLink = project.getByTestId('commission-payments-link')
  28  |   await expect(paymentsLink).toBeVisible()
  29  |   await paymentsLink.click()
  30  | 
  31  |   await page.getByTestId('payment-agreed-amount').fill('1000.00')
  32  |   await page.getByTestId('payment-total-save').click()
  33  |   await expect(page.getByRole('status')).toContainText('委托约定总额已保存')
  34  |   await expect(page.getByTestId('payments-quote-total')).toHaveText('¥1,000.00')
  35  |   await addPayment(page, 'deposit', '300.00', '定金', '确认档期')
  36  |   await addPayment(page, 'milestone', '500.00', '阶段款', '草稿确认')
  37  |   await addPayment(page, 'final', '50.00', '尾款', '交付前结清')
  38  |   await addPayment(page, 'refund', '100.00', '退款', '调整委托内容')
  39  | 
  40  |   await expect(page.getByTestId('payments-received-total')).toHaveText('¥850.00')
  41  |   await expect(page.getByTestId('payments-refunded-total')).toHaveText('¥100.00')
  42  |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥750.00')
  43  |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥250.00')
  44  | 
  45  |   await page.getByRole('link', { name: '查看报价' }).click()
  46  |   await page.getByTestId('quote-item-price-0').fill('1200.00')
  47  |   await expect(page.getByTestId('quote-total')).toHaveText('¥1,200.00')
  48  |   await page.getByTestId('quote-generate').click()
  49  |   await expect(page.getByTestId('quote-print-document')).toContainText('第 2 版')
  50  |   await expect(page.getByTestId('quote-print-document')).toContainText('¥1,200.00')
  51  |   await page.getByRole('link', { name: '返回报价编辑' }).click()
  52  |   await expect(page.getByTestId('quote-item-price-0')).toBeVisible()
  53  |   await page.goto(`./#/commission-payments/${encodeURIComponent(projectId)}`)
  54  | 
  55  |   const quoteVersion = page.locator('#payment-quote-version')
  56  |   await expect(quoteVersion.locator('option').nth(1)).toContainText('第 1 版')
  57  |   await expect(quoteVersion.locator('option').nth(2)).toContainText('第 2 版')
  58  |   const secondVersionId = await quoteVersion.locator('option').nth(2).getAttribute('value')
  59  |   expect(secondVersionId).toBeTruthy()
  60  |   await quoteVersion.selectOption(secondVersionId)
  61  |   await expect(page.getByTestId('payments-quote-total')).toHaveText('¥1,000.00')
  62  |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥750.00')
  63  |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥250.00')
  64  |   const firstVersionId = await quoteVersion.locator('option').nth(1).getAttribute('value')
  65  |   expect(firstVersionId).toBeTruthy()
  66  |   await quoteVersion.selectOption(firstVersionId)
  67  |   await expect(page.getByTestId('payments-quote-total')).toHaveText('¥1,000.00')
  68  |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥750.00')
  69  |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥250.00')
  70  |   await expect(page.getByTestId('payment-row')).toHaveCount(4)
  71  |   await expect(page.getByTestId('payment-row').filter({ hasText: '尾款' })).toContainText('¥50.00')
  72  | 
  73  |   await page.reload()
  74  |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥750.00')
  75  |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥250.00')
  76  |   await expect(page.getByTestId('payment-row')).toHaveCount(4)
  77  | 
  78  |   const milestone = page.getByTestId('payment-row').filter({ hasText: '阶段款' })
  79  |   await milestone.getByRole('button', { name: /编辑/ }).click()
  80  |   await page.getByTestId('payment-amount').fill('550.00')
  81  |   await page.getByTestId('payment-note').fill('草稿确认后调整金额')
  82  |   await page.getByTestId('payment-save').click()
  83  | 
  84  |   await expect(page.getByTestId('payments-received-total')).toHaveText('¥900.00')
  85  |   await expect(page.getByTestId('payments-refunded-total')).toHaveText('¥100.00')
  86  |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥800.00')
  87  |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥200.00')
  88  |   const editedMilestone = page.getByTestId('payment-row').filter({ hasText: '阶段款' })
  89  |   await expect(editedMilestone).toContainText('¥550.00')
  90  |   await expect(editedMilestone).toContainText('草稿确认后调整金额')
  91  | 
  92  |   await editedMilestone.getByRole('button', { name: '编辑' }).click()
  93  |   await page.getByTestId('payment-amount').fill('800.00')
  94  |   await page.getByTestId('payment-save').click()
  95  |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥1,050.00')
  96  |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥50.00')
  97  |   await expect(page.locator('.payments-balance dt')).toHaveText('超收金额')
  98  |   await page.getByTestId('payment-row').filter({ hasText: '阶段款' }).getByRole('button', { name: '编辑' }).click()
  99  |   await page.getByTestId('payment-amount').fill('550.00')
  100 |   await page.getByTestId('payment-save').click()
  101 |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥800.00')
  102 |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥200.00')
  103 |   await page.getByTestId('payment-row').filter({ hasText: '退款' }).getByRole('button', { name: '编辑' }).click()
  104 |   await page.getByTestId('payment-amount').fill('80.00')
  105 |   await page.getByTestId('payment-save').click()
  106 |   await expect(page.getByTestId('payments-refunded-total')).toHaveText('¥80.00')
  107 |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥820.00')
  108 |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥180.00')
  109 |   await page.getByTestId('payment-row').filter({ hasText: '退款' }).getByRole('button', { name: '编辑' }).click()
  110 |   await page.getByTestId('payment-amount').fill('100.00')
  111 |   await page.getByTestId('payment-save').click()
  112 |   await expect(page.getByTestId('payments-refunded-total')).toHaveText('¥100.00')
  113 |   const projectPaymentDetails = await page.getByTestId('payment-row').evaluateAll(rows => rows.map(row => {
  114 |     const details = row.cloneNode(true)
  115 |     details.querySelectorAll('button').forEach(button => button.remove())
  116 |     return details.textContent.replace(/\s+/g, ' ').trim()
  117 |   }).sort())
  118 | 
  119 |   await page.getByTestId('payments-print-link').click()
  120 |   const printDocument = page.getByTestId('payment-print-document')
> 121 |   await expect(printDocument).toContainText('小满（示例客户）')
      |                               ^ Error: expect(locator).toContainText(expected) failed
  122 |   await expect(printDocument).toContainText('委托名称')
  123 |   await expect(printDocument).toContainText('樱花雨中读书的旅人')
  124 |   await expect(printDocument).toContainText('第 1 版')
  125 |   await expect(printDocument).toContainText('¥1,000.00')
  126 |   await expect(printDocument).toContainText('¥300.00')
  127 |   await expect(printDocument).toContainText('¥550.00')
  128 |   await expect(printDocument).toContainText('¥100.00')
  129 |   await expect(printDocument).toContainText('¥50.00')
  130 |   await expect(printDocument).toContainText('¥800.00')
  131 |   await expect(printDocument).toContainText('¥200.00')
  132 |   await expect(printDocument).toContainText('不是税务发票')
  133 |   const printedPaymentDetails = await page.getByTestId('payment-print-row').allTextContents()
  134 |   expect(printedPaymentDetails.map(value => value.replace(/\s+/g, ' ').trim()).sort()).toEqual(projectPaymentDetails)
  135 | 
  136 |   await page.goto(`./#/commission-payments/${encodeURIComponent(projectId)}`)
  137 |   await page.getByTestId('payment-row').filter({ hasText: '退款' }).getByRole('button', { name: '删除' }).click()
  138 |   await expect(page.getByTestId('payment-row')).toHaveCount(3)
  139 |   await expect(page.getByTestId('payments-refunded-total')).toHaveText('¥0.00')
  140 |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥900.00')
  141 |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥100.00')
  142 |   await page.getByTestId('payment-row').filter({ hasText: '定金' }).getByRole('button', { name: '删除' }).click()
  143 |   await expect(page.getByTestId('payment-row')).toHaveCount(2)
  144 |   await expect(page.getByTestId('payments-received-total')).toHaveText('¥600.00')
  145 |   await expect(page.getByTestId('payments-net-total')).toHaveText('¥600.00')
  146 |   await expect(page.getByTestId('payments-remaining')).toHaveText('¥400.00')
  147 | 
  148 |   await page.goto(`./#/commission-quotes/${encodeURIComponent(projectId)}`)
  149 |   const quoteVersions = page.locator('.quote-version-card')
  150 |   await expect(quoteVersions).toHaveCount(2)
  151 |   await expect(quoteVersions.nth(0)).toContainText('第 1 版')
  152 |   await expect(quoteVersions.nth(0)).toContainText('¥1,000.00')
  153 |   await expect(quoteVersions.nth(1)).toContainText('第 2 版')
  154 |   await expect(quoteVersions.nth(1)).toContainText('¥1,200.00')
  155 | })
  156 | 
  157 | async function addPayment(page, type, amount, label, note) {
  158 |   await page.getByTestId('payment-type').selectOption(type)
  159 |   await page.getByTestId('payment-date').fill('2026-11-20')
  160 |   await page.getByTestId('payment-amount').fill(amount)
  161 |   const paymentMethod = page.getByLabel('收退款方式')
  162 |   await expect(paymentMethod).toBeVisible()
  163 |   await expect(paymentMethod).toBeEnabled()
  164 |   await paymentMethod.selectOption('bank-transfer')
  165 |   await page.getByTestId('payment-note').fill(note)
  166 |   await page.getByTestId('payment-save').click()
  167 |   await expect(page.getByTestId('payment-row').filter({ hasText: label })).toContainText(`¥${Number(amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}`)
  168 | }
  169 | 
```