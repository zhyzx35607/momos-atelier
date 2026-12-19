# 作品复制：第二轮审查证据

## 范围与完整差异

- 任务基线：`c03c792964aafe9e16d99a3df4c3f098aa18f9e6`。
- 被验收的实现提交：`10729b66b5167d3957c15fc8bba8420d4c322a5e`。
- [完整实现补丁](verification/work-copy-round-2/implementation.diff)由 `git diff --binary c03c792 10729b6` 生成，包含全部 16 个文件的差异（680 行新增、15 行删除），不是节选。
- 补丁 SHA-256：`3f660caca540c588cc3546414c52597106dd700edf30d2b5ca884361af3532ff`；导出时另与 Git 输出逐字节比较，避免将摘要当成完整差异。
- 本轮只补审查说明、完整补丁、实际执行日志及 README 证据入口；不改运行时代码、工作流、既有测试或依赖锁文件。证据提交自身的完整差异可用 `git show --format=fuller --stat --patch HEAD` 查看；与任务基线的累计差异可用 `git diff --binary c03c792 HEAD` 查看。

| 文件 | 实现提交中的完整改动范围 |
| --- | --- |
| `.github/workflows/ci.yml` | 仅在 `gallery-smokes` 中增加 `npm run smoke:work-copy`；保留原有检查、六分片矩阵、总门禁与部署条件。 |
| `package.json` | 新增 `smoke:work-copy` 命令；没有修改依赖。 |
| `scripts/smoke-work-copy.mjs` | 新增真实首页入口、复制、编辑保存、列表重开、刷新重开、原作不变及非默认 SVG 场景的浏览器验收。 |
| `src/features/work-duplication/store.js` | 新增本机副本存储、独立身份、深复制、读取与定点更新；更新保留 `id`、`sourceId`、`sceneId`，写失败抛错。 |
| `src/features/work-duplication/api.js` | 导出副本存储的统一访问接口。 |
| `src/features/work-duplication/store.test.js` | 仅新增副本存储测试，覆盖独立性、唯一 ID、定点更新、重复色槽顺序、重载持久化、缺失副本、坏数据及存储不可用。 |
| `src/features/work-duplication/WorkEditorView.vue` | 新增副本编辑页：标题、描述、所有色槽、实时预览、输入校验、显式保存、成功/失败提示及返回作品集。 |
| `src/router/index.js` | 增加命名路由 `work-editor`（`/works/:id/edit`）。 |
| `src/views/WorksView.vue` | 合并已保存副本与原作列表；卡片、详情接入复制和继续编辑，复制后导航编辑页；存储错误反馈及副本导出查找。 |
| `src/components/WorkLightbox.vue` | 接入详情中的复制、继续编辑按钮及忙碌/失败状态；按原 `sceneId` 渲染副本。 |
| `src/components/PolaroidCard.vue` | 卡片渲染使用 `sceneId || id`，保持副本来源场景。 |
| `src/components/WorkComparison.vue` | 比较视图同样使用副本的来源场景。 |
| `src/data/works.js` | 副本采用已保存的编辑内容，不再套用原作本地化文本。 |
| `src/views/FavoritesView.vue` | 收藏列表可读取已保存副本，并处理存储同步。 |
| `src/features/contact-sheets/ContactSheetView.vue` | 选图册候选作品包含已保存副本，并使用来源场景。 |
| `README.md` | 增加功能入口、完整五步使用流程、初始复制与后续保存的区别、本机持久化/不同设备/清除数据的边界，以及冒烟和 CI 命令。 |

### 既有测试没有被改写

[Git blob 完整性核对日志](verification/work-copy-round-2/12-existing-test-integrity.txt)逐文件对比基线与实现提交：当前配置使用的 33 个单元测试文件、16 个 E2E spec、4 个 E2E fixture 均为零修改/零删除；包括归档快照在内的全部 181 个既有 test/spec 文件以及 25 个既有验证脚本也均保持相同 Git blob。唯一新增的单元/E2E 测试文件是 `src/features/work-duplication/store.test.js`，没有删除断言、新增跳过条件或缩减 CI。

