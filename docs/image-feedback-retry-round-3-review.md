# 图片反馈失败重试：第三轮核查

## 结论与边界

**正式真实图片重试验收：阻塞（BLOCKED），不是已完成，也不是 NO_OP。**

本工作区未提供客户真实图片、已有且获授权的非只读客户交付链接或相应浏览器资料。正式编辑器创建的交付默认只读，界面没有允许反馈的发布开关。因此不能在正式入口完成“正常提交成功、断网失败后保留图片/选片/文字、恢复网络后手动重试成功”三个场景。不得通过修改本地存储、改写发布请求或直接向 API 创建非只读画廊来冒充正式入口。

代码依据：

- `src/features/delivery-gallery/DeliveryEditorView.vue`：新交付默认 `readOnly: true`；发布沿用该值，没有切换权限的界面。
- `src/features/delivery-gallery/DeliveryGalleryView.vue`：只读交付不显示 `delivery-feedback` 表单。
- `scripts/commission-approvals-api.mjs`：只读交付的反馈 POST 返回 403；保存前再次检查权限。

本轮正式本地应用的浏览器操作只用于**入口审计**：按 README 的默认共享模式启动服务，通过界面创建审计委托、上传明确标识的仓库示例图片、选为最终版本并发布，再用独立客户会话打开链接。记录实际发布和读取请求、只读状态、缺少反馈表单的截图。此操作不使用客户真实图片，不包含成功/断网/重试反馈提交，不得作为上述三个场景的验收证据。

解除阻塞需要提供同一共享应用内已有且获授权的非只读客户链接及真实图片。取得这些条件后，须保持同一提交和同一页面，分别记录正常反馈 POST 成功、断网 POST 失败且内容保留、联网后手动点击重试并成功的截图和实际请求结果；不得用页面只读检查替代。

## 前两次提交的完整差异

基线：`2a2650625e7bbf8eb95d2b1a9e46b074dd140e8d`。

| 比较 | 完整差异文件 |
| --- | --- |
| `2a26506` → `89fc7eeb2f1d01fa8e692855091f4e3d303b912a` | [第一次提交](verification/image-feedback-retry-round-3/commits/89fc7ee.patch) |
| `89fc7ee` → `517ec6d5d3b9ac6101f907b3399bcd83e413a453` | [第二次提交](verification/image-feedback-retry-round-3/commits/517ec6d.patch) |
| `2a26506` → `517ec6d` | [两次提交累计差异](verification/image-feedback-retry-round-3/commits/2a26506-to-517ec6d.patch) |

这些文件包含全部变更及二进制差异，使用 `--unified=0` 省略未修改的上下文，避免将嵌套补丁中的空白上下文行误记为本轮尾随空格。可重新生成并逐字比较：

```bash
git show --format=fuller --binary --unified=0 89fc7ee
git show --format=fuller --binary --unified=0 517ec6d
git diff --binary --unified=0 2a26506..517ec6d
```

既有保护没有削弱：

- `.github/workflows/ci.yml` 只增加图片反馈重试命令及证据上传；既有任务、六个端到端分片、超时、命令和汇总门禁均保留。
- `scripts/smoke-image-feedback.mjs` 只增加重启后的表单可见性等待（30 秒），没有删除或跳过断言，没有改用请求拦截或伪造响应。
- `e2e/`、既有单元测试、Playwright 配置、锁文件及其他既有烟测脚本没有变化。
- `package.json` 只增加 `smoke:image-feedback-retry` 命令。

本轮在此基础上仅澄清 README/脚本帮助和结果的验证范围，加入运行提交与工作区状态，补上脚本 shebang/执行权限并保存核查资料；不开放新的反馈权限，不移除原有断言。

## 待审版本与实跑版本

先提交本轮修改，再在干净的该提交运行最终验证，不在验证后修改或追加提交。最终提交以 `git rev-parse HEAD` 为准，不能再把之前两个提交的运行结果当作最终版本结果。

最终实跑证据保存在仓库本地忽略目录：

```text
.tmp/image-feedback-retry-round-3/final-<完整提交 SHA>/
  manifest.json
  ci/
  formal-entry-audit/
  image-feedback-retry/
  security/
```

`manifest.json` 记录实跑完整 SHA、已跟踪工作区状态、每条命令及退出码；`formal-entry-audit/results.json` 单独记录阻塞和未执行的正式反馈场景。提交后的运行产物不再写入另一个提交，以免重新造成待审与实跑 SHA 不一致。核查时应同时确认本地 HEAD、远端分支 HEAD 和 manifest 的 SHA 一致。

## 本地回归与证据含义

逐条执行 `.github/workflows/ci.yml` 中所有本分支适用的 shell 命令，包括 `npm ci`、浏览器依赖安装、lint、类型检查、单元测试、构建、六个端到端分片、全部烟测和最终任务结果门禁。保留每条命令的退出码与原始日志；若失败，保留失败记录，定位后原命令重跑，不能删除测试或放宽断言来获得绿色结果。GitHub 的上传 artifact / Pages 发布 action 无法由本地 shell 代执行，不能据此声称远端 CI 或 Pages 部署成功。

`image-feedback-retry/` 中的 `failed-preserved.png`、`retry-success.png`、`normal-success.png` 和 `results.json` **仅是临时 API + 仓库 SVG 示例的夹具回归**。脚本直接 POST `readOnly: false` 创建测试画廊；即使它使用真实浏览器和真实 API，也不满足正式入口与真实客户图片条件。结果必须明确包含 `verificationScope: temporary-api-fixture-only`、`validatesFormalEntry: false` 和运行提交信息。

脚本可执行性核查：

```bash
test -x scripts/smoke-image-feedback-retry.mjs
./scripts/smoke-image-feedback-retry.mjs --help
git ls-files --stage scripts/smoke-image-feedback-retry.mjs
```

索引模式应为 `100755`，直接调用应显示简体中文帮助。README 说明了默认只读、测试夹具的来源与局限、依赖安装、证据目录、仅同一页面保留内容以及解除正式验收阻塞所需的资料。

## 脱敏与安全核查

只使用预留的 `.test` 审计邮箱，不使用真实客户资料。保存的请求记录采用字段白名单，不包含客户令牌、编辑密钥、图片 data URL 或原始数据库；截图遮盖完整分享链接。正式入口审计与夹具请求结果分目录保存，不能混写为正式反馈成功。

交付前检查任务提交历史和证据中的秘密信息、执行 `git diff --check`，并确认不提交 `.data/`、浏览器配置、依赖、构建目录及临时运行资料。发现依赖审计提示时单独记录，不为此任务擅自进行无关升级。
