# 日历 CI 失败证据审计

审计日期：2026-12-27。以下记录来自 GitHub 公开 Actions 页面和一次成功的 run REST 响应；它们描述已观察到的历史运行，不表示本地修复后的 HEAD 已在远端全绿。

## 运行与提交身份

| 项目 | 已核验的值 |
| --- | --- |
| 工作流 | `Momo's Atelier CI`，`.github/workflows/ci.yml` |
| 失败运行 | #252，run ID `51260341707`，`completed / failure` |
| 触发方式 | `pull_request`，PR #100 |
| 分支 | `ai/auto-20261223-momos-deadline-calendar` |
| run `head_sha` | `fb9a8c4cd49c6c21e9fc42412f60b1dedca2d40f` |
| 创建 / 最后更新（UTC） | `2026-12-23T05:53:09Z` / `2026-12-23T05:55:35Z` |
| 页面显示时长 | `2m 26s` |
| 对照运行 | main 的 #251，run ID `51245389758`，页面显示 `success` |
| 对照提交 | `ec0d93d013939031b554bdcde88a486b81ca0ff0` |

PR 的 merge ref `e8f56f8129335d66ca5c004b2190e806b940624e` 与上述 run `head_sha` 不同，不能混写。#251 是修复前基线的历史成功记录，不是本轮修改的验证结果。

## 首个可确认的失败位置

失败的上游作业是 `delivery-smokes`，job ID `158340680192`。公开步骤元数据为：

| 步骤 | 结论 | 开始 / 结束（UTC） |
| --- | --- | --- |
| `npm run smoke:image-feedback` | success | `05:53:42` / `05:54:01` |
| `npm run smoke:delivery-gallery` | success | `05:54:01` / `05:54:17` |
| `npm run smoke:delivery-calendar` | **success** | `05:54:17` / `05:54:22` |
| 验证委托截止日期日历 | **failure** | `05:54:22` / `05:54:56` |
| 上传委托截止日期日历证据 | success | `05:54:56` / `05:54:57` |
| `npm run smoke:client-proof-gallery` | skipped | `05:54:57` / `05:54:57` |

以上时间均为 2026-12-23。失败步骤约持续 34 秒；公开 annotation 只提供 `Process completed with exit code 1.`，没有具体 assertion、堆栈或启动错误。因此可以定位到新增的 deadline smoke 步骤，但不能声称已取得其日志正文中的首个有效异常。

PR #100 相对本地 main 新增了 `npm run smoke:deadline-calendar` 验证步骤和 `deadline-calendar-${{ github.sha }}` 证据上传步骤。现有 `smoke:delivery-calendar` 在同一个失败作业中已经通过；这不是现有日历 smoke 自身失败的证据。上传步骤成功也不等于其中的测试或所有预期证据成功。

## 聚合门禁不是根因

`test-and-build` 的 job ID 是 `158341826996`。其中 `Verify all CI jobs succeeded` 在 `2026-12-23T05:55:32Z` 失败，公开 annotation 同样只有退出码 1。

工作流使用 `if: always()`，等待以下六个依赖：`quality`、`end-to-end`、`commission-smokes`、`artwork-smokes`、`gallery-smokes`、`delivery-smokes`。聚合步骤遍历对应的 `needs.*.result`，任何一个结果不为 `success` 就退出 1。已确认的 `delivery-smokes` 失败足以解释这一汇总红灯；不能通过跳过依赖、吞掉错误或修改聚合门禁来修复它。本次审计未修改任何工作流。

## 超时与启动阶段的证据边界

PR 脚本配置的 Playwright assertion 默认等待为 30 秒，Vite HTTP 就绪等待上限为 60 秒、每 200 毫秒轮询；服务器使用动态申请的 `127.0.0.1` 端口和 `--strictPort`。这些是代码中的配置，不是失败日志证实的等待阶段。

