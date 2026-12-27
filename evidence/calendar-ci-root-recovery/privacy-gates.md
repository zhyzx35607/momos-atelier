# 客户进度页隐私与 CI 门禁核验

## 范围与结论

- 本子任务仅新增本证据文件；没有修改源码、冒烟脚本或 `.github/workflows/ci.yml`，没有提交、推送、安装依赖或浏览器，也没有操作宿主服务。
- CI 聚合门禁的本地隔离执行通过 **31 个用例**；工作流相对当前 `HEAD` 没有差异。
- 客户进度页、客户门户 store 与路由的定向单测通过：**3 个文件、14 个测试**。
- `smoke:commission-progress-filter` **未通过**：最近一次在创作者收件箱首次 `in-progress` 刷新时导航超时。后续公开 API 脱敏探针、三个全新客户浏览器上下文及其刷新断言均未执行，不能声称动态隐私隔离通过。
- 截止日历脚本最终只读复核确认：前次指出的五项问题均已修复，两次真实下载共用完整内容与折行隐私检查，原 CI 门禁未削弱。主线程报告新版独立冒烟通过；全量串行验收及总时限结论仍由主线程提供。
- 收到主任务的串行化要求后，停止启动任何新测试；仅收取既有会话输出、核对静态证据并保存本记录。没有尝试用更多并发测试掩盖失败。
- 以下是本地核验，不代表 GitHub Actions 远端运行结果，也不是全面安全审计。

## 日志位置与时间口径

全部时间为 **UTC（`+00:00`）**。本子任务的原始日志和临时 helper 位于：

```text
/data/factory-tmp/auto-20261223-momos-calendar-ci-root-recovery/privacy-gates/
```

下文将该路径记为 `AUDIT_TMP`。证据不复制实际编辑密钥或客户数据；冒烟脚本使用合成样本，私密字段探针的设计与本轮是否执行分开说明。

## CI 门禁

执行已有临时 helper：

```bash
node "$AUDIT_TMP/check-ci-gates-v2.mjs" "$PWD"
```

该 helper 从仓库当前 `.github/workflows/ci.yml` 提取聚合 job 的 shell 原文，以 `bash -eo pipefail -c` 执行，不改写门禁逻辑。它同时检查 job 依赖和 delivery 命令清单。

| 检查 | 结果 |
| --- | --- |
| 六个依赖全为 `success` | 退出 0，1 个用例通过 |
| 每个依赖分别为 `failure`、`cancelled`、`skipped`、空值、`unexpected` | 全部退出 1，30 个拒绝用例通过 |
| `test-and-build` | 保留 `if: always()`，严格要求所有依赖结果等于 `success` |
| 聚合依赖 | `quality`、`end-to-end`、`commission-smokes`、`artwork-smokes`、`gallery-smokes`、`delivery-smokes` |
| 部署 | `deploy-pages` 仍依赖 `test-and-build` |
| 旁路 | 当前工作流没有 `continue-on-error` / `continueOnError` |
| delivery 原有四条冒烟 | `smoke:image-feedback`、`smoke:delivery-gallery`、`smoke:delivery-calendar`、`smoke:client-proof-gallery` 全部保留 |

- 最终运行：`2026-12-27T01:04:04+00:00` 至 `01:04:07+00:00`，`2980 ms`，退出 **0**。
- 原始日志：`$AUDIT_TMP/ci-gate-check-v2.log`。
- 初版 helper 于 `01:03:28+00:00` 至 `01:03:29+00:00` 运行，`687 ms`，退出 **1**。原因是临时解析逻辑错误地把 YAML `on.push` 识别为 job；修正 helper 的 `jobs:` 取值范围后得到上述结果。这不是工作流门禁的产品失败。原始日志为 `ci-gate-check.log`，初版 helper 亦保留在临时目录。

### 工作流完整性

```bash
git diff --exit-code -- .github/workflows/ci.yml
sha256sum .github/workflows/ci.yml
git rev-parse HEAD:.github/workflows/ci.yml
```

- 运行于 `2026-12-27T01:12:25+00:00` 至 `01:12:26+00:00`，`917 ms`；三个命令均退出 **0**。
- SHA-256：`0c7853343303ebc30e06ab93d5b837f1ccde044b6aa0112830a263d336d3ac8b`。
- `HEAD` Git blob：`b736f23daf6427dbaa0f9d3cf185aec4016f82f2`。
- 原始日志：`$AUDIT_TMP/workflow-integrity.log`。随后只读复核会话 `38514` 已结束，退出 **0**，再次得到相同 hash 与 `workflow_diff_exit=0`。

## 定向单测

最终命令：

```bash
npm test -- \
  src/features/commission-builder/CommissionProgressPage.test.js \
  src/features/client-portal/store.test.js \
  src/router.test.js \
  --pool=threads --maxWorkers=1 --no-file-parallelism
```