原有 E2E 的条件跳过保持不变：部分打印/收款等流程只在桌面项目检查，委托阶段和需求收集在未启动共享 API 的普通 E2E 中跳过，由工作流中的 `smoke:commission-milestones`、`smoke:commission-intake` 启动共享 API 实跑。因此，日志中的既有 `skipped` 不应表述为这些用例均在每个浏览器项目中执行通过。

## 真实入口与验收断言

本次执行仓库原有的 `npm run smoke:work-copy`，没有用测试专用页面代替正式 UI，没有向 localStorage 注入业务数据，也没有拦截业务请求。脚本自动选择本机空闲端口启动 Vite，以独立 Chromium 上下文访问 `/momos-atelier/` 首页，再点击主导航“作品集”。只对外部 Google Fonts 返回空内容，避免字体网络影响业务验收。

| 用户操作 / 待证事实 | 原脚本中的实际断言位置 |
| --- | --- |
| 从真实首页进入作品集，打开原作 `cloud-tea` | `scripts/smoke-work-copy.mjs:149`；比较该作品与默认 `sakura-dream` 的 SVG 几何，确保不是默认场景兜底。 |
| 从原作详情点击“复制作品”进入编辑页 | `scripts/smoke-work-copy.mjs:166`；不是直接构造副本 URL。 |
| 修改标题、描述和全部五个色槽，点击“保存副本” | `scripts/smoke-work-copy.mjs:169`；色槽刻意含两个相同颜色，断言顺序完整、场景不变且预览配色发生改变；等待保存成功提示。 |
| 返回列表，打开独立副本并继续编辑 | `scripts/smoke-work-copy.mjs:184`；确认副本 ID 不等于原作 ID，详情内容及编辑页全部字段均与保存值相同。 |
| 同一页面重开原作，确认未受修改 | `scripts/smoke-work-copy.mjs:206`；比较原作的标题、描述、SVG 几何和实际渲染配色快照。 |
| 完整刷新后，从列表找到并重开已保存副本 | `scripts/smoke-work-copy.mjs:212`；重开详情和“继续编辑”，比较标题、描述、全部色槽、非默认场景与实际配色。 |
| 刷新后再从列表打开原作，确认仍不变 | `scripts/smoke-work-copy.mjs:225`；再次比较同一份原作快照。存储单元测试另比较原作完整 JSON 快照。 |
| 不能以有浏览器异常的流程冒充通过 | `scripts/smoke-work-copy.mjs:231`；console error/pageerror 数组及 HTTP 5xx 数组必须全部为空，最后才输出成功。 |

浏览器输入均为合成测试数据：标题“云端下午茶 · 独立副本”，描述“为烟雾测试保存的独立创作：薄荷色云朵与暖色茶杯。”，色槽依次为 `#246b78`、`#246b78`、`#fff6db`、`#ef996f`、`#b9d8b2`。原作选择、输入及断言都可在完整补丁中复核。

### 本轮浏览器实际通过日志

[独立运行的完整日志](verification/work-copy-round-2/05-work-copy-smoke.txt)记录的命令为 `npm run smoke:work-copy`，开始于 `2026-12-19T02:02:59+00:00`，最终实际输出如下，不是预期输出或手工验收清单：

```text
Work copy smoke passed: real home entry, independent copy editing, saved content, reopen/reload persistence, unchanged original, and non-default SVG scene verified.
Browser console/page errors: 0. HTTP 5xx responses: 0.
[exit 0] npm run smoke:work-copy
```

脚本只有在上表全部断言通过后才打印这两行成功信息；任一断言失败都会抛错并返回非零退出码。浏览器对原作的核验范围是标题、描述、SVG 几何及实际渲染配色，不将其夸大为所有元数据的端到端覆盖；原作完整 JSON 不变另由存储单元测试核验。

## 本地复跑方式与证据边界

在 Node 22 环境从仓库根目录复跑；脚本内保留原工作流命令，遇到失败返回非零退出码：

```bash
mkdir -p .tmp/work-copy-round-2
npm ci
sudo apt-get update && sudo apt-get install -y poppler-utils
bash docs/verification/work-copy-round-2/run-ci.sh
```