34 秒的步骤总时长不足以证明发生了 30 秒 assertion 超时，也不能据此认定 Vite 等待超时、端口冲突或 Chromium 启动失败。当前没有取得失败日志正文，实际等待的 locator、服务或浏览器阶段仍未证实。页面中的通用 `step-icon-timed_out` 模板不是该步骤结论；元数据结论实际为 `failure`。

Node.js 20 弃用提示以及 checkout post-step 的 git exit 128 警告不能替代失败步骤的首个有效异常。历史 #128 / run `49777153098` 的 Pages artifact 问题也不是本轮 deadline smoke 的失败证据。

## 访问限制与留存方式

- 公开页面可获取运行身份、步骤结论、时间及 annotation；日志界面要求登录，当前 `gh` 无可用认证。
- run detail REST 请求曾返回 HTTP 200；随后 jobs、artifacts、logs REST 请求均返回 HTTP 403，响应头为 `x-ratelimit-remaining: 0`，正文错误为 `API rate limit exceeded`。因此没有从这些请求取得作业完整日志或 artifact 正文。
- 尝试的 commit/checks 步骤日志路径返回 404 HTML；没有把这些响应当成真实日志。
- 原始响应留在仓库外的临时目录 `$TMPDIR/ci-audit-raw.7ifgk8`。本文件只保存必要的公开标识与脱敏结论，不复制完整 HTML、Cookie、签名频道或认证信息。
- 后续必须以包含最终修复提交的新远端运行及其全部必需检查结论为准。本地测试通过、历史 main 成功或仅聚合步骤成功都不能单独证明最终 HEAD 的 CI 全绿。

## 可复核的公开入口

- PR：https://github.com/zhyzx35607/momos-atelier/pull/100
- 失败运行：https://github.com/zhyzx35607/momos-atelier/actions/runs/51260341707
- 失败上游：https://github.com/zhyzx35607/momos-atelier/actions/runs/51260341707/job/158340680192
- 聚合门禁：https://github.com/zhyzx35607/momos-atelier/actions/runs/51260341707/job/158341826996
- 历史成功对照：https://github.com/zhyzx35607/momos-atelier/actions/runs/51245389758

## 后续只读核查

- 2026-12-27 01:16:46 UTC 的 `git ls-remote` 仍显示 `ai/auto-20261223-momos-deadline-calendar` 指向 `fb9a8c4cd49c6c21e9fc42412f60b1dedca2d40f`，`main` 指向 `ec0d93d013939031b554bdcde88a486b81ca0ff0`，PR #100 的 head/merge ref 分别仍为上述失败 head 和 `e8f56f8129335d66ca5c004b2190e806b940624e`。未发现本地 root-recovery 分支对应的远端 ref，也未发现新的 calendar 分支 ref。
- 使用当前 SSH remote 做 `git -c core.hooksPath=/dev/null push --dry-run --porcelain origin HEAD:refs/heads/ai/auto-20261223-momos-calendar-ci-root-recovery` 于 2026-12-27 01:15:36 UTC 开始的检查返回退出码 0，并报告 `[new branch]`；存在可用 SSH 推送授权，但 dry-run 不能代替实际更新时的全部服务端检查。本次禁用了本地 push hooks，没有实际创建或更新分支，也没有打印或保存凭据。
- 匿名 GitHub API 配额在 2026-12-27 01:14:07 UTC 仍为 `0/60`，预计于 `2026-12-27T02:00:50Z` 重置；随后针对 Actions queued/in-progress 页面请求在 01:15 UTC 连接 GitHub 超时。因此不能把这次网络超时解释为“没有排队运行”，也没有取得新的排队/运行中状态证据。此前 01:01:39 UTC 捕获的公开 Actions 页面最新仍是 #252。
- 最终修复提交后，应记录准确 SHA，确认目标远端 ref 解析到该 SHA，再按该 SHA 查找新 Actions run；只有该 run 的所有必需 jobs/checks 均为 `success` 才能宣称验证完成。若没有匹配 run 或日志/API 仍不可访问，应明确标记为未验证，而不是以历史 #251 或本地测试代替。