- 运行于 `2026-12-27T01:09:18+00:00` 至 `01:14:11+00:00`，命令总耗时 `293174 ms`，退出 **0**。
- Vitest 报告 `3 passed` 文件、`14 passed` 测试；其内部执行耗时为 `224.71 s`，与包含 npm/启动开销的命令总耗时不同。
- 页面测试 3 个：客户可见内容、载入态、找不到记录；store 测试 4 个：收据与旧记录兼容、进度持久化及首次保存；路由测试 7 个，包含客户进度页无需登录 guard。
- 原始日志：`$AUDIT_TMP/targeted-unit-single-worker.log`。

此前默认 worker 配置运行过前两个文件：

```bash
npm test -- \
  src/features/commission-builder/CommissionProgressPage.test.js \
  src/features/client-portal/store.test.js
```

该次于 `01:05:03+00:00` 至 `01:07:12+00:00` 运行，`128568 ms`，退出 **1**。日志显示 worker 启动等待超时、`no tests`、两个未处理错误，未进入产品断言。日志为 `$AUDIT_TMP/targeted-unit.log`。没有把该启动失败改写为单测通过；后续低并发运行的通过结果单独记录。

## 浏览器冒烟：失败阶段与未覆盖部分

### 最近一次运行

```bash
exec 9< "$TMPDIR/privacy-gates"
TMPDIR=/proc/$$/fd/9 \
PLAYWRIGHT_BROWSERS_PATH=/root/.cache/ms-playwright \
CHROMIUM_PATH=/root/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome \
npm run smoke:commission-progress-filter
```

- 此处原始 `TMPDIR` 为 `/data/factory-tmp/auto-20261223-momos-calendar-ci-root-recovery`；短 FD 路径实际解析到获准的 `privacy-gates` 子目录，日志记录了解析结果，不是改用 `/tmp`。
- 运行于 `2026-12-27T01:09:09+00:00` 至 `01:16:17+00:00`，`428360 ms`，退出 **1**。
- 实际启动临时 API：`127.0.0.1:45125`；Vite：`127.0.0.1:41571`。这两个端口均在允许的 `20000–49000` 范围内。
- 失败：`page.reload: Timeout 30000ms exceeded`，等待 `domcontentloaded`；导航目标为 `http://127.0.0.1:41571/momos-atelier/#/commission-inbox?phase=in-progress`。
- 原始日志：`$AUDIT_TMP/progress-filter-smoke-fd-alias.log`。

按 `scripts/smoke_momos_commission_progress_filter.mjs:295` 的顺序，失败发生前已完成三份合成委托的创建、阶段保存以及初步筛选/计数断言；首次 `in-progress` 刷新没有完成。后续状态修改、交付发布、最终计数、API 私密字段探针（约第 323 行）和客户页面上下文检查（约第 325 行）均不计作本轮通过。

日志同时出现多条 `.tmp/.../*.html` 的 Vite 自动 reload，以及 `.tmp/.../tsconfig.json` 变化导致的缓存清空和强制整页刷新。仓库 `.tmp` 指向原始临时根目录，因此其他审计产物也进入了 Vite 观察范围。该现象与导航超时同期发生；共享宿主在只读检查时也处于高负载（`01:18:45` 采样 load average 为 `112.02, 111.08, 76.63`）。这些只是环境干扰线索，**没有证明它们是唯一原因，也没有排除产品问题**。

### 更早的失败尝试

| 尝试 | 时间（UTC）/ 耗时 | 结果 |
| --- | --- | --- |
| 继承原始长 `TMPDIR`，使用缓存的完整 Chromium 运行相同 npm 冒烟 | `01:05:17`–`01:06:56`，`98013 ms` | 退出 1；Chromium `SingletonSocket` 路径过长、启动中止；业务断言尚未开始。API `33503`、Vite `41339` 均在允许端口范围内。日志 `progress-filter-smoke.log`。 |
| 误设 `TMPDIR=/tmp` 运行相同 npm 冒烟 | `01:08:28` 开始；日志没有完整结束时间/耗时 | 发现临时目录不符合限定后立即 Ctrl-C，中止状态 130；日志只有 npm 启动输出。日志 `progress-filter-smoke-short.log`。 |

第二次是实际发生的临时目录误配置，不能宣称本轮从未尝试范围外临时写入，也不能据现有日志保证 `/tmp` 完全没有瞬时产物。本轮没有继续采用该方式，也没有为清理而操作不属于本子任务的文件。之后改用上述 FD 别名，实际临时路径回到获准子目录。

### 脚本设计覆盖，不等于本次通过

静态检查该脚本可见：它使用真实临时 API、Vite 和 Chromium，而不是业务 mock；在后半段为记录注入合成私密字段，验证公开 API 的严格 allowlist；再为三份委托分别创建全新的 browser context，打开并刷新客户进度页，检查页面内容、localStorage、编辑密钥和其他项目进度均不串入。脚本还收集 `console.error`、`pageerror`、HTTP 5xx，并在 `finally` 关闭浏览器与子进程、移除临时目录。