- 工作流来源是 `.github/workflows/ci.yml`；[环境记录](verification/work-copy-round-2/00-environment.txt)注明实现 SHA、Node 22、npm 版本及浏览器路径选择。运行驱动使用 `CI=true`，没有增加跳过测试的参数。
- [实际运行驱动](verification/work-copy-round-2/run-ci.sh)保留工作流原命令，将 E2E 矩阵展开为 `--shard=1/6` 至 `--shard=6/6`，每条命令分别记录 UTC 开始时间和真实退出码；依赖安装与 Poppler 安装另有独立日志。
- 本机在同一工作区复用成功的 `npm ci` 和浏览器依赖安装；不声称模拟了 GitHub 的独立 runner。总门禁的六个结果变量仅在对应命令组全部成功后赋为 `success`。
- 首次 `npx playwright install --with-deps chromium` 因共享主机上另一个 apt 进程持锁而退出 1；[安装日志](verification/work-copy-round-2/02-playwright-install.txt)完整保留失败与随后原命令退出 0 的重试。[接续脚本](verification/work-copy-round-2/resume-ci.sh)只等待锁释放，不终止其他进程，并先核对四项质量检查已经成功。
- E2E 首分片首次运行有 6 项通过、1 项失败：既有 `atelier.spec.js:25` 在 5 秒内未找到深链接作品弹层。第二次为 5 项通过、2 项失败，除该弹层外，`artwork-revisions.spec.js:37` 的客户审阅图片也未在 5 秒内出现。第三次为 5 项通过、2 项失败，未出现的是首页一级标题和同一作品弹层。[首分片日志](verification/work-copy-round-2/06-e2e-shard-1.txt)保留所有失败和重试；[已归档的失败页面上下文](verification/work-copy-round-2/17-e2e-failure-contexts.txt)作为补充诊断。没有仅凭共享主机高负载就断言具体根因。
- [首次 E2E 接续脚本](verification/work-copy-round-2/resume-e2e.sh)及[后续完整接续脚本](verification/work-copy-round-2/continue-workflow.sh)复用已通过的安装/质量检查，原样运行工作流命令，不改测试、超时配置或断言。后者只复用最后一次退出 0 的命令，失败项保留日志后再重跑；全部命令成功前不运行成功总门禁。
- 日志导出只移除终端 ANSI 控制序列和行末空白、统一换行，并将绝对工作区路径替换为 `<workspace>`；不删除失败、警告或审计提示。完整实现补丁不做替换，保持与 Git 输出逐字节一致。
- 本地验证限于工作流 shell `run` 命令，不模拟托管 runner 的独立环境或 job 计时限制；没有执行托管的 checkout/setup-node、artifact upload、GitHub API 元数据等待或 Pages 部署。推送此功能分支也不等于远端 Actions 或正式站点部署成功。

质量检查已实际通过：`npm run lint`、`npm run typecheck`、`npm test`、`npm run build`，详见[完整质量日志](verification/work-copy-round-2/04-quality.txt)。单元测试为 **34 个文件、248 个测试全部通过**。lint 为 0 errors、3 warnings，位于未改动的 `CommissionApprovalManager.vue:167` 及 `CommissionInvoiceView.vue:134,140`，没有为本任务修改它们。

[依赖安装日志](verification/work-copy-round-2/01-npm-ci.txt)保留 npm 报告的 **1 项 moderate** 提示；未改动依赖或锁文件，也未执行 `npm audit fix`。[生产依赖审计](verification/work-copy-round-2/13-production-audit.txt)实际执行 `npm audit --omit=dev --audit-level=moderate`，退出 0，报告 0 vulnerabilities。不能将生产依赖结果表述为包含开发依赖在内的全量零漏洞。

## 存储与产品边界

副本保存于当前站点、当前浏览器的 `localStorage` 键 `momo-work-duplicates-v1`。点击复制时立即保存初始副本；编辑页后续修改需显式点击“保存副本”。不提供跨设备同步，清除网站数据会丢失本机副本；临时上传的本地图片没有复制入口。此处验收的是正式 SPA 入口与本机持久化，不等同于验证远端 Pages 部署、共享 API 或任意原生图像编辑能力。