## 01:41–01:47 UTC 只读取证更新

- 2026-12-27 01:41 UTC 的远端 ref 复查仍为：原 PR 分支及 `refs/pull/100/head` 指向 `fb9a8c4cd49c6c21e9fc42412f60b1dedca2d40f`，`main` 指向 `ec0d93d013939031b554bdcde88a486b81ca0ff0`，`refs/pull/100/merge` 指向 `e8f56f8129335d66ca5c004b2190e806b940624e`；没有发现 root-recovery 的远端分支。该快照不能替代修复提交后的 ref 核验。
- 匿名 `/rate_limit` 响应为 HTTP 200，服务器 Date 为 `2026-12-27T01:41:14Z`；core 配额仍为 `0/60`，重置时间为 `2026-12-27T02:00:50Z`。这是 API 配额限制，不是已证实的日志下载端点认证要求。
- 本地请求时间 `2026-12-27T01:42:41Z` 至 `01:42:52Z` 获取的 Actions 首页、`is:queued` 和 `is:in_progress` 页面均返回 HTTP 200。首页嵌入数据列出 25 个运行，第一项仍为 #252 / `51260341707`，页面结论为 failure；两个筛选页均明确显示 `0 workflow run results` 和 `No results matched your search.`。这次成功请求补充了此前因超时而未知的排队状态，但“零排队/零运行中”仅描述本次快照，不代表之后持续无运行。原始页面及响应头保存在仓库外 `$TMPDIR/ci-readonly-remote.hx5CZ1`，配额响应在 `$TMPDIR/ci-recheck.w36CiW`。
- 历史 run 页面显示 11 个 artifacts。其中 deadline 证据的名称为 `deadline-calendar-e8f56f8129335d66ca5c004b2190e806b940624e`，显示大小 `725 KB`，摘要为 `sha256:bf420fe0332015948dd7d69604c919f8ed423c3c77204eddc1f920e77abc3442`。从对应行的 `artifact-17631478107-hash` DOM 标识可定位 artifact ID `17631478107`。名称使用 merge SHA，不能误写成 run 的 head SHA；这些元数据也不等于已下载或校验 artifact 内容。
- 对页面中暴露的 `artifacts_partial` 和 `annotations_partial` 路径进行匿名请求，响应均为 HTTP 404、空正文；服务器 Date 分别为 `2026-12-27T01:46:29Z` 和 `01:46:31Z`。这些是 partial 路径响应，不是历史步骤日志，也未提供具体异常。响应保存在仓库外 `$TMPDIR/ci-partials.93URTG`。
- 工作流的 `concurrency.group` 为 `${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}`，且 `cancel-in-progress: true`。该设置按工作流与 PR/ref 分组处理并发运行，不是将全部作业串行化；本次没有改动它。
- 截至本次记录，历史失败步骤的日志正文、首个有效异常、具体等待阶段和 artifact 正文仍未取得；不能用本地复现、34 秒总时长或任意一次网络超时补写这些未知项。后续可在配额恢复后重试 job `158340680192` 的 logs、run `51260341707` 的 jobs/artifacts，以及 artifact `17631478107` 的下载端点，并记录真实状态码与 UTC。

## 01:52–01:53 UTC 访问能力复核

- 2026-12-27 `01:52:09Z` 至 `01:52:20Z` 对公开 artifact suite 路径的只读重试在连接 GitHub 443 端口时超时，curl 退出码为 `28`，没有收到 HTTP 响应（curl 占位状态 `000` 不是服务器 HTTP 状态）。因此仍未取得 artifact 正文，亦不能据此判断 artifact 已失效、被拒绝或不含日志。该次空响应头及捕获目录为仓库外 `$TMPDIR/ci-artifact-retry.Zpj5mU`。
- `2026-12-27T01:53:24Z` 的本地授权可用性检查只记录布尔结果：`GH_TOKEN`、`GITHUB_TOKEN`、两个 enterprise token 环境变量均未设置；`gh auth token --hostname github.com` 未取得凭据；禁用交互和 askpass 的 Git HTTPS credential helper 也未取得 `github.com` 凭据。没有打印凭据、读取 SSH 私钥或将 SSH 推送授权误认为 Actions REST 授权。
- 已捕获的公开失败 job 页面明确包含 `Sign in to view logs`；其 `data-log-url` 仍指向此前已返回 404 HTML 的 commit/checks 步骤路径。这是网页日志界面的登录提示，不足以预先断言匿名 REST 日志端点在配额恢复后的结果。仍需在 `2026-12-27T02:00:50Z` 配额重置后按真实 HTTP 响应区分配额、认证和网络问题。