**本轮没有执行到上述后半段隐私断言，不能将脚本具备这些断言写成本轮动态验收成功。** 最后一次本子任务的 scoped 进程核对未发现自身 smoke/API 残留；没有结束主任务或其他任务的进程。

## 静态隐私边界

以下为当前源码观察，并非本次浏览器运行已证明的全部行为：

- `src/router/index.js:25` 定义 `/commission-progress/:id`；`src/router.test.js` 包含该路由不要求登录的测试。
- `src/features/commission-builder/CommissionProgressPage.vue:41` 使用请求序号防止路由切换后的旧请求覆盖新记录；页面具有 loading、not-found、unavailable 和 retry 状态。展示内容限定于公开概览、阶段时间线、当前阶段/最新进展、下一步与更新时间。
- `scripts/commission-approvals-api.mjs:277` 的 `publicClientPortal` 显式生成公开投影。顶层为 `briefId`、`brief`、`projectStages`、`currentStage`、`progressDescription`、`nextStep`、`updatedAt`；brief 为 `id`、`clientName`、`idea`、`artworkType`、`size`、`usage`、`deadline`；stage 为 `id`、`name`、`date`、`description`、`status`。没有直接返回整份内部对象。
- `scripts/commission-approvals-api.mjs:499` 起的 GET 根据链接 ID 返回该公开投影，不做登录鉴权；无效/未知 ID 返回 404。这是**持链接可读的共享模型**，不是只有经过身份验证的特定客户才能读取。
- 同一路由的 PUT 在读取请求体前检查 `x-client-portal-editor-key`，并在写入前再次核对最新记录中的 key；不匹配返回 403。创建 portal 的 POST 对已存在且 key 不同的记录返回 409。这里不能与其他 intake 接口的“已提交”状态混为一谈。
- `src/features/client-portal/api.js:2` 将创作者编辑 key 保存在 `momo-client-portal-editor-keys-v1` localStorage 项，创建/更新请求通过专门 header 发送；客户读取函数只按 ID GET，不附带该编辑 key。
- 公开 brief 有意包含 `clientName`、`idea` 等业务字段，因此不能声称“完全不暴露个人信息”。应按链接共享范围决定录入内容；静态 allowlist 观察不取代未完成的跨上下文动态回归。

## 截止日历修复最终复核

本节为 `2026-12-27` 的独立静态复核；没有启动测试、浏览器或构建，也没有修改脚本、配置或工作流。

- **折行隐私检查**：`scripts/smoke_momos_deadline_calendar.mjs:135` 先展开 ICS 续行；`:176` 起扫描全部展开内容，拒绝未选/无日期委托姓名及所有合成邮箱、私密创意说明，不再只扫描原始折行字节。
- **重复导出完整断言**：同文件 `:164` 的共用校验同时要求原始事件数、唯一 UID 数、精确稳定 UID、全天 `DTSTART`、次日 `DTEND`、完整 `SUMMARY` 与隐私排除；`:342`、`:352` 对两份实际下载保存并读取的文件都执行此校验，第二份不是只比较 UID 集合。
- **启动边界与初始化清理**：`:45` 的 fetch 绑定剩余 60 秒启动期限；`:231` 起将 evidence 目录创建、端口选择和 Vite 启动纳入 `try`。失败诊断允许未创建子进程，`:442` 的 `finally` 关闭 context/browser、停止自有 Vite 并删除运行目录及独立缓存；外部指定的 evidence 目录保留。
- **阶段诊断**：设置交付日期、下载及重复下载、正常/空状态截图均更新等待阶段；失败报告保留首异常、阶段、耗时、Vite 状态及三类浏览器错误，页面状态采样有 1 秒上限，失败退出码仍为 1。
- **原门禁与默认行为**：`package.json:38` 保留原 delivery-calendar 脚本并以 `&&` 串接新截止日历脚本；工作流原四条 delivery 冒烟、6 分钟时限、六依赖严格 success 聚合和部署依赖均保留，工作流相对 `HEAD` 无差异且 SHA-256 与前文相同。`vite.config.js:6` 仅增加可覆盖缓存目录，默认仍为 `node_modules/.vite`。
- **动态结果来源与边界**：主线程报告新版独立截止日历会话 `51776` 退出 **0**、`elapsedMs=143906`、两次 ICS 完整复核、console.error/pageerror/HTTP 5xx 均为 0；本子任务未重新运行，也未独立读取该次完整日志。该报告不等于原四条冒烟整组通过，不证明 6 分钟 job 预算足够，也不覆盖前文失败的客户进度筛选隐私回归；这些以主线程串行全量结果为准。

## 收尾状态

- 门禁 helper、工作流完整性检查、两次定向单测、上述三次冒烟尝试均已结束；只读收尾会话 `38514`、`67395`、`56018` 也已结束，退出 0。
- 依主任务要求，没有启动任何追加测试或 headless-shell 重跑；保留失败原始日志与阶段边界，等待主任务集中串行安排。