## 01:57–01:59 UTC 历史 artifact 正文取证

本节补充并更新此前“历史首异常和 artifact 正文尚未取得”的状态；前文保留当时的取证边界，不再代表当前所有证据。

- 对正常公开的 nightly.link artifact 下载入口进行普通 GET 并跟随其重定向；请求于 `2026-12-27T01:56:51Z` 开始，`01:57:27Z` 完成。响应链为 HTTP `302` → `200`，curl 退出码 `0`，下载到 `742404` 字节的 ZIP。此前 `01:55Z` 的首次调用因本地写出失败（curl 退出码 `23`）未取得任何 HTTP 状态，不能把它记成服务端拒绝。
- 下载内容的 SHA-256 为 `bf420fe0332015948dd7d69604c919f8ed423c3c77204eddc1f920e77abc3442`，与 GitHub 历史 run 页面为 artifact `17631478107` 公布的摘要完全一致，建立了该 ZIP 与历史失败运行 artifact 的内容对应关系；不是以本地产物冒充历史 CI 证据。没有绕过登录、使用不明凭据或执行归档内文件。
- ZIP 仅包含 `ci-console.log`（433 字节）与 `failure.png`（768757 字节）。原始 ZIP、只读提取的两个文件和脱敏请求摘要保存在仓库外 `$TMPDIR/ci-nightly-retry.nCFzWM`；没有将原始截图、响应重定向地址或完整历史对象复制进仓库。
- `ci-console.log:6` 记录 Vite `v8.4.0` 已于 `207 ms` 内 ready；第 8 行给出的监听地址使用 `127.0.0.1:36887` 和 `/momos-atelier/`。因此本次历史失败不是“Vite 未启动”，也不是等待 60 秒 HTTP 就绪超时。
- **已取得的首个有效异常**位于 `ci-console.log:9`：`截止日期日历冒烟检查失败：locator.check: Timeout 30000ms exceeded.`；紧接第 11 行明确为 `waiting for locator('input[name="artworkType"][value="portrait"]')`。这是实际 locator action 的 30 秒等待，不是单凭步骤总时长推测出来的 assertion 或服务器超时。
- 对照失败 head `fb9a8c4cd49c6c21e9fc42412f60b1dedca2d40f` 的脚本，`scripts/smoke_momos_deadline_calendar.mjs:79` 先 `page.goto(...#/commission)`，第 80 行即执行该 `.check()`，尚未进入填写委托或日历筛选/导出流程。历史 `failure.png` 显示完整的首页，而非委托表单，佐证超时时目标表单未呈现。浏览器至少已成功启动、导航并渲染首页；不能再将“Chromium 启动失败”作为该次失败的解释。
- 日志和截图确认了实际停留页面与等待阶段，但没有记录每一次路由状态或 Vite 依赖优化事件。基础路径/同文档导航的精确因果链仍须与源码和主线程的独立复现相互印证；不把本地复现日志混写为历史 CI 输出。此处也不声称已取得 GitHub 整个 job 的原始日志，仅取得摘要匹配的历史 artifact 中该 smoke 的控制台日志。

本次成功下载不证明最终修复提交已推送或 CI 已恢复。仍须核验最终 SHA 对应的远端 ref、Actions run 及全部必需 jobs/checks。
